// Instalar Párroco Control según el equipo:
// - Android: descarga el APK publicado en /descargas (si todavía no hay, se instala como app del navegador).
// - Windows, Mac o Linux (Chrome o Edge): la instalación del navegador, que la deja como aplicación del sistema.
// - iPhone/iPad: Safari no permite instalar desde un botón; se explica «Compartir > Agregar a inicio».
// El aviso beforeinstallprompt llega una sola vez y temprano: se guarda desde el arranque (main.js importa este módulo).
import { reactive } from 'vue';
import { esApp, esAppInstalada } from './base';

export const instalacion = reactive({
  aviso: null, // evento beforeinstallprompt, para mostrar el instalador del navegador
  instalada: typeof window !== 'undefined' && esAppInstalada(),
});

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    instalacion.aviso = e;
  });
  window.addEventListener('appinstalled', () => {
    instalacion.instalada = true;
    instalacion.aviso = null;
  });
}

const ua = () => navigator.userAgent || '';
export const plataformaInstalacion = () => {
  if (esApp()) return 'app';
  if (/Android/i.test(ua())) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua()) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua()))) return 'ios';
  return 'escritorio';
};
export const navegador = () => (/Edg\//.test(ua()) ? 'Edge' : /Firefox\//.test(ua()) ? 'Firefox' : /Chrome\//.test(ua()) ? 'Chrome' : /Safari\//.test(ua()) ? 'Safari' : 'otro');

export const APK = '/descargas/parroco-control.apk';

/** Versión del APK publicada (o null si todavía no se subió ninguno). */
export const versionApk = async () => {
  try {
    const r = await fetch('/descargas/version.json', { cache: 'no-store' });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
};

/** Muestra el instalador del navegador. Devuelve true si la persona aceptó. */
export const instalarDelNavegador = async () => {
  const e = instalacion.aviso;
  if (!e) return false;
  e.prompt();
  const { outcome } = await e.userChoice.catch(() => ({ outcome: 'dismissed' }));
  instalacion.aviso = null;
  if (outcome === 'accepted') instalacion.instalada = true;
  return outcome === 'accepted';
};
