import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar } from '../middlewares/autenticar.js';

// Avisos masivos: la empresa los redacta y los ve; cada persona marca como leídos los suyos. Los permisos los decide la base.
export const rutas = Router();
rutas.use(autenticar);

const uno = async (req, sql, valores) => (await enContexto(req.ctx, (c) => filas(c, sql, valores)))[0].r;

rutas.get('/empresa', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_listar_avisos() AS avisos, empresa.f_filtros_avisos() AS filtros'));
  res.json(f);
});
rutas.post('/empresa/contar', async (req, res) => {
  res.json({ total: await uno(req, 'SELECT empresa.f_contar_destinatarios_aviso($1) AS r', [req.body ?? {}]) });
});
rutas.post('/empresa', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_aviso', req.body)));
});

rutas.post('/:id/leido', async (req, res) => {
  await uno(req, 'SELECT empresa.f_marcar_aviso_leido($1) AS r', [Number(req.params.id) || 0]);
  res.json({ mensaje: 'Marcado como leído' });
});
