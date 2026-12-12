import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { enviarArchivo } from '../utils/archivos.js';
import { listaCatequesisPdf } from '../utils/listaCatequesisPdf.js';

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

// Reservas de cupo hechas desde la página de la parroquia: se confirman eligiendo a cada persona en feligreses.
rutas.get('/reservas', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT catequesis.f_reservas() AS datos'));
  res.json({ datos: fila.datos });
});

rutas.post('/reservas', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'catequesis.p_gestion_reserva', req.body)));
});

rutas.get('/sesiones/:id', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM catequesis.f_lista_sesion($1)', [Number(req.params.id) || 0])) });
});

rutas.post('/inscripciones', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'catequesis.p_gestion_inscripcion', req.body)));
});

// Miembros de los grupos parroquiales que se pueden elegir como responsables.
rutas.get('/miembros-grupos', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM catequesis.f_miembros_grupos()')) });
});

// Lista de asistencia de un grupo en PDF, para que el responsable sin usuario la llene a mano.
rutas.get('/grupos/:id/lista', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT catequesis.f_lista_grupo($1) AS l', [Number(req.params.id) || 0]));
  if (!f.l) throw new ErrorApi(404, 'No encontramos ese grupo');
  enviarArchivo(res, await listaCatequesisPdf(f.l), 'application/pdf', `lista-${String(f.l.grupo).toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`);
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
