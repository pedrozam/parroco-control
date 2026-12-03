import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import { env } from '../config/env.js';

// Tickets de una compra en tamaño carta, tres por hoja. El QR lleva a /t/<código>, donde un responsable lo controla.
const MM = 72 / 25.4;
const ANCHO = 216 * MM;
const ALTO = 279 * MM;
const MARGEN = 14 * MM;
const ALTO_TICKET = (ALTO - MARGEN * 2) / 3;
const TINTA = rgb(0.1, 0.12, 0.14);
const GRIS = rgb(0.42, 0.46, 0.5);
const BORDE = rgb(0.8, 0.84, 0.86);

const limpiar = (t) => String(t ?? '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
const dmy = (v) => String(v ?? '').slice(0, 10).split('-').reverse().join('/');
const recortar = (texto, fuente, tamano, ancho) => {
  let t = limpiar(texto);
  while (t.length > 1 && fuente.widthOfTextAtSize(t, tamano) > ancho) t = t.slice(0, -2);
  return t === limpiar(texto) ? t : `${t}...`;
};

// Los tickets de los viajes se controlan en su propia dirección (ruta_ticket).
export const urlTicket = (codigo, ruta = 't') => `${env.frontUrl.replace(/\/$/, '')}/${ruta}/${codigo}`;

const ETIQUETA = { RIFA: 'Número', ENTRADA: 'Entrada', COMIDA: 'Pedido', PRODUCTO: 'Producto' };
const LEYENDA = {
  RIFA: 'Guarde este ticket: lo necesita para cobrar su premio.',
  ENTRADA: 'Presente este ticket en la entrada. Sirve una sola vez.',
  COMIDA: 'Presente este ticket al recoger o recibir su pedido.',
  PRODUCTO: 'Presente este ticket al recoger lo que compró.',
};
const MODALIDAD = {
  EN_LUGAR: () => 'Para servirse en el lugar',
  LLEVAR: (d) => `Para llevar, a las ${d.hora}`,
  DELIVERY: (d) => `Delivery ${d.hora}, ${d.zona} (aprox. Bs ${Number(d.costo_delivery).toLocaleString('es-BO', { minimumFractionDigits: 2 })} al recibir)`,
};

export const ticketsPdf = async (d) => {
  const pdf = await PDFDocument.create();
  pdf.setTitle(limpiar(`Tickets - ${d.oferta}`));
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const lado = ALTO_TICKET - 16 * MM;
  const texto = ANCHO - MARGEN * 2 - lado - 14 * MM;
  let pagina;

  for (const [i, t] of d.tickets.entries()) {
    if (i % 3 === 0) pagina = pdf.addPage([ANCHO, ALTO]);
    const arriba = ALTO - MARGEN - (i % 3) * ALTO_TICKET;
    const x = MARGEN;
    pagina.drawRectangle({ x, y: arriba - ALTO_TICKET + 3 * MM, width: ANCHO - MARGEN * 2, height: ALTO_TICKET - 6 * MM, borderColor: BORDE, borderWidth: 1, borderDashArray: [4, 3] });
    const qr = await pdf.embedPng(await QRCode.toBuffer(urlTicket(t.codigo, d.ruta_ticket), { errorCorrectionLevel: 'M', margin: 1, width: 360 }));
    pagina.drawImage(qr, { x: ANCHO - MARGEN - lado - 5 * MM, y: arriba - lado - 8 * MM, width: lado, height: lado });

    let y = arriba - 14 * MM;
    const linea = (contenido, fuente, tamano, color = TINTA, espacio = 6) => {
      pagina.drawText(recortar(contenido, fuente, tamano, texto), { x: x + 7 * MM, y, size: tamano, font: fuente, color });
      y -= tamano + espacio;
    };
    linea(d.parroquia, normal, 9, GRIS);
    // En un pedido cada ticket trae lo que es; en una compra suelta, lo toma de la compra.
    const tipo = t.tipo ?? d.tipo;
    const precio = t.precio ?? d.precio;
    linea(d.campana, negrita, 15);
    linea(t.oferta ?? d.oferta, normal, 12);
    y -= 4;
    linea(`${ETIQUETA[tipo] ?? 'Ticket'} ${t.numero}`, negrita, 26, TINTA, 10);
    if (tipo === 'COMIDA') {
      linea(`Entrega: ${dmy(t.fecha_evento ?? d.fecha_evento)}${t.entrega_desde ? `, de ${t.entrega_desde} a ${t.entrega_hasta}` : ''}`, normal, 11);
      if (d.modalidad) linea(MODALIDAD[d.modalidad](d), normal, 10);
    } else {
      linea(`${tipo === 'RIFA' ? 'Sorteo' : tipo === 'PRODUCTO' ? 'Entrega' : 'Fecha'}: ${dmy(t.fecha_evento ?? d.fecha_evento)}`, normal, 11);
    }
    linea(`A nombre de: ${d.nombre}`, normal, 11);
    if (Number(precio) > 0) linea(`Precio: ${d.moneda ?? 'Bs'} ${Number(precio).toLocaleString('es-BO', { minimumFractionDigits: 2 })}`, normal, 11);
    linea(`Código: ${t.codigo.slice(0, 8).toUpperCase()}`, normal, 9, GRIS);
    linea(LEYENDA[tipo] ?? LEYENDA.ENTRADA, normal, 9, GRIS);
  }
  return pdf.save();
};
