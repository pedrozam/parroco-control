import { pool } from '../db/pool.js';
import { env } from '../config/env.js';

const INTERVALO_MS = 30000;
let enCurso = false;

const lote = async (idRotacion) => {
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query(`SELECT set_config('pc.clave_maestra', $1, true)`, [env.claveMaestra]);
    const { rows } = await cliente.query('CALL parroquia.p_rotacion_lote($1)', [idRotacion]);
    await cliente.query('COMMIT');
    return rows[0].terminado;
  } catch (e) {
    await cliente.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    cliente.release();
  }
};

// Cada lote es una transacción corta: otras operaciones pueden intercalarse, y si el proceso se
// detiene la siguiente pasada continúa con las filas que aún tengan la versión anterior.
export const procesarRotaciones = async () => {
  if (enCurso) return;
  enCurso = true;
  try {
    const { rows } = await pool.query('SELECT parroquia.f_rotaciones_por_procesar() AS id');
    for (const { id } of rows) {
      try {
        while (!(await lote(id)));
      } catch (e) {
        console.error(`Rotación ${id}:`, e.message);
        await pool.query('SELECT parroquia.f_registrar_fallo_rotacion($1, $2)', [id, e.message]);
      }
    }
  } catch (e) {
    console.error('Proceso de rotación:', e.message);
  } finally {
    enCurso = false;
  }
};

export const iniciarRotaciones = () => setInterval(procesarRotaciones, INTERVALO_MS).unref();
