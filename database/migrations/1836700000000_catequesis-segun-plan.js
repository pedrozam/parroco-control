// Catequesis es un módulo adicional, pero sus consultas respondían aunque la parroquia no lo tuviera contratado (las
// escrituras ya se rechazaban). Ahora se comporta como los demás módulos: sin el módulo, las listas vienen vacías y los
// detalles, sin datos. Cada consulta pasa a llamarse *_sin_control y la reemplaza otra, con el mismo nombre y firma, que
// la llama sólo si el módulo está habilitado.
export const shorthands = undefined;

const FUNCIONES = ['f_parametros', 'f_listar_requisitos', 'f_listar_cursos', 'f_detalle_curso', 'f_lista_sesion'];

export const up = (pgm) => {
  pgm.sql(`
    CREATE FUNCTION catequesis.f_habilitado() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, empresa AS $$ SELECT empresa.f_modulo_habilitado('CATEQUESIS') $$;

    DO $envolver$
    DECLARE
      f record;
      v_args text;
      v_llamada text;
      v_tabla boolean;
    BEGIN
      FOR f IN SELECT p.oid, p.proname, pg_get_function_arguments(p.oid) args, pg_get_function_identity_arguments(p.oid) ident,
                      pg_get_function_result(p.oid) res, p.proretset
                 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                WHERE n.nspname = 'catequesis' AND p.proname = ANY (ARRAY[${FUNCIONES.map((x) => `'${x}'`).join(', ')}])
      LOOP
        EXECUTE format('ALTER FUNCTION catequesis.%I(%s) RENAME TO %I', f.proname, f.ident, f.proname || '_sin_control');
        -- Los argumentos se pasan por posición: $1, $2...
        SELECT string_agg('$' || i, ', ') INTO v_llamada FROM generate_series(1, (SELECT pronargs FROM pg_proc WHERE oid = f.oid)) i;
        v_llamada := format('catequesis.%I(%s)', f.proname || '_sin_control', COALESCE(v_llamada, ''));
        v_tabla := f.proretset;
        EXECUTE format(
          'CREATE FUNCTION catequesis.%I(%s) RETURNS %s LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, catequesis, empresa AS %L',
          f.proname, f.args, f.res,
          CASE WHEN v_tabla THEN format('SELECT * FROM %s WHERE catequesis.f_habilitado()', v_llamada)
               ELSE format('SELECT CASE WHEN catequesis.f_habilitado() THEN %s END', v_llamada) END);
      END LOOP;
    END $envolver$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DO $desenvolver$
    DECLARE f record;
    BEGIN
      FOR f IN SELECT p.proname, pg_get_function_identity_arguments(p.oid) ident
                 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                WHERE n.nspname = 'catequesis' AND p.proname = ANY (ARRAY[${FUNCIONES.map((x) => `'${x}'`).join(', ')}])
      LOOP
        EXECUTE format('DROP FUNCTION catequesis.%I(%s)', f.proname, f.ident);
        EXECUTE format('ALTER FUNCTION catequesis.%I(%s) RENAME TO %I', f.proname || '_sin_control', f.ident, f.proname);
      END LOOP;
    END $desenvolver$;
    DROP FUNCTION catequesis.f_habilitado();
  `);
};
