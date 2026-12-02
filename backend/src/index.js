import { app } from './app.js';
import { env } from './config/env.js';
import { iniciarRotaciones, procesarRotaciones } from './jobs/rotacionClaves.js';
import { iniciarMisas } from './jobs/misas.js';
import { iniciarRecordatorios } from './jobs/suscripciones.js';
import { iniciarGoogle } from './jobs/google.js';
import { iniciarCampanas } from './jobs/campanas.js';
import { iniciarPeregrinaciones } from './jobs/peregrinaciones.js';
import { iniciarDepuracion } from './jobs/auditoria.js';
import { iniciarAvisos } from './jobs/avisos.js';
import { iniciarFotosWeb } from './jobs/web.js';
import { licencia } from './config/licencia.js';
import { iniciarInstalacion, renovarSiHaceFalta } from './utils/instalacionLocal.js';
import { limpiarVideosHuerfanos } from './utils/videos.js';
import { limpiarImagenesHuerfanas } from './utils/imagenesPortal.js';

app.listen(env.puerto, () => {
  console.log(`API de Párroco Control en el puerto ${env.puerto}`);
  iniciarRotaciones();
  procesarRotaciones();
  iniciarMisas();
  iniciarRecordatorios();
  iniciarGoogle();
  iniciarCampanas();
  iniciarPeregrinaciones();
  iniciarDepuracion();
  iniciarAvisos();
  iniciarFotosWeb();
  limpiarVideosHuerfanos().catch((e) => console.error(`Limpieza de videos: ${e.message}`));
  limpiarImagenesHuerfanas().catch((e) => console.error(`Limpieza de fotos del portal: ${e.message}`));
  // Instalación local: su código, y la renovación por internet cuando se acerca el vencimiento.
  if (licencia.modoLocal) {
    iniciarInstalacion().then((c) => console.log(`Instalación local. Código: ${c}`)).then(renovarSiHaceFalta).catch((e) => console.error('Instalación local:', e.message));
    setInterval(renovarSiHaceFalta, 24 * 60 * 60 * 1000).unref();
  }
});
