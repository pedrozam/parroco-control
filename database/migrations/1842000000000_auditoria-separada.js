// La auditoría pasa a su propia base (database/migrations-auditoria). En esta base quedan sólo como bandeja de salida:
// - Los triggers siguen escribiendo en workflow.wf_auditoria y f_registrar_acceso en workflow.wf_accesos_log, dentro
//   de la misma transacción: si la operación se deshace, su registro también. Al insertar se avisa por NOTIFY y la API
//   traslada lo pendiente por tandas a la base de auditoría y lo borra de aquí (f_auditoria_por_trasladar y
//   f_auditoria_trasladada). Si la otra base no responde, lo pendiente espera aquí y el sistema sigue funcionando.
// - El reinicio de contabilidad borra también la auditoría de esas tablas: lo pendiente se borra aquí, como antes, y lo
//   ya trasladado se borra allá con la orden que deja wf_auditoria_borrados.
// - Consultar: f_consulta_auditoria valida las fechas y decide el alcance (empresa, o la parroquia y sus usuarios);
//   la API consulta la base de auditoría con eso y su seguridad por fila lo hace cumplir.
// - Cada día se guarda aquí un sello con el último eslabón de cada cadena de la base de auditoría: así no se puede
//   rehacer esa cadena sin que la verificación lo note.
// - La retención (AUDITORIA_RETENCION_DIAS, Administración > Configuración) se valida entre 30 y 3650 días.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, workflow, parroquia, parametricas, extensiones`;
const NEGAR = `RAISE EXCEPTION 'Operación denegada, no tiene permiso para realizar esta acción' USING ERRCODE = 'P0002';`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const TABLAS_REINICIO = `ARRAY['movimientos', 'sesiones_caja', 'conciliaciones', 'periodos']`;
const SUPERADMINS = `(SELECT COALESCE(jsonb_agg(DISTINCT jsonb_build_object('correo', u.correo, 'nombre', u.nombres)), '[]'::jsonb)
                       FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_usuario u ON u.id_usuario = pu.id_usuario
                      WHERE pu.perfil = 'SUPERADMIN' AND pu.id_parroquia IS NULL AND pu.estado_wf = 'ACTIVO' AND u.estado_wf = 'ACTIVO')`;

// Fechas del filtro: entre lo que se guarda y hoy, en la hora de Bolivia (igual que en 1836300000000).
const RANGO = `
      v_ret := workflow.f_retencion_dias();
      v_min := current_date - v_ret;
      IF COALESCE(p ->> 'desde', '') <> '' AND p ->> 'desde' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'Revise la fecha desde' USING ERRCODE = 'P0002'; END IF;
      IF COALESCE(p ->> 'hasta', '') <> '' AND p ->> 'hasta' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'Revise la fecha hasta' USING ERRCODE = 'P0002'; END IF;
      v_desde := COALESCE(NULLIF(p ->> 'desde', '')::date, current_date - 6);
      v_hasta := COALESCE(NULLIF(p ->> 'hasta', '')::date, current_date);
      IF v_desde < v_min THEN RAISE EXCEPTION 'Sólo se guarda desde el %', to_char(v_min, 'DD/MM/YYYY') USING ERRCODE = 'P0002'; END IF;
      IF v_hasta > current_date THEN RAISE EXCEPTION 'La fecha hasta no puede ser posterior a hoy' USING ERRCODE = 'P0002'; END IF;
      IF v_desde > v_hasta THEN RAISE EXCEPTION 'La fecha desde debe ser anterior a la fecha hasta' USING ERRCODE = 'P0002'; END IF;
      v_ini := v_desde::timestamp AT TIME ZONE 'America/La_Paz';
      v_fin := (v_hasta + 1)::timestamp AT TIME ZONE 'America/La_Paz';
      v_antes := NULLIF(p ->> 'antes_de', '')::bigint;`;
const VARS_RANGO = `
      v_ret integer; v_min date; v_desde date; v_hasta date; v_ini timestamptz; v_fin timestamptz; v_antes bigint;`;

// La ficha de una cuenta: igual que antes, sin los ingresos (salen de la base de auditoría) y con los nombres de los
// resultados para mostrarlos.
const detalleCuenta = (ingresos) => `
    CREATE OR REPLACE FUNCTION workflow.f_detalle_cuenta(p_usuario integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF workflow.f_alcance_auditoria() IS DISTINCT FROM 'EMPRESA' THEN ${NEGAR} END IF;
      IF NOT EXISTS (SELECT 1 FROM workflow.wf_usuario WHERE id_usuario = p_usuario) THEN RAISE EXCEPTION 'No existe esa cuenta' USING ERRCODE = 'P0002'; END IF;
      RETURN workflow.f_resumen_cuenta(p_usuario) || jsonb_build_object(
        'puede', workflow.f_permisos_cuenta(p_usuario),
        ${ingresos},
        'acciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('fecha', a.fecha_creado, 'accion', t.descripcion, 'motivo', a.motivo, 'detalle', a.detalle,
                                                                  'por', pu.nombres || ' ' || pu.apellidos) ORDER BY a.fecha_creado DESC), '[]'::jsonb)
                       FROM workflow.wf_acciones_cuenta a JOIN workflow.wf_acciones_cuenta_tipos t ON t.codigo = a.accion
                       LEFT JOIN workflow.wf_usuario pu ON pu.id_usuario = a.id_creado_por WHERE a.id_usuario = p_usuario));
    END $$;`;

const RESULTADOS = `(SELECT jsonb_object_agg(codigo, jsonb_build_object('descripcion', descripcion, 'tono', tono)) FROM workflow.wf_resultados_acceso)`;

const configuracion = (validar) => `
    CREATE OR REPLACE PROCEDURE parametricas.p_gestion_configuracion(${SALIDA}
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, parametricas, workflow AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_fila parametricas.par_configuracion%ROWTYPE;
      v_fecha date;
    BEGIN
      IF workflow.f_obtener_siguiente_estado('ACTIVO', j ->> 'transaccion', 'CONFIGURACION') IS NULL THEN
        notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;
      END IF;
      SELECT * INTO v_fila FROM parametricas.par_configuracion WHERE clave = j ->> 'clave' AND editable;
      IF NOT FOUND THEN notificacion := 'El parámetro no se puede modificar'; RETURN; END IF;
      IF v_fila.tipo = 'FECHA' THEN
        BEGIN
          v_fecha := (j ->> 'valor')::date;
        EXCEPTION WHEN OTHERS THEN
          notificacion := 'Indique una fecha válida'; RETURN;
        END;
        IF v_fecha IS NULL THEN notificacion := 'Indique una fecha válida'; RETURN; END IF;
        IF v_fecha > current_date THEN notificacion := 'La fecha no puede ser futura'; RETURN; END IF;
      END IF;
      IF v_fila.tipo = 'BOOLEANO' AND COALESCE(j ->> 'valor', '') NOT IN ('true', 'false') THEN notificacion := 'Elija Sí o No'; RETURN; END IF;
      IF v_fila.tipo = 'TEXTO' AND length(btrim(COALESCE(j ->> 'valor', ''))) NOT BETWEEN 1 AND 500 THEN notificacion := 'Indique un texto de hasta 500 caracteres'; RETURN; END IF;
      IF v_fila.tipo = 'CORREO' AND NOT COALESCE(parametricas.f_correo_valido(btrim(j ->> 'valor')), false) THEN notificacion := 'Indique un correo válido'; RETURN; END IF;${validar}
      UPDATE parametricas.par_configuracion SET valor = j ->> 'valor' WHERE clave = v_fila.clave;
      correcto := true; codigoresultado := 200; notificacion := 'Parámetro actualizado';
    END $procedure$;`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    COMMENT ON TABLE workflow.wf_auditoria IS 'Bandeja de salida de la auditoría: la API la traslada a la base de auditoría y la vacía';
    COMMENT ON TABLE workflow.wf_accesos_log IS 'Bandeja de salida de los ingresos: la API la traslada a la base de auditoría y la vacía';

    -- ---------------------------------------------------------------- aviso inmediato
    -- Por sentencia: NOTIFY se entrega al confirmar y los avisos iguales de una transacción se juntan en uno.
    CREATE FUNCTION workflow.f_avisar_traslado() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
    BEGIN
      PERFORM pg_notify('pc_auditoria', '');
      RETURN NULL;
    END $$;
    CREATE TRIGGER tg_avisar_traslado AFTER INSERT ON workflow.wf_auditoria FOR EACH STATEMENT EXECUTE FUNCTION workflow.f_avisar_traslado();
    CREATE TRIGGER tg_avisar_traslado AFTER INSERT ON workflow.wf_accesos_log FOR EACH STATEMENT EXECUTE FUNCTION workflow.f_avisar_traslado();

    -- ---------------------------------------------------------------- reinicio de contabilidad
    CREATE TABLE workflow.wf_auditoria_borrados (
      id_borrado bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL,
      esquema varchar(60) NOT NULL,
      tablas varchar(60)[] NOT NULL,
      hasta_id bigint NOT NULL,
      motivo varchar(200) NOT NULL,
      fecha timestamptz NOT NULL DEFAULT now()
    );

    -- p_gestion_reinicio registra el reinicio antes de borrar: hasta_id es el último id de la auditoría en ese momento.
    CREATE FUNCTION workflow.f_ordenar_borrado_reinicio() RETURNS trigger
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      INSERT INTO workflow.wf_auditoria_borrados (id_parroquia, esquema, tablas, hasta_id, motivo)
      VALUES (NEW.id_parroquia, 'contabilidad', ${TABLAS_REINICIO},
              COALESCE(pg_sequence_last_value(pg_get_serial_sequence('workflow.wf_auditoria', 'id_auditoria')), 0),
              'Reinicio de contabilidad N.º ' || NEW.id_reinicio);
      PERFORM pg_notify('pc_auditoria', '');
      RETURN NULL;
    END $$;
    CREATE TRIGGER tg_borrar_auditoria AFTER INSERT ON contabilidad.reinicios FOR EACH ROW EXECUTE FUNCTION workflow.f_ordenar_borrado_reinicio();

    -- ---------------------------------------------------------------- traslado
    -- Una tanda de lo pendiente, con los nombres de ese momento. p_desde sólo lo usan las pruebas.
    CREATE FUNCTION workflow.f_auditoria_por_trasladar(p_limite integer, p_desde timestamptz DEFAULT NULL) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'cambios', (SELECT COALESCE(jsonb_agg(x ORDER BY (x ->> 'id_auditoria')::bigint), '[]'::jsonb) FROM (
          SELECT jsonb_build_object('id_auditoria', a.id_auditoria, 'fecha', a.fecha, 'id_usuario', a.id_usuario,
                   'usuario', CASE WHEN u.id_usuario IS NOT NULL THEN u.nombres || ' ' || u.apellidos END, 'correo', u.correo::text,
                   'id_parroquia', a.id_parroquia, 'lugar', pa.nombre, 'esquema', a.esquema, 'tabla', a.tabla,
                   'modulo', t.modulo, 'descripcion', t.descripcion, 'operacion', a.operacion, 'id_registro', a.id_registro,
                   'antes', a.antes, 'despues', a.despues) x
            FROM (SELECT * FROM workflow.wf_auditoria WHERE p_desde IS NULL OR fecha >= p_desde ORDER BY id_auditoria LIMIT p_limite) a
            LEFT JOIN workflow.wf_usuario u ON u.id_usuario = a.id_usuario
            LEFT JOIN parroquia.parroquias pa ON pa.id_parroquia = a.id_parroquia
            LEFT JOIN workflow.wf_auditoria_tablas t ON t.esquema = a.esquema AND t.tabla = a.tabla) s),
        'ingresos', (SELECT COALESCE(jsonb_agg(x ORDER BY (x ->> 'id_acceso_log')::bigint), '[]'::jsonb) FROM (
          SELECT jsonb_build_object('id_acceso_log', l.id_acceso_log, 'fecha', l.fecha, 'id_usuario', l.id_usuario,
                   'usuario', CASE WHEN u.id_usuario IS NOT NULL THEN u.nombres || ' ' || u.apellidos END,
                   'correo', COALESCE(u.correo::text, l.correo), 'resultado', l.resultado, 'ip', l.ip, 'agente', l.agente) x
            FROM (SELECT * FROM workflow.wf_accesos_log WHERE p_desde IS NULL OR fecha >= p_desde ORDER BY id_acceso_log LIMIT p_limite) l
            LEFT JOIN workflow.wf_usuario u ON u.id_usuario = l.id_usuario) s),
        'borrados', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id_borrado', b.id_borrado, 'id_parroquia', b.id_parroquia, 'esquema', b.esquema,
                                                                  'tablas', to_jsonb(b.tablas), 'hasta_id', b.hasta_id, 'motivo', b.motivo) ORDER BY b.id_borrado), '[]'::jsonb)
                       FROM workflow.wf_auditoria_borrados b WHERE p_desde IS NULL OR b.fecha >= p_desde))
    $$;

    -- Lo que ya quedó en la base de auditoría se borra de la bandeja.
    CREATE FUNCTION workflow.f_auditoria_trasladada(p jsonb) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$
      DELETE FROM workflow.wf_auditoria WHERE id_auditoria IN (SELECT jsonb_array_elements_text(COALESCE(p -> 'cambios', '[]'))::bigint);
      DELETE FROM workflow.wf_accesos_log WHERE id_acceso_log IN (SELECT jsonb_array_elements_text(COALESCE(p -> 'ingresos', '[]'))::bigint);
      DELETE FROM workflow.wf_auditoria_borrados WHERE id_borrado IN (SELECT jsonb_array_elements_text(COALESCE(p -> 'borrados', '[]'))::bigint);
    $$;

    -- Si lo pendiente lleva más de p_minutos sin trasladarse, a quién avisar.
    CREATE FUNCTION workflow.f_auditoria_atrasada(p_minutos integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH p AS (
        SELECT (SELECT count(*) FROM workflow.wf_auditoria) + (SELECT count(*) FROM workflow.wf_accesos_log) AS pendientes,
               LEAST((SELECT min(fecha) FROM workflow.wf_auditoria), (SELECT min(fecha) FROM workflow.wf_accesos_log)) AS desde)
      SELECT CASE WHEN p.desde < now() - make_interval(mins => p_minutos)
                  THEN jsonb_build_object('pendientes', p.pendientes, 'desde', p.desde, 'destinos', ${SUPERADMINS}) END
        FROM p
    $$;

    -- ---------------------------------------------------------------- sellos diarios
    CREATE TABLE workflow.wf_auditoria_sellos (
      id_sello bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      fecha timestamptz NOT NULL DEFAULT now(),
      cadena varchar(20) NOT NULL,
      orden bigint NOT NULL,
      hash varchar(64) NOT NULL
    );
    CREATE INDEX ix_auditoria_sellos_fecha ON workflow.wf_auditoria_sellos (fecha);

    -- Guarda el último eslabón de cada cadena si cambió desde el sello anterior; los sellos más antiguos que la
    -- retención se borran.
    CREATE FUNCTION workflow.f_sellar_auditoria(p jsonb) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE n integer;
    BEGIN
      INSERT INTO workflow.wf_auditoria_sellos (cadena, orden, hash)
      SELECT s ->> 'cadena', (s ->> 'orden')::bigint, s ->> 'hash' FROM jsonb_array_elements(COALESCE(p, '[]')) s
       WHERE s ->> 'hash' ~ '^[0-9a-f]{64}$' AND NOT EXISTS (
         SELECT 1 FROM workflow.wf_auditoria_sellos x WHERE x.cadena = s ->> 'cadena' AND x.orden = (s ->> 'orden')::bigint);
      GET DIAGNOSTICS n = ROW_COUNT;
      DELETE FROM workflow.wf_auditoria_sellos WHERE fecha < now() - make_interval(days => workflow.f_retencion_dias() + 1);
      RETURN n;
    END $$;

    -- Para verificar la integridad: los sellos y lo que espera traslado. Sólo la empresa.
    CREATE FUNCTION workflow.f_sellos_auditoria() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF workflow.f_alcance_auditoria() IS DISTINCT FROM 'EMPRESA' THEN ${NEGAR} END IF;
      RETURN jsonb_build_object(
        'sellos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('cadena', cadena, 'orden', orden, 'hash', hash) ORDER BY id_sello), '[]'::jsonb) FROM workflow.wf_auditoria_sellos),
        'pendientes', (SELECT count(*) FROM workflow.wf_auditoria) + (SELECT count(*) FROM workflow.wf_accesos_log));
    END $$;

    -- ---------------------------------------------------------------- consulta
    -- Valida el filtro y decide el alcance. La API consulta con esto la base de auditoría.
    CREATE FUNCTION workflow.f_consulta_auditoria(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_alc varchar := workflow.f_alcance_auditoria();
      v_op text := NULLIF(p ->> 'operacion', '');${VARS_RANGO}
    BEGIN
      IF v_alc IS NULL THEN ${NEGAR} END IF;${RANGO}
      IF v_op IS NOT NULL AND v_op NOT IN ('INSERT', 'UPDATE', 'DELETE') THEN RAISE EXCEPTION 'Elija el tipo de cambio' USING ERRCODE = 'P0002'; END IF;
      RETURN jsonb_build_object(
        'alcance', v_alc, 'ini', v_ini, 'fin', v_fin, 'antes', v_antes, 'desde_minimo', v_min,
        'id_parroquia', CASE WHEN v_alc = 'PARROQUIA' THEN workflow.f_ctx_parroquia() ELSE NULLIF(p ->> 'id_parroquia', '')::integer END,
        'id_usuario', NULLIF(p ->> 'id_usuario', '')::integer,
        'tabla', NULLIF(p ->> 'tabla', ''),
        'operacion', v_op,
        'resultado', NULLIF(p ->> 'resultado', ''),
        'correo', CASE WHEN v_alc = 'EMPRESA' THEN NULLIF(btrim(COALESCE(p ->> 'correo', '')), '') END,
        'usuarios', CASE WHEN v_alc = 'PARROQUIA' THEN (SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) FROM workflow.f_usuarios_del_lugar(workflow.f_ctx_parroquia()) x) END,
        'resultados', ${RESULTADOS});
    END $$;

    DROP FUNCTION workflow.f_auditoria(jsonb);
    DROP FUNCTION workflow.f_ingresos(jsonb);
    DROP FUNCTION workflow.f_depurar_auditoria();
    ${detalleCuenta(`'resultados', ${RESULTADOS}`)}

    -- La bandeja, las órdenes y los sellos no se tocan desde la aplicación sino por estas funciones.
    REVOKE ALL ON workflow.wf_auditoria_borrados, workflow.wf_auditoria_sellos FROM pc_app;
    REVOKE ALL ON FUNCTION workflow.f_avisar_traslado(), workflow.f_ordenar_borrado_reinicio() FROM PUBLIC, pc_app;

    -- ---------------------------------------------------------------- retención
    UPDATE parametricas.par_configuracion
       SET descripcion = 'Días que se guardan la auditoría y los ingresos (entre 30 y 3650); lo anterior se borra solo'
     WHERE clave = 'AUDITORIA_RETENCION_DIAS';
    ${configuracion(`
      IF v_fila.tipo = 'ENTERO' AND COALESCE(j ->> 'valor', '') !~ '^[0-9]{1,6}$' THEN notificacion := 'Indique un número entero'; RETURN; END IF;
      IF v_fila.clave = 'AUDITORIA_RETENCION_DIAS' AND (j ->> 'valor')::integer NOT BETWEEN 30 AND 3650 THEN
        notificacion := 'La auditoría se guarda entre 30 y 3650 días'; RETURN;
      END IF;`)}
  `);
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    ${configuracion(`
      IF v_fila.tipo = 'ENTERO' AND COALESCE(j ->> 'valor', '') !~ '^[0-9]{1,3}$' THEN notificacion := 'Indique un número entero de hasta 3 cifras'; RETURN; END IF;`)}
    UPDATE parametricas.par_configuracion
       SET descripcion = 'Días que se guardan la auditoría y los ingresos (mínimo 30); lo anterior se borra solo'
     WHERE clave = 'AUDITORIA_RETENCION_DIAS';

    ${detalleCuenta(`'ingresos', (SELECT COALESCE(jsonb_agg(x ORDER BY (x ->> 'fecha') DESC), '[]'::jsonb) FROM (
                       SELECT jsonb_build_object('fecha', l.fecha, 'resultado', COALESCE(r.descripcion, l.resultado), 'tono', COALESCE(r.tono, 'neutro'), 'ip', l.ip, 'agente', l.agente) x
                         FROM workflow.wf_accesos_log l LEFT JOIN workflow.wf_resultados_acceso r ON r.codigo = l.resultado
                        WHERE l.id_usuario = p_usuario ORDER BY l.fecha DESC LIMIT 15) s)`)}

    CREATE FUNCTION workflow.f_depurar_auditoria() RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_corte timestamptz := now() - make_interval(days => workflow.f_retencion_dias());
      v_n integer;
      v_total integer := 0;
    BEGIN
      LOOP
        DELETE FROM workflow.wf_auditoria WHERE id_auditoria IN (SELECT id_auditoria FROM workflow.wf_auditoria WHERE fecha < v_corte LIMIT 5000);
        GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
        EXIT WHEN v_n = 0;
      END LOOP;
      LOOP
        DELETE FROM workflow.wf_accesos_log WHERE id_acceso_log IN (SELECT id_acceso_log FROM workflow.wf_accesos_log WHERE fecha < v_corte LIMIT 5000);
        GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
        EXIT WHEN v_n = 0;
      END LOOP;
      RETURN v_total;
    END $$;

    CREATE FUNCTION workflow.f_auditoria(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_alc varchar := workflow.f_alcance_auditoria();
      v_lugar integer;
      v_usuario integer := NULLIF(p ->> 'id_usuario', '')::integer;
      v_tabla text := NULLIF(p ->> 'tabla', '');
      v_op text := NULLIF(p ->> 'operacion', '');
      v_res jsonb;${VARS_RANGO}
    BEGIN
      IF v_alc IS NULL THEN ${NEGAR} END IF;${RANGO}
      v_lugar := CASE WHEN v_alc = 'PARROQUIA' THEN workflow.f_ctx_parroquia() ELSE NULLIF(p ->> 'id_parroquia', '')::integer END;
      IF v_op IS NOT NULL AND v_op NOT IN ('INSERT', 'UPDATE', 'DELETE') THEN RAISE EXCEPTION 'Elija el tipo de cambio' USING ERRCODE = 'P0002'; END IF;
      SELECT COALESCE(jsonb_agg(x ORDER BY (x ->> 'id')::bigint DESC), '[]'::jsonb) INTO v_res FROM (
        SELECT jsonb_build_object('id', a.id_auditoria, 'fecha', a.fecha, 'operacion', a.operacion, 'id_registro', a.id_registro,
                 'usuario', CASE WHEN u.id_usuario IS NULL THEN NULL ELSE u.nombres || ' ' || u.apellidos END,
                 'correo', u.correo,
                 'lugar', CASE WHEN v_alc = 'EMPRESA' THEN pa.nombre END,
                 'modulo', COALESCE(t.modulo, initcap(a.esquema)), 'tabla', COALESCE(t.descripcion, initcap(replace(a.tabla, '_', ' '))),
                 'antes', a.antes - ARRAY['google_sub', 'sesiones_desde'], 'despues', a.despues - ARRAY['google_sub', 'sesiones_desde']) x
          FROM workflow.wf_auditoria a
          LEFT JOIN workflow.wf_usuario u ON u.id_usuario = a.id_usuario
          LEFT JOIN parroquia.parroquias pa ON pa.id_parroquia = a.id_parroquia
          LEFT JOIN workflow.wf_auditoria_tablas t ON t.esquema = a.esquema AND t.tabla = a.tabla
         WHERE a.fecha >= v_ini AND a.fecha < v_fin
           AND (v_lugar IS NULL OR a.id_parroquia = v_lugar)
           AND (v_usuario IS NULL OR a.id_usuario = v_usuario)
           AND (v_tabla IS NULL OR a.esquema || '.' || a.tabla = v_tabla)
           AND (v_op IS NULL OR a.operacion = v_op)
           AND (v_antes IS NULL OR a.id_auditoria < v_antes)
         ORDER BY a.id_auditoria DESC
         LIMIT 51) s;
      RETURN jsonb_build_object('filas', CASE WHEN jsonb_array_length(v_res) > 50 THEN v_res - 50 ELSE v_res END,
                                'mas', jsonb_array_length(v_res) > 50, 'desde_minimo', v_min, 'alcance', v_alc);
    END $$;

    CREATE FUNCTION workflow.f_ingresos(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_alc varchar := workflow.f_alcance_auditoria();
      v_usuario integer := NULLIF(p ->> 'id_usuario', '')::integer;
      v_resultado text := NULLIF(p ->> 'resultado', '');
      v_correo text := NULLIF(btrim(COALESCE(p ->> 'correo', '')), '');
      v_res jsonb;${VARS_RANGO}
    BEGIN
      IF v_alc IS NULL THEN ${NEGAR} END IF;${RANGO}
      SELECT COALESCE(jsonb_agg(x ORDER BY (x ->> 'id')::bigint DESC), '[]'::jsonb) INTO v_res FROM (
        SELECT jsonb_build_object('id', l.id_acceso_log, 'fecha', l.fecha, 'correo', COALESCE(u.correo::text, l.correo),
                 'usuario', CASE WHEN u.id_usuario IS NULL THEN NULL ELSE u.nombres || ' ' || u.apellidos END,
                 'resultado', COALESCE(r.descripcion, l.resultado), 'tono', COALESCE(r.tono, 'neutro'),
                 'ip', CASE WHEN v_alc = 'EMPRESA' THEN l.ip END, 'agente', CASE WHEN v_alc = 'EMPRESA' THEN l.agente END) x
          FROM workflow.wf_accesos_log l
          LEFT JOIN workflow.wf_usuario u ON u.id_usuario = l.id_usuario
          LEFT JOIN workflow.wf_resultados_acceso r ON r.codigo = l.resultado
         WHERE l.fecha >= v_ini AND l.fecha < v_fin
           AND (v_alc = 'EMPRESA' OR l.id_usuario IN (SELECT workflow.f_usuarios_del_lugar(workflow.f_ctx_parroquia())))
           AND (v_usuario IS NULL OR l.id_usuario = v_usuario)
           AND (v_resultado IS NULL OR l.resultado = v_resultado)
           AND (v_correo IS NULL OR v_alc <> 'EMPRESA' OR l.correo ILIKE '%' || v_correo || '%')
           AND (v_antes IS NULL OR l.id_acceso_log < v_antes)
         ORDER BY l.id_acceso_log DESC
         LIMIT 51) s;
      RETURN jsonb_build_object('filas', CASE WHEN jsonb_array_length(v_res) > 50 THEN v_res - 50 ELSE v_res END,
                                'mas', jsonb_array_length(v_res) > 50, 'desde_minimo', v_min, 'alcance', v_alc);
    END $$;

    DROP FUNCTION workflow.f_consulta_auditoria(jsonb);
    DROP FUNCTION workflow.f_sellos_auditoria();
    DROP FUNCTION workflow.f_sellar_auditoria(jsonb);
    DROP TABLE workflow.wf_auditoria_sellos;
    DROP FUNCTION workflow.f_auditoria_atrasada(integer);
    DROP FUNCTION workflow.f_auditoria_trasladada(jsonb);
    DROP FUNCTION workflow.f_auditoria_por_trasladar(integer, timestamptz);
    DROP TRIGGER tg_borrar_auditoria ON contabilidad.reinicios;
    DROP FUNCTION workflow.f_ordenar_borrado_reinicio();
    DROP TABLE workflow.wf_auditoria_borrados;
    DROP TRIGGER tg_avisar_traslado ON workflow.wf_accesos_log;
    DROP TRIGGER tg_avisar_traslado ON workflow.wf_auditoria;
    DROP FUNCTION workflow.f_avisar_traslado();
    COMMENT ON TABLE workflow.wf_auditoria IS NULL;
    COMMENT ON TABLE workflow.wf_accesos_log IS NULL;
  `);
};
