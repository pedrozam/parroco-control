// Afiche de la página pública (2026-12-02): la empresa genera para cada parroquia un afiche para imprimir con la foto de
// portada, el logotipo, los horarios de misa, lo que se puede hacer en la página y un QR que lleva a ella.
export const shorthands = undefined;

export const up = (pgm) => {
  pgm.sql(`
    -- Datos del afiche de una parroquia, para la empresa (la ruta exige EMPRESA_ADMIN). Los horarios, pedidos y
    -- donaciones se toman de la página pública (web.f_pagina_publica), que son datos ya publicados.
    CREATE FUNCTION empresa.f_afiche(p_parroquia integer) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, web, workflow AS $$
      SELECT jsonb_build_object('id_parroquia', p.id_parroquia, 'nombre', p.nombre, 'direccion', p.direccion, 'telefono', p.telefono, 'correo', p.correo,
               'logo', p.logo, 'slug', w.slug,
               'foto', (SELECT jsonb_build_object('archivo', f.archivo, 'tipo', f.tipo) FROM web.fotos f
                         WHERE f.id_parroquia = p.id_parroquia AND f.id_galeria IS NULL ORDER BY f.orden, f.id_foto LIMIT 1))
        FROM parroquia.parroquias p JOIN web.paginas w ON w.id_parroquia = p.id_parroquia AND w.estado = 'ACTIVA'
       WHERE p.id_parroquia = p_parroquia AND workflow.f_ctx_es_empresa()
    $$;
  `);
};

export const down = (pgm) => {
  pgm.sql('DROP FUNCTION empresa.f_afiche(integer);');
};
