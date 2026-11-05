// Personal de la parroquia, planillas, pagos, vacaciones y turnos (módulo adicional "Personal").
import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { ErrorApi } from '../utils/ErrorApi.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const id = (v) => Number(v) || 0;
const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? v : null);
const uno = (ruta, funcion, mensaje) => rutas.get(ruta, async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, `SELECT ${funcion}($1) AS datos`, [id(req.params.id)]));
  if (!f.datos) throw new ErrorApi(404, mensaje);
  res.json(f.datos);
});
const gestion = (ruta, procedimiento) => rutas.post(ruta, async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, procedimiento, req.body)));
});

rutas.get('/parametros', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT personal.f_parametros() AS datos'));
  if (!f.datos) throw new ErrorApi(403, 'No tiene acceso al personal de la parroquia');
  res.json(f.datos);
});
rutas.get('/personas', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM personal.f_listar_personal()')) });
});
uno('/personas/:id', 'personal.f_personal', 'No encontramos a la persona');
gestion('/personas', 'personal.p_gestion_personal');
rutas.get('/planillas', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM personal.f_listar_planillas()')) });
});
uno('/planillas/:id', 'personal.f_planilla', 'No encontramos la planilla');
gestion('/planillas', 'personal.p_gestion_planilla');
gestion('/pagos', 'personal.p_gestion_pago_personal');
gestion('/vacaciones', 'personal.p_gestion_vacacion');
rutas.get('/turnos', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT personal.f_listar_turnos($1) AS datos', [fecha(req.query.desde) ?? new Date().toLocaleDateString('en-CA')]));
  res.json({ datos: f.datos });
});
gestion('/turnos', 'personal.p_gestion_turno');
// Lo puede usar cualquiera del personal que tenga usuario, sin otro permiso.
gestion('/mis-tareas', 'personal.p_marcar_tarea');
