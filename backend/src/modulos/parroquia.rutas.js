import path from 'node:path';
import express, { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { avisarAccesoAgregado, entregarBienvenida, enviarCodigo } from '../utils/correo.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { borrarArchivo, carpeta, guardarArchivo, leerArchivo } from '../utils/archivos.js';
import { carpetaLogo } from '../utils/impresion.js';
import { generarCodigo, hashCodigo, hashPassword, passwordTemporal } from '../utils/seguridad.js';
import { procesarRotaciones } from '../jobs/rotacionClaves.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

// ---------------------------------------------------------------- usuarios
rutas.get('/usuarios', async (req, res) => {
  const datos = await enContexto(req.ctx, async (c) => ({
    usuarios: (await filas(c, 'SELECT workflow.f_usuarios_parroquia() AS r'))[0].r,
    perfiles: await filas(c, 'SELECT * FROM workflow.f_perfiles_asignables()'),
    acciones: await filas(c, `SELECT * FROM workflow.f_acciones_disponibles('USUARIOS_PARROQUIA', 'INICIAL')`),
  }));
  res.json(datos);
});

rutas.post('/usuarios', async (req, res) => {
  const temporal = passwordTemporal();
  const datos = { ...req.body };
  if (datos.transaccion === 'ASIGNAR_USUARIO') datos.password_hash = await hashPassword(temporal);
  const { r, aviso } = await enContexto(req.ctx, async (c) => {
    const x = await gestionar(c, 'workflow.p_gestion_usuario_parroquia', datos);
    const existente = datos.transaccion === 'ASIGNAR_USUARIO' && x.codigo !== 201;
    return { r: x, aviso: existente ? (await filas(c, 'SELECT workflow.f_aviso_acceso($1) AS a', [x.id]))[0].a : null };
  });
  if (r.codigo === 201) return res.json(await entregarBienvenida(r, datos.correo, datos.nombres, temporal));
  return res.json(aviso ? await avisarAccesoAgregado(r, aviso) : r);
});

// ---------------------------------------------------------------- perfiles de la parroquia
// Permisos de cada perfil y servicios que atiende; rigen sólo en esta parroquia.
rutas.get('/perfiles', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT workflow.f_perfiles_parroquia() AS r'));
  if (!f.r) throw new ErrorApi(403, 'No tiene permiso para ver los perfiles');
  res.json(f.r);
});

rutas.post('/perfiles', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'workflow.p_perfil_parroquia', req.body)));
});

// ---------------------------------------------------------------- eliminar registros (sólo el párroco)
// Antes de pedir el motivo se consulta si se puede y qué lo usa.
rutas.get('/eliminar/:clave/:id', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT workflow.f_eliminable($1, $2) AS r', [String(req.params.clave).slice(0, 40), Number(req.params.id) || 0]));
  res.json(f.r);
});

// Se borra con copia de respaldo en parroquia.registros_eliminados.
rutas.post('/eliminar', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'workflow.p_eliminar_registro', req.body)));
});

// Misas de un horario: una sola fecha (POST /eliminar con MISAS) o toda la serie desde hoy.
rutas.get('/eliminar-serie/:id', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT misas.f_serie_eliminable($1) AS r', [Number(req.params.id) || 0]));
  res.json(f.r);
});

rutas.post('/eliminar-serie', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'misas.p_eliminar_serie', req.body)));
});

rutas.get('/eliminados', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM parroquia.f_registros_eliminados()')) });
});

// ---------------------------------------------------------------- datos de contacto de la parroquia
rutas.get('/datos', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT parroquia.f_datos_parroquia() AS d'));
  res.json(f.d);
});

rutas.post('/datos', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'parroquia.p_gestion_parroquia', { ...req.body, id_parroquia: req.ctx.idParroquia, transaccion: 'EDITAR_PARROQUIA' })));
});

// ---------------------------------------------------------------- logotipo de la parroquia
// Sale en recibos, certificados y otros documentos impresos. Se acepta PNG o JPG (pdf-lib no lee WebP); el navegador lo
// achica antes de subirlo.
rutas.post('/datos/logo', express.raw({ type: () => true, limit: '1mb' }), async (req, res) => {
  const a = await guardarArchivo(req.body, ['png', 'jpg'], carpetaLogo(req.ctx.idParroquia));
  try {
    const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT parroquia.f_logo_guardar($1) AS r', [a.nombre]));
    if (f.r.error) throw new ErrorApi(400, f.r.error);
    if (f.r.anterior) await borrarArchivo(path.join(carpeta(...carpetaLogo(f.r.id_parroquia)), path.basename(f.r.anterior)));
    res.json({ mensaje: 'Logotipo guardado' });
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
});

rutas.post('/datos/logo/quitar', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT parroquia.f_logo_guardar(NULL) AS r'));
  if (f.r.error) throw new ErrorApi(400, f.r.error);
  if (f.r.anterior) await borrarArchivo(path.join(carpeta(...carpetaLogo(f.r.id_parroquia)), path.basename(f.r.anterior)));
  res.json({ mensaje: 'Logotipo quitado' });
});

rutas.get('/datos/logo', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT parroquia.f_impresion(workflow.f_ctx_parroquia()) AS d'));
  if (!f.d?.logo) throw new ErrorApi(404, 'La parroquia no tiene logotipo');
  res.set('Cache-Control', 'no-store');
  res.type(f.d.logo.endsWith('.png') ? 'image/png' : 'image/jpeg').send(await leerArchivo(carpetaLogo(f.d.id_parroquia), f.d.logo));
});

// ---------------------------------------------------------------- suscripción del párroco
rutas.get('/suscripcion', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_suscripcion() AS datos'));
  if (!fila.datos) throw new ErrorApi(403, 'Sólo el párroco titular ve la suscripción');
  res.json(fila.datos);
});

// Lugar libre en el plan para otra parroquia, y alta de esa parroquia por el titular.
rutas.get('/suscripcion/lugar', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_lugar_parroquia() AS d'));
  if (!f.d) throw new ErrorApi(403, 'Sólo el párroco titular agrega parroquias');
  res.json(f.d);
});

rutas.post('/suscripcion/parroquias', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_agregar_parroquia', req.body)));
});

rutas.post('/suscripcion', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_suscripcion', req.body)));
});

// ---------------------------------------------------------------- clero y parámetros
rutas.get('/clero', async (req, res) => {
  const ministros = String(req.query.ministros ?? '').split(',').filter(Boolean);
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM parroquia.f_listar_clero($1)', [ministros.length ? ministros : null])) });
});

// Con «acceso» y su correo, además de guardar el registro se crea el usuario (vicario o diácono, según el tipo) y queda
// vinculado a este registro. Si el usuario no se puede crear, tampoco se guarda el registro.
rutas.post('/clero', async (req, res) => {
  const { acceso, correo, ...datos } = req.body ?? {};
  if (!acceso || !['CREAR_CLERO', 'EDITAR_CLERO'].includes(datos.transaccion)) {
    return res.json(await enContexto(req.ctx, (c) => gestionar(c, 'parroquia.p_gestion_clero', datos)));
  }
  const temporal = passwordTemporal();
  const passwordHash = await hashPassword(temporal);
  const { r, u, aviso } = await enContexto(req.ctx, async (c) => {
    try {
      const x = await gestionar(c, 'parroquia.p_gestion_clero', datos);
      const [tipo] = await filas(c, `SELECT codigo FROM parametricas.f_clasificador('TIPO_CLERO') WHERE id = $1`, [Number(datos.tipo) || 0]);
      const perfil = { SACERDOTE: 'VICARIO', OBISPO: 'VICARIO', DIACONO: 'DIACONO' }[tipo?.codigo];
      if (!perfil) throw new ErrorApi(400, 'Sólo sacerdotes, obispos y diáconos reciben acceso desde el clero');
      await c.query(`SELECT set_config('pc.clero_destino', $1, true)`, [String(x.id)]);
      const y = await gestionar(c, 'workflow.p_gestion_usuario_parroquia', {
        transaccion: 'ASIGNAR_USUARIO', correo: String(correo ?? '').trim(), nombres: datos.nombres, apellidos: datos.apellidos, telefono: datos.celular, perfil, password_hash: passwordHash,
      });
      const existente = y.codigo !== 201 ? (await filas(c, 'SELECT workflow.f_aviso_acceso($1) AS a', [y.id]))[0].a : null;
      return { r: x, u: y, aviso: existente };
    } catch (e) {
      // El registro del clero y el usuario van juntos: si algo falla, no queda nada a medias.
      e.confirmar = false;
      throw e;
    }
  });
  if (u.codigo === 201) {
    const b = await entregarBienvenida({ ...r, mensaje: `${r.mensaje}. Se creó su usuario y le enviamos la clave temporal a su correo` }, String(correo).trim(), datos.nombres, temporal);
    return res.json(b.clave_temporal ? { ...b, mensaje: `${r.mensaje}. Se creó su usuario, pero no se pudo enviar el correo` } : b);
  }
  const listo = { ...r, mensaje: `${r.mensaje}. Se le dio acceso con su cuenta de siempre` };
  return res.json(aviso ? await avisarAccesoAgregado(listo, aviso) : listo);
});

// Cédula de identidad del miembro del clero, para editarla (va cifrada; la usa el contrato del personal cuando firma).
rutas.get('/clero/:id/ci', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT parroquia.f_ci_clero($1) AS ci', [Number(req.params.id) || 0]));
  res.json({ ci: f?.ci ?? '' });
});

// Usuario vinculado al registro del clero y su conexión con Google Calendar.
rutas.get('/clero/:id/acceso', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT parroquia.f_acceso_clero($1) AS a', [Number(req.params.id) || 0]));
  if (!f.a) throw new ErrorApi(404, 'No encontramos el registro');
  res.json(f.a);
});

rutas.get('/clero/:id', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT parroquia.f_detalle_clero($1) AS datos', [Number(req.params.id) || 0]));
  if (!fila.datos) throw new ErrorApi(404, 'No encontramos ese registro');
  res.json(fila.datos);
});

rutas.get('/clero/:id/liquidacion', async (req, res) => {
  const periodo = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.periodo ?? '')) ? req.query.periodo : new Date().toISOString().slice(0, 10);
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT parroquia.f_liquidacion($1, $2) AS datos', [Number(req.params.id) || 0, periodo]));
  res.json(fila.datos ?? {});
});

rutas.get('/clero/:id/servicios', async (req, res) => {
  const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? v : null);
  const desde = fecha(req.query.desde);
  const hasta = fecha(req.query.hasta);
  if (!desde || !hasta || hasta < desde) throw new ErrorApi(422, 'Indique un rango de fechas válido');
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM parroquia.f_servicios_clero($1, $2, $3)', [Number(req.params.id) || 0, desde, hasta])) });
});

rutas.post('/clero/estipendio', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'parroquia.p_gestion_estipendio', req.body)));
});

// Agenda del sacerdote: compromisos y tiempos no disponibles.
rutas.get('/clero/:id/agenda', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT parroquia.f_agenda_clero($1) AS datos', [Number(req.params.id) || 0]));
  if (!f.datos) throw new ErrorApi(404, 'No encontramos al celebrante');
  res.json(f.datos);
});

rutas.post('/clero/agenda', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'parroquia.p_gestion_agenda', req.body)));
});

rutas.post('/clero/pagos', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'parroquia.p_gestion_pago_clero', req.body)));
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
    propios: (await filas(c, 'SELECT parroquia.f_conceptos_propios() AS d'))[0].d,
  })));
});

// Conceptos propios de la parroquia para cobrar otros servicios.
rutas.post('/aranceles/conceptos', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'parroquia.p_gestion_concepto_propio', req.body)));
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
