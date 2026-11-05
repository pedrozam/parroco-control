// Inmuebles, ambientes, activos fijos y mejoras (módulo adicional "Inmuebles y activos").
import express, { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { borrarArchivo, carpeta, enviarArchivo, guardarArchivo, leerArchivo } from '../utils/archivos.js';
import { ErrorApi } from '../utils/ErrorApi.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const id = (v) => Number(v) || 0;
const crudo = express.raw({ type: () => true, limit: '5mb' });
const partes = (req, sub) => ['bienes', req.ctx.idParroquia, sub];

const lista = (ruta, sql) => rutas.get(ruta, async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, sql)) });
});
const uno = (ruta, funcion, mensaje) => rutas.get(ruta, async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, `SELECT ${funcion}($1) AS datos`, [id(req.params.id)]));
  if (!f.datos) throw new ErrorApi(404, mensaje);
  res.json(f.datos);
});
const gestion = (ruta, procedimiento) => rutas.post(ruta, async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, procedimiento, req.body)));
});
// Guarda el archivo y llama al procedimiento; si la base lo rechaza, el archivo se borra.
const conArchivo = async (req, permitidos, sub, fn) => {
  const a = await guardarArchivo(req.body, permitidos, partes(req, sub));
  try {
    return await fn(a);
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
};

rutas.get('/parametros', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT bienes.f_parametros() AS datos'));
  if (!f.datos) throw new ErrorApi(403, 'No tiene acceso a los bienes de la parroquia');
  res.json(f.datos);
});

lista('/inmuebles', 'SELECT * FROM bienes.f_listar_inmuebles()');
uno('/inmuebles/:id', 'bienes.f_inmueble', 'No encontramos el inmueble');
gestion('/inmuebles', 'bienes.p_gestion_inmueble');
gestion('/ambientes', 'bienes.p_gestion_ambiente');
lista('/activos', 'SELECT * FROM bienes.f_listar_activos()');
uno('/activos/:id', 'bienes.f_activo', 'No encontramos el activo');
gestion('/activos', 'bienes.p_gestion_activo');
lista('/mejoras', 'SELECT * FROM bienes.f_listar_mejoras()');
uno('/mejoras/:id', 'bienes.f_mejora', 'No encontramos la mejora');
gestion('/mejoras', 'bienes.p_gestion_mejora');
gestion('/pagos', 'bienes.p_gestion_pago_mejora');
gestion('/documentos/accion', 'bienes.p_gestion_documento');
gestion('/cotizaciones/accion', 'bienes.p_gestion_cotizacion');

// Documento legal de un inmueble: el archivo llega como cuerpo y los datos en la dirección.
rutas.post('/documentos', crudo, async (req, res) => {
  const { id_inmueble: inmueble, tipo, descripcion } = req.query;
  res.json(await conArchivo(req, ['pdf', 'jpg', 'png'], 'documentos', (a) => enContexto(req.ctx, (c) => gestionar(c, 'bienes.p_gestion_documento', {
    transaccion: 'SUBIR_DOCUMENTO', id_inmueble: inmueble, tipo, descripcion, archivo: a.nombre, tipo_archivo: a.tipo,
  }))));
});

// Cotización, con o sin archivo.
rutas.post('/cotizaciones', crudo, async (req, res) => {
  const registrar = (a) => enContexto(req.ctx, (c) => gestionar(c, 'bienes.p_gestion_cotizacion', {
    ...req.query, transaccion: 'REGISTRAR_COTIZACION', archivo: a?.nombre, tipo_archivo: a?.tipo,
  }));
  res.json(Buffer.isBuffer(req.body) && req.body.length ? await conArchivo(req, ['pdf', 'jpg', 'png'], 'cotizaciones', registrar) : await registrar(null));
});

rutas.post('/fotos', crudo, async (req, res) => {
  await conArchivo(req, ['jpg', 'png'], 'fotos', async (a) => {
    const [{ error }] = await enContexto(req.ctx, (c) => filas(c, 'SELECT bienes.f_agregar_foto($1, $2, $3, $4) AS error',
      [Number(req.query.id_inmueble) || null, Number(req.query.id_activo) || null, a.nombre, a.tipo]));
    if (error) throw new ErrorApi(400, error);
  });
  res.json({ mensaje: 'Foto agregada' });
});

rutas.post('/fotos/:id/quitar', async (req, res) => {
  const [{ archivo }] = await enContexto(req.ctx, (c) => filas(c, 'SELECT bienes.f_quitar_foto($1) AS archivo', [id(req.params.id)]));
  if (!archivo) throw new ErrorApi(404, 'No encontramos la foto');
  await borrarArchivo(`${carpeta(...partes(req, 'fotos'))}/${archivo}`);
  res.json({ mensaje: 'Foto quitada' });
});

const SUBCARPETA = { documento: 'documentos', foto: 'fotos', cotizacion: 'cotizaciones' };
rutas.get('/archivos/:que/:id', async (req, res) => {
  const sub = SUBCARPETA[req.params.que];
  if (!sub) throw new ErrorApi(404, 'Recurso no encontrado');
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM bienes.f_archivo($1, $2)', [req.params.que, id(req.params.id)]));
  if (!f) throw new ErrorApi(404, 'No encontramos el archivo');
  if (req.params.que === 'foto') res.set('Cache-Control', 'private, max-age=600');
  const bytes = await leerArchivo(partes(req, sub), f.archivo);
  if (req.params.que === 'foto') res.type(f.tipo).send(bytes);
  else enviarArchivo(res, bytes, f.tipo, `${req.params.que}-${id(req.params.id)}.${f.archivo.split('.').pop()}`);
});
