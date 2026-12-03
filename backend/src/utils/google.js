// Cliente mínimo de Google (OAuth 2.0 y Calendar API v3) con fetch, sin librerías.
//
// Se pide sólo el permiso calendar.app.created: el sistema puede crear calendarios propios en la cuenta del usuario y
// manejar los eventos de esos calendarios, pero no ve ni toca los demás calendarios de la persona.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';

const AUTORIZAR = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const REVOCAR = 'https://oauth2.googleapis.com/revoke';
const API = 'https://www.googleapis.com/calendar/v3';
const ALCANCE = 'openid email https://www.googleapis.com/auth/calendar.app.created';
const ZONA = 'America/La_Paz';

export const googleConfigurado = () => Boolean(env.google.clienteId && env.google.secreto);
// Google vuelve a la página del calendario, que entrega el código a la API con la sesión del usuario (la cookie de
// sesión es SameSite=Strict y no llegaría en una redirección desde Google).
export const urlRetorno = () => `${env.frontUrl.replace(/\/$/, '')}/calendario`;

// Error de Google. grave: el permiso ya no sirve o el calendario no existe; hay que volver a conectar.
export class ErrorGoogle extends Error {
  constructor(mensaje, { estado = 0, grave = false } = {}) {
    super(mensaje);
    this.estado = estado;
    this.grave = grave;
  }
}

// ---------------------------------------------------------------- permiso cifrado
const clave = () => createHash('sha256').update(`${env.claveMaestra}:google-calendar`).digest();
export const cifrarToken = (texto) => {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', clave(), iv);
  const datos = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return ['v1', iv, c.getAuthTag(), datos].map((x) => (typeof x === 'string' ? x : x.toString('base64url'))).join('.');
};
export const descifrarToken = (valor) => {
  const [v, iv, tag, datos] = String(valor).split('.');
  if (v !== 'v1') throw new ErrorGoogle('El permiso de Google no se puede leer: vuelva a conectar la cuenta', { grave: true });
  const d = createDecipheriv('aes-256-gcm', clave(), Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(datos, 'base64url')), d.final()]).toString('utf8');
};

// ---------------------------------------------------------------- OAuth
export const urlAutorizacion = (estado) => `${AUTORIZAR}?${new URLSearchParams({
  client_id: env.google.clienteId, redirect_uri: urlRetorno(), response_type: 'code', scope: ALCANCE,
  access_type: 'offline', prompt: 'consent', include_granted_scopes: 'false', state: estado,
})}`;

const pedirToken = async (cuerpo) => {
  const r = await fetch(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.google.clienteId, client_secret: env.google.secreto, ...cuerpo }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorGoogle(j.error === 'invalid_grant' ? 'Google retiró el permiso: vuelva a conectar la cuenta' : `Google rechazó el permiso (${j.error ?? r.status})`,
    { estado: r.status, grave: j.error === 'invalid_grant' });
  return j;
};

// Cambia el código que devuelve Google por el permiso duradero. El correo sale del id_token, que llega directo de Google.
export const canjearCodigo = async (codigo) => {
  const j = await pedirToken({ code: codigo, grant_type: 'authorization_code', redirect_uri: urlRetorno() });
  if (!j.refresh_token) throw new ErrorGoogle('Google no entregó un permiso duradero; vuelva a intentarlo');
  if (!String(j.scope ?? '').includes('calendar.app.created')) throw new ErrorGoogle('Hay que aceptar el permiso para crear el calendario de la parroquia');
  const datos = JSON.parse(Buffer.from(String(j.id_token ?? '').split('.')[1] ?? '', 'base64url').toString('utf8') || '{}');
  return { refresh: j.refresh_token, acceso: j.access_token, correo: datos.email ?? '' };
};

// ---------------------------------------------------------------- ingreso con Google
// Sólo pide el correo: el permiso del calendario se concede aparte, cuando la persona lo conecta.
const urlRetornoIngreso = () => `${env.frontUrl.replace(/\/$/, '')}/login`;
const nonceDe = (estado) => createHash('sha256').update(estado).digest('hex');

export const urlIngreso = (estado) => `${AUTORIZAR}?${new URLSearchParams({
  client_id: env.google.clienteId, redirect_uri: urlRetornoIngreso(), response_type: 'code', scope: 'openid email',
  prompt: 'select_account', state: estado, nonce: nonceDe(estado),
})}`;

// El id_token llega directo de Google por TLS; igual se revisa que sea para esta aplicación y para este intento.
export const canjearIngreso = async (codigo, estado) => {
  const j = await pedirToken({ code: codigo, grant_type: 'authorization_code', redirect_uri: urlRetornoIngreso() });
  const d = JSON.parse(Buffer.from(String(j.id_token ?? '').split('.')[1] ?? '', 'base64url').toString('utf8') || '{}');
  const emisorValido = d.iss === 'https://accounts.google.com' || d.iss === 'accounts.google.com';
  if (!emisorValido || d.aud !== env.google.clienteId || d.nonce !== nonceDe(estado) || !(d.exp * 1000 > Date.now())) {
    throw new ErrorGoogle('La respuesta de Google no corresponde a este ingreso');
  }
  if (!d.sub || !d.email || d.email_verified !== true) throw new ErrorGoogle('Google no confirmó el correo de la cuenta');
  return { sub: String(d.sub), correo: String(d.email).toLowerCase() };
};

// Permisos de acceso de una hora, guardados en memoria por cada permiso duradero.
const accesos = new Map();
export const tokenAcceso = async (refresh) => {
  const k = createHash('sha256').update(refresh).digest('hex');
  const a = accesos.get(k);
  if (a && a.vence > Date.now() + 60000) return a.token;
  const j = await pedirToken({ refresh_token: refresh, grant_type: 'refresh_token' });
  accesos.set(k, { token: j.access_token, vence: Date.now() + (j.expires_in ?? 3600) * 1000 });
  return j.access_token;
};

export const revocar = async (refresh) => {
  await fetch(`${REVOCAR}?${new URLSearchParams({ token: refresh })}`, { method: 'POST' }).catch(() => {});
};

// ---------------------------------------------------------------- Calendar API
const llamar = async (acceso, metodo, ruta, cuerpo) => {
  const r = await fetch(`${API}${ruta}`, {
    method: metodo, headers: { Authorization: `Bearer ${acceso}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorGoogle(j.error?.message ?? `Google respondió ${r.status}`, { estado: r.status, grave: r.status === 401 });
  return j;
};

export const crearCalendario = async (acceso, nombre) =>
  (await llamar(acceso, 'POST', '/calendars', { summary: nombre, description: 'Calendario de la parroquia escrito por Párroco Control. Los cambios hechos aquí se pierden.', timeZone: ZONA })).id;

export const existeCalendario = async (acceso, id) => {
  try {
    await llamar(acceso, 'GET', `/calendars/${encodeURIComponent(id)}`);
    return true;
  } catch (e) {
    if (e.estado === 404) return false;
    throw e;
  }
};

export const borrarCalendario = (acceso, id) => llamar(acceso, 'DELETE', `/calendars/${encodeURIComponent(id)}`);

const ev = (cal, id = '') => `/calendars/${encodeURIComponent(cal)}/events${id ? `/${encodeURIComponent(id)}` : ''}`;
export const crearEvento = async (acceso, cal, cuerpo) => (await llamar(acceso, 'POST', ev(cal), cuerpo)).id;
export const cambiarEvento = (acceso, cal, id, cuerpo) => llamar(acceso, 'PUT', ev(cal, id), cuerpo);
export const borrarEvento = async (acceso, cal, id) => {
  try {
    await llamar(acceso, 'DELETE', ev(cal, id));
  } catch (e) {
    if (e.estado !== 404 && e.estado !== 410) throw e; // ya no estaba
  }
};

// Evento de Google a partir de un evento del calendario de la parroquia. Colores de Google: 7 turquesa, 6 mandarina,
// 9 arándano, 10 albahaca (como los puntos del calendario del sistema).
const COLORES = { MISA: '7', SACRAMENTO: '6', CATEQUESIS: '9', ACTIVIDAD: '10' };
const siguienteDia = (f) => { const d = new Date(`${f}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
export const cuerpoEvento = (e) => {
  const ini = String(e.inicio).slice(0, 19).replace(' ', 'T');
  const fin = String(e.fin).slice(0, 19).replace(' ', 'T');
  const enlace = `${env.frontUrl.replace(/\/$/, '')}${e.ruta}`;
  return {
    summary: e.titulo,
    location: e.lugar ?? undefined,
    description: [e.celebrante ? `Celebrante: ${e.celebrante}` : null,
      e.intenciones?.length ? `Intenciones:\n${e.intenciones.map((i) => `• ${i}`).join('\n')}` : null,
      `Ver en Párroco Control: ${enlace}`].filter(Boolean).join('\n'),
    start: e.todo_el_dia ? { date: ini.slice(0, 10) } : { dateTime: ini, timeZone: ZONA },
    end: e.todo_el_dia ? { date: siguienteDia(ini.slice(0, 10)) } : { dateTime: fin, timeZone: ZONA },
    colorId: COLORES[e.tipo],
    source: { title: 'Párroco Control', url: enlace },
    extendedProperties: { private: { parrocoControl: e.clave } },
  };
};
export const huella = (cuerpo) => createHash('md5').update(JSON.stringify(cuerpo)).digest('hex');
