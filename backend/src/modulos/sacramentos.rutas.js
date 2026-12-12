import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { avisarInvitacion } from '../utils/correo.js';
import { ErrorApi } from '../utils/ErrorApi.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const POR_PAGINA = 50;
const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? v : null);

rutas.get('/parametros', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT sacramentos.f_parametros() AS datos'));
  res.json(fila.datos);
});

rutas.get('/libros', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM sacramentos.f_listar_libros($1)', [Number(req.query.tipo) || null])) });
});

rutas.post('/libros', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'sacramentos.p_gestion_libro', req.body)));
});

rutas.get('/libros/:id/siguiente', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM sacramentos.f_siguiente_partida($1)', [Number(req.params.id) || 0]));
  res.json(fila);
});

rutas.get('/', async (req, res) => {
  const { buscar, tipo, desde, hasta, estado, pagina } = req.query;
  const salto = Math.max(0, Number(pagina) || 0) * POR_PAGINA;
  const datos = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM sacramentos.f_buscar($1, $2, $3, $4, $5, $6, $7)',
    [String(buscar ?? ''), Number(tipo) || null, fecha(desde), fecha(hasta), estado ? String(estado) : null, POR_PAGINA + 1, salto]));
  res.json({ datos: datos.slice(0, POR_PAGINA), hayMas: datos.length > POR_PAGINA });
});

rutas.get('/celebrantes', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM sacramentos.f_celebrantes($1, $2)', [Number(req.query.tipo) || 0, String(req.query.buscar ?? '').slice(0, 80)])) });
});

rutas.get('/misas', async (req, res) => {
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.fecha ?? '')) ? req.query.fecha : null;
  if (!fecha) throw new ErrorApi(422, 'Indique la fecha');
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM sacramentos.f_misas_del_dia($1)', [fecha])) });
});

// Requisitos y preparación (curso o catequesis) de cada sacramento, y si se muestran en la página.
rutas.get('/preparacion', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT sacramentos.f_preparacion() AS datos'));
  if (!fila.datos) throw new ErrorApi(403, 'No tiene acceso a los requisitos de los sacramentos');
  res.json(fila.datos);
});

rutas.post('/preparacion', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'sacramentos.p_gestion_preparacion', req.body)));
});

rutas.get('/:id', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT sacramentos.f_detalle($1) AS datos', [Number(req.params.id) || 0]));
  if (!fila.datos) throw new ErrorApi(404, 'No encontramos ese registro');
  res.json(fila.datos);
});

// Invitar a un sacerdote del directorio (código 201) también se avisa por correo; si el correo falla, el registro queda igual.
rutas.post('/', async (req, res) => {
  const r = await enContexto(req.ctx, async (c) => {
    const resultado = await gestionar(c, 'sacramentos.p_gestion_sacramento', req.body);
    if (resultado.codigo === 201) [resultado.aviso] = await filas(c, 'SELECT * FROM sacramentos.f_aviso_celebrante($1)', [resultado.id]);
    return resultado;
  });
  const { aviso, ...respuesta } = r;
  if (aviso) avisarInvitacion(aviso.correo, aviso).catch((e) => console.error('Aviso de invitación:', e.message));
  res.json(respuesta);
});
