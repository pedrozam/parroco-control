// Deja el APK listo para subir al servidor: salida-apk/parroco-control.apk y salida-apk/version.json (versión, fecha y
// tamaño, que el portal muestra junto al botón Instalar). Usa el APK firmado si existe; si no, el de prueba.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';

const raiz = new URL('../', import.meta.url);
const gradle = readFileSync(new URL('android/app/build.gradle', raiz), 'utf8');
const version = gradle.match(/versionName\s+"([^"]*)"/)?.[1] ?? '1.0';
const codigo = Number(gradle.match(/versionCode\s+(\d+)/)?.[1] ?? 1);

const candidatos = ['android/app/build/outputs/apk/release/app-release.apk', 'android/app/build/outputs/apk/debug/app-debug.apk'];
const origen = candidatos.map((c) => new URL(c, raiz)).find((u) => existsSync(u));
if (!origen) {
  console.error('No hay APK: ejecute primero npm run app:apk');
  process.exit(1);
}
const salida = new URL('salida-apk/', raiz);
mkdirSync(salida, { recursive: true });
copyFileSync(origen, new URL('parroco-control.apk', salida));
const tamanoMb = Math.round((statSync(origen).size / 1048576) * 10) / 10;
// La app instalada compara "codigo" con el suyo para saber si hay versión nueva, y "sha256" con lo que descargó.
const sha256 = createHash('sha256').update(readFileSync(origen)).digest('hex');
writeFileSync(new URL('version.json', salida), `${JSON.stringify({ version, codigo, fecha: new Date().toISOString().slice(0, 10), tamano_mb: tamanoMb, sha256 }, null, 2)}\n`);
console.log(`salida-apk/parroco-control.apk (versión ${version}, código ${codigo}, ${tamanoMb} MB) y salida-apk/version.json`);
