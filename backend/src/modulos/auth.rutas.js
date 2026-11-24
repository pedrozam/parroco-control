import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { autenticar, COOKIE_SESION } from '../middlewares/autenticar.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { avisarPasswordCambiada, enviarCodigo, enviarEnlaceRecuperacion } from '../utils/correo.js';
import { canjearIngreso, googleConfigurado, urlIngreso } from '../utils/google.js';
import { compararPassword, generarCodigo, hashCodigo, hashPassword } from '../utils/seguridad.js';

export const rutas = Router();

const limite = (minutos, cantidad) => rateLimit({
  windowMs: minutos * 60 * 1000,
  limit: cantidad,
  standardHeaders: true,
  legacyHeaders: false,
  message: { mensaje: 'Demasiados intentos. Espere unos minutos.' },
});
const limiteLogin = limite(15, 30);
const limiteCodigo = limite(15, 30);
const limiteRecuperar = limite(60, 10);
const limiteRestablecer = limite(60, 10);

const INGRESO = 'INGRESO';
const MFA_CAMBIO = 'MFA_CAMBIO';
const RECUPERAR = 'RECUPERAR_PASSWORD';
const COOKIE_GOOGLE = 'pc_google_estado';

const parametro = async (clave) => {
  const { rows } = await pool.query('SELECT valor FROM parametricas.par_configuracion WHERE clave = $1', [clave]);
  return rows[0].valor;
};

const registrar = (correo, id, resultado, req) =>
  pool.query('SELECT workflow.f_registrar_acceso($1, $2, $3, $4, $5)', [correo, id, resultado, req.ip, req.get('user-agent') ?? '']);

const datosSesion = async (idUsuario) => {
  const [parroquias, empresa, acuerdos, paginas] = await Promise.all([
    pool.query('SELECT * FROM workflow.f_mis_parroquias($1)', [idUsuario]),
    pool.query('SELECT workflow.f_es_usuario_empresa($1) AS es', [idUsuario]),
    pool.query('SELECT jsonb_array_length(empresa.f_confidencialidad_pendiente($1)) AS n', [idUsuario]),
    pool.query('SELECT * FROM web.f_mis_paginas($1)', [idUsuario]),
  ]);
  // La página pública de cada lugar: al cerrar sesión se vuelve a ella (ver stores/sesion.js del frontend).
  const slugs = new Map(paginas.rows.map((p) => [p.id_parroquia, p.slug]));
  return {
    parroquias: parroquias.rows.map((p) => ({ ...p, slug: slugs.get(p.id_parroquia) ?? null })),
    esEmpresa: empresa.rows[0].es,
    confidencialidadPendiente: acuerdos.rows[0].n > 0,
  };
};

const usuarioPorCorreo = async (correo) => (await pool.query('SELECT * FROM workflow.f_usuario_login($1)', [correo])).rows[0];
const cuenta = async (id) => (await pool.query('SELECT * FROM workflow.f_cuenta_usuario($1)', [id])).rows[0];

const validarLongitud = async (nueva) => {
  const minimo = Number(await parametro('PASSWORD_LONGITUD_MINIMA'));
  if (nueva.length < minimo) throw new ErrorApi(400, `La contraseña debe tener al menos ${minimo} caracteres`);
};

// ---------------------------------------------------------------- sesión
const abrirSesion = async (res, id, correo, nombre) => {
  const horas = Number(await parametro('SESION_HORAS'));
  const token = jwt.sign({ correo, nombre }, env.jwtSecreto, {
    algorithm: 'HS256',
    subject: String(id),
    jwtid: randomUUID(),
    expiresIn: `${horas}h`,
  });
  res.cookie(COOKIE_SESION, token, { httpOnly: true, secure: env.cookieSegura, sameSite: 'strict', path: '/', maxAge: horas * 3600 * 1000 });
};

const entregarSesion = async (req, res, u) => {
  await registrar(u.correo, u.id_usuario, 'EXITOSO', req);
  const nombre = `${u.nombres} ${u.apellidos}`;
  await abrirSesion(res, u.id_usuario, u.correo, nombre);
  res.json({
    usuario: { id: u.id_usuario, nombre, correo: u.correo },
    debeCambiarPassword: u.debe_cambiar_password,
    ...(await datosSesion(u.id_usuario)),
  });
};

// ---------------------------------------------------------------- segundo paso
// El desafío prueba que ya pasó el primer paso. Se firma con otra clave para que nunca valga como sesión.
const CLAVE_DESAFIO = () => `${env.jwtSecreto}:desafio-ingreso`;
const AUD_DESAFIO = 'pc-desafio-ingreso';

const ocultarCorreo = (correo) => {
  const [nombre, dominio] = correo.split('@');
  return `${nombre.slice(0, 2)}${'*'.repeat(Math.max(nombre.length - 2, 1))}@${dominio}`;
};

// Crea y envía el código. Si no se envió porque hay uno reciente, el anterior sigue valiendo.
const enviarCodigoCuenta = async (id, correo, proposito, accion) => {
  const codigo = generarCodigo();
  const { rows } = await pool.query('SELECT workflow.f_crear_codigo_cuenta($1, $2, $3) AS minutos',
    [id, proposito, hashCodigo(id, proposito, codigo)]);
  if (rows[0].minutos === null) return Number(await parametro('CODIGO_CONFIRMACION_MINUTOS'));
  try {
    await enviarCodigo(correo, codigo, accion, rows[0].minutos);
  } catch (e) {
    await pool.query('SELECT workflow.f_anular_codigo_cuenta($1, $2)', [id, proposito]);
    throw e;
  }
  return rows[0].minutos;
};

const pedirSegundoPaso = async (res, u) => {
  const minutos = await enviarCodigoCuenta(u.id_usuario, u.correo, INGRESO, 'ingresar a Párroco Control');
  const desafio = jwt.sign({ correo: u.correo }, CLAVE_DESAFIO(), {
    algorithm: 'HS256', subject: String(u.id_usuario), audience: AUD_DESAFIO, jwtid: randomUUID(), expiresIn: `${minutos}m`,
  });
  res.json({ requiereCodigo: true, desafio, correoOculto: ocultarCorreo(u.correo), minutos });
};

const continuarIngreso = async (req, res, u) => {
  if ((await cuenta(u.id_usuario)).mfa_exigido) return pedirSegundoPaso(res, u);
  return entregarSesion(req, res, u);
};

const usuarioDelDesafio = async (req) => {
  const vencido = new ErrorApi(401, 'El tiempo para ingresar terminó. Vuelva a empezar');
  let datos;
  try {
    datos = jwt.verify(String(req.body?.desafio ?? ''), CLAVE_DESAFIO(), { algorithms: ['HS256'], audience: AUD_DESAFIO });
  } catch {
    throw vencido;
  }
  const u = await usuarioPorCorreo(datos.correo);
  if (!u || u.estado_wf !== 'ACTIVO' || u.id_usuario !== Number(datos.sub)) throw vencido;
  // Si mientras tanto se recuperó la contraseña, el primer paso ya no vale.
  const { rows } = await pool.query('SELECT workflow.f_sesion_revocada($1, $2, $3) AS revocada', [datos.jti, u.id_usuario, datos.iat]);
  if (rows[0].revocada) throw vencido;
  if (u.bloqueado_hasta && new Date(u.bloqueado_hasta) > new Date()) {
    throw new ErrorApi(423, 'La cuenta está bloqueada temporalmente. Intente más tarde.');
  }
  return u;
};

// ---------------------------------------------------------------- ingreso
rutas.get('/opciones', (_req, res) => res.json({ google: googleConfigurado() }));

rutas.post('/login', limiteLogin, async (req, res) => {
  const correo = String(req.body?.correo ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  if (!correo || !password) throw new ErrorApi(400, 'Indique su correo y contraseña');

  const u = await usuarioPorCorreo(correo);
  const invalido = new ErrorApi(401, 'Correo o contraseña incorrectos');
  if (!u || u.estado_wf !== 'ACTIVO' || !u.password_hash) {
    await registrar(correo, u?.id_usuario ?? null, 'CUENTA_NO_VALIDA', req);
    throw invalido;
  }
  if (u.bloqueado_hasta && new Date(u.bloqueado_hasta) > new Date()) {
    await registrar(correo, u.id_usuario, 'BLOQUEADO', req);
    throw new ErrorApi(423, 'La cuenta está bloqueada temporalmente. Intente más tarde.');
  }
  if (!(await compararPassword(password, u.password_hash))) {
    await registrar(correo, u.id_usuario, 'CREDENCIAL_INVALIDA', req);
    throw invalido;
  }
  await continuarIngreso(req, res, u);
});

rutas.post('/login/codigo', limiteCodigo, async (req, res) => {
  const u = await usuarioDelDesafio(req);
  const codigo = String(req.body?.codigo ?? '').trim();
  const { rows } = await pool.query('SELECT workflow.f_validar_codigo_cuenta($1, $2, $3) AS ok',
    [u.id_usuario, INGRESO, hashCodigo(u.id_usuario, INGRESO, codigo)]);
  if (!rows[0].ok) {
    await registrar(u.correo, u.id_usuario, 'CODIGO_INVALIDO', req);
    throw new ErrorApi(400, 'El código es incorrecto o venció');
  }
  await entregarSesion(req, res, u);
});

rutas.post('/login/codigo/reenviar', limiteCodigo, async (req, res) => {
  await pedirSegundoPaso(res, await usuarioDelDesafio(req));
});

// ---------------------------------------------------------------- Google
// Sólo para cuentas ya creadas. La cookie ata la vuelta de Google al navegador que salió desde aquí.
rutas.get('/google/url', async (_req, res) => {
  if (!googleConfigurado()) throw new ErrorApi(404, 'El ingreso con Google no está disponible');
  const estado = randomBytes(24).toString('base64url');
  res.cookie(COOKIE_GOOGLE, estado, { httpOnly: true, secure: env.cookieSegura, sameSite: 'lax', path: '/api/auth', maxAge: 10 * 60 * 1000 });
  res.json({ url: urlIngreso(estado) });
});

rutas.post('/google', limiteLogin, async (req, res) => {
  if (!googleConfigurado()) throw new ErrorApi(404, 'El ingreso con Google no está disponible');
  const cookie = Buffer.from(String(req.cookies?.[COOKIE_GOOGLE] ?? ''));
  const estado = Buffer.from(String(req.body?.estado ?? ''));
  res.clearCookie(COOKIE_GOOGLE, { path: '/api/auth' });
  if (!cookie.length || cookie.length !== estado.length || !timingSafeEqual(cookie, estado)) {
    throw new ErrorApi(400, 'No se pudo confirmar el ingreso con Google. Vuelva a intentarlo');
  }
  let datos;
  try {
    datos = await canjearIngreso(String(req.body?.codigo ?? ''), estado.toString());
  } catch (e) {
    console.error(`Ingreso con Google: ${e.message}`);
    throw new ErrorApi(400, 'Google no confirmó el ingreso. Vuelva a intentarlo');
  }
  const u = await usuarioPorCorreo(datos.correo);
  const sinCuenta = new ErrorApi(401, 'Esa cuenta de Google no corresponde a un usuario de Párroco Control. Ingrese con la cuenta de Google de su correo registrado o con su contraseña');
  if (!u || u.estado_wf !== 'ACTIVO') {
    await registrar(datos.correo, u?.id_usuario ?? null, 'GOOGLE_SIN_CUENTA', req);
    throw sinCuenta;
  }
  if (u.bloqueado_hasta && new Date(u.bloqueado_hasta) > new Date()) {
    await registrar(u.correo, u.id_usuario, 'BLOQUEADO', req);
    throw new ErrorApi(423, 'La cuenta está bloqueada temporalmente. Intente más tarde.');
  }
  const { rows } = await pool.query('SELECT workflow.f_vincular_google($1, $2) AS ok', [u.id_usuario, datos.sub]);
  if (!rows[0].ok) {
    await registrar(u.correo, u.id_usuario, 'GOOGLE_OTRA_CUENTA', req);
    throw sinCuenta;
  }
  await continuarIngreso(req, res, u);
});

// ---------------------------------------------------------------- recuperar la contraseña
const hashEnlace = (token) => createHash('sha256').update(token).digest('hex');

// Responde lo mismo exista o no la cuenta y antes de trabajar, para que no se pueda averiguar quién está registrado.
rutas.post('/recuperar', limiteRecuperar, async (req, res) => {
  const correo = String(req.body?.correo ?? '').trim().toLowerCase();
  if (!correo) throw new ErrorApi(400, 'Indique su correo');
  res.json({ mensaje: 'Si el correo está registrado, le enviamos un enlace para crear una contraseña nueva. Revise también el correo no deseado.' });

  try {
    const u = await usuarioPorCorreo(correo);
    if (!u || u.estado_wf !== 'ACTIVO') return;
    const token = randomBytes(32).toString('base64url');
    const { rows } = await pool.query(`SELECT workflow.f_crear_codigo_cuenta($1, $2, $3, 'RECUPERAR_PASSWORD_MINUTOS') AS minutos`,
      [u.id_usuario, RECUPERAR, hashEnlace(token)]);
    if (rows[0].minutos === null) return;
    await enviarEnlaceRecuperacion(u.correo, u.nombres, token, rows[0].minutos).catch(async (e) => {
      await pool.query('SELECT workflow.f_anular_codigo_cuenta($1, $2)', [u.id_usuario, RECUPERAR]);
      throw e;
    });
    await registrar(u.correo, u.id_usuario, 'RECUPERACION_PEDIDA', req);
  } catch (e) {
    console.error(`Recuperar contraseña: ${e.message}`);
  }
});

rutas.post('/restablecer', limiteRestablecer, async (req, res) => {
  const nueva = String(req.body?.nueva ?? '');
  await validarLongitud(nueva);
  const { rows } = await pool.query('SELECT * FROM workflow.f_restablecer_password($1, $2)',
    [hashEnlace(String(req.body?.token ?? '')), await hashPassword(nueva)]);
  if (!rows[0]) throw new ErrorApi(400, 'El enlace no es válido o ya venció. Pida uno nuevo');
  await registrar(rows[0].r_correo, rows[0].r_id_usuario, 'PASSWORD_RESTABLECIDA', req);
  res.clearCookie(COOKIE_SESION, { path: '/' });
  res.json({ mensaje: 'Contraseña actualizada. Ya puede ingresar' });
  avisarPasswordCambiada(rows[0].r_correo, rows[0].r_nombres).catch((e) => console.error(`Aviso de contraseña: ${e.message}`));
});

// ---------------------------------------------------------------- sesión abierta
rutas.get('/sesion', autenticar, async (req, res) => {
  const u = await usuarioPorCorreo(req.usuario.correo);
  res.json({
    usuario: { id: req.usuario.id, nombre: req.usuario.nombre, correo: req.usuario.correo },
    debeCambiarPassword: u?.debe_cambiar_password ?? false,
    ...(await datosSesion(req.usuario.id)),
  });
});

rutas.post('/logout', autenticar, async (req, res) => {
  await pool.query('SELECT workflow.f_revocar_token($1, $2, to_timestamp($3))', [req.usuario.jti, req.usuario.id, req.usuario.exp]);
  res.clearCookie(COOKIE_SESION, { path: '/' });
  res.json({ mensaje: 'Sesión cerrada' });
});

// Las demás sesiones de la persona se cierran; ésta sigue abierta con un token nuevo.
rutas.post('/cambiar-password', autenticar, async (req, res) => {
  const actual = String(req.body?.actual ?? '');
  const nueva = String(req.body?.nueva ?? '');
  await validarLongitud(nueva);
  if (actual === nueva) throw new ErrorApi(400, 'La nueva contraseña debe ser distinta de la actual');
  const { rows } = await pool.query('SELECT workflow.f_usuario_hash($1) AS hash', [req.usuario.id]);
  if (!rows[0].hash || !(await compararPassword(actual, rows[0].hash))) throw new ErrorApi(400, 'La contraseña actual es incorrecta');
  await pool.query('SELECT workflow.f_cambiar_password($1, $2)', [req.usuario.id, await hashPassword(nueva)]);
  await pool.query('SELECT workflow.f_cerrar_sesiones($1)', [req.usuario.id]);
  await abrirSesion(res, req.usuario.id, req.usuario.correo, req.usuario.nombre);
  res.json({ mensaje: 'Contraseña actualizada' });
});

// ---------------------------------------------------------------- mi cuenta
rutas.get('/cuenta', autenticar, async (req, res) => {
  const k = await cuenta(req.usuario.id);
  res.json({
    nombre: req.usuario.nombre,
    correo: req.usuario.correo,
    mfaActivo: k.mfa_exigido,
    mfaObligatorio: k.mfa_obligatorio,
    googleDisponible: googleConfigurado(),
    googleVinculado: k.google_vinculado,
  });
});

// Encender o apagar el segundo paso pide la contraseña y un código: confirma a la persona y que su correo funciona.
rutas.post('/mfa/codigo', autenticar, limiteCodigo, async (req, res) => {
  const { rows } = await pool.query('SELECT workflow.f_usuario_hash($1) AS hash', [req.usuario.id]);
  if (!rows[0].hash || !(await compararPassword(String(req.body?.password ?? ''), rows[0].hash))) {
    throw new ErrorApi(400, 'La contraseña es incorrecta');
  }
  const minutos = await enviarCodigoCuenta(req.usuario.id, req.usuario.correo, MFA_CAMBIO, 'cambiar la verificación en dos pasos');
  res.json({ mensaje: 'Enviamos un código a su correo', minutos });
});

rutas.post('/mfa', autenticar, limiteCodigo, async (req, res) => {
  const activo = req.body?.activo === true;
  if (!activo && (await cuenta(req.usuario.id)).mfa_obligatorio) {
    throw new ErrorApi(400, 'Su perfil exige la verificación en dos pasos');
  }
  const codigo = String(req.body?.codigo ?? '').trim();
  const valido = await pool.query('SELECT workflow.f_validar_codigo_cuenta($1, $2, $3) AS ok',
    [req.usuario.id, MFA_CAMBIO, hashCodigo(req.usuario.id, MFA_CAMBIO, codigo)]);
  if (!valido.rows[0].ok) throw new ErrorApi(400, 'El código es incorrecto o venció');
  await pool.query('SELECT workflow.f_cambiar_mfa($1, $2)', [req.usuario.id, activo]);
  res.json({ mensaje: activo ? 'Verificación en dos pasos activada' : 'Verificación en dos pasos desactivada' });
});
