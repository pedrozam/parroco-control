// Feligreses (2026-12-02): la acción antigua «Eliminar» sólo daba de baja al feligrés (se podía restaurar) y se confundía
// con el «Eliminar» del párroco, que borra de verdad con copia. Pasa a llamarse «Dar de baja» y su estado «De baja».
export const shorthands = undefined;

export const up = (pgm) => {
  pgm.sql(`
    UPDATE workflow.wf_transacciones SET descripcion = 'Dar de baja', icono = 'person_off' WHERE tabla = 'PERSONAS' AND transaccion = 'ELIMINAR_PERSONA';
    UPDATE workflow.wf_transacciones SET descripcion = 'Dar de alta' WHERE tabla = 'PERSONAS' AND transaccion = 'RESTAURAR_PERSONA';
    UPDATE workflow.wf_estados SET descripcion = 'De baja' WHERE tabla = 'PERSONAS' AND estado = 'ELIMINADA';
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    UPDATE workflow.wf_transacciones SET descripcion = 'Eliminar', icono = 'delete' WHERE tabla = 'PERSONAS' AND transaccion = 'ELIMINAR_PERSONA';
    UPDATE workflow.wf_transacciones SET descripcion = 'Restaurar' WHERE tabla = 'PERSONAS' AND transaccion = 'RESTAURAR_PERSONA';
    UPDATE workflow.wf_estados SET descripcion = 'Eliminada' WHERE tabla = 'PERSONAS' AND estado = 'ELIMINADA';
  `);
};
