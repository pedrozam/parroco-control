// Artículos de ayuda para quien tiene sesión, y su administración por soporte.
import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar } from '../middlewares/autenticar.js';
import { ErrorApi } from '../utils/ErrorApi.js';

export const rutas = Router();
rutas.use(autenticar);

const id = (v) => Number(v) || 0;
const uno = async (req, sql, valores = []) => (await enContexto(req.ctx, (c) => filas(c, sql, valores)))[0]?.d ?? null;
const clave = (req) => `u:${req.ctx.idUsuario}`;

rutas.get('/modulos', async (req, res) => res.json(await uno(req, 'SELECT empresa.f_modulos_ayuda() AS d')));
rutas.get('/articulos', async (req, res) => {
  const texto = String(req.query.texto ?? '').slice(0, 120);
  res.json(await uno(req, 'SELECT empresa.f_ayuda($1, $2, false, $3) AS d', [texto, Number(req.query.modulo) || null, req.query.registrar === '1']));
});
rutas.get('/articulos/:id', async (req, res) => {
  const d = await uno(req, 'SELECT empresa.f_ayuda_articulo($1, false, $2) AS d', [id(req.params.id), clave(req)]);
  if (!d) throw new ErrorApi(404, 'No encontramos el artículo');
  res.json(d);
});
rutas.post('/articulos/:id/voto', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_votar_ayuda', { id: id(req.params.id), util: req.body?.util === true, clave: clave(req), publico: false })));
});

rutas.get('/admin', async (req, res) => res.json(await uno(req, 'SELECT empresa.f_ayuda_admin() AS d')));
rutas.post('/admin', async (req, res) => res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_ayuda', req.body))));
