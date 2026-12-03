import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { encajar, incrustarLogo, texto } from './impresion.js';

const MM = 72 / 25.4;
const ANCHO = 216 * MM;
const ALTO = 279 * MM;
const M = 15 * MM;
const TINTA = rgb(0.1, 0.13, 0.15);
const GRIS = rgb(0.4, 0.45, 0.48);
const LINEA = rgb(0.75, 0.78, 0.8);

// Las fechas llegan como texto (de un JSON) o como Date (una columna date que convierte pg): las dos se leen igual.
const dos = (n) => String(n).padStart(2, '0');
const iso = (f) => (f instanceof Date ? `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}` : String(f ?? '').slice(0, 10));
const dmy = (f) => iso(f).split('-').reverse().join('/');
const diaFecha = (f) => new Date(`${iso(f)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' });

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

// Listado de la semana para un encargado: cada visita con su fecha, la persona, dirección, celular y observaciones, y
// una casilla para marcarla entregada en papel (marcada si ya se registró en el sistema).
// d: { parroquia, encargado, lunes, visitas: f_listar_comunion }; impresion: { logo }.
export const comunionPdf = async (d, { impresion = {} } = {}) => {
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await incrustarLogo(pdf, impresion.logo);
  let pagina;
  let y;
  const escribir = (t, x, { fuente = normal, tamano = 10, color = TINTA } = {}) => pagina.drawText(texto(t), { x, y, font: fuente, size: tamano, color });
  const domingo = new Date(`${d.lunes}T12:00:00`);
  domingo.setDate(domingo.getDate() + 6);

  const encabezado = () => {
    pagina = pdf.addPage([ANCHO, ALTO]);
    y = ALTO - M;
    let x = M;
    if (logo) {
      const t = encajar(logo, 20 * MM, 16 * MM);
      pagina.drawImage(logo, { x: M, y: y - t.height, ...t });
      x = M + t.width + 4 * MM;
    }
    y -= 14; escribir(d.parroquia, x, { fuente: negrita, tamano: 14 });
    y -= 14; escribir(`Comunión a domicilio · semana del ${dmy(d.lunes)} al ${domingo.toLocaleDateString('es-BO')}`, x, { tamano: 10, color: GRIS });
    y -= 13; escribir(`Encargado: ${d.encargado}`, x, { fuente: negrita, tamano: 10 });
    y = Math.min(y, ALTO - M - 16 * MM) - 8;
    pagina.drawLine({ start: { x: M, y }, end: { x: ANCHO - M, y }, thickness: 0.7, color: GRIS });
    y -= 6;
  };

  encabezado();
  const CASILLA = 5 * MM;
  const xTexto = M + CASILLA + 5 * MM;
  const anchoTexto = ANCHO - M - xTexto;
  d.visitas.forEach((v, i) => {
    const detalle = [
      `Dirección: ${v.direccion}`,
      ...(v.celular ? [`Celular: ${v.celular}`] : []),
      ...(v.mapa_url ? [`Mapa: ${v.mapa_url}`] : []),
      ...(v.observaciones ? [`Obs.: ${v.observaciones}`] : []),
    ].flatMap((t) => ajustar(t, normal, 9.5, anchoTexto));
    const titulo = `${i + 1}. ${v.nombre}`;
    const cuando = `${v.fecha_visita ? diaFecha(v.fecha_visita) : v.dia ?? ''}${v.hora ? `, ${String(v.hora).slice(0, 5)}` : ''}`;
    const alto = 16 + detalle.length * 12 + 14;
    if (y - alto < M + 20) encabezado();

    y -= 14;
    // Casilla para marcar la entrega a mano.
    pagina.drawRectangle({ x: M, y: y - 2, width: CASILLA, height: CASILLA, borderColor: TINTA, borderWidth: 1 });
    if (v.entregada) {
      pagina.drawLine({ start: { x: M + 1, y: y + CASILLA * 0.45 }, end: { x: M + CASILLA * 0.4, y: y }, thickness: 1.4, color: TINTA });
      pagina.drawLine({ start: { x: M + CASILLA * 0.4, y }, end: { x: M + CASILLA - 0.5, y: y + CASILLA - 1 }, thickness: 1.4, color: TINTA });
    }
    escribir(titulo, xTexto, { fuente: negrita, tamano: 11 });
    const anchoCuando = normal.widthOfTextAtSize(texto(cuando), 10);
    escribir(cuando, ANCHO - M - anchoCuando, { tamano: 10, color: GRIS });
    for (const linea of detalle) {
      y -= 12;
      escribir(linea, xTexto, { tamano: 9.5 });
    }
    y -= 10;
    pagina.drawLine({ start: { x: M, y }, end: { x: ANCHO - M, y }, thickness: 0.4, color: LINEA });
  });

  // Pie: firma del encargado.
  if (y - 50 < M) encabezado();
  y -= 40;
  pagina.drawLine({ start: { x: ANCHO - M - 70 * MM, y }, end: { x: ANCHO - M, y }, thickness: 0.6, color: TINTA });
  y -= 11;
  escribir('Firma del encargado', ANCHO - M - 70 * MM, { tamano: 9, color: GRIS });
  return pdf.save();
};
