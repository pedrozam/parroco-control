// Actualización de la app de Android, que no viene de una tienda.
//
// Revisa /descargas/version.json al abrir la app y al volver a ella (cada pocas horas). Si hay una versión más nueva, la
// descarga en segundo plano (el plugin nativo comprueba su huella y que sea Párroco Control) y, en un momento seguro (sin
// un diálogo abierto), abre el instalador de Android, que pide confirmar con un toque. La primera vez Android pide
// permitir que la app instale sus versiones nuevas: se explica y se abre ese ajuste.
// En la web y en la app instalada desde el navegador se actualiza sola con el service worker (vite-plugin-pwa).
import { reactive } from 'vue';
import { registerPlugin } from '@capacitor/core';
import { esApp, urlSitio } from '@/services/base';

const Actualizador = registerPlugin('Actualizador');

const REVISAR_CADA_MS = 4 * 60 * 60 * 1000;
const REOFRECER_CADA_MS = 12 * 60 * 60 * 1000;
const CLAVE_OFRECIDA = 'pc-actualizacion-ofrecida';

// fase: null | 'descargando' | 'lista' | 'permiso' | 'instalando'
export const actualizacion = reactive({ fase: null, version: null, progreso: 0 });

let ultimaRevision = 0;
let enCurso = false;
let descargada = null; // { ruta, version, codigo }

// Seguro = la app está a la vista y no hay un diálogo o formulario abierto (instalar cierra la app).
const momentoSeguro = () => document.visibilityState === 'visible' && !document.querySelector('[data-pc-dialogo]');
const esperarMomentoSeguro = () => new Promise((resolve) => {
  const revisar = () => (momentoSeguro() ? resolve() : setTimeout(revisar, 3000));
  revisar();
});

const leerOfrecida = () => { try { return JSON.parse(localStorage.getItem(CLAVE_OFRECIDA) ?? 'null'); } catch { return null; } };
const guardarOfrecida = (codigo) => { try { localStorage.setItem(CLAVE_OFRECIDA, JSON.stringify({ codigo, en: Date.now() })); } catch { /* opcional */ } };

const instalar = async () => {
  await esperarMomentoSeguro();
  const { permitido } = await Actualizador.puedeInstalar();
  if (!permitido) {
    actualizacion.fase = 'permiso';
    return;
  }
  actualizacion.fase = 'instalando';
  guardarOfrecida(descargada.codigo);
  await Actualizador.instalar({ ruta: descargada.ruta });
  // Si la persona cancela el instalador, la app sigue igual y se vuelve a ofrecer más tarde.
  setTimeout(() => { if (actualizacion.fase === 'instalando') actualizacion.fase = null; }, 5000);
};

// forzar: revisa aunque haya pasado poco desde la última vez (al abrir la app).
export const revisarActualizacion = async ({ forzar = false } = {}) => {
  if (!esApp() || enCurso || !navigator.onLine) return;
  if (!forzar && Date.now() - ultimaRevision < REVISAR_CADA_MS && !descargada) return;
  enCurso = true;
  ultimaRevision = Date.now();
  try {
    if (!descargada) {
      const r = await fetch(`${urlSitio('/descargas/version.json')}?t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) return;
      const remoto = await r.json();
      const local = await Actualizador.version();
      if (!(Number(remoto.codigo) > Number(local.codigo))) return;
      actualizacion.version = remoto.version;
      actualizacion.fase = 'descargando';
      actualizacion.progreso = 0;
      const oyente = await Actualizador.addListener('progreso', (e) => { actualizacion.progreso = e.porcentaje; });
      try {
        const d = await Actualizador.descargar({ url: urlSitio(`/descargas/parroco-control.apk?v=${remoto.codigo}`), sha256: remoto.sha256 ?? '', codigo: remoto.codigo });
        descargada = { ...d, codigo: remoto.codigo };
      } finally {
        oyente.remove();
      }
    }
    // Si ya se ofreció y la persona la canceló, se vuelve a ofrecer recién después de un rato.
    const ofrecida = leerOfrecida();
    if (ofrecida?.codigo === descargada.codigo && Date.now() - ofrecida.en < REOFRECER_CADA_MS) {
      actualizacion.fase = null;
      return;
    }
    actualizacion.fase = 'lista';
    await instalar();
  } catch (e) {
    console.warn('Actualización:', e?.message ?? e);
    actualizacion.fase = null;
  } finally {
    enCurso = false;
  }
};

// Para el aviso del permiso: abre el ajuste de Android y, al volver, instala.
export const abrirPermisoInstalar = () => Actualizador.abrirPermiso();
export const posponer = () => {
  actualizacion.fase = null;
  if (descargada) guardarOfrecida(descargada.codigo);
};

const alVolver = () => {
  if (document.visibilityState !== 'visible') return;
  if (actualizacion.fase === 'permiso' && descargada) {
    Actualizador.puedeInstalar().then(({ permitido }) => {
      if (!permitido) return;
      actualizacion.fase = 'lista'; // cierra el aviso del permiso antes de esperar el momento seguro
      instalar().catch(() => { actualizacion.fase = null; });
    });
    return;
  }
  revisarActualizacion();
};

export const iniciarActualizaciones = () => {
  if (!esApp()) return;
  setTimeout(() => revisarActualizacion({ forzar: true }), 8000);
  document.addEventListener('visibilitychange', alVolver);
};
