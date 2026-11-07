// El perfil Responsable de grupo registra y edita feligreses, como la secretaría: así puede sumar a su grupo a
// alguien que todavía no está en el registro. No elimina feligreses.
export const shorthands = undefined;

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado) VALUES ('RESPONSABLE_GRUPO', 'PERSONAS_GESTION', true)
    ON CONFLICT DO NOTHING;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DELETE FROM workflow.wf_perfiles_roles_parroquia WHERE perfil = 'RESPONSABLE_GRUPO' AND rol = 'PERSONAS_GESTION';
    DELETE FROM workflow.wf_perfiles_roles WHERE perfil = 'RESPONSABLE_GRUPO' AND rol = 'PERSONAS_GESTION';
  `);
};
