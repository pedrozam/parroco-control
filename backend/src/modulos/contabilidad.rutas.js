import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import express, { Router } from 'express';
import { env } from '../config/env.js';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { arqueoExcel, arqueoPdf } from '../utils/arqueoPdf.js';
import { borrarArchivo, carpeta, enviarArchivo, guardarArchivo, leerArchivo } from '../utils/archivos.js';
import { comprobantePdf, opcionesRecibo } from '../utils/comprobantePdf.js';
import { datosImpresion } from '../utils/impresion.js';
import { enviarCodigo } from '../utils/correo.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { armarReporte, nombreArchivo, reporteExcel, reportePdf, respaldoExcel } from '../utils/reportesContabilidad.js';
import { generarCodigo, hashCodigo } from '../utils/seguridad.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const REABRIR = 'REABRIR_PERIODO';
const REINICIAR = 'REINICIAR_CONTABILIDAD';
const LIMITE_ADJUNTO = '2mb';
const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? v : null);

// El tipo se toma de los primeros bytes del archivo, no de lo que declara el navegador.
const FIRMAS = [
  { tipo: 'application/pdf', extension: 'pdf', firma: Buffer.from('%PDF-') },
  { tipo: 'image/jpeg', extension: 'jpg', firma: Buffer.from([0xff, 0xd8, 0xff]) },
  { tipo: 'image/png', extension: 'png', firma: Buffer.from([0x89, 0x50, 0x4e, 0x47]) },
];

const listar = (ruta, sql) => rutas.get(ruta, async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, sql)) });
});
const gestion = (ruta, procedimiento) => rutas.post(ruta, async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, procedimiento, req.body)));
});

rutas.get('/parametros', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT contabilidad.f_parametros() AS datos'));
  if (!fila.datos) throw new ErrorApi(403, 'No tiene acceso a la contabilidad');
  res.json(fila.datos);
});

listar('/cuentas', 'SELECT * FROM contabilidad.f_cuentas_visibles()');
gestion('/cuentas', 'contabilidad.p_gestion_cuenta');

// QR de una cuenta de banco (lo usa también la página web para las donaciones).
rutas.get('/cuentas/:id/qr', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM contabilidad.f_qr_cuenta($1)', [Number(req.params.id) || 0]));
  if (!f) throw new ErrorApi(404, 'La cuenta no tiene QR');
  enviarArchivo(res, await leerArchivo(['contabilidad', req.ctx.idParroquia, 'qr'], f.archivo), f.tipo, `qr.${f.archivo.split('.').pop()}`);
});

rutas.post('/cuentas/:id/qr', express.raw({ type: () => true, limit: '5mb' }), async (req, res) => {
  const a = await guardarArchivo(req.body, ['png', 'jpg'], ['contabilidad', req.ctx.idParroquia, 'qr']);
  try {
    const [{ antes }] = await enContexto(req.ctx, (c) => filas(c, 'SELECT contabilidad.f_asociar_qr($1, $2, $3) AS antes', [Number(req.params.id) || 0, a.nombre, a.tipo]));
    if (antes) await borrarArchivo(carpeta('contabilidad', req.ctx.idParroquia, 'qr', antes));
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e.code === 'P0001' ? new ErrorApi(400, e.message) : e;
  }
  res.json({ mensaje: 'QR guardado' });
});
listar('/responsables', 'SELECT * FROM contabilidad.f_responsables()');
listar('/categorias', 'SELECT * FROM contabilidad.f_categorias()');
listar('/centros', 'SELECT * FROM contabilidad.f_centros()');
listar('/cajitas', 'SELECT * FROM contabilidad.f_cajitas()');
gestion('/catalogos', 'contabilidad.p_gestion_catalogo');
listar('/permisos', 'SELECT * FROM contabilidad.f_permisos()');
gestion('/permisos', 'contabilidad.p_gestion_permiso');
listar('/periodos', 'SELECT * FROM contabilidad.f_listar_periodos()');

rutas.post('/periodos/codigo', async (req, res) => {
  const codigo = generarCodigo();
  const r = await enContexto(req.ctx, async (c) => {
    const [{ puede }] = await filas(c, `SELECT workflow.f_obtener_siguiente_estado('CERRADO', $1, 'PERIODOS_CONTABLES') IS NOT NULL AS puede`, [REABRIR]);
    if (!puede) throw new ErrorApi(403, 'Sólo el párroco puede reabrir un mes');
    const [{ expira, minutos }] = await filas(c, `SELECT workflow.f_crear_codigo($1, $2) AS expira,
      (SELECT valor::integer FROM parametricas.par_configuracion WHERE clave = 'CODIGO_CONFIRMACION_MINUTOS') AS minutos`,
    [REABRIR, hashCodigo(req.usuario.id, REABRIR, codigo)]);
    await enviarCodigo(req.usuario.correo, codigo, 'reabrir un mes de la contabilidad', minutos);
    return { expira };
  });
  res.json({ mensaje: 'Enviamos un código a su correo', ...r });
});

rutas.post('/periodos', async (req, res) => {
  const { transaccion, periodo, motivo } = req.body ?? {};
  const datos = { transaccion, periodo, motivo };
  if (transaccion === REABRIR) datos.codigo_hash = hashCodigo(req.usuario.id, REABRIR, String(req.body?.codigo ?? '').trim());
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'contabilidad.p_gestion_periodo', datos)));
});

rutas.get('/movimientos', async (req, res) => {
  const desde = fecha(req.query.desde);
  const hasta = fecha(req.query.hasta);
  if (!desde || !hasta || hasta < desde) throw new ErrorApi(422, 'Indique un rango de fechas válido');
  const { cuenta, tipo, categoria, centro } = req.query;
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM contabilidad.f_listar_movimientos($1, $2, $3, $4, $5, $6)',
    [desde, hasta, Number(cuenta) || null, tipo ? String(tipo) : null, Number(categoria) || null, Number(centro) || null])) });
});
gestion('/movimientos', 'contabilidad.p_gestion_movimiento');

rutas.get('/movimientos/:id/comprobante', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT contabilidad.f_comprobante($1) AS datos', [Number(req.params.id) || 0]));
  if (!fila.datos) throw new ErrorApi(404, 'No encontramos ese movimiento');
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${fila.datos.numero}.pdf"`, 'Cache-Control': 'no-store' });
  res.send(Buffer.from(await comprobantePdf(fila.datos, { ...opcionesRecibo(req.query), impresion: await datosImpresion(fila.datos.id_parroquia) })));
});

rutas.get('/cajas', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT contabilidad.f_cajas() AS datos'));
  if (!fila.datos) throw new ErrorApi(403, 'No tiene acceso a la contabilidad');
  res.json(fila.datos);
});
gestion('/cajas', 'contabilidad.p_gestion_caja');

rutas.get('/cajas/:id/reporte', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT contabilidad.f_reporte_arqueo($1) AS datos', [Number(req.params.id) || 0]));
  if (!fila.datos) throw new ErrorApi(404, 'No encontramos ese arqueo');
  if (req.query.formato === 'xlsx') {
    res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="arqueo-${req.params.id}.xlsx"`, 'Cache-Control': 'no-store' });
    res.send(Buffer.from(await arqueoExcel(fila.datos)));
    return;
  }
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="arqueo-${req.params.id}.pdf"`, 'Cache-Control': 'no-store' });
  res.send(Buffer.from(await arqueoPdf(fila.datos)));
});

listar('/bancos', 'SELECT * FROM contabilidad.f_bancos()');
gestion('/conciliacion', 'contabilidad.p_gestion_conciliacion');
rutas.get('/conciliacion/:cuenta', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT contabilidad.f_conciliacion($1) AS datos', [Number(req.params.cuenta) || 0]));
  if (!fila.datos) throw new ErrorApi(404, 'No encontramos esa cuenta');
  res.json(fila.datos);
});

const carpetaAdjuntos = (req) => path.join(env.archivosDir, 'contabilidad', String(req.ctx.idParroquia));

rutas.get('/reportes/parametros', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT contabilidad.f_reportes_parametros() AS datos'));
  if (!fila.datos) throw new ErrorApi(403, 'No tiene acceso a los reportes');
  res.json(fila.datos);
});

rutas.get('/reportes/:tipo', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT contabilidad.f_reporte($1, $2, $3) AS datos', [req.params.tipo, fecha(req.query.desde), fecha(req.query.hasta)]));
  if (!fila.datos) throw new ErrorApi(403, 'No tiene acceso a los reportes');
  if (fila.datos.error) throw new ErrorApi(422, fila.datos.error);
  const reporte = armarReporte(req.params.tipo, fila.datos);
  if (req.query.formato === 'xlsx') {
    res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${nombreArchivo(reporte, 'xlsx')}"`, 'Cache-Control': 'no-store' });
    res.send(Buffer.from(await reporteExcel(reporte)));
    return;
  }
  if (req.query.formato === 'pdf') {
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${nombreArchivo(reporte, 'pdf')}"`, 'Cache-Control': 'no-store' });
    res.send(Buffer.from(await reportePdf(reporte)));
    return;
  }
  res.json(reporte);
});

rutas.get('/reinicio', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT contabilidad.f_reinicio_estado() AS datos'));
  if (!fila.datos) throw new ErrorApi(403, 'Sólo el párroco puede reiniciar la contabilidad');
  res.json(fila.datos);
});

// La huella viaja con el archivo: identifica lo que contiene y es lo que después autoriza a borrar.
rutas.get('/reinicio/respaldo', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT contabilidad.f_respaldo() AS datos'));
  if (!fila.datos) throw new ErrorApi(403, 'Sólo el párroco puede reiniciar la contabilidad');
  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': 'attachment; filename="respaldo-contabilidad.xlsx"',
    'Cache-Control': 'no-store',
    'X-Respaldo-Huella': fila.datos.huella,
  });
  res.send(Buffer.from(await respaldoExcel(fila.datos)));
});

rutas.post('/reinicio/codigo', async (req, res) => {
  const codigo = generarCodigo();
  const r = await enContexto(req.ctx, async (c) => {
    const [{ vigente }] = await filas(c, 'SELECT contabilidad.f_huella_vigente($1) AS vigente', [String(req.body?.huella ?? '')]);
    if (!vigente) throw new ErrorApi(409, 'Descargue primero el respaldo de la contabilidad actual');
    const [{ expira, minutos }] = await filas(c, `SELECT workflow.f_crear_codigo($1, $2) AS expira,
      (SELECT valor::integer FROM parametricas.par_configuracion WHERE clave = 'CODIGO_CONFIRMACION_MINUTOS') AS minutos`,
    [REINICIAR, hashCodigo(req.usuario.id, REINICIAR, codigo)]);
    await enviarCodigo(req.usuario.correo, codigo, 'reiniciar la contabilidad', minutos);
    return { expira };
  });
  res.json({ mensaje: 'Enviamos un código a su correo', ...r });
});

rutas.post('/reinicio', async (req, res) => {
  const { motivo, confirmacion, huella } = req.body ?? {};
  const datos = { transaccion: REINICIAR, motivo, confirmacion, huella, codigo_hash: hashCodigo(req.usuario.id, REINICIAR, String(req.body?.codigo ?? '').trim()) };
  const r = await enContexto(req.ctx, (c) => gestionar(c, 'contabilidad.p_gestion_reinicio', datos));
  // Los comprobantes también se borran. Si falla, la base ya no los referencia: sólo queda registrarlo.
  if (r.codigo === 200) await rm(carpetaAdjuntos(req), { recursive: true, force: true }).catch((e) => console.error(`Adjuntos de la parroquia ${req.ctx.idParroquia}: ${e.message}`));
  res.json(r);
});

rutas.post('/movimientos/:id/adjunto', express.raw({ type: () => true, limit: LIMITE_ADJUNTO }), async (req, res) => {
  const cuerpo = Buffer.isBuffer(req.body) ? req.body : null;
  const f = cuerpo && FIRMAS.find((x) => cuerpo.subarray(0, x.firma.length).equals(x.firma));
  if (!f) throw new ErrorApi(400, 'Suba un PDF o una imagen JPG o PNG, de hasta 2 MB');
  const nombre = `${randomUUID()}.${f.extension}`;
  const [{ ok }] = await enContexto(req.ctx, (c) => filas(c, 'SELECT contabilidad.f_asociar_adjunto($1, $2, $3) AS ok', [Number(req.params.id) || 0, nombre, f.tipo]));
  if (!ok) throw new ErrorApi(403, 'No puede adjuntar a este movimiento');
  await mkdir(carpetaAdjuntos(req), { recursive: true });
  await writeFile(path.join(carpetaAdjuntos(req), nombre), cuerpo);
  res.json({ mensaje: 'Comprobante adjuntado' });
});

rutas.get('/movimientos/:id/adjunto', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM contabilidad.f_adjunto($1)', [Number(req.params.id) || 0]));
  if (!fila) throw new ErrorApi(404, 'No hay un comprobante adjunto');
  const bytes = await readFile(path.join(carpetaAdjuntos(req), path.basename(fila.archivo)));
  res.set({ 'Content-Type': fila.tipo, 'Content-Disposition': `inline; filename="${fila.numero}${path.extname(fila.archivo)}"`, 'Cache-Control': 'no-store' });
  res.send(bytes);
});
