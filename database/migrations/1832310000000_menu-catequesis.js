// Corrige el menú de Catequesis.
//
// Se había asignado al rol INICIO para que lo vea cualquier usuario de la parroquia, porque un
// responsable de grupo puede tener cualquier perfil. Pero el superadministrador también tiene INICIO
// y en el ámbito de empresa veía el menú sin parroquia. Ahora lo da un rol propio de los perfiles
// parroquiales.
export const shorthands = undefined;

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES ('CATEQUESIS_RESPONSABLE', 'SACRAMENTOS', 'Ve sus grupos de catequesis y pasa lista');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol)
    SELECT perfil, 'CATEQUESIS_RESPONSABLE' FROM workflow.wf_perfiles WHERE ambito = 'PARROQUIA';
    UPDATE workflow.wf_roles_menu SET rol = 'CATEQUESIS_RESPONSABLE' WHERE rol = 'INICIO' AND nro_menu = 36;
    UPDATE workflow.wf_roles_transacciones SET rol = 'CATEQUESIS_RESPONSABLE'
     WHERE rol = 'INICIO' AND (tabla, transaccion) IN (('CURSOS', 'TOMAR_ASISTENCIA'), ('INSCRIPCIONES', 'APROBAR_CATEQUESIS'), ('INSCRIPCIONES', 'NO_APROBAR'));
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    UPDATE workflow.wf_roles_transacciones SET rol = 'INICIO' WHERE rol = 'CATEQUESIS_RESPONSABLE';
    UPDATE workflow.wf_roles_menu SET rol = 'INICIO' WHERE rol = 'CATEQUESIS_RESPONSABLE';
    DELETE FROM workflow.wf_perfiles_roles WHERE rol = 'CATEQUESIS_RESPONSABLE';
    DELETE FROM workflow.wf_roles WHERE rol = 'CATEQUESIS_RESPONSABLE';
  `);
};
