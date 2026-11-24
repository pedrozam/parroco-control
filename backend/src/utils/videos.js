// Archivos de los videos del portal: se guardan en ARCHIVOS_DIR/videos con un nombre al azar; la ficha está en
// empresa.videos_portal. Al eliminar un video se borra el archivo, y al arrancar se borran los que quedaron sin ficha.
// Los respaldos no incluyen esta carpeta: un video cuya ficha existe sin archivo no se muestra en el portal.
import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { access, mkdir, readdir, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { ErrorApi } from './ErrorApi.js';

export const DIR_VIDEOS = path.resolve(env.archivosDir, 'videos');
export const NOMBRE_VIDEO = /^[0-9a-f-]{36}\.(mp4|webm)$/;
const TIPOS = { mp4: 'video/mp4', webm: 'video/webm' };
const mb = (bytes) => Math.round(bytes / 1048576);

// El formato se reconoce por los primeros bytes, no por lo que diga el navegador.
const formatoDe = (cabecera) => {
  if (cabecera.length >= 12 && cabecera.toString('latin1', 4, 8) === 'ftyp') return 'mp4';
  if (cabecera.length >= 4 && cabecera.readUInt32BE(0) === 0x1a45dfa3) return 'webm';
  return null;
};

// Guarda el cuerpo de la petición en el disco sin cargarlo en memoria, cortando si pasa del máximo.
export const recibirVideo = async (req, maxBytes, formatos) => {
  const declarado = Number(req.get('content-length'));
  if (!declarado) throw new ErrorApi(411, 'No llegó el video');
  if (declarado > maxBytes) throw new ErrorApi(413, `El video pasa de ${mb(maxBytes)} MB`);
  await mkdir(DIR_VIDEOS, { recursive: true });
  const temporal = path.join(DIR_VIDEOS, `${randomUUID()}.parcial`);
  let total = 0;
  let cabecera = Buffer.alloc(0);
  const contador = new Transform({
    transform(trozo, _c, listo) {
      total += trozo.length;
      if (total > maxBytes) return listo(new ErrorApi(413, `El video pasa de ${mb(maxBytes)} MB`));
      if (cabecera.length < 16) cabecera = Buffer.concat([cabecera, trozo]).subarray(0, 16);
      return listo(null, trozo);
    },
  });
  try {
    await pipeline(req, contador, createWriteStream(temporal, { flags: 'wx' }));
  } catch (e) {
    await unlink(temporal).catch(() => {});
    throw e instanceof ErrorApi ? e : new ErrorApi(400, 'La subida del video se interrumpió. Intente de nuevo');
  }
  const formato = formatoDe(cabecera);
  if (!formato || !formatos.includes(formato)) {
    await unlink(temporal).catch(() => {});
    throw new ErrorApi(400, `El archivo no es un video ${formatos.map((f) => f.toUpperCase()).join(' o ')}`);
  }
  const archivo = `${randomUUID()}.${formato}`;
  await rename(temporal, path.join(DIR_VIDEOS, archivo));
  return { archivo, tipo: TIPOS[formato], tamano: total };
};

export const borrarVideo = async (archivo) => {
  if (!NOMBRE_VIDEO.test(String(archivo ?? ''))) return;
  await unlink(path.join(DIR_VIDEOS, archivo)).catch((e) => { if (e.code !== 'ENOENT') console.error(`No se pudo borrar el video ${archivo}: ${e.message}`); });
};

const existe = (archivo) => NOMBRE_VIDEO.test(String(archivo ?? '')) && access(path.join(DIR_VIDEOS, archivo)).then(() => true, () => false);

// Marca las versiones (horizontal o vertical) cuya ficha existe pero el archivo no (por ejemplo, tras restaurar un respaldo).
export const marcarVideosSinArchivo = (videos) => Promise.all((videos ?? []).map(async (v) => ({
  ...v,
  archivos: Object.fromEntries(await Promise.all(Object.entries(v.archivos ?? {}).map(async ([formato, a]) => [formato, { ...a, sin_archivo: !(await existe(a.archivo)) }]))),
})));

// Para el portal: sólo las versiones que tienen archivo, y sólo los videos que conservan alguna.
export const videosConArchivo = async (videos) => (await marcarVideosSinArchivo(videos))
  .map((v) => ({ ...v, archivos: Object.fromEntries(Object.entries(v.archivos).filter(([, a]) => !a.sin_archivo).map(([f, { sin_archivo: _, ...a }]) => [f, a])) }))
  .filter((v) => Object.keys(v.archivos).length);

// Borra los archivos sin ficha (subidas cortadas o fichas eliminadas con la API caída).
export const limpiarVideosHuerfanos = async () => {
  const nombres = await readdir(DIR_VIDEOS).catch(() => []);
  if (!nombres.length) return;
  const registrados = new Set((await pool.query('SELECT empresa.f_archivos_videos() AS a')).rows.map((r) => r.a));
  for (const n of nombres) if (!registrados.has(n)) await unlink(path.join(DIR_VIDEOS, n)).catch(() => {});
};
