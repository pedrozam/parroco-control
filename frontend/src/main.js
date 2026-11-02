import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { router } from './router';
import { registrarComponentes } from './components/pc';
import './css/app.css';

const app = createApp(App);
app.use(createPinia());
app.use(router);
registrarComponentes(app);
app.mount('#app');
