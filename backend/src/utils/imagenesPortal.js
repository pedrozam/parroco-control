// Fotos de parroquias del portal: las subidas se guardan en ARCHIVOS_DIR/portal-imagenes con un nombre al azar y la ficha
// está en empresa.imagenes_portal. Las «incluidas» vienen con la página (/img/portal) y no tienen archivo en la API.
// Al quitar una foto se borra su archivo; al arrancar se borran los que quedaron sin ficha. Una ficha sin archivo (por
// ejemplo, tras restaurar un respaldo) no se muestra en el portal.
import { access, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pool } from '../db/pool.js';
import { carpeta } from './archivos.js';

export const SUB_IMAGENES = 'portal-imagenes';
export const DIR_IMAGENES = carpeta(SUB_IMAGENES);
export const NOMBRE_IMAGEN = /^[0-9a-f-]{36}\.(webp|jpg|png)$/;

const existe = (i) => i.incluida || (NOMBRE_IMAGEN.test(String(i.archivo ?? '')) && access(path.join(DIR_IMAGENES, i.archivo)).then(() => true, () => false));

export const borrarImagen = async (archivo) => {
  if (!NOMBRE_IMAGEN.test(String(archivo ?? ''))) return;
  await unlink(path.join(DIR_IMAGENES, archivo)).catch((e) => { if (e.code !== 'ENOENT') console.error(`No se pudo borrar la foto ${archivo}: ${e.message}`); });
};

// Para la administración: marca las que no tienen archivo.
export const marcarImagenesSinArchivo = (imagenes) => Promise.all((imagenes ?? []).map(async (i) => ({ ...i, sin_archivo: !(await existe(i)) })));

// Para el portal: { LUGAR: { muestra, imagenes } } sólo con las que tienen archivo.
export const imagenesConArchivo = async (lugares) => Object.fromEntries(await Promise.all(Object.entries(lugares ?? {}).map(async ([lugar, l]) => {
  const marcadas = await marcarImagenesSinArchivo(l.imagenes);
  return [lugar, { ...l, imagenes: marcadas.filter((i) => !i.sin_archivo).map(({ sin_archivo: _, ...i }) => i) }];
})));

export const limpiarImagenesHuerfanas = async () => {
  const nombres = await readdir(DIR_IMAGENES).catch(() => []);
  if (!nombres.length) return;
  const registrados = new Set((await pool.query('SELECT empresa.f_archivos_imagenes() AS a')).rows.map((r) => r.a));
  for (const n of nombres) if (!registrados.has(n)) await unlink(path.join(DIR_IMAGENES, n)).catch(() => {});
};
