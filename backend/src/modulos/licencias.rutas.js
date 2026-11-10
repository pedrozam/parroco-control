// Licencias de las instalaciones locales.
// - rutasEmpresa (servidor central): emitir, revocar y descargar; la firma se hace aquí, con la clave privada.
// - rutasRenovar (servidor central, público): una instalación pide su licencia renovada.
// - rutasLocal (instalación local): estado, cargar una licencia y renovar por internet.
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { pool } from '../db/pool.js';
import { autenticar } from '../middlewares/autenticar.js';
import { licencia as config } from '../config/licencia.js';
import { firmarLicencia, verificarLicencia } from '../utils/licencia.js';
import { cargarLicencia, estadoLicencia, renovarPorInternet } from '../utils/instalacionLocal.js';
import { ErrorApi } from '../utils/ErrorApi.js';

// Firma la licencia recién creada, dentro de la misma transacción.
const firmar = async (c, id) => {
  const [{ contenido }] = await filas(c, 'SELECT empresa.f_contenido_licencia($1) AS contenido', [id]);
  if (!contenido) throw new ErrorApi(409, 'La licencia ya estaba firmada');
  let texto;
  try {
    texto = firmarLicencia(contenido, config.clavePrivada);
  } catch (e) {
    throw new ErrorApi(503, e.message);
  }
  await filas(c, 'SELECT empresa.f_guardar_firma_licencia($1, $2)', [id, texto]);
  return texto;
};

export const rutasEmpresa = Router();
rutasEmpresa.use(autenticar);
rutasEmpresa.get('/', async (req, res) => res.json((await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_licencias_admin() AS d')))[0].d));
rutasEmpresa.post('/', async (req, res) => {
  res.json(await enContexto(req.ctx, async (c) => {
    const r = await gestionar(c, 'empresa.p_gestion_licencia', req.body);
    return req.body.transaccion === 'EMITIR_LICENCIA' ? { ...r, licencia: await firmar(c, r.id) } : r;
  }));
});
rutasEmpresa.get('/:id/archivo', async (req, res) => {
  const [{ t }] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_texto_licencia($1) AS t', [Number(req.params.id) || 0]));
  if (!t) throw new ErrorApi(404, 'No encontramos la licencia');
  res.set({ 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="parroco-control-${Number(req.params.id)}.licencia"`, 'Cache-Control': 'no-store' });
  res.send(t);
});

export const rutasRenovar = Router();
rutasRenovar.post('/renovar', rateLimit({ windowMs: 60 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { mensaje: 'Demasiados intentos. Intente más tarde.' } }),
  async (req, res) => {
    let lic;
    try {
      lic = verificarLicencia(req.body?.licencia);
    } catch (e) {
      throw new ErrorApi(400, e.message);
    }
    const cliente = await pool.connect();
    try {
      await cliente.query('BEGIN');
      const [{ r }] = await filas(cliente, 'SELECT empresa.f_renovar_licencia($1, $2) AS r', [lic.contenido.id, lic.contenido.codigo_instalacion]);
      if (r.motivo) throw new ErrorApi(400, r.motivo);
      const texto = r.texto ?? await firmar(cliente, r.id);
      await cliente.query('COMMIT');
      res.json({ licencia: texto });
    } catch (e) {
      await cliente.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      cliente.release();
    }
  });

export const rutasLocal = Router();
const publico = (e) => ({ local: e.local, codigo: e.codigo, vigente: e.vigente, motivo: e.motivo, vigente_hasta: e.vigente_hasta ?? null });
rutasLocal.get('/estado', async (_req, res) => res.json(publico(await estadoLicencia())));
// Cargar o renovar: el titular de una parroquia de la instalación.
const titular = async (req, _res, next) => {
  const [{ ok }] = await enContexto(req.ctx, (c) => filas(c, `SELECT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil
    WHERE pu.id_usuario = workflow.f_ctx_usuario() AND pu.estado_wf = 'ACTIVO' AND p.es_titular) AS ok`));
  if (!ok) throw new ErrorApi(403, 'Sólo el párroco o el responsable puede cargar la licencia');
  next();
};
rutasLocal.get('/detalle', autenticar, async (_req, res) => res.json(await estadoLicencia({ fresco: true })));
rutasLocal.post('/cargar', autenticar, titular, async (req, res) => {
  try {
    const { estado } = await cargarLicencia(req.body?.licencia);
    res.json({ mensaje: estado.vigente ? `Licencia cargada: vigente hasta el ${estado.vigente_hasta.split('-').reverse().join('/')}` : estado.motivo, estado });
  } catch (e) {
    throw new ErrorApi(400, e.message);
  }
});
rutasLocal.post('/renovar', autenticar, titular, async (_req, res) => {
  try {
    const { estado } = await renovarPorInternet();
    res.json({ mensaje: `Licencia renovada: vigente hasta el ${estado.vigente_hasta.split('-').reverse().join('/')}`, estado });
  } catch (e) {
    throw new ErrorApi(400, e.message);
  }
});

// En una instalación local con la licencia vencida: se ingresa y se consulta, pero no se registra.
const LIBRES = ['/api/auth/', '/api/licencia-local/'];
export const bloqueoLicencia = async (req, _res, next) => {
  if (!config.modoLocal || ['GET', 'HEAD', 'OPTIONS'].includes(req.method) || LIBRES.some((r) => req.path.startsWith(r))) return next();
  const e = await estadoLicencia();
  if (!e.vigente) throw new ErrorApi(403, `${e.motivo}: puede consultar, pero para registrar o cambiar datos cargue una licencia nueva o renueve por internet en Mi parroquia > Licencia`);
  next();
};
