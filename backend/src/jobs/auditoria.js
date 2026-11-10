import { pool } from '../db/pool.js';
import { borrarArchivo, carpeta } from '../utils/archivos.js';
import { recordarGastosProgramados as recordarGastos, recordarRespaldo } from '../utils/correo.js';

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

// Gastos programados por vencer: un correo por persona con todos; cada vencimiento se avisa una vez.
export const recordarGastosProgramados = async () => {
  try {
    const { rows } = await pool.query('SELECT empresa.f_avisos_gastos_programados() AS r');
    const r = rows[0].r;
    if (!r) return;
    const envios = await Promise.allSettled(r.destinos.map((d) => recordarGastos(d.correo, d.nombre, r.gastos)));
    if (envios.some((e) => e.status === 'fulfilled')) await pool.query('SELECT empresa.f_marcar_avisos_gastos($1)', [r.gastos.map((g) => g.id)]);
  } catch (e) {
    console.error('Gastos programados:', e.message);
  }
};

// Tickets: cierra los resueltos sin respuesta y borra los adjuntos que nunca se enviaron.
export const mantenerTickets = async () => {
  try {
    await pool.query('SELECT empresa.f_cerrar_tickets_resueltos()');
    const { rows } = await pool.query('SELECT archivo FROM empresa.f_adjuntos_vencidos()');
    await Promise.all(rows.map((r) => borrarArchivo(carpeta('soporte', 'adjuntos', r.archivo))));
  } catch (e) {
    console.error('Tickets de soporte:', e.message);
  }
};

const diario = async () => {
  await depurarAuditoria();
  await recordarRespaldos();
  await recordarGastosProgramados();
  await mantenerTickets();
};

export const iniciarDepuracion = () => {
  diario();
  setInterval(diario, INTERVALO_MS).unref();
};
