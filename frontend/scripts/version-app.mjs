// Sube la versión de la app de Android: versionName la que se indique y versionCode uno más.
// Uso: npm run app:version -- 1.1
import { readFileSync, writeFileSync } from 'node:fs';

const nombre = process.argv[2];
if (!/^\d+(\.\d+){0,2}$/.test(nombre ?? '')) {
  console.error('Indique la versión, por ejemplo: npm run app:version -- 1.1');
  process.exit(1);
}
const archivo = new URL('../android/app/build.gradle', import.meta.url);
let gradle = readFileSync(archivo, 'utf8');
const codigo = Number(gradle.match(/versionCode\s+(\d+)/)?.[1] ?? 0) + 1;
gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${codigo}`).replace(/versionName\s+"[^"]*"/, `versionName "${nombre}"`);
writeFileSync(archivo, gradle);
console.log(`Versión ${nombre} (código ${codigo})`);
