// Fase 1 (3/9): contexto de sesión, motor de transiciones, sesión, auditoría y códigos de confirmación.
//
// El backend abre cada petición en una transacción y llama a workflow.f_establecer_contexto: la
// parroquia activa sólo se fija si el usuario tiene un perfil activo en ella. Las políticas RLS leen
// ese contexto, de modo que un filtro olvidado en una consulta no expone datos de otra parroquia.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, workflow, extensiones`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    CREATE FUNCTION workflow.f_ctx_usuario() RETURNS integer LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('pc.id_usuario', true), '')::integer
    $$;

    CREATE FUNCTION workflow.f_ctx_parroquia() RETURNS integer LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('pc.id_parroquia', true), '')::integer
    $$;

    CREATE FUNCTION workflow.f_ctx_es_empresa() RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT COALESCE(current_setting('pc.ambito', true), '') = 'EMPRESA'
    $$;

    -- Fija el contexto de la transacción actual. Devuelve false si el usuario no pertenece al ámbito.
    CREATE FUNCTION workflow.f_establecer_contexto(p_id_usuario integer, p_id_parroquia integer)
    RETURNS boolean LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_ok boolean;
    BEGIN
      PERFORM set_config('pc.id_usuario', p_id_usuario::text, true);
      IF p_id_parroquia IS NULL THEN
        SELECT EXISTS (
          SELECT 1 FROM workflow.wf_perfiles_usuario pu
            JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil AND p.estado_wf = 'ACTIVO'
           WHERE pu.id_usuario = p_id_usuario AND pu.estado_wf = 'ACTIVO' AND p.ambito = 'EMPRESA'
        ) INTO v_ok;
        PERFORM set_config('pc.ambito', CASE WHEN v_ok THEN 'EMPRESA' ELSE '' END, true);
        PERFORM set_config('pc.id_parroquia', '', true);
        -- Sin ámbito de empresa la sesión es válida, pero aún no eligió parroquia.
        RETURN true;
      END IF;

      SELECT EXISTS (
        SELECT 1 FROM workflow.wf_perfiles_usuario pu
          JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil AND p.estado_wf = 'ACTIVO'
         WHERE pu.id_usuario = p_id_usuario AND pu.id_parroquia = p_id_parroquia
           AND pu.estado_wf = 'ACTIVO' AND p.ambito = 'PARROQUIA'
      ) INTO v_ok;
      PERFORM set_config('pc.ambito', '', true);
      PERFORM set_config('pc.id_parroquia', CASE WHEN v_ok THEN p_id_parroquia::text ELSE '' END, true);
      RETURN v_ok;
    END $$;

    -- Permiso y máquina de estados en un solo paso, como en el SINNA. A diferencia del SINNA, el rol
    -- se une por (tabla, transaccion) y el perfil se resuelve dentro de la parroquia activa.
    CREATE FUNCTION workflow.f_obtener_siguiente_estado(p_estado_inicial varchar, p_transaccion varchar, p_tabla varchar)
    RETURNS varchar LANGUAGE sql STABLE AS $$
      SELECT tr.estado_final
        FROM workflow.wf_perfiles_usuario pu
        JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil AND p.estado_wf = 'ACTIVO'
        JOIN workflow.wf_perfiles_roles pr ON pr.perfil = p.perfil AND pr.estado_wf = 'ACTIVO'
        JOIN workflow.wf_roles r ON r.rol = pr.rol AND r.estado_wf = 'ACTIVO'
        JOIN workflow.wf_modulos m ON m.modulo = r.modulo AND m.estado_wf = 'ACTIVO'
        JOIN workflow.wf_roles_transacciones rt ON rt.rol = r.rol AND rt.tabla = p_tabla AND rt.transaccion = p_transaccion
        JOIN workflow.wf_transacciones t ON t.tabla = rt.tabla AND t.transaccion = rt.transaccion AND t.estado_wf = 'ACTIVO'
        JOIN workflow.wf_transiciones tr ON tr.tabla = t.tabla AND tr.transaccion = t.transaccion
                                        AND tr.estado_inicial = p_estado_inicial AND tr.estado_wf = 'ACTIVO'
       WHERE pu.id_usuario = workflow.f_ctx_usuario() AND pu.estado_wf = 'ACTIVO'
         AND (NOT t.solo_titular OR p.es_titular)
         AND CASE WHEN workflow.f_ctx_es_empresa()
                  THEN p.ambito = 'EMPRESA' AND pu.id_parroquia IS NULL
                  ELSE p.ambito = 'PARROQUIA' AND pu.id_parroquia = workflow.f_ctx_parroquia() END
       LIMIT 1
    $$;

    -- Estado desde el que arranca el alta de una transacción.
    CREATE FUNCTION workflow.f_estado_alta(p_tabla varchar, p_transaccion varchar)
    RETURNS varchar LANGUAGE sql STABLE AS $$
      SELECT estado_inicial FROM workflow.wf_transiciones
       WHERE tabla = p_tabla AND transaccion = p_transaccion AND estado_inicial = 'INICIAL' AND estado_wf = 'ACTIVO'
       LIMIT 1
    $$;

    -- Acciones que el usuario puede ejecutar sobre un registro; alimenta PcAccionesWorkflow.
    CREATE FUNCTION workflow.f_acciones_disponibles(p_tabla varchar, p_estado varchar)
    RETURNS TABLE (transaccion varchar, descripcion varchar, icono varchar, requiere_codigo boolean, orden integer)
    LANGUAGE sql STABLE AS $$
      SELECT t.transaccion, t.descripcion, t.icono, t.requiere_codigo, t.orden
        FROM workflow.wf_transacciones t
        JOIN workflow.wf_transiciones tr ON tr.tabla = t.tabla AND tr.transaccion = t.transaccion
                                        AND tr.estado_inicial = p_estado AND tr.estado_wf = 'ACTIVO'
       WHERE t.tabla = p_tabla AND t.visible AND t.estado_wf = 'ACTIVO'
         AND workflow.f_obtener_siguiente_estado(p_estado, t.transaccion, p_tabla) IS NOT NULL
       ORDER BY t.orden
    $$;

    -- ---------------------------------------------------------------- sesión
    CREATE FUNCTION workflow.f_usuario_login(p_correo varchar)
    RETURNS TABLE (id_usuario integer, correo text, password_hash varchar, nombres varchar, apellidos varchar,
                   debe_cambiar_password boolean, bloqueado_hasta timestamptz, estado_wf varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT u.id_usuario, u.correo::text, u.password_hash, u.nombres, u.apellidos, u.debe_cambiar_password,
             u.bloqueado_hasta, u.estado_wf
        FROM workflow.wf_usuario u WHERE u.correo = p_correo::citext
    $$;

    CREATE FUNCTION workflow.f_usuario_hash(p_id_usuario integer) RETURNS varchar
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT password_hash FROM workflow.wf_usuario WHERE id_usuario = p_id_usuario AND estado_wf = 'ACTIVO'
    $$;

    -- Registra el intento; al quinto fallo seguido bloquea (parámetros en par_configuracion).
    CREATE FUNCTION workflow.f_registrar_acceso(p_correo varchar, p_id_usuario integer, p_resultado varchar, p_ip varchar, p_agente varchar)
    RETURNS void LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_max integer;
      v_min integer;
    BEGIN
      INSERT INTO workflow.wf_accesos_log (id_usuario, correo, resultado, ip, agente)
      VALUES (p_id_usuario, left(p_correo, 200), p_resultado, left(p_ip, 60), left(p_agente, 300));

      IF p_id_usuario IS NULL THEN RETURN; END IF;
      IF p_resultado = 'EXITOSO' THEN
        UPDATE workflow.wf_usuario SET intentos_fallidos = 0, bloqueado_hasta = NULL, ultimo_acceso = now()
         WHERE id_usuario = p_id_usuario;
      ELSIF p_resultado = 'CREDENCIAL_INVALIDA' THEN
        SELECT valor::integer INTO v_max FROM parametricas.par_configuracion WHERE clave = 'LOGIN_INTENTOS_MAXIMOS';
        SELECT valor::integer INTO v_min FROM parametricas.par_configuracion WHERE clave = 'LOGIN_BLOQUEO_MINUTOS';
        UPDATE workflow.wf_usuario
           SET intentos_fallidos = intentos_fallidos + 1,
               bloqueado_hasta = CASE WHEN intentos_fallidos + 1 >= v_max THEN now() + make_interval(mins => v_min) END
         WHERE id_usuario = p_id_usuario;
      END IF;
    END $$;

    CREATE FUNCTION workflow.f_cambiar_password(p_id_usuario integer, p_hash varchar) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$
      UPDATE workflow.wf_usuario
         SET password_hash = p_hash, debe_cambiar_password = false, intentos_fallidos = 0, bloqueado_hasta = NULL,
             id_modificado_por = p_id_usuario, fecha_modificado = now()
       WHERE id_usuario = p_id_usuario
    $$;

    CREATE FUNCTION workflow.f_revocar_token(p_jti uuid, p_id_usuario integer, p_expira timestamptz) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$
      INSERT INTO workflow.wf_black_list_jwt (jti, id_usuario, expira_en) VALUES (p_jti, p_id_usuario, p_expira)
      ON CONFLICT DO NOTHING
    $$;

    CREATE FUNCTION workflow.f_token_revocado(p_jti uuid) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT EXISTS (SELECT 1 FROM workflow.wf_black_list_jwt WHERE jti = p_jti)
    $$;

    -- ---------------------------------------------------------------- códigos de confirmación
    -- Invalida los anteriores y guarda el nuevo. El código lo genera y lo envía el backend.
    CREATE FUNCTION workflow.f_crear_codigo(p_proposito varchar, p_hash varchar) RETURNS timestamptz
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_id integer := workflow.f_ctx_usuario();
      v_expira timestamptz;
    BEGIN
      SELECT now() + make_interval(mins => valor::integer) INTO v_expira
        FROM parametricas.par_configuracion WHERE clave = 'CODIGO_CONFIRMACION_MINUTOS';
      UPDATE workflow.wf_codigos_confirmacion SET usado_en = now()
       WHERE id_usuario = v_id AND proposito = p_proposito AND usado_en IS NULL;
      INSERT INTO workflow.wf_codigos_confirmacion (id_usuario, proposito, codigo_hash, expira_en)
      VALUES (v_id, p_proposito, p_hash, v_expira);
      RETURN v_expira;
    END $$;

    -- Compara y consume el código. Los intentos fallidos se guardan aunque la transacción que llama
    -- falle después, porque quien falla aquí no hace rollback: devuelve false.
    CREATE FUNCTION workflow.f_validar_codigo(p_proposito varchar, p_hash varchar) RETURNS boolean
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_id integer := workflow.f_ctx_usuario();
      v_max integer;
      v_fila workflow.wf_codigos_confirmacion%ROWTYPE;
    BEGIN
      SELECT valor::integer INTO v_max FROM parametricas.par_configuracion WHERE clave = 'CODIGO_CONFIRMACION_INTENTOS';
      SELECT * INTO v_fila FROM workflow.wf_codigos_confirmacion
       WHERE id_usuario = v_id AND proposito = p_proposito AND usado_en IS NULL AND expira_en > now()
       ORDER BY id_codigo DESC LIMIT 1 FOR UPDATE;
      IF NOT FOUND OR v_fila.intentos >= v_max THEN RETURN false; END IF;
      IF v_fila.codigo_hash <> p_hash THEN
        UPDATE workflow.wf_codigos_confirmacion SET intentos = intentos + 1 WHERE id_codigo = v_fila.id_codigo;
        RETURN false;
      END IF;
      UPDATE workflow.wf_codigos_confirmacion SET usado_en = now() WHERE id_codigo = v_fila.id_codigo;
      RETURN true;
    END $$;

    -- ---------------------------------------------------------------- auditoría
    -- TG_ARGV[0] es la columna que identifica la fila. Las columnas *_cif y password_hash no se copian.
    CREATE FUNCTION workflow.f_auditar() RETURNS trigger
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_antes jsonb;
      v_despues jsonb;
      v_fila jsonb;
      v_parroquia integer;
    BEGIN
      IF TG_OP <> 'INSERT' THEN
        SELECT jsonb_object_agg(k, v) INTO v_antes FROM jsonb_each(to_jsonb(OLD)) e(k, v)
         WHERE k !~ '_cif$' AND k <> 'password_hash';
      END IF;
      IF TG_OP <> 'DELETE' THEN
        SELECT jsonb_object_agg(k, v) INTO v_despues FROM jsonb_each(to_jsonb(NEW)) e(k, v)
         WHERE k !~ '_cif$' AND k <> 'password_hash';
      END IF;
      v_fila := COALESCE(v_despues, v_antes);
      v_parroquia := COALESCE(workflow.f_ctx_parroquia(), NULLIF(v_fila ->> 'id_parroquia', '')::integer);
      INSERT INTO workflow.wf_auditoria (id_usuario, id_parroquia, esquema, tabla, operacion, id_registro, antes, despues)
      VALUES (workflow.f_ctx_usuario(), v_parroquia, TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP, v_fila ->> TG_ARGV[0], v_antes, v_despues);
      IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
      RETURN NEW;
    END $$;

    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE OR DELETE ON workflow.wf_perfiles_usuario
      FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_perfil_usuario');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE OR DELETE ON workflow.wf_usuario
      FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_usuario');

    ALTER TABLE workflow.wf_perfiles_usuario ENABLE ROW LEVEL SECURITY;
    CREATE POLICY p_acceso ON workflow.wf_perfiles_usuario
      USING (id_parroquia = workflow.f_ctx_parroquia() OR id_usuario = workflow.f_ctx_usuario() OR workflow.f_ctx_es_empresa())
      WITH CHECK (id_parroquia = workflow.f_ctx_parroquia() OR workflow.f_ctx_es_empresa());

    REVOKE ALL ON FUNCTION workflow.f_auditar() FROM PUBLIC, pc_app;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DROP TRIGGER IF EXISTS tg_auditar ON workflow.wf_usuario;
    DROP TRIGGER IF EXISTS tg_auditar ON workflow.wf_perfiles_usuario;
    DROP POLICY IF EXISTS p_acceso ON workflow.wf_perfiles_usuario;
    ALTER TABLE workflow.wf_perfiles_usuario DISABLE ROW LEVEL SECURITY;
    DROP FUNCTION IF EXISTS workflow.f_auditar(), workflow.f_validar_codigo(varchar, varchar), workflow.f_crear_codigo(varchar, varchar),
      workflow.f_token_revocado(uuid), workflow.f_revocar_token(uuid, integer, timestamptz), workflow.f_cambiar_password(integer, varchar),
      workflow.f_registrar_acceso(varchar, integer, varchar, varchar, varchar), workflow.f_usuario_hash(integer), workflow.f_usuario_login(varchar),
      workflow.f_acciones_disponibles(varchar, varchar), workflow.f_estado_alta(varchar, varchar),
      workflow.f_obtener_siguiente_estado(varchar, varchar, varchar), workflow.f_establecer_contexto(integer, integer),
      workflow.f_ctx_es_empresa(), workflow.f_ctx_parroquia(), workflow.f_ctx_usuario();
  `);
};
