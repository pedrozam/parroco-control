// Fase 9 (10): viajes y peregrinaciones, etapa 4 (módulo 3.14): ayuda por participante, becas, fondo común y actividades.
//
// Abonos: lo que otros aportan a la cuenta de un participante (ayuda, beca, fondo común, actividad) se descuenta de lo que
// debe, igual que un pago suyo; pero un reembolso sólo devuelve lo que pagó él.
//
// Ayuda por participante: en la página del viaje, quien quiere ayudar escribe el código del participante y su correo; recibe
// por correo un enlace con el nombre del participante y las cuentas con QR del organizador. Paga, sube el comprobante y el
// monto (puede quedar anónimo); se avisa al participante y al equipo. El monto se abona cuando el organizador (o el
// coordinador de su delegación) lo confirma, hasta un tope: lo que le falta pagar o el tope que fije el organizador, el
// menor. Lo que pasa el tope queda como excedente y el organizador decide: al fondo común, a becas o devolverlo al donante.
//
// Becas: cualquiera dona al fondo de becas desde la página del viaje (con QR y comprobante); sólo se publica el total. El
// organizador asigna becas del fondo a los participantes. El fondo común se alimenta de excedentes y actividades y se asigna
// igual. Nadie recibe más de lo que le falta pagar.
//
// Actividades para recaudar (ventas, comidas, kermesses): las organiza el equipo o un subgrupo de participantes con sus
// responsables. Los responsables declaran ingresos y gastos (con comprobante) y el organizador los confirma en una cuenta del
// viaje en su moneda. Al cerrar, la ganancia neta se reparte: en partes iguales entre los miembros, en montos que fija el
// organizador, o al fondo común; lo que sobra va al fondo común.
//
// Fechas: una actividad, desde que se creó el viaje hasta el regreso; la ayuda y las becas se reciben con el viaje en curso
// hasta la salida.
import { up as etapa1 } from './1835100000000_peregrinaciones.js';

export const shorthands = undefined;

const ETAPA1 = (() => { const s = []; etapa1({ sql: (x) => s.push(x) }); return s.join('\n'); })();
const original = (inicio) => {
  const a = ETAPA1.indexOf(inicio);
  const b = ETAPA1.indexOf('$$;', a);
  if (a < 0 || b < 0) throw new Error(`No se encontró ${inicio}`);
  return ETAPA1.slice(a, b + 3).replace('CREATE FUNCTION', 'CREATE OR REPLACE FUNCTION');
};

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, peregrinaciones, contabilidad, comun, parroquia, empresa, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const AUD = `id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz`;
const PGP = `cipher-algo=aes256, s2k-mode=1`;
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const MONTO = `'^[0-9]{1,9}([.][0-9]{1,2})?$'`;
const fechaValida = (campo) => `(COALESCE(${campo}, '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')`;
const acciones = (tabla, estado) => `(SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('${tabla}', ${estado}) a)`;
const error = (m) => `RAISE EXCEPTION USING MESSAGE = ${m}, ERRCODE = 'P0002'`;

let n = 0;
const parche = (firma, pares) => {
  const lit = (t) => { n += 1; return `$p${n}$${t}$p${n}$`; };
  const pasos = pares.map(([a, b]) => `
      IF position(${lit(a)} IN d) = 0 THEN RAISE EXCEPTION 'No se encontró el texto a cambiar en ${firma}: %', ${lit(a.slice(0, 80))}; END IF;
      d := replace(d, ${lit(a)}, ${lit(b)});`).join('');
  return `
    DO $parche$
    DECLARE d text := pg_get_functiondef('${firma}'::regprocedure);
    BEGIN${pasos}
      EXECUTE d;
    END $parche$;`;
};
const inverso = (pares) => pares.map(([a, b]) => [b, a]).reverse();

const PARCHES = [
  // La ficha se reutiliza entre viajes de distintos organizadores: se descifra con la clave con que se guardó.
  ['peregrinaciones.f_ficha_de(integer)', [['parroquia.f_descifrar(f.datos_cif, f.version_clave, f.id_parroquia_clave)', 'peregrinaciones.f_desc(f.datos_cif, f.version_clave, f.id_parroquia_clave)']]],
  ['peregrinaciones.f_mi_ficha()', [['parroquia.f_descifrar(f.datos_cif, f.version_clave, f.id_parroquia_clave)', 'peregrinaciones.f_desc(f.datos_cif, f.version_clave, f.id_parroquia_clave)']]],
  // El estado de cuenta suma los abonos de otros.
  ['peregrinaciones.f_cuenta_inscrito(integer)', [
    [`AND estado = 'ENVIADO') AS enviados) x`, `AND estado = 'ENVIADO') AS enviados, peregrinaciones.f_abonos(i.id_inscripcion) AS ab) x`],
    [`x.abonado - x.reembolsado`, `x.abonado - x.reembolsado + x.ab`],
    [`'reembolsado', x.reembolsado,`, `'reembolsado', x.reembolsado, 'abonos', x.ab, 'propio', x.abonado - x.reembolsado,`]]],
  // Un reembolso sólo devuelve lo que pagó la persona.
  ['peregrinaciones.f_reembolso_sugerido(integer)', [[`SELECT peregrinaciones.f_neto(i.id_inscripcion) AS neto`, `SELECT peregrinaciones.f_propio(i.id_inscripcion) AS neto`]]],
  ['peregrinaciones.p_gestion_reembolso(text,boolean,text,integer,integer)', [[`IF v_desc > peregrinaciones.f_neto(i.id_inscripcion) THEN notificacion := 'No puede devolver más de lo que la persona tiene abonado'`,
    `IF v_desc > peregrinaciones.f_propio(i.id_inscripcion) THEN notificacion := 'No puede devolver más de lo que la persona pagó (las ayudas, becas y actividades no se devuelven)'`]]],
  ['peregrinaciones.p_gestion_pago_viaje(text,boolean,text,integer,integer)', [[`IF peregrinaciones.f_neto(i.id_inscripcion) - g.monto_abonado < 0`, `IF peregrinaciones.f_propio(i.id_inscripcion) - g.monto_abonado < 0`]]],
  ['peregrinaciones.f_finanzas(integer)', [[`AND v_maneja AND peregrinaciones.f_neto(i.id_inscripcion) > 0)`, `AND v_maneja AND peregrinaciones.f_propio(i.id_inscripcion) > 0)`]]],
  // El participante ve sus abonos.
  ['peregrinaciones.f_mis_pagos()', [[`'reembolsos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('fecha', r.fecha, 'monto', r.monto_descontado`,
    `'abonos', peregrinaciones.f_abonos_json(i.id_inscripcion, true), 'reembolsos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('fecha', r.fecha, 'monto', r.monto_descontado`]]],
  // La página del viaje ofrece ayudar a un participante y donar a becas.
  ['peregrinaciones.f_viaje_publico(character varying)', [[`'delegaciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', d.id_delegacion, 'nombre', d.nombre) ORDER BY d.orden), '[]'::jsonb)`,
    `'apoyos', peregrinaciones.f_apoyos_publico(v.id_viaje), 'delegaciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', d.id_delegacion, 'nombre', d.nombre) ORDER BY d.orden), '[]'::jsonb)`]]],
];

const NETO_ANTES = `
    CREATE OR REPLACE FUNCTION peregrinaciones.f_neto(p_inscripcion integer) RETURNS numeric
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, peregrinaciones, contabilidad, comun, grupos, web, pastoral, parroquia, empresa, workflow, parametricas, extensiones AS $$
      SELECT COALESCE((SELECT sum(monto_abonado) FROM peregrinaciones.pagos WHERE id_inscripcion = p_inscripcion AND estado = 'CONFIRMADO'), 0)
           - COALESCE((SELECT sum(monto_descontado) FROM peregrinaciones.reembolsos WHERE id_inscripcion = p_inscripcion AND estado = 'REGISTRADO'), 0)
    $$;`;

const G = 'PEREGRINACIONES_GESTION';
const E = 'PEREGRINACIONES_EQUIPO';
const P = 'PEREGRINACIONES_PARTICIPANTE';
const TABLAS = {
  APORTES_VIAJE: ['aportes', 'Ayudas a participantes y donaciones a becas', [['INICIAL', 'Inicio del registro', 'neutro'], ['INICIADO', 'Esperando el comprobante', 'neutro'],
    ['ENVIADO', 'Por verificar', 'alerta'], ['CONFIRMADO', 'Confirmado', 'exito'], ['RECHAZADO', 'Rechazado', 'peligro']], [
    ['CONFIRMAR_APORTE', 'Confirmar', 'task_alt', [['ENVIADO', 'CONFIRMADO']], [G, E]],
    ['RECHAZAR_APORTE', 'Rechazar', 'cancel', [['ENVIADO', 'RECHAZADO']], [G, E]]]],
  ACTIVIDADES_VIAJE: ['actividades', 'Actividades para recaudar fondos de los viajes', [['INICIAL', 'Inicio del registro', 'neutro'], ['ABIERTA', 'En curso', 'exito'],
    ['REPARTIDA', 'Cerrada y repartida', 'info'], ['CANCELADA', 'Cancelada', 'peligro']], [
    ['CREAR_ACTIVIDAD', 'Nueva actividad', 'storefront', [['INICIAL', 'ABIERTA']], [G, E]],
    ['EDITAR_ACTIVIDAD', 'Editar', 'edit', [['ABIERTA', 'ABIERTA']], [G, E]],
    ['REPARTIR_ACTIVIDAD', 'Cerrar y repartir', 'call_split', [['ABIERTA', 'REPARTIDA']], [G, E]],
    ['CANCELAR_ACTIVIDAD', 'Cancelar', 'block', [['ABIERTA', 'CANCELADA']], [G, E]]]],
  REGISTROS_ACTIVIDAD: ['actividad_registros', 'Ingresos y gastos de las actividades', [['INICIAL', 'Inicio del registro', 'neutro'], ['DECLARADO', 'Por confirmar', 'alerta'],
    ['CONFIRMADO', 'Confirmado', 'exito'], ['RECHAZADO', 'Rechazado', 'peligro']], [
    ['DECLARAR_REGISTRO', 'Declarar', 'edit_note', [['INICIAL', 'DECLARADO']], [P, G, E]],
    ['REGISTRAR_DIRECTO', 'Registrar', 'add', [['INICIAL', 'CONFIRMADO']], [G, E]],
    ['CONFIRMAR_REGISTRO', 'Confirmar', 'task_alt', [['DECLARADO', 'CONFIRMADO']], [G, E]],
    ['RECHAZAR_REGISTRO', 'Rechazar', 'cancel', [['DECLARADO', 'RECHAZADO']], [G, E]]]],
};
const flujo = () => Object.entries(TABLAS).map(([tabla, [nombre, desc, estados, trs]]) => `
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion, modulo_comercial) VALUES (${q(tabla)}, 'PEREGRINACIONES', 'peregrinaciones', ${q(nombre)}, ${q(desc)}, 'PEREGRINACIONES');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ${estados.map(([e, d, t], i) => `(${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i})`).join(', ')};
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ${trs.map(([t, d, i], k) => `(${q(tabla)}, ${q(t)}, ${q(d)}, ${q(i)}, ${k + 1})`).join(', ')};
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ${trs.flatMap(([t, , , pasos]) => pasos.map(([a, b]) => `(${q(tabla)}, ${q(a)}, ${q(t)}, ${q(b)})`)).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ${trs.flatMap(([t, , , , roles]) => roles.map((r) => `(${q(r)}, ${q(tabla)}, ${q(t)})`)).join(', ')};`).join('\n');

const TIPOS_ACTIVIDAD = [['VENTA', 'Venta'], ['COMIDA', 'Venta de comida'], ['KERMESSE', 'Kermesse'], ['RIFA', 'Rifa'], ['EVENTO', 'Evento con entrada'], ['OTRA', 'Otra']];
const ORIGENES_ANTES = `'MANUAL', 'PAGO', 'REEMBOLSO'`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    ALTER TABLE peregrinaciones.viajes
      ADD COLUMN ayuda_publica boolean NOT NULL DEFAULT false,
      ADD COLUMN becas_publica boolean NOT NULL DEFAULT false,
      ADD COLUMN tope_ayuda numeric(12, 2) CHECK (tope_ayuda > 0);
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ('VIAJES', 'CONFIGURAR_APOYOS', 'Ayuda y becas', 'volunteer_activism', 12);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES
      ('VIAJES', 'BORRADOR', 'CONFIGURAR_APOYOS', 'BORRADOR'), ('VIAJES', 'ABIERTA', 'CONFIGURAR_APOYOS', 'ABIERTA'), ('VIAJES', 'CERRADA', 'CONFIGURAR_APOYOS', 'CERRADA');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ('${G}', 'VIAJES', 'CONFIGURAR_APOYOS'), ('${E}', 'VIAJES', 'CONFIGURAR_APOYOS');

    ALTER TABLE peregrinaciones.movimientos DROP CONSTRAINT movimientos_origen_check;
    ALTER TABLE peregrinaciones.movimientos ADD CONSTRAINT movimientos_origen_check CHECK (origen IN (${ORIGENES_ANTES}, 'APORTE', 'DEVOLUCION', 'ACTIVIDAD'));

    CREATE TABLE peregrinaciones.aportes (
      id_aporte integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      destino varchar(10) NOT NULL CHECK (destino IN ('AYUDA', 'BECAS')),
      id_inscripcion integer REFERENCES peregrinaciones.inscripciones (id_inscripcion),
      token varchar(48) NOT NULL UNIQUE,
      correo varchar(200) NOT NULL,
      version_clave integer,
      nombre_cif bytea,
      anonimo boolean NOT NULL DEFAULT false,
      id_cuenta integer REFERENCES peregrinaciones.cuentas (id_cuenta),
      monto numeric(12, 2) CHECK (monto > 0),
      monto_viaje numeric(12, 2) CHECK (monto_viaje > 0),
      abonado numeric(12, 2) NOT NULL DEFAULT 0,
      excedente numeric(12, 2) NOT NULL DEFAULT 0,
      excedente_destino varchar(10) CHECK (excedente_destino IN ('PENDIENTE', 'COMUN', 'BECAS', 'DEVUELTO')),
      comprobante_archivo varchar(80),
      comprobante_tipo varchar(40),
      vence timestamptz,
      motivo varchar(300),
      ip inet,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK ((destino = 'AYUDA') = (id_inscripcion IS NOT NULL))
    );
    CREATE INDEX ix_aportes_viaje ON peregrinaciones.aportes (id_viaje, estado);

    CREATE TABLE peregrinaciones.abonos (
      id_abono integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_inscripcion integer NOT NULL REFERENCES peregrinaciones.inscripciones (id_inscripcion),
      origen varchar(10) NOT NULL CHECK (origen IN ('AYUDA', 'BECA', 'FONDO', 'ACTIVIDAD')),
      id_origen integer,
      monto numeric(12, 2) NOT NULL CHECK (monto > 0),
      descripcion varchar(300) NOT NULL,
      motivo varchar(300),
      estado varchar(10) NOT NULL CHECK (estado IN ('VIGENTE', 'ANULADO')),
      ${AUD}
    );
    CREATE INDEX ix_abonos_inscripcion ON peregrinaciones.abonos (id_inscripcion, estado);

    CREATE TABLE peregrinaciones.fondo_movimientos (
      id_fondo_movimiento integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      fondo varchar(10) NOT NULL CHECK (fondo IN ('COMUN', 'BECAS')),
      monto numeric(12, 2) NOT NULL CHECK (monto <> 0),
      origen varchar(12) NOT NULL CHECK (origen IN ('APORTE', 'EXCEDENTE', 'ACTIVIDAD', 'ASIGNACION', 'ANULACION')),
      id_origen integer,
      descripcion varchar(300) NOT NULL,
      ${AUD}
    );
    CREATE INDEX ix_fondo_viaje ON peregrinaciones.fondo_movimientos (id_viaje, fondo);

    CREATE TABLE peregrinaciones.actividades (
      id_actividad integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      titulo varchar(160) NOT NULL,
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      descripcion varchar(2000),
      fecha date NOT NULL,
      reparto varchar(12) NOT NULL CHECK (reparto IN ('IGUALES', 'MONTOS', 'FONDO_COMUN')),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE INDEX ix_actividades_viaje ON peregrinaciones.actividades (id_viaje);

    CREATE TABLE peregrinaciones.actividad_miembros (
      id_actividad integer NOT NULL REFERENCES peregrinaciones.actividades (id_actividad),
      id_inscripcion integer NOT NULL REFERENCES peregrinaciones.inscripciones (id_inscripcion),
      responsable boolean NOT NULL DEFAULT false,
      PRIMARY KEY (id_actividad, id_inscripcion)
    );

    CREATE TABLE peregrinaciones.actividad_registros (
      id_registro integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_actividad integer NOT NULL REFERENCES peregrinaciones.actividades (id_actividad),
      tipo varchar(10) NOT NULL CHECK (tipo IN ('INGRESO', 'GASTO')),
      monto numeric(12, 2) NOT NULL CHECK (monto > 0),
      descripcion varchar(300) NOT NULL,
      fecha date NOT NULL,
      comprobante_archivo varchar(80),
      comprobante_tipo varchar(40),
      id_cuenta integer REFERENCES peregrinaciones.cuentas (id_cuenta),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE INDEX ix_registros_actividad ON peregrinaciones.actividad_registros (id_actividad, estado);

    REVOKE ALL ON peregrinaciones.aportes, peregrinaciones.abonos, peregrinaciones.fondo_movimientos, peregrinaciones.actividades, peregrinaciones.actividad_miembros,
      peregrinaciones.actividad_registros FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.aportes FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_aporte');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.abonos FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_abono');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.actividades FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_actividad');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.actividad_registros FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_registro');
    ${flujo()}

    -- Nombres de los donantes, cifrados con la clave de quien organiza.
    CREATE FUNCTION peregrinaciones.f_aportes_pendientes(p_id_parroquia integer, p_version_origen integer) RETURNS bigint
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*) FROM peregrinaciones.aportes a JOIN peregrinaciones.viajes v ON v.id_viaje = a.id_viaje
       WHERE v.id_parroquia = p_id_parroquia AND a.version_clave = p_version_origen AND a.nombre_cif IS NOT NULL
    $$;
    CREATE FUNCTION peregrinaciones.f_aportes_recifrar(p_id_parroquia integer, p_version_origen integer, p_version_destino integer, p_limite integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_n integer;
    BEGIN
      WITH lote AS (SELECT a.id_aporte FROM peregrinaciones.aportes a JOIN peregrinaciones.viajes v ON v.id_viaje = a.id_viaje
                     WHERE v.id_parroquia = p_id_parroquia AND a.version_clave = p_version_origen AND a.nombre_cif IS NOT NULL LIMIT p_limite FOR UPDATE OF a)
      UPDATE peregrinaciones.aportes x SET version_clave = p_version_destino, nombre_cif = parroquia.f_recifrar_valor(p_id_parroquia, x.nombre_cif, p_version_origen, p_version_destino)
        FROM lote WHERE x.id_aporte = lote.id_aporte;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      RETURN v_n;
    END $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_aportes_pendientes(integer, integer), peregrinaciones.f_aportes_recifrar(integer, integer, integer, integer) FROM PUBLIC, pc_app;
    INSERT INTO parroquia.registro_cifrado (recurso, descripcion, funcion_pendientes, funcion_recifrar, orden) VALUES
      ('APORTES_VIAJE', 'Nombres de quienes ayudan y donan a los viajes', 'peregrinaciones.f_aportes_pendientes', 'peregrinaciones.f_aportes_recifrar', 25);
  `);

  pgm.sql(`INSERT INTO parametricas.par_clasificador (codigo, nombre, configurable_parroquia, transaccion) VALUES ('TIPO_ACTIVIDAD_VIAJE', 'Tipos de actividad para recaudar fondos de un viaje', true, 'CREAR_CLASIFICADOR');`);
  TIPOS_ACTIVIDAD.forEach(([c, nm], i) => pgm.sql(`INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, transaccion)
    SELECT id_clasificador, ${q(c)}, ${q(nm)}, ${i + 1}, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = 'TIPO_ACTIVIDAD_VIAJE' AND id_padre IS NULL;`));

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- descifrado interno
    -- Las páginas públicas, el proceso diario y la ficha compartida entre organizadores no tienen la sesión de la parroquia
    -- dueña de los datos. Estas funciones validan antes quién puede ver qué; el descifrado no se expone afuera.
    CREATE FUNCTION peregrinaciones.f_desc(p_valor bytea, p_version integer, p_parroquia integer) RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN p_valor IS NOT NULL THEN extensiones.pgp_sym_decrypt(p_valor, parroquia.f_clave_interna(p_parroquia, p_version)) END
    $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_desc(bytea, integer, integer) FROM PUBLIC, pc_app;

    CREATE OR REPLACE FUNCTION peregrinaciones.f_nombre_inscrito(i peregrinaciones.inscripciones) RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN i.id_persona IS NOT NULL THEN (SELECT concat_ws(' ', peregrinaciones.f_desc(p.nombres_cif, p.version_clave, p.id_parroquia),
                                                                    peregrinaciones.f_desc(p.primer_apellido_cif, p.version_clave, p.id_parroquia),
                                                                    peregrinaciones.f_desc(p.segundo_apellido_cif, p.version_clave, p.id_parroquia))
                                                         FROM comun.personas p WHERE p.id_persona = i.id_persona)
                  ELSE (SELECT concat_ws(' ', x ->> 'nombres', x ->> 'primer_apellido', x ->> 'segundo_apellido')
                          FROM (SELECT peregrinaciones.f_desc(i.datos_cif, i.version_clave, v.id_parroquia)::jsonb AS x FROM peregrinaciones.viajes v WHERE v.id_viaje = i.id_viaje) y) END
    $$;

    -- ---------------------------------------------------------------- saldos
    CREATE FUNCTION peregrinaciones.f_abonos(p_inscripcion integer) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT COALESCE(sum(monto), 0) FROM peregrinaciones.abonos WHERE id_inscripcion = p_inscripcion AND estado = 'VIGENTE' $$;

    -- Lo que pagó la persona menos lo que se le devolvió; lo único que se puede reembolsar.
    CREATE FUNCTION peregrinaciones.f_propio(p_inscripcion integer) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE((SELECT sum(monto_abonado) FROM peregrinaciones.pagos WHERE id_inscripcion = p_inscripcion AND estado = 'CONFIRMADO'), 0)
           - COALESCE((SELECT sum(monto_descontado) FROM peregrinaciones.reembolsos WHERE id_inscripcion = p_inscripcion AND estado = 'REGISTRADO'), 0)
    $$;

    -- Lo que tiene a su favor: lo propio más los abonos de otros.
    CREATE OR REPLACE FUNCTION peregrinaciones.f_neto(p_inscripcion integer) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT peregrinaciones.f_propio(p_inscripcion) + peregrinaciones.f_abonos(p_inscripcion) $$;

    -- Lo que todavía puede recibir una persona: lo que le falta pagar.
    CREATE FUNCTION peregrinaciones.f_falta(p_inscripcion integer) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT GREATEST(o.precio - peregrinaciones.f_neto(i.id_inscripcion), 0) FROM peregrinaciones.inscripciones i JOIN peregrinaciones.opciones o ON o.id_opcion = i.id_opcion
       WHERE i.id_inscripcion = p_inscripcion
    $$;

    -- Cuánta ayuda más puede recibir: lo que le falta, y no más que el tope del organizador.
    CREATE FUNCTION peregrinaciones.f_cupo_ayuda(p_inscripcion integer) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT GREATEST(LEAST(peregrinaciones.f_falta(i.id_inscripcion),
                            COALESCE(v.tope_ayuda - (SELECT COALESCE(sum(b.monto), 0) FROM peregrinaciones.abonos b WHERE b.id_inscripcion = i.id_inscripcion AND b.origen = 'AYUDA' AND b.estado = 'VIGENTE'),
                                     peregrinaciones.f_falta(i.id_inscripcion))), 0)
        FROM peregrinaciones.inscripciones i JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje WHERE i.id_inscripcion = p_inscripcion
    $$;

    CREATE FUNCTION peregrinaciones.f_fondo(p_viaje integer, p_fondo text) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT COALESCE(sum(monto), 0) FROM peregrinaciones.fondo_movimientos WHERE id_viaje = p_viaje AND fondo = p_fondo $$;

    CREATE FUNCTION peregrinaciones.f_al_fondo(p_viaje integer, p_fondo text, p_monto numeric, p_origen text, p_id integer, p_descripcion text) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$
      INSERT INTO peregrinaciones.fondo_movimientos (id_viaje, fondo, monto, origen, id_origen, descripcion, id_creado_por)
      SELECT p_viaje, p_fondo, p_monto, p_origen, p_id, left(p_descripcion, 300), workflow.f_ctx_usuario() WHERE p_monto <> 0
    $$;

    CREATE FUNCTION peregrinaciones.f_abonar(p_inscripcion integer, p_origen text, p_id integer, p_monto numeric, p_descripcion text) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$
      INSERT INTO peregrinaciones.abonos (id_inscripcion, origen, id_origen, monto, descripcion, estado, id_creado_por)
      SELECT p_inscripcion, p_origen, p_id, p_monto, left(p_descripcion, 300), 'VIGENTE', workflow.f_ctx_usuario() WHERE p_monto > 0
    $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_al_fondo(integer, text, numeric, text, integer, text), peregrinaciones.f_abonar(integer, text, integer, numeric, text) FROM PUBLIC, pc_app;

    CREATE FUNCTION peregrinaciones.f_donante(a peregrinaciones.aportes) RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT peregrinaciones.f_desc(a.nombre_cif, a.version_clave, v.id_parroquia) FROM peregrinaciones.viajes v WHERE v.id_viaje = a.id_viaje
    $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_donante(peregrinaciones.aportes) FROM PUBLIC, pc_app;

    -- Abonos de una persona. Al participante no se le muestra el nombre de quien pidió quedar anónimo.
    CREATE FUNCTION peregrinaciones.f_abonos_json(p_inscripcion integer, p_participante boolean) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id_abono, 'origen', b.origen, 'monto', b.monto, 'descripcion', b.descripcion, 'fecha', b.fecha_creado,
               'donante', CASE WHEN b.origen = 'AYUDA' THEN (SELECT CASE WHEN a.anonimo AND p_participante THEN 'Anónimo' ELSE COALESCE(peregrinaciones.f_donante(a), 'Sin nombre') END
                                                              FROM peregrinaciones.aportes a WHERE a.id_aporte = b.id_origen) END) ORDER BY b.fecha_creado DESC), '[]'::jsonb)
        FROM peregrinaciones.abonos b WHERE b.id_inscripcion = p_inscripcion AND b.estado = 'VIGENTE'
    $$;

    -- Lo que muestra la página del viaje: si recibe ayuda y becas, el total de becas y las cuentas para donar.
    CREATE FUNCTION peregrinaciones.f_apoyos_abiertos(v peregrinaciones.viajes) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT v.estado IN ('ABIERTA', 'CERRADA') AND current_date <= v.fecha_salida AND peregrinaciones.f_suspension(v.id_viaje) IS NULL
    $$;
    CREATE FUNCTION peregrinaciones.f_cuentas_donacion(p_viaje integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cuenta, 'nombre', c.nombre, 'banco', COALESCE(cc.banco, c.banco), 'numero', COALESCE(cc.numero, c.numero), 'titular', c.titular,
               'moneda', peregrinaciones.f_moneda(c.id_moneda), 'tiene_qr', COALESCE(cc.qr_archivo, c.qr_archivo) IS NOT NULL) ORDER BY c.nombre), '[]'::jsonb)
        FROM peregrinaciones.cuentas c LEFT JOIN contabilidad.cuentas cc ON cc.id_cuenta = c.id_cuenta_contable
       WHERE c.id_viaje = p_viaje AND c.tipo = 'BANCO' AND c.para_pagos AND c.estado = 'ACTIVA'
    $$;
    CREATE FUNCTION peregrinaciones.f_apoyos_publico(p_viaje integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('ayuda', v.ayuda_publica AND peregrinaciones.f_apoyos_abiertos(v), 'becas', v.becas_publica AND peregrinaciones.f_apoyos_abiertos(v),
               'becas_reunido', CASE WHEN v.becas_publica THEN (SELECT COALESCE(sum(f.monto), 0) FROM peregrinaciones.fondo_movimientos f WHERE f.id_viaje = v.id_viaje AND f.fondo = 'BECAS' AND f.monto > 0) END,
               'becas_otorgadas', CASE WHEN v.becas_publica THEN (SELECT count(DISTINCT b.id_inscripcion) FROM peregrinaciones.abonos b JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = b.id_inscripcion
                                                                  WHERE i.id_viaje = v.id_viaje AND b.origen = 'BECA' AND b.estado = 'VIGENTE') END,
               'cuentas', CASE WHEN v.becas_publica AND peregrinaciones.f_apoyos_abiertos(v) THEN peregrinaciones.f_cuentas_donacion(v.id_viaje) END)
        FROM peregrinaciones.viajes v WHERE v.id_viaje = p_viaje
    $$;
  `);

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- público: ayuda y becas
    -- Quien quiere ayudar escribe el código del participante y su correo. Recibe un enlace por correo; la página no muestra a nadie.
    CREATE FUNCTION peregrinaciones.f_iniciar_ayuda(p_viaje varchar, p_participante varchar, p_correo text, p_ip inet) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v peregrinaciones.viajes%ROWTYPE;
      i peregrinaciones.inscripciones%ROWTYPE;
      v_correo text := lower(btrim(COALESCE(p_correo, '')));
      v_token varchar := encode(extensiones.gen_random_bytes(24), 'hex');
    BEGIN
      SELECT * INTO v FROM peregrinaciones.viajes WHERE codigo = upper(p_viaje) AND publica;
      IF v.id_viaje IS NULL OR NOT v.ayuda_publica OR NOT peregrinaciones.f_apoyos_abiertos(v) THEN ${error("'Este viaje no está recibiendo ayudas'")}; END IF;
      IF NOT COALESCE(parametricas.f_correo_valido(v_correo), false) OR length(v_correo) > 200 THEN ${error("'Indique un correo válido'")}; END IF;
      IF p_ip IS NOT NULL AND (SELECT count(*) FROM peregrinaciones.aportes WHERE ip = p_ip AND fecha_creado > now() - interval '1 hour') >= 10 THEN
        ${error("'Recibimos varias solicitudes desde esta conexión. Intente más tarde'")};
      END IF;
      SELECT * INTO i FROM peregrinaciones.inscripciones WHERE id_viaje = v.id_viaje AND codigo = upper(btrim(COALESCE(p_participante, ''))) AND estado = 'INSCRITA';
      IF i.id_inscripcion IS NULL THEN ${error("'No encontramos a un participante con ese código en este viaje'")}; END IF;
      IF peregrinaciones.f_cupo_ayuda(i.id_inscripcion) <= 0 THEN
        ${error("'Esta persona ya tiene cubierto lo que necesita' || CASE WHEN v.becas_publica THEN '. Puede apoyar a otros con una beca' ELSE '' END")};
      END IF;
      INSERT INTO peregrinaciones.aportes (id_viaje, destino, id_inscripcion, token, correo, ip, vence, estado, transaccion)
      VALUES (v.id_viaje, 'AYUDA', i.id_inscripcion, v_token, v_correo, p_ip, now() + interval '7 days', 'INICIADO', 'INICIAR_AYUDA');
      RETURN jsonb_build_object('token', v_token, 'correo', v_correo, 'viaje', v.titulo, 'participante', peregrinaciones.f_nombre_inscrito(i),
                                'mensaje', 'Le enviamos un correo con el nombre de la persona y cómo hacer su aporte');
    END $$;

    CREATE FUNCTION peregrinaciones.f_aporte_publico(p_token varchar) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('viaje', v.titulo, 'codigo_viaje', v.codigo, 'organiza', pa.nombre, 'moneda', peregrinaciones.f_moneda(v.id_moneda),
               'participante', peregrinaciones.f_nombre_inscrito(i), 'cupo', peregrinaciones.f_cupo_ayuda(i.id_inscripcion), 'estado', a.estado,
               'abierto', a.estado = 'INICIADO' AND a.vence > now() AND peregrinaciones.f_apoyos_abiertos(v) AND v.ayuda_publica,
               'cuentas', peregrinaciones.f_cuentas_donacion(v.id_viaje))
        FROM peregrinaciones.aportes a JOIN peregrinaciones.viajes v ON v.id_viaje = a.id_viaje JOIN parroquia.parroquias pa ON pa.id_parroquia = v.id_parroquia
        JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = a.id_inscripcion
       WHERE a.token = p_token AND a.destino = 'AYUDA'
    $$;

    -- QR de una cuenta para donar: por el enlace de una ayuda o, para becas, por el código del viaje.
    CREATE FUNCTION peregrinaciones.f_qr_donacion(p_token varchar, p_viaje varchar, p_cuenta integer) RETURNS TABLE (archivo varchar, tipo varchar, contable boolean, id_parroquia integer)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(cc.qr_archivo, c.qr_archivo), COALESCE(cc.qr_tipo, c.qr_tipo), cc.id_cuenta IS NOT NULL, v.id_parroquia
        FROM peregrinaciones.cuentas c JOIN peregrinaciones.viajes v ON v.id_viaje = c.id_viaje LEFT JOIN contabilidad.cuentas cc ON cc.id_cuenta = c.id_cuenta_contable
       WHERE c.id_cuenta = p_cuenta AND c.tipo = 'BANCO' AND c.para_pagos AND c.estado = 'ACTIVA' AND COALESCE(cc.qr_archivo, c.qr_archivo) IS NOT NULL
         AND ((p_token IS NOT NULL AND EXISTS (SELECT 1 FROM peregrinaciones.aportes a WHERE a.token = p_token AND a.id_viaje = v.id_viaje))
              OR (p_viaje IS NOT NULL AND v.codigo = upper(p_viaje) AND v.publica AND v.becas_publica))
    $$;

    -- Valida y guarda el comprobante de un aporte (de una ayuda iniciada o de una donación a becas).
    CREATE FUNCTION peregrinaciones.f_validar_aporte(v peregrinaciones.viajes, j jsonb) RETURNS void
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF length(btrim(COALESCE(j ->> 'nombre', ''))) NOT BETWEEN 3 AND 120 THEN ${error("'Indique su nombre'")}; END IF;
      IF NOT EXISTS (SELECT 1 FROM peregrinaciones.cuentas WHERE id_cuenta = NULLIF(j ->> 'id_cuenta', '')::integer AND id_viaje = v.id_viaje AND tipo = 'BANCO' AND para_pagos AND estado = 'ACTIVA') THEN
        ${error("'Elija la cuenta a la que depositó'")};
      END IF;
      IF COALESCE(j ->> 'monto', '') !~ ${MONTO} OR (j ->> 'monto')::numeric <= 0 THEN ${error("'Indique el monto que depositó'")}; END IF;
      IF NULLIF(j ->> 'archivo', '') IS NULL THEN ${error("'Suba el comprobante del depósito'")}; END IF;
    END $$;

    CREATE FUNCTION peregrinaciones.f_enviar_ayuda(p_token varchar, j jsonb) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      a peregrinaciones.aportes%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      v_version integer;
    BEGIN
      SELECT * INTO a FROM peregrinaciones.aportes WHERE token = p_token AND destino = 'AYUDA' FOR UPDATE;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = a.id_viaje;
      IF a.id_aporte IS NULL OR a.estado <> 'INICIADO' OR a.vence < now() OR NOT v.ayuda_publica OR NOT peregrinaciones.f_apoyos_abiertos(v) THEN
        ${error("'Este enlace ya no está disponible. Pida otro desde la página del viaje'")};
      END IF;
      PERFORM peregrinaciones.f_validar_aporte(v, j);
      v_version := parroquia.f_version_escritura(v.id_parroquia);
      UPDATE peregrinaciones.aportes SET version_clave = v_version,
             nombre_cif = extensiones.pgp_sym_encrypt(btrim(j ->> 'nombre'), parroquia.f_clave_interna(v.id_parroquia, v_version), '${PGP}'),
             anonimo = COALESCE((j ->> 'anonimo')::boolean, false), id_cuenta = (j ->> 'id_cuenta')::integer, monto = (j ->> 'monto')::numeric,
             comprobante_archivo = j ->> 'archivo', comprobante_tipo = j ->> 'tipo', estado = 'ENVIADO', transaccion = 'ENVIAR_APORTE', fecha_modificado = now()
       WHERE id_aporte = a.id_aporte;
      RETURN peregrinaciones.f_datos_aviso_aporte(a.id_aporte) || jsonb_build_object('mensaje', '¡Gracias! Avisamos a la persona y a la organización. Le escribiremos cuando confirmen su aporte');
    END $$;

    CREATE FUNCTION peregrinaciones.f_donar_becas(p_viaje varchar, j jsonb, p_ip inet) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v peregrinaciones.viajes%ROWTYPE;
      v_correo text := lower(btrim(COALESCE(j ->> 'correo', '')));
      v_version integer;
      v_id integer;
    BEGIN
      SELECT * INTO v FROM peregrinaciones.viajes WHERE codigo = upper(p_viaje) AND publica;
      IF v.id_viaje IS NULL OR NOT v.becas_publica OR NOT peregrinaciones.f_apoyos_abiertos(v) THEN ${error("'Este viaje no está recibiendo donaciones para becas'")}; END IF;
      IF NOT COALESCE(parametricas.f_correo_valido(v_correo), false) OR length(v_correo) > 200 THEN ${error("'Indique un correo válido'")}; END IF;
      IF p_ip IS NOT NULL AND (SELECT count(*) FROM peregrinaciones.aportes WHERE ip = p_ip AND fecha_creado > now() - interval '1 hour') >= 10 THEN
        ${error("'Recibimos varias donaciones desde esta conexión. Intente más tarde'")};
      END IF;
      PERFORM peregrinaciones.f_validar_aporte(v, j);
      v_version := parroquia.f_version_escritura(v.id_parroquia);
      INSERT INTO peregrinaciones.aportes (id_viaje, destino, token, correo, version_clave, nombre_cif, anonimo, id_cuenta, monto, comprobante_archivo, comprobante_tipo, ip, estado, transaccion)
      VALUES (v.id_viaje, 'BECAS', encode(extensiones.gen_random_bytes(24), 'hex'), v_correo, v_version,
              extensiones.pgp_sym_encrypt(btrim(j ->> 'nombre'), parroquia.f_clave_interna(v.id_parroquia, v_version), '${PGP}'), COALESCE((j ->> 'anonimo')::boolean, false),
              (j ->> 'id_cuenta')::integer, (j ->> 'monto')::numeric, j ->> 'archivo', j ->> 'tipo', p_ip, 'ENVIADO', 'DONAR_BECAS')
      RETURNING id_aporte INTO v_id;
      RETURN peregrinaciones.f_datos_aviso_aporte(v_id) || jsonb_build_object('mensaje', '¡Gracias por apoyar con becas! Le escribiremos cuando la organización confirme su donación');
    END $$;

    -- Datos para los correos de un aporte: al donante, al participante y a quienes lo confirman.
    CREATE FUNCTION peregrinaciones.f_datos_aviso_aporte(p_aporte integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('destino', a.destino, 'estado', a.estado, 'correo', a.correo, 'donante', peregrinaciones.f_donante(a), 'anonimo', a.anonimo,
               'monto', a.monto, 'moneda', peregrinaciones.f_moneda(c.id_moneda), 'monto_viaje', a.monto_viaje, 'abonado', a.abonado, 'excedente', a.excedente,
               'moneda_viaje', peregrinaciones.f_moneda(v.id_moneda), 'motivo', a.motivo, 'viaje', v.titulo, 'organiza', pa.nombre,
               'participante', (SELECT peregrinaciones.f_nombre_inscrito(i) FROM peregrinaciones.inscripciones i WHERE i.id_inscripcion = a.id_inscripcion),
               'correo_participante', (SELECT COALESCE(u.correo::text, i.correo) FROM peregrinaciones.inscripciones i LEFT JOIN workflow.wf_usuario u ON u.id_usuario = i.id_usuario
                                        WHERE i.id_inscripcion = a.id_inscripcion),
               'equipo', (SELECT COALESCE(jsonb_agg(DISTINCT u.correo), '[]'::jsonb) FROM peregrinaciones.equipo e JOIN workflow.wf_usuario u ON u.id_usuario = e.id_usuario
                           WHERE e.id_viaje = v.id_viaje AND e.estado = 'ACTIVO'
                             AND (e.funcion = 'ORGANIZADOR' OR e.id_delegacion = (SELECT i.id_delegacion FROM peregrinaciones.inscripciones i WHERE i.id_inscripcion = a.id_inscripcion))))
        FROM peregrinaciones.aportes a JOIN peregrinaciones.viajes v ON v.id_viaje = a.id_viaje JOIN parroquia.parroquias pa ON pa.id_parroquia = v.id_parroquia
        LEFT JOIN peregrinaciones.cuentas c ON c.id_cuenta = a.id_cuenta
       WHERE a.id_aporte = p_aporte
    $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_datos_aviso_aporte(integer) FROM PUBLIC, pc_app;
    CREATE FUNCTION peregrinaciones.f_aviso_aporte(p_aporte integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT peregrinaciones.f_datos_aviso_aporte(a.id_aporte) FROM peregrinaciones.aportes a JOIN peregrinaciones.viajes v ON v.id_viaje = a.id_viaje
       WHERE a.id_aporte = p_aporte AND v.id_parroquia = workflow.f_ctx_parroquia() AND peregrinaciones.f_rol_en(v.id_viaje) IS NOT NULL
    $$;

    CREATE FUNCTION peregrinaciones.f_comprobante_aporte(p_aporte integer) RETURNS TABLE (archivo varchar, tipo varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT a.comprobante_archivo, a.comprobante_tipo FROM peregrinaciones.aportes a JOIN peregrinaciones.viajes v ON v.id_viaje = a.id_viaje
       WHERE a.id_aporte = p_aporte AND a.comprobante_archivo IS NOT NULL AND v.id_parroquia = workflow.f_ctx_parroquia()
         AND (peregrinaciones.f_maneja(v.id_viaje) OR peregrinaciones.f_rol_en(v.id_viaje) = 'CONSULTA'
              OR (a.destino = 'AYUDA' AND peregrinaciones.f_maneja_delegacion(v.id_viaje, (SELECT i.id_delegacion FROM peregrinaciones.inscripciones i WHERE i.id_inscripcion = a.id_inscripcion))))
    $$;
    CREATE FUNCTION peregrinaciones.f_comprobante_registro(p_registro integer) RETURNS TABLE (archivo varchar, tipo varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT r.comprobante_archivo, r.comprobante_tipo FROM peregrinaciones.actividad_registros r JOIN peregrinaciones.actividades x ON x.id_actividad = r.id_actividad
        JOIN peregrinaciones.viajes v ON v.id_viaje = x.id_viaje
       WHERE r.id_registro = p_registro AND r.comprobante_archivo IS NOT NULL AND v.id_parroquia = workflow.f_ctx_parroquia()
         AND (peregrinaciones.f_rol_en(v.id_viaje) IN ('GESTION', 'ORGANIZADOR', 'CONSULTA', 'COORDINADOR') OR r.id_creado_por = workflow.f_ctx_usuario())
    $$;
  `);

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- lo que ve el equipo
    CREATE FUNCTION peregrinaciones.f_apoyos(p_viaje integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v peregrinaciones.viajes%ROWTYPE;
      v_rol varchar := peregrinaciones.f_rol_en(p_viaje);
      v_mis integer[];
      v_todas boolean;
      v_maneja boolean;
      v_activo boolean;
    BEGIN
      IF v_rol IS NULL OR v_rol = 'AGENCIA' OR peregrinaciones.f_suspension(p_viaje) = 'DEFINITIVA' THEN RETURN NULL; END IF;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = p_viaje;
      SELECT array_agg(e.id_delegacion) INTO v_mis FROM peregrinaciones.equipo e WHERE e.id_viaje = p_viaje AND e.id_usuario = workflow.f_ctx_usuario() AND e.estado = 'ACTIVO' AND e.funcion = 'COORDINADOR';
      v_todas := v_rol IN ('GESTION', 'ORGANIZADOR', 'CONSULTA');
      v_maneja := v_rol IN ('GESTION', 'ORGANIZADOR');
      v_activo := peregrinaciones.f_suspension(p_viaje) IS NULL AND current_date <= peregrinaciones.f_ventana(p_viaje) AND v.estado <> 'BORRADOR';
      RETURN jsonb_build_object(
        'hoy', current_date, 'creado', v.fecha_creado::date, 'fecha_regreso', v.fecha_regreso, 'moneda', peregrinaciones.f_moneda(v.id_moneda), 'id_moneda', v.id_moneda,
        'ayuda_publica', v.ayuda_publica, 'becas_publica', v.becas_publica, 'tope_ayuda', v.tope_ayuda, 'abiertos', peregrinaciones.f_apoyos_abiertos(v),
        'maneja', v_maneja AND v_activo, 'activo', v_activo,
        'puede_configurar', v_maneja AND NOT peregrinaciones.f_solo_consulta(p_viaje) AND v.estado IN ('BORRADOR', 'ABIERTA', 'CERRADA'),
        'fondos', jsonb_build_object('COMUN', peregrinaciones.f_fondo(p_viaje, 'COMUN'), 'BECAS', peregrinaciones.f_fondo(p_viaje, 'BECAS')),
        'movimientos_fondo', CASE WHEN v_todas THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('fondo', f.fondo, 'monto', f.monto, 'origen', f.origen, 'descripcion', f.descripcion, 'fecha', f.fecha_creado)
                                                                    ORDER BY f.fecha_creado DESC), '[]'::jsonb) FROM peregrinaciones.fondo_movimientos f WHERE f.id_viaje = p_viaje) END,
        'cuentas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cuenta, 'nombre', c.nombre, 'id_moneda', c.id_moneda, 'moneda', peregrinaciones.f_moneda(c.id_moneda),
                                                                 'saldo', peregrinaciones.f_saldo_cuenta(c.id_cuenta), 'contable', c.id_cuenta_contable IS NOT NULL) ORDER BY c.nombre), '[]'::jsonb)
                      FROM peregrinaciones.cuentas c WHERE c.id_viaje = p_viaje AND c.estado = 'ACTIVA' AND peregrinaciones.f_usa_cuenta(c.id_cuenta)),
        'tipos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', h.id_clasificador, 'nombre', h.nombre) ORDER BY h.orden, h.nombre), '[]'::jsonb)
                    FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                   WHERE g.codigo = 'TIPO_ACTIVIDAD_VIAJE' AND g.id_padre IS NULL AND h.estado = 'ACTIVO' AND (h.id_parroquia IS NULL OR h.id_parroquia = v.id_parroquia)),
        'inscritos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', i.id_inscripcion, 'nombre', peregrinaciones.f_nombre_inscrito(i), 'codigo', i.codigo, 'delegacion', d.nombre,
                                                                   'falta', peregrinaciones.f_falta(i.id_inscripcion), 'cupo_ayuda', peregrinaciones.f_cupo_ayuda(i.id_inscripcion),
                                                                   'abonos', peregrinaciones.f_abonos_json(i.id_inscripcion, false)) ORDER BY peregrinaciones.f_nombre_inscrito(i)), '[]'::jsonb)
                        FROM peregrinaciones.inscripciones i LEFT JOIN peregrinaciones.delegaciones d ON d.id_delegacion = i.id_delegacion
                       WHERE i.id_viaje = p_viaje AND i.estado = 'INSCRITA' AND (v_todas OR i.id_delegacion = ANY (v_mis))),
        'aportes', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id_aporte, 'destino', a.destino, 'participante', peregrinaciones.f_nombre_inscrito(i), 'donante', peregrinaciones.f_donante(a),
                                                                 'anonimo', a.anonimo, 'correo', a.correo, 'cuenta', c.nombre, 'moneda', peregrinaciones.f_moneda(c.id_moneda), 'misma_moneda', c.id_moneda = v.id_moneda,
                                                                 'monto', a.monto, 'monto_viaje', a.monto_viaje, 'abonado', a.abonado, 'excedente', a.excedente, 'excedente_destino', a.excedente_destino,
                                                                 'cupo', CASE WHEN a.id_inscripcion IS NOT NULL THEN peregrinaciones.f_cupo_ayuda(a.id_inscripcion) END,
                                                                 'tiene_comprobante', a.comprobante_archivo IS NOT NULL, 'fecha', COALESCE(a.fecha_modificado, a.fecha_creado), 'motivo', a.motivo,
                                                                 'estado', a.estado, 'estado_descripcion', s.descripcion, 'estado_tono', s.tono,
                                                                 'puede_resolver', v_maneja AND v_activo AND a.excedente_destino = 'PENDIENTE',
                                                                 'acciones', CASE WHEN v_activo AND (v_maneja OR (a.destino = 'AYUDA' AND i.id_delegacion = ANY (v_mis))) THEN ${acciones('APORTES_VIAJE', 'a.estado')} ELSE '[]'::jsonb END)
                                              ORDER BY a.estado <> 'ENVIADO', a.excedente_destino IS DISTINCT FROM 'PENDIENTE', COALESCE(a.fecha_modificado, a.fecha_creado) DESC), '[]'::jsonb)
                      FROM peregrinaciones.aportes a LEFT JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = a.id_inscripcion LEFT JOIN peregrinaciones.cuentas c ON c.id_cuenta = a.id_cuenta
                      JOIN workflow.wf_estados s ON s.tabla = 'APORTES_VIAJE' AND s.estado = a.estado
                     WHERE a.id_viaje = p_viaje AND a.estado <> 'INICIADO' AND (v_todas OR i.id_delegacion = ANY (v_mis))),
        'actividades', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id_actividad, 'titulo', x.titulo, 'tipo', x.tipo, 'tipo_nombre', h.nombre, 'descripcion', x.descripcion, 'fecha', x.fecha,
                                                                     'reparto', x.reparto, 'motivo', x.motivo, 'estado', x.estado, 'estado_descripcion', s.descripcion, 'estado_tono', s.tono,
                                                                     'ingresos', peregrinaciones.f_actividad_total(x.id_actividad, 'INGRESO'), 'gastos', peregrinaciones.f_actividad_total(x.id_actividad, 'GASTO'),
                                                                     'miembros', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id_inscripcion', m.id_inscripcion, 'nombre', peregrinaciones.f_nombre_inscrito(i),
                                                                                    'responsable', m.responsable) ORDER BY m.responsable DESC, peregrinaciones.f_nombre_inscrito(i)), '[]'::jsonb)
                                                                                    FROM peregrinaciones.actividad_miembros m JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = m.id_inscripcion
                                                                                   WHERE m.id_actividad = x.id_actividad),
                                                                     'registros', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', r.id_registro, 'tipo', r.tipo, 'monto', r.monto, 'descripcion', r.descripcion,
                                                                                    'fecha', r.fecha, 'cuenta', c.nombre, 'motivo', r.motivo, 'tiene_comprobante', r.comprobante_archivo IS NOT NULL,
                                                                                    'por', u.nombres || ' ' || u.apellidos, 'estado', r.estado, 'estado_descripcion', s2.descripcion, 'estado_tono', s2.tono,
                                                                                    'acciones', CASE WHEN v_maneja AND v_activo THEN ${acciones('REGISTROS_ACTIVIDAD', 'r.estado')} ELSE '[]'::jsonb END)
                                                                                    ORDER BY r.estado <> 'DECLARADO', r.fecha DESC, r.id_registro DESC), '[]'::jsonb)
                                                                                    FROM peregrinaciones.actividad_registros r LEFT JOIN peregrinaciones.cuentas c ON c.id_cuenta = r.id_cuenta
                                                                                    LEFT JOIN workflow.wf_usuario u ON u.id_usuario = r.id_creado_por
                                                                                    JOIN workflow.wf_estados s2 ON s2.tabla = 'REGISTROS_ACTIVIDAD' AND s2.estado = r.estado
                                                                                   WHERE r.id_actividad = x.id_actividad),
                                                                     'acciones', CASE WHEN v_maneja AND v_activo THEN ${acciones('ACTIVIDADES_VIAJE', 'x.estado')} ELSE '[]'::jsonb END)
                                                  ORDER BY x.estado <> 'ABIERTA', x.fecha DESC), '[]'::jsonb)
                          FROM peregrinaciones.actividades x JOIN parametricas.par_clasificador h ON h.id_clasificador = x.tipo
                          JOIN workflow.wf_estados s ON s.tabla = 'ACTIVIDADES_VIAJE' AND s.estado = x.estado
                         WHERE x.id_viaje = p_viaje));
    END $$;

    CREATE FUNCTION peregrinaciones.f_actividad_total(p_actividad integer, p_tipo text) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(sum(monto), 0) FROM peregrinaciones.actividad_registros WHERE id_actividad = p_actividad AND tipo = p_tipo AND estado = 'CONFIRMADO'
    $$;

    -- Lo que ve el participante: su código para pedir ayuda y las actividades de las que es parte.
    CREATE FUNCTION peregrinaciones.f_mis_apoyos() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'id_inscripcion', i.id_inscripcion, 'codigo', i.codigo, 'codigo_viaje', v.codigo, 'moneda', peregrinaciones.f_moneda(v.id_moneda),
               'ayuda', v.ayuda_publica AND v.publica AND peregrinaciones.f_apoyos_abiertos(v) AND i.estado = 'INSCRITA', 'cupo_ayuda', peregrinaciones.f_cupo_ayuda(i.id_inscripcion),
               'actividades', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id_actividad, 'titulo', x.titulo, 'fecha', x.fecha, 'responsable', m.responsable, 'estado', x.estado,
                                                                           'estado_descripcion', s.descripcion, 'estado_tono', s.tono,
                                                                           'ingresos', peregrinaciones.f_actividad_total(x.id_actividad, 'INGRESO'), 'gastos', peregrinaciones.f_actividad_total(x.id_actividad, 'GASTO'),
                                                                           'puede_declarar', m.responsable AND x.estado = 'ABIERTA' AND NOT peregrinaciones.f_solo_consulta(v.id_viaje),
                                                                           'mis_registros', (SELECT COALESCE(jsonb_agg(jsonb_build_object('tipo', r.tipo, 'monto', r.monto, 'descripcion', r.descripcion, 'fecha', r.fecha,
                                                                                                'motivo', r.motivo, 'estado_descripcion', s2.descripcion, 'estado_tono', s2.tono) ORDER BY r.id_registro DESC), '[]'::jsonb)
                                                                                               FROM peregrinaciones.actividad_registros r JOIN workflow.wf_estados s2 ON s2.tabla = 'REGISTROS_ACTIVIDAD' AND s2.estado = r.estado
                                                                                              WHERE r.id_actividad = x.id_actividad AND r.id_creado_por = workflow.f_ctx_usuario())) ORDER BY x.fecha DESC), '[]'::jsonb)
                                FROM peregrinaciones.actividad_miembros m JOIN peregrinaciones.actividades x ON x.id_actividad = m.id_actividad
                                JOIN workflow.wf_estados s ON s.tabla = 'ACTIVIDADES_VIAJE' AND s.estado = x.estado
                               WHERE m.id_inscripcion = i.id_inscripcion AND x.estado <> 'CANCELADA')) ORDER BY v.fecha_salida DESC), '[]'::jsonb)
        FROM peregrinaciones.inscripciones i JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje
       WHERE peregrinaciones.f_habilitado() AND v.id_parroquia = workflow.f_ctx_parroquia() AND i.id_usuario = workflow.f_ctx_usuario() AND i.estado IN ('INSCRITA', 'RETIRADA')
         AND peregrinaciones.f_suspension(v.id_viaje) IS DISTINCT FROM 'DEFINITIVA'
    $$;
  `);

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- configuración
    CREATE PROCEDURE peregrinaciones.p_gestion_apoyos(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v peregrinaciones.viajes%ROWTYPE;
    BEGIN
      IF j ->> 'transaccion' <> 'CONFIGURAR_APOYOS' THEN ${DENEGADO} END IF;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = NULLIF(j ->> 'id', '')::integer AND id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE;
      IF v.id_viaje IS NULL OR workflow.f_obtener_siguiente_estado(v.estado, 'CONFIGURAR_APOYOS', 'VIAJES') IS NULL OR NOT peregrinaciones.f_maneja(v.id_viaje) THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_solo_consulta(v.id_viaje) THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;
      IF NULLIF(j ->> 'tope_ayuda', '') IS NOT NULL AND ((j ->> 'tope_ayuda') !~ ${MONTO} OR (j ->> 'tope_ayuda')::numeric <= 0) THEN notificacion := 'Revise el tope de ayuda por persona'; RETURN; END IF;
      IF (COALESCE((j ->> 'ayuda_publica')::boolean, false) OR COALESCE((j ->> 'becas_publica')::boolean, false)) AND NOT v.publica THEN
        notificacion := 'Publique el viaje para recibir ayudas y becas desde su página'; RETURN;
      END IF;
      IF (COALESCE((j ->> 'ayuda_publica')::boolean, false) OR COALESCE((j ->> 'becas_publica')::boolean, false))
         AND NOT EXISTS (SELECT 1 FROM peregrinaciones.cuentas WHERE id_viaje = v.id_viaje AND tipo = 'BANCO' AND para_pagos AND estado = 'ACTIVA') THEN
        notificacion := 'Cree primero una cuenta de banco para pagos: ahí depositan quienes ayudan'; RETURN;
      END IF;
      UPDATE peregrinaciones.viajes SET ayuda_publica = COALESCE((j ->> 'ayuda_publica')::boolean, false), becas_publica = COALESCE((j ->> 'becas_publica')::boolean, false),
             tope_ayuda = NULLIF(j ->> 'tope_ayuda', '')::numeric, transaccion = 'CONFIGURAR_APOYOS', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_viaje = v.id_viaje;
      datoadicional := v.id_viaje; correcto := true; codigoresultado := 200; notificacion := 'Ayuda y becas guardadas';
    END $procedure$;

    -- ---------------------------------------------------------------- aportes
    CREATE PROCEDURE peregrinaciones.p_gestion_aporte(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      a peregrinaciones.aportes%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      c peregrinaciones.cuentas%ROWTYPE;
      i peregrinaciones.inscripciones%ROWTYPE;
      v_sig varchar;
      v_viaje numeric;
      v_abono numeric;
      v_monto numeric;
      v_destino text := j ->> 'destino';
    BEGIN
      SELECT x.* INTO a FROM peregrinaciones.aportes x JOIN peregrinaciones.viajes w ON w.id_viaje = x.id_viaje
       WHERE x.id_aporte = NULLIF(j ->> 'id', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF x;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = a.id_viaje;
      SELECT * INTO i FROM peregrinaciones.inscripciones WHERE id_inscripcion = a.id_inscripcion;
      SELECT * INTO c FROM peregrinaciones.cuentas WHERE id_cuenta = a.id_cuenta;
      IF a.id_aporte IS NULL THEN ${DENEGADO} END IF;
      IF NOT (peregrinaciones.f_maneja(v.id_viaje) OR (v_tr <> 'RESOLVER_EXCEDENTE' AND a.destino = 'AYUDA' AND peregrinaciones.f_maneja_delegacion(v.id_viaje, i.id_delegacion))) THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_suspension(v.id_viaje) IS NOT NULL THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;
      IF current_date > peregrinaciones.f_ventana(v.id_viaje) THEN notificacion := 'Ya pasó el plazo para registrar movimientos de este viaje'; RETURN; END IF;

      -- Lo que pasó el tope: al fondo común, a becas o de vuelta al donante.
      IF v_tr = 'RESOLVER_EXCEDENTE' THEN
        IF a.excedente_destino IS DISTINCT FROM 'PENDIENTE' THEN notificacion := 'Este aporte no tiene excedente por decidir'; RETURN; END IF;
        IF v_destino IN ('COMUN', 'BECAS') THEN
          PERFORM peregrinaciones.f_al_fondo(v.id_viaje, v_destino, a.excedente, 'EXCEDENTE', a.id_aporte, 'Excedente de una ayuda');
        ELSIF v_destino = 'DEVOLVER' THEN
          SELECT * INTO c FROM peregrinaciones.cuentas WHERE id_cuenta = NULLIF(j ->> 'id_cuenta', '')::integer AND id_viaje = v.id_viaje AND estado = 'ACTIVA';
          IF c.id_cuenta IS NULL OR NOT peregrinaciones.f_usa_cuenta(c.id_cuenta) THEN notificacion := 'Elija la cuenta de donde sale la devolución'; RETURN; END IF;
          IF c.id_moneda = v.id_moneda THEN v_monto := a.excedente;
          ELSE
            IF COALESCE(j ->> 'monto', '') !~ ${MONTO} OR (j ->> 'monto')::numeric <= 0 THEN notificacion := format('La cuenta es en %s: indique cuánto sale de ella', peregrinaciones.f_moneda(c.id_moneda)); RETURN; END IF;
            v_monto := (j ->> 'monto')::numeric;
          END IF;
          IF c.id_cuenta_contable IS NULL AND peregrinaciones.f_saldo_cuenta(c.id_cuenta) < v_monto THEN notificacion := 'La cuenta no tiene saldo suficiente'; RETURN; END IF;
          IF peregrinaciones.f_mes_cerrado(ARRAY[c.id_cuenta], current_date) THEN notificacion := 'Este mes ya está cerrado en Contabilidad'; RETURN; END IF;
          PERFORM peregrinaciones.f_mover(v.id_viaje, 'GASTO', current_date, c.id_cuenta, NULL, v_monto, NULL, NULL, 'Devolución del excedente de una ayuda', NULL, 'DEVOLUCION', a.id_aporte);
          v_destino := 'DEVUELTO';
        ELSE notificacion := 'Elija qué se hace con el excedente'; RETURN;
        END IF;
        UPDATE peregrinaciones.aportes SET excedente_destino = v_destino, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_aporte = a.id_aporte;
        datoadicional := a.id_aporte; correcto := true; codigoresultado := 200;
        notificacion := CASE v_destino WHEN 'COMUN' THEN 'El excedente pasó al fondo común' WHEN 'BECAS' THEN 'El excedente pasó al fondo de becas' ELSE 'Excedente devuelto al donante' END; RETURN;
      END IF;

      v_sig := workflow.f_obtener_siguiente_estado(a.estado, v_tr, 'APORTES_VIAJE');
      IF v_sig IS NULL THEN ${DENEGADO} END IF;
      IF v_tr = 'RECHAZAR_APORTE' THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
        UPDATE peregrinaciones.aportes SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_aporte = a.id_aporte;
        datoadicional := a.id_aporte; correcto := true; codigoresultado := 200; notificacion := 'Aporte rechazado: se avisa a quien lo envió'; RETURN;
      END IF;

      -- Confirmar: entra a la cuenta; la ayuda se abona hasta su cupo y el resto queda como excedente; la beca va al fondo.
      IF c.id_moneda = v.id_moneda THEN v_viaje := a.monto;
      ELSE
        IF COALESCE(j ->> 'monto_viaje', '') !~ ${MONTO} OR (j ->> 'monto_viaje')::numeric <= 0 THEN
          notificacion := format('El aporte es en %s: indique cuánto vale en %s según el cambio real', peregrinaciones.f_moneda(c.id_moneda), peregrinaciones.f_moneda(v.id_moneda)); RETURN;
        END IF;
        v_viaje := (j ->> 'monto_viaje')::numeric;
      END IF;
      IF peregrinaciones.f_mes_cerrado(ARRAY[c.id_cuenta], current_date) THEN notificacion := 'Este mes ya está cerrado en Contabilidad'; RETURN; END IF;
      PERFORM peregrinaciones.f_mover(v.id_viaje, 'INGRESO', current_date, c.id_cuenta, NULL, a.monto, NULL, NULL,
                                      CASE WHEN a.destino = 'AYUDA' THEN 'Ayuda para ' || peregrinaciones.f_nombre_inscrito(i) ELSE 'Donación para becas' END, NULL, 'APORTE', a.id_aporte);
      IF a.destino = 'AYUDA' THEN
        v_abono := CASE WHEN i.estado = 'INSCRITA' THEN LEAST(v_viaje, peregrinaciones.f_cupo_ayuda(i.id_inscripcion)) ELSE 0 END;
        PERFORM peregrinaciones.f_abonar(i.id_inscripcion, 'AYUDA', a.id_aporte, v_abono, 'Ayuda');
        PERFORM peregrinaciones.f_revisar_confirmacion(i.id_inscripcion);
      ELSE
        v_abono := 0;
        PERFORM peregrinaciones.f_al_fondo(v.id_viaje, 'BECAS', v_viaje, 'APORTE', a.id_aporte, 'Donación para becas');
      END IF;
      UPDATE peregrinaciones.aportes SET estado = v_sig, transaccion = v_tr, monto_viaje = v_viaje, abonado = v_abono,
             excedente = CASE WHEN a.destino = 'AYUDA' THEN v_viaje - v_abono ELSE 0 END,
             excedente_destino = CASE WHEN a.destino = 'AYUDA' AND v_viaje > v_abono THEN 'PENDIENTE' END, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_aporte = a.id_aporte;
      datoadicional := a.id_aporte; correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN a.destino = 'BECAS' THEN 'Donación confirmada: entró al fondo de becas'
                           WHEN v_viaje > v_abono THEN format('Aporte confirmado: se abonaron %s y quedan %s de excedente por decidir', v_abono, v_viaje - v_abono)
                           ELSE 'Aporte confirmado y abonado a la cuenta del participante' END;
    END $procedure$;

    -- ---------------------------------------------------------------- fondos y abonos
    CREATE PROCEDURE peregrinaciones.p_gestion_fondo(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v peregrinaciones.viajes%ROWTYPE;
      i peregrinaciones.inscripciones%ROWTYPE;
      b peregrinaciones.abonos%ROWTYPE;
      v_fondo text := j ->> 'fondo';
      v_monto numeric;
    BEGIN
      IF v_tr = 'ASIGNAR_FONDO' THEN
        SELECT y.* INTO i FROM peregrinaciones.inscripciones y JOIN peregrinaciones.viajes w ON w.id_viaje = y.id_viaje
         WHERE y.id_inscripcion = NULLIF(j ->> 'id_inscripcion', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia();
      ELSIF v_tr = 'ANULAR_ABONO' THEN
        SELECT x.* INTO b FROM peregrinaciones.abonos x JOIN peregrinaciones.inscripciones y ON y.id_inscripcion = x.id_inscripcion JOIN peregrinaciones.viajes w ON w.id_viaje = y.id_viaje
         WHERE x.id_abono = NULLIF(j ->> 'id_abono', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF x;
        SELECT * INTO i FROM peregrinaciones.inscripciones WHERE id_inscripcion = b.id_inscripcion;
      ELSE ${DENEGADO}
      END IF;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = i.id_viaje;
      IF i.id_inscripcion IS NULL OR NOT peregrinaciones.f_maneja(v.id_viaje) THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_suspension(v.id_viaje) IS NOT NULL THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;
      IF current_date > peregrinaciones.f_ventana(v.id_viaje) THEN notificacion := 'Ya pasó el plazo para registrar movimientos de este viaje'; RETURN; END IF;

      IF v_tr = 'ASIGNAR_FONDO' THEN
        IF i.estado <> 'INSCRITA' THEN notificacion := 'La persona ya no está inscrita'; RETURN; END IF;
        IF v_fondo NOT IN ('COMUN', 'BECAS') THEN notificacion := 'Elija el fondo'; RETURN; END IF;
        IF COALESCE(j ->> 'monto', '') !~ ${MONTO} OR (j ->> 'monto')::numeric <= 0 THEN notificacion := 'Indique el monto'; RETURN; END IF;
        v_monto := (j ->> 'monto')::numeric;
        IF v_monto > peregrinaciones.f_fondo(v.id_viaje, v_fondo) THEN notificacion := format('El fondo sólo tiene %s', peregrinaciones.f_fondo(v.id_viaje, v_fondo)); RETURN; END IF;
        IF v_monto > peregrinaciones.f_falta(i.id_inscripcion) THEN notificacion := format('A esta persona sólo le falta %s', peregrinaciones.f_falta(i.id_inscripcion)); RETURN; END IF;
        IF length(COALESCE(j ->> 'descripcion', '')) > 300 THEN notificacion := 'El detalle puede tener hasta 300 caracteres'; RETURN; END IF;
        PERFORM peregrinaciones.f_abonar(i.id_inscripcion, CASE v_fondo WHEN 'BECAS' THEN 'BECA' ELSE 'FONDO' END, NULL, v_monto,
                                         COALESCE(NULLIF(btrim(j ->> 'descripcion'), ''), CASE v_fondo WHEN 'BECAS' THEN 'Beca' ELSE 'Del fondo común' END));
        PERFORM peregrinaciones.f_al_fondo(v.id_viaje, v_fondo, -v_monto, 'ASIGNACION', i.id_inscripcion, 'Asignado a ' || peregrinaciones.f_nombre_inscrito(i));
        PERFORM peregrinaciones.f_revisar_confirmacion(i.id_inscripcion);
        datoadicional := i.id_inscripcion; correcto := true; codigoresultado := 200;
        notificacion := CASE v_fondo WHEN 'BECAS' THEN 'Beca asignada' ELSE 'Asignado del fondo común' END; RETURN;
      END IF;

      -- Anular un abono: la ayuda vuelve como excedente por decidir; lo demás vuelve a su fondo.
      IF b.estado <> 'VIGENTE' THEN notificacion := 'El abono ya está anulado'; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
      UPDATE peregrinaciones.abonos SET estado = 'ANULADO', motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_abono = b.id_abono;
      IF b.origen = 'AYUDA' THEN
        UPDATE peregrinaciones.aportes SET abonado = abonado - b.monto, excedente = excedente + b.monto, excedente_destino = 'PENDIENTE', fecha_modificado = now() WHERE id_aporte = b.id_origen;
      ELSE
        PERFORM peregrinaciones.f_al_fondo(v.id_viaje, CASE b.origen WHEN 'BECA' THEN 'BECAS' ELSE 'COMUN' END, b.monto, 'ANULACION', b.id_abono, 'Anulado a ' || peregrinaciones.f_nombre_inscrito(i));
      END IF;
      PERFORM peregrinaciones.f_revisar_confirmacion(i.id_inscripcion);
      datoadicional := b.id_abono; correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN b.origen = 'AYUDA' THEN 'Abono anulado: queda como excedente de la ayuda, por decidir' ELSE 'Abono anulado: el monto vuelve al fondo' END;
    END $procedure$;
  `);

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- actividades
    CREATE PROCEDURE peregrinaciones.p_gestion_actividad(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      x peregrinaciones.actividades%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      v_sig varchar;
      v_fecha date;
      v_neto numeric;
      v_resto numeric;
      v_parte numeric;
      v_n integer;
      v_dar numeric;
      m record;
      v_id integer;
    BEGIN
      SELECT y.* INTO x FROM peregrinaciones.actividades y JOIN peregrinaciones.viajes w ON w.id_viaje = y.id_viaje
       WHERE y.id_actividad = NULLIF(j ->> 'id', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF y;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = COALESCE(x.id_viaje, NULLIF(j ->> 'id_viaje', '')::integer) AND id_parroquia = workflow.f_ctx_parroquia();
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(x.estado, 'INICIAL'), v_tr, 'ACTIVIDADES_VIAJE');
      IF v.id_viaje IS NULL OR v_sig IS NULL OR (x.id_actividad IS NULL) <> (v_tr = 'CREAR_ACTIVIDAD') OR NOT peregrinaciones.f_maneja(v.id_viaje) THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_suspension(v.id_viaje) IS NOT NULL THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;
      IF current_date > peregrinaciones.f_ventana(v.id_viaje) THEN notificacion := 'Ya pasó el plazo para registrar movimientos de este viaje'; RETURN; END IF;

      IF v_tr IN ('CREAR_ACTIVIDAD', 'EDITAR_ACTIVIDAD') THEN
        IF v.estado = 'BORRADOR' THEN notificacion := 'Abra las inscripciones antes de crear actividades'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'titulo', ''))) NOT BETWEEN 3 AND 160 THEN notificacion := 'Indique el nombre de la actividad'; RETURN; END IF;
        IF length(COALESCE(j ->> 'descripcion', '')) > 2000 THEN notificacion := 'El detalle puede tener hasta 2.000 caracteres'; RETURN; END IF;
        IF NOT EXISTS (SELECT 1 FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                        WHERE g.codigo = 'TIPO_ACTIVIDAD_VIAJE' AND g.id_padre IS NULL AND h.id_clasificador = NULLIF(j ->> 'tipo', '')::integer AND h.estado = 'ACTIVO'
                          AND (h.id_parroquia IS NULL OR h.id_parroquia = v.id_parroquia)) THEN notificacion := 'Elija el tipo de actividad'; RETURN; END IF;
        IF COALESCE(j ->> 'reparto', '') NOT IN ('IGUALES', 'MONTOS', 'FONDO_COMUN') THEN notificacion := 'Elija cómo se reparte lo recaudado'; RETURN; END IF;
        IF NOT ${fechaValida("j ->> 'fecha'")} THEN notificacion := 'Indique la fecha'; RETURN; END IF;
        BEGIN v_fecha := (j ->> 'fecha')::date; EXCEPTION WHEN OTHERS THEN notificacion := 'Revise la fecha'; RETURN; END;
        IF v_fecha NOT BETWEEN v.fecha_creado::date AND v.fecha_regreso THEN
          notificacion := format('La fecha va desde que se creó el viaje (%s) hasta el regreso (%s)', to_char(v.fecha_creado, 'DD/MM/YYYY'), to_char(v.fecha_regreso, 'DD/MM/YYYY')); RETURN;
        END IF;
        IF jsonb_typeof(COALESCE(j -> 'miembros', '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(j -> 'miembros', '[]'::jsonb)) > 500 THEN notificacion := 'Revise los participantes'; RETURN; END IF;
        IF j ->> 'reparto' <> 'FONDO_COMUN' AND jsonb_array_length(COALESCE(j -> 'miembros', '[]'::jsonb)) = 0 THEN notificacion := 'Elija entre quiénes se reparte'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(j -> 'miembros', '[]'::jsonb)) y
                    WHERE NOT EXISTS (SELECT 1 FROM peregrinaciones.inscripciones i WHERE i.id_inscripcion = NULLIF(y ->> 'id_inscripcion', '')::integer AND i.id_viaje = v.id_viaje AND i.estado = 'INSCRITA')) THEN
          notificacion := 'Elija participantes inscritos en el viaje'; RETURN;
        END IF;
        IF x.id_actividad IS NULL THEN
          INSERT INTO peregrinaciones.actividades (id_viaje, titulo, tipo, descripcion, fecha, reparto, estado, transaccion, id_creado_por)
          VALUES (v.id_viaje, btrim(j ->> 'titulo'), (j ->> 'tipo')::integer, NULLIF(btrim(j ->> 'descripcion'), ''), v_fecha, j ->> 'reparto', v_sig, v_tr, workflow.f_ctx_usuario())
          RETURNING id_actividad INTO v_id;
        ELSE
          v_id := x.id_actividad;
          UPDATE peregrinaciones.actividades SET titulo = btrim(j ->> 'titulo'), tipo = (j ->> 'tipo')::integer, descripcion = NULLIF(btrim(j ->> 'descripcion'), ''), fecha = v_fecha,
                 reparto = j ->> 'reparto', transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
           WHERE id_actividad = v_id;
          DELETE FROM peregrinaciones.actividad_miembros WHERE id_actividad = v_id;
        END IF;
        INSERT INTO peregrinaciones.actividad_miembros (id_actividad, id_inscripcion, responsable)
        SELECT DISTINCT ON ((y ->> 'id_inscripcion')::integer) v_id, (y ->> 'id_inscripcion')::integer, COALESCE((y ->> 'responsable')::boolean, false)
          FROM jsonb_array_elements(COALESCE(j -> 'miembros', '[]'::jsonb)) y;
        datoadicional := v_id; correcto := true; codigoresultado := 200;
        notificacion := CASE WHEN v_tr = 'CREAR_ACTIVIDAD' THEN 'Actividad creada' ELSE 'Actividad guardada' END; RETURN;
      END IF;

      IF v_tr = 'CANCELAR_ACTIVIDAD' THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM peregrinaciones.actividad_registros WHERE id_actividad = x.id_actividad AND estado IN ('DECLARADO', 'CONFIRMADO')) THEN
          notificacion := 'La actividad ya tiene ingresos o gastos: ciérrela y repártala, o rechace lo declarado'; RETURN;
        END IF;
        UPDATE peregrinaciones.actividades SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_actividad = x.id_actividad;
        datoadicional := x.id_actividad; correcto := true; codigoresultado := 200; notificacion := 'Actividad cancelada'; RETURN;
      END IF;

      -- Cerrar y repartir la ganancia neta. Nadie recibe más de lo que le falta pagar; lo que sobra va al fondo común.
      IF EXISTS (SELECT 1 FROM peregrinaciones.actividad_registros WHERE id_actividad = x.id_actividad AND estado = 'DECLARADO') THEN
        notificacion := 'Hay ingresos o gastos declarados por confirmar'; RETURN;
      END IF;
      v_neto := peregrinaciones.f_actividad_total(x.id_actividad, 'INGRESO') - peregrinaciones.f_actividad_total(x.id_actividad, 'GASTO');
      v_resto := GREATEST(v_neto, 0);
      IF v_neto > 0 AND x.reparto = 'IGUALES' THEN
        SELECT count(*) INTO v_n FROM peregrinaciones.actividad_miembros am JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = am.id_inscripcion
         WHERE am.id_actividad = x.id_actividad AND i.estado = 'INSCRITA';
        IF v_n > 0 THEN
          v_parte := floor(v_neto * 100 / v_n) / 100;
          FOR m IN SELECT i.* FROM peregrinaciones.actividad_miembros am JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = am.id_inscripcion
                    WHERE am.id_actividad = x.id_actividad AND i.estado = 'INSCRITA' LOOP
            v_dar := LEAST(v_parte, peregrinaciones.f_falta(m.id_inscripcion));
            PERFORM peregrinaciones.f_abonar(m.id_inscripcion, 'ACTIVIDAD', x.id_actividad, v_dar, x.titulo);
            PERFORM peregrinaciones.f_revisar_confirmacion(m.id_inscripcion);
            v_resto := v_resto - v_dar;
          END LOOP;
        END IF;
      ELSIF v_neto > 0 AND x.reparto = 'MONTOS' THEN
        IF jsonb_typeof(COALESCE(j -> 'montos', '{}'::jsonb)) <> 'object' THEN notificacion := 'Indique cuánto recibe cada uno'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM jsonb_each_text(j -> 'montos') y WHERE y.value !~ ${MONTO}
                     OR NOT EXISTS (SELECT 1 FROM peregrinaciones.actividad_miembros am WHERE am.id_actividad = x.id_actividad AND am.id_inscripcion = y.key::integer)) THEN
          notificacion := 'Revise los montos de cada participante'; RETURN;
        END IF;
        IF (SELECT COALESCE(sum(y.value::numeric), 0) FROM jsonb_each_text(j -> 'montos') y) > v_neto THEN notificacion := format('Los montos suman más que la ganancia (%s)', v_neto); RETURN; END IF;
        FOR m IN SELECT y.key::integer AS id_inscripcion, y.value::numeric AS monto FROM jsonb_each_text(j -> 'montos') y LOOP
          IF m.monto > peregrinaciones.f_falta(m.id_inscripcion) THEN
            notificacion := format('%s sólo necesita %s', (SELECT peregrinaciones.f_nombre_inscrito(i) FROM peregrinaciones.inscripciones i WHERE i.id_inscripcion = m.id_inscripcion),
                                   peregrinaciones.f_falta(m.id_inscripcion)); RETURN;
          END IF;
          PERFORM peregrinaciones.f_abonar(m.id_inscripcion, 'ACTIVIDAD', x.id_actividad, m.monto, x.titulo);
          PERFORM peregrinaciones.f_revisar_confirmacion(m.id_inscripcion);
          v_resto := v_resto - m.monto;
        END LOOP;
      END IF;
      PERFORM peregrinaciones.f_al_fondo(v.id_viaje, 'COMUN', v_resto, 'ACTIVIDAD', x.id_actividad, x.titulo);
      UPDATE peregrinaciones.actividades SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_actividad = x.id_actividad;
      datoadicional := x.id_actividad; correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN v_neto <= 0 THEN 'Actividad cerrada: no dejó ganancia para repartir'
                           WHEN v_resto > 0 THEN format('Actividad repartida: %s al fondo común', v_resto) ELSE 'Actividad repartida' END;
    END $procedure$;

    -- Ingresos y gastos de una actividad: los responsables los declaran; el organizador los confirma en una cuenta del viaje.
    CREATE PROCEDURE peregrinaciones.p_gestion_registro(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      r peregrinaciones.actividad_registros%ROWTYPE;
      x peregrinaciones.actividades%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      c peregrinaciones.cuentas%ROWTYPE;
      v_sig varchar;
      v_fecha date;
      v_id integer;
    BEGIN
      SELECT y.* INTO r FROM peregrinaciones.actividad_registros y JOIN peregrinaciones.actividades a ON a.id_actividad = y.id_actividad JOIN peregrinaciones.viajes w ON w.id_viaje = a.id_viaje
       WHERE y.id_registro = NULLIF(j ->> 'id', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF y;
      SELECT y.* INTO x FROM peregrinaciones.actividades y JOIN peregrinaciones.viajes w ON w.id_viaje = y.id_viaje
       WHERE y.id_actividad = COALESCE(r.id_actividad, NULLIF(j ->> 'id_actividad', '')::integer) AND w.id_parroquia = workflow.f_ctx_parroquia();
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = x.id_viaje;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(r.estado, 'INICIAL'), v_tr, 'REGISTROS_ACTIVIDAD');
      IF x.id_actividad IS NULL OR v_sig IS NULL OR (r.id_registro IS NULL) <> (v_tr IN ('DECLARAR_REGISTRO', 'REGISTRAR_DIRECTO')) THEN ${DENEGADO} END IF;
      IF v_tr = 'DECLARAR_REGISTRO' THEN
        IF NOT EXISTS (SELECT 1 FROM peregrinaciones.actividad_miembros m JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = m.id_inscripcion
                        WHERE m.id_actividad = x.id_actividad AND m.responsable AND i.id_usuario = workflow.f_ctx_usuario() AND i.estado = 'INSCRITA')
           AND NOT peregrinaciones.f_maneja(v.id_viaje) THEN ${DENEGADO} END IF;
      ELSIF NOT peregrinaciones.f_maneja(v.id_viaje) THEN ${DENEGADO}
      END IF;
      IF peregrinaciones.f_suspension(v.id_viaje) IS NOT NULL THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;
      IF current_date > peregrinaciones.f_ventana(v.id_viaje) THEN notificacion := 'Ya pasó el plazo para registrar movimientos de este viaje'; RETURN; END IF;
      IF x.estado <> 'ABIERTA' THEN notificacion := 'La actividad ya está cerrada'; RETURN; END IF;

      IF v_tr IN ('DECLARAR_REGISTRO', 'REGISTRAR_DIRECTO') THEN
        IF COALESCE(j ->> 'tipo', '') NOT IN ('INGRESO', 'GASTO') THEN notificacion := 'Elija si es un ingreso o un gasto'; RETURN; END IF;
        IF COALESCE(j ->> 'monto', '') !~ ${MONTO} OR (j ->> 'monto')::numeric <= 0 THEN notificacion := 'Indique el monto'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'descripcion', ''))) NOT BETWEEN 3 AND 300 THEN notificacion := 'Indique el detalle (de 3 a 300 caracteres)'; RETURN; END IF;
        IF NOT ${fechaValida("j ->> 'fecha'")} THEN notificacion := 'Indique la fecha'; RETURN; END IF;
        BEGIN v_fecha := (j ->> 'fecha')::date; EXCEPTION WHEN OTHERS THEN notificacion := 'Revise la fecha'; RETURN; END;
        -- Un gasto puede ser anterior a la creación del viaje; un ingreso, no.
        IF v_fecha > current_date OR (j ->> 'tipo' = 'INGRESO' AND v_fecha < v.fecha_creado::date) THEN
          notificacion := CASE WHEN v_fecha > current_date THEN 'La fecha no puede ser posterior a hoy' ELSE format('La fecha va desde que se creó el viaje (%s) hasta hoy', to_char(v.fecha_creado, 'DD/MM/YYYY')) END; RETURN;
        END IF;
        INSERT INTO peregrinaciones.actividad_registros (id_actividad, tipo, monto, descripcion, fecha, comprobante_archivo, comprobante_tipo, estado, transaccion, id_creado_por)
        VALUES (x.id_actividad, j ->> 'tipo', (j ->> 'monto')::numeric, btrim(j ->> 'descripcion'), v_fecha, NULLIF(j ->> 'comprobante_archivo', ''), NULLIF(j ->> 'comprobante_tipo', ''),
                'DECLARADO', v_tr, workflow.f_ctx_usuario())
        RETURNING * INTO r;
        IF v_tr = 'DECLARAR_REGISTRO' THEN
          datoadicional := r.id_registro; correcto := true; codigoresultado := 200; notificacion := 'Declarado: el organizador lo confirmará'; RETURN;
        END IF;
      END IF;

      IF v_tr = 'RECHAZAR_REGISTRO' THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
        UPDATE peregrinaciones.actividad_registros SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_registro = r.id_registro;
        datoadicional := r.id_registro; correcto := true; codigoresultado := 200; notificacion := 'Rechazado'; RETURN;
      END IF;

      -- Confirmar (o registrar directo): entra o sale de una cuenta del viaje en su moneda.
      SELECT * INTO c FROM peregrinaciones.cuentas WHERE id_cuenta = NULLIF(j ->> 'id_cuenta', '')::integer AND id_viaje = v.id_viaje AND estado = 'ACTIVA';
      IF c.id_cuenta IS NULL OR c.id_moneda <> v.id_moneda OR NOT peregrinaciones.f_usa_cuenta(c.id_cuenta) THEN
        notificacion := format('Elija una cuenta del viaje en %s', peregrinaciones.f_moneda(v.id_moneda)); RETURN;
      END IF;
      IF r.tipo = 'GASTO' AND c.id_cuenta_contable IS NULL AND peregrinaciones.f_saldo_cuenta(c.id_cuenta) < r.monto THEN notificacion := 'La cuenta no tiene saldo suficiente'; RETURN; END IF;
      IF peregrinaciones.f_mes_cerrado(ARRAY[c.id_cuenta], r.fecha) THEN notificacion := 'Ese mes ya está cerrado en Contabilidad'; RETURN; END IF;
      v_id := peregrinaciones.f_mover(v.id_viaje, r.tipo, r.fecha, c.id_cuenta, NULL, r.monto, NULL, NULL, x.titulo || ' · ' || r.descripcion, NULL, 'ACTIVIDAD', r.id_registro);
      UPDATE peregrinaciones.actividad_registros SET estado = 'CONFIRMADO', transaccion = v_tr, id_cuenta = c.id_cuenta, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_registro = r.id_registro;
      datoadicional := r.id_registro; correcto := true; codigoresultado := 200;
      notificacion := CASE r.tipo WHEN 'INGRESO' THEN 'Ingreso confirmado' ELSE 'Gasto confirmado' END;
    END $procedure$;

    -- El participante adjunta el comprobante del gasto que declaró.
    CREATE FUNCTION peregrinaciones.f_asociar_comprobante_registro(p_registro integer, p_archivo varchar, p_tipo varchar) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE r record;
    BEGIN
      SELECT y.id_registro, y.comprobante_archivo, y.estado, y.id_creado_por, a.id_viaje INTO r FROM peregrinaciones.actividad_registros y
        JOIN peregrinaciones.actividades a ON a.id_actividad = y.id_actividad JOIN peregrinaciones.viajes w ON w.id_viaje = a.id_viaje
       WHERE y.id_registro = p_registro AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF y;
      IF r.id_registro IS NULL OR r.estado = 'RECHAZADO' OR NOT (r.id_creado_por = workflow.f_ctx_usuario() OR peregrinaciones.f_maneja(r.id_viaje)) THEN
        RETURN jsonb_build_object('error', 'No puede adjuntar el comprobante de ese registro');
      END IF;
      UPDATE peregrinaciones.actividad_registros SET comprobante_archivo = p_archivo, comprobante_tipo = p_tipo, fecha_modificado = now() WHERE id_registro = p_registro;
      RETURN jsonb_build_object('antes', r.comprobante_archivo);
    END $$;
  `);
  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
};

export const down = (pgm) => {
  [...PARCHES].reverse().forEach(([firma, pares]) => pgm.sql(parche(firma, inverso(pares))));
  pgm.sql(String.raw`
    ${NETO_ANTES}
    ${original('CREATE FUNCTION peregrinaciones.f_nombre_inscrito(')}
    DROP FUNCTION peregrinaciones.f_asociar_comprobante_registro(integer, varchar, varchar);
    DROP PROCEDURE peregrinaciones.p_gestion_registro(text, boolean, text, integer, integer), peregrinaciones.p_gestion_actividad(text, boolean, text, integer, integer),
      peregrinaciones.p_gestion_fondo(text, boolean, text, integer, integer), peregrinaciones.p_gestion_aporte(text, boolean, text, integer, integer),
      peregrinaciones.p_gestion_apoyos(text, boolean, text, integer, integer);
    DROP FUNCTION peregrinaciones.f_mis_apoyos(), peregrinaciones.f_apoyos(integer), peregrinaciones.f_actividad_total(integer, text), peregrinaciones.f_comprobante_registro(integer),
      peregrinaciones.f_comprobante_aporte(integer), peregrinaciones.f_aviso_aporte(integer), peregrinaciones.f_datos_aviso_aporte(integer), peregrinaciones.f_donar_becas(varchar, jsonb, inet),
      peregrinaciones.f_enviar_ayuda(varchar, jsonb), peregrinaciones.f_validar_aporte(peregrinaciones.viajes, jsonb), peregrinaciones.f_qr_donacion(varchar, varchar, integer),
      peregrinaciones.f_aporte_publico(varchar), peregrinaciones.f_iniciar_ayuda(varchar, varchar, text, inet), peregrinaciones.f_apoyos_publico(integer), peregrinaciones.f_cuentas_donacion(integer),
      peregrinaciones.f_apoyos_abiertos(peregrinaciones.viajes), peregrinaciones.f_abonos_json(integer, boolean), peregrinaciones.f_donante(peregrinaciones.aportes),
      peregrinaciones.f_abonar(integer, text, integer, numeric, text), peregrinaciones.f_al_fondo(integer, text, numeric, text, integer, text), peregrinaciones.f_fondo(integer, text),
      peregrinaciones.f_cupo_ayuda(integer), peregrinaciones.f_falta(integer), peregrinaciones.f_propio(integer), peregrinaciones.f_abonos(integer),
      peregrinaciones.f_aportes_recifrar(integer, integer, integer, integer), peregrinaciones.f_aportes_pendientes(integer, integer), peregrinaciones.f_desc(bytea, integer, integer);
    DELETE FROM parroquia.registro_cifrado WHERE recurso = 'APORTES_VIAJE';
    DELETE FROM contabilidad.movimientos WHERE origen = 'VIAJE' AND id_origen IN (SELECT id_movimiento FROM peregrinaciones.movimientos WHERE origen IN ('APORTE', 'DEVOLUCION', 'ACTIVIDAD'));
    DELETE FROM peregrinaciones.movimientos WHERE origen IN ('APORTE', 'DEVOLUCION', 'ACTIVIDAD');
    ALTER TABLE peregrinaciones.movimientos DROP CONSTRAINT movimientos_origen_check;
    ALTER TABLE peregrinaciones.movimientos ADD CONSTRAINT movimientos_origen_check CHECK (origen IN (${ORIGENES_ANTES}));
    DROP TABLE peregrinaciones.actividad_registros, peregrinaciones.actividad_miembros, peregrinaciones.actividades, peregrinaciones.fondo_movimientos, peregrinaciones.abonos, peregrinaciones.aportes;
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')}) OR (tabla = 'VIAJES' AND transaccion = 'CONFIGURAR_APOYOS');
    DELETE FROM workflow.wf_transiciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')}) OR (tabla = 'VIAJES' AND transaccion = 'CONFIGURAR_APOYOS');
    UPDATE peregrinaciones.viajes SET transaccion = 'EDITAR_VIAJE' WHERE transaccion = 'CONFIGURAR_APOYOS';
    DELETE FROM workflow.wf_transacciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')}) OR (tabla = 'VIAJES' AND transaccion = 'CONFIGURAR_APOYOS');
    DELETE FROM workflow.wf_estados WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_tablas WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM parametricas.par_clasificador WHERE id_padre = (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo = 'TIPO_ACTIVIDAD_VIAJE' AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo = 'TIPO_ACTIVIDAD_VIAJE' AND id_padre IS NULL;
    ALTER TABLE peregrinaciones.viajes DROP COLUMN ayuda_publica, DROP COLUMN becas_publica, DROP COLUMN tope_ayuda;
  `);
};
