// Calendario (2026-12-02): cada misa muestra sus intenciones, en el calendario del sistema y en Google Calendar, para que
// el celebrante las vea donde las consulta. Al anotar, cambiar o anular una intención se vuelve a escribir el evento de
// Google (la huella del evento cambia con la descripción).
export const shorthands = undefined;

const MIG = '1840700000000';
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;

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

const CALENDARIO = 'pastoral.f_calendario(date,date,integer,boolean)';
const GOOGLE = 'pastoral.f_google_plan()';
const FUNCIONES = [CALENDARIO, GOOGLE];

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${FUNCIONES.map(q).join(', ')}]) f;

    -- Intenciones vigentes de una misa, una línea por intención: «Difunto: Ana Pérez, Luis Mamani (pide Familia Cruz)».
    CREATE FUNCTION misas.f_intenciones_texto(p_id_misa integer) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, misas, parroquia, comun, parametricas AS $$
      SELECT COALESCE(jsonb_agg(x.linea ORDER BY x.orden, x.id_intencion), '[]'::jsonb)
        FROM (SELECT i.id_intencion, t.orden,
                     t.nombre || ': ' || COALESCE(NULLIF(btrim(parroquia.f_descifrar(i.nombres_cif, i.version_clave, i.id_parroquia)), ''), '—')
                       || COALESCE(' (pide ' || NULLIF(btrim(COALESCE(parroquia.f_descifrar(i.solicitante_cif, i.version_clave, i.id_parroquia),
                                                              (SELECT comun.f_nombre(pe) FROM comun.personas pe WHERE pe.id_persona = i.id_solicitante))), '') || ')', '') AS linea
                FROM misas.intenciones i JOIN parametricas.par_clasificador t ON t.id_clasificador = i.tipo
               WHERE i.id_misa = p_id_misa AND i.estado = 'REGISTRADA') x
    $$;
    REVOKE ALL ON FUNCTION misas.f_intenciones_texto(integer) FROM PUBLIC, pc_app;

    -- Datos que se suman a un evento del calendario según su tipo.
    CREATE FUNCTION pastoral.f_evento_extra(p_tipo text, p_id integer) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pastoral, misas AS $$
      SELECT CASE WHEN p_tipo = 'MISA' THEN jsonb_build_object('intenciones', misas.f_intenciones_texto(p_id)) ELSE '{}'::jsonb END
    $$;
    REVOKE ALL ON FUNCTION pastoral.f_evento_extra(text, integer) FROM PUBLIC, pc_app;

    ${parche(CALENDARIO, [[`jsonb_agg(to_jsonb(e) ORDER BY e.inicio)`, `jsonb_agg(to_jsonb(e) || pastoral.f_evento_extra(e.tipo, e.id) ORDER BY e.inicio)`]])}
    ${parche(GOOGLE, [[`to_jsonb(e) || jsonb_build_object('clave', lower(e.tipo) || '-' || e.id)`,
      `to_jsonb(e) || pastoral.f_evento_extra(e.tipo, e.id) || jsonb_build_object('clave', lower(e.tipo) || '-' || e.id)`]])}

    CREATE TRIGGER tg_google AFTER INSERT OR UPDATE OR DELETE ON misas.intenciones FOR EACH ROW EXECUTE FUNCTION pastoral.tg_google_marcar();
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DROP TRIGGER tg_google ON misas.intenciones;
    DO $volver$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $volver$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP FUNCTION pastoral.f_evento_extra(text, integer);
    DROP FUNCTION misas.f_intenciones_texto(integer);
  `);
};
