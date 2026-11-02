// Fase 1 (8/9): clasificadores que los módulos siguientes consumen.
//
// Los atributos de TIPO_SACRAMENTO gobiernan la Fase 4 sin condicionales fijos en el código:
//   a_domicilio            se puede solicitar fuera del templo, con dirección o ubicación
//   permite_emergencia     admite solicitud de emergencia con certificado provisional
//   registro_por_persona   false en Reconciliación: por el secreto de confesión sólo hay horarios
//   ministros              quién puede administrarlo o llevarlo
//
// La comunión a domicilio la lleva el sacerdote o una persona autorizada por la parroquia.
export const shorthands = undefined;

const GRUPOS = {
  TIPO_SACRAMENTO: ['Tipos de sacramento', false, [
    ['BAUTISMO', 'Bautismo', { a_domicilio: true, permite_emergencia: true, registro_por_persona: true, ministros: ['SACERDOTE', 'DIACONO'] }],
    ['PRIMERA_COMUNION', 'Primera Comunión', { a_domicilio: false, permite_emergencia: false, registro_por_persona: true, ministros: ['SACERDOTE'] }],
    ['CONFIRMACION', 'Confirmación', { a_domicilio: false, permite_emergencia: false, registro_por_persona: true, ministros: ['OBISPO', 'SACERDOTE'] }],
    ['MATRIMONIO', 'Matrimonio', { a_domicilio: true, permite_emergencia: false, registro_por_persona: true, ministros: ['SACERDOTE', 'DIACONO'] }],
    ['UNCION_ENFERMOS', 'Unción de los enfermos', { a_domicilio: true, permite_emergencia: true, registro_por_persona: true, ministros: ['SACERDOTE'] }],
    ['RECONCILIACION', 'Reconciliación', { a_domicilio: false, permite_emergencia: false, registro_por_persona: false, ministros: ['SACERDOTE'] }],
    ['COMUNION_DOMICILIO', 'Comunión a domicilio', { a_domicilio: true, permite_emergencia: false, registro_por_persona: true, ministros: ['SACERDOTE', 'PERSONA_AUTORIZADA'] }],
  ]],
  TIPO_DOCUMENTO: ['Tipos de documento de identificación', false, [
    ['CERT_NACIMIENTO', 'Certificado de nacimiento', {}],
    ['CI_NACIONAL', 'Cédula de identidad', {}],
    ['CI_EXTRANJERO', 'Cédula de identidad de extranjero', {}],
  ]],
  SEXO: ['Sexo', false, [['F', 'Femenino', {}], ['M', 'Masculino', {}]]],
  MONEDA: ['Monedas', false, [['BOB', 'Boliviano', { simbolo: 'Bs', decimales: 2 }]]],
  TIPO_INTENCION_MISA: ['Tipos de intención de misa', true, [
    ['DIFUNTO', 'Difunto', {}],
    ['SALUD', 'Salud', {}],
    ['ACCION_GRACIAS', 'Acción de gracias', {}],
    ['CUMPLEANOS', 'Cumpleaños', {}],
    ['ANIVERSARIO_BODAS', 'Aniversario de bodas', {}],
  ]],
};

const q = (v) => `'${String(v).replace(/'/g, "''")}'`;

export const up = (pgm) => {
  for (const [grupo, [nombre, configurable, valores]] of Object.entries(GRUPOS)) {
    pgm.sql(`INSERT INTO parametricas.par_clasificador (codigo, nombre, configurable_parroquia, transaccion)
             VALUES (${q(grupo)}, ${q(nombre)}, ${configurable}, 'CREAR_CLASIFICADOR');`);
    valores.forEach(([codigo, nom, atributos], i) => {
      pgm.sql(`INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, transaccion)
               SELECT id_clasificador, ${q(codigo)}, ${q(nom)}, ${i + 1}, ${q(JSON.stringify(atributos))}::jsonb, 'CREAR_CLASIFICADOR'
                 FROM parametricas.par_clasificador WHERE codigo = ${q(grupo)} AND id_padre IS NULL;`);
    });
  }
};

export const down = (pgm) => {
  const lista = Object.keys(GRUPOS).map(q).join(', ');
  pgm.sql(`
    DELETE FROM parametricas.par_clasificador WHERE id_padre IN (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo IN (${lista}) AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo IN (${lista}) AND id_padre IS NULL;
  `);
};
