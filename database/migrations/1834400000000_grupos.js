// Fase 9 (3): grupos parroquiales (módulo 3.11), en el módulo adicional "Grupos parroquiales".
//
// Grupos (coro, lectores, monitores, catequistas, jóvenes...) con los servicios litúrgicos que pueden hacer. Miembros
// elegidos de los feligreses, con su rol en el grupo y sus aptitudes; un miembro puede vincularse a un usuario. El
// coordinador o subcoordinador con usuario es responsable: maneja los miembros de su grupo y le asigna servicios.
// El párroco, el administrador y la secretaría crean los grupos y manejan todos.
//
// Servicios litúrgicos: a una misa programada se le asigna qué grupo hace cada servicio (cantos, lecturas,
// monitoreo...). El grupo se organiza por su cuenta. Se ve en la misa y los miembros con usuario ven sus próximos
// servicios en el Inicio.
//
// También: el grupo a cargo de un ambiente (módulo de inmuebles) y los catequistas primero al elegir responsables de
// un grupo de catequesis.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, grupos, misas, bienes, comun, parroquia, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const AUD = `id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz`;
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

const PARCHES = [
  ['misas.f_detalle(integer)', [[`'motivo', m.motivo, 'estado', m.estado,`, `'servicios', grupos.f_servicios_misa(m.id_misa), 'motivo', m.motivo, 'estado', m.estado,`]]],
  ['bienes.p_gestion_ambiente(text,boolean,text,integer,integer)', [
    [`        IF a.id_ambiente IS NULL THEN
          INSERT INTO bienes.ambientes`, `        IF NULLIF(j ->> 'id_grupo', '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM grupos.grupos WHERE id_grupo = (j ->> 'id_grupo')::integer AND id_parroquia = v_p AND estado = 'ACTIVO') THEN
          notificacion := 'Elija un grupo habilitado'; RETURN;
        END IF;
        IF a.id_ambiente IS NULL THEN
          INSERT INTO bienes.ambientes`],
    [`        correcto := true; codigoresultado := 200; notificacion := 'Ambiente guardado'; RETURN;`,
      `        UPDATE bienes.ambientes SET id_grupo = NULLIF(j ->> 'id_grupo', '')::integer WHERE id_ambiente = datoadicional;
        correcto := true; codigoresultado := 200; notificacion := 'Ambiente guardado'; RETURN;`]]],
  ['bienes.f_inmueble(integer)', [[`'activos', (SELECT count(*) FROM bienes.activos x WHERE x.id_ambiente = a.id_ambiente AND x.estado = 'ACTIVO'))`,
    `'activos', (SELECT count(*) FROM bienes.activos x WHERE x.id_ambiente = a.id_ambiente AND x.estado = 'ACTIVO'), 'grupo', (SELECT g.nombre FROM grupos.grupos g WHERE g.id_grupo = a.id_grupo))`]]],
  ['bienes.f_parametros()', [[`'nuevo_inmueble',`, `'grupos', grupos.f_opciones(), 'nuevo_inmueble',`]]],
  ['catequesis.f_parametros()', [[`jsonb_build_object('id', u.id_usuario, 'nombre', u.nombres || ' ' || u.apellidos) ORDER BY u.nombres`,
    `jsonb_build_object('id', u.id_usuario, 'nombre', u.nombres || ' ' || u.apellidos, 'descripcion', CASE WHEN grupos.f_es_catequista(u.id_usuario) THEN 'Catequista' END) ORDER BY NOT grupos.f_es_catequista(u.id_usuario), u.nombres`]]],
];

const CLASIFICADORES = {
  TIPO_GRUPO: ['Tipos de grupo parroquial', [['CORO', 'Coro'], ['LECTORES', 'Lectores'], ['MONITORES', 'Monitores'], ['CATEQUISTAS', 'Catequistas', { catequistas: true }],
    ['MINISTROS', 'Ministros de la comunión'], ['ACOLITOS', 'Acólitos y monaguillos'], ['JOVENES', 'Grupo juvenil'], ['ORACION', 'Grupo de oración'],
    ['PASTORAL_SOCIAL', 'Pastoral social'], ['OTRO', 'Otro']]],
  SERVICIO_LITURGICO: ['Servicios litúrgicos', [['CANTOS', 'Cantos'], ['LECTURAS', 'Lecturas'], ['MONITOREO', 'Monitoreo'], ['ACOLITOS', 'Acólitos'],
    ['COMUNION', 'Distribución de la comunión'], ['ACOGIDA', 'Acogida y colecta']]],
  ROL_GRUPO: ['Roles dentro de un grupo', [['COORDINADOR', 'Coordinador', { responsable: true }], ['SUBCOORDINADOR', 'Subcoordinador', { responsable: true }],
    ['SECRETARIO', 'Secretario'], ['TESORERO', 'Tesorero'], ['MIEMBRO', 'Miembro']]],
  APTITUD_MIEMBRO: ['Aptitudes de los miembros', [['CANTO', 'Canto'], ['INSTRUMENTO', 'Toca un instrumento'], ['LECTURA', 'Lectura en público'], ['ANIMACION', 'Animación'],
    ['CATEQUESIS', 'Catequesis'], ['LOGISTICA', 'Logística'], ['DISENO', 'Diseño y redes sociales'], ['OTRA', 'Otra']]],
};

const G = 'GRUPOS_GESTION';
const TABLAS = {
  GRUPOS: ['grupos', 'Grupos parroquiales', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVO', 'Activo', 'exito'], ['INACTIVO', 'Inactivo', 'neutro']], [
    ['CREAR_GRUPO', 'Nuevo grupo', 'group_add', [['INICIAL', 'ACTIVO']], G], ['EDITAR_GRUPO', 'Editar', 'edit', [['ACTIVO', 'ACTIVO']], G],
    ['INHABILITAR_GRUPO', 'Inhabilitar', 'block', [['ACTIVO', 'INACTIVO']], G], ['HABILITAR_GRUPO', 'Habilitar', 'check_circle', [['INACTIVO', 'ACTIVO']], G]]],
};
const flujo = () => Object.entries(TABLAS).map(([tabla, [nombre, desc, estados, trs]]) => `
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion, modulo_comercial) VALUES (${q(tabla)}, 'GRUPOS', 'grupos', ${q(nombre)}, ${q(desc)}, 'GRUPOS');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ${estados.map(([e, d, t], i) => `(${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i})`).join(', ')};
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ${trs.map(([t, d, i], k) => `(${q(tabla)}, ${q(t)}, ${q(d)}, ${q(i)}, ${k + 1})`).join(', ')};
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ${trs.flatMap(([t, , , pasos]) => pasos.map(([a, b]) => `(${q(tabla)}, ${q(a)}, ${q(t)}, ${q(b)})`)).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ${trs.map(([t, , , , r]) => `(${q(r)}, ${q(tabla)}, ${q(t)})`).join(', ')};`).join('\n');

const acciones = (tabla, estado) => `(SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('${tabla}', ${estado}) a)`;
const nombreClas = (col) => `(SELECT c.nombre FROM parametricas.par_clasificador c WHERE c.id_clasificador = ${col})`;
const nombresClas = (col) => `(SELECT string_agg(c.nombre, ', ' ORDER BY c.orden) FROM parametricas.par_clasificador c WHERE c.id_clasificador = ANY (${col}))`;
const enGrupo = (grupo, valor) => `EXISTS (SELECT 1 FROM parametricas.f_clasificador('${grupo}') c WHERE c.id = ${valor})`;
const listaValida = (grupo, campo) => `NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(j -> '${campo}', '[]'::jsonb)) y
                    WHERE y !~ '^[0-9]{1,9}$' OR NOT ${enGrupo(grupo, 'y::integer')})`;
const arreglo = (campo) => `ARRAY(SELECT DISTINCT y::integer FROM jsonb_array_elements_text(COALESCE(j -> '${campo}', '[]'::jsonb)) y ORDER BY 1)`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    CREATE SCHEMA grupos;
    GRANT USAGE ON SCHEMA grupos TO pc_app;
    INSERT INTO workflow.wf_modulos (modulo, nombre, descripcion, icono, orden) VALUES ('GRUPOS', 'Grupos', 'Grupos parroquiales, sus miembros y servicios litúrgicos', 'groups', 10);
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES
      ('GRUPOS_CONSULTA', 'GRUPOS', 'Ve los grupos parroquiales'), ('GRUPOS_GESTION', 'GRUPOS', 'Crea grupos y maneja todos');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado)
    SELECT perfil, 'GRUPOS_CONSULTA', true FROM workflow.wf_perfiles WHERE ambito = 'PARROQUIA' AND perfil <> 'TRANSCRIPTOR'
    UNION ALL SELECT x, 'GRUPOS_GESTION', true FROM unnest(ARRAY['PARROCO', 'ADMINISTRADOR', 'SECRETARIA']) x;

    CREATE TABLE grupos.grupos (
      id_grupo integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      nombre varchar(120) NOT NULL,
      descripcion varchar(1000),
      horario varchar(120),
      servicios integer[] NOT NULL DEFAULT '{}',
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE UNIQUE INDEX ux_grupos_nombre ON grupos.grupos (id_parroquia, lower(nombre)) WHERE estado = 'ACTIVO';

    CREATE TABLE grupos.miembros (
      id_miembro integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_grupo integer NOT NULL REFERENCES grupos.grupos (id_grupo),
      id_persona integer NOT NULL REFERENCES comun.personas (id_persona),
      rol integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      aptitudes integer[] NOT NULL DEFAULT '{}',
      id_usuario integer REFERENCES workflow.wf_usuario (id_usuario),
      estado varchar(20) NOT NULL CHECK (estado IN ('ACTIVO', 'RETIRADO')),
      transaccion varchar(50),
      ${AUD}
    );
    CREATE UNIQUE INDEX ux_miembros_persona ON grupos.miembros (id_grupo, id_persona) WHERE estado = 'ACTIVO';
    CREATE INDEX ix_miembros_usuario ON grupos.miembros (id_usuario) WHERE estado = 'ACTIVO';

    CREATE TABLE grupos.servicios_misa (
      id_servicio integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_misa integer NOT NULL REFERENCES misas.misas (id_misa) ON DELETE CASCADE,
      servicio integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      id_grupo integer NOT NULL REFERENCES grupos.grupos (id_grupo),
      ${AUD},
      UNIQUE (id_misa, servicio)
    );

    ALTER TABLE bienes.ambientes ADD COLUMN id_grupo integer REFERENCES grupos.grupos (id_grupo);
    REVOKE ALL ON ALL TABLES IN SCHEMA grupos FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON grupos.grupos FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_grupo');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON grupos.miembros FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_miembro');
  `);

  for (const [grupo, [nombre, hijos]] of Object.entries(CLASIFICADORES)) {
    pgm.sql(`INSERT INTO parametricas.par_clasificador (codigo, nombre, transaccion) VALUES (${q(grupo)}, ${q(nombre)}, 'CREAR_CLASIFICADOR');`);
    hijos.forEach(([c, nm, atr], i) => pgm.sql(`INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, transaccion)
      SELECT id_clasificador, ${q(c)}, ${q(nm)}, ${i + 1}, ${q(JSON.stringify(atr ?? {}))}::jsonb, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = ${q(grupo)} AND id_padre IS NULL;`));
  }

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- permisos
    CREATE FUNCTION grupos.f_habilitado() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT workflow.f_ctx_parroquia() IS NOT NULL AND empresa.f_modulo_habilitado('GRUPOS') $$;

    CREATE FUNCTION grupos.f_ve() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT grupos.f_habilitado() AND workflow.f_tiene_rol('GRUPOS_CONSULTA') $$;

    -- Responsable: coordinador o subcoordinador activo, con usuario, del grupo.
    CREATE FUNCTION grupos.f_es_responsable(p_grupo integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT EXISTS (SELECT 1 FROM grupos.miembros m JOIN parametricas.par_clasificador r ON r.id_clasificador = m.rol
                      WHERE m.id_grupo = p_grupo AND m.estado = 'ACTIVO' AND m.id_usuario = workflow.f_ctx_usuario() AND (r.atributos ->> 'responsable')::boolean)
    $$;

    CREATE FUNCTION grupos.f_gestiona(p_grupo integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT grupos.f_ve() AND EXISTS (SELECT 1 FROM grupos.grupos g WHERE g.id_grupo = p_grupo AND g.id_parroquia = workflow.f_ctx_parroquia())
             AND (workflow.f_tiene_rol('GRUPOS_GESTION') OR grupos.f_es_responsable(p_grupo))
    $$;

    CREATE FUNCTION grupos.f_es_catequista(p_usuario integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT grupos.f_habilitado() AND EXISTS (SELECT 1 FROM grupos.miembros m JOIN grupos.grupos g ON g.id_grupo = m.id_grupo JOIN parametricas.par_clasificador t ON t.id_clasificador = g.tipo
                      WHERE m.id_usuario = p_usuario AND m.estado = 'ACTIVO' AND g.estado = 'ACTIVO' AND g.id_parroquia = workflow.f_ctx_parroquia() AND (t.atributos ->> 'catequistas')::boolean)
    $$;

    -- ---------------------------------------------------------------- consultas
    CREATE FUNCTION grupos.f_opciones() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.id_grupo, 'nombre', g.nombre, 'descripcion', ${nombreClas('g.tipo')}) ORDER BY g.nombre), '[]'::jsonb)
        FROM grupos.grupos g WHERE g.id_parroquia = workflow.f_ctx_parroquia() AND g.estado = 'ACTIVO' AND grupos.f_habilitado()
    $$;

    CREATE FUNCTION grupos.f_servicios_misa(p_misa integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('servicio', c.nombre, 'grupo', g.nombre) ORDER BY c.orden), '[]'::jsonb)
        FROM grupos.servicios_misa s JOIN grupos.grupos g ON g.id_grupo = s.id_grupo JOIN parametricas.par_clasificador c ON c.id_clasificador = s.servicio
       WHERE s.id_misa = p_misa AND grupos.f_habilitado()
    $$;

    CREATE FUNCTION grupos.f_parametros() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('puede_crear', workflow.f_obtener_siguiente_estado('INICIAL', 'CREAR_GRUPO', 'GRUPOS') IS NOT NULL, 'puede_todo', workflow.f_tiene_rol('GRUPOS_GESTION'),
        'clasificadores', (SELECT jsonb_object_agg(g, (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'codigo', c.codigo, 'atributos', c.atributos) ORDER BY c.orden), '[]'::jsonb)
                                                     FROM parametricas.f_clasificador(g) c))
                             FROM unnest(ARRAY['TIPO_GRUPO', 'SERVICIO_LITURGICO', 'ROL_GRUPO', 'APTITUD_MIEMBRO']) g),
        'usuarios', (SELECT COALESCE(jsonb_agg(DISTINCT jsonb_build_object('id', u.id_usuario, 'nombre', u.nombres || ' ' || u.apellidos, 'descripcion', u.correo)), '[]'::jsonb)
                       FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_usuario u ON u.id_usuario = pu.id_usuario
                      WHERE pu.id_parroquia = workflow.f_ctx_parroquia() AND pu.estado_wf = 'ACTIVO' AND pu.perfil <> 'TRANSCRIPTOR'))
       WHERE grupos.f_ve()
    $$;

    CREATE FUNCTION grupos.f_listar_grupos()
    RETURNS TABLE (id integer, tipo varchar, nombre varchar, horario varchar, servicios text, miembros bigint, responsables text, gestiona boolean,
                   estado varchar, estado_descripcion varchar, estado_tono varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT g.id_grupo, ${nombreClas('g.tipo')}, g.nombre, g.horario, ${nombresClas('g.servicios')},
             (SELECT count(*) FROM grupos.miembros m WHERE m.id_grupo = g.id_grupo AND m.estado = 'ACTIVO'),
             (SELECT string_agg(comun.f_nombre(p), ', ') FROM grupos.miembros m JOIN comun.personas p ON p.id_persona = m.id_persona JOIN parametricas.par_clasificador r ON r.id_clasificador = m.rol
               WHERE m.id_grupo = g.id_grupo AND m.estado = 'ACTIVO' AND (r.atributos ->> 'responsable')::boolean),
             grupos.f_gestiona(g.id_grupo), g.estado, e.descripcion, e.tono
        FROM grupos.grupos g JOIN workflow.wf_estados e ON e.tabla = 'GRUPOS' AND e.estado = g.estado
       WHERE g.id_parroquia = workflow.f_ctx_parroquia() AND grupos.f_ve()
       ORDER BY g.estado, NOT grupos.f_gestiona(g.id_grupo), g.nombre
    $$;

    -- Misas programadas de los próximos 90 días, con lo que ya tiene asignado cada servicio.
    CREATE FUNCTION grupos.f_misas(p_grupo integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', m.id_misa, 'fecha', m.fecha, 'hora', to_char(m.hora, 'HH24:MI'), 'templo', COALESCE(t.nombre, m.direccion), 'tipo', ${nombreClas('m.tipo_misa')},
               'asignados', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', s.id_servicio, 'servicio', s.servicio, 'grupo', gg.nombre, 'id_grupo', s.id_grupo)), '[]'::jsonb)
                               FROM grupos.servicios_misa s JOIN grupos.grupos gg ON gg.id_grupo = s.id_grupo WHERE s.id_misa = m.id_misa))
             ORDER BY m.fecha, m.hora), '[]'::jsonb)
        FROM misas.misas m LEFT JOIN parroquia.templos t ON t.id_templo = m.id_templo
       WHERE m.id_parroquia = workflow.f_ctx_parroquia() AND m.estado = 'PROGRAMADA' AND m.fecha BETWEEN current_date AND current_date + 90 AND grupos.f_gestiona(p_grupo)
    $$;

    CREATE FUNCTION grupos.f_grupo(p_id integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT to_jsonb(g) - 'id_creado_por' - 'id_modificado_por' || jsonb_build_object(
        'tipo_nombre', ${nombreClas('g.tipo')}, 'servicios_nombres', ${nombresClas('g.servicios')}, 'gestiona', grupos.f_gestiona(g.id_grupo),
        'estado_descripcion', e.descripcion, 'estado_tono', e.tono, 'acciones', ${acciones('GRUPOS', 'g.estado')},
        'miembros', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', m.id_miembro, 'id_persona', m.id_persona, 'nombre', comun.f_nombre(p), 'rol', m.rol, 'rol_nombre', r.nombre,
                        'responsable', COALESCE((r.atributos ->> 'responsable')::boolean, false), 'aptitudes', m.aptitudes, 'aptitudes_nombres', ${nombresClas('m.aptitudes')},
                        'id_usuario', m.id_usuario, 'usuario', (SELECT u.correo FROM workflow.wf_usuario u WHERE u.id_usuario = m.id_usuario), 'estado', m.estado)
                        ORDER BY m.estado, r.orden, comun.f_nombre(p)), '[]'::jsonb)
                       FROM grupos.miembros m JOIN comun.personas p ON p.id_persona = m.id_persona JOIN parametricas.par_clasificador r ON r.id_clasificador = m.rol WHERE m.id_grupo = g.id_grupo),
        'proximos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', s.id_servicio, 'servicio', c.nombre, 'fecha', mi.fecha, 'hora', to_char(mi.hora, 'HH24:MI'),
                        'templo', COALESCE(t.nombre, mi.direccion)) ORDER BY mi.fecha, mi.hora), '[]'::jsonb)
                       FROM grupos.servicios_misa s JOIN misas.misas mi ON mi.id_misa = s.id_misa JOIN parametricas.par_clasificador c ON c.id_clasificador = s.servicio
                       LEFT JOIN parroquia.templos t ON t.id_templo = mi.id_templo
                      WHERE s.id_grupo = g.id_grupo AND mi.fecha >= current_date AND mi.estado = 'PROGRAMADA'),
        'ambientes', (SELECT COALESCE(jsonb_agg(a.nombre || ' · ' || i.nombre ORDER BY i.nombre, a.nombre), '[]'::jsonb)
                        FROM bienes.ambientes a JOIN bienes.inmuebles i ON i.id_inmueble = a.id_inmueble WHERE a.id_grupo = g.id_grupo AND a.estado = 'ACTIVO'))
        FROM grupos.grupos g JOIN workflow.wf_estados e ON e.tabla = 'GRUPOS' AND e.estado = g.estado
       WHERE g.id_grupo = p_id AND g.id_parroquia = workflow.f_ctx_parroquia() AND grupos.f_ve()
    $$;

    -- Próximos servicios (7 días) de los grupos de quien entra, para su Inicio.
    CREATE FUNCTION grupos.f_mis_servicios() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('servicio', c.nombre, 'grupo', g.nombre, 'fecha', mi.fecha, 'hora', to_char(mi.hora, 'HH24:MI'), 'templo', COALESCE(t.nombre, mi.direccion))
               ORDER BY mi.fecha, mi.hora), '[]'::jsonb)
        FROM grupos.servicios_misa s JOIN grupos.grupos g ON g.id_grupo = s.id_grupo JOIN misas.misas mi ON mi.id_misa = s.id_misa
        JOIN parametricas.par_clasificador c ON c.id_clasificador = s.servicio LEFT JOIN parroquia.templos t ON t.id_templo = mi.id_templo
       WHERE g.id_parroquia = workflow.f_ctx_parroquia() AND mi.estado = 'PROGRAMADA' AND mi.fecha BETWEEN current_date AND current_date + 7 AND grupos.f_habilitado()
         AND EXISTS (SELECT 1 FROM grupos.miembros m WHERE m.id_grupo = g.id_grupo AND m.estado = 'ACTIVO' AND m.id_usuario = workflow.f_ctx_usuario())
    $$;

    -- ---------------------------------------------------------------- gestión
    CREATE PROCEDURE grupos.p_gestion_grupo(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      g grupos.grupos%ROWTYPE;
      v_sig varchar;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO g FROM grupos.grupos WHERE id_grupo = NULLIF(j ->> 'id', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(g.estado, 'INICIAL'), v_tr, 'GRUPOS');
      IF v_sig IS NULL OR (g.id_grupo IS NULL AND v_tr <> 'CREAR_GRUPO') THEN ${DENEGADO} END IF;
      IF v_tr IN ('CREAR_GRUPO', 'EDITAR_GRUPO') THEN
        IF NOT ${enGrupo('TIPO_GRUPO', "NULLIF(j ->> 'tipo', '')::integer")} THEN notificacion := 'Elija el tipo de grupo'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'nombre', ''))) NOT BETWEEN 3 AND 120 THEN notificacion := 'Indique el nombre del grupo'; RETURN; END IF;
        IF length(COALESCE(j ->> 'descripcion', '')) > 1000 OR length(COALESCE(j ->> 'horario', '')) > 120 THEN notificacion := 'La descripción o el horario son demasiado largos'; RETURN; END IF;
        IF NOT ${listaValida('SERVICIO_LITURGICO', 'servicios')} THEN notificacion := 'Elija servicios litúrgicos válidos'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM grupos.grupos WHERE id_parroquia = v_p AND estado = 'ACTIVO' AND lower(nombre) = lower(btrim(j ->> 'nombre')) AND id_grupo IS DISTINCT FROM g.id_grupo) THEN
          notificacion := 'Ya hay un grupo con ese nombre'; RETURN;
        END IF;
        IF g.id_grupo IS NULL THEN
          INSERT INTO grupos.grupos (id_parroquia, tipo, nombre, estado, transaccion, id_creado_por) VALUES (v_p, (j ->> 'tipo')::integer, btrim(j ->> 'nombre'), v_sig, v_tr, workflow.f_ctx_usuario())
          RETURNING * INTO g;
        END IF;
        UPDATE grupos.grupos SET tipo = (j ->> 'tipo')::integer, nombre = btrim(j ->> 'nombre'), descripcion = NULLIF(btrim(j ->> 'descripcion'), ''), horario = NULLIF(btrim(j ->> 'horario'), ''),
               servicios = ${arreglo('servicios')}, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_grupo = g.id_grupo;
        datoadicional := g.id_grupo; correcto := true; codigoresultado := 200; notificacion := 'Grupo guardado'; RETURN;
      END IF;
      IF v_tr = 'HABILITAR_GRUPO' AND EXISTS (SELECT 1 FROM grupos.grupos WHERE id_parroquia = v_p AND estado = 'ACTIVO' AND lower(nombre) = lower(g.nombre)) THEN
        notificacion := 'Ya hay un grupo habilitado con ese nombre'; RETURN;
      END IF;
      UPDATE grupos.grupos SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_grupo = g.id_grupo;
      -- Un grupo inhabilitado deja sus servicios futuros y los ambientes a su cargo.
      IF v_sig = 'INACTIVO' THEN
        DELETE FROM grupos.servicios_misa s USING misas.misas m WHERE s.id_misa = m.id_misa AND s.id_grupo = g.id_grupo AND m.fecha >= current_date;
        UPDATE bienes.ambientes SET id_grupo = NULL WHERE id_grupo = g.id_grupo;
      END IF;
      datoadicional := g.id_grupo; correcto := true; codigoresultado := 200; notificacion := CASE v_sig WHEN 'INACTIVO' THEN 'Grupo inhabilitado' ELSE 'Grupo habilitado' END;
    END $procedure$;

    -- Miembros: los maneja el responsable del grupo o quien maneja todos los grupos.
    CREATE PROCEDURE grupos.p_gestion_miembro(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      m grupos.miembros%ROWTYPE;
      v_grupo integer;
      v_usuario integer := NULLIF(j ->> 'id_usuario', '')::integer;
    BEGIN
      SELECT * INTO m FROM grupos.miembros WHERE id_miembro = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      v_grupo := COALESCE(m.id_grupo, NULLIF(j ->> 'id_grupo', '')::integer);
      IF v_p IS NULL OR NOT grupos.f_gestiona(v_grupo) OR v_tr NOT IN ('AGREGAR_MIEMBRO', 'EDITAR_MIEMBRO', 'RETIRAR_MIEMBRO', 'REINCORPORAR_MIEMBRO')
         OR (m.id_miembro IS NULL) <> (v_tr = 'AGREGAR_MIEMBRO') THEN ${DENEGADO} END IF;
      IF NOT EXISTS (SELECT 1 FROM grupos.grupos WHERE id_grupo = v_grupo AND estado = 'ACTIVO') THEN notificacion := 'El grupo está inhabilitado'; RETURN; END IF;

      IF v_tr IN ('AGREGAR_MIEMBRO', 'EDITAR_MIEMBRO') THEN
        IF m.id_miembro IS NULL THEN
          IF NOT EXISTS (SELECT 1 FROM comun.personas pe WHERE pe.id_persona = NULLIF(j ->> 'id_persona', '')::integer AND pe.id_fusionada_en IS NULL AND pe.id_parroquia IN (SELECT parroquia.f_parroquias_hermanas())) THEN
            notificacion := 'Elija a la persona de los feligreses'; RETURN;
          END IF;
          IF EXISTS (SELECT 1 FROM grupos.miembros WHERE id_grupo = v_grupo AND id_persona = (j ->> 'id_persona')::integer AND estado = 'ACTIVO') THEN notificacion := 'Esa persona ya es del grupo'; RETURN; END IF;
        END IF;
        IF NOT ${enGrupo('ROL_GRUPO', "NULLIF(j ->> 'rol', '')::integer")} THEN notificacion := 'Elija el rol en el grupo'; RETURN; END IF;
        IF NOT ${listaValida('APTITUD_MIEMBRO', 'aptitudes')} THEN notificacion := 'Elija aptitudes válidas'; RETURN; END IF;
        IF v_usuario IS NOT NULL AND NOT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario WHERE id_usuario = v_usuario AND id_parroquia = v_p AND estado_wf = 'ACTIVO') THEN
          notificacion := 'Elija un usuario con acceso a la parroquia'; RETURN;
        END IF;
        IF m.id_miembro IS NULL THEN
          INSERT INTO grupos.miembros (id_grupo, id_persona, rol, aptitudes, id_usuario, estado, transaccion, id_creado_por)
          VALUES (v_grupo, (j ->> 'id_persona')::integer, (j ->> 'rol')::integer, ${arreglo('aptitudes')}, v_usuario, 'ACTIVO', v_tr, workflow.f_ctx_usuario()) RETURNING id_miembro INTO datoadicional;
        ELSE
          UPDATE grupos.miembros SET rol = (j ->> 'rol')::integer, aptitudes = ${arreglo('aptitudes')}, id_usuario = v_usuario, transaccion = v_tr,
                 id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_miembro = m.id_miembro;
          datoadicional := m.id_miembro;
        END IF;
        correcto := true; codigoresultado := 200; notificacion := 'Miembro guardado'; RETURN;
      END IF;
      IF v_tr = 'REINCORPORAR_MIEMBRO' AND EXISTS (SELECT 1 FROM grupos.miembros WHERE id_grupo = m.id_grupo AND id_persona = m.id_persona AND estado = 'ACTIVO') THEN
        notificacion := 'Esa persona ya es del grupo'; RETURN;
      END IF;
      UPDATE grupos.miembros SET estado = CASE v_tr WHEN 'RETIRAR_MIEMBRO' THEN 'RETIRADO' ELSE 'ACTIVO' END, transaccion = v_tr,
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_miembro = m.id_miembro;
      datoadicional := m.id_miembro; correcto := true; codigoresultado := 200; notificacion := CASE v_tr WHEN 'RETIRAR_MIEMBRO' THEN 'Miembro retirado' ELSE 'Miembro reincorporado' END;
    END $procedure$;

    -- Asigna a una misa qué grupo hace un servicio. Un responsable no reemplaza lo asignado a otro grupo.
    CREATE PROCEDURE grupos.p_gestion_servicio(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      g grupos.grupos%ROWTYPE;
      s grupos.servicios_misa%ROWTYPE;
      v_misa misas.misas%ROWTYPE;
      v_servicio integer := NULLIF(j ->> 'servicio', '')::integer;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      IF v_tr = 'QUITAR_SERVICIO' THEN
        SELECT x.* INTO s FROM grupos.servicios_misa x JOIN grupos.grupos y ON y.id_grupo = x.id_grupo WHERE x.id_servicio = NULLIF(j ->> 'id', '')::integer AND y.id_parroquia = v_p FOR UPDATE OF x;
        IF s.id_servicio IS NULL OR NOT grupos.f_gestiona(s.id_grupo) THEN ${DENEGADO} END IF;
        DELETE FROM grupos.servicios_misa WHERE id_servicio = s.id_servicio;
        datoadicional := s.id_misa; correcto := true; codigoresultado := 200; notificacion := 'Servicio quitado'; RETURN;
      END IF;
      IF v_tr <> 'ASIGNAR_SERVICIO' THEN ${DENEGADO} END IF;
      SELECT * INTO g FROM grupos.grupos WHERE id_grupo = NULLIF(j ->> 'id_grupo', '')::integer AND id_parroquia = v_p;
      IF g.id_grupo IS NULL OR NOT grupos.f_gestiona(g.id_grupo) THEN ${DENEGADO} END IF;
      IF g.estado <> 'ACTIVO' THEN notificacion := 'El grupo está inhabilitado'; RETURN; END IF;
      IF v_servicio IS NULL OR NOT v_servicio = ANY (g.servicios) THEN notificacion := 'Ese servicio no es de los que hace el grupo'; RETURN; END IF;
      SELECT * INTO v_misa FROM misas.misas WHERE id_misa = NULLIF(j ->> 'id_misa', '')::integer AND id_parroquia = v_p FOR UPDATE;
      IF v_misa.id_misa IS NULL OR v_misa.estado <> 'PROGRAMADA' OR v_misa.fecha < current_date THEN notificacion := 'Elija una misa programada desde hoy'; RETURN; END IF;
      SELECT * INTO s FROM grupos.servicios_misa WHERE id_misa = v_misa.id_misa AND servicio = v_servicio FOR UPDATE;
      IF s.id_servicio IS NOT NULL AND s.id_grupo <> g.id_grupo THEN
        IF NOT workflow.f_tiene_rol('GRUPOS_GESTION') THEN
          notificacion := format('Ese servicio ya lo tiene %s', (SELECT nombre FROM grupos.grupos WHERE id_grupo = s.id_grupo)); RETURN;
        END IF;
        UPDATE grupos.servicios_misa SET id_grupo = g.id_grupo, id_creado_por = workflow.f_ctx_usuario(), fecha_creado = now() WHERE id_servicio = s.id_servicio;
        datoadicional := s.id_servicio;
      ELSIF s.id_servicio IS NULL THEN
        INSERT INTO grupos.servicios_misa (id_misa, servicio, id_grupo, id_creado_por) VALUES (v_misa.id_misa, v_servicio, g.id_grupo, workflow.f_ctx_usuario()) RETURNING id_servicio INTO datoadicional;
      ELSE
        datoadicional := s.id_servicio;
      END IF;
      correcto := true; codigoresultado := 200;
      notificacion := format('%s: %s el %s a las %s', (SELECT nombre FROM parametricas.par_clasificador WHERE id_clasificador = v_servicio), g.nombre, to_char(v_misa.fecha, 'DD/MM'), to_char(v_misa.hora, 'HH24:MI'));
    END $procedure$;

    -- ---------------------------------------------------------------- flujo, menús y portal
    ${flujo()}
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden, modulo_comercial) VALUES
      (77, 'GRUPOS', 70, 'Grupos parroquiales', '/grupos', 'groups', 0, 'GRUPOS');
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('GRUPOS_CONSULTA', 77);
    UPDATE empresa.portal_modulos SET estado = 'DISPONIBLE' WHERE codigo = 'GRUPOS';
  `);
  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
};

export const down = (pgm) => {
  [...PARCHES].reverse().forEach(([firma, pares]) => pgm.sql(parche(firma, inverso(pares))));
  const grupos = Object.keys(CLASIFICADORES).map(q).join(', ');
  pgm.sql(`
    UPDATE empresa.portal_modulos SET estado = 'PLANIFICADO' WHERE codigo = 'GRUPOS';
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu = 77;
    DELETE FROM workflow.wf_menus WHERE nro_menu = 77;
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla = 'GRUPOS';
    DELETE FROM workflow.wf_transiciones WHERE tabla = 'GRUPOS';
    DELETE FROM workflow.wf_transacciones WHERE tabla = 'GRUPOS';
    DELETE FROM workflow.wf_estados WHERE tabla = 'GRUPOS';
    DELETE FROM workflow.wf_tablas WHERE tabla = 'GRUPOS';
    DELETE FROM workflow.wf_perfiles_roles_parroquia WHERE rol LIKE 'GRUPOS_%';
    DELETE FROM workflow.wf_perfiles_roles WHERE rol LIKE 'GRUPOS_%';
    DELETE FROM workflow.wf_roles WHERE rol LIKE 'GRUPOS_%';
    DELETE FROM workflow.wf_modulos WHERE modulo = 'GRUPOS';
    ALTER TABLE bienes.ambientes DROP COLUMN id_grupo;
    DROP SCHEMA grupos CASCADE;
    DELETE FROM parametricas.par_clasificador WHERE id_padre IN (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo IN (${grupos}) AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo IN (${grupos}) AND id_padre IS NULL;
  `);
};
