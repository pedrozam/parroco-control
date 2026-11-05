import { pool } from './pool.js';
import { env } from '../config/env.js';
import { ErrorApi } from '../utils/ErrorApi.js';

// Toda operación con datos corre en una transacción con su contexto fijado: RLS lo lee para aislar
// parroquias, y la clave maestra queda limitada a esa transacción.
export const enContexto = async ({ idUsuario, idParroquia = null }, fn) => {
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const { rows } = await cliente.query(
      `SELECT workflow.f_establecer_contexto($1, $2) AS ok, set_config('pc.clave_maestra', $3, true)`,
      [idUsuario, idParroquia, env.claveMaestra],
    );
    if (!rows[0].ok) throw new ErrorApi(403, 'No tiene acceso a esta parroquia');
    const resultado = await fn(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (e) {
    await cliente.query(e.confirmar ? 'COMMIT' : 'ROLLBACK').catch(() => {});
    throw e;
  } finally {
    cliente.release();
  }
};

export const filas = async (cliente, sql, valores = []) => (await cliente.query(sql, valores)).rows;

// -2: código de confirmación inválido. -3: posible duplicado que el usuario debe confirmar.
const CODIGOS_RECHAZO = { '-2': 422, '-3': 409 };

// Llama a un procedimiento de gestión. Un rechazo del procedimiento no escribió datos de negocio,
// así que se confirma: de ese modo cuenta, por ejemplo, el intento fallido de un código.
export const gestionar = async (cliente, procedimiento, datos) => {
  // Con la suscripción vencida o suspendida la parroquia sólo consulta; la base dice el motivo.
  const [{ bloqueo }] = (await cliente.query('SELECT empresa.f_bloqueo_escritura($1) AS bloqueo', [procedimiento])).rows;
  if (bloqueo) throw new ErrorApi(403, bloqueo);
  const { rows } = await cliente.query(`CALL ${procedimiento}($1)`, [JSON.stringify(datos)]);
  const r = rows[0];
  if (!r.correcto) throw new ErrorApi(CODIGOS_RECHAZO[r.codigoresultado] ?? 400, r.notificacion, { confirmar: true });
  return { mensaje: r.notificacion, codigo: r.codigoresultado, id: r.datoadicional };
};
