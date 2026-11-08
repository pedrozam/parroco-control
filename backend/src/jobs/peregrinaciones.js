// Registra el cobro de cada mes terminado del servicio de cada viaje y avisa de las cuotas vencidas y de los documentos no entregados.
// Es idempotente: corre al iniciar y cada seis horas (cada cuota se avisa una sola vez).
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { avisarCuotaEquipo, avisarCuotaParticipante, avisarDocumentosPendientes } from '../utils/correo.js';

const INTERVALO_MS = 6 * 60 * 60 * 1000;

// Los avisos llevan nombres cifrados: la consulta corre con la clave maestra, en su propia transacción.
const conClave = async (sql) => {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query("SELECT set_config('pc.clave_maestra', $1, true)", [env.claveMaestra]);
    const { rows: [f] } = await c.query(sql);
    await c.query('COMMIT');
    return f;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
};

export const generarCargos = async () => {
  try {
    await pool.query('SELECT peregrinaciones.f_generar_cargos()');
  } catch (e) {
    console.error('Cobros de peregrinaciones:', e.message);
  }
};

// Cumplida la fecha de una cuota: correo a cada participante que no llegó, y la lista al organizador y a cada
// coordinador (sólo los de su delegación).
export const avisarCuotas = async () => {
  let avisos;
  try {
    ({ avisos } = await conClave('SELECT peregrinaciones.f_avisos_cuotas() AS avisos'));
  } catch (e) {
    console.error('Avisos de cuotas:', e.message);
    return;
  }
  const fallo = (e) => console.error('Aviso de cuota:', e.message);
  for (const a of avisos) {
    for (const p of a.participantes) if (p.correo) await avisarCuotaParticipante(p, a).catch(fallo);
    for (const e of a.equipo) {
      const lista = e.id_delegacion ? a.participantes.filter((p) => p.id_delegacion === e.id_delegacion) : a.participantes;
      if (e.correo && lista.length) await avisarCuotaEquipo(e.correo, e.nombres, a, lista).catch(fallo);
    }
  }
};

// Cumplida la fecha límite de un documento: la lista de quienes no lo entregaron al organizador y a cada coordinador.
export const avisarDocumentos = async () => {
  let avisos;
  try {
    ({ avisos } = await conClave('SELECT peregrinaciones.f_avisos_documentos() AS avisos'));
  } catch (e) {
    console.error('Avisos de documentos:', e.message);
    return;
  }
  for (const a of avisos) {
    for (const e of a.equipo) {
      const lista = e.id_delegacion ? a.participantes.filter((p) => p.id_delegacion === e.id_delegacion) : a.participantes;
      if (e.correo && lista.length) await avisarDocumentosPendientes(e.correo, e.nombres, a, lista).catch((x) => console.error('Aviso de documento:', x.message));
    }
  }
};

const ciclo = async () => {
  await generarCargos();
  await avisarCuotas();
  await avisarDocumentos();
};

export const iniciarPeregrinaciones = () => {
  ciclo();
  setInterval(ciclo, INTERVALO_MS).unref();
};
