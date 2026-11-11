// WhatsApp acepta, además de wa.me (chat), los canales de información de whatsapp.com
// (por ejemplo https://whatsapp.com/channel/…). Una red puede tener varios dominios en "dominios"; "dominio" queda
// como el principal. La validación queda en un solo lugar, parametricas.f_error_red, que ahora usan también las redes
// de la página de cada parroquia.
export const shorthands = undefined;

const MIG = '1838200000000';
const GESTION = 'web.p_gestion_pagina(text,boolean,text,integer,integer)';
const ERROR_RED = 'parametricas.f_error_red(integer,text)';

const ANTES = String.raw`IF v_tipo.dominio IS NOT NULL AND lower(x ->> 'url') !~ ('^https://([a-z0-9-]+\.)*' || replace(v_tipo.dominio, '.', '\.') || '(/|\?|$)') THEN
            notificacion := format('La dirección de %s debe ser de %s', v_tipo.nombre, v_tipo.dominio); RETURN;`;
const AHORA = `IF parametricas.f_error_red(v_tipo.id_clasificador, x ->> 'url') IS NOT NULL THEN
            notificacion := parametricas.f_error_red(v_tipo.id_clasificador, x ->> 'url'); RETURN;`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT '${MIG}', f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY['${GESTION}', '${ERROR_RED}']) f;

    UPDATE parametricas.par_clasificador h SET atributos = h.atributos || '{"dominios": ["wa.me", "whatsapp.com"]}'::jsonb
      FROM parametricas.par_clasificador g WHERE g.id_clasificador = h.id_padre AND g.codigo = 'RED_SOCIAL' AND g.id_padre IS NULL AND h.codigo = 'WHATSAPP';

    CREATE OR REPLACE FUNCTION parametricas.f_error_red(p_tipo integer, p_url text) RETURNS text
    LANGUAGE sql STABLE AS $$
      WITH r AS (
        SELECT h.id_clasificador, h.nombre,
               COALESCE((SELECT array_agg(x) FROM jsonb_array_elements_text(h.atributos -> 'dominios') x),
                        CASE WHEN h.atributos ->> 'dominio' IS NOT NULL THEN ARRAY[h.atributos ->> 'dominio'] END) AS dominios
          FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre AND g.codigo = 'RED_SOCIAL' AND g.id_padre IS NULL
         WHERE h.id_clasificador = p_tipo AND h.estado = 'ACTIVO')
      SELECT CASE
        WHEN r.id_clasificador IS NULL THEN 'Elija la red social'
        WHEN length(COALESCE(p_url, '')) > 300 OR COALESCE(p_url, '') !~ '^https://[^\s]+$' THEN format('La dirección de %s debe empezar con https://', r.nombre)
        WHEN r.dominios IS NOT NULL AND NOT EXISTS (SELECT 1 FROM unnest(r.dominios) d
               WHERE lower(p_url) ~ ('^https://([a-z0-9-]+\.)*' || replace(d, '.', '\.') || '(/|\?|$)'))
          THEN format('La dirección de %s debe ser de %s', r.nombre, array_to_string(r.dominios, ' o ')) END
        FROM (SELECT 1) uno LEFT JOIN r ON true
    $$;

    DO $parche$
    DECLARE d text := pg_get_functiondef('${GESTION}'::regprocedure);
    BEGIN
      IF position($a$${ANTES}$a$ IN d) = 0 THEN RAISE EXCEPTION 'No se encontró la validación de dominio en ${GESTION}'; END IF;
      EXECUTE replace(d, $a$${ANTES}$a$, $b$${AHORA}$b$);
    END $parche$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DO $restaura$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = '${MIG}' LOOP EXECUTE r.definicion; END LOOP;
    END $restaura$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = '${MIG}';
    UPDATE parametricas.par_clasificador h SET atributos = h.atributos - 'dominios'
      FROM parametricas.par_clasificador g WHERE g.id_clasificador = h.id_padre AND g.codigo = 'RED_SOCIAL' AND h.codigo = 'WHATSAPP';
  `);
};
