// Grupos parroquiales, sus miembros y los servicios litúrgicos que se les asignan (módulo adicional "Grupos parroquiales").
import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { ErrorApi } from '../utils/ErrorApi.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const id = (v) => Number(v) || 0;
const uno = (ruta, sql, mensaje) => rutas.get(ruta, async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, sql, [id(req.params.id)]));
  if (!f.datos) throw new ErrorApi(404, mensaje);
  res.json(f.datos);
});
const gestion = (ruta, procedimiento) => rutas.post(ruta, async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, procedimiento, req.body)));
});

rutas.get('/parametros', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT grupos.f_parametros() AS datos'));
  if (!f.datos) throw new ErrorApi(403, 'No tiene acceso a los grupos parroquiales');
  res.json(f.datos);
});
rutas.get('/', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM grupos.f_listar_grupos()')) });
});
uno('/:id', 'SELECT grupos.f_grupo($1) AS datos', 'No encontramos el grupo');
rutas.get('/:id/misas', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT grupos.f_misas($1) AS datos', [id(req.params.id)]));
  res.json({ datos: f.datos });
});
gestion('/', 'grupos.p_gestion_grupo');
gestion('/miembros', 'grupos.p_gestion_miembro');
gestion('/servicios', 'grupos.p_gestion_servicio');
