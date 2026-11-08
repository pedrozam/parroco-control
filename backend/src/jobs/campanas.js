// Libera cada cinco minutos los tickets reservados en línea cuyo plazo para subir el comprobante ya pasó.
import { pool } from '../db/pool.js';

const INTERVALO_MS = 5 * 60 * 1000;

export const vencerReservas = async () => {
  try {
    await pool.query('SELECT campanas.f_vencer_reservas()');
  } catch (e) {
    console.error('Reservas de campañas:', e.message);
  }
};

export const iniciarCampanas = () => {
  setInterval(vencerReservas, INTERVALO_MS).unref();
};
