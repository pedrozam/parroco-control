import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { router } from './router';
import { registrarComponentes } from './components/pc';
// Guarda desde el arranque el aviso de instalación del navegador, que llega una sola vez.
import './services/instalar';
import { iniciarActualizaciones } from './services/actualizador';
import './css/app.css';

const app = createApp(App);
app.use(createPinia());
app.use(router);
registrarComponentes(app);
app.mount('#app');
iniciarActualizaciones();
