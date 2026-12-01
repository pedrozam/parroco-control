import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

// Carta aval institucional en tamaño carta: membrete de la parroquia, el texto guardado y la firma del párroco.
// Marcas del texto: una línea en blanco separa bloques; «> » centra el bloque, «>> » lo alinea a la derecha, «- » es una
// viñeta y **texto** va en negrita. Dentro de un bloque cada salto de línea se respeta.
const MM = 72 / 25.4;
const ANCHO = 216 * MM;
const ALTO = 279 * MM;
const MARGEN_X = 28 * MM;
const MARGEN_Y = 16 * MM;
const TINTA = rgb(0.08, 0.09, 0.1);
const GRIS = rgb(0.38, 0.4, 0.44);
const TAMANO = 10.2;
const INTERLINEA = 13.2;

// Helvetica estándar sólo cubre WinAnsi: se reemplaza lo que no puede dibujar.
const limpiar = (t) => String(t ?? '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');

// «Texto con **negritas**» -> palabras con su fuente, para partir en líneas sin perder la negrita. Cada palabra recuerda
// si iba separada de la anterior: «**San Agustín**,» no lleva espacio antes de la coma.
const palabras = (texto, normal, negrita) => {
  const lista = [];
  let separada = false;
  for (const trozo of limpiar(texto).split(/(\*\*[^*]+\*\*)/).filter(Boolean)) {
    const n = trozo.startsWith('**') && trozo.endsWith('**');
    const t = n ? trozo.slice(2, -2) : trozo;
    for (const m of t.matchAll(/(\s*)(\S+)/g)) {
      lista.push({ p: m[2], f: n ? negrita : normal, sep: lista.length > 0 && (separada || m[1].length > 0) });
      separada = false;
    }
    separada = /\s$/.test(t);
  }
  return lista;
};

const partir = (lista, ancho, tamano) => {
  const lineas = [];
  let actual = [];
  let largo = 0;
  for (const w of lista) {
    const espacio = actual.length && w.sep ? w.f.widthOfTextAtSize(' ', tamano) : 0;
    const medida = w.f.widthOfTextAtSize(w.p, tamano);
    if (actual.length && largo + espacio + medida > ancho) {
      lineas.push({ palabras: actual, largo });
      actual = [w];
      largo = medida;
    } else {
      actual.push(w);
      largo += espacio + medida;
    }
  }
  if (actual.length) lineas.push({ palabras: actual, largo });
  return lineas;
};

export const cartaAvalPdf = async (c) => {
  const pdf = await PDFDocument.create();
  pdf.setTitle(limpiar(c.titulo));
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const util = ANCHO - MARGEN_X * 2;
  let pagina;
  let y;

  const nueva = () => {
    pagina = pdf.addPage([ANCHO, ALTO]);
    y = ALTO - MARGEN_Y;
  };
  const lugar = (alto) => { if (y - alto < MARGEN_Y) nueva(); };
  const centrado = (texto, fuente, tamano, color = TINTA) => {
    const t = limpiar(texto);
    y -= tamano + 3;
    pagina.drawText(t, { x: (ANCHO - fuente.widthOfTextAtSize(t, tamano)) / 2, y, size: tamano, font: fuente, color });
  };

  // Dibuja una línea de palabras; si es justificada, reparte el espacio sobrante entre las palabras.
  const linea = (l, x0, ancho, alinear, justificar) => {
    const huecos = l.palabras.filter((w, i) => i > 0 && w.sep).length;
    const extra = justificar && huecos ? (ancho - l.largo) / huecos : 0;
    let x = alinear === 'centro' ? x0 + (ancho - l.largo) / 2 : alinear === 'derecha' ? x0 + ancho - l.largo : x0;
    l.palabras.forEach((w, i) => {
      if (i > 0 && w.sep) x += w.f.widthOfTextAtSize(' ', TAMANO) + extra;
      pagina.drawText(w.p, { x, y, size: TAMANO, font: w.f, color: TINTA });
      x += w.f.widthOfTextAtSize(w.p, TAMANO);
    });
  };

  nueva();
  // Membrete.
  const m = c.membrete ?? {};
  centrado(String(m.parroquia ?? '').toUpperCase(), negrita, 13);
  const sub = [m.diocesis, m.vicaria].filter(Boolean).join(' - ');
  if (sub) centrado(sub, normal, 9, GRIS);
  const dir = [m.direccion, m.telefono ? `Tel. ${m.telefono}` : null].filter(Boolean).join(' - ');
  if (dir) centrado(dir, normal, 8.5, GRIS);
  y -= 7;
  pagina.drawLine({ start: { x: MARGEN_X, y }, end: { x: ANCHO - MARGEN_X, y }, thickness: 0.8, color: TINTA });
  y -= 16;

  const bloques = String(c.texto ?? '').replace(/\r/g, '').split(/\n\s*\n/).map((b) => b.replace(/^\n+|\n+$/g, '')).filter((b) => b.trim());
  for (const b of bloques) {
    let alinear = 'izquierda';
    let texto = b;
    if (texto.startsWith('>> ')) { alinear = 'derecha'; texto = texto.slice(3); } else if (texto.startsWith('> ')) { alinear = 'centro'; texto = texto.slice(2); }
    const vineta = texto.startsWith('- ');
    if (vineta) texto = texto.slice(2);
    const sangria = vineta ? 6 * MM : 0;
    const margen = alinear === 'centro' ? 10 * MM : 0;
    const ancho = util - sangria - margen * 2;
    const renglones = texto.split('\n');
    // Un bloque de varias líneas cortas (destinatario, firma) se escribe tal cual; un párrafo largo se justifica.
    const parrafo = renglones.length === 1 && alinear === 'izquierda';
    let primera = true;
    for (const r of renglones) {
      const lineas = partir(palabras(r, normal, negrita), ancho, TAMANO);
      lineas.forEach((l, i) => {
        lugar(INTERLINEA);
        y -= INTERLINEA;
        if (vineta && primera) pagina.drawText('•', { x: MARGEN_X + 1.5 * MM, y, size: TAMANO, font: normal, color: TINTA });
        primera = false;
        linea(l, MARGEN_X + sangria + margen, ancho, alinear, parrafo && i < lineas.length - 1);
      });
    }
    y -= vineta ? 3 : 7;
  }

  // Firma del párroco.
  lugar(80);
  y -= 48;
  const ancho = 70 * MM;
  const x = (ANCHO - ancho) / 2;
  pagina.drawLine({ start: { x, y }, end: { x: x + ancho, y }, thickness: 0.7, color: TINTA });
  const nombre = c.parroco ? `Pbro. ${c.parroco}` : 'Pbro. ________________________';
  centrado(nombre, negrita, 10);
  centrado('PÁRROCO', negrita, 9.5);
  centrado(m.parroquia ?? '', normal, 9.5);
  return pdf.save();
};
