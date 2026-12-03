import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { encajar, incrustarLogo, texto } from './impresion.js';

const MM = 72 / 25.4;
const ANCHO = 216 * MM;
const ALTO = 279 * MM;
const M = 18 * MM;
const TINTA = rgb(0.1, 0.13, 0.15);
const GRIS = rgb(0.4, 0.45, 0.48);

const ajustar = (t, fuente, tamano, ancho) => {
  const lineas = [];
  let actual = '';
  for (const palabra of texto(t).split(/\s+/).filter(Boolean)) {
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

const fechaLarga = (f) => new Date(`${String(f).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

// Hoja para el celebrante: datos de la misa y sus intenciones agrupadas por tipo (difuntos, salud, acción de gracias...),
// en letra grande para leerla en el altar. m: misas.f_detalle más tipo_nombre y parroquia; impresion: { logo }.
export const intencionesPdf = async (m, { impresion = {} } = {}) => {
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await incrustarLogo(pdf, impresion.logo);
  let pagina;
  let y;
  const escribir = (t, x, { fuente = normal, tamano = 11, color = TINTA } = {}) => pagina.drawText(texto(t), { x, y, font: fuente, size: tamano, color });
  const nueva = () => {
    pagina = pdf.addPage([ANCHO, ALTO]);
    y = ALTO - M;
  };
  const espacio = (alto) => { if (y - alto < M) { nueva(); y -= 6; } };

  nueva();
  // Encabezado: logotipo y nombre de la parroquia.
  let x = M;
  if (logo) {
    const t = encajar(logo, 22 * MM, 18 * MM);
    pagina.drawImage(logo, { x: M, y: y - t.height, ...t });
    x = M + t.width + 4 * MM;
  }
  y -= 16; escribir(m.parroquia, x, { fuente: negrita, tamano: 15 });
  y -= 15; escribir('Intenciones de la misa', x, { tamano: 11, color: GRIS });
  y = Math.min(y, ALTO - M - 18 * MM) - 10;
  pagina.drawLine({ start: { x: M, y }, end: { x: ANCHO - M, y }, thickness: 0.7, color: GRIS });

  // Datos de la misa.
  y -= 22; escribir(`${m.tipo_nombre ?? 'Misa'}${m.descripcion ? ` · ${m.descripcion}` : ''}`, M, { fuente: negrita, tamano: 14 });
  const datos = [
    ['Fecha', `${fechaLarga(m.fecha)}, ${String(m.hora ?? '').slice(0, 5)}`],
    ['Lugar', m.templo ?? m.direccion],
    ['Celebrante', m.celebrante],
  ].filter(([, v]) => v);
  for (const [etiqueta, valor] of datos) {
    y -= 16;
    escribir(etiqueta, M, { tamano: 10, color: GRIS });
    escribir(valor, M + 70, { tamano: 11 });
  }
  y -= 14;

  const intenciones = m.intenciones ?? [];
  if (!intenciones.length) {
    y -= 20; escribir('Esta misa no tiene intenciones anotadas.', M, { tamano: 12, color: GRIS });
  }
  // Agrupadas por tipo, en el orden en que aparecen.
  const grupos = new Map();
  for (const i of intenciones) grupos.set(i.tipo_nombre, [...(grupos.get(i.tipo_nombre) ?? []), i]);
  const UTIL = ANCHO - M * 2 - 14;
  for (const [tipo, lista] of grupos) {
    espacio(40);
    // Entre paréntesis, cuántos nombres hay de ese tipo.
    const cuantos = lista.reduce((s, x) => s + Math.max(1, Number(x.cantidad) || String(x.nombres || '').split(/\r?\n/).filter((n) => n.trim()).length), 0);
    y -= 24; escribir(`${tipo} (${cuantos})`, M, { fuente: negrita, tamano: 13 });
    y -= 4; pagina.drawLine({ start: { x: M, y }, end: { x: ANCHO - M, y }, thickness: 0.4, color: GRIS });
    for (const i of lista) {
      // Un nombre por renglón, como se anotó; si se escribieron seguidos, van en uno solo.
      const nombres = String(i.nombres || '—').split(/\r?\n/).map((n) => n.trim()).filter(Boolean);
      const lineas = nombres.flatMap((n) => ajustar(n, normal, 13, UTIL - 12).map((l, k) => ({ l, vineta: k === 0 })));
      espacio(lineas.length * 17 + 16);
      lineas.forEach(({ l, vineta }) => {
        y -= 17;
        if (vineta) pagina.drawCircle({ x: M + 17, y: y + 4.5, size: 2, color: TINTA });
        escribir(l, M + 26, { tamano: 13 });
      });
      if (i.solicitante) { y -= 13; escribir(`Pide: ${i.solicitante}`, M + 14, { tamano: 9.5, color: GRIS }); }
      y -= 4;
    }
  }

  // Pie en cada hoja.
  const impreso = `Impreso el ${new Date().toLocaleString('es-BO', { timeZone: 'America/La_Paz', dateStyle: 'short', timeStyle: 'short' })}`;
  const paginas = pdf.getPages();
  paginas.forEach((p, k) => {
    p.drawText(texto(`${impreso} · Hoja ${k + 1} de ${paginas.length}`), { x: M, y: M / 2, size: 8, font: normal, color: GRIS });
  });
  return pdf.save();
};
