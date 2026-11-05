import { pool } from '../db/pool.js';
import { recordarVencimiento } from '../utils/correo.js';

const INTERVALO_MS = 6 * 60 * 60 * 1000;

// Avisa a cada párroco antes y después del vencimiento. Cada aviso se marca sólo si el correo salió,
// así el siguiente intento lo vuelve a probar.
export const enviarRecordatorios = async () => {
  try {
    const { rows } = await pool.query('SELECT * FROM empresa.f_recordatorios_pendientes()');
    for (const r of rows) {
      try {
        await recordarVencimiento(r);
        await pool.query('SELECT empresa.f_marcar_recordatorio($1, $2, $3)', [r.id_suscripcion, r.vence, r.tipo]);
      } catch (e) {
        console.error(`Recordatorio de la suscripción ${r.id_suscripcion}: ${e.message}`);
      }
    }
  } catch (e) {
    console.error('Recordatorios de suscripción:', e.message);
  }
};

export const iniciarRecordatorios = () => {
  enviarRecordatorios();
  setInterval(enviarRecordatorios, INTERVALO_MS).unref();
};
