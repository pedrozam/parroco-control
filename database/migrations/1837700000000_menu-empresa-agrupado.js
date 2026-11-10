// El menú Administración de la empresa creció a 25 opciones: se reparte en cinco grupos de la barra superior.
// Los grupos son filas de wf_menus sin ruta; f_menu_usuario los muestra cuando la persona ve alguna de sus opciones.
// El grupo 90 se conserva y pasa a llamarse Sistema.
export const shorthands = undefined;

const NUEVOS = [
  // nro, nombre, ícono, orden
  [121, 'Clientes', 'church', 81],
  [122, 'Cobros', 'payments', 82],
  [123, 'Atención', 'support_agent', 83],
  [124, 'Equipo', 'groups', 84],
];

// grupo, [menú, orden]
const HIJOS = [
  [121, [[91, 1], [104, 2], [92, 3], [102, 4]]],
  [122, [[99, 1], [100, 2], [101, 3], [97, 4], [94, 5]]],
  [123, [[117, 1], [118, 2], [105, 3], [111, 4]]],
  [124, [[106, 1], [98, 2], [95, 3]]],
  [90, [[93, 1], [112, 2], [103, 3], [110, 4], [107, 5], [109, 6], [120, 7]]],
];

// Orden que tenía cada opción dentro de Administración.
const ANTES = [[91, 1], [92, 2], [93, 3], [94, 4], [95, 95], [97, 5], [98, 6], [99, 2], [100, 3], [101, 4], [102, 6], [103, 7], [104, 6],
  [105, 6], [106, 1], [107, 8], [109, 9], [110, 7], [111, 2], [112, 8], [117, 7], [118, 8], [120, 9]];

const valores = (pares) => pares.map(([a, b]) => `(${a}, ${b})`).join(', ');

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES
      ${NUEVOS.map(([nro, nombre, icono, orden]) => `(${nro}, 'EMPRESA', NULL, '${nombre}', NULL, '${icono}', ${orden})`).join(',\n      ')};
    ${HIJOS.map(([grupo, hijos]) => `UPDATE workflow.wf_menus m SET nro_menu_padre = ${grupo}, orden = v.o FROM (VALUES ${valores(hijos)}) v(n, o) WHERE m.nro_menu = v.n;`).join('\n    ')}
    UPDATE workflow.wf_menus SET nombre = 'Sistema', icono = 'settings', orden = 85 WHERE nro_menu = 90;
    UPDATE workflow.wf_menus SET nombre = 'Líneas de soporte' WHERE nro_menu = 105;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    UPDATE workflow.wf_menus m SET nro_menu_padre = 90, orden = v.o FROM (VALUES ${valores(ANTES)}) v(n, o) WHERE m.nro_menu = v.n;
    UPDATE workflow.wf_menus SET nombre = 'Administración', icono = 'admin_panel_settings', orden = 90 WHERE nro_menu = 90;
    UPDATE workflow.wf_menus SET nombre = 'Soporte' WHERE nro_menu = 105;
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (${NUEVOS.map(([nro]) => nro).join(', ')});
  `);
};
