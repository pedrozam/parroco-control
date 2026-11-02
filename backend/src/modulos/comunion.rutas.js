import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? v : null);

rutas.get('/parametros', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT sacramentos.f_parametros_comunion() AS datos'));
  res.json(fila.datos);
});

// Sin semana devuelve todas las solicitudes; con semana, sólo las visitas de esa semana.
rutas.get('/', async (req, res) => {
  const lunes = fecha(req.query.semana);
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM sacramentos.f_listar_comunion($1, $2)', [lunes, !lunes])) });
});

rutas.post('/', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'sacramentos.p_gestion_comunion', req.body)));
});
