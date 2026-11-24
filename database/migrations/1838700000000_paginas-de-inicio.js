// Página de inicio de cada persona: la dirección pública (/p/<slug>) de las parroquias y movimientos donde trabaja.
//
// Quien trabaja en una parroquia, al cerrar sesión vuelve a la página de su parroquia y no al portal de la empresa; el
// navegador y la app de Android la recuerdan y la app abre ahí. La sesión trae el slug de cada lugar con esta función;
// sólo lo da si la página se puede abrir (la misma condición que web.f_pagina_publica: el lugar está activo).
export const shorthands = undefined;

export const up = (pgm) => {
  pgm.sql(`
    CREATE FUNCTION web.f_mis_paginas(p_id_usuario integer)
    RETURNS TABLE (id_parroquia integer, slug varchar)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, web, workflow, parroquia AS $$
      SELECT DISTINCT w.id_parroquia, w.slug
        FROM workflow.wf_perfiles_usuario pu
        JOIN web.paginas w ON w.id_parroquia = pu.id_parroquia
        JOIN parroquia.parroquias pa ON pa.id_parroquia = w.id_parroquia AND pa.estado = 'ACTIVA'
       WHERE pu.id_usuario = p_id_usuario AND pu.estado_wf = 'ACTIVO'
    $$;
    REVOKE ALL ON FUNCTION web.f_mis_paginas(integer) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION web.f_mis_paginas(integer) TO pc_app;
  `);
};

export const down = (pgm) => {
  pgm.sql('DROP FUNCTION web.f_mis_paginas(integer);');
};
