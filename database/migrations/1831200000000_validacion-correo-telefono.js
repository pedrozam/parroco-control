// Reglas de correo y teléfono en la base, las mismas de frontend/src/utils/validaciones.js.
//
// Teléfono: 8 dígitos que no inician en 0. El directorio par_sedes queda fuera: es una referencia
// importada, y la pantalla normaliza su teléfono al autocompletar. NOT VALID aplica la regla a lo nuevo
// sin bloquear el despliegue por un dato anterior.
export const shorthands = undefined;

const REGLAS = [
  ['workflow.wf_usuario', 'wf_usuario', 'correo', 'correo::text'],
  ['workflow.wf_usuario', 'wf_usuario', 'telefono', 'telefono'],
  ['parroquia.parroquias', 'parroquias', 'correo', 'correo'],
  ['parroquia.parroquias', 'parroquias', 'telefono', 'telefono'],
  ['empresa.solicitudes_contacto', 'solicitudes', 'correo', 'correo'],
  ['empresa.solicitudes_contacto', 'solicitudes', 'telefono', 'telefono'],
];

export const up = (pgm) => {
  pgm.sql(String.raw`
    CREATE FUNCTION parametricas.f_correo_valido(p_correo text) RETURNS boolean
    LANGUAGE sql IMMUTABLE AS $$ SELECT p_correo ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' $$;

    CREATE FUNCTION parametricas.f_telefono_valido(p_telefono text) RETURNS boolean
    LANGUAGE sql IMMUTABLE AS $$ SELECT p_telefono ~ '^[1-9][0-9]{7}$' $$;
  `);
  for (const [tabla, corto, campo, expresion] of REGLAS) {
    pgm.sql(`ALTER TABLE ${tabla} ADD CONSTRAINT ck_${corto}_${campo}
             CHECK (${expresion} IS NULL OR parametricas.f_${campo}_valido(${expresion})) NOT VALID;`);
  }
};

export const down = (pgm) => {
  for (const [tabla, corto, campo] of REGLAS) pgm.sql(`ALTER TABLE ${tabla} DROP CONSTRAINT ck_${corto}_${campo};`);
  pgm.sql(`DROP FUNCTION parametricas.f_telefono_valido(text), parametricas.f_correo_valido(text);`);
};
