import { pool } from '../db/pool.js';
import { enviarAvisoMasivo } from '../utils/correo.js';

const INTERVALO_MS = 5 * 60 * 1000;
let enCurso = false;

// Cada 5 minutos: los avisos que ya tocan quedan con sus destinatarios y sale una tanda de correos. Un correo que falla
// queda anotado con su error y no se reintenta: el aviso igual se ve en Inicio.
export const enviarTandaAvisos = async () => {
  if (enCurso) return;
  enCurso = true;
  try {
    const { rows } = await pool.query('SELECT * FROM empresa.f_tanda_avisos()');
    for (const a of rows) {
      let error = null;
      try {
        await enviarAvisoMasivo(a.correo, a.nombres, a.titulo, a.mensaje);
      } catch (e) {
        error = e.message || 'No se pudo enviar';
      }
      await pool.query('SELECT empresa.f_marcar_correo_aviso($1, $2, $3)', [a.id_aviso, a.id_usuario, error]);
    }
  } catch (e) {
    console.error('Avisos masivos:', e.message);
  } finally {
    enCurso = false;
  }
};

export const iniciarAvisos = () => {
  enviarTandaAvisos();
  setInterval(enviarTandaAvisos, INTERVALO_MS).unref();
};
