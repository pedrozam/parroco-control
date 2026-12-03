import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { ErrorApi } from '../utils/ErrorApi.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const POR_PAGINA = 50;

rutas.get('/parametros', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT comun.f_parametros_persona() AS datos'));
  res.json(fila.datos);
});

rutas.get('/', async (req, res) => {
  const pagina = Math.max(0, Number(req.query.pagina) || 0);
  const datos = await enContexto(req.ctx, (c) =>
    filas(c, 'SELECT * FROM comun.f_listar_personas($1, $2, $3)', [String(req.query.buscar ?? ''), POR_PAGINA + 1, pagina * POR_PAGINA]));
  res.json({ datos: datos.slice(0, POR_PAGINA), hayMas: datos.length > POR_PAGINA });
});

rutas.get('/buscar', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM comun.f_buscar_persona($1)', [String(req.query.buscar ?? '')])) });
});

rutas.get('/alertas', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM comun.f_listar_alertas()')) });
});

rutas.post('/alertas', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'comun.p_gestion_alerta', req.body)));
});

rutas.post('/fusion', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'comun.p_gestion_fusion', req.body)));
});

rutas.post('/coincidencias', async (req, res) => {
  const numeros = (req.body?.numeros ?? []).map(String).filter(Boolean);
  const excluir = Number(req.body?.id_persona) || null;
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM comun.f_coincidencias($1, $2)', [numeros, excluir])) });
});

// Lo que un formulario escribió del feligrés elegido (celular, correo, dirección) pasa a su registro.
rutas.post('/contacto', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'comun.p_actualizar_contacto', req.body)));
});

rutas.get('/:id', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT comun.f_detalle_persona($1) AS datos', [Number(req.params.id) || 0]));
  if (!fila.datos) throw new ErrorApi(404, 'No encontramos a esa persona');
  res.json(fila.datos);
});

rutas.post('/', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'comun.p_gestion_persona', req.body)));
});
