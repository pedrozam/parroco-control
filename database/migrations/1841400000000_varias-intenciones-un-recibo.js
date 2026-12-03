// Varias intenciones en un solo pedido y un solo recibo (2026-12-03). El feligrés puede anotar, por ejemplo, una intención
// de cumpleaños por dos personas y otra de difuntos por tres: cada tipo sigue siendo una intención (con su ofrenda y su
// tope), pero las del mismo pedido quedan en un lote y se cobran juntas con un único recibo. Cada intención conserva su
// propio cobro (para aranceles, ajustes y contabilidad), y todos esos cobros comparten el recibo.
export const shorthands = undefined;

const MIG = '1841400000000';
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '', INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1`;
const RUTA = `SET search_path = pg_catalog, cobros, misas, sacramentos, comun, parroquia, workflow, parametricas, extensiones`;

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
  detalle: 'misas.f_detalle(integer)',
  cobro: 'cobros.p_gestion_cobro(text,boolean,text,integer,integer)',
  comprobante: 'cobros.f_comprobante(integer)',
};

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${Object.values(F).map(q).join(', ')}]) f;

    ALTER TABLE misas.intenciones ADD COLUMN id_lote integer;
    CREATE INDEX ix_intenciones_lote ON misas.intenciones (id_lote) WHERE id_lote IS NOT NULL;
    CREATE SEQUENCE misas.intenciones_lote_seq;

    -- Registra todas las intenciones del pedido o ninguna: cada una pasa por las mismas reglas que una sola.
    CREATE PROCEDURE misas.p_registrar_intenciones(${SALIDA})
    LANGUAGE plpgsql SECURITY DEFINER ${RUTA} AS $$
    DECLARE
      j jsonb := p_json::jsonb;
      v_total integer := CASE WHEN jsonb_typeof(j -> 'intenciones') = 'array' THEN jsonb_array_length(j -> 'intenciones') ELSE 0 END;
      v_lote integer;
      v_item jsonb;
      v_n integer := 0;
      v_ok boolean;
      v_msg text;
      v_cod integer;
      v_id integer;
    BEGIN
      IF v_total = 0 THEN notificacion := 'Agregue al menos una intención'; RETURN; END IF;
      IF v_total > 30 THEN notificacion := 'Registre hasta 30 intenciones a la vez'; RETURN; END IF;
      v_lote := nextval('misas.intenciones_lote_seq');
      BEGIN
        FOR v_item IN SELECT x FROM jsonb_array_elements(j -> 'intenciones') x LOOP
          v_n := v_n + 1;
          IF jsonb_typeof(v_item) <> 'object' THEN RAISE EXCEPTION 'La intención % no es válida', v_n; END IF;
          v_ok := false; v_msg := ''; v_cod := -100; v_id := -1;
          CALL misas.p_gestion_intencion(((j - 'intenciones') || v_item || jsonb_build_object('transaccion', 'REGISTRAR_INTENCION', 'id_intencion', NULL))::text, v_ok, v_msg, v_cod, v_id);
          IF NOT v_ok THEN RAISE EXCEPTION '%', CASE WHEN v_total > 1 THEN format('Intención %s: %s', v_n, v_msg) ELSE v_msg END; END IF;
          UPDATE misas.intenciones SET id_lote = v_lote WHERE id_intencion = v_id;
        END LOOP;
      EXCEPTION WHEN raise_exception THEN
        notificacion := SQLERRM; RETURN;
      END;
      correcto := true; codigoresultado := 200; datoadicional := v_lote;
      notificacion := CASE WHEN v_total = 1 THEN 'Intención registrada' ELSE format('%s intenciones registradas', v_total) END;
    END $$;

    -- Cobra varios servicios del mismo origen con un solo recibo. Los que no se cobran (exonerados o en 0) se omiten.
    CREATE PROCEDURE cobros.p_cobrar_varios(${SALIDA})
    LANGUAGE plpgsql SECURITY DEFINER ${RUTA} AS $$
    DECLARE
      j jsonb := p_json::jsonb;
      v_p integer := workflow.f_ctx_parroquia();
      v_origen text := j ->> 'origen';
      v_sig varchar := workflow.f_obtener_siguiente_estado('INICIAL', 'REGISTRAR_COBRO', 'COBROS');
      v_ref text := NULLIF(btrim(j ->> 'referencia'), '');
      v_ids integer[];
      v_cobrar integer[] := '{}';
      v_id integer;
      v_cobro integer;
      v_total numeric := 0;
      v_medio record;
      b record;
      e jsonb;
      r record;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      IF v_sig IS NULL THEN notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN; END IF;
      IF v_origen IS NULL OR v_origen NOT IN ('SACRAMENTO', 'INTENCION', 'CERTIFICADO', 'SERVICIO') THEN notificacion := 'Elija qué cobrar'; RETURN; END IF;
      IF jsonb_typeof(j -> 'ids') <> 'array' THEN notificacion := 'Elija qué cobrar'; RETURN; END IF;
      SELECT array_agg(DISTINCT x::integer) INTO v_ids FROM jsonb_array_elements_text(j -> 'ids') x WHERE x ~ '^[0-9]{1,9}$';
      IF COALESCE(cardinality(v_ids), 0) = 0 THEN notificacion := 'Elija qué cobrar'; RETURN; END IF;
      IF cardinality(v_ids) > 30 THEN notificacion := 'Cobre hasta 30 servicios en un recibo'; RETURN; END IF;

      FOREACH v_id IN ARRAY v_ids LOOP
        IF NOT cobros.f_cobro_permitido(v_origen, v_id) THEN notificacion := 'Su perfil no atiende ese servicio'; RETURN; END IF;
        SELECT * INTO b FROM cobros.f_base(v_origen, v_id);
        IF NOT COALESCE(b.existe, false) OR NOT b.vigente THEN notificacion := 'Uno de los registros no existe o está anulado'; RETURN; END IF;
        e := cobros.f_estado_cobro(v_origen, v_id);
        IF (e ->> 'sin_configurar')::boolean THEN notificacion := format('No se puede cobrar «%s»: el párroco debe definir ese concepto en Aranceles', b.concepto); RETURN; END IF;
        IF cobros.f_tiene_cobro(v_origen, v_id) THEN notificacion := format('«%s» ya tiene un cobro registrado', b.concepto); RETURN; END IF;
        IF COALESCE((e ->> 'monto')::numeric, 0) > 0 THEN v_cobrar := v_cobrar || v_id; END IF;
      END LOOP;
      IF cardinality(v_cobrar) = 0 THEN notificacion := 'Ninguno de estos servicios se cobra'; RETURN; END IF;

      SELECT m.id, (m.atributos ->> 'requiere_referencia')::boolean AS requiere INTO v_medio FROM parametricas.f_clasificador('MEDIO_PAGO') m WHERE m.id = NULLIF(j ->> 'medio', '')::integer;
      IF v_medio.id IS NULL THEN notificacion := 'Elija el medio de pago'; RETURN; END IF;
      IF v_medio.requiere AND v_ref IS NULL THEN notificacion := 'Indique el número de referencia o comprobante'; RETURN; END IF;

      SELECT * INTO r FROM cobros.f_emitir_recibo(NULLIF(j ->> 'id_talonario', '')::integer, j ->> 'numero');
      IF r.error IS NOT NULL THEN notificacion := r.error; RETURN; END IF;
      FOREACH v_id IN ARRAY v_cobrar LOOP
        SELECT * INTO b FROM cobros.f_base(v_origen, v_id);
        e := cobros.f_estado_cobro(v_origen, v_id);
        INSERT INTO cobros.cobros (id_parroquia, origen, id_origen, concepto, monto_arancel, monto, id_ajuste, medio, referencia, id_recibo, id_cajero, estado, transaccion)
        VALUES (v_p, v_origen, v_id, left(b.concepto, 160), b.monto, (e ->> 'monto')::numeric,
                (SELECT a.id_ajuste FROM cobros.ajustes a WHERE a.origen = v_origen AND a.id_origen = v_id AND a.estado = 'APROBADO'),
                v_medio.id, v_ref, r.id_recibo, workflow.f_ctx_usuario(), v_sig, 'REGISTRAR_COBRO')
        RETURNING id_cobro INTO v_cobro;
        IF datoadicional IS NULL OR datoadicional < 0 THEN datoadicional := v_cobro; END IF;
        v_total := v_total + (e ->> 'monto')::numeric;
        PERFORM cobros.f_sincronizar(v_origen, v_id);
        PERFORM contabilidad.f_mov_cobro(v_cobro);
      END LOOP;
      correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN cardinality(v_cobrar) = 1 THEN format('Cobro registrado. Recibo %s', r.numero)
                           ELSE format('Cobro registrado: %s servicios por Bs %s en el recibo %s', cardinality(v_cobrar), replace(to_char(v_total, 'FM9999990.00'), '.', ','), r.numero) END;
    END $$;

    ${parche(F.detalle, [[
      `jsonb_build_object('id_intencion', i.id_intencion, 'tipo', i.tipo,`,
      `jsonb_build_object('id_intencion', i.id_intencion, 'id_lote', i.id_lote, 'tipo', i.tipo,`,
    ]])}

    -- Al corregir un cobro que comparte recibo, los demás cobros pasan al recibo nuevo (el anterior queda anulado).
    ${parche(F.cobro, [[
      `        PERFORM cobros.f_sincronizar(c.origen, c.id_origen);
        IF v_origen <> c.origen OR v_id <> c.id_origen THEN PERFORM cobros.f_sincronizar(v_origen, v_id); END IF;
        PERFORM contabilidad.f_mov_cobro(c.id_cobro);`,
      `        PERFORM cobros.f_sincronizar(c.origen, c.id_origen);
        IF v_origen <> c.origen OR v_id <> c.id_origen THEN PERFORM cobros.f_sincronizar(v_origen, v_id); END IF;
        PERFORM contabilidad.f_mov_cobro(c.id_cobro);
        FOR e IN SELECT to_jsonb(x.id_cobro) FROM cobros.cobros x WHERE x.id_recibo = c.id_recibo AND x.id_cobro <> c.id_cobro LOOP
          UPDATE cobros.cobros SET id_recibo = r.id_recibo WHERE id_cobro = (e #>> '{}')::integer;
          PERFORM contabilidad.f_mov_cobro((e #>> '{}')::integer);
        END LOOP;`,
    ]])}

    -- El comprobante de un recibo compartido lista cada servicio con su monto, y el total es la suma.
    ${parche(F.comprobante, [[
      `'concepto', x.concepto,`,
      `'concepto', x.concepto, 'lineas', (SELECT jsonb_agg(jsonb_build_object('concepto', y.concepto, 'detalle', (cobros.f_base(y.origen, y.id_origen)).detalle, 'monto', y.monto) ORDER BY y.id_cobro)
                                          FROM cobros.cobros y WHERE y.id_recibo = x.id_recibo),`,
    ], [
      `'monto', x.monto,`,
      `'monto', (SELECT sum(y.monto) FROM cobros.cobros y WHERE y.id_recibo = x.id_recibo),`,
    ]])}
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DO $$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP PROCEDURE cobros.p_cobrar_varios(text, boolean, text, integer, integer);
    DROP PROCEDURE misas.p_registrar_intenciones(text, boolean, text, integer, integer);
    DROP SEQUENCE misas.intenciones_lote_seq;
    ALTER TABLE misas.intenciones DROP COLUMN id_lote;
  `);
};
