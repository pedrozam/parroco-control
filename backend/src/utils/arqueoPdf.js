import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const MM = 72 / 25.4;
const ANCHO = 216 * MM;
const ALTO = 279 * MM;
const MARGEN = 18 * MM;
const TINTA = rgb(0.1, 0.13, 0.15);
const GRIS = rgb(0.4, 0.45, 0.48);

const bs = (v) => `Bs ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fecha = (v) => (v ? new Date(v).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/La_Paz' }) : '—');

// Reporte de arqueo en carta, con las firmas de quien entrega y quien recibe.
export const arqueoPdf = async (a) => {
  const pdf = await PDFDocument.create();
  let pagina = pdf.addPage([ANCHO, ALTO]);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  let y = ALTO - MARGEN;

  const escribir = (t, x, yy, { fuente = normal, tamano = 10, color = TINTA } = {}) => pagina.drawText(String(t ?? ''), { x, y: yy, font: fuente, size: tamano, color });
  const derecha = (t, yy, opciones = {}) => {
    const f = opciones.fuente ?? normal;
    escribir(t, ANCHO - MARGEN - f.widthOfTextAtSize(String(t), opciones.tamano ?? 10), yy, opciones);
  };
  const salto = (alto) => {
    if (y - alto >= MARGEN + 70) return;
    pagina = pdf.addPage([ANCHO, ALTO]);
    y = ALTO - MARGEN;
  };
  const seccion = (t) => {
    salto(30);
    y -= 12;
    escribir(t, MARGEN, y, { fuente: negrita, tamano: 11 });
    y -= 5;
    pagina.drawLine({ start: { x: MARGEN, y }, end: { x: ANCHO - MARGEN, y }, thickness: 0.5, color: GRIS });
    y -= 14;
  };
  const fila = (etiqueta, valor, opciones = {}) => {
    salto(14);
    escribir(String(etiqueta).slice(0, 90), MARGEN, y, opciones);
    derecha(valor, y, opciones);
    y -= 14;
  };

  escribir(a.parroquia, MARGEN, y, { fuente: negrita, tamano: 14 });
  derecha('ARQUEO DE CAJA', y, { fuente: negrita, tamano: 14 });
  y -= 16;
  escribir(`${a.caja} · ${a.responsable}`, MARGEN, y, { color: GRIS });
  derecha(a.estado_descripcion, y, { color: GRIS });
  y -= 14;
  escribir(`Abierta: ${fecha(a.fecha_apertura)}   Arqueo: ${fecha(a.fecha_arqueo)}   Cierre: ${fecha(a.fecha_cierre)}`, MARGEN, y, { tamano: 9, color: GRIS });
  y -= 6;

  seccion('Efectivo que debía haber');
  fila('Saldo al abrir', bs(a.saldo_inicial));
  fila('Entradas', bs(a.ingresos));
  fila('Salidas', bs(a.gastos));
  fila('Esperado', bs(a.esperado), { fuente: negrita });

  seccion('Conteo de billetes y monedas');
  for (const c of a.conteo_detalle) fila(`${c.cantidad} × ${c.nombre}`, bs(c.cantidad * c.valor));
  if (!a.conteo_detalle.length) fila('Sin efectivo', bs(0));
  fila('Contado', bs(a.contado), { fuente: negrita });
  fila('Diferencia', bs(a.diferencia), { fuente: negrita });
  if (a.motivo_diferencia) fila(`Explicación: ${a.motivo_diferencia}`, '');
  if (a.observacion) fila(`Observación: ${a.observacion}`, '');

  if (a.digital.length) {
    seccion('QR y transferencias (no están en la caja)');
    for (const d of a.digital) fila(`${d.medio}${d.referencia ? ` ${d.referencia}` : ''} · ${d.descripcion}${d.verificado ? '' : ' · sin verificar'}`, bs(d.monto));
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
  return pdf.save();
};
