// Personal de la parroquia, planillas, pagos, vacaciones y turnos (módulo adicional "Personal").
import express, { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { borrarArchivo, enviarArchivo, guardarArchivo, leerArchivo } from '../utils/archivos.js';
import { documentoPersonalPdf, faltantesDocumento } from '../utils/documentoPersonalPdf.js';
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

const datosDocumento = async (req) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT personal.f_datos_documento($1) AS datos', [id(req.params.id)]));
  if (!f.datos) throw new ErrorApi(404, 'No encontramos a la persona o no tiene permiso para sus documentos');
  if (!f.datos.tipo) throw new ErrorApi(422, 'Su vínculo no tiene un documento previsto');
  return f.datos;
};
// Lo que el formulario completó se guarda en su registro (feligrés, personal, usuario, clero) antes de armar el documento.
const completarDatos = async (req) => {
  const c = req.body?.completar;
  if (!c || typeof c !== 'object') return;
  await enContexto(req.ctx, (cli) => gestionar(cli, 'personal.p_completar_datos_documento', { ...c, id: id(req.params.id) }));
};
const exigirCompletos = (d, o, certificado) => {
  const f = faltantesDocumento(d, o, { certificado });
  if (f.length) throw new ErrorApi(422, `Para generar el documento falta: ${f.join(', ')}.`);
};

// Los datos con que se arma el documento y lo que falta, para que el formulario lo pida.
rutas.get('/personas/:id/datos-documento', async (req, res) => {
  const d = await datosDocumento(req);
  res.json({ ...d, faltan_contrato: faltantesDocumento(d, {}), faltan_certificado: faltantesDocumento(d, {}, { certificado: true }) });
});

// Arma el documento que corresponde al vínculo (contrato de trabajo, servicios eventuales o voluntariado) para firmar.
rutas.post('/personas/:id/documento', async (req, res) => {
  await completarDatos(req);
  const d = await datosDocumento(req);
  const b = req.body ?? {};
  const opciones = {
    firmante: corto(b.firmante, 120) || d.representante, ci_firmante: corto(b.ci_firmante, 30),
    funciones: corto(b.funciones, 600), lugar: corto(b.lugar, 200),
    plazo: b.plazo === 'FIJO' ? 'FIJO' : 'INDEFINIDO', fecha_fin: fecha(b.fecha_fin), motivo_plazo: corto(b.motivo_plazo, 300),
    reembolso: corto(b.reembolso, 200), ciudad_firma: corto(b.ciudad_firma, 80), fecha_firma: fecha(b.fecha_firma),
  };
  if (opciones.fecha_fin && opciones.fecha_fin < String(d.fecha_ingreso).slice(0, 10)) throw new ErrorApi(422, 'La fecha de fin no puede ser anterior a la de ingreso');
  exigirCompletos(d, opciones, false);
  const bytes = await documentoPersonalPdf(d, opciones, { logo: (await datosImpresion(req.ctx.idParroquia)).logo });
  enviarArchivo(res, Buffer.from(bytes), 'application/pdf', `${d.tipo.toLowerCase()}-${id(req.params.id)}.pdf`);
});

// Certificado de trabajo según el vínculo: el tiempo de servicio (hasta la fecha, hasta el retiro o hasta el fin acordado),
// los servicios que presta y el texto que agregue el párroco.
rutas.post('/personas/:id/certificado', async (req, res) => {
  await completarDatos(req);
  const d = await datosDocumento(req);
  const b = req.body ?? {};
  const opciones = {
    firmante: corto(b.firmante, 120) || d.representante, cargo_firmante: corto(b.cargo_firmante, 60),
    funciones: corto(b.funciones, 600), hasta: fecha(b.hasta), con_horario: b.con_horario === true, con_pago: b.con_pago === true,
    texto: corto(b.texto, 2000), ciudad_firma: corto(b.ciudad_firma, 80), fecha_firma: fecha(b.fecha_firma),
  };
  if (opciones.hasta && opciones.hasta < String(d.fecha_ingreso).slice(0, 10)) throw new ErrorApi(422, 'La fecha de fin no puede ser anterior a la de ingreso');
  exigirCompletos(d, opciones, true);
  const bytes = await documentoPersonalPdf(d, opciones, { logo: (await datosImpresion(req.ctx.idParroquia)).logo, certificado: true });
  enviarArchivo(res, Buffer.from(bytes), 'application/pdf', `certificado-${id(req.params.id)}.pdf`);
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
