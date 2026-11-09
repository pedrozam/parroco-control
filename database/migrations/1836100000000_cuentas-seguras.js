// Seguridad de las cuentas: recuperar la contraseña por correo, verificación en dos pasos con un código por correo
// (obligatoria según el perfil, opcional para los demás), inicio de sesión con Google para cuentas ya creadas, y cierre
// de todas las sesiones de un usuario al cambiar su contraseña.
export const shorthands = undefined;

const DEFINER = 'SECURITY DEFINER SET search_path = pg_catalog, workflow, extensiones';
const q = (t) => `$politica$${t}$politica$`;

const GOOGLE_POLITICA = `# Ingreso con Google

Quien ya tiene una cuenta en el sistema puede ingresar con su cuenta de Google, si el correo es el mismo. Para eso Google nos entrega sólo su correo y un identificador de su cuenta, que guardamos para reconocerla. No crea cuentas nuevas ni nos da acceso a sus correos, sus archivos ni su contraseña de Google.

`;

const patchAcceso = (desde, hacia) => `
  DO $parche$
  DECLARE d text;
  BEGIN
    SELECT pg_get_functiondef('workflow.f_registrar_acceso'::regproc) INTO d;
    IF position(${q(desde)} IN d) = 0 THEN RAISE EXCEPTION 'f_registrar_acceso cambió'; END IF;
    EXECUTE replace(d, ${q(desde)}, ${q(hacia)});
  END $parche$;
`;

export const up = (pgm) => {
  pgm.sql(`
    ALTER TABLE workflow.wf_usuario
      ADD COLUMN mfa_activo boolean NOT NULL DEFAULT false,
      ADD COLUMN google_sub varchar(255) UNIQUE,
      ADD COLUMN sesiones_desde timestamptz;

    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ('RECUPERAR_PASSWORD_MINUTOS', '60', 'Vigencia del enlace para recuperar la contraseña', true, 'ENTERO', 'SISTEMA'),
      ('CODIGO_REENVIO_SEGUNDOS', '60', 'Tiempo de espera para enviar otro código o enlace a la misma cuenta', true, 'ENTERO', 'SISTEMA');

    -- Si la cuenta cambia de correo, deja de reconocer la cuenta de Google anterior.
    CREATE FUNCTION workflow.tg_correo_cambiado() RETURNS trigger LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      IF NEW.correo IS DISTINCT FROM OLD.correo THEN NEW.google_sub := NULL; END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER tg_correo_cambiado BEFORE UPDATE OF correo ON workflow.wf_usuario
      FOR EACH ROW EXECUTE FUNCTION workflow.tg_correo_cambiado();

    -- ---------------------------------------------------------------- estado de la cuenta
    CREATE FUNCTION workflow.f_mfa_obligatorio(p_id_usuario integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT EXISTS (
        SELECT 1 FROM workflow.wf_perfiles_usuario pu
          JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil AND p.estado_wf = 'ACTIVO'
         WHERE pu.id_usuario = p_id_usuario AND pu.estado_wf = 'ACTIVO' AND p.requiere_mfa)
    $$;

    CREATE FUNCTION workflow.f_cuenta_usuario(p_id_usuario integer)
    RETURNS TABLE (mfa_activo boolean, mfa_obligatorio boolean, mfa_exigido boolean, google_vinculado boolean)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT u.mfa_activo, workflow.f_mfa_obligatorio(u.id_usuario),
             u.mfa_activo OR workflow.f_mfa_obligatorio(u.id_usuario), u.google_sub IS NOT NULL
        FROM workflow.wf_usuario u WHERE u.id_usuario = p_id_usuario
    $$;

    -- Devuelve false si la cuenta está obligada por su perfil y se quiere apagar.
    CREATE FUNCTION workflow.f_cambiar_mfa(p_id_usuario integer, p_activo boolean) RETURNS boolean
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      IF NOT p_activo AND workflow.f_mfa_obligatorio(p_id_usuario) THEN RETURN false; END IF;
      UPDATE workflow.wf_usuario SET mfa_activo = p_activo, id_modificado_por = p_id_usuario, fecha_modificado = now()
       WHERE id_usuario = p_id_usuario;
      RETURN true;
    END $$;

    -- Una cuenta de Google queda ligada a una sola cuenta del sistema.
    CREATE FUNCTION workflow.f_vincular_google(p_id_usuario integer, p_sub varchar) RETURNS boolean
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_actual varchar;
    BEGIN
      SELECT google_sub INTO v_actual FROM workflow.wf_usuario WHERE id_usuario = p_id_usuario FOR UPDATE;
      IF v_actual IS NOT NULL THEN RETURN v_actual = p_sub; END IF;
      IF EXISTS (SELECT 1 FROM workflow.wf_usuario WHERE google_sub = p_sub) THEN RETURN false; END IF;
      UPDATE workflow.wf_usuario SET google_sub = p_sub WHERE id_usuario = p_id_usuario;
      RETURN true;
    END $$;

    -- ---------------------------------------------------------------- sesiones
    CREATE FUNCTION workflow.f_cerrar_sesiones(p_id_usuario integer) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$
      UPDATE workflow.wf_usuario SET sesiones_desde = now() WHERE id_usuario = p_id_usuario
    $$;

    -- p_iat: segundos en que se emitió el token.
    CREATE FUNCTION workflow.f_sesion_revocada(p_jti uuid, p_id_usuario integer, p_iat bigint) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT EXISTS (SELECT 1 FROM workflow.wf_black_list_jwt WHERE jti = p_jti)
          OR EXISTS (SELECT 1 FROM workflow.wf_usuario
                      WHERE id_usuario = p_id_usuario AND p_iat < floor(extract(epoch FROM sesiones_desde)))
    $$;

    -- ---------------------------------------------------------------- códigos antes de tener sesión
    -- Como f_crear_codigo, pero con el usuario explícito. Devuelve los minutos de vigencia, o NULL si ya hay uno
    -- vigente enviado hace muy poco: el anterior sigue valiendo y no se manda otro correo.
    CREATE FUNCTION workflow.f_crear_codigo_cuenta(p_id_usuario integer, p_proposito varchar, p_hash varchar,
                                                   p_clave_minutos varchar DEFAULT 'CODIGO_CONFIRMACION_MINUTOS')
    RETURNS integer LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_minutos integer;
      v_espera integer;
      v_max integer;
    BEGIN
      SELECT valor::integer INTO v_minutos FROM parametricas.par_configuracion WHERE clave = p_clave_minutos;
      SELECT valor::integer INTO v_espera FROM parametricas.par_configuracion WHERE clave = 'CODIGO_REENVIO_SEGUNDOS';
      SELECT valor::integer INTO v_max FROM parametricas.par_configuracion WHERE clave = 'CODIGO_CONFIRMACION_INTENTOS';
      IF EXISTS (SELECT 1 FROM workflow.wf_codigos_confirmacion
                  WHERE id_usuario = p_id_usuario AND proposito = p_proposito AND usado_en IS NULL AND expira_en > now()
                    AND intentos < v_max AND creado_en > now() - make_interval(secs => v_espera)) THEN
        RETURN NULL;
      END IF;
      UPDATE workflow.wf_codigos_confirmacion SET usado_en = now()
       WHERE id_usuario = p_id_usuario AND proposito = p_proposito AND usado_en IS NULL;
      INSERT INTO workflow.wf_codigos_confirmacion (id_usuario, proposito, codigo_hash, expira_en)
      VALUES (p_id_usuario, p_proposito, p_hash, now() + make_interval(mins => v_minutos));
      RETURN v_minutos;
    END $$;

    -- Si el correo no salió, el código no sirve y no debe hacer esperar al siguiente intento.
    CREATE FUNCTION workflow.f_anular_codigo_cuenta(p_id_usuario integer, p_proposito varchar) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$
      UPDATE workflow.wf_codigos_confirmacion SET usado_en = now()
       WHERE id_usuario = p_id_usuario AND proposito = p_proposito AND usado_en IS NULL
    $$;

    CREATE FUNCTION workflow.f_validar_codigo_cuenta(p_id_usuario integer, p_proposito varchar, p_hash varchar) RETURNS boolean
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_max integer;
      v_fila workflow.wf_codigos_confirmacion%ROWTYPE;
    BEGIN
      SELECT valor::integer INTO v_max FROM parametricas.par_configuracion WHERE clave = 'CODIGO_CONFIRMACION_INTENTOS';
      SELECT * INTO v_fila FROM workflow.wf_codigos_confirmacion
       WHERE id_usuario = p_id_usuario AND proposito = p_proposito AND usado_en IS NULL AND expira_en > now()
       ORDER BY id_codigo DESC LIMIT 1 FOR UPDATE;
      IF NOT FOUND OR v_fila.intentos >= v_max THEN RETURN false; END IF;
      IF v_fila.codigo_hash <> p_hash THEN
        UPDATE workflow.wf_codigos_confirmacion SET intentos = intentos + 1 WHERE id_codigo = v_fila.id_codigo;
        RETURN false;
      END IF;
      UPDATE workflow.wf_codigos_confirmacion SET usado_en = now() WHERE id_codigo = v_fila.id_codigo;
      RETURN true;
    END $$;

    -- ---------------------------------------------------------------- recuperar la contraseña
    -- El enlace sirve una sola vez. Cierra las sesiones abiertas, que podrían ser de quien tomó la cuenta.
    CREATE FUNCTION workflow.f_restablecer_password(p_token_hash varchar, p_password_hash varchar)
    RETURNS TABLE (r_id_usuario integer, r_correo text, r_nombres varchar)
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_id integer;
    BEGIN
      SELECT k.id_usuario INTO v_id
        FROM workflow.wf_codigos_confirmacion k
        JOIN workflow.wf_usuario u ON u.id_usuario = k.id_usuario AND u.estado_wf = 'ACTIVO'
       WHERE k.proposito = 'RECUPERAR_PASSWORD' AND k.codigo_hash = p_token_hash AND k.usado_en IS NULL AND k.expira_en > now()
       FOR UPDATE OF k;
      IF NOT FOUND THEN RETURN; END IF;
      UPDATE workflow.wf_codigos_confirmacion SET usado_en = now()
       WHERE id_usuario = v_id AND proposito = 'RECUPERAR_PASSWORD' AND usado_en IS NULL;
      UPDATE workflow.wf_usuario
         SET password_hash = p_password_hash, debe_cambiar_password = false, intentos_fallidos = 0, bloqueado_hasta = NULL,
             sesiones_desde = now(), id_modificado_por = v_id, fecha_modificado = now()
       WHERE id_usuario = v_id;
      RETURN QUERY SELECT u.id_usuario, u.correo::text, u.nombres FROM workflow.wf_usuario u WHERE u.id_usuario = v_id;
    END $$;

    -- La política en borrador menciona el ingreso con Google antes de publicarse.
    UPDATE empresa.privacidad_versiones
       SET texto = replace(texto, '# Google Calendar', ${q(GOOGLE_POLITICA)} || '# Google Calendar')
     WHERE estado = 'BORRADOR' AND position('# Ingreso con Google' IN texto) = 0;
  `);
  // Un código equivocado cuenta para el bloqueo de la cuenta, igual que una contraseña equivocada.
  pgm.sql(patchAcceso(`p_resultado = 'CREDENCIAL_INVALIDA'`, `p_resultado IN ('CREDENCIAL_INVALIDA', 'CODIGO_INVALIDO')`));
};

export const down = (pgm) => {
  pgm.sql(patchAcceso(`p_resultado IN ('CREDENCIAL_INVALIDA', 'CODIGO_INVALIDO')`, `p_resultado = 'CREDENCIAL_INVALIDA'`));
  pgm.sql(`
    UPDATE empresa.privacidad_versiones SET texto = replace(texto, ${q(GOOGLE_POLITICA)}, '') WHERE estado = 'BORRADOR';
    DROP FUNCTION workflow.f_restablecer_password(varchar, varchar);
    DROP FUNCTION workflow.f_validar_codigo_cuenta(integer, varchar, varchar);
    DROP FUNCTION workflow.f_anular_codigo_cuenta(integer, varchar);
    DROP FUNCTION workflow.f_crear_codigo_cuenta(integer, varchar, varchar, varchar);
    DROP FUNCTION workflow.f_sesion_revocada(uuid, integer, bigint);
    DROP FUNCTION workflow.f_cerrar_sesiones(integer);
    DROP FUNCTION workflow.f_vincular_google(integer, varchar);
    DROP FUNCTION workflow.f_cambiar_mfa(integer, boolean);
    DROP FUNCTION workflow.f_cuenta_usuario(integer);
    DROP FUNCTION workflow.f_mfa_obligatorio(integer);
    DROP TRIGGER tg_correo_cambiado ON workflow.wf_usuario;
    DROP FUNCTION workflow.tg_correo_cambiado();
    DELETE FROM parametricas.par_configuracion WHERE clave IN ('RECUPERAR_PASSWORD_MINUTOS', 'CODIGO_REENVIO_SEGUNDOS');
    DELETE FROM workflow.wf_codigos_confirmacion WHERE proposito IN ('RECUPERAR_PASSWORD', 'INGRESO', 'MFA_CAMBIO');
    ALTER TABLE workflow.wf_usuario DROP COLUMN mfa_activo, DROP COLUMN google_sub, DROP COLUMN sesiones_desde;
  `);
};
