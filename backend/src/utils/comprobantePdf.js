import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { encajar, incrustarLogo, qrPng, texto } from './impresion.js';

const MM = 72 / 25.4;
const TINTA = rgb(0.1, 0.13, 0.15);
const GRIS = rgb(0.4, 0.45, 0.48);

// Tamaños de impresión que elige quien imprime. «Factura» es una tira del 40 % del ancho de la carta (86 mm) cuyo alto
// sigue al contenido; en los demás la hoja tiene su medida y el recibo va arriba.
const TAMANOS = {
  CARTA_VERTICAL: { ancho: 216, alto: 279 },
  CARTA_HORIZONTAL: { ancho: 279, alto: 216 },
  MEDIA_CARTA: { ancho: 216, alto: 140 },
  FACTURA: { ancho: 86, alto: null },
};
export const TAMANOS_RECIBO = Object.keys(TAMANOS);

// Opciones que llegan en la consulta: ?tamano=...&firmas=0|1.
export const opcionesRecibo = (q) => ({ tamano: TAMANOS_RECIBO.includes(q.tamano) ? q.tamano : 'CARTA_VERTICAL', firmas: q.firmas !== '0' });

// Los nombres anotados uno por renglón van seguidos, separados por coma.
const renglones = (t) => (t ? String(t).split(/\s*\n\s*/).filter(Boolean).join(', ') : t);
const bs = (v) => `Bs ${Number(v).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const ajustar = (t, fuente, tamano, ancho, maximo = 3) => {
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
  return lineas.slice(0, maximo);
};

// Recibo o comprobante. Opciones: tamano (TAMANOS_RECIBO), firmas (líneas «Entregué conforme» y «Recibí conforme») e
// impresion ({ logo, url } de datosImpresion): el logotipo va en el encabezado y, si c.publicidad, un QR a la página pública.
export const comprobantePdf = async (c, { tamano = 'CARTA_VERTICAL', firmas = true, impresion = {} } = {}) => {
  const medida = TAMANOS[tamano] ?? TAMANOS.CARTA_VERTICAL;
  const angosto = !medida.alto;
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await incrustarLogo(pdf, impresion.logo);
  const qr = c.publicidad && impresion.url ? await pdf.embedPng(await qrPng(impresion.url)) : null;

  const ANCHO = medida.ancho * MM;
  const M = (angosto ? 4 : 14) * MM;
  const UTIL = ANCHO - M * 2;
  // Se arma primero la lista de trazos con «y» medida desde arriba; al final se conoce el alto y se dibuja.
  const trazos = [];
  const escribir = (t, x, y, { fuente = normal, tamano: s = 10, color = TINTA } = {}) => {
    trazos.push((p, alto) => p.drawText(texto(t), { x, y: alto - y, font: fuente, size: s, color }));
  };
  const centrado = (t, y, opciones = {}) => {
    const f = opciones.fuente ?? normal;
    escribir(t, (ANCHO - f.widthOfTextAtSize(texto(t), opciones.tamano ?? 10)) / 2, y, opciones);
  };
  const derecha = (t, y, opciones = {}) => {
    const f = opciones.fuente ?? normal;
    escribir(t, ANCHO - M - f.widthOfTextAtSize(texto(t), opciones.tamano ?? 10), y, opciones);
  };
  const linea = (x1, x2, y, grosor = 0.6) => trazos.push((p, alto) => p.drawLine({ start: { x: x1, y: alto - y }, end: { x: x2, y: alto - y }, thickness: grosor, color: GRIS }));
  const imagen = (img, x, y, w, h) => trazos.push((p, alto) => p.drawImage(img, { x, y: alto - y - h, width: w, height: h }));

  const titulo = c.titulo ?? 'RECIBO';
  let y = M;

  // ---------------------------------------------------------------- encabezado
  if (angosto) {
    if (logo) {
      const t = encajar(logo, UTIL * 0.6, 18 * MM);
      imagen(logo, (ANCHO - t.width) / 2, y, t.width, t.height);
      y += t.height + 4;
    }
    for (const l of ajustar(c.parroquia, negrita, 9.5, UTIL)) { y += 11; centrado(l, y, { fuente: negrita, tamano: 9.5 }); }
    for (const l of ajustar(c.direccion ?? '', normal, 7, UTIL)) { y += 9; centrado(l, y, { tamano: 7, color: GRIS }); }
    y += 14; centrado(titulo, y, { fuente: negrita, tamano: 10 });
    y += 10; centrado(c.numero, y, { tamano: 8 });
    y += 6;
  } else {
    let x = M;
    let alto = 30;
    if (logo) {
      const t = encajar(logo, 26 * MM, 16 * MM);
      imagen(logo, M, y, t.width, t.height);
      x = M + t.width + 3 * MM;
      alto = Math.max(alto, t.height);
    }
    const anchoTexto = UTIL - (x - M) - Math.max(negrita.widthOfTextAtSize(titulo, 14), normal.widthOfTextAtSize(c.numero, 10)) - 8;
    let yt = y;
    for (const l of ajustar(c.parroquia, negrita, 14, anchoTexto, 2)) { yt += 15; escribir(l, x, yt, { fuente: negrita, tamano: 14 }); }
    for (const l of ajustar(c.direccion ?? '', normal, 9, anchoTexto, 2)) { yt += 11; escribir(l, x, yt, { tamano: 9, color: GRIS }); }
    derecha(titulo, y + 15, { fuente: negrita, tamano: 14 });
    derecha(c.numero, y + 28);
    y += Math.max(alto, yt - y) + 6;
  }
  linea(M, ANCHO - M, y, 0.7);
  y += angosto ? 6 : 16;

  // ---------------------------------------------------------------- datos
  const ETIQUETA = 80;
  const fila = (etiqueta, valor) => {
    if (!valor) return;
    if (angosto) {
      y += 8; escribir(etiqueta, M, y, { tamano: 6.5, color: GRIS });
      for (const l of ajustar(valor, normal, 8.5, UTIL)) { y += 10; escribir(l, M, y, { tamano: 8.5 }); }
      y += 3;
      return;
    }
    y += 10;
    escribir(etiqueta, M, y, { tamano: 9, color: GRIS });
    ajustar(valor, normal, 10, UTIL - ETIQUETA).forEach((l, i) => { if (i) y += 13; escribir(l, M + ETIQUETA, y); });
    y += 6;
  };
  fila('Fecha', c.fecha);
  // Un recibo que cubre varios servicios (por ejemplo, las intenciones de un mismo pedido) los lista con su monto.
  const lineas = c.lineas?.length > 1 ? c.lineas : null;
  if (lineas && angosto) {
    y += 8; escribir('Conceptos', M, y, { tamano: 6.5, color: GRIS });
    for (const l of lineas) {
      for (const t of ajustar([l.concepto, renglones(l.detalle)].filter(Boolean).join(' · '), normal, 8.5, UTIL, 3)) { y += 10; escribir(t, M, y, { tamano: 8.5 }); }
      y += 10; derecha(bs(l.monto), y, { tamano: 8.5 });
      y += 2;
    }
    y += 3;
  } else if (lineas) {
    y += 10;
    escribir('Conceptos', M, y, { tamano: 9, color: GRIS });
    lineas.forEach((l, n) => {
      if (n) y += 15;
      const partes = ajustar([l.concepto, renglones(l.detalle)].filter(Boolean).join(' · '), normal, 10, UTIL - ETIQUETA - 80, 2);
      partes.forEach((t, i) => { if (i) y += 13; escribir(t, M + ETIQUETA, y); });
      derecha(bs(l.monto), y);
    });
    y += 6;
  } else {
    fila('Concepto', c.concepto);
    fila('Por', renglones(c.detalle));
  }
  fila('Presentado a', c.presentado_a);
  fila('Medio de pago', c.referencia ? `${c.medio} (ref. ${c.referencia})` : c.medio);

  const total = bs(c.monto);
  if (angosto) {
    y += 6; linea(M, ANCHO - M, y, 0.4);
    y += 14; escribir('Total', M, y, { fuente: negrita, tamano: 9 });
    derecha(total, y, { fuente: negrita, tamano: 12 });
    if (c.estado === 'ANULADO') { y += 16; centrado('ANULADO', y, { fuente: negrita, tamano: 14, color: rgb(0.7, 0.2, 0.2) }); }
  } else {
    y += 14;
    escribir('Total', M, y, { fuente: negrita, tamano: 12 });
    escribir(total, M + ETIQUETA, y, { fuente: negrita, tamano: 14 });
    if (c.estado === 'ANULADO') escribir('ANULADO', ANCHO - M - 110, y, { fuente: negrita, tamano: 18, color: rgb(0.7, 0.2, 0.2) });
  }

  // ---------------------------------------------------------------- firmas (opcionales)
  if (firmas) {
    if (angosto) {
      for (const t of ['Entregué conforme', 'Recibí conforme']) {
        y += 30; linea(M + 6, ANCHO - M - 6, y, 0.5);
        y += 8; centrado(t, y, { tamano: 6.5, color: GRIS });
      }
    } else {
      y += 44;
      const largo = UTIL / 2 - 20;
      for (const [x, t] of [[M, 'Entregué conforme'], [ANCHO / 2 + 10, 'Recibí conforme']]) {
        linea(x, x + largo, y, 0.5);
        escribir(t, x, y + 10, { tamano: 8, color: GRIS });
      }
      y += 10;
    }
  }

  // ---------------------------------------------------------------- pie: quién registró y QR de la página pública
  const registro = c.cajero ? `Registrado por: ${c.cajero}` : '';
  const leyenda = 'Escanee el código: horarios, avisos y pedidos en línea de la parroquia';
  if (angosto) {
    if (qr) {
      y += 10;
      const lado = 24 * MM;
      imagen(qr, (ANCHO - lado) / 2, y, lado, lado);
      y += lado;
      for (const l of ajustar(leyenda, normal, 6.5, UTIL)) { y += 8; centrado(l, y, { tamano: 6.5, color: GRIS }); }
    }
    if (registro) { y += 11; centrado(registro, y, { tamano: 6, color: GRIS }); }
  } else if (qr) {
    y += 14;
    const lado = 22 * MM;
    imagen(qr, ANCHO - M - lado, y, lado, lado);
    const ancho = UTIL - lado - 10;
    let yl = y + lado - 22;
    for (const l of ajustar(leyenda, normal, 7.5, ancho, 2)) { escribir(l, M, yl, { tamano: 7.5, color: GRIS }); yl += 9; }
    if (registro) escribir(registro, M, y + lado, { tamano: 7, color: GRIS });
    y += lado;
  } else if (registro) {
    y += 18;
    escribir(registro, M, y, { tamano: 7, color: GRIS });
  }

  const alto = Math.max(medida.alto ? medida.alto * MM : 0, y + M);
  const pagina = pdf.addPage([ANCHO, alto]);
  for (const t of trazos) t(pagina, alto);
  return pdf.save();
};
