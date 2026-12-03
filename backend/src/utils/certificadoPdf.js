import { readFile } from 'node:fs/promises';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { encajar, incrustarLogo } from './impresion.js';

const PT_POR_MM = 72 / 25.4;
const pt = (mm) => Number(mm) * PT_POR_MM;

// Las fuentes estándar sólo admiten WinAnsi: se reemplaza lo que no sepa dibujar, en vez de fallar.
const seguro = (texto) => String(texto ?? '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');

const lineas = (texto, fuente, tam, ancho) => {
  const salida = [];
  let actual = '';
  for (const palabra of texto.split(/\s+/)) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (actual && fuente.widthOfTextAtSize(prueba, tam) > ancho) {
      salida.push(actual);
      actual = palabra;
    } else {
      actual = prueba;
    }
  }
  if (actual) salida.push(actual);
  return salida;
};

// Dibuja los campos de la plantilla. Los valores se ubican en milímetros desde la esquina superior izquierda.
// El campo LOGO pone el logotipo de la parroquia (opción logo, de datosImpresion) en un recuadro de «ancho» milímetros.
export const generarPdf = async (plantilla, valores, { borrador = false, rutaImagen = null, logo = null } = {}) => {
  const pdf = await PDFDocument.create();
  const ancho = pt(plantilla.ancho_mm);
  const alto = pt(plantilla.alto_mm);
  const pagina = pdf.addPage([ancho, alto]);
  const normal = await pdf.embedFont(StandardFonts.TimesRoman);
  const negrita = await pdf.embedFont(StandardFonts.TimesRomanBold);

  if (rutaImagen && plantilla.imprimir_imagen) {
    const bytes = await readFile(rutaImagen);
    const imagen = rutaImagen.endsWith('.png') ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
    pagina.drawImage(imagen, { x: 0, y: 0, width: ancho, height: alto });
  }

  const dx = pt(plantilla.desfase_x ?? 0);
  const dy = pt(plantilla.desfase_y ?? 0);

  const imagenLogo = await incrustarLogo(pdf, logo);
  for (const c of plantilla.campos) {
    if (c.campo === 'LOGO') {
      if (!imagenLogo) continue;
      const lado = pt(c.ancho ?? 25);
      const t = encajar(imagenLogo, lado, lado);
      pagina.drawImage(imagenLogo, { x: pt(c.x) + dx + (lado - t.width) / 2, y: alto - pt(c.y) - dy - t.height, ...t });
      continue;
    }
    const texto = seguro(c.campo === 'TEXTO' ? c.texto : valores[c.campo]);
    if (!texto.trim()) continue;
    const tam = Number(c.tam ?? 11);
    const fuente = c.negrita ? negrita : normal;
    const anchoCampo = pt(c.ancho ?? 90);
    let y = alto - pt(c.y) - dy - tam;
    for (const linea of lineas(texto, fuente, tam, anchoCampo)) {
      const medida = fuente.widthOfTextAtSize(linea, tam);
      let x = pt(c.x) + dx;
      if (c.alinear === 'centro') x += (anchoCampo - medida) / 2;
      if (c.alinear === 'derecha') x += anchoCampo - medida;
      pagina.drawText(linea, { x, y, size: tam, font: fuente, color: rgb(0, 0, 0) });
      y -= tam * 1.2;
    }
  }

  if (borrador) {
    pagina.drawText('BORRADOR', { x: ancho * 0.2, y: alto * 0.45, size: 64, font: negrita, color: rgb(0.75, 0.75, 0.75), opacity: 0.4 });
  }
  return pdf.save();
};

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// Agrega a los datos del sacramento los que dependen de la emisión.
export const valoresDeEmision = (c) => {
  const [anio, mes, dia] = String(c.fecha_emision).slice(0, 10).split('-');
  const nombreMes = MESES[Number(mes) - 1];
  return {
    ...c.datos,
    numero: c.numero ?? '',
    parroquia: c.parroquia,
    firmante: c.firmante ?? '',
    ciudad: c.ciudad,
    dia: String(Number(dia)),
    mes: nombreMes,
    anio,
    anio_digito: anio.slice(-1),
    lugar_fecha_emision: `${c.ciudad}, ${Number(dia)} de ${nombreMes} de ${anio}`,
  };
};
