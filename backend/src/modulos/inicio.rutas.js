import { Router } from 'express';
import { enContexto, filas } from '../db/contexto.js';
import { autenticar } from '../middlewares/autenticar.js';

export const rutas = Router();

rutas.get('/', autenticar, async (req, res) => {
  const datos = await enContexto(req.ctx, async (c) => ({
    menu: await filas(c, 'SELECT * FROM workflow.f_menu_usuario()'),
    accesos: await filas(c, 'SELECT * FROM workflow.f_accesos_usuario()'),
    suscripcion: (await filas(c, 'SELECT empresa.f_aviso_suscripcion() AS aviso'))[0].aviso,
  }));
  res.json(datos);
});
