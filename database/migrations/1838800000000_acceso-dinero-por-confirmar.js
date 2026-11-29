// En la Contabilidad del Párroco Control, Inicio no debe mostrar "Dinero por confirmar" (la entrega de dinero entre
// cajas de una parroquia). La migración 1837800000000 lo ocultaba por su número (id_acceso 98), pero ese número sale de
// una secuencia: en una base nueva el acceso es otro (por ejemplo 18), así que se ocultaba el acceso equivocado.
// Ahora se identifica por su función de conteo, que es la misma en cualquier base.
export const shorthands = undefined;

const DE = 'd.id_acceso IN (98)';
const A = `d.funcion_contador = 'contabilidad.f_contar_por_confirmar'`;

const parche = (de, a) => `
    DO $parche$
    DECLARE d text := pg_get_functiondef('workflow.f_accesos_usuario()'::regprocedure);
    BEGIN
      IF position($t$${de}$t$ IN d) = 0 THEN RAISE EXCEPTION 'No se encontró el texto a cambiar en workflow.f_accesos_usuario()'; END IF;
      EXECUTE replace(d, $t$${de}$t$, $t$${a}$t$);
    END $parche$;`;

export const up = (pgm) => { pgm.sql(parche(DE, A)); };
export const down = (pgm) => { pgm.sql(parche(A, DE)); };
