// La contabilidad de la empresa pasa a llamarse "Contabilidad del Párroco Control" (el lugar y el perfil).
// Ese lugar reusa los roles de contabilidad de las parroquias, y con ellos le llegaban opciones que no le corresponden:
// la empresa da el servicio, cobra por transferencia y no remite nada a la arquidiócesis. Allí se ocultan:
// - Arquidiócesis (colectas especiales y estipendio mensual que la parroquia remite).
// - Cajitas de diezmo, y Cajas y arqueo (la caja de la ventanilla parroquial).
// - Permisos: quién entra a esta contabilidad se decide en Administración > Usuarios con el perfil.
// - Reiniciar contabilidad: borraría los ingresos y gastos que entran solos.
// - En Inicio, "Dinero por confirmar", que es la entrega de dinero entre cajas de la parroquia.
export const shorthands = undefined;

const ANTES = 'Contabilidad de la empresa';
const AHORA = 'Contabilidad del Párroco Control';
// Cajitas de diezmo, Permisos, Cajas y arqueo, Reiniciar contabilidad y el grupo Arquidiócesis con sus opciones.
const MENUS = [52, 56, 57, 60, 61, 62, 63, 64];
const ACCESOS = [98];
const ES_EMPRESA = `parroquia.f_tipo_entidad(workflow.f_ctx_parroquia()) IS NOT DISTINCT FROM 'EMPRESA'`;

const CAMBIOS = [
  ['workflow.f_menu_usuario()',
    `descripcion, ruta, icono, orden FROM permitidos ORDER BY orden`,
    `descripcion, ruta, icono, orden FROM permitidos
       WHERE NOT (${ES_EMPRESA} AND nro_menu IN (${MENUS.join(', ')}))
       ORDER BY orden`],
  ['workflow.f_accesos_usuario()',
    `         ORDER BY d.orden, d.id_acceso\n`,
    `           AND NOT (${ES_EMPRESA} AND d.id_acceso IN (${ACCESOS.join(', ')}))
         ORDER BY d.orden, d.id_acceso\n`],
];

const parche = (firma, de, a) => `
    DO $parche$
    DECLARE d text := pg_get_functiondef('${firma}'::regprocedure);
    BEGIN
      IF position($t$${de}$t$ IN d) = 0 THEN RAISE EXCEPTION 'No se encontró el texto a cambiar en ${firma}'; END IF;
      EXECUTE replace(d, $t$${de}$t$, $t$${a}$t$);
    END $parche$;`;

const renombrar = (de, a) => `
    UPDATE parroquia.parroquias SET nombre = '${a}' WHERE tipo = 'EMPRESA' AND codigo = 'EMPRESA';
    UPDATE workflow.wf_perfiles SET descripcion = '${a}' WHERE perfil = 'CONTABILIDAD_EMPRESA' AND descripcion = '${de}';`;

export const up = (pgm) => {
  pgm.sql(renombrar(ANTES, AHORA));
  for (const [firma, de, a] of CAMBIOS) pgm.sql(parche(firma, de, a));
};

export const down = (pgm) => {
  for (const [firma, de, a] of CAMBIOS) pgm.sql(parche(firma, a, de));
  pgm.sql(renombrar(AHORA, ANTES));
};
