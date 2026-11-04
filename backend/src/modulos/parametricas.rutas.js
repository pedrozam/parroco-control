import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar } from '../middlewares/autenticar.js';

export const rutas = Router();
rutas.use(autenticar);

const consulta = (sql, valores) => async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, sql, valores(req))) });
};

// Son catálogos: el combo muestra todas las opciones (LIMIT NULL no recorta).
rutas.get('/territorios', consulta('SELECT * FROM parametricas.f_buscar_territorio($1, NULL, $2)', (r) => [String(r.query.buscar ?? ''), Number(r.query.circunscripcion) || null]));
rutas.get('/circunscripciones', consulta('SELECT * FROM parametricas.f_buscar_circunscripcion($1, NULL)', (r) => [String(r.query.buscar ?? '')]));
rutas.get('/sedes', consulta('SELECT * FROM parametricas.f_directorio_sedes($1, $2) LIMIT 50', (r) => [String(r.query.buscar ?? ''), Number(r.query.circunscripcion) || null]));
rutas.get('/grupos', consulta('SELECT * FROM parametricas.f_grupos_configurables()', () => []));
rutas.get('/clasificador/:grupo', consulta('SELECT * FROM parametricas.f_clasificador($1)', (r) => [r.params.grupo]));
rutas.get('/clasificador/:grupo/gestion', consulta('SELECT * FROM parametricas.f_listar_clasificador($1)', (r) => [r.params.grupo]));

rutas.post('/clasificador', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'parametricas.p_gestion_clasificador', req.body)));
});
