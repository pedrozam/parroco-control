// Combo de municipio: lo más parecido a lo escrito va primero. Con «la paz - la paz» salían todos los municipios del
// departamento de La Paz en orden alfabético y el municipio La Paz quedaba al final de la lista.
// Orden: etiqueta exacta (municipio - departamento), municipio exacto, municipio que empieza con lo escrito, y después
// como antes (departamento de la sede, orden del departamento y nombre).
export const shorthands = undefined;

const funcion = (orden) => `
    CREATE OR REPLACE FUNCTION parametricas.f_buscar_territorio(p_buscar character varying, p_limite integer DEFAULT 20, p_id_circunscripcion integer DEFAULT NULL::integer)
     RETURNS TABLE(id integer, nombre character varying, etiqueta text, provincia character varying, departamento character varying)
     LANGUAGE sql
     STABLE
    AS $function$
      SELECT m.id_parametro, m.nombre, m.nombre || ' - ' || d.nombre, p.nombre, d.nombre
        FROM parametricas.par_territorial m
        JOIN parametricas.par_territorial p ON p.id_parametro = m.id_parametro_padre
        JOIN parametricas.par_territorial d ON d.id_parametro = p.id_parametro_padre
        LEFT JOIN parametricas.par_eclesiastico e ON e.id_circunscripcion = p_id_circunscripcion AND NOT e.alcance_nacional
       WHERE m.id_nivel = 3 AND m.estado = 'ACTIVO'
         AND parametricas.f_coincide(m.nombre || ' ' || p.nombre || ' ' || d.nombre, p_buscar)
       ORDER BY ${orden}
       LIMIT p_limite
    $function$;`;

const ANTES = `(d.id_parametro IS NOT DISTINCT FROM e.id_territorio_sede) DESC, d.orden, m.nombre`;
const AHORA = `parametricas.f_normalizar_busqueda(m.nombre || ' ' || d.nombre) = parametricas.f_normalizar_busqueda(p_buscar) DESC,
                parametricas.f_normalizar_busqueda(m.nombre) = parametricas.f_normalizar_busqueda(split_part(p_buscar, '-', 1)) DESC,
                parametricas.f_normalizar_busqueda(m.nombre) LIKE parametricas.f_normalizar_busqueda(split_part(p_buscar, '-', 1)) || '%' DESC,
                ${ANTES}`;

export const up = (pgm) => pgm.sql(funcion(AHORA));
export const down = (pgm) => pgm.sql(funcion(ANTES));
