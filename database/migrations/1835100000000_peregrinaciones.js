// Fase 9 (7): viajes y peregrinaciones, etapa 1 (módulo 3.14).
//
// Quién organiza: una parroquia, que suma a otras parroquias como delegaciones, o un movimiento de la Iglesia
// (grupo o carisma con presencia en varias parroquias o departamentos). El movimiento es un suscriptor del mismo tipo
// que una parroquia, marcado como MOVIMIENTO: tiene sus usuarios, su clave de cifrado y su registro de personas, no
// pertenece a una diócesis (queda en la jurisdicción nacional) y sólo ve los módulos de peregrinación. Lo da de alta
// la empresa.
//
// Viaje: objetivo, condiciones, varios destinos (país; municipio si es en Bolivia, ciudad si es afuera; lugar o
// santuario y fechas), itinerario por día, opciones de precio y delegaciones (una parroquia que se suma o una ciudad
// donde el movimiento tiene presencia). Todas las fechas las define el organizador y se pueden cambiar; sólo se
// cuida que tengan sentido entre sí (el regreso no antes de la salida, el itinerario dentro del viaje).
// Equipo: organizadores, coordinadores de una delegación (sólo ven y manejan su delegación) y la agencia (consulta).
// Quien no tiene acceso a la parroquia o movimiento recibe el perfil Equipo de viaje.
//
// Inscripción: desde la página pública del viaje (queda por aceptar) o la registra el organizador, eligiendo a la
// persona del registro o con sus datos. Al aceptarla, la persona entra al registro de quien organiza y también al de su
// parroquia si esa parroquia usa el sistema (si ya existe con el mismo documento, se reutiliza), y recibe su cuenta
// (perfil Participante). Si ya tenía usuario, usa el mismo.
//
// Cobro: el servicio corre desde que se abren las inscripciones hasta los meses de cierre después del regreso
// (1 por defecto). Cada mes se cobra la cuota del viaje más los participantes y organizadores que pasan lo incluido,
// contando el máximo de activos del mes. No se cobra a quien ya tiene un perfil pagado en una parroquia. Se aplica sólo
// el mayor descuento: el de parroquia o el de cantidad. Todos los montos se configuran en la tarifa.
//
// Los datos personales de una preinscripción se guardan cifrados con la clave de quien organiza hasta que se acepta.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, peregrinaciones, comun, grupos, web, pastoral, parroquia, empresa, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const AUD = `id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz`;
const PGP = `cipher-algo=aes256, s2k-mode=1`;
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;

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

const TITULAR = `(SELECT perfil FROM workflow.wf_perfiles WHERE es_titular AND ambito = 'PARROQUIA')`;
const PARCHES = [
  // La página de la parroquia muestra sus peregrinaciones publicadas.
  ['web.f_pagina_publica(character varying)', [[`'campanas', campanas.f_publicas(p.id_parroquia),`,
    `'peregrinaciones', peregrinaciones.f_publicos(p.id_parroquia), 'campanas', campanas.f_publicas(p.id_parroquia),`]]],
  // Cada tipo de suscriptor asigna sus perfiles.
  ['workflow.f_perfiles_asignables()', [[`AND asignable AND estado_wf = 'ACTIVO'`,
    `AND asignable AND estado_wf = 'ACTIVO' AND entidad IN ('AMBAS', COALESCE(parroquia.f_tipo_entidad(workflow.f_ctx_parroquia()), 'PARROQUIA'))`]]],
  // Los participantes y el equipo de un viaje no ocupan usuarios del plan de la parroquia: se cobran por viaje.
  ['empresa.f_uso(integer)', [[`AND pu.perfil <> 'TRANSCRIPTOR'))`, `AND pu.perfil NOT IN ('TRANSCRIPTOR', 'PARTICIPANTE', 'EQUIPO_VIAJE')))`]]],
  ['empresa.f_usuario_cabe(integer,integer)', [[`AND pu.estado_wf = 'ACTIVO' AND pu.perfil <> 'TRANSCRIPTOR')`,
    `AND pu.estado_wf = 'ACTIVO' AND pu.perfil NOT IN ('TRANSCRIPTOR', 'PARTICIPANTE', 'EQUIPO_VIAJE'))`]]],
  // Un movimiento sólo usa los módulos configurados para movimientos.
  ['empresa.f_modulos_codigos(integer)', [[`AND (m.incluido_base OR m.id_portal_modulo = ANY (s.modulos))`,
    `AND (m.incluido_base OR m.id_portal_modulo = ANY (s.modulos))
         AND (NOT EXISTS (SELECT 1 FROM parroquia.parroquias px WHERE px.id_suscripcion = s.id_suscripcion AND px.tipo = 'MOVIMIENTO')
              OR m.codigo = ANY (string_to_array((SELECT cf.valor FROM parametricas.par_configuracion cf WHERE cf.clave = 'MOVIMIENTO_MODULOS'), ',')))`]]],
  // El perfil titular de una parroquia es el párroco; el del movimiento es otro.
  ['parroquia.p_gestion_parroquia(text,boolean,text,integer,integer)', [[TITULAR, `(SELECT perfil FROM workflow.wf_perfiles WHERE es_titular AND ambito = 'PARROQUIA' AND entidad = 'PARROQUIA')`]]],
  ['empresa.p_gestion_entrega(text,boolean,text,integer,integer)', [[TITULAR, `(SELECT perfil FROM workflow.wf_perfiles WHERE es_titular AND ambito = 'PARROQUIA' AND entidad = 'PARROQUIA')`]]],
];

const G = 'PEREGRINACIONES_GESTION';
const E = 'PEREGRINACIONES_EQUIPO';
const TABLAS = {
  VIAJES: ['viajes', 'Viajes y peregrinaciones', [['INICIAL', 'Inicio del registro', 'neutro'], ['BORRADOR', 'En preparación', 'neutro'], ['ABIERTA', 'Inscripciones abiertas', 'exito'],
    ['CERRADA', 'Inscripciones cerradas', 'info'], ['FINALIZADO', 'Finalizado', 'neutro'], ['CANCELADO', 'Cancelado', 'peligro']], [
    ['CREAR_VIAJE', 'Nuevo viaje', 'luggage', [['INICIAL', 'BORRADOR']], [G]],
    ['EDITAR_VIAJE', 'Editar', 'edit', [['BORRADOR', 'BORRADOR'], ['ABIERTA', 'ABIERTA'], ['CERRADA', 'CERRADA']], [G, E]],
    ['ABRIR_INSCRIPCIONES', 'Abrir inscripciones', 'how_to_reg', [['BORRADOR', 'ABIERTA'], ['CERRADA', 'ABIERTA']], [G, E]],
    ['CERRAR_INSCRIPCIONES', 'Cerrar inscripciones', 'block', [['ABIERTA', 'CERRADA']], [G, E]],
    ['FINALIZAR_VIAJE', 'Finalizar', 'task_alt', [['ABIERTA', 'FINALIZADO'], ['CERRADA', 'FINALIZADO']], [G, E]],
    ['CANCELAR_VIAJE', 'Cancelar', 'cancel', [['BORRADOR', 'CANCELADO'], ['ABIERTA', 'CANCELADO'], ['CERRADA', 'CANCELADO']], [G]]]],
  EQUIPO_VIAJE: ['equipo', 'Equipo de cada viaje', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVO', 'En el equipo', 'exito'], ['RETIRADO', 'Retirado', 'neutro']], [
    ['AGREGAR_EQUIPO', 'Agregar al equipo', 'group_add', [['INICIAL', 'ACTIVO']], [G, E]],
    ['CAMBIAR_EQUIPO', 'Cambiar', 'edit', [['ACTIVO', 'ACTIVO']], [G, E]],
    ['RETIRAR_EQUIPO', 'Retirar', 'person_remove', [['ACTIVO', 'RETIRADO']], [G, E]]]],
  INSCRIPCIONES_VIAJE: ['inscripciones', 'Inscripciones a los viajes', [['INICIAL', 'Inicio del registro', 'neutro'], ['PREINSCRITA', 'Por aceptar', 'alerta'], ['INSCRITA', 'Inscrito', 'exito'],
    ['RECHAZADA', 'Rechazada', 'peligro'], ['RETIRADA', 'Retirado', 'neutro']], [
    ['INSCRIBIR', 'Inscribir', 'person_add', [['INICIAL', 'INSCRITA']], [G, E]],
    ['ACEPTAR_INSCRIPCION', 'Aceptar', 'how_to_reg', [['PREINSCRITA', 'INSCRITA']], [G, E]],
    ['RECHAZAR_INSCRIPCION', 'Rechazar', 'cancel', [['PREINSCRITA', 'RECHAZADA']], [G, E]],
    ['CAMBIAR_INSCRIPCION', 'Cambiar opción o delegación', 'edit', [['INSCRITA', 'INSCRITA']], [G, E]],
    ['RETIRAR_INSCRIPCION', 'Retirar', 'person_remove', [['INSCRITA', 'RETIRADA']], [G, E]]]],
  CARGOS_PEREGRINACION: ['cargos', 'Cobro mensual de cada viaje', [['PENDIENTE', 'Por pagar', 'alerta'], ['PAGADO', 'Pagado', 'exito'], ['ANULADO', 'Anulado', 'neutro']], [
    ['MARCAR_PAGADO', 'Marcar pagado', 'paid', [['PENDIENTE', 'PAGADO']], ['EMPRESA_ADMIN']],
    ['ANULAR_CARGO', 'Anular', 'block', [['PENDIENTE', 'ANULADO']], ['EMPRESA_ADMIN']]]],
};
const flujo = () => Object.entries(TABLAS).map(([tabla, [nombre, desc, estados, trs]]) => `
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion, modulo_comercial) VALUES (${q(tabla)}, 'PEREGRINACIONES', 'peregrinaciones', ${q(nombre)}, ${q(desc)}, ${tabla === 'CARGOS_PEREGRINACION' ? 'NULL' : "'PEREGRINACIONES'"});
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ${estados.map(([e, d, t], i) => `(${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i})`).join(', ')};
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ${trs.map(([t, d, i], k) => `(${q(tabla)}, ${q(t)}, ${q(d)}, ${q(i)}, ${k + 1})`).join(', ')};
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ${trs.flatMap(([t, , , pasos]) => pasos.map(([a, b]) => `(${q(tabla)}, ${q(a)}, ${q(t)}, ${q(b)})`)).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ${trs.flatMap(([t, , , , roles]) => roles.map((r) => `(${q(r)}, ${q(tabla)}, ${q(t)})`)).join(', ')};`).join('\n');
const acciones = (tabla, estado) => `(SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('${tabla}', ${estado}) a)`;
const enGrupo = (grupo, valor) => `EXISTS (SELECT 1 FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                  WHERE g.codigo = '${grupo}' AND g.id_padre IS NULL AND h.id_clasificador = ${valor} AND h.estado = 'ACTIVO')`;
const opcionesClas = (grupo) => `(SELECT COALESCE(jsonb_agg(jsonb_build_object('id', h.id_clasificador, 'nombre', h.nombre, 'codigo', h.codigo, 'atributos', h.atributos) ORDER BY h.orden, h.nombre), '[]'::jsonb)
             FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
            WHERE g.codigo = '${grupo}' AND g.id_padre IS NULL AND h.estado = 'ACTIVO')`;
const fechaValida = (campo) => `(COALESCE(${campo}, '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')`;

const PAISES = [['BO', 'Bolivia', true], ['AR', 'Argentina'], ['BR', 'Brasil'], ['CL', 'Chile'], ['PE', 'Perú'], ['PY', 'Paraguay'], ['UY', 'Uruguay'], ['CO', 'Colombia'],
  ['EC', 'Ecuador'], ['VE', 'Venezuela'], ['MX', 'México'], ['US', 'Estados Unidos'], ['ES', 'España'], ['PT', 'Portugal'], ['FR', 'Francia'], ['IT', 'Italia'],
  ['VA', 'Ciudad del Vaticano'], ['PL', 'Polonia'], ['DE', 'Alemania'], ['IE', 'Irlanda'], ['BA', 'Bosnia y Herzegovina'], ['HR', 'Croacia'], ['GR', 'Grecia'],
  ['TR', 'Turquía'], ['IL', 'Israel'], ['PS', 'Palestina'], ['JO', 'Jordania'], ['EG', 'Egipto']];

export const up = (pgm) => {
  pgm.sql(String.raw`
    CREATE SCHEMA peregrinaciones;
    GRANT USAGE ON SCHEMA peregrinaciones TO pc_app;

    -- ---------------------------------------------------------------- movimientos y perfiles
    ALTER TABLE parroquia.parroquias ADD COLUMN tipo varchar(12) NOT NULL DEFAULT 'PARROQUIA' CHECK (tipo IN ('PARROQUIA', 'MOVIMIENTO'));
    ALTER TABLE workflow.wf_perfiles ADD COLUMN entidad varchar(12) NOT NULL DEFAULT 'PARROQUIA' CHECK (entidad IN ('PARROQUIA', 'MOVIMIENTO', 'AMBAS'));
    CREATE FUNCTION parroquia.f_tipo_entidad(p_parroquia integer) RETURNS varchar
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, parroquia AS $$ SELECT tipo FROM parroquia.parroquias WHERE id_parroquia = p_parroquia $$;

    INSERT INTO workflow.wf_perfiles (perfil, descripcion, ambito, es_titular, asignable, requiere_mfa, orden, entidad) VALUES
      ('RESPONSABLE_MOVIMIENTO', 'Responsable del movimiento', 'PARROQUIA', true, false, false, 10, 'MOVIMIENTO'),
      ('ORGANIZADOR', 'Organizador de peregrinaciones', 'PARROQUIA', false, true, false, 11, 'MOVIMIENTO'),
      ('EQUIPO_VIAJE', 'Equipo de un viaje (coordinación o agencia)', 'PARROQUIA', false, false, false, 31, 'AMBAS'),
      ('PARTICIPANTE', 'Participante de una peregrinación', 'PARROQUIA', false, false, false, 32, 'AMBAS');

    INSERT INTO workflow.wf_modulos (modulo, nombre, descripcion, icono, orden) VALUES ('PEREGRINACIONES', 'Peregrinaciones', 'Viajes y peregrinaciones', 'luggage', 14);
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES
      ('PEREGRINACIONES_GESTION', 'PEREGRINACIONES', 'Crea y maneja todos los viajes'),
      ('PEREGRINACIONES_CONSULTA', 'PEREGRINACIONES', 'Ve todos los viajes'),
      ('PEREGRINACIONES_EQUIPO', 'PEREGRINACIONES', 'Trabaja en los viajes de cuyo equipo forma parte'),
      ('PEREGRINACIONES_PARTICIPANTE', 'PEREGRINACIONES', 'Sigue su inscripción a un viaje');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado)
    SELECT x, 'PEREGRINACIONES_GESTION', true FROM unnest(ARRAY['PARROCO', 'ADMINISTRADOR', 'RESPONSABLE_MOVIMIENTO', 'ORGANIZADOR']) x
    UNION ALL SELECT x, 'PEREGRINACIONES_CONSULTA', true FROM unnest(ARRAY['SECRETARIA', 'CONTADOR']) x
    UNION ALL SELECT 'EQUIPO_VIAJE', 'PEREGRINACIONES_EQUIPO', true
    UNION ALL SELECT 'PARTICIPANTE', 'PEREGRINACIONES_PARTICIPANTE', true
    UNION ALL SELECT x, 'INICIO', true FROM unnest(ARRAY['RESPONSABLE_MOVIMIENTO', 'ORGANIZADOR', 'EQUIPO_VIAJE', 'PARTICIPANTE']) x
    UNION ALL SELECT x, 'PERSONAS_GESTION', true FROM unnest(ARRAY['RESPONSABLE_MOVIMIENTO', 'ORGANIZADOR']) x
    UNION ALL SELECT 'RESPONSABLE_MOVIMIENTO', 'PARROQUIA_ADMIN', true;

    -- Se paga por viaje, no por mes: está en todas las parroquias y es lo único que usa un movimiento.
    INSERT INTO empresa.portal_modulos (titulo, descripcion, icono, estado, orden, codigo, incluido_base, precio_mensual, visible)
    VALUES ('Peregrinaciones', 'Viajes y peregrinaciones con inscripción en línea. Se paga por viaje, según los participantes.', 'luggage', 'DISPONIBLE', 90, 'PEREGRINACIONES', true, 0, false);
    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ('MOVIMIENTO_MODULOS', 'PEREGRINACIONES', 'Códigos de los módulos que usa un movimiento, separados por comas', false, 'TEXTO', 'SISTEMA');

    -- ---------------------------------------------------------------- tarifa
    CREATE TABLE empresa.tarifa_peregrinacion (
      id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      cuota_mensual numeric(10, 2) NOT NULL CHECK (cuota_mensual >= 0),
      incluye_organizadores integer NOT NULL CHECK (incluye_organizadores BETWEEN 0 AND 999),
      incluye_participantes integer NOT NULL CHECK (incluye_participantes BETWEEN 0 AND 9999),
      extra_participante numeric(10, 2) NOT NULL CHECK (extra_participante >= 0),
      extra_organizador numeric(10, 2) NOT NULL CHECK (extra_organizador >= 0),
      umbral_participantes integer NOT NULL CHECK (umbral_participantes BETWEEN 1 AND 99999),
      descuento_cantidad numeric(5, 2) NOT NULL CHECK (descuento_cantidad BETWEEN 0 AND 100),
      descuento_parroquia numeric(5, 2) NOT NULL CHECK (descuento_parroquia BETWEEN 0 AND 100),
      meses_cierre integer NOT NULL CHECK (meses_cierre BETWEEN 0 AND 12),
      dias_consulta integer NOT NULL CHECK (dias_consulta BETWEEN 0 AND 3650),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz
    );
    INSERT INTO empresa.tarifa_peregrinacion (cuota_mensual, incluye_organizadores, incluye_participantes, extra_participante, extra_organizador,
      umbral_participantes, descuento_cantidad, descuento_parroquia, meses_cierre, dias_consulta) VALUES (60, 3, 10, 3, 10, 100, 15, 20, 1, 60);
    REVOKE ALL ON empresa.tarifa_peregrinacion FROM pc_app;

    -- ---------------------------------------------------------------- viajes
    CREATE TABLE peregrinaciones.viajes (
      id_viaje integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      codigo varchar(12) NOT NULL UNIQUE,
      titulo varchar(160) NOT NULL,
      objetivo varchar(2000) NOT NULL,
      condiciones varchar(5000),
      descripcion varchar(3000),
      id_moneda integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      fecha_salida date NOT NULL,
      fecha_regreso date NOT NULL,
      inscripcion_desde date,
      inscripcion_hasta date,
      cupo integer CHECK (cupo BETWEEN 1 AND 10000),
      publica boolean NOT NULL DEFAULT false,
      id_grupo integer REFERENCES grupos.grupos (id_grupo),
      servicio_desde date,
      servicio_hasta date,
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK (fecha_regreso >= fecha_salida),
      CHECK (inscripcion_desde IS NULL OR inscripcion_hasta IS NULL OR inscripcion_hasta >= inscripcion_desde)
    );
    CREATE INDEX ix_viajes_parroquia ON peregrinaciones.viajes (id_parroquia, estado);

    CREATE TABLE peregrinaciones.destinos (
      id_destino integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      orden integer NOT NULL,
      id_pais integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      id_territorio integer REFERENCES parametricas.par_territorial (id_parametro),
      ciudad varchar(120),
      lugar varchar(160) NOT NULL,
      llegada date,
      salida date,
      descripcion varchar(1000),
      CHECK ((id_territorio IS NULL) <> (ciudad IS NULL)),
      CHECK (llegada IS NULL OR salida IS NULL OR salida >= llegada)
    );
    CREATE INDEX ix_destinos_viaje ON peregrinaciones.destinos (id_viaje);

    CREATE TABLE peregrinaciones.itinerario (
      id_dia integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      fecha date NOT NULL,
      orden integer NOT NULL,
      titulo varchar(160) NOT NULL,
      descripcion varchar(2000),
      id_destino integer REFERENCES peregrinaciones.destinos (id_destino)
    );
    CREATE INDEX ix_itinerario_viaje ON peregrinaciones.itinerario (id_viaje, fecha, orden);

    CREATE TABLE peregrinaciones.opciones (
      id_opcion integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      orden integer NOT NULL,
      nombre varchar(120) NOT NULL,
      descripcion varchar(500),
      precio numeric(12, 2) NOT NULL CHECK (precio >= 0),
      estado varchar(10) NOT NULL CHECK (estado IN ('ACTIVA', 'INACTIVA'))
    );
    CREATE INDEX ix_opciones_viaje ON peregrinaciones.opciones (id_viaje);

    CREATE TABLE peregrinaciones.delegaciones (
      id_delegacion integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      orden integer NOT NULL,
      nombre varchar(120) NOT NULL,
      id_parroquia_ref integer REFERENCES parroquia.parroquias (id_parroquia),
      id_territorio integer REFERENCES parametricas.par_territorial (id_parametro),
      estado varchar(10) NOT NULL CHECK (estado IN ('ACTIVA', 'INACTIVA'))
    );
    CREATE INDEX ix_delegaciones_viaje ON peregrinaciones.delegaciones (id_viaje);

    CREATE TABLE peregrinaciones.equipo (
      id_equipo integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      id_usuario integer NOT NULL REFERENCES workflow.wf_usuario (id_usuario),
      funcion varchar(12) NOT NULL CHECK (funcion IN ('ORGANIZADOR', 'COORDINADOR', 'AGENCIA')),
      id_delegacion integer REFERENCES peregrinaciones.delegaciones (id_delegacion),
      desde timestamptz NOT NULL DEFAULT now(),
      hasta timestamptz,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK ((funcion = 'COORDINADOR') = (id_delegacion IS NOT NULL))
    );
    CREATE UNIQUE INDEX ux_equipo_activo ON peregrinaciones.equipo (id_viaje, id_usuario) WHERE estado = 'ACTIVO';

    CREATE TABLE peregrinaciones.inscripciones (
      id_inscripcion integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      codigo varchar(12) NOT NULL UNIQUE,
      id_delegacion integer REFERENCES peregrinaciones.delegaciones (id_delegacion),
      id_opcion integer NOT NULL REFERENCES peregrinaciones.opciones (id_opcion),
      version_clave integer,
      datos_cif bytea,
      correo varchar(200),
      celular varchar(20),
      id_persona integer REFERENCES comun.personas (id_persona),
      id_usuario integer REFERENCES workflow.wf_usuario (id_usuario),
      id_parroquia_origen integer REFERENCES parroquia.parroquias (id_parroquia),
      id_persona_origen integer REFERENCES comun.personas (id_persona),
      canal varchar(12) NOT NULL CHECK (canal IN ('LINEA', 'ORGANIZADOR')),
      fecha_alta timestamptz,
      fecha_baja timestamptz,
      motivo varchar(300),
      ip inet,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK (datos_cif IS NULL OR version_clave IS NOT NULL),
      CHECK (datos_cif IS NOT NULL OR id_persona IS NOT NULL)
    );
    CREATE INDEX ix_inscripciones_viaje ON peregrinaciones.inscripciones (id_viaje, estado);
    CREATE INDEX ix_inscripciones_usuario ON peregrinaciones.inscripciones (id_usuario) WHERE id_usuario IS NOT NULL;

    CREATE TABLE peregrinaciones.cargos (
      id_cargo integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      mes date NOT NULL CHECK (extract(day FROM mes) = 1),
      participantes integer NOT NULL,
      organizadores integer NOT NULL,
      detalle jsonb NOT NULL,
      monto numeric(12, 2) NOT NULL CHECK (monto >= 0),
      referencia varchar(120),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      UNIQUE (id_viaje, mes)
    );

    REVOKE ALL ON ALL TABLES IN SCHEMA peregrinaciones FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.viajes FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_viaje');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.equipo FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_equipo');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.inscripciones FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_inscripcion');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.cargos FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_cargo');
    ${flujo()}
  `);

  // Países de los destinos (el que es nacional pide el municipio) y monedas de los viajes.
  pgm.sql(`INSERT INTO parametricas.par_clasificador (codigo, nombre, configurable_parroquia, transaccion) VALUES ('PAIS', 'Países de destino de los viajes', false, 'CREAR_CLASIFICADOR');`);
  PAISES.forEach(([iso, nombre, nacional], i) => pgm.sql(`INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, transaccion)
    SELECT id_clasificador, ${q(iso)}, ${q(nombre)}, ${i + 1}, ${q(JSON.stringify({ iso, nacional: Boolean(nacional) }))}::jsonb, 'CREAR_CLASIFICADOR'
      FROM parametricas.par_clasificador WHERE codigo = 'PAIS' AND id_padre IS NULL;`));
  [['USD', 'Dólar estadounidense', '$us'], ['EUR', 'Euro', '€']].forEach(([c, nm, s], i) => pgm.sql(`INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, transaccion)
    SELECT id_clasificador, ${q(c)}, ${q(nm)}, ${i + 2}, ${q(JSON.stringify({ simbolo: s, decimales: 2 }))}::jsonb, 'CREAR_CLASIFICADOR'
      FROM parametricas.par_clasificador WHERE codigo = 'MONEDA' AND id_padre IS NULL;`));

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- cifrado
    CREATE FUNCTION peregrinaciones.f_inscripciones_pendientes(p_id_parroquia integer, p_version_origen integer) RETURNS bigint
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*) FROM peregrinaciones.inscripciones i JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje
       WHERE v.id_parroquia = p_id_parroquia AND i.version_clave = p_version_origen AND i.datos_cif IS NOT NULL
    $$;
    CREATE FUNCTION peregrinaciones.f_inscripciones_recifrar(p_id_parroquia integer, p_version_origen integer, p_version_destino integer, p_limite integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_n integer;
    BEGIN
      WITH lote AS (SELECT i.id_inscripcion FROM peregrinaciones.inscripciones i JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje
                     WHERE v.id_parroquia = p_id_parroquia AND i.version_clave = p_version_origen AND i.datos_cif IS NOT NULL LIMIT p_limite FOR UPDATE OF i)
      UPDATE peregrinaciones.inscripciones x SET version_clave = p_version_destino, datos_cif = parroquia.f_recifrar_valor(p_id_parroquia, x.datos_cif, p_version_origen, p_version_destino)
        FROM lote WHERE x.id_inscripcion = lote.id_inscripcion;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      RETURN v_n;
    END $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_inscripciones_pendientes(integer, integer), peregrinaciones.f_inscripciones_recifrar(integer, integer, integer, integer) FROM PUBLIC, pc_app;
    INSERT INTO parroquia.registro_cifrado (recurso, descripcion, funcion_pendientes, funcion_recifrar, orden) VALUES
      ('INSCRIPCIONES_VIAJE', 'Preinscripciones a los viajes', 'peregrinaciones.f_inscripciones_pendientes', 'peregrinaciones.f_inscripciones_recifrar', 23);

    -- ---------------------------------------------------------------- utilidades
    -- Código corto sin letras que se confunden (0/O, 1/I).
    CREATE FUNCTION peregrinaciones.f_codigo(p_largo integer) RETURNS varchar
    LANGUAGE sql VOLATILE ${DEFINER} AS $$
      SELECT string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', (get_byte(x.b, i) % 32) + 1, 1), '' ORDER BY i)
        FROM (SELECT extensiones.gen_random_bytes(p_largo) AS b) x, generate_series(0, p_largo - 1) i
    $$;

    CREATE FUNCTION peregrinaciones.f_moneda(p_moneda integer) RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT COALESCE(atributos ->> 'simbolo', codigo) FROM parametricas.par_clasificador WHERE id_clasificador = p_moneda $$;

    -- Revisa y normaliza los datos de una persona que se inscribe. Devuelve el error en 'error'.
    CREATE FUNCTION peregrinaciones.f_validar_datos(j jsonb, p_correo_requerido boolean) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_nom text := NULLIF(btrim(j ->> 'nombres'), '');
      v_ap1 text := NULLIF(btrim(j ->> 'primer_apellido'), '');
      v_ap2 text := NULLIF(btrim(j ->> 'segundo_apellido'), '');
      v_doc text := upper(NULLIF(btrim(j ->> 'documento'), ''));
      v_comp text := upper(NULLIF(btrim(j ->> 'complemento'), ''));
      v_cel text := NULLIF(btrim(j ->> 'celular'), '');
      v_correo text := lower(NULLIF(btrim(j ->> 'correo'), ''));
      v_nac date;
      v_min date;
      v_tipo record;
    BEGIN
      IF length(COALESCE(v_nom, '')) NOT BETWEEN 2 AND 80 THEN RETURN jsonb_build_object('error', 'Indique los nombres'); END IF;
      IF v_ap1 IS NULL AND v_ap2 IS NULL THEN RETURN jsonb_build_object('error', 'Indique al menos un apellido'); END IF;
      IF length(COALESCE(v_ap1, '')) > 60 OR length(COALESCE(v_ap2, '')) > 60 THEN RETURN jsonb_build_object('error', 'Los apellidos pueden tener hasta 60 caracteres'); END IF;
      SELECT h.id_clasificador, h.nombre, h.atributos INTO v_tipo
        FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre AND g.codigo = 'TIPO_DOCUMENTO' AND g.id_padre IS NULL
       WHERE h.id_clasificador = NULLIF(j ->> 'tipo_documento', '')::integer AND h.estado = 'ACTIVO';
      IF v_tipo.id_clasificador IS NULL THEN RETURN jsonb_build_object('error', 'Elija el tipo de documento'); END IF;
      IF COALESCE(v_doc, '') !~ (v_tipo.atributos ->> 'patron') THEN RETURN jsonb_build_object('error', format('%s: %s', v_tipo.nombre, v_tipo.atributos ->> 'mensaje')); END IF;
      IF v_comp IS NOT NULL AND (NOT COALESCE((v_tipo.atributos ->> 'admite_complemento')::boolean, false) OR v_comp !~ (v_tipo.atributos ->> 'patron_complemento')) THEN
        RETURN jsonb_build_object('error', 'El complemento del documento no es válido');
      END IF;
      IF NOT ${fechaValida("j ->> 'fecha_nacimiento'")} THEN RETURN jsonb_build_object('error', 'Indique la fecha de nacimiento'); END IF;
      BEGIN v_nac := (j ->> 'fecha_nacimiento')::date; EXCEPTION WHEN OTHERS THEN RETURN jsonb_build_object('error', 'La fecha de nacimiento no es válida'); END;
      SELECT valor::date INTO v_min FROM parametricas.par_configuracion WHERE clave = 'PERSONA_NACIMIENTO_FECHA_MINIMA';
      IF v_nac < v_min OR v_nac > current_date THEN RETURN jsonb_build_object('error', format('La fecha de nacimiento debe estar entre %s y hoy', to_char(v_min, 'DD/MM/YYYY'))); END IF;
      IF v_cel IS NOT NULL AND NOT COALESCE(parametricas.f_telefono_valido(v_cel), false) THEN RETURN jsonb_build_object('error', 'El celular debe tener 8 dígitos y no iniciar en 0'); END IF;
      IF v_correo IS NULL AND p_correo_requerido THEN RETURN jsonb_build_object('error', 'Indique su correo: ahí recibe su cuenta y los avisos del viaje'); END IF;
      IF v_correo IS NOT NULL AND (length(v_correo) > 200 OR NOT COALESCE(parametricas.f_correo_valido(v_correo), false)) THEN RETURN jsonb_build_object('error', 'Indique un correo válido'); END IF;
      RETURN jsonb_build_object('nombres', v_nom, 'primer_apellido', v_ap1, 'segundo_apellido', v_ap2, 'tipo_documento', v_tipo.id_clasificador, 'documento', v_doc,
                                'complemento', v_comp, 'fecha_nacimiento', v_nac, 'celular', v_cel, 'correo', v_correo);
    END $$;

    -- Datos de una persona del registro, para copiarla al registro de su parroquia.
    CREATE FUNCTION peregrinaciones.f_datos_persona(p_persona integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('nombres', parroquia.f_descifrar(p.nombres_cif, p.version_clave, p.id_parroquia),
               'primer_apellido', parroquia.f_descifrar(p.primer_apellido_cif, p.version_clave, p.id_parroquia),
               'segundo_apellido', parroquia.f_descifrar(p.segundo_apellido_cif, p.version_clave, p.id_parroquia),
               'fecha_nacimiento', CASE WHEN p.precision_nacimiento = 'EXACTA' THEN p.fecha_nacimiento END, 'celular', p.celular, 'correo', p.correo)
             || COALESCE((SELECT jsonb_build_object('tipo_documento', d.tipo, 'documento', parroquia.f_descifrar(d.numero_cif, d.version_clave, d.id_parroquia),
                                                    'complemento', parroquia.f_descifrar(d.complemento_cif, d.version_clave, d.id_parroquia))
                            FROM comun.persona_documentos d WHERE d.id_persona = p.id_persona AND d.estado = 'ACTIVO' ORDER BY d.id_documento LIMIT 1), '{}'::jsonb)
        FROM comun.personas p WHERE p.id_persona = p_persona
    $$;

    -- Deja a la persona en el registro de una parroquia o movimiento: si ya está con el mismo documento, la reutiliza.
    CREATE FUNCTION peregrinaciones.f_asegurar_persona(p_parroquia integer, d jsonb) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_ctx text := current_setting('pc.id_parroquia', true);
      v_doc text := upper(NULLIF(btrim(d ->> 'documento'), ''));
      v_id integer;
      v_version integer;
      v_clave text;
    BEGIN
      IF v_doc IS NOT NULL THEN
        PERFORM set_config('pc.id_parroquia', p_parroquia::text, true);
        SELECT c.id_persona INTO v_id FROM comun.f_coincidencias(ARRAY[v_doc]) c ORDER BY c.id_persona LIMIT 1;
        PERFORM set_config('pc.id_parroquia', COALESCE(v_ctx, ''), true);
        IF v_id IS NOT NULL THEN
          UPDATE comun.personas SET celular = COALESCE(celular, NULLIF(d ->> 'celular', '')), correo = COALESCE(correo, NULLIF(d ->> 'correo', '')) WHERE id_persona = v_id;
          RETURN v_id;
        END IF;
      END IF;
      v_version := parroquia.f_version_escritura(p_parroquia);
      v_clave := parroquia.f_clave_interna(p_parroquia, v_version);
      INSERT INTO comun.personas (id_parroquia, version_clave, nombres_cif, primer_apellido_cif, segundo_apellido_cif, fecha_nacimiento, precision_nacimiento,
                                  celular, correo, estado, transaccion, id_creado_por)
      VALUES (p_parroquia, v_version, extensiones.pgp_sym_encrypt(d ->> 'nombres', v_clave, '${PGP}'), extensiones.pgp_sym_encrypt(d ->> 'primer_apellido', v_clave, '${PGP}'),
              extensiones.pgp_sym_encrypt(d ->> 'segundo_apellido', v_clave, '${PGP}'), NULLIF(d ->> 'fecha_nacimiento', '')::date,
              CASE WHEN NULLIF(d ->> 'fecha_nacimiento', '') IS NOT NULL THEN 'EXACTA' END, NULLIF(d ->> 'celular', ''), NULLIF(d ->> 'correo', ''),
              'ACTIVA', 'CREAR_PERSONA', workflow.f_ctx_usuario())
      RETURNING id_persona INTO v_id;
      PERFORM comun.f_indexar_persona(v_id, p_parroquia, v_version, v_clave, concat_ws(' ', d ->> 'nombres', d ->> 'primer_apellido', d ->> 'segundo_apellido'), true);
      IF v_doc IS NOT NULL AND NULLIF(d ->> 'tipo_documento', '') IS NOT NULL THEN
        INSERT INTO comun.persona_documentos (id_persona, id_parroquia, version_clave, tipo, numero_cif, complemento_cif, indice_cif, id_creado_por)
        VALUES (v_id, p_parroquia, v_version, (d ->> 'tipo_documento')::integer, extensiones.pgp_sym_encrypt(v_doc, v_clave, '${PGP}'),
                extensiones.pgp_sym_encrypt(upper(NULLIF(btrim(d ->> 'complemento'), '')), v_clave, '${PGP}'), comun.f_indice_documento(v_doc, v_clave), workflow.f_ctx_usuario());
      END IF;
      RETURN v_id;
    END $$;

    -- Da un perfil del viaje (Participante o Equipo de viaje) en la parroquia o movimiento; lo reactiva si lo tenía.
    CREATE FUNCTION peregrinaciones.f_dar_perfil(p_usuario integer, p_parroquia integer, p_perfil varchar) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      UPDATE workflow.wf_perfiles_usuario SET estado_wf = 'ACTIVO', transaccion = 'ASIGNAR_USUARIO', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_usuario = p_usuario AND perfil = p_perfil AND id_parroquia = p_parroquia AND estado_wf <> 'ACTIVO';
      INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_parroquia, transaccion, id_creado_por)
      SELECT p_usuario, p_perfil, p_parroquia, 'ASIGNAR_USUARIO', workflow.f_ctx_usuario()
       WHERE NOT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario WHERE id_usuario = p_usuario AND perfil = p_perfil AND id_parroquia = p_parroquia);
    END $$;

    CREATE FUNCTION peregrinaciones.f_quitar_perfil(p_usuario integer, p_parroquia integer, p_perfil varchar) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$
      UPDATE workflow.wf_perfiles_usuario SET estado_wf = 'INACTIVO', transaccion = 'INHABILITAR_USUARIO', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_usuario = p_usuario AND perfil = p_perfil AND id_parroquia = p_parroquia AND estado_wf = 'ACTIVO'
    $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_asegurar_persona(integer, jsonb), peregrinaciones.f_dar_perfil(integer, integer, varchar),
      peregrinaciones.f_quitar_perfil(integer, integer, varchar), peregrinaciones.f_datos_persona(integer) FROM PUBLIC, pc_app;

    -- ---------------------------------------------------------------- permisos
    CREATE FUNCTION peregrinaciones.f_habilitado() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT workflow.f_ctx_parroquia() IS NOT NULL AND empresa.f_modulo_habilitado('PEREGRINACIONES') $$;
    CREATE FUNCTION peregrinaciones.f_gestiona() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT peregrinaciones.f_habilitado() AND workflow.f_tiene_rol('PEREGRINACIONES_GESTION') $$;
    CREATE FUNCTION peregrinaciones.f_consulta() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT peregrinaciones.f_habilitado() AND (workflow.f_tiene_rol('PEREGRINACIONES_GESTION') OR workflow.f_tiene_rol('PEREGRINACIONES_CONSULTA')) $$;

    -- Qué es el usuario en un viaje: GESTION (maneja todos), ORGANIZADOR, COORDINADOR, AGENCIA, CONSULTA o nada.
    CREATE FUNCTION peregrinaciones.f_rol_en(p_viaje integer) RETURNS varchar
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE
        WHEN NOT peregrinaciones.f_habilitado() OR NOT EXISTS (SELECT 1 FROM peregrinaciones.viajes v WHERE v.id_viaje = p_viaje AND v.id_parroquia = workflow.f_ctx_parroquia()) THEN NULL
        WHEN peregrinaciones.f_gestiona() THEN 'GESTION'
        ELSE COALESCE((SELECT e.funcion FROM peregrinaciones.equipo e WHERE e.id_viaje = p_viaje AND e.id_usuario = workflow.f_ctx_usuario() AND e.estado = 'ACTIVO'),
                      CASE WHEN peregrinaciones.f_consulta() THEN 'CONSULTA' END) END
    $$;
    CREATE FUNCTION peregrinaciones.f_maneja(p_viaje integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT COALESCE(peregrinaciones.f_rol_en(p_viaje) IN ('GESTION', 'ORGANIZADOR'), false) $$;
    -- Un coordinador maneja sólo las inscripciones de su delegación.
    CREATE FUNCTION peregrinaciones.f_maneja_delegacion(p_viaje integer, p_delegacion integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT peregrinaciones.f_maneja(p_viaje)
          OR (p_delegacion IS NOT NULL AND peregrinaciones.f_rol_en(p_viaje) = 'COORDINADOR'
              AND EXISTS (SELECT 1 FROM peregrinaciones.equipo e WHERE e.id_viaje = p_viaje AND e.id_usuario = workflow.f_ctx_usuario() AND e.estado = 'ACTIVO' AND e.id_delegacion = p_delegacion))
    $$;
    CREATE FUNCTION peregrinaciones.f_solo_consulta(p_viaje integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE((SELECT v.estado IN ('FINALIZADO', 'CANCELADO') AND v.servicio_hasta IS NOT NULL AND current_date > v.servicio_hasta FROM peregrinaciones.viajes v WHERE v.id_viaje = p_viaje), false)
    $$;

    -- ---------------------------------------------------------------- cobro
    CREATE FUNCTION empresa.f_tarifa_peregrinacion() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT to_jsonb(t) - 'id' - 'id_modificado_por' - 'fecha_modificado' FROM empresa.tarifa_peregrinacion t $$;

    CREATE FUNCTION empresa.f_cotizar_peregrinacion(p_participantes integer, p_organizadores integer, p_parroquia boolean) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      t empresa.tarifa_peregrinacion%ROWTYPE;
      v_par integer := LEAST(GREATEST(COALESCE(p_participantes, 0), 0), 100000);
      v_org integer := LEAST(GREATEST(COALESCE(p_organizadores, 0), 0), 10000);
      v_ep integer;
      v_eo integer;
      v_bruto numeric;
      v_dc numeric := 0;
      v_dp numeric := 0;
      v_pct numeric;
      v_desc numeric;
    BEGIN
      SELECT * INTO t FROM empresa.tarifa_peregrinacion;
      v_ep := GREATEST(v_par - t.incluye_participantes, 0);
      v_eo := GREATEST(v_org - t.incluye_organizadores, 0);
      v_bruto := t.cuota_mensual + v_ep * t.extra_participante + v_eo * t.extra_organizador;
      IF v_par >= t.umbral_participantes THEN v_dc := t.descuento_cantidad; END IF;
      IF COALESCE(p_parroquia, false) THEN v_dp := t.descuento_parroquia; END IF;
      -- Sólo el mayor de los dos descuentos.
      v_pct := GREATEST(v_dc, v_dp);
      v_desc := round(v_bruto * v_pct / 100, 2);
      RETURN jsonb_build_object('participantes', v_par, 'organizadores', v_org, 'cuota', t.cuota_mensual,
        'participantes_extra', v_ep, 'monto_participantes', v_ep * t.extra_participante, 'organizadores_extra', v_eo, 'monto_organizadores', v_eo * t.extra_organizador,
        'bruto', v_bruto, 'descuento_tipo', CASE WHEN v_pct = 0 THEN NULL WHEN v_dp >= v_dc THEN 'PARROQUIA' ELSE 'CANTIDAD' END,
        'descuento_pct', v_pct, 'descuento', v_desc, 'monto', v_bruto - v_desc);
    END $$;

    -- No se cobra a quien ya tiene un perfil pagado en una parroquia.
    CREATE FUNCTION peregrinaciones.f_cobrable(p_usuario integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT p_usuario IS NULL OR NOT EXISTS (
        SELECT 1 FROM workflow.wf_perfiles_usuario pu JOIN parroquia.parroquias pa ON pa.id_parroquia = pu.id_parroquia
         WHERE pu.id_usuario = p_usuario AND pu.estado_wf = 'ACTIVO' AND pa.tipo = 'PARROQUIA' AND pa.estado = 'ACTIVA'
           AND pu.perfil NOT IN ('TRANSCRIPTOR', 'PARTICIPANTE', 'EQUIPO_VIAJE'))
    $$;

    -- Máximo de participantes y de organizadores activos (y cobrables) en algún día del mes, dentro del servicio.
    CREATE FUNCTION peregrinaciones.f_conteo_mes(p_viaje integer, p_mes date) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH dias AS (
        SELECT d::date AS d FROM peregrinaciones.viajes v,
               generate_series(GREATEST(date_trunc('month', p_mes)::date, v.servicio_desde),
                               LEAST((date_trunc('month', p_mes) + interval '1 month - 1 day')::date, v.servicio_hasta, current_date), interval '1 day') d
         WHERE v.id_viaje = p_viaje AND v.servicio_desde IS NOT NULL)
      SELECT jsonb_build_object(
        'participantes', COALESCE((SELECT max((SELECT count(*) FROM peregrinaciones.inscripciones i
                                                WHERE i.id_viaje = p_viaje AND i.fecha_alta IS NOT NULL AND i.fecha_alta::date <= dias.d
                                                  AND (i.fecha_baja IS NULL OR i.fecha_baja::date > dias.d) AND peregrinaciones.f_cobrable(i.id_usuario))) FROM dias), 0),
        'organizadores', COALESCE((SELECT max((SELECT count(DISTINCT e.id_usuario) FROM peregrinaciones.equipo e
                                                WHERE e.id_viaje = p_viaje AND e.desde::date <= dias.d AND (e.hasta IS NULL OR e.hasta::date > dias.d)
                                                  AND peregrinaciones.f_cobrable(e.id_usuario))) FROM dias), 0))
    $$;

    CREATE FUNCTION peregrinaciones.f_cargo_mes(p_viaje integer, p_mes date) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT empresa.f_cotizar_peregrinacion((c ->> 'participantes')::integer, (c ->> 'organizadores')::integer, pa.tipo = 'PARROQUIA')
             || jsonb_build_object('mes', date_trunc('month', p_mes)::date)
        FROM peregrinaciones.viajes v JOIN parroquia.parroquias pa ON pa.id_parroquia = v.id_parroquia, peregrinaciones.f_conteo_mes(p_viaje, p_mes) c
       WHERE v.id_viaje = p_viaje
    $$;

    -- Registra el cobro de cada mes ya terminado del servicio de cada viaje. Se puede llamar varias veces.
    CREATE FUNCTION peregrinaciones.f_generar_cargos() RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_n integer;
    BEGIN
      INSERT INTO peregrinaciones.cargos (id_viaje, mes, participantes, organizadores, detalle, monto, estado, transaccion)
      SELECT v.id_viaje, m::date, (x.c ->> 'participantes')::integer, (x.c ->> 'organizadores')::integer, x.c, (x.c ->> 'monto')::numeric, 'PENDIENTE', 'GENERAR_CARGO'
        FROM peregrinaciones.viajes v
        CROSS JOIN LATERAL generate_series(date_trunc('month', v.servicio_desde), date_trunc('month', LEAST(v.servicio_hasta, (date_trunc('month', current_date) - interval '1 day')::date)), interval '1 month') m
        CROSS JOIN LATERAL (SELECT peregrinaciones.f_cargo_mes(v.id_viaje, m::date) AS c) x
       WHERE v.servicio_desde IS NOT NULL AND v.servicio_desde < date_trunc('month', current_date) AND v.servicio_hasta >= v.servicio_desde
      ON CONFLICT (id_viaje, mes) DO NOTHING;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      RETURN v_n;
    END $$;

    CREATE FUNCTION peregrinaciones.f_servicio(p_viaje integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('desde', v.servicio_desde, 'hasta', v.servicio_hasta, 'solo_consulta', peregrinaciones.f_solo_consulta(v.id_viaje),
        'estimado', CASE WHEN v.servicio_desde IS NOT NULL AND current_date BETWEEN v.servicio_desde AND v.servicio_hasta THEN peregrinaciones.f_cargo_mes(v.id_viaje, current_date) END,
        'cargos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', k.id_cargo, 'mes', k.mes, 'participantes', k.participantes, 'organizadores', k.organizadores, 'detalle', k.detalle,
                                                                'monto', k.monto, 'estado', k.estado, 'estado_descripcion', s.descripcion, 'estado_tono', s.tono, 'referencia', k.referencia) ORDER BY k.mes DESC), '[]'::jsonb)
                     FROM peregrinaciones.cargos k JOIN workflow.wf_estados s ON s.tabla = 'CARGOS_PEREGRINACION' AND s.estado = k.estado WHERE k.id_viaje = v.id_viaje))
        FROM peregrinaciones.viajes v WHERE v.id_viaje = p_viaje
    $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_servicio(integer), peregrinaciones.f_conteo_mes(integer, date), peregrinaciones.f_cargo_mes(integer, date) FROM PUBLIC, pc_app;

    -- ---------------------------------------------------------------- consultas del organizador
    CREATE FUNCTION peregrinaciones.f_nombre_inscrito(i peregrinaciones.inscripciones) RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN i.id_persona IS NOT NULL THEN (SELECT comun.f_nombre(p) FROM comun.personas p WHERE p.id_persona = i.id_persona)
                  ELSE (SELECT concat_ws(' ', x ->> 'nombres', x ->> 'primer_apellido', x ->> 'segundo_apellido')
                          FROM (SELECT parroquia.f_descifrar(i.datos_cif, i.version_clave, v.id_parroquia)::jsonb AS x FROM peregrinaciones.viajes v WHERE v.id_viaje = i.id_viaje) y) END
    $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_nombre_inscrito(peregrinaciones.inscripciones) FROM PUBLIC, pc_app;

    CREATE FUNCTION peregrinaciones.f_destinos(p_viaje integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', d.id_destino, 'id_pais', d.id_pais, 'pais', pa.nombre, 'nacional', COALESCE((pa.atributos ->> 'nacional')::boolean, false),
               'id_territorio', d.id_territorio, 'ciudad', COALESCE(d.ciudad, t.nombre), 'lugar', d.lugar, 'llegada', d.llegada, 'salida', d.salida, 'descripcion', d.descripcion) ORDER BY d.orden), '[]'::jsonb)
        FROM peregrinaciones.destinos d JOIN parametricas.par_clasificador pa ON pa.id_clasificador = d.id_pais
        LEFT JOIN parametricas.par_territorial t ON t.id_parametro = d.id_territorio
       WHERE d.id_viaje = p_viaje
    $$;
    CREATE FUNCTION peregrinaciones.f_itinerario(p_viaje integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', i.id_dia, 'fecha', i.fecha, 'titulo', i.titulo, 'descripcion', i.descripcion, 'id_destino', i.id_destino, 'destino', d.lugar) ORDER BY i.fecha, i.orden), '[]'::jsonb)
        FROM peregrinaciones.itinerario i LEFT JOIN peregrinaciones.destinos d ON d.id_destino = i.id_destino WHERE i.id_viaje = p_viaje
    $$;
    CREATE FUNCTION peregrinaciones.f_resumen_destinos(p_viaje integer) RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT string_agg(d.lugar || CASE WHEN COALESCE((pa.atributos ->> 'nacional')::boolean, false) THEN '' ELSE ' (' || pa.nombre || ')' END, ' · ' ORDER BY d.orden)
        FROM peregrinaciones.destinos d JOIN parametricas.par_clasificador pa ON pa.id_clasificador = d.id_pais WHERE d.id_viaje = p_viaje
    $$;

    CREATE FUNCTION peregrinaciones.f_parametros() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN peregrinaciones.f_habilitado() AND (peregrinaciones.f_consulta() OR workflow.f_tiene_rol('PEREGRINACIONES_EQUIPO')) THEN jsonb_build_object(
        'hoy', current_date,
        'es_movimiento', parroquia.f_tipo_entidad(workflow.f_ctx_parroquia()) = 'MOVIMIENTO',
        'puede_crear', peregrinaciones.f_gestiona(),
        'monedas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', h.id_clasificador, 'nombre', h.nombre, 'simbolo', COALESCE(h.atributos ->> 'simbolo', h.codigo), 'codigo', h.codigo) ORDER BY h.orden), '[]'::jsonb)
                      FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre WHERE g.codigo = 'MONEDA' AND g.id_padre IS NULL AND h.estado = 'ACTIVO'),
        'paises', ${opcionesClas('PAIS')},
        'tipos_documento', ${opcionesClas('TIPO_DOCUMENTO')},
        'grupos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.id_grupo, 'nombre', g.nombre) ORDER BY g.nombre), '[]'::jsonb)
                     FROM grupos.grupos g WHERE g.id_parroquia = workflow.f_ctx_parroquia() AND g.estado = 'ACTIVO'),
        'usuarios', (SELECT COALESCE(jsonb_agg(DISTINCT jsonb_build_object('id', u.id_usuario, 'nombre', u.nombres || ' ' || u.apellidos, 'descripcion', u.correo)), '[]'::jsonb)
                       FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_usuario u ON u.id_usuario = pu.id_usuario
                      WHERE pu.id_parroquia = workflow.f_ctx_parroquia() AND pu.estado_wf = 'ACTIVO' AND pu.perfil NOT IN ('PARTICIPANTE', 'TRANSCRIPTOR') AND u.estado_wf = 'ACTIVO'),
        'tarifa', empresa.f_tarifa_peregrinacion()) END
    $$;

    CREATE FUNCTION peregrinaciones.f_listar()
    RETURNS TABLE (id integer, codigo varchar, titulo varchar, fecha_salida date, fecha_regreso date, destinos text, inscritos bigint, por_aceptar bigint, cupo integer,
                   mi_rol varchar, estado varchar, estado_descripcion varchar, estado_tono varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT v.id_viaje, v.codigo, v.titulo, v.fecha_salida, v.fecha_regreso, peregrinaciones.f_resumen_destinos(v.id_viaje),
             (SELECT count(*) FROM peregrinaciones.inscripciones i WHERE i.id_viaje = v.id_viaje AND i.estado = 'INSCRITA'),
             (SELECT count(*) FROM peregrinaciones.inscripciones i WHERE i.id_viaje = v.id_viaje AND i.estado = 'PREINSCRITA'),
             v.cupo, peregrinaciones.f_rol_en(v.id_viaje), v.estado, s.descripcion, s.tono
        FROM peregrinaciones.viajes v JOIN workflow.wf_estados s ON s.tabla = 'VIAJES' AND s.estado = v.estado
       WHERE v.id_parroquia = workflow.f_ctx_parroquia() AND peregrinaciones.f_rol_en(v.id_viaje) IS NOT NULL
       ORDER BY v.estado IN ('FINALIZADO', 'CANCELADO'), v.fecha_salida DESC
    $$;

    CREATE FUNCTION peregrinaciones.f_viaje(p_viaje integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v peregrinaciones.viajes%ROWTYPE;
      v_rol varchar := peregrinaciones.f_rol_en(p_viaje);
      v_maneja boolean;
      v_mis integer[];
    BEGIN
      IF v_rol IS NULL THEN RETURN NULL; END IF;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = p_viaje;
      v_maneja := v_rol IN ('GESTION', 'ORGANIZADOR') AND NOT peregrinaciones.f_solo_consulta(p_viaje);
      SELECT array_agg(e.id_delegacion) INTO v_mis FROM peregrinaciones.equipo e WHERE e.id_viaje = p_viaje AND e.id_usuario = workflow.f_ctx_usuario() AND e.estado = 'ACTIVO' AND e.funcion = 'COORDINADOR';
      RETURN jsonb_build_object(
        'id', v.id_viaje, 'codigo', v.codigo, 'titulo', v.titulo, 'objetivo', v.objetivo, 'condiciones', v.condiciones, 'descripcion', v.descripcion,
        'id_moneda', v.id_moneda, 'moneda', peregrinaciones.f_moneda(v.id_moneda), 'fecha_salida', v.fecha_salida, 'fecha_regreso', v.fecha_regreso,
        'inscripcion_desde', v.inscripcion_desde, 'inscripcion_hasta', v.inscripcion_hasta, 'cupo', v.cupo, 'publica', v.publica,
        'id_grupo', v.id_grupo, 'grupo', (SELECT g.nombre FROM grupos.grupos g WHERE g.id_grupo = v.id_grupo), 'motivo', v.motivo,
        'estado', v.estado, 'estado_descripcion', (SELECT s.descripcion FROM workflow.wf_estados s WHERE s.tabla = 'VIAJES' AND s.estado = v.estado),
        'estado_tono', (SELECT s.tono FROM workflow.wf_estados s WHERE s.tabla = 'VIAJES' AND s.estado = v.estado),
        'mi_rol', v_rol, 'maneja', v_maneja, 'solo_consulta', peregrinaciones.f_solo_consulta(p_viaje),
        'acciones', CASE WHEN v_maneja THEN (SELECT COALESCE(jsonb_agg(a), '[]'::jsonb) FROM jsonb_array_elements(${acciones('VIAJES', 'v.estado')}) a
                                              WHERE a ->> 'transaccion' <> 'CANCELAR_VIAJE' OR v_rol = 'GESTION') ELSE '[]'::jsonb END,
        'destinos', peregrinaciones.f_destinos(p_viaje),
        'itinerario', peregrinaciones.f_itinerario(p_viaje),
        'opciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', o.id_opcion, 'nombre', o.nombre, 'descripcion', o.descripcion, 'precio', o.precio, 'estado', o.estado,
                                                                  'inscritos', (SELECT count(*) FROM peregrinaciones.inscripciones i WHERE i.id_opcion = o.id_opcion AND i.estado = 'INSCRITA')) ORDER BY o.orden), '[]'::jsonb)
                       FROM peregrinaciones.opciones o WHERE o.id_viaje = p_viaje),
        'delegaciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', d.id_delegacion, 'nombre', d.nombre, 'id_parroquia_ref', d.id_parroquia_ref, 'parroquia', pa.nombre,
                                                                      'id_territorio', d.id_territorio, 'municipio', t.nombre, 'estado', d.estado,
                                                                      'inscritos', (SELECT count(*) FROM peregrinaciones.inscripciones i WHERE i.id_delegacion = d.id_delegacion AND i.estado = 'INSCRITA')) ORDER BY d.orden), '[]'::jsonb)
                           FROM peregrinaciones.delegaciones d LEFT JOIN parroquia.parroquias pa ON pa.id_parroquia = d.id_parroquia_ref
                           LEFT JOIN parametricas.par_territorial t ON t.id_parametro = d.id_territorio WHERE d.id_viaje = p_viaje),
        'equipo', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', e.id_equipo, 'id_usuario', e.id_usuario, 'nombre', u.nombres || ' ' || u.apellidos, 'correo', u.correo, 'telefono', u.telefono,
                                                                'funcion', e.funcion, 'id_delegacion', e.id_delegacion, 'delegacion', d.nombre, 'desde', e.desde,
                                                                'acciones', CASE WHEN v_maneja THEN ${acciones('EQUIPO_VIAJE', 'e.estado')} ELSE '[]'::jsonb END)
                                              ORDER BY array_position(ARRAY['ORGANIZADOR', 'COORDINADOR', 'AGENCIA'], e.funcion::text), u.nombres), '[]'::jsonb)
                     FROM peregrinaciones.equipo e JOIN workflow.wf_usuario u ON u.id_usuario = e.id_usuario LEFT JOIN peregrinaciones.delegaciones d ON d.id_delegacion = e.id_delegacion
                    WHERE e.id_viaje = p_viaje AND e.estado = 'ACTIVO'),
        'inscripciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', i.id_inscripcion, 'codigo', i.codigo, 'nombre', peregrinaciones.f_nombre_inscrito(i),
                                                                       'correo', COALESCE(i.correo, (SELECT p.correo FROM comun.personas p WHERE p.id_persona = i.id_persona)),
                                                                       'celular', COALESCE(i.celular, (SELECT p.celular FROM comun.personas p WHERE p.id_persona = i.id_persona)),
                                                                       'id_opcion', i.id_opcion, 'opcion', o.nombre, 'precio', o.precio, 'id_delegacion', i.id_delegacion, 'delegacion', d.nombre,
                                                                       'parroquia_origen', po.nombre, 'canal', i.canal, 'tiene_cuenta', i.id_usuario IS NOT NULL,
                                                                       'fecha', i.fecha_creado, 'fecha_alta', i.fecha_alta, 'motivo', i.motivo,
                                                                       'estado', i.estado, 'estado_descripcion', s.descripcion, 'estado_tono', s.tono,
                                                                       'acciones', CASE WHEN NOT peregrinaciones.f_solo_consulta(p_viaje) AND (v_maneja OR i.id_delegacion = ANY (v_mis))
                                                                                        THEN ${acciones('INSCRIPCIONES_VIAJE', 'i.estado')} ELSE '[]'::jsonb END)
                                                    ORDER BY i.estado <> 'PREINSCRITA', i.fecha_creado DESC), '[]'::jsonb)
                            FROM peregrinaciones.inscripciones i JOIN peregrinaciones.opciones o ON o.id_opcion = i.id_opcion
                            LEFT JOIN peregrinaciones.delegaciones d ON d.id_delegacion = i.id_delegacion
                            LEFT JOIN parroquia.parroquias po ON po.id_parroquia = i.id_parroquia_origen
                            JOIN workflow.wf_estados s ON s.tabla = 'INSCRIPCIONES_VIAJE' AND s.estado = i.estado
                           WHERE i.id_viaje = p_viaje AND (v_rol IN ('GESTION', 'ORGANIZADOR', 'AGENCIA', 'CONSULTA') OR i.id_delegacion = ANY (v_mis))),
        'puede_inscribir', NOT peregrinaciones.f_solo_consulta(p_viaje) AND v.estado IN ('ABIERTA', 'CERRADA') AND (v_maneja OR v_mis IS NOT NULL),
        'mis_delegaciones', to_jsonb(COALESCE(v_mis, '{}')),
        'servicio', CASE WHEN v_rol IN ('GESTION', 'ORGANIZADOR') THEN peregrinaciones.f_servicio(p_viaje) END);
    END $$;

    -- Lo que ve un participante de sus viajes en esta parroquia o movimiento.
    CREATE FUNCTION peregrinaciones.f_mis_viajes() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'id', i.id_inscripcion, 'codigo', i.codigo, 'estado', i.estado, 'estado_descripcion', s.descripcion, 'estado_tono', s.tono,
               'opcion', o.nombre, 'precio', o.precio, 'delegacion', d.nombre, 'moneda', peregrinaciones.f_moneda(v.id_moneda),
               'viaje', jsonb_build_object('id', v.id_viaje, 'codigo', v.codigo, 'titulo', v.titulo, 'objetivo', v.objetivo, 'condiciones', v.condiciones, 'descripcion', v.descripcion,
                                           'fecha_salida', v.fecha_salida, 'fecha_regreso', v.fecha_regreso, 'estado', v.estado,
                                           'destinos', peregrinaciones.f_destinos(v.id_viaje), 'itinerario', peregrinaciones.f_itinerario(v.id_viaje)),
               'contactos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('nombre', u.nombres || ' ' || u.apellidos, 'correo', u.correo, 'telefono', u.telefono,
                                                                          'funcion', e.funcion) ORDER BY e.funcion DESC), '[]'::jsonb)
                               FROM peregrinaciones.equipo e JOIN workflow.wf_usuario u ON u.id_usuario = e.id_usuario
                              WHERE e.id_viaje = v.id_viaje AND e.estado = 'ACTIVO' AND (e.funcion = 'ORGANIZADOR' OR e.id_delegacion = i.id_delegacion)))
             ORDER BY v.fecha_salida DESC), '[]'::jsonb)
        FROM peregrinaciones.inscripciones i JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje
        JOIN peregrinaciones.opciones o ON o.id_opcion = i.id_opcion LEFT JOIN peregrinaciones.delegaciones d ON d.id_delegacion = i.id_delegacion
        JOIN workflow.wf_estados s ON s.tabla = 'INSCRIPCIONES_VIAJE' AND s.estado = i.estado
       WHERE peregrinaciones.f_habilitado() AND v.id_parroquia = workflow.f_ctx_parroquia() AND i.id_usuario = workflow.f_ctx_usuario() AND i.estado IN ('INSCRITA', 'RETIRADA')
    $$;

    CREATE FUNCTION peregrinaciones.f_contar_por_aceptar() RETURNS bigint
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*) FROM peregrinaciones.inscripciones i JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje
       WHERE v.id_parroquia = workflow.f_ctx_parroquia() AND i.estado = 'PREINSCRITA' AND peregrinaciones.f_maneja_delegacion(v.id_viaje, i.id_delegacion)
    $$;

    -- Para avisar por correo a quien se inscribió o se sumó al equipo.
    CREATE FUNCTION peregrinaciones.f_aviso_inscripcion(p_inscripcion integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('correo', COALESCE(u.correo::text, i.correo), 'nombres', COALESCE(u.nombres, peregrinaciones.f_nombre_inscrito(i)), 'viaje', v.titulo,
                                'organiza', pa.nombre, 'estado', i.estado, 'motivo', i.motivo, 'codigo', i.codigo, 'codigo_viaje', v.codigo)
        FROM peregrinaciones.inscripciones i JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje JOIN parroquia.parroquias pa ON pa.id_parroquia = v.id_parroquia
        LEFT JOIN workflow.wf_usuario u ON u.id_usuario = i.id_usuario
       WHERE i.id_inscripcion = p_inscripcion AND peregrinaciones.f_rol_en(v.id_viaje) IS NOT NULL
    $$;
    CREATE FUNCTION peregrinaciones.f_aviso_equipo(p_equipo integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('correo', u.correo, 'nombres', u.nombres, 'viaje', v.titulo, 'organiza', pa.nombre, 'funcion', e.funcion)
        FROM peregrinaciones.equipo e JOIN workflow.wf_usuario u ON u.id_usuario = e.id_usuario JOIN peregrinaciones.viajes v ON v.id_viaje = e.id_viaje
        JOIN parroquia.parroquias pa ON pa.id_parroquia = v.id_parroquia
       WHERE e.id_equipo = p_equipo AND peregrinaciones.f_maneja(v.id_viaje)
    $$;

    -- ---------------------------------------------------------------- gestión del viaje
    CREATE PROCEDURE peregrinaciones.p_gestion_viaje(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      v peregrinaciones.viajes%ROWTYPE;
      v_sig varchar;
      v_parte varchar := COALESCE(NULLIF(j ->> 'parte', ''), 'DATOS');
      v_salida date;
      v_regreso date;
      v_desde date;
      v_hasta date;
      v_cupo integer;
      v_grupo integer := NULLIF(j ->> 'id_grupo', '')::integer;
      v_meses integer;
      v_codigo varchar;
      v_id integer;
      v_ids integer[];
      v_lista jsonb;
      v_nacional boolean;
      v_ll date;
      v_sa date;
      x jsonb;
      k integer;
    BEGIN
      IF v_p IS NULL OR NOT peregrinaciones.f_habilitado() THEN ${DENEGADO} END IF;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = NULLIF(j ->> 'id', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(v.estado, 'INICIAL'), v_tr, 'VIAJES');
      IF v_sig IS NULL OR (v.id_viaje IS NULL) <> (v_tr = 'CREAR_VIAJE') THEN ${DENEGADO} END IF;
      IF v_tr IN ('CREAR_VIAJE', 'CANCELAR_VIAJE') AND NOT peregrinaciones.f_gestiona() THEN ${DENEGADO} END IF;
      IF v_tr <> 'CREAR_VIAJE' AND NOT peregrinaciones.f_maneja(v.id_viaje) THEN ${DENEGADO} END IF;
      IF v.id_viaje IS NOT NULL AND peregrinaciones.f_solo_consulta(v.id_viaje) THEN notificacion := 'El servicio de este viaje terminó: queda sólo para consulta'; RETURN; END IF;
      SELECT meses_cierre INTO v_meses FROM empresa.tarifa_peregrinacion;

      IF v_tr = 'CREAR_VIAJE' OR (v_tr = 'EDITAR_VIAJE' AND v_parte = 'DATOS') THEN
        IF length(btrim(COALESCE(j ->> 'titulo', ''))) NOT BETWEEN 3 AND 160 THEN notificacion := 'Indique el nombre del viaje (de 3 a 160 caracteres)'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'objetivo', ''))) NOT BETWEEN 3 AND 2000 THEN notificacion := 'Indique el objetivo (hasta 2.000 caracteres)'; RETURN; END IF;
        IF length(COALESCE(j ->> 'condiciones', '')) > 5000 THEN notificacion := 'Las condiciones pueden tener hasta 5.000 caracteres'; RETURN; END IF;
        IF length(COALESCE(j ->> 'descripcion', '')) > 3000 THEN notificacion := 'La descripción puede tener hasta 3.000 caracteres'; RETURN; END IF;
        IF NOT ${enGrupo('MONEDA', "NULLIF(j ->> 'id_moneda', '')::integer")} THEN notificacion := 'Elija la moneda de los precios'; RETURN; END IF;
        IF NOT ${fechaValida("j ->> 'fecha_salida'")} OR NOT ${fechaValida("j ->> 'fecha_regreso'")} THEN notificacion := 'Indique las fechas de salida y de regreso'; RETURN; END IF;
        BEGIN
          v_salida := (j ->> 'fecha_salida')::date; v_regreso := (j ->> 'fecha_regreso')::date;
          v_desde := CASE WHEN ${fechaValida("j ->> 'inscripcion_desde'")} THEN (j ->> 'inscripcion_desde')::date END;
          v_hasta := CASE WHEN ${fechaValida("j ->> 'inscripcion_hasta'")} THEN (j ->> 'inscripcion_hasta')::date END;
        EXCEPTION WHEN OTHERS THEN notificacion := 'Revise las fechas'; RETURN;
        END;
        IF v_regreso < v_salida THEN notificacion := 'El regreso no puede ser antes de la salida'; RETURN; END IF;
        IF v_desde IS NOT NULL AND v_hasta IS NOT NULL AND v_hasta < v_desde THEN notificacion := 'El fin de las inscripciones no puede ser antes de su inicio'; RETURN; END IF;
        IF NULLIF(j ->> 'cupo', '') IS NOT NULL THEN
          IF (j ->> 'cupo') !~ '^[0-9]{1,5}$' OR (j ->> 'cupo')::integer NOT BETWEEN 1 AND 10000 THEN notificacion := 'El cupo va de 1 a 10.000 personas'; RETURN; END IF;
          v_cupo := (j ->> 'cupo')::integer;
          IF v.id_viaje IS NOT NULL AND v_cupo < (SELECT count(*) FROM peregrinaciones.inscripciones WHERE id_viaje = v.id_viaje AND estado = 'INSCRITA') THEN
            notificacion := 'Ya hay más inscritos que ese cupo'; RETURN;
          END IF;
        END IF;
        IF v_grupo IS NOT NULL AND NOT EXISTS (SELECT 1 FROM grupos.grupos WHERE id_grupo = v_grupo AND id_parroquia = v_p AND estado = 'ACTIVO') THEN notificacion := 'Elija un grupo habilitado'; RETURN; END IF;
        -- Ya con inscritos en otra moneda, cambiarla confundiría lo que cada uno debe.
        IF v.id_viaje IS NOT NULL AND v.id_moneda <> (j ->> 'id_moneda')::integer AND EXISTS (SELECT 1 FROM peregrinaciones.inscripciones WHERE id_viaje = v.id_viaje AND estado IN ('PREINSCRITA', 'INSCRITA')) THEN
          notificacion := 'El viaje ya tiene inscritos: la moneda no se puede cambiar'; RETURN;
        END IF;

        IF v_tr = 'CREAR_VIAJE' THEN
          LOOP
            v_codigo := peregrinaciones.f_codigo(8);
            EXIT WHEN NOT EXISTS (SELECT 1 FROM peregrinaciones.viajes WHERE codigo = v_codigo);
          END LOOP;
          INSERT INTO peregrinaciones.viajes (id_parroquia, codigo, titulo, objetivo, condiciones, descripcion, id_moneda, fecha_salida, fecha_regreso, inscripcion_desde, inscripcion_hasta,
                                              cupo, publica, id_grupo, estado, transaccion, id_creado_por)
          VALUES (v_p, v_codigo, btrim(j ->> 'titulo'), btrim(j ->> 'objetivo'), NULLIF(btrim(j ->> 'condiciones'), ''), NULLIF(btrim(j ->> 'descripcion'), ''), (j ->> 'id_moneda')::integer,
                  v_salida, v_regreso, v_desde, v_hasta, v_cupo, COALESCE((j ->> 'publica')::boolean, false), v_grupo, v_sig, v_tr, workflow.f_ctx_usuario())
          RETURNING id_viaje INTO v_id;
          -- Quien lo crea queda como organizador.
          INSERT INTO peregrinaciones.equipo (id_viaje, id_usuario, funcion, estado, transaccion, id_creado_por)
          VALUES (v_id, workflow.f_ctx_usuario(), 'ORGANIZADOR', 'ACTIVO', 'AGREGAR_EQUIPO', workflow.f_ctx_usuario());
          datoadicional := v_id; correcto := true; codigoresultado := 200;
          notificacion := 'Viaje creado. Agregue los destinos y las opciones de precio para abrir las inscripciones'; RETURN;
        END IF;
        IF EXISTS (SELECT 1 FROM peregrinaciones.destinos d WHERE d.id_viaje = v.id_viaje AND ((d.llegada IS NOT NULL AND d.llegada NOT BETWEEN v_salida AND v_regreso) OR (d.salida IS NOT NULL AND d.salida NOT BETWEEN v_salida AND v_regreso)))
           OR EXISTS (SELECT 1 FROM peregrinaciones.itinerario i WHERE i.id_viaje = v.id_viaje AND i.fecha NOT BETWEEN v_salida AND v_regreso) THEN
          notificacion := 'Hay destinos o días del itinerario fuera de esas fechas: ajústelos primero'; RETURN;
        END IF;
        UPDATE peregrinaciones.viajes SET titulo = btrim(j ->> 'titulo'), objetivo = btrim(j ->> 'objetivo'), condiciones = NULLIF(btrim(j ->> 'condiciones'), ''),
               descripcion = NULLIF(btrim(j ->> 'descripcion'), ''), id_moneda = (j ->> 'id_moneda')::integer, fecha_salida = v_salida, fecha_regreso = v_regreso,
               inscripcion_desde = v_desde, inscripcion_hasta = v_hasta, cupo = v_cupo, publica = COALESCE((j ->> 'publica')::boolean, false), id_grupo = v_grupo,
               servicio_hasta = CASE WHEN servicio_desde IS NOT NULL AND estado IN ('ABIERTA', 'CERRADA') THEN (v_regreso + make_interval(months => v_meses))::date ELSE servicio_hasta END,
               transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_viaje = v.id_viaje;
        datoadicional := v.id_viaje; correcto := true; codigoresultado := 200; notificacion := 'Datos del viaje guardados'; RETURN;
      END IF;

      IF v_tr = 'EDITAR_VIAJE' AND v_parte = 'DESTINOS' THEN
        v_lista := COALESCE(j -> 'destinos', '[]'::jsonb);
        IF jsonb_typeof(v_lista) <> 'array' OR jsonb_array_length(v_lista) NOT BETWEEN 1 AND 20 THEN notificacion := 'Indique de 1 a 20 destinos'; RETURN; END IF;
        k := 0;
        FOR x IN SELECT * FROM jsonb_array_elements(v_lista) LOOP
          k := k + 1;
          SELECT COALESCE((h.atributos ->> 'nacional')::boolean, false) INTO v_nacional
            FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre AND g.codigo = 'PAIS' AND g.id_padre IS NULL
           WHERE h.id_clasificador = NULLIF(x ->> 'id_pais', '')::integer AND h.estado = 'ACTIVO';
          IF v_nacional IS NULL THEN notificacion := format('Destino %s: elija el país', k); RETURN; END IF;
          IF v_nacional AND NOT EXISTS (SELECT 1 FROM parametricas.par_territorial WHERE id_parametro = NULLIF(x ->> 'id_territorio', '')::integer AND id_nivel = 3) THEN
            notificacion := format('Destino %s: elija el municipio', k); RETURN;
          END IF;
          IF NOT v_nacional AND length(btrim(COALESCE(x ->> 'ciudad', ''))) NOT BETWEEN 2 AND 120 THEN notificacion := format('Destino %s: indique la ciudad', k); RETURN; END IF;
          IF length(btrim(COALESCE(x ->> 'lugar', ''))) NOT BETWEEN 2 AND 160 THEN notificacion := format('Destino %s: indique el lugar o santuario', k); RETURN; END IF;
          IF length(COALESCE(x ->> 'descripcion', '')) > 1000 THEN notificacion := format('Destino %s: la descripción puede tener hasta 1.000 caracteres', k); RETURN; END IF;
          BEGIN
            v_ll := CASE WHEN ${fechaValida("x ->> 'llegada'")} THEN (x ->> 'llegada')::date END;
            v_sa := CASE WHEN ${fechaValida("x ->> 'salida'")} THEN (x ->> 'salida')::date END;
          EXCEPTION WHEN OTHERS THEN notificacion := format('Destino %s: revise las fechas', k); RETURN;
          END;
          IF (v_ll IS NOT NULL AND v_ll NOT BETWEEN v.fecha_salida AND v.fecha_regreso) OR (v_sa IS NOT NULL AND v_sa NOT BETWEEN v.fecha_salida AND v.fecha_regreso) THEN
            notificacion := format('Destino %s: las fechas deben estar entre la salida y el regreso del viaje', k); RETURN;
          END IF;
          IF v_ll IS NOT NULL AND v_sa IS NOT NULL AND v_sa < v_ll THEN notificacion := format('Destino %s: la salida no puede ser antes de la llegada', k); RETURN; END IF;
          IF NULLIF(x ->> 'id', '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM peregrinaciones.destinos WHERE id_destino = (x ->> 'id')::integer AND id_viaje = v.id_viaje) THEN ${DENEGADO} END IF;
        END LOOP;
        SELECT array_agg((y ->> 'id')::integer) INTO v_ids FROM jsonb_array_elements(v_lista) y WHERE NULLIF(y ->> 'id', '') IS NOT NULL;
        UPDATE peregrinaciones.itinerario SET id_destino = NULL WHERE id_viaje = v.id_viaje AND id_destino IS NOT NULL AND NOT (id_destino = ANY (COALESCE(v_ids, '{}')));
        DELETE FROM peregrinaciones.destinos WHERE id_viaje = v.id_viaje AND NOT (id_destino = ANY (COALESCE(v_ids, '{}')));
        k := 0;
        FOR x IN SELECT * FROM jsonb_array_elements(v_lista) LOOP
          k := k + 1;
          SELECT COALESCE((atributos ->> 'nacional')::boolean, false) INTO v_nacional FROM parametricas.par_clasificador WHERE id_clasificador = (x ->> 'id_pais')::integer;
          v_ll := CASE WHEN ${fechaValida("x ->> 'llegada'")} THEN (x ->> 'llegada')::date END;
          v_sa := CASE WHEN ${fechaValida("x ->> 'salida'")} THEN (x ->> 'salida')::date END;
          IF NULLIF(x ->> 'id', '') IS NULL THEN
            INSERT INTO peregrinaciones.destinos (id_viaje, orden, id_pais, id_territorio, ciudad, lugar, llegada, salida, descripcion)
            VALUES (v.id_viaje, k, (x ->> 'id_pais')::integer, CASE WHEN v_nacional THEN (x ->> 'id_territorio')::integer END, CASE WHEN NOT v_nacional THEN btrim(x ->> 'ciudad') END,
                    btrim(x ->> 'lugar'), v_ll, v_sa, NULLIF(btrim(x ->> 'descripcion'), ''));
          ELSE
            UPDATE peregrinaciones.destinos SET orden = k, id_pais = (x ->> 'id_pais')::integer, id_territorio = CASE WHEN v_nacional THEN (x ->> 'id_territorio')::integer END,
                   ciudad = CASE WHEN NOT v_nacional THEN btrim(x ->> 'ciudad') END, lugar = btrim(x ->> 'lugar'), llegada = v_ll, salida = v_sa, descripcion = NULLIF(btrim(x ->> 'descripcion'), '')
             WHERE id_destino = (x ->> 'id')::integer;
          END IF;
        END LOOP;
        UPDATE peregrinaciones.viajes SET transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_viaje = v.id_viaje;
        datoadicional := v.id_viaje; correcto := true; codigoresultado := 200; notificacion := 'Destinos guardados'; RETURN;
      END IF;

      IF v_tr = 'EDITAR_VIAJE' AND v_parte = 'ITINERARIO' THEN
        v_lista := COALESCE(j -> 'itinerario', '[]'::jsonb);
        IF jsonb_typeof(v_lista) <> 'array' OR jsonb_array_length(v_lista) > 300 THEN notificacion := 'El itinerario puede tener hasta 300 actividades'; RETURN; END IF;
        k := 0;
        FOR x IN SELECT * FROM jsonb_array_elements(v_lista) LOOP
          k := k + 1;
          IF NOT ${fechaValida("x ->> 'fecha'")} THEN notificacion := format('Actividad %s: indique la fecha', k); RETURN; END IF;
          BEGIN v_ll := (x ->> 'fecha')::date; EXCEPTION WHEN OTHERS THEN notificacion := format('Actividad %s: revise la fecha', k); RETURN; END;
          IF v_ll NOT BETWEEN v.fecha_salida AND v.fecha_regreso THEN notificacion := format('Actividad %s: la fecha debe estar entre la salida y el regreso', k); RETURN; END IF;
          IF length(btrim(COALESCE(x ->> 'titulo', ''))) NOT BETWEEN 2 AND 160 THEN notificacion := format('Actividad %s: indique qué se hace', k); RETURN; END IF;
          IF length(COALESCE(x ->> 'descripcion', '')) > 2000 THEN notificacion := format('Actividad %s: el detalle puede tener hasta 2.000 caracteres', k); RETURN; END IF;
          IF NULLIF(x ->> 'id_destino', '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM peregrinaciones.destinos WHERE id_destino = (x ->> 'id_destino')::integer AND id_viaje = v.id_viaje) THEN
            notificacion := format('Actividad %s: elija un destino del viaje', k); RETURN;
          END IF;
        END LOOP;
        DELETE FROM peregrinaciones.itinerario WHERE id_viaje = v.id_viaje;
        INSERT INTO peregrinaciones.itinerario (id_viaje, fecha, orden, titulo, descripcion, id_destino)
        SELECT v.id_viaje, (y ->> 'fecha')::date, o, btrim(y ->> 'titulo'), NULLIF(btrim(y ->> 'descripcion'), ''), NULLIF(y ->> 'id_destino', '')::integer
          FROM jsonb_array_elements(v_lista) WITH ORDINALITY AS t(y, o);
        UPDATE peregrinaciones.viajes SET transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_viaje = v.id_viaje;
        datoadicional := v.id_viaje; correcto := true; codigoresultado := 200; notificacion := 'Itinerario guardado'; RETURN;
      END IF;

      IF v_tr = 'EDITAR_VIAJE' AND v_parte = 'OPCIONES' THEN
        v_lista := COALESCE(j -> 'opciones', '[]'::jsonb);
        IF jsonb_typeof(v_lista) <> 'array' OR jsonb_array_length(v_lista) NOT BETWEEN 1 AND 20 THEN notificacion := 'Indique de 1 a 20 opciones de precio'; RETURN; END IF;
        k := 0;
        FOR x IN SELECT * FROM jsonb_array_elements(v_lista) LOOP
          k := k + 1;
          IF length(btrim(COALESCE(x ->> 'nombre', ''))) NOT BETWEEN 2 AND 120 THEN notificacion := format('Opción %s: indique el nombre', k); RETURN; END IF;
          IF length(COALESCE(x ->> 'descripcion', '')) > 500 THEN notificacion := format('Opción %s: lo que incluye puede tener hasta 500 caracteres', k); RETURN; END IF;
          IF COALESCE(x ->> 'precio', '') !~ '^[0-9]{1,9}([.][0-9]{1,2})?$' THEN notificacion := format('Opción %s: indique el precio', k); RETURN; END IF;
          IF NULLIF(x ->> 'id', '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM peregrinaciones.opciones WHERE id_opcion = (x ->> 'id')::integer AND id_viaje = v.id_viaje) THEN ${DENEGADO} END IF;
        END LOOP;
        SELECT array_agg((y ->> 'id')::integer) INTO v_ids FROM jsonb_array_elements(v_lista) y WHERE NULLIF(y ->> 'id', '') IS NOT NULL;
        -- Una opción que ya eligió alguien no se borra: deja de ofrecerse.
        UPDATE peregrinaciones.opciones o SET estado = 'INACTIVA' WHERE o.id_viaje = v.id_viaje AND NOT (o.id_opcion = ANY (COALESCE(v_ids, '{}')))
           AND EXISTS (SELECT 1 FROM peregrinaciones.inscripciones i WHERE i.id_opcion = o.id_opcion);
        DELETE FROM peregrinaciones.opciones o WHERE o.id_viaje = v.id_viaje AND NOT (o.id_opcion = ANY (COALESCE(v_ids, '{}')))
           AND NOT EXISTS (SELECT 1 FROM peregrinaciones.inscripciones i WHERE i.id_opcion = o.id_opcion);
        k := 0;
        FOR x IN SELECT * FROM jsonb_array_elements(v_lista) LOOP
          k := k + 1;
          IF NULLIF(x ->> 'id', '') IS NULL THEN
            INSERT INTO peregrinaciones.opciones (id_viaje, orden, nombre, descripcion, precio, estado)
            VALUES (v.id_viaje, k, btrim(x ->> 'nombre'), NULLIF(btrim(x ->> 'descripcion'), ''), (x ->> 'precio')::numeric, 'ACTIVA');
          ELSE
            UPDATE peregrinaciones.opciones SET orden = k, nombre = btrim(x ->> 'nombre'), descripcion = NULLIF(btrim(x ->> 'descripcion'), ''), precio = (x ->> 'precio')::numeric, estado = 'ACTIVA'
             WHERE id_opcion = (x ->> 'id')::integer;
          END IF;
        END LOOP;
        UPDATE peregrinaciones.viajes SET transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_viaje = v.id_viaje;
        datoadicional := v.id_viaje; correcto := true; codigoresultado := 200; notificacion := 'Opciones de precio guardadas'; RETURN;
      END IF;

      IF v_tr = 'EDITAR_VIAJE' AND v_parte = 'DELEGACIONES' THEN
        v_lista := COALESCE(j -> 'delegaciones', '[]'::jsonb);
        IF jsonb_typeof(v_lista) <> 'array' OR jsonb_array_length(v_lista) > 100 THEN notificacion := 'Puede tener hasta 100 delegaciones'; RETURN; END IF;
        k := 0;
        FOR x IN SELECT * FROM jsonb_array_elements(v_lista) LOOP
          k := k + 1;
          IF length(btrim(COALESCE(x ->> 'nombre', ''))) NOT BETWEEN 2 AND 120 THEN notificacion := format('Delegación %s: indique el nombre', k); RETURN; END IF;
          IF NULLIF(x ->> 'id_parroquia_ref', '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM parroquia.parroquias WHERE id_parroquia = (x ->> 'id_parroquia_ref')::integer AND tipo = 'PARROQUIA' AND estado = 'ACTIVA') THEN
            notificacion := format('Delegación %s: elija una parroquia del sistema', k); RETURN;
          END IF;
          IF NULLIF(x ->> 'id_territorio', '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM parametricas.par_territorial WHERE id_parametro = (x ->> 'id_territorio')::integer AND id_nivel = 3) THEN
            notificacion := format('Delegación %s: elija el municipio', k); RETURN;
          END IF;
          IF NULLIF(x ->> 'id', '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM peregrinaciones.delegaciones WHERE id_delegacion = (x ->> 'id')::integer AND id_viaje = v.id_viaje) THEN ${DENEGADO} END IF;
        END LOOP;
        SELECT array_agg((y ->> 'id')::integer) INTO v_ids FROM jsonb_array_elements(v_lista) y WHERE NULLIF(y ->> 'id', '') IS NOT NULL;
        IF EXISTS (SELECT 1 FROM peregrinaciones.equipo e WHERE e.id_viaje = v.id_viaje AND e.estado = 'ACTIVO' AND e.id_delegacion IS NOT NULL AND NOT (e.id_delegacion = ANY (COALESCE(v_ids, '{}')))) THEN
          notificacion := 'Una delegación que quita tiene coordinadores: retírelos o cámbielos primero'; RETURN;
        END IF;
        UPDATE peregrinaciones.delegaciones d SET estado = 'INACTIVA' WHERE d.id_viaje = v.id_viaje AND NOT (d.id_delegacion = ANY (COALESCE(v_ids, '{}')))
           AND (EXISTS (SELECT 1 FROM peregrinaciones.inscripciones i WHERE i.id_delegacion = d.id_delegacion) OR EXISTS (SELECT 1 FROM peregrinaciones.equipo e WHERE e.id_delegacion = d.id_delegacion));
        DELETE FROM peregrinaciones.delegaciones d WHERE d.id_viaje = v.id_viaje AND NOT (d.id_delegacion = ANY (COALESCE(v_ids, '{}')))
           AND NOT EXISTS (SELECT 1 FROM peregrinaciones.inscripciones i WHERE i.id_delegacion = d.id_delegacion) AND NOT EXISTS (SELECT 1 FROM peregrinaciones.equipo e WHERE e.id_delegacion = d.id_delegacion);
        k := 0;
        FOR x IN SELECT * FROM jsonb_array_elements(v_lista) LOOP
          k := k + 1;
          IF NULLIF(x ->> 'id', '') IS NULL THEN
            INSERT INTO peregrinaciones.delegaciones (id_viaje, orden, nombre, id_parroquia_ref, id_territorio, estado)
            VALUES (v.id_viaje, k, btrim(x ->> 'nombre'), NULLIF(x ->> 'id_parroquia_ref', '')::integer, NULLIF(x ->> 'id_territorio', '')::integer, 'ACTIVA');
          ELSE
            UPDATE peregrinaciones.delegaciones SET orden = k, nombre = btrim(x ->> 'nombre'), id_parroquia_ref = NULLIF(x ->> 'id_parroquia_ref', '')::integer,
                   id_territorio = NULLIF(x ->> 'id_territorio', '')::integer, estado = 'ACTIVA'
             WHERE id_delegacion = (x ->> 'id')::integer;
          END IF;
        END LOOP;
        UPDATE peregrinaciones.viajes SET transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_viaje = v.id_viaje;
        datoadicional := v.id_viaje; correcto := true; codigoresultado := 200; notificacion := 'Delegaciones guardadas'; RETURN;
      END IF;

      IF v_tr = 'EDITAR_VIAJE' THEN notificacion := 'Indique qué parte del viaje guarda'; RETURN; END IF;

      IF v_tr = 'ABRIR_INSCRIPCIONES' THEN
        IF NOT EXISTS (SELECT 1 FROM peregrinaciones.destinos WHERE id_viaje = v.id_viaje) THEN notificacion := 'Agregue al menos un destino antes de abrir las inscripciones'; RETURN; END IF;
        IF NOT EXISTS (SELECT 1 FROM peregrinaciones.opciones WHERE id_viaje = v.id_viaje AND estado = 'ACTIVA') THEN notificacion := 'Agregue al menos una opción de precio antes de abrir las inscripciones'; RETURN; END IF;
        -- El servicio (y su cobro) empieza la primera vez que se abren las inscripciones.
        UPDATE peregrinaciones.viajes SET estado = v_sig, transaccion = v_tr, servicio_desde = COALESCE(servicio_desde, current_date),
               servicio_hasta = (fecha_regreso + make_interval(months => v_meses))::date, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_viaje = v.id_viaje;
        datoadicional := v.id_viaje; correcto := true; codigoresultado := 200;
        notificacion := CASE WHEN v.servicio_desde IS NULL THEN 'Inscripciones abiertas. Desde hoy corre el servicio del viaje' ELSE 'Inscripciones abiertas' END; RETURN;
      END IF;

      IF v_tr = 'CANCELAR_VIAJE' THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
        UPDATE peregrinaciones.inscripciones SET estado = 'RECHAZADA', transaccion = v_tr, motivo = 'El viaje fue cancelado', fecha_modificado = now()
         WHERE id_viaje = v.id_viaje AND estado = 'PREINSCRITA';
      END IF;
      UPDATE peregrinaciones.viajes SET estado = v_sig, transaccion = v_tr, motivo = CASE WHEN v_tr = 'CANCELAR_VIAJE' THEN btrim(j ->> 'motivo') ELSE motivo END,
             publica = CASE WHEN v_tr = 'CANCELAR_VIAJE' THEN false ELSE publica END,
             servicio_hasta = CASE WHEN servicio_desde IS NULL THEN NULL
                                   WHEN v_tr = 'CANCELAR_VIAJE' THEN GREATEST(current_date, servicio_desde)
                                   WHEN v_tr = 'FINALIZAR_VIAJE' THEN (GREATEST(fecha_regreso, current_date) + make_interval(months => v_meses))::date
                                   ELSE servicio_hasta END,
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_viaje = v.id_viaje;
      datoadicional := v.id_viaje; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'CERRAR_INSCRIPCIONES' THEN 'Inscripciones cerradas' WHEN 'FINALIZAR_VIAJE' THEN 'Viaje finalizado' ELSE 'Viaje cancelado' END;
    END $procedure$;

    -- ---------------------------------------------------------------- equipo
    CREATE PROCEDURE peregrinaciones.p_gestion_equipo(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      e peregrinaciones.equipo%ROWTYPE;
      v_viaje integer;
      v_sig varchar;
      v_funcion varchar := j ->> 'funcion';
      v_del integer := NULLIF(j ->> 'id_delegacion', '')::integer;
      v_usr record;
      v_id integer;
    BEGIN
      IF v_p IS NULL OR NOT peregrinaciones.f_habilitado() THEN ${DENEGADO} END IF;
      SELECT x.* INTO e FROM peregrinaciones.equipo x JOIN peregrinaciones.viajes v ON v.id_viaje = x.id_viaje
       WHERE x.id_equipo = NULLIF(j ->> 'id', '')::integer AND v.id_parroquia = v_p FOR UPDATE OF x;
      v_viaje := COALESCE(e.id_viaje, NULLIF(j ->> 'id_viaje', '')::integer);
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(e.estado, 'INICIAL'), v_tr, 'EQUIPO_VIAJE');
      IF v_sig IS NULL OR (e.id_equipo IS NULL) <> (v_tr = 'AGREGAR_EQUIPO') OR NOT peregrinaciones.f_maneja(v_viaje) THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_solo_consulta(v_viaje) THEN notificacion := 'El servicio de este viaje terminó: queda sólo para consulta'; RETURN; END IF;

      IF v_tr = 'RETIRAR_EQUIPO' THEN
        UPDATE peregrinaciones.equipo SET estado = v_sig, transaccion = v_tr, hasta = now(), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_equipo = e.id_equipo;
        IF NOT EXISTS (SELECT 1 FROM peregrinaciones.equipo x JOIN peregrinaciones.viajes v ON v.id_viaje = x.id_viaje WHERE x.id_usuario = e.id_usuario AND x.estado = 'ACTIVO' AND v.id_parroquia = v_p) THEN
          PERFORM peregrinaciones.f_quitar_perfil(e.id_usuario, v_p, 'EQUIPO_VIAJE');
        END IF;
        datoadicional := e.id_equipo; correcto := true; codigoresultado := 200; notificacion := 'Retirado del equipo'; RETURN;
      END IF;

      IF COALESCE(v_funcion, '') NOT IN ('ORGANIZADOR', 'COORDINADOR', 'AGENCIA') THEN notificacion := 'Elija la función en el equipo'; RETURN; END IF;
      IF v_funcion = 'COORDINADOR' THEN
        IF NOT EXISTS (SELECT 1 FROM peregrinaciones.delegaciones WHERE id_delegacion = v_del AND id_viaje = v_viaje AND estado = 'ACTIVA') THEN notificacion := 'Elija la delegación que coordina'; RETURN; END IF;
      ELSE
        v_del := NULL;
      END IF;

      IF v_tr = 'CAMBIAR_EQUIPO' THEN
        UPDATE peregrinaciones.equipo SET funcion = v_funcion, id_delegacion = v_del, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_equipo = e.id_equipo;
        datoadicional := e.id_equipo; correcto := true; codigoresultado := 200; notificacion := 'Equipo actualizado'; RETURN;
      END IF;

      -- Alguien con acceso a la parroquia o movimiento, o una persona nueva con su correo.
      IF NULLIF(j ->> 'id_usuario', '') IS NOT NULL THEN
        SELECT u.id_usuario, false AS es_nuevo INTO v_usr FROM workflow.wf_usuario u
         WHERE u.id_usuario = (j ->> 'id_usuario')::integer AND u.estado_wf = 'ACTIVO'
           AND EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario pu WHERE pu.id_usuario = u.id_usuario AND pu.id_parroquia = v_p AND pu.estado_wf = 'ACTIVO' AND pu.perfil <> 'TRANSCRIPTOR');
        IF v_usr.id_usuario IS NULL THEN notificacion := 'Elija un usuario con acceso'; RETURN; END IF;
      ELSE
        IF NOT COALESCE(parametricas.f_correo_valido(btrim(j ->> 'correo')), false) THEN notificacion := 'Indique un correo válido'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'nombres', ''))) < 2 OR length(btrim(COALESCE(j ->> 'apellidos', ''))) < 2 THEN notificacion := 'Indique los nombres y apellidos'; RETURN; END IF;
        IF NULLIF(btrim(j ->> 'telefono'), '') IS NOT NULL AND NOT COALESCE(parametricas.f_telefono_valido(btrim(j ->> 'telefono')), false) THEN
          notificacion := 'El celular debe tener 8 dígitos y no iniciar en 0'; RETURN;
        END IF;
        SELECT * INTO v_usr FROM workflow.f_asegurar_usuario(jsonb_build_object('correo', btrim(j ->> 'correo'), 'nombres', j ->> 'nombres', 'apellidos', j ->> 'apellidos',
                                                                                'telefono', j ->> 'telefono', 'password_hash', j ->> 'password_hash'));
      END IF;
      IF EXISTS (SELECT 1 FROM peregrinaciones.equipo WHERE id_viaje = v_viaje AND id_usuario = v_usr.id_usuario AND estado = 'ACTIVO') THEN notificacion := 'Esa persona ya está en el equipo'; RETURN; END IF;
      INSERT INTO peregrinaciones.equipo (id_viaje, id_usuario, funcion, id_delegacion, estado, transaccion, id_creado_por)
      VALUES (v_viaje, v_usr.id_usuario, v_funcion, v_del, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING id_equipo INTO v_id;
      -- Quien no maneja ya todos los viajes entra con el perfil del equipo.
      IF NOT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_perfiles_roles pr ON pr.perfil = pu.perfil AND pr.rol = 'PEREGRINACIONES_GESTION' AND pr.habilitado
                      WHERE pu.id_usuario = v_usr.id_usuario AND pu.id_parroquia = v_p AND pu.estado_wf = 'ACTIVO') THEN
        PERFORM peregrinaciones.f_dar_perfil(v_usr.id_usuario, v_p, 'EQUIPO_VIAJE');
      END IF;
      datoadicional := v_id; correcto := true;
      codigoresultado := CASE WHEN v_usr.es_nuevo THEN 201 ELSE 200 END;
      notificacion := 'Agregado al equipo';
    END $procedure$;

    -- ---------------------------------------------------------------- inscripciones
    -- Al quedar inscrito: la persona entra al registro de quien organiza y al de su parroquia, y recibe su cuenta.
    CREATE FUNCTION peregrinaciones.f_completar_inscripcion(p_inscripcion integer, p_hash text) RETURNS boolean
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      i peregrinaciones.inscripciones%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      d jsonb;
      v_usr record;
      v_correo text;
      v_nuevo boolean := false;
    BEGIN
      SELECT * INTO i FROM peregrinaciones.inscripciones WHERE id_inscripcion = p_inscripcion FOR UPDATE;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = i.id_viaje;
      d := CASE WHEN i.datos_cif IS NOT NULL THEN parroquia.f_descifrar(i.datos_cif, i.version_clave, v.id_parroquia)::jsonb END;
      IF i.id_persona IS NULL THEN i.id_persona := peregrinaciones.f_asegurar_persona(v.id_parroquia, d); END IF;
      d := COALESCE(d, peregrinaciones.f_datos_persona(i.id_persona));
      IF i.id_parroquia_origen IS NOT NULL AND i.id_persona_origen IS NULL AND i.id_parroquia_origen NOT IN (SELECT parroquia.f_parroquias_hermanas(v.id_parroquia)) THEN
        i.id_persona_origen := peregrinaciones.f_asegurar_persona(i.id_parroquia_origen, d);
      END IF;
      v_correo := lower(COALESCE(i.correo, NULLIF(d ->> 'correo', '')));
      IF i.id_usuario IS NULL AND v_correo IS NOT NULL THEN
        SELECT * INTO v_usr FROM workflow.f_asegurar_usuario(jsonb_build_object('correo', v_correo, 'nombres', d ->> 'nombres',
                 'apellidos', COALESCE(NULLIF(concat_ws(' ', d ->> 'primer_apellido', d ->> 'segundo_apellido'), ''), '-'), 'telefono', COALESCE(i.celular, d ->> 'celular'), 'password_hash', p_hash));
        i.id_usuario := v_usr.id_usuario;
        v_nuevo := v_usr.es_nuevo;
      END IF;
      IF i.id_usuario IS NOT NULL THEN PERFORM peregrinaciones.f_dar_perfil(i.id_usuario, v.id_parroquia, 'PARTICIPANTE'); END IF;
      UPDATE peregrinaciones.inscripciones SET id_persona = i.id_persona, id_persona_origen = i.id_persona_origen, id_usuario = i.id_usuario,
             correo = COALESCE(correo, v_correo), celular = COALESCE(celular, NULLIF(d ->> 'celular', '')), datos_cif = NULL, version_clave = NULL,
             fecha_alta = now(), fecha_baja = NULL
       WHERE id_inscripcion = i.id_inscripcion;
      RETURN v_nuevo;
    END $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_completar_inscripcion(integer, text) FROM PUBLIC, pc_app;

    CREATE FUNCTION peregrinaciones.f_hay_cupo(p_viaje integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT v.cupo IS NULL OR (SELECT count(*) FROM peregrinaciones.inscripciones i WHERE i.id_viaje = v.id_viaje AND i.estado = 'INSCRITA') < v.cupo
        FROM peregrinaciones.viajes v WHERE v.id_viaje = p_viaje
    $$;

    CREATE PROCEDURE peregrinaciones.p_gestion_inscripcion(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      i peregrinaciones.inscripciones%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      v_sig varchar;
      v_del integer := NULLIF(j ->> 'id_delegacion', '')::integer;
      v_opc integer := NULLIF(j ->> 'id_opcion', '')::integer;
      v_origen integer := NULLIF(j ->> 'id_parroquia_origen', '')::integer;
      v_persona integer := NULLIF(j ->> 'id_persona', '')::integer;
      d jsonb;
      v_correo text;
      v_codigo varchar;
      v_version integer;
      v_nuevo boolean;
    BEGIN
      IF v_p IS NULL OR NOT peregrinaciones.f_habilitado() THEN ${DENEGADO} END IF;
      SELECT x.* INTO i FROM peregrinaciones.inscripciones x JOIN peregrinaciones.viajes w ON w.id_viaje = x.id_viaje
       WHERE x.id_inscripcion = NULLIF(j ->> 'id', '')::integer AND w.id_parroquia = v_p FOR UPDATE OF x;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = COALESCE(i.id_viaje, NULLIF(j ->> 'id_viaje', '')::integer) AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(i.estado, 'INICIAL'), v_tr, 'INSCRIPCIONES_VIAJE');
      IF v_sig IS NULL OR v.id_viaje IS NULL OR (i.id_inscripcion IS NULL) <> (v_tr = 'INSCRIBIR') THEN ${DENEGADO} END IF;
      -- Un coordinador maneja su delegación, también al cambiarla: la de antes y la nueva.
      IF NOT peregrinaciones.f_maneja_delegacion(v.id_viaje, CASE WHEN v_tr = 'INSCRIBIR' THEN v_del ELSE i.id_delegacion END)
         OR (v_tr = 'CAMBIAR_INSCRIPCION' AND NOT peregrinaciones.f_maneja_delegacion(v.id_viaje, v_del)) THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_solo_consulta(v.id_viaje) THEN notificacion := 'El servicio de este viaje terminó: queda sólo para consulta'; RETURN; END IF;

      IF v_tr IN ('RECHAZAR_INSCRIPCION', 'RETIRAR_INSCRIPCION') THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
        UPDATE peregrinaciones.inscripciones SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'),
               fecha_baja = CASE WHEN v_tr = 'RETIRAR_INSCRIPCION' THEN now() END, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_inscripcion = i.id_inscripcion;
        IF v_tr = 'RETIRAR_INSCRIPCION' AND i.id_usuario IS NOT NULL AND NOT EXISTS (
             SELECT 1 FROM peregrinaciones.inscripciones x JOIN peregrinaciones.viajes w ON w.id_viaje = x.id_viaje
              WHERE x.id_usuario = i.id_usuario AND x.estado = 'INSCRITA' AND w.id_parroquia = v_p) THEN
          PERFORM peregrinaciones.f_quitar_perfil(i.id_usuario, v_p, 'PARTICIPANTE');
        END IF;
        datoadicional := i.id_inscripcion; correcto := true; codigoresultado := 200;
        notificacion := CASE v_tr WHEN 'RECHAZAR_INSCRIPCION' THEN 'Inscripción rechazada' ELSE 'Participante retirado del viaje' END; RETURN;
      END IF;

      IF v_tr IN ('INSCRIBIR', 'CAMBIAR_INSCRIPCION') THEN
        IF NOT EXISTS (SELECT 1 FROM peregrinaciones.opciones WHERE id_opcion = v_opc AND id_viaje = v.id_viaje AND (estado = 'ACTIVA' OR id_opcion = i.id_opcion)) THEN notificacion := 'Elija la opción de precio'; RETURN; END IF;
        IF v_del IS NOT NULL AND NOT EXISTS (SELECT 1 FROM peregrinaciones.delegaciones WHERE id_delegacion = v_del AND id_viaje = v.id_viaje AND (estado = 'ACTIVA' OR id_delegacion = i.id_delegacion)) THEN
          notificacion := 'Elija una delegación del viaje'; RETURN;
        END IF;
        IF v_del IS NULL AND EXISTS (SELECT 1 FROM peregrinaciones.delegaciones WHERE id_viaje = v.id_viaje AND estado = 'ACTIVA') THEN notificacion := 'Elija la delegación'; RETURN; END IF;
      END IF;

      IF v_tr = 'CAMBIAR_INSCRIPCION' THEN
        UPDATE peregrinaciones.inscripciones SET id_opcion = v_opc, id_delegacion = v_del, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_inscripcion = i.id_inscripcion;
        datoadicional := i.id_inscripcion; correcto := true; codigoresultado := 200; notificacion := 'Inscripción actualizada'; RETURN;
      END IF;

      IF v.estado NOT IN ('ABIERTA', 'CERRADA') THEN notificacion := 'Sólo se inscribe con el viaje abierto o con las inscripciones cerradas'; RETURN; END IF;
      IF NOT peregrinaciones.f_hay_cupo(v.id_viaje) THEN notificacion := 'El viaje llegó a su cupo'; RETURN; END IF;

      IF v_tr = 'INSCRIBIR' THEN
        IF v_origen IS NOT NULL AND NOT EXISTS (SELECT 1 FROM parroquia.parroquias WHERE id_parroquia = v_origen AND tipo = 'PARROQUIA' AND estado = 'ACTIVA') THEN notificacion := 'Elija una parroquia del sistema'; RETURN; END IF;
        IF v_persona IS NOT NULL THEN
          IF NOT EXISTS (SELECT 1 FROM comun.personas WHERE id_persona = v_persona AND estado = 'ACTIVA' AND id_parroquia IN (SELECT parroquia.f_parroquias_hermanas())) THEN
            notificacion := 'Elija a la persona del registro'; RETURN;
          END IF;
          IF EXISTS (SELECT 1 FROM peregrinaciones.inscripciones WHERE id_viaje = v.id_viaje AND id_persona = v_persona AND estado IN ('PREINSCRITA', 'INSCRITA')) THEN
            notificacion := 'Esa persona ya está inscrita en el viaje'; RETURN;
          END IF;
          v_correo := lower(NULLIF(btrim(j ->> 'correo'), ''));
          IF v_correo IS NOT NULL AND NOT COALESCE(parametricas.f_correo_valido(v_correo), false) THEN notificacion := 'Indique un correo válido'; RETURN; END IF;
          v_correo := COALESCE(v_correo, (SELECT lower(correo) FROM comun.personas WHERE id_persona = v_persona));
        ELSE
          d := peregrinaciones.f_validar_datos(j, false);
          IF d ? 'error' THEN notificacion := d ->> 'error'; RETURN; END IF;
          v_correo := d ->> 'correo';
          v_version := parroquia.f_version_escritura(v_p);
        END IF;
        IF v_correo IS NOT NULL AND EXISTS (SELECT 1 FROM peregrinaciones.inscripciones WHERE id_viaje = v.id_viaje AND lower(correo) = v_correo AND estado IN ('PREINSCRITA', 'INSCRITA')) THEN
          notificacion := 'Ya hay una inscripción con ese correo en el viaje'; RETURN;
        END IF;
        LOOP
          v_codigo := peregrinaciones.f_codigo(8);
          EXIT WHEN NOT EXISTS (SELECT 1 FROM peregrinaciones.inscripciones WHERE codigo = v_codigo);
        END LOOP;
        INSERT INTO peregrinaciones.inscripciones (id_viaje, codigo, id_delegacion, id_opcion, version_clave, datos_cif, correo, celular, id_persona, id_parroquia_origen,
                                                   canal, estado, transaccion, id_creado_por)
        VALUES (v.id_viaje, v_codigo, v_del, v_opc, v_version,
                CASE WHEN d IS NOT NULL THEN extensiones.pgp_sym_encrypt(d::text, parroquia.f_clave_interna(v_p, v_version), '${PGP}') END,
                v_correo, COALESCE(d ->> 'celular', (SELECT celular FROM comun.personas WHERE id_persona = v_persona)), v_persona, v_origen,
                'ORGANIZADOR', v_sig, v_tr, workflow.f_ctx_usuario())
        RETURNING * INTO i;
      ELSE
        UPDATE peregrinaciones.inscripciones SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_inscripcion = i.id_inscripcion;
      END IF;
      v_nuevo := peregrinaciones.f_completar_inscripcion(i.id_inscripcion, j ->> 'password_hash');
      datoadicional := i.id_inscripcion; correcto := true;
      codigoresultado := CASE WHEN v_nuevo THEN 201 ELSE 200 END;
      notificacion := CASE WHEN (SELECT id_usuario FROM peregrinaciones.inscripciones WHERE id_inscripcion = i.id_inscripcion) IS NULL
                           THEN 'Inscrito. Sin correo no recibe cuenta: puede agregarlo después'
                           ELSE 'Inscrito: recibe por correo el acceso para seguir su inscripción' END;
    END $procedure$;

    -- ---------------------------------------------------------------- público
    CREATE FUNCTION peregrinaciones.f_inscripcion_abierta(v peregrinaciones.viajes) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT v.estado = 'ABIERTA' AND (v.inscripcion_desde IS NULL OR current_date >= v.inscripcion_desde) AND (v.inscripcion_hasta IS NULL OR current_date <= v.inscripcion_hasta)
         AND peregrinaciones.f_hay_cupo(v.id_viaje)
    $$;

    CREATE FUNCTION peregrinaciones.f_publicos(p_parroquia integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('codigo', v.codigo, 'titulo', v.titulo, 'fecha_salida', v.fecha_salida, 'fecha_regreso', v.fecha_regreso,
                                                   'destinos', peregrinaciones.f_resumen_destinos(v.id_viaje), 'abierta', peregrinaciones.f_inscripcion_abierta(v)) ORDER BY v.fecha_salida), '[]'::jsonb)
        FROM peregrinaciones.viajes v
       WHERE v.id_parroquia = p_parroquia AND v.publica AND v.estado IN ('ABIERTA', 'CERRADA') AND v.fecha_regreso >= current_date
    $$;

    CREATE FUNCTION peregrinaciones.f_viaje_publico(p_codigo varchar) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('codigo', v.codigo, 'titulo', v.titulo, 'objetivo', v.objetivo, 'condiciones', v.condiciones, 'descripcion', v.descripcion,
               'organiza', pa.nombre, 'es_movimiento', pa.tipo = 'MOVIMIENTO',
               'slug', (SELECT w.slug FROM web.paginas w WHERE w.id_parroquia = pa.id_parroquia AND pastoral.f_tiene_modulo(pa.id_parroquia, 'WEB')),
               'paleta', (SELECT pl.atributos FROM web.paginas w JOIN parametricas.par_clasificador pl ON pl.id_clasificador = w.id_paleta
                           WHERE w.id_parroquia = pa.id_parroquia AND pastoral.f_tiene_modulo(pa.id_parroquia, 'WEB')),
               'moneda', peregrinaciones.f_moneda(v.id_moneda), 'fecha_salida', v.fecha_salida, 'fecha_regreso', v.fecha_regreso,
               'inscripcion_desde', v.inscripcion_desde, 'inscripcion_hasta', v.inscripcion_hasta, 'estado', v.estado, 'abierta', peregrinaciones.f_inscripcion_abierta(v),
               'cupo', v.cupo, 'quedan', CASE WHEN v.cupo IS NOT NULL THEN v.cupo - (SELECT count(*) FROM peregrinaciones.inscripciones i WHERE i.id_viaje = v.id_viaje AND i.estado = 'INSCRITA') END,
               'destinos', peregrinaciones.f_destinos(v.id_viaje), 'itinerario', peregrinaciones.f_itinerario(v.id_viaje),
               'opciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', o.id_opcion, 'nombre', o.nombre, 'descripcion', o.descripcion, 'precio', o.precio) ORDER BY o.orden), '[]'::jsonb)
                              FROM peregrinaciones.opciones o WHERE o.id_viaje = v.id_viaje AND o.estado = 'ACTIVA'),
               'delegaciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', d.id_delegacion, 'nombre', d.nombre) ORDER BY d.orden), '[]'::jsonb)
                                  FROM peregrinaciones.delegaciones d WHERE d.id_viaje = v.id_viaje AND d.estado = 'ACTIVA'),
               'tipos_documento', ${opcionesClas('TIPO_DOCUMENTO')})
        FROM peregrinaciones.viajes v JOIN parroquia.parroquias pa ON pa.id_parroquia = v.id_parroquia AND pa.estado = 'ACTIVA'
       WHERE v.codigo = upper(p_codigo) AND v.publica AND v.estado IN ('ABIERTA', 'CERRADA', 'FINALIZADO')
    $$;

    -- Parroquias del sistema para elegir la propia al inscribirse.
    CREATE FUNCTION peregrinaciones.f_buscar_parroquias(p_texto text) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id_parroquia, 'nombre', x.nombre, 'descripcion', x.municipio)), '[]'::jsonb)
        FROM (SELECT pa.id_parroquia, pa.nombre, t.nombre AS municipio FROM parroquia.parroquias pa LEFT JOIN parametricas.par_territorial t ON t.id_parametro = pa.id_territorio
               WHERE pa.tipo = 'PARROQUIA' AND pa.estado = 'ACTIVA' AND (COALESCE(btrim(p_texto), '') = '' OR pa.nombre ILIKE '%' || btrim(p_texto) || '%' OR t.nombre ILIKE '%' || btrim(p_texto) || '%')
               ORDER BY pa.nombre LIMIT 20) x
    $$;

    -- Preinscripción desde la página: queda por aceptar. Los errores se devuelven como excepción para no dejar rastro.
    CREATE FUNCTION peregrinaciones.f_preinscribir(p_codigo varchar, j jsonb, p_ip inet) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v peregrinaciones.viajes%ROWTYPE;
      d jsonb;
      v_del integer := NULLIF(j ->> 'id_delegacion', '')::integer;
      v_opc integer := NULLIF(j ->> 'id_opcion', '')::integer;
      v_origen integer := NULLIF(j ->> 'id_parroquia_origen', '')::integer;
      v_version integer;
      v_codigo varchar;
      v_avisar jsonb;
    BEGIN
      SELECT * INTO v FROM peregrinaciones.viajes WHERE codigo = upper(p_codigo) AND publica FOR UPDATE;
      IF v.id_viaje IS NULL OR NOT peregrinaciones.f_inscripcion_abierta(v) THEN RAISE EXCEPTION USING MESSAGE = 'Las inscripciones de este viaje no están abiertas', ERRCODE = 'P0002'; END IF;
      IF p_ip IS NOT NULL AND (SELECT count(*) FROM peregrinaciones.inscripciones WHERE id_viaje = v.id_viaje AND ip = p_ip AND fecha_creado > now() - interval '1 hour') >= 10 THEN
        RAISE EXCEPTION USING MESSAGE = 'Recibimos varias inscripciones desde esta conexión. Intente más tarde', ERRCODE = 'P0002';
      END IF;
      d := peregrinaciones.f_validar_datos(j, true);
      IF d ? 'error' THEN RAISE EXCEPTION USING MESSAGE = d ->> 'error', ERRCODE = 'P0002'; END IF;
      IF NOT EXISTS (SELECT 1 FROM peregrinaciones.opciones WHERE id_opcion = v_opc AND id_viaje = v.id_viaje AND estado = 'ACTIVA') THEN RAISE EXCEPTION USING MESSAGE = 'Elija la opción de precio', ERRCODE = 'P0002'; END IF;
      IF EXISTS (SELECT 1 FROM peregrinaciones.delegaciones WHERE id_viaje = v.id_viaje AND estado = 'ACTIVA')
         AND NOT EXISTS (SELECT 1 FROM peregrinaciones.delegaciones WHERE id_delegacion = v_del AND id_viaje = v.id_viaje AND estado = 'ACTIVA') THEN
        RAISE EXCEPTION USING MESSAGE = 'Elija con qué delegación viaja', ERRCODE = 'P0002';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM peregrinaciones.delegaciones WHERE id_viaje = v.id_viaje AND estado = 'ACTIVA') THEN v_del := NULL; END IF;
      IF v_origen IS NOT NULL AND NOT EXISTS (SELECT 1 FROM parroquia.parroquias WHERE id_parroquia = v_origen AND tipo = 'PARROQUIA' AND estado = 'ACTIVA') THEN
        RAISE EXCEPTION USING MESSAGE = 'Elija su parroquia de la lista o deje el campo vacío', ERRCODE = 'P0002';
      END IF;
      IF EXISTS (SELECT 1 FROM peregrinaciones.inscripciones WHERE id_viaje = v.id_viaje AND lower(correo) = d ->> 'correo' AND estado IN ('PREINSCRITA', 'INSCRITA')) THEN
        RAISE EXCEPTION USING MESSAGE = 'Ya hay una inscripción con ese correo en este viaje', ERRCODE = 'P0002';
      END IF;
      v_version := parroquia.f_version_escritura(v.id_parroquia);
      LOOP
        v_codigo := peregrinaciones.f_codigo(8);
        EXIT WHEN NOT EXISTS (SELECT 1 FROM peregrinaciones.inscripciones WHERE codigo = v_codigo);
      END LOOP;
      INSERT INTO peregrinaciones.inscripciones (id_viaje, codigo, id_delegacion, id_opcion, version_clave, datos_cif, correo, celular, id_parroquia_origen, canal, ip, estado, transaccion)
      VALUES (v.id_viaje, v_codigo, v_del, v_opc, v_version, extensiones.pgp_sym_encrypt(d::text, parroquia.f_clave_interna(v.id_parroquia, v_version), '${PGP}'),
              d ->> 'correo', d ->> 'celular', v_origen, 'LINEA', p_ip, 'PREINSCRITA', 'PREINSCRIBIR');
      -- Avisa a los organizadores y al coordinador de la delegación.
      SELECT COALESCE(jsonb_agg(DISTINCT u.correo), '[]'::jsonb) INTO v_avisar FROM peregrinaciones.equipo e JOIN workflow.wf_usuario u ON u.id_usuario = e.id_usuario
       WHERE e.id_viaje = v.id_viaje AND e.estado = 'ACTIVO' AND (e.funcion = 'ORGANIZADOR' OR (e.funcion = 'COORDINADOR' AND e.id_delegacion = v_del));
      RETURN jsonb_build_object('mensaje', 'Recibimos su inscripción. Le avisaremos por correo cuando el organizador la acepte', 'codigo', v_codigo,
                                'correo', d ->> 'correo', 'nombres', d ->> 'nombres', 'viaje', v.titulo, 'avisar', v_avisar);
    END $$;

    -- ---------------------------------------------------------------- empresa: movimientos, tarifa y cobros
    CREATE FUNCTION peregrinaciones.f_es_admin() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN') $$;

    CREATE FUNCTION peregrinaciones.f_movimientos() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN peregrinaciones.f_es_admin() THEN (
        SELECT COALESCE(jsonb_agg(jsonb_build_object('id', pa.id_parroquia, 'codigo', pa.codigo, 'nombre', pa.nombre, 'sigla', pa.sigla, 'id_territorio', pa.id_territorio, 'municipio', t.nombre,
                 'direccion', pa.direccion, 'telefono', pa.telefono, 'correo', pa.correo, 'estado', pa.estado,
                 'responsable', (SELECT jsonb_build_object('nombre', u.nombres || ' ' || u.apellidos, 'correo', u.correo) FROM empresa.suscripciones s JOIN workflow.wf_usuario u ON u.id_usuario = s.id_titular
                                  WHERE s.id_suscripcion = pa.id_suscripcion),
                 'viajes', (SELECT count(*) FROM peregrinaciones.viajes v WHERE v.id_parroquia = pa.id_parroquia AND v.estado NOT IN ('CANCELADO'))) ORDER BY pa.nombre), '[]'::jsonb)
          FROM parroquia.parroquias pa LEFT JOIN parametricas.par_territorial t ON t.id_parametro = pa.id_territorio WHERE pa.tipo = 'MOVIMIENTO') END
    $$;

    CREATE PROCEDURE peregrinaciones.p_gestion_movimiento(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      m parroquia.parroquias%ROWTYPE;
      v_usr record;
      v_susc integer;
      v_id integer;
      v_raiz integer;
    BEGIN
      IF NOT peregrinaciones.f_es_admin() OR COALESCE(v_tr, '') NOT IN ('CREAR_MOVIMIENTO', 'EDITAR_MOVIMIENTO', 'SUSPENDER_MOVIMIENTO', 'REACTIVAR_MOVIMIENTO') THEN ${DENEGADO} END IF;
      SELECT * INTO m FROM parroquia.parroquias WHERE id_parroquia = NULLIF(j ->> 'id', '')::integer AND tipo = 'MOVIMIENTO' FOR UPDATE;
      IF (m.id_parroquia IS NULL) <> (v_tr = 'CREAR_MOVIMIENTO') THEN ${DENEGADO} END IF;

      IF v_tr IN ('SUSPENDER_MOVIMIENTO', 'REACTIVAR_MOVIMIENTO') THEN
        IF (v_tr = 'SUSPENDER_MOVIMIENTO') <> (m.estado = 'ACTIVA') THEN ${DENEGADO} END IF;
        UPDATE parroquia.parroquias SET estado = CASE v_tr WHEN 'SUSPENDER_MOVIMIENTO' THEN 'SUSPENDIDA' ELSE 'ACTIVA' END,
               transaccion = CASE v_tr WHEN 'SUSPENDER_MOVIMIENTO' THEN 'SUSPENDER_PARROQUIA' ELSE 'REACTIVAR_PARROQUIA' END, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_parroquia = m.id_parroquia;
        datoadicional := m.id_parroquia; correcto := true; codigoresultado := 200;
        notificacion := CASE v_tr WHEN 'SUSPENDER_MOVIMIENTO' THEN 'Movimiento suspendido' ELSE 'Movimiento reactivado' END; RETURN;
      END IF;

      IF length(btrim(COALESCE(j ->> 'nombre', ''))) NOT BETWEEN 3 AND 200 THEN notificacion := 'Indique el nombre del movimiento'; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'sigla', ''))) > 20 THEN notificacion := 'La sigla puede tener hasta 20 caracteres'; RETURN; END IF;
      IF NOT EXISTS (SELECT 1 FROM parametricas.par_territorial WHERE id_parametro = NULLIF(j ->> 'id_territorio', '')::integer AND id_nivel = 3) THEN notificacion := 'Elija el municipio de su sede'; RETURN; END IF;
      IF NULLIF(btrim(j ->> 'correo_movimiento'), '') IS NOT NULL AND NOT COALESCE(parametricas.f_correo_valido(btrim(j ->> 'correo_movimiento')), false) THEN notificacion := 'El correo del movimiento no es válido'; RETURN; END IF;
      IF NULLIF(btrim(j ->> 'telefono_movimiento'), '') IS NOT NULL AND NOT COALESCE(parametricas.f_telefono_valido(btrim(j ->> 'telefono_movimiento')), false) THEN
        notificacion := 'El teléfono del movimiento debe tener 8 dígitos y no iniciar en 0'; RETURN;
      END IF;

      IF v_tr = 'EDITAR_MOVIMIENTO' THEN
        UPDATE parroquia.parroquias SET nombre = btrim(j ->> 'nombre'), sigla = NULLIF(btrim(j ->> 'sigla'), ''), id_territorio = (j ->> 'id_territorio')::integer,
               direccion = NULLIF(btrim(j ->> 'direccion'), ''), telefono = NULLIF(btrim(j ->> 'telefono_movimiento'), ''), correo = NULLIF(btrim(j ->> 'correo_movimiento'), ''),
               transaccion = 'EDITAR_PARROQUIA', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_parroquia = m.id_parroquia;
        datoadicional := m.id_parroquia; correcto := true; codigoresultado := 200; notificacion := 'Datos actualizados'; RETURN;
      END IF;

      IF NOT COALESCE(parametricas.f_correo_valido(btrim(j ->> 'correo')), false) THEN notificacion := 'Indique un correo válido del responsable'; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'nombres', ''))) < 2 OR length(btrim(COALESCE(j ->> 'apellidos', ''))) < 2 THEN notificacion := 'Indique los nombres y apellidos del responsable'; RETURN; END IF;
      IF NULLIF(btrim(j ->> 'telefono'), '') IS NOT NULL AND NOT COALESCE(parametricas.f_telefono_valido(btrim(j ->> 'telefono')), false) THEN notificacion := 'El celular del responsable debe tener 8 dígitos y no iniciar en 0'; RETURN; END IF;
      SELECT id_circunscripcion INTO v_raiz FROM parametricas.par_eclesiastico WHERE es_raiz AND alcance_nacional ORDER BY id_circunscripcion LIMIT 1;
      SELECT * INTO v_usr FROM workflow.f_asegurar_usuario(jsonb_build_object('correo', btrim(j ->> 'correo'), 'nombres', j ->> 'nombres', 'apellidos', j ->> 'apellidos',
                                                                              'telefono', j ->> 'telefono', 'password_hash', j ->> 'password_hash'));
      -- Cada movimiento tiene su propia suscripción: se cobra por viaje, no por usuarios.
      INSERT INTO empresa.suscripciones (id_titular, id_plan, transaccion, id_creado_por, cantidad_parroquias, cantidad_templos, cantidad_usuarios, modulos, monto_mensual, estado)
      SELECT v_usr.id_usuario, pl.id_plan, 'CREAR_MOVIMIENTO', workflow.f_ctx_usuario(), 1, 0, 999, '{}', 0, 'VIGENTE' FROM empresa.planes pl WHERE pl.codigo = 'BASE'
      RETURNING id_suscripcion INTO v_susc;
      INSERT INTO parroquia.parroquias (id_suscripcion, codigo, nombre, sigla, id_circunscripcion, id_territorio, direccion, telefono, correo, moneda, tipo, estado, transaccion, id_creado_por)
      VALUES (v_susc, 'MOV-' || lpad(nextval('parroquia.parroquias_codigo_seq')::text, 5, '0'), btrim(j ->> 'nombre'), NULLIF(btrim(j ->> 'sigla'), ''), v_raiz,
              (j ->> 'id_territorio')::integer, NULLIF(btrim(j ->> 'direccion'), ''), NULLIF(btrim(j ->> 'telefono_movimiento'), ''), NULLIF(btrim(j ->> 'correo_movimiento'), ''),
              (SELECT h.id_clasificador FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre WHERE g.codigo = 'MONEDA' AND h.codigo = 'BOB'),
              'MOVIMIENTO', 'ACTIVA', 'CREAR_PARROQUIA', workflow.f_ctx_usuario())
      RETURNING id_parroquia INTO v_id;
      PERFORM parroquia.f_crear_clave(v_id, 1, 'ACTIVA');
      INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_parroquia, transaccion, id_creado_por)
      VALUES (v_usr.id_usuario, 'RESPONSABLE_MOVIMIENTO', v_id, 'ASIGNAR_USUARIO', workflow.f_ctx_usuario());
      datoadicional := v_id; correcto := true;
      codigoresultado := CASE WHEN v_usr.es_nuevo THEN 201 ELSE 200 END;
      notificacion := 'Movimiento registrado';
    END $procedure$;

    CREATE PROCEDURE peregrinaciones.p_gestion_tarifa(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_monto text := '^[0-9]{1,7}([.][0-9]{1,2})?$';
      v_pct text := '^[0-9]{1,3}([.][0-9]{1,2})?$';
    BEGIN
      IF NOT peregrinaciones.f_es_admin() OR j ->> 'transaccion' <> 'EDITAR_TARIFA' THEN ${DENEGADO} END IF;
      IF COALESCE(j ->> 'cuota_mensual', '') !~ v_monto OR COALESCE(j ->> 'extra_participante', '') !~ v_monto OR COALESCE(j ->> 'extra_organizador', '') !~ v_monto THEN
        notificacion := 'Revise los montos'; RETURN;
      END IF;
      IF COALESCE(j ->> 'incluye_organizadores', '') !~ '^[0-9]{1,3}$' OR COALESCE(j ->> 'incluye_participantes', '') !~ '^[0-9]{1,4}$' THEN notificacion := 'Revise lo que incluye la cuota'; RETURN; END IF;
      IF COALESCE(j ->> 'umbral_participantes', '') !~ '^[0-9]{1,5}$' OR (j ->> 'umbral_participantes')::integer < 1 THEN notificacion := 'Indique desde cuántos participantes hay descuento'; RETURN; END IF;
      IF COALESCE(j ->> 'descuento_cantidad', '') !~ v_pct OR COALESCE(j ->> 'descuento_parroquia', '') !~ v_pct
         OR (j ->> 'descuento_cantidad')::numeric > 100 OR (j ->> 'descuento_parroquia')::numeric > 100 THEN notificacion := 'Los descuentos van de 0 a 100 %'; RETURN; END IF;
      IF COALESCE(j ->> 'meses_cierre', '') !~ '^[0-9]{1,2}$' OR (j ->> 'meses_cierre')::integer > 12 THEN notificacion := 'Los meses de cierre van de 0 a 12'; RETURN; END IF;
      IF COALESCE(j ->> 'dias_consulta', '') !~ '^[0-9]{1,4}$' OR (j ->> 'dias_consulta')::integer > 3650 THEN notificacion := 'Los días de consulta van de 0 a 3.650'; RETURN; END IF;
      UPDATE empresa.tarifa_peregrinacion SET cuota_mensual = (j ->> 'cuota_mensual')::numeric, incluye_organizadores = (j ->> 'incluye_organizadores')::integer,
             incluye_participantes = (j ->> 'incluye_participantes')::integer, extra_participante = (j ->> 'extra_participante')::numeric,
             extra_organizador = (j ->> 'extra_organizador')::numeric, umbral_participantes = (j ->> 'umbral_participantes')::integer,
             descuento_cantidad = (j ->> 'descuento_cantidad')::numeric, descuento_parroquia = (j ->> 'descuento_parroquia')::numeric,
             meses_cierre = (j ->> 'meses_cierre')::integer, dias_consulta = (j ->> 'dias_consulta')::integer, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now();
      correcto := true; codigoresultado := 200; datoadicional := 1;
      notificacion := 'Tarifa guardada. Rige para los cobros de los meses que todavía no se registraron';
    END $procedure$;

    CREATE FUNCTION peregrinaciones.f_cobros_empresa() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN peregrinaciones.f_es_admin() THEN jsonb_build_object(
        'tarifa', empresa.f_tarifa_peregrinacion(),
        'cargos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', k.id_cargo, 'mes', k.mes, 'viaje', v.titulo, 'organiza', pa.nombre, 'tipo', pa.tipo,
                                                                'participantes', k.participantes, 'organizadores', k.organizadores, 'detalle', k.detalle, 'monto', k.monto,
                                                                'referencia', k.referencia, 'motivo', k.motivo, 'estado', k.estado, 'estado_descripcion', s.descripcion, 'estado_tono', s.tono,
                                                                'acciones', ${acciones('CARGOS_PEREGRINACION', 'k.estado')}) ORDER BY k.estado <> 'PENDIENTE', k.mes DESC, pa.nombre), '[]'::jsonb)
                     FROM peregrinaciones.cargos k JOIN peregrinaciones.viajes v ON v.id_viaje = k.id_viaje JOIN parroquia.parroquias pa ON pa.id_parroquia = v.id_parroquia
                     JOIN workflow.wf_estados s ON s.tabla = 'CARGOS_PEREGRINACION' AND s.estado = k.estado),
        'en_curso', (SELECT COALESCE(jsonb_agg(jsonb_build_object('viaje', v.titulo, 'organiza', pa.nombre, 'tipo', pa.tipo, 'desde', v.servicio_desde, 'hasta', v.servicio_hasta,
                                                                  'estimado', peregrinaciones.f_cargo_mes(v.id_viaje, current_date)) ORDER BY pa.nombre, v.titulo), '[]'::jsonb)
                       FROM peregrinaciones.viajes v JOIN parroquia.parroquias pa ON pa.id_parroquia = v.id_parroquia
                      WHERE v.servicio_desde IS NOT NULL AND current_date BETWEEN v.servicio_desde AND v.servicio_hasta)) END
    $$;

    CREATE PROCEDURE peregrinaciones.p_gestion_cargo(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      k peregrinaciones.cargos%ROWTYPE;
      v_sig varchar;
    BEGIN
      IF NOT peregrinaciones.f_es_admin() THEN ${DENEGADO} END IF;
      SELECT * INTO k FROM peregrinaciones.cargos WHERE id_cargo = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(k.estado, v_tr, 'CARGOS_PEREGRINACION');
      IF k.id_cargo IS NULL OR v_sig IS NULL THEN ${DENEGADO} END IF;
      IF v_tr = 'MARCAR_PAGADO' AND length(btrim(COALESCE(j ->> 'referencia', ''))) NOT BETWEEN 3 AND 120 THEN notificacion := 'Indique la referencia del pago (de 3 a 120 caracteres)'; RETURN; END IF;
      IF v_tr = 'ANULAR_CARGO' AND length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
      UPDATE peregrinaciones.cargos SET estado = v_sig, transaccion = v_tr, referencia = CASE WHEN v_tr = 'MARCAR_PAGADO' THEN btrim(j ->> 'referencia') ELSE referencia END,
             motivo = CASE WHEN v_tr = 'ANULAR_CARGO' THEN btrim(j ->> 'motivo') ELSE motivo END, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_cargo = k.id_cargo;
      datoadicional := k.id_cargo; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'MARCAR_PAGADO' THEN 'Cobro marcado como pagado' ELSE 'Cobro anulado' END;
    END $procedure$;

    -- ---------------------------------------------------------------- menús y accesos
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden, modulo_comercial) VALUES
      (81, 'PEREGRINACIONES', NULL, 'Peregrinaciones', '/peregrinaciones', 'luggage', 65, 'PEREGRINACIONES'),
      (82, 'PEREGRINACIONES', NULL, 'Mi peregrinación', '/mi-peregrinacion', 'hiking', 66, 'PEREGRINACIONES'),
      (104, 'EMPRESA', 90, 'Movimientos y peregrinaciones', '/empresa/movimientos', 'luggage', 6, NULL);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('PEREGRINACIONES_GESTION', 81), ('PEREGRINACIONES_CONSULTA', 81), ('PEREGRINACIONES_EQUIPO', 81),
      ('PEREGRINACIONES_PARTICIPANTE', 82), ('EMPRESA_ADMIN', 104);
    INSERT INTO workflow.wf_accesos_directos (modulo, titulo, descripcion, ruta, icono, funcion_contador, etiqueta_contador, orden, modulo_comercial) VALUES
      ('PEREGRINACIONES', 'Peregrinaciones', 'Viajes, inscripciones y equipo', '/peregrinaciones', 'luggage', 'peregrinaciones.f_contar_por_aceptar', 'por aceptar', 14, 'PEREGRINACIONES'),
      ('PEREGRINACIONES', 'Mi peregrinación', 'Su inscripción, el itinerario y los contactos', '/mi-peregrinacion', 'hiking', NULL, NULL, 15, 'PEREGRINACIONES');
    INSERT INTO workflow.wf_roles_accesos (rol, id_acceso)
    SELECT r, id_acceso FROM workflow.wf_accesos_directos, unnest(ARRAY['PEREGRINACIONES_GESTION', 'PEREGRINACIONES_EQUIPO']) r WHERE ruta = '/peregrinaciones' AND modulo = 'PEREGRINACIONES'
    UNION ALL SELECT 'PEREGRINACIONES_PARTICIPANTE', id_acceso FROM workflow.wf_accesos_directos WHERE ruta = '/mi-peregrinacion' AND modulo = 'PEREGRINACIONES';
  `);
  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
};

export const down = (pgm) => {
  [...PARCHES].reverse().forEach(([firma, pares]) => pgm.sql(parche(firma, inverso(pares))));
  pgm.sql(String.raw`
    DELETE FROM workflow.wf_roles_accesos WHERE id_acceso IN (SELECT id_acceso FROM workflow.wf_accesos_directos WHERE modulo = 'PEREGRINACIONES');
    DELETE FROM workflow.wf_accesos_directos WHERE modulo = 'PEREGRINACIONES';
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu IN (81, 82, 104);
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (81, 82, 104);
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN ('VIAJES', 'EQUIPO_VIAJE', 'INSCRIPCIONES_VIAJE', 'CARGOS_PEREGRINACION');
    DELETE FROM workflow.wf_transiciones WHERE tabla IN ('VIAJES', 'EQUIPO_VIAJE', 'INSCRIPCIONES_VIAJE', 'CARGOS_PEREGRINACION');
    DELETE FROM workflow.wf_transacciones WHERE tabla IN ('VIAJES', 'EQUIPO_VIAJE', 'INSCRIPCIONES_VIAJE', 'CARGOS_PEREGRINACION');
    DELETE FROM workflow.wf_estados WHERE tabla IN ('VIAJES', 'EQUIPO_VIAJE', 'INSCRIPCIONES_VIAJE', 'CARGOS_PEREGRINACION');
    DELETE FROM workflow.wf_tablas WHERE tabla IN ('VIAJES', 'EQUIPO_VIAJE', 'INSCRIPCIONES_VIAJE', 'CARGOS_PEREGRINACION');
    DELETE FROM parroquia.registro_cifrado WHERE recurso = 'INSCRIPCIONES_VIAJE';
    DROP SCHEMA peregrinaciones CASCADE;
    DROP FUNCTION empresa.f_cotizar_peregrinacion(integer, integer, boolean), empresa.f_tarifa_peregrinacion();
    DROP TABLE empresa.tarifa_peregrinacion;

    -- Los movimientos y sus datos se borran: no existen sin este módulo.
    CREATE TEMP TABLE _mov ON COMMIT DROP AS SELECT id_parroquia, id_suscripcion FROM parroquia.parroquias WHERE tipo = 'MOVIMIENTO';
    DELETE FROM comun.persona_indice WHERE id_parroquia IN (SELECT id_parroquia FROM _mov);
    DELETE FROM comun.persona_documentos WHERE id_parroquia IN (SELECT id_parroquia FROM _mov);
    DELETE FROM comun.persona_alertas WHERE id_parroquia IN (SELECT id_parroquia FROM _mov);
    DELETE FROM comun.personas WHERE id_parroquia IN (SELECT id_parroquia FROM _mov);
    DELETE FROM workflow.wf_perfiles_usuario WHERE id_parroquia IN (SELECT id_parroquia FROM _mov);
    DELETE FROM parroquia.parroquia_claves WHERE id_parroquia IN (SELECT id_parroquia FROM _mov);
    DELETE FROM parroquia.parroquias WHERE id_parroquia IN (SELECT id_parroquia FROM _mov);
    DELETE FROM empresa.suscripciones WHERE id_suscripcion IN (SELECT id_suscripcion FROM _mov);

    DELETE FROM workflow.wf_perfiles_usuario WHERE perfil IN ('RESPONSABLE_MOVIMIENTO', 'ORGANIZADOR', 'EQUIPO_VIAJE', 'PARTICIPANTE');
    DELETE FROM workflow.wf_perfiles_roles_parroquia WHERE rol LIKE 'PEREGRINACIONES_%' OR perfil IN ('RESPONSABLE_MOVIMIENTO', 'ORGANIZADOR', 'EQUIPO_VIAJE', 'PARTICIPANTE');
    DELETE FROM workflow.wf_perfiles_roles WHERE rol LIKE 'PEREGRINACIONES_%' OR perfil IN ('RESPONSABLE_MOVIMIENTO', 'ORGANIZADOR', 'EQUIPO_VIAJE', 'PARTICIPANTE');
    DELETE FROM workflow.wf_roles WHERE rol LIKE 'PEREGRINACIONES_%';
    DELETE FROM workflow.wf_modulos WHERE modulo = 'PEREGRINACIONES';
    DELETE FROM workflow.wf_perfiles WHERE perfil IN ('RESPONSABLE_MOVIMIENTO', 'ORGANIZADOR', 'EQUIPO_VIAJE', 'PARTICIPANTE');
    DELETE FROM empresa.portal_modulos WHERE codigo = 'PEREGRINACIONES';
    DELETE FROM parametricas.par_configuracion WHERE clave = 'MOVIMIENTO_MODULOS';
    DELETE FROM parametricas.par_clasificador WHERE id_padre = (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo = 'PAIS' AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo = 'PAIS' AND id_padre IS NULL;
    DELETE FROM parametricas.par_clasificador WHERE codigo IN ('USD', 'EUR') AND id_padre = (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo = 'MONEDA' AND id_padre IS NULL);
    DROP FUNCTION parroquia.f_tipo_entidad(integer);
    ALTER TABLE workflow.wf_perfiles DROP COLUMN entidad;
    ALTER TABLE parroquia.parroquias DROP COLUMN tipo;
  `);
};
