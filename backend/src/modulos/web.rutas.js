// Página web de la parroquia: configuración, avisos y solicitudes (la página pública está en publico.rutas.js).
import express, { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { borrarArchivo, carpeta, enviarArchivo, guardarArchivo, leerArchivo } from '../utils/archivos.js';
import { ErrorApi } from '../utils/ErrorApi.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const gestion = (ruta, procedimiento) => rutas.post(ruta, async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, procedimiento, req.body)));
});

rutas.get('/', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT web.f_pagina() AS datos'));
  if (!f.datos) throw new ErrorApi(403, 'No tiene acceso a la página web de la parroquia');
  res.json(f.datos);
});

gestion('/pagina', 'web.p_gestion_pagina');
gestion('/avisos', 'web.p_gestion_aviso');
gestion('/publicaciones', 'web.p_gestion_publicacion');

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
gestion('/solicitudes', 'web.p_gestion_solicitud');
gestion('/directorio', 'web.p_directorio');
