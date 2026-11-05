// Reportes para la arquidiócesis. Usan el mismo armado de PDF y Excel que los contables.
const fecha = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const mes = (v) => { const t = new Date(`${String(v).slice(0, 7)}-15T12:00:00`).toLocaleDateString('es-BO', { month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1); };
const mesCorto = (v) => `${new Date(`${String(v).slice(0, 7)}-15T12:00:00`).toLocaleDateString('es-BO', { month: 'short' }).replace('.', '').slice(0, 3)} ${String(v).slice(2, 4)}`;
const suma = (filas, campo) => filas.reduce((t, f) => t + Number(f[campo] ?? 0), 0);

const dinero = (campo, titulo) => ({ campo, titulo, tipo: 'dinero', ancho: 1 });
const numero = (campo, titulo, ancho = 0.7) => ({ campo, titulo, tipo: 'numero', ancho });
const texto = (campo, titulo, ancho = 2) => ({ campo, titulo, tipo: 'texto', ancho });
const VACIO = 'Sin registros en este período';
const ubicacion = [texto('libro', 'Libro', 0.6), texto('folio', 'Folio', 0.6), texto('partida', 'Partida', 0.7)];

const lista = (titulo, columnas, nota) => (d) => {
  const filas = d.filas.map((f) => ({ ...f, fecha: fecha(f.fecha) }));
  return {
    montos: false,
    horizontal: true,
    resumen: [{ etiqueta: titulo, valor: filas.length, tipo: 'numero' }],
    secciones: [{ titulo, columnas, filas, vacio: VACIO }],
    notas: nota ? [nota] : [],
  };
};

const estadistica = (d) => {
  const anual = d.grano === 'year';
  const cortes = d.cortes ?? [];
  const clave = (c) => String(c).slice(0, 10);
  const columnas = [texto('tipo', 'Sacramento', 2), ...cortes.map((c) => numero(clave(c), anual ? String(c).slice(0, 4) : mesCorto(c), 0.8)), numero('total', 'Total', 0.8)];
  const filas = d.filas.map((f) => ({ tipo: f.tipo, total: Number(f.total), ...Object.fromEntries(cortes.map((c) => [clave(c), Number(f.conteos[clave(c)] ?? 0)])) }));
  const total = { tipo: 'Total', total: suma(filas, 'total'), ...Object.fromEntries(cortes.map((c) => [clave(c), suma(filas, clave(c))])) };
  return {
    montos: false,
    resumen: [{ etiqueta: 'Sacramentos celebrados', valor: total.total, tipo: 'numero' }],
    secciones: [{ titulo: anual ? 'Por año' : 'Por mes', columnas, filas, total, vacio: VACIO }],
    notas: ['Cuenta los sacramentos celebrados o con partida registrada, por la fecha de celebración.'],
  };
};

const colectas = (d) => {
  const campanas = d.campanas.map((c) => ({ ...c, fechas: c.desde === c.hasta ? fecha(c.desde) : `${fecha(c.desde)} al ${fecha(c.hasta)}`, nombre: c.descripcion ? `${c.tipo} · ${c.descripcion}` : c.tipo }));
  const entregas = d.entregas.map((e) => ({ ...e, fecha: fecha(e.fecha) }));
  return {
    resumen: [
      { etiqueta: 'Recaudado', valor: suma(campanas, 'recaudado') },
      { etiqueta: 'Entregado', valor: suma(campanas, 'entregado') },
      { etiqueta: 'Por entregar', valor: suma(campanas, 'pendiente') },
    ],
    secciones: [
      {
        titulo: 'Colectas especiales',
        columnas: [texto('nombre', 'Colecta', 2.4), texto('fechas', 'Fechas', 1.4), numero('misas', 'Misas', 0.5), dinero('recaudado', 'Recaudado'), dinero('entregado', 'Entregado'), dinero('pendiente', 'Por entregar')],
        filas: campanas,
        total: { nombre: 'Total', recaudado: suma(campanas, 'recaudado'), entregado: suma(campanas, 'entregado'), pendiente: suma(campanas, 'pendiente') },
        vacio: 'Sin colectas especiales en este período',
      },
      {
        titulo: 'Entregas en el período',
        columnas: [texto('fecha', 'Fecha', 0.9), texto('concepto', 'Colecta', 2), texto('cuenta', 'De', 1.4), texto('medio', 'Medio', 0.9), texto('referencia', 'Referencia', 0.9), dinero('monto', 'Monto')],
        filas: entregas,
        total: { fecha: 'Total', monto: suma(entregas, 'monto') },
        vacio: 'Sin entregas en este período',
      },
    ],
    notas: ['Lo recaudado y lo entregado de cada colecta son totales a la fecha, aunque una parte caiga fuera del período.'],
  };
};

const estipendio = (d) => {
  const meses = d.meses.map((m) => ({ ...m, mes: mes(m.periodo), estado: Number(m.pendiente) <= 0.005 ? 'Pagado' : Number(m.pagado) > 0 ? 'Pago parcial' : 'Pendiente' }));
  const pagos = d.pagos.map((p) => ({ ...p, fecha: fecha(p.fecha), mes: mes(p.periodo) }));
  return {
    resumen: [
      { etiqueta: 'Del período', valor: suma(meses, 'monto') },
      { etiqueta: 'Pagado', valor: suma(meses, 'pagado') },
      { etiqueta: 'Adeudado a la fecha', valor: d.adeudado },
    ],
    secciones: [
      {
        titulo: 'Meses',
        columnas: [texto('mes', 'Mes', 1.6), dinero('monto', 'Monto'), dinero('pagado', 'Pagado'), dinero('pendiente', 'Pendiente'), texto('estado', 'Estado', 1)],
        filas: meses,
        total: { mes: 'Total', monto: suma(meses, 'monto'), pagado: suma(meses, 'pagado'), pendiente: suma(meses, 'pendiente') },
        vacio: 'El estipendio no está configurado para este período',
      },
      {
        titulo: 'Pagos registrados en el período',
        columnas: [texto('fecha', 'Fecha', 0.9), texto('mes', 'Mes', 1.3), texto('cuenta', 'De', 1.4), texto('medio', 'Medio', 0.9), texto('referencia', 'Referencia', 0.9), dinero('monto', 'Monto')],
        filas: pagos,
        total: { fecha: 'Total', monto: suma(pagos, 'monto') },
        vacio: 'Sin pagos en este período',
      },
    ],
    notas: ['Lo adeudado a la fecha suma todos los meses pendientes, también los anteriores al período.'],
  };
};

const ARMAR = {
  estadistica: ['Estadística de sacramentos', estadistica],
  matrimonios: ['Matrimonios', lista('Matrimonios', [texto('fecha', 'Fecha', 0.9), texto('persona', 'Esposo', 1.6), texto('persona_2', 'Esposa', 1.6), texto('padrinos', 'Padrinos', 1.6), texto('testigos', 'Testigos', 1.4), texto('celebrante', 'Celebrante', 1.3), ...ubicacion])],
  bautismos: ['Bautizados', lista('Bautizados', [texto('fecha', 'Fecha', 0.9), texto('persona', 'Bautizado', 1.6), texto('nacimiento', 'Nacimiento', 0.8), texto('padres', 'Padres', 1.8), texto('padrinos', 'Padrinos', 1.6), texto('celebrante', 'Celebrante', 1.3), ...ubicacion])],
  confirmaciones: ['Confirmados', lista('Confirmados', [texto('fecha', 'Fecha', 0.9), texto('persona', 'Confirmado', 1.8), texto('padrinos', 'Padrino o madrina', 1.8), texto('celebrante', 'Celebrante', 1.5), texto('lugar', 'Lugar', 1.2), ...ubicacion])],
  colectas: ['Colectas especiales', colectas],
  estipendio: ['Estipendio mensual', estipendio],
};

export const TIPOS_REPORTE = Object.keys(ARMAR);

export const armarReporteArquidiocesis = (tipo, d) => {
  const [titulo, armar] = ARMAR[tipo];
  return { tipo, titulo, parroquia: d.parroquia, periodo: `Del ${fecha(d.desde)} al ${fecha(d.hasta)}`, notas: [], ...armar(d) };
};
