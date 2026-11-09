// Cambia PC_CLAVE_MAESTRA. Uso (ver docs/despliegue.md, "Cambiar la clave maestra"):
//   PC_CLAVE_MAESTRA=<actual> PC_CLAVE_MAESTRA_NUEVA=<nueva> node scripts/rotar-clave-maestra.mjs [--aplicar]
// Sin --aplicar sólo prueba: hace todo y lo deshace, para confirmar que la clave actual es la correcta.
// Con --aplicar guarda el cambio. Después hay que poner la nueva en el .env y reiniciar la API: hasta entonces la API
// no puede leer los datos cifrados.
import pg from 'pg';
import { rotarClaveMaestra } from '../src/utils/rotarClaveMaestra.js';

const vieja = process.env.PC_CLAVE_MAESTRA;
const nueva = process.env.PC_CLAVE_MAESTRA_NUEVA;
const aplicar = process.argv.includes('--aplicar');

const c = new pg.Client();
await c.connect();
try {
  await c.query('BEGIN');
  const r = await rotarClaveMaestra(c, vieja, nueva);
  await c.query(aplicar ? 'COMMIT' : 'ROLLBACK');
  console.log(`${aplicar ? 'Listo' : 'Prueba correcta (no se guardó nada)'}: ${r.claves} clave(s) de parroquia y ${r.google} permiso(s) de Google.`);
  if (aplicar) console.log('Ahora ponga la clave nueva en PC_CLAVE_MAESTRA del .env y reinicie la API.');
} catch (e) {
  await c.query('ROLLBACK').catch(() => {});
  console.error(`No se cambió nada: ${/wrong key|corrupt/i.test(e.message) ? 'la clave actual no es la correcta' : e.message}`);
  process.exitCode = 1;
} finally {
  await c.end();
}
