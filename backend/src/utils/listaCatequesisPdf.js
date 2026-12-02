import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

// Lista de asistencia de un grupo de catequesis para imprimir: el responsable que no tiene usuario la llena a mano y
// después la secretaría la registra en el sistema. Carta horizontal; las fechas de las sesiones van en columnas de 12 por
// hoja y los participantes en filas, con dos filas en blanco para quien se sume.
const MM = 72 / 25.4;
const ANCHO = 279 * MM;
const ALTO = 216 * MM;
const MARGEN = 12 * MM;
const TINTA = rgb(0.1, 0.12, 0.14);
const GRIS = rgb(0.42, 0.46, 0.5);
const LINEA = rgb(0.72, 0.75, 0.78);
const FONDO = rgb(0.94, 0.95, 0.96);
const COL_NUM = 9 * MM;
const COL_NOMBRE = 78 * MM;
const POR_HOJA = 12;
const ALTO_FILA = 7 * MM;
const ALTO_TITULO_TABLA = 10 * MM;
const EN_BLANCO = 2;

const limpiar = (t) => String(t ?? '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
const dm = (v) => String(v).slice(0, 10).split('-').reverse().slice(0, 2).join('/');
const trozos = (lista, n) => (lista.length ? Array.from({ length: Math.ceil(lista.length / n) }, (_, i) => lista.slice(i * n, i * n + n)) : [[]]);

export const listaCatequesisPdf = async (l) => {
  const pdf = await PDFDocument.create();
  pdf.setTitle(limpiar(`Lista de asistencia - ${l.grupo}`));
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);

  const recortar = (texto, fuente, tamano, ancho) => {
    let t = limpiar(texto);
    while (t && fuente.widthOfTextAtSize(t, tamano) > ancho) t = t.slice(0, -1);
    return t;
  };

  const filas = [...l.inscritos, ...Array(EN_BLANCO).fill('')];
  const encabezado = 36 * MM;
  const pie = 16 * MM;
  const porPagina = Math.max(1, Math.floor((ALTO - MARGEN * 2 - encabezado - pie - ALTO_TITULO_TABLA) / ALTO_FILA));
  const bloquesFechas = trozos(l.sesiones, POR_HOJA);
  const bloquesFilas = trozos(filas, porPagina);
  const total = bloquesFechas.length * bloquesFilas.length;
  let hoja = 0;

  for (const fechas of bloquesFechas) {
    for (const [b, grupoFilas] of bloquesFilas.entries()) {
      hoja += 1;
      const p = pdf.addPage([ANCHO, ALTO]);
      let y = ALTO - MARGEN;
      const texto = (t, x, yy, { fuente = normal, tamano = 9, color = TINTA } = {}) => p.drawText(limpiar(t), { x, y: yy, size: tamano, font: fuente, color });

      // Encabezado
      texto(l.parroquia, MARGEN, y - 12, { fuente: negrita, tamano: 13 });
      texto(`Hoja ${hoja} de ${total}`, ANCHO - MARGEN - normal.widthOfTextAtSize(`Hoja ${hoja} de ${total}`, 8), y - 10, { tamano: 8, color: GRIS });
      y -= 26;
      texto(`Lista de asistencia · ${l.curso} · ${l.grupo}`, MARGEN, y, { fuente: negrita, tamano: 11 });
      y -= 15;
      texto([l.dias, l.hora, l.lugar].filter(Boolean).join(' · ') || 'Sin horario fijo', MARGEN, y, { color: GRIS });
      y -= 13;
      texto(`Responsables: ${(l.responsables ?? []).map((r) => r.nombre).join(', ') || 'sin asignar'}`, MARGEN, y, { color: GRIS });
      y -= 11;
      texto('Marque P (presente) o F (falta) en cada fecha.', MARGEN, y, { tamano: 8, color: GRIS });
      y = ALTO - MARGEN - encabezado;

      // Títulos de la tabla
      const anchoFecha = (ANCHO - MARGEN * 2 - COL_NUM - COL_NOMBRE) / POR_HOJA;
      p.drawRectangle({ x: MARGEN, y: y - ALTO_TITULO_TABLA, width: ANCHO - MARGEN * 2, height: ALTO_TITULO_TABLA, color: FONDO });
      texto('N.º', MARGEN + 2 * MM, y - 6.5 * MM, { fuente: negrita, tamano: 8 });
      texto('Participante', MARGEN + COL_NUM + 2 * MM, y - 6.5 * MM, { fuente: negrita, tamano: 8 });
      fechas.forEach((f, i) => {
        const x = MARGEN + COL_NUM + COL_NOMBRE + i * anchoFecha;
        const etiqueta = dm(f);
        texto(etiqueta, x + (anchoFecha - negrita.widthOfTextAtSize(etiqueta, 8)) / 2, y - 6.5 * MM, { fuente: negrita, tamano: 8 });
      });
      y -= ALTO_TITULO_TABLA;

      // Filas
      grupoFilas.forEach((nombre, i) => {
        const numero = b * porPagina + i + 1;
        const base = y - ALTO_FILA;
        texto(nombre ? String(numero) : '', MARGEN + 2 * MM, base + 2.3 * MM, { tamano: 9, color: GRIS });
        texto(recortar(nombre, normal, 9, COL_NOMBRE - 4 * MM), MARGEN + COL_NUM + 2 * MM, base + 2.3 * MM);
        p.drawLine({ start: { x: MARGEN, y: base }, end: { x: ANCHO - MARGEN, y: base }, thickness: 0.5, color: LINEA });
        y = base;
      });

      // Líneas verticales
      const arriba = ALTO - MARGEN - encabezado;
      const vertical = (x) => p.drawLine({ start: { x, y: arriba }, end: { x, y }, thickness: 0.5, color: LINEA });
      vertical(MARGEN);
      vertical(MARGEN + COL_NUM);
      for (let i = 0; i <= POR_HOJA; i += 1) vertical(MARGEN + COL_NUM + COL_NOMBRE + i * anchoFecha);
      p.drawLine({ start: { x: MARGEN, y: arriba }, end: { x: ANCHO - MARGEN, y: arriba }, thickness: 0.5, color: LINEA });

      // Pie: firma de quien llenó la lista
      const yFirma = MARGEN + 6 * MM;
      p.drawLine({ start: { x: MARGEN, y: yFirma }, end: { x: MARGEN + 80 * MM, y: yFirma }, thickness: 0.6, color: TINTA });
      texto('Firma del responsable', MARGEN, yFirma - 10, { tamano: 8, color: GRIS });
      if (!fechas.length) texto('El grupo todavía no tiene sesiones: elija sus días en el sistema.', MARGEN + 95 * MM, yFirma - 2, { tamano: 8, color: GRIS });
    }
  }
  return Buffer.from(await pdf.save());
};
