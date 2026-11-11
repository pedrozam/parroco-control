import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

// Constancia de una donación confirmada a Párroco Control, en media carta. Acredita la donación; no es una factura.
const MM = 72 / 25.4;
const ANCHO = 216 * MM;
const ALTO = 140 * MM;
const MARGEN = 14 * MM;
const TINTA = rgb(0.1, 0.13, 0.15);
const GRIS = rgb(0.4, 0.45, 0.48);

const bs = (v) => `Bs ${Number(v).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fecha = (v) => new Date(v).toLocaleDateString('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/La_Paz' });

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
  return lineas;
};

export const constanciaDonacionPdf = async (c) => {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Constancia de donación ${c.numero}`);
  const pagina = pdf.addPage([ANCHO, ALTO]);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const escribir = (t, x, y, { fuente = normal, tamano = 10, color = TINTA } = {}) => pagina.drawText(String(t ?? ''), { x, y, font: fuente, size: tamano, color });
  const derecha = (t, y, opciones = {}) => escribir(t, ANCHO - MARGEN - (opciones.fuente ?? normal).widthOfTextAtSize(String(t), opciones.tamano ?? 10), y, opciones);
  const e = c.empresa ?? {};

  let y = ALTO - MARGEN - 8;
  escribir(e.razon_social ?? 'Párroco Control', MARGEN, y, { fuente: negrita, tamano: 14 });
  derecha('CONSTANCIA DE DONACIÓN', y, { fuente: negrita, tamano: 13 });
  y -= 14;
  escribir([e.nit && `NIT ${e.nit}`, e.domicilio].filter(Boolean).join(' · '), MARGEN, y, { tamano: 9, color: GRIS });
  derecha(c.numero, y);
  y -= 8;
  pagina.drawLine({ start: { x: MARGEN, y }, end: { x: ANCHO - MARGEN, y }, thickness: 0.7, color: GRIS });
  y -= 20;

  const fila = (etiqueta, valor) => {
    escribir(etiqueta, MARGEN, y, { tamano: 9, color: GRIS });
    for (const linea of ajustar(valor, normal, 10, ANCHO - MARGEN * 2 - 90).slice(0, 3)) {
      escribir(linea, MARGEN + 90, y);
      y -= 13;
    }
    y -= 4;
  };
  fila('Fecha', fecha(c.fecha));
  fila('Donante', c.nombre || 'Donante anónimo');
  fila('Concepto', 'Donación voluntaria para apoyar el proyecto Párroco Control');
  fila('Depósito', `Transferencia o depósito del ${fecha(c.depositada_el)} a ${c.banco}, cuenta ${c.cuenta}`);

  escribir('Total', MARGEN, y - 4, { fuente: negrita, tamano: 12 });
  escribir(bs(c.monto), MARGEN + 90, y - 4, { fuente: negrita, tamano: 14 });

  let pie = MARGEN + 22;
  for (const linea of ajustar('Gracias por su apoyo. Esta constancia acredita la donación recibida y verificada; no es una factura.', normal, 9, ANCHO - MARGEN * 2)) {
    escribir(linea, MARGEN, pie, { tamano: 9, color: GRIS });
    pie -= 12;
  }
  if (e.correo) escribir(e.correo, MARGEN, pie, { tamano: 9, color: GRIS });
  return pdf.save();
};
