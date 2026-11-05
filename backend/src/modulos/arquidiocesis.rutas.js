import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { armarReporteArquidiocesis, TIPOS_REPORTE } from '../utils/reportesArquidiocesis.js';
import { nombreArchivo, reporteExcel, reportePdf } from '../utils/reportesContabilidad.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? v : null);
const uno = async (req, sql, params = []) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, sql, params));
  return fila?.datos ?? null;
};

rutas.get('/parametros', async (req, res) => {
  const datos = await uno(req, 'SELECT arquidiocesis.f_parametros() AS datos');
  if (!datos) throw new ErrorApi(403, 'No tiene acceso a este módulo');
  res.json(datos);
});

rutas.get('/campanas', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM arquidiocesis.f_campanas()')) });
});

rutas.get('/campanas/:id', async (req, res) => {
  const datos = await uno(req, 'SELECT arquidiocesis.f_campana($1) AS datos', [Number(req.params.id) || 0]);
  if (!datos) throw new ErrorApi(404, 'No encontramos esa colecta');
  res.json(datos);
});

rutas.post('/campanas', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'arquidiocesis.p_gestion_campana', req.body)));
});

rutas.get('/estipendio', async (req, res) => {
  const datos = await uno(req, 'SELECT arquidiocesis.f_estipendio() AS datos');
  if (!datos) throw new ErrorApi(403, 'No tiene acceso a este módulo');
  res.json(datos);
});

rutas.post('/estipendio', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'arquidiocesis.p_gestion_estipendio', req.body)));
});

rutas.post('/entregas', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'arquidiocesis.p_gestion_entrega', req.body)));
});

rutas.get('/reportes/:tipo', async (req, res) => {
  if (!TIPOS_REPORTE.includes(req.params.tipo)) throw new ErrorApi(404, 'Ese reporte no existe');
  const datos = await uno(req, 'SELECT arquidiocesis.f_reporte($1, $2, $3) AS datos', [req.params.tipo, fecha(req.query.desde), fecha(req.query.hasta)]);
  if (!datos) throw new ErrorApi(403, 'No tiene acceso a los reportes');
  if (datos.error) throw new ErrorApi(422, datos.error);
  const reporte = armarReporteArquidiocesis(req.params.tipo, datos);
  if (req.query.formato === 'xlsx') {
    res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${nombreArchivo(reporte, 'xlsx')}"`, 'Cache-Control': 'no-store' });
    res.send(Buffer.from(await reporteExcel(reporte)));
    return;
  }
  if (req.query.formato === 'pdf') {
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${nombreArchivo(reporte, 'pdf')}"`, 'Cache-Control': 'no-store' });
    res.send(Buffer.from(await reportePdf(reporte)));
    return;
  }
  res.set('Cache-Control', 'no-store');
  res.json(reporte);
});
