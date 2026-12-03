import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { enviarArchivo } from '../utils/archivos.js';
import { comunionPdf } from '../utils/comunionPdf.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { datosImpresion } from '../utils/impresion.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? v : null);

rutas.get('/parametros', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT sacramentos.f_parametros_comunion() AS datos'));
  res.json(fila.datos);
});

// Sin semana devuelve todas las solicitudes; con semana, sólo las visitas de esa semana.
rutas.get('/', async (req, res) => {
  const lunes = fecha(req.query.semana);
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM sacramentos.f_listar_comunion($1, $2)', [lunes, !lunes])) });
});

// Listado de la semana de un encargado ('C<id>', 'M<id>' o 'sin') para imprimir, con una casilla por visita.
rutas.get('/semana.pdf', async (req, res) => {
  const lunes = fecha(req.query.semana);
  if (!lunes) throw new ErrorApi(400, 'Indique la semana');
  const encargado = String(req.query.encargado ?? 'sin');
  const { visitas, parroquia } = await enContexto(req.ctx, async (c) => ({
    visitas: (await filas(c, 'SELECT * FROM sacramentos.f_listar_comunion($1, false)', [lunes])).filter((v) => (v.encargado ?? 'sin') === encargado),
    parroquia: (await filas(c, 'SELECT nombre FROM parroquia.parroquias WHERE id_parroquia = workflow.f_ctx_parroquia()'))[0]?.nombre ?? '',
  }));
  if (!visitas.length) throw new ErrorApi(404, 'No hay visitas de ese encargado en la semana');
  const bytes = await comunionPdf({ parroquia, lunes, encargado: visitas[0].ministro ?? 'Sin encargado asignado', visitas },
    { impresion: await datosImpresion(req.ctx.idParroquia) });
  enviarArchivo(res, Buffer.from(bytes), 'application/pdf', `comunion-${lunes}.pdf`);
});

rutas.post('/', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'sacramentos.p_gestion_comunion', req.body)));
});

// Marca o desmarca la visita de una fecha como entregada (si el párroco activó el control).
rutas.post('/entrega', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'sacramentos.p_entrega_comunion', req.body)));
});

// El párroco enciende o apaga el control de la entrega.
rutas.post('/control', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'sacramentos.p_control_entrega_comunion', req.body)));
});

// Varios feligreses a un grupo de ministros de la comunión de una vez.
rutas.post('/ministros', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'sacramentos.p_agregar_ministros', req.body)));
});
