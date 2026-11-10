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
});
