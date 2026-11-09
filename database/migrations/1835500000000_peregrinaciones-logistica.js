// Fase 9 (11): viajes y peregrinaciones, etapa 5 (módulo 3.14): logística, grupos de viaje y reportes.
//
// Transporte: cada vehículo de cada tramo, con su tipo (clasificador ampliable), empresa, punto de encuentro, fecha y de qué
// hora a qué hora espera a los participantes. Se asigna quién va en cada vehículo; no hay asientos.
//
// Hospedaje: de cada destino, sea un establecimiento o una casa de acogida (un voluntario, quizá del mismo movimiento o
// carisma, que recibe peregrinos), con o sin costo. Tiene habitaciones con su capacidad, y en cada una pueden ir varios
// participantes. La opción de precio de cada uno es sólo informativa: no condiciona la habitación. El nombre de quien acoge
// se elige del registro o se escribe, y entonces se guarda cifrado.
//
// El organizador y la agencia cargan el transporte y el hospedaje.
//
// Grupos de viaje: el organizador los arma y elige a sus coordinadores, del equipo o de los mismos participantes con cuenta.
// El coordinador de grupo ve sólo la lista, los contactos de emergencia y la ficha médica de su grupo (no ve pagos). Pasa
// lista cuando lo necesite durante las fechas del viaje, confirma los encargos que le pidieron entregar (alimentación,
// materiales) y puede convocar reuniones de su grupo.
//
// Sin conexión: cada persona se descarga lo que ya puede ver: su viaje, su transporte, su hospedaje y su ficha; y quien
// cuida a otros (organizador, coordinador de delegación o de grupo), además la lista de emergencia de su gente.
//
// Reportes: participantes y su estado de cuenta, documentos pendientes, lista de emergencia, habitaciones, pasajeros por
// vehículo, e ingresos y gastos.
//
// Fechas: transporte, hospedaje y encargos, de la salida al regreso del viaje.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, peregrinaciones, comun, parroquia, empresa, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const AUD = `id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz`;
const PGP = `cipher-algo=aes256, s2k-mode=1`;
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const fechaValida = (campo) => `(COALESCE(${campo}, '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')`;
const horaValida = (campo) => `(COALESCE(${campo}, '') ~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$')`;
const acciones = (tabla, estado) => `(SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('${tabla}', ${estado}) a)`;
const opcionesClas = (grupo, parroquia) => `(SELECT COALESCE(jsonb_agg(jsonb_build_object('id', h.id_clasificador, 'nombre', h.nombre, 'atributos', h.atributos) ORDER BY h.orden, h.nombre), '[]'::jsonb)
             FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
            WHERE g.codigo = '${grupo}' AND g.id_padre IS NULL AND h.estado = 'ACTIVO' AND (h.id_parroquia IS NULL OR h.id_parroquia = ${parroquia}))`;
const enClas = (grupo, valor, parroquia) => `EXISTS (SELECT 1 FROM parametricas.par_clasificador cl JOIN parametricas.par_clasificador g ON g.id_clasificador = cl.id_padre
                  WHERE g.codigo = '${grupo}' AND g.id_padre IS NULL AND cl.id_clasificador = ${valor} AND cl.estado = 'ACTIVO' AND (cl.id_parroquia IS NULL OR cl.id_parroquia = ${parroquia}))`;
const nombreClas = (valor) => `(SELECT nombre FROM parametricas.par_clasificador WHERE id_clasificador = ${valor})`;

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

// Las reuniones también pueden ser de un grupo de viaje.
const TOCA = ['peregrinaciones.f_le_toca(r, i.id_delegacion)', 'peregrinaciones.f_le_toca(r, i.id_delegacion, i.id_inscripcion)'];
const PARCHES = [
  ['peregrinaciones.f_preparacion(integer)', [TOCA,
    ['peregrinaciones.f_maneja_reunion(p_viaje, r.alcance, r.id_delegacion)', 'peregrinaciones.f_maneja_reunion(p_viaje, r.alcance, r.id_delegacion, r.id_grupo_viaje)'],
    [`'delegacion', d.nombre, 'titulo', r.titulo,`, `'delegacion', d.nombre, 'id_grupo_viaje', r.id_grupo_viaje, 'grupo', (SELECT g.nombre FROM peregrinaciones.grupos_viaje g WHERE g.id_grupo_viaje = r.id_grupo_viaje), 'titulo', r.titulo,`],
    [`'grupos_sanguineos',`, `'grupos_viaje', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.id_grupo_viaje, 'nombre', g.nombre) ORDER BY g.orden), '[]'::jsonb) FROM peregrinaciones.grupos_viaje g
                                  WHERE g.id_viaje = p_viaje AND g.estado = 'ACTIVO' AND v_maneja),
        'grupos_sanguineos',`]]],
  ['peregrinaciones.f_mi_preparacion()', [TOCA,
    [`'delegacion', d.nombre, 'acuerdos'`, `'delegacion', COALESCE(d.nombre, (SELECT g.nombre FROM peregrinaciones.grupos_viaje g WHERE g.id_grupo_viaje = r.id_grupo_viaje)), 'acuerdos'`]]],
  ['peregrinaciones.f_aviso_reunion(integer)', [TOCA,
    ['peregrinaciones.f_maneja_reunion(v.id_viaje, r.alcance, r.id_delegacion)', 'peregrinaciones.f_maneja_reunion(v.id_viaje, r.alcance, r.id_delegacion, r.id_grupo_viaje)']]],
  ['peregrinaciones.p_marcar_asistencia(text,boolean,text,integer,integer)', [TOCA,
    ['peregrinaciones.f_le_toca(r, y.id_delegacion)', 'peregrinaciones.f_le_toca(r, y.id_delegacion, y.id_inscripcion)'],
    ['peregrinaciones.f_maneja_reunion(r.id_viaje, r.alcance, r.id_delegacion)', 'peregrinaciones.f_maneja_reunion(r.id_viaje, r.alcance, r.id_delegacion, r.id_grupo_viaje)']]],
  ['peregrinaciones.p_gestion_reunion(text,boolean,text,integer,integer)', [
    ['      v_del integer;', '      v_del integer;\n      v_grupo integer;'],
    ['peregrinaciones.f_maneja_reunion(v.id_viaje, r.alcance, r.id_delegacion)', 'peregrinaciones.f_maneja_reunion(v.id_viaje, r.alcance, r.id_delegacion, r.id_grupo_viaje)'],
    [`IF v_alcance NOT IN ('VIAJE', 'DELEGACION') THEN`, `v_grupo := CASE WHEN v_alcance = 'GRUPO' THEN NULLIF(j ->> 'id_grupo_viaje', '')::integer END;
        IF v_alcance = 'GRUPO' AND NOT EXISTS (SELECT 1 FROM peregrinaciones.grupos_viaje WHERE id_grupo_viaje = v_grupo AND id_viaje = v.id_viaje AND estado = 'ACTIVO') THEN
          notificacion := 'Elija el grupo de viaje'; RETURN;
        END IF;
        IF v_alcance NOT IN ('VIAJE', 'DELEGACION', 'GRUPO') THEN`],
    ['IF NOT peregrinaciones.f_maneja_reunion(v.id_viaje, v_alcance, v_del) THEN', 'IF NOT peregrinaciones.f_maneja_reunion(v.id_viaje, v_alcance, v_del, v_grupo) THEN'],
    ['INSERT INTO peregrinaciones.reuniones (id_viaje, alcance, id_delegacion, titulo,', 'INSERT INTO peregrinaciones.reuniones (id_viaje, alcance, id_delegacion, id_grupo_viaje, titulo,'],
    [`VALUES (v.id_viaje, v_alcance, v_del, btrim(j ->> 'titulo'),`, `VALUES (v.id_viaje, v_alcance, v_del, v_grupo, btrim(j ->> 'titulo'),`],
    ['SET alcance = v_alcance, id_delegacion = v_del,', 'SET alcance = v_alcance, id_delegacion = v_del, id_grupo_viaje = v_grupo,']]],
];

const G = 'PEREGRINACIONES_GESTION';
const E = 'PEREGRINACIONES_EQUIPO';
const P = 'PEREGRINACIONES_PARTICIPANTE';
const TABLAS = {
  TRANSPORTES_VIAJE: ['transportes', 'Vehículos de cada tramo de los viajes', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVO', 'Vigente', 'exito'], ['ANULADO', 'Anulado', 'neutro']], [
    ['CREAR_TRANSPORTE', 'Nuevo vehículo', 'directions_bus', [['INICIAL', 'ACTIVO']], [G, E]],
    ['EDITAR_TRANSPORTE', 'Editar', 'edit', [['ACTIVO', 'ACTIVO']], [G, E]],
    ['ASIGNAR_PASAJEROS', 'Pasajeros', 'group', [['ACTIVO', 'ACTIVO']], [G, E]],
    ['ANULAR_TRANSPORTE', 'Anular', 'block', [['ACTIVO', 'ANULADO']], [G, E]]]],
  HOSPEDAJES_VIAJE: ['hospedajes', 'Hospedajes y casas de acogida de los viajes', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVO', 'Vigente', 'exito'], ['ANULADO', 'Anulado', 'neutro']], [
    ['CREAR_HOSPEDAJE', 'Nuevo hospedaje', 'hotel', [['INICIAL', 'ACTIVO']], [G, E]],
    ['EDITAR_HOSPEDAJE', 'Editar', 'edit', [['ACTIVO', 'ACTIVO']], [G, E]],
    ['ASIGNAR_HABITACIONES', 'Habitaciones', 'bed', [['ACTIVO', 'ACTIVO']], [G, E]],
    ['ANULAR_HOSPEDAJE', 'Anular', 'block', [['ACTIVO', 'ANULADO']], [G, E]]]],
  GRUPOS_DE_VIAJE: ['grupos_viaje', 'Grupos de viaje', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVO', 'Vigente', 'exito'], ['ANULADO', 'Anulado', 'neutro']], [
    ['CREAR_GRUPO_VIAJE', 'Nuevo grupo', 'diversity_3', [['INICIAL', 'ACTIVO']], [G, E]],
    ['EDITAR_GRUPO_VIAJE', 'Editar', 'edit', [['ACTIVO', 'ACTIVO']], [G, E]],
    ['ANULAR_GRUPO_VIAJE', 'Anular', 'block', [['ACTIVO', 'ANULADO']], [G, E]]]],
  ENCARGOS_VIAJE: ['encargos', 'Encargos a los coordinadores de grupo', [['INICIAL', 'Inicio del registro', 'neutro'], ['PENDIENTE', 'Por entregar', 'alerta'], ['ENTREGADO', 'Entregado', 'exito'],
    ['NO_ENTREGADO', 'No se pudo entregar', 'peligro'], ['ANULADO', 'Anulado', 'neutro']], [
    ['CREAR_ENCARGO', 'Nuevo encargo', 'inventory_2', [['INICIAL', 'PENDIENTE']], [G, E]],
    ['CONFIRMAR_ENCARGO', 'Entregado', 'task_alt', [['PENDIENTE', 'ENTREGADO']], [G, E, P]],
    ['NO_ENTREGAR_ENCARGO', 'No se pudo', 'cancel', [['PENDIENTE', 'NO_ENTREGADO']], [G, E, P]],
    ['REABRIR_ENCARGO', 'Reabrir', 'undo', [['ENTREGADO', 'PENDIENTE'], ['NO_ENTREGADO', 'PENDIENTE']], [G, E]],
    ['ANULAR_ENCARGO', 'Anular', 'block', [['PENDIENTE', 'ANULADO']], [G, E]]]],
};
const flujo = () => Object.entries(TABLAS).map(([tabla, [nombre, desc, estados, trs]]) => `
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion, modulo_comercial) VALUES (${q(tabla)}, 'PEREGRINACIONES', 'peregrinaciones', ${q(nombre)}, ${q(desc)}, 'PEREGRINACIONES');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ${estados.map(([e, d, t], i) => `(${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i})`).join(', ')};
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ${trs.map(([t, d, i], k) => `(${q(tabla)}, ${q(t)}, ${q(d)}, ${q(i)}, ${k + 1})`).join(', ')};
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ${trs.flatMap(([t, , , pasos]) => pasos.map(([a, b]) => `(${q(tabla)}, ${q(a)}, ${q(t)}, ${q(b)})`)).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ${trs.flatMap(([t, , , , roles]) => roles.map((r) => `(${q(r)}, ${q(tabla)}, ${q(t)})`)).join(', ')};`).join('\n');

const CLASIFICADORES = {
  TIPO_TRANSPORTE_VIAJE: ['Tipos de transporte de los viajes', [['BUS', 'Bus'], ['MINIBUS', 'Minibús'], ['AUTO', 'Automóvil'], ['AVION', 'Avión'], ['TREN', 'Tren'], ['LANCHA', 'Lancha o barco'], ['OTRO', 'Otro']]],
  TIPO_HOSPEDAJE_VIAJE: ['Tipos de hospedaje de los viajes', [['HOTEL', 'Hotel', { acogida: false }], ['ALOJAMIENTO', 'Alojamiento', { acogida: false }], ['CASA_RETIRO', 'Casa de retiro o convento', { acogida: false }],
    ['CASA_ACOGIDA', 'Casa de acogida (familia voluntaria)', { acogida: true }], ['OTRO', 'Otro', { acogida: false }]]],
  TIPO_HABITACION_VIAJE: ['Tipos de habitación de los viajes', [['SIMPLE', 'Simple'], ['DOBLE', 'Doble'], ['TRIPLE', 'Triple'], ['MULTIPLE', 'Múltiple'], ['OTRA', 'Otra']]],
};

export const up = (pgm) => {
  pgm.sql(String.raw`
    CREATE TABLE peregrinaciones.transportes (
      id_transporte integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      nombre varchar(120) NOT NULL,
      empresa varchar(160),
      origen varchar(160) NOT NULL,
      destino varchar(160) NOT NULL,
      punto_encuentro varchar(200),
      fecha date NOT NULL,
      hora_desde time NOT NULL,
      hora_hasta time NOT NULL,
      capacidad integer CHECK (capacidad BETWEEN 1 AND 1000),
      contacto varchar(160),
      telefono varchar(20),
      notas varchar(1000),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK (hora_hasta >= hora_desde)
    );
    CREATE INDEX ix_transportes_viaje ON peregrinaciones.transportes (id_viaje, fecha);

    CREATE TABLE peregrinaciones.transporte_pasajeros (
      id_transporte integer NOT NULL REFERENCES peregrinaciones.transportes (id_transporte),
      id_inscripcion integer NOT NULL REFERENCES peregrinaciones.inscripciones (id_inscripcion),
      PRIMARY KEY (id_transporte, id_inscripcion)
    );

    CREATE TABLE peregrinaciones.hospedajes (
      id_hospedaje integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      id_destino integer REFERENCES peregrinaciones.destinos (id_destino),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      nombre varchar(160) NOT NULL,
      direccion varchar(300),
      id_persona_anfitrion integer REFERENCES comun.personas (id_persona),
      version_clave integer,
      anfitrion_cif bytea,
      telefono varchar(20),
      pertenece varchar(160),
      costo numeric(12, 2) CHECK (costo >= 0),
      costo_detalle varchar(200),
      entrada_fecha date NOT NULL,
      entrada_desde time NOT NULL,
      entrada_hasta time NOT NULL,
      salida_fecha date NOT NULL,
      salida_hora time,
      notas varchar(1000),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK (salida_fecha >= entrada_fecha),
      CHECK (entrada_hasta >= entrada_desde),
      CHECK (anfitrion_cif IS NULL OR version_clave IS NOT NULL)
    );
    CREATE INDEX ix_hospedajes_viaje ON peregrinaciones.hospedajes (id_viaje, entrada_fecha);

    CREATE TABLE peregrinaciones.habitaciones (
      id_habitacion integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_hospedaje integer NOT NULL REFERENCES peregrinaciones.hospedajes (id_hospedaje),
      orden integer NOT NULL,
      nombre varchar(80) NOT NULL,
      tipo integer REFERENCES parametricas.par_clasificador (id_clasificador),
      capacidad integer NOT NULL CHECK (capacidad BETWEEN 1 AND 100)
    );
    CREATE INDEX ix_habitaciones_hospedaje ON peregrinaciones.habitaciones (id_hospedaje);

    CREATE TABLE peregrinaciones.habitacion_huespedes (
      id_habitacion integer NOT NULL REFERENCES peregrinaciones.habitaciones (id_habitacion),
      id_inscripcion integer NOT NULL REFERENCES peregrinaciones.inscripciones (id_inscripcion),
      PRIMARY KEY (id_habitacion, id_inscripcion)
    );

    CREATE TABLE peregrinaciones.grupos_viaje (
      id_grupo_viaje integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      orden integer NOT NULL,
      nombre varchar(120) NOT NULL,
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE INDEX ix_grupos_viaje ON peregrinaciones.grupos_viaje (id_viaje);

    -- Cada participante está en un solo grupo del viaje.
    CREATE TABLE peregrinaciones.grupo_miembros (
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      id_inscripcion integer NOT NULL REFERENCES peregrinaciones.inscripciones (id_inscripcion),
      id_grupo_viaje integer NOT NULL REFERENCES peregrinaciones.grupos_viaje (id_grupo_viaje),
      PRIMARY KEY (id_viaje, id_inscripcion)
    );
    CREATE INDEX ix_grupo_miembros ON peregrinaciones.grupo_miembros (id_grupo_viaje);

    CREATE TABLE peregrinaciones.grupo_coordinadores (
      id_grupo_viaje integer NOT NULL REFERENCES peregrinaciones.grupos_viaje (id_grupo_viaje),
      id_usuario integer NOT NULL REFERENCES workflow.wf_usuario (id_usuario),
      PRIMARY KEY (id_grupo_viaje, id_usuario)
    );
    CREATE INDEX ix_grupo_coordinadores_usuario ON peregrinaciones.grupo_coordinadores (id_usuario);

    CREATE TABLE peregrinaciones.listas (
      id_lista integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_grupo_viaje integer NOT NULL REFERENCES peregrinaciones.grupos_viaje (id_grupo_viaje),
      titulo varchar(160) NOT NULL,
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX ix_listas_grupo ON peregrinaciones.listas (id_grupo_viaje, fecha_creado DESC);

    CREATE TABLE peregrinaciones.lista_marcas (
      id_lista integer NOT NULL REFERENCES peregrinaciones.listas (id_lista),
      id_inscripcion integer NOT NULL REFERENCES peregrinaciones.inscripciones (id_inscripcion),
      presente boolean NOT NULL,
      PRIMARY KEY (id_lista, id_inscripcion)
    );

    CREATE TABLE peregrinaciones.encargos (
      id_encargo integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      id_grupo_viaje integer NOT NULL REFERENCES peregrinaciones.grupos_viaje (id_grupo_viaje),
      descripcion varchar(300) NOT NULL,
      cantidad varchar(60),
      fecha date,
      lugar varchar(200),
      observacion varchar(300),
      id_atendido_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_atendido timestamptz,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE INDEX ix_encargos_grupo ON peregrinaciones.encargos (id_grupo_viaje, estado);

    ALTER TABLE peregrinaciones.reuniones DROP CONSTRAINT reuniones_alcance_check;
    ALTER TABLE peregrinaciones.reuniones ADD CONSTRAINT reuniones_alcance_check CHECK (alcance IN ('VIAJE', 'DELEGACION', 'GRUPO'));
    ALTER TABLE peregrinaciones.reuniones ADD COLUMN id_grupo_viaje integer REFERENCES peregrinaciones.grupos_viaje (id_grupo_viaje);
    ALTER TABLE peregrinaciones.reuniones ADD CONSTRAINT reuniones_grupo_check CHECK ((alcance = 'GRUPO') = (id_grupo_viaje IS NOT NULL));

    REVOKE ALL ON peregrinaciones.transportes, peregrinaciones.transporte_pasajeros, peregrinaciones.hospedajes, peregrinaciones.habitaciones, peregrinaciones.habitacion_huespedes,
      peregrinaciones.grupos_viaje, peregrinaciones.grupo_miembros, peregrinaciones.grupo_coordinadores, peregrinaciones.listas, peregrinaciones.lista_marcas, peregrinaciones.encargos FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.transportes FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_transporte');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.hospedajes FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_hospedaje');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.grupos_viaje FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_grupo_viaje');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.encargos FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_encargo');
    ${flujo()}

    -- Nombre de quien acoge, cifrado con la clave de quien organiza.
    CREATE FUNCTION peregrinaciones.f_anfitriones_pendientes(p_id_parroquia integer, p_version_origen integer) RETURNS bigint
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*) FROM peregrinaciones.hospedajes h JOIN peregrinaciones.viajes v ON v.id_viaje = h.id_viaje
       WHERE v.id_parroquia = p_id_parroquia AND h.version_clave = p_version_origen AND h.anfitrion_cif IS NOT NULL
    $$;
    CREATE FUNCTION peregrinaciones.f_anfitriones_recifrar(p_id_parroquia integer, p_version_origen integer, p_version_destino integer, p_limite integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_n integer;
    BEGIN
      WITH lote AS (SELECT h.id_hospedaje FROM peregrinaciones.hospedajes h JOIN peregrinaciones.viajes v ON v.id_viaje = h.id_viaje
                     WHERE v.id_parroquia = p_id_parroquia AND h.version_clave = p_version_origen AND h.anfitrion_cif IS NOT NULL LIMIT p_limite FOR UPDATE OF h)
      UPDATE peregrinaciones.hospedajes x SET version_clave = p_version_destino, anfitrion_cif = parroquia.f_recifrar_valor(p_id_parroquia, x.anfitrion_cif, p_version_origen, p_version_destino)
        FROM lote WHERE x.id_hospedaje = lote.id_hospedaje;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      RETURN v_n;
    END $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_anfitriones_pendientes(integer, integer), peregrinaciones.f_anfitriones_recifrar(integer, integer, integer, integer) FROM PUBLIC, pc_app;
    INSERT INTO parroquia.registro_cifrado (recurso, descripcion, funcion_pendientes, funcion_recifrar, orden) VALUES
      ('ANFITRIONES_VIAJE', 'Nombres de quienes acogen peregrinos', 'peregrinaciones.f_anfitriones_pendientes', 'peregrinaciones.f_anfitriones_recifrar', 26);
  `);

  Object.entries(CLASIFICADORES).forEach(([codigo, [nombre, hijos]]) => {
    pgm.sql(`INSERT INTO parametricas.par_clasificador (codigo, nombre, configurable_parroquia, transaccion) VALUES (${q(codigo)}, ${q(nombre)}, true, 'CREAR_CLASIFICADOR');`);
    hijos.forEach(([c, nm, at], i) => pgm.sql(`INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, transaccion)
      SELECT id_clasificador, ${q(c)}, ${q(nm)}, ${i + 1}, ${q(JSON.stringify(at ?? {}))}::jsonb, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = ${q(codigo)} AND id_padre IS NULL;`));
  });

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- permisos y utilidades
    -- El organizador y la agencia cargan el transporte y el hospedaje.
    CREATE FUNCTION peregrinaciones.f_maneja_logistica(p_viaje integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT COALESCE(peregrinaciones.f_rol_en(p_viaje) IN ('GESTION', 'ORGANIZADOR', 'AGENCIA'), false) $$;

    CREATE FUNCTION peregrinaciones.f_coordina_grupo(p_grupo integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT peregrinaciones.f_habilitado() AND EXISTS (
        SELECT 1 FROM peregrinaciones.grupo_coordinadores c JOIN peregrinaciones.grupos_viaje g ON g.id_grupo_viaje = c.id_grupo_viaje JOIN peregrinaciones.viajes v ON v.id_viaje = g.id_viaje
         WHERE c.id_grupo_viaje = p_grupo AND c.id_usuario = workflow.f_ctx_usuario() AND g.estado = 'ACTIVO' AND v.id_parroquia = workflow.f_ctx_parroquia()
           AND peregrinaciones.f_suspension(v.id_viaje) IS DISTINCT FROM 'DEFINITIVA')
    $$;

    -- Las reuniones de un grupo: le tocan a sus miembros; las manejan el organizador y sus coordinadores.
    CREATE FUNCTION peregrinaciones.f_le_toca(r peregrinaciones.reuniones, p_delegacion integer, p_inscripcion integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT r.alcance = 'VIAJE' OR r.id_delegacion = p_delegacion
          OR (r.alcance = 'GRUPO' AND EXISTS (SELECT 1 FROM peregrinaciones.grupo_miembros m WHERE m.id_inscripcion = p_inscripcion AND m.id_grupo_viaje = r.id_grupo_viaje))
    $$;
    CREATE FUNCTION peregrinaciones.f_maneja_reunion(p_viaje integer, p_alcance text, p_delegacion integer, p_grupo integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN p_alcance = 'GRUPO' THEN peregrinaciones.f_maneja(p_viaje) OR peregrinaciones.f_coordina_grupo(p_grupo)
                  ELSE peregrinaciones.f_maneja_reunion(p_viaje, p_alcance, p_delegacion) END
    $$;

    CREATE FUNCTION peregrinaciones.f_anfitrion(h peregrinaciones.hospedajes) RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN h.id_persona_anfitrion IS NOT NULL THEN (SELECT concat_ws(' ', peregrinaciones.f_desc(p.nombres_cif, p.version_clave, p.id_parroquia),
                                                                             peregrinaciones.f_desc(p.primer_apellido_cif, p.version_clave, p.id_parroquia),
                                                                             peregrinaciones.f_desc(p.segundo_apellido_cif, p.version_clave, p.id_parroquia))
                                                                  FROM comun.personas p WHERE p.id_persona = h.id_persona_anfitrion)
                  WHEN h.anfitrion_cif IS NOT NULL THEN (SELECT peregrinaciones.f_desc(h.anfitrion_cif, h.version_clave, v.id_parroquia) FROM peregrinaciones.viajes v WHERE v.id_viaje = h.id_viaje) END
    $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_anfitrion(peregrinaciones.hospedajes) FROM PUBLIC, pc_app;

    CREATE FUNCTION peregrinaciones.f_transporte_json(x peregrinaciones.transportes) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('id', x.id_transporte, 'tipo', x.tipo, 'tipo_nombre', ${nombreClas('x.tipo')}, 'nombre', x.nombre, 'empresa', x.empresa, 'origen', x.origen, 'destino', x.destino,
               'punto_encuentro', x.punto_encuentro, 'fecha', x.fecha, 'hora_desde', to_char(x.hora_desde, 'HH24:MI'), 'hora_hasta', to_char(x.hora_hasta, 'HH24:MI'), 'capacidad', x.capacidad,
               'contacto', x.contacto, 'telefono', x.telefono, 'notas', x.notas)
    $$;
    CREATE FUNCTION peregrinaciones.f_hospedaje_json(h peregrinaciones.hospedajes) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('id', h.id_hospedaje, 'tipo', h.tipo, 'tipo_nombre', ${nombreClas('h.tipo')}, 'acogida', COALESCE((SELECT (t.atributos ->> 'acogida')::boolean FROM parametricas.par_clasificador t WHERE t.id_clasificador = h.tipo), false),
               'id_destino', h.id_destino, 'destino', (SELECT d.lugar FROM peregrinaciones.destinos d WHERE d.id_destino = h.id_destino), 'nombre', h.nombre, 'direccion', h.direccion,
               'anfitrion', peregrinaciones.f_anfitrion(h), 'id_persona_anfitrion', h.id_persona_anfitrion, 'telefono', h.telefono, 'pertenece', h.pertenece,
               'entrada_fecha', h.entrada_fecha, 'entrada_desde', to_char(h.entrada_desde, 'HH24:MI'), 'entrada_hasta', to_char(h.entrada_hasta, 'HH24:MI'),
               'salida_fecha', h.salida_fecha, 'salida_hora', to_char(h.salida_hora, 'HH24:MI'), 'notas', h.notas)
    $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_hospedaje_json(peregrinaciones.hospedajes) FROM PUBLIC, pc_app;

    CREATE FUNCTION peregrinaciones.f_encargo_json(e peregrinaciones.encargos, p_coordina boolean, p_maneja boolean) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('id', e.id_encargo, 'id_grupo_viaje', e.id_grupo_viaje, 'grupo', (SELECT g.nombre FROM peregrinaciones.grupos_viaje g WHERE g.id_grupo_viaje = e.id_grupo_viaje),
               'descripcion', e.descripcion, 'cantidad', e.cantidad, 'fecha', e.fecha, 'lugar', e.lugar, 'observacion', e.observacion, 'fecha_atendido', e.fecha_atendido,
               'atendido_por', (SELECT u.nombres || ' ' || u.apellidos FROM workflow.wf_usuario u WHERE u.id_usuario = e.id_atendido_por),
               'estado', e.estado, 'estado_descripcion', s.descripcion, 'estado_tono', s.tono,
               'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('ENCARGOS_VIAJE', e.estado) a
                             WHERE p_maneja OR (p_coordina AND a.transaccion IN ('CONFIRMAR_ENCARGO', 'NO_ENTREGAR_ENCARGO'))))
        FROM workflow.wf_estados s WHERE s.tabla = 'ENCARGOS_VIAJE' AND s.estado = e.estado
    $$;

    -- Datos médicos y de contacto de una persona, en una fila, para quien cuida a otros.
    CREATE FUNCTION peregrinaciones.f_emergencia(i peregrinaciones.inscripciones) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('id_inscripcion', i.id_inscripcion, 'nombre', peregrinaciones.f_nombre_inscrito(i),
               'grupo_viaje', (SELECT g.nombre FROM peregrinaciones.grupo_miembros m JOIN peregrinaciones.grupos_viaje g ON g.id_grupo_viaje = m.id_grupo_viaje WHERE m.id_inscripcion = i.id_inscripcion),
               'ficha', (SELECT peregrinaciones.f_ficha_legible(x -> 'datos') FROM peregrinaciones.f_ficha_de(i.id_inscripcion) x))
    $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_emergencia(peregrinaciones.inscripciones) FROM PUBLIC, pc_app;

    -- ---------------------------------------------------------------- lo que ve el equipo
    CREATE FUNCTION peregrinaciones.f_logistica(p_viaje integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v peregrinaciones.viajes%ROWTYPE;
      v_rol varchar := peregrinaciones.f_rol_en(p_viaje);
      v_activo boolean;
      v_carga boolean;
      v_maneja boolean;
    BEGIN
      IF v_rol IS NULL OR peregrinaciones.f_suspension(p_viaje) = 'DEFINITIVA' THEN RETURN NULL; END IF;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = p_viaje;
      v_activo := NOT peregrinaciones.f_solo_consulta(p_viaje) AND v.estado IN ('BORRADOR', 'ABIERTA', 'CERRADA');
      v_carga := v_activo AND peregrinaciones.f_maneja_logistica(p_viaje);
      v_maneja := v_activo AND peregrinaciones.f_maneja(p_viaje);
      RETURN jsonb_build_object(
        'fecha_salida', v.fecha_salida, 'fecha_regreso', v.fecha_regreso, 'moneda', peregrinaciones.f_moneda(v.id_moneda), 'puede_cargar', v_carga, 'puede_grupos', v_maneja, 'mi_rol', v_rol,
        'tipos_transporte', ${opcionesClas('TIPO_TRANSPORTE_VIAJE', 'v.id_parroquia')}, 'tipos_hospedaje', ${opcionesClas('TIPO_HOSPEDAJE_VIAJE', 'v.id_parroquia')},
        'tipos_habitacion', ${opcionesClas('TIPO_HABITACION_VIAJE', 'v.id_parroquia')},
        'destinos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', d.id_destino, 'nombre', d.lugar) ORDER BY d.orden), '[]'::jsonb) FROM peregrinaciones.destinos d WHERE d.id_viaje = p_viaje),
        'inscritos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', i.id_inscripcion, 'nombre', peregrinaciones.f_nombre_inscrito(i), 'delegacion', d.nombre, 'opcion', o.nombre, 'id_usuario', i.id_usuario,
                                                                   'id_grupo_viaje', (SELECT m.id_grupo_viaje FROM peregrinaciones.grupo_miembros m WHERE m.id_inscripcion = i.id_inscripcion))
                                                ORDER BY peregrinaciones.f_nombre_inscrito(i)), '[]'::jsonb)
                        FROM peregrinaciones.inscripciones i JOIN peregrinaciones.opciones o ON o.id_opcion = i.id_opcion LEFT JOIN peregrinaciones.delegaciones d ON d.id_delegacion = i.id_delegacion
                       WHERE i.id_viaje = p_viaje AND i.estado = 'INSCRITA'),
        'coordinables', CASE WHEN v_maneja THEN (SELECT COALESCE(jsonb_agg(z.j ORDER BY z.j ->> 'nombre'), '[]'::jsonb) FROM (
            SELECT DISTINCT ON (y.id_usuario) jsonb_build_object('id', y.id_usuario, 'nombre', y.nombre, 'descripcion', y.descripcion) AS j FROM (
              SELECT e.id_usuario, u.nombres || ' ' || u.apellidos AS nombre, 'Equipo' AS descripcion, 1 AS o FROM peregrinaciones.equipo e JOIN workflow.wf_usuario u ON u.id_usuario = e.id_usuario
               WHERE e.id_viaje = p_viaje AND e.estado = 'ACTIVO' AND e.funcion IN ('ORGANIZADOR', 'COORDINADOR')
              UNION ALL SELECT i.id_usuario, peregrinaciones.f_nombre_inscrito(i), 'Participante', 2 FROM peregrinaciones.inscripciones i
               WHERE i.id_viaje = p_viaje AND i.estado = 'INSCRITA' AND i.id_usuario IS NOT NULL) y ORDER BY y.id_usuario, y.o) z) END,
        'transportes', (SELECT COALESCE(jsonb_agg(peregrinaciones.f_transporte_json(x) || jsonb_build_object(
                                 'pasajeros', (SELECT COALESCE(jsonb_agg(p.id_inscripcion), '[]'::jsonb) FROM peregrinaciones.transporte_pasajeros p JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = p.id_inscripcion
                                                WHERE p.id_transporte = x.id_transporte AND i.estado = 'INSCRITA'),
                                 'acciones', CASE WHEN v_carga THEN ${acciones('TRANSPORTES_VIAJE', 'x.estado')} ELSE '[]'::jsonb END) ORDER BY x.fecha, x.hora_desde, x.id_transporte), '[]'::jsonb)
                          FROM peregrinaciones.transportes x WHERE x.id_viaje = p_viaje AND x.estado = 'ACTIVO'),
        'hospedajes', (SELECT COALESCE(jsonb_agg(peregrinaciones.f_hospedaje_json(h) || jsonb_build_object('costo', h.costo, 'costo_detalle', h.costo_detalle,
                                 'habitaciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id_habitacion, 'nombre', a.nombre, 'tipo', a.tipo, 'tipo_nombre', ${nombreClas('a.tipo')}, 'capacidad', a.capacidad,
                                                    'huespedes', (SELECT COALESCE(jsonb_agg(u.id_inscripcion), '[]'::jsonb) FROM peregrinaciones.habitacion_huespedes u JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = u.id_inscripcion
                                                                   WHERE u.id_habitacion = a.id_habitacion AND i.estado = 'INSCRITA')) ORDER BY a.orden), '[]'::jsonb)
                                                    FROM peregrinaciones.habitaciones a WHERE a.id_hospedaje = h.id_hospedaje),
                                 'acciones', CASE WHEN v_carga THEN ${acciones('HOSPEDAJES_VIAJE', 'h.estado')} ELSE '[]'::jsonb END) ORDER BY h.entrada_fecha, h.id_hospedaje), '[]'::jsonb)
                         FROM peregrinaciones.hospedajes h WHERE h.id_viaje = p_viaje AND h.estado = 'ACTIVO'),
        'grupos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.id_grupo_viaje, 'nombre', g.nombre,
                                 'miembros', (SELECT COALESCE(jsonb_agg(m.id_inscripcion), '[]'::jsonb) FROM peregrinaciones.grupo_miembros m JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = m.id_inscripcion
                                               WHERE m.id_grupo_viaje = g.id_grupo_viaje AND i.estado = 'INSCRITA'),
                                 'coordinadores', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_usuario, 'nombre', u.nombres || ' ' || u.apellidos, 'telefono', u.telefono) ORDER BY u.nombres), '[]'::jsonb)
                                                     FROM peregrinaciones.grupo_coordinadores c JOIN workflow.wf_usuario u ON u.id_usuario = c.id_usuario WHERE c.id_grupo_viaje = g.id_grupo_viaje),
                                 'coordina', peregrinaciones.f_coordina_grupo(g.id_grupo_viaje),
                                 'acciones', CASE WHEN v_maneja THEN ${acciones('GRUPOS_DE_VIAJE', 'g.estado')} ELSE '[]'::jsonb END) ORDER BY g.orden), '[]'::jsonb)
                     FROM peregrinaciones.grupos_viaje g WHERE g.id_viaje = p_viaje AND g.estado = 'ACTIVO'),
        'encargos', (SELECT COALESCE(jsonb_agg(peregrinaciones.f_encargo_json(e, peregrinaciones.f_coordina_grupo(e.id_grupo_viaje), v_maneja) ORDER BY e.estado <> 'PENDIENTE', e.fecha NULLS LAST, e.id_encargo DESC), '[]'::jsonb)
                       FROM peregrinaciones.encargos e WHERE e.id_viaje = p_viaje AND e.estado <> 'ANULADO'));
    END $$;

    -- Lo que ve el coordinador de un grupo (y quien maneja el viaje): lista, emergencia, encargos, listas y reuniones.
    CREATE FUNCTION peregrinaciones.f_grupo(p_grupo integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      g peregrinaciones.grupos_viaje%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      v_coordina boolean;
      v_maneja boolean;
    BEGIN
      SELECT x.* INTO g FROM peregrinaciones.grupos_viaje x JOIN peregrinaciones.viajes w ON w.id_viaje = x.id_viaje WHERE x.id_grupo_viaje = p_grupo AND w.id_parroquia = workflow.f_ctx_parroquia();
      IF g.id_grupo_viaje IS NULL THEN RETURN NULL; END IF;
      v_coordina := peregrinaciones.f_coordina_grupo(p_grupo);
      v_maneja := peregrinaciones.f_maneja(g.id_viaje);
      IF NOT (v_coordina OR v_maneja) THEN RETURN NULL; END IF;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = g.id_viaje;
      RETURN jsonb_build_object('id', g.id_grupo_viaje, 'nombre', g.nombre, 'viaje', v.titulo, 'id_viaje', v.id_viaje, 'fecha_salida', v.fecha_salida, 'fecha_regreso', v.fecha_regreso, 'hoy', current_date,
        'puede_lista', g.estado = 'ACTIVO' AND current_date BETWEEN v.fecha_salida AND v.fecha_regreso AND NOT peregrinaciones.f_solo_consulta(v.id_viaje),
        'puede_reunir', g.estado = 'ACTIVO' AND NOT peregrinaciones.f_solo_consulta(v.id_viaje), 'creado', v.fecha_creado::date,
        'miembros', (SELECT COALESCE(jsonb_agg(peregrinaciones.f_emergencia(i) ORDER BY peregrinaciones.f_nombre_inscrito(i)), '[]'::jsonb)
                       FROM peregrinaciones.grupo_miembros m JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = m.id_inscripcion WHERE m.id_grupo_viaje = p_grupo AND i.estado = 'INSCRITA'),
        'listas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', l.id_lista, 'titulo', l.titulo, 'fecha', l.fecha_creado,
                             'presentes', (SELECT count(*) FROM peregrinaciones.lista_marcas k WHERE k.id_lista = l.id_lista AND k.presente),
                             'total', (SELECT count(*) FROM peregrinaciones.lista_marcas k WHERE k.id_lista = l.id_lista),
                             'ausentes', (SELECT COALESCE(jsonb_agg(peregrinaciones.f_nombre_inscrito(i)), '[]'::jsonb) FROM peregrinaciones.lista_marcas k JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = k.id_inscripcion
                                           WHERE k.id_lista = l.id_lista AND NOT k.presente)) ORDER BY l.fecha_creado DESC), '[]'::jsonb)
                     FROM peregrinaciones.listas l WHERE l.id_grupo_viaje = p_grupo),
        'encargos', (SELECT COALESCE(jsonb_agg(peregrinaciones.f_encargo_json(e, v_coordina, v_maneja) ORDER BY e.estado <> 'PENDIENTE', e.fecha NULLS LAST, e.id_encargo DESC), '[]'::jsonb)
                       FROM peregrinaciones.encargos e WHERE e.id_grupo_viaje = p_grupo AND e.estado <> 'ANULADO'),
        'reuniones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', r.id_reunion, 'titulo', r.titulo, 'fecha', r.fecha, 'hora_inicio', to_char(r.hora_inicio, 'HH24:MI'), 'lugar', r.lugar, 'enlace', r.enlace,
                                                                   'estado_descripcion', s.descripcion, 'estado_tono', s.tono) ORDER BY r.fecha DESC), '[]'::jsonb)
                        FROM peregrinaciones.reuniones r JOIN workflow.wf_estados s ON s.tabla = 'REUNIONES_VIAJE' AND s.estado = r.estado WHERE r.id_grupo_viaje = p_grupo));
    END $$;

    -- ---------------------------------------------------------------- lo que ve el participante
    CREATE FUNCTION peregrinaciones.f_mi_logistica() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'id_inscripcion', i.id_inscripcion,
               'transportes', (SELECT COALESCE(jsonb_agg(peregrinaciones.f_transporte_json(x) ORDER BY x.fecha, x.hora_desde), '[]'::jsonb) FROM peregrinaciones.transporte_pasajeros p
                                 JOIN peregrinaciones.transportes x ON x.id_transporte = p.id_transporte WHERE p.id_inscripcion = i.id_inscripcion AND x.estado = 'ACTIVO'),
               'hospedajes', (SELECT COALESCE(jsonb_agg(peregrinaciones.f_hospedaje_json(h) || jsonb_build_object('habitacion', a.nombre,
                                  'comparte', (SELECT COALESCE(jsonb_agg(peregrinaciones.f_nombre_inscrito(y)), '[]'::jsonb) FROM peregrinaciones.habitacion_huespedes o JOIN peregrinaciones.inscripciones y ON y.id_inscripcion = o.id_inscripcion
                                                WHERE o.id_habitacion = a.id_habitacion AND o.id_inscripcion <> i.id_inscripcion AND y.estado = 'INSCRITA')) ORDER BY h.entrada_fecha), '[]'::jsonb)
                                FROM peregrinaciones.habitacion_huespedes u JOIN peregrinaciones.habitaciones a ON a.id_habitacion = u.id_habitacion JOIN peregrinaciones.hospedajes h ON h.id_hospedaje = a.id_hospedaje
                               WHERE u.id_inscripcion = i.id_inscripcion AND h.estado = 'ACTIVO'),
               'grupo', (SELECT jsonb_build_object('nombre', g.nombre, 'coordinadores', (SELECT COALESCE(jsonb_agg(jsonb_build_object('nombre', u.nombres || ' ' || u.apellidos, 'telefono', u.telefono, 'correo', u.correo)), '[]'::jsonb)
                                                                                          FROM peregrinaciones.grupo_coordinadores c JOIN workflow.wf_usuario u ON u.id_usuario = c.id_usuario WHERE c.id_grupo_viaje = g.id_grupo_viaje))
                           FROM peregrinaciones.grupo_miembros m JOIN peregrinaciones.grupos_viaje g ON g.id_grupo_viaje = m.id_grupo_viaje WHERE m.id_inscripcion = i.id_inscripcion AND g.estado = 'ACTIVO'),
               'coordino', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.id_grupo_viaje, 'nombre', g.nombre,
                                     'pendientes', (SELECT count(*) FROM peregrinaciones.encargos e WHERE e.id_grupo_viaje = g.id_grupo_viaje AND e.estado = 'PENDIENTE')) ORDER BY g.orden), '[]'::jsonb)
                              FROM peregrinaciones.grupo_coordinadores c JOIN peregrinaciones.grupos_viaje g ON g.id_grupo_viaje = c.id_grupo_viaje
                             WHERE c.id_usuario = workflow.f_ctx_usuario() AND g.id_viaje = v.id_viaje AND g.estado = 'ACTIVO')) ORDER BY v.fecha_salida DESC), '[]'::jsonb)
        FROM peregrinaciones.inscripciones i JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje
       WHERE peregrinaciones.f_habilitado() AND v.id_parroquia = workflow.f_ctx_parroquia() AND i.id_usuario = workflow.f_ctx_usuario() AND i.estado = 'INSCRITA'
         AND peregrinaciones.f_suspension(v.id_viaje) IS DISTINCT FROM 'DEFINITIVA'
    $$;

    -- Para usar sin conexión: lo que la persona ya puede ver. La lista de emergencia, sólo de la gente a su cargo.
    CREATE FUNCTION peregrinaciones.f_sin_conexion() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_salida jsonb := '[]'::jsonb;
      v record;
      v_usr integer := workflow.f_ctx_usuario();
      v_ins peregrinaciones.inscripciones%ROWTYPE;
      v_rol varchar;
      v_mis integer[];
      v_grupos integer[];
    BEGIN
      FOR v IN SELECT w.* FROM peregrinaciones.viajes w
                WHERE w.id_parroquia = workflow.f_ctx_parroquia() AND w.estado IN ('ABIERTA', 'CERRADA') AND w.fecha_regreso >= current_date
                  AND peregrinaciones.f_suspension(w.id_viaje) IS DISTINCT FROM 'DEFINITIVA' LOOP
        SELECT * INTO v_ins FROM peregrinaciones.inscripciones WHERE id_viaje = v.id_viaje AND id_usuario = v_usr AND estado = 'INSCRITA';
        v_rol := peregrinaciones.f_rol_en(v.id_viaje);
        SELECT array_agg(e.id_delegacion) INTO v_mis FROM peregrinaciones.equipo e WHERE e.id_viaje = v.id_viaje AND e.id_usuario = v_usr AND e.estado = 'ACTIVO' AND e.funcion = 'COORDINADOR';
        SELECT array_agg(c.id_grupo_viaje) INTO v_grupos FROM peregrinaciones.grupo_coordinadores c JOIN peregrinaciones.grupos_viaje g ON g.id_grupo_viaje = c.id_grupo_viaje
         WHERE c.id_usuario = v_usr AND g.id_viaje = v.id_viaje AND g.estado = 'ACTIVO';
        CONTINUE WHEN v_ins.id_inscripcion IS NULL AND v_grupos IS NULL AND (v_rol IS NULL OR v_rol NOT IN ('GESTION', 'ORGANIZADOR', 'COORDINADOR'));
        v_salida := v_salida || jsonb_build_object(
          'id_viaje', v.id_viaje, 'titulo', v.titulo, 'fecha_salida', v.fecha_salida, 'fecha_regreso', v.fecha_regreso,
          'destinos', peregrinaciones.f_destinos(v.id_viaje), 'itinerario', peregrinaciones.f_itinerario(v.id_viaje),
          'contactos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('nombre', u.nombres || ' ' || u.apellidos, 'telefono', u.telefono, 'funcion', e.funcion)), '[]'::jsonb)
                          FROM peregrinaciones.equipo e JOIN workflow.wf_usuario u ON u.id_usuario = e.id_usuario
                         WHERE e.id_viaje = v.id_viaje AND e.estado = 'ACTIVO' AND (e.funcion = 'ORGANIZADOR' OR e.id_delegacion = v_ins.id_delegacion)),
          'mi_ficha', CASE WHEN v_ins.id_inscripcion IS NOT NULL THEN (SELECT peregrinaciones.f_ficha_legible(x -> 'datos') FROM peregrinaciones.f_ficha_de(v_ins.id_inscripcion) x) END,
          'mi_transporte', CASE WHEN v_ins.id_inscripcion IS NOT NULL THEN (SELECT COALESCE(jsonb_agg(peregrinaciones.f_transporte_json(x) ORDER BY x.fecha, x.hora_desde), '[]'::jsonb) FROM peregrinaciones.transporte_pasajeros p
                              JOIN peregrinaciones.transportes x ON x.id_transporte = p.id_transporte WHERE p.id_inscripcion = v_ins.id_inscripcion AND x.estado = 'ACTIVO') END,
          'mi_hospedaje', CASE WHEN v_ins.id_inscripcion IS NOT NULL THEN (SELECT COALESCE(jsonb_agg(peregrinaciones.f_hospedaje_json(h) || jsonb_build_object('habitacion', a.nombre) ORDER BY h.entrada_fecha), '[]'::jsonb)
                              FROM peregrinaciones.habitacion_huespedes u JOIN peregrinaciones.habitaciones a ON a.id_habitacion = u.id_habitacion JOIN peregrinaciones.hospedajes h ON h.id_hospedaje = a.id_hospedaje
                             WHERE u.id_inscripcion = v_ins.id_inscripcion AND h.estado = 'ACTIVO') END,
          'emergencia', (SELECT COALESCE(jsonb_agg(peregrinaciones.f_emergencia(i) ORDER BY peregrinaciones.f_nombre_inscrito(i)), '[]'::jsonb)
                           FROM peregrinaciones.inscripciones i
                          WHERE i.id_viaje = v.id_viaje AND i.estado = 'INSCRITA'
                            AND (v_rol IN ('GESTION', 'ORGANIZADOR') OR i.id_delegacion = ANY (v_mis)
                                 OR EXISTS (SELECT 1 FROM peregrinaciones.grupo_miembros m WHERE m.id_inscripcion = i.id_inscripcion AND m.id_grupo_viaje = ANY (v_grupos)))));
      END LOOP;
      RETURN v_salida;
    END $$;

    -- ---------------------------------------------------------------- reportes
    CREATE FUNCTION peregrinaciones.f_reporte(p_viaje integer, p_tipo text) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v peregrinaciones.viajes%ROWTYPE;
      v_rol varchar := peregrinaciones.f_rol_en(p_viaje);
      v_mis integer[];
      v_todas boolean;
      v_cuida boolean;
      v_base jsonb;
    BEGIN
      IF v_rol IS NULL OR peregrinaciones.f_suspension(p_viaje) = 'DEFINITIVA' THEN RETURN NULL; END IF;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = p_viaje;
      SELECT array_agg(e.id_delegacion) INTO v_mis FROM peregrinaciones.equipo e WHERE e.id_viaje = p_viaje AND e.id_usuario = workflow.f_ctx_usuario() AND e.estado = 'ACTIVO' AND e.funcion = 'COORDINADOR';
      v_todas := v_rol IN ('GESTION', 'ORGANIZADOR', 'CONSULTA');
      v_cuida := v_rol IN ('GESTION', 'ORGANIZADOR');
      v_base := jsonb_build_object('viaje', v.titulo, 'organiza', (SELECT pa.nombre FROM parroquia.parroquias pa WHERE pa.id_parroquia = v.id_parroquia), 'moneda', peregrinaciones.f_moneda(v.id_moneda),
                                   'fecha_salida', v.fecha_salida, 'fecha_regreso', v.fecha_regreso);
      IF p_tipo = 'participantes' THEN
        IF v_rol = 'AGENCIA' THEN RETURN NULL; END IF;
        RETURN v_base || jsonb_build_object('filas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('nombre', peregrinaciones.f_nombre_inscrito(i), 'codigo', i.codigo, 'delegacion', d.nombre, 'opcion', o.nombre) || peregrinaciones.f_cuenta_inscrito(i.id_inscripcion)
                                                       ORDER BY peregrinaciones.f_nombre_inscrito(i)), '[]'::jsonb)
                                                       FROM peregrinaciones.inscripciones i JOIN peregrinaciones.opciones o ON o.id_opcion = i.id_opcion LEFT JOIN peregrinaciones.delegaciones d ON d.id_delegacion = i.id_delegacion
                                                      WHERE i.id_viaje = p_viaje AND i.estado = 'INSCRITA' AND (v_todas OR i.id_delegacion = ANY (v_mis))));
      ELSIF p_tipo = 'documentos' THEN
        IF NOT (v_cuida OR v_mis IS NOT NULL) THEN RETURN NULL; END IF;
        RETURN v_base || jsonb_build_object('filas', (SELECT COALESCE(jsonb_agg(z.j ORDER BY z.j ->> 'nombre', z.j ->> 'documento'), '[]'::jsonb) FROM (
                 SELECT jsonb_build_object('nombre', peregrinaciones.f_nombre_inscrito(i), 'delegacion', d.nombre, 'documento', r.nombre, 'fecha_limite', r.fecha_limite) || peregrinaciones.f_documento(r.id_requisito, i.id_inscripcion) AS j
                   FROM peregrinaciones.inscripciones i JOIN peregrinaciones.requisitos r ON r.id_viaje = i.id_viaje LEFT JOIN peregrinaciones.delegaciones d ON d.id_delegacion = i.id_delegacion
                  WHERE i.id_viaje = p_viaje AND i.estado = 'INSCRITA' AND r.estado = 'ACTIVO' AND peregrinaciones.f_aplica(r.id_requisito, i.id_inscripcion) AND (v_cuida OR i.id_delegacion = ANY (v_mis))
                    AND peregrinaciones.f_documento(r.id_requisito, i.id_inscripcion) ->> 'estado' <> 'APROBADO') z));
      ELSIF p_tipo = 'emergencia' THEN
        IF NOT (v_cuida OR v_mis IS NOT NULL) THEN RETURN NULL; END IF;
        RETURN v_base || jsonb_build_object('filas', (SELECT COALESCE(jsonb_agg(peregrinaciones.f_emergencia(i) ORDER BY peregrinaciones.f_nombre_inscrito(i)), '[]'::jsonb)
                                                       FROM peregrinaciones.inscripciones i WHERE i.id_viaje = p_viaje AND i.estado = 'INSCRITA' AND (v_cuida OR i.id_delegacion = ANY (v_mis))));
      ELSIF p_tipo = 'habitaciones' THEN
        RETURN v_base || jsonb_build_object('secciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('titulo', h.nombre || ' · ' || to_char(h.entrada_fecha, 'DD/MM/YYYY') || ' al ' || to_char(h.salida_fecha, 'DD/MM/YYYY'),
                 'filas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('habitacion', a.nombre, 'tipo', ${nombreClas('a.tipo')}, 'capacidad', a.capacidad, 'huesped', (SELECT peregrinaciones.f_nombre_inscrito(i) FROM peregrinaciones.inscripciones i WHERE i.id_inscripcion = u.id_inscripcion))
                                                     ORDER BY a.orden), '[]'::jsonb)
                             FROM peregrinaciones.habitaciones a LEFT JOIN peregrinaciones.habitacion_huespedes u ON u.id_habitacion = a.id_habitacion WHERE a.id_hospedaje = h.id_hospedaje)) ORDER BY h.entrada_fecha), '[]'::jsonb)
                 FROM peregrinaciones.hospedajes h WHERE h.id_viaje = p_viaje AND h.estado = 'ACTIVO'));
      ELSIF p_tipo = 'vehiculos' THEN
        RETURN v_base || jsonb_build_object('secciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('titulo', x.nombre || ' · ' || x.origen || ' a ' || x.destino || ' · ' || to_char(x.fecha, 'DD/MM/YYYY') || ', de ' || to_char(x.hora_desde, 'HH24:MI') || ' a ' || to_char(x.hora_hasta, 'HH24:MI'),
                 'filas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('nombre', peregrinaciones.f_nombre_inscrito(i), 'delegacion', d.nombre) ORDER BY peregrinaciones.f_nombre_inscrito(i)), '[]'::jsonb)
                             FROM peregrinaciones.transporte_pasajeros p JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = p.id_inscripcion LEFT JOIN peregrinaciones.delegaciones d ON d.id_delegacion = i.id_delegacion
                            WHERE p.id_transporte = x.id_transporte AND i.estado = 'INSCRITA')) ORDER BY x.fecha, x.hora_desde), '[]'::jsonb)
                 FROM peregrinaciones.transportes x WHERE x.id_viaje = p_viaje AND x.estado = 'ACTIVO'));
      ELSIF p_tipo = 'finanzas' THEN
        IF NOT v_todas THEN RETURN NULL; END IF;
        RETURN v_base || jsonb_build_object(
          'cuentas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('cuenta', c.nombre, 'tipo', c.tipo, 'moneda', peregrinaciones.f_moneda(c.id_moneda), 'saldo', peregrinaciones.f_saldo_cuenta(c.id_cuenta)) ORDER BY c.nombre), '[]'::jsonb)
                        FROM peregrinaciones.cuentas c WHERE c.id_viaje = p_viaje),
          'movimientos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('categoria', z.categoria, 'tipo', z.tipo, 'moneda', peregrinaciones.f_moneda(z.id_moneda), 'monto', z.monto) ORDER BY z.tipo DESC, z.monto DESC), '[]'::jsonb)
                            FROM (SELECT m.tipo, c.id_moneda, sum(m.monto) AS monto,
                                         COALESCE(k.nombre, CASE m.origen WHEN 'PAGO' THEN 'Pagos de participantes' WHEN 'REEMBOLSO' THEN 'Reembolsos' WHEN 'APORTE' THEN 'Ayudas y becas' WHEN 'DEVOLUCION' THEN 'Devoluciones a donantes' WHEN 'ACTIVIDAD' THEN 'Actividades' ELSE 'Sin categoría' END) AS categoria
                                    FROM peregrinaciones.movimientos m JOIN peregrinaciones.cuentas c ON c.id_cuenta = m.id_cuenta LEFT JOIN parametricas.par_clasificador k ON k.id_clasificador = m.id_categoria
                                   WHERE m.id_viaje = p_viaje AND m.estado = 'REGISTRADO' AND m.tipo <> 'TRASPASO' GROUP BY m.tipo, c.id_moneda, 4) z));
      END IF;
      RETURN NULL;
    END $$;
  `);

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- transporte
    CREATE PROCEDURE peregrinaciones.p_gestion_transporte(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      x peregrinaciones.transportes%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      v_sig varchar;
      v_fecha date;
      v_cap integer;
      v_id integer;
    BEGIN
      SELECT y.* INTO x FROM peregrinaciones.transportes y JOIN peregrinaciones.viajes w ON w.id_viaje = y.id_viaje
       WHERE y.id_transporte = NULLIF(j ->> 'id', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF y;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = COALESCE(x.id_viaje, NULLIF(j ->> 'id_viaje', '')::integer) AND id_parroquia = workflow.f_ctx_parroquia();
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(x.estado, 'INICIAL'), v_tr, 'TRANSPORTES_VIAJE');
      IF v.id_viaje IS NULL OR v_sig IS NULL OR (x.id_transporte IS NULL) <> (v_tr = 'CREAR_TRANSPORTE') OR NOT peregrinaciones.f_maneja_logistica(v.id_viaje) THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_solo_consulta(v.id_viaje) THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;

      IF v_tr IN ('CREAR_TRANSPORTE', 'EDITAR_TRANSPORTE') THEN
        IF NOT ${enClas('TIPO_TRANSPORTE_VIAJE', "NULLIF(j ->> 'tipo', '')::integer", 'v.id_parroquia')} THEN notificacion := 'Elija el tipo de transporte'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'nombre', ''))) NOT BETWEEN 2 AND 120 THEN notificacion := 'Indique el vehículo (por ejemplo, Bus 1)'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'origen', ''))) NOT BETWEEN 2 AND 160 OR length(btrim(COALESCE(j ->> 'destino', ''))) NOT BETWEEN 2 AND 160 THEN notificacion := 'Indique de dónde sale y a dónde va'; RETURN; END IF;
        IF length(COALESCE(j ->> 'empresa', '')) > 160 OR length(COALESCE(j ->> 'contacto', '')) > 160 THEN notificacion := 'La empresa y el contacto pueden tener hasta 160 caracteres'; RETURN; END IF;
        IF length(COALESCE(j ->> 'punto_encuentro', '')) > 200 THEN notificacion := 'El punto de encuentro puede tener hasta 200 caracteres'; RETURN; END IF;
        IF length(COALESCE(j ->> 'notas', '')) > 1000 THEN notificacion := 'Las notas pueden tener hasta 1.000 caracteres'; RETURN; END IF;
        IF NULLIF(btrim(j ->> 'telefono'), '') IS NOT NULL AND NOT COALESCE(parametricas.f_telefono_valido(btrim(j ->> 'telefono')), false) THEN notificacion := 'El teléfono debe tener 8 dígitos y no iniciar en 0'; RETURN; END IF;
        IF NOT ${fechaValida("j ->> 'fecha'")} THEN notificacion := 'Indique la fecha'; RETURN; END IF;
        BEGIN v_fecha := (j ->> 'fecha')::date; EXCEPTION WHEN OTHERS THEN notificacion := 'Revise la fecha'; RETURN; END;
        IF v_fecha NOT BETWEEN v.fecha_salida AND v.fecha_regreso THEN notificacion := format('La fecha va de la salida (%s) al regreso (%s) del viaje', to_char(v.fecha_salida, 'DD/MM/YYYY'), to_char(v.fecha_regreso, 'DD/MM/YYYY')); RETURN; END IF;
        IF NOT ${horaValida("j ->> 'hora_desde'")} OR NOT ${horaValida("j ->> 'hora_hasta'")} THEN notificacion := 'Indique de qué hora a qué hora espera a los participantes'; RETURN; END IF;
        IF (j ->> 'hora_hasta')::time < (j ->> 'hora_desde')::time THEN notificacion := 'La hora final de espera no puede ser antes de la inicial'; RETURN; END IF;
        IF NULLIF(j ->> 'capacidad', '') IS NOT NULL THEN
          IF (j ->> 'capacidad') !~ '^[0-9]{1,4}$' OR (j ->> 'capacidad')::integer NOT BETWEEN 1 AND 1000 THEN notificacion := 'La capacidad va de 1 a 1.000 personas'; RETURN; END IF;
          v_cap := (j ->> 'capacidad')::integer;
          IF x.id_transporte IS NOT NULL AND v_cap < (SELECT count(*) FROM peregrinaciones.transporte_pasajeros WHERE id_transporte = x.id_transporte) THEN notificacion := 'Ya hay más pasajeros que esa capacidad'; RETURN; END IF;
        END IF;
        IF x.id_transporte IS NULL THEN
          INSERT INTO peregrinaciones.transportes (id_viaje, tipo, nombre, empresa, origen, destino, punto_encuentro, fecha, hora_desde, hora_hasta, capacidad, contacto, telefono, notas, estado, transaccion, id_creado_por)
          VALUES (v.id_viaje, (j ->> 'tipo')::integer, btrim(j ->> 'nombre'), NULLIF(btrim(j ->> 'empresa'), ''), btrim(j ->> 'origen'), btrim(j ->> 'destino'), NULLIF(btrim(j ->> 'punto_encuentro'), ''), v_fecha,
                  (j ->> 'hora_desde')::time, (j ->> 'hora_hasta')::time, v_cap, NULLIF(btrim(j ->> 'contacto'), ''), NULLIF(btrim(j ->> 'telefono'), ''), NULLIF(btrim(j ->> 'notas'), ''), v_sig, v_tr, workflow.f_ctx_usuario())
          RETURNING id_transporte INTO v_id;
        ELSE
          v_id := x.id_transporte;
          UPDATE peregrinaciones.transportes SET tipo = (j ->> 'tipo')::integer, nombre = btrim(j ->> 'nombre'), empresa = NULLIF(btrim(j ->> 'empresa'), ''), origen = btrim(j ->> 'origen'), destino = btrim(j ->> 'destino'),
                 punto_encuentro = NULLIF(btrim(j ->> 'punto_encuentro'), ''), fecha = v_fecha, hora_desde = (j ->> 'hora_desde')::time, hora_hasta = (j ->> 'hora_hasta')::time, capacidad = v_cap,
                 contacto = NULLIF(btrim(j ->> 'contacto'), ''), telefono = NULLIF(btrim(j ->> 'telefono'), ''), notas = NULLIF(btrim(j ->> 'notas'), ''), transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
           WHERE id_transporte = v_id;
        END IF;
        datoadicional := v_id; correcto := true; codigoresultado := 200; notificacion := 'Vehículo guardado'; RETURN;
      END IF;

      IF v_tr = 'ASIGNAR_PASAJEROS' THEN
        IF jsonb_typeof(COALESCE(j -> 'pasajeros', '[]'::jsonb)) <> 'array' THEN notificacion := 'Elija a los pasajeros'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(j -> 'pasajeros', '[]'::jsonb)) y
                    WHERE NOT EXISTS (SELECT 1 FROM peregrinaciones.inscripciones i WHERE i.id_inscripcion = y::integer AND i.id_viaje = v.id_viaje AND i.estado = 'INSCRITA')) THEN
          notificacion := 'Elija participantes inscritos en el viaje'; RETURN;
        END IF;
        IF x.capacidad IS NOT NULL AND (SELECT count(DISTINCT y) FROM jsonb_array_elements_text(COALESCE(j -> 'pasajeros', '[]'::jsonb)) y) > x.capacidad THEN
          notificacion := format('En este vehículo entran %s personas', x.capacidad); RETURN;
        END IF;
        DELETE FROM peregrinaciones.transporte_pasajeros WHERE id_transporte = x.id_transporte;
        INSERT INTO peregrinaciones.transporte_pasajeros (id_transporte, id_inscripcion) SELECT DISTINCT x.id_transporte, y::integer FROM jsonb_array_elements_text(COALESCE(j -> 'pasajeros', '[]'::jsonb)) y;
        datoadicional := x.id_transporte; correcto := true; codigoresultado := 200; notificacion := 'Pasajeros guardados'; RETURN;
      END IF;

      IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
      UPDATE peregrinaciones.transportes SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_transporte = x.id_transporte;
      datoadicional := x.id_transporte; correcto := true; codigoresultado := 200; notificacion := 'Vehículo anulado';
    END $procedure$;

    -- ---------------------------------------------------------------- hospedaje
    CREATE PROCEDURE peregrinaciones.p_gestion_hospedaje(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      h peregrinaciones.hospedajes%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      v_sig varchar;
      v_entrada date;
      v_salida date;
      v_destino integer := NULLIF(j ->> 'id_destino', '')::integer;
      v_persona integer := NULLIF(j ->> 'id_persona_anfitrion', '')::integer;
      v_anfitrion text := NULLIF(btrim(j ->> 'anfitrion'), '');
      v_version integer;
      v_cif bytea;
      v_costo numeric;
      v_acogida boolean;
      v_id integer;
      v_lista jsonb;
      v_ids integer[];
      v_hab integer;
      y jsonb;
      k integer := 0;
    BEGIN
      SELECT z.* INTO h FROM peregrinaciones.hospedajes z JOIN peregrinaciones.viajes w ON w.id_viaje = z.id_viaje
       WHERE z.id_hospedaje = NULLIF(j ->> 'id', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF z;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = COALESCE(h.id_viaje, NULLIF(j ->> 'id_viaje', '')::integer) AND id_parroquia = workflow.f_ctx_parroquia();
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(h.estado, 'INICIAL'), v_tr, 'HOSPEDAJES_VIAJE');
      IF v.id_viaje IS NULL OR v_sig IS NULL OR (h.id_hospedaje IS NULL) <> (v_tr = 'CREAR_HOSPEDAJE') OR NOT peregrinaciones.f_maneja_logistica(v.id_viaje) THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_solo_consulta(v.id_viaje) THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;

      IF v_tr IN ('CREAR_HOSPEDAJE', 'EDITAR_HOSPEDAJE') THEN
        SELECT COALESCE((t.atributos ->> 'acogida')::boolean, false) INTO v_acogida FROM parametricas.par_clasificador t WHERE t.id_clasificador = NULLIF(j ->> 'tipo', '')::integer;
        IF NOT ${enClas('TIPO_HOSPEDAJE_VIAJE', "NULLIF(j ->> 'tipo', '')::integer", 'v.id_parroquia')} THEN notificacion := 'Elija el tipo de hospedaje'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'nombre', ''))) NOT BETWEEN 2 AND 160 THEN notificacion := 'Indique el nombre del hospedaje o de la casa'; RETURN; END IF;
        IF length(COALESCE(j ->> 'direccion', '')) > 300 THEN notificacion := 'La dirección puede tener hasta 300 caracteres'; RETURN; END IF;
        IF v_destino IS NOT NULL AND NOT EXISTS (SELECT 1 FROM peregrinaciones.destinos WHERE id_destino = v_destino AND id_viaje = v.id_viaje) THEN notificacion := 'Elija un destino del viaje'; RETURN; END IF;
        IF v_persona IS NOT NULL AND NOT EXISTS (SELECT 1 FROM comun.personas WHERE id_persona = v_persona AND estado = 'ACTIVA' AND id_parroquia IN (SELECT parroquia.f_parroquias_hermanas())) THEN
          notificacion := 'Elija a la persona del registro'; RETURN;
        END IF;
        IF v_persona IS NOT NULL THEN v_anfitrion := NULL; END IF;
        IF length(COALESCE(v_anfitrion, '')) > 160 THEN notificacion := 'El nombre de quien acoge puede tener hasta 160 caracteres'; RETURN; END IF;
        IF v_acogida AND v_persona IS NULL AND v_anfitrion IS NULL THEN notificacion := 'Indique quién acoge a los peregrinos'; RETURN; END IF;
        IF NULLIF(btrim(j ->> 'telefono'), '') IS NOT NULL AND NOT COALESCE(parametricas.f_telefono_valido(btrim(j ->> 'telefono')), false) THEN notificacion := 'El teléfono debe tener 8 dígitos y no iniciar en 0'; RETURN; END IF;
        IF length(COALESCE(j ->> 'pertenece', '')) > 160 THEN notificacion := 'El movimiento o carisma puede tener hasta 160 caracteres'; RETURN; END IF;
        IF NULLIF(j ->> 'costo', '') IS NOT NULL THEN
          IF (j ->> 'costo') !~ '^[0-9]{1,9}([.][0-9]{1,2})?$' THEN notificacion := 'Revise el costo'; RETURN; END IF;
          v_costo := (j ->> 'costo')::numeric;
        END IF;
        IF length(COALESCE(j ->> 'costo_detalle', '')) > 200 THEN notificacion := 'El detalle del costo puede tener hasta 200 caracteres'; RETURN; END IF;
        IF length(COALESCE(j ->> 'notas', '')) > 1000 THEN notificacion := 'Las notas pueden tener hasta 1.000 caracteres'; RETURN; END IF;
        IF NOT ${fechaValida("j ->> 'entrada_fecha'")} OR NOT ${fechaValida("j ->> 'salida_fecha'")} THEN notificacion := 'Indique las fechas de entrada y de salida'; RETURN; END IF;
        BEGIN v_entrada := (j ->> 'entrada_fecha')::date; v_salida := (j ->> 'salida_fecha')::date; EXCEPTION WHEN OTHERS THEN notificacion := 'Revise las fechas'; RETURN; END;
        IF v_entrada < v.fecha_salida OR v_salida > v.fecha_regreso OR v_salida < v_entrada THEN
          notificacion := format('Las fechas van de la salida (%s) al regreso (%s) del viaje, y la salida del hospedaje no puede ser antes de la entrada', to_char(v.fecha_salida, 'DD/MM/YYYY'), to_char(v.fecha_regreso, 'DD/MM/YYYY')); RETURN;
        END IF;
        IF NOT ${horaValida("j ->> 'entrada_desde'")} OR NOT ${horaValida("j ->> 'entrada_hasta'")} THEN notificacion := 'Indique de qué hora a qué hora esperan a los participantes'; RETURN; END IF;
        IF (j ->> 'entrada_hasta')::time < (j ->> 'entrada_desde')::time THEN notificacion := 'La hora final de espera no puede ser antes de la inicial'; RETURN; END IF;
        IF NULLIF(j ->> 'salida_hora', '') IS NOT NULL AND NOT ${horaValida("j ->> 'salida_hora'")} THEN notificacion := 'Revise la hora de salida'; RETURN; END IF;
        IF v_anfitrion IS NOT NULL THEN
          v_version := parroquia.f_version_escritura(v.id_parroquia);
          v_cif := extensiones.pgp_sym_encrypt(v_anfitrion, parroquia.f_clave_interna(v.id_parroquia, v_version), '${PGP}');
        END IF;
        IF h.id_hospedaje IS NULL THEN
          INSERT INTO peregrinaciones.hospedajes (id_viaje, id_destino, tipo, nombre, direccion, id_persona_anfitrion, version_clave, anfitrion_cif, telefono, pertenece, costo, costo_detalle, entrada_fecha, entrada_desde, entrada_hasta,
                                                  salida_fecha, salida_hora, notas, estado, transaccion, id_creado_por)
          VALUES (v.id_viaje, v_destino, (j ->> 'tipo')::integer, btrim(j ->> 'nombre'), NULLIF(btrim(j ->> 'direccion'), ''), v_persona, v_version, v_cif, NULLIF(btrim(j ->> 'telefono'), ''), NULLIF(btrim(j ->> 'pertenece'), ''),
                  v_costo, NULLIF(btrim(j ->> 'costo_detalle'), ''), v_entrada, (j ->> 'entrada_desde')::time, (j ->> 'entrada_hasta')::time, v_salida, NULLIF(j ->> 'salida_hora', '')::time, NULLIF(btrim(j ->> 'notas'), ''), v_sig, v_tr, workflow.f_ctx_usuario())
          RETURNING id_hospedaje INTO v_id;
        ELSE
          v_id := h.id_hospedaje;
          UPDATE peregrinaciones.hospedajes SET id_destino = v_destino, tipo = (j ->> 'tipo')::integer, nombre = btrim(j ->> 'nombre'), direccion = NULLIF(btrim(j ->> 'direccion'), ''), id_persona_anfitrion = v_persona,
                 version_clave = v_version, anfitrion_cif = v_cif, telefono = NULLIF(btrim(j ->> 'telefono'), ''), pertenece = NULLIF(btrim(j ->> 'pertenece'), ''), costo = v_costo, costo_detalle = NULLIF(btrim(j ->> 'costo_detalle'), ''),
                 entrada_fecha = v_entrada, entrada_desde = (j ->> 'entrada_desde')::time, entrada_hasta = (j ->> 'entrada_hasta')::time, salida_fecha = v_salida, salida_hora = NULLIF(j ->> 'salida_hora', '')::time,
                 notas = NULLIF(btrim(j ->> 'notas'), ''), transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
           WHERE id_hospedaje = v_id;
        END IF;
        datoadicional := v_id; correcto := true; codigoresultado := 200; notificacion := 'Hospedaje guardado'; RETURN;
      END IF;

      -- Habitaciones y quiénes duermen en cada una: en una misma habitación pueden ir varios.
      IF v_tr = 'ASIGNAR_HABITACIONES' THEN
        v_lista := COALESCE(j -> 'habitaciones', '[]'::jsonb);
        IF jsonb_typeof(v_lista) <> 'array' OR jsonb_array_length(v_lista) > 300 THEN notificacion := 'Puede registrar hasta 300 habitaciones'; RETURN; END IF;
        FOR y IN SELECT * FROM jsonb_array_elements(v_lista) LOOP
          k := k + 1;
          IF length(btrim(COALESCE(y ->> 'nombre', ''))) NOT BETWEEN 1 AND 80 THEN notificacion := format('Habitación %s: indique su nombre o número', k); RETURN; END IF;
          IF COALESCE(y ->> 'capacidad', '') !~ '^[0-9]{1,3}$' OR (y ->> 'capacidad')::integer NOT BETWEEN 1 AND 100 THEN notificacion := format('Habitación %s: la capacidad va de 1 a 100', k); RETURN; END IF;
          IF NULLIF(y ->> 'tipo', '') IS NOT NULL AND NOT ${enClas('TIPO_HABITACION_VIAJE', "(y ->> 'tipo')::integer", 'v.id_parroquia')} THEN notificacion := format('Habitación %s: elija el tipo', k); RETURN; END IF;
          IF jsonb_array_length(COALESCE(y -> 'huespedes', '[]'::jsonb)) > (y ->> 'capacidad')::integer THEN notificacion := format('Habitación %s: hay más personas que su capacidad', k); RETURN; END IF;
          IF NULLIF(y ->> 'id', '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM peregrinaciones.habitaciones WHERE id_habitacion = (y ->> 'id')::integer AND id_hospedaje = h.id_hospedaje) THEN ${DENEGADO} END IF;
          IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(y -> 'huespedes', '[]'::jsonb)) z
                      WHERE NOT EXISTS (SELECT 1 FROM peregrinaciones.inscripciones i WHERE i.id_inscripcion = z::integer AND i.id_viaje = v.id_viaje AND i.estado = 'INSCRITA')) THEN
            notificacion := format('Habitación %s: elija participantes inscritos en el viaje', k); RETURN;
          END IF;
        END LOOP;
        IF (SELECT count(*) FROM jsonb_array_elements(v_lista) a CROSS JOIN LATERAL jsonb_array_elements_text(COALESCE(a -> 'huespedes', '[]'::jsonb)) b)
           <> (SELECT count(DISTINCT b) FROM jsonb_array_elements(v_lista) a CROSS JOIN LATERAL jsonb_array_elements_text(COALESCE(a -> 'huespedes', '[]'::jsonb)) b) THEN
          notificacion := 'Una persona está en dos habitaciones de este hospedaje'; RETURN;
        END IF;
        SELECT array_agg((z ->> 'id')::integer) INTO v_ids FROM jsonb_array_elements(v_lista) z WHERE NULLIF(z ->> 'id', '') IS NOT NULL;
        DELETE FROM peregrinaciones.habitacion_huespedes u USING peregrinaciones.habitaciones a WHERE u.id_habitacion = a.id_habitacion AND a.id_hospedaje = h.id_hospedaje;
        DELETE FROM peregrinaciones.habitaciones WHERE id_hospedaje = h.id_hospedaje AND NOT (id_habitacion = ANY (COALESCE(v_ids, '{}')));
        k := 0;
        FOR y IN SELECT * FROM jsonb_array_elements(v_lista) LOOP
          k := k + 1;
          IF NULLIF(y ->> 'id', '') IS NULL THEN
            INSERT INTO peregrinaciones.habitaciones (id_hospedaje, orden, nombre, tipo, capacidad) VALUES (h.id_hospedaje, k, btrim(y ->> 'nombre'), NULLIF(y ->> 'tipo', '')::integer, (y ->> 'capacidad')::integer)
            RETURNING id_habitacion INTO v_hab;
          ELSE
            v_hab := (y ->> 'id')::integer;
            UPDATE peregrinaciones.habitaciones SET orden = k, nombre = btrim(y ->> 'nombre'), tipo = NULLIF(y ->> 'tipo', '')::integer, capacidad = (y ->> 'capacidad')::integer WHERE id_habitacion = v_hab;
          END IF;
          INSERT INTO peregrinaciones.habitacion_huespedes (id_habitacion, id_inscripcion) SELECT v_hab, z::integer FROM jsonb_array_elements_text(COALESCE(y -> 'huespedes', '[]'::jsonb)) z;
        END LOOP;
        datoadicional := h.id_hospedaje; correcto := true; codigoresultado := 200; notificacion := 'Habitaciones guardadas'; RETURN;
      END IF;

      IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
      UPDATE peregrinaciones.hospedajes SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_hospedaje = h.id_hospedaje;
      datoadicional := h.id_hospedaje; correcto := true; codigoresultado := 200; notificacion := 'Hospedaje anulado';
    END $procedure$;

    -- ---------------------------------------------------------------- grupos de viaje
    CREATE PROCEDURE peregrinaciones.p_gestion_grupo_viaje(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      g peregrinaciones.grupos_viaje%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      v_sig varchar;
      v_id integer;
      v_miembros jsonb := COALESCE(j -> 'miembros', '[]'::jsonb);
      v_coord jsonb := COALESCE(j -> 'coordinadores', '[]'::jsonb);
    BEGIN
      SELECT z.* INTO g FROM peregrinaciones.grupos_viaje z JOIN peregrinaciones.viajes w ON w.id_viaje = z.id_viaje
       WHERE z.id_grupo_viaje = NULLIF(j ->> 'id', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF z;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = COALESCE(g.id_viaje, NULLIF(j ->> 'id_viaje', '')::integer) AND id_parroquia = workflow.f_ctx_parroquia();
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(g.estado, 'INICIAL'), v_tr, 'GRUPOS_DE_VIAJE');
      IF v.id_viaje IS NULL OR v_sig IS NULL OR (g.id_grupo_viaje IS NULL) <> (v_tr = 'CREAR_GRUPO_VIAJE') OR NOT peregrinaciones.f_maneja(v.id_viaje) THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_solo_consulta(v.id_viaje) THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;

      IF v_tr = 'ANULAR_GRUPO_VIAJE' THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM peregrinaciones.encargos WHERE id_grupo_viaje = g.id_grupo_viaje AND estado = 'PENDIENTE') THEN notificacion := 'El grupo tiene encargos por entregar: anúlelos primero'; RETURN; END IF;
        DELETE FROM peregrinaciones.grupo_miembros WHERE id_grupo_viaje = g.id_grupo_viaje;
        DELETE FROM peregrinaciones.grupo_coordinadores WHERE id_grupo_viaje = g.id_grupo_viaje;
        UPDATE peregrinaciones.grupos_viaje SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_grupo_viaje = g.id_grupo_viaje;
        datoadicional := g.id_grupo_viaje; correcto := true; codigoresultado := 200; notificacion := 'Grupo anulado'; RETURN;
      END IF;

      IF length(btrim(COALESCE(j ->> 'nombre', ''))) NOT BETWEEN 2 AND 120 THEN notificacion := 'Indique el nombre del grupo'; RETURN; END IF;
      IF jsonb_typeof(v_miembros) <> 'array' OR jsonb_typeof(v_coord) <> 'array' THEN notificacion := 'Revise los miembros y los coordinadores'; RETURN; END IF;
      IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_miembros) y WHERE NOT EXISTS (SELECT 1 FROM peregrinaciones.inscripciones i WHERE i.id_inscripcion = y::integer AND i.id_viaje = v.id_viaje AND i.estado = 'INSCRITA')) THEN
        notificacion := 'Elija participantes inscritos en el viaje'; RETURN;
      END IF;
      -- Coordina alguien del equipo o un participante con cuenta.
      IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_coord) y
                  WHERE NOT EXISTS (SELECT 1 FROM peregrinaciones.equipo e WHERE e.id_viaje = v.id_viaje AND e.id_usuario = y::integer AND e.estado = 'ACTIVO' AND e.funcion IN ('ORGANIZADOR', 'COORDINADOR'))
                    AND NOT EXISTS (SELECT 1 FROM peregrinaciones.inscripciones i WHERE i.id_viaje = v.id_viaje AND i.id_usuario = y::integer AND i.estado = 'INSCRITA')) THEN
        notificacion := 'El coordinador debe ser del equipo o un participante con cuenta'; RETURN;
      END IF;
      IF g.id_grupo_viaje IS NULL THEN
        INSERT INTO peregrinaciones.grupos_viaje (id_viaje, orden, nombre, estado, transaccion, id_creado_por)
        VALUES (v.id_viaje, COALESCE((SELECT max(orden) FROM peregrinaciones.grupos_viaje WHERE id_viaje = v.id_viaje), 0) + 1, btrim(j ->> 'nombre'), v_sig, v_tr, workflow.f_ctx_usuario())
        RETURNING id_grupo_viaje INTO v_id;
      ELSE
        v_id := g.id_grupo_viaje;
        UPDATE peregrinaciones.grupos_viaje SET nombre = btrim(j ->> 'nombre'), transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_grupo_viaje = v_id;
      END IF;
      -- Quien entra a este grupo sale del que estaba: cada participante está en uno solo.
      DELETE FROM peregrinaciones.grupo_miembros WHERE id_grupo_viaje = v_id OR (id_viaje = v.id_viaje AND id_inscripcion IN (SELECT y::integer FROM jsonb_array_elements_text(v_miembros) y));
      INSERT INTO peregrinaciones.grupo_miembros (id_viaje, id_inscripcion, id_grupo_viaje) SELECT DISTINCT v.id_viaje, y::integer, v_id FROM jsonb_array_elements_text(v_miembros) y;
      DELETE FROM peregrinaciones.grupo_coordinadores WHERE id_grupo_viaje = v_id;
      INSERT INTO peregrinaciones.grupo_coordinadores (id_grupo_viaje, id_usuario) SELECT DISTINCT v_id, y::integer FROM jsonb_array_elements_text(v_coord) y;
      datoadicional := v_id; correcto := true; codigoresultado := 200; notificacion := 'Grupo guardado';
    END $procedure$;

    -- Pasar lista: cada vez que el coordinador lo necesite, sólo durante las fechas del viaje.
    CREATE PROCEDURE peregrinaciones.p_pasar_lista(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      g peregrinaciones.grupos_viaje%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      v_id integer;
    BEGIN
      SELECT z.* INTO g FROM peregrinaciones.grupos_viaje z JOIN peregrinaciones.viajes w ON w.id_viaje = z.id_viaje
       WHERE z.id_grupo_viaje = NULLIF(j ->> 'id_grupo_viaje', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia() AND z.estado = 'ACTIVO';
      IF g.id_grupo_viaje IS NULL OR j ->> 'transaccion' <> 'PASAR_LISTA' OR NOT (peregrinaciones.f_coordina_grupo(g.id_grupo_viaje) OR peregrinaciones.f_maneja(g.id_viaje)) THEN ${DENEGADO} END IF;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = g.id_viaje;
      IF peregrinaciones.f_solo_consulta(v.id_viaje) THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;
      IF current_date NOT BETWEEN v.fecha_salida AND v.fecha_regreso THEN notificacion := 'Se pasa lista durante las fechas del viaje'; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'titulo', ''))) NOT BETWEEN 2 AND 160 THEN notificacion := 'Indique para qué pasa lista (por ejemplo, Salida a Puno)'; RETURN; END IF;
      IF jsonb_typeof(COALESCE(j -> 'marcas', '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(j -> 'marcas', '[]'::jsonb)) = 0 THEN notificacion := 'El grupo no tiene participantes'; RETURN; END IF;
      IF EXISTS (SELECT 1 FROM jsonb_array_elements(j -> 'marcas') y
                  WHERE NOT EXISTS (SELECT 1 FROM peregrinaciones.grupo_miembros m WHERE m.id_inscripcion = NULLIF(y ->> 'id_inscripcion', '')::integer AND m.id_grupo_viaje = g.id_grupo_viaje)) THEN ${DENEGADO} END IF;
      INSERT INTO peregrinaciones.listas (id_grupo_viaje, titulo, id_creado_por) VALUES (g.id_grupo_viaje, btrim(j ->> 'titulo'), workflow.f_ctx_usuario()) RETURNING id_lista INTO v_id;
      INSERT INTO peregrinaciones.lista_marcas (id_lista, id_inscripcion, presente)
      SELECT DISTINCT ON ((y ->> 'id_inscripcion')::integer) v_id, (y ->> 'id_inscripcion')::integer, COALESCE((y ->> 'presente')::boolean, false) FROM jsonb_array_elements(j -> 'marcas') y;
      datoadicional := v_id; correcto := true; codigoresultado := 200;
      notificacion := format('Lista guardada: %s presente(s) de %s', (SELECT count(*) FROM peregrinaciones.lista_marcas WHERE id_lista = v_id AND presente), (SELECT count(*) FROM peregrinaciones.lista_marcas WHERE id_lista = v_id));
    END $procedure$;

    -- ---------------------------------------------------------------- encargos
    CREATE PROCEDURE peregrinaciones.p_gestion_encargo(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      e peregrinaciones.encargos%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      v_sig varchar;
      v_fecha date;
      v_grupos jsonb := COALESCE(j -> 'grupos', '[]'::jsonb);
    BEGIN
      SELECT z.* INTO e FROM peregrinaciones.encargos z JOIN peregrinaciones.viajes w ON w.id_viaje = z.id_viaje
       WHERE z.id_encargo = NULLIF(j ->> 'id', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF z;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = COALESCE(e.id_viaje, NULLIF(j ->> 'id_viaje', '')::integer) AND id_parroquia = workflow.f_ctx_parroquia();
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(e.estado, 'INICIAL'), v_tr, 'ENCARGOS_VIAJE');
      IF v.id_viaje IS NULL OR v_sig IS NULL OR (e.id_encargo IS NULL) <> (v_tr = 'CREAR_ENCARGO') THEN ${DENEGADO} END IF;
      IF v_tr IN ('CONFIRMAR_ENCARGO', 'NO_ENTREGAR_ENCARGO') THEN
        IF NOT (peregrinaciones.f_coordina_grupo(e.id_grupo_viaje) OR peregrinaciones.f_maneja(v.id_viaje)) THEN ${DENEGADO} END IF;
      ELSIF NOT peregrinaciones.f_maneja(v.id_viaje) THEN ${DENEGADO}
      END IF;
      IF peregrinaciones.f_solo_consulta(v.id_viaje) THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;

      IF v_tr = 'CREAR_ENCARGO' THEN
        IF length(btrim(COALESCE(j ->> 'descripcion', ''))) NOT BETWEEN 3 AND 300 THEN notificacion := 'Indique qué se debe entregar'; RETURN; END IF;
        IF length(COALESCE(j ->> 'cantidad', '')) > 60 THEN notificacion := 'La cantidad puede tener hasta 60 caracteres'; RETURN; END IF;
        IF length(COALESCE(j ->> 'lugar', '')) > 200 THEN notificacion := 'El lugar puede tener hasta 200 caracteres'; RETURN; END IF;
        IF jsonb_typeof(v_grupos) <> 'array' OR jsonb_array_length(v_grupos) = 0 THEN notificacion := 'Elija los grupos'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_grupos) y WHERE NOT EXISTS (SELECT 1 FROM peregrinaciones.grupos_viaje g WHERE g.id_grupo_viaje = y::integer AND g.id_viaje = v.id_viaje AND g.estado = 'ACTIVO')) THEN
          notificacion := 'Elija grupos de este viaje'; RETURN;
        END IF;
        IF NULLIF(j ->> 'fecha', '') IS NOT NULL THEN
          IF NOT ${fechaValida("j ->> 'fecha'")} THEN notificacion := 'Revise la fecha'; RETURN; END IF;
          BEGIN v_fecha := (j ->> 'fecha')::date; EXCEPTION WHEN OTHERS THEN notificacion := 'Revise la fecha'; RETURN; END;
          IF v_fecha NOT BETWEEN v.fecha_salida AND v.fecha_regreso THEN notificacion := format('La fecha va de la salida (%s) al regreso (%s) del viaje', to_char(v.fecha_salida, 'DD/MM/YYYY'), to_char(v.fecha_regreso, 'DD/MM/YYYY')); RETURN; END IF;
        END IF;
        INSERT INTO peregrinaciones.encargos (id_viaje, id_grupo_viaje, descripcion, cantidad, fecha, lugar, estado, transaccion, id_creado_por)
        SELECT DISTINCT v.id_viaje, y::integer, btrim(j ->> 'descripcion'), NULLIF(btrim(j ->> 'cantidad'), ''), v_fecha, NULLIF(btrim(j ->> 'lugar'), ''), v_sig, v_tr, workflow.f_ctx_usuario() FROM jsonb_array_elements_text(v_grupos) y;
        datoadicional := v.id_viaje; correcto := true; codigoresultado := 200; notificacion := format('Encargo creado para %s grupo(s)', jsonb_array_length(v_grupos)); RETURN;
      END IF;

      IF v_tr IN ('NO_ENTREGAR_ENCARGO', 'ANULAR_ENCARGO') AND length(btrim(COALESCE(j ->> 'observacion', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
      IF length(COALESCE(j ->> 'observacion', '')) > 300 THEN notificacion := 'La observación puede tener hasta 300 caracteres'; RETURN; END IF;
      UPDATE peregrinaciones.encargos SET estado = v_sig, transaccion = v_tr, observacion = CASE WHEN v_tr = 'REABRIR_ENCARGO' THEN NULL ELSE NULLIF(btrim(j ->> 'observacion'), '') END,
             id_atendido_por = CASE WHEN v_tr IN ('CONFIRMAR_ENCARGO', 'NO_ENTREGAR_ENCARGO') THEN workflow.f_ctx_usuario() END,
             fecha_atendido = CASE WHEN v_tr IN ('CONFIRMAR_ENCARGO', 'NO_ENTREGAR_ENCARGO') THEN now() END, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_encargo = e.id_encargo;
      datoadicional := e.id_encargo; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'CONFIRMAR_ENCARGO' THEN 'Entrega confirmada' WHEN 'NO_ENTREGAR_ENCARGO' THEN 'Se avisa que no se pudo entregar' WHEN 'REABRIR_ENCARGO' THEN 'Encargo reabierto' ELSE 'Encargo anulado' END;
    END $procedure$;
  `);
  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
};

export const down = (pgm) => {
  [...PARCHES].reverse().forEach(([firma, pares]) => pgm.sql(parche(firma, inverso(pares))));
  pgm.sql(String.raw`
    DROP PROCEDURE peregrinaciones.p_gestion_encargo(text, boolean, text, integer, integer), peregrinaciones.p_pasar_lista(text, boolean, text, integer, integer),
      peregrinaciones.p_gestion_grupo_viaje(text, boolean, text, integer, integer), peregrinaciones.p_gestion_hospedaje(text, boolean, text, integer, integer),
      peregrinaciones.p_gestion_transporte(text, boolean, text, integer, integer);
    DROP FUNCTION peregrinaciones.f_reporte(integer, text), peregrinaciones.f_sin_conexion(), peregrinaciones.f_mi_logistica(), peregrinaciones.f_grupo(integer), peregrinaciones.f_logistica(integer),
      peregrinaciones.f_emergencia(peregrinaciones.inscripciones), peregrinaciones.f_encargo_json(peregrinaciones.encargos, boolean, boolean), peregrinaciones.f_hospedaje_json(peregrinaciones.hospedajes),
      peregrinaciones.f_transporte_json(peregrinaciones.transportes), peregrinaciones.f_anfitrion(peregrinaciones.hospedajes), peregrinaciones.f_maneja_reunion(integer, text, integer, integer),
      peregrinaciones.f_le_toca(peregrinaciones.reuniones, integer, integer), peregrinaciones.f_coordina_grupo(integer), peregrinaciones.f_maneja_logistica(integer),
      peregrinaciones.f_anfitriones_recifrar(integer, integer, integer, integer), peregrinaciones.f_anfitriones_pendientes(integer, integer);
    DELETE FROM parroquia.registro_cifrado WHERE recurso = 'ANFITRIONES_VIAJE';
    DELETE FROM peregrinaciones.asistencias WHERE id_reunion IN (SELECT id_reunion FROM peregrinaciones.reuniones WHERE alcance = 'GRUPO');
    DELETE FROM peregrinaciones.reuniones WHERE alcance = 'GRUPO';
    ALTER TABLE peregrinaciones.reuniones DROP CONSTRAINT reuniones_grupo_check, DROP COLUMN id_grupo_viaje;
    ALTER TABLE peregrinaciones.reuniones DROP CONSTRAINT reuniones_alcance_check;
    ALTER TABLE peregrinaciones.reuniones ADD CONSTRAINT reuniones_alcance_check CHECK (alcance IN ('VIAJE', 'DELEGACION'));
    DROP TABLE peregrinaciones.encargos, peregrinaciones.lista_marcas, peregrinaciones.listas, peregrinaciones.grupo_coordinadores, peregrinaciones.grupo_miembros, peregrinaciones.grupos_viaje,
      peregrinaciones.habitacion_huespedes, peregrinaciones.habitaciones, peregrinaciones.hospedajes, peregrinaciones.transporte_pasajeros, peregrinaciones.transportes;
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_transiciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_transacciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_estados WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_tablas WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    ${Object.keys(CLASIFICADORES).map((c) => `DELETE FROM parametricas.par_clasificador WHERE id_padre = (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo = ${q(c)} AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo = ${q(c)} AND id_padre IS NULL;`).join('\n    ')}
  `);
};
