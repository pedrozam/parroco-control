import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { comprobantePdf, opcionesRecibo } from '../utils/comprobantePdf.js';
import { datosImpresion } from '../utils/impresion.js';
import { ErrorApi } from '../utils/ErrorApi.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? v : null);
const ORIGENES = ['SACRAMENTO', 'INTENCION', 'CERTIFICADO', 'SERVICIO'];

rutas.get('/parametros', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT cobros.f_parametros() AS datos'));
  res.json(fila.datos);
});

rutas.get('/estado/:origen/:id', async (req, res) => {
  if (!ORIGENES.includes(req.params.origen)) throw new ErrorApi(404, 'Recurso no encontrado');
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT cobros.f_estado_cobro($1, $2) AS datos', [req.params.origen, Number(req.params.id) || 0]));
  if (!fila.datos) throw new ErrorApi(404, 'No encontramos ese registro');
  res.json(fila.datos);
});

rutas.get('/ajustes', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM cobros.f_listar_ajustes()')) });
});

rutas.post('/ajustes', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'cobros.p_gestion_ajuste', req.body)));
});

rutas.get('/correcciones', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM cobros.f_listar_correcciones()')) });
});

rutas.post('/correcciones', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'cobros.p_gestion_correccion', req.body)));
});

rutas.get('/servicios', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM cobros.f_servicios_por_cobrar($1)', [String(req.query.buscar ?? '').slice(0, 80)])) });
});

// Otros servicios: conceptos propios de la parroquia y de la escala que no van ligados a un sacramento, intención o certificado.
rutas.get('/otros', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT cobros.f_listar_servicios() AS datos'));
  res.json(f.datos);
});

rutas.post('/otros', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'cobros.p_gestion_servicio', req.body)));
});

rutas.get('/talonarios', async (req, res) => {
  res.json(await enContexto(req.ctx, async (c) => ({
    datos: await filas(c, 'SELECT * FROM cobros.f_listar_talonarios()'),
    anulados: await filas(c, 'SELECT * FROM cobros.f_listar_recibos_anulados()'),
  })));
});

rutas.post('/talonarios', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'cobros.p_gestion_talonario', req.body)));
});

rutas.get('/:id/comprobante', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT cobros.f_comprobante($1) AS datos', [Number(req.params.id) || 0]));
  if (!fila.datos) throw new ErrorApi(404, 'No encontramos ese cobro');
  if (!fila.datos.automatico) throw new ErrorApi(422, 'El comprobante de este cobro es el recibo preimpreso');
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="recibo-${fila.datos.numero}.pdf"`, 'Cache-Control': 'no-store' });
  res.send(Buffer.from(await comprobantePdf(fila.datos, { ...opcionesRecibo(req.query), impresion: await datosImpresion(fila.datos.id_parroquia) })));
});

rutas.get('/', async (req, res) => {
  const desde = fecha(req.query.desde);
  const hasta = fecha(req.query.hasta);
  if (!desde || !hasta || hasta < desde) throw new ErrorApi(422, 'Indique un rango de fechas válido');
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM cobros.f_listar_cobros($1, $2)', [desde, hasta])) });
});

rutas.post('/', async (req, res) => {
  // Con «ids», varios servicios del mismo origen se cobran con un solo recibo.
  const procedimiento = Array.isArray(req.body?.ids) ? 'cobros.p_cobrar_varios' : 'cobros.p_gestion_cobro';
  res.json(await enContexto(req.ctx, (c) => gestionar(c, procedimiento, req.body)));
});
