import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

// Acta de entrega de parroquia, tamaño carta, para la firma de ambos párrocos.
const MM = 72 / 25.4;
const ANCHO = 216 * MM;
const ALTO = 279 * MM;
const MARGEN = 22 * MM;
const TINTA = rgb(0.1, 0.12, 0.14);
const GRIS = rgb(0.42, 0.46, 0.5);
const LINEA = rgb(0.8, 0.82, 0.84);

const limpiar = (t) => String(t ?? '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
const bs = (v) => `Bs ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fechaLarga = (v) => { const [y, m, d] = String(v).slice(0, 10).split('-').map(Number); return `${d} de ${MESES[m - 1]} de ${y}`; };

export const actaPdf = async (a) => {
  const inv = a.inventario;
  const pdf = await PDFDocument.create();
  pdf.setTitle(limpiar(`Acta de entrega - ${inv.parroquia}`));
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const util = ANCHO - MARGEN * 2;
  let pagina;
  let y;

  const nueva = () => {
    pagina = pdf.addPage([ANCHO, ALTO]);
    y = ALTO - MARGEN;
    if (a.borrador) {
      const marca = 'BORRADOR: la entrega todavía no fue aceptada';
      pagina.drawText(marca, { x: MARGEN, y: MARGEN / 2, size: 8, font: negrita, color: rgb(0.7, 0.35, 0.1) });
    }
  };
  const lugar = (alto) => { if (y - alto < MARGEN) nueva(); };
  const partir = (texto, fuente, tamano, ancho) => {
    const lineas = [];
    let actual = '';
    for (const p of limpiar(texto).split(/\s+/).filter(Boolean)) {
      const prueba = actual ? `${actual} ${p}` : p;
      if (fuente.widthOfTextAtSize(prueba, tamano) > ancho && actual) { lineas.push(actual); actual = p; } else actual = prueba;
    }
    if (actual) lineas.push(actual);
    return lineas;
  };
  const parrafo = (texto, { fuente = normal, tamano = 10, interlinea = 14, despues = 6, color = TINTA } = {}) => {
    for (const l of partir(texto, fuente, tamano, util)) { lugar(interlinea); y -= interlinea; pagina.drawText(l, { x: MARGEN, y, size: tamano, font: fuente, color }); }
    y -= despues;
  };
  const titulo = (t) => { lugar(40); y -= 8; parrafo(t, { fuente: negrita, tamano: 11.5, interlinea: 15, despues: 2 }); };
  // Tabla simple: columnas [titulo, ancho relativo, alinear derecha].
  const tabla = (columnas, filas) => {
    const total = columnas.reduce((t, c) => t + c[1], 0);
    const anchos = columnas.map((c) => (c[1] / total) * util);
    const fila = (valores, fuente) => {
      lugar(16);
      y -= 14;
      let x = MARGEN;
      valores.forEach((v, i) => {
        const t = limpiar(v);
        const w = fuente.widthOfTextAtSize(t, 9.5);
        pagina.drawText(t, { x: columnas[i][2] ? x + anchos[i] - w - 4 : x + 2, y, size: 9.5, font: fuente, color: TINTA });
        x += anchos[i];
      });
      pagina.drawLine({ start: { x: MARGEN, y: y - 4 }, end: { x: MARGEN + util, y: y - 4 }, thickness: 0.4, color: LINEA });
    };
    fila(columnas.map((c) => c[0]), negrita);
    filas.forEach((f) => fila(f, normal));
    y -= 6;
  };

  nueva();
  parrafo('ACTA DE ENTREGA DE PARROQUIA', { fuente: negrita, tamano: 15, interlinea: 20, despues: 2 });
  parrafo(`${inv.parroquia} (${inv.codigo}) - ${inv.diocesis}`, { tamano: 11, color: GRIS, despues: 10 });
  parrafo(`En fecha ${fechaLarga(inv.fecha)}, el P. ${a.saliente} entrega al P. ${a.entrante} la ${inv.parroquia}${inv.direccion ? `, ubicada en ${inv.direccion}` : ''}, con los registros que se detallan, según constan en el sistema Párroco Control.${a.iniciada_por_empresa ? ' La entrega se inició por disposición del arzobispado.' : ''}`);
  if (a.observaciones) parrafo(`Observaciones: ${a.observaciones}`);

  titulo('Libros sacramentales');
  if (inv.libros.length) tabla([['Sacramento', 3], ['Libros', 1, true], ['Abiertos', 1, true], ['Partidas', 1, true]], inv.libros.map((l) => [l.tipo, l.libros, l.abiertos, l.partidas]));
  else parrafo('Sin libros registrados.', { color: GRIS });

  titulo('Pendientes');
  tabla([['Concepto', 4], ['Cantidad', 1, true]], [
    ['Sacramentos solicitados o programados', inv.pendientes.sacramentos],
    ['Certificados por emitir', inv.pendientes.certificados],
    ['Misas programadas desde hoy', inv.pendientes.misas],
  ]);

  titulo('Cajas y cuentas');
  if (inv.cuentas.length) tabla([['Cuenta', 3], ['Banco', 2], ['Saldo', 1.4, true]], inv.cuentas.map((c) => [c.nombre, c.banco ?? '', bs(c.saldo)]));
  else parrafo('Sin cajas ni cuentas registradas.', { color: GRIS });
  if (Number(inv.colectas_por_entregar) > 0) parrafo(`Colectas especiales por entregar a la arquidiócesis: ${bs(inv.colectas_por_entregar)}.`);

  titulo('Templos y capillas');
  parrafo(inv.templos.length ? inv.templos.join(', ') : 'Sin templos registrados.', { color: inv.templos.length ? TINTA : GRIS });

  titulo('Personas con acceso al sistema');
  if (inv.usuarios.length) tabla([['Nombre', 3], ['Perfil', 2]], inv.usuarios.map((u) => [u.nombre, u.perfil]));

  // Firmas.
  lugar(120);
  y -= 90;
  const columna = (util - 30) / 2;
  [[MARGEN, a.saliente, 'Párroco que entrega'], [MARGEN + columna + 30, a.entrante, 'Párroco que recibe']].forEach(([x, nombre, rol]) => {
    pagina.drawLine({ start: { x, y }, end: { x: x + columna, y }, thickness: 0.7, color: TINTA });
    pagina.drawText(limpiar(`P. ${nombre}`), { x, y: y - 13, size: 9.5, font: negrita, color: TINTA });
    pagina.drawText(limpiar(rol), { x, y: y - 26, size: 9, font: normal, color: GRIS });
  });
  return pdf.save();
};
