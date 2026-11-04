// Fase 7 (parte 1): contabilidad de la parroquia.
//
// Cuentas (una caja por persona y las cuentas de banco) con saldo inicial; categorías con subcategorías;
// centros de costo; movimientos con comprobante; cajitas de diezmo por ubicación; cierre de mes.
//
// Cobros, colectas y pagos al clero entran solos: cada uno mantiene su movimiento, que no se edita a mano. El
// cobro y la colecta van a la caja de quien recibe el dinero. Se separa el medio de pago para el arqueo.
//
// Permisos: el párroco decide por parroquia qué perfiles usan el módulo. De entrada, párroco, secretaría y
// contador; vicario y diácono se pueden habilitar. Para eso wf_perfiles_roles admite un valor por defecto y
// wf_perfiles_roles_parroquia lo cambia en una parroquia; sirve para cualquier módulo futuro.
//
// Cierre: lo hacen contador o párroco, sólo de meses terminados y en orden. Reabre sólo el párroco, con código al
// correo, y sólo el último cerrado. En un mes cerrado no entra ni cambia nada.
import { up as funcionesUp } from './1830200000000_workflow-funciones.js';
import { up as parroquiasUp } from './1830400000000_parroquias-y-suscripciones.js';
import { up as cleroBaseUp } from './1831600000000_clero-y-parametros-parroquia.js';
import { up as misasUp } from './1832500000000_misas.js';
import { up as colaboradoresUp } from './1832600000000_clero-colaboradores.js';
import { up as correccionUp } from './1833200000000_correccion-de-cobros.js';

export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, contabilidad, cobros, misas, parroquia, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const q = (v) => `'${String(v).replace(/'/g, "''")}'`;

const capturar = (up) => {
  const sqls = [];
  up({ sql: (s) => sqls.push(s) });
  return sqls.join('\n');
};
const extraer = (texto, inicio, fin) => {
  const a = texto.indexOf(inicio);
  const b = texto.indexOf(fin, a);
  if (a < 0 || b < 0) throw new Error(`No se encontró ${inicio}`);
  return texto.slice(a, b + fin.length);
};
const cambiar = (texto, pares) => pares.reduce((t, [a, b]) => {
  if (!t.includes(a)) throw new Error(`No se encontró: ${a.slice(0, 90)}`);
  return t.split(a).join(b);
}, texto);
const reemplazable = (t) => t.replace(/^CREATE (PROCEDURE|FUNCTION)/, 'CREATE OR REPLACE $1');

const FIN_PROC = 'END $procedure$;';
const FUN = capturar(funcionesUp);
const PAR = capturar(parroquiasUp);
const CLE = capturar(cleroBaseUp);
const MIS = capturar(misasUp);
const COL = capturar(colaboradoresUp);
const COR = capturar(correccionUp);

const siguienteAntes = reemplazable(extraer(FUN, 'CREATE FUNCTION workflow.f_obtener_siguiente_estado(', '$$;'));
const rolAntes = reemplazable(extraer(CLE, 'CREATE FUNCTION workflow.f_tiene_rol(', '$$;'));
const menuAntes = reemplazable(extraer(PAR, 'CREATE FUNCTION workflow.f_menu_usuario(', '$$;'));
const accesosAntes = reemplazable(extraer(PAR, 'CREATE FUNCTION workflow.f_accesos_usuario(', 'END $$;'));
const misaAntes = reemplazable(extraer(MIS, 'CREATE PROCEDURE misas.p_gestion_misa(', FIN_PROC));
const pagoAntes = reemplazable(extraer(COL, 'CREATE PROCEDURE parroquia.p_gestion_pago_clero(', FIN_PROC));
const cobroAntes = extraer(COR, 'CREATE OR REPLACE PROCEDURE cobros.p_gestion_cobro(', FIN_PROC);

// Un rol se puede apagar o encender para un perfil dentro de una parroquia.
const HABILITADO = `AND COALESCE((SELECT o.habilitado FROM workflow.wf_perfiles_roles_parroquia o
                                         WHERE o.id_parroquia = workflow.f_ctx_parroquia() AND o.perfil = pr.perfil AND o.rol = pr.rol), pr.habilitado)`;
const conHabilitado = (texto, join) => cambiar(texto, [[join, `${join} ${HABILITADO}`]]);
const JOIN_ROLES = `JOIN workflow.wf_perfiles_roles pr ON pr.perfil = p.perfil AND pr.estado_wf = 'ACTIVO'`;
const siguienteNuevo = conHabilitado(siguienteAntes, JOIN_ROLES);
const menuNuevo = conHabilitado(menuAntes, JOIN_ROLES);
const accesosNuevo = conHabilitado(accesosAntes, JOIN_ROLES);
const JOIN_ROL = rolAntes.match(/JOIN workflow\.wf_perfiles_roles pr ON [^\n]*/)[0];
const rolNuevo = conHabilitado(rolAntes, JOIN_ROL);

const CERRADO = (fecha, mensaje) => `IF contabilidad.f_cerrado(v_p, ${fecha}) THEN notificacion := ${q(mensaje)}; RETURN; END IF;`;

const cobroNuevo = cambiar(cobroAntes, [
  [`        v_origen := c.origen; v_id := c.id_origen; v_monto := c.monto;`, `        ${CERRADO(`(c.fecha AT TIME ZONE 'America/La_Paz')::date`, 'El mes de este cobro está cerrado: el párroco debe reabrirlo')}

        v_origen := c.origen; v_id := c.id_origen; v_monto := c.monto;`],
  [`        IF v_origen <> c.origen OR v_id <> c.id_origen THEN PERFORM cobros.f_sincronizar(v_origen, v_id); END IF;`, `        IF v_origen <> c.origen OR v_id <> c.id_origen THEN PERFORM cobros.f_sincronizar(v_origen, v_id); END IF;
        PERFORM contabilidad.f_mov_cobro(c.id_cobro);`],
  [`      RETURNING id_cobro INTO datoadicional;
      PERFORM cobros.f_sincronizar(v_origen, v_id);`, `      RETURNING id_cobro INTO datoadicional;
      PERFORM cobros.f_sincronizar(v_origen, v_id);
      PERFORM contabilidad.f_mov_cobro(datoadicional);`],
]);

const misaNueva = cambiar(misaAntes, [
  [`IF NULLIF(j ->> 'colecta', '') IS NULL OR (j ->> 'colecta')::numeric < 0 THEN notificacion := 'Indique el monto de la colecta'; RETURN; END IF;`,
    `IF NULLIF(j ->> 'colecta', '') IS NULL OR (j ->> 'colecta')::numeric < 0 THEN notificacion := 'Indique el monto de la colecta'; RETURN; END IF;
        IF contabilidad.f_auto_cerrado(m.id_parroquia, 'COLECTA', m.id_misa) THEN notificacion := 'El mes de esta colecta está cerrado: el párroco debe reabrirlo'; RETURN; END IF;`],
  [`        datoadicional := m.id_misa; correcto := true; codigoresultado := 200; notificacion := 'Colecta registrada'; RETURN;`,
    `        PERFORM contabilidad.f_mov_colecta(m.id_misa, round((j ->> 'colecta')::numeric, 2));
        datoadicional := m.id_misa; correcto := true; codigoresultado := 200; notificacion := 'Colecta registrada'; RETURN;`],
]);

const pagoNuevo = cambiar(pagoAntes, [
  [`      x jsonb;
    BEGIN`, `      x jsonb;
      v_cuenta integer := NULLIF(j ->> 'id_cuenta', '')::integer;
    BEGIN`],
  [`IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
        UPDATE parroquia.pagos_clero`, `IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
        IF contabilidad.f_auto_cerrado(v_p, 'PAGO_CLERO', p.id_pago) THEN notificacion := 'El mes de este pago está cerrado: reábralo primero'; RETURN; END IF;
        PERFORM contabilidad.f_mov_anular('PAGO_CLERO', p.id_pago, btrim(j ->> 'motivo'));
        UPDATE parroquia.pagos_clero`],
  [`      IF jsonb_array_length(COALESCE(j -> 'lineas', '[]'::jsonb)) = 0 THEN`, `      ${CERRADO('v_fecha', 'Ese mes está cerrado: elija otra fecha o reábralo')}
      IF v_cuenta IS NOT NULL AND NOT EXISTS (SELECT 1 FROM contabilidad.cuentas WHERE id_cuenta = v_cuenta AND id_parroquia = v_p AND estado = 'ACTIVA') THEN
        notificacion := 'Elija desde qué cuenta se paga'; RETURN;
      END IF;
      IF jsonb_array_length(COALESCE(j -> 'lineas', '[]'::jsonb)) = 0 THEN`],
  [`      correcto := true; codigoresultado := 200; datoadicional := p.id_pago;
      notificacion := format('Pago registrado`, `      PERFORM contabilidad.f_mov_pago(p.id_pago, v_cuenta);
      correcto := true; codigoresultado := 200; datoadicional := p.id_pago;
      notificacion := format('Pago registrado`],
]);

const CATEGORIAS = [
  ['INGRESO', 'DIEZMOS', 'Diezmos'], ['INGRESO', 'DONATIVOS', 'Donativos'], ['INGRESO', 'ESTIPENDIOS', 'Estipendios de sacramentos'],
  ['INGRESO', 'INTENCIONES', 'Intenciones de misa'], ['INGRESO', 'CERTIFICADOS', 'Certificados'], ['INGRESO', 'COLECTAS', 'Colectas'],
  ['INGRESO', 'ACTIVIDADES', 'Actividades'], ['INGRESO', 'OTROS_INGRESOS', 'Otros ingresos'],
  ['GASTO', 'SERVICIOS', 'Servicios'], ['GASTO', 'MANTENIMIENTO', 'Mantenimiento'], ['GASTO', 'SALARIOS', 'Salarios'], ['GASTO', 'INSUMOS', 'Insumos'],
  ['GASTO', 'PAGOS_CLERO', 'Pagos al clero'], ['GASTO', 'OTROS_GASTOS', 'Otros gastos'],
];
const CLASIFICADORES = {
  TIPO_CUENTA: ['Tipos de cuenta', [['CAJA', 'Caja'], ['BANCO', 'Cuenta de banco']]],
  TIPO_CENTRO_COSTO: ['Tipos de centro de costo', [['ACTIVIDAD', 'Actividad'], ['INMUEBLE', 'Inmueble'], ['CAMPANA', 'Campaña']]],
};
const TABLAS = {
  CUENTAS_CONTABLES: ['cuentas', 'Cuentas', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVA', 'Activa', 'exito'], ['INACTIVA', 'Inactiva', 'neutro']], [
    ['CREAR_CUENTA', 'Nueva cuenta', 'add', [['INICIAL', 'ACTIVA']], 'CONTABILIDAD_ADMIN'],
    ['EDITAR_CUENTA', 'Editar', 'edit', [['ACTIVA', 'ACTIVA']], 'CONTABILIDAD_ADMIN'],
    ['INHABILITAR_CUENTA', 'Inhabilitar', 'block', [['ACTIVA', 'INACTIVA']], 'CONTABILIDAD_ADMIN'],
    ['HABILITAR_CUENTA', 'Habilitar', 'check_circle', [['INACTIVA', 'ACTIVA']], 'CONTABILIDAD_ADMIN'],
  ]],
  CATEGORIAS_CONTABLES: ['categorias', 'Categorías contables', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVA', 'Activa', 'exito'], ['INACTIVA', 'Inactiva', 'neutro']], [
    ['CREAR_CATEGORIA', 'Nueva categoría', 'add', [['INICIAL', 'ACTIVA']], 'CONTABILIDAD_ADMIN'],
    ['EDITAR_CATEGORIA', 'Editar', 'edit', [['ACTIVA', 'ACTIVA']], 'CONTABILIDAD_ADMIN'],
    ['INHABILITAR_CATEGORIA', 'Inhabilitar', 'block', [['ACTIVA', 'INACTIVA']], 'CONTABILIDAD_ADMIN'],
    ['HABILITAR_CATEGORIA', 'Habilitar', 'check_circle', [['INACTIVA', 'ACTIVA']], 'CONTABILIDAD_ADMIN'],
  ]],
  CENTROS_COSTO: ['centros_costo', 'Centros de costo', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVO', 'Activo', 'exito'], ['INACTIVO', 'Inactivo', 'neutro']], [
    ['CREAR_CENTRO', 'Nuevo centro', 'add', [['INICIAL', 'ACTIVO']], 'CONTABILIDAD_ADMIN'],
    ['EDITAR_CENTRO', 'Editar', 'edit', [['ACTIVO', 'ACTIVO']], 'CONTABILIDAD_ADMIN'],
    ['INHABILITAR_CENTRO', 'Inhabilitar', 'block', [['ACTIVO', 'INACTIVO']], 'CONTABILIDAD_ADMIN'],
    ['HABILITAR_CENTRO', 'Habilitar', 'check_circle', [['INACTIVO', 'ACTIVO']], 'CONTABILIDAD_ADMIN'],
  ]],
  CAJITAS: ['cajitas', 'Cajitas de diezmo', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVA', 'Activa', 'exito'], ['INACTIVA', 'Inactiva', 'neutro']], [
    ['CREAR_CAJITA', 'Nueva cajita', 'add', [['INICIAL', 'ACTIVA']], 'CONTABILIDAD_ADMIN'],
    ['EDITAR_CAJITA', 'Editar', 'edit', [['ACTIVA', 'ACTIVA']], 'CONTABILIDAD_ADMIN'],
    ['INHABILITAR_CAJITA', 'Inhabilitar', 'block', [['ACTIVA', 'INACTIVA']], 'CONTABILIDAD_ADMIN'],
    ['HABILITAR_CAJITA', 'Habilitar', 'check_circle', [['INACTIVA', 'ACTIVA']], 'CONTABILIDAD_ADMIN'],
  ]],
  MOVIMIENTOS: ['movimientos', 'Movimientos contables', [['INICIAL', 'Inicio del registro', 'neutro'], ['REGISTRADO', 'Registrado', 'exito'], ['ANULADO', 'Anulado', 'peligro']], [
    ['REGISTRAR_MOVIMIENTO', 'Registrar', 'add', [['INICIAL', 'REGISTRADO']], 'CONTABILIDAD_USO'],
    ['ANULAR_MOVIMIENTO', 'Anular', 'block', [['REGISTRADO', 'ANULADO']], 'CONTABILIDAD_USO'],
  ]],
  PERIODOS_CONTABLES: ['periodos', 'Cierres de mes', [['INICIAL', 'Abierto', 'neutro'], ['CERRADO', 'Cerrado', 'exito'], ['REABIERTO', 'Reabierto', 'alerta']], [
    ['CERRAR_PERIODO', 'Cerrar mes', 'lock', [['INICIAL', 'CERRADO'], ['REABIERTO', 'CERRADO']], 'CONTABILIDAD_ADMIN'],
    ['REABRIR_PERIODO', 'Reabrir', 'lock_open', [['CERRADO', 'REABIERTO']], 'CONTABILIDAD_TITULAR', true, true],
  ]],
  PERMISOS_CONTABILIDAD: ['perfiles_roles_parroquia', 'Permisos de contabilidad', [['ACTIVO', 'Vigente', 'exito']], [
    ['EDITAR_PERMISO_CONTABILIDAD', 'Cambiar permisos', 'admin_panel_settings', [['ACTIVO', 'ACTIVO']], 'CONTABILIDAD_TITULAR', true],
  ]],
};
const AUD = `id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    CREATE SCHEMA contabilidad;
    GRANT USAGE ON SCHEMA contabilidad TO pc_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA contabilidad GRANT EXECUTE ON FUNCTIONS TO pc_app;

    ALTER TABLE workflow.wf_perfiles_roles ADD COLUMN habilitado boolean NOT NULL DEFAULT true;
    CREATE TABLE workflow.wf_perfiles_roles_parroquia (
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      perfil varchar(50) NOT NULL,
      rol varchar(50) NOT NULL,
      habilitado boolean NOT NULL,
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (id_parroquia, perfil, rol),
      FOREIGN KEY (perfil, rol) REFERENCES workflow.wf_perfiles_roles (perfil, rol)
    );
    GRANT SELECT ON workflow.wf_perfiles_roles_parroquia TO pc_app;
    ALTER TABLE workflow.wf_perfiles_roles_parroquia ENABLE ROW LEVEL SECURITY;
    CREATE POLICY p_lectura ON workflow.wf_perfiles_roles_parroquia FOR SELECT USING (id_parroquia = workflow.f_ctx_parroquia());
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON workflow.wf_perfiles_roles_parroquia FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('rol');

    ${siguienteNuevo}
    ${rolNuevo}
    ${menuNuevo}
    ${accesosNuevo}

    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, tipo, ambito) VALUES
      ('CONTABILIDAD_SALDO_MESES_ATRAS', '24', 'Meses hacia atrás que se admiten en la fecha del saldo inicial de una cuenta', 'ENTERO', 'SISTEMA');

    INSERT INTO workflow.wf_modulos (modulo, nombre, descripcion, icono, orden) VALUES ('CONTABILIDAD', 'Contabilidad', 'Cuentas, ingresos, gastos y cierres', 'account_balance', 6)
    ON CONFLICT (modulo) DO NOTHING;
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES
      ('CONTABILIDAD_USO', 'CONTABILIDAD', 'Registra movimientos de su caja'),
      ('CONTABILIDAD_ADMIN', 'CONTABILIDAD', 'Administra cuentas y catálogos, ve todo y cierra meses'),
      ('CONTABILIDAD_TITULAR', 'CONTABILIDAD', 'Define los permisos de contabilidad y reabre meses');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado) VALUES
      ('PARROCO', 'CONTABILIDAD_USO', true), ('PARROCO', 'CONTABILIDAD_ADMIN', true), ('PARROCO', 'CONTABILIDAD_TITULAR', true),
      ('SECRETARIA', 'CONTABILIDAD_USO', true), ('CONTADOR', 'CONTABILIDAD_USO', true), ('CONTADOR', 'CONTABILIDAD_ADMIN', true),
      ('VICARIO', 'CONTABILIDAD_USO', false), ('DIACONO', 'CONTABILIDAD_USO', false);

    CREATE TABLE contabilidad.categorias (
      id_categoria integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer REFERENCES parroquia.parroquias (id_parroquia),
      id_padre integer REFERENCES contabilidad.categorias (id_categoria),
      tipo varchar(10) NOT NULL CHECK (tipo IN ('INGRESO', 'GASTO')),
      codigo varchar(30),
      nombre varchar(120) NOT NULL,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE UNIQUE INDEX ux_categoria_sistema ON contabilidad.categorias (codigo) WHERE id_parroquia IS NULL;
    CREATE INDEX ix_categorias_parroquia ON contabilidad.categorias (id_parroquia);

    CREATE TABLE contabilidad.centros_costo (
      id_centro integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      nombre varchar(120) NOT NULL,
      id_templo integer REFERENCES parroquia.templos (id_templo),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE INDEX ix_centros_parroquia ON contabilidad.centros_costo (id_parroquia);

    CREATE TABLE contabilidad.cuentas (
      id_cuenta integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      nombre varchar(120) NOT NULL,
      banco varchar(120),
      numero varchar(40),
      id_responsable integer REFERENCES workflow.wf_usuario (id_usuario),
      saldo_inicial numeric(14, 2) NOT NULL DEFAULT 0,
      fecha_saldo date NOT NULL CHECK (extract(day FROM fecha_saldo) = 1),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE UNIQUE INDEX ux_caja_por_persona ON contabilidad.cuentas (id_parroquia, id_responsable) WHERE id_responsable IS NOT NULL AND estado = 'ACTIVA';
    CREATE INDEX ix_cuentas_parroquia ON contabilidad.cuentas (id_parroquia);

    CREATE TABLE contabilidad.cajitas (
      id_cajita integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      nombre varchar(120) NOT NULL,
      id_templo integer REFERENCES parroquia.templos (id_templo),
      ubicacion varchar(200),
      id_categoria integer NOT NULL REFERENCES contabilidad.categorias (id_categoria),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE INDEX ix_cajitas_parroquia ON contabilidad.cajitas (id_parroquia);

    CREATE TABLE contabilidad.correlativos (
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      gestion integer NOT NULL,
      ultimo integer NOT NULL,
      PRIMARY KEY (id_parroquia, gestion)
    );

    CREATE TABLE contabilidad.movimientos (
      id_movimiento integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      numero varchar(30) NOT NULL,
      tipo varchar(15) NOT NULL CHECK (tipo IN ('INGRESO', 'GASTO', 'TRANSFERENCIA')),
      fecha date NOT NULL,
      id_cuenta integer NOT NULL REFERENCES contabilidad.cuentas (id_cuenta),
      id_cuenta_destino integer REFERENCES contabilidad.cuentas (id_cuenta),
      id_categoria integer REFERENCES contabilidad.categorias (id_categoria),
      id_centro integer REFERENCES contabilidad.centros_costo (id_centro),
      id_cajita integer REFERENCES contabilidad.cajitas (id_cajita),
      id_medio integer REFERENCES parametricas.par_clasificador (id_clasificador),
      monto numeric(14, 2) NOT NULL CHECK (monto > 0),
      descripcion varchar(300) NOT NULL,
      referencia varchar(80),
      adjunto varchar(80),
      adjunto_tipo varchar(40),
      origen varchar(12) NOT NULL DEFAULT 'MANUAL' CHECK (origen IN ('MANUAL', 'COBRO', 'COLECTA', 'PAGO_CLERO')),
      id_origen integer,
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      UNIQUE (id_parroquia, numero),
      CHECK ((tipo = 'TRANSFERENCIA') = (id_cuenta_destino IS NOT NULL)),
      CHECK ((tipo = 'TRANSFERENCIA') = (id_categoria IS NULL)),
      CHECK (id_cuenta <> id_cuenta_destino)
    );
    CREATE UNIQUE INDEX ux_movimiento_origen ON contabilidad.movimientos (origen, id_origen) WHERE origen <> 'MANUAL' AND estado = 'REGISTRADO';
    CREATE INDEX ix_movimientos_fecha ON contabilidad.movimientos (id_parroquia, fecha DESC);
    CREATE INDEX ix_movimientos_cuenta ON contabilidad.movimientos (id_cuenta, fecha);
    CREATE INDEX ix_movimientos_destino ON contabilidad.movimientos (id_cuenta_destino) WHERE id_cuenta_destino IS NOT NULL;

    CREATE TABLE contabilidad.periodos (
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      periodo date NOT NULL CHECK (extract(day FROM periodo) = 1),
      resumen jsonb,
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      id_cerrado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_cierre timestamptz,
      id_reabierto_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_reapertura timestamptz,
      PRIMARY KEY (id_parroquia, periodo)
    );

    REVOKE ALL ON ALL TABLES IN SCHEMA contabilidad FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON contabilidad.categorias FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_categoria');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON contabilidad.centros_costo FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_centro');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON contabilidad.cuentas FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_cuenta');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON contabilidad.cajitas FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_cajita');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON contabilidad.movimientos FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_movimiento');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON contabilidad.periodos FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('periodo');
  `);

  for (const [grupo, [nombre, valores]] of Object.entries(CLASIFICADORES)) {
    pgm.sql(`INSERT INTO parametricas.par_clasificador (codigo, nombre, transaccion) VALUES (${q(grupo)}, ${q(nombre)}, 'CREAR_CLASIFICADOR');`);
    valores.forEach(([c, n], i) => pgm.sql(`INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, transaccion)
      SELECT id_clasificador, ${q(c)}, ${q(n)}, ${i + 1}, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = ${q(grupo)} AND id_padre IS NULL;`));
  }
  CATEGORIAS.forEach(([t, c, n]) => pgm.sql(`INSERT INTO contabilidad.categorias (tipo, codigo, nombre, estado, transaccion) VALUES (${q(t)}, ${q(c)}, ${q(n)}, 'ACTIVA', 'CREAR_CATEGORIA');`));

  for (const [tabla, [nt, desc, estados, transacciones]] of Object.entries(TABLAS)) {
    const esquema = tabla === 'PERMISOS_CONTABILIDAD' ? 'workflow' : 'contabilidad';
    pgm.sql(`INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES (${q(tabla)}, 'CONTABILIDAD', ${q(esquema)}, ${q(nt)}, ${q(desc)});`);
    estados.forEach(([e, d, t], i) => pgm.sql(`INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES (${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i});`));
    transacciones.forEach(([tr, d, ic, trans, rol, titular = false, codigo = false], i) => {
      pgm.sql(`INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden, solo_titular, requiere_codigo) VALUES (${q(tabla)}, ${q(tr)}, ${q(d)}, ${q(ic)}, ${i + 1}, ${titular}, ${codigo});`);
      trans.forEach(([a, b]) => pgm.sql(`INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES (${q(tabla)}, ${q(a)}, ${q(tr)}, ${q(b)});`));
      pgm.sql(`INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES (${q(rol)}, ${q(tabla)}, ${q(tr)});`);
    });
  }

  pgm.sql(String.raw`
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nombre, icono, orden) VALUES (50, 'CONTABILIDAD', 'Contabilidad', 'account_balance', 26);
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES
      (51, 'CONTABILIDAD', 50, 'Movimientos', '/contabilidad', 'swap_vert', 1),
      (52, 'CONTABILIDAD', 50, 'Cajitas de diezmo', '/contabilidad/cajitas', 'savings', 2),
      (53, 'CONTABILIDAD', 50, 'Cuentas', '/contabilidad/cuentas', 'account_balance_wallet', 3),
      (54, 'CONTABILIDAD', 50, 'Categorías y centros de costo', '/contabilidad/catalogos', 'category', 4),
      (55, 'CONTABILIDAD', 50, 'Cierres de mes', '/contabilidad/cierres', 'lock', 5),
      (56, 'CONTABILIDAD', 50, 'Permisos', '/contabilidad/permisos', 'admin_panel_settings', 6);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES
      ('CONTABILIDAD_USO', 51), ('CONTABILIDAD_USO', 52), ('CONTABILIDAD_ADMIN', 53), ('CONTABILIDAD_ADMIN', 54), ('CONTABILIDAD_ADMIN', 55), ('CONTABILIDAD_TITULAR', 56);

    -- ---------------------------------------------------------------- utilidades
    CREATE FUNCTION contabilidad.f_hoy() RETURNS date
    LANGUAGE sql STABLE AS $$ SELECT (now() AT TIME ZONE 'America/La_Paz')::date $$;

    -- Los cierres van en orden: lo anterior al último mes cerrado también está cerrado.
    CREATE FUNCTION contabilidad.f_cerrado(p_parroquia integer, p_fecha date) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT EXISTS (SELECT 1 FROM contabilidad.periodos WHERE id_parroquia = p_parroquia AND periodo >= date_trunc('month', p_fecha)::date AND estado = 'CERRADO')
    $$;

    CREATE FUNCTION contabilidad.f_es_admin() RETURNS boolean
    LANGUAGE sql STABLE AS $$ SELECT workflow.f_tiene_rol('CONTABILIDAD_ADMIN') $$;

    -- Lo que entra menos lo que sale, desde el saldo inicial.
    CREATE FUNCTION contabilidad.f_saldo(p_cuenta integer, p_hasta date DEFAULT NULL) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.saldo_inicial + COALESCE((
        SELECT sum(CASE WHEN m.id_cuenta_destino = p_cuenta OR m.tipo = 'INGRESO' THEN m.monto ELSE -m.monto END)
          FROM contabilidad.movimientos m
         WHERE (m.id_cuenta = p_cuenta OR m.id_cuenta_destino = p_cuenta) AND m.estado = 'REGISTRADO' AND (p_hasta IS NULL OR m.fecha <= p_hasta)), 0)
        FROM contabilidad.cuentas c WHERE c.id_cuenta = p_cuenta
    $$;

    -- La caja de una persona; si no tiene, se crea al recibir su primer movimiento.
    CREATE FUNCTION contabilidad.f_caja_de(p_parroquia integer, p_usuario integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_id integer;
    BEGIN
      SELECT id_cuenta INTO v_id FROM contabilidad.cuentas WHERE id_parroquia = p_parroquia AND id_responsable = p_usuario AND estado = 'ACTIVA';
      IF v_id IS NOT NULL THEN RETURN v_id; END IF;
      INSERT INTO contabilidad.cuentas (id_parroquia, tipo, nombre, id_responsable, saldo_inicial, fecha_saldo, estado, transaccion, id_creado_por)
      SELECT p_parroquia, parametricas.f_clasificador_id('TIPO_CUENTA', 'CAJA'), left('Caja de ' || u.nombres || ' ' || u.apellidos, 120), p_usuario, 0,
             date_trunc('month', contabilidad.f_hoy())::date, 'ACTIVA', 'CREAR_CUENTA', workflow.f_ctx_usuario()
        FROM workflow.wf_usuario u WHERE u.id_usuario = p_usuario
      RETURNING id_cuenta INTO v_id;
      RETURN v_id;
    END $$;

    CREATE FUNCTION contabilidad.f_numero(p_parroquia integer, p_fecha date) RETURNS varchar
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_gestion integer := extract(year FROM p_fecha)::integer;
      v_ultimo integer;
    BEGIN
      INSERT INTO contabilidad.correlativos (id_parroquia, gestion, ultimo) VALUES (p_parroquia, v_gestion, 1)
      ON CONFLICT (id_parroquia, gestion) DO UPDATE SET ultimo = contabilidad.correlativos.ultimo + 1 RETURNING ultimo INTO v_ultimo;
      RETURN format('CMP-%s-%s', v_gestion, lpad(v_ultimo::text, 6, '0'));
    END $$;

    -- ---------------------------------------------------------------- movimientos automáticos
    CREATE FUNCTION contabilidad.f_auto_cerrado(p_parroquia integer, p_origen text, p_id integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT EXISTS (SELECT 1 FROM contabilidad.movimientos m WHERE m.origen = p_origen AND m.id_origen = p_id AND m.estado = 'REGISTRADO' AND contabilidad.f_cerrado(p_parroquia, m.fecha))
    $$;

    CREATE FUNCTION contabilidad.f_mov_anular(p_origen text, p_id integer, p_motivo text) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$
      UPDATE contabilidad.movimientos SET estado = 'ANULADO', transaccion = 'ANULAR_MOVIMIENTO', motivo = left(p_motivo, 300), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE origen = p_origen AND id_origen = p_id AND estado = 'REGISTRADO'
    $$;

    -- Crea o actualiza el movimiento del documento de origen. Al actualizar conserva cuenta y fecha.
    CREATE FUNCTION contabilidad.f_mov_auto(p_parroquia integer, p_origen text, p_id integer, p_tipo text, p_categoria text, p_cuenta integer, p_fecha date, p_monto numeric, p_medio integer, p_referencia text, p_descripcion text)
    RETURNS void LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_categoria integer := (SELECT id_categoria FROM contabilidad.categorias WHERE codigo = p_categoria AND id_parroquia IS NULL);
    BEGIN
      UPDATE contabilidad.movimientos SET monto = p_monto, id_categoria = v_categoria, id_medio = p_medio, referencia = left(p_referencia, 80), descripcion = left(p_descripcion, 300),
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE origen = p_origen AND id_origen = p_id AND estado = 'REGISTRADO';
      IF FOUND THEN RETURN; END IF;
      INSERT INTO contabilidad.movimientos (id_parroquia, numero, tipo, fecha, id_cuenta, id_categoria, id_medio, monto, descripcion, referencia, origen, id_origen, estado, transaccion, id_creado_por)
      VALUES (p_parroquia, contabilidad.f_numero(p_parroquia, p_fecha), p_tipo, p_fecha, p_cuenta, v_categoria, p_medio, p_monto, left(p_descripcion, 300), left(p_referencia, 80), p_origen, p_id, 'REGISTRADO', 'REGISTRAR_MOVIMIENTO', workflow.f_ctx_usuario());
    END $$;

    CREATE FUNCTION contabilidad.f_mov_cobro(p_cobro integer) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      c record;
    BEGIN
      SELECT x.*, r.numero FROM cobros.cobros x JOIN cobros.recibos r ON r.id_recibo = x.id_recibo INTO c WHERE x.id_cobro = p_cobro;
      PERFORM contabilidad.f_mov_auto(c.id_parroquia, 'COBRO', c.id_cobro, 'INGRESO',
        CASE c.origen WHEN 'SACRAMENTO' THEN 'ESTIPENDIOS' WHEN 'INTENCION' THEN 'INTENCIONES' ELSE 'CERTIFICADOS' END,
        contabilidad.f_caja_de(c.id_parroquia, c.id_cajero), (c.fecha AT TIME ZONE 'America/La_Paz')::date, c.monto, c.medio, c.numero,
        c.concepto || ' · recibo ' || c.numero);
    END $$;

    -- La colecta entra el día en que se registra, a la caja de quien la recibe. En 0, no hubo.
    CREATE FUNCTION contabilidad.f_mov_colecta(p_misa integer, p_monto numeric) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      m record;
    BEGIN
      IF p_monto = 0 THEN PERFORM contabilidad.f_mov_anular('COLECTA', p_misa, 'Colecta en cero'); RETURN; END IF;
      SELECT x.id_parroquia, x.fecha, x.hora INTO m FROM misas.misas x WHERE x.id_misa = p_misa;
      PERFORM contabilidad.f_mov_auto(m.id_parroquia, 'COLECTA', p_misa, 'INGRESO', 'COLECTAS',
        contabilidad.f_caja_de(m.id_parroquia, workflow.f_ctx_usuario()), contabilidad.f_hoy(), p_monto, parametricas.f_clasificador_id('MEDIO_PAGO', 'EFECTIVO'), NULL,
        format('Colecta de la misa del %s, %s', to_char(m.fecha, 'DD/MM/YYYY'), to_char(m.hora, 'HH24:MI')));
    END $$;

    CREATE FUNCTION contabilidad.f_mov_pago(p_pago integer, p_cuenta integer) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      p record;
    BEGIN
      SELECT x.id_parroquia, x.fecha_pago, x.total, x.periodo, c.nombres || ' ' || c.apellidos AS nombre INTO p
        FROM parroquia.pagos_clero x JOIN parroquia.clero c ON c.id_clero = x.id_clero WHERE x.id_pago = p_pago;
      PERFORM contabilidad.f_mov_auto(p.id_parroquia, 'PAGO_CLERO', p_pago, 'GASTO', 'PAGOS_CLERO',
        COALESCE(p_cuenta, contabilidad.f_caja_de(p.id_parroquia, workflow.f_ctx_usuario())), p.fecha_pago, p.total, parametricas.f_clasificador_id('MEDIO_PAGO', 'EFECTIVO'), NULL,
        format('Pago a %s, mes %s', p.nombre, to_char(p.periodo, 'MM/YYYY')));
    END $$;

    ${cobroNuevo}

    ${misaNueva}

    ${pagoNuevo}

    -- ---------------------------------------------------------------- consultas
    CREATE FUNCTION contabilidad.f_limites() RETURNS TABLE (hoy date, abierto_desde date, saldo_minimo date)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT contabilidad.f_hoy(),
             (SELECT (max(p.periodo) + interval '1 month')::date FROM contabilidad.periodos p WHERE p.id_parroquia = workflow.f_ctx_parroquia() AND p.estado = 'CERRADO'),
             (date_trunc('month', contabilidad.f_hoy()) - make_interval(months => (SELECT valor::integer FROM parametricas.par_configuracion WHERE clave = 'CONTABILIDAD_SALDO_MESES_ATRAS')))::date
    $$;

    -- La cuenta que este usuario puede mover: todas si administra; si no, sólo su caja.
    CREATE FUNCTION contabilidad.f_cuentas_visibles()
    RETURNS TABLE (id integer, nombre varchar, tipo_codigo varchar, tipo_nombre varchar, banco varchar, numero varchar, id_responsable integer, responsable text,
                   saldo_inicial numeric, fecha_saldo date, saldo numeric, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb, tipo integer)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.id_cuenta, c.nombre, t.codigo, t.nombre, c.banco, c.numero, c.id_responsable, u.nombres || ' ' || u.apellidos, c.saldo_inicial, c.fecha_saldo, contabilidad.f_saldo(c.id_cuenta),
             c.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CUENTAS_CONTABLES', c.estado) a), c.tipo
        FROM contabilidad.cuentas c
        JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
        JOIN workflow.wf_estados e ON e.tabla = 'CUENTAS_CONTABLES' AND e.estado = c.estado
        LEFT JOIN workflow.wf_usuario u ON u.id_usuario = c.id_responsable
       WHERE c.id_parroquia = workflow.f_ctx_parroquia()
         AND (workflow.f_tiene_rol('CONTABILIDAD_ADMIN') OR (workflow.f_tiene_rol('CONTABILIDAD_USO') AND c.id_responsable = workflow.f_ctx_usuario()))
       ORDER BY c.estado, t.orden, c.nombre
    $$;

    CREATE FUNCTION contabilidad.f_responsables()
    RETURNS TABLE (id integer, nombre text, descripcion text)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT u.id_usuario, u.nombres || ' ' || u.apellidos, string_agg(DISTINCT p.descripcion, ', ')
        FROM workflow.wf_perfiles_usuario pu
        JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil
        JOIN workflow.wf_usuario u ON u.id_usuario = pu.id_usuario AND u.estado_wf = 'ACTIVO'
       WHERE pu.id_parroquia = workflow.f_ctx_parroquia() AND pu.estado_wf = 'ACTIVO' AND workflow.f_tiene_rol('CONTABILIDAD_ADMIN')
       GROUP BY u.id_usuario, u.nombres, u.apellidos
       ORDER BY 2
    $$;

    CREATE FUNCTION contabilidad.f_categorias()
    RETURNS TABLE (id integer, id_padre integer, tipo varchar, nombre text, propia boolean, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.id_categoria, c.id_padre, c.tipo, COALESCE(p.nombre || ' › ', '') || c.nombre, c.id_parroquia IS NOT NULL, c.estado, e.descripcion, e.tono,
             CASE WHEN c.id_parroquia IS NOT NULL THEN (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CATEGORIAS_CONTABLES', c.estado) a) ELSE '[]'::jsonb END
        FROM contabilidad.categorias c
        LEFT JOIN contabilidad.categorias p ON p.id_categoria = c.id_padre
        JOIN workflow.wf_estados e ON e.tabla = 'CATEGORIAS_CONTABLES' AND e.estado = c.estado
       WHERE c.id_parroquia IS NULL OR c.id_parroquia = workflow.f_ctx_parroquia()
       ORDER BY c.tipo DESC, COALESCE(p.id_categoria, c.id_categoria), c.id_padre NULLS FIRST, c.nombre
    $$;

    CREATE FUNCTION contabilidad.f_centros()
    RETURNS TABLE (id integer, nombre varchar, tipo integer, tipo_nombre varchar, id_templo integer, templo varchar, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.id_centro, c.nombre, c.tipo, t.nombre, c.id_templo, x.nombre, c.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CENTROS_COSTO', c.estado) a)
        FROM contabilidad.centros_costo c
        JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
        LEFT JOIN parroquia.templos x ON x.id_templo = c.id_templo
        JOIN workflow.wf_estados e ON e.tabla = 'CENTROS_COSTO' AND e.estado = c.estado
       WHERE c.id_parroquia = workflow.f_ctx_parroquia()
       ORDER BY c.estado, c.nombre
    $$;

    CREATE FUNCTION contabilidad.f_cajitas()
    RETURNS TABLE (id integer, nombre varchar, id_templo integer, templo varchar, ubicacion varchar, id_categoria integer, categoria varchar, total_gestion numeric, ultima_apertura date,
                   estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.id_cajita, c.nombre, c.id_templo, x.nombre, c.ubicacion, c.id_categoria, k.nombre,
             COALESCE((SELECT sum(m.monto) FROM contabilidad.movimientos m WHERE m.id_cajita = c.id_cajita AND m.estado = 'REGISTRADO' AND extract(year FROM m.fecha) = extract(year FROM contabilidad.f_hoy())), 0),
             (SELECT max(m.fecha) FROM contabilidad.movimientos m WHERE m.id_cajita = c.id_cajita AND m.estado = 'REGISTRADO'),
             c.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CAJITAS', c.estado) a)
        FROM contabilidad.cajitas c
        JOIN contabilidad.categorias k ON k.id_categoria = c.id_categoria
        LEFT JOIN parroquia.templos x ON x.id_templo = c.id_templo
        JOIN workflow.wf_estados e ON e.tabla = 'CAJITAS' AND e.estado = c.estado
       WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('CONTABILIDAD_USO')
       ORDER BY c.estado, c.nombre
    $$;

    CREATE FUNCTION contabilidad.f_parametros() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('hoy', l.hoy, 'abierto_desde', l.abierto_desde, 'saldo_minimo', l.saldo_minimo,
        'es_admin', workflow.f_tiene_rol('CONTABILIDAD_ADMIN'), 'puede_registrar', workflow.f_obtener_siguiente_estado('INICIAL', 'REGISTRAR_MOVIMIENTO', 'MOVIMIENTOS') IS NOT NULL,
        'mi_caja', (SELECT c.id_cuenta FROM contabilidad.cuentas c WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND c.id_responsable = workflow.f_ctx_usuario() AND c.estado = 'ACTIVA'),
        'cuentas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', v.id, 'nombre', v.nombre, 'descripcion', v.tipo_nombre, 'tipo_codigo', v.tipo_codigo, 'fecha_saldo', v.fecha_saldo)), '[]'::jsonb) FROM contabilidad.f_cuentas_visibles() v WHERE v.estado = 'ACTIVA'),
        'destinos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cuenta, 'nombre', c.nombre) ORDER BY c.nombre), '[]'::jsonb) FROM contabilidad.cuentas c WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND c.estado = 'ACTIVA'),
        'categorias', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'tipo', c.tipo)), '[]'::jsonb) FROM contabilidad.f_categorias() c WHERE c.estado = 'ACTIVA'),
        'centros', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'descripcion', c.tipo_nombre)), '[]'::jsonb) FROM contabilidad.f_centros() c WHERE c.estado = 'ACTIVO'),
        'medios', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', m.id, 'nombre', m.nombre, 'requiere_referencia', (m.atributos ->> 'requiere_referencia')::boolean) ORDER BY m.orden), '[]'::jsonb) FROM parametricas.f_clasificador('MEDIO_PAGO') m))
        FROM contabilidad.f_limites() l
       WHERE workflow.f_tiene_rol('CONTABILIDAD_USO')
    $$;

    -- Del día, quien usa la caja anula lo suyo; de días pasados, sólo quien administra. Nunca en un mes cerrado.
    CREATE FUNCTION contabilidad.f_puede_tocar(p_id integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT NOT contabilidad.f_cerrado(m.id_parroquia, m.fecha)
             AND (workflow.f_tiene_rol('CONTABILIDAD_ADMIN') OR (workflow.f_tiene_rol('CONTABILIDAD_USO') AND c.id_responsable = workflow.f_ctx_usuario() AND m.fecha = contabilidad.f_hoy()))
        FROM contabilidad.movimientos m JOIN contabilidad.cuentas c ON c.id_cuenta = m.id_cuenta
       WHERE m.id_movimiento = p_id AND m.id_parroquia = workflow.f_ctx_parroquia()
    $$;

    CREATE FUNCTION contabilidad.f_listar_movimientos(p_desde date, p_hasta date, p_cuenta integer, p_tipo varchar, p_categoria integer, p_centro integer)
    RETURNS TABLE (id_movimiento integer, numero varchar, tipo varchar, fecha date, cuenta varchar, cuenta_destino varchar, categoria text, centro varchar, cajita varchar, medio varchar, monto numeric,
                   descripcion varchar, referencia varchar, tiene_adjunto boolean, origen varchar, motivo varchar, usuario text, estado varchar, estado_descripcion varchar, estado_tono varchar, puede_anular boolean, puede_adjuntar boolean)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT m.id_movimiento, m.numero, m.tipo, m.fecha, c.nombre, d.nombre, COALESCE(kp.nombre || ' › ', '') || k.nombre, x.nombre, j.nombre, mp.nombre, m.monto, m.descripcion, m.referencia,
             m.adjunto IS NOT NULL, m.origen, m.motivo, u.nombres || ' ' || u.apellidos, m.estado, e.descripcion, e.tono,
             m.estado = 'REGISTRADO' AND m.origen = 'MANUAL' AND contabilidad.f_puede_tocar(m.id_movimiento),
             m.estado = 'REGISTRADO' AND contabilidad.f_puede_tocar(m.id_movimiento)
        FROM contabilidad.movimientos m
        JOIN contabilidad.cuentas c ON c.id_cuenta = m.id_cuenta
        LEFT JOIN contabilidad.cuentas d ON d.id_cuenta = m.id_cuenta_destino
        LEFT JOIN contabilidad.categorias k ON k.id_categoria = m.id_categoria
        LEFT JOIN contabilidad.categorias kp ON kp.id_categoria = k.id_padre
        LEFT JOIN contabilidad.centros_costo x ON x.id_centro = m.id_centro
        LEFT JOIN contabilidad.cajitas j ON j.id_cajita = m.id_cajita
        LEFT JOIN parametricas.par_clasificador mp ON mp.id_clasificador = m.id_medio
        LEFT JOIN workflow.wf_usuario u ON u.id_usuario = m.id_creado_por
        JOIN workflow.wf_estados e ON e.tabla = 'MOVIMIENTOS' AND e.estado = m.estado
       WHERE m.id_parroquia = workflow.f_ctx_parroquia() AND m.fecha BETWEEN p_desde AND p_hasta
         AND (p_cuenta IS NULL OR m.id_cuenta = p_cuenta OR m.id_cuenta_destino = p_cuenta)
         AND (p_tipo IS NULL OR m.tipo = p_tipo)
         AND (p_categoria IS NULL OR m.id_categoria = p_categoria OR k.id_padre = p_categoria)
         AND (p_centro IS NULL OR m.id_centro = p_centro)
         AND (workflow.f_tiene_rol('CONTABILIDAD_ADMIN') OR (workflow.f_tiene_rol('CONTABILIDAD_USO')
              AND (c.id_responsable = workflow.f_ctx_usuario() OR d.id_responsable = workflow.f_ctx_usuario())))
       ORDER BY m.fecha DESC, m.id_movimiento DESC LIMIT 1000
    $$;

    CREATE FUNCTION contabilidad.f_comprobante(p_id integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('numero', m.numero, 'fecha', to_char(m.fecha, 'DD/MM/YYYY'), 'concepto', COALESCE(k.nombre, 'Transferencia a ' || d.nombre), 'detalle', m.descripcion, 'monto', m.monto,
        'medio', COALESCE(mp.nombre, c.nombre), 'referencia', m.referencia, 'cajero', u.nombres || ' ' || u.apellidos, 'parroquia', p.nombre, 'direccion', p.direccion, 'estado', m.estado,
        'titulo', CASE m.tipo WHEN 'INGRESO' THEN 'COMPROBANTE DE INGRESO' WHEN 'GASTO' THEN 'COMPROBANTE DE GASTO' ELSE 'COMPROBANTE DE TRANSFERENCIA' END,
        'etiqueta_cajero', CASE m.tipo WHEN 'INGRESO' THEN 'Recibió' ELSE 'Registró' END)
        FROM contabilidad.movimientos m
        JOIN contabilidad.cuentas c ON c.id_cuenta = m.id_cuenta
        LEFT JOIN contabilidad.cuentas d ON d.id_cuenta = m.id_cuenta_destino
        LEFT JOIN contabilidad.categorias k ON k.id_categoria = m.id_categoria
        LEFT JOIN parametricas.par_clasificador mp ON mp.id_clasificador = m.id_medio
        LEFT JOIN workflow.wf_usuario u ON u.id_usuario = m.id_creado_por
        JOIN parroquia.parroquias p ON p.id_parroquia = m.id_parroquia
       WHERE m.id_movimiento = p_id AND m.id_parroquia = workflow.f_ctx_parroquia()
         AND (workflow.f_tiene_rol('CONTABILIDAD_ADMIN') OR (workflow.f_tiene_rol('CONTABILIDAD_USO') AND (c.id_responsable = workflow.f_ctx_usuario() OR d.id_responsable = workflow.f_ctx_usuario())))
    $$;

    CREATE FUNCTION contabilidad.f_adjunto(p_id integer) RETURNS TABLE (archivo varchar, tipo varchar, numero varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT m.adjunto, m.adjunto_tipo, m.numero FROM contabilidad.movimientos m JOIN contabilidad.cuentas c ON c.id_cuenta = m.id_cuenta
        LEFT JOIN contabilidad.cuentas d ON d.id_cuenta = m.id_cuenta_destino
       WHERE m.id_movimiento = p_id AND m.id_parroquia = workflow.f_ctx_parroquia() AND m.adjunto IS NOT NULL
         AND (workflow.f_tiene_rol('CONTABILIDAD_ADMIN') OR (workflow.f_tiene_rol('CONTABILIDAD_USO') AND (c.id_responsable = workflow.f_ctx_usuario() OR d.id_responsable = workflow.f_ctx_usuario())))
    $$;

    CREATE FUNCTION contabilidad.f_asociar_adjunto(p_id integer, p_archivo varchar, p_tipo varchar) RETURNS boolean
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      IF NOT COALESCE(contabilidad.f_puede_tocar(p_id), false) THEN RETURN false; END IF;
      UPDATE contabilidad.movimientos SET adjunto = p_archivo, adjunto_tipo = p_tipo, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_movimiento = p_id AND estado = 'REGISTRADO';
      RETURN FOUND;
    END $$;

    CREATE FUNCTION contabilidad.f_listar_periodos()
    RETURNS TABLE (periodo date, ingresos numeric, gastos numeric, movimientos bigint, resumen jsonb, cerrado_por text, fecha_cierre timestamptz, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH meses AS (
        SELECT generate_series(date_trunc('month', contabilidad.f_hoy()) - make_interval(months => 12), date_trunc('month', contabilidad.f_hoy()), interval '1 month')::date AS periodo
        UNION
        SELECT p.periodo FROM contabilidad.periodos p WHERE p.id_parroquia = workflow.f_ctx_parroquia()
      ), ultimo AS (
        SELECT max(z.periodo) AS periodo FROM contabilidad.periodos z WHERE z.id_parroquia = workflow.f_ctx_parroquia() AND z.estado = 'CERRADO'
      )
      SELECT s.periodo,
             COALESCE((SELECT sum(m.monto) FROM contabilidad.movimientos m WHERE m.id_parroquia = workflow.f_ctx_parroquia() AND m.estado = 'REGISTRADO' AND m.tipo = 'INGRESO' AND date_trunc('month', m.fecha) = s.periodo), 0),
             COALESCE((SELECT sum(m.monto) FROM contabilidad.movimientos m WHERE m.id_parroquia = workflow.f_ctx_parroquia() AND m.estado = 'REGISTRADO' AND m.tipo = 'GASTO' AND date_trunc('month', m.fecha) = s.periodo), 0),
             (SELECT count(*) FROM contabilidad.movimientos m WHERE m.id_parroquia = workflow.f_ctx_parroquia() AND m.estado = 'REGISTRADO' AND date_trunc('month', m.fecha) = s.periodo),
             p.resumen, u.nombres || ' ' || u.apellidos, p.fecha_cierre, v.estado, e.descripcion, e.tono,
             CASE WHEN s.periodo >= date_trunc('month', contabilidad.f_hoy())::date THEN '[]'::jsonb
                  WHEN s.periodo < l.periodo THEN '[]'::jsonb
                  ELSE (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('PERIODOS_CONTABLES', COALESCE(p.estado, 'INICIAL')) a) END
        FROM meses s
        CROSS JOIN ultimo l
        LEFT JOIN contabilidad.periodos p ON p.id_parroquia = workflow.f_ctx_parroquia() AND p.periodo = s.periodo
        LEFT JOIN workflow.wf_usuario u ON u.id_usuario = p.id_cerrado_por
        CROSS JOIN LATERAL (SELECT CASE WHEN s.periodo < l.periodo THEN 'CERRADO' ELSE COALESCE(p.estado, 'INICIAL') END AS estado) v
        JOIN workflow.wf_estados e ON e.tabla = 'PERIODOS_CONTABLES' AND e.estado = v.estado
       WHERE workflow.f_tiene_rol('CONTABILIDAD_ADMIN')
       ORDER BY s.periodo DESC
    $$;

    CREATE FUNCTION contabilidad.f_permisos()
    RETURNS TABLE (perfil varchar, nombre varchar, habilitado boolean, administra boolean)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT pr.perfil, p.descripcion,
             COALESCE((SELECT o.habilitado FROM workflow.wf_perfiles_roles_parroquia o WHERE o.id_parroquia = workflow.f_ctx_parroquia() AND o.perfil = pr.perfil AND o.rol = pr.rol), pr.habilitado),
             EXISTS (SELECT 1 FROM workflow.wf_perfiles_roles a WHERE a.perfil = pr.perfil AND a.rol = 'CONTABILIDAD_ADMIN')
        FROM workflow.wf_perfiles_roles pr JOIN workflow.wf_perfiles p ON p.perfil = pr.perfil
       WHERE pr.rol = 'CONTABILIDAD_USO' AND pr.perfil <> 'PARROCO' AND workflow.f_tiene_rol('CONTABILIDAD_TITULAR')
       ORDER BY p.orden
    $$;

    -- ---------------------------------------------------------------- gestión
    CREATE PROCEDURE contabilidad.p_gestion_permiso(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_p integer := workflow.f_ctx_parroquia();
      v_perfil varchar := j ->> 'perfil';
      v_hab boolean := (j ->> 'habilitado')::boolean;
      v_rol varchar;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      IF workflow.f_obtener_siguiente_estado('ACTIVO', j ->> 'transaccion', 'PERMISOS_CONTABILIDAD') IS NULL THEN ${DENEGADO} END IF;
      IF v_hab IS NULL OR v_perfil = 'PARROCO' OR NOT EXISTS (SELECT 1 FROM workflow.wf_perfiles_roles WHERE perfil = v_perfil AND rol = 'CONTABILIDAD_USO') THEN notificacion := 'Elija un perfil válido'; RETURN; END IF;
      FOR v_rol IN SELECT rol FROM workflow.wf_perfiles_roles WHERE perfil = v_perfil AND rol IN ('CONTABILIDAD_USO', 'CONTABILIDAD_ADMIN') LOOP
        INSERT INTO workflow.wf_perfiles_roles_parroquia (id_parroquia, perfil, rol, habilitado, id_modificado_por) VALUES (v_p, v_perfil, v_rol, v_hab, workflow.f_ctx_usuario())
        ON CONFLICT (id_parroquia, perfil, rol) DO UPDATE SET habilitado = EXCLUDED.habilitado, id_modificado_por = EXCLUDED.id_modificado_por, fecha_modificado = now();
      END LOOP;
      correcto := true; codigoresultado := 200; datoadicional := 0; notificacion := 'Permisos actualizados';
    END $procedure$;

    CREATE PROCEDURE contabilidad.p_gestion_cuenta(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      c contabilidad.cuentas%ROWTYPE;
      v_sig varchar;
      v_tipo integer := NULLIF(j ->> 'tipo', '')::integer;
      v_codigo varchar;
      v_nombre text := NULLIF(btrim(j ->> 'nombre'), '');
      v_resp integer := NULLIF(j ->> 'id_responsable', '')::integer;
      v_fecha date := NULLIF(j ->> 'fecha_saldo', '')::date;
      v_saldo numeric := COALESCE(NULLIF(j ->> 'saldo_inicial', '')::numeric, 0);
      l record;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO c FROM contabilidad.cuentas WHERE id_cuenta = NULLIF(j ->> 'id_cuenta', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(c.estado, 'INICIAL'), v_tr, 'CUENTAS_CONTABLES');
      IF v_sig IS NULL OR (c.id_cuenta IS NULL AND v_tr <> 'CREAR_CUENTA') THEN ${DENEGADO} END IF;

      IF v_tr IN ('INHABILITAR_CUENTA', 'HABILITAR_CUENTA') THEN
        IF v_tr = 'INHABILITAR_CUENTA' AND contabilidad.f_saldo(c.id_cuenta) <> 0 THEN notificacion := 'La cuenta tiene saldo: páselo antes a otra cuenta'; RETURN; END IF;
        IF v_tr = 'HABILITAR_CUENTA' AND c.id_responsable IS NOT NULL AND EXISTS (SELECT 1 FROM contabilidad.cuentas WHERE id_parroquia = v_p AND id_responsable = c.id_responsable AND estado = 'ACTIVA') THEN
          notificacion := 'Esa persona ya tiene una caja activa'; RETURN;
        END IF;
        UPDATE contabilidad.cuentas SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_cuenta = c.id_cuenta;
        correcto := true; codigoresultado := 200; datoadicional := c.id_cuenta; notificacion := 'Cuenta actualizada'; RETURN;
      END IF;

      v_tipo := COALESCE(c.tipo, v_tipo);
      SELECT x.codigo INTO v_codigo FROM parametricas.f_clasificador('TIPO_CUENTA') x WHERE x.id = v_tipo;
      IF v_codigo IS NULL THEN notificacion := 'Elija el tipo de cuenta'; RETURN; END IF;
      IF length(COALESCE(v_nombre, '')) < 3 THEN notificacion := 'Indique el nombre de la cuenta'; RETURN; END IF;
      IF v_codigo = 'CAJA' THEN
        IF v_resp IS NULL THEN notificacion := 'Una caja es de una persona: elija al responsable'; RETURN; END IF;
        IF NOT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario WHERE id_usuario = v_resp AND id_parroquia = v_p AND estado_wf = 'ACTIVO') THEN notificacion := 'El responsable debe ser usuario de la parroquia'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM contabilidad.cuentas WHERE id_parroquia = v_p AND id_responsable = v_resp AND estado = 'ACTIVA' AND id_cuenta IS DISTINCT FROM c.id_cuenta) THEN notificacion := 'Esa persona ya tiene una caja: cada persona tiene una sola'; RETURN; END IF;
      ELSE
        v_resp := NULL;
        IF NULLIF(btrim(j ->> 'banco'), '') IS NULL THEN notificacion := 'Indique el banco'; RETURN; END IF;
      END IF;

      SELECT * INTO l FROM contabilidad.f_limites();
      IF v_fecha IS NULL OR extract(day FROM v_fecha) <> 1 THEN notificacion := 'El saldo inicial es al primer día de un mes'; RETURN; END IF;
      IF v_fecha < l.saldo_minimo OR v_fecha > date_trunc('month', l.hoy) THEN notificacion := format('La fecha del saldo debe estar entre %s y este mes', to_char(l.saldo_minimo, 'DD/MM/YYYY')); RETURN; END IF;
      IF c.id_cuenta IS NOT NULL AND (c.saldo_inicial <> round(v_saldo, 2) OR c.fecha_saldo <> v_fecha) THEN
        IF EXISTS (SELECT 1 FROM contabilidad.periodos WHERE id_parroquia = v_p AND estado = 'CERRADO') THEN notificacion := 'Con meses cerrados, el saldo inicial no se cambia'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM contabilidad.movimientos m WHERE (m.id_cuenta = c.id_cuenta OR m.id_cuenta_destino = c.id_cuenta) AND m.estado = 'REGISTRADO' AND m.fecha < v_fecha) THEN
          notificacion := 'Hay movimientos anteriores a esa fecha'; RETURN;
        END IF;
      END IF;

      IF c.id_cuenta IS NULL THEN
        INSERT INTO contabilidad.cuentas (id_parroquia, tipo, nombre, banco, numero, id_responsable, saldo_inicial, fecha_saldo, estado, transaccion, id_creado_por)
        VALUES (v_p, v_tipo, v_nombre, NULLIF(btrim(j ->> 'banco'), ''), NULLIF(btrim(j ->> 'numero'), ''), v_resp, round(v_saldo, 2), v_fecha, v_sig, v_tr, workflow.f_ctx_usuario())
        RETURNING id_cuenta INTO datoadicional;
        notificacion := 'Cuenta creada';
      ELSE
        UPDATE contabilidad.cuentas SET nombre = v_nombre, banco = NULLIF(btrim(j ->> 'banco'), ''), numero = NULLIF(btrim(j ->> 'numero'), ''), id_responsable = v_resp, saldo_inicial = round(v_saldo, 2), fecha_saldo = v_fecha,
               transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_cuenta = c.id_cuenta;
        datoadicional := c.id_cuenta; notificacion := 'Cuenta actualizada';
      END IF;
      correcto := true; codigoresultado := 200;
    END $procedure$;

    CREATE PROCEDURE contabilidad.p_gestion_catalogo(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      v_id integer := NULLIF(j ->> 'id', '')::integer;
      v_nombre text := NULLIF(btrim(j ->> 'nombre'), '');
      v_templo integer := NULLIF(j ->> 'id_templo', '')::integer;
      v_estado varchar;
      v_sig varchar;
      p contabilidad.categorias%ROWTYPE;
      v_tipo varchar := j ->> 'tipo';
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      IF v_tr LIKE '%_CATEGORIA' THEN
        SELECT estado INTO v_estado FROM contabilidad.categorias WHERE id_categoria = v_id AND id_parroquia = v_p FOR UPDATE;
        v_sig := workflow.f_obtener_siguiente_estado(COALESCE(v_estado, 'INICIAL'), v_tr, 'CATEGORIAS_CONTABLES');
        IF v_sig IS NULL OR (v_estado IS NULL AND v_tr <> 'CREAR_CATEGORIA') THEN ${DENEGADO} END IF;
        IF v_tr IN ('INHABILITAR_CATEGORIA', 'HABILITAR_CATEGORIA') THEN
          UPDATE contabilidad.categorias SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_categoria = v_id;
        ELSE
          IF length(COALESCE(v_nombre, '')) < 2 THEN notificacion := 'Indique el nombre'; RETURN; END IF;
          IF v_tr = 'CREAR_CATEGORIA' THEN
            IF NULLIF(j ->> 'id_padre', '') IS NOT NULL THEN
              SELECT * INTO p FROM contabilidad.categorias WHERE id_categoria = (j ->> 'id_padre')::integer AND id_padre IS NULL AND (id_parroquia IS NULL OR id_parroquia = v_p);
              IF p.id_categoria IS NULL THEN notificacion := 'Una subcategoría va dentro de una categoría principal'; RETURN; END IF;
              v_tipo := p.tipo;
            END IF;
            IF COALESCE(v_tipo, '') NOT IN ('INGRESO', 'GASTO') THEN notificacion := 'Indique si es de ingreso o de gasto'; RETURN; END IF;
            INSERT INTO contabilidad.categorias (id_parroquia, id_padre, tipo, nombre, estado, transaccion, id_creado_por) VALUES (v_p, p.id_categoria, v_tipo, v_nombre, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING id_categoria INTO v_id;
          ELSE
            UPDATE contabilidad.categorias SET nombre = v_nombre, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_categoria = v_id;
          END IF;
        END IF;
      ELSIF v_tr LIKE '%_CENTRO' THEN
        SELECT estado INTO v_estado FROM contabilidad.centros_costo WHERE id_centro = v_id AND id_parroquia = v_p FOR UPDATE;
        v_sig := workflow.f_obtener_siguiente_estado(COALESCE(v_estado, 'INICIAL'), v_tr, 'CENTROS_COSTO');
        IF v_sig IS NULL OR (v_estado IS NULL AND v_tr <> 'CREAR_CENTRO') THEN ${DENEGADO} END IF;
        IF v_tr IN ('INHABILITAR_CENTRO', 'HABILITAR_CENTRO') THEN
          UPDATE contabilidad.centros_costo SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_centro = v_id;
        ELSE
          IF length(COALESCE(v_nombre, '')) < 2 THEN notificacion := 'Indique el nombre'; RETURN; END IF;
          IF NOT EXISTS (SELECT 1 FROM parametricas.f_clasificador('TIPO_CENTRO_COSTO') x WHERE x.id = NULLIF(j ->> 'tipo', '')::integer) THEN notificacion := 'Elija el tipo'; RETURN; END IF;
          IF v_templo IS NOT NULL AND NOT EXISTS (SELECT 1 FROM parroquia.templos WHERE id_templo = v_templo AND id_parroquia = v_p) THEN notificacion := 'Elija un templo de la parroquia'; RETURN; END IF;
          IF v_tr = 'CREAR_CENTRO' THEN
            INSERT INTO contabilidad.centros_costo (id_parroquia, tipo, nombre, id_templo, estado, transaccion, id_creado_por) VALUES (v_p, (j ->> 'tipo')::integer, v_nombre, v_templo, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING id_centro INTO v_id;
          ELSE
            UPDATE contabilidad.centros_costo SET tipo = (j ->> 'tipo')::integer, nombre = v_nombre, id_templo = v_templo, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_centro = v_id;
          END IF;
        END IF;
      ELSIF v_tr LIKE '%_CAJITA' THEN
        SELECT estado INTO v_estado FROM contabilidad.cajitas WHERE id_cajita = v_id AND id_parroquia = v_p FOR UPDATE;
        v_sig := workflow.f_obtener_siguiente_estado(COALESCE(v_estado, 'INICIAL'), v_tr, 'CAJITAS');
        IF v_sig IS NULL OR (v_estado IS NULL AND v_tr <> 'CREAR_CAJITA') THEN ${DENEGADO} END IF;
        IF v_tr IN ('INHABILITAR_CAJITA', 'HABILITAR_CAJITA') THEN
          UPDATE contabilidad.cajitas SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_cajita = v_id;
        ELSE
          IF length(COALESCE(v_nombre, '')) < 2 THEN notificacion := 'Indique el nombre'; RETURN; END IF;
          IF v_templo IS NULL AND NULLIF(btrim(j ->> 'ubicacion'), '') IS NULL THEN notificacion := 'Indique dónde está: el templo o la ubicación'; RETURN; END IF;
          IF v_templo IS NOT NULL AND NOT EXISTS (SELECT 1 FROM parroquia.templos WHERE id_templo = v_templo AND id_parroquia = v_p) THEN notificacion := 'Elija un templo de la parroquia'; RETURN; END IF;
          IF NOT EXISTS (SELECT 1 FROM contabilidad.categorias WHERE id_categoria = NULLIF(j ->> 'id_categoria', '')::integer AND tipo = 'INGRESO' AND (id_parroquia IS NULL OR id_parroquia = v_p)) THEN notificacion := 'Elija una categoría de ingreso'; RETURN; END IF;
          IF v_tr = 'CREAR_CAJITA' THEN
            INSERT INTO contabilidad.cajitas (id_parroquia, nombre, id_templo, ubicacion, id_categoria, estado, transaccion, id_creado_por)
            VALUES (v_p, v_nombre, v_templo, NULLIF(btrim(j ->> 'ubicacion'), ''), (j ->> 'id_categoria')::integer, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING id_cajita INTO v_id;
          ELSE
            UPDATE contabilidad.cajitas SET nombre = v_nombre, id_templo = v_templo, ubicacion = NULLIF(btrim(j ->> 'ubicacion'), ''), id_categoria = (j ->> 'id_categoria')::integer, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_cajita = v_id;
          END IF;
        END IF;
      ELSE
        ${DENEGADO}
      END IF;
      correcto := true; codigoresultado := 200; datoadicional := v_id; notificacion := 'Guardado';
    END $procedure$;

    CREATE PROCEDURE contabilidad.p_gestion_movimiento(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      m contabilidad.movimientos%ROWTYPE;
      c contabilidad.cuentas%ROWTYPE;
      v_sig varchar;
      v_tipo varchar := j ->> 'tipo';
      v_fecha date := NULLIF(j ->> 'fecha', '')::date;
      v_monto numeric := round(NULLIF(j ->> 'monto', '')::numeric, 2);
      v_destino integer := NULLIF(j ->> 'id_cuenta_destino', '')::integer;
      v_categoria integer := NULLIF(j ->> 'id_categoria', '')::integer;
      v_centro integer := NULLIF(j ->> 'id_centro', '')::integer;
      v_cajita integer := NULLIF(j ->> 'id_cajita', '')::integer;
      v_medio integer := NULLIF(j ->> 'medio', '')::integer;
      v_ref text := NULLIF(btrim(j ->> 'referencia'), '');
      v_desc text := NULLIF(btrim(j ->> 'descripcion'), '');
      v_requiere boolean;
      v_abierto date;
      v_numero varchar;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO m FROM contabilidad.movimientos WHERE id_movimiento = NULLIF(j ->> 'id_movimiento', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(m.estado, 'INICIAL'), v_tr, 'MOVIMIENTOS');
      IF v_sig IS NULL OR (m.id_movimiento IS NULL AND v_tr <> 'REGISTRAR_MOVIMIENTO') THEN ${DENEGADO} END IF;

      IF v_tr = 'ANULAR_MOVIMIENTO' THEN
        IF m.origen <> 'MANUAL' THEN notificacion := 'Este movimiento viene de otro módulo: se corrige allí'; RETURN; END IF;
        IF contabilidad.f_cerrado(v_p, m.fecha) THEN notificacion := 'El mes está cerrado: el párroco debe reabrirlo'; RETURN; END IF;
        IF NOT COALESCE(contabilidad.f_puede_tocar(m.id_movimiento), false) THEN notificacion := 'Un movimiento de días pasados lo anula quien administra la contabilidad'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
        UPDATE contabilidad.movimientos SET estado = v_sig, transaccion = v_tr, motivo = left(btrim(j ->> 'motivo'), 300), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_movimiento = m.id_movimiento;
        correcto := true; codigoresultado := 200; datoadicional := m.id_movimiento; notificacion := 'Movimiento anulado'; RETURN;
      END IF;

      IF v_cajita IS NOT NULL THEN
        SELECT id_categoria INTO v_categoria FROM contabilidad.cajitas WHERE id_cajita = v_cajita AND id_parroquia = v_p AND estado = 'ACTIVA';
        IF NOT FOUND THEN notificacion := 'Elija una cajita activa'; RETURN; END IF;
        v_tipo := 'INGRESO';
      END IF;
      IF COALESCE(v_tipo, '') NOT IN ('INGRESO', 'GASTO', 'TRANSFERENCIA') THEN notificacion := 'Indique si es ingreso, gasto o transferencia'; RETURN; END IF;
      SELECT * INTO c FROM contabilidad.cuentas WHERE id_cuenta = NULLIF(j ->> 'id_cuenta', '')::integer AND id_parroquia = v_p AND estado = 'ACTIVA';
      IF c.id_cuenta IS NULL THEN notificacion := 'Elija la cuenta'; RETURN; END IF;
      IF NOT contabilidad.f_es_admin() AND c.id_responsable IS DISTINCT FROM workflow.f_ctx_usuario() THEN notificacion := 'Usted sólo puede registrar en su propia caja'; RETURN; END IF;
      IF v_monto IS NULL OR v_monto <= 0 THEN notificacion := 'Indique un monto mayor a 0'; RETURN; END IF;
      IF length(COALESCE(v_desc, '')) < 3 THEN notificacion := 'Indique el detalle'; RETURN; END IF;

      IF v_fecha IS NULL OR v_fecha > contabilidad.f_hoy() THEN notificacion := 'La fecha no puede ser futura'; RETURN; END IF;
      SELECT abierto_desde INTO v_abierto FROM contabilidad.f_limites();
      IF contabilidad.f_cerrado(v_p, v_fecha) OR v_fecha < v_abierto THEN notificacion := format('Ese mes está cerrado: la fecha debe ser desde %s', to_char(v_abierto, 'DD/MM/YYYY')); RETURN; END IF;
      IF v_fecha < c.fecha_saldo THEN notificacion := format('La cuenta empieza el %s', to_char(c.fecha_saldo, 'DD/MM/YYYY')); RETURN; END IF;

      IF v_tipo = 'TRANSFERENCIA' THEN
        IF v_destino IS NULL OR v_destino = c.id_cuenta OR NOT EXISTS (SELECT 1 FROM contabilidad.cuentas WHERE id_cuenta = v_destino AND id_parroquia = v_p AND estado = 'ACTIVA') THEN notificacion := 'Elija otra cuenta de destino'; RETURN; END IF;
        v_categoria := NULL; v_centro := NULL; v_medio := NULL;
      ELSE
        v_destino := NULL;
        IF NOT EXISTS (SELECT 1 FROM contabilidad.categorias WHERE id_categoria = v_categoria AND tipo = v_tipo AND estado = 'ACTIVA' AND (id_parroquia IS NULL OR id_parroquia = v_p)) THEN
          notificacion := CASE v_tipo WHEN 'INGRESO' THEN 'Elija una categoría de ingreso' ELSE 'Elija una categoría de gasto' END; RETURN;
        END IF;
        IF v_centro IS NOT NULL AND NOT EXISTS (SELECT 1 FROM contabilidad.centros_costo WHERE id_centro = v_centro AND id_parroquia = v_p AND estado = 'ACTIVO') THEN notificacion := 'Elija un centro de costo activo'; RETURN; END IF;
        v_medio := COALESCE(v_medio, parametricas.f_clasificador_id('MEDIO_PAGO', 'EFECTIVO'));
        SELECT (x.atributos ->> 'requiere_referencia')::boolean INTO v_requiere FROM parametricas.f_clasificador('MEDIO_PAGO') x WHERE x.id = v_medio;
        IF v_requiere IS NULL THEN notificacion := 'Elija el medio de pago'; RETURN; END IF;
        IF v_requiere AND v_ref IS NULL THEN notificacion := 'Indique el número de referencia o comprobante'; RETURN; END IF;
      END IF;

      v_numero := contabilidad.f_numero(v_p, v_fecha);
      INSERT INTO contabilidad.movimientos (id_parroquia, numero, tipo, fecha, id_cuenta, id_cuenta_destino, id_categoria, id_centro, id_cajita, id_medio, monto, descripcion, referencia, estado, transaccion, id_creado_por)
      VALUES (v_p, v_numero, v_tipo, v_fecha, c.id_cuenta, v_destino, v_categoria, v_centro, v_cajita, v_medio, v_monto, left(v_desc, 300), left(v_ref, 80), v_sig, v_tr, workflow.f_ctx_usuario())
      RETURNING id_movimiento INTO datoadicional;
      correcto := true; codigoresultado := 200; notificacion := format('Movimiento %s registrado', v_numero);
    END $procedure$;

    CREATE PROCEDURE contabilidad.p_gestion_periodo(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      v_periodo date := NULLIF(j ->> 'periodo', '')::date;
      p contabilidad.periodos%ROWTYPE;
      v_sig varchar;
      v_pendiente date;
      v_fin date;
      v_resumen jsonb;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      IF v_periodo IS NULL OR extract(day FROM v_periodo) <> 1 THEN notificacion := 'Elija el mes'; RETURN; END IF;
      SELECT * INTO p FROM contabilidad.periodos WHERE id_parroquia = v_p AND periodo = v_periodo FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(p.estado, 'INICIAL'), v_tr, 'PERIODOS_CONTABLES');
      IF v_sig IS NULL THEN ${DENEGADO} END IF;

      IF v_tr = 'CERRAR_PERIODO' THEN
        IF v_periodo >= date_trunc('month', contabilidad.f_hoy()) THEN notificacion := 'Sólo se cierran meses ya terminados'; RETURN; END IF;
        IF contabilidad.f_cerrado(v_p, v_periodo) THEN notificacion := 'Ese mes ya está cerrado'; RETURN; END IF;
        SELECT min(periodo) INTO v_pendiente FROM contabilidad.periodos WHERE id_parroquia = v_p AND estado = 'REABIERTO' AND periodo < v_periodo;
        IF v_pendiente IS NOT NULL THEN notificacion := format('Primero cierre %s', to_char(v_pendiente, 'MM/YYYY')); RETURN; END IF;
        SELECT min(date_trunc('month', m.fecha))::date INTO v_pendiente FROM contabilidad.movimientos m
         WHERE m.id_parroquia = v_p AND m.estado = 'REGISTRADO' AND m.fecha < v_periodo
           AND NOT contabilidad.f_cerrado(v_p, m.fecha);
        IF v_pendiente IS NOT NULL THEN notificacion := format('Primero cierre %s', to_char(v_pendiente, 'MM/YYYY')); RETURN; END IF;
        v_fin := (v_periodo + interval '1 month - 1 day')::date;
        SELECT jsonb_build_object(
          'ingresos', COALESCE(sum(m.monto) FILTER (WHERE m.tipo = 'INGRESO'), 0), 'gastos', COALESCE(sum(m.monto) FILTER (WHERE m.tipo = 'GASTO'), 0),
          'saldos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('cuenta', c.nombre, 'saldo', contabilidad.f_saldo(c.id_cuenta, v_fin)) ORDER BY c.nombre), '[]'::jsonb) FROM contabilidad.cuentas c WHERE c.id_parroquia = v_p AND c.fecha_saldo <= v_fin))
          INTO v_resumen FROM contabilidad.movimientos m WHERE m.id_parroquia = v_p AND m.estado = 'REGISTRADO' AND m.fecha BETWEEN v_periodo AND v_fin;
        INSERT INTO contabilidad.periodos (id_parroquia, periodo, resumen, estado, transaccion, id_cerrado_por, fecha_cierre) VALUES (v_p, v_periodo, v_resumen, v_sig, v_tr, workflow.f_ctx_usuario(), now())
        ON CONFLICT (id_parroquia, periodo) DO UPDATE SET resumen = EXCLUDED.resumen, estado = EXCLUDED.estado, transaccion = EXCLUDED.transaccion, id_cerrado_por = EXCLUDED.id_cerrado_por, fecha_cierre = now();
        correcto := true; codigoresultado := 200; datoadicional := 0; notificacion := format('Mes %s cerrado', to_char(v_periodo, 'MM/YYYY')); RETURN;
      END IF;

      IF v_periodo <> (SELECT max(periodo) FROM contabilidad.periodos WHERE id_parroquia = v_p AND estado = 'CERRADO') THEN notificacion := 'Sólo se reabre el último mes cerrado'; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
      IF NOT workflow.f_validar_codigo(v_tr, j ->> 'codigo_hash') THEN notificacion := 'El código es incorrecto o venció. Solicite uno nuevo.'; codigoresultado := -2; RETURN; END IF;
      UPDATE contabilidad.periodos SET estado = v_sig, transaccion = v_tr, motivo = left(btrim(j ->> 'motivo'), 300), id_reabierto_por = workflow.f_ctx_usuario(), fecha_reapertura = now() WHERE id_parroquia = v_p AND periodo = v_periodo;
      correcto := true; codigoresultado := 200; datoadicional := 0; notificacion := format('Mes %s reabierto', to_char(v_periodo, 'MM/YYYY'));
    END $procedure$;

    REVOKE ALL ON FUNCTION contabilidad.f_caja_de(integer, integer), contabilidad.f_numero(integer, date), contabilidad.f_mov_anular(text, integer, text),
      contabilidad.f_mov_auto(integer, text, integer, text, text, integer, date, numeric, integer, text, text), contabilidad.f_mov_cobro(integer), contabilidad.f_mov_colecta(integer, numeric),
      contabilidad.f_mov_pago(integer, integer), contabilidad.f_saldo(integer, date) FROM PUBLIC, pc_app;
  `);
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    ${cobroAntes}
    ${misaAntes}
    ${pagoAntes}
    ${siguienteAntes}
    ${rolAntes}
    ${menuAntes}
    ${accesosAntes}

    DROP SCHEMA contabilidad CASCADE;
    DROP TABLE workflow.wf_perfiles_roles_parroquia;
    ALTER TABLE workflow.wf_perfiles_roles DROP COLUMN habilitado;

    DELETE FROM workflow.wf_roles_menu WHERE nro_menu BETWEEN 50 AND 56;
    DELETE FROM workflow.wf_menus WHERE nro_menu BETWEEN 51 AND 56;
    DELETE FROM workflow.wf_menus WHERE nro_menu = 50;
    DELETE FROM workflow.wf_roles_transacciones WHERE rol LIKE 'CONTABILIDAD_%';
    DELETE FROM workflow.wf_transiciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_transacciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_estados WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_tablas WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_perfiles_roles WHERE rol LIKE 'CONTABILIDAD_%';
    DELETE FROM workflow.wf_roles WHERE rol LIKE 'CONTABILIDAD_%';
    DELETE FROM workflow.wf_modulos WHERE modulo = 'CONTABILIDAD';
    DELETE FROM parametricas.par_configuracion WHERE clave = 'CONTABILIDAD_SALDO_MESES_ATRAS';
    DELETE FROM parametricas.par_clasificador WHERE id_padre IN (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo IN ('TIPO_CUENTA', 'TIPO_CENTRO_COSTO') AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo IN ('TIPO_CUENTA', 'TIPO_CENTRO_COSTO') AND id_padre IS NULL;
  `);
};
