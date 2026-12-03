// Avisos de la página pública (2026-12-02): cada aviso puede llevar una imagen (por ejemplo, el afiche del aviso). En la
// página pública se ve junto al aviso y, al tocarla, se amplía.
export const shorthands = undefined;

const MIG = '1840800000000';
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, web, workflow`;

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

const ADMIN = 'web.f_pagina()';
const PUBLICA = 'web.f_pagina_publica(character varying)';
const FUNCIONES = [ADMIN, PUBLICA];

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${FUNCIONES.map(q).join(', ')}]) f;

    ALTER TABLE web.avisos ADD COLUMN foto_archivo varchar(60), ADD COLUMN foto_tipo varchar(30);

    -- Pone, cambia o quita (p_archivo NULL) la imagen de un aviso. Devuelve la anterior para borrarla.
    CREATE FUNCTION web.f_foto_aviso_asociar(p_id integer, p_archivo varchar, p_tipo varchar) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_antes varchar;
    BEGIN
      IF NOT workflow.f_tiene_rol('WEB_AVISOS') THEN RETURN jsonb_build_object('error', 'Operación denegada, no tiene permiso para realizar esta acción'); END IF;
      SELECT foto_archivo INTO v_antes FROM web.avisos WHERE id_aviso = p_id AND id_parroquia = workflow.f_ctx_parroquia() AND estado <> 'RETIRADO' FOR UPDATE;
      IF NOT FOUND THEN RETURN jsonb_build_object('error', 'No encontramos el aviso'); END IF;
      UPDATE web.avisos SET foto_archivo = p_archivo, foto_tipo = p_tipo, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_aviso = p_id;
      RETURN jsonb_build_object('antes', v_antes);
    END $$;

    -- Imagen de un aviso: en la página pública sólo si el aviso se está mostrando; o para quien lo administra.
    CREATE FUNCTION web.f_foto_aviso(p_slug varchar, p_id integer) RETURNS TABLE (archivo varchar, tipo varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT a.foto_archivo, a.foto_tipo FROM web.avisos a JOIN web.paginas w ON w.id_parroquia = a.id_parroquia
       WHERE a.id_aviso = p_id AND a.foto_archivo IS NOT NULL
         AND CASE WHEN p_slug IS NULL THEN a.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('WEB_AVISOS')
                  ELSE w.slug = lower(p_slug) AND a.estado = 'PUBLICADO' AND current_date BETWEEN a.desde AND a.hasta END
    $$;

    ${parche(ADMIN, [[`'vigente', current_date BETWEEN a.desde AND a.hasta,`, `'vigente', current_date BETWEEN a.desde AND a.hasta, 'foto', a.foto_archivo IS NOT NULL,`]])}
    ${parche(PUBLICA, [[`jsonb_build_object('id', a.id_aviso, 'titulo', a.titulo, 'texto', a.texto, 'desde', a.desde, 'hasta', a.hasta)`,
      `jsonb_build_object('id', a.id_aviso, 'titulo', a.titulo, 'texto', a.texto, 'desde', a.desde, 'hasta', a.hasta, 'foto', a.foto_archivo IS NOT NULL)`]])}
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
    DROP FUNCTION web.f_foto_aviso(varchar, integer);
    DROP FUNCTION web.f_foto_aviso_asociar(integer, varchar, varchar);
    ALTER TABLE web.avisos DROP COLUMN foto_archivo, DROP COLUMN foto_tipo;
  `);
};
