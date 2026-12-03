import pg from 'pg';
import { env } from '../config/env.js';
import { ErrorApi } from '../utils/ErrorApi.js';

// Conexiones a la base de auditoría. Pocas: el traslado es de a una tanda y la consulta es ocasional.
const conexion = (rol) => ({ host: env.auditoria.host, port: env.auditoria.port, database: env.auditoria.database, ...rol, idleTimeoutMillis: 30000 });
export const escritor = new pg.Pool({ ...conexion(env.auditoria.escritor), max: 2 });
export const lector = new pg.Pool({ ...conexion(env.auditoria.lector), max: 3 });
for (const p of [escritor, lector]) p.on('error', (e) => console.error('Auditoría, conexión inactiva:', e.message));

export const NO_DISPONIBLE = 'La auditoría no está disponible en este momento. Intente más tarde.';

// Lee como pc_aud_lector con el alcance que decidió la base oficial: { alcance: 'EMPRESA' | 'PARROQUIA', parroquia,
// usuarios }. La seguridad por fila de la base de auditoría no deja ver otra cosa aunque la consulta lo pida.
// Si la base de auditoría no responde, 503 con un mensaje para el usuario.
export const leerAuditoria = async ({ alcance, parroquia = null, usuarios = [] }, sql, valores) => {
  let c;
  try {
    c = await lector.connect();
  } catch (e) {
    console.error('Auditoría no disponible:', e.message);
    throw new ErrorApi(503, NO_DISPONIBLE);
  }
  try {
    await c.query('BEGIN READ ONLY');
    await c.query(`SELECT set_config('aud.alcance', $1, true), set_config('aud.id_parroquia', $2, true), set_config('aud.usuarios', $3, true)`,
      [alcance ?? '', parroquia === null ? '' : String(parroquia), usuarios.map(Number).filter(Number.isInteger).join(',')]);
    const { rows } = await c.query(sql, valores);
    await c.query('COMMIT');
    return rows[0].r;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
};

// El alcance que devuelve workflow.f_consulta_auditoria, en la forma que espera leerAuditoria.
export const alcanceDe = (d) => ({ alcance: d.alcance, parroquia: d.alcance === 'PARROQUIA' ? d.id_parroquia : null, usuarios: d.usuarios ?? [] });
