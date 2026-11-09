// Cobro de los servicios extra de la suscripción (por ahora, la transcripción de libros).
//
// Al concluir un servicio extra queda un cargo por pagar. La parroquia lo puede pagar desde ese momento hasta el cobro de
// la siguiente mensualidad; si no lo pagó antes, ese monto se suma solo al pago de esa mensualidad. También puede pedir
// pagarlo en cuotas (3 por defecto), que la empresa aprueba o rechaza; cada cuota se suma a una mensualidad siguiente.
// Si una cuota sigue impaga 15 días después de su plazo, se suspende el acceso a lo que dio el servicio: en la
// transcripción, a los libros transcritos (no se buscan, no se ven, no se exportan ni se certifican). Al pagar, vuelve.
// Los días, las cuotas por defecto y el máximo de cuotas se configuran.

export const shorthands = undefined;

const MIG = '1835800000000';
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, workflow, parametricas`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
      INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const AUD = `id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz`;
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

const BLOQUEO = 'NOT empresa.f_libro_bloqueado';
const PARCHES = [
  ['empresa.p_gestion_pago(text,boolean,text,integer,integer)', [
    [`        v_cot := empresa.f_cotizar_pago(s.id_suscripcion, j ->> 'modalidad', CASE WHEN COALESCE(j ->> 'meses', '') ~ '^[0-9]{1,2}$' THEN (j ->> 'meses')::integer END);`,
      `        -- Un servicio extra se paga solo; a una mensualidad se le suman los extras que ya tocan.
        v_cot := CASE WHEN j ->> 'modalidad' = 'EXTRA' THEN empresa.f_cotizar_extra(s.id_suscripcion, NULLIF(j ->> 'id_cargo_extra', '')::integer)
                      ELSE empresa.f_sumar_extras(s.id_suscripcion, empresa.f_cotizar_pago(s.id_suscripcion, j ->> 'modalidad', CASE WHEN COALESCE(j ->> 'meses', '') ~ '^[0-9]{1,2}$' THEN (j ->> 'meses')::integer END)) END;`],
    [`        INSERT INTO empresa.pagos (id_suscripcion, modalidad, meses, monto, id_plan_cuotas, cuota_nro, id_cuenta_cobro, referencia, comprobante_archivo, comprobante_tipo, estado, transaccion, id_creado_por)
        VALUES (s.id_suscripcion, j ->> 'modalidad', (v_cot ->> 'meses')::integer, (v_cot ->> 'monto')::numeric, v_plan, (v_cot ->> 'cuota_nro')::integer, v_cuenta,`,
      `        INSERT INTO empresa.pagos (id_suscripcion, modalidad, meses, monto, monto_extras, id_plan_cuotas, cuota_nro, id_cuenta_cobro, referencia, comprobante_archivo, comprobante_tipo, estado, transaccion, id_creado_por)
        VALUES (s.id_suscripcion, j ->> 'modalidad', (v_cot ->> 'meses')::integer, (v_cot ->> 'monto')::numeric, COALESCE((v_cot ->> 'extras')::numeric, 0), v_plan, (v_cot ->> 'cuota_nro')::integer, v_cuenta,`],
    [`        RETURNING id_pago INTO datoadicional;
        correcto := true; codigoresultado := 200;`, `        RETURNING id_pago INTO datoadicional;
        UPDATE empresa.cargos_extra_cuotas SET id_pago = datoadicional
         WHERE id_cuota IN (SELECT x::integer FROM jsonb_array_elements_text(COALESCE(v_cot -> 'cuotas_extra', '[]'::jsonb)) x);
        correcto := true; codigoresultado := 200;`],
    [`          notificacion := format('Pago registrado: la suscripción queda vigente hasta el %s', to_char(v_hasta, 'DD/MM/YYYY'));`,
      `          notificacion := CASE WHEN j ->> 'modalidad' = 'EXTRA' THEN 'Pago del servicio extra registrado'
                               ELSE format('Pago registrado: la suscripción queda vigente hasta el %s', to_char(v_hasta, 'DD/MM/YYYY')) END;`],
    [`        notificacion := format('Pago confirmado: la suscripción queda vigente hasta el %s', to_char(v_hasta, 'DD/MM/YYYY')); RETURN;`,
      `        notificacion := CASE WHEN p.modalidad = 'EXTRA' THEN 'Pago del servicio extra confirmado'
                             ELSE format('Pago confirmado: la suscripción queda vigente hasta el %s', to_char(v_hasta, 'DD/MM/YYYY')) END; RETURN;`],
  ]],
  ['empresa.f_aplicar_pago(integer)', [
    [`      SELECT * INTO p FROM empresa.pagos WHERE id_pago = p_pago FOR UPDATE;`, `      SELECT * INTO p FROM empresa.pagos WHERE id_pago = p_pago FOR UPDATE;
      -- Un servicio extra no cambia el período pagado de la suscripción.
      IF p.modalidad = 'EXTRA' THEN
        UPDATE empresa.pagos SET estado = 'CONFIRMADO', id_atendido_por = workflow.f_ctx_usuario(), fecha_atencion = now() WHERE id_pago = p_pago;
        PERFORM empresa.f_pagar_cuotas_extra(p_pago);
        RETURN (empresa.f_situacion(p.id_suscripcion) ->> 'vence')::date;
      END IF;`],
    [`      IF p.cuota_nro = 3 THEN`, `      PERFORM empresa.f_pagar_cuotas_extra(p_pago);
      IF p.cuota_nro = 3 THEN`],
  ]],
  ['empresa.f_pagos_json(integer)', [[`'cuota_nro', p.cuota_nro, 'monto', p.monto,`, `'cuota_nro', p.cuota_nro, 'monto', p.monto, 'extras', p.monto_extras,`]]],
  ['empresa.f_cobro(integer)', [[`        'pagos', empresa.f_pagos_json(v_id),`, `        'pagos', empresa.f_pagos_json(v_id),
        'extras', empresa.f_extras_json(v_id),
        'extras_a_sumar', (empresa.f_sumar_extras(v_id, '{"monto": 0}'::jsonb) ->> 'extras')::numeric, 'extras_cuotas', empresa.f_config_entero('SERVICIO_EXTRA_CUOTAS', 3),`]]],
  // Libros de un servicio impago: no se buscan, no se ven, no se exportan ni se certifican.
  ['sacramentos.f_buscar(text,integer,date,date,character varying,integer,integer)', [[`       WHERE s.id_parroquia = workflow.f_ctx_parroquia()`,
    `       WHERE s.id_parroquia = workflow.f_ctx_parroquia() AND ${BLOQUEO}(s.id_libro)`]]],
  ['sacramentos.f_detalle(integer)', [[`       WHERE s.id_sacramento = p_id AND s.id_parroquia = workflow.f_ctx_parroquia()`,
    `       WHERE s.id_sacramento = p_id AND s.id_parroquia = workflow.f_ctx_parroquia() AND ${BLOQUEO}(s.id_libro)`]]],
  ['sacramentos.f_exportar(integer,integer)', [[`WHERE x.id_parroquia = workflow.f_ctx_parroquia() AND x.tipo = p_tipo AND x.estado = 'REGISTRADO'`,
    `WHERE x.id_parroquia = workflow.f_ctx_parroquia() AND x.tipo = p_tipo AND x.estado = 'REGISTRADO' AND ${BLOQUEO}(x.id_libro)`]]],
  ['sacramentos.f_datos_certificado(integer)', [[`WHERE id_sacramento = p_id_sacramento AND id_parroquia = workflow.f_ctx_parroquia();`,
    `WHERE id_sacramento = p_id_sacramento AND id_parroquia = workflow.f_ctx_parroquia() AND ${BLOQUEO}(id_libro);`]]],
];

const TABLA = 'CARGOS_EXTRA';
const ESTADOS = [['PENDIENTE', 'Por pagar', 'alerta'], ['CUOTAS_PEDIDAS', 'Cuotas por aprobar', 'info'], ['EN_CUOTAS', 'En cuotas', 'info'], ['PAGADO', 'Pagado', 'exito'], ['ANULADO', 'Anulado', 'neutro']];
const TRS = [
  ['PEDIR_CUOTAS', 'Pedir cuotas', 'calendar_month', [['PENDIENTE', 'CUOTAS_PEDIDAS']], 'SUSCRIPCION_TITULAR'],
  ['APROBAR_CUOTAS', 'Aprobar cuotas', 'task_alt', [['CUOTAS_PEDIDAS', 'EN_CUOTAS']], 'EMPRESA_ADMIN'],
  ['RECHAZAR_CUOTAS', 'Rechazar cuotas', 'block', [['CUOTAS_PEDIDAS', 'PENDIENTE']], 'EMPRESA_ADMIN'],
  ['ANULAR_CARGO_EXTRA', 'Anular', 'cancel', [['PENDIENTE', 'ANULADO'], ['CUOTAS_PEDIDAS', 'ANULADO'], ['EN_CUOTAS', 'ANULADO']], 'EMPRESA_ADMIN'],
];

export const up = (pgm) => {
  pgm.sql(String.raw`
    CREATE TABLE IF NOT EXISTS empresa.respaldo_definiciones (migracion varchar(20) NOT NULL, firma text NOT NULL, definicion text NOT NULL, PRIMARY KEY (migracion, firma));
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${PARCHES.map(([f]) => q(f)).join(', ')}]) f;

    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ('SERVICIO_EXTRA_DIAS_SUSPENSION', '15', 'Días después del plazo de un servicio extra impago para suspender el acceso a lo que dio', true, 'ENTERO', 'SISTEMA'),
      ('SERVICIO_EXTRA_CUOTAS', '3', 'Cuotas que se proponen para pagar un servicio extra', true, 'ENTERO', 'SISTEMA'),
      ('SERVICIO_EXTRA_CUOTAS_MAX', '12', 'Máximo de cuotas para pagar un servicio extra', true, 'ENTERO', 'SISTEMA');

    CREATE TABLE empresa.cargos_extra (
      id_cargo_extra integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_suscripcion integer NOT NULL REFERENCES empresa.suscripciones (id_suscripcion),
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      origen varchar(30) NOT NULL CHECK (origen IN ('TRANSCRIPCION')),
      id_origen integer NOT NULL,
      concepto varchar(300) NOT NULL,
      monto numeric(12, 2) NOT NULL CHECK (monto > 0),
      vence date NOT NULL,
      cuotas_pedidas integer CHECK (cuotas_pedidas BETWEEN 2 AND 60),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      UNIQUE (origen, id_origen)
    );
    CREATE INDEX ix_cargos_extra_suscripcion ON empresa.cargos_extra (id_suscripcion);
    CREATE TABLE empresa.cargos_extra_cuotas (
      id_cuota integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_cargo_extra integer NOT NULL REFERENCES empresa.cargos_extra (id_cargo_extra),
      nro integer NOT NULL CHECK (nro >= 1),
      monto numeric(12, 2) NOT NULL CHECK (monto > 0),
      vence date NOT NULL,
      id_pago integer REFERENCES empresa.pagos (id_pago),
      estado varchar(20) NOT NULL CHECK (estado IN ('PENDIENTE', 'PAGADA', 'ANULADA'))
    );
    CREATE INDEX ix_cuotas_extra_cargo ON empresa.cargos_extra_cuotas (id_cargo_extra, nro);
    REVOKE ALL ON empresa.cargos_extra, empresa.cargos_extra_cuotas FROM pc_app;

    ALTER TABLE empresa.pagos DROP CONSTRAINT pagos_modalidad_check, DROP CONSTRAINT pagos_meses_check,
      ADD CONSTRAINT pagos_modalidad_check CHECK (modalidad IN ('MESES', 'ANUAL', 'CUOTA', 'EXTRA')),
      ADD CONSTRAINT pagos_meses_check CHECK (meses BETWEEN 0 AND 12 AND (meses = 0) = (modalidad = 'EXTRA')),
      ADD COLUMN monto_extras numeric(10, 2) NOT NULL DEFAULT 0 CHECK (monto_extras >= 0);

    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES (${q(TABLA)}, 'EMPRESA', 'empresa', 'cargos_extra', 'Cargos de los servicios extra de la suscripción');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ${ESTADOS.map(([e, d, t], i) => `(${q(TABLA)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i})`).join(', ')};
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ${TRS.map(([t, d, i], k) => `(${q(TABLA)}, ${q(t)}, ${q(d)}, ${q(i)}, ${k + 1})`).join(', ')};
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ${TRS.flatMap(([t, , , pasos]) => pasos.map(([a, b]) => `(${q(TABLA)}, ${q(a)}, ${q(t)}, ${q(b)})`)).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ${TRS.map(([t, , , , r]) => `(${q(r)}, ${q(TABLA)}, ${q(t)})`).join(', ')};

    -- Día del cobro de la siguiente mensualidad: el primer día sin pagar, siempre después de hoy.
    CREATE FUNCTION empresa.f_proximo_cobro(p_susc integer) RETURNS date
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE v date := ((empresa.f_situacion(p_susc) ->> 'vence')::date + 1);
    BEGIN
      IF v IS NULL THEN RETURN (current_date + interval '1 month')::date; END IF;
      WHILE v <= current_date LOOP v := (v + interval '1 month')::date; END LOOP;
      RETURN v;
    END $$;

    -- Reparte lo que falta pagar de un cargo en cuotas, una por mensualidad desde la siguiente.
    CREATE FUNCTION empresa.f_armar_cuotas_extra(p_cargo integer, p_cuotas integer) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      k empresa.cargos_extra%ROWTYPE;
      v_resta numeric;
      v_base numeric;
      v_desde date;
      v_nro integer;
    BEGIN
      SELECT * INTO k FROM empresa.cargos_extra WHERE id_cargo_extra = p_cargo;
      DELETE FROM empresa.cargos_extra_cuotas WHERE id_cargo_extra = p_cargo AND estado = 'PENDIENTE';
      v_resta := k.monto - COALESCE((SELECT sum(monto) FROM empresa.cargos_extra_cuotas WHERE id_cargo_extra = p_cargo AND estado = 'PAGADA'), 0);
      IF v_resta <= 0 THEN RETURN; END IF;
      SELECT COALESCE(max(nro), 0) INTO v_nro FROM empresa.cargos_extra_cuotas WHERE id_cargo_extra = p_cargo;
      v_base := floor(v_resta / p_cuotas * 100) / 100;
      v_desde := GREATEST(k.vence, empresa.f_proximo_cobro(k.id_suscripcion));
      INSERT INTO empresa.cargos_extra_cuotas (id_cargo_extra, nro, monto, vence, estado)
      SELECT p_cargo, v_nro + i, CASE WHEN i = p_cuotas THEN v_resta - v_base * (p_cuotas - 1) ELSE v_base END, (v_desde + make_interval(months => i - 1))::date, 'PENDIENTE'
        FROM generate_series(1, p_cuotas) i;
    END $$;

    -- Al concluir un trabajo de transcripción con monto, queda su cargo para pagar hasta la siguiente mensualidad.
    CREATE FUNCTION empresa.f_tg_cargo_transcripcion() RETURNS trigger
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_susc integer := (SELECT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = NEW.id_parroquia);
      v_id integer;
    BEGIN
      IF NEW.estado = 'CONCLUIDA' AND OLD.estado IS DISTINCT FROM 'CONCLUIDA' AND COALESCE(NEW.monto_final, 0) > 0 AND v_susc IS NOT NULL THEN
        INSERT INTO empresa.cargos_extra (id_suscripcion, id_parroquia, origen, id_origen, concepto, monto, vence, estado, transaccion, id_creado_por)
        VALUES (v_susc, NEW.id_parroquia, 'TRANSCRIPCION', NEW.id_trabajo,
                left(format('Transcripción de %s registros (%s)', NEW.registros_transcritos,
                            (SELECT string_agg('libro ' || l.numero, ', ' ORDER BY l.numero) FROM empresa.transcripcion_libros tl JOIN sacramentos.libros l ON l.id_libro = tl.id_libro
                              WHERE tl.id_trabajo = NEW.id_trabajo)), 300),
                NEW.monto_final, empresa.f_proximo_cobro(v_susc), 'PENDIENTE', 'CREAR_CARGO_EXTRA', workflow.f_ctx_usuario())
        ON CONFLICT (origen, id_origen) DO NOTHING
        RETURNING id_cargo_extra INTO v_id;
        IF v_id IS NOT NULL THEN
          INSERT INTO empresa.cargos_extra_cuotas (id_cargo_extra, nro, monto, vence, estado)
          SELECT v_id, 1, NEW.monto_final, vence, 'PENDIENTE' FROM empresa.cargos_extra WHERE id_cargo_extra = v_id;
        END IF;
      END IF;
      RETURN NULL;
    END $$;
    CREATE TRIGGER tg_cargo_transcripcion AFTER UPDATE OF estado ON empresa.transcripciones FOR EACH ROW EXECUTE FUNCTION empresa.f_tg_cargo_transcripcion();

    -- Cuotas de extras que ya tocan en el período que empieza en p_hasta (o antes), sin un pago por confirmar.
    CREATE FUNCTION empresa.f_cuotas_extra_por_pagar(p_susc integer, p_hasta date) RETURNS SETOF empresa.cargos_extra_cuotas
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT q.* FROM empresa.cargos_extra_cuotas q JOIN empresa.cargos_extra k ON k.id_cargo_extra = q.id_cargo_extra
       WHERE k.id_suscripcion = p_susc AND k.estado NOT IN ('PAGADO', 'ANULADO') AND q.estado = 'PENDIENTE' AND q.vence <= p_hasta
         AND NOT EXISTS (SELECT 1 FROM empresa.pagos p WHERE p.id_pago = q.id_pago AND p.estado = 'ENVIADO')
    $$;

    -- A una mensualidad se le suman las cuotas de extras que vencen hasta el inicio del período que paga.
    CREATE FUNCTION empresa.f_sumar_extras(p_susc integer, p_cot jsonb) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN p_cot ? 'error' THEN p_cot ELSE
        p_cot || jsonb_build_object('extras', COALESCE(sum(q.monto), 0), 'monto', (p_cot ->> 'monto')::numeric + COALESCE(sum(q.monto), 0),
                                    'cuotas_extra', COALESCE(jsonb_agg(q.id_cuota), '[]'::jsonb)) END
        FROM empresa.f_cuotas_extra_por_pagar(p_susc, empresa.f_desde_pago(p_susc)) q
    $$;

    -- Pago aparte de un cargo: la cuota que sigue (o todo, si no está en cuotas).
    CREATE FUNCTION empresa.f_cotizar_extra(p_susc integer, p_cargo integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      k empresa.cargos_extra%ROWTYPE;
      v jsonb;
    BEGIN
      SELECT * INTO k FROM empresa.cargos_extra WHERE id_cargo_extra = p_cargo AND id_suscripcion = p_susc;
      IF k.id_cargo_extra IS NULL OR k.estado IN ('PAGADO', 'ANULADO') THEN RETURN jsonb_build_object('error', 'Elija un servicio extra por pagar'); END IF;
      SELECT jsonb_build_object('monto', q.monto, 'extras', q.monto, 'meses', 0, 'cuotas_extra', jsonb_build_array(q.id_cuota)) INTO v
        FROM empresa.cargos_extra_cuotas q WHERE q.id_cargo_extra = p_cargo AND q.estado = 'PENDIENTE' ORDER BY q.nro LIMIT 1;
      RETURN COALESCE(v, jsonb_build_object('error', 'Ese servicio extra no tiene cuotas por pagar'));
    END $$;

    -- Al confirmar un pago, sus cuotas de extras quedan pagadas, y el cargo también cuando no le queda ninguna.
    CREATE FUNCTION empresa.f_pagar_cuotas_extra(p_pago integer) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      UPDATE empresa.cargos_extra_cuotas SET estado = 'PAGADA' WHERE id_pago = p_pago AND estado = 'PENDIENTE';
      UPDATE empresa.cargos_extra k SET estado = 'PAGADO', transaccion = 'PAGAR_CARGO_EXTRA', fecha_modificado = now()
       WHERE k.estado NOT IN ('PAGADO', 'ANULADO')
         AND EXISTS (SELECT 1 FROM empresa.cargos_extra_cuotas q WHERE q.id_cargo_extra = k.id_cargo_extra AND q.id_pago = p_pago)
         AND NOT EXISTS (SELECT 1 FROM empresa.cargos_extra_cuotas q WHERE q.id_cargo_extra = k.id_cargo_extra AND q.estado = 'PENDIENTE');
    END $$;

    -- Un cargo está en mora cuando una de sus cuotas sigue impaga pasados los días de gracia desde su plazo.
    CREATE FUNCTION empresa.f_cargo_en_mora(p_cargo integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT EXISTS (SELECT 1 FROM empresa.cargos_extra k JOIN empresa.cargos_extra_cuotas q ON q.id_cargo_extra = k.id_cargo_extra
                      WHERE k.id_cargo_extra = p_cargo AND k.estado NOT IN ('PAGADO', 'ANULADO') AND q.estado = 'PENDIENTE'
                        AND q.vence + empresa.f_config_entero('SERVICIO_EXTRA_DIAS_SUSPENSION', 15) < current_date)
    $$;

    CREATE FUNCTION empresa.f_libro_bloqueado(p_libro integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT p_libro IS NOT NULL AND EXISTS (
        SELECT 1 FROM empresa.transcripcion_libros tl JOIN empresa.cargos_extra k ON k.origen = 'TRANSCRIPCION' AND k.id_origen = tl.id_trabajo
         WHERE tl.id_libro = p_libro AND empresa.f_cargo_en_mora(k.id_cargo_extra))
    $$;

    CREATE FUNCTION empresa.f_extras_json(p_susc integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', k.id_cargo_extra, 'concepto', k.concepto, 'parroquia', pa.nombre, 'monto', k.monto, 'vence', k.vence, 'fecha', k.fecha_creado,
               'pagado', (SELECT COALESCE(sum(q.monto), 0) FROM empresa.cargos_extra_cuotas q WHERE q.id_cargo_extra = k.id_cargo_extra AND q.estado = 'PAGADA'),
               'cuotas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('nro', q.nro, 'monto', q.monto, 'vence', q.vence, 'estado', q.estado,
                                    'por_confirmar', EXISTS (SELECT 1 FROM empresa.pagos p WHERE p.id_pago = q.id_pago AND p.estado = 'ENVIADO')) ORDER BY q.nro), '[]'::jsonb)
                            FROM empresa.cargos_extra_cuotas q WHERE q.id_cargo_extra = k.id_cargo_extra AND q.estado <> 'ANULADA'),
               'cuotas_pedidas', k.cuotas_pedidas, 'motivo', k.motivo,
               'en_mora', empresa.f_cargo_en_mora(k.id_cargo_extra),
               'suspende_el', (SELECT min(q.vence) + empresa.f_config_entero('SERVICIO_EXTRA_DIAS_SUSPENSION', 15) + 1 FROM empresa.cargos_extra_cuotas q
                                WHERE q.id_cargo_extra = k.id_cargo_extra AND q.estado = 'PENDIENTE' AND k.estado NOT IN ('PAGADO', 'ANULADO')),
               'estado', k.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
               'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles(${q(TABLA)}, k.estado) a))
             ORDER BY k.estado IN ('PAGADO', 'ANULADO'), k.fecha_creado DESC), '[]'::jsonb)
        FROM empresa.cargos_extra k JOIN parroquia.parroquias pa ON pa.id_parroquia = k.id_parroquia
        JOIN workflow.wf_estados e ON e.tabla = ${q(TABLA)} AND e.estado = k.estado
       WHERE k.id_suscripcion = p_susc
    $$;

    CREATE PROCEDURE empresa.p_gestion_cargo_extra(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      k empresa.cargos_extra%ROWTYPE;
      v_sig varchar;
      v_max integer := empresa.f_config_entero('SERVICIO_EXTRA_CUOTAS_MAX', 12);
      v_n integer;
    BEGIN
      SELECT * INTO k FROM empresa.cargos_extra WHERE id_cargo_extra = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(k.estado, v_tr, ${q(TABLA)});
      IF k.id_cargo_extra IS NULL OR v_sig IS NULL THEN ${DENEGADO} END IF;
      -- La parroquia sólo maneja los cargos de su suscripción.
      IF NOT workflow.f_ctx_es_empresa() AND k.id_suscripcion IS DISTINCT FROM empresa.f_suscripcion_de(workflow.f_ctx_parroquia()) THEN ${DENEGADO} END IF;
      IF EXISTS (SELECT 1 FROM empresa.cargos_extra_cuotas q JOIN empresa.pagos p ON p.id_pago = q.id_pago WHERE q.id_cargo_extra = k.id_cargo_extra AND q.estado = 'PENDIENTE' AND p.estado = 'ENVIADO') THEN
        notificacion := 'Hay un pago de este servicio por confirmar: espere a que se revise'; RETURN;
      END IF;

      IF v_tr IN ('PEDIR_CUOTAS', 'APROBAR_CUOTAS') THEN
        v_n := CASE WHEN COALESCE(j ->> 'cuotas', '') ~ '^[0-9]{1,2}$' THEN (j ->> 'cuotas')::integer
                    WHEN v_tr = 'APROBAR_CUOTAS' THEN k.cuotas_pedidas ELSE empresa.f_config_entero('SERVICIO_EXTRA_CUOTAS', 3) END;
        IF v_n IS NULL OR v_n NOT BETWEEN 2 AND v_max THEN notificacion := format('Las cuotas van de 2 a %s', v_max); RETURN; END IF;
      ELSIF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN
        notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN;
      END IF;

      IF v_tr = 'APROBAR_CUOTAS' THEN PERFORM empresa.f_armar_cuotas_extra(k.id_cargo_extra, v_n); END IF;
      IF v_tr = 'ANULAR_CARGO_EXTRA' THEN UPDATE empresa.cargos_extra_cuotas SET estado = 'ANULADA' WHERE id_cargo_extra = k.id_cargo_extra AND estado = 'PENDIENTE'; END IF;
      UPDATE empresa.cargos_extra SET estado = v_sig, transaccion = v_tr,
             cuotas_pedidas = CASE WHEN v_tr IN ('PEDIR_CUOTAS', 'APROBAR_CUOTAS') THEN v_n ELSE cuotas_pedidas END,
             motivo = CASE WHEN v_tr IN ('RECHAZAR_CUOTAS', 'ANULAR_CARGO_EXTRA') THEN btrim(j ->> 'motivo') ELSE motivo END,
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_cargo_extra = k.id_cargo_extra;
      datoadicional := k.id_cargo_extra; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'PEDIR_CUOTAS' THEN format('Pidió pagarlo en %s cuotas. La empresa le avisará si lo aprueba', v_n)
                                WHEN 'APROBAR_CUOTAS' THEN format('Cuotas aprobadas: %s, una con cada mensualidad', v_n)
                                WHEN 'RECHAZAR_CUOTAS' THEN 'Cuotas rechazadas' ELSE 'Cargo anulado' END;
    END $procedure$;

    -- Lo que la empresa ve de todos los cargos extra.
    CREATE FUNCTION empresa.f_listar_extras() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN') THEN
        (SELECT COALESCE(jsonb_agg(x ORDER BY (x ->> 'orden')::int, x ->> 'fecha' DESC), '[]'::jsonb) FROM (
           SELECT e || jsonb_build_object('id_suscripcion', s.id_suscripcion, 'titular', u.nombres || ' ' || u.apellidos,
                                          'orden', CASE e ->> 'estado' WHEN 'CUOTAS_PEDIDAS' THEN 0 WHEN 'PENDIENTE' THEN 1 WHEN 'EN_CUOTAS' THEN 2 ELSE 3 END) x
             FROM empresa.suscripciones s JOIN workflow.wf_usuario u ON u.id_usuario = s.id_titular, jsonb_array_elements(empresa.f_extras_json(s.id_suscripcion)) e
            WHERE EXISTS (SELECT 1 FROM empresa.cargos_extra k WHERE k.id_suscripcion = s.id_suscripcion)) z) END
    $$;
  `);

  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    DO $restaurar$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT firma, definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP
        EXECUTE r.definicion;
      END LOOP;
    END $restaurar$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP TRIGGER tg_cargo_transcripcion ON empresa.transcripciones;
    DROP PROCEDURE empresa.p_gestion_cargo_extra(text, boolean, text, integer, integer);
    DROP FUNCTION empresa.f_listar_extras(), empresa.f_extras_json(integer), empresa.f_libro_bloqueado(integer), empresa.f_cargo_en_mora(integer), empresa.f_pagar_cuotas_extra(integer),
      empresa.f_cotizar_extra(integer, integer), empresa.f_sumar_extras(integer, jsonb), empresa.f_cuotas_extra_por_pagar(integer, date), empresa.f_tg_cargo_transcripcion(),
      empresa.f_armar_cuotas_extra(integer, integer), empresa.f_proximo_cobro(integer);
    DELETE FROM empresa.facturas WHERE id_pago IN (SELECT id_pago FROM empresa.pagos WHERE modalidad = 'EXTRA');
    UPDATE empresa.cargos_extra_cuotas SET id_pago = NULL;
    DELETE FROM empresa.pagos WHERE modalidad = 'EXTRA';
    DROP TABLE empresa.cargos_extra_cuotas, empresa.cargos_extra;
    ALTER TABLE empresa.pagos DROP COLUMN monto_extras, DROP CONSTRAINT pagos_modalidad_check, DROP CONSTRAINT pagos_meses_check,
      ADD CONSTRAINT pagos_modalidad_check CHECK (modalidad IN ('MESES', 'ANUAL', 'CUOTA')),
      ADD CONSTRAINT pagos_meses_check CHECK (meses BETWEEN 1 AND 12);
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla = ${q(TABLA)};
    DELETE FROM workflow.wf_transiciones WHERE tabla = ${q(TABLA)};
    DELETE FROM workflow.wf_transacciones WHERE tabla = ${q(TABLA)};
    DELETE FROM workflow.wf_estados WHERE tabla = ${q(TABLA)};
    DELETE FROM workflow.wf_tablas WHERE tabla = ${q(TABLA)};
    DELETE FROM parametricas.par_configuracion WHERE clave IN ('SERVICIO_EXTRA_DIAS_SUSPENSION', 'SERVICIO_EXTRA_CUOTAS', 'SERVICIO_EXTRA_CUOTAS_MAX');
  `);
};
