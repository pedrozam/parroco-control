import ExcelJS from 'exceljs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const MM = 72 / 25.4;
const ANCHO = 216 * MM;
const ALTO = 279 * MM;
const MARGEN = 16 * MM;
const TINTA = rgb(0.1, 0.13, 0.15);
const GRIS = rgb(0.4, 0.45, 0.48);
const FONDO = rgb(0.93, 0.94, 0.95);

const numero = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const bs = (v) => `Bs ${numero(v)}`;
const fecha = (v) => (v ? new Date(v).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/La_Paz' }) : '—');
const dia = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
// Helvetica sólo admite Latin-1: lo demás se reemplaza para que el PDF no falle.
const imprimible = (t) => String(t ?? '').replace(/[‐-―]/g, '-').replace(/[^\x20-\x7e\xa0-\xff]/g, '?');

const total = (grupos) => grupos.reduce((s, g) => s + Number(g.total), 0);
// Los pagos digitales, juntos por la cuenta de banco donde se recibieron.
const porCuenta = (digital) => Object.values(digital.reduce((acc, d) => {
  (acc[d.cuenta] ??= { grupo: d.cuenta, total: 0, filas: [] }).filas.push(d);
  acc[d.cuenta].total += Number(d.monto);
  return acc;
}, {}));
const detalleDigital = (d) => [d.grupo, d.descripcion, `${d.medio}${d.referencia ? ` ${d.referencia}` : ''}`, d.verificado ? '' : 'sin verificar'].filter(Boolean).join(' · ');

const TITULO_DIGITAL = 'Pagos por QR y transferencia (no están en la caja)';
const NOTA_DIGITAL = 'Este dinero no se recibió en efectivo: compruébelo en el extracto de la cuenta indicada.';

// Reporte de arqueo en carta: resumen, conteo, detalle de entradas y salidas por tipo, pagos digitales por cuenta y firmas.
export const arqueoPdf = async (a) => {
  const pdf = await PDFDocument.create();
  let pagina = pdf.addPage([ANCHO, ALTO]);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  let y = ALTO - MARGEN;

  const escribir = (t, x, yy, { fuente = normal, tamano = 10, color = TINTA } = {}) => pagina.drawText(imprimible(t), { x, y: yy, font: fuente, size: tamano, color });
  const ancho = (t, f = normal, tamano = 10) => f.widthOfTextAtSize(imprimible(t), tamano);
  const recortar = (t, max, f = normal, tamano = 10) => {
    let s = imprimible(t);
    if (ancho(s, f, tamano) <= max) return s;
    while (s.length && ancho(`${s}...`, f, tamano) > max) s = s.slice(0, -1);
    return `${s.trimEnd()}...`;
  };
  const derecha = (t, yy, opciones = {}, borde = ANCHO - MARGEN) => escribir(t, borde - ancho(t, opciones.fuente, opciones.tamano ?? 10), yy, opciones);
  const salto = (alto) => {
    if (y - alto >= MARGEN + 70) return false;
    pagina = pdf.addPage([ANCHO, ALTO]);
    y = ALTO - MARGEN;
    escribir(`${a.parroquia} · Arqueo de ${a.caja} (continuación)`, MARGEN, y, { tamano: 8, color: GRIS });
    y -= 18;
    return true;
  };
  const seccion = (t) => {
    salto(44);
    y -= 12;
    escribir(t, MARGEN, y, { fuente: negrita, tamano: 11 });
    y -= 5;
    pagina.drawLine({ start: { x: MARGEN, y }, end: { x: ANCHO - MARGEN, y }, thickness: 0.5, color: GRIS });
    y -= 14;
  };
  const fila = (etiqueta, valor, opciones = {}) => {
    salto(14);
    escribir(recortar(etiqueta, ANCHO - 2 * MARGEN - 90, opciones.fuente, opciones.tamano), MARGEN, y, opciones);
    derecha(valor, y, opciones);
    y -= 14;
  };
  const nota = (t) => {
    salto(12);
    escribir(t, MARGEN, y, { tamano: 8, color: GRIS });
    y -= 12;
  };

  // Tabla de movimientos agrupados: un título por tipo, sus filas y el subtotal.
  const T = 8;
  const COL = { fecha: MARGEN, comprobante: MARGEN + 46, recibo: MARGEN + 120, detalle: MARGEN + 212 };
  const encabezado = () => {
    pagina.drawRectangle({ x: MARGEN, y: y - 4, width: ANCHO - 2 * MARGEN, height: 14, color: FONDO });
    for (const [x, t] of [[COL.fecha, 'Fecha'], [COL.comprobante, 'Comprobante'], [COL.recibo, 'Recibo'], [COL.detalle, 'Detalle']]) escribir(t, x + 2, y, { fuente: negrita, tamano: T });
    derecha('Monto', y, { fuente: negrita, tamano: T }, ANCHO - MARGEN - 2);
    y -= 15;
  };
  const tabla = (grupos, detalle = (f) => f.descripcion) => {
    if (!grupos.length) {
      nota('Sin movimientos en efectivo.');
      return;
    }
    encabezado();
    for (const g of grupos) {
      if (salto(28)) encabezado();
      escribir(recortar(g.grupo, ANCHO - 2 * MARGEN - 80, negrita, 9), MARGEN + 2, y, { fuente: negrita, tamano: 9 });
      y -= 12;
      for (const f of g.filas) {
        if (salto(12)) encabezado();
        escribir(dia(f.fecha), COL.fecha + 2, y, { tamano: T });
        escribir(f.numero ?? '', COL.comprobante + 2, y, { tamano: T });
        escribir(recortar(f.recibo ?? '—', COL.detalle - COL.recibo - 6, normal, T), COL.recibo + 2, y, { tamano: T, color: f.recibo ? TINTA : GRIS });
        escribir(recortar(`${detalle(f)}${f.por_confirmar ? ' (por confirmar)' : ''}`, ANCHO - MARGEN - 70 - COL.detalle, normal, T), COL.detalle + 2, y, { tamano: T });
        derecha(numero(f.monto), y, { tamano: T }, ANCHO - MARGEN - 2);
        y -= 11;
      }
      salto(14);
      pagina.drawLine({ start: { x: ANCHO - MARGEN - 80, y: y + 7 }, end: { x: ANCHO - MARGEN, y: y + 7 }, thickness: 0.3, color: GRIS });
      escribir(`Subtotal ${g.grupo}`.slice(0, 80), COL.detalle + 2, y - 1, { fuente: negrita, tamano: T });
      derecha(numero(g.total), y - 1, { fuente: negrita, tamano: T }, ANCHO - MARGEN - 2);
      y -= 16;
    }
  };

  escribir(a.parroquia, MARGEN, y, { fuente: negrita, tamano: 14 });
  derecha('ARQUEO DE CAJA', y, { fuente: negrita, tamano: 14 });
  y -= 16;
  escribir(recortar(`${a.caja} · ${a.responsable}`, ANCHO - 2 * MARGEN - 100), MARGEN, y, { color: GRIS });
  derecha(a.estado_descripcion, y, { color: GRIS });
  y -= 14;
  escribir(`Abierta: ${fecha(a.fecha_apertura)}   Arqueo: ${fecha(a.fecha_arqueo)}   Cierre: ${fecha(a.fecha_cierre)}`, MARGEN, y, { tamano: 9, color: GRIS });
  y -= 6;

  seccion('Efectivo que debía haber');
  fila('Saldo al abrir', bs(a.saldo_inicial));
  fila('Entradas en efectivo', bs(a.ingresos));
  fila('Salidas en efectivo', bs(a.gastos));
  fila('Esperado', bs(a.esperado), { fuente: negrita });

  if (a.contado != null) {
    seccion('Conteo de billetes y monedas');
    for (const c of a.conteo_detalle) fila(`${c.cantidad} × ${c.nombre}`, bs(c.cantidad * c.valor));
    if (!a.conteo_detalle.length) fila('Sin efectivo', bs(0));
    fila('Contado', bs(a.contado), { fuente: negrita });
    fila('Diferencia', bs(a.diferencia), { fuente: negrita });
    if (a.motivo_diferencia) fila(`Explicación: ${a.motivo_diferencia}`, '');
    if (a.observacion) fila(`Observación: ${a.observacion}`, '');
  }

  seccion('Entradas de efectivo, por tipo de ingreso');
  tabla(a.entradas);
  fila('Total de entradas', bs(total(a.entradas)), { fuente: negrita });

  seccion('Salidas de efectivo, por tipo de gasto');
  tabla(a.salidas);
  fila('Total de salidas', bs(total(a.salidas)), { fuente: negrita });

  if (a.digital.length) {
    seccion(TITULO_DIGITAL);
    nota(NOTA_DIGITAL);
    y -= 2;
    tabla(porCuenta(a.digital).map((g) => ({ ...g, grupo: `Cuenta: ${g.grupo}` })), detalleDigital);
    fila('Total por QR y transferencia', bs(a.digital.reduce((s, d) => s + Number(d.monto), 0)), { fuente: negrita });
  }

  if (a.estado === 'CERRADA') {
    seccion('Decisión del párroco');
    if (Number(a.entrega) > 0) fila(`Efectivo que pasa a ${a.cuenta_entrega}`, bs(a.entrega));
    if (Number(a.digital_entregado) > 0) fila(`Digital verificado que pasa a ${a.cuenta_digital}`, bs(a.digital_entregado));
    fila('Queda en la caja', bs(a.remanente), { fuente: negrita });
  }

  const base = MARGEN + 34;
  for (const [x, texto, nombre] of [[MARGEN, 'Entregué conforme', a.responsable], [ANCHO / 2 + 10, 'Recibí conforme', a.cerrado_por ?? '']]) {
    pagina.drawLine({ start: { x, y: base }, end: { x: x + ANCHO / 2 - MARGEN - 20, y: base }, thickness: 0.5, color: GRIS });
    escribir(texto, x, base - 12, { tamano: 9, color: GRIS });
    escribir(nombre, x, base - 24, { tamano: 9 });
  }
  const paginas = pdf.getPages();
  paginas.forEach((p, i) => {
    const t = `Página ${i + 1} de ${paginas.length}`;
    p.drawText(t, { x: ANCHO - MARGEN - normal.widthOfTextAtSize(t, 7), y: MARGEN - 18, font: normal, size: 7, color: GRIS });
  });
  return pdf.save();
};

// ---------------------------------------------------------------- Excel
const DINERO = '#,##0.00';
const TINTA_X = 'FF1A2126';
const FONDO_TITULO = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3A4D' } };
const FONDO_ENCABEZADO = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCE6EC' } };
const FONDO_GRUPO = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F4F6' } };
const LINEA = { style: 'thin', color: { argb: 'FFC5CED4' } };
const BORDE = { top: LINEA, bottom: LINEA, left: LINEA, right: LINEA };

// El mismo reporte en Excel: una hoja ordenada para imprimir o seguir trabajando, con títulos, subtotales y totales.
export const arqueoExcel = async (a) => {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Párroco Control';
  const h = libro.addWorksheet('Arqueo', {
    pageSetup: { paperSize: 1, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 } },
    headerFooter: { oddFooter: '&LArqueo de caja&RPágina &P de &N' },
    views: [{ showGridLines: false }],
  });
  h.columns = [{ width: 12 }, { width: 18 }, { width: 22 }, { width: 58 }, { width: 16 }];
  let n = 1;

  const unir = (texto, estilo = {}) => {
    h.mergeCells(n, 1, n, 5);
    const c = h.getCell(n, 1);
    c.value = texto;
    Object.assign(c, estilo);
    n += 1;
    return c;
  };
  const titulo = (t) => {
    n += 1;
    const c = unir(t, { font: { bold: true, size: 12, color: { argb: 'FFFFFFFF' } }, fill: FONDO_TITULO });
    c.alignment = { vertical: 'middle', indent: 1 };
    h.getRow(n - 1).height = 20;
  };
  const dato = (etiqueta, valor, { fuerte = false, dinero = true } = {}) => {
    h.mergeCells(n, 1, n, 4);
    h.getCell(n, 1).value = etiqueta;
    h.getCell(n, 1).font = { bold: fuerte, color: { argb: TINTA_X } };
    const v = h.getCell(n, 5);
    v.value = valor;
    if (dinero) v.numFmt = DINERO;
    v.font = { bold: fuerte };
    v.alignment = { horizontal: 'right' };
    for (let i = 1; i <= 5; i += 1) h.getCell(n, i).border = { bottom: LINEA };
    n += 1;
  };
  const tabla = (grupos, detalle = (f) => f.descripcion) => {
    if (!grupos.length) {
      unir('Sin movimientos en efectivo.', { font: { italic: true, color: { argb: 'FF667380' } } });
      return;
    }
    ['Fecha', 'Comprobante', 'Recibo', 'Detalle', 'Monto (Bs)'].forEach((t, i) => {
      const c = h.getCell(n, i + 1);
      c.value = t;
      c.font = { bold: true };
      c.fill = FONDO_ENCABEZADO;
      c.border = BORDE;
      c.alignment = { horizontal: i === 4 ? 'right' : 'left' };
    });
    n += 1;
    for (const g of grupos) {
      const c = unir(g.grupo, { font: { bold: true }, fill: FONDO_GRUPO });
      c.border = BORDE;
      for (const f of g.filas) {
        const valores = [f.fecha ? new Date(`${String(f.fecha).slice(0, 10)}T12:00:00`) : null, f.numero, f.recibo ?? '—', `${detalle(f)}${f.por_confirmar ? ' (por confirmar)' : ''}`, Number(f.monto)];
        valores.forEach((v, i) => {
          const x = h.getCell(n, i + 1);
          x.value = v;
          x.border = BORDE;
          if (i === 0) x.numFmt = 'dd/mm/yyyy';
          if (i === 4) x.numFmt = DINERO;
          if (i === 3) x.alignment = { wrapText: true, vertical: 'top' };
        });
        n += 1;
      }
      h.mergeCells(n, 1, n, 4);
      h.getCell(n, 1).value = `Subtotal ${g.grupo}`;
      h.getCell(n, 1).alignment = { horizontal: 'right' };
      h.getCell(n, 1).font = { bold: true };
      h.getCell(n, 5).value = Number(g.total);
      h.getCell(n, 5).numFmt = DINERO;
      h.getCell(n, 5).font = { bold: true };
      h.getCell(n, 5).border = { top: LINEA, bottom: { style: 'double', color: { argb: 'FF8899A3' } } };
      n += 1;
    }
  };

  const cab = unir(a.parroquia, { font: { bold: true, size: 16, color: { argb: TINTA_X } } });
  h.getRow(cab.row).height = 24;
  unir('ARQUEO DE CAJA', { font: { bold: true, size: 13, color: { argb: 'FF1F3A4D' } } });
  unir(`${a.caja} · Responsable: ${a.responsable} · ${a.estado_descripcion}`, { font: { color: { argb: 'FF667380' } } });
  unir(`Abierta: ${fecha(a.fecha_apertura)}    Arqueo: ${fecha(a.fecha_arqueo)}    Cierre: ${fecha(a.fecha_cierre)}`, { font: { size: 9, color: { argb: 'FF667380' } } });
  unir('Montos en bolivianos.', { font: { size: 9, italic: true, color: { argb: 'FF667380' } } });

  titulo('Efectivo que debía haber');
  dato('Saldo al abrir', Number(a.saldo_inicial));
  dato('Entradas en efectivo', Number(a.ingresos));
  dato('Salidas en efectivo', Number(a.gastos));
  dato('Esperado', Number(a.esperado), { fuerte: true });

  if (a.contado != null) {
    titulo('Conteo de billetes y monedas');
    for (const c of a.conteo_detalle) dato(`${c.cantidad} × ${c.nombre}`, c.cantidad * c.valor);
    if (!a.conteo_detalle.length) dato('Sin efectivo', 0);
    dato('Contado', Number(a.contado), { fuerte: true });
    dato('Diferencia', Number(a.diferencia), { fuerte: true });
    if (a.motivo_diferencia) dato('Explicación', a.motivo_diferencia, { dinero: false });
    if (a.observacion) dato('Observación', a.observacion, { dinero: false });
  }

  titulo('Entradas de efectivo, por tipo de ingreso');
  tabla(a.entradas);
  dato('Total de entradas', total(a.entradas), { fuerte: true });

  titulo('Salidas de efectivo, por tipo de gasto');
  tabla(a.salidas);
  dato('Total de salidas', total(a.salidas), { fuerte: true });

  if (a.digital.length) {
    titulo(TITULO_DIGITAL);
    unir(NOTA_DIGITAL, { font: { size: 9, italic: true, color: { argb: 'FF667380' } } });
    tabla(porCuenta(a.digital).map((g) => ({ ...g, grupo: `Cuenta: ${g.grupo}` })), detalleDigital);
    dato('Total por QR y transferencia', a.digital.reduce((s, d) => s + Number(d.monto), 0), { fuerte: true });
  }

  if (a.estado === 'CERRADA') {
    titulo('Decisión del párroco');
    if (Number(a.entrega) > 0) dato(`Efectivo que pasa a ${a.cuenta_entrega}`, Number(a.entrega));
    if (Number(a.digital_entregado) > 0) dato(`Digital verificado que pasa a ${a.cuenta_digital}`, Number(a.digital_entregado));
    dato('Queda en la caja', Number(a.remanente), { fuerte: true });
  }

  n += 3;
  for (const [col, texto, nombre] of [[2, 'Entregué conforme', a.responsable], [4, 'Recibí conforme', a.cerrado_por ?? '']]) {
    h.getCell(n, col).border = { top: { style: 'thin' } };
    h.getCell(n, col).value = texto;
    h.getCell(n + 1, col).value = nombre;
  }
  return libro.xlsx.writeBuffer();
};
