import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const MM = 72 / 25.4;
const ANCHO = 216 * MM;
const ALTO = 140 * MM;
const MARGEN = 14 * MM;
const TINTA = rgb(0.1, 0.13, 0.15);
const GRIS = rgb(0.4, 0.45, 0.48);

const bs = (v) => `Bs ${Number(v).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const ajustar = (texto, fuente, tamano, ancho) => {
  const lineas = [];
  let actual = '';
  for (const palabra of String(texto).split(/\s+/)) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (fuente.widthOfTextAtSize(prueba, tamano) > ancho && actual) {
      lineas.push(actual);
      actual = palabra;
    } else {
      actual = prueba;
    }
  }
  if (actual) lineas.push(actual);
  return lineas.slice(0, 3);
};

// Comprobante en media carta, con líneas de firma para quien paga y quien recibe.
export const comprobantePdf = async (c) => {
  const pdf = await PDFDocument.create();
  const pagina = pdf.addPage([ANCHO, ALTO]);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const escribir = (t, x, y, { fuente = normal, tamano = 10, color = TINTA } = {}) => pagina.drawText(String(t ?? ''), { x, y, font: fuente, size: tamano, color });

  let y = ALTO - MARGEN - 8;
  escribir(c.parroquia, MARGEN, y, { fuente: negrita, tamano: 14 });
  const titulo = c.titulo ?? 'RECIBO';
  escribir(titulo, ANCHO - MARGEN - negrita.widthOfTextAtSize(titulo, 14), y, { fuente: negrita, tamano: 14 });
  y -= 14;
  if (c.direccion) escribir(c.direccion, MARGEN, y, { tamano: 9, color: GRIS });
  escribir(c.numero, ANCHO - MARGEN - normal.widthOfTextAtSize(c.numero, 10), y);
  y -= 8;
  pagina.drawLine({ start: { x: MARGEN, y }, end: { x: ANCHO - MARGEN, y }, thickness: 0.7, color: GRIS });
  y -= 18;

  const fila = (etiqueta, valor) => {
    escribir(etiqueta, MARGEN, y, { tamano: 9, color: GRIS });
    for (const linea of ajustar(valor, normal, 10, ANCHO - MARGEN * 2 - 80)) {
      escribir(linea, MARGEN + 80, y);
      y -= 13;
    }
    y -= 3;
  };
  fila('Fecha', c.fecha);
  fila('Concepto', c.concepto);
  if (c.detalle) fila('Por', c.detalle);
  fila('Medio de pago', c.referencia ? `${c.medio} (ref. ${c.referencia})` : c.medio);
  fila(c.etiqueta_cajero ?? 'Recibió', c.cajero);

  const total = bs(c.monto);
  escribir('Total', MARGEN, y - 4, { fuente: negrita, tamano: 12 });
  escribir(total, MARGEN + 80, y - 4, { fuente: negrita, tamano: 14 });
  if (c.estado === 'ANULADO') escribir('ANULADO', ANCHO - MARGEN - 110, y - 4, { fuente: negrita, tamano: 18, color: rgb(0.7, 0.2, 0.2) });

  const base = MARGEN + 12;
  for (const [x, texto] of [[MARGEN, 'Entregué conforme'], [ANCHO / 2 + 10, 'Recibí conforme']]) {
    pagina.drawLine({ start: { x, y: base }, end: { x: x + ANCHO / 2 - MARGEN - 20, y: base }, thickness: 0.5, color: GRIS });
    escribir(texto, x, base - 11, { tamano: 8, color: GRIS });
  }
  return pdf.save();
};
