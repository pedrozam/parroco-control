import { pool } from '../db/pool.js';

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

export const iniciarDepuracion = () => {
  depurarAuditoria();
  setInterval(depurarAuditoria, INTERVALO_MS).unref();
};
