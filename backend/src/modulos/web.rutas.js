import path from 'node:path';
// Página web de la parroquia: configuración, avisos, fotos, galerías y pedidos (la página pública está en publico.rutas.js).
import express, { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { borrarArchivo, carpeta, enviarArchivo, guardarArchivo, leerArchivo } from '../utils/archivos.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { borrarFotoWeb } from '../jobs/web.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const gestion = (ruta, procedimiento) => rutas.post(ruta, async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, procedimiento, req.body)));
});

rutas.get('/', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT web.f_pagina() AS datos, web.f_pagina_extra() AS extra'));
  if (!f.datos) throw new ErrorApi(403, 'No tiene acceso a la página web de la parroquia');
  res.json({ ...f.datos, ...f.extra });
});

gestion('/pagina', 'web.p_gestion_pagina');
gestion('/pedidos', 'web.p_gestion_pedidos');
gestion('/avisos', 'web.p_gestion_aviso');
gestion('/galerias', 'web.p_gestion_galeria');
gestion('/publicaciones', 'web.p_gestion_publicacion');

// Imagen opcional de un aviso (por ejemplo su afiche). El navegador la achica a WebP; se aceptan también JPG y PNG.
rutas.post('/avisos/:id/foto', express.raw({ type: () => true, limit: '2mb' }), async (req, res) => {
  const a = await guardarArchivo(req.body, ['webp', 'jpg', 'png'], ['web', 'avisos']);
  try {
    const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT web.f_foto_aviso_asociar($1, $2, $3) AS r', [Number(req.params.id) || 0, a.nombre, a.tipo]));
    if (f.r.error) throw new ErrorApi(400, f.r.error);
    if (f.r.antes) await borrarArchivo(path.join(carpeta('web', 'avisos'), path.basename(f.r.antes)));
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
  res.json({ mensaje: 'Imagen guardada' });
});

rutas.post('/avisos/:id/foto/quitar', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT web.f_foto_aviso_asociar($1, NULL, NULL) AS r', [Number(req.params.id) || 0]));
  if (f.r.error) throw new ErrorApi(400, f.r.error);
  if (f.r.antes) await borrarArchivo(path.join(carpeta('web', 'avisos'), path.basename(f.r.antes)));
  res.json({ mensaje: 'Imagen quitada' });
});

rutas.get('/avisos/:id/foto', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM web.f_foto_aviso(NULL, $1)', [Number(req.params.id) || 0]));
  if (!f) throw new ErrorApi(404, 'No encontramos la imagen');
  res.set('Cache-Control', 'private, max-age=600');
  res.type(f.tipo).send(await leerArchivo(['web', 'avisos'], f.archivo));
});

// Foto opcional de una publicación de redes (JPG o PNG de hasta 2 MB).
rutas.post('/publicaciones/:id/foto', express.raw({ type: () => true, limit: '2mb' }), async (req, res) => {
  const a = await guardarArchivo(req.body, ['jpg', 'png'], ['web', 'publicaciones']);
  try {
    const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT web.f_foto_publicacion_asociar($1, $2, $3) AS r', [Number(req.params.id) || 0, a.nombre, a.tipo]));
    if (f.r.error) throw new ErrorApi(400, f.r.error);
    if (f.r.antes) await borrarArchivo(`${carpeta('web', 'publicaciones')}/${f.r.antes}`);
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
  res.json({ mensaje: 'Foto guardada' });
});

rutas.get('/publicaciones/:id/foto', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM web.f_foto_publicacion(NULL, $1)', [Number(req.params.id) || 0]));
  if (!f) throw new ErrorApi(404, 'No encontramos la foto');
  enviarArchivo(res, await leerArchivo(['web', 'publicaciones'], f.archivo), f.tipo, `publicacion-${Number(req.params.id)}.${f.archivo.split('.').pop()}`);
});

// ---------------------------------------------------------------- fotos de la parroquia y de las galerías
// El navegador las achica a WebP antes de subirlas; se aceptan también JPG y PNG de hasta 2 MB.
rutas.post('/fotos', express.raw({ type: () => true, limit: '2mb' }), async (req, res) => {
  const galeria = Number(req.query.galeria) || null;
  const descripcion = String(req.query.descripcion ?? '').slice(0, 200);
  const a = await guardarArchivo(req.body, ['webp', 'jpg', 'png'], ['web', 'fotos', req.ctx.idParroquia]);
  try {
    const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT web.f_foto_agregar($1, $2, $3, $4) AS r', [galeria, a.nombre, a.tipo, descripcion]));
    if (f.r.error) throw new ErrorApi(400, f.r.error);
    res.json({ mensaje: 'Foto subida', id: f.r.id });
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
});

rutas.post('/fotos/:id', async (req, res) => {
  const mover = Math.sign(Number(req.body?.mover) || 0);
  const descripcion = req.body?.descripcion == null ? null : String(req.body.descripcion);
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT web.f_foto_editar($1, $2, $3) AS r', [Number(req.params.id) || 0, descripcion, mover]));
  if (f.r.error) throw new ErrorApi(400, f.r.error);
  res.json({ mensaje: mover ? 'Foto movida' : 'Foto guardada' });
});

rutas.post('/fotos/:id/quitar', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT web.f_foto_quitar($1) AS r', [Number(req.params.id) || 0]));
  if (f.r.error) throw new ErrorApi(400, f.r.error);
  await borrarFotoWeb(f.r.id_parroquia, f.r.archivo);
  res.json({ mensaje: 'Foto quitada' });
});

rutas.get('/fotos/:id', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM web.f_foto_ver($1)', [Number(req.params.id) || 0]));
  if (!f) throw new ErrorApi(404, 'No encontramos la foto');
  res.set('Cache-Control', 'private, max-age=3600');
  res.type(f.tipo).send(await leerArchivo(['web', 'fotos', f.id_parroquia], f.archivo));
});

// ---------------------------------------------------------------- pedidos
gestion('/solicitudes', 'web.p_gestion_solicitud');
// Intención pedida desde la página: se anota en la misa (y se programa la misa particular si hace falta).
gestion('/solicitudes/intencion', 'web.p_registrar_intencion');

rutas.get('/solicitudes/:id/comprobante', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM web.f_comprobante_ver($1)', [Number(req.params.id) || 0]));
  if (!f) throw new ErrorApi(404, 'No encontramos el comprobante');
  enviarArchivo(res, await leerArchivo(['web', 'comprobantes', f.id_parroquia], f.archivo), f.tipo, `comprobante-${Number(req.params.id)}.${f.archivo.split('.').pop()}`);
});
gestion('/directorio', 'web.p_directorio');
