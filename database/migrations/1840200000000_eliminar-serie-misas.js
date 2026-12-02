// Eliminar misas de un horario (pedido del 2026-12-02): un horario sin fecha de fin programa misas sin fin; el párroco
// puede eliminar una sola de esas misas o toda la serie.
//
// - Una misa: se elimina como cualquier registro y su fecha queda omitida (misas.horario_omitidas), para que al extender
//   o editar el horario no se vuelva a programar.
// - Toda la serie: se eliminan las misas desde hoy y el horario, con copia. Las misas desde hoy que tienen intenciones,
//   sacramentos o pedidos no se borran: quedan como misas sueltas y se dice cuáles. Las anteriores a hoy se conservan como
//   historia, también sueltas.
export const shorthands = undefined;

const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;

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
const inverso = (pares) => pares.map(([a, b]) => [b, a]).reverse();

const PARCHES = [
  ['misas.f_generar_horario(integer)', [[
    `CONTINUE WHEN EXISTS (SELECT 1 FROM misas.misas WHERE id_horario = h.id_horario AND fecha = d);`,
    `CONTINUE WHEN EXISTS (SELECT 1 FROM misas.misas WHERE id_horario = h.id_horario AND fecha = d);
        CONTINUE WHEN EXISTS (SELECT 1 FROM misas.horario_omitidas WHERE id_horario = h.id_horario AND fecha = d);`]]],
  ['workflow.p_eliminar_registro(text,boolean,text,integer,integer)', [[
    `      -- El recibo del cobro queda anulado`,
    `      -- La misa de un horario deja su fecha omitida, para que el horario no la vuelva a programar.
      IF v_clave = 'MISAS' AND (v_datos ->> 'id_horario') IS NOT NULL THEN
        INSERT INTO misas.horario_omitidas (id_horario, fecha) VALUES ((v_datos ->> 'id_horario')::integer, (v_datos ->> 'fecha')::date) ON CONFLICT DO NOTHING;
      END IF;
      -- El recibo del cobro queda anulado`]]],
];

export const up = (pgm) => {
  pgm.sql(`
    CREATE TABLE misas.horario_omitidas (
      id_horario integer NOT NULL REFERENCES misas.horarios (id_horario) ON DELETE CASCADE,
      fecha date NOT NULL,
      PRIMARY KEY (id_horario, fecha)
    );
    COMMENT ON TABLE misas.horario_omitidas IS 'Fechas de un horario cuya misa se eliminó: el horario no las vuelve a programar';

    -- Lo que se eliminaría con toda la serie: misas desde hoy, las que no se pueden por estar en uso y las anteriores que se conservan.
    CREATE FUNCTION misas.f_serie_eliminable(p_horario integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'misas', 'workflow', 'parroquia', 'parametricas'
    AS $$
    DECLARE
      v_p integer := workflow.f_ctx_parroquia();
      h misas.horarios%ROWTYPE;
      v_usadas jsonb;
    BEGIN
      IF v_p IS NULL OR NOT workflow.f_tiene_rol('ELIMINAR_REGISTROS') THEN RETURN jsonb_build_object('puede', false, 'motivo', 'Sólo el párroco elimina registros'); END IF;
      SELECT * INTO h FROM misas.horarios WHERE id_horario = p_horario AND id_parroquia = v_p;
      IF h.id_horario IS NULL THEN RETURN jsonb_build_object('puede', false, 'motivo', 'El horario no existe o no es de esta parroquia'); END IF;

      SELECT COALESCE(jsonb_agg(jsonb_build_object('id_misa', m.id_misa, 'fecha', m.fecha, 'motivo', x.r ->> 'motivo') ORDER BY m.fecha), '[]'::jsonb) INTO v_usadas
        FROM misas.misas m CROSS JOIN LATERAL (SELECT workflow.f_eliminable('MISAS', m.id_misa) AS r) x
       WHERE m.id_horario = h.id_horario AND m.fecha >= current_date AND NOT (x.r ->> 'puede')::boolean;

      RETURN jsonb_build_object(
        'puede', true,
        'usadas', v_usadas,
        'futuras', (SELECT count(*) FROM misas.misas WHERE id_horario = h.id_horario AND fecha >= current_date),
        'pasadas', (SELECT count(*) FROM misas.misas WHERE id_horario = h.id_horario AND fecha < current_date),
        'sin_fin', h.vigente_hasta IS NULL,
        'proximas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id_misa', id_misa, 'fecha', fecha) ORDER BY fecha), '[]'::jsonb)
                       FROM (SELECT id_misa, fecha FROM misas.misas WHERE id_horario = h.id_horario AND fecha >= current_date ORDER BY fecha LIMIT 60) t));
    END $$;

    CREATE PROCEDURE misas.p_eliminar_serie(${SALIDA}
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'misas', 'workflow', 'parroquia', 'parametricas'
    AS $$
    DECLARE
      j jsonb := p_json::jsonb;
      v_id integer := NULLIF(j ->> 'id_horario', '')::integer;
      v_motivo text := btrim(COALESCE(j ->> 'motivo', ''));
      v_p integer := workflow.f_ctx_parroquia();
      v_chk jsonb;
      v_horario jsonb;
      v_misas jsonb;
      v_dia text;
      v_usadas integer[];
    BEGIN
      IF v_p IS NULL OR v_id IS NULL THEN notificacion := 'Elija el horario'; RETURN; END IF;
      PERFORM 1 FROM misas.horarios WHERE id_horario = v_id AND id_parroquia = v_p FOR UPDATE;
      v_chk := misas.f_serie_eliminable(v_id);
      IF NOT (v_chk ->> 'puede')::boolean THEN notificacion := v_chk ->> 'motivo'; RETURN; END IF;
      SELECT COALESCE(array_agg((u ->> 'id_misa')::integer), '{}') INTO v_usadas FROM jsonb_array_elements(v_chk -> 'usadas') u;
      IF length(v_motivo) < 5 THEN notificacion := 'Indique por qué se elimina (al menos 5 caracteres)'; RETURN; END IF;

      SELECT to_jsonb(h), c.nombre INTO v_horario, v_dia FROM misas.horarios h LEFT JOIN parametricas.par_clasificador c ON c.id_clasificador = h.dia_semana WHERE h.id_horario = v_id;
      SELECT COALESCE(jsonb_agg(to_jsonb(m) ORDER BY m.fecha), '[]'::jsonb) INTO v_misas FROM misas.misas m WHERE m.id_horario = v_id AND m.fecha >= current_date AND NOT m.id_misa = ANY (v_usadas);

      DELETE FROM misas.misas WHERE id_horario = v_id AND fecha >= current_date AND NOT id_misa = ANY (v_usadas);
      UPDATE misas.misas SET id_horario = NULL WHERE id_horario = v_id;
      DELETE FROM misas.horarios WHERE id_horario = v_id;

      INSERT INTO parroquia.registros_eliminados (id_parroquia, clave, descripcion, id_registro, etiqueta, datos, relacionados, motivo, id_usuario)
      SELECT v_p, 'HORARIOS_MISA', COALESCE((SELECT descripcion FROM workflow.wf_eliminables WHERE clave = 'HORARIOS_MISA'), 'Horarios de misa'), v_id,
             left(format('Serie: %s %s', COALESCE(v_dia, ''), left(v_horario ->> 'hora', 5)), 300), v_horario, v_misas, left(v_motivo, 500), workflow.f_ctx_usuario()
      RETURNING id_eliminado INTO datoadicional;
      correcto := true; codigoresultado := 200;
      notificacion := format('Serie eliminada con %s misa(s) desde hoy%s. Queda una copia en Configuración › Registros eliminados', jsonb_array_length(v_misas),
        CASE WHEN cardinality(v_usadas) > 0 THEN format('; %s misa(s) con intenciones u otros registros quedan como misas sueltas', cardinality(v_usadas)) ELSE '' END);
    END $$;
  `);
  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
};

export const down = (pgm) => {
  [...PARCHES].reverse().forEach(([firma, pares]) => pgm.sql(parche(firma, inverso(pares))));
  pgm.sql(`
    DROP PROCEDURE misas.p_eliminar_serie(text, boolean, text, integer, integer);
    DROP FUNCTION misas.f_serie_eliminable(integer);
    DROP TABLE misas.horario_omitidas;
  `);
};
