import { Router } from 'express';
import { enContexto, filas } from '../db/contexto.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { autenticar } from '../middlewares/autenticar.js';

export const rutas = Router();

rutas.get('/', autenticar, async (req, res) => {
  const datos = await enContexto(req.ctx, async (c) => ({
    menu: await filas(c, 'SELECT * FROM workflow.f_menu_usuario()'),
    accesos: await filas(c, 'SELECT * FROM workflow.f_accesos_usuario()'),
    barra: (await filas(c, 'SELECT workflow.f_barra_usuario() AS b'))[0].b,
    generales: (await filas(c, 'SELECT workflow.f_menus_generales() AS g'))[0].g,
    puedeEliminar: (await filas(c, 'SELECT workflow.f_puede_eliminar() AS p'))[0].p,
    suscripcion: (await filas(c, 'SELECT empresa.f_aviso_suscripcion() AS aviso'))[0].aviso,
    entregas: (await filas(c, 'SELECT empresa.f_contar_entregas_recibidas() AS n'))[0].n,
    avisos: (await filas(c, 'SELECT empresa.f_mis_avisos() AS a'))[0].a,
    tareas: req.ctx.idParroquia ? (await filas(c, 'SELECT personal.f_mis_tareas() AS t'))[0].t : [],
    servicios: req.ctx.idParroquia ? (await filas(c, 'SELECT grupos.f_mis_servicios() AS s'))[0].s : [],
  }));
  res.json(datos);
});

// Accesos de la barra inferior que el usuario eligió para un módulo (área 0: lo general). Una lista vacía vuelve a los de siempre.
// Es una preferencia personal: se guarda aunque la suscripción esté en sólo consulta.
rutas.post('/barra', autenticar, async (req, res) => {
  const [r] = await enContexto(req.ctx, (c) => filas(c, 'CALL workflow.p_guardar_barra($1)', [JSON.stringify(req.body ?? {})]));
  if (!r.correcto) throw new ErrorApi(400, r.notificacion);
  res.json({ mensaje: r.notificacion });
});

// Asistente de configuración del párroco: pasos con su avance, y «Continuaré luego» o volver a mostrarlo.
rutas.get('/asistente', autenticar, async (req, res) => {
  if (!req.ctx.idParroquia) return res.json(null);
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT parroquia.f_asistente() AS a'));
  res.set('Cache-Control', 'no-store').json(f.a);
});

rutas.post('/asistente', autenticar, async (req, res) => {
  await enContexto(req.ctx, (c) => filas(c, 'SELECT parroquia.f_asistente_posponer($1)', [Boolean(req.body?.pospuesto)]));
  res.json({ mensaje: req.body?.pospuesto ? 'Puede continuar cuando quiera desde el menú: Continuar configuración' : 'Sigamos con la configuración' });
});

// Bloques del Inicio según el perfil: agenda, contabilidad, caja, atención, módulos, empresa, soporte.
rutas.get('/tablero', autenticar, async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT workflow.f_tablero() AS t'));
  res.set('Cache-Control', 'no-store');
  res.json(f.t);
});
