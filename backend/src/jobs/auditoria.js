import pg from 'pg';
import { env } from '../config/env.js';
import { escritor } from '../db/auditoria.js';
import { pool } from '../db/pool.js';
import { borrarArchivo, carpeta } from '../utils/archivos.js';
import { avisarAuditoriaAtrasada, recordarGastosProgramados as recordarGastos, recordarRespaldo } from '../utils/correo.js';

const INTERVALO_MS = 24 * 60 * 60 * 1000;
const LOTE = 500;
const REVISION_MS = 30 * 1000;
const ATRASO_MINUTOS = 60;

// ---------------------------------------------------------------- traslado a la base de auditoría
// Los triggers escriben en la bandeja de la base oficial. Esto lleva cada tanda a la base de auditoría (que la
// encadena con hashes) y, ya confirmada allá, la borra de la bandeja. Si falla a medio camino, la tanda se vuelve a
// enviar y la base de auditoría omite lo que ya tenía.
const tanda = async () => {
  const { rows } = await pool.query('SELECT workflow.f_auditoria_por_trasladar($1) AS r', [LOTE]);
  const { cambios, ingresos, borrados } = rows[0].r;
  if (!cambios.length && !ingresos.length && !borrados.length) return false;
  const c = await escritor.connect();
  try {
    await c.query('BEGIN');
    if (cambios.length) await c.query('SELECT auditoria.f_registrar_cambios($1)', [JSON.stringify(cambios)]);
    if (ingresos.length) await c.query('SELECT auditoria.f_registrar_ingresos($1)', [JSON.stringify(ingresos)]);
    // Después de los cambios: lo que borra un reinicio puede venir en esta misma tanda.
    for (const b of borrados) await c.query('SELECT auditoria.f_borrar_cambios($1)', [b]);
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
  await pool.query('SELECT workflow.f_auditoria_trasladada($1)', [{
    cambios: cambios.map((x) => x.id_auditoria), ingresos: ingresos.map((x) => x.id_acceso_log), borrados: borrados.map((x) => x.id_borrado),
  }]);
  return true;
};

let ocupado = false;
let otraVez = false;
let ultimoError = null;

export const trasladarAuditoria = async () => {
  if (ocupado) {
    otraVez = true;
    return;
  }
  ocupado = true;
  try {
    do {
      otraVez = false;
      while (await tanda());
    } while (otraVez);
    if (ultimoError) console.log('Auditoría: el traslado volvió a funcionar');
    ultimoError = null;
  } catch (e) {
    // Mientras la base de auditoría no responda, se registra una vez y se reintenta en la próxima revisión.
    if (e.message !== ultimoError) console.error('Traslado de la auditoría:', e.message);
    ultimoError = e.message;
  } finally {
    ocupado = false;
  }
};

// Escucha el aviso de la base oficial para trasladar en cuanto se confirma un cambio. Si la conexión se corta,
// vuelve a escuchar; mientras tanto, la revisión periódica no deja nada atrás.
const escuchar = async () => {
  const c = new pg.Client(env.db);
  let caida = false;
  const reintentar = () => {
    if (caida) return;
    caida = true;
    c.end().catch(() => {});
    setTimeout(escuchar, REVISION_MS).unref();
  };
  c.on('error', reintentar);
  c.on('end', reintentar);
  c.on('notification', () => { trasladarAuditoria(); });
  try {
    await c.connect();
    await c.query('LISTEN pc_auditoria');
    trasladarAuditoria();
  } catch {
    reintentar();
  }
};

// Si lo pendiente lleva más de una hora sin trasladarse, avisa a los Superadministradores una vez al día.
let ultimoAviso = 0;
export const revisarAtraso = async () => {
  try {
    if (Date.now() - ultimoAviso < INTERVALO_MS) return;
    const { rows } = await pool.query('SELECT workflow.f_auditoria_atrasada($1) AS r', [ATRASO_MINUTOS]);
    const r = rows[0].r;
    if (!r) return;
    const envios = await Promise.allSettled(r.destinos.map((d) => avisarAuditoriaAtrasada(d.correo, d.nombre, r.pendientes, r.desde)));
    if (envios.some((e) => e.status === 'fulfilled')) ultimoAviso = Date.now();
  } catch (e) {
    console.error('Aviso de auditoría atrasada:', e.message);
  }
};

// Borra en la base de auditoría lo más antiguo que AUDITORIA_RETENCION_DIAS (Administración > Configuración).
export const depurarAuditoria = async () => {
  try {
    const { rows: [{ dias }] } = await pool.query('SELECT workflow.f_retencion_dias() AS dias');
    const { rows } = await escritor.query('SELECT auditoria.f_depurar($1) AS n', [dias]);
    if (rows[0].n) console.log(`Auditoría: se borraron ${rows[0].n} registros antiguos`);
  } catch (e) {
    console.error('Depurar auditoría:', e.message);
  }
};

// Guarda en la base oficial el último eslabón de cada cadena: quien rehiciera la cadena de la base de auditoría
// tendría que cambiar también estos sellos.
export const sellarAuditoria = async () => {
  try {
    const { rows } = await escritor.query('SELECT auditoria.f_sello() AS s');
    await pool.query('SELECT workflow.f_sellar_auditoria($1)', [JSON.stringify(rows[0].s)]);
  } catch (e) {
    console.error('Sello de la auditoría:', e.message);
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
  await trasladarAuditoria();
  await depurarAuditoria();
  await sellarAuditoria();
  await recordarRespaldos();
  await recordarGastosProgramados();
  await mantenerTickets();
};

export const iniciarDepuracion = () => {
  escuchar();
  setInterval(trasladarAuditoria, REVISION_MS).unref();
  setInterval(revisarAtraso, 60 * 60 * 1000).unref();
  diario();
  setInterval(diario, INTERVALO_MS).unref();
};
