import { createHmac } from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { avisarSolicitud, darBienvenidaRegistro, enviarCodigo } from '../utils/correo.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { compararPassword, generarCodigo, hashPassword } from '../utils/seguridad.js';

// Registro directo desde el portal: confirma el correo con un código, pide la contraseña (la de siempre si ya tiene cuenta)
// y da de alta la parroquia o el movimiento en el acto. La lógica de negocio está en empresa.p_registro_directo.
export const rutas = Router();

const limite = (minutos, cantidad, mensaje) => rateLimit({ windowMs: minutos * 60 * 1000, limit: cantidad, standardHeaders: true, legacyHeaders: false, message: { mensaje } });
const limiteCodigo = limite(60, 10, 'Pidió varios códigos desde esta conexión. Intente más tarde.');
const limiteVerificar = limite(15, 30, 'Demasiados intentos desde esta conexión. Intente más tarde.');
const limiteRegistro = limite(60, 10, 'Recibimos varios registros desde esta conexión. Intente más tarde.');

const normalizar = (c) => String(c ?? '').trim().toLowerCase();
const hashCodigo = (correo, codigo) => createHmac('sha256', env.codigoSecreto).update(`registro:${correo}:${String(codigo ?? '').trim()}`).digest('hex');
const codigoValido = async (correo, codigo, usar) =>
  (await pool.query('SELECT empresa.f_validar_codigo_registro($1, $2, $3) AS ok', [correo, hashCodigo(correo, codigo), usar])).rows[0].ok;
const cuentaDe = async (correo) => (await pool.query('SELECT * FROM workflow.f_usuario_login($1)', [correo])).rows[0] ?? null;
const longitudMinima = async () => Number((await pool.query(`SELECT valor FROM parametricas.par_configuracion WHERE clave = 'PASSWORD_LONGITUD_MINIMA'`)).rows[0].valor);

rutas.get('/', async (_req, res) => {
  res.json((await pool.query('SELECT empresa.f_registro_disponible() AS d')).rows[0].d);
});

// Responde lo mismo exista o no la cuenta: el código sólo confirma que el correo es de quien se registra.
rutas.post('/codigo', limiteCodigo, async (req, res) => {
  const correo = normalizar(req.body?.correo);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo) || correo.length > 200) throw new ErrorApi(400, 'Indique un correo válido');
  const codigo = generarCodigo();
  const { rows } = await pool.query('SELECT empresa.f_crear_codigo_registro($1, $2) AS minutos', [correo, hashCodigo(correo, codigo)]);
  if (rows[0].minutos !== null) await enviarCodigo(correo, codigo, 'confirmar su correo en Párroco Control', rows[0].minutos);
  res.json({ mensaje: 'Le enviamos un código a su correo. Revise también el correo no deseado.' });
});

// Con el código correcto, dice si el correo ya tiene cuenta: entonces se pide su contraseña de siempre.
rutas.post('/verificar', limiteVerificar, async (req, res) => {
  const correo = normalizar(req.body?.correo);
  if (!(await codigoValido(correo, req.body?.codigo, false))) throw new ErrorApi(400, 'El código es incorrecto o venció');
  const u = await cuentaDe(correo);
  if (u && u.estado_wf !== 'ACTIVO') throw new ErrorApi(400, 'Esa cuenta está suspendida. Escríbanos para ayudarle');
  res.json({ cuentaExiste: Boolean(u?.password_hash), minimo: await longitudMinima() });
});

rutas.post('/', limiteRegistro, async (req, res) => {
  // Campo oculto: sólo lo llenan los robots. No se registra nada.
  if (req.body?.sitio_web) throw new ErrorApi(400, 'No pudimos completar el registro');
  const correo = normalizar(req.body?.correo);
  const password = String(req.body?.password ?? '');
  if (!(await codigoValido(correo, req.body?.codigo, false))) throw new ErrorApi(400, 'El código es incorrecto o venció. Pida otro');
  if (req.body?.acepto_contrato !== true) throw new ErrorApi(400, 'Lea y acepte el contrato de servicio');

  const u = await cuentaDe(correo);
  let passwordHash;
  if (u?.password_hash) {
    if (u.estado_wf !== 'ACTIVO') throw new ErrorApi(400, 'Esa cuenta está suspendida. Escríbanos para ayudarle');
    if (!(await compararPassword(password, u.password_hash))) throw new ErrorApi(400, 'La contraseña de su cuenta no es correcta');
    passwordHash = u.password_hash;
  } else {
    const minimo = await longitudMinima();
    if (password.length < minimo) throw new ErrorApi(400, `La contraseña debe tener al menos ${minimo} caracteres`);
    passwordHash = await hashPassword(password);
  }

  const datos = { ...req.body, correo, ip: req.ip, password_hash: passwordHash };
  delete datos.password;
  delete datos.codigo;
  // Crear la parroquia genera su clave de cifrado: la clave maestra se fija sólo para esta transacción.
  const cliente = await pool.connect();
  let rows;
  try {
    await cliente.query('BEGIN');
    await cliente.query(`SELECT set_config('pc.clave_maestra', $1, true)`, [env.claveMaestra]);
    ({ rows } = await cliente.query('CALL empresa.p_registro_directo($1)', [JSON.stringify(datos)]));
    await cliente.query(rows[0].correcto ? 'COMMIT' : 'ROLLBACK');
  } catch (e) {
    await cliente.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    cliente.release();
  }
  if (!rows[0].correcto) throw new ErrorApi(400, rows[0].notificacion);
  await codigoValido(correo, req.body?.codigo, true);

  // Ya quedó registrado: un fallo del correo no lo deshace.
  darBienvenidaRegistro(correo, req.body?.nombres ?? '', datos.tipo).catch((e) => console.error('Bienvenida del registro:', e.message));
  const donde = datos.tipo === 'PEREGRINACIONES' ? 'Movimiento (peregrinaciones)' : (datos.parroquias ?? []).map((p) => p.nombre ?? `sede ${p.id_sede}`).join(', ');
  avisarSolicitud({ nombre: `${datos.nombres ?? ''} ${datos.apellidos ?? ''}`.trim(), correo, telefono: datos.telefono, parroquia: donde,
    mensaje: 'Se registró solo desde el portal y ya está usando el sistema. Revíselo en Solicitudes.' }).catch((e) => console.error('Aviso de registro:', e.message));
  res.json({ mensaje: rows[0].notificacion });
});
