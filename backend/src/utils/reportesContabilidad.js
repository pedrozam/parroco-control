import ExcelJS from 'exceljs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const NOMBRES = { balance: 'Balance', flujo: 'Flujo de caja', categorias: 'Por categoría', centros: 'Por centro de costo' };
const ESTADOS_CERO = 0.005;

const fechaCorta = (v) => {
  const [a, m, d] = String(v).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
};
const mesLargo = (v) => new Date(`${String(v).slice(0, 7)}-15T12:00:00`).toLocaleDateString('es-BO', { month: 'long', year: 'numeric' });
const suma = (filas, campo) => filas.reduce((t, f) => t + Number(f[campo] ?? 0), 0);

const dinero = (campo, titulo) => ({ campo, titulo, tipo: 'dinero', ancho: 1 });
const numero = (campo, titulo) => ({ campo, titulo, tipo: 'numero', ancho: 0.7 });
const texto = (campo, titulo, ancho = 2) => ({ campo, titulo, tipo: 'texto', ancho });

const seccionCategorias = (titulo, filas) => ({
  titulo,
  columnas: [texto('categoria', 'Categoría', 3), numero('movimientos', 'Movimientos'), dinero('monto', 'Monto')],
  filas,
  total: { categoria: 'Total', movimientos: suma(filas, 'movimientos'), monto: suma(filas, 'monto') },
});

const balance = (d) => {
  const ingresos = Number(d.total_ingresos);
  const gastos = Number(d.total_gastos);
  const porConfirmar = Number(d.por_confirmar);
  return {
    resumen: [
      { etiqueta: 'Ingresos', valor: ingresos },
      { etiqueta: 'Gastos', valor: gastos },
      { etiqueta: 'Resultado', valor: ingresos - gastos },
    ],
    secciones: [
      seccionCategorias('Ingresos por categoría', d.ingresos),
      seccionCategorias('Gastos por categoría', d.gastos),
      {
        titulo: 'Saldos de las cuentas',
        columnas: [texto('cuenta', 'Cuenta'), texto('tipo', 'Tipo', 1), dinero('saldo_inicial', 'Saldo inicial'), dinero('ingresos', 'Ingresos'), dinero('gastos', 'Gastos'), dinero('transferencias', 'Transferencias'), dinero('saldo_final', 'Saldo final')],
        filas: d.cuentas,
        total: { cuenta: 'Total', saldo_inicial: suma(d.cuentas, 'saldo_inicial'), ingresos: suma(d.cuentas, 'ingresos'), gastos: suma(d.cuentas, 'gastos'), transferencias: suma(d.cuentas, 'transferencias'), saldo_final: suma(d.cuentas, 'saldo_final') },
      },
    ],
    notas: Math.abs(porConfirmar) > ESTADOS_CERO ? ['Las transferencias incluyen dinero recibido que el párroco aún no confirma: ya suma en la cuenta que lo recibió y todavía no se descuenta de la de origen.'] : [],
  };
};

const flujo = (d) => {
  const filas = d.filas.map((f) => ({ ...f, periodo: d.por_dia ? fechaCorta(f.inicio) : mesLargo(f.inicio) }));
  const hayConfirmar = filas.some((f) => Math.abs(Number(f.por_confirmar)) > ESTADOS_CERO);
  const hayDeclarados = filas.some((f) => Math.abs(Number(f.declarados)) > ESTADOS_CERO);
  return {
    resumen: [
      { etiqueta: 'Entradas', valor: suma(filas, 'ingresos') },
      { etiqueta: 'Salidas', valor: suma(filas, 'gastos') },
      { etiqueta: 'Saldo al final', valor: Number(filas.at(-1)?.saldo_final ?? 0) },
    ],
    secciones: [{
      titulo: d.por_dia ? 'Día por día' : 'Mes por mes',
      columnas: [
        texto('periodo', d.por_dia ? 'Día' : 'Mes', 1.4),
        dinero('saldo_inicial', 'Saldo inicial'),
        ...(hayDeclarados ? [dinero('declarados', 'Declarado')] : []),
        dinero('ingresos', 'Entradas'),
        dinero('gastos', 'Salidas'),
        ...(hayConfirmar ? [dinero('por_confirmar', 'Por confirmar')] : []),
        dinero('saldo_final', 'Saldo final'),
      ],
      filas,
      total: { periodo: 'Total', ingresos: suma(filas, 'ingresos'), gastos: suma(filas, 'gastos'), declarados: suma(filas, 'declarados'), por_confirmar: suma(filas, 'por_confirmar') },
    }],
    notas: ['No incluye las transferencias entre cuentas de la parroquia: el dinero sólo cambia de lugar.'],
  };
};

const categorias = (d) => {
  const seccion = (titulo, filas) => ({
    titulo,
    columnas: [texto('categoria', 'Categoría'), texto('subcategoria', 'Subcategoría'), numero('movimientos', 'Movimientos'), dinero('monto', 'Monto')],
    filas,
    total: { categoria: 'Total', movimientos: suma(filas, 'movimientos'), monto: suma(filas, 'monto') },
  });
  return {
    resumen: [{ etiqueta: 'Ingresos', valor: suma(d.ingresos, 'monto') }, { etiqueta: 'Gastos', valor: suma(d.gastos, 'monto') }],
    secciones: [seccion('Ingresos', d.ingresos), seccion('Gastos', d.gastos)],
    notas: [],
  };
};

const centros = (d) => ({
  resumen: [{ etiqueta: 'Ingresos', valor: suma(d.filas, 'ingresos') }, { etiqueta: 'Gastos', valor: suma(d.filas, 'gastos') }, { etiqueta: 'Resultado', valor: suma(d.filas, 'resultado') }],
  secciones: [{
    titulo: 'Centros de costo',
    columnas: [texto('centro', 'Centro de costo'), texto('tipo', 'Tipo', 1), numero('movimientos', 'Movimientos'), dinero('ingresos', 'Ingresos'), dinero('gastos', 'Gastos'), dinero('resultado', 'Resultado')],
    filas: d.filas,
    total: { centro: 'Total', movimientos: suma(d.filas, 'movimientos'), ingresos: suma(d.filas, 'ingresos'), gastos: suma(d.filas, 'gastos'), resultado: suma(d.filas, 'resultado') },
  }],
  notas: [],
});

const ARMAR = { balance, flujo, categorias, centros };

export const armarReporte = (tipo, d) => ({
  tipo,
  titulo: NOMBRES[tipo],
  parroquia: d.parroquia,
  periodo: `Del ${fechaCorta(d.desde)} al ${fechaCorta(d.hasta)}`,
  ...ARMAR[tipo](d),
});

export const nombreArchivo = (r, extension) => `${r.titulo.toLowerCase().replace(/\s+/g, '-').normalize('NFD').replace(/[̀-ͯ]/g, '')}-${r.periodo.replace(/[^0-9]+/g, '-').replace(/^-|-$/g, '')}.${extension}`;

// ---------------------------------------------------------------- Excel
const FORMATO_DINERO = '#,##0.00';
const ENCABEZADO = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } };

const anotarTabla = (h, fila, s) => {
  let n = fila;
  h.getCell(n, 1).value = s.titulo;
  h.getCell(n, 1).font = { bold: true, size: 12 };
  n += 1;
  s.columnas.forEach((c, i) => {
    const celda = h.getCell(n, i + 1);
    celda.value = c.titulo;
    celda.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    celda.fill = ENCABEZADO;
    celda.alignment = { horizontal: c.tipo === 'texto' ? 'left' : 'right', wrapText: true };
  });
  const escribir = (f, negrita = false) => {
    n += 1;
    s.columnas.forEach((c, i) => {
      const v = f[c.campo];
      const celda = h.getCell(n, i + 1);
      if (c.tipo === 'texto') celda.value = v === null || v === undefined ? '' : String(v);
      else if (v !== null && v !== undefined) {
        celda.value = Number(v);
        if (c.tipo === 'dinero') celda.numFmt = FORMATO_DINERO;
      }
      if (negrita) celda.font = { bold: true };
    });
  };
  s.filas.forEach((f) => escribir(f));
  if (s.total && s.filas.length) escribir(s.total, true);
  if (!s.filas.length) {
    n += 1;
    h.getCell(n, 1).value = s.vacio ?? 'Sin movimientos en este período';
  }
  return n + 2;
};

export const reporteExcel = async (r) => {
  const libro = new ExcelJS.Workbook();
  const h = libro.addWorksheet(r.titulo.slice(0, 31));
  const columnasMax = Math.max(...r.secciones.map((s) => s.columnas.length));
  for (let i = 1; i <= columnasMax; i += 1) h.getColumn(i).width = i === 1 ? 34 : 18;
  h.getCell(1, 1).value = r.parroquia;
  h.getCell(1, 1).font = { bold: true, size: 14 };
  h.getCell(2, 1).value = `${r.titulo}. ${r.periodo}.${r.montos === false ? '' : ' Montos en bolivianos.'}`;
  let n = 4;
  r.resumen.forEach((x) => {
    h.getCell(n, 1).value = x.etiqueta;
    h.getCell(n, 1).font = { bold: true };
    h.getCell(n, 2).value = x.valor;
    if (x.tipo !== 'numero') h.getCell(n, 2).numFmt = FORMATO_DINERO;
    n += 1;
  });
  n += 1;
  r.secciones.forEach((s) => { n = anotarTabla(h, n, s); });
  r.notas.forEach((t) => { h.getCell(n, 1).value = t; n += 1; });
  return libro.xlsx.writeBuffer();
};

// ---------------------------------------------------------------- PDF
const MM = 72 / 25.4;
const ANCHO = 216 * MM;
const ALTO = 279 * MM;
const MARGEN = 15 * MM;
const TINTA = rgb(0.1, 0.13, 0.15);
const GRIS = rgb(0.4, 0.45, 0.48);
const TAMANO = 8.5;
const ALTO_FILA = 13;

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Helvetica sólo admite Latin-1 y unos pocos signos: lo demás que se haya escrito en un nombre se reemplaza.
const imprimible = (t) => String(t ?? '').replace(/›/g, '>').replace(/[^\x20-\x7e\xa0-\xff]/g, '?');

export const reportePdf = async (r) => {
  // Las listas con muchas columnas van en horizontal.
  const [ANCHO_P, ALTO_P] = r.horizontal ? [ALTO, ANCHO] : [ANCHO, ALTO];
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  let pagina = pdf.addPage([ANCHO_P, ALTO_P]);
  let y = ALTO_P - MARGEN;
  const util = ANCHO_P - 2 * MARGEN;

  const escribir = (t, x, yy, { fuente = normal, tamano = TAMANO, color = TINTA } = {}) => pagina.drawText(imprimible(t), { x, y: yy, font: fuente, size: tamano, color });
  const salto = (alto) => {
    if (y - alto >= MARGEN) return false;
    pagina = pdf.addPage([ANCHO_P, ALTO_P]);
    y = ALTO_P - MARGEN;
    return true;
  };
  // Recorta lo que no entra en la columna para que no pise la siguiente.
  const ajustar = (t, ancho, fuente) => {
    let s = imprimible(t);
    if (fuente.widthOfTextAtSize(s, TAMANO) <= ancho) return s;
    while (s.length > 1 && fuente.widthOfTextAtSize(`${s}...`, TAMANO) > ancho) s = s.slice(0, -1);
    return `${s}...`;
  };

  const tabla = (s) => {
    const pesos = s.columnas.reduce((t, c) => t + c.ancho, 0);
    let x = MARGEN;
    const cols = s.columnas.map((c) => {
      const ancho = (util * c.ancho) / pesos;
      const col = { ...c, x, ancho };
      x += ancho;
      return col;
    });
    const celda = (c, v, fuente) => {
      const t = c.tipo === 'texto' ? ajustar(v ?? '', c.ancho - 4, fuente) : (v === null || v === undefined ? '' : (c.tipo === 'dinero' ? bs(v) : String(v)));
      const xx = c.tipo === 'texto' ? c.x : c.x + c.ancho - fuente.widthOfTextAtSize(t, TAMANO) - 2;
      escribir(t, xx, y, { fuente });
    };
    const encabezado = () => {
      cols.forEach((c) => {
        const t = ajustar(c.titulo, c.ancho - 4, negrita);
        escribir(t, c.tipo === 'texto' ? c.x : c.x + c.ancho - negrita.widthOfTextAtSize(t, TAMANO) - 2, y, { fuente: negrita, color: GRIS });
      });
      y -= 4;
      pagina.drawLine({ start: { x: MARGEN, y }, end: { x: ANCHO_P - MARGEN, y }, thickness: 0.5, color: GRIS });
      y -= ALTO_FILA - 3;
    };

    salto(50);
    y -= 8;
    escribir(s.titulo, MARGEN, y, { fuente: negrita, tamano: 11 });
    y -= 15;
    if (!s.filas.length) {
      escribir(s.vacio ?? 'Sin movimientos en este período', MARGEN, y, { color: GRIS });
      y -= ALTO_FILA + 4;
      return;
    }
    encabezado();
    s.filas.forEach((f) => {
      if (salto(ALTO_FILA)) encabezado();
      cols.forEach((c) => celda(c, f[c.campo], normal));
      y -= ALTO_FILA;
    });
    if (s.total) {
      if (salto(ALTO_FILA + 4)) encabezado();
      pagina.drawLine({ start: { x: MARGEN, y: y + ALTO_FILA - 3 }, end: { x: ANCHO_P - MARGEN, y: y + ALTO_FILA - 3 }, thickness: 0.5, color: GRIS });
      cols.forEach((c) => celda(c, s.total[c.campo], negrita));
      y -= ALTO_FILA;
    }
    y -= 6;
  };

  escribir(r.parroquia, MARGEN, y, { fuente: negrita, tamano: 14 });
  y -= 17;
  escribir(`${r.titulo}. ${r.periodo}.${r.montos === false ? '' : ' Montos en bolivianos.'}`, MARGEN, y, { tamano: 10, color: GRIS });
  y -= 20;
  r.resumen.forEach((x, i) => {
    const col = MARGEN + (i * util) / r.resumen.length;
    escribir(x.etiqueta, col, y, { color: GRIS });
    escribir(x.tipo === 'numero' ? String(x.valor) : `Bs ${bs(x.valor)}`, col, y - 13, { fuente: negrita, tamano: 11 });
  });
  y -= 26;
  r.secciones.forEach(tabla);
  r.notas.forEach((t) => {
    // Las notas pueden ser largas: se reparten en líneas.
    let linea = '';
    const lineas = [];
    imprimible(t).split(' ').forEach((p) => {
      const nueva = linea ? `${linea} ${p}` : p;
      if (normal.widthOfTextAtSize(nueva, TAMANO) > util) { lineas.push(linea); linea = p; } else linea = nueva;
    });
    lineas.push(linea);
    lineas.forEach((l) => {
      salto(ALTO_FILA);
      escribir(l, MARGEN, y, { color: GRIS });
      y -= 11;
    });
  });
  return pdf.save();
};

// ---------------------------------------------------------------- respaldo
const HOJAS = [
  ['Movimientos', 'movimientos', [['numero', 'Número'], ['fecha', 'Fecha'], ['tipo', 'Tipo'], ['cuenta', 'Cuenta'], ['destino', 'Cuenta destino'], ['categoria', 'Categoría'], ['centro', 'Centro de costo'], ['cajita', 'Cajita'], ['medio', 'Medio de pago'], ['monto', 'Monto', 'n'], ['descripcion', 'Descripción'], ['referencia', 'Referencia'], ['adjunto', 'Tenía comprobante adjunto', 's'], ['origen', 'Origen'], ['estado', 'Estado'], ['motivo', 'Motivo'], ['registrado_por', 'Registrado por']]],
  ['Cuentas', 'cuentas', [['nombre', 'Cuenta'], ['tipo', 'Tipo'], ['banco', 'Banco'], ['numero', 'Número'], ['responsable', 'Responsable'], ['saldo_inicial', 'Saldo inicial', 'n'], ['fecha_saldo', 'Saldo inicial al'], ['saldo', 'Saldo al respaldar', 'n'], ['estado', 'Estado']]],
  ['Arqueos', 'aperturas', [['cuenta', 'Caja'], ['apertura', 'Apertura'], ['saldo_inicial', 'Saldo al abrir', 'n'], ['arqueo', 'Arqueo'], ['esperado', 'Esperado', 'n'], ['contado', 'Contado', 'n'], ['diferencia', 'Diferencia', 'n'], ['motivo_diferencia', 'Explicación'], ['entrega', 'Entregado', 'n'], ['remanente', 'Se quedó en caja', 'n'], ['cierre', 'Cierre'], ['estado', 'Estado']]],
  ['Conciliaciones', 'conciliaciones', [['cuenta', 'Cuenta'], ['fecha_corte', 'Fecha de corte'], ['saldo_extracto', 'Saldo del extracto', 'n'], ['saldo_conciliado', 'Saldo conciliado', 'n'], ['diferencia', 'Diferencia', 'n'], ['observacion', 'Observación'], ['estado', 'Estado']]],
  ['Cierres de mes', 'cierres', [['periodo', 'Mes'], ['ingresos', 'Ingresos', 'n'], ['gastos', 'Gastos', 'n'], ['estado', 'Estado'], ['fecha_cierre', 'Fecha de cierre'], ['motivo', 'Motivo de reapertura']]],
  ['Categorías', 'categorias', [['tipo', 'Tipo'], ['nombre', 'Categoría'], ['estado', 'Estado']]],
  ['Centros de costo', 'centros', [['nombre', 'Centro de costo'], ['tipo', 'Tipo'], ['estado', 'Estado']]],
];

export const respaldoExcel = async (d) => {
  const libro = new ExcelJS.Workbook();
  const portada = libro.addWorksheet('Respaldo');
  portada.columns = [{ width: 30 }, { width: 50 }];
  [
    ['Respaldo de contabilidad', d.parroquia],
    ['Generado', new Date(d.generado).toLocaleString('es-BO', { timeZone: 'America/La_Paz' })],
    ['Huella', d.huella],
    ['Movimientos', d.conteo.movimientos],
    ['Aperturas de caja', d.conteo.aperturas],
    ['Conciliaciones', d.conteo.conciliaciones],
    ['Cierres de mes', d.conteo.cierres],
    ['Comprobantes adjuntos', `${d.conteo.adjuntos} (no vienen en este archivo)`],
  ].forEach((f) => portada.addRow(f));
  portada.getColumn(1).font = { bold: true };

  HOJAS.forEach(([nombre, clave, columnas]) => {
    const h = libro.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 1 }] });
    h.columns = columnas.map(([campo, titulo, tipo]) => ({ header: titulo, key: campo, width: Math.max(14, titulo.length + 2), style: tipo === 'n' ? { numFmt: FORMATO_DINERO } : {} }));
    h.getRow(1).eachCell((celda) => {
      celda.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      celda.fill = ENCABEZADO;
    });
    d[clave].forEach((f) => {
      const fila = {};
      columnas.forEach(([campo, , tipo]) => {
        const v = f[campo];
        if (tipo === 'n') fila[campo] = v === null || v === undefined ? null : Number(v);
        else if (tipo === 's') fila[campo] = v ? 'Sí' : 'No';
        else fila[campo] = v === null || v === undefined ? '' : String(v);
      });
      h.addRow(fila);
    });
  });
  return libro.xlsx.writeBuffer();
};
