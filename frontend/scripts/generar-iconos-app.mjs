// Ícono y pantalla de inicio de la app de Android a partir del ícono de la PWA (public/icono-maskable-512.png, que ya
// trae el margen que Android recorta en círculo o cuadrado). @capacitor/assets parte de assets/logo.png
// (npm run app:iconos).
import { Resvg } from '@resvg/resvg-js';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const raiz = new URL('../', import.meta.url);
const png = readFileSync(new URL('public/icono-maskable-512.png', raiz)).toString('base64');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="512" height="512">
  <image width="512" height="512" xlink:href="data:image/png;base64,${png}"/></svg>`;
const assets = new URL('assets/', raiz);
mkdirSync(assets, { recursive: true });
const grande = new Resvg(svg, { fitTo: { mode: 'width', value: 1024 } }).render().asPng();
for (const nombre of ['logo.png', 'logo-dark.png']) {
  writeFileSync(new URL(nombre, assets), grande);
  console.log(`assets/${nombre}`);
}
