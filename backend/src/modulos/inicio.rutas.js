import { Router } from 'express';
import { enContexto, filas } from '../db/contexto.js';
import { autenticar } from '../middlewares/autenticar.js';

export const rutas = Router();

rutas.get('/', autenticar, async (req, res) => {
  const datos = await enContexto(req.ctx, async (c) => ({
    menu: await filas(c, 'SELECT * FROM workflow.f_menu_usuario()'),
    accesos: await filas(c, 'SELECT * FROM workflow.f_accesos_usuario()'),
    suscripcion: (await filas(c, 'SELECT empresa.f_aviso_suscripcion() AS aviso'))[0].aviso,
    entregas: (await filas(c, 'SELECT empresa.f_contar_entregas_recibidas() AS n'))[0].n,
    avisos: (await filas(c, 'SELECT empresa.f_mis_avisos() AS a'))[0].a,
    tareas: req.ctx.idParroquia ? (await filas(c, 'SELECT personal.f_mis_tareas() AS t'))[0].t : [],
    servicios: req.ctx.idParroquia ? (await filas(c, 'SELECT grupos.f_mis_servicios() AS s'))[0].s : [],
  }));
  res.json(datos);
});

// Bloques del Inicio según el perfil: agenda, contabilidad, caja, atención, módulos, empresa, soporte.
rutas.get('/tablero', autenticar, async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT workflow.f_tablero() AS t'));
  res.set('Cache-Control', 'no-store');
  res.json(f.t);
});
