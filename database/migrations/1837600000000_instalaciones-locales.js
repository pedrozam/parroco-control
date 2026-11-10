// Instalaciones locales (modo local): la parroquia instala el sistema en su servidor, aislado de internet.
// - La empresa emite una licencia para una suscripción y un código de instalación. La vigencia es lo pagado en la
//   suscripción (no se escribe). La firma (Ed25519) la hace el servidor central; la base sólo guarda qué se emitió.
// - Cada instalación local guarda su código y su licencia; la firma la verifica el programa con la clave pública que
//   viaja en el código, así que editar la base no extiende nada. Vencida: ingreso y consulta, sin registrar.
// - Renovar: cargar una licencia nueva, o validar por internet; si la suscripción tiene más tiempo pagado, se emite sola.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, workflow, parametricas`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
      INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const NEGAR = `RAISE EXCEPTION 'Operación denegada, no tiene permiso para realizar esta acción' USING ERRCODE = 'P0002';`;
const PUEDE = `(workflow.f_ctx_es_empresa() AND workflow.f_ctx_parroquia() IS NULL AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'LICENCIAS_EMPRESA'))`;
const CODIGO = `'^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$'`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES ('LICENCIAS_EMPRESA', 'EMPRESA', 'Emite y revoca las licencias de las instalaciones locales');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado) VALUES ('SUPERADMIN', 'LICENCIAS_EMPRESA', true);
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES (120, 'EMPRESA', 90, 'Instalaciones locales', '/empresa/instalaciones', 'dns', 9);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('LICENCIAS_EMPRESA', 120);

    -- ---------------------------------------------------------------- servidor central
    CREATE TABLE empresa.licencias_locales (
      id_licencia integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      id_suscripcion integer NOT NULL REFERENCES empresa.suscripciones (id_suscripcion),
      codigo_instalacion varchar(14) NOT NULL CHECK (codigo_instalacion ~ ${CODIGO}),
      vigente_hasta date NOT NULL,
      contenido jsonb NOT NULL,
      licencia text,
      origen varchar(10) NOT NULL CHECK (origen IN ('EMPRESA', 'RENOVACION')),
      estado varchar(12) NOT NULL DEFAULT 'VIGENTE' CHECK (estado IN ('VIGENTE', 'REEMPLAZADA', 'REVOCADA')),
      motivo varchar(300),
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz
    );
    CREATE INDEX ix_licencias_locales ON empresa.licencias_locales (id_suscripcion, codigo_instalacion);
    REVOKE ALL ON empresa.licencias_locales FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON empresa.licencias_locales FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_licencia');
    INSERT INTO workflow.wf_auditoria_tablas (esquema, tabla, modulo, descripcion) VALUES ('empresa', 'licencias_locales', 'Empresa', 'Licencias de instalaciones locales');

    -- Lo que se firma: quién, qué parroquias y hasta cuándo. Con esto la instalación crea sus parroquias y al titular.
    CREATE FUNCTION empresa.f_armar_licencia(p_susc integer, p_codigo varchar, p_hasta date, p_id integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('v', 1, 'id', p_id, 'emitida', current_date, 'vigente_hasta', p_hasta, 'codigo_instalacion', p_codigo, 'suscripcion', s.id_suscripcion,
        'titular', (SELECT jsonb_build_object('nombres', u.nombres, 'apellidos', u.apellidos, 'correo', u.correo) FROM workflow.wf_usuario u WHERE u.id_usuario = s.id_titular),
        'parroquias', (SELECT COALESCE(jsonb_agg(jsonb_build_object('nombre', p.nombre, 'tipo', p.tipo, 'id_circunscripcion', p.id_circunscripcion, 'id_territorio', p.id_territorio,
                                                                   'direccion', p.direccion, 'telefono', p.telefono, 'correo', p.correo) ORDER BY p.id_parroquia), '[]'::jsonb)
                         FROM parroquia.parroquias p WHERE p.id_suscripcion = s.id_suscripcion AND p.estado = 'ACTIVA' AND p.tipo <> 'EMPRESA'),
        'plan', jsonb_build_object('cantidad_usuarios', s.cantidad_usuarios, 'cantidad_templos', s.cantidad_templos,
                                   'modulos', (SELECT COALESCE(jsonb_agg(m.codigo ORDER BY m.orden), '[]'::jsonb) FROM empresa.portal_modulos m WHERE m.id_portal_modulo = ANY (s.modulos))))
        FROM empresa.suscripciones s WHERE s.id_suscripcion = p_susc
    $$;
    REVOKE ALL ON FUNCTION empresa.f_armar_licencia(integer, varchar, date, integer) FROM PUBLIC, pc_app;

    -- La vigencia que corresponde hoy: lo pagado (o el uso gratis) de la suscripción.
    CREATE FUNCTION empresa.f_vigencia_licencia(p_susc integer) RETURNS date
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN s.estado <> 'CANCELADA' AND (x ->> 'estado') NOT IN ('SUSPENDIDA', 'SOLO_CONSULTA') THEN (x ->> 'vence')::date END
        FROM empresa.suscripciones s, empresa.f_situacion(s.id_suscripcion) x WHERE s.id_suscripcion = p_susc
    $$;

    -- Crea la licencia (sin firmar) y deja como reemplazadas las anteriores de esa instalación. Devuelve su id.
    CREATE FUNCTION empresa.f_nueva_licencia(p_susc integer, p_codigo varchar, p_origen varchar) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v integer; v_hasta date := empresa.f_vigencia_licencia(p_susc);
    BEGIN
      UPDATE empresa.licencias_locales SET estado = 'REEMPLAZADA', fecha_modificado = now()
       WHERE id_suscripcion = p_susc AND codigo_instalacion = p_codigo AND estado = 'VIGENTE';
      INSERT INTO empresa.licencias_locales (id_suscripcion, codigo_instalacion, vigente_hasta, contenido, origen, id_creado_por)
      VALUES (p_susc, p_codigo, v_hasta, '{}', p_origen, workflow.f_ctx_usuario()) RETURNING id_licencia INTO v;
      UPDATE empresa.licencias_locales SET contenido = empresa.f_armar_licencia(p_susc, p_codigo, v_hasta, v) WHERE id_licencia = v;
      RETURN v;
    END $$;
    REVOKE ALL ON FUNCTION empresa.f_nueva_licencia(integer, varchar, varchar) FROM PUBLIC, pc_app;

    CREATE FUNCTION empresa.f_licencias_admin() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF NOT ${PUEDE} THEN ${NEGAR} END IF;
      RETURN jsonb_build_object(
        'licencias', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', l.id_licencia, 'id_suscripcion', l.id_suscripcion, 'codigo', l.codigo_instalacion,
                         'parroquias', (SELECT string_agg(x ->> 'nombre', ', ') FROM jsonb_array_elements(l.contenido -> 'parroquias') x),
                         'titular', l.contenido #>> '{titular,nombres}' || ' ' || COALESCE(l.contenido #>> '{titular,apellidos}', ''),
                         'vigente_hasta', l.vigente_hasta, 'origen', l.origen, 'estado', l.estado, 'motivo', l.motivo, 'fecha', l.fecha_creado, 'firmada', l.licencia IS NOT NULL)
                         ORDER BY l.estado <> 'VIGENTE', l.fecha_creado DESC), '[]'::jsonb) FROM empresa.licencias_locales l),
        'suscripciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', s.id_suscripcion,
                             'nombre', (SELECT string_agg(p.nombre, ', ' ORDER BY p.nombre) FROM parroquia.parroquias p WHERE p.id_suscripcion = s.id_suscripcion AND p.tipo <> 'EMPRESA'),
                             'descripcion', (SELECT u.nombres || ' ' || u.apellidos FROM workflow.wf_usuario u WHERE u.id_usuario = s.id_titular)
                                            || ' · pagado hasta ' || to_char(empresa.f_vigencia_licencia(s.id_suscripcion), 'DD/MM/YYYY'),
                             'vigente_hasta', empresa.f_vigencia_licencia(s.id_suscripcion)) ORDER BY s.id_suscripcion), '[]'::jsonb)
                            FROM empresa.suscripciones s
                           WHERE empresa.f_vigencia_licencia(s.id_suscripcion) >= current_date
                             AND EXISTS (SELECT 1 FROM parroquia.parroquias p WHERE p.id_suscripcion = s.id_suscripcion AND p.tipo <> 'EMPRESA' AND p.estado = 'ACTIVA')));
    END $$;

    CREATE PROCEDURE empresa.p_gestion_licencia(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_susc integer := NULLIF(j ->> 'id_suscripcion', '')::integer;
      v_codigo text := upper(btrim(COALESCE(j ->> 'codigo_instalacion', '')));
    BEGIN
      IF NOT ${PUEDE} THEN ${DENEGADO} END IF;
      IF j ->> 'transaccion' = 'REVOCAR_LICENCIA' THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
        UPDATE empresa.licencias_locales SET estado = 'REVOCADA', motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_licencia = NULLIF(j ->> 'id', '')::integer AND estado = 'VIGENTE' RETURNING id_licencia INTO datoadicional;
        IF datoadicional IS NULL THEN notificacion := 'Sólo se revoca una licencia vigente'; RETURN; END IF;
        correcto := true; codigoresultado := 200; notificacion := 'Licencia revocada: no se renovará por internet. La instalación la usa hasta que venza'; RETURN;
      END IF;
      IF j ->> 'transaccion' <> 'EMITIR_LICENCIA' THEN ${DENEGADO} END IF;
      IF v_codigo !~ ${CODIGO} THEN notificacion := 'El código de instalación tiene la forma XXXX-XXXX-XXXX: lo muestra el instalador'; RETURN; END IF;
      IF NOT EXISTS (SELECT 1 FROM empresa.suscripciones WHERE id_suscripcion = v_susc) THEN notificacion := 'Elija la suscripción'; RETURN; END IF;
      IF COALESCE(empresa.f_vigencia_licencia(v_susc), current_date - 1) < current_date THEN
        notificacion := 'La suscripción no tiene tiempo pagado: registre el pago antes de emitir la licencia'; RETURN;
      END IF;
      datoadicional := empresa.f_nueva_licencia(v_susc, v_codigo, 'EMPRESA');
      correcto := true; codigoresultado := 200;
      notificacion := format('Licencia emitida hasta el %s', to_char(empresa.f_vigencia_licencia(v_susc), 'DD/MM/YYYY'));
    END $procedure$;

    -- Para firmar: el contenido de una licencia recién creada y todavía sin firma.
    CREATE FUNCTION empresa.f_contenido_licencia(p_id integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT contenido FROM empresa.licencias_locales WHERE id_licencia = p_id AND licencia IS NULL $$;
    CREATE FUNCTION empresa.f_guardar_firma_licencia(p_id integer, p_texto text) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$ UPDATE empresa.licencias_locales SET licencia = p_texto WHERE id_licencia = p_id AND licencia IS NULL $$;
    -- Para descargar de nuevo una licencia ya firmada.
    CREATE FUNCTION empresa.f_texto_licencia(p_id integer) RETURNS text
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF NOT ${PUEDE} THEN ${NEGAR} END IF;
      RETURN (SELECT licencia FROM empresa.licencias_locales WHERE id_licencia = p_id);
    END $$;

    -- Renovación por internet: la instalación presenta su licencia (ya verificada por el programa). Si sigue vigente en
    -- la empresa y la suscripción tiene más tiempo pagado, se crea una nueva. Devuelve su id o el motivo.
    CREATE FUNCTION empresa.f_renovar_licencia(p_id integer, p_codigo varchar) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE l empresa.licencias_locales%ROWTYPE; v_hasta date;
    BEGIN
      SELECT * INTO l FROM empresa.licencias_locales WHERE id_licencia = p_id AND codigo_instalacion = p_codigo FOR UPDATE;
      IF l.id_licencia IS NULL THEN RETURN jsonb_build_object('motivo', 'La empresa no tiene registrada esta licencia'); END IF;
      IF l.estado = 'REVOCADA' THEN RETURN jsonb_build_object('motivo', 'La licencia fue revocada: comuníquese con Párroco Control'); END IF;
      -- Si ya se renovó, se entrega la vigente de esa instalación.
      IF l.estado = 'REEMPLAZADA' THEN
        SELECT * INTO l FROM empresa.licencias_locales WHERE id_suscripcion = l.id_suscripcion AND codigo_instalacion = p_codigo AND estado = 'VIGENTE' ORDER BY id_licencia DESC LIMIT 1;
        IF l.id_licencia IS NULL THEN RETURN jsonb_build_object('motivo', 'La licencia fue revocada: comuníquese con Párroco Control'); END IF;
      END IF;
      v_hasta := empresa.f_vigencia_licencia(l.id_suscripcion);
      IF v_hasta IS NULL OR v_hasta <= l.vigente_hasta THEN
        IF l.id_licencia <> p_id AND l.licencia IS NOT NULL THEN RETURN jsonb_build_object('texto', l.licencia); END IF;
        RETURN jsonb_build_object('motivo', 'La suscripción no tiene más tiempo pagado: renueve el pago para extender la licencia');
      END IF;
      RETURN jsonb_build_object('id', empresa.f_nueva_licencia(l.id_suscripcion, p_codigo, 'RENOVACION'));
    END $$;

    -- ---------------------------------------------------------------- instalación local
    CREATE TABLE empresa.instalacion_local (
      id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      codigo varchar(14) NOT NULL CHECK (codigo ~ ${CODIGO}),
      licencia text,
      ultima_hora timestamptz,
      actualizada timestamptz
    );
    REVOKE ALL ON empresa.instalacion_local FROM pc_app;
    CREATE FUNCTION empresa.f_instalacion_local() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('codigo', codigo, 'licencia', licencia, 'ultima_hora', ultima_hora, 'actualizada', actualizada, 'hoy', current_date)
        FROM empresa.instalacion_local WHERE id = 1
    $$;
    -- La primera vez se guarda el código que genera el programa; después se conserva.
    CREATE FUNCTION empresa.f_iniciar_instalacion_local(p_codigo varchar) RETURNS varchar
    LANGUAGE sql ${DEFINER} AS $$
      INSERT INTO empresa.instalacion_local (id, codigo) VALUES (1, p_codigo) ON CONFLICT (id) DO NOTHING;
      SELECT codigo FROM empresa.instalacion_local WHERE id = 1;
    $$;
    -- El programa ya verificó la firma y el código; aquí sólo se guarda.
    CREATE FUNCTION empresa.f_guardar_licencia_local(p_texto text) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$ UPDATE empresa.instalacion_local SET licencia = p_texto, actualizada = now() WHERE id = 1 $$;
    CREATE FUNCTION empresa.f_marcar_hora_local(p_hora timestamptz) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$ UPDATE empresa.instalacion_local SET ultima_hora = GREATEST(COALESCE(ultima_hora, p_hora), p_hora) WHERE id = 1 $$;
  `);
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    DROP FUNCTION empresa.f_marcar_hora_local(timestamptz), empresa.f_guardar_licencia_local(text), empresa.f_iniciar_instalacion_local(varchar), empresa.f_instalacion_local(),
      empresa.f_renovar_licencia(integer, varchar), empresa.f_texto_licencia(integer), empresa.f_guardar_firma_licencia(integer, text), empresa.f_contenido_licencia(integer),
      empresa.f_licencias_admin(), empresa.f_nueva_licencia(integer, varchar, varchar), empresa.f_vigencia_licencia(integer), empresa.f_armar_licencia(integer, varchar, date, integer);
    DROP PROCEDURE empresa.p_gestion_licencia(text, boolean, text, integer, integer);
    DROP TABLE empresa.instalacion_local;
    DELETE FROM workflow.wf_auditoria_tablas WHERE esquema = 'empresa' AND tabla = 'licencias_locales';
    DROP TABLE empresa.licencias_locales;
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu = 120;
    DELETE FROM workflow.wf_menus WHERE nro_menu = 120;
    DELETE FROM workflow.wf_perfiles_roles WHERE rol = 'LICENCIAS_EMPRESA';
    DELETE FROM workflow.wf_roles WHERE rol = 'LICENCIAS_EMPRESA';
  `);
};
