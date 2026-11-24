// Combos con guion simple y búsqueda por palabras.
//
// - Las etiquetas de los combos (municipio - departamento, parroquia - vicaría, clero - tipo, persona - año) usaban el
//   guion largo (—), que no está en el teclado: quien escribía «Achacachi - La Paz» no encontraba nada. Ahora llevan un
//   guion simple (-).
// - La búsqueda de municipios y parroquias compara palabra por palabra, sin tildes ni guiones de ningún tipo: «achacachi
//   la paz», «Achacachi - La Paz» o «Achacachi — La Paz» encuentran lo mismo, aunque la provincia quede en medio.
export const shorthands = undefined;

const MIG = '1838500000000';
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;

const FUNCIONES = [
  'parametricas.f_buscar_territorio(character varying,integer,integer)',
  'parametricas.f_territorio_etiqueta(integer)',
  'parametricas.f_buscar_sede(character varying,integer)',
  'parametricas.f_directorio_sedes(character varying,integer)',
  'parroquia.f_listar_clero(text[])',
  'comun.f_buscar_persona(text)',
];
// Las que buscan por texto: su LIKE pasa a parametricas.f_coincide.
const BUSQUEDAS = FUNCIONES.slice(0, 4).filter((f) => !f.includes('etiqueta'));

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${FUNCIONES.map(q).join(', ')}]) f;

    -- Texto normalizado para buscar: minúsculas, sin tildes y con guiones y espacios repetidos como un solo espacio.
    CREATE FUNCTION parametricas.f_normalizar_busqueda(p_texto text) RETURNS text
    LANGUAGE sql STABLE AS $$
      SELECT btrim(regexp_replace(extensiones.unaccent(lower(COALESCE(p_texto, ''))), '[-‐‑‒–—―\\s]+', ' ', 'g'))
    $$;

    -- Si cada palabra buscada aparece en el texto, en cualquier orden. Sin palabras, todo coincide.
    CREATE FUNCTION parametricas.f_coincide(p_texto text, p_buscar text) RETURNS boolean
    LANGUAGE sql STABLE AS $$
      SELECT NOT EXISTS (SELECT 1 FROM regexp_split_to_table(parametricas.f_normalizar_busqueda(p_buscar), ' ') w
                          WHERE w <> '' AND position(w IN parametricas.f_normalizar_busqueda(p_texto)) = 0)
    $$;

    DO $guion$
    DECLARE f text; d text;
    BEGIN
      FOREACH f IN ARRAY ARRAY[${FUNCIONES.map(q).join(', ')}] LOOP
        d := pg_get_functiondef(f::regprocedure);
        IF position(' — ' IN d) = 0 THEN RAISE EXCEPTION 'No se encontró el guion largo en %', f; END IF;
        d := replace(d, ' — ', ' - ');
        IF f = ANY (ARRAY[${BUSQUEDAS.map(q).join(', ')}]) THEN
          IF d !~ 'LIKE ''%'' \\|\\| extensiones\\.unaccent\\(lower\\(btrim\\(COALESCE\\(p_buscar, ''''\\)\\)\\)\\) \\|\\| ''%''' THEN RAISE EXCEPTION 'No se encontró la búsqueda en %', f; END IF;
          d := regexp_replace(d, 'extensiones\\.unaccent\\(lower\\((.*?)\\)\\)\\s+LIKE ''%'' \\|\\| extensiones\\.unaccent\\(lower\\(btrim\\(COALESCE\\(p_buscar, ''''\\)\\)\\)\\) \\|\\| ''%''',
                              'parametricas.f_coincide(\\1, p_buscar)');
        END IF;
        EXECUTE d;
      END LOOP;
    END $guion$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DO $volver$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $volver$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP FUNCTION parametricas.f_coincide(text, text), parametricas.f_normalizar_busqueda(text);
  `);
};
