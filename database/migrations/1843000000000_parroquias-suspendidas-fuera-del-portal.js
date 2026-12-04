// Parroquias con la suscripción suspendida fuera del portal: no aparecen en el directorio de parroquias y su página
// pública (/p/<slug>) ya no muestra sus datos, sólo un aviso de que la cuenta está suspendida. Al reactivar la
// suscripción vuelven a aparecer tal como estaban.
export const shorthands = undefined;

const MIG = '1843000000000';
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, web, parroquia, empresa`;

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
const F = { directorio: 'web.f_directorio(text, integer)' };

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${Object.values(F).map(q).join(', ')}]) f;

    -- La suscripción de la parroquia está suspendida por la empresa.
    CREATE FUNCTION web.f_parroquia_suspendida(p_parroquia integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT EXISTS (SELECT 1 FROM parroquia.parroquias p JOIN empresa.suscripciones s ON s.id_suscripcion = p.id_suscripcion
                      WHERE p.id_parroquia = p_parroquia AND s.estado = 'SUSPENDIDA')
    $$;

    -- Nombre de la parroquia si la página de ese slug pertenece a una parroquia suspendida; si no, NULL.
    CREATE FUNCTION web.f_pagina_suspendida(p_slug varchar) RETURNS varchar
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT p.nombre FROM web.paginas w JOIN parroquia.parroquias p ON p.id_parroquia = w.id_parroquia
       WHERE w.slug = lower(p_slug) AND web.f_parroquia_suspendida(p.id_parroquia)
    $$;
  `);
  // Las dos consultas del directorio (las parroquias y sus diócesis) usan la misma condición.
  pgm.sql(parche(F.directorio, [[
    'w.en_directorio AND w.slug IS NOT NULL',
    'w.en_directorio AND w.slug IS NOT NULL AND NOT web.f_parroquia_suspendida(p.id_parroquia)',
  ]]));
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    DO $restaura$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $restaura$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP FUNCTION web.f_pagina_suspendida(varchar);
    DROP FUNCTION web.f_parroquia_suspendida(integer);
  `);
};
