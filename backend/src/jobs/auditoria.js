import { pool } from '../db/pool.js';
import { recordarRespaldo } from '../utils/correo.js';

const INTERVALO_MS = 24 * 60 * 60 * 1000;

// Borra la auditoría y los ingresos más antiguos que el plazo de AUDITORIA_RETENCION_DIAS.
export const depurarAuditoria = async () => {
  try {
    const { rows } = await pool.query('SELECT workflow.f_depurar_auditoria() AS n');
    if (rows[0].n) console.log(`Auditoría: se borraron ${rows[0].n} registros antiguos`);
  } catch (e) {
    console.error('Depurar auditoría:', e.message);
  }
};

// Si nadie descargó el respaldo en RESPALDO_DIAS_RECORDATORIO días, avisa a los Superadministradores. Se marca si salió
// al menos un correo.
export const recordarRespaldos = async () => {
  try {
    const { rows } = await pool.query('SELECT empresa.f_recordatorio_respaldo() AS r');
    const r = rows[0].r;
    if (!r) return;
    const envios = await Promise.allSettled(r.destinos.map((d) => recordarRespaldo(d.correo, d.nombre, r.dias)));
    if (envios.some((e) => e.status === 'fulfilled')) await pool.query('SELECT empresa.f_marcar_recordatorio_respaldo()');
  } catch (e) {
    console.error('Recordatorio de respaldo:', e.message);
  }
};

const diario = async () => {
  await depurarAuditoria();
  await recordarRespaldos();
};

export const iniciarDepuracion = () => {
  diario();
  setInterval(diario, INTERVALO_MS).unref();
};
