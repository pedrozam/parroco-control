// Estadísticas de la empresa y de cada parroquia. La base entrega filas planas por reporte y el navegador las cuenta y
// grafica (como en el SINNA). Excel: el navegador manda lo que generó (resumen de cada gráfica y los datos filtrados).
import ExcelJS from 'exceljs';
import express, { Router } from 'express';
import { enContexto, filas } from '../db/contexto.js';
import { autenticar } from '../middlewares/autenticar.js';
import { ErrorApi } from '../utils/ErrorApi.js';

export const rutas = Router();
rutas.use(autenticar);

const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v) : null);

rutas.get('/', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT workflow.f_estadisticas_disponibles() AS d'));
  res.json({ reportes: f.d });
});

// Excel: hasta 12 hojas y 100 000 filas en total. El límite del cuerpo es propio de esta ruta.
const LIMITE_FILAS = 100000;
const ENCABEZADO = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E3A44' } };
const nombreHoja = (t, usados) => {
  let base = String(t ?? 'Hoja').replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 28) || 'Hoja';
  let n = 2;
  while (usados.has(base.toLowerCase())) base = `${base.slice(0, 25)} ${n++}`;
  usados.add(base.toLowerCase());
  return base;
};
rutas.post('/excel', express.json({ limit: '15mb' }), async (req, res) => {
  const { titulo, hojas } = req.body ?? {};
  if (!Array.isArray(hojas) || !hojas.length || hojas.length > 12) throw new ErrorApi(400, 'No hay nada para descargar');
  if (hojas.reduce((s, h) => s + (Array.isArray(h.filas) ? h.filas.length : 0), 0) > LIMITE_FILAS) throw new ErrorApi(400, 'Son demasiadas filas: acote el rango de fechas');
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Párroco Control';
  const usados = new Set();
  for (const h of hojas) {
    const columnas = (Array.isArray(h.columnas) ? h.columnas : []).slice(0, 60).map((c) => ({ campo: String(c.campo), etiqueta: String(c.etiqueta ?? c.campo).slice(0, 80) }));
    if (!columnas.length) continue;
    const hoja = libro.addWorksheet(nombreHoja(h.nombre, usados), { views: [{ state: 'frozen', ySplit: h.subtitulo ? 3 : 1 }] });
    if (h.subtitulo) {
      hoja.addRow([String(h.subtitulo).slice(0, 300)]).font = { italic: true };
      hoja.addRow([]);
    }
    const cabecera = hoja.addRow(columnas.map((c) => c.etiqueta));
    cabecera.eachCell((celda) => { celda.font = { bold: true, color: { argb: 'FFFFFFFF' } }; celda.fill = ENCABEZADO; });
    for (const fila of Array.isArray(h.filas) ? h.filas : []) {
      hoja.addRow(columnas.map((c) => {
        const v = fila?.[c.campo];
        if (Array.isArray(v)) return v.join(', ');
        return v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : v;
      }));
    }
    columnas.forEach((c, i) => { hoja.getColumn(i + 1).width = Math.min(50, Math.max(12, c.etiqueta.length + 4)); });
  }
  const nombre = `${String(titulo ?? 'estadisticas').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').toLowerCase().slice(0, 60) || 'estadisticas'}.xlsx`;
  res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${nombre}"`, 'Cache-Control': 'no-store' });
  res.send(Buffer.from(await libro.xlsx.writeBuffer()));
});

rutas.get('/:reporte', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT workflow.f_estadistica($1, $2, $3) AS d', [String(req.params.reporte).slice(0, 40), fecha(req.query.desde), fecha(req.query.hasta)]));
  if (!f.d) throw new ErrorApi(403, 'No tiene acceso a este reporte');
  res.set('Cache-Control', 'no-store');
  res.json({ datos: f.d });
});
