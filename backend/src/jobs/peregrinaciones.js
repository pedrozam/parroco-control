// Registra el cobro de cada mes terminado del servicio de cada viaje. Es idempotente: corre al iniciar y cada seis horas.
import { pool } from '../db/pool.js';

const INTERVALO_MS = 6 * 60 * 60 * 1000;

export const generarCargos = async () => {
  try {
    await pool.query('SELECT peregrinaciones.f_generar_cargos()');
  } catch (e) {
    console.error('Cobros de peregrinaciones:', e.message);
  }
};

export const iniciarPeregrinaciones = () => {
  generarCargos();
  setInterval(generarCargos, INTERVALO_MS).unref();
};
