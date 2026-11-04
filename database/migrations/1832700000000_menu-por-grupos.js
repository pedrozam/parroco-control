// Menú agrupado para la barra superior y la pantalla completa.
//
// Los grupos son filas de wf_menus sin ruta: el orden y los nombres se cambian aquí, no en el código.
export const shorthands = undefined;

const GRUPOS = [
  // nro, módulo, nombre, ícono, orden, hijos [nro, orden]
  [30, 'SACRAMENTOS', 'Sacramentos', 'church', 10, [[31, 1], [32, 2], [34, 3], [35, 4], [36, 5], [37, 6], [38, 7], [39, 8]]],
  [44, 'MISAS', 'Misas', 'event', 20, [[40, 1], [41, 2], [42, 3], [33, 4], [43, 5]]],
];

export const up = (pgm) => {
  for (const [nro, modulo, nombre, icono, orden, hijos] of GRUPOS) {
    pgm.sql(`INSERT INTO workflow.wf_menus (nro_menu, modulo, nombre, icono, orden) VALUES (${nro}, '${modulo}', '${nombre}', '${icono}', ${orden});`);
    for (const [hijo, o] of hijos) pgm.sql(`UPDATE workflow.wf_menus SET nro_menu_padre = ${nro}, orden = ${o} WHERE nro_menu = ${hijo};`);
  }
  pgm.sql(`
    UPDATE workflow.wf_menus SET nombre = 'Partidas y solicitudes' WHERE nro_menu = 31;
    UPDATE workflow.wf_menus SET nombre = 'Misas programadas' WHERE nro_menu = 40;
    UPDATE workflow.wf_menus SET nombre = 'Clero' WHERE nro_menu = 33;
    UPDATE workflow.wf_menus SET orden = 30 WHERE nro_menu = 10;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    UPDATE workflow.wf_menus SET nro_menu_padre = NULL WHERE nro_menu_padre IN (30, 44);
    UPDATE workflow.wf_menus SET orden = v.o FROM (VALUES (31, 10), (32, 11), (34, 11), (35, 12), (33, 12), (36, 13), (37, 14), (38, 15), (39, 16), (40, 20), (41, 21), (42, 22), (43, 23), (10, 20)) v(n, o) WHERE nro_menu = v.n;
    UPDATE workflow.wf_menus SET nombre = 'Sacramentos' WHERE nro_menu = 31;
    UPDATE workflow.wf_menus SET nombre = 'Misas' WHERE nro_menu = 40;
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (30, 44);
  `);
};
