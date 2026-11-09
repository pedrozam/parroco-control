import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { ErrorApi } from '../utils/ErrorApi.js';

export const COOKIE_SESION = 'pc_sesion';
const LIBRES_SIN_ACUERDO = ['/api/auth', '/api/confidencialidad'];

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
  const { rows } = await pool.query('SELECT * FROM workflow.f_estado_sesion($1, $2, $3)', [datos.jti, Number(datos.sub), datos.iat]);
  if (rows[0].revocado) throw new ErrorApi(401, 'Su sesión fue cerrada');
  // Con un acuerdo de confidencialidad sin aceptar sólo se usa la sesión y el acuerdo mismo.
  if (rows[0].pendiente && !LIBRES_SIN_ACUERDO.includes(req.baseUrl)) throw new ErrorApi(428, 'Acepte el acuerdo de confidencialidad para continuar');
  if (req.method !== 'GET' && req.get('X-Requested-With') !== 'parroco-control') {
    throw new ErrorApi(403, 'Solicitud no permitida');
  }
  req.usuario = { id: Number(datos.sub), jti: datos.jti, exp: datos.exp, correo: datos.correo, nombre: datos.nombre };
  req.ctx = { idUsuario: req.usuario.id, idParroquia: Number(req.get('X-Parroquia')) || null };
  next();
};

// Un operador de transcripción que en la parroquia sólo es transcriptor no usa las demás rutas: las
// funciones de consulta dan por hecho que quien entra a la parroquia es parte de ella.
export const requiereParroquia = async (req, _res, next) => {
  if (!req.ctx.idParroquia) throw new ErrorApi(400, 'Seleccione una parroquia');
  const { rows } = await pool.query('SELECT workflow.f_solo_transcriptor($1, $2) AS solo', [req.ctx.idUsuario, req.ctx.idParroquia]);
  if (rows[0].solo) throw new ErrorApi(403, 'Su acceso a esta parroquia es sólo para transcribir');
  next();
};

export const requiereParroquiaTranscripcion = (req, _res, next) => {
  if (!req.ctx.idParroquia) throw new ErrorApi(400, 'Seleccione una parroquia');
  next();
};

export const requiereRolEmpresa = (rol) => async (req, _res, next) => {
  if (req.ctx.idParroquia) throw new ErrorApi(400, 'Salga de la parroquia para administrar el sistema');
  const { rows } = await pool.query('SELECT workflow.f_tiene_rol_empresa($1, $2) AS ok', [req.ctx.idUsuario, rol]);
  if (!rows[0].ok) throw new ErrorApi(403, 'No tiene permiso para esta sección');
  next();
};
