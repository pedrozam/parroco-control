// Solicitudes de acceso desde el portal, grupos de la Iglesia y líneas de soporte.
//
// Solicitudes: hay dos tipos. La de una parroquia (como hasta ahora) y la de un movimiento, carisma o grupo de la Iglesia
// que pide el módulo de peregrinaciones. La empresa habilita cada parroquia (o el movimiento) con el formulario lleno con lo
// que la persona escribió, o rechaza la solicitud (o una de sus parroquias) con un motivo que se le envía por correo. La
// solicitud queda atendida sola cuando ninguna parroquia está pendiente; si todas se rechazaron, queda rechazada.
// Las parroquias de una misma solicitud tienen un solo párroco titular: lo que se corrige en una, vale para todas.
//
// Grupos de la Iglesia: un clasificador que administra la empresa (con su tipo: movimiento, carisma, etc.). Quien solicita
// elige uno o escribe el nombre de uno nuevo; al habilitar la solicitud, la empresa lo crea y queda en la lista.
//
// Soporte: la empresa elige, de sus colaboradores aceptados, quién atiende, con su celular, días, horarios y temas. El botón
// del portal muestra a quien atiende en ese momento; fuera de horario, los horarios y un formulario para dejar la consulta.

export const shorthands = undefined;

const MIG = '1835700000000';
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
      INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const AUD = `id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz`;
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const acciones = (tabla, estado) => `(SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('${tabla}', ${estado}) a)`;
const enClas = (grupo, valor) => `EXISTS (SELECT 1 FROM parametricas.par_clasificador cl JOIN parametricas.par_clasificador g ON g.id_clasificador = cl.id_padre
         WHERE g.codigo = '${grupo}' AND g.id_padre IS NULL AND cl.id_clasificador = ${valor} AND cl.estado = 'ACTIVO')`;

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

// Lo que esta migración reemplaza o cambia: se guarda su definición para restaurarla al revertir.
const RESPALDO = [
  'empresa.p_registrar_solicitud(text,boolean,text,integer,integer)',
  'empresa.p_gestion_solicitud(text,boolean,text,integer,integer)',
  'empresa.f_listar_solicitudes()',
  'parroquia.p_gestion_parroquia(text,boolean,text,integer,integer)',
  'peregrinaciones.p_gestion_movimiento(text,boolean,text,integer,integer)',
  'peregrinaciones.f_movimientos()',
];

const PARCHES = [
  ['parroquia.p_gestion_parroquia(text,boolean,text,integer,integer)', [
    [`      v_base empresa.plan_base%ROWTYPE;`, `      v_base empresa.plan_base%ROWTYPE;
      v_tit integer;`],
    // Sólo se habilita una parroquia pendiente de una solicitud de parroquias.
    [`          IF v_sol.id_solicitud IS NULL OR v_sol.estado <> 'NUEVA' OR v_idx IS NULL OR v_idx NOT BETWEEN 0 AND jsonb_array_length(v_sol.parroquias) - 1
             OR (v_sol.parroquias -> v_idx) ? 'id_parroquia' THEN`,
    `          IF v_sol.id_solicitud IS NULL OR v_sol.estado <> 'NUEVA' OR v_sol.tipo <> 'PARROQUIA' OR v_idx IS NULL OR v_idx NOT BETWEEN 0 AND jsonb_array_length(v_sol.parroquias) - 1
             OR (v_sol.parroquias -> v_idx) ? 'id_parroquia' OR (v_sol.parroquias -> v_idx) ? 'rechazada' THEN`],
    // Un solo titular por solicitud: si ya se habilitó otra parroquia, se corrigen sus datos y se usa el mismo.
    [`        SELECT * INTO v_usr FROM workflow.f_asegurar_usuario(j);
        -- La suscripción es del párroco`, `        IF v_sol.id_solicitud IS NOT NULL THEN
          SELECT s.id_titular INTO v_tit FROM empresa.suscripciones s WHERE s.id_solicitud = v_sol.id_solicitud AND s.estado <> 'CANCELADA' ORDER BY s.id_suscripcion LIMIT 1;
          IF v_tit IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM workflow.wf_usuario u WHERE lower(u.correo) = lower(btrim(j ->> 'correo')) AND u.id_usuario <> v_tit) THEN
              notificacion := 'Ese correo es de otro usuario: el titular de la suscripción es uno solo para todas las parroquias de la solicitud'; RETURN;
            END IF;
            UPDATE workflow.wf_usuario SET correo = btrim(j ->> 'correo'), nombres = btrim(j ->> 'nombres'), apellidos = btrim(j ->> 'apellidos'),
                   id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
             WHERE id_usuario = v_tit AND (correo, nombres, apellidos) IS DISTINCT FROM (btrim(j ->> 'correo'), btrim(j ->> 'nombres'), btrim(j ->> 'apellidos'));
          END IF;
        END IF;
        SELECT * INTO v_usr FROM workflow.f_asegurar_usuario(j);
        -- La suscripción es del párroco`],
    [`          UPDATE empresa.solicitudes_contacto SET estado = 'ATENDIDA', transaccion = 'ATENDER_SOLICITUD', id_atendido_por = workflow.f_ctx_usuario(), fecha_atencion = now()
           WHERE id_solicitud = v_sol.id_solicitud AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(parroquias) x WHERE NOT x ? 'id_parroquia');`,
    `          PERFORM empresa.f_cerrar_solicitud(v_sol.id_solicitud);`],
  ]],
  ['peregrinaciones.p_gestion_movimiento(text,boolean,text,integer,integer)', [
    [`      v_raiz integer;`, `      v_raiz integer;
      v_grupo integer;
      v_sol empresa.solicitudes_contacto%ROWTYPE;`],
    [`      IF v_tr = 'EDITAR_MOVIMIENTO' THEN`, `      v_grupo := empresa.f_resolver_grupo_iglesia(j);
      IF v_grupo = -1 THEN notificacion := 'Elija el grupo de la Iglesia, o escriba el nombre del nuevo y elija su tipo'; RETURN; END IF;
      IF v_tr = 'EDITAR_MOVIMIENTO' THEN`],
    [`transaccion = 'EDITAR_PARROQUIA', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()`,
      `id_grupo_iglesia = v_grupo, transaccion = 'EDITAR_PARROQUIA', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()`],
    [`      SELECT id_circunscripcion INTO v_raiz FROM`, `      -- Alta desde una solicitud del portal: se habilita una sola vez.
      IF NULLIF(j ->> 'id_solicitud', '') IS NOT NULL THEN
        SELECT * INTO v_sol FROM empresa.solicitudes_contacto WHERE id_solicitud = (j ->> 'id_solicitud')::integer FOR UPDATE;
        IF v_sol.id_solicitud IS NULL OR v_sol.tipo <> 'PEREGRINACIONES' OR v_sol.estado <> 'NUEVA' THEN notificacion := 'Esa solicitud ya fue atendida'; RETURN; END IF;
      END IF;
      SELECT id_circunscripcion INTO v_raiz FROM`],
    [`      PERFORM parroquia.f_crear_clave(v_id, 1, 'ACTIVA');`, `      PERFORM parroquia.f_crear_clave(v_id, 1, 'ACTIVA');
      UPDATE parroquia.parroquias SET id_grupo_iglesia = v_grupo WHERE id_parroquia = v_id;
      IF v_sol.id_solicitud IS NOT NULL THEN
        UPDATE empresa.solicitudes_contacto SET id_movimiento = v_id, estado = 'ATENDIDA', transaccion = 'ATENDER_SOLICITUD', id_atendido_por = workflow.f_ctx_usuario(), fecha_atencion = now()
         WHERE id_solicitud = v_sol.id_solicitud;
      END IF;`],
  ]],
  ['peregrinaciones.f_movimientos()', [[`'correo', pa.correo, 'estado', pa.estado,`,
    `'correo', pa.correo, 'estado', pa.estado, 'id_grupo_iglesia', pa.id_grupo_iglesia,
                 'grupo', (SELECT gi.nombre FROM parametricas.par_clasificador gi WHERE gi.id_clasificador = pa.id_grupo_iglesia),`]]],
];

const CLASIFICADORES = {
  TIPO_GRUPO_IGLESIA: ['Tipos de grupo de la Iglesia', [['MOVIMIENTO', 'Movimiento'], ['CARISMA', 'Carisma o nueva comunidad'], ['GRUPO_ORACION', 'Grupo de oración'],
    ['ASOCIACION', 'Asociación de fieles'], ['COFRADIA', 'Cofradía o hermandad'], ['PASTORAL', 'Pastoral o servicio'], ['OTRO', 'Otro']]],
  GRUPO_IGLESIA: ['Grupos de la Iglesia', [
    ['RENOVACION_CARISMATICA', 'Renovación Carismática Católica', 'CARISMA'], ['CAMINO_NEOCATECUMENAL', 'Camino Neocatecumenal', 'CARISMA'],
    ['LEGION_DE_MARIA', 'Legión de María', 'ASOCIACION'], ['CURSILLOS', 'Movimiento de Cursillos de Cristiandad', 'MOVIMIENTO'],
    ['MOVIMIENTO_FAMILIAR_CRISTIANO', 'Movimiento Familiar Cristiano', 'MOVIMIENTO'], ['ENCUENTRO_MATRIMONIAL', 'Encuentro Matrimonial Mundial', 'MOVIMIENTO'],
    ['FOCOLARES', 'Movimiento de los Focolares', 'MOVIMIENTO'], ['SCHOENSTATT', 'Movimiento Apostólico de Schoenstatt', 'MOVIMIENTO'],
    ['COMUNION_Y_LIBERACION', 'Comunión y Liberación', 'MOVIMIENTO'], ['EQUIPOS_NUESTRA_SENORA', 'Equipos de Nuestra Señora', 'MOVIMIENTO'],
    ['PASTORAL_JUVENIL', 'Pastoral Juvenil', 'PASTORAL']]],
  TEMA_SOPORTE: ['Temas de soporte', [['TECNICO', 'Soporte técnico'], ['PAGOS', 'Pagos y facturación'], ['VENTAS', 'Información y ventas']]],
};

const TABLAS = {
  LINEAS_SOPORTE: ['soporte_lineas', 'Líneas de soporte del portal', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVA', 'Atiende', 'exito'], ['INACTIVA', 'No atiende', 'neutro']], [
    ['CREAR_LINEA_SOPORTE', 'Nueva línea', 'support_agent', [['INICIAL', 'ACTIVA']]],
    ['EDITAR_LINEA_SOPORTE', 'Editar', 'edit', [['ACTIVA', 'ACTIVA'], ['INACTIVA', 'INACTIVA']]],
    ['DESACTIVAR_LINEA_SOPORTE', 'Pausar', 'pause_circle', [['ACTIVA', 'INACTIVA']]],
    ['ACTIVAR_LINEA_SOPORTE', 'Reanudar', 'play_circle', [['INACTIVA', 'ACTIVA']]]]],
  CONSULTAS_SOPORTE: ['consultas_soporte', 'Consultas de soporte del portal', [['NUEVA', 'Nueva', 'info'], ['ATENDIDA', 'Atendida', 'exito']], [
    ['ATENDER_CONSULTA', 'Marcar como atendida', 'task_alt', [['NUEVA', 'ATENDIDA']]]]],
};
const flujo = () => Object.entries(TABLAS).map(([tabla, [nombre, desc, estados, trs]]) => `
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES (${q(tabla)}, 'EMPRESA', 'empresa', ${q(nombre)}, ${q(desc)});
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ${estados.map(([e, d, t], i) => `(${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i})`).join(', ')};
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ${trs.map(([t, d, i], k) => `(${q(tabla)}, ${q(t)}, ${q(d)}, ${q(i)}, ${k + 1})`).join(', ')};
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ${trs.flatMap(([t, , , pasos]) => pasos.map(([a, b]) => `(${q(tabla)}, ${q(a)}, ${q(t)}, ${q(b)})`)).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ${trs.map(([t]) => `('EMPRESA_ADMIN', ${q(tabla)}, ${q(t)})`).join(', ')};`).join('\n');

export const up = (pgm) => {
  pgm.sql(String.raw`
    CREATE TABLE IF NOT EXISTS empresa.respaldo_definiciones (
      migracion varchar(20) NOT NULL,
      firma text NOT NULL,
      definicion text NOT NULL,
      PRIMARY KEY (migracion, firma)
    );
    REVOKE ALL ON empresa.respaldo_definiciones FROM pc_app;
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${RESPALDO.map(q).join(', ')}]) f;

    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ('SOPORTE_ZONA_HORARIA', 'America/La_Paz', 'Zona horaria de los horarios de las líneas de soporte', true, 'TEXTO', 'SISTEMA');
  `);

  Object.entries(CLASIFICADORES).forEach(([codigo, [nombre, hijos]]) => {
    pgm.sql(`INSERT INTO parametricas.par_clasificador (codigo, nombre, configurable_parroquia, transaccion) VALUES (${q(codigo)}, ${q(nombre)}, false, 'CREAR_CLASIFICADOR');`);
    hijos.forEach(([c, nm, tipo], i) => pgm.sql(`INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, transaccion)
      SELECT g.id_clasificador, ${q(c)}, ${q(nm)}, ${i + 1},
             ${tipo ? `jsonb_build_object('id_tipo', (SELECT t.id_clasificador FROM parametricas.par_clasificador t JOIN parametricas.par_clasificador tg ON tg.id_clasificador = t.id_padre WHERE tg.codigo = 'TIPO_GRUPO_IGLESIA' AND t.codigo = ${q(tipo)}))` : `'{}'::jsonb`},
             'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador g WHERE g.codigo = ${q(codigo)} AND g.id_padre IS NULL;`));
  });

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- solicitudes
    ALTER TABLE empresa.solicitudes_contacto
      ADD COLUMN tipo varchar(20) NOT NULL DEFAULT 'PARROQUIA' CHECK (tipo IN ('PARROQUIA', 'PEREGRINACIONES')),
      ADD COLUMN id_grupo_iglesia integer REFERENCES parametricas.par_clasificador (id_clasificador),
      ADD COLUMN grupo_nuevo varchar(200),
      ADD COLUMN id_tipo_grupo integer REFERENCES parametricas.par_clasificador (id_clasificador),
      ADD COLUMN id_departamento integer,
      ADD COLUMN participantes integer CHECK (participantes BETWEEN 1 AND 100000),
      ADD COLUMN organizadores integer CHECK (organizadores BETWEEN 0 AND 10000),
      ADD COLUMN con_pagina boolean,
      ADD COLUMN monto_estimado numeric(12, 2),
      ADD COLUMN motivo varchar(500),
      ADD COLUMN id_movimiento integer REFERENCES parroquia.parroquias (id_parroquia),
      ADD CONSTRAINT solicitudes_grupo_check CHECK (tipo = 'PARROQUIA' OR id_grupo_iglesia IS NOT NULL OR grupo_nuevo IS NOT NULL);

    ALTER TABLE parroquia.parroquias ADD COLUMN id_grupo_iglesia integer REFERENCES parametricas.par_clasificador (id_clasificador);

    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ('SOLICITUDES_CONTACTO', 'RECHAZADA', 'Rechazada', 'peligro', 3);
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES
      ('SOLICITUDES_CONTACTO', 'RECHAZAR_SOLICITUD', 'Rechazar solicitud', 'block', 2),
      ('SOLICITUDES_CONTACTO', 'RECHAZAR_PARROQUIA_SOLICITUD', 'Rechazar esta parroquia', 'block', 3);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES
      ('SOLICITUDES_CONTACTO', 'NUEVA', 'RECHAZAR_SOLICITUD', 'RECHAZADA'),
      ('SOLICITUDES_CONTACTO', 'NUEVA', 'RECHAZAR_PARROQUIA_SOLICITUD', 'NUEVA');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES
      ('EMPRESA_ADMIN', 'SOLICITUDES_CONTACTO', 'RECHAZAR_SOLICITUD'), ('EMPRESA_ADMIN', 'SOLICITUDES_CONTACTO', 'RECHAZAR_PARROQUIA_SOLICITUD');

    -- Cierra la solicitud cuando ninguna parroquia queda pendiente: atendida si se habilitó alguna, rechazada si no.
    CREATE FUNCTION empresa.f_cerrar_solicitud(p_sol integer) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$
      UPDATE empresa.solicitudes_contacto s
         SET estado = CASE WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(s.parroquias) x WHERE x ? 'id_parroquia') THEN 'ATENDIDA' ELSE 'RECHAZADA' END,
             transaccion = CASE WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(s.parroquias) x WHERE x ? 'id_parroquia') THEN 'ATENDER_SOLICITUD' ELSE 'RECHAZAR_SOLICITUD' END,
             id_atendido_por = workflow.f_ctx_usuario(), fecha_atencion = now()
       WHERE s.id_solicitud = p_sol AND s.estado = 'NUEVA' AND s.tipo = 'PARROQUIA'
         AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(s.parroquias) x WHERE NOT x ? 'id_parroquia' AND NOT x ? 'rechazada')
    $$;

    -- Grupo de la Iglesia elegido, o el nuevo que se crea con su tipo. NULL si no se indicó; -1 si no es válido.
    CREATE FUNCTION empresa.f_resolver_grupo_iglesia(j jsonb) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_id integer := NULLIF(j ->> 'id_grupo_iglesia', '')::integer;
      v_nombre text := NULLIF(btrim(j ->> 'grupo_nuevo'), '');
      v_tipo integer := NULLIF(j ->> 'id_tipo_grupo', '')::integer;
      v_padre integer;
      v_codigo text;
    BEGIN
      IF v_id IS NOT NULL THEN
        RETURN CASE WHEN ${enClas('GRUPO_IGLESIA', 'v_id')} THEN v_id ELSE -1 END;
      END IF;
      IF v_nombre IS NULL THEN RETURN NULL; END IF;
      IF length(v_nombre) NOT BETWEEN 3 AND 200 OR v_tipo IS NULL OR NOT ${enClas('TIPO_GRUPO_IGLESIA', 'v_tipo')} THEN RETURN -1; END IF;
      SELECT id_clasificador INTO v_padre FROM parametricas.par_clasificador WHERE codigo = 'GRUPO_IGLESIA' AND id_padre IS NULL;
      v_codigo := left(upper(regexp_replace(extensiones.unaccent(v_nombre), '[^A-Za-z0-9]+', '_', 'g')), 50);
      SELECT id_clasificador INTO v_id FROM parametricas.par_clasificador WHERE id_padre = v_padre AND codigo = v_codigo;
      IF v_id IS NOT NULL THEN
        UPDATE parametricas.par_clasificador SET estado = 'ACTIVO' WHERE id_clasificador = v_id AND estado <> 'ACTIVO';
        RETURN v_id;
      END IF;
      INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, estado, transaccion, id_creado_por)
      VALUES (v_padre, v_codigo, v_nombre, 100, jsonb_build_object('id_tipo', v_tipo), 'ACTIVO', 'CREAR_CLASIFICADOR', workflow.f_ctx_usuario())
      RETURNING id_clasificador INTO v_id;
      RETURN v_id;
    END $$;
    REVOKE EXECUTE ON FUNCTION empresa.f_resolver_grupo_iglesia(jsonb), empresa.f_cerrar_solicitud(integer) FROM PUBLIC;

    CREATE OR REPLACE PROCEDURE empresa.p_registrar_solicitud(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tipo text := COALESCE(NULLIF(j ->> 'tipo', ''), 'PARROQUIA');
      v_circ integer := NULLIF(j ->> 'id_circunscripcion', '')::integer;
      v_templos integer := NULLIF(j ->> 'templos', '')::integer;
      v_usuarios integer := NULLIF(j ->> 'usuarios', '')::integer;
      v_parroquias jsonb := COALESCE(j -> 'parroquias', '[]'::jsonb);
      v_modulos integer[];
      v_promo jsonb;
      v_par jsonb;
      v_nombres jsonb := '[]'::jsonb;
      v_nombre text;
      v_grupo integer := NULLIF(j ->> 'id_grupo_iglesia', '')::integer;
      v_nuevo text := NULLIF(btrim(j ->> 'grupo_nuevo'), '');
      v_tipo_grupo integer := NULLIF(j ->> 'id_tipo_grupo', '')::integer;
      v_depto integer := NULLIF(j ->> 'id_departamento', '')::integer;
      v_part text := COALESCE(j ->> 'participantes', '');
      v_org text := COALESCE(j ->> 'organizadores', '');
      v_pagina boolean := COALESCE((j ->> 'con_pagina')::boolean, false);
      v_monto numeric;
    BEGIN
      IF v_tipo NOT IN ('PARROQUIA', 'PEREGRINACIONES') THEN notificacion := 'Elija qué solicita'; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'nombre', ''))) NOT BETWEEN 3 AND 160 THEN notificacion := 'Indique su nombre'; RETURN; END IF;
      IF length(j ->> 'correo') > 200 OR NOT parametricas.f_correo_valido(COALESCE(j ->> 'correo', '')) THEN notificacion := 'Indique un correo válido'; RETURN; END IF;
      IF NULLIF(btrim(j ->> 'telefono'), '') IS NOT NULL AND NOT parametricas.f_telefono_valido(btrim(j ->> 'telefono')) THEN notificacion := 'El celular debe tener 8 dígitos y no empezar con 0'; RETURN; END IF;
      IF length(COALESCE(j ->> 'mensaje', '')) > 2000 THEN notificacion := 'El mensaje es demasiado largo'; RETURN; END IF;

      IF v_tipo = 'PEREGRINACIONES' THEN
        IF NULLIF(btrim(j ->> 'telefono'), '') IS NULL THEN notificacion := 'Indique su celular'; RETURN; END IF;
        IF v_grupo IS NOT NULL THEN
          IF NOT ${enClas('GRUPO_IGLESIA', 'v_grupo')} THEN notificacion := 'Elija su grupo de la lista'; RETURN; END IF;
          v_nuevo := NULL; v_tipo_grupo := NULL;
        ELSIF v_nuevo IS NULL OR length(v_nuevo) NOT BETWEEN 3 AND 200 THEN
          notificacion := 'Elija su movimiento o grupo, o escriba su nombre si no está en la lista'; RETURN;
        ELSIF v_tipo_grupo IS NULL OR NOT ${enClas('TIPO_GRUPO_IGLESIA', 'v_tipo_grupo')} THEN
          notificacion := 'Elija qué tipo de grupo es'; RETURN;
        END IF;
        IF v_depto IS NOT NULL AND NOT EXISTS (SELECT 1 FROM parametricas.par_territorial WHERE id_parametro = v_depto AND id_nivel = 1) THEN notificacion := 'Elija el departamento de la lista'; RETURN; END IF;
        IF v_part !~ '^[0-9]{1,6}$' OR v_part::integer NOT BETWEEN 1 AND 100000 THEN notificacion := 'Indique cuántos participantes estima'; RETURN; END IF;
        IF v_org !~ '^[0-9]{1,5}$' OR v_org::integer > 10000 THEN notificacion := 'Indique cuántos organizadores estima'; RETURN; END IF;
        v_monto := (empresa.f_cotizar_peregrinacion(v_part::integer, v_org::integer, false) ->> 'monto')::numeric
                 + CASE WHEN v_pagina THEN (SELECT t.pagina_movimiento FROM empresa.tarifa_peregrinacion t LIMIT 1) ELSE 0 END;
        INSERT INTO empresa.solicitudes_contacto (tipo, nombre, parroquia, correo, telefono, mensaje, ip, estado, transaccion, parroquias, id_grupo_iglesia, grupo_nuevo, id_tipo_grupo,
                                                  id_departamento, participantes, organizadores, con_pagina, monto_estimado)
        VALUES ('PEREGRINACIONES', btrim(j ->> 'nombre'), left(COALESCE(v_nuevo, (SELECT nombre FROM parametricas.par_clasificador WHERE id_clasificador = v_grupo)), 200),
                btrim(j ->> 'correo'), btrim(j ->> 'telefono'), NULLIF(btrim(j ->> 'mensaje'), ''), left(j ->> 'ip', 60), 'NUEVA', 'REGISTRAR_SOLICITUD', '[]'::jsonb,
                v_grupo, v_nuevo, v_tipo_grupo, v_depto, v_part::integer, v_org::integer, v_pagina, v_monto)
        RETURNING id_solicitud INTO datoadicional;
        correcto := true; codigoresultado := 200; notificacion := 'Recibimos su solicitud. Le escribiremos pronto.'; RETURN;
      END IF;

      IF v_circ IS NULL OR NOT EXISTS (SELECT 1 FROM parametricas.par_eclesiastico e WHERE e.id_circunscripcion = v_circ AND NOT e.es_raiz AND e.estado = 'ACTIVO') THEN
        notificacion := 'Elija la diócesis'; RETURN;
      END IF;
      IF jsonb_typeof(v_parroquias) <> 'array' OR jsonb_array_length(v_parroquias) NOT BETWEEN 1 AND 50 THEN notificacion := 'Indique al menos una parroquia'; RETURN; END IF;
      -- Se guarda el nombre oficial si se eligió del directorio; si no, lo escrito, para que la empresa lo agregue.
      FOR v_par IN SELECT * FROM jsonb_array_elements(v_parroquias) LOOP
        v_nombre := NULL;
        IF NULLIF(v_par ->> 'id_sede', '') IS NOT NULL THEN
          SELECT s.nombre INTO v_nombre FROM parametricas.par_sedes s WHERE s.id_sede = (v_par ->> 'id_sede')::integer AND s.id_circunscripcion = v_circ;
          IF v_nombre IS NULL THEN notificacion := 'Esa parroquia no pertenece a la diócesis elegida'; RETURN; END IF;
        ELSE
          v_nombre := NULLIF(btrim(v_par ->> 'nombre'), '');
          IF v_nombre IS NULL OR length(v_nombre) NOT BETWEEN 3 AND 160 THEN notificacion := 'Indique el nombre de cada parroquia'; RETURN; END IF;
        END IF;
        v_nombres := v_nombres || jsonb_build_object('id_sede', NULLIF(v_par ->> 'id_sede', '')::integer, 'nombre', v_nombre);
      END LOOP;
      IF COALESCE(v_templos, 1) NOT BETWEEN 1 AND 500 OR COALESCE(v_usuarios, 1) NOT BETWEEN 1 AND 500 THEN notificacion := 'Revise la cantidad de templos y usuarios'; RETURN; END IF;
      SELECT array_agg(m.id_portal_modulo) INTO v_modulos FROM jsonb_array_elements_text(COALESCE(j -> 'modulos', '[]'::jsonb)) y(id)
        JOIN empresa.portal_modulos m ON m.id_portal_modulo = y.id::integer;
      v_promo := empresa.f_promocion_vigente(v_circ);
      INSERT INTO empresa.solicitudes_contacto (nombre, parroquia, correo, telefono, mensaje, ip, estado, transaccion, id_circunscripcion, parroquias, templos, usuarios, modulos, monto_mensual, id_promocion)
      VALUES (btrim(j ->> 'nombre'), left((SELECT string_agg(z ->> 'nombre', ', ') FROM jsonb_array_elements(v_nombres) z), 200), btrim(j ->> 'correo'), NULLIF(btrim(j ->> 'telefono'), ''),
              NULLIF(btrim(j ->> 'mensaje'), ''), left(j ->> 'ip', 60), 'NUEVA', 'REGISTRAR_SOLICITUD', v_circ, v_nombres, v_templos, v_usuarios, COALESCE(v_modulos, '{}'),
              (empresa.f_cotizar_plan(jsonb_array_length(v_nombres), v_templos, v_usuarios, v_modulos) ->> 'mensual')::numeric, (v_promo ->> 'id')::integer)
      RETURNING id_solicitud INTO datoadicional;
      correcto := true; codigoresultado := 200; notificacion := 'Recibimos su solicitud. Le escribiremos pronto.';
    END $procedure$;

    DROP FUNCTION empresa.f_listar_solicitudes();
    CREATE FUNCTION empresa.f_listar_solicitudes()
    RETURNS TABLE (id_solicitud integer, tipo varchar, nombre varchar, parroquia varchar, id_circunscripcion integer, diocesis varchar, parroquias jsonb, correo varchar, telefono varchar,
                   plan text, mensaje text, fecha_solicitud timestamptz, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb, motivo varchar,
                   titular jsonb, grupo jsonb, departamento varchar, id_movimiento integer)
    LANGUAGE sql STABLE AS $$
      SELECT s.id_solicitud, s.tipo, s.nombre, s.parroquia, s.id_circunscripcion, e.nombre, s.parroquias, s.correo, s.telefono,
             CASE WHEN s.tipo = 'PEREGRINACIONES' THEN format('Peregrinaciones: unos %s participante(s) y %s organizador(es)%s · unos Bs %s al mes', s.participantes, s.organizadores,
                                                                CASE WHEN s.con_pagina THEN ', con página pública' ELSE '' END, trim_scale(s.monto_estimado))
                  WHEN s.monto_mensual IS NOT NULL THEN concat_ws(' · ', format('%s parroquia(s), %s templo(s), %s usuario(s)', GREATEST(jsonb_array_length(s.parroquias), 1), COALESCE(s.templos, 1), COALESCE(s.usuarios, 3)),
               format('Bs %s al mes', trim_scale(s.monto_mensual)), (SELECT format('%s %s gratis', pr.cantidad, CASE pr.unidad WHEN 'MESES' THEN 'meses' ELSE 'días' END) FROM empresa.promociones pr WHERE pr.id_promocion = s.id_promocion)) END,
             s.mensaje, s.fecha_solicitud, s.estado, d.descripcion, d.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('SOLICITUDES_CONTACTO', s.estado) a
               WHERE a.transaccion <> 'RECHAZAR_PARROQUIA_SOLICITUD'
                 AND (a.transaccion <> 'RECHAZAR_SOLICITUD' OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(s.parroquias) x WHERE x ? 'id_parroquia'))
                 -- Se atiende sola al habilitar; a mano, sólo las antiguas sin parroquias en la lista.
                 AND (a.transaccion <> 'ATENDER_SOLICITUD' OR (s.tipo = 'PARROQUIA' AND jsonb_array_length(COALESCE(s.parroquias, '[]'::jsonb)) = 0))),
             s.motivo,
             (SELECT jsonb_build_object('correo', u.correo, 'nombres', u.nombres, 'apellidos', u.apellidos) FROM empresa.suscripciones su JOIN workflow.wf_usuario u ON u.id_usuario = su.id_titular
               WHERE su.id_solicitud = s.id_solicitud AND su.estado <> 'CANCELADA' ORDER BY su.id_suscripcion LIMIT 1),
             CASE WHEN s.tipo = 'PEREGRINACIONES' THEN jsonb_build_object('id', s.id_grupo_iglesia, 'nombre', COALESCE(g.nombre, s.grupo_nuevo), 'nuevo', s.grupo_nuevo IS NOT NULL,
                                                                          'id_tipo', COALESCE(s.id_tipo_grupo, (g.atributos ->> 'id_tipo')::integer), 'tipo', tg.nombre) END,
             dp.nombre, s.id_movimiento
        FROM empresa.solicitudes_contacto s
        LEFT JOIN parametricas.par_eclesiastico e ON e.id_circunscripcion = s.id_circunscripcion
        LEFT JOIN parametricas.par_clasificador g ON g.id_clasificador = s.id_grupo_iglesia
        LEFT JOIN parametricas.par_clasificador tg ON tg.id_clasificador = COALESCE(s.id_tipo_grupo, (g.atributos ->> 'id_tipo')::integer)
        LEFT JOIN parametricas.par_territorial dp ON dp.id_parametro = s.id_departamento
        JOIN workflow.wf_estados d ON d.tabla = 'SOLICITUDES_CONTACTO' AND d.estado = s.estado
       ORDER BY s.fecha_solicitud DESC LIMIT 200
    $$;

    CREATE OR REPLACE PROCEDURE empresa.p_gestion_solicitud(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_fila empresa.solicitudes_contacto%ROWTYPE;
      v_sig varchar;
      v_motivo text := NULLIF(btrim(j ->> 'motivo'), '');
      v_idx integer := NULLIF(j ->> 'indice', '')::integer;
    BEGIN
      IF NOT workflow.f_ctx_es_empresa() THEN ${DENEGADO} END IF;
      SELECT * INTO v_fila FROM empresa.solicitudes_contacto WHERE id_solicitud = NULLIF(j ->> 'id_solicitud', '')::integer FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(v_fila.estado, v_tr, 'SOLICITUDES_CONTACTO');
      IF v_fila.id_solicitud IS NULL OR v_sig IS NULL THEN ${DENEGADO} END IF;
      IF v_tr IN ('RECHAZAR_SOLICITUD', 'RECHAZAR_PARROQUIA_SOLICITUD') AND length(COALESCE(v_motivo, '')) NOT BETWEEN 5 AND 500 THEN
        notificacion := 'Escriba el motivo (de 5 a 500 caracteres)'; RETURN;
      END IF;

      IF v_tr = 'RECHAZAR_PARROQUIA_SOLICITUD' THEN
        IF v_fila.tipo <> 'PARROQUIA' OR v_idx IS NULL OR v_idx NOT BETWEEN 0 AND jsonb_array_length(v_fila.parroquias) - 1
           OR (v_fila.parroquias -> v_idx) ? 'id_parroquia' OR (v_fila.parroquias -> v_idx) ? 'rechazada' THEN
          notificacion := 'Esa parroquia de la solicitud ya fue atendida'; RETURN;
        END IF;
        UPDATE empresa.solicitudes_contacto SET parroquias = jsonb_set(parroquias, ARRAY[v_idx::text], (parroquias -> v_idx) || jsonb_build_object('rechazada', true, 'motivo', v_motivo))
         WHERE id_solicitud = v_fila.id_solicitud;
        PERFORM empresa.f_cerrar_solicitud(v_fila.id_solicitud);
        datoadicional := v_fila.id_solicitud; correcto := true; codigoresultado := 200; notificacion := 'Parroquia rechazada. Se le avisó por correo.'; RETURN;
      END IF;

      IF v_tr = 'RECHAZAR_SOLICITUD' AND EXISTS (SELECT 1 FROM jsonb_array_elements(v_fila.parroquias) x WHERE x ? 'id_parroquia') THEN
        notificacion := 'Ya se habilitó una parroquia de esta solicitud: rechace las que faltan una por una'; RETURN;
      END IF;
      UPDATE empresa.solicitudes_contacto SET estado = v_sig, transaccion = v_tr, id_atendido_por = workflow.f_ctx_usuario(), fecha_atencion = now(),
             motivo = CASE WHEN v_tr = 'RECHAZAR_SOLICITUD' THEN v_motivo ELSE motivo END
       WHERE id_solicitud = v_fila.id_solicitud;
      datoadicional := v_fila.id_solicitud; correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN v_tr = 'RECHAZAR_SOLICITUD' THEN 'Solicitud rechazada. Se le avisó por correo.' ELSE 'Solicitud atendida' END;
    END $procedure$;

    -- Lo que necesita el correo de rechazo. Sólo la empresa.
    CREATE FUNCTION empresa.f_aviso_rechazo(p_sol integer, p_indice integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('nombre', s.nombre, 'correo', s.correo, 'tipo', s.tipo,
               'que', CASE WHEN p_indice IS NOT NULL THEN s.parroquias -> p_indice ->> 'nombre' WHEN s.tipo = 'PEREGRINACIONES' THEN 'el módulo de peregrinaciones para ' || s.parroquia ELSE s.parroquia END,
               'motivo', CASE WHEN p_indice IS NOT NULL THEN s.parroquias -> p_indice ->> 'motivo' ELSE s.motivo END)
        FROM empresa.solicitudes_contacto s WHERE s.id_solicitud = p_sol AND workflow.f_ctx_es_empresa()
    $$;
  `);

  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- grupos de la Iglesia
    CREATE FUNCTION empresa.f_grupos_iglesia() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN workflow.f_ctx_es_empresa() THEN jsonb_build_object(
        'tipos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id_clasificador, 'nombre', t.nombre) ORDER BY t.orden, t.nombre), '[]'::jsonb)
                    FROM parametricas.par_clasificador t JOIN parametricas.par_clasificador p ON p.id_clasificador = t.id_padre WHERE p.codigo = 'TIPO_GRUPO_IGLESIA' AND p.id_padre IS NULL AND t.estado = 'ACTIVO'),
        'grupos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.id_clasificador, 'nombre', g.nombre, 'id_tipo', (g.atributos ->> 'id_tipo')::integer, 'tipo', t.nombre, 'estado', g.estado,
                     'movimientos', (SELECT count(*) FROM parroquia.parroquias pa WHERE pa.id_grupo_iglesia = g.id_clasificador)) ORDER BY g.nombre), '[]'::jsonb)
                    FROM parametricas.par_clasificador g JOIN parametricas.par_clasificador p ON p.id_clasificador = g.id_padre
                    LEFT JOIN parametricas.par_clasificador t ON t.id_clasificador = (g.atributos ->> 'id_tipo')::integer
                   WHERE p.codigo = 'GRUPO_IGLESIA' AND p.id_padre IS NULL)) END
    $$;

    CREATE PROCEDURE empresa.p_gestion_grupo_iglesia(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_id integer := NULLIF(j ->> 'id', '')::integer;
      v_tipo integer := NULLIF(j ->> 'id_tipo', '')::integer;
      v_nombre text := btrim(COALESCE(j ->> 'nombre', ''));
      v_padre integer;
      v_codigo text;
    BEGIN
      IF NOT peregrinaciones.f_es_admin() OR COALESCE(v_tr, '') NOT IN ('CREAR_GRUPO_IGLESIA', 'EDITAR_GRUPO_IGLESIA', 'INHABILITAR_GRUPO_IGLESIA', 'HABILITAR_GRUPO_IGLESIA') THEN ${DENEGADO} END IF;
      SELECT id_clasificador INTO v_padre FROM parametricas.par_clasificador WHERE codigo = 'GRUPO_IGLESIA' AND id_padre IS NULL;
      IF v_tr <> 'CREAR_GRUPO_IGLESIA' AND NOT EXISTS (SELECT 1 FROM parametricas.par_clasificador WHERE id_clasificador = v_id AND id_padre = v_padre) THEN ${DENEGADO} END IF;
      IF v_tr IN ('INHABILITAR_GRUPO_IGLESIA', 'HABILITAR_GRUPO_IGLESIA') THEN
        UPDATE parametricas.par_clasificador SET estado = CASE v_tr WHEN 'HABILITAR_GRUPO_IGLESIA' THEN 'ACTIVO' ELSE 'INACTIVO' END,
               transaccion = CASE v_tr WHEN 'HABILITAR_GRUPO_IGLESIA' THEN 'HABILITAR_CLASIFICADOR' ELSE 'INHABILITAR_CLASIFICADOR' END,
               id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_clasificador = v_id;
        datoadicional := v_id; correcto := true; codigoresultado := 200;
        notificacion := CASE v_tr WHEN 'HABILITAR_GRUPO_IGLESIA' THEN 'Grupo habilitado' ELSE 'Grupo inhabilitado: ya no aparece en la lista' END; RETURN;
      END IF;
      IF length(v_nombre) NOT BETWEEN 3 AND 200 THEN notificacion := 'Indique el nombre del grupo'; RETURN; END IF;
      IF v_tipo IS NULL OR NOT ${enClas('TIPO_GRUPO_IGLESIA', 'v_tipo')} THEN notificacion := 'Elija el tipo de grupo'; RETURN; END IF;
      v_codigo := left(upper(regexp_replace(extensiones.unaccent(v_nombre), '[^A-Za-z0-9]+', '_', 'g')), 50);
      IF EXISTS (SELECT 1 FROM parametricas.par_clasificador WHERE id_padre = v_padre AND codigo = v_codigo AND id_clasificador IS DISTINCT FROM v_id) THEN
        notificacion := 'Ya existe un grupo con ese nombre'; RETURN;
      END IF;
      IF v_tr = 'CREAR_GRUPO_IGLESIA' THEN
        INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, estado, transaccion, id_creado_por)
        VALUES (v_padre, v_codigo, v_nombre, 100, jsonb_build_object('id_tipo', v_tipo), 'ACTIVO', 'CREAR_CLASIFICADOR', workflow.f_ctx_usuario())
        RETURNING id_clasificador INTO datoadicional;
        notificacion := 'Grupo agregado';
      ELSE
        UPDATE parametricas.par_clasificador SET nombre = v_nombre, atributos = atributos || jsonb_build_object('id_tipo', v_tipo), transaccion = 'EDITAR_CLASIFICADOR',
               id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_clasificador = v_id;
        datoadicional := v_id; notificacion := 'Grupo actualizado';
      END IF;
      correcto := true; codigoresultado := 200;
    END $procedure$;

    -- Para el portal: tipos, grupos y departamentos de la solicitud de peregrinaciones.
    CREATE FUNCTION empresa.f_portal_grupos() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'tipos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre) ORDER BY c.orden), '[]'::jsonb) FROM parametricas.f_clasificador('TIPO_GRUPO_IGLESIA') c),
        'grupos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.id_clasificador, 'nombre', g.nombre, 'descripcion', t.nombre) ORDER BY g.nombre), '[]'::jsonb)
                     FROM parametricas.par_clasificador g JOIN parametricas.par_clasificador p ON p.id_clasificador = g.id_padre
                     LEFT JOIN parametricas.par_clasificador t ON t.id_clasificador = (g.atributos ->> 'id_tipo')::integer
                    WHERE p.codigo = 'GRUPO_IGLESIA' AND p.id_padre IS NULL AND g.estado = 'ACTIVO'),
        'departamentos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id_parametro, 'nombre', t.nombre) ORDER BY t.nombre), '[]'::jsonb) FROM parametricas.par_territorial t WHERE t.id_nivel = 1))
    $$;

    -- ---------------------------------------------------------------- soporte
    CREATE TABLE empresa.soporte_lineas (
      id_linea integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_colaborador integer NOT NULL REFERENCES empresa.colaboradores (id_colaborador),
      nombre_visible varchar(60) NOT NULL,
      celular varchar(20) NOT NULL,
      temas integer[] NOT NULL CHECK (cardinality(temas) BETWEEN 1 AND 20),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE TABLE empresa.soporte_horarios (
      id_horario integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_linea integer NOT NULL REFERENCES empresa.soporte_lineas (id_linea) ON DELETE CASCADE,
      dia smallint NOT NULL CHECK (dia BETWEEN 1 AND 7),
      desde time NOT NULL,
      hasta time NOT NULL,
      CHECK (hasta > desde)
    );
    CREATE INDEX ix_soporte_horarios ON empresa.soporte_horarios (id_linea, dia);
    CREATE TABLE empresa.consultas_soporte (
      id_consulta integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      nombre varchar(160) NOT NULL,
      correo varchar(200) NOT NULL,
      telefono varchar(20),
      id_tema integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      mensaje varchar(2000) NOT NULL,
      ip varchar(60),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      fecha_consulta timestamptz NOT NULL DEFAULT now(),
      id_atendido_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_atencion timestamptz
    );
    CREATE INDEX ix_consultas_soporte ON empresa.consultas_soporte (estado, fecha_consulta DESC);
    REVOKE ALL ON empresa.soporte_lineas, empresa.soporte_horarios, empresa.consultas_soporte FROM pc_app;
    ${flujo()}

    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES (105, 'EMPRESA', 90, 'Soporte', '/empresa/soporte', 'support_agent', 6);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('EMPRESA_ADMIN', 105);

    CREATE FUNCTION empresa.f_soporte_admin() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN peregrinaciones.f_es_admin() THEN jsonb_build_object(
        'temas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre) ORDER BY c.orden), '[]'::jsonb) FROM parametricas.f_clasificador('TEMA_SOPORTE') c),
        'colaboradores', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_colaborador, 'nombre', c.nombres || ' ' || c.apellidos, 'descripcion', c.celular, 'celular', c.celular, 'nombres', c.nombres)
                            ORDER BY c.nombres, c.apellidos), '[]'::jsonb) FROM empresa.colaboradores c WHERE c.estado = 'ACEPTADO'),
        'acciones', ${acciones('LINEAS_SOPORTE', `'INICIAL'`)},
        'lineas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', l.id_linea, 'id_colaborador', l.id_colaborador, 'colaborador', c.nombres || ' ' || c.apellidos,
                     'nombre_visible', l.nombre_visible, 'celular', l.celular, 'temas', to_jsonb(l.temas),
                     'temas_nombres', (SELECT string_agg(t.nombre, ', ' ORDER BY t.orden) FROM parametricas.par_clasificador t WHERE t.id_clasificador = ANY (l.temas)),
                     'horarios', (SELECT COALESCE(jsonb_agg(jsonb_build_object('dia', h.dia, 'desde', to_char(h.desde, 'HH24:MI'), 'hasta', to_char(h.hasta, 'HH24:MI')) ORDER BY h.dia, h.desde), '[]'::jsonb)
                                    FROM empresa.soporte_horarios h WHERE h.id_linea = l.id_linea),
                     'estado', l.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono, 'acciones', ${acciones('LINEAS_SOPORTE', 'l.estado')}) ORDER BY l.nombre_visible), '[]'::jsonb)
                     FROM empresa.soporte_lineas l JOIN empresa.colaboradores c ON c.id_colaborador = l.id_colaborador
                     JOIN workflow.wf_estados e ON e.tabla = 'LINEAS_SOPORTE' AND e.estado = l.estado),
        'consultas', (SELECT COALESCE(jsonb_agg(x ORDER BY x ->> 'fecha' DESC), '[]'::jsonb) FROM (
                        SELECT jsonb_build_object('id', k.id_consulta, 'nombre', k.nombre, 'correo', k.correo, 'telefono', k.telefono, 'tema', t.nombre, 'mensaje', k.mensaje,
                                 'fecha', k.fecha_consulta, 'estado', k.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono, 'acciones', ${acciones('CONSULTAS_SOPORTE', 'k.estado')}) x
                          FROM empresa.consultas_soporte k JOIN parametricas.par_clasificador t ON t.id_clasificador = k.id_tema
                          JOIN workflow.wf_estados e ON e.tabla = 'CONSULTAS_SOPORTE' AND e.estado = k.estado
                         ORDER BY k.fecha_consulta DESC LIMIT 300) z),
        'pendientes', (SELECT count(*) FROM empresa.consultas_soporte WHERE estado = 'NUEVA')) END
    $$;

    CREATE PROCEDURE empresa.p_gestion_linea_soporte(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      l empresa.soporte_lineas%ROWTYPE;
      v_sig varchar;
      v_temas integer[];
      v_h jsonb;
      v_id integer;
    BEGIN
      IF NOT peregrinaciones.f_es_admin() THEN ${DENEGADO} END IF;
      SELECT * INTO l FROM empresa.soporte_lineas WHERE id_linea = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(l.estado, 'INICIAL'), v_tr, 'LINEAS_SOPORTE');
      IF v_sig IS NULL OR (l.id_linea IS NULL) <> (v_tr = 'CREAR_LINEA_SOPORTE') THEN ${DENEGADO} END IF;

      IF v_tr IN ('DESACTIVAR_LINEA_SOPORTE', 'ACTIVAR_LINEA_SOPORTE') THEN
        UPDATE empresa.soporte_lineas SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_linea = l.id_linea;
        datoadicional := l.id_linea; correcto := true; codigoresultado := 200;
        notificacion := CASE v_tr WHEN 'ACTIVAR_LINEA_SOPORTE' THEN 'La línea vuelve a atender' ELSE 'La línea dejó de atender' END; RETURN;
      END IF;

      IF NOT EXISTS (SELECT 1 FROM empresa.colaboradores WHERE id_colaborador = NULLIF(j ->> 'id_colaborador', '')::integer AND estado = 'ACEPTADO') THEN
        notificacion := 'Elija un colaborador aceptado'; RETURN;
      END IF;
      IF length(btrim(COALESCE(j ->> 'nombre_visible', ''))) NOT BETWEEN 2 AND 60 THEN notificacion := 'Indique el nombre que verán las personas'; RETURN; END IF;
      IF NOT COALESCE(parametricas.f_telefono_valido(btrim(j ->> 'celular')), false) THEN notificacion := 'El celular debe tener 8 dígitos y no empezar con 0'; RETURN; END IF;
      SELECT array_agg(DISTINCT x::integer) INTO v_temas FROM jsonb_array_elements_text(COALESCE(j -> 'temas', '[]'::jsonb)) x;
      IF v_temas IS NULL OR EXISTS (SELECT 1 FROM unnest(v_temas) t WHERE NOT ${enClas('TEMA_SOPORTE', 't')}) THEN notificacion := 'Elija los temas que atiende'; RETURN; END IF;
      IF jsonb_typeof(j -> 'horarios') IS DISTINCT FROM 'array' OR jsonb_array_length(j -> 'horarios') NOT BETWEEN 1 AND 50 THEN notificacion := 'Indique al menos un horario de atención'; RETURN; END IF;
      FOR v_h IN SELECT * FROM jsonb_array_elements(j -> 'horarios') LOOP
        IF COALESCE(v_h ->> 'dia', '') !~ '^[1-7]$' OR COALESCE(v_h ->> 'desde', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR COALESCE(v_h ->> 'hasta', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
           OR (v_h ->> 'hasta')::time <= (v_h ->> 'desde')::time THEN
          notificacion := 'Revise los horarios: cada uno con su día, y la hora de fin después de la de inicio'; RETURN;
        END IF;
      END LOOP;
      IF EXISTS (SELECT 1 FROM jsonb_array_elements(j -> 'horarios') a, jsonb_array_elements(j -> 'horarios') b
                  WHERE a <> b AND a ->> 'dia' = b ->> 'dia' AND (a ->> 'desde')::time < (b ->> 'hasta')::time AND (b ->> 'desde')::time < (a ->> 'hasta')::time) THEN
        notificacion := 'Hay horarios que se cruzan el mismo día'; RETURN;
      END IF;

      IF v_tr = 'CREAR_LINEA_SOPORTE' THEN
        INSERT INTO empresa.soporte_lineas (id_colaborador, nombre_visible, celular, temas, estado, transaccion, id_creado_por)
        VALUES ((j ->> 'id_colaborador')::integer, btrim(j ->> 'nombre_visible'), btrim(j ->> 'celular'), v_temas, v_sig, v_tr, workflow.f_ctx_usuario())
        RETURNING id_linea INTO v_id;
      ELSE
        v_id := l.id_linea;
        UPDATE empresa.soporte_lineas SET id_colaborador = (j ->> 'id_colaborador')::integer, nombre_visible = btrim(j ->> 'nombre_visible'), celular = btrim(j ->> 'celular'),
               temas = v_temas, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_linea = v_id;
        DELETE FROM empresa.soporte_horarios WHERE id_linea = v_id;
      END IF;
      INSERT INTO empresa.soporte_horarios (id_linea, dia, desde, hasta)
      SELECT v_id, (h ->> 'dia')::smallint, (h ->> 'desde')::time, (h ->> 'hasta')::time FROM jsonb_array_elements(j -> 'horarios') h;
      datoadicional := v_id; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'CREAR_LINEA_SOPORTE' THEN 'Línea de soporte creada' ELSE 'Línea actualizada' END;
    END $procedure$;

    CREATE PROCEDURE empresa.p_gestion_consulta_soporte(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      k empresa.consultas_soporte%ROWTYPE;
      v_sig varchar;
    BEGIN
      IF NOT peregrinaciones.f_es_admin() THEN ${DENEGADO} END IF;
      SELECT * INTO k FROM empresa.consultas_soporte WHERE id_consulta = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(k.estado, j ->> 'transaccion', 'CONSULTAS_SOPORTE');
      IF k.id_consulta IS NULL OR v_sig IS NULL THEN ${DENEGADO} END IF;
      UPDATE empresa.consultas_soporte SET estado = v_sig, transaccion = j ->> 'transaccion', id_atendido_por = workflow.f_ctx_usuario(), fecha_atencion = now() WHERE id_consulta = k.id_consulta;
      datoadicional := k.id_consulta; correcto := true; codigoresultado := 200; notificacion := 'Consulta atendida';
    END $procedure$;

    -- Para el botón del portal: por tema, quién atiende ahora y los horarios de la semana.
    CREATE FUNCTION empresa.f_soporte_publico() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH ahora AS (
        SELECT (now() AT TIME ZONE COALESCE(NULLIF(empresa.f_config_texto('SOPORTE_ZONA_HORARIA'), ''), 'America/La_Paz')) AS t
      )
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre,
               'disponibles', (SELECT COALESCE(jsonb_agg(DISTINCT jsonb_build_object('nombre', l.nombre_visible, 'celular', l.celular)), '[]'::jsonb)
                                 FROM empresa.soporte_lineas l JOIN empresa.soporte_horarios h ON h.id_linea = l.id_linea, ahora a
                                WHERE l.estado = 'ACTIVA' AND c.id = ANY (l.temas) AND h.dia = extract(isodow FROM a.t) AND a.t::time >= h.desde AND a.t::time < h.hasta),
               'horarios', (SELECT COALESCE(jsonb_agg(jsonb_build_object('dia', z.dia, 'desde', to_char(z.desde, 'HH24:MI'), 'hasta', to_char(z.hasta, 'HH24:MI')) ORDER BY z.dia, z.desde), '[]'::jsonb)
                              FROM (SELECT DISTINCT h.dia, h.desde, h.hasta FROM empresa.soporte_lineas l JOIN empresa.soporte_horarios h ON h.id_linea = l.id_linea
                                     WHERE l.estado = 'ACTIVA' AND c.id = ANY (l.temas)) z)) ORDER BY c.orden), '[]'::jsonb)
        FROM parametricas.f_clasificador('TEMA_SOPORTE') c
    $$;

    CREATE PROCEDURE empresa.p_registrar_consulta_soporte(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tema integer := NULLIF(j ->> 'id_tema', '')::integer;
    BEGIN
      IF length(btrim(COALESCE(j ->> 'nombre', ''))) NOT BETWEEN 3 AND 160 THEN notificacion := 'Indique su nombre'; RETURN; END IF;
      IF length(j ->> 'correo') > 200 OR NOT parametricas.f_correo_valido(COALESCE(j ->> 'correo', '')) THEN notificacion := 'Indique un correo válido'; RETURN; END IF;
      IF NULLIF(btrim(j ->> 'telefono'), '') IS NOT NULL AND NOT parametricas.f_telefono_valido(btrim(j ->> 'telefono')) THEN notificacion := 'El celular debe tener 8 dígitos y no empezar con 0'; RETURN; END IF;
      IF v_tema IS NULL OR NOT ${enClas('TEMA_SOPORTE', 'v_tema')} THEN notificacion := 'Elija el tema de su consulta'; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'mensaje', ''))) NOT BETWEEN 5 AND 2000 THEN notificacion := 'Escriba su consulta (de 5 a 2.000 caracteres)'; RETURN; END IF;
      INSERT INTO empresa.consultas_soporte (nombre, correo, telefono, id_tema, mensaje, ip, estado, transaccion)
      VALUES (btrim(j ->> 'nombre'), btrim(j ->> 'correo'), NULLIF(btrim(j ->> 'telefono'), ''), v_tema, btrim(j ->> 'mensaje'), left(j ->> 'ip', 60), 'NUEVA', 'REGISTRAR_CONSULTA')
      RETURNING id_consulta INTO datoadicional;
      correcto := true; codigoresultado := 200; notificacion := 'Recibimos su consulta. Le responderemos en el próximo horario de atención.';
    END $procedure$;
  `);
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    DROP PROCEDURE empresa.p_registrar_consulta_soporte(text, boolean, text, integer, integer), empresa.p_gestion_consulta_soporte(text, boolean, text, integer, integer),
      empresa.p_gestion_linea_soporte(text, boolean, text, integer, integer), empresa.p_gestion_grupo_iglesia(text, boolean, text, integer, integer);
    DROP FUNCTION empresa.f_soporte_publico(), empresa.f_soporte_admin(), empresa.f_portal_grupos(), empresa.f_grupos_iglesia(), empresa.f_aviso_rechazo(integer, integer);
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu = 105;
    DELETE FROM workflow.wf_menus WHERE nro_menu = 105;
    DROP TABLE empresa.consultas_soporte, empresa.soporte_horarios, empresa.soporte_lineas;
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_transiciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_transacciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_estados WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_tablas WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});

    -- Se restauran las definiciones anteriores.
    DO $restaurar$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT firma, definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP
        EXECUTE 'DROP ROUTINE ' || r.firma;
        EXECUTE r.definicion;
      END LOOP;
    END $restaurar$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP FUNCTION empresa.f_resolver_grupo_iglesia(jsonb), empresa.f_cerrar_solicitud(integer);

    -- Las solicitudes rechazadas vuelven a nuevas (el estado ya no existe) y las de movimientos se borran.
    UPDATE empresa.solicitudes_contacto SET estado = 'NUEVA', transaccion = 'REGISTRAR_SOLICITUD' WHERE estado = 'RECHAZADA';
    UPDATE empresa.solicitudes_contacto SET parroquias = (SELECT COALESCE(jsonb_agg(x - 'rechazada' - 'motivo'), '[]'::jsonb) FROM jsonb_array_elements(parroquias) x) WHERE parroquias::text LIKE '%rechazada%';
    DELETE FROM empresa.solicitudes_contacto WHERE tipo = 'PEREGRINACIONES';
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla = 'SOLICITUDES_CONTACTO' AND transaccion IN ('RECHAZAR_SOLICITUD', 'RECHAZAR_PARROQUIA_SOLICITUD');
    DELETE FROM workflow.wf_transiciones WHERE tabla = 'SOLICITUDES_CONTACTO' AND transaccion IN ('RECHAZAR_SOLICITUD', 'RECHAZAR_PARROQUIA_SOLICITUD');
    DELETE FROM workflow.wf_transacciones WHERE tabla = 'SOLICITUDES_CONTACTO' AND transaccion IN ('RECHAZAR_SOLICITUD', 'RECHAZAR_PARROQUIA_SOLICITUD');
    DELETE FROM workflow.wf_estados WHERE tabla = 'SOLICITUDES_CONTACTO' AND estado = 'RECHAZADA';
    ALTER TABLE parroquia.parroquias DROP COLUMN id_grupo_iglesia;
    ALTER TABLE empresa.solicitudes_contacto DROP CONSTRAINT solicitudes_grupo_check, DROP COLUMN id_movimiento, DROP COLUMN motivo, DROP COLUMN monto_estimado, DROP COLUMN con_pagina,
      DROP COLUMN organizadores, DROP COLUMN participantes, DROP COLUMN id_departamento, DROP COLUMN id_tipo_grupo, DROP COLUMN grupo_nuevo, DROP COLUMN id_grupo_iglesia, DROP COLUMN tipo;
    ${Object.keys(CLASIFICADORES).reverse().map((c) => `DELETE FROM parametricas.par_clasificador WHERE id_padre = (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo = ${q(c)} AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo = ${q(c)} AND id_padre IS NULL;`).join('\n    ')}
    DELETE FROM parametricas.par_configuracion WHERE clave = 'SOPORTE_ZONA_HORARIA';
  `);
};
