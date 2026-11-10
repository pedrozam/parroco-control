// Página web de la parroquia: configuración, avisos y solicitudes (la página pública está en publico.rutas.js).
import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { ErrorApi } from '../utils/ErrorApi.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const gestion = (ruta, procedimiento) => rutas.post(ruta, async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, procedimiento, req.body)));
});

rutas.get('/', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT web.f_pagina() AS datos'));
  if (!f.datos) throw new ErrorApi(403, 'No tiene acceso a la página web de la parroquia');
  res.json(f.datos);
});

gestion('/pagina', 'web.p_gestion_pagina');
gestion('/avisos', 'web.p_gestion_aviso');
gestion('/solicitudes', 'web.p_gestion_solicitud');
gestion('/directorio', 'web.p_directorio');
