// Datos de contacto y texto del proyecto de grado que muestra el pie del sitio público.
export const shorthands = undefined;

const DATOS = [
  ['PORTAL_TELEFONO', '60140028', 'Teléfono de contacto del sitio público'],
  ['PORTAL_WHATSAPP', '59160140028', 'Número de WhatsApp con código de país'],
  ['PORTAL_PROYECTO_TITULO', 'Un proyecto de grado boliviano', 'Título de la información del proyecto'],
  ['PORTAL_PROYECTO_TEXTO', 'Párroco Control es parte del proyecto de grado de Pedro Zambrana Rivera, de la Universidad Salesiana de Bolivia. Nace para mejorar, automatizar y optimizar la administración y gestión de las parroquias de la Iglesia Católica en la ciudad de La Paz, y ayudarlas a atender mejor a sus feligreses.', 'Texto de la información del proyecto'],
];

const q = (v) => `'${String(v).replace(/'/g, "''")}'`;

export const up = (pgm) => {
  for (const [clave, valor, descripcion] of DATOS) {
    pgm.sql(`INSERT INTO parametricas.par_configuracion (clave, valor, descripcion) VALUES (${q(clave)}, ${q(valor)}, ${q(descripcion)});`);
  }
  pgm.sql(`
    CREATE FUNCTION parametricas.f_portal_configuracion() RETURNS jsonb
    LANGUAGE sql STABLE AS $$
      SELECT jsonb_object_agg(lower(replace(clave, 'PORTAL_', '')), valor)
        FROM parametricas.par_configuracion WHERE clave LIKE 'PORTAL\\_%'
    $$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DROP FUNCTION IF EXISTS parametricas.f_portal_configuracion();
    DELETE FROM parametricas.par_configuracion WHERE clave IN (${DATOS.map(([c]) => q(c)).join(', ')});
  `);
};
