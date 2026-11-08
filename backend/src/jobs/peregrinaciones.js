// Registra el cobro de cada mes terminado del servicio de cada viaje y avisa de las cuotas vencidas del plan de pagos.
// Es idempotente: corre al iniciar y cada seis horas (cada cuota se avisa una sola vez).
import { pool } from '../db/pool.js';
import { avisarCuotaEquipo, avisarCuotaParticipante } from '../utils/correo.js';

const INTERVALO_MS = 6 * 60 * 60 * 1000;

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
    ({ rows: [{ avisos }] } = await pool.query('SELECT peregrinaciones.f_avisos_cuotas() AS avisos'));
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

const ciclo = async () => {
  await generarCargos();
  await avisarCuotas();
};

export const iniciarPeregrinaciones = () => {
  ciclo();
  setInterval(ciclo, INTERVALO_MS).unref();
};
