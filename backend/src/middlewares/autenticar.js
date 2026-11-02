import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { ErrorApi } from '../utils/ErrorApi.js';

export const COOKIE_SESION = 'pc_sesion';

// La sesión va en una cookie httpOnly. Exigir X-Requested-With en las escrituras complementa
// SameSite=Strict contra CSRF. La parroquia activa llega por encabezado y la base valida que el
// usuario pertenezca a ella.
export const autenticar = async (req, _res, next) => {
  const token = req.cookies?.[COOKIE_SESION];
  if (!token) throw new ErrorApi(401, 'Inicie sesión para continuar');
  let datos;
  try {
    datos = jwt.verify(token, env.jwtSecreto, { algorithms: ['HS256'] });
  } catch {
    throw new ErrorApi(401, 'Su sesión venció, inicie sesión nuevamente');
  }
  const { rows } = await pool.query('SELECT workflow.f_token_revocado($1) AS revocado', [datos.jti]);
  if (rows[0].revocado) throw new ErrorApi(401, 'Su sesión fue cerrada');
  if (req.method !== 'GET' && req.get('X-Requested-With') !== 'parroco-control') {
    throw new ErrorApi(403, 'Solicitud no permitida');
  }
  req.usuario = { id: Number(datos.sub), jti: datos.jti, exp: datos.exp, correo: datos.correo, nombre: datos.nombre };
  req.ctx = { idUsuario: req.usuario.id, idParroquia: Number(req.get('X-Parroquia')) || null };
  next();
};

export const requiereParroquia = (req, _res, next) => {
  if (!req.ctx.idParroquia) throw new ErrorApi(400, 'Seleccione una parroquia');
  next();
};
