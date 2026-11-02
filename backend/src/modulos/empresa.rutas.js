import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar } from '../middlewares/autenticar.js';
import { enviarBienvenida } from '../utils/correo.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { hashPassword, passwordTemporal } from '../utils/seguridad.js';

export const rutas = Router();
rutas.use(autenticar);

rutas.use((req, _res, next) => {
  if (req.ctx.idParroquia) throw new ErrorApi(400, 'Salga de la parroquia para administrar el sistema');
  next();
});

rutas.get('/parroquias', async (req, res) => {
  const datos = await enContexto(req.ctx, async (c) => ({
    parroquias: await filas(c, 'SELECT * FROM parroquia.f_listar_parroquias()'),
    acciones: await filas(c, `SELECT * FROM workflow.f_acciones_disponibles('PARROQUIAS', 'INICIAL')`),
  }));
  res.json(datos);
});

rutas.get('/sedes', async (req, res) => {
  const datos = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM parametricas.f_buscar_sede($1)', [String(req.query.buscar ?? '')]));
  res.json({ datos });
});

rutas.post('/parroquias', async (req, res) => {
  const temporal = passwordTemporal();
  const datos = { ...req.body };
  if (datos.transaccion === 'CREAR_PARROQUIA') datos.password_hash = await hashPassword(temporal);
  const r = await enContexto(req.ctx, async (c) => {
    const resultado = await gestionar(c, 'parroquia.p_gestion_parroquia', datos);
    if (resultado.codigo === 201) await enviarBienvenida(datos.correo, datos.nombres, temporal);
    return resultado;
  });
  res.json(r);
});
