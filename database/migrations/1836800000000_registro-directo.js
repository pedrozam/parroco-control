// Registro directo desde el portal: una parroquia o un movimiento se da de alta sin esperar a la empresa.
// - Quien se registra confirma su correo con un código. Si ese correo ya tiene cuenta, entra con su contraseña y lo nuevo
//   queda en esa misma cuenta; si no, elige su contraseña.
// - Elige su plan como en la solicitud y acepta en línea el contrato publicado: la aceptación (quién, cuándo, versión, IP)
//   vale como contrato firmado. Sin contrato publicado, o con REGISTRO_DIRECTO en NO, sólo se puede enviar la solicitud.
// - Se guarda como una solicitud (origen REGISTRO_DIRECTO) y se habilita en el acto, a nombre del usuario interno
//   "Registro automático", que no puede iniciar sesión. Empieza con el uso gratis de la promoción vigente, como siempre.
// - Una parroquia del directorio que ya está registrada no se puede volver a registrar.
// La empresa ve cada alta en Solicitudes y en la auditoría, y la suspende si no es real.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
      INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const SISTEMA = 'registro.automatico@parrocontrol.pymsystems.com';
const FALLA = (m) => `RAISE EXCEPTION '%', ${m} USING ERRCODE = 'P0002';`;

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ('REGISTRO_DIRECTO', 'SI', 'Permitir que parroquias y movimientos se registren solos desde el portal (SI o NO)', true, 'TEXTO', 'SISTEMA');

    -- Usuario interno que firma las altas automáticas en la auditoría. Sin contraseña: no puede iniciar sesión.
    INSERT INTO workflow.wf_perfiles (perfil, descripcion, ambito, es_titular, asignable, requiere_mfa, orden, entidad)
    VALUES ('REGISTRO_AUTOMATICO', 'Registro automático', 'EMPRESA', false, false, false, 99, 'PARROQUIA');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado) VALUES ('REGISTRO_AUTOMATICO', 'EMPRESA_ADMIN', true);
    INSERT INTO workflow.wf_usuario (correo, password_hash, nombres, apellidos, debe_cambiar_password)
    VALUES ('${SISTEMA}', NULL, 'Registro', 'automático', false);
    INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, transaccion)
    SELECT id_usuario, 'REGISTRO_AUTOMATICO', 'ASIGNAR_USUARIO' FROM workflow.wf_usuario WHERE correo = '${SISTEMA}';

    ALTER TABLE empresa.solicitudes_contacto ADD COLUMN origen varchar(20) NOT NULL DEFAULT 'FORMULARIO' CHECK (origen IN ('FORMULARIO', 'REGISTRO_DIRECTO'));
    ALTER TABLE empresa.contratos ADD COLUMN en_linea boolean NOT NULL DEFAULT false, ADD COLUMN aceptado_ip varchar(60);

    CREATE TABLE empresa.registro_codigos (
      correo extensiones.citext PRIMARY KEY,
      codigo_hash varchar(128) NOT NULL,
      expira_en timestamptz NOT NULL,
      intentos integer NOT NULL DEFAULT 0,
      creado_en timestamptz NOT NULL DEFAULT now()
    );
    REVOKE ALL ON empresa.registro_codigos FROM pc_app;

    -- Lo que el portal necesita para ofrecer el registro: si está activo y el contrato que se acepta.
    CREATE FUNCTION empresa.f_registro_disponible() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'activo', COALESCE(upper(empresa.f_config_texto('REGISTRO_DIRECTO')), 'NO') = 'SI' AND v.id_version IS NOT NULL,
        'contrato', CASE WHEN v.id_version IS NOT NULL THEN jsonb_build_object('id', v.id_version, 'version', v.version, 'titulo', v.titulo,
                                                                               'texto', empresa.f_texto_contrato(NULL, v.texto)) END)
        FROM (SELECT 1) x LEFT JOIN empresa.contrato_versiones v ON v.estado = 'PUBLICADA'
    $$;

    -- Código para confirmar el correo. Devuelve los minutos de vigencia, o NULL si se envió uno hace muy poco.
    CREATE FUNCTION empresa.f_crear_codigo_registro(p_correo varchar, p_hash varchar) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_minutos integer := empresa.f_config_entero('CODIGO_CONFIRMACION_MINUTOS', 10);
      v_espera integer := empresa.f_config_entero('CODIGO_REENVIO_SEGUNDOS', 60);
    BEGIN
      IF EXISTS (SELECT 1 FROM empresa.registro_codigos WHERE correo = p_correo::citext AND creado_en > now() - make_interval(secs => v_espera) AND expira_en > now()) THEN
        RETURN NULL;
      END IF;
      INSERT INTO empresa.registro_codigos (correo, codigo_hash, expira_en) VALUES (p_correo, p_hash, now() + make_interval(mins => v_minutos))
      ON CONFLICT (correo) DO UPDATE SET codigo_hash = EXCLUDED.codigo_hash, expira_en = EXCLUDED.expira_en, intentos = 0, creado_en = now();
      RETURN v_minutos;
    END $$;

    -- Revisa el código; un intento equivocado cuenta. Con p_usar, el código ya no sirve después.
    CREATE FUNCTION empresa.f_validar_codigo_registro(p_correo varchar, p_hash varchar, p_usar boolean) RETURNS boolean
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      k empresa.registro_codigos%ROWTYPE;
      v_max integer := empresa.f_config_entero('CODIGO_CONFIRMACION_INTENTOS', 5);
    BEGIN
      SELECT * INTO k FROM empresa.registro_codigos WHERE correo = p_correo::citext FOR UPDATE;
      IF k.correo IS NULL OR k.expira_en <= now() OR k.intentos >= v_max THEN RETURN false; END IF;
      IF k.codigo_hash <> p_hash THEN
        UPDATE empresa.registro_codigos SET intentos = intentos + 1 WHERE correo = k.correo;
        RETURN false;
      END IF;
      IF p_usar THEN DELETE FROM empresa.registro_codigos WHERE correo = k.correo; END IF;
      RETURN true;
    END $$;

    CREATE PROCEDURE empresa.p_registro_directo(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tipo text := j ->> 'tipo';
      v_correo text := lower(btrim(COALESCE(j ->> 'correo', '')));
      v_nombre text := btrim(COALESCE(j ->> 'nombres', '')) || ' ' || btrim(COALESCE(j ->> 'apellidos', ''));
      v_sis integer;
      v_ver empresa.contrato_versiones%ROWTYPE;
      v_sol integer;
      v_lista jsonb;
      v_p jsonb;
      v_idx integer;
      v_ok boolean;
      v_msg text;
      v_cod integer;
      v_dato integer;
      v_arg text;
      v_usuario integer;
      v_susc integer;
      v_lugar integer;
    BEGIN
      IF COALESCE(upper(empresa.f_config_texto('REGISTRO_DIRECTO')), 'NO') <> 'SI' THEN notificacion := 'El registro directo no está disponible: envíe su solicitud'; RETURN; END IF;
      SELECT * INTO v_ver FROM empresa.contrato_versiones WHERE estado = 'PUBLICADA';
      IF v_ver.id_version IS NULL THEN notificacion := 'El registro directo no está disponible: envíe su solicitud'; RETURN; END IF;
      IF NULLIF(j ->> 'id_contrato_version', '')::integer IS DISTINCT FROM v_ver.id_version THEN notificacion := 'El contrato cambió mientras se registraba: léalo de nuevo y acéptelo'; RETURN; END IF;
      IF v_tipo NOT IN ('PARROQUIA', 'PEREGRINACIONES') THEN notificacion := 'Elija qué registra'; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'nombres', ''))) < 2 OR length(btrim(COALESCE(j ->> 'apellidos', ''))) < 2 THEN notificacion := 'Indique sus nombres y apellidos'; RETURN; END IF;
      IF NULLIF(j ->> 'password_hash', '') IS NULL THEN notificacion := 'Falta la contraseña'; RETURN; END IF;

      IF v_tipo = 'PARROQUIA' THEN
        v_lista := COALESCE(j -> 'parroquias', '[]'::jsonb);
        IF jsonb_typeof(v_lista) <> 'array' OR jsonb_array_length(v_lista) NOT BETWEEN 1 AND 20 THEN notificacion := 'Elija su parroquia'; RETURN; END IF;
        FOR v_p IN SELECT * FROM jsonb_array_elements(v_lista) LOOP
          IF NOT EXISTS (SELECT 1 FROM parametricas.par_territorial WHERE id_parametro = NULLIF(v_p ->> 'id_territorio', '')::integer AND id_nivel = 3) THEN
            notificacion := 'Elija el municipio de cada parroquia'; RETURN;
          END IF;
          IF NULLIF(v_p ->> 'id_sede', '') IS NOT NULL AND EXISTS (SELECT 1 FROM parroquia.parroquias WHERE id_sede = (v_p ->> 'id_sede')::integer) THEN
            notificacion := 'Una de las parroquias elegidas ya está registrada en Párroco Control. Escríbanos para que le ayudemos, por ejemplo con una entrega de parroquia'; RETURN;
          END IF;
        END LOOP;
      ELSIF NOT EXISTS (SELECT 1 FROM parametricas.par_territorial WHERE id_parametro = NULLIF(j ->> 'id_territorio', '')::integer AND id_nivel = 3) THEN
        notificacion := 'Elija el municipio de la sede de su movimiento'; RETURN;
      END IF;

      -- Queda como solicitud, con el plan elegido, igual que la del formulario.
      v_ok := false; v_msg := ''; v_cod := -100; v_dato := -1;
      v_arg := (j || jsonb_build_object('nombre', v_nombre, 'correo', v_correo))::text;
      CALL empresa.p_registrar_solicitud(v_arg, v_ok, v_msg, v_cod, v_dato);
      IF NOT v_ok THEN notificacion := v_msg; RETURN; END IF;
      v_sol := v_dato;
      UPDATE empresa.solicitudes_contacto SET origen = 'REGISTRO_DIRECTO', mensaje = 'Registro directo: se registró solo desde el portal y ya usa el sistema. Revise que sea real.'
       WHERE id_solicitud = v_sol;

      -- Desde aquí actúa el usuario interno; cualquier rechazo deshace todo.
      SELECT u.id_usuario INTO v_sis FROM workflow.wf_usuario u JOIN workflow.wf_perfiles_usuario pu ON pu.id_usuario = u.id_usuario
       WHERE u.correo = '${SISTEMA}' AND u.estado_wf = 'ACTIVO' AND pu.perfil = 'REGISTRO_AUTOMATICO' AND pu.estado_wf = 'ACTIVO';
      IF v_sis IS NULL THEN ${FALLA("'El registro directo no está disponible: envíe su solicitud'")} END IF;
      PERFORM workflow.f_establecer_contexto(v_sis, NULL);

      IF v_tipo = 'PARROQUIA' THEN
        v_idx := 0;
        FOR v_p IN SELECT * FROM jsonb_array_elements(v_lista) LOOP
          v_ok := false; v_msg := ''; v_cod := -100; v_dato := -1;
      v_arg := jsonb_build_object(
            'transaccion', 'CREAR_PARROQUIA', 'id_solicitud', v_sol, 'solicitud_indice', v_idx,
            'nombre', (SELECT s.parroquias -> v_idx ->> 'nombre' FROM empresa.solicitudes_contacto s WHERE s.id_solicitud = v_sol),
            'id_sede', v_p ->> 'id_sede', 'id_circunscripcion', j ->> 'id_circunscripcion', 'id_territorio', v_p ->> 'id_territorio',
            'correo', v_correo, 'nombres', j ->> 'nombres', 'apellidos', j ->> 'apellidos', 'telefono', j ->> 'telefono', 'password_hash', j ->> 'password_hash')::text;
      CALL parroquia.p_gestion_parroquia(v_arg, v_ok, v_msg, v_cod, v_dato);
          IF NOT v_ok THEN ${FALLA('v_msg')} END IF;
          v_lugar := COALESCE(v_lugar, v_dato);
          v_idx := v_idx + 1;
        END LOOP;
      ELSE
        v_ok := false; v_msg := ''; v_cod := -100; v_dato := -1;
      v_arg := jsonb_build_object(
          'transaccion', 'CREAR_MOVIMIENTO', 'id_solicitud', v_sol,
          'nombre', COALESCE(NULLIF(btrim(j ->> 'grupo_nuevo'), ''), (SELECT nombre FROM parametricas.par_clasificador WHERE id_clasificador = NULLIF(j ->> 'id_grupo_iglesia', '')::integer)),
          'id_grupo_iglesia', j ->> 'id_grupo_iglesia', 'grupo_nuevo', j ->> 'grupo_nuevo', 'id_tipo_grupo', j ->> 'id_tipo_grupo',
          'id_territorio', j ->> 'id_territorio', 'telefono_movimiento', j ->> 'telefono',
          'correo', v_correo, 'nombres', j ->> 'nombres', 'apellidos', j ->> 'apellidos', 'telefono', j ->> 'telefono', 'password_hash', j ->> 'password_hash')::text;
      CALL peregrinaciones.p_gestion_movimiento(v_arg, v_ok, v_msg, v_cod, v_dato);
        IF NOT v_ok THEN ${FALLA('v_msg')} END IF;
        v_lugar := v_dato;
      END IF;

      -- El contrato aceptado en línea vale como firmado.
      SELECT id_suscripcion INTO v_susc FROM parroquia.parroquias WHERE id_parroquia = v_lugar;
      SELECT id_usuario INTO v_usuario FROM workflow.wf_usuario WHERE correo = v_correo::citext;
      IF NOT EXISTS (SELECT 1 FROM empresa.contratos WHERE id_suscripcion = v_susc AND id_version = v_ver.id_version AND estado <> 'ANULADO') THEN
        INSERT INTO empresa.contratos (id_suscripcion, id_version, titulo, texto, fecha_firmado, estado, transaccion, en_linea, aceptado_ip, id_creado_por)
        VALUES (v_susc, v_ver.id_version, v_ver.titulo, empresa.f_texto_contrato(v_susc, v_ver.texto), now(), 'FIRMADO', 'ACEPTAR_EN_LINEA', true, left(j ->> 'ip', 60), v_usuario);
      END IF;
      -- Eligió su contraseña: no tiene que cambiarla al entrar.
      UPDATE workflow.wf_usuario SET debe_cambiar_password = false WHERE id_usuario = v_usuario AND password_hash = j ->> 'password_hash';

      PERFORM set_config('pc.id_usuario', '', true), set_config('pc.ambito', '', true), set_config('pc.id_parroquia', '', true);
      datoadicional := v_lugar; correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN v_tipo = 'PARROQUIA' THEN 'Su parroquia ya está en Párroco Control: ingrese con su correo y su contraseña' ELSE 'Su movimiento ya está en Párroco Control: ingrese con su correo y su contraseña' END;
    END $procedure$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DROP PROCEDURE empresa.p_registro_directo(text, boolean, text, integer, integer);
    DROP FUNCTION empresa.f_validar_codigo_registro(varchar, varchar, boolean);
    DROP FUNCTION empresa.f_crear_codigo_registro(varchar, varchar);
    DROP FUNCTION empresa.f_registro_disponible();
    DROP TABLE empresa.registro_codigos;
    ALTER TABLE empresa.contratos DROP COLUMN en_linea, DROP COLUMN aceptado_ip;
    ALTER TABLE empresa.solicitudes_contacto DROP COLUMN origen;
    DELETE FROM workflow.wf_perfiles_usuario WHERE perfil = 'REGISTRO_AUTOMATICO';
    DELETE FROM workflow.wf_perfiles_roles WHERE perfil = 'REGISTRO_AUTOMATICO';
    DELETE FROM workflow.wf_perfiles WHERE perfil = 'REGISTRO_AUTOMATICO';
    DELETE FROM workflow.wf_usuario WHERE correo = '${SISTEMA}';
    DELETE FROM parametricas.par_configuracion WHERE clave = 'REGISTRO_DIRECTO';
  `);
};
