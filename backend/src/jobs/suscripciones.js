import { pool } from '../db/pool.js';
import { avisarSuspensionExtraEmpresa, recordarServicioExtra, recordarVencimiento } from '../utils/correo.js';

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

// Servicios extra: el aviso se marca sólo si salió al menos un correo a la parroquia, así se reintenta. El de suspensión
// también va a la empresa.
export const enviarAvisosExtra = async () => {
  try {
    const { rows } = await pool.query('SELECT * FROM empresa.f_avisos_extra_pendientes()');
    for (const a of rows) {
      const envios = await Promise.allSettled(a.destinos.map((d) => recordarServicioExtra(d.correo, d.nombre, a)));
      if (!envios.some((e) => e.status === 'fulfilled')) {
        console.error(`Aviso de servicio extra (cuota ${a.id_cuota}): no salió ningún correo`);
        continue;
      }
      if (a.tipo === 'SUSPENDIDO') await avisarSuspensionExtraEmpresa(a).catch((e) => console.error(`Aviso a la empresa: ${e.message}`));
      await pool.query('SELECT empresa.f_marcar_aviso_extra($1, $2)', [a.id_cuota, a.tipo]);
    }
  } catch (e) {
    console.error('Avisos de servicios extra:', e.message);
  }
};

const ciclo = async () => {
  await enviarRecordatorios();
  await enviarAvisosExtra();
};

export const iniciarRecordatorios = () => {
  ciclo();
  setInterval(ciclo, INTERVALO_MS).unref();
};
