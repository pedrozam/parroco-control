// Personal de la parroquia, planillas, pagos, vacaciones y turnos (módulo adicional "Personal").
import express, { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { borrarArchivo, enviarArchivo, guardarArchivo, leerArchivo } from '../utils/archivos.js';
import { documentoPersonalPdf } from '../utils/documentoPersonalPdf.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { datosImpresion } from '../utils/impresion.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const id = (v) => Number(v) || 0;
const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? v : null);
const uno = (ruta, funcion, mensaje) => rutas.get(ruta, async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, `SELECT ${funcion}($1) AS datos`, [id(req.params.id)]));
  if (!f.datos) throw new ErrorApi(404, mensaje);
  res.json(f.datos);
});
const gestion = (ruta, procedimiento) => rutas.post(ruta, async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, procedimiento, req.body)));
});

rutas.get('/parametros', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT personal.f_parametros() AS datos'));
  if (!f.datos) throw new ErrorApi(403, 'No tiene acceso al personal de la parroquia');
  res.json(f.datos);
});
rutas.get('/personas', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM personal.f_listar_personal()')) });
});
uno('/personas/:id', 'personal.f_personal', 'No encontramos a la persona');
gestion('/personas', 'personal.p_gestion_personal');

// ---------------------------------------------------------------- documentos de respaldo
const carpetaDocumentos = (req) => ['personal', req.ctx.idParroquia];
const corto = (v, n = 200) => String(v ?? '').trim().slice(0, n);

// Arma el documento que corresponde al vínculo (contrato de trabajo, servicios eventuales o voluntariado) para firmar.
rutas.post('/personas/:id/documento', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT personal.f_datos_documento($1) AS datos', [id(req.params.id)]));
  if (!f.datos) throw new ErrorApi(404, 'No encontramos a la persona o no tiene permiso para sus documentos');
  if (!f.datos.tipo) throw new ErrorApi(422, 'Su vínculo no tiene un documento previsto');
  const b = req.body ?? {};
  const opciones = {
    firmante: corto(b.firmante, 120) || f.datos.representante, ci_firmante: corto(b.ci_firmante, 30), nit: corto(b.nit, 30),
    nacionalidad: corto(b.nacionalidad, 40), funciones: corto(b.funciones, 600), lugar: corto(b.lugar, 200),
    plazo: b.plazo === 'FIJO' ? 'FIJO' : 'INDEFINIDO', fecha_fin: fecha(b.fecha_fin), motivo_plazo: corto(b.motivo_plazo, 300),
    reembolso: corto(b.reembolso, 200), ciudad_firma: corto(b.ciudad_firma, 80), fecha_firma: fecha(b.fecha_firma),
  };
  const bytes = await documentoPersonalPdf(f.datos, opciones, { logo: (await datosImpresion(req.ctx.idParroquia)).logo });
  enviarArchivo(res, Buffer.from(bytes), 'application/pdf', `${f.datos.tipo.toLowerCase()}-${id(req.params.id)}.pdf`);
});

// El documento firmado (o el refrendo, u otro anexo), escaneado en PDF o foto.
rutas.post('/personas/:id/documentos', express.raw({ type: () => true, limit: '10mb' }), async (req, res) => {
  const tipo = String(req.query.tipo ?? '');
  const archivo = await guardarArchivo(req.body, ['pdf', 'jpg', 'png'], carpetaDocumentos(req));
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT personal.f_agregar_documento($1, $2, $3, $4, $5) AS id',
    [id(req.params.id), tipo, corto(req.query.descripcion), archivo.nombre, archivo.tipo])).catch(async (e) => { await borrarArchivo(archivo.ruta); throw e; });
  if (!f.id) {
    await borrarArchivo(archivo.ruta);
    throw new ErrorApi(403, 'No puede subir documentos de esta persona');
  }
  res.json({ mensaje: 'Documento subido', id: f.id });
});

rutas.get('/documentos/:id', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM personal.f_documento($1)', [id(req.params.id)]));
  if (!f?.archivo) throw new ErrorApi(404, 'No encontramos ese documento');
  const bytes = await leerArchivo(carpetaDocumentos(req), f.archivo).catch(() => { throw new ErrorApi(404, 'El archivo del documento no está disponible'); });
  enviarArchivo(res, bytes, f.mime, `${f.nombre}.${f.archivo.split('.').pop()}`);
});
gestion('/documentos/retirar', 'personal.p_retirar_documento');
rutas.get('/planillas', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM personal.f_listar_planillas()')) });
});
uno('/planillas/:id', 'personal.f_planilla', 'No encontramos la planilla');
gestion('/planillas', 'personal.p_gestion_planilla');
gestion('/pagos', 'personal.p_gestion_pago_personal');
gestion('/vacaciones', 'personal.p_gestion_vacacion');
rutas.get('/turnos', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT personal.f_listar_turnos($1) AS datos', [fecha(req.query.desde) ?? new Date().toLocaleDateString('en-CA')]));
  res.json({ datos: f.datos });
});
gestion('/turnos', 'personal.p_gestion_turno');
// Lo puede usar cualquiera del personal que tenga usuario, sin otro permiso.
gestion('/mis-tareas', 'personal.p_marcar_tarea');
