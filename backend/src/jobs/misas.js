import { pool } from '../db/pool.js';

const INTERVALO_MS = 6 * 60 * 60 * 1000;

// Los horarios generan misas hasta N meses adelante; con el paso de los días hay que extender esa ventana.
export const extenderMisas = async () => {
  try {
    const { rows } = await pool.query('SELECT misas.f_extender_horarios() AS n');
    if (rows[0].n) console.log(`Misas programadas desde los horarios: ${rows[0].n}`);
  } catch (e) {
    console.error('Extensión de horarios de misa:', e.message);
  }
};

export const iniciarMisas = () => {
  extenderMisas();
  setInterval(extenderMisas, INTERVALO_MS).unref();
};
