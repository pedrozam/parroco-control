// Variables (lo que se grafica y filtra) y columnas (Excel) de cada reporte, alineadas con workflow.f_estadistica.
// "multiple": el campo es un arreglo. "medida": el campo que se puede sumar en lugar de contar.
const FECHA = 'Fecha';
const v = (clave, etiqueta, grupo, extra = {}) => ({ clave, etiqueta, grupo, campo: clave, ...extra });
const calendario = [
  v('gestion', 'Gestión', FECHA),
  v('mes', 'Mes', FECHA, { campoOrden: 'mes_orden' }),
  v('anio_mes', 'Mes y gestión', FECHA, { campoOrden: 'anio_mes_orden' }),
  v('dia_semana', 'Día de la semana', FECHA, { campoOrden: 'dia_orden' }),
];
const columnas = (variables, extra = []) => [
  { campo: 'fecha', etiqueta: 'Fecha' },
  ...extra,
  ...variables.filter((x) => x.grupo !== FECHA).map((x) => ({ campo: x.campo, etiqueta: x.etiqueta })),
];
const reporte = (clave, titulo, icono, unidad, textoFecha, variables, extra = {}) => ({
  clave, titulo, icono, unidad, textoFecha, variables: [...calendario, ...variables], columnas: columnas(variables, extra.columnasExtra ?? []), ...extra,
});

const SUSC = 'Suscripción';
const LUGAR = 'Lugar';
const SOL = 'Solicitud';
const PAGO = 'Ingreso';
const TICKET = 'Ticket';
const SAC = 'Sacramento';
const PERSONA = 'Persona';
const MISA = 'Misa';
const CAT = 'Catequesis';
const COBRO = 'Cobro';
const MOV = 'Movimiento';

export const REPORTES = [
  // ---------------------------------------------------------------- empresa
  reporte('suscripciones', 'Suscripciones y parroquias', 'workspace_premium', 'lugares', 'Fecha de alta', [
    v('situacion', 'Situación de la suscripción', SUSC), v('plan', 'Plan', SUSC), v('uso_gratis', 'En uso gratis', SUSC), v('periodicidad', 'Periodicidad', SUSC),
    v('modulos', 'Módulos contratados', SUSC, { multiple: true }), v('comercializador', 'Comercializador', SUSC, { sinDato: 'Sin comercializador' }),
    v('tipo_lugar', 'Parroquia o movimiento', LUGAR), v('estado', 'Estado del lugar', LUGAR), v('diocesis', 'Diócesis', LUGAR), v('departamento', 'Departamento', LUGAR),
  ], { medida: { campo: 'monto_mensual', etiqueta: 'Monto mensual (Bs)' }, columnasExtra: [{ campo: 'lugar', etiqueta: 'Lugar' }, { campo: 'monto_mensual', etiqueta: 'Monto mensual (Bs)' }] }),
  reporte('solicitudes', 'Solicitudes y conversión', 'mail', 'solicitudes', 'Fecha de la solicitud', [
    v('estado', 'Estado', SOL), v('tipo', 'Tipo', SOL), v('origen', 'Origen', SOL), v('plan', 'Plan pedido', SOL), v('modulos', 'Módulos pedidos', SOL, { multiple: true }),
    v('convertida', 'Pasó a suscripción', SOL), v('paga', 'Ya pagó', SOL), v('diocesis', 'Diócesis', LUGAR), v('departamento', 'Departamento', LUGAR),
  ], { medida: { campo: 'monto_mensual', etiqueta: 'Monto mensual (Bs)' }, columnasExtra: [{ campo: 'nombre', etiqueta: 'Nombre' }, { campo: 'lugar', etiqueta: 'Lugar' }, { campo: 'monto_mensual', etiqueta: 'Monto mensual (Bs)' }] }),
  reporte('ingresos', 'Pagos e ingresos', 'payments', 'ingresos', 'Fecha de confirmación', [
    v('concepto', 'Concepto', PAGO), v('plan', 'Plan', PAGO), v('modalidad', 'Modalidad', PAGO), v('cuenta', 'Cuenta', PAGO), v('lugar', 'Lugar o donante', PAGO),
  ], { medida: { campo: 'monto', etiqueta: 'Monto (Bs)' }, medidaPorDefecto: true, columnasExtra: [{ campo: 'monto', etiqueta: 'Monto (Bs)' }] }),
  reporte('tickets', 'Tickets de soporte', 'confirmation_number', 'tickets', 'Fecha del ticket', [
    v('tema', 'Tema', TICKET), v('estado', 'Estado', TICKET), v('origen', 'Origen', TICKET), v('asignado', 'Atendido por', TICKET, { sinDato: 'Sin asignar' }),
    v('tiempo', 'Tiempo hasta resolverlo', TICKET), v('calificacion', 'Calificación', TICKET, { sinDato: 'Sin calificar' }), v('cierre', 'Cierre', TICKET, { sinDato: 'Abierto' }),
  ], { columnasExtra: [{ campo: 'asunto', etiqueta: 'Asunto' }] }),
  reporte('transcripciones', 'Transcripciones', 'history_edu', 'trabajos', 'Fecha de la solicitud', [
    v('libro', 'Libro', 'Trabajo'), v('estado', 'Estado', 'Trabajo'), v('lugar', 'Parroquia', LUGAR), v('departamento', 'Departamento', LUGAR),
  ], { medida: { campo: 'monto', etiqueta: 'Monto (Bs)' }, columnasExtra: [{ campo: 'registros', etiqueta: 'Registros' }, { campo: 'monto', etiqueta: 'Monto (Bs)' }] }),

  // ---------------------------------------------------------------- parroquia
  reporte('sacramentos', 'Sacramentos', 'water_drop', 'sacramentos', 'Fecha de celebración (o programada)', [
    v('sacramento', 'Sacramento', SAC), v('estado', 'Estado', SAC), v('celebrante', 'Celebrante', SAC), v('templo', 'Templo', SAC, { sinDato: 'Sin templo' }),
    v('emergencia', 'De emergencia', SAC), v('fuera_templo', 'Fuera del templo', SAC), v('importado', 'Partida antigua importada', SAC),
    v('sexo', 'Sexo', PERSONA), v('rango_edad', 'Rango de edad', PERSONA),
  ]),
  reporte('misas', 'Misas', 'church', 'misas', 'Fecha de la misa', [
    v('tipo_misa', 'Tipo de misa', MISA), v('estado', 'Estado', MISA), v('templo', 'Templo', MISA), v('celebrante', 'Celebrante', MISA, { sinDato: 'Sin asignar' }),
    v('hora', 'Hora', MISA), v('con_intenciones', 'Con intenciones', MISA),
  ], { medida: { campo: 'colecta', etiqueta: 'Colecta (Bs)' }, columnasExtra: [{ campo: 'colecta', etiqueta: 'Colecta (Bs)' }] }),
  reporte('intenciones', 'Intenciones de misa', 'volunteer_activism', 'intenciones', 'Fecha de la misa', [
    v('tipo_intencion', 'Tipo de intención', 'Intención'), v('estado', 'Estado', 'Intención'), v('pagada', 'Ofrenda pagada', 'Intención'),
    v('tipo_misa', 'Tipo de misa', MISA), v('templo', 'Templo', MISA),
  ], { medida: { campo: 'ofrenda', etiqueta: 'Ofrenda (Bs)' }, columnasExtra: [{ campo: 'ofrenda', etiqueta: 'Ofrenda (Bs)' }] }),
  reporte('catequesis', 'Catequesis', 'school', 'inscripciones', 'Inicio del curso', [
    v('curso', 'Curso', CAT), v('tipo_curso', 'Tipo de curso', CAT), v('grupo', 'Grupo', CAT, { sinDato: 'Sin grupo' }), v('estado', 'Estado', CAT), v('excepcion', 'Inscrito por excepción', CAT),
    v('sexo', 'Sexo', PERSONA), v('rango_edad', 'Rango de edad', PERSONA),
  ]),
  reporte('cobros', 'Cobros', 'point_of_sale', 'cobros', 'Fecha del cobro', [
    v('servicio', 'Servicio', COBRO), v('concepto', 'Concepto', COBRO), v('medio', 'Medio de pago', COBRO), v('estado', 'Estado', COBRO), v('cajero', 'Cobrado por', COBRO),
  ], { medida: { campo: 'monto', etiqueta: 'Monto (Bs)' }, medidaPorDefecto: true, columnasExtra: [{ campo: 'monto', etiqueta: 'Monto (Bs)' }] }),
  reporte('contabilidad', 'Ingresos y gastos', 'account_balance_wallet', 'movimientos', 'Fecha del movimiento', [
    v('tipo', 'Tipo', MOV), v('categoria', 'Categoría', MOV, { sinDato: 'Sin categoría' }), v('cuenta', 'Cuenta', MOV), v('centro', 'Centro de costo', MOV, { sinDato: 'Sin centro' }),
    v('medio', 'Medio de pago', MOV), v('origen', 'Origen', MOV),
  ], { medida: { campo: 'monto', etiqueta: 'Monto (Bs)' }, medidaPorDefecto: true, columnasExtra: [{ campo: 'monto', etiqueta: 'Monto (Bs)' }] }),
  reporte('feligreses', 'Feligreses', 'groups', 'personas', 'Fecha de registro', [
    v('sexo', 'Sexo', PERSONA), v('rango_edad', 'Rango de edad', PERSONA), v('estado_civil', 'Estado civil', PERSONA), v('fallecido', 'Fallecido', PERSONA),
    v('con_celular', 'Con celular', PERSONA), v('residencia', 'Departamento de residencia', PERSONA),
  ]),
];
