// Fase 1 (9/9): procedimientos y listados de parroquias, usuarios y clasificadores.
//
// Igual que en el SINNA: reciben un JSON, validan permiso y transición con el motor común leyendo el
// estado de la FILA y devuelven (correcto, notificacion, codigoresultado, datoadicional). El usuario y
// la parroquia salen del contexto de la transacción, nunca del JSON.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, parroquia, workflow, parametricas, empresa, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    CREATE FUNCTION workflow.f_contar_usuarios_parroquia() RETURNS integer
    LANGUAGE sql STABLE AS $$
      SELECT count(DISTINCT id_usuario)::integer FROM workflow.wf_perfiles_usuario
       WHERE id_parroquia = workflow.f_ctx_parroquia() AND estado_wf = 'ACTIVO'
    $$;

    CREATE FUNCTION parroquia.f_contar_parroquias_activas() RETURNS integer
    LANGUAGE sql STABLE AS $$
      SELECT count(*)::integer FROM parroquia.parroquias WHERE estado = 'ACTIVA'
    $$;

    -- Crea o reutiliza un usuario por correo. Devuelve el id y si es nuevo.
    CREATE FUNCTION workflow.f_asegurar_usuario(j jsonb, OUT id_usuario integer, OUT es_nuevo boolean)
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      SELECT u.id_usuario INTO id_usuario FROM workflow.wf_usuario u WHERE u.correo = (j ->> 'correo')::citext;
      es_nuevo := id_usuario IS NULL;
      IF es_nuevo THEN
        INSERT INTO workflow.wf_usuario (correo, password_hash, nombres, apellidos, telefono, id_creado_por)
        VALUES ((j ->> 'correo')::citext, j ->> 'password_hash', btrim(j ->> 'nombres'), btrim(j ->> 'apellidos'),
                NULLIF(btrim(j ->> 'telefono'), ''), workflow.f_ctx_usuario())
        RETURNING wf_usuario.id_usuario INTO id_usuario;
      END IF;
    END $$;
    REVOKE ALL ON FUNCTION workflow.f_asegurar_usuario(jsonb) FROM PUBLIC, pc_app;

    -- ---------------------------------------------------------------- parroquias
    CREATE FUNCTION parroquia.f_listar_parroquias()
    RETURNS TABLE (id_parroquia integer, codigo varchar, nombre varchar, circunscripcion varchar, territorio text,
                   titular text, correo_titular text, estado varchar, estado_descripcion varchar, estado_tono varchar,
                   acciones jsonb)
    LANGUAGE sql STABLE AS $$
      SELECT pa.id_parroquia, pa.codigo, pa.nombre, ec.nombre, parametricas.f_territorio_etiqueta(pa.id_territorio),
             u.nombres || ' ' || u.apellidos, u.correo::text, pa.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('PARROQUIAS', pa.estado) a)
        FROM parroquia.parroquias pa
        JOIN parametricas.par_eclesiastico ec ON ec.id_circunscripcion = pa.id_circunscripcion
        JOIN empresa.suscripciones s ON s.id_suscripcion = pa.id_suscripcion
        JOIN workflow.wf_usuario u ON u.id_usuario = s.id_titular
        JOIN workflow.wf_estados e ON e.tabla = 'PARROQUIAS' AND e.estado = pa.estado
       ORDER BY pa.nombre
    $$;

    CREATE PROCEDURE parroquia.p_gestion_parroquia(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_fila parroquia.parroquias%ROWTYPE;
      v_sig varchar;
      v_usr record;
      v_susc integer;
      v_id integer;
    BEGIN
      SELECT * INTO v_fila FROM parroquia.parroquias WHERE id_parroquia = NULLIF(j ->> 'id_parroquia', '')::integer;
      IF v_fila.id_parroquia IS NOT NULL AND NOT workflow.f_ctx_es_empresa() AND v_fila.id_parroquia IS DISTINCT FROM workflow.f_ctx_parroquia() THEN
        notificacion := 'La parroquia no le pertenece'; RETURN;
      END IF;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(v_fila.estado, workflow.f_estado_alta('PARROQUIAS', v_tr)), v_tr, 'PARROQUIAS');
      IF v_sig IS NULL OR (v_fila.id_parroquia IS NULL AND v_tr <> 'CREAR_PARROQUIA') THEN
        notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;
      END IF;

      IF v_tr IN ('CREAR_PARROQUIA', 'EDITAR_PARROQUIA') THEN
        IF length(btrim(COALESCE(j ->> 'nombre', ''))) < 3 THEN notificacion := 'Indique el nombre de la parroquia'; RETURN; END IF;
        IF NOT EXISTS (SELECT 1 FROM parametricas.par_eclesiastico WHERE id_circunscripcion = NULLIF(j ->> 'id_circunscripcion', '')::integer) THEN
          notificacion := 'Elija la diócesis'; RETURN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM parametricas.par_territorial WHERE id_parametro = NULLIF(j ->> 'id_territorio', '')::integer AND id_nivel = 3) THEN
          notificacion := 'Elija el municipio'; RETURN;
        END IF;
      END IF;

      IF v_tr = 'CREAR_PARROQUIA' THEN
        IF COALESCE(j ->> 'correo', '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN notificacion := 'Indique un correo válido del párroco'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'nombres', ''))) < 2 OR length(btrim(COALESCE(j ->> 'apellidos', ''))) < 2 THEN
          notificacion := 'Indique los nombres y apellidos del párroco'; RETURN;
        END IF;
        IF NULLIF(j ->> 'id_sede', '') IS NOT NULL AND EXISTS (SELECT 1 FROM parroquia.parroquias WHERE id_sede = (j ->> 'id_sede')::integer) THEN
          notificacion := 'Esa sede ya está registrada como parroquia'; RETURN;
        END IF;
        SELECT * INTO v_usr FROM workflow.f_asegurar_usuario(j);
        -- La suscripción es del párroco: una parroquia más entra en la que ya tiene vigente.
        SELECT id_suscripcion INTO v_susc FROM empresa.suscripciones WHERE id_titular = v_usr.id_usuario AND estado = 'VIGENTE' LIMIT 1;
        IF v_susc IS NULL THEN
          INSERT INTO empresa.suscripciones (id_titular, id_plan, transaccion, id_creado_por)
          SELECT v_usr.id_usuario, id_plan, v_tr, workflow.f_ctx_usuario() FROM empresa.planes WHERE codigo = 'BASE'
          RETURNING id_suscripcion INTO v_susc;
        END IF;
        INSERT INTO parroquia.parroquias (id_suscripcion, id_sede, codigo, nombre, id_circunscripcion, id_territorio, direccion, telefono, correo, moneda, estado, transaccion, id_creado_por)
        VALUES (v_susc, NULLIF(j ->> 'id_sede', '')::integer, 'PAR-' || lpad(nextval('parroquia.parroquias_codigo_seq')::text, 5, '0'), btrim(j ->> 'nombre'),
                (j ->> 'id_circunscripcion')::integer, (j ->> 'id_territorio')::integer, NULLIF(btrim(j ->> 'direccion'), ''),
                NULLIF(btrim(j ->> 'telefono_parroquia'), ''), NULLIF(btrim(j ->> 'correo_parroquia'), ''),
                (SELECT h.id_clasificador FROM par_clasificador h JOIN par_clasificador g ON g.id_clasificador = h.id_padre
                  WHERE g.codigo = 'MONEDA' AND h.codigo = 'BOB'), v_sig, v_tr, workflow.f_ctx_usuario())
        RETURNING id_parroquia INTO v_id;
        PERFORM parroquia.f_crear_clave(v_id, 1, 'ACTIVA');
        INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_parroquia, transaccion, id_creado_por)
        VALUES (v_usr.id_usuario, (SELECT perfil FROM workflow.wf_perfiles WHERE es_titular AND ambito = 'PARROQUIA'), v_id, v_tr, workflow.f_ctx_usuario());
        datoadicional := v_id;
        -- El backend sólo envía la contraseña temporal si el usuario es nuevo.
        codigoresultado := CASE WHEN v_usr.es_nuevo THEN 201 ELSE 200 END;
        notificacion := 'Parroquia registrada'; correcto := true; RETURN;
      END IF;

      IF v_tr = 'EDITAR_PARROQUIA' THEN
        UPDATE parroquia.parroquias SET nombre = btrim(j ->> 'nombre'), id_circunscripcion = (j ->> 'id_circunscripcion')::integer,
               id_territorio = (j ->> 'id_territorio')::integer, direccion = NULLIF(btrim(j ->> 'direccion'), ''),
               telefono = NULLIF(btrim(j ->> 'telefono_parroquia'), ''), correo = NULLIF(btrim(j ->> 'correo_parroquia'), ''),
               transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_parroquia = v_fila.id_parroquia;
        notificacion := 'Datos actualizados';
      ELSE
        UPDATE parroquia.parroquias SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_parroquia = v_fila.id_parroquia;
        notificacion := CASE v_tr WHEN 'SUSPENDER_PARROQUIA' THEN 'Parroquia suspendida' ELSE 'Parroquia reactivada' END;
      END IF;
      datoadicional := v_fila.id_parroquia; correcto := true; codigoresultado := 200;
    END $procedure$;

    -- ---------------------------------------------------------------- usuarios de la parroquia
    CREATE FUNCTION workflow.f_listar_usuarios_parroquia()
    RETURNS TABLE (id_perfil_usuario integer, id_usuario integer, correo text, nombres varchar, apellidos varchar, telefono varchar,
                   perfil varchar, perfil_descripcion varchar, ultimo_acceso timestamptz, estado varchar, estado_descripcion varchar,
                   estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE AS $$
      SELECT pu.id_perfil_usuario, u.id_usuario, u.correo::text, u.nombres, u.apellidos, u.telefono, p.perfil, p.descripcion,
             u.ultimo_acceso, pu.estado_wf, e.descripcion, e.tono,
             -- El perfil titular cambia sólo por transferencia de la parroquia (Fase 7), no desde aquí.
             CASE WHEN p.es_titular THEN '[]'::jsonb ELSE
               (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('USUARIOS_PARROQUIA', pu.estado_wf) a) END
        FROM workflow.wf_perfiles_usuario pu
        JOIN workflow.wf_usuario u ON u.id_usuario = pu.id_usuario
        JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil
        JOIN workflow.wf_estados e ON e.tabla = 'USUARIOS_PARROQUIA' AND e.estado = pu.estado_wf
       WHERE pu.id_parroquia = workflow.f_ctx_parroquia()
       ORDER BY p.orden, u.apellidos
    $$;

    CREATE FUNCTION workflow.f_perfiles_asignables()
    RETURNS TABLE (id varchar, nombre varchar) LANGUAGE sql STABLE AS $$
      SELECT perfil, descripcion FROM workflow.wf_perfiles
       WHERE ambito = 'PARROQUIA' AND asignable AND estado_wf = 'ACTIVO' ORDER BY orden
    $$;

    CREATE PROCEDURE workflow.p_gestion_usuario_parroquia(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      v_fila workflow.wf_perfiles_usuario%ROWTYPE;
      v_sig varchar;
      v_usr record;
      v_titular boolean;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO v_fila FROM workflow.wf_perfiles_usuario
       WHERE id_perfil_usuario = NULLIF(j ->> 'id_perfil_usuario', '')::integer AND id_parroquia = v_p;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(v_fila.estado_wf, workflow.f_estado_alta('USUARIOS_PARROQUIA', v_tr)), v_tr, 'USUARIOS_PARROQUIA');
      IF v_sig IS NULL OR (v_fila.id_perfil_usuario IS NULL AND v_tr <> 'ASIGNAR_USUARIO') THEN
        notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;
      END IF;

      IF v_tr = 'ASIGNAR_USUARIO' THEN
        IF COALESCE(j ->> 'correo', '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN notificacion := 'Indique un correo válido'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'nombres', ''))) < 2 OR length(btrim(COALESCE(j ->> 'apellidos', ''))) < 2 THEN
          notificacion := 'Indique los nombres y apellidos'; RETURN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM workflow.f_perfiles_asignables() WHERE id = j ->> 'perfil') THEN
          notificacion := 'Elija un perfil válido'; RETURN;
        END IF;
        SELECT * INTO v_usr FROM workflow.f_asegurar_usuario(j);
        IF EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario WHERE id_usuario = v_usr.id_usuario AND perfil = j ->> 'perfil' AND id_parroquia = v_p) THEN
          notificacion := 'Esa persona ya tiene este perfil en la parroquia'; RETURN;
        END IF;
        INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_parroquia, transaccion, id_creado_por)
        VALUES (v_usr.id_usuario, j ->> 'perfil', v_p, v_tr, workflow.f_ctx_usuario())
        RETURNING id_perfil_usuario INTO datoadicional;
        codigoresultado := CASE WHEN v_usr.es_nuevo THEN 201 ELSE 200 END;
        notificacion := 'Usuario agregado'; correcto := true; RETURN;
      END IF;

      SELECT es_titular INTO v_titular FROM workflow.wf_perfiles WHERE perfil = v_fila.perfil;
      IF v_titular THEN notificacion := 'El acceso del párroco cambia sólo por transferencia de la parroquia'; RETURN; END IF;
      UPDATE workflow.wf_perfiles_usuario SET estado_wf = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_perfil_usuario = v_fila.id_perfil_usuario;
      datoadicional := v_fila.id_perfil_usuario; notificacion := 'Acceso actualizado'; correcto := true; codigoresultado := 200;
    END $procedure$;

    -- ---------------------------------------------------------------- clasificadores
    CREATE FUNCTION parametricas.f_listar_clasificador(p_grupo varchar)
    RETURNS TABLE (id integer, codigo varchar, nombre varchar, descripcion text, orden integer, propio boolean, estado varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE AS $$
      SELECT h.id_clasificador, h.codigo, h.nombre, h.descripcion, h.orden, h.id_parroquia IS NOT NULL, h.estado, e.tono,
             -- Una parroquia sólo edita sus propios valores; los globales los gestiona la empresa.
             CASE WHEN h.id_parroquia IS NULL AND NOT workflow.f_ctx_es_empresa() THEN '[]'::jsonb ELSE
               (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CLASIFICADORES', h.estado) a) END
        FROM parametricas.par_clasificador g
        JOIN parametricas.par_clasificador h ON h.id_padre = g.id_clasificador
        JOIN workflow.wf_estados e ON e.tabla = 'CLASIFICADORES' AND e.estado = h.estado
       WHERE g.id_padre IS NULL AND g.codigo = p_grupo
       ORDER BY h.orden, h.nombre
    $$;

    CREATE PROCEDURE parametricas.p_gestion_clasificador(${SALIDA}
    LANGUAGE plpgsql AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      v_fila parametricas.par_clasificador%ROWTYPE;
      v_grupo parametricas.par_clasificador%ROWTYPE;
      v_sig varchar;
      v_codigo varchar;
    BEGIN
      SELECT * INTO v_fila FROM parametricas.par_clasificador WHERE id_clasificador = NULLIF(j ->> 'id', '')::integer;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(v_fila.estado, workflow.f_estado_alta('CLASIFICADORES', v_tr)), v_tr, 'CLASIFICADORES');
      IF v_sig IS NULL OR (v_fila.id_clasificador IS NULL AND v_tr <> 'CREAR_CLASIFICADOR') THEN
        notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;
      END IF;
      IF v_fila.id_clasificador IS NOT NULL AND NOT workflow.f_ctx_es_empresa() AND v_fila.id_parroquia IS DISTINCT FROM v_p THEN
        notificacion := 'Los valores globales no se pueden modificar desde una parroquia'; RETURN;
      END IF;

      IF v_tr = 'CREAR_CLASIFICADOR' THEN
        SELECT * INTO v_grupo FROM parametricas.par_clasificador WHERE codigo = j ->> 'grupo' AND id_padre IS NULL;
        IF v_grupo.id_clasificador IS NULL THEN notificacion := 'El grupo no existe'; RETURN; END IF;
        IF NOT workflow.f_ctx_es_empresa() AND NOT v_grupo.configurable_parroquia THEN
          notificacion := 'Este clasificador no admite valores propios'; RETURN;
        END IF;
      END IF;
      IF v_tr IN ('CREAR_CLASIFICADOR', 'EDITAR_CLASIFICADOR') AND length(btrim(COALESCE(j ->> 'nombre', ''))) < 2 THEN
        notificacion := 'Indique el nombre'; RETURN;
      END IF;

      IF v_tr = 'CREAR_CLASIFICADOR' THEN
        v_codigo := upper(regexp_replace(extensiones.unaccent(btrim(j ->> 'nombre')), '[^A-Za-z0-9]+', '_', 'g'));
        IF EXISTS (SELECT 1 FROM parametricas.par_clasificador WHERE id_padre = v_grupo.id_clasificador AND codigo = v_codigo
                    AND (id_parroquia IS NULL OR id_parroquia = v_p)) THEN
          notificacion := 'Ya existe un valor con ese nombre'; RETURN;
        END IF;
        INSERT INTO parametricas.par_clasificador (id_padre, id_parroquia, codigo, nombre, descripcion, orden, estado, transaccion, id_creado_por)
        VALUES (v_grupo.id_clasificador, v_p, v_codigo, btrim(j ->> 'nombre'), NULLIF(btrim(j ->> 'descripcion'), ''),
                COALESCE(NULLIF(j ->> 'orden', '')::integer, 100), v_sig, v_tr, workflow.f_ctx_usuario())
        RETURNING id_clasificador INTO datoadicional;
        notificacion := 'Valor agregado';
      ELSIF v_tr = 'EDITAR_CLASIFICADOR' THEN
        UPDATE parametricas.par_clasificador SET nombre = btrim(j ->> 'nombre'), descripcion = NULLIF(btrim(j ->> 'descripcion'), ''),
               orden = COALESCE(NULLIF(j ->> 'orden', '')::integer, orden), transaccion = v_tr,
               id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_clasificador = v_fila.id_clasificador;
        datoadicional := v_fila.id_clasificador; notificacion := 'Valor actualizado';
      ELSE
        UPDATE parametricas.par_clasificador SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_clasificador = v_fila.id_clasificador;
        datoadicional := v_fila.id_clasificador; notificacion := 'Estado actualizado';
      END IF;
      correcto := true; codigoresultado := 200;
    END $procedure$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DROP PROCEDURE IF EXISTS parametricas.p_gestion_clasificador(text, boolean, text, integer, integer);
    DROP PROCEDURE IF EXISTS workflow.p_gestion_usuario_parroquia(text, boolean, text, integer, integer);
    DROP PROCEDURE IF EXISTS parroquia.p_gestion_parroquia(text, boolean, text, integer, integer);
    DROP FUNCTION IF EXISTS parametricas.f_listar_clasificador(varchar), workflow.f_perfiles_asignables(), workflow.f_listar_usuarios_parroquia(),
      parroquia.f_listar_parroquias(), workflow.f_asegurar_usuario(jsonb), parroquia.f_contar_parroquias_activas(), workflow.f_contar_usuarios_parroquia();
  `);
};
