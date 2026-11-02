import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { autenticar, COOKIE_SESION } from '../middlewares/autenticar.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { compararPassword, hashPassword } from '../utils/seguridad.js';

export const rutas = Router();

const limiteLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { mensaje: 'Demasiados intentos. Espere unos minutos.' },
});

const parametro = async (clave) => {
  const { rows } = await pool.query('SELECT valor FROM parametricas.par_configuracion WHERE clave = $1', [clave]);
  return rows[0].valor;
};

const registrar = (correo, id, resultado, req) =>
  pool.query('SELECT workflow.f_registrar_acceso($1, $2, $3, $4, $5)', [correo, id, resultado, req.ip, req.get('user-agent') ?? '']);

const datosSesion = async (idUsuario) => {
  const [parroquias, empresa] = await Promise.all([
    pool.query('SELECT * FROM workflow.f_mis_parroquias($1)', [idUsuario]),
    pool.query('SELECT workflow.f_es_usuario_empresa($1) AS es', [idUsuario]),
  ]);
  return { parroquias: parroquias.rows, esEmpresa: empresa.rows[0].es };
};

rutas.post('/login', limiteLogin, async (req, res) => {
  const correo = String(req.body?.correo ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  if (!correo || !password) throw new ErrorApi(400, 'Indique su correo y contraseña');

  const { rows } = await pool.query('SELECT * FROM workflow.f_usuario_login($1)', [correo]);
  const u = rows[0];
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
  await registrar(correo, u.id_usuario, 'EXITOSO', req);

  const horas = Number(await parametro('SESION_HORAS'));
  const nombre = `${u.nombres} ${u.apellidos}`;
  const token = jwt.sign({ correo: u.correo, nombre }, env.jwtSecreto, {
    algorithm: 'HS256',
    subject: String(u.id_usuario),
    jwtid: randomUUID(),
    expiresIn: `${horas}h`,
  });
  res.cookie(COOKIE_SESION, token, { httpOnly: true, secure: env.produccion, sameSite: 'strict', path: '/', maxAge: horas * 3600 * 1000 });
  res.json({
    usuario: { id: u.id_usuario, nombre, correo: u.correo },
    debeCambiarPassword: u.debe_cambiar_password,
    ...(await datosSesion(u.id_usuario)),
  });
});

rutas.get('/sesion', autenticar, async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM workflow.f_usuario_login($1)', [req.usuario.correo]);
  res.json({
    usuario: { id: req.usuario.id, nombre: req.usuario.nombre, correo: req.usuario.correo },
    debeCambiarPassword: rows[0]?.debe_cambiar_password ?? false,
    ...(await datosSesion(req.usuario.id)),
  });
});

rutas.post('/logout', autenticar, async (req, res) => {
  await pool.query('SELECT workflow.f_revocar_token($1, $2, to_timestamp($3))', [req.usuario.jti, req.usuario.id, req.usuario.exp]);
  res.clearCookie(COOKIE_SESION, { path: '/' });
  res.json({ mensaje: 'Sesión cerrada' });
});

rutas.post('/cambiar-password', autenticar, async (req, res) => {
  const actual = String(req.body?.actual ?? '');
  const nueva = String(req.body?.nueva ?? '');
  const minimo = Number(await parametro('PASSWORD_LONGITUD_MINIMA'));
  if (nueva.length < minimo) throw new ErrorApi(400, `La contraseña debe tener al menos ${minimo} caracteres`);
  if (actual === nueva) throw new ErrorApi(400, 'La nueva contraseña debe ser distinta de la actual');
  const { rows } = await pool.query('SELECT workflow.f_usuario_hash($1) AS hash', [req.usuario.id]);
  if (!rows[0].hash || !(await compararPassword(actual, rows[0].hash))) throw new ErrorApi(400, 'La contraseña actual es incorrecta');
  await pool.query('SELECT workflow.f_cambiar_password($1, $2)', [req.usuario.id, await hashPassword(nueva)]);
  res.json({ mensaje: 'Contraseña actualizada' });
});
