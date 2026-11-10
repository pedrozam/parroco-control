import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';

// Comisiones, gastos programados y sostenibilidad: se usan dentro de la contabilidad de la empresa. La base revisa que el
// lugar sea el de la empresa y que la persona tenga el perfil de contabilidad de la empresa.
export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const uno = async (req, funcion) => (await enContexto(req.ctx, (c) => filas(c, `SELECT ${funcion}() AS d`)))[0].d;

rutas.get('/comisiones', async (req, res) => res.json(await uno(req, 'empresa.f_comisiones_panel')));
rutas.post('/comisiones', async (req, res) => res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_comisiones', req.body))));
rutas.get('/programados', async (req, res) => res.json(await uno(req, 'empresa.f_gastos_programados')));
rutas.post('/programados', async (req, res) => res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_gasto_programado', req.body))));
rutas.get('/sostenibilidad', async (req, res) => res.json(await uno(req, 'empresa.f_sostenibilidad')));
