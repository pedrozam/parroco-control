// La comunión a domicilio viene incluida en el plan base: deja de ser un módulo adicional con precio.
export const shorthands = undefined;

export const up = (pgm) => {
  pgm.sql(`UPDATE empresa.portal_modulos SET incluido_base = true, precio_mensual = 0 WHERE codigo = 'COMUNION';`);
};

export const down = (pgm) => {
  pgm.sql(`UPDATE empresa.portal_modulos SET incluido_base = false, precio_mensual = 30 WHERE codigo = 'COMUNION';`);
};
