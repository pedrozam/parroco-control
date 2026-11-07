// Escribe en Google Calendar el calendario de cada usuario conectado. Cada minuto toma las conexiones con cambios
// (los marca la base) o sin repaso reciente, y escribe sólo la diferencia con lo que ya está en Google.
import { pool } from '../db/pool.js';
import { enContexto, filas } from '../db/contexto.js';
import { googleConfigurado, descifrarToken, tokenAcceso, crearEvento, cambiarEvento, borrarEvento, cuerpoEvento, huella, ErrorGoogle } from '../utils/google.js';

const INTERVALO_MS = 60 * 1000;
const EN_PARALELO = 4;

// Corre las tareas de a pocas para no pasar el límite de Google.
const enTandas = async (tareas) => {
  for (let i = 0; i < tareas.length; i += EN_PARALELO) await Promise.all(tareas.slice(i, i + EN_PARALELO).map((t) => t()));
};

// Una sola pasada a la vez por conexión: dos pasadas juntas crearían el mismo evento dos veces.
const enCurso = new Map();
export const sincronizarConexion = (con) => {
  const k = `${con.id_usuario}-${con.id_parroquia}`;
  const siguiente = (enCurso.get(k) ?? Promise.resolve()).catch(() => {}).then(() => pasada(con));
  enCurso.set(k, siguiente);
  return siguiente.finally(() => { if (enCurso.get(k) === siguiente) enCurso.delete(k); });
};

const pasada = async ({ id_usuario: idUsuario, id_parroquia: idParroquia }) => {
  const ctx = { idUsuario, idParroquia };
  const inicio = new Date();
  const [{ plan }] = await enContexto(ctx, (c) => filas(c, 'SELECT pastoral.f_google_plan() AS plan'));
  if (!plan) return;
  const cambios = { escritos: [], borrados: [] };
  let error = null;
  let grave = false;
  try {
    const acceso = await tokenAcceso(descifrarToken(plan.token));
    const cal = plan.id_calendario;
    const escritos = new Map(plan.escritos.map((x) => [x.clave, x]));
    const tareas = [];
    const vistos = new Set();
    for (const e of plan.eventos) {
      vistos.add(e.clave);
      const cuerpo = cuerpoEvento(e);
      const h = huella(cuerpo);
      const previo = escritos.get(e.clave);
      if (previo?.huella === h) continue;
      tareas.push(async () => {
        let id = previo?.id_google;
        if (id) {
          try {
            await cambiarEvento(acceso, cal, id, cuerpo);
          } catch (err) {
            if (err.estado !== 404 && err.estado !== 410) throw err;
            id = null; // lo borraron en Google: se vuelve a crear
          }
        }
        if (!id) id = await crearEvento(acceso, cal, cuerpo);
        cambios.escritos.push({ clave: e.clave, id_google: id, huella: h, inicio: String(e.inicio).slice(0, 19) });
      });
    }
    // Lo que ya no está (cancelado, cambiado de alcance) se borra, salvo lo que quedó atrás de la ventana.
    for (const x of plan.escritos) {
      if (vistos.has(x.clave) || String(x.inicio).slice(0, 10) < plan.desde) continue;
      tareas.push(async () => { await borrarEvento(acceso, cal, x.id_google); cambios.borrados.push(x.clave); });
    }
    await enTandas(tareas);
  } catch (e) {
    grave = e instanceof ErrorGoogle ? e.grave || e.estado === 404 : false;
    error = { 404: 'El calendario de la parroquia ya no está en Google: vuelva a conectar la cuenta',
      401: 'Google retiró el permiso: vuelva a conectar la cuenta' }[e.estado] ?? e.message;
    if (!(e instanceof ErrorGoogle)) console.error(`Google Calendar (usuario ${idUsuario}, parroquia ${idParroquia}):`, e.message);
  }
  // Lo escrito se anota aunque la pasada se haya cortado a medias.
  await enContexto(ctx, (c) => c.query('SELECT pastoral.f_google_resultado($1, $2, $3, $4)', [JSON.stringify(cambios), inicio, error, grave]));
  return { error, escritos: cambios.escritos.length, borrados: cambios.borrados.length };
};

let corriendo = false;
export const sincronizarPendientes = async () => {
  if (corriendo || !googleConfigurado()) return;
  corriendo = true;
  try {
    const { rows } = await pool.query('SELECT * FROM pastoral.f_google_pendientes()');
    for (const r of rows) {
      try {
        await sincronizarConexion(r);
      } catch (e) {
        console.error(`Google Calendar (conexión ${r.id_conexion}):`, e.message);
      }
    }
  } catch (e) {
    console.error('Google Calendar:', e.message);
  } finally {
    corriendo = false;
  }
};

export const iniciarGoogle = () => {
  if (!googleConfigurado()) return;
  setInterval(sincronizarPendientes, INTERVALO_MS).unref();
};
