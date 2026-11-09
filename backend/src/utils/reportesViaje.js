// Reportes de un viaje. Usan el mismo armado de PDF y Excel que Contabilidad; los montos van con su moneda, como texto.
const fechaCorta = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const num = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const col = (campo, titulo, ancho = 1) => ({ campo, titulo, tipo: 'texto', ancho });

const participantes = (d) => ({
  titulo: 'Participantes y estado de cuenta',
  secciones: [{
    titulo: `Inscritos (${d.filas.length})`,
    columnas: [col('nombre', 'Nombre', 2.4), col('delegacion', 'Delegación', 1.4), col('opcion', 'Opción', 1.3), col('precio', 'Precio'), col('propio', 'Pagó'), col('abonos', 'Apoyos'), col('saldo', 'Falta'), col('estado', 'Estado', 1.3)],
    filas: d.filas.map((f) => ({
      nombre: f.nombre, delegacion: f.delegacion ?? '', opcion: f.opcion, precio: num(f.precio), propio: num(f.propio), abonos: num(f.abonos), saldo: num(f.saldo),
      estado: [f.confirmada ? 'Confirmada' : 'Sin confirmar', f.atrasado ? 'atrasado' : null].filter(Boolean).join(', '),
    })),
  }],
  notas: [`Montos en ${d.moneda}.`],
});

const documentos = (d) => ({
  titulo: 'Documentos pendientes',
  secciones: [{
    titulo: `Pendientes (${d.filas.length})`,
    columnas: [col('nombre', 'Nombre', 2), col('delegacion', 'Delegación', 1.4), col('documento', 'Documento', 2), col('estado', 'Estado', 1.2), col('limite', 'Fecha límite')],
    filas: d.filas.map((f) => ({ nombre: f.nombre, delegacion: f.delegacion ?? '', documento: f.documento, estado: f.estado_descripcion, limite: fechaCorta(f.fecha_limite) })),
  }],
  notas: [],
});

const emergencia = (d) => ({
  titulo: 'Lista de emergencia',
  secciones: [{
    titulo: `Participantes (${d.filas.length})`,
    columnas: [col('nombre', 'Nombre', 1.8), col('sangre', 'Sangre', 0.6), col('alergias', 'Alergias', 1.3), col('salud', 'Enfermedades y medicamentos', 1.8), col('seguro', 'Seguro'), col('contactos', 'Contactos de emergencia', 2.2)],
    filas: d.filas.map((f) => ({
      nombre: f.nombre, sangre: f.ficha?.grupo_sanguineo_nombre ?? '', alergias: f.ficha?.alergias ?? '', seguro: f.ficha?.seguro ?? '',
      salud: [f.ficha?.enfermedades, f.ficha?.medicamentos].filter(Boolean).join('. '),
      contactos: (f.ficha?.contactos ?? []).map((c) => `${c.nombre} (${c.parentesco_nombre}) ${c.celular}`).join('; ') || (f.ficha ? '' : 'Sin ficha'),
    })),
  }],
  notas: ['Datos médicos personales: úselos sólo para cuidar a los participantes y no los comparta.'],
});

const habitaciones = (d) => ({
  titulo: 'Lista de habitaciones',
  secciones: d.secciones.map((s) => ({
    titulo: s.titulo,
    columnas: [col('habitacion', 'Habitación', 1.2), col('tipo', 'Tipo'), col('capacidad', 'Capacidad', 0.6), col('huesped', 'Participante', 2.4)],
    filas: s.filas.map((f) => ({ habitacion: f.habitacion, tipo: f.tipo ?? '', capacidad: String(f.capacidad), huesped: f.huesped ?? 'Sin asignar' })),
  })),
  notas: [],
});

const vehiculos = (d) => ({
  titulo: 'Pasajeros por vehículo',
  secciones: d.secciones.map((s) => ({
    titulo: `${s.titulo} (${s.filas.length} pasajeros)`,
    columnas: [col('nombre', 'Pasajero', 2.4), col('delegacion', 'Delegación', 1.6)],
    filas: s.filas.map((f) => ({ nombre: f.nombre, delegacion: f.delegacion ?? '' })),
  })),
  notas: [],
});

const finanzas = (d) => ({
  titulo: 'Ingresos y gastos del viaje',
  secciones: [
    {
      titulo: 'Por categoría',
      columnas: [col('tipo', 'Tipo', 0.8), col('categoria', 'Categoría', 2.4), col('monto', 'Monto', 1.2)],
      filas: d.movimientos.map((m) => ({ tipo: m.tipo === 'INGRESO' ? 'Ingreso' : 'Gasto', categoria: m.categoria, monto: `${m.moneda} ${num(m.monto)}` })),
    },
    {
      titulo: 'Saldo de las cuentas',
      columnas: [col('cuenta', 'Cuenta', 2.4), col('tipo', 'Tipo', 0.8), col('saldo', 'Saldo', 1.2)],
      filas: d.cuentas.map((c) => ({ cuenta: c.cuenta, tipo: c.tipo === 'BANCO' ? 'Banco' : 'Efectivo', saldo: `${c.moneda} ${num(c.saldo)}` })),
    },
  ],
  notas: [],
});

const ARMAR = { participantes, documentos, emergencia, habitaciones, vehiculos, finanzas };
export const TIPOS_REPORTE_VIAJE = Object.keys(ARMAR);

export const armarReporteViaje = (tipo, d) => ({
  tipo,
  horizontal: true,
  montos: false,
  resumen: [],
  parroquia: `${d.organiza} · ${d.viaje}`,
  periodo: `Del ${fechaCorta(d.fecha_salida)} al ${fechaCorta(d.fecha_regreso)}`,
  ...ARMAR[tipo](d),
});

// Las fuentes del PDF sólo admiten caracteres latinos: lo demás (emojis, otros alfabetos) se reemplaza.
const latino = (t) => (typeof t === 'string' ? t.replace(/[−–—]/g, '-').replace(/[^\n\t\x20-\x7e\xa0-\xff]/g, '?') : t);
const limpiarFila = (f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, latino(v)]));
export const paraPdf = (r) => ({
  ...r,
  parroquia: latino(r.parroquia),
  notas: r.notas.map(latino),
  secciones: r.secciones.map((s) => ({ ...s, titulo: latino(s.titulo), filas: s.filas.map(limpiarFila) })),
});
