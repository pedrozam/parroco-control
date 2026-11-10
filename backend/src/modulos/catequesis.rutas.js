import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { ErrorApi } from '../utils/ErrorApi.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

rutas.get('/parametros', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT catequesis.f_parametros() AS datos'));
  // Sin el módulo de catequesis en el plan, la base no entrega nada.
  if (!fila.datos) throw new ErrorApi(403, 'El plan de la parroquia no incluye Catequesis');
  res.json(fila.datos);
});

rutas.get('/requisitos', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM catequesis.f_listar_requisitos()')) });
});

rutas.post('/requisitos', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'catequesis.p_gestion_requisito', req.body)));
});

rutas.get('/sesiones/:id', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM catequesis.f_lista_sesion($1)', [Number(req.params.id) || 0])) });
});

rutas.post('/inscripciones', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'catequesis.p_gestion_inscripcion', req.body)));
});

rutas.get('/', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM catequesis.f_listar_cursos()')) });
});

rutas.get('/:id', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT catequesis.f_detalle_curso($1) AS datos', [Number(req.params.id) || 0]));
  if (!fila.datos) throw new ErrorApi(404, 'No encontramos ese curso');
  res.json(fila.datos);
});

rutas.post('/', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'catequesis.p_gestion_curso', req.body)));
});
