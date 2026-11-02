// Fase 1 (7/9): módulos, perfiles, roles, tablas de workflow, menús y accesos directos.
//
// Las rutas y los permisos viven aquí, no en el código. Cada módulo nuevo agrega los suyos con otra
// migración usando la misma forma.
export const shorthands = undefined;

const q = (v) => (v === null || v === undefined ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);
const b = (v) => (v ? 'true' : 'false');

const MODULOS = [
  ['GENERAL', 'General', 'Inicio y funciones comunes', 'home', 1],
  ['PARROQUIA', 'Mi parroquia', 'Configuración, usuarios y seguridad de la parroquia', 'church', 2],
  ['EMPRESA', 'Administración del sistema', 'Parroquias, suscripciones y clasificadores globales', 'admin_panel_settings', 90],
];

const PERFILES = [
  // perfil, descripción, ámbito, titular, asignable, mfa, orden
  ['PARROCO', 'Párroco', 'PARROQUIA', true, false, false, 1],
  ['ADMINISTRADOR', 'Administrador parroquial', 'PARROQUIA', false, true, false, 2],
  ['SECRETARIA', 'Secretaría', 'PARROQUIA', false, true, false, 3],
  ['SACRISTAN', 'Sacristán', 'PARROQUIA', false, true, false, 4],
  ['CONTADOR', 'Contador', 'PARROQUIA', false, true, false, 5],
  ['RESPONSABLE_GRUPO', 'Responsable de grupo', 'PARROQUIA', false, true, false, 6],
  ['COLABORADOR', 'Colaborador', 'PARROQUIA', false, true, false, 7],
  ['SUPERADMIN', 'Superadministrador', 'EMPRESA', false, false, true, 20],
  ['SOPORTE', 'Soporte', 'EMPRESA', false, true, true, 21],
];

const ROLES = [
  ['INICIO', 'GENERAL', 'Acceso a la página de inicio'],
  ['PARROQUIA_ADMIN', 'PARROQUIA', 'Administra datos, usuarios y clasificadores de la parroquia'],
  ['PARROQUIA_SEGURIDAD', 'PARROQUIA', 'Gestiona la clave de cifrado de la parroquia'],
  ['EMPRESA_ADMIN', 'EMPRESA', 'Administra parroquias y clasificadores globales'],
];

const PERFILES_ROLES = {
  PARROCO: ['INICIO', 'PARROQUIA_ADMIN', 'PARROQUIA_SEGURIDAD'],
  ADMINISTRADOR: ['INICIO', 'PARROQUIA_ADMIN'],
  SECRETARIA: ['INICIO'],
  SACRISTAN: ['INICIO'],
  CONTADOR: ['INICIO'],
  RESPONSABLE_GRUPO: ['INICIO'],
  COLABORADOR: ['INICIO'],
  SUPERADMIN: ['INICIO', 'EMPRESA_ADMIN'],
  SOPORTE: ['INICIO'],
};

// tabla: [módulo, esquema, nombre, descripción, estados [estado, descripción, tono], transacciones
//   [transacción, descripción, ícono, roles, transiciones [[inicial, final]], { visible, solo_titular, requiere_codigo }]]
const ESTADOS_ACTIVO = [
  ['INICIAL', 'Inicio del registro', 'neutro'],
  ['ACTIVO', 'Activo', 'exito'],
  ['INACTIVO', 'Inactivo', 'neutro'],
];

const TABLAS = {
  PARROQUIAS: ['EMPRESA', 'parroquia', 'parroquias', 'Parroquias', [
    ['INICIAL', 'Inicio del registro', 'neutro'],
    ['ACTIVA', 'Activa', 'exito'],
    ['SUSPENDIDA', 'Suspendida', 'alerta'],
  ], [
    ['CREAR_PARROQUIA', 'Nueva parroquia', 'add_circle', ['EMPRESA_ADMIN'], [['INICIAL', 'ACTIVA']]],
    ['EDITAR_PARROQUIA', 'Editar datos', 'edit', ['EMPRESA_ADMIN', 'PARROQUIA_ADMIN'], [['ACTIVA', 'ACTIVA']]],
    ['SUSPENDER_PARROQUIA', 'Suspender', 'block', ['EMPRESA_ADMIN'], [['ACTIVA', 'SUSPENDIDA']]],
    ['REACTIVAR_PARROQUIA', 'Reactivar', 'restart_alt', ['EMPRESA_ADMIN'], [['SUSPENDIDA', 'ACTIVA']]],
  ]],
  USUARIOS_PARROQUIA: ['PARROQUIA', 'workflow', 'wf_perfiles_usuario', 'Usuarios de la parroquia', ESTADOS_ACTIVO, [
    ['ASIGNAR_USUARIO', 'Agregar usuario', 'person_add', ['PARROQUIA_ADMIN'], [['INICIAL', 'ACTIVO']]],
    ['RETIRAR_USUARIO', 'Retirar acceso', 'person_remove', ['PARROQUIA_ADMIN'], [['ACTIVO', 'INACTIVO']]],
    ['REACTIVAR_USUARIO', 'Reactivar acceso', 'how_to_reg', ['PARROQUIA_ADMIN'], [['INACTIVO', 'ACTIVO']]],
  ]],
  CLASIFICADORES: ['PARROQUIA', 'parametricas', 'par_clasificador', 'Clasificadores', ESTADOS_ACTIVO, [
    ['CREAR_CLASIFICADOR', 'Agregar valor', 'add_circle', ['PARROQUIA_ADMIN', 'EMPRESA_ADMIN'], [['INICIAL', 'ACTIVO']]],
    ['EDITAR_CLASIFICADOR', 'Editar', 'edit', ['PARROQUIA_ADMIN', 'EMPRESA_ADMIN'], [['ACTIVO', 'ACTIVO']]],
    ['INHABILITAR_CLASIFICADOR', 'Inhabilitar', 'block', ['PARROQUIA_ADMIN', 'EMPRESA_ADMIN'], [['ACTIVO', 'INACTIVO']]],
    ['HABILITAR_CLASIFICADOR', 'Habilitar', 'check_circle', ['PARROQUIA_ADMIN', 'EMPRESA_ADMIN'], [['INACTIVO', 'ACTIVO']]],
  ]],
  ROTACIONES_CLAVE: ['PARROQUIA', 'parroquia', 'rotaciones_clave', 'Rotaciones de la clave de cifrado', [
    ['INICIAL', 'Sin rotación en curso', 'neutro'],
    ['PENDIENTE', 'En cola', 'info'],
    ['EN_PROCESO', 'Recifrando datos', 'info'],
    ['COMPLETADA', 'Completada', 'exito'],
    ['FALLIDA', 'Detenida', 'peligro'],
  ], [
    ['ROTAR_CLAVE', 'Rotar clave de cifrado', 'key', ['PARROQUIA_SEGURIDAD'], [['INICIAL', 'PENDIENTE']], { solo_titular: true, requiere_codigo: true }],
    ['REINTENTAR_ROTACION', 'Reintentar rotación', 'restart_alt', ['PARROQUIA_SEGURIDAD'], [['FALLIDA', 'PENDIENTE']], { solo_titular: true, requiere_codigo: true }],
  ]],
};

const MENUS = [
  // nro, módulo, padre, nombre, ruta, ícono, orden, roles
  [1, 'GENERAL', null, 'Inicio', '/inicio', 'home', 1, ['INICIO']],
  [10, 'PARROQUIA', null, 'Mi parroquia', null, 'church', 20, []],
  [11, 'PARROQUIA', 10, 'Usuarios', '/parroquia/usuarios', 'group', 1, ['PARROQUIA_ADMIN']],
  [12, 'PARROQUIA', 10, 'Clasificadores', '/parroquia/clasificadores', 'category', 2, ['PARROQUIA_ADMIN']],
  [13, 'PARROQUIA', 10, 'Clave de cifrado', '/parroquia/clave-cifrado', 'key', 3, ['PARROQUIA_SEGURIDAD']],
  [90, 'EMPRESA', null, 'Administración', null, 'admin_panel_settings', 90, []],
  [91, 'EMPRESA', 90, 'Parroquias', '/empresa/parroquias', 'church', 1, ['EMPRESA_ADMIN']],
];

const ACCESOS = [
  ['PARROQUIA', 'Usuarios', 'Agrega personal y define qué puede hacer', '/parroquia/usuarios', 'group', 'workflow.f_contar_usuarios_parroquia', 'activos', 1, ['PARROQUIA_ADMIN']],
  ['PARROQUIA', 'Clasificadores', 'Ajusta las listas propias de tu parroquia', '/parroquia/clasificadores', 'category', null, null, 2, ['PARROQUIA_ADMIN']],
  ['PARROQUIA', 'Clave de cifrado', 'Revisa o rota la clave de tus datos', '/parroquia/clave-cifrado', 'key', null, null, 3, ['PARROQUIA_SEGURIDAD']],
  ['EMPRESA', 'Parroquias', 'Registra y administra parroquias', '/empresa/parroquias', 'church', 'parroquia.f_contar_parroquias_activas', 'activas', 1, ['EMPRESA_ADMIN']],
];

export const up = (pgm) => {
  for (const [modulo, nombre, descripcion, icono, orden] of MODULOS) {
    pgm.sql(`INSERT INTO workflow.wf_modulos (modulo, nombre, descripcion, icono, orden) VALUES (${q(modulo)}, ${q(nombre)}, ${q(descripcion)}, ${q(icono)}, ${orden});`);
  }
  for (const [perfil, descripcion, ambito, titular, asignable, mfa, orden] of PERFILES) {
    pgm.sql(`INSERT INTO workflow.wf_perfiles (perfil, descripcion, ambito, es_titular, asignable, requiere_mfa, orden)
             VALUES (${q(perfil)}, ${q(descripcion)}, ${q(ambito)}, ${b(titular)}, ${b(asignable)}, ${b(mfa)}, ${orden});`);
  }
  for (const [rol, modulo, descripcion] of ROLES) {
    pgm.sql(`INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES (${q(rol)}, ${q(modulo)}, ${q(descripcion)});`);
  }
  for (const [perfil, roles] of Object.entries(PERFILES_ROLES)) {
    for (const rol of roles) pgm.sql(`INSERT INTO workflow.wf_perfiles_roles (perfil, rol) VALUES (${q(perfil)}, ${q(rol)});`);
  }

  for (const [tabla, [modulo, esquema, nombreTabla, descripcion, estados, transacciones]] of Object.entries(TABLAS)) {
    pgm.sql(`INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion)
             VALUES (${q(tabla)}, ${q(modulo)}, ${q(esquema)}, ${q(nombreTabla)}, ${q(descripcion)});`);
    estados.forEach(([estado, desc, tono], i) => {
      pgm.sql(`INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES (${q(tabla)}, ${q(estado)}, ${q(desc)}, ${q(tono)}, ${i});`);
    });
    transacciones.forEach(([tr, desc, icono, roles, transiciones, op = {}], i) => {
      pgm.sql(`INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden, solo_titular, requiere_codigo)
               VALUES (${q(tabla)}, ${q(tr)}, ${q(desc)}, ${q(icono)}, ${i}, ${b(op.solo_titular)}, ${b(op.requiere_codigo)});`);
      for (const [ini, fin] of transiciones) {
        pgm.sql(`INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES (${q(tabla)}, ${q(ini)}, ${q(tr)}, ${q(fin)});`);
      }
      for (const rol of roles) {
        pgm.sql(`INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES (${q(rol)}, ${q(tabla)}, ${q(tr)});`);
      }
    });
  }

  for (const [nro, modulo, padre, nombre, ruta, icono, orden, roles] of MENUS) {
    pgm.sql(`INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden)
             VALUES (${nro}, ${q(modulo)}, ${padre ?? 'NULL'}, ${q(nombre)}, ${q(ruta)}, ${q(icono)}, ${orden});`);
    for (const rol of roles) pgm.sql(`INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES (${q(rol)}, ${nro});`);
  }

  for (const [modulo, titulo, descripcion, ruta, icono, contador, etiqueta, orden, roles] of ACCESOS) {
    pgm.sql(`INSERT INTO workflow.wf_accesos_directos (modulo, titulo, descripcion, ruta, icono, funcion_contador, etiqueta_contador, orden)
             VALUES (${q(modulo)}, ${q(titulo)}, ${q(descripcion)}, ${q(ruta)}, ${q(icono)}, ${q(contador)}, ${q(etiqueta)}, ${orden});`);
    for (const rol of roles) {
      pgm.sql(`INSERT INTO workflow.wf_roles_accesos (rol, id_acceso) SELECT ${q(rol)}, id_acceso FROM workflow.wf_accesos_directos WHERE ruta = ${q(ruta)};`);
    }
  }

  pgm.sql(`INSERT INTO empresa.planes (codigo, nombre, descripcion) VALUES ('BASE', 'Plan base', 'Funcionalidades base del sistema');`);
};

export const down = (pgm) => {
  pgm.sql(`
    DELETE FROM empresa.planes WHERE codigo = 'BASE';
    TRUNCATE workflow.wf_roles_accesos, workflow.wf_accesos_directos, workflow.wf_roles_menu, workflow.wf_menus, workflow.wf_roles_transacciones,
      workflow.wf_transiciones, workflow.wf_transacciones, workflow.wf_estados, workflow.wf_tablas, workflow.wf_perfiles_roles CASCADE;
    DELETE FROM workflow.wf_roles;
    DELETE FROM workflow.wf_perfiles;
    DELETE FROM workflow.wf_modulos;
  `);
};
