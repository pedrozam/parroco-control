// Usuarios de los movimientos. Un movimiento es el lugar de trabajo de su gente, así que nadie necesita una parroquia:
// - La sesión sabe si el lugar es una parroquia o un movimiento, y el menú y los accesos usan el nombre que corresponde.
// - La empresa cambia al responsable de un movimiento, a pedido de éste y con motivo. Quien deja de serlo se queda sin
//   acceso; el nuevo responsable puede reactivarlo como organizador desde Usuarios.
export const shorthands = undefined;

const MIG = '1836200000000';
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, peregrinaciones, parroquia, empresa, workflow, parametricas, extensiones`;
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

const MOVIMIENTO = 'peregrinaciones.p_gestion_movimiento(text,boolean,text,integer,integer)';
const USUARIOS = 'workflow.p_gestion_usuario_parroquia(text,boolean,text,integer,integer)';
const RESPALDO = ['workflow.f_mis_parroquias(integer)', 'workflow.f_menu_usuario()', 'workflow.f_accesos_usuario()', 'peregrinaciones.f_movimientos()', MOVIMIENTO, USUARIOS];

const CAMBIAR = `      IF v_tr = 'CAMBIAR_RESPONSABLE' THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
        SELECT s.id_titular INTO v_anterior FROM empresa.suscripciones s WHERE s.id_suscripcion = m.id_suscripcion FOR UPDATE;
        IF NULLIF(j ->> 'id_usuario', '') IS NOT NULL THEN
          -- Alguien que ya trabaja en el movimiento se elige de la lista.
          SELECT pu.id_usuario INTO v_nuevo FROM workflow.wf_perfiles_usuario pu
           WHERE pu.id_usuario = (j ->> 'id_usuario')::integer AND pu.id_parroquia = m.id_parroquia AND pu.estado_wf = 'ACTIVO' AND pu.perfil IN ('ORGANIZADOR', 'EQUIPO_VIAJE') LIMIT 1;
          IF v_nuevo IS NULL THEN notificacion := 'Elija a una persona del movimiento'; RETURN; END IF;
          v_es_nuevo := false;
        ELSE
          IF NOT COALESCE(parametricas.f_correo_valido(btrim(j ->> 'correo')), false) THEN notificacion := 'Indique un correo válido del nuevo responsable'; RETURN; END IF;
          IF length(btrim(COALESCE(j ->> 'nombres', ''))) < 2 OR length(btrim(COALESCE(j ->> 'apellidos', ''))) < 2 THEN notificacion := 'Indique los nombres y apellidos del nuevo responsable'; RETURN; END IF;
          IF NULLIF(btrim(j ->> 'telefono'), '') IS NOT NULL AND NOT COALESCE(parametricas.f_telefono_valido(btrim(j ->> 'telefono')), false) THEN notificacion := 'El celular debe tener 8 dígitos y no iniciar en 0'; RETURN; END IF;
          SELECT * INTO v_usr FROM workflow.f_asegurar_usuario(jsonb_build_object('correo', btrim(j ->> 'correo'), 'nombres', j ->> 'nombres', 'apellidos', j ->> 'apellidos',
                                                                                  'telefono', j ->> 'telefono', 'password_hash', j ->> 'password_hash'));
          v_nuevo := v_usr.id_usuario;
          v_es_nuevo := v_usr.es_nuevo;
        END IF;
        IF v_nuevo = v_anterior THEN notificacion := 'Esa persona ya es la responsable del movimiento'; RETURN; END IF;

        -- El anterior se queda sin acceso al movimiento. Queda como organizador retirado para que el nuevo responsable lo vea
        -- en Usuarios y, si quiere, lo reactive. Sus inscripciones como participante no cambian.
        DELETE FROM workflow.wf_perfiles_usuario WHERE id_usuario = v_anterior AND perfil = 'RESPONSABLE_MOVIMIENTO' AND id_parroquia = m.id_parroquia;
        INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_parroquia, estado_wf, transaccion, id_creado_por)
        VALUES (v_anterior, 'ORGANIZADOR', m.id_parroquia, 'INACTIVO', 'RETIRAR_USUARIO', workflow.f_ctx_usuario())
        ON CONFLICT (id_usuario, perfil, COALESCE(id_parroquia, 0)) DO UPDATE
          SET estado_wf = 'INACTIVO', transaccion = 'RETIRAR_USUARIO', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now();
        UPDATE workflow.wf_perfiles_usuario SET estado_wf = 'INACTIVO', transaccion = 'RETIRAR_USUARIO', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_usuario = v_anterior AND perfil = 'EQUIPO_VIAJE' AND id_parroquia = m.id_parroquia AND estado_wf = 'ACTIVO';
        DELETE FROM workflow.wf_perfiles_usuario WHERE id_usuario = v_nuevo AND perfil = 'ORGANIZADOR' AND id_parroquia = m.id_parroquia;
        INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_parroquia, transaccion, id_creado_por)
        VALUES (v_nuevo, 'RESPONSABLE_MOVIMIENTO', m.id_parroquia, 'ASIGNAR_USUARIO', workflow.f_ctx_usuario());
        UPDATE empresa.suscripciones SET id_titular = v_nuevo, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_suscripcion = m.id_suscripcion;
        INSERT INTO peregrinaciones.cambios_responsable (id_movimiento, id_anterior, id_nuevo, motivo, id_creado_por)
        VALUES (m.id_parroquia, v_anterior, v_nuevo, btrim(j ->> 'motivo'), workflow.f_ctx_usuario())
        RETURNING id_cambio INTO datoadicional;
        correcto := true; codigoresultado := CASE WHEN v_es_nuevo THEN 201 ELSE 200 END; notificacion := 'Responsable cambiado'; RETURN;
      END IF;

`;

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${RESPALDO.map(q).join(', ')}]) f;

    -- ---------------------------------------------------------------- nombres según el lugar
    ALTER TABLE workflow.wf_menus ADD COLUMN nombre_movimiento varchar(100);
    ALTER TABLE workflow.wf_accesos_directos ADD COLUMN titulo_movimiento varchar(100), ADD COLUMN descripcion_movimiento varchar(255);
    UPDATE workflow.wf_menus SET nombre_movimiento = 'Mi movimiento' WHERE nombre = 'Mi parroquia' AND ruta IS NULL;
    UPDATE workflow.wf_menus SET nombre_movimiento = 'Personas' WHERE ruta = '/feligreses';
    UPDATE workflow.wf_accesos_directos SET descripcion_movimiento = 'Agrega a quienes organizan los viajes' WHERE ruta = '/parroquia/usuarios';
    UPDATE workflow.wf_accesos_directos SET descripcion_movimiento = 'Ajusta las listas propias de tu movimiento' WHERE ruta = '/parroquia/clasificadores';
    UPDATE workflow.wf_accesos_directos SET titulo_movimiento = 'Personas' WHERE ruta = '/feligreses';

    -- La sesión necesita saber qué es cada lugar: cambia lo que devuelve, por eso se vuelve a crear.
    DROP FUNCTION workflow.f_mis_parroquias(integer);
    CREATE FUNCTION workflow.f_mis_parroquias(p_id_usuario integer)
    RETURNS TABLE (id_parroquia integer, nombre varchar, perfiles text[], es_titular boolean, logo varchar, color_principal varchar, tipo varchar)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, workflow, parroquia AS $$
      SELECT pa.id_parroquia, pa.nombre, array_agg(p.descripcion::text ORDER BY p.orden), bool_or(p.es_titular), pa.logo, pa.color_principal, pa.tipo
        FROM workflow.wf_perfiles_usuario pu
        JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil AND p.estado_wf = 'ACTIVO' AND p.ambito = 'PARROQUIA'
        JOIN parroquia.parroquias pa ON pa.id_parroquia = pu.id_parroquia AND pa.estado = 'ACTIVA'
       WHERE pu.id_usuario = p_id_usuario AND pu.estado_wf = 'ACTIVO'
       GROUP BY pa.id_parroquia
       ORDER BY pa.nombre
    $$;

    -- ---------------------------------------------------------------- cambio de responsable
    CREATE TABLE peregrinaciones.cambios_responsable (
      id_cambio serial PRIMARY KEY,
      id_movimiento integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia) ON DELETE CASCADE,
      id_anterior integer NOT NULL REFERENCES workflow.wf_usuario (id_usuario),
      id_nuevo integer NOT NULL REFERENCES workflow.wf_usuario (id_usuario),
      motivo varchar(300) NOT NULL,
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX ix_cambios_responsable_movimiento ON peregrinaciones.cambios_responsable (id_movimiento, fecha_creado DESC);
    REVOKE ALL ON peregrinaciones.cambios_responsable FROM pc_app;

    -- A quién avisar después de un cambio. Sólo la empresa lo puede leer.
    CREATE FUNCTION peregrinaciones.f_aviso_cambio_responsable(p_cambio integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN peregrinaciones.f_es_admin() THEN (
        SELECT jsonb_build_object('movimiento', pa.nombre,
                 'nuevo', jsonb_build_object('correo', un.correo, 'nombres', un.nombres),
                 'anterior', jsonb_build_object('correo', ua.correo, 'nombres', ua.nombres))
          FROM peregrinaciones.cambios_responsable k
          JOIN parroquia.parroquias pa ON pa.id_parroquia = k.id_movimiento
          JOIN workflow.wf_usuario un ON un.id_usuario = k.id_nuevo
          JOIN workflow.wf_usuario ua ON ua.id_usuario = k.id_anterior
         WHERE k.id_cambio = p_cambio) END
    $$;

    -- A quién avisar cuando una cuenta que ya existía recibe acceso a un lugar. Sólo dentro de ese lugar.
    CREATE FUNCTION workflow.f_aviso_acceso(p_perfil_usuario integer) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, workflow, parroquia AS $$
      SELECT jsonb_build_object('correo', u.correo, 'nombres', u.nombres, 'lugar', pa.nombre, 'perfil', p.descripcion)
        FROM workflow.wf_perfiles_usuario pu
        JOIN workflow.wf_usuario u ON u.id_usuario = pu.id_usuario
        JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil
        JOIN parroquia.parroquias pa ON pa.id_parroquia = pu.id_parroquia
       WHERE pu.id_perfil_usuario = p_perfil_usuario AND pu.id_parroquia = workflow.f_ctx_parroquia()
    $$;
  `);

  pgm.sql(parche('workflow.f_menu_usuario()', [[
    `SELECT nro_menu, nro_menu_padre, nombre, descripcion, ruta, icono, orden FROM permitidos ORDER BY orden`,
    `SELECT nro_menu, nro_menu_padre,
             COALESCE(CASE WHEN parroquia.f_tipo_entidad(workflow.f_ctx_parroquia()) = 'MOVIMIENTO' THEN nombre_movimiento END, nombre)::varchar,
             descripcion, ruta, icono, orden FROM permitidos ORDER BY orden`,
  ]]));
  pgm.sql(parche('workflow.f_accesos_usuario()', [
    [`      v_n integer;`, `      v_n integer;
      v_mov boolean := parroquia.f_tipo_entidad(workflow.f_ctx_parroquia()) = 'MOVIMIENTO';`],
    [`titulo := a.titulo; descripcion := a.descripcion;`,
      `titulo := COALESCE(CASE WHEN v_mov THEN a.titulo_movimiento END, a.titulo); descripcion := COALESCE(CASE WHEN v_mov THEN a.descripcion_movimiento END, a.descripcion);`],
  ]));
  pgm.sql(parche('peregrinaciones.f_movimientos()', [[
    `'viajes', (SELECT count(*) FROM peregrinaciones.viajes v`,
    `'usuarios', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id_usuario, 'nombre', x.nombre, 'descripcion', x.correo || ' · ' || x.perfiles) ORDER BY x.nombre), '[]'::jsonb)
                                FROM (SELECT u.id_usuario, u.nombres || ' ' || u.apellidos AS nombre, u.correo::text AS correo, string_agg(DISTINCT p.descripcion::text, ', ') AS perfiles
                                        FROM workflow.wf_perfiles_usuario pu
                                        JOIN workflow.wf_usuario u ON u.id_usuario = pu.id_usuario
                                        JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil
                                       WHERE pu.id_parroquia = pa.id_parroquia AND pu.estado_wf = 'ACTIVO' AND pu.perfil IN ('ORGANIZADOR', 'EQUIPO_VIAJE')
                                       GROUP BY u.id_usuario) x),
                 'cambios', (SELECT COALESCE(jsonb_agg(jsonb_build_object('fecha', k.fecha_creado, 'anterior', ua.nombres || ' ' || ua.apellidos, 'nuevo', un.nombres || ' ' || un.apellidos, 'motivo', k.motivo) ORDER BY k.fecha_creado DESC), '[]'::jsonb)
                               FROM peregrinaciones.cambios_responsable k
                               JOIN workflow.wf_usuario ua ON ua.id_usuario = k.id_anterior
                               JOIN workflow.wf_usuario un ON un.id_usuario = k.id_nuevo
                              WHERE k.id_movimiento = pa.id_parroquia),
                 'viajes', (SELECT count(*) FROM peregrinaciones.viajes v`,
  ]]));
  pgm.sql(parche(MOVIMIENTO, [
    [`      v_sol empresa.solicitudes_contacto%ROWTYPE;`, `      v_sol empresa.solicitudes_contacto%ROWTYPE;
      v_anterior integer;
      v_nuevo integer;
      v_es_nuevo boolean;`],
    [`NOT IN ('CREAR_MOVIMIENTO', 'EDITAR_MOVIMIENTO', 'SUSPENDER_MOVIMIENTO', 'REACTIVAR_MOVIMIENTO')`,
      `NOT IN ('CREAR_MOVIMIENTO', 'EDITAR_MOVIMIENTO', 'SUSPENDER_MOVIMIENTO', 'REACTIVAR_MOVIMIENTO', 'CAMBIAR_RESPONSABLE')`],
    [`      IF length(btrim(COALESCE(j ->> 'nombre', ''))) NOT BETWEEN 3 AND 200 THEN notificacion := 'Indique el nombre del movimiento'; RETURN; END IF;`,
      `${CAMBIAR}      IF length(btrim(COALESCE(j ->> 'nombre', ''))) NOT BETWEEN 3 AND 200 THEN notificacion := 'Indique el nombre del movimiento'; RETURN; END IF;`],
  ]));
  pgm.sql(parche(USUARIOS, [
    [`'Esa persona ya tiene este perfil en la parroquia'`, `'Esa persona ya tiene este perfil aquí'`],
    [`notificacion := 'El acceso del párroco cambia sólo por transferencia de la parroquia'`,
      `notificacion := CASE WHEN parroquia.f_tipo_entidad(v_p) = 'MOVIMIENTO' THEN 'El responsable lo cambia la empresa, a pedido del movimiento' ELSE 'El acceso del párroco cambia sólo por transferencia de la parroquia' END`],
  ]));
};

export const down = (pgm) => {
  pgm.sql(`
    DROP FUNCTION workflow.f_aviso_acceso(integer);
    DROP FUNCTION peregrinaciones.f_aviso_cambio_responsable(integer);
    DROP FUNCTION workflow.f_mis_parroquias(integer);
    DO $restaura$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP
        EXECUTE r.definicion;
      END LOOP;
    END $restaura$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP TABLE peregrinaciones.cambios_responsable;
    ALTER TABLE workflow.wf_accesos_directos DROP COLUMN titulo_movimiento, DROP COLUMN descripcion_movimiento;
    ALTER TABLE workflow.wf_menus DROP COLUMN nombre_movimiento;
  `);
};
