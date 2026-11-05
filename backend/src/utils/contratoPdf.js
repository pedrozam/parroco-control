import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

// Contrato en tamaño carta. Las líneas que empiezan con "# " son títulos; el resto, párrafos.
const MM = 72 / 25.4;
const ANCHO = 216 * MM;
const ALTO = 279 * MM;
const MARGEN = 25 * MM;
const TINTA = rgb(0.1, 0.12, 0.14);
const GRIS = rgb(0.42, 0.46, 0.5);

// Helvetica estándar sólo cubre WinAnsi: se reemplaza lo que no puede dibujar.
const limpiar = (t) => String(t ?? '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');

const partir = (texto, fuente, tamano, ancho) => {
  const lineas = [];
  let actual = '';
  for (const palabra of texto.split(/\s+/).filter(Boolean)) {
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

export const contratoPdf = async (c) => {
  const pdf = await PDFDocument.create();
  pdf.setTitle(limpiar(c.titulo));
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const util = ANCHO - MARGEN * 2;
  let pagina;
  let y;
  let numero = 0;

  const nueva = () => {
    pagina = pdf.addPage([ANCHO, ALTO]);
    numero += 1;
    y = ALTO - MARGEN;
    const pie = `Página ${numero}`;
    pagina.drawText(pie, { x: ANCHO - MARGEN - normal.widthOfTextAtSize(pie, 8), y: MARGEN / 2, size: 8, font: normal, color: GRIS });
    pagina.drawText(limpiar(`Versión ${c.version}`), { x: MARGEN, y: MARGEN / 2, size: 8, font: normal, color: GRIS });
  };
  const lugar = (alto) => { if (y - alto < MARGEN) nueva(); };
  const parrafo = (texto, { fuente = normal, tamano = 10.5, interlinea = 14.5, antes = 0, despues = 8 } = {}) => {
    y -= antes;
    for (const linea of partir(limpiar(texto), fuente, tamano, util)) {
      lugar(interlinea);
      y -= interlinea;
      pagina.drawText(linea, { x: MARGEN, y, size: tamano, font: fuente, color: TINTA });
    }
    y -= despues;
  };

  nueva();
  const bloques = String(c.texto).replace(/\r/g, '').split(/\n\s*\n/);
  bloques.forEach((b, i) => {
    const t = b.trim();
    if (!t) return;
    if (t.startsWith('# ')) {
      if (i === 0) parrafo(t.slice(2), { fuente: negrita, tamano: 15, interlinea: 20, despues: 10 });
      else { lugar(48); parrafo(t.slice(2), { fuente: negrita, tamano: 11.5, interlinea: 15, antes: 6, despues: 4 }); }
    } else {
      parrafo(t.replace(/\n/g, ' '));
    }
  });

  // Firmas.
  lugar(110);
  y -= 80;
  const columna = (util - 30) / 2;
  [[MARGEN, c.parroco, 'El suscriptor'], [MARGEN + columna + 30, c.representante && !/completar/i.test(c.representante) ? c.representante : c.empresa, `Por ${c.empresa}`]].forEach(([x, nombre, rol]) => {
    pagina.drawLine({ start: { x, y }, end: { x: x + columna, y }, thickness: 0.7, color: TINTA });
    pagina.drawText(limpiar(nombre), { x, y: y - 13, size: 9.5, font: negrita, color: TINTA });
    pagina.drawText(limpiar(rol), { x, y: y - 26, size: 9, font: normal, color: GRIS });
  });
  return pdf.save();
};
