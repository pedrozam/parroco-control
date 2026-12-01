// Carta aval: el proyecto de grado conserva su título «…de la ciudad de La Paz» y el caso de estudio queda en dos
// parroquias (Nuestra Señora de Copacabana y El Salvador). Se cambian sólo esas dos líneas de la plantilla, si siguen
// como venían; el resto del texto, que la empresa puede haber editado, no se toca. Las cartas ya generadas no cambian.
export const shorthands = undefined;

const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const PARES = [
  ['PARROQUIAS CATÓLICAS DEL DEPARTAMENTO DE LA PAZ”', 'PARROQUIAS CATÓLICAS DE LA CIUDAD DE LA PAZ”'],
  ['CASO: PARROQUIAS NUESTRA SEÑORA DE COPACABANA, EL SALVADOR Y SAGRADA FAMILIA', 'CASO: PARROQUIAS NUESTRA SEÑORA DE COPACABANA Y EL SALVADOR'],
];

const cambiar = (pares) => `UPDATE empresa.carta_aval_plantilla SET texto = ${pares.reduce((t, [a, b]) => `replace(${t}, ${q(a)}, ${q(b)})`, 'texto')}`;

export const up = (pgm) => pgm.sql(cambiar(PARES));
export const down = (pgm) => pgm.sql(cambiar(PARES.map(([a, b]) => [b, a])));
