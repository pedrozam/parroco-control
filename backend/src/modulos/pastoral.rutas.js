// Calendario de la parroquia (plan base), su enlace iCal y el plan pastoral (módulo adicional).
import { Router } from 'express';
import { pool } from '../db/pool.js';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { calendarioIcal } from '../utils/ical.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { googleConfigurado, urlAutorizacion, canjearCodigo, existeCalendario, crearCalendario, borrarCalendario, cifrarToken, descifrarToken,
  tokenAcceso, revocar, ErrorGoogle } from '../utils/google.js';
import { sincronizarConexion } from '../jobs/google.js';

const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? v : null);

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

rutas.get('/calendario/parametros', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT pastoral.f_calendario_parametros() AS datos'));
  if (!f.datos) throw new ErrorApi(403, 'No tiene acceso al calendario');
  res.json(f.datos);
});

rutas.get('/calendario', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT pastoral.f_calendario($1, $2, $3, $4) AS datos',
    [fecha(req.query.desde), fecha(req.query.hasta), Number(req.query.clero) || null, req.query.mio === 'true']));
  if (!f.datos) throw new ErrorApi(403, 'No tiene acceso al calendario');
  if (f.datos.error) throw new ErrorApi(422, f.datos.error);
  res.json(f.datos);
});

// Crea el enlace iCal, cambia su alcance o lo renueva (el anterior deja de funcionar).
rutas.post('/calendario/enlace', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT pastoral.f_enlace_ical($1, $2) AS datos',
    [Boolean(req.body?.renovar), typeof req.body?.solo_mio === 'boolean' ? req.body.solo_mio : null]));
  if (!f.datos) throw new ErrorApi(403, 'No tiene acceso al calendario');
  res.json({ ...f.datos, mensaje: req.body?.renovar ? 'Enlace renovado: el anterior ya no funciona' : 'Enlace listo' });
});

rutas.get('/parametros', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT pastoral.f_parametros() AS datos'));
  if (!f.datos) throw new ErrorApi(403, 'No tiene acceso al plan pastoral');
  res.json(f.datos);
});

rutas.get('/plan', async (req, res) => {
  const gestion = Number(req.query.gestion) || new Date().getFullYear();
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT pastoral.f_plan($1) AS datos', [gestion]));
  if (!f.datos) throw new ErrorApi(403, 'No tiene acceso al plan pastoral');
  res.json(f.datos);
});

rutas.post('/objetivos', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'pastoral.p_gestion_objetivo', req.body)));
});

rutas.post('/actividades', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'pastoral.p_gestion_actividad', req.body)));
});

// ---------------------------------------------------------------- Google Calendar
const estadoGoogle = async (ctx) => {
  const [f] = await enContexto(ctx, (c) => filas(c, 'SELECT pastoral.f_google_estado() AS datos'));
  if (!f.datos) throw new ErrorApi(403, 'No tiene acceso al calendario');
  return { configurado: googleConfigurado(), ...f.datos };
};
const exigirGoogle = () => { if (!googleConfigurado()) throw new ErrorApi(503, 'La conexión con Google Calendar no está configurada'); };
const sincronizarLuego = (ctx) => {
  sincronizarConexion({ id_usuario: ctx.idUsuario, id_parroquia: ctx.idParroquia }).catch((e) => console.error('Google Calendar:', e.message));
};

rutas.get('/google', async (req, res) => res.json(await estadoGoogle(req.ctx)));

// Dirección de Google a la que va el navegador. El estado firmado ata la vuelta a este usuario y esta parroquia.
rutas.post('/google/conectar', async (req, res) => {
  exigirGoogle();
  await estadoGoogle(req.ctx);
  const estado = jwt.sign({ u: req.ctx.idUsuario, p: req.ctx.idParroquia, s: req.usuario.jti }, env.jwtSecreto, { expiresIn: '10m', audience: 'google-calendar' });
  res.json({ url: urlAutorizacion(estado) });
});

// Vuelta de Google: canjea el código, crea (o reutiliza) el calendario de la parroquia y guarda la conexión.
rutas.post('/google/retorno', async (req, res) => {
  exigirGoogle();
  let datos;
  try {
    datos = jwt.verify(String(req.body?.estado ?? ''), env.jwtSecreto, { algorithms: ['HS256'], audience: 'google-calendar' });
  } catch {
    throw new ErrorApi(400, 'La conexión con Google venció o no es válida; vuelva a intentarlo');
  }
  if (datos.u !== req.ctx.idUsuario || datos.p !== req.ctx.idParroquia || datos.s !== req.usuario.jti) throw new ErrorApi(400, 'La conexión con Google no corresponde a esta sesión');
  if (!/^[\w./-]{10,512}$/.test(String(req.body?.codigo ?? ''))) throw new ErrorApi(400, 'Google no devolvió el código de acceso');
  const previa = (await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM pastoral.f_google_conexion()')))[0];
  const nombre = (await estadoGoogle(req.ctx)).parroquia;
  try {
    const g = await canjearCodigo(req.body.codigo);
    let calendario = previa && previa.correo === g.correo.toLowerCase() && (await existeCalendario(g.acceso, previa.id_calendario)) ? previa.id_calendario : null;
    calendario ??= await crearCalendario(g.acceso, `${nombre ?? 'Parroquia'} (Párroco Control)`);
    await enContexto(req.ctx, (c) => c.query('SELECT pastoral.f_google_guardar($1, $2, $3)', [g.correo, calendario, cifrarToken(g.refresh)]));
    if (previa && previa.correo !== g.correo.toLowerCase()) revocar(descifrarToken(previa.token)).catch(() => {});
  } catch (e) {
    if (e instanceof ErrorGoogle) throw new ErrorApi(502, e.message);
    throw e;
  }
  sincronizarLuego(req.ctx);
  res.json({ ...(await estadoGoogle(req.ctx)), mensaje: 'Google Calendar conectado: los eventos aparecerán en unos minutos' });
});

rutas.post('/google/alcance', async (req, res) => {
  await enContexto(req.ctx, (c) => c.query('SELECT pastoral.f_google_alcance($1)', [Boolean(req.body?.solo_mio)]));
  sincronizarLuego(req.ctx);
  res.json({ ...(await estadoGoogle(req.ctx)), mensaje: 'Alcance guardado' });
});

rutas.post('/google/sincronizar', async (req, res) => {
  exigirGoogle();
  await enContexto(req.ctx, (c) => c.query('SELECT pastoral.f_google_pedir()'));
  const r = await sincronizarConexion({ id_usuario: req.ctx.idUsuario, id_parroquia: req.ctx.idParroquia });
  res.json({ ...(await estadoGoogle(req.ctx)), mensaje: r?.error ? `No se pudo sincronizar: ${r.error}` : 'Calendario sincronizado' });
});

// Quita la conexión, borra el calendario de la parroquia en Google y devuelve el permiso.
rutas.post('/google/desconectar', async (req, res) => {
  const [c] = await enContexto(req.ctx, (cl) => filas(cl, 'SELECT * FROM pastoral.f_google_quitar()'));
  if (c && googleConfigurado()) {
    try {
      const refresh = descifrarToken(c.token);
      await borrarCalendario(await tokenAcceso(refresh), c.id_calendario).catch(() => {});
      await revocar(refresh);
    } catch { /* la conexión ya se quitó; si Google no responde, el usuario puede borrar el calendario a mano */ }
  }
  res.json({ ...(await estadoGoogle(req.ctx)), mensaje: 'Google Calendar desconectado' });
});

// Enlace público de suscripción: sin sesión, identificado por su token.
export const rutasPublicas = Router();
rutasPublicas.get('/:archivo', async (req, res) => {
  const token = String(req.params.archivo).replace(/\.ics$/, '');
  if (!/^[0-9a-f]{48}$/.test(token)) throw new ErrorApi(404, 'Calendario no encontrado');
  const { rows: [dueno] } = await pool.query('SELECT * FROM pastoral.f_dueno_ical($1)', [token]);
  if (!dueno) throw new ErrorApi(404, 'Calendario no encontrado');
  const [f] = await enContexto({ idUsuario: dueno.id_usuario, idParroquia: dueno.id_parroquia }, (c) => filas(c, 'SELECT pastoral.f_ical() AS datos'));
  if (!f.datos) throw new ErrorApi(404, 'Calendario no encontrado');
  res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=900', 'Content-Disposition': 'inline; filename="parroquia.ics"' });
  res.send(calendarioIcal({ nombre: f.datos.parroquia, eventos: f.datos.eventos }));
});
