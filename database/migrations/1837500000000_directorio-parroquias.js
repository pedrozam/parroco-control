// Directorio público de parroquias en el portal: buscar por nombre, municipio o dirección y por diócesis, con los
// horarios de misa de hoy; cada una lleva a su página (la ficha básica o la completa con el módulo). Las parroquias
// aparecen salvo que lo apaguen en Mi parroquia > Página web. Los movimientos y el lugar interno de la empresa no.
export const shorthands = undefined;

const MIG = '1837500000000';
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, web, parroquia, workflow, parametricas`;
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
const F = { pagina: 'web.f_pagina()' };

// Parroquias que se muestran: activas, de tipo parroquia y con la página en el directorio.
const LISTADAS = `parroquia.parroquias p JOIN web.paginas w ON w.id_parroquia = p.id_parroquia
                  WHERE p.estado = 'ACTIVA' AND p.tipo = 'PARROQUIA' AND w.en_directorio AND w.slug IS NOT NULL`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${Object.values(F).map(q).join(', ')}]) f;

    ALTER TABLE web.paginas ADD COLUMN en_directorio boolean NOT NULL DEFAULT true;

    CREATE FUNCTION web.f_directorio(p_texto text, p_circunscripcion integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      -- Cada palabra debe aparecer en el nombre, el municipio o la dirección, en cualquier orden.
      v_palabras text[] := ARRAY(SELECT w FROM regexp_split_to_table(empresa.f_normalizar(left(btrim(COALESCE(p_texto, '')), 80)), '[^a-z0-9]+') w WHERE w <> '' LIMIT 8);
      v_dow integer := extract(isodow FROM current_date);
      v jsonb;
      v_total integer;
    BEGIN
      WITH x AS (
        SELECT p.id_parroquia, p.nombre, p.direccion, p.id_circunscripcion, w.slug, t.nombre municipio
          FROM ${LISTADAS.replace('WHERE', 'LEFT JOIN parametricas.par_territorial t ON t.id_parametro = p.id_territorio WHERE')}
           AND (p_circunscripcion IS NULL OR p.id_circunscripcion = p_circunscripcion)
           AND NOT EXISTS (SELECT 1 FROM unnest(v_palabras) w
                            WHERE empresa.f_normalizar(p.nombre || ' ' || COALESCE(t.nombre, '') || ' ' || COALESCE(p.direccion, '')) NOT LIKE '%' || w || '%'))
      SELECT count(*)::integer, COALESCE(jsonb_agg(y ORDER BY y ->> 'nombre') FILTER (WHERE rn <= 60), '[]'::jsonb) INTO v_total, v FROM (
        SELECT row_number() OVER (ORDER BY x.nombre) rn,
               jsonb_build_object('slug', x.slug, 'nombre', x.nombre, 'direccion', x.direccion, 'municipio', x.municipio,
                 'diocesis', (SELECT e.nombre FROM parametricas.par_eclesiastico e WHERE e.id_circunscripcion = x.id_circunscripcion),
                 'completa', pastoral.f_tiene_modulo(x.id_parroquia, 'WEB'),
                 'misas_hoy', (SELECT COALESCE(jsonb_agg(DISTINCT to_char(h.hora, 'HH24:MI')), '[]'::jsonb)
                                 FROM misas.horarios h JOIN parametricas.par_clasificador d ON d.id_clasificador = h.dia_semana
                                WHERE h.id_parroquia = x.id_parroquia AND h.estado = 'ACTIVO' AND (d.atributos ->> 'isodow')::integer = v_dow
                                  AND h.vigente_desde <= current_date AND (h.vigente_hasta IS NULL OR h.vigente_hasta >= current_date))) y
          FROM x) s;
      RETURN jsonb_build_object('total', v_total, 'parroquias', v,
        'diocesis', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', e.id_circunscripcion, 'nombre', e.nombre) ORDER BY e.nombre), '[]'::jsonb)
                       FROM parametricas.par_eclesiastico e WHERE e.id_circunscripcion IN (SELECT p.id_circunscripcion FROM ${LISTADAS})));
    END $$;

    -- Aparecer o no en el directorio: quien gestiona la página, con o sin el módulo.
    CREATE PROCEDURE web.p_directorio(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE j jsonb := p_json::jsonb;
    BEGIN
      IF workflow.f_ctx_parroquia() IS NULL OR NOT workflow.f_tiene_rol('WEB_GESTION') OR COALESCE(j ->> 'en_directorio', '') NOT IN ('true', 'false') THEN
        notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;
      END IF;
      UPDATE web.paginas SET en_directorio = (j ->> 'en_directorio')::boolean, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_parroquia = workflow.f_ctx_parroquia() RETURNING id_parroquia INTO datoadicional;
      correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN (j ->> 'en_directorio')::boolean THEN 'La parroquia aparece en el directorio del portal' ELSE 'La parroquia ya no aparece en el directorio; su página sigue disponible con su enlace' END;
    END $procedure$;
  `);
  pgm.sql(parche(F.pagina, [[`'pagina', jsonb_build_object('slug', w.slug,`, `'pagina', jsonb_build_object('slug', w.slug, 'en_directorio', w.en_directorio,`]]));
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    DO $restaura$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $restaura$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP PROCEDURE web.p_directorio(text, boolean, text, integer, integer);
    DROP FUNCTION web.f_directorio(text, integer);
    ALTER TABLE web.paginas DROP COLUMN en_directorio;
  `);
};
