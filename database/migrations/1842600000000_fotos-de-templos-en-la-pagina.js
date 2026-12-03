// Fotos de los templos en la página pública (2026-12-03). En «Dónde estamos», cada templo o capilla muestra las fotos que
// se cargaron en Templos y capillas (son las de su inmueble). La foto se entrega sólo si es de un templo activo de una
// parroquia con página publicada; las fotos de otros bienes siguen siendo privadas.
export const shorthands = undefined;

const MIG = '1842600000000';
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const PAGINA = 'web.f_pagina_publica(varchar)';

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, ${q(PAGINA)}, pg_get_functiondef(p.oid) FROM pg_proc p WHERE p.oid = ${q(PAGINA)}::regprocedure;

    DO $parche$
    DECLARE d text := pg_get_functiondef(${q(PAGINA)}::regprocedure);
    BEGIN
      IF position($a$'mapa_url', t.mapa_url)$a$ IN d) = 0 THEN RAISE EXCEPTION 'No se encontró la lista de templos en ${PAGINA}'; END IF;
      d := replace(d, $a$'mapa_url', t.mapa_url)$a$,
        $b$'mapa_url', t.mapa_url,
          'fotos', (SELECT COALESCE(jsonb_agg(f.id_foto ORDER BY f.id_foto), '[]'::jsonb) FROM bienes.inmuebles i JOIN bienes.fotos f ON f.id_inmueble = i.id_inmueble
                     WHERE i.id_templo = t.id_templo AND i.id_parroquia = t.id_parroquia))$b$);
      EXECUTE d;
    END $parche$;

    CREATE FUNCTION web.f_foto_templo(p_slug varchar, p_foto integer)
    RETURNS TABLE(archivo varchar, tipo varchar, id_parroquia integer)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, web, bienes, parroquia, pastoral AS $$
      SELECT f.archivo, f.tipo_archivo, i.id_parroquia FROM web.paginas w
        JOIN parroquia.parroquias p ON p.id_parroquia = w.id_parroquia AND p.estado = 'ACTIVA'
        JOIN bienes.inmuebles i ON i.id_parroquia = w.id_parroquia
        JOIN parroquia.templos t ON t.id_templo = i.id_templo AND t.estado = 'ACTIVO'
        JOIN bienes.fotos f ON f.id_inmueble = i.id_inmueble AND f.id_foto = p_foto
       WHERE w.slug = lower(p_slug) AND pastoral.f_tiene_modulo(w.id_parroquia, 'WEB')
    $$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DO $respaldo$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $respaldo$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP FUNCTION web.f_foto_templo(varchar, integer);
  `);
};
