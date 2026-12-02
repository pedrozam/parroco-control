// Buscador del menú (2026-12-02): cada opción lleva en su descripción las palabras con que la gente busca lo que quiere
// hacer («bautizo», «cobrar», «difunto»...). Sólo se completan las que estaban vacías, y al revertir se vacían.
export const shorthands = undefined;

const q = (t) => `'${String(t).replace(/'/g, "''")}'`;

const PALABRAS = {
  11: 'usuarios accesos perfiles permisos secretaria vicario dar acceso',
  13: 'clave cifrado seguridad rotar',
  108: 'auditoria historial cambios quien hizo',
  20: 'feligreses personas fieles registrar persona buscar ficha',
  217: 'duplicados repetidos fusionar unir personas',
  31: 'partidas solicitudes sacramentos bautizo bautismo matrimonio boda confirmacion primera comunion uncion registrar partida libro',
  32: 'libros folios numeracion partidas',
  34: 'certificados constancia bautismo matrimonio emitir imprimir',
  35: 'plantillas certificado formato diseño',
  38: 'importar exportar excel libros',
  39: 'transcribir partidas antiguas digitalizar',
  16: 'transcripcion libros antiguos servicio digitalizar solicitar',
  40: 'misas programadas intenciones difunto alma salud colecta celebrante anotar intencion',
  41: 'horarios misa semana domingo programar',
  45: 'calendario agenda eventos google celular',
  17: 'templos capillas lugares iglesia',
  33: 'clero sacerdotes padres vicario diacono ministros estipendio',
  42: 'mi agenda celebraciones google calendar',
  43: 'colaboraciones sacerdote externo invitar directorio',
  47: 'cobros cobrar recibo pagar ofrenda arancel otro servicio salon',
  57: 'caja arqueo efectivo cierre de caja contar',
  52: 'cajitas diezmo alcancia',
  48: 'ajustes correcciones cobro corregir exonerar descuento',
  49: 'talonarios recibos numeracion',
  51: 'movimientos ingresos gastos egresos comprobante',
  53: 'cuentas banco qr saldo',
  58: 'conciliacion banco extracto',
  55: 'cierre de mes reabrir',
  59: 'reportes excel pdf balance',
  54: 'categorias centros de costo',
  56: 'permisos contabilidad contador',
  60: 'reiniciar contabilidad respaldo',
  62: 'reportes arquidiocesis informe',
  63: 'colectas especiales arquidiocesis',
  64: 'estipendio mensual arquidiocesis',
  36: 'catequesis cursos grupos asistencia inscribir primera comunion confirmacion',
  37: 'comunion domicilio enfermos visitas ministro',
  77: 'grupos parroquiales coro lectores monitores jovenes',
  79: 'campañas kermesse rifa obras entradas recaudar',
  80: 'bolsa profesionales oficios voluntarios ayuda',
  71: 'inmuebles terrenos casas edificios templos',
  72: 'activos fijos bienes muebles vehiculos inventario',
  73: 'mejoras mantenimiento arreglos reparaciones cotizaciones',
  74: 'personal empleados trabajadores contrato',
  75: 'planillas sueldos salarios pagos aguinaldo',
  76: 'turnos limpieza tareas',
  21: 'pagina web portal fotos galerias avisos pedidos en linea redes donaciones horario oficina',
  78: 'plan pastoral objetivos actividades',
  81: 'peregrinaciones viajes inscripciones',
  82: 'mi peregrinacion viaje pagos documentos',
  14: 'parametros configuracion ajustes',
  12: 'clasificadores catalogos listas',
  15: 'aranceles montos precios ofrendas conceptos propios cobrar servicios',
  18: 'suscripcion plan pagar parroquias templos usuarios modulos',
  19: 'entrega parroquia nuevo parroco traspaso',
  127: 'estadisticas graficos numeros reportes',
};

export const up = (pgm) => {
  Object.entries(PALABRAS).forEach(([nro, p]) => pgm.sql(`UPDATE workflow.wf_menus SET descripcion = ${q(p)} WHERE nro_menu = ${nro} AND descripcion IS NULL;`));
};

export const down = (pgm) => {
  Object.entries(PALABRAS).forEach(([nro, p]) => pgm.sql(`UPDATE workflow.wf_menus SET descripcion = NULL WHERE nro_menu = ${nro} AND descripcion = ${q(p)};`));
};
