// Avisos masivos de la empresa a parroquias y movimientos. Los redactan el Superadministrador y Soporte.
// - Destinatarios: los titulares (párroco o responsable del movimiento) o todo el personal (menos los participantes de
//   viajes), filtrados por tipo de lugar, diócesis y estado de la suscripción. Se calculan al momento de enviar.
// - Sale ahora o en una fecha y hora de hoy a 90 días; mientras no sale, se cancela.
// - Llega por correo, por tandas de AVISOS_CORREOS_POR_TANDA cada pocos minutos, y como aviso en Inicio hasta que la
//   persona lo marca como leído.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, workflow, parametricas`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
      INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const NEGAR = `RAISE EXCEPTION 'Operación denegada, no tiene permiso para realizar esta acción' USING ERRCODE = 'P0002';`;
const PUEDE = `workflow.f_ctx_es_empresa() AND workflow.f_ctx_parroquia() IS NULL AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'AVISOS_EMPRESA')`;
const ESTADOS_SUSCRIPCION = [['PRUEBA', 'Uso gratis'], ['AL_DIA', 'Al día'], ['POR_VENCER', 'Por vencer'], ['EN_GRACIA', 'Vencida, en días de gracia'],
  ['SOLO_CONSULTA', 'Sólo consulta'], ['SUSPENDIDA', 'Suspendida']];

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ('AVISOS_CORREOS_POR_TANDA', '40', 'Correos de avisos masivos que salen cada 5 minutos (cuida el límite diario del proveedor de correo)', true, 'ENTERO', 'SISTEMA'),
      ('AVISOS_DIAS_PROGRAMAR', '90', 'Hasta cuántos días adelante se puede programar un aviso masivo', true, 'ENTERO', 'SISTEMA');

    CREATE TABLE empresa.avisos (
      id_aviso integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      titulo varchar(160) NOT NULL,
      mensaje text NOT NULL,
      filtros jsonb NOT NULL,
      enviar_en timestamptz NOT NULL,
      estado varchar(12) NOT NULL CHECK (estado IN ('PROGRAMADO', 'ENVIANDO', 'ENVIADO', 'CANCELADO')),
      total integer,
      enviado_en timestamptz,
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz
    );
    CREATE TABLE empresa.aviso_destinatarios (
      id_aviso integer NOT NULL REFERENCES empresa.avisos (id_aviso) ON DELETE CASCADE,
      id_usuario integer NOT NULL REFERENCES workflow.wf_usuario (id_usuario) ON DELETE CASCADE,
      correo_enviado_en timestamptz,
      correo_error varchar(200),
      leido_en timestamptz,
      PRIMARY KEY (id_aviso, id_usuario)
    );
    CREATE INDEX ix_aviso_destinatarios_usuario ON empresa.aviso_destinatarios (id_usuario) WHERE leido_en IS NULL;
    CREATE INDEX ix_aviso_destinatarios_correo ON empresa.aviso_destinatarios (id_aviso) WHERE correo_enviado_en IS NULL;
    REVOKE ALL ON empresa.avisos, empresa.aviso_destinatarios FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON empresa.avisos FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_aviso');
    INSERT INTO workflow.wf_auditoria_tablas (esquema, tabla, modulo, descripcion) VALUES ('empresa', 'avisos', 'Empresa', 'Avisos masivos');

    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES ('AVISOS_EMPRESA', 'EMPRESA', 'Redacta y envía avisos masivos a parroquias y movimientos');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado) VALUES ('SUPERADMIN', 'AVISOS_EMPRESA', true), ('SOPORTE', 'AVISOS_EMPRESA', true);
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES (111, 'EMPRESA', 90, 'Avisos', '/empresa/avisos', 'campaign', 2);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('AVISOS_EMPRESA', 111);

    -- Quiénes reciben un aviso con estos filtros, hoy.
    CREATE FUNCTION empresa.f_destinatarios_aviso(p_filtros jsonb) RETURNS TABLE (id_usuario integer)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH lugares AS (
        SELECT pa.id_parroquia, s.id_titular
          FROM parroquia.parroquias pa JOIN empresa.suscripciones s ON s.id_suscripcion = pa.id_suscripcion
         WHERE pa.estado = 'ACTIVA'
           AND (jsonb_array_length(COALESCE(p_filtros -> 'tipos', '[]')) = 0 OR pa.tipo IN (SELECT jsonb_array_elements_text(p_filtros -> 'tipos')))
           AND (jsonb_array_length(COALESCE(p_filtros -> 'circunscripciones', '[]')) = 0
                OR pa.id_circunscripcion IN (SELECT jsonb_array_elements_text(p_filtros -> 'circunscripciones')::integer))
           AND (jsonb_array_length(COALESCE(p_filtros -> 'estados', '[]')) = 0
                OR empresa.f_situacion(s.id_suscripcion) ->> 'estado' IN (SELECT jsonb_array_elements_text(p_filtros -> 'estados')))
      )
      SELECT DISTINCT u.id_usuario FROM workflow.wf_usuario u
       WHERE u.estado_wf = 'ACTIVO' AND u.password_hash IS NOT NULL
         AND CASE WHEN COALESCE(p_filtros ->> 'destinatarios', 'TITULARES') = 'TODOS'
                  THEN u.id_usuario IN (SELECT pu.id_usuario FROM workflow.wf_perfiles_usuario pu JOIN lugares l ON l.id_parroquia = pu.id_parroquia
                                         WHERE pu.estado_wf = 'ACTIVO' AND pu.perfil <> 'PARTICIPANTE')
                  ELSE u.id_usuario IN (SELECT l.id_titular FROM lugares l) END
    $$;

    CREATE FUNCTION empresa.f_filtros_avisos() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF NOT (${PUEDE}) THEN ${NEGAR} END IF;
      RETURN jsonb_build_object(
        'estados', '${JSON.stringify(ESTADOS_SUSCRIPCION.map(([id, nombre]) => ({ id, nombre })))}'::jsonb,
        'diocesis', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', e.id_circunscripcion, 'nombre', e.nombre,
                                                                  'descripcion', (SELECT count(*) || ' lugar(es)' FROM parroquia.parroquias p WHERE p.id_circunscripcion = e.id_circunscripcion AND p.estado = 'ACTIVA'))
                                               ORDER BY e.nombre), '[]'::jsonb)
                       FROM parametricas.par_eclesiastico e WHERE EXISTS (SELECT 1 FROM parroquia.parroquias p WHERE p.id_circunscripcion = e.id_circunscripcion)),
        'dias_programar', empresa.f_config_entero('AVISOS_DIAS_PROGRAMAR', 90));
    END $$;

    CREATE FUNCTION empresa.f_contar_destinatarios_aviso(p_filtros jsonb) RETURNS integer
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF NOT (${PUEDE}) THEN ${NEGAR} END IF;
      RETURN (SELECT count(*) FROM empresa.f_destinatarios_aviso(p_filtros));
    END $$;

    CREATE FUNCTION empresa.f_listar_avisos() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF NOT (${PUEDE}) THEN ${NEGAR} END IF;
      RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id_aviso, 'titulo', a.titulo, 'mensaje', a.mensaje, 'filtros', a.filtros, 'enviar_en', a.enviar_en,
                'estado', a.estado, 'total', a.total, 'enviado_en', a.enviado_en, 'por', u.nombres || ' ' || u.apellidos, 'fecha', a.fecha_creado,
                'correos', (SELECT count(*) FROM empresa.aviso_destinatarios d WHERE d.id_aviso = a.id_aviso AND d.correo_enviado_en IS NOT NULL),
                'errores', (SELECT count(*) FROM empresa.aviso_destinatarios d WHERE d.id_aviso = a.id_aviso AND d.correo_error IS NOT NULL),
                'leidos', (SELECT count(*) FROM empresa.aviso_destinatarios d WHERE d.id_aviso = a.id_aviso AND d.leido_en IS NOT NULL)) ORDER BY a.enviar_en DESC), '[]'::jsonb)
                FROM empresa.avisos a LEFT JOIN workflow.wf_usuario u ON u.id_usuario = a.id_creado_por);
    END $$;

    CREATE PROCEDURE empresa.p_gestion_aviso(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      a empresa.avisos%ROWTYPE;
      v_filtros jsonb;
      v_cuando timestamptz;
      v_dias integer := empresa.f_config_entero('AVISOS_DIAS_PROGRAMAR', 90);
      v_n integer;
    BEGIN
      IF NOT (${PUEDE}) OR v_tr NOT IN ('CREAR_AVISO', 'CANCELAR_AVISO') THEN ${DENEGADO} END IF;
      IF v_tr = 'CANCELAR_AVISO' THEN
        SELECT * INTO a FROM empresa.avisos WHERE id_aviso = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
        IF a.id_aviso IS NULL THEN ${DENEGADO} END IF;
        IF a.estado <> 'PROGRAMADO' THEN notificacion := 'Sólo se cancela un aviso que todavía no salió'; RETURN; END IF;
        UPDATE empresa.avisos SET estado = 'CANCELADO', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_aviso = a.id_aviso;
        datoadicional := a.id_aviso; correcto := true; codigoresultado := 200; notificacion := 'Aviso cancelado'; RETURN;
      END IF;

      IF length(btrim(COALESCE(j ->> 'titulo', ''))) NOT BETWEEN 5 AND 160 THEN notificacion := 'Indique el título (de 5 a 160 caracteres)'; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'mensaje', ''))) NOT BETWEEN 10 AND 5000 THEN notificacion := 'Escriba el mensaje (de 10 a 5.000 caracteres)'; RETURN; END IF;
      IF COALESCE(j ->> 'destinatarios', '') NOT IN ('TITULARES', 'TODOS') THEN notificacion := 'Elija a quién le llega'; RETURN; END IF;
      IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(j -> 'tipos', '[]')) x WHERE x NOT IN ('PARROQUIA', 'MOVIMIENTO'))
         OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(j -> 'estados', '[]')) x WHERE x NOT IN (${ESTADOS_SUSCRIPCION.map(([id]) => `'${id}'`).join(', ')}))
         OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(j -> 'circunscripciones', '[]')) x
                     WHERE x !~ '^[0-9]+$' OR NOT EXISTS (SELECT 1 FROM parametricas.par_eclesiastico e WHERE e.id_circunscripcion = x::integer)) THEN
        notificacion := 'Revise los filtros'; RETURN;
      END IF;
      v_filtros := jsonb_build_object('destinatarios', j ->> 'destinatarios', 'tipos', COALESCE(j -> 'tipos', '[]'),
                                      'circunscripciones', COALESCE(j -> 'circunscripciones', '[]'), 'estados', COALESCE(j -> 'estados', '[]'));
      -- Sin fecha sale ahora. Programado: de ahora a AVISOS_DIAS_PROGRAMAR días, en la hora de Bolivia.
      IF NULLIF(j ->> 'enviar_en', '') IS NULL THEN
        v_cuando := now();
      ELSE
        IF j ->> 'enviar_en' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$' THEN notificacion := 'Revise la fecha y la hora'; RETURN; END IF;
        v_cuando := (j ->> 'enviar_en')::timestamp AT TIME ZONE 'America/La_Paz';
        IF v_cuando < now() - interval '1 minute' THEN notificacion := 'La fecha y la hora ya pasaron'; RETURN; END IF;
        IF v_cuando > now() + make_interval(days => v_dias) THEN notificacion := format('Se programa hasta %s días adelante', v_dias); RETURN; END IF;
      END IF;
      SELECT count(*) INTO v_n FROM empresa.f_destinatarios_aviso(v_filtros);
      IF v_n = 0 AND NULLIF(j ->> 'enviar_en', '') IS NULL THEN notificacion := 'Con esos filtros no le llega a nadie'; RETURN; END IF;
      INSERT INTO empresa.avisos (titulo, mensaje, filtros, enviar_en, estado, id_creado_por)
      VALUES (btrim(j ->> 'titulo'), btrim(j ->> 'mensaje'), v_filtros, v_cuando, 'PROGRAMADO', workflow.f_ctx_usuario())
      RETURNING id_aviso INTO datoadicional;
      correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN NULLIF(j ->> 'enviar_en', '') IS NULL THEN format('Aviso en camino a %s persona(s)', v_n)
                           ELSE format('Aviso programado para el %s', to_char(v_cuando AT TIME ZONE 'America/La_Paz', 'DD/MM/YYYY HH24:MI')) END;
    END $procedure$;

    -- Para la tarea: los avisos que ya tocan quedan con sus destinatarios, y devuelve la próxima tanda de correos.
    CREATE FUNCTION empresa.f_tanda_avisos() RETURNS TABLE (id_aviso integer, id_usuario integer, correo varchar, nombres varchar, titulo varchar, mensaje text)
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE a record;
    BEGIN
      FOR a IN SELECT * FROM empresa.avisos WHERE estado = 'PROGRAMADO' AND enviar_en <= now() FOR UPDATE SKIP LOCKED LOOP
        INSERT INTO empresa.aviso_destinatarios (id_aviso, id_usuario) SELECT a.id_aviso, x.id_usuario FROM empresa.f_destinatarios_aviso(a.filtros) x ON CONFLICT DO NOTHING;
        UPDATE empresa.avisos SET estado = 'ENVIANDO', total = (SELECT count(*) FROM empresa.aviso_destinatarios d WHERE d.id_aviso = a.id_aviso) WHERE avisos.id_aviso = a.id_aviso;
      END LOOP;
      -- Los que ya no tienen correos pendientes quedan enviados.
      UPDATE empresa.avisos v SET estado = 'ENVIADO', enviado_en = now()
       WHERE v.estado = 'ENVIANDO' AND NOT EXISTS (SELECT 1 FROM empresa.aviso_destinatarios d WHERE d.id_aviso = v.id_aviso AND d.correo_enviado_en IS NULL AND d.correo_error IS NULL);
      RETURN QUERY
        SELECT d.id_aviso, d.id_usuario, u.correo::varchar, u.nombres, v.titulo, v.mensaje
          FROM empresa.aviso_destinatarios d JOIN empresa.avisos v ON v.id_aviso = d.id_aviso JOIN workflow.wf_usuario u ON u.id_usuario = d.id_usuario
         WHERE v.estado = 'ENVIANDO' AND d.correo_enviado_en IS NULL AND d.correo_error IS NULL
         ORDER BY v.enviar_en, d.id_usuario
         LIMIT empresa.f_config_entero('AVISOS_CORREOS_POR_TANDA', 40);
    END $$;

    CREATE FUNCTION empresa.f_marcar_correo_aviso(p_aviso integer, p_usuario integer, p_error varchar) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$
      UPDATE empresa.aviso_destinatarios SET correo_enviado_en = CASE WHEN p_error IS NULL THEN now() END, correo_error = left(p_error, 200)
       WHERE id_aviso = p_aviso AND id_usuario = p_usuario
    $$;

    -- Lo que la persona tiene sin leer, para Inicio.
    CREATE FUNCTION empresa.f_mis_avisos() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', v.id_aviso, 'titulo', v.titulo, 'mensaje', v.mensaje, 'fecha', v.enviar_en) ORDER BY v.enviar_en DESC), '[]'::jsonb)
        FROM empresa.aviso_destinatarios d JOIN empresa.avisos v ON v.id_aviso = d.id_aviso
       WHERE d.id_usuario = workflow.f_ctx_usuario() AND d.leido_en IS NULL AND v.estado IN ('ENVIANDO', 'ENVIADO')
    $$;

    CREATE FUNCTION empresa.f_marcar_aviso_leido(p_aviso integer) RETURNS boolean
    LANGUAGE sql ${DEFINER} AS $$
      WITH x AS (UPDATE empresa.aviso_destinatarios SET leido_en = now()
                  WHERE id_aviso = p_aviso AND id_usuario = workflow.f_ctx_usuario() AND leido_en IS NULL RETURNING 1)
      SELECT EXISTS (SELECT 1 FROM x)
    $$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DROP FUNCTION empresa.f_marcar_aviso_leido(integer);
    DROP FUNCTION empresa.f_mis_avisos();
    DROP FUNCTION empresa.f_marcar_correo_aviso(integer, integer, varchar);
    DROP FUNCTION empresa.f_tanda_avisos();
    DROP PROCEDURE empresa.p_gestion_aviso(text, boolean, text, integer, integer);
    DROP FUNCTION empresa.f_listar_avisos();
    DROP FUNCTION empresa.f_contar_destinatarios_aviso(jsonb);
    DROP FUNCTION empresa.f_filtros_avisos();
    DROP FUNCTION empresa.f_destinatarios_aviso(jsonb);
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu = 111;
    DELETE FROM workflow.wf_menus WHERE nro_menu = 111;
    DELETE FROM workflow.wf_perfiles_roles WHERE rol = 'AVISOS_EMPRESA';
    DELETE FROM workflow.wf_roles WHERE rol = 'AVISOS_EMPRESA';
    DELETE FROM workflow.wf_auditoria_tablas WHERE esquema = 'empresa' AND tabla = 'avisos';
    DROP TABLE empresa.aviso_destinatarios;
    DROP TABLE empresa.avisos;
    DELETE FROM parametricas.par_configuracion WHERE clave IN ('AVISOS_CORREOS_POR_TANDA', 'AVISOS_DIAS_PROGRAMAR');
  `);
};
