// Dirección del servidor. En la web es relativa (mismo dominio); en la app de Android viene de VITE_API_BASE
// (https://parrocontrol.pymsystems.com) y las peticiones salen por la capa nativa, con su propio manejo de cookies.
const BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/$/, '');

export const urlApi = (ruta) => `${BASE}/api${ruta}`;

// Dirección pública del sitio (en la app apunta al servidor; en la web, al mismo dominio).
export const urlSitio = (ruta) => `${BASE}${ruta}`;

/** true dentro de la app de Android (Capacitor). */
export const esApp = () => Boolean(window.Capacitor?.isNativePlatform?.());

/** true cuando se abrió como app instalada: la de Android o la instalada desde el navegador (Windows, Mac, iPhone). */
export const esAppInstalada = () => esApp()
  || Boolean(window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true);
