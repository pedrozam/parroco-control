import { Router } from 'express';
import { pool } from '../db/pool.js';
import { autenticar } from '../middlewares/autenticar.js';
import { ErrorApi } from '../utils/ErrorApi.js';

// Los acuerdos de confidencialidad que la persona tiene que aceptar. Se usan antes de elegir parroquia, sin contexto.
export const rutas = Router();
rutas.use(autenticar);

rutas.get('/', async (req, res) => {
  const { rows } = await pool.query('SELECT empresa.f_confidencialidad_pendiente($1) AS d', [req.usuario.id]);
  res.json({ pendientes: rows[0].d });
});

rutas.post('/', async (req, res) => {
  const id = Number(req.body?.id) || 0;
  if (req.body?.acepto !== true) throw new ErrorApi(400, 'Marque que leyó y acepta el acuerdo');
  const { rows } = await pool.query('SELECT empresa.f_aceptar_confidencialidad($1, $2, $3) AS ok', [req.usuario.id, id, req.ip]);
  if (!rows[0].ok) throw new ErrorApi(400, 'Ese acuerdo ya no está pendiente');
  const { rows: r } = await pool.query('SELECT empresa.f_confidencialidad_pendiente($1) AS d', [req.usuario.id]);
  res.json({ mensaje: 'Acuerdo aceptado', pendientes: r[0].d });
});
