// Fotos de la página parroquial: las de galerías que terminaron o se retiraron hace más de 30 días se borran del disco;
// al arrancar se borran también los archivos que quedaron sin ficha.
import { readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pool } from '../db/pool.js';
import { carpeta } from '../utils/archivos.js';

export const DIR_FOTOS_WEB = carpeta('web', 'fotos');
const INTERVALO_MS = 12 * 60 * 60 * 1000;

const borrar = (ruta) => unlink(ruta).catch((e) => { if (e.code !== 'ENOENT') console.error(`No se pudo borrar ${ruta}: ${e.message}`); });

export const borrarFotoWeb = (idParroquia, archivo) => borrar(path.join(DIR_FOTOS_WEB, String(Number(idParroquia)), path.basename(String(archivo))));

export const borrarFotosVencidas = async () => {
  try {
    const { rows } = await pool.query('SELECT * FROM web.f_fotos_vencidas()');
    for (const f of rows) await borrarFotoWeb(f.id_parroquia, f.archivo);
    if (rows.length) console.log(`Fotos de galerías vencidas borradas: ${rows.length}`);
  } catch (e) {
    console.error('Fotos de galerías vencidas:', e.message);
  }
};

const borrarHuerfanas = async () => {
  try {
    const parroquias = await readdir(DIR_FOTOS_WEB).catch(() => []);
    if (!parroquias.length) return;
    const registradas = new Set((await pool.query('SELECT web.f_archivos_fotos() AS a')).rows.map((r) => r.a));
    for (const p of parroquias) {
      for (const n of await readdir(path.join(DIR_FOTOS_WEB, p)).catch(() => [])) {
        if (!registradas.has(n)) await borrar(path.join(DIR_FOTOS_WEB, p, n));
      }
    }
  } catch (e) {
    console.error('Fotos sin ficha:', e.message);
  }
};

export const iniciarFotosWeb = () => {
  borrarHuerfanas().then(borrarFotosVencidas);
  setInterval(borrarFotosVencidas, INTERVALO_MS).unref();
};
