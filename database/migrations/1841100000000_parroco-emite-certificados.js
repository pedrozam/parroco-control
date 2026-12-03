// El párroco también genera, concluye y anula certificados (2026-12-03). Antes sólo lo hacía la secretaría, y una parroquia
// sin secretaria no podía emitirlos: el perfil del párroco es titular y no se ajusta desde Perfiles.
export const shorthands = undefined;

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado) VALUES ('PARROCO', 'CERTIFICADOS_EMISION', true)
    ON CONFLICT (perfil, rol) DO UPDATE SET habilitado = true, estado_wf = 'ACTIVO';
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DELETE FROM workflow.wf_perfiles_roles_parroquia WHERE perfil = 'PARROCO' AND rol = 'CERTIFICADOS_EMISION';
    DELETE FROM workflow.wf_perfiles_roles WHERE perfil = 'PARROCO' AND rol = 'CERTIFICADOS_EMISION';
  `);
};
