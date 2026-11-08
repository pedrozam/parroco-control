// Fase 9 (9): viajes y peregrinaciones, etapa 3 (módulo 3.14): documentos, ficha médica y reuniones.
//
// Documentos: el organizador define qué documentos pide el viaje, cada uno con su explicación o pasos para obtenerlo, a
// quién se le pide (a todos, a los menores de edad a la salida, si hay un destino en el exterior, o a quienes elija) y si
// lleva fecha de vencimiento. El participante (o el equipo por él) sube el archivo; el organizador o el coordinador de su
// delegación lo aprueba o lo rechaza con motivo. Si vence antes del regreso se avisa. La fecha límite no bloquea: cumplida,
// el sistema manda al organizador y a cada coordinador la lista de quienes no lo entregaron, para que se contacten.
//
// Ficha médica: grupo sanguíneo, alergias, enfermedades, medicamentos, seguro y observaciones, con hasta tres contactos
// de emergencia. Queda en la cuenta del participante y se reutiliza en otros viajes; quien no tiene cuenta la tiene por
// inscripción. El organizador puede agregar preguntas propias del viaje. Todo se guarda cifrado y sólo lo ven el
// participante, el organizador y el coordinador de su delegación; la agencia nunca.
//
// Reuniones: para todo el viaje o para una delegación (los grupos de viaje llegan con la logística), presenciales o con
// enlace. Si el organizador controla la asistencia, la marcan él, el coordinador o el propio participante desde su cuenta
// el día de la reunión. Después se escriben los acuerdos, que el participante ve en su peregrinación.
//
// Fechas: la fecha límite de un documento va de hoy a la salida; el vencimiento, desde hoy sin tope; una reunión, desde
// que se creó el viaje hasta el regreso (se puede registrar una ya pasada para anotar sus acuerdos).
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, peregrinaciones, comun, grupos, parroquia, empresa, workflow, parametricas, extensiones`;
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
const acciones = (tabla, estado) => `(SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('${tabla}', ${estado}) a)`;
const opcionesClas = (grupo) => `(SELECT COALESCE(jsonb_agg(jsonb_build_object('id', h.id_clasificador, 'nombre', h.nombre) ORDER BY h.orden, h.nombre), '[]'::jsonb)
             FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
            WHERE g.codigo = '${grupo}' AND g.id_padre IS NULL AND h.estado = 'ACTIVO' AND (h.id_parroquia IS NULL OR h.id_parroquia = workflow.f_ctx_parroquia()))`;
const enClas = (grupo, valor) => `EXISTS (SELECT 1 FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                  WHERE g.codigo = '${grupo}' AND g.id_padre IS NULL AND h.id_clasificador = ${valor} AND h.estado = 'ACTIVO'
                    AND (h.id_parroquia IS NULL OR h.id_parroquia = workflow.f_ctx_parroquia()))`;
const nombreClas = (valor) => `(SELECT nombre FROM parametricas.par_clasificador WHERE id_clasificador = ${valor})`;
const cifrar = (valor, parroquia, version) => `extensiones.pgp_sym_encrypt(${valor}, parroquia.f_clave_interna(${parroquia}, ${version}), '${PGP}')`;

const G = 'PEREGRINACIONES_GESTION';
const E = 'PEREGRINACIONES_EQUIPO';
const P = 'PEREGRINACIONES_PARTICIPANTE';
const TABLAS = {
  ENTREGAS_DOCUMENTO: ['entregas', 'Documentos que entregan los participantes', [['INICIAL', 'Inicio del registro', 'neutro'], ['ENVIADO', 'Por revisar', 'alerta'], ['APROBADO', 'Aprobado', 'exito'],
    ['RECHAZADO', 'Rechazado', 'peligro'], ['REEMPLAZADO', 'Reemplazado', 'neutro']], [
    ['SUBIR_DOCUMENTO', 'Subir documento', 'upload_file', [['INICIAL', 'ENVIADO']], [P, G, E]],
    ['APROBAR_DOCUMENTO', 'Aprobar', 'task_alt', [['ENVIADO', 'APROBADO']], [G, E]],
    ['RECHAZAR_DOCUMENTO', 'Rechazar', 'cancel', [['ENVIADO', 'RECHAZADO'], ['APROBADO', 'RECHAZADO']], [G, E]]]],
  REUNIONES_VIAJE: ['reuniones', 'Reuniones de preparación de los viajes', [['INICIAL', 'Inicio del registro', 'neutro'], ['PROGRAMADA', 'Programada', 'info'], ['REALIZADA', 'Realizada', 'exito'],
    ['CANCELADA', 'Cancelada', 'peligro']], [
    ['CREAR_REUNION', 'Nueva reunión', 'groups', [['INICIAL', 'PROGRAMADA']], [G, E]],
    ['EDITAR_REUNION', 'Editar', 'edit', [['PROGRAMADA', 'PROGRAMADA'], ['REALIZADA', 'REALIZADA']], [G, E]],
    ['REGISTRAR_ACUERDOS', 'Acuerdos', 'edit_note', [['PROGRAMADA', 'REALIZADA'], ['REALIZADA', 'REALIZADA']], [G, E]],
    ['CANCELAR_REUNION', 'Cancelar', 'event_busy', [['PROGRAMADA', 'CANCELADA']], [G, E]]]],
};
const flujo = () => Object.entries(TABLAS).map(([tabla, [nombre, desc, estados, trs]]) => `
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion, modulo_comercial) VALUES (${q(tabla)}, 'PEREGRINACIONES', 'peregrinaciones', ${q(nombre)}, ${q(desc)}, 'PEREGRINACIONES');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ${estados.map(([e, d, t], i) => `(${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i})`).join(', ')};
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ${trs.map(([t, d, i], k) => `(${q(tabla)}, ${q(t)}, ${q(d)}, ${q(i)}, ${k + 1})`).join(', ')};
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ${trs.flatMap(([t, , , pasos]) => pasos.map(([a, b]) => `(${q(tabla)}, ${q(a)}, ${q(t)}, ${q(b)})`)).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ${trs.flatMap(([t, , , , roles]) => roles.map((r) => `(${q(r)}, ${q(tabla)}, ${q(t)})`)).join(', ')};`).join('\n');

const CLASIFICADORES = {
  GRUPO_SANGUINEO: ['Grupos sanguíneos', false, ['O+', 'O−', 'A+', 'A−', 'B+', 'B−', 'AB+', 'AB−'].map((x) => [x.replace('+', '_POS').replace('−', '_NEG'), x])],
  PARENTESCO: ['Parentesco o relación de un contacto de emergencia', true, [['MADRE', 'Madre'], ['PADRE', 'Padre'], ['CONYUGE', 'Esposo o esposa'], ['HIJO', 'Hijo o hija'],
    ['HERMANO', 'Hermano o hermana'], ['ABUELO', 'Abuelo o abuela'], ['TIO', 'Tío o tía'], ['PRIMO', 'Primo o prima'], ['TUTOR', 'Tutor o tutora'], ['AMIGO', 'Amigo o amiga'], ['OTRO', 'Otro']]],
};

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ('VIAJES', 'CONFIGURAR_PREPARACION', 'Documentos y preguntas', 'checklist', 11);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES
      ('VIAJES', 'BORRADOR', 'CONFIGURAR_PREPARACION', 'BORRADOR'), ('VIAJES', 'ABIERTA', 'CONFIGURAR_PREPARACION', 'ABIERTA'), ('VIAJES', 'CERRADA', 'CONFIGURAR_PREPARACION', 'CERRADA');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ('${G}', 'VIAJES', 'CONFIGURAR_PREPARACION'), ('${E}', 'VIAJES', 'CONFIGURAR_PREPARACION');
    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ('MAYORIA_EDAD', '18', 'Edad desde la que una persona es mayor de edad (para los documentos de menores en los viajes)', true, 'ENTERO', 'SISTEMA');

    -- ---------------------------------------------------------------- documentos
    CREATE TABLE peregrinaciones.requisitos (
      id_requisito integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      orden integer NOT NULL,
      nombre varchar(120) NOT NULL,
      explicacion varchar(3000),
      aplica varchar(10) NOT NULL CHECK (aplica IN ('TODOS', 'MENORES', 'EXTERIOR', 'ELEGIDOS')),
      pide_vencimiento boolean NOT NULL DEFAULT false,
      fecha_limite date,
      avisado_en timestamptz,
      estado varchar(10) NOT NULL CHECK (estado IN ('ACTIVO', 'INACTIVO'))
    );
    CREATE INDEX ix_requisitos_viaje ON peregrinaciones.requisitos (id_viaje);

    CREATE TABLE peregrinaciones.requisito_inscritos (
      id_requisito integer NOT NULL REFERENCES peregrinaciones.requisitos (id_requisito),
      id_inscripcion integer NOT NULL REFERENCES peregrinaciones.inscripciones (id_inscripcion),
      PRIMARY KEY (id_requisito, id_inscripcion)
    );

    CREATE TABLE peregrinaciones.entregas (
      id_entrega integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_requisito integer NOT NULL REFERENCES peregrinaciones.requisitos (id_requisito),
      id_inscripcion integer NOT NULL REFERENCES peregrinaciones.inscripciones (id_inscripcion),
      archivo varchar(80) NOT NULL,
      tipo_archivo varchar(40) NOT NULL,
      vencimiento date,
      nota varchar(300),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE INDEX ix_entregas_inscripcion ON peregrinaciones.entregas (id_inscripcion, id_requisito);
    -- Sólo una entrega vigente (por revisar o aprobada) por documento y participante.
    CREATE UNIQUE INDEX ux_entregas_vigente ON peregrinaciones.entregas (id_requisito, id_inscripcion) WHERE estado IN ('ENVIADO', 'APROBADO');

    -- ---------------------------------------------------------------- ficha médica
    CREATE TABLE peregrinaciones.fichas (
      id_ficha integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_usuario integer UNIQUE REFERENCES workflow.wf_usuario (id_usuario),
      id_inscripcion integer UNIQUE REFERENCES peregrinaciones.inscripciones (id_inscripcion),
      id_parroquia_clave integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      version_clave integer NOT NULL,
      datos_cif bytea NOT NULL,
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz NOT NULL DEFAULT now(),
      CHECK ((id_usuario IS NULL) <> (id_inscripcion IS NULL))
    );

    CREATE TABLE peregrinaciones.preguntas (
      id_pregunta integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      orden integer NOT NULL,
      texto varchar(300) NOT NULL,
      tipo varchar(10) NOT NULL CHECK (tipo IN ('TEXTO', 'SI_NO', 'OPCION')),
      opciones varchar(100)[],
      obligatoria boolean NOT NULL DEFAULT false,
      estado varchar(10) NOT NULL CHECK (estado IN ('ACTIVA', 'INACTIVA')),
      CHECK ((tipo = 'OPCION') = (opciones IS NOT NULL))
    );
    CREATE INDEX ix_preguntas_viaje ON peregrinaciones.preguntas (id_viaje);

    CREATE TABLE peregrinaciones.respuestas (
      id_inscripcion integer PRIMARY KEY REFERENCES peregrinaciones.inscripciones (id_inscripcion),
      version_clave integer NOT NULL,
      datos_cif bytea NOT NULL,
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz NOT NULL DEFAULT now()
    );

    -- ---------------------------------------------------------------- reuniones
    CREATE TABLE peregrinaciones.reuniones (
      id_reunion integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      alcance varchar(12) NOT NULL CHECK (alcance IN ('VIAJE', 'DELEGACION')),
      id_delegacion integer REFERENCES peregrinaciones.delegaciones (id_delegacion),
      titulo varchar(160) NOT NULL,
      descripcion varchar(2000),
      modalidad varchar(12) NOT NULL CHECK (modalidad IN ('PRESENCIAL', 'VIRTUAL')),
      fecha date NOT NULL,
      hora_inicio time,
      hora_fin time,
      lugar varchar(200),
      enlace varchar(500),
      controla_asistencia boolean NOT NULL DEFAULT false,
      acuerdos varchar(5000),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK ((alcance = 'DELEGACION') = (id_delegacion IS NOT NULL)),
      CHECK (hora_inicio IS NULL OR hora_fin IS NULL OR hora_fin > hora_inicio)
    );
    CREATE INDEX ix_reuniones_viaje ON peregrinaciones.reuniones (id_viaje, fecha);

    CREATE TABLE peregrinaciones.asistencias (
      id_reunion integer NOT NULL REFERENCES peregrinaciones.reuniones (id_reunion),
      id_inscripcion integer NOT NULL REFERENCES peregrinaciones.inscripciones (id_inscripcion),
      presente boolean NOT NULL,
      origen varchar(12) NOT NULL CHECK (origen IN ('PARTICIPANTE', 'EQUIPO')),
      id_marcado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_marcado timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (id_reunion, id_inscripcion)
    );

    REVOKE ALL ON peregrinaciones.requisitos, peregrinaciones.requisito_inscritos, peregrinaciones.entregas, peregrinaciones.fichas, peregrinaciones.preguntas,
      peregrinaciones.respuestas, peregrinaciones.reuniones, peregrinaciones.asistencias FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.entregas FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_entrega');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.fichas FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_ficha');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.reuniones FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_reunion');
    ${flujo()}

    -- ---------------------------------------------------------------- cifrado (cambio de clave de la parroquia)
    CREATE FUNCTION peregrinaciones.f_fichas_pendientes(p_id_parroquia integer, p_version_origen integer) RETURNS bigint
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT (SELECT count(*) FROM peregrinaciones.fichas WHERE id_parroquia_clave = p_id_parroquia AND version_clave = p_version_origen)
           + (SELECT count(*) FROM peregrinaciones.respuestas r JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = r.id_inscripcion
               JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje WHERE v.id_parroquia = p_id_parroquia AND r.version_clave = p_version_origen)
    $$;
    CREATE FUNCTION peregrinaciones.f_fichas_recifrar(p_id_parroquia integer, p_version_origen integer, p_version_destino integer, p_limite integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_a integer; v_b integer;
    BEGIN
      WITH lote AS (SELECT id_ficha FROM peregrinaciones.fichas WHERE id_parroquia_clave = p_id_parroquia AND version_clave = p_version_origen LIMIT p_limite FOR UPDATE)
      UPDATE peregrinaciones.fichas x SET version_clave = p_version_destino, datos_cif = parroquia.f_recifrar_valor(p_id_parroquia, x.datos_cif, p_version_origen, p_version_destino)
        FROM lote WHERE x.id_ficha = lote.id_ficha;
      GET DIAGNOSTICS v_a = ROW_COUNT;
      WITH lote AS (SELECT r.id_inscripcion FROM peregrinaciones.respuestas r JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = r.id_inscripcion
                     JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje WHERE v.id_parroquia = p_id_parroquia AND r.version_clave = p_version_origen
                    LIMIT GREATEST(p_limite - v_a, 0) FOR UPDATE OF r)
      UPDATE peregrinaciones.respuestas x SET version_clave = p_version_destino, datos_cif = parroquia.f_recifrar_valor(p_id_parroquia, x.datos_cif, p_version_origen, p_version_destino)
        FROM lote WHERE x.id_inscripcion = lote.id_inscripcion;
      GET DIAGNOSTICS v_b = ROW_COUNT;
      RETURN v_a + v_b;
    END $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_fichas_pendientes(integer, integer), peregrinaciones.f_fichas_recifrar(integer, integer, integer, integer) FROM PUBLIC, pc_app;
    INSERT INTO parroquia.registro_cifrado (recurso, descripcion, funcion_pendientes, funcion_recifrar, orden) VALUES
      ('FICHAS_VIAJE', 'Fichas médicas y respuestas de los viajes', 'peregrinaciones.f_fichas_pendientes', 'peregrinaciones.f_fichas_recifrar', 24);
  `);

  Object.entries(CLASIFICADORES).forEach(([codigo, [nombre, configurable, hijos]]) => {
    pgm.sql(`INSERT INTO parametricas.par_clasificador (codigo, nombre, configurable_parroquia, transaccion) VALUES (${q(codigo)}, ${q(nombre)}, ${configurable}, 'CREAR_CLASIFICADOR');`);
    hijos.forEach(([c, nm], i) => pgm.sql(`INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, transaccion)
      SELECT id_clasificador, ${q(c)}, ${q(nm)}, ${i + 1}, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = ${q(codigo)} AND id_padre IS NULL;`));
  });

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- utilidades
    -- Edad de la persona inscrita en una fecha (null si no se sabe su nacimiento).
    CREATE FUNCTION peregrinaciones.f_edad(p_inscripcion integer, p_fecha date) RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT date_part('year', age(p_fecha, COALESCE(p.fecha_nacimiento,
               CASE WHEN i.datos_cif IS NOT NULL THEN (parroquia.f_descifrar(i.datos_cif, i.version_clave, v.id_parroquia)::jsonb ->> 'fecha_nacimiento')::date END)))::integer
        FROM peregrinaciones.inscripciones i JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje LEFT JOIN comun.personas p ON p.id_persona = i.id_persona
       WHERE i.id_inscripcion = p_inscripcion
    $$;

    -- ¿A esta persona se le pide este documento? A un menor sin fecha de nacimiento conocida, sí.
    CREATE FUNCTION peregrinaciones.f_aplica(p_requisito integer, p_inscripcion integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT r.estado = 'ACTIVO' AND CASE r.aplica
        WHEN 'TODOS' THEN true
        WHEN 'MENORES' THEN COALESCE(peregrinaciones.f_edad(p_inscripcion, v.fecha_salida) < (SELECT valor::integer FROM parametricas.par_configuracion WHERE clave = 'MAYORIA_EDAD'), true)
        WHEN 'EXTERIOR' THEN EXISTS (SELECT 1 FROM peregrinaciones.destinos d JOIN parametricas.par_clasificador pa ON pa.id_clasificador = d.id_pais
                                      WHERE d.id_viaje = v.id_viaje AND NOT COALESCE((pa.atributos ->> 'nacional')::boolean, false))
        ELSE EXISTS (SELECT 1 FROM peregrinaciones.requisito_inscritos x WHERE x.id_requisito = r.id_requisito AND x.id_inscripcion = p_inscripcion) END
        FROM peregrinaciones.requisitos r JOIN peregrinaciones.viajes v ON v.id_viaje = r.id_viaje WHERE r.id_requisito = p_requisito
    $$;

    -- Estado de un documento para una persona: la última entrega que no fue reemplazada, o FALTA.
    CREATE FUNCTION peregrinaciones.f_documento(p_requisito integer, p_inscripcion integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE((SELECT jsonb_build_object('id_entrega', e.id_entrega, 'estado', e.estado, 'estado_descripcion', s.descripcion, 'estado_tono', s.tono, 'vencimiento', e.vencimiento,
                                                 'vence_antes', e.vencimiento IS NOT NULL AND e.vencimiento < v.fecha_regreso, 'nota', e.nota, 'motivo', e.motivo, 'fecha', e.fecha_creado)
                         FROM peregrinaciones.entregas e JOIN workflow.wf_estados s ON s.tabla = 'ENTREGAS_DOCUMENTO' AND s.estado = e.estado
                         JOIN peregrinaciones.requisitos r ON r.id_requisito = e.id_requisito JOIN peregrinaciones.viajes v ON v.id_viaje = r.id_viaje
                        WHERE e.id_requisito = p_requisito AND e.id_inscripcion = p_inscripcion AND e.estado <> 'REEMPLAZADO' ORDER BY e.id_entrega DESC LIMIT 1),
                      jsonb_build_object('estado', 'FALTA', 'estado_descripcion', 'Falta', 'estado_tono', 'neutro'))
    $$;

    CREATE FUNCTION peregrinaciones.f_requisitos_json(p_viaje integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', r.id_requisito, 'nombre', r.nombre, 'explicacion', r.explicacion, 'aplica', r.aplica, 'pide_vencimiento', r.pide_vencimiento,
               'fecha_limite', r.fecha_limite, 'vencida', r.fecha_limite < current_date, 'estado', r.estado,
               'inscritos', (SELECT COALESCE(jsonb_agg(x.id_inscripcion), '[]'::jsonb) FROM peregrinaciones.requisito_inscritos x WHERE x.id_requisito = r.id_requisito)) ORDER BY r.orden), '[]'::jsonb)
        FROM peregrinaciones.requisitos r WHERE r.id_viaje = p_viaje AND r.estado = 'ACTIVO'
    $$;

    CREATE FUNCTION peregrinaciones.f_preguntas_json(p_viaje integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id_pregunta, 'texto', x.texto, 'tipo', x.tipo, 'opciones', to_jsonb(x.opciones), 'obligatoria', x.obligatoria) ORDER BY x.orden), '[]'::jsonb)
        FROM peregrinaciones.preguntas x WHERE x.id_viaje = p_viaje AND x.estado = 'ACTIVA'
    $$;

    -- Ficha que corresponde a una inscripción: la de la cuenta de la persona o, si no tiene cuenta, la de la inscripción.
    CREATE FUNCTION peregrinaciones.f_ficha_de(p_inscripcion integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('datos', parroquia.f_descifrar(f.datos_cif, f.version_clave, f.id_parroquia_clave)::jsonb, 'actualizada', f.fecha_modificado)
        FROM peregrinaciones.inscripciones i JOIN peregrinaciones.fichas f ON (i.id_usuario IS NOT NULL AND f.id_usuario = i.id_usuario) OR (i.id_usuario IS NULL AND f.id_inscripcion = i.id_inscripcion)
       WHERE i.id_inscripcion = p_inscripcion
    $$;
    CREATE FUNCTION peregrinaciones.f_respuestas_de(p_inscripcion integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT parroquia.f_descifrar(r.datos_cif, r.version_clave, v.id_parroquia)::jsonb
        FROM peregrinaciones.respuestas r JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = r.id_inscripcion JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje
       WHERE r.id_inscripcion = p_inscripcion
    $$;
    -- La ficha muestra los nombres del grupo sanguíneo y del parentesco.
    CREATE FUNCTION peregrinaciones.f_ficha_legible(d jsonb) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT d || jsonb_build_object('grupo_sanguineo_nombre', ${nombreClas("NULLIF(d ->> 'grupo_sanguineo', '')::integer")},
               'contactos', (SELECT COALESCE(jsonb_agg(c || jsonb_build_object('parentesco_nombre', ${nombreClas("NULLIF(c ->> 'parentesco', '')::integer")})), '[]'::jsonb)
                               FROM jsonb_array_elements(COALESCE(d -> 'contactos', '[]'::jsonb)) c))
    $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_ficha_de(integer), peregrinaciones.f_respuestas_de(integer) FROM PUBLIC, pc_app;

    -- Las reuniones que le tocan a una inscripción: las de todo el viaje y las de su delegación.
    CREATE FUNCTION peregrinaciones.f_le_toca(r peregrinaciones.reuniones, p_delegacion integer) RETURNS boolean
    LANGUAGE sql IMMUTABLE AS $$ SELECT r.alcance = 'VIAJE' OR r.id_delegacion = p_delegacion $$;
    -- Maneja la reunión: el organizador todas; el coordinador, las de su delegación.
    CREATE FUNCTION peregrinaciones.f_maneja_reunion(p_viaje integer, p_alcance text, p_delegacion integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN p_alcance = 'VIAJE' THEN peregrinaciones.f_maneja(p_viaje) ELSE peregrinaciones.f_maneja_delegacion(p_viaje, p_delegacion) END
    $$;

    -- ---------------------------------------------------------------- lo que ve el equipo
    CREATE FUNCTION peregrinaciones.f_preparacion(p_viaje integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v peregrinaciones.viajes%ROWTYPE;
      v_rol varchar := peregrinaciones.f_rol_en(p_viaje);
      v_mis integer[];
      v_activo boolean;
      v_maneja boolean;
    BEGIN
      IF v_rol IS NULL OR v_rol = 'AGENCIA' OR peregrinaciones.f_suspension(p_viaje) = 'DEFINITIVA' THEN RETURN NULL; END IF;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = p_viaje;
      SELECT array_agg(e.id_delegacion) INTO v_mis FROM peregrinaciones.equipo e WHERE e.id_viaje = p_viaje AND e.id_usuario = workflow.f_ctx_usuario() AND e.estado = 'ACTIVO' AND e.funcion = 'COORDINADOR';
      v_activo := NOT peregrinaciones.f_solo_consulta(p_viaje);
      v_maneja := v_rol IN ('GESTION', 'ORGANIZADOR');
      RETURN jsonb_build_object(
        'hoy', current_date, 'creado', v.fecha_creado::date, 'fecha_salida', v.fecha_salida, 'fecha_regreso', v.fecha_regreso,
        'mayoria_edad', (SELECT valor::integer FROM parametricas.par_configuracion WHERE clave = 'MAYORIA_EDAD'),
        'puede_configurar', v_activo AND v_maneja AND v.estado IN ('BORRADOR', 'ABIERTA', 'CERRADA'),
        'puede_reunir', v_activo AND (v_maneja OR v_mis IS NOT NULL),
        'requisitos', peregrinaciones.f_requisitos_json(p_viaje),
        'preguntas', peregrinaciones.f_preguntas_json(p_viaje),
        -- Documentos y fichas: sólo organizadores y el coordinador de cada delegación.
        'inscritos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', i.id_inscripcion, 'nombre', peregrinaciones.f_nombre_inscrito(i), 'id_delegacion', i.id_delegacion, 'delegacion', d.nombre,
                                                                   'edad', peregrinaciones.f_edad(i.id_inscripcion, v.fecha_salida), 'tiene_cuenta', i.id_usuario IS NOT NULL,
                                                                   'ficha', (SELECT f.fecha_modificado FROM peregrinaciones.fichas f WHERE (i.id_usuario IS NOT NULL AND f.id_usuario = i.id_usuario)
                                                                              OR (i.id_usuario IS NULL AND f.id_inscripcion = i.id_inscripcion)),
                                                                   'documentos', (SELECT COALESCE(jsonb_agg(peregrinaciones.f_documento(r.id_requisito, i.id_inscripcion)
                                                                                                             || jsonb_build_object('id_requisito', r.id_requisito,
                                                                                                                  'acciones', CASE WHEN v_activo THEN (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb)
                                                                                                                    FROM workflow.f_acciones_disponibles('ENTREGAS_DOCUMENTO', peregrinaciones.f_documento(r.id_requisito, i.id_inscripcion) ->> 'estado') a
                                                                                                                   WHERE a.transaccion <> 'SUBIR_DOCUMENTO') ELSE '[]'::jsonb END) ORDER BY r.orden), '[]'::jsonb)
                                                                                    FROM peregrinaciones.requisitos r WHERE r.id_viaje = p_viaje AND peregrinaciones.f_aplica(r.id_requisito, i.id_inscripcion)))
                                                ORDER BY peregrinaciones.f_nombre_inscrito(i)), '[]'::jsonb)
                        FROM peregrinaciones.inscripciones i LEFT JOIN peregrinaciones.delegaciones d ON d.id_delegacion = i.id_delegacion
                       WHERE i.id_viaje = p_viaje AND i.estado = 'INSCRITA' AND (v_maneja OR i.id_delegacion = ANY (v_mis))),
        'reuniones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', r.id_reunion, 'alcance', r.alcance, 'id_delegacion', r.id_delegacion, 'delegacion', d.nombre, 'titulo', r.titulo,
                                                                   'descripcion', r.descripcion, 'modalidad', r.modalidad, 'fecha', r.fecha, 'hora_inicio', to_char(r.hora_inicio, 'HH24:MI'),
                                                                   'hora_fin', to_char(r.hora_fin, 'HH24:MI'), 'lugar', r.lugar, 'enlace', r.enlace, 'controla_asistencia', r.controla_asistencia,
                                                                   'acuerdos', r.acuerdos, 'motivo', r.motivo, 'estado', r.estado, 'estado_descripcion', s.descripcion, 'estado_tono', s.tono,
                                                                   'maneja', v_activo AND peregrinaciones.f_maneja_reunion(p_viaje, r.alcance, r.id_delegacion),
                                                                   'presentes', (SELECT count(*) FROM peregrinaciones.asistencias a WHERE a.id_reunion = r.id_reunion AND a.presente),
                                                                   'convocados', (SELECT count(*) FROM peregrinaciones.inscripciones i WHERE i.id_viaje = p_viaje AND i.estado = 'INSCRITA' AND peregrinaciones.f_le_toca(r, i.id_delegacion)),
                                                                   'asistencia', CASE WHEN r.controla_asistencia AND peregrinaciones.f_maneja_reunion(p_viaje, r.alcance, r.id_delegacion) THEN
                                                                     (SELECT COALESCE(jsonb_agg(jsonb_build_object('id_inscripcion', i.id_inscripcion, 'nombre', peregrinaciones.f_nombre_inscrito(i),
                                                                              'presente', a.presente, 'origen', a.origen) ORDER BY peregrinaciones.f_nombre_inscrito(i)), '[]'::jsonb)
                                                                        FROM peregrinaciones.inscripciones i LEFT JOIN peregrinaciones.asistencias a ON a.id_reunion = r.id_reunion AND a.id_inscripcion = i.id_inscripcion
                                                                       WHERE i.id_viaje = p_viaje AND i.estado = 'INSCRITA' AND peregrinaciones.f_le_toca(r, i.id_delegacion)) END,
                                                                   'acciones', CASE WHEN v_activo AND peregrinaciones.f_maneja_reunion(p_viaje, r.alcance, r.id_delegacion) THEN ${acciones('REUNIONES_VIAJE', 'r.estado')} ELSE '[]'::jsonb END)
                                                ORDER BY r.fecha DESC, r.hora_inicio DESC NULLS LAST), '[]'::jsonb)
                        FROM peregrinaciones.reuniones r LEFT JOIN peregrinaciones.delegaciones d ON d.id_delegacion = r.id_delegacion
                        JOIN workflow.wf_estados s ON s.tabla = 'REUNIONES_VIAJE' AND s.estado = r.estado
                       WHERE r.id_viaje = p_viaje AND (v_rol IN ('GESTION', 'ORGANIZADOR', 'CONSULTA') OR r.alcance = 'VIAJE' OR r.id_delegacion = ANY (v_mis))),
        'delegaciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', d.id_delegacion, 'nombre', d.nombre) ORDER BY d.orden), '[]'::jsonb)
                           FROM peregrinaciones.delegaciones d WHERE d.id_viaje = p_viaje AND d.estado = 'ACTIVA' AND (v_maneja OR d.id_delegacion = ANY (v_mis))),
        'grupos_sanguineos', ${opcionesClas('GRUPO_SANGUINEO')},
        'parentescos', ${opcionesClas('PARENTESCO')});
    END $$;

    -- La ficha de un inscrito, para el organizador o el coordinador de su delegación.
    CREATE FUNCTION peregrinaciones.f_ficha_inscrito(p_inscripcion integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('id_inscripcion', i.id_inscripcion, 'nombre', peregrinaciones.f_nombre_inscrito(i), 'tiene_cuenta', i.id_usuario IS NOT NULL,
               'ficha', (SELECT peregrinaciones.f_ficha_legible(x -> 'datos') || jsonb_build_object('actualizada', x -> 'actualizada') FROM peregrinaciones.f_ficha_de(i.id_inscripcion) x),
               'respuestas', COALESCE(peregrinaciones.f_respuestas_de(i.id_inscripcion), '{}'::jsonb), 'preguntas', peregrinaciones.f_preguntas_json(i.id_viaje),
               'puede_editar', NOT peregrinaciones.f_solo_consulta(i.id_viaje))
        FROM peregrinaciones.inscripciones i JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje
       WHERE i.id_inscripcion = p_inscripcion AND v.id_parroquia = workflow.f_ctx_parroquia() AND i.estado = 'INSCRITA'
         AND peregrinaciones.f_rol_en(v.id_viaje) <> 'AGENCIA' AND peregrinaciones.f_maneja_delegacion(v.id_viaje, i.id_delegacion)
    $$;

    -- ---------------------------------------------------------------- lo que ve el participante
    CREATE FUNCTION peregrinaciones.f_mi_ficha() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'ficha', (SELECT parroquia.f_descifrar(f.datos_cif, f.version_clave, f.id_parroquia_clave)::jsonb || jsonb_build_object('actualizada', f.fecha_modificado)
                    FROM peregrinaciones.fichas f WHERE f.id_usuario = workflow.f_ctx_usuario()),
        'grupos_sanguineos', ${opcionesClas('GRUPO_SANGUINEO')}, 'parentescos', ${opcionesClas('PARENTESCO')})
    $$;

    CREATE FUNCTION peregrinaciones.f_mi_preparacion() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'id_inscripcion', i.id_inscripcion, 'activo', NOT peregrinaciones.f_solo_consulta(v.id_viaje) AND i.estado = 'INSCRITA',
               'documentos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id_requisito', r.id_requisito, 'nombre', r.nombre, 'explicacion', r.explicacion, 'pide_vencimiento', r.pide_vencimiento,
                                                                          'fecha_limite', r.fecha_limite) || peregrinaciones.f_documento(r.id_requisito, i.id_inscripcion) ORDER BY r.orden), '[]'::jsonb)
                                FROM peregrinaciones.requisitos r WHERE r.id_viaje = v.id_viaje AND peregrinaciones.f_aplica(r.id_requisito, i.id_inscripcion)),
               'preguntas', peregrinaciones.f_preguntas_json(v.id_viaje),
               'respuestas', COALESCE(peregrinaciones.f_respuestas_de(i.id_inscripcion), '{}'::jsonb),
               'reuniones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', r.id_reunion, 'titulo', r.titulo, 'descripcion', r.descripcion, 'modalidad', r.modalidad, 'fecha', r.fecha,
                                                                         'hora_inicio', to_char(r.hora_inicio, 'HH24:MI'), 'hora_fin', to_char(r.hora_fin, 'HH24:MI'), 'lugar', r.lugar, 'enlace', r.enlace,
                                                                         'delegacion', d.nombre, 'acuerdos', CASE WHEN r.estado = 'REALIZADA' THEN r.acuerdos END, 'motivo', r.motivo,
                                                                         'estado', r.estado, 'estado_descripcion', s.descripcion, 'estado_tono', s.tono, 'controla_asistencia', r.controla_asistencia,
                                                                         'presente', a.presente,
                                                                         'puede_marcar', r.controla_asistencia AND r.estado <> 'CANCELADA' AND r.fecha = current_date AND i.estado = 'INSCRITA'
                                                                                         AND NOT peregrinaciones.f_solo_consulta(v.id_viaje) AND a.presente IS NOT TRUE)
                                                      ORDER BY r.fecha DESC, r.hora_inicio DESC NULLS LAST), '[]'::jsonb)
                               FROM peregrinaciones.reuniones r LEFT JOIN peregrinaciones.delegaciones d ON d.id_delegacion = r.id_delegacion
                               JOIN workflow.wf_estados s ON s.tabla = 'REUNIONES_VIAJE' AND s.estado = r.estado
                               LEFT JOIN peregrinaciones.asistencias a ON a.id_reunion = r.id_reunion AND a.id_inscripcion = i.id_inscripcion
                              WHERE r.id_viaje = v.id_viaje AND peregrinaciones.f_le_toca(r, i.id_delegacion))
             ) ORDER BY v.fecha_salida DESC), '[]'::jsonb)
        FROM peregrinaciones.inscripciones i JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje
       WHERE peregrinaciones.f_habilitado() AND v.id_parroquia = workflow.f_ctx_parroquia() AND i.id_usuario = workflow.f_ctx_usuario() AND i.estado IN ('INSCRITA', 'RETIRADA')
         AND peregrinaciones.f_suspension(v.id_viaje) IS DISTINCT FROM 'DEFINITIVA'
    $$;

    -- Archivo de una entrega: el participante, el organizador o el coordinador de su delegación.
    CREATE FUNCTION peregrinaciones.f_archivo_entrega(p_entrega integer) RETURNS TABLE (archivo varchar, tipo varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT e.archivo, e.tipo_archivo FROM peregrinaciones.entregas e JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = e.id_inscripcion
        JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje
       WHERE e.id_entrega = p_entrega AND v.id_parroquia = workflow.f_ctx_parroquia()
         AND (i.id_usuario = workflow.f_ctx_usuario() OR (peregrinaciones.f_rol_en(v.id_viaje) <> 'AGENCIA' AND peregrinaciones.f_maneja_delegacion(v.id_viaje, i.id_delegacion)))
    $$;

    -- Para avisar de una reunión nueva a quienes les toca.
    CREATE FUNCTION peregrinaciones.f_aviso_reunion(p_reunion integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('titulo', r.titulo, 'viaje', v.titulo, 'organiza', pa.nombre, 'fecha', r.fecha, 'hora_inicio', to_char(r.hora_inicio, 'HH24:MI'),
               'hora_fin', to_char(r.hora_fin, 'HH24:MI'), 'lugar', r.lugar, 'enlace', r.enlace, 'modalidad', r.modalidad, 'descripcion', r.descripcion, 'controla_asistencia', r.controla_asistencia,
               'destinos', (SELECT COALESCE(jsonb_agg(DISTINCT COALESCE(u.correo::text, i.correo)), '[]'::jsonb) FROM peregrinaciones.inscripciones i LEFT JOIN workflow.wf_usuario u ON u.id_usuario = i.id_usuario
                             WHERE i.id_viaje = v.id_viaje AND i.estado = 'INSCRITA' AND peregrinaciones.f_le_toca(r, i.id_delegacion) AND COALESCE(u.correo::text, i.correo) IS NOT NULL))
        FROM peregrinaciones.reuniones r JOIN peregrinaciones.viajes v ON v.id_viaje = r.id_viaje JOIN parroquia.parroquias pa ON pa.id_parroquia = v.id_parroquia
       WHERE r.id_reunion = p_reunion AND peregrinaciones.f_maneja_reunion(v.id_viaje, r.alcance, r.id_delegacion)
    $$;

    -- Documentos cuya fecha límite pasó y no se avisó todavía. La llama el proceso diario, sin usuario; marca lo avisado.
    CREATE FUNCTION peregrinaciones.f_avisos_documentos() RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_salida jsonb := '[]'::jsonb;
            r record;
            v_lista jsonb;
    BEGIN
      FOR r IN SELECT x.id_requisito, x.nombre, x.fecha_limite, v.id_viaje, v.titulo, v.estado AS estado_viaje, pa.nombre AS organiza
                 FROM peregrinaciones.requisitos x JOIN peregrinaciones.viajes v ON v.id_viaje = x.id_viaje JOIN parroquia.parroquias pa ON pa.id_parroquia = v.id_parroquia
                WHERE x.estado = 'ACTIVO' AND x.fecha_limite < current_date AND x.avisado_en IS NULL FOR UPDATE OF x LOOP
        IF r.estado_viaje IN ('ABIERTA', 'CERRADA') AND peregrinaciones.f_suspension(r.id_viaje) IS NULL THEN
          SELECT COALESCE(jsonb_agg(jsonb_build_object('nombre', peregrinaciones.f_nombre_inscrito(i), 'id_delegacion', i.id_delegacion, 'delegacion', d.nombre,
                                                       'correo', COALESCE(u.correo::text, i.correo), 'celular', i.celular) ORDER BY peregrinaciones.f_nombre_inscrito(i)), '[]'::jsonb) INTO v_lista
            FROM peregrinaciones.inscripciones i LEFT JOIN workflow.wf_usuario u ON u.id_usuario = i.id_usuario LEFT JOIN peregrinaciones.delegaciones d ON d.id_delegacion = i.id_delegacion
           WHERE i.id_viaje = r.id_viaje AND i.estado = 'INSCRITA' AND peregrinaciones.f_aplica(r.id_requisito, i.id_inscripcion)
             AND peregrinaciones.f_documento(r.id_requisito, i.id_inscripcion) ->> 'estado' NOT IN ('ENVIADO', 'APROBADO');
          IF jsonb_array_length(v_lista) > 0 THEN
            v_salida := v_salida || jsonb_build_object('viaje', r.titulo, 'organiza', r.organiza, 'documento', r.nombre, 'fecha_limite', r.fecha_limite, 'participantes', v_lista,
              'equipo', (SELECT COALESCE(jsonb_agg(jsonb_build_object('correo', u.correo, 'nombres', u.nombres, 'id_delegacion', e.id_delegacion)), '[]'::jsonb)
                           FROM peregrinaciones.equipo e JOIN workflow.wf_usuario u ON u.id_usuario = e.id_usuario
                          WHERE e.id_viaje = r.id_viaje AND e.estado = 'ACTIVO' AND e.funcion IN ('ORGANIZADOR', 'COORDINADOR')));
          END IF;
        END IF;
        UPDATE peregrinaciones.requisitos SET avisado_en = now() WHERE id_requisito = r.id_requisito;
      END LOOP;
      RETURN v_salida;
    END $$;
  `);

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- configuración: documentos y preguntas
    CREATE PROCEDURE peregrinaciones.p_gestion_preparacion(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v peregrinaciones.viajes%ROWTYPE;
      v_parte varchar := j ->> 'parte';
      v_lista jsonb;
      v_ids integer[];
      v_antes record;
      v_fecha date;
      v_id integer;
      x jsonb;
      k integer := 0;
    BEGIN
      IF j ->> 'transaccion' <> 'CONFIGURAR_PREPARACION' THEN ${DENEGADO} END IF;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = NULLIF(j ->> 'id', '')::integer AND id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE;
      IF v.id_viaje IS NULL OR workflow.f_obtener_siguiente_estado(v.estado, 'CONFIGURAR_PREPARACION', 'VIAJES') IS NULL OR NOT peregrinaciones.f_maneja(v.id_viaje) THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_solo_consulta(v.id_viaje) THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;

      IF v_parte = 'DOCUMENTOS' THEN
        v_lista := COALESCE(j -> 'requisitos', '[]'::jsonb);
        IF jsonb_typeof(v_lista) <> 'array' OR jsonb_array_length(v_lista) > 30 THEN notificacion := 'El viaje puede pedir hasta 30 documentos'; RETURN; END IF;
        FOR x IN SELECT * FROM jsonb_array_elements(v_lista) LOOP
          k := k + 1;
          IF length(btrim(COALESCE(x ->> 'nombre', ''))) NOT BETWEEN 2 AND 120 THEN notificacion := format('Documento %s: indique el nombre', k); RETURN; END IF;
          IF length(COALESCE(x ->> 'explicacion', '')) > 3000 THEN notificacion := format('Documento %s: la explicación puede tener hasta 3.000 caracteres', k); RETURN; END IF;
          IF COALESCE(x ->> 'aplica', '') NOT IN ('TODOS', 'MENORES', 'EXTERIOR', 'ELEGIDOS') THEN notificacion := format('Documento %s: elija a quién se le pide', k); RETURN; END IF;
          IF x ->> 'aplica' = 'ELEGIDOS' AND jsonb_array_length(COALESCE(x -> 'inscritos', '[]'::jsonb)) = 0 THEN notificacion := format('Documento %s: elija a quiénes se les pide', k); RETURN; END IF;
          IF x ->> 'aplica' = 'ELEGIDOS' AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(x -> 'inscritos') y
                                                       WHERE NOT EXISTS (SELECT 1 FROM peregrinaciones.inscripciones i WHERE i.id_inscripcion = y::integer AND i.id_viaje = v.id_viaje)) THEN ${DENEGADO} END IF;
          SELECT * INTO v_antes FROM peregrinaciones.requisitos WHERE id_requisito = NULLIF(x ->> 'id', '')::integer AND id_viaje = v.id_viaje;
          IF NULLIF(x ->> 'id', '') IS NOT NULL AND v_antes.id_requisito IS NULL THEN ${DENEGADO} END IF;
          v_fecha := NULL;
          IF NULLIF(x ->> 'fecha_limite', '') IS NOT NULL THEN
            IF NOT ${fechaValida("x ->> 'fecha_limite'")} THEN notificacion := format('Documento %s: revise la fecha límite', k); RETURN; END IF;
            BEGIN v_fecha := (x ->> 'fecha_limite')::date; EXCEPTION WHEN OTHERS THEN notificacion := format('Documento %s: revise la fecha límite', k); RETURN; END;
            -- Una fecha nueva o cambiada va de hoy a la salida; la que ya pasó y no se toca, queda.
            IF v_fecha IS DISTINCT FROM v_antes.fecha_limite AND v_fecha NOT BETWEEN current_date AND v.fecha_salida THEN
              notificacion := format('Documento %s: la fecha límite va de hoy (%s) a la salida del viaje (%s)', k, to_char(current_date, 'DD/MM/YYYY'), to_char(v.fecha_salida, 'DD/MM/YYYY')); RETURN;
            END IF;
          END IF;
        END LOOP;
        SELECT array_agg((y ->> 'id')::integer) INTO v_ids FROM jsonb_array_elements(v_lista) y WHERE NULLIF(y ->> 'id', '') IS NOT NULL;
        -- Un documento que ya alguien entregó no se borra: deja de pedirse.
        UPDATE peregrinaciones.requisitos r SET estado = 'INACTIVO' WHERE r.id_viaje = v.id_viaje AND NOT (r.id_requisito = ANY (COALESCE(v_ids, '{}')))
           AND EXISTS (SELECT 1 FROM peregrinaciones.entregas e WHERE e.id_requisito = r.id_requisito);
        DELETE FROM peregrinaciones.requisito_inscritos x USING peregrinaciones.requisitos r WHERE x.id_requisito = r.id_requisito AND r.id_viaje = v.id_viaje
           AND NOT (r.id_requisito = ANY (COALESCE(v_ids, '{}'))) AND NOT EXISTS (SELECT 1 FROM peregrinaciones.entregas e WHERE e.id_requisito = r.id_requisito);
        DELETE FROM peregrinaciones.requisitos r WHERE r.id_viaje = v.id_viaje AND NOT (r.id_requisito = ANY (COALESCE(v_ids, '{}')))
           AND NOT EXISTS (SELECT 1 FROM peregrinaciones.entregas e WHERE e.id_requisito = r.id_requisito);
        k := 0;
        FOR x IN SELECT * FROM jsonb_array_elements(v_lista) LOOP
          k := k + 1;
          v_fecha := NULLIF(x ->> 'fecha_limite', '')::date;
          IF NULLIF(x ->> 'id', '') IS NULL THEN
            INSERT INTO peregrinaciones.requisitos (id_viaje, orden, nombre, explicacion, aplica, pide_vencimiento, fecha_limite, estado)
            VALUES (v.id_viaje, k, btrim(x ->> 'nombre'), NULLIF(btrim(x ->> 'explicacion'), ''), x ->> 'aplica', COALESCE((x ->> 'pide_vencimiento')::boolean, false), v_fecha, 'ACTIVO')
            RETURNING id_requisito INTO v_id;
          ELSE
            v_id := (x ->> 'id')::integer;
            UPDATE peregrinaciones.requisitos SET orden = k, nombre = btrim(x ->> 'nombre'), explicacion = NULLIF(btrim(x ->> 'explicacion'), ''), aplica = x ->> 'aplica',
                   pide_vencimiento = COALESCE((x ->> 'pide_vencimiento')::boolean, false), avisado_en = CASE WHEN fecha_limite IS NOT DISTINCT FROM v_fecha THEN avisado_en END,
                   fecha_limite = v_fecha, estado = 'ACTIVO'
             WHERE id_requisito = v_id;
          END IF;
          DELETE FROM peregrinaciones.requisito_inscritos WHERE id_requisito = v_id;
          IF x ->> 'aplica' = 'ELEGIDOS' THEN
            INSERT INTO peregrinaciones.requisito_inscritos (id_requisito, id_inscripcion) SELECT DISTINCT v_id, y::integer FROM jsonb_array_elements_text(x -> 'inscritos') y;
          END IF;
        END LOOP;
        datoadicional := v.id_viaje; correcto := true; codigoresultado := 200; notificacion := 'Documentos del viaje guardados'; RETURN;
      END IF;

      IF v_parte = 'PREGUNTAS' THEN
        v_lista := COALESCE(j -> 'preguntas', '[]'::jsonb);
        IF jsonb_typeof(v_lista) <> 'array' OR jsonb_array_length(v_lista) > 20 THEN notificacion := 'La ficha puede tener hasta 20 preguntas propias'; RETURN; END IF;
        FOR x IN SELECT * FROM jsonb_array_elements(v_lista) LOOP
          k := k + 1;
          IF length(btrim(COALESCE(x ->> 'texto', ''))) NOT BETWEEN 3 AND 300 THEN notificacion := format('Pregunta %s: escriba la pregunta', k); RETURN; END IF;
          IF COALESCE(x ->> 'tipo', '') NOT IN ('TEXTO', 'SI_NO', 'OPCION') THEN notificacion := format('Pregunta %s: elija el tipo de respuesta', k); RETURN; END IF;
          IF x ->> 'tipo' = 'OPCION' AND (jsonb_typeof(x -> 'opciones') <> 'array' OR jsonb_array_length(x -> 'opciones') NOT BETWEEN 2 AND 20
             OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(x -> 'opciones') o WHERE length(btrim(o)) NOT BETWEEN 1 AND 100)) THEN
            notificacion := format('Pregunta %s: indique de 2 a 20 opciones de hasta 100 caracteres', k); RETURN;
          END IF;
          IF NULLIF(x ->> 'id', '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM peregrinaciones.preguntas WHERE id_pregunta = (x ->> 'id')::integer AND id_viaje = v.id_viaje) THEN ${DENEGADO} END IF;
        END LOOP;
        SELECT array_agg((y ->> 'id')::integer) INTO v_ids FROM jsonb_array_elements(v_lista) y WHERE NULLIF(y ->> 'id', '') IS NOT NULL;
        -- Las respuestas ya dadas se conservan: la pregunta quitada sólo deja de mostrarse.
        UPDATE peregrinaciones.preguntas SET estado = 'INACTIVA' WHERE id_viaje = v.id_viaje AND NOT (id_pregunta = ANY (COALESCE(v_ids, '{}')));
        k := 0;
        FOR x IN SELECT * FROM jsonb_array_elements(v_lista) LOOP
          k := k + 1;
          IF NULLIF(x ->> 'id', '') IS NULL THEN
            INSERT INTO peregrinaciones.preguntas (id_viaje, orden, texto, tipo, opciones, obligatoria, estado)
            VALUES (v.id_viaje, k, btrim(x ->> 'texto'), x ->> 'tipo', CASE WHEN x ->> 'tipo' = 'OPCION' THEN ARRAY(SELECT btrim(o) FROM jsonb_array_elements_text(x -> 'opciones') o) END,
                    COALESCE((x ->> 'obligatoria')::boolean, false), 'ACTIVA');
          ELSE
            UPDATE peregrinaciones.preguntas SET orden = k, texto = btrim(x ->> 'texto'), tipo = x ->> 'tipo',
                   opciones = CASE WHEN x ->> 'tipo' = 'OPCION' THEN ARRAY(SELECT btrim(o) FROM jsonb_array_elements_text(x -> 'opciones') o) END,
                   obligatoria = COALESCE((x ->> 'obligatoria')::boolean, false), estado = 'ACTIVA'
             WHERE id_pregunta = (x ->> 'id')::integer;
          END IF;
        END LOOP;
        datoadicional := v.id_viaje; correcto := true; codigoresultado := 200; notificacion := 'Preguntas de la ficha guardadas'; RETURN;
      END IF;
      notificacion := 'Indique qué parte guarda';
    END $procedure$;

    -- ---------------------------------------------------------------- entregas de documentos
    CREATE PROCEDURE peregrinaciones.p_gestion_entrega(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      e peregrinaciones.entregas%ROWTYPE;
      i peregrinaciones.inscripciones%ROWTYPE;
      r peregrinaciones.requisitos%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      v_sig varchar;
      v_venc date;
    BEGIN
      SELECT x.* INTO e FROM peregrinaciones.entregas x JOIN peregrinaciones.inscripciones y ON y.id_inscripcion = x.id_inscripcion JOIN peregrinaciones.viajes w ON w.id_viaje = y.id_viaje
       WHERE x.id_entrega = NULLIF(j ->> 'id', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF x;
      SELECT y.* INTO i FROM peregrinaciones.inscripciones y JOIN peregrinaciones.viajes w ON w.id_viaje = y.id_viaje
       WHERE y.id_inscripcion = COALESCE(e.id_inscripcion, NULLIF(j ->> 'id_inscripcion', '')::integer) AND w.id_parroquia = workflow.f_ctx_parroquia();
      SELECT * INTO r FROM peregrinaciones.requisitos WHERE id_requisito = COALESCE(e.id_requisito, NULLIF(j ->> 'id_requisito', '')::integer) AND id_viaje = i.id_viaje;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = i.id_viaje;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(e.estado, 'INICIAL'), v_tr, 'ENTREGAS_DOCUMENTO');
      IF i.id_inscripcion IS NULL OR r.id_requisito IS NULL OR v_sig IS NULL OR (e.id_entrega IS NULL) <> (v_tr = 'SUBIR_DOCUMENTO') THEN ${DENEGADO} END IF;
      -- Sube el propio participante o el equipo por él; revisan el organizador y el coordinador de su delegación.
      IF NOT (v_tr = 'SUBIR_DOCUMENTO' AND i.id_usuario = workflow.f_ctx_usuario())
         AND NOT (peregrinaciones.f_rol_en(v.id_viaje) <> 'AGENCIA' AND peregrinaciones.f_maneja_delegacion(v.id_viaje, i.id_delegacion)) THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_solo_consulta(v.id_viaje) THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;

      IF v_tr = 'SUBIR_DOCUMENTO' THEN
        IF i.estado <> 'INSCRITA' OR NOT peregrinaciones.f_aplica(r.id_requisito, i.id_inscripcion) THEN notificacion := 'Este documento no se le pide a esta persona'; RETURN; END IF;
        IF NULLIF(j ->> 'archivo', '') IS NULL THEN notificacion := 'Suba el archivo del documento'; RETURN; END IF;
        IF length(COALESCE(j ->> 'nota', '')) > 300 THEN notificacion := 'La nota puede tener hasta 300 caracteres'; RETURN; END IF;
        IF r.pide_vencimiento THEN
          IF NOT ${fechaValida("j ->> 'vencimiento'")} THEN notificacion := 'Indique la fecha de vencimiento del documento'; RETURN; END IF;
          BEGIN v_venc := (j ->> 'vencimiento')::date; EXCEPTION WHEN OTHERS THEN notificacion := 'Revise la fecha de vencimiento'; RETURN; END;
          IF v_venc < current_date THEN notificacion := 'El documento ya está vencido: la fecha de vencimiento va desde hoy'; RETURN; END IF;
        END IF;
        UPDATE peregrinaciones.entregas SET estado = 'REEMPLAZADO', transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_requisito = r.id_requisito AND id_inscripcion = i.id_inscripcion AND estado IN ('ENVIADO', 'APROBADO');
        INSERT INTO peregrinaciones.entregas (id_requisito, id_inscripcion, archivo, tipo_archivo, vencimiento, nota, estado, transaccion, id_creado_por)
        VALUES (r.id_requisito, i.id_inscripcion, j ->> 'archivo', COALESCE(NULLIF(j ->> 'tipo_archivo', ''), 'application/octet-stream'), v_venc, NULLIF(btrim(j ->> 'nota'), ''),
                v_sig, v_tr, workflow.f_ctx_usuario())
        RETURNING id_entrega INTO datoadicional;
        correcto := true; codigoresultado := 200;
        notificacion := 'Documento enviado: lo revisará la organización'
                        || CASE WHEN v_venc < v.fecha_regreso THEN format('. Atención: vence el %s, antes del regreso del viaje', to_char(v_venc, 'DD/MM/YYYY')) ELSE '' END;
        RETURN;
      END IF;

      IF v_tr = 'RECHAZAR_DOCUMENTO' AND length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
      UPDATE peregrinaciones.entregas SET estado = v_sig, transaccion = v_tr, motivo = CASE WHEN v_tr = 'RECHAZAR_DOCUMENTO' THEN btrim(j ->> 'motivo') END,
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_entrega = e.id_entrega;
      datoadicional := e.id_entrega; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'APROBAR_DOCUMENTO' THEN 'Documento aprobado' ELSE 'Documento rechazado: la persona verá el motivo' END;
    END $procedure$;

    -- ---------------------------------------------------------------- ficha médica y respuestas
    CREATE PROCEDURE peregrinaciones.p_gestion_ficha(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      i peregrinaciones.inscripciones%ROWTYPE;
      v_usuario integer;
      v_version integer;
      d jsonb;
      c jsonb;
      p record;
      v_resp jsonb := '{}'::jsonb;
      v_val text;
      k integer := 0;
    BEGIN
      IF v_p IS NULL OR NOT peregrinaciones.f_habilitado() THEN ${DENEGADO} END IF;
      -- Sin inscripción, es el participante con su propia ficha; con inscripción, la persona misma o el equipo por ella.
      IF NULLIF(j ->> 'id_inscripcion', '') IS NOT NULL THEN
        SELECT y.* INTO i FROM peregrinaciones.inscripciones y JOIN peregrinaciones.viajes w ON w.id_viaje = y.id_viaje
         WHERE y.id_inscripcion = (j ->> 'id_inscripcion')::integer AND w.id_parroquia = v_p AND y.estado = 'INSCRITA';
        IF i.id_inscripcion IS NULL OR NOT (i.id_usuario = workflow.f_ctx_usuario()
             OR (peregrinaciones.f_rol_en(i.id_viaje) <> 'AGENCIA' AND peregrinaciones.f_maneja_delegacion(i.id_viaje, i.id_delegacion))) THEN ${DENEGADO} END IF;
        IF peregrinaciones.f_solo_consulta(i.id_viaje) THEN notificacion := peregrinaciones.f_motivo_consulta(i.id_viaje); RETURN; END IF;
        v_usuario := i.id_usuario;
      ELSIF v_tr = 'GUARDAR_FICHA' AND EXISTS (SELECT 1 FROM peregrinaciones.inscripciones y JOIN peregrinaciones.viajes w ON w.id_viaje = y.id_viaje
                                                WHERE y.id_usuario = workflow.f_ctx_usuario() AND w.id_parroquia = v_p AND y.estado = 'INSCRITA') THEN
        v_usuario := workflow.f_ctx_usuario();
      ELSE ${DENEGADO}
      END IF;
      v_version := parroquia.f_version_escritura(v_p);

      IF v_tr = 'GUARDAR_FICHA' THEN
        IF NULLIF(j ->> 'grupo_sanguineo', '') IS NOT NULL AND NOT ${enClas('GRUPO_SANGUINEO', "(j ->> 'grupo_sanguineo')::integer")} THEN notificacion := 'Elija el grupo sanguíneo de la lista'; RETURN; END IF;
        IF length(COALESCE(j ->> 'alergias', '')) > 1000 OR length(COALESCE(j ->> 'enfermedades', '')) > 1000 OR length(COALESCE(j ->> 'medicamentos', '')) > 1000
           OR length(COALESCE(j ->> 'observaciones', '')) > 1000 THEN notificacion := 'Cada campo puede tener hasta 1.000 caracteres'; RETURN; END IF;
        IF length(COALESCE(j ->> 'seguro', '')) > 200 THEN notificacion := 'El seguro médico puede tener hasta 200 caracteres'; RETURN; END IF;
        IF jsonb_typeof(COALESCE(j -> 'contactos', '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(j -> 'contactos', '[]'::jsonb)) > 3 THEN notificacion := 'Puede registrar hasta 3 contactos de emergencia'; RETURN; END IF;
        FOR c IN SELECT * FROM jsonb_array_elements(COALESCE(j -> 'contactos', '[]'::jsonb)) LOOP
          k := k + 1;
          IF length(btrim(COALESCE(c ->> 'nombre', ''))) NOT BETWEEN 3 AND 120 THEN notificacion := format('Contacto %s: indique el nombre', k); RETURN; END IF;
          IF NOT ${enClas('PARENTESCO', "NULLIF(c ->> 'parentesco', '')::integer")} THEN notificacion := format('Contacto %s: elija el parentesco', k); RETURN; END IF;
          IF NOT COALESCE(parametricas.f_telefono_valido(c ->> 'celular'), false) THEN notificacion := format('Contacto %s: el celular debe tener 8 dígitos y no iniciar en 0', k); RETURN; END IF;
        END LOOP;
        d := jsonb_build_object('grupo_sanguineo', NULLIF(j ->> 'grupo_sanguineo', '')::integer, 'alergias', NULLIF(btrim(j ->> 'alergias'), ''), 'enfermedades', NULLIF(btrim(j ->> 'enfermedades'), ''),
               'medicamentos', NULLIF(btrim(j ->> 'medicamentos'), ''), 'seguro', NULLIF(btrim(j ->> 'seguro'), ''), 'observaciones', NULLIF(btrim(j ->> 'observaciones'), ''),
               'contactos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('nombre', btrim(c2 ->> 'nombre'), 'parentesco', (c2 ->> 'parentesco')::integer, 'celular', btrim(c2 ->> 'celular'))), '[]'::jsonb)
                               FROM jsonb_array_elements(COALESCE(j -> 'contactos', '[]'::jsonb)) c2));
        IF v_usuario IS NOT NULL THEN
          INSERT INTO peregrinaciones.fichas (id_usuario, id_parroquia_clave, version_clave, datos_cif, id_modificado_por)
          VALUES (v_usuario, v_p, v_version, ${cifrar('d::text', 'v_p', 'v_version')}, workflow.f_ctx_usuario())
          ON CONFLICT (id_usuario) DO UPDATE SET id_parroquia_clave = EXCLUDED.id_parroquia_clave, version_clave = EXCLUDED.version_clave, datos_cif = EXCLUDED.datos_cif,
                                                 id_modificado_por = EXCLUDED.id_modificado_por, fecha_modificado = now();
        ELSE
          INSERT INTO peregrinaciones.fichas (id_inscripcion, id_parroquia_clave, version_clave, datos_cif, id_modificado_por)
          VALUES (i.id_inscripcion, v_p, v_version, ${cifrar('d::text', 'v_p', 'v_version')}, workflow.f_ctx_usuario())
          ON CONFLICT (id_inscripcion) DO UPDATE SET id_parroquia_clave = EXCLUDED.id_parroquia_clave, version_clave = EXCLUDED.version_clave, datos_cif = EXCLUDED.datos_cif,
                                                     id_modificado_por = EXCLUDED.id_modificado_por, fecha_modificado = now();
        END IF;
        correcto := true; codigoresultado := 200; datoadicional := COALESCE(i.id_inscripcion, 0);
        notificacion := CASE WHEN v_usuario IS NOT NULL THEN 'Ficha médica guardada: sirve también para otros viajes' ELSE 'Ficha médica guardada' END; RETURN;
      END IF;

      IF v_tr = 'GUARDAR_RESPUESTAS' THEN
        IF i.id_inscripcion IS NULL THEN ${DENEGADO} END IF;
        FOR p IN SELECT * FROM peregrinaciones.preguntas WHERE id_viaje = i.id_viaje AND estado = 'ACTIVA' ORDER BY orden LOOP
          v_val := NULLIF(btrim(j -> 'respuestas' ->> p.id_pregunta::text), '');
          IF v_val IS NULL AND p.obligatoria THEN notificacion := format('Responda: %s', p.texto); RETURN; END IF;
          IF v_val IS NOT NULL AND p.tipo = 'SI_NO' AND v_val NOT IN ('SI', 'NO') THEN notificacion := format('Responda sí o no: %s', p.texto); RETURN; END IF;
          IF v_val IS NOT NULL AND p.tipo = 'OPCION' AND NOT (v_val = ANY (p.opciones)) THEN notificacion := format('Elija una opción: %s', p.texto); RETURN; END IF;
          IF length(COALESCE(v_val, '')) > 1000 THEN notificacion := format('La respuesta puede tener hasta 1.000 caracteres: %s', p.texto); RETURN; END IF;
          IF v_val IS NOT NULL THEN v_resp := v_resp || jsonb_build_object(p.id_pregunta::text, v_val); END IF;
        END LOOP;
        INSERT INTO peregrinaciones.respuestas (id_inscripcion, version_clave, datos_cif, id_modificado_por)
        VALUES (i.id_inscripcion, v_version, ${cifrar('v_resp::text', 'v_p', 'v_version')}, workflow.f_ctx_usuario())
        ON CONFLICT (id_inscripcion) DO UPDATE SET version_clave = EXCLUDED.version_clave, datos_cif = EXCLUDED.datos_cif, id_modificado_por = EXCLUDED.id_modificado_por, fecha_modificado = now();
        correcto := true; codigoresultado := 200; datoadicional := i.id_inscripcion; notificacion := 'Respuestas guardadas'; RETURN;
      END IF;
      ${DENEGADO}
    END $procedure$;

    -- ---------------------------------------------------------------- reuniones
    CREATE PROCEDURE peregrinaciones.p_gestion_reunion(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      r peregrinaciones.reuniones%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      v_sig varchar;
      v_alcance varchar;
      v_del integer;
      v_fecha date;
      v_ini time;
      v_fin time;
    BEGIN
      SELECT x.* INTO r FROM peregrinaciones.reuniones x JOIN peregrinaciones.viajes w ON w.id_viaje = x.id_viaje
       WHERE x.id_reunion = NULLIF(j ->> 'id', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF x;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = COALESCE(r.id_viaje, NULLIF(j ->> 'id_viaje', '')::integer) AND id_parroquia = workflow.f_ctx_parroquia();
      IF v.id_viaje IS NULL OR (r.id_reunion IS NULL) <> (v_tr = 'CREAR_REUNION') THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_solo_consulta(v.id_viaje) THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;
      -- Quien la maneja: la de todo el viaje, el organizador; la de una delegación, también su coordinador (antes y después del cambio).
      IF r.id_reunion IS NOT NULL AND NOT peregrinaciones.f_maneja_reunion(v.id_viaje, r.alcance, r.id_delegacion) THEN ${DENEGADO} END IF;

      IF v_tr IN ('CREAR_REUNION', 'EDITAR_REUNION') THEN
        v_alcance := COALESCE(NULLIF(j ->> 'alcance', ''), 'VIAJE');
        v_del := CASE WHEN v_alcance = 'DELEGACION' THEN NULLIF(j ->> 'id_delegacion', '')::integer END;
        IF v_alcance NOT IN ('VIAJE', 'DELEGACION') THEN notificacion := 'Elija para quién es la reunión'; RETURN; END IF;
        IF v_alcance = 'DELEGACION' AND NOT EXISTS (SELECT 1 FROM peregrinaciones.delegaciones WHERE id_delegacion = v_del AND id_viaje = v.id_viaje AND estado = 'ACTIVA') THEN
          notificacion := 'Elija la delegación'; RETURN;
        END IF;
        IF NOT peregrinaciones.f_maneja_reunion(v.id_viaje, v_alcance, v_del) THEN ${DENEGADO} END IF;
        IF length(btrim(COALESCE(j ->> 'titulo', ''))) NOT BETWEEN 3 AND 160 THEN notificacion := 'Indique el tema de la reunión'; RETURN; END IF;
        IF length(COALESCE(j ->> 'descripcion', '')) > 2000 THEN notificacion := 'El detalle puede tener hasta 2.000 caracteres'; RETURN; END IF;
        IF COALESCE(j ->> 'modalidad', '') NOT IN ('PRESENCIAL', 'VIRTUAL') THEN notificacion := 'Elija si es presencial o virtual'; RETURN; END IF;
        IF NOT ${fechaValida("j ->> 'fecha'")} THEN notificacion := 'Indique la fecha'; RETURN; END IF;
        BEGIN
          v_fecha := (j ->> 'fecha')::date;
          v_ini := NULLIF(j ->> 'hora_inicio', '')::time;
          v_fin := NULLIF(j ->> 'hora_fin', '')::time;
        EXCEPTION WHEN OTHERS THEN notificacion := 'Revise la fecha y las horas'; RETURN;
        END;
        IF v_fecha NOT BETWEEN v.fecha_creado::date AND v.fecha_regreso THEN
          notificacion := format('La fecha va desde que se creó el viaje (%s) hasta el regreso (%s)', to_char(v.fecha_creado, 'DD/MM/YYYY'), to_char(v.fecha_regreso, 'DD/MM/YYYY')); RETURN;
        END IF;
        IF v_ini IS NOT NULL AND v_fin IS NOT NULL AND v_fin <= v_ini THEN notificacion := 'La hora de fin debe ser después de la de inicio'; RETURN; END IF;
        IF length(COALESCE(j ->> 'lugar', '')) > 200 THEN notificacion := 'El lugar puede tener hasta 200 caracteres'; RETURN; END IF;
        IF NULLIF(btrim(j ->> 'enlace'), '') IS NOT NULL AND (btrim(j ->> 'enlace') !~* '^https?://[^ ]+$' OR length(j ->> 'enlace') > 500) THEN notificacion := 'El enlace debe empezar con https://'; RETURN; END IF;
        IF v_tr = 'CREAR_REUNION' THEN
          INSERT INTO peregrinaciones.reuniones (id_viaje, alcance, id_delegacion, titulo, descripcion, modalidad, fecha, hora_inicio, hora_fin, lugar, enlace, controla_asistencia, estado, transaccion, id_creado_por)
          VALUES (v.id_viaje, v_alcance, v_del, btrim(j ->> 'titulo'), NULLIF(btrim(j ->> 'descripcion'), ''), j ->> 'modalidad', v_fecha, v_ini, v_fin, NULLIF(btrim(j ->> 'lugar'), ''),
                  NULLIF(btrim(j ->> 'enlace'), ''), COALESCE((j ->> 'controla_asistencia')::boolean, false), CASE WHEN v_fecha < current_date THEN 'REALIZADA' ELSE 'PROGRAMADA' END,
                  v_tr, workflow.f_ctx_usuario())
          RETURNING id_reunion INTO datoadicional;
          correcto := true; codigoresultado := CASE WHEN v_fecha >= current_date THEN 201 ELSE 200 END;
          notificacion := CASE WHEN v_fecha < current_date THEN 'Reunión registrada: anote sus acuerdos' ELSE 'Reunión programada: se avisa por correo a los participantes' END; RETURN;
        END IF;
        UPDATE peregrinaciones.reuniones SET alcance = v_alcance, id_delegacion = v_del, titulo = btrim(j ->> 'titulo'), descripcion = NULLIF(btrim(j ->> 'descripcion'), ''), modalidad = j ->> 'modalidad',
               fecha = v_fecha, hora_inicio = v_ini, hora_fin = v_fin, lugar = NULLIF(btrim(j ->> 'lugar'), ''), enlace = NULLIF(btrim(j ->> 'enlace'), ''),
               controla_asistencia = COALESCE((j ->> 'controla_asistencia')::boolean, false), transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_reunion = r.id_reunion;
        datoadicional := r.id_reunion; correcto := true; codigoresultado := 200; notificacion := 'Reunión guardada'; RETURN;
      END IF;

      v_sig := workflow.f_obtener_siguiente_estado(r.estado, v_tr, 'REUNIONES_VIAJE');
      IF v_sig IS NULL THEN ${DENEGADO} END IF;
      IF v_tr = 'REGISTRAR_ACUERDOS' THEN
        IF r.fecha > current_date THEN notificacion := 'Los acuerdos se registran el día de la reunión o después'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'acuerdos', ''))) NOT BETWEEN 3 AND 5000 THEN notificacion := 'Escriba los acuerdos (hasta 5.000 caracteres)'; RETURN; END IF;
        UPDATE peregrinaciones.reuniones SET acuerdos = btrim(j ->> 'acuerdos'), estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_reunion = r.id_reunion;
        datoadicional := r.id_reunion; correcto := true; codigoresultado := 200; notificacion := 'Acuerdos guardados: los participantes los ven en su peregrinación'; RETURN;
      END IF;
      IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
      UPDATE peregrinaciones.reuniones SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_reunion = r.id_reunion;
      datoadicional := r.id_reunion; correcto := true; codigoresultado := 200; notificacion := 'Reunión cancelada';
    END $procedure$;

    -- Asistencia: el equipo marca a varios (desde el día de la reunión); el participante se marca presente el mismo día.
    CREATE PROCEDURE peregrinaciones.p_marcar_asistencia(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      r peregrinaciones.reuniones%ROWTYPE;
      i peregrinaciones.inscripciones%ROWTYPE;
      x jsonb;
    BEGIN
      IF j ->> 'transaccion' <> 'MARCAR_ASISTENCIA' THEN ${DENEGADO} END IF;
      SELECT y.* INTO r FROM peregrinaciones.reuniones y JOIN peregrinaciones.viajes w ON w.id_viaje = y.id_viaje
       WHERE y.id_reunion = NULLIF(j ->> 'id', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF y;
      IF r.id_reunion IS NULL OR NOT r.controla_asistencia OR r.estado = 'CANCELADA' THEN notificacion := 'Esta reunión no controla asistencia'; RETURN; END IF;
      IF peregrinaciones.f_solo_consulta(r.id_viaje) THEN notificacion := peregrinaciones.f_motivo_consulta(r.id_viaje); RETURN; END IF;

      IF COALESCE((j ->> 'propia')::boolean, false) THEN
        SELECT * INTO i FROM peregrinaciones.inscripciones WHERE id_viaje = r.id_viaje AND id_usuario = workflow.f_ctx_usuario() AND estado = 'INSCRITA';
        IF i.id_inscripcion IS NULL OR NOT peregrinaciones.f_le_toca(r, i.id_delegacion) THEN ${DENEGADO} END IF;
        IF r.fecha <> current_date THEN notificacion := 'La asistencia se marca el día de la reunión'; RETURN; END IF;
        INSERT INTO peregrinaciones.asistencias (id_reunion, id_inscripcion, presente, origen, id_marcado_por) VALUES (r.id_reunion, i.id_inscripcion, true, 'PARTICIPANTE', workflow.f_ctx_usuario())
        ON CONFLICT (id_reunion, id_inscripcion) DO UPDATE SET presente = true, origen = 'PARTICIPANTE', id_marcado_por = EXCLUDED.id_marcado_por, fecha_marcado = now();
        correcto := true; codigoresultado := 200; datoadicional := r.id_reunion; notificacion := 'Asistencia registrada'; RETURN;
      END IF;

      IF NOT peregrinaciones.f_maneja_reunion(r.id_viaje, r.alcance, r.id_delegacion) THEN ${DENEGADO} END IF;
      IF r.fecha > current_date THEN notificacion := 'La asistencia se marca desde el día de la reunión'; RETURN; END IF;
      IF jsonb_typeof(COALESCE(j -> 'lista', '[]'::jsonb)) <> 'array' THEN notificacion := 'Indique la asistencia'; RETURN; END IF;
      FOR x IN SELECT * FROM jsonb_array_elements(j -> 'lista') LOOP
        IF NOT EXISTS (SELECT 1 FROM peregrinaciones.inscripciones y WHERE y.id_inscripcion = NULLIF(x ->> 'id_inscripcion', '')::integer AND y.id_viaje = r.id_viaje
                         AND y.estado = 'INSCRITA' AND peregrinaciones.f_le_toca(r, y.id_delegacion)) THEN ${DENEGADO} END IF;
        INSERT INTO peregrinaciones.asistencias (id_reunion, id_inscripcion, presente, origen, id_marcado_por)
        VALUES (r.id_reunion, (x ->> 'id_inscripcion')::integer, COALESCE((x ->> 'presente')::boolean, false), 'EQUIPO', workflow.f_ctx_usuario())
        ON CONFLICT (id_reunion, id_inscripcion) DO UPDATE SET presente = EXCLUDED.presente, origen = 'EQUIPO', id_marcado_por = EXCLUDED.id_marcado_por, fecha_marcado = now();
      END LOOP;
      correcto := true; codigoresultado := 200; datoadicional := r.id_reunion; notificacion := 'Asistencia guardada';
    END $procedure$;
  `);
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    DROP PROCEDURE peregrinaciones.p_marcar_asistencia(text, boolean, text, integer, integer), peregrinaciones.p_gestion_reunion(text, boolean, text, integer, integer),
      peregrinaciones.p_gestion_ficha(text, boolean, text, integer, integer), peregrinaciones.p_gestion_entrega(text, boolean, text, integer, integer),
      peregrinaciones.p_gestion_preparacion(text, boolean, text, integer, integer);
    DROP FUNCTION peregrinaciones.f_avisos_documentos(), peregrinaciones.f_aviso_reunion(integer), peregrinaciones.f_archivo_entrega(integer), peregrinaciones.f_mi_preparacion(),
      peregrinaciones.f_mi_ficha(), peregrinaciones.f_ficha_inscrito(integer), peregrinaciones.f_preparacion(integer), peregrinaciones.f_maneja_reunion(integer, text, integer),
      peregrinaciones.f_le_toca(peregrinaciones.reuniones, integer), peregrinaciones.f_ficha_legible(jsonb), peregrinaciones.f_respuestas_de(integer), peregrinaciones.f_ficha_de(integer),
      peregrinaciones.f_preguntas_json(integer), peregrinaciones.f_requisitos_json(integer), peregrinaciones.f_documento(integer, integer), peregrinaciones.f_aplica(integer, integer),
      peregrinaciones.f_edad(integer, date), peregrinaciones.f_fichas_recifrar(integer, integer, integer, integer), peregrinaciones.f_fichas_pendientes(integer, integer);
    DELETE FROM parroquia.registro_cifrado WHERE recurso = 'FICHAS_VIAJE';
    DROP TABLE peregrinaciones.asistencias, peregrinaciones.reuniones, peregrinaciones.respuestas, peregrinaciones.preguntas, peregrinaciones.fichas, peregrinaciones.entregas,
      peregrinaciones.requisito_inscritos, peregrinaciones.requisitos;
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')}) OR (tabla = 'VIAJES' AND transaccion = 'CONFIGURAR_PREPARACION');
    DELETE FROM workflow.wf_transiciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')}) OR (tabla = 'VIAJES' AND transaccion = 'CONFIGURAR_PREPARACION');
    UPDATE peregrinaciones.viajes SET transaccion = 'EDITAR_VIAJE' WHERE transaccion = 'CONFIGURAR_PREPARACION';
    DELETE FROM workflow.wf_transacciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')}) OR (tabla = 'VIAJES' AND transaccion = 'CONFIGURAR_PREPARACION');
    DELETE FROM workflow.wf_estados WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_tablas WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    ${Object.keys(CLASIFICADORES).map((c) => `DELETE FROM parametricas.par_clasificador WHERE id_padre = (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo = ${q(c)} AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo = ${q(c)} AND id_padre IS NULL;`).join('\n    ')}
    DELETE FROM parametricas.par_configuracion WHERE clave = 'MAYORIA_EDAD';
  `);
};
