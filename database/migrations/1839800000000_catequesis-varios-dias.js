// Un grupo de catequesis se reúne uno o varios días de la semana (pedido del 2026-12-02): se crean sesiones en cada día
// elegido, con su lista de asistencia, y la aprobación sigue contando todas. dia_semana queda con el primero de los días
// para lo que ya lo usaba.
export const shorthands = undefined;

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
  ['catequesis.f_generar_sesiones(integer)', [[
    `JOIN parametricas.par_clasificador w ON w.id_clasificador = g.dia_semana`,
    `JOIN parametricas.par_clasificador w ON w.id_clasificador = ANY (COALESCE(g.dias, ARRAY[g.dia_semana]))`]]],
  ['catequesis.p_gestion_curso(text,boolean,text,integer,integer)', [
    [`IF NULLIF(j ->> 'dia_semana', '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM parametricas.f_clasificador('DIA_SEMANA') d WHERE d.id = (j ->> 'dia_semana')::integer) THEN
          notificacion := 'Elija el día'; RETURN;`,
    `IF EXISTS (SELECT 1 FROM unnest(catequesis.f_dias(j)) AS pedido(dia) WHERE NOT EXISTS (SELECT 1 FROM parametricas.f_clasificador('DIA_SEMANA') d WHERE d.id = pedido.dia)) THEN
          notificacion := 'Elija los días'; RETURN;`],
    [`INSERT INTO catequesis.grupos (id_curso, nombre, dia_semana, hora, lugar, id_templo) VALUES (c.id_curso, btrim(j ->> 'nombre'), NULLIF(j ->> 'dia_semana', '')::integer,`,
      `INSERT INTO catequesis.grupos (id_curso, nombre, dia_semana, dias, hora, lugar, id_templo) VALUES (c.id_curso, btrim(j ->> 'nombre'), (catequesis.f_dias(j))[1], catequesis.f_dias(j),`],
    [`dia_semana = NULLIF(j ->> 'dia_semana', '')::integer, hora`, `dia_semana = (catequesis.f_dias(j))[1], dias = catequesis.f_dias(j), hora`],
  ]],
  ['catequesis.f_detalle_curso_sin_control(integer)', [[
    `'dia_semana', g.dia_semana, 'dia', d.nombre,`,
    `'dia_semana', g.dia_semana, 'dias', COALESCE(to_jsonb(g.dias), '[]'::jsonb),
            'dia', (SELECT string_agg(dg.nombre, ', ' ORDER BY dg.orden) FROM parametricas.par_clasificador dg WHERE dg.id_clasificador = ANY (COALESCE(g.dias, ARRAY[g.dia_semana]))),`]]],
];

export const up = (pgm) => {
  pgm.sql(String.raw`
    ALTER TABLE catequesis.grupos ADD COLUMN dias integer[];
    UPDATE catequesis.grupos SET dias = ARRAY[dia_semana] WHERE dia_semana IS NOT NULL;

    -- Días pedidos en el formulario: la lista «dias» o, como antes, un solo «dia_semana». Sin días, NULL.
    CREATE FUNCTION catequesis.f_dias(j jsonb) RETURNS integer[]
    LANGUAGE sql IMMUTABLE AS $$
      SELECT CASE
        WHEN jsonb_typeof(j -> 'dias') = 'array' THEN
          (SELECT array_agg(DISTINCT x::integer ORDER BY x::integer) FROM jsonb_array_elements_text(j -> 'dias') x WHERE x ~ '^[0-9]+$')
        WHEN NULLIF(j ->> 'dia_semana', '') IS NOT NULL THEN ARRAY[(j ->> 'dia_semana')::integer] END
    $$;
  `);
  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
};

export const down = (pgm) => {
  [...PARCHES].reverse().forEach(([firma, pares]) => pgm.sql(parche(firma, inverso(pares))));
  pgm.sql(`
    DROP FUNCTION catequesis.f_dias(jsonb);
    ALTER TABLE catequesis.grupos DROP COLUMN dias;
  `);
};
