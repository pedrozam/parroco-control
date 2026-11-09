import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar } from '../middlewares/autenticar.js';
import { avisarAccesoAgregado, avisarCorreoCorregido, avisarMfaQuitado, entregarBienvenida, enviarEnlaceRecuperacion } from '../utils/correo.js';
import { hashPassword, passwordTemporal } from '../utils/seguridad.js';

// Auditoría y cuentas. Quién ve qué lo decide la base: la empresa todo, el párroco o responsable sólo su lugar.
export const rutas = Router();
rutas.use(autenticar);

const uno = async (req, sql, valores) => (await enContexto(req.ctx, (c) => filas(c, sql, valores)))[0].r;
const registrar = (e) => console.error(`Correo de cuentas: ${e.message}`);

// ---------------------------------------------------------------- auditoría
rutas.get('/filtros', async (req, res) => res.json(await uno(req, 'SELECT workflow.f_filtros_auditoria() AS r')));
rutas.get('/cambios', async (req, res) => res.json(await uno(req, 'SELECT workflow.f_auditoria($1) AS r', [req.query])));
rutas.get('/ingresos', async (req, res) => res.json(await uno(req, 'SELECT workflow.f_ingresos($1) AS r', [req.query])));
rutas.get('/buscar/cuentas', async (req, res) => res.json({ datos: await uno(req, 'SELECT workflow.f_buscar_cuentas($1) AS r', [String(req.query.buscar ?? '')]) }));
rutas.get('/buscar/lugares', async (req, res) => res.json({ datos: await uno(req, 'SELECT workflow.f_buscar_lugares($1) AS r', [String(req.query.buscar ?? '')]) }));

// ---------------------------------------------------------------- cuentas de todos los usuarios
rutas.get('/cuentas', async (req, res) => res.json(await uno(req, 'SELECT workflow.f_usuarios_globales($1) AS r', [req.query])));
rutas.get('/cuentas/:id', async (req, res) => res.json(await uno(req, 'SELECT workflow.f_detalle_cuenta($1) AS r', [Number(req.params.id) || 0])));

const hashEnlace = (token) => createHash('sha256').update(token).digest('hex');

rutas.post('/cuentas', async (req, res) => {
  const datos = { ...req.body };
  let token = null;
  if (datos.transaccion === 'ENVIAR_RECUPERACION') {
    token = randomBytes(32).toString('base64url');
    datos.token_hash = hashEnlace(token);
  }
  const { r, aviso } = await enContexto(req.ctx, async (c) => {
    const x = await gestionar(c, 'workflow.p_gestion_cuenta', datos);
    return { r: x, aviso: (await filas(c, 'SELECT workflow.f_aviso_cuenta($1) AS a', [Number(datos.id_usuario)]))[0].a };
  });
  if (datos.transaccion === 'ENVIAR_RECUPERACION') {
    try {
      await enviarEnlaceRecuperacion(aviso.correo, aviso.nombres, token, r.id);
    } catch {
      await enContexto(req.ctx, (c) => c.query(`SELECT workflow.f_anular_codigo_cuenta($1, 'RECUPERAR_PASSWORD')`, [Number(datos.id_usuario)]));
      return res.json({ ...r, mensaje: 'No se pudo enviar el correo. Intente de nuevo más tarde' });
    }
  }
  if (datos.transaccion === 'CORREGIR_CORREO') {
    const { anterior, nuevo } = aviso.ultima.detalle;
    await Promise.allSettled([avisarCorreoCorregido(nuevo, aviso.nombres, anterior, nuevo), avisarCorreoCorregido(anterior, aviso.nombres, anterior, nuevo)])
      .then((x) => x.filter((y) => y.status === 'rejected').forEach((y) => registrar(y.reason)));
  }
  if (datos.transaccion === 'QUITAR_MFA') avisarMfaQuitado(aviso.correo, aviso.nombres).catch(registrar);
  res.json(r);
});

// ---------------------------------------------------------------- usuarios de la empresa
rutas.get('/empresa', async (req, res) => res.json({ datos: await uno(req, 'SELECT workflow.f_usuarios_empresa() AS r') }));

rutas.post('/empresa', async (req, res) => {
  const temporal = passwordTemporal();
  const datos = { ...req.body };
  if (datos.transaccion === 'AGREGAR_USUARIO_EMPRESA') datos.password_hash = await hashPassword(temporal);
  const r = await enContexto(req.ctx, (c) => gestionar(c, 'workflow.p_gestion_usuario_empresa', datos));
  if (datos.transaccion !== 'AGREGAR_USUARIO_EMPRESA') return res.json(r);
  if (r.codigo === 201) return res.json(await entregarBienvenida(r, datos.correo, datos.nombres, temporal));
  const perfil = datos.perfil === 'SUPERADMIN' ? 'Superadministrador' : 'Soporte';
  return res.json(await avisarAccesoAgregado(r, { correo: datos.correo, nombres: datos.nombres, lugar: 'la administración de Párroco Control', perfil }));
});
