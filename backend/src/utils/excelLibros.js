import ExcelJS from 'exceljs';

const MAX_FILAS_VALIDACION = 5001;
const ENCABEZADO = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2B2620' } };
const OBLIGATORIO = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF8A6A2E' } };

const normalizar = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\*/g, '').trim().toLowerCase();

// exceljs entrega fechas, números, textos enriquecidos, fórmulas e hipervínculos: todo se lleva a texto.
const textoCelda = (v) => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map((r) => r.text).join('');
    if ('result' in v) return textoCelda(v.result);
    if ('text' in v) return textoCelda(v.text);
    return '';
  }
  return String(v).trim();
};

const hoja = (libro, nombre, columnas) => {
  const h = libro.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 1 }] });
  h.columns = columnas.map((c) => ({ header: c.obligatorio ? `${c.titulo} *` : c.titulo, key: c.clave, width: Math.max(12, c.titulo.length + 4) }));
  h.getRow(1).eachCell((celda, n) => {
    celda.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    celda.fill = columnas[n - 1].obligatorio ? OBLIGATORIO : ENCABEZADO;
  });
  // Las fechas se escriben como texto para que Excel no las cambie al formato del equipo.
  columnas.forEach((c, i) => {
    if (c.tipo === 'FECHA') h.getColumn(i + 1).numFmt = '@';
  });
  return h;
};

export const plantilla = async (nombreSacramento, columnas) => {
  const libro = new ExcelJS.Workbook();
  const h = hoja(libro, nombreSacramento.slice(0, 31), columnas);
  columnas.forEach((c, i) => {
    if (c.tipo !== 'LISTA' || !c.opciones?.length) return;
    const letra = h.getColumn(i + 1).letter;
    const lista = `"${c.opciones.join(',')}"`;
    // Excel admite listas de hasta 255 caracteres; con más libros, la base valida igual al importar.
    if (lista.length > 255) return;
    for (let f = 2; f <= MAX_FILAS_VALIDACION; f++) {
      h.getCell(`${letra}${f}`).dataValidation = { type: 'list', allowBlank: true, formulae: [lista] };
    }
  });
  const ayuda = libro.addWorksheet('Instrucciones');
  ayuda.columns = [{ width: 32 }, { width: 90 }];
  [
    ['Cómo llenar', 'Una fila por partida. Las columnas con * son obligatorias. No cambie los títulos de la primera fila.'],
    ['Fechas', 'Escriba dd/mm/aaaa, por ejemplo 02/04/1950. En la fecha de nacimiento puede poner sólo el año.'],
    ['Libro', 'Elija un libro de los registrados. Si no existe, créelo primero en Libros: una fila con un libro desconocido se rechaza.'],
    ['Personas', 'Si el Nº de documento coincide con un feligrés ya registrado, la partida se vincula a él. Si no, se registra uno nuevo.'],
    ['Documento', 'Si escribe un Nº de documento, elija también su tipo.'],
    ['Errores', 'Las filas correctas se importan. Las que tengan errores vuelven en un archivo con el motivo, para corregirlas y subirlas otra vez.'],
  ].forEach((f) => ayuda.addRow(f));
  ayuda.getColumn(1).font = { bold: true };
  ayuda.getColumn(2).alignment = { wrapText: true };
  return libro.xlsx.writeBuffer();
};

// Lee la primera hoja y relaciona cada título con su columna, sin importar el orden ni las tildes.
export const leer = async (bytes, columnas) => {
  const libro = new ExcelJS.Workbook();
  try {
    await libro.xlsx.load(bytes);
  } catch {
    return { error: 'El archivo no es un Excel válido (.xlsx)' };
  }
  const h = libro.worksheets[0];
  if (!h) return { error: 'El archivo no tiene hojas' };
  const porTitulo = new Map(columnas.map((c) => [normalizar(c.titulo), c.clave]));
  const mapa = new Map();
  h.getRow(1).eachCell((celda, n) => {
    const clave = porTitulo.get(normalizar(textoCelda(celda.value)));
    if (clave) mapa.set(n, clave);
  });
  const faltan = columnas.filter((c) => c.obligatorio && ![...mapa.values()].includes(c.clave)).map((c) => c.titulo);
  if (faltan.length) return { error: `Faltan columnas: ${faltan.join(', ')}. Use la plantilla del sistema` };
  const filas = [];
  h.eachRow({ includeEmpty: false }, (fila, n) => {
    if (n === 1) return;
    const datos = {};
    mapa.forEach((clave, col) => {
      const t = textoCelda(fila.getCell(col).value);
      if (t) datos[clave] = t;
    });
    if (Object.keys(datos).length) filas.push({ numero: n, datos });
  });
  return { filas };
};

export const escribir = async (nombre, columnas, filas, extra = []) => {
  const libro = new ExcelJS.Workbook();
  const todas = [...extra.map((e) => ({ ...e, obligatorio: false })), ...columnas];
  const h = hoja(libro, nombre.slice(0, 31), todas);
  filas.forEach((f) => h.addRow(f));
  return libro.xlsx.writeBuffer();
};
