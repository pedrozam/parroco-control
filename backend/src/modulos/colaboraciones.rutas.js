import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar } from '../middlewares/autenticar.js';
import { ErrorApi } from '../utils/ErrorApi.js';

// Lo personal de un sacerdote o diácono: su ficha del directorio, las invitaciones que recibe y su
// agenda en todas las parroquias donde colabora. No depende de la parroquia activa.
export const rutas = Router();
rutas.use(autenticar);

const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? v : null);

rutas.get('/', async (req, res) => {
  res.json(await enContexto(req.ctx, async (c) => ({
    ficha: (await filas(c, 'SELECT parroquia.f_mi_ficha() AS f'))[0].f,
    invitaciones: await filas(c, 'SELECT * FROM parroquia.f_mis_invitaciones()'),
    parroquias: await filas(c, 'SELECT * FROM parroquia.f_mis_colaboraciones()'),
  })));
});

rutas.post('/ficha', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'parroquia.p_mi_ficha', req.body)));
});

rutas.post('/invitaciones', async (req, res) => {
  const transaccion = req.body.aceptar ? 'ACEPTAR_INVITACION' : 'RECHAZAR_INVITACION';
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'misas.p_gestion_solicitud', { transaccion, id_solicitud: req.body.id_solicitud })));
});

rutas.get('/agenda', async (req, res) => {
  const desde = fecha(req.query.desde);
  const hasta = fecha(req.query.hasta);
  if (!desde || !hasta || hasta < desde) throw new ErrorApi(422, 'Indique un rango de fechas válido');
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM misas.f_agenda_global($1, $2)', [desde, hasta])) });
});

// Su disponibilidad: lo que anota él rige en todas sus parroquias.
rutas.get('/disponibilidad', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT parroquia.f_agenda_clero(NULL) AS datos'));
  res.json(f.datos ?? { sin_clero: true });
});

rutas.post('/disponibilidad', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'parroquia.p_gestion_agenda', { ...req.body, id_clero: null })));
});
