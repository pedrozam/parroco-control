// Genera el par de claves Ed25519 de las licencias de las instalaciones locales.
// - La privada firma las licencias: va SÓLO en el .env del servidor central (LICENCIA_CLAVE_PRIVADA). Nunca en git.
// - La pública verifica: se copia en backend/src/config/licencia.js y viaja dentro de cada instalación.
// Uso: node scripts/generar-claves-licencia.mjs <carpeta-de-salida>
// Cambiar el par invalida todas las licencias emitidas: las instalaciones necesitan una versión con la pública nueva.
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const carpeta = process.argv[2];
if (!carpeta) {
  console.error('Indique la carpeta de salida, fuera del repositorio.');
  process.exit(1);
}
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const privada = privateKey.export({ type: 'pkcs8', format: 'pem' });
const publica = publicKey.export({ type: 'spki', format: 'pem' });
mkdirSync(carpeta, { recursive: true });
writeFileSync(path.join(carpeta, 'licencia-privada.pem'), privada, { mode: 0o600 });
writeFileSync(path.join(carpeta, 'licencia-publica.pem'), publica);
writeFileSync(path.join(carpeta, 'LICENCIA_CLAVE_PRIVADA.env'), `LICENCIA_CLAVE_PRIVADA=${Buffer.from(privada).toString('base64')}\n`, { mode: 0o600 });
console.log(`Listo. La pública (para backend/src/config/licencia.js):\n${publica}`);
console.log(`La privada quedó en ${carpeta}: agregue el contenido de LICENCIA_CLAVE_PRIVADA.env al .env del servidor central.`);
