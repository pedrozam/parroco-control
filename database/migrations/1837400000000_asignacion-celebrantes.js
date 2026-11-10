// Asignación automática de celebrantes y ausencias del clero.
// - Ausencias (vacaciones, viajes, retiros): desde hoy a un año adelante y hasta 90 días cada una. Un celebrante
//   ausente choca con cualquier misa o sacramento de esos días; al registrarla, sus misas programadas en esos días
//   quedan sin celebrante para reasignar.
// - Equidad: entre los sacerdotes y obispos propios activos y sin choque, el que menos misas tiene en el mes, luego en el
//   año alrededor de la fecha. Los colaboradores externos no se asignan solos (se piden por solicitud), pero se eligen a mano.
// - Al generar las misas de un horario sin celebrante (o con el suyo ocupado) se asigna solo, si la parroquia no lo
//   apagó (MISA_ASIGNACION_AUTOMATICA). "Asignar celebrantes" completa las misas sin celebrante de un rango.
export const shorthands = undefined;

const MIG = '1837400000000';
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, misas, parroquia, workflow, parametricas`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
      INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const FECHA = (campo) => `COALESCE(j ->> '${campo}', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'`;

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
const F = {
  choque: 'misas.f_choque(integer,integer,integer,date,time without time zone,integer,integer)',
  generar: 'misas.f_generar_horario(integer)',
};

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${Object.values(F).map(q).join(', ')}]) f;

    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ('MISA_ASIGNACION_AUTOMATICA', 'true', 'Asignar solo un celebrante a las misas que se generan de un horario sin celebrante disponible', false, 'BOOLEANO', 'PARROQUIA');

    CREATE TABLE parroquia.clero_ausencias (
      id_ausencia integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      id_clero integer NOT NULL REFERENCES parroquia.clero (id_clero),
      desde date NOT NULL,
      hasta date NOT NULL,
      motivo varchar(200) NOT NULL,
      estado varchar(10) NOT NULL DEFAULT 'ACTIVA' CHECK (estado IN ('ACTIVA', 'ANULADA')),
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz,
      CHECK (hasta >= desde AND hasta - desde <= 90)
    );
    CREATE INDEX ix_clero_ausencias ON parroquia.clero_ausencias (id_clero, desde, hasta) WHERE estado = 'ACTIVA';
    ALTER TABLE parroquia.clero_ausencias ENABLE ROW LEVEL SECURITY;
    CREATE POLICY p_acceso ON parroquia.clero_ausencias USING (id_parroquia = workflow.f_ctx_parroquia()) WITH CHECK (id_parroquia = workflow.f_ctx_parroquia());
    GRANT SELECT ON parroquia.clero_ausencias TO pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON parroquia.clero_ausencias FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_ausencia');
    INSERT INTO workflow.wf_auditoria_tablas (esquema, tabla, modulo, descripcion) VALUES ('parroquia', 'clero_ausencias', 'Misas', 'Ausencias del clero');

    CREATE FUNCTION misas.f_asignacion_automatica(p_parroquia integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE((SELECT valor FROM parroquia.parroquia_parametros WHERE id_parroquia = p_parroquia AND clave = 'MISA_ASIGNACION_AUTOMATICA'),
                      (SELECT valor FROM parametricas.par_configuracion WHERE clave = 'MISA_ASIGNACION_AUTOMATICA'), 'true')::boolean
    $$;

    -- El celebrante que corresponde por equidad: propio, sacerdote u obispo, activo, sin choque (ni ausencia), con menos
    -- misas en el mes y luego en el año alrededor de la fecha. NULL si nadie está libre.
    CREATE FUNCTION misas.f_celebrante_equitativo(p_parroquia integer, p_fecha date, p_hora time, p_duracion integer, p_excluir integer DEFAULT NULL) RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.id_clero
        FROM parroquia.clero c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo AND t.codigo IN ('SACERDOTE', 'OBISPO')
       WHERE c.id_parroquia = p_parroquia AND c.estado = 'ACTIVO' AND c.origen = 'PROPIO'
         AND misas.f_choque(c.id_parroquia, c.id_clero, NULL, p_fecha, p_hora, p_duracion, p_excluir) IS NULL
       ORDER BY (SELECT count(*) FROM misas.misas m WHERE m.id_clero = c.id_clero AND m.estado <> 'CANCELADA' AND date_trunc('month', m.fecha) = date_trunc('month', p_fecha)),
                -- Al empatar en el mes, el que menos tiene en el año alrededor de la fecha: así no gana siempre el mismo.
                (SELECT count(*) FROM misas.misas m WHERE m.id_clero = c.id_clero AND m.estado <> 'CANCELADA' AND m.fecha BETWEEN p_fecha - 182 AND p_fecha + 182),
                c.apellidos, c.id_clero
       LIMIT 1
    $$;
    REVOKE ALL ON FUNCTION misas.f_celebrante_equitativo(integer, date, time, integer, integer) FROM PUBLIC, pc_app;

    -- Completa las misas programadas sin celebrante de un rango, en orden. Hoy en adelante, hasta la fecha máxima.
    CREATE PROCEDURE misas.p_asignar_celebrantes(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_p integer := workflow.f_ctx_parroquia();
      v_desde date;
      v_hasta date;
      v_total integer := 0;
      v_hechas integer := 0;
      v_clero integer;
      m record;
    BEGIN
      IF v_p IS NULL OR NOT workflow.f_tiene_rol('MISAS_GESTION') THEN ${DENEGADO} END IF;
      IF NOT ${FECHA('desde')} OR NOT ${FECHA('hasta')} THEN notificacion := 'Indique desde y hasta qué fecha'; RETURN; END IF;
      v_desde := (j ->> 'desde')::date;
      v_hasta := (j ->> 'hasta')::date;
      IF v_desde < current_date OR v_hasta < v_desde OR v_hasta > misas.f_fecha_maxima(v_p) THEN
        notificacion := format('Las fechas van de hoy al %s', to_char(misas.f_fecha_maxima(v_p), 'DD/MM/YYYY')); RETURN;
      END IF;
      FOR m IN SELECT id_misa, fecha, hora, duracion_min FROM misas.misas
                WHERE id_parroquia = v_p AND estado = 'PROGRAMADA' AND id_clero IS NULL AND fecha BETWEEN v_desde AND v_hasta
                ORDER BY fecha, hora FOR UPDATE LOOP
        v_total := v_total + 1;
        v_clero := misas.f_celebrante_equitativo(v_p, m.fecha, m.hora, m.duracion_min, m.id_misa);
        CONTINUE WHEN v_clero IS NULL;
        UPDATE misas.misas SET id_clero = v_clero, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_misa = m.id_misa;
        v_hechas := v_hechas + 1;
      END LOOP;
      datoadicional := v_hechas; correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN v_total = 0 THEN 'No hay misas sin celebrante en esas fechas'
                           WHEN v_hechas = v_total THEN format('Se asignó celebrante a %s %s', v_hechas, CASE WHEN v_hechas = 1 THEN 'misa' ELSE 'misas' END)
                           ELSE format('Se asignó celebrante a %s de %s misas; las demás no tienen un sacerdote libre a esa hora', v_hechas, v_total) END;
    END $procedure$;

    -- Ausencias del clero.
    CREATE FUNCTION parroquia.f_ausencias_clero(p_clero integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('puede', workflow.f_tiene_rol('MISAS_GESTION'), 'hoy', current_date, 'hasta_max', current_date + 365,
        'ausencias', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id_ausencia, 'desde', a.desde, 'hasta', a.hasta, 'motivo', a.motivo, 'estado', a.estado,
                                                                   'pasada', a.hasta < current_date) ORDER BY a.estado, a.desde DESC), '[]'::jsonb)
                        FROM parroquia.clero_ausencias a WHERE a.id_clero = p_clero AND a.id_parroquia = workflow.f_ctx_parroquia()
                         AND (a.estado = 'ACTIVA' OR a.fecha_modificado > now() - interval '90 days')))
       WHERE EXISTS (SELECT 1 FROM parroquia.clero c WHERE c.id_clero = p_clero AND c.id_parroquia = workflow.f_ctx_parroquia())
    $$;

    CREATE PROCEDURE parroquia.p_gestion_ausencia(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_p integer := workflow.f_ctx_parroquia();
      v_clero integer := NULLIF(j ->> 'id_clero', '')::integer;
      v_desde date;
      v_hasta date;
      v_misas integer;
      v_sac integer;
    BEGIN
      IF v_p IS NULL OR NOT workflow.f_tiene_rol('MISAS_GESTION') THEN ${DENEGADO} END IF;
      IF j ->> 'transaccion' = 'ANULAR_AUSENCIA' THEN
        UPDATE parroquia.clero_ausencias SET estado = 'ANULADA', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_ausencia = NULLIF(j ->> 'id', '')::integer AND id_parroquia = v_p AND estado = 'ACTIVA' RETURNING id_ausencia INTO datoadicional;
        IF datoadicional IS NULL THEN ${DENEGADO} END IF;
        correcto := true; codigoresultado := 200; notificacion := 'Ausencia anulada: el celebrante vuelve a estar disponible esos días'; RETURN;
      END IF;
      IF j ->> 'transaccion' <> 'CREAR_AUSENCIA' THEN ${DENEGADO} END IF;
      IF NOT EXISTS (SELECT 1 FROM parroquia.clero WHERE id_clero = v_clero AND id_parroquia = v_p) THEN ${DENEGADO} END IF;
      IF NOT ${FECHA('desde')} OR NOT ${FECHA('hasta')} THEN notificacion := 'Indique desde y hasta qué fecha'; RETURN; END IF;
      v_desde := (j ->> 'desde')::date;
      v_hasta := (j ->> 'hasta')::date;
      IF v_desde < current_date OR v_desde > current_date + 365 THEN notificacion := 'La ausencia empieza de hoy a un año adelante'; RETURN; END IF;
      IF v_hasta < v_desde OR v_hasta > v_desde + 90 THEN notificacion := 'La ausencia termina el mismo día o hasta 90 días después'; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 3 AND 200 THEN notificacion := 'Indique el motivo (de 3 a 200 caracteres)'; RETURN; END IF;
      IF EXISTS (SELECT 1 FROM parroquia.clero_ausencias WHERE id_clero = v_clero AND estado = 'ACTIVA' AND desde <= v_hasta AND hasta >= v_desde) THEN
        notificacion := 'Ya tiene una ausencia que se cruza con esas fechas'; RETURN;
      END IF;
      INSERT INTO parroquia.clero_ausencias (id_parroquia, id_clero, desde, hasta, motivo, id_creado_por)
      VALUES (v_p, v_clero, v_desde, v_hasta, btrim(j ->> 'motivo'), workflow.f_ctx_usuario()) RETURNING id_ausencia INTO datoadicional;
      -- Sus misas programadas de esos días quedan sin celebrante para reasignar.
      UPDATE misas.misas SET id_clero = NULL, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_parroquia = v_p AND id_clero = v_clero AND estado = 'PROGRAMADA' AND fecha BETWEEN v_desde AND v_hasta;
      GET DIAGNOSTICS v_misas = ROW_COUNT;
      SELECT count(*) INTO v_sac FROM sacramentos.sacramentos WHERE id_parroquia = v_p AND id_clero = v_clero AND estado = 'PROGRAMADO' AND fecha_programada BETWEEN v_desde AND v_hasta;
      correcto := true; codigoresultado := 200;
      notificacion := 'Ausencia registrada' || CASE WHEN v_misas > 0 THEN format('. %s %s sin celebrante: use Asignar celebrantes en Misas', v_misas, CASE WHEN v_misas = 1 THEN 'misa quedó' ELSE 'misas quedaron' END) ELSE '' END
                      || CASE WHEN v_sac > 0 THEN format('. Revise %s %s a su cargo esos días', v_sac, CASE WHEN v_sac = 1 THEN 'sacramento programado' ELSE 'sacramentos programados' END) ELSE '' END;
    END $procedure$;
  `);

  // Un celebrante ausente choca con todo lo de esos días.
  pgm.sql(parche(F.choque, [[`IF p_clero IS NOT NULL THEN`, `IF p_clero IS NOT NULL THEN
        SELECT a.desde, a.hasta, a.motivo INTO r FROM parroquia.clero_ausencias a
         WHERE a.id_clero = p_clero AND a.estado = 'ACTIVA' AND p_fecha BETWEEN a.desde AND a.hasta LIMIT 1;
        IF FOUND THEN RETURN format('El celebrante está ausente del %s al %s (%s)', to_char(r.desde, 'DD/MM/YYYY'), to_char(r.hasta, 'DD/MM/YYYY'), r.motivo); END IF;`]]));
  // Al generar, si el horario no tiene celebrante libre, se asigna por equidad.
  pgm.sql(parche(F.generar, [[`v_clero := CASE WHEN misas.f_choque(h.id_parroquia, h.id_clero, NULL, d, h.hora, h.duracion_min, NULL) IS NULL THEN h.id_clero END;`,
    `v_clero := CASE WHEN misas.f_choque(h.id_parroquia, h.id_clero, NULL, d, h.hora, h.duracion_min, NULL) IS NULL THEN h.id_clero END;
        IF v_clero IS NULL AND misas.f_asignacion_automatica(h.id_parroquia) THEN
          v_clero := misas.f_celebrante_equitativo(h.id_parroquia, d, h.hora, h.duracion_min);
        END IF;`]]));
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    DO $restaura$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $restaura$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP PROCEDURE parroquia.p_gestion_ausencia(text, boolean, text, integer, integer), misas.p_asignar_celebrantes(text, boolean, text, integer, integer);
    DROP FUNCTION parroquia.f_ausencias_clero(integer), misas.f_celebrante_equitativo(integer, date, time, integer, integer), misas.f_asignacion_automatica(integer);
    DELETE FROM workflow.wf_auditoria_tablas WHERE esquema = 'parroquia' AND tabla = 'clero_ausencias';
    DROP TABLE parroquia.clero_ausencias;
    DELETE FROM parroquia.parroquia_parametros WHERE clave = 'MISA_ASIGNACION_AUTOMATICA';
    DELETE FROM parametricas.par_configuracion WHERE clave = 'MISA_ASIGNACION_AUTOMATICA';
  `);
};
