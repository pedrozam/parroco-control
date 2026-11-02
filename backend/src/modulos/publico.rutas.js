import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { pool } from '../db/pool.js';
import { avisarSolicitud } from '../utils/correo.js';
import { ErrorApi } from '../utils/ErrorApi.js';

export const rutas = Router();

const limiteContacto = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { mensaje: 'Recibimos varias solicitudes desde esta conexión. Intente más tarde.' },
});

rutas.get('/portal', async (_req, res) => {
  const [planes, servicios, modulos, configuracion] = await Promise.all([
    pool.query('SELECT * FROM empresa.f_portal_planes()'),
    pool.query(`SELECT nombre, criterio, precio, detalle FROM empresa.servicios_adicionales WHERE estado = 'ACTIVO' ORDER BY orden`),
    pool.query('SELECT titulo, descripcion, icono, imagen, estado FROM empresa.portal_modulos ORDER BY orden'),
    pool.query('SELECT parametricas.f_portal_configuracion() AS datos'),
  ]);
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ planes: planes.rows, servicios: servicios.rows, modulos: modulos.rows, configuracion: configuracion.rows[0].datos });
});

rutas.post('/contacto', limiteContacto, async (req, res) => {
  const datos = { ...req.body, ip: req.ip };
  // Campo oculto: sólo lo llenan los robots. Se responde igual para no darles pistas.
  if (datos.sitio_web) return res.json({ mensaje: 'Recibimos su solicitud. Le escribiremos pronto.' });

  const { rows } = await pool.query('CALL empresa.p_registrar_solicitud($1)', [JSON.stringify(datos)]);
  if (!rows[0].correcto) throw new ErrorApi(400, rows[0].notificacion);
  // La solicitud ya quedó guardada: un fallo del correo no debe rechazarla.
  avisarSolicitud(datos).catch((e) => console.error('Aviso de solicitud:', e.message));
  res.json({ mensaje: rows[0].notificacion });
});
