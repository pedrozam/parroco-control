// Rendimiento del motor de flujo.
//
// f_obtener_siguiente_estado, f_acciones_disponibles y f_tiene_rol unen ocho tablas, y planificar esa
// consulta cuesta decenas de milisegundos. PostgreSQL guarda el plan, pero lo descarta si la función
// se llama con otro search_path, y cada procedimiento SECURITY DEFINER fija el suyo. Al importar un
// libro, una fila pasaba por tres procedimientos y se replanificaba tres veces (unos 100 ms por fila).
// Con un search_path propio, el plan se reutiliza.
export const shorthands = undefined;

const FUNCIONES = [
  'workflow.f_obtener_siguiente_estado(varchar, varchar, varchar)',
  'workflow.f_acciones_disponibles(varchar, varchar)',
  'workflow.f_tiene_rol(varchar)',
];

export const up = (pgm) => {
  for (const f of FUNCIONES) pgm.sql(`ALTER FUNCTION ${f} SET search_path = pg_catalog, workflow;`);
};

export const down = (pgm) => {
  for (const f of FUNCIONES) pgm.sql(`ALTER FUNCTION ${f} RESET search_path;`);
};
