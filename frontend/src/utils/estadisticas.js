// Cálculo de las estadísticas (trasladado del SINNA). Cada registro es una fila plana; una variable es un campo.
// Las variables "multiple" son arreglos de textos (por ejemplo, los módulos de una suscripción): un registro cuenta una
// vez por cada valor y un filtro se cumple si alguno de sus valores está entre los elegidos.
// Además del conteo, un reporte puede sumar un monto ("medida"): la gráfica muestra el total en lugar de la cantidad.

export const SIN_DATO = 'Sin dato';
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

// Gestión, mes y día de la semana salen de la fecha de cada registro.
export const conCalendario = (datos) => datos.map((r) => {
  const f = r.fecha ? new Date(`${String(r.fecha).slice(0, 10)}T12:00:00`) : null;
  if (!f || Number.isNaN(f.getTime())) return r;
  return { ...r, gestion: String(f.getFullYear()), mes: MESES[f.getMonth()], mes_orden: f.getMonth(), anio_mes: `${MESES[f.getMonth()].slice(0, 3)} ${f.getFullYear()}`,
    anio_mes_orden: f.getFullYear() * 12 + f.getMonth(), dia_semana: DIAS[f.getDay()], dia_orden: (f.getDay() + 6) % 7 };
});

export function textoValor(variable, valor) {
  if (valor === null || valor === undefined || String(valor).trim() === '') return variable.sinDato ?? SIN_DATO;
  return String(valor).trim();
}

export function valoresEnRegistro(registro, variable) {
  const v = registro?.[variable.campo];
  if (!variable.multiple) return [textoValor(variable, v)];
  const lista = (Array.isArray(v) ? v : []).map((x) => textoValor(variable, x));
  return lista.length ? [...new Set(lista)] : [variable.sinDato ?? SIN_DATO];
}

function ordenDe(datos, variable) {
  if (!variable.campoOrden) return null;
  const orden = new Map();
  datos.forEach((r) => {
    const etiqueta = textoValor(variable, r?.[variable.campo]);
    const posicion = Number(r?.[variable.campoOrden]);
    if (!Number.isNaN(posicion) && (!orden.has(etiqueta) || posicion < orden.get(etiqueta))) orden.set(etiqueta, posicion);
  });
  return orden;
}
const porOrden = (orden) => (a, b) => (orden.get(a) ?? Number.MAX_SAFE_INTEGER) - (orden.get(b) ?? Number.MAX_SAFE_INTEGER);

export function valoresDistintos(datos, variable) {
  const valores = new Set();
  datos.forEach((r) => valoresEnRegistro(r, variable).forEach((v) => valores.add(v)));
  const orden = ordenDe(datos, variable);
  if (orden) return [...valores].sort(porOrden(orden));
  const vacio = variable.sinDato ?? SIN_DATO;
  return [...valores].sort((a, b) => (a === vacio ? 1 : b === vacio ? -1 : a.localeCompare(b, 'es')));
}

function filtrosActivos(filtros, variables) {
  return (filtros || [])
    .filter((f) => f.variable && f.valores?.length)
    .map((f) => ({ variable: variables.find((v) => v.clave === f.variable), valores: new Set(f.valores) }))
    .filter((f) => !!f.variable);
}

export function aplicarFiltros(datos, filtros, variables) {
  const activos = filtrosActivos(filtros, variables);
  if (!activos.length) return datos;
  return datos.filter((r) => activos.every(({ variable, valores }) => valoresEnRegistro(r, variable).some((v) => valores.has(v))));
}

// Conteo (o suma del campo "medida") por valor: de mayor a menor, o cronológico si la variable tiene campo de orden.
export function contar(datos, variable, filtros, variables, medida = null) {
  const registros = aplicarFiltros(datos, filtros, variables);
  const conteo = new Map();
  registros.forEach((r) => {
    const peso = medida ? Number(r?.[medida]) || 0 : 1;
    valoresEnRegistro(r, variable).forEach((v) => conteo.set(v, (conteo.get(v) ?? 0) + peso));
  });
  const total = [...conteo.values()].reduce((a, b) => a + b, 0);
  let filas = [...conteo.entries()].map(([etiqueta, cantidad]) => ({
    etiqueta, cantidad: medida ? Math.round(cantidad * 100) / 100 : cantidad, porcentaje: total ? Math.round((cantidad * 1000) / total) / 10 : 0,
  }));
  const orden = ordenDe(registros, variable);
  filas = orden ? filas.sort((a, b) => porOrden(orden)(a.etiqueta, b.etiqueta)) : filas.sort((a, b) => b.cantidad - a.cantidad);
  return { filas, total: medida ? Math.round(total * 100) / 100 : total, registros: registros.length };
}

export function textoFiltros(filtros, variables) {
  return filtrosActivos(filtros, variables).map(({ variable, valores }) => `${variable.etiqueta}: ${[...valores].join(', ')}`);
}

// Paleta de las gráficas: el turquesa de Párroco Control primero y luego tonos que se distinguen entre sí.
export const COLOR_PRINCIPAL = '#0E7C91';
const PALETA = ['#0E7C91', '#E3127E', '#20A5DE', '#87B937', '#F2A900', '#52CBBE', '#F28C28', '#547680', '#DA66A2', '#1B4A9B', '#C10015', '#5C8A1E'];
export const colorDe = (i) => PALETA[i % PALETA.length];

export const numero = (v, decimales = 0) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
