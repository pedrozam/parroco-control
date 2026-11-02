import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { enviarBienvenida, enviarCodigo } from '../utils/correo.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { generarCodigo, hashCodigo, hashPassword, passwordTemporal } from '../utils/seguridad.js';
import { procesarRotaciones } from '../jobs/rotacionClaves.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

// ---------------------------------------------------------------- usuarios
rutas.get('/usuarios', async (req, res) => {
  const datos = await enContexto(req.ctx, async (c) => ({
    usuarios: await filas(c, 'SELECT * FROM workflow.f_listar_usuarios_parroquia()'),
    perfiles: await filas(c, 'SELECT * FROM workflow.f_perfiles_asignables()'),
    acciones: await filas(c, `SELECT * FROM workflow.f_acciones_disponibles('USUARIOS_PARROQUIA', 'INICIAL')`),
  }));
  res.json(datos);
});

rutas.post('/usuarios', async (req, res) => {
  const temporal = passwordTemporal();
  const datos = { ...req.body };
  if (datos.transaccion === 'ASIGNAR_USUARIO') datos.password_hash = await hashPassword(temporal);
  const r = await enContexto(req.ctx, async (c) => {
    const resultado = await gestionar(c, 'workflow.p_gestion_usuario_parroquia', datos);
    if (resultado.codigo === 201) await enviarBienvenida(datos.correo, datos.nombres, temporal);
    return resultado;
  });
  res.json(r);
});

// ---------------------------------------------------------------- clero y parámetros
rutas.get('/clero', async (req, res) => {
  const ministros = String(req.query.ministros ?? '').split(',').filter(Boolean);
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM parroquia.f_listar_clero($1)', [ministros.length ? ministros : null])) });
});

rutas.post('/clero', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'parroquia.p_gestion_clero', req.body)));
});

rutas.get('/parametros', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM parroquia.f_listar_parametros()')) });
});

rutas.post('/parametros', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'parroquia.p_gestion_parametro', req.body)));
});

rutas.get('/aranceles', async (req, res) => {
  res.json(await enContexto(req.ctx, async (c) => ({
    datos: await filas(c, 'SELECT * FROM parroquia.f_listar_aranceles()'),
    puedeAceptar: (await filas(c, `SELECT workflow.f_obtener_siguiente_estado('ACTIVO', 'ACEPTAR_ESCALA', 'ARANCELES_PARROQUIA') IS NOT NULL AS p`))[0].p,
  })));
});

rutas.post('/aranceles', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'parroquia.p_gestion_arancel', req.body)));
});

// ---------------------------------------------------------------- clave de cifrado
const ACCIONES_CLAVE = { ROTAR_CLAVE: 'Rotar la clave de cifrado', REINTENTAR_ROTACION: 'Reintentar la rotación de clave' };

const accionValida = (t) => {
  if (!ACCIONES_CLAVE[t]) throw new ErrorApi(400, 'Acción no válida');
  return t;
};

rutas.get('/clave', async (req, res) => {
  const estado = await enContexto(req.ctx, async (c) => ({
    clave: (await filas(c, 'SELECT * FROM parroquia.f_estado_clave()'))[0] ?? null,
    historial: await filas(c, `SELECT id_rotacion, version_origen, version_destino, total, estado, fecha_solicitud, fecha_fin
                                 FROM parroquia.rotaciones_clave ORDER BY id_rotacion DESC LIMIT 10`),
  }));
  res.json(estado);
});

rutas.post('/clave/codigo', async (req, res) => {
  const transaccion = accionValida(req.body?.transaccion);
  const codigo = generarCodigo();
  const r = await enContexto(req.ctx, async (c) => {
    const [{ puede }] = await filas(c, `SELECT EXISTS (
      SELECT 1 FROM workflow.f_acciones_disponibles('ROTACIONES_CLAVE', COALESCE((SELECT estado_rotacion FROM parroquia.f_estado_clave()), 'INICIAL'))
       WHERE transaccion = $1) AS puede`, [transaccion]);
    if (!puede) throw new ErrorApi(403, 'Sólo el párroco puede realizar esta acción');
    const [{ expira, minutos }] = await filas(c, `SELECT workflow.f_crear_codigo($1, $2) AS expira,
      (SELECT valor::integer FROM parametricas.par_configuracion WHERE clave = 'CODIGO_CONFIRMACION_MINUTOS') AS minutos`,
    [transaccion, hashCodigo(req.usuario.id, transaccion, codigo)]);
    await enviarCodigo(req.usuario.correo, codigo, ACCIONES_CLAVE[transaccion], minutos);
    return { expira };
  });
  res.json({ mensaje: 'Enviamos un código a su correo', ...r });
});

rutas.post('/clave/gestion', async (req, res) => {
  const transaccion = accionValida(req.body?.transaccion);
  const codigo = String(req.body?.codigo ?? '').trim();
  const r = await enContexto(req.ctx, (c) =>
    gestionar(c, 'parroquia.p_gestion_clave', { transaccion, codigo_hash: hashCodigo(req.usuario.id, transaccion, codigo) }));
  procesarRotaciones();
  res.json(r);
});
