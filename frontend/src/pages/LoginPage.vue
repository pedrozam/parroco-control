<template>
  <main class="grid min-h-dvh lg:grid-cols-2">
    <section class="relative hidden overflow-hidden bg-superficie lg:flex lg:flex-col lg:justify-end lg:p-14">
      <img v-if="fondo" :src="fondo" alt="" class="animate-fade-in absolute inset-0 size-full object-cover" />
      <div class="absolute inset-0 bg-gradient-to-t from-black/90 via-black/60 to-black/30" />
      <div class="animate-fade-in-up relative max-w-md text-[#e8f0f3]">
        <h2 class="text-4xl leading-tight font-semibold">La vida de tu parroquia, en orden y al alcance.</h2>
        <p class="mt-4 text-[#d3dfe4]">Sacramentos, misas, contabilidad y comunidad en un solo lugar.</p>
      </div>
    </section>

    <section class="flex items-center justify-center px-5 py-10">
      <!-- Segundo paso -->
      <form v-if="segundoPaso" class="animate-fade-in-up animate-duration-300 w-full max-w-sm space-y-5" @submit.prevent="enviarCodigo">
        <RouterLink to="/" class="block" aria-label="Volver al sitio público"><PcLogo /></RouterLink>
        <div>
          <h1 class="text-3xl font-semibold">Revise su correo</h1>
          <p class="mt-1 text-sm text-suave">Enviamos un código de 6 dígitos a {{ segundoPaso.correoOculto }}. Vence en {{ segundoPaso.minutos }} minutos.</p>
        </div>
        <PcInput v-model="codigo" etiqueta="Código" icono="pin" autocompletar="one-time-code" modo-entrada="numeric" requerido />
        <p v-if="error" class="rounded-xl bg-peligro/10 px-3 py-2.5 text-sm text-peligro" role="alert">{{ error }}</p>
        <p v-if="aviso" class="rounded-xl bg-superficie px-3 py-2.5 text-sm text-suave" role="status">{{ aviso }}</p>
        <PcBoton tipo="submit" bloque :cargando="cargando">Confirmar</PcBoton>
        <PcBoton variante="secundario" bloque :cargando="reenviando" @click="reenviar">Enviar otro código</PcBoton>
        <PcBotonLimpiar bloque @click="codigo = ''" />
        <button type="button" class="block w-full py-2 text-center text-sm text-suave hover:text-acento" @click="volverAlInicio">Volver a empezar</button>
      </form>

      <!-- Primer paso -->
      <form v-else class="animate-fade-in-up animate-duration-300 w-full max-w-sm space-y-5" @submit.prevent="enviar">
        <RouterLink to="/" class="block" aria-label="Volver al sitio público"><PcLogo /></RouterLink>
        <div>
          <h1 class="text-3xl font-semibold">Ingresar</h1>
          <p class="mt-1 text-sm text-suave">Use su correo y contraseña de Párroco Control.</p>
        </div>
        <PcInput v-model="correo" etiqueta="Correo electrónico" tipo="email" icono="mail" autocompletar="username" modo-entrada="email" requerido />
        <PcInput v-model="password" etiqueta="Contraseña" tipo="password" icono="lock" autocompletar="current-password" requerido />
        <p v-if="error" class="rounded-xl bg-peligro/10 px-3 py-2.5 text-sm text-peligro" role="alert">{{ error }}</p>
        <PcBoton tipo="submit" bloque :cargando="cargando">Ingresar</PcBoton>
        <PcBotonLimpiar bloque @click="limpiar" />
        <button type="button" class="block w-full py-2 text-center text-sm text-suave hover:text-acento" @click="abrirRecuperar">¿Olvidó su contraseña?</button>
        <template v-if="googleDisponible">
          <div class="flex items-center gap-3 text-xs text-suave"><span class="h-px flex-1 bg-borde" />o<span class="h-px flex-1 bg-borde" /></div>
          <PcBoton variante="secundario" bloque :cargando="yendoAGoogle" @click="irAGoogle">
            <svg viewBox="0 0 48 48" class="size-5 shrink-0" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.900 2.400 30.400 0 24 0 14.600 0 6.500 5.400 2.600 13.200l8 6.200C12.500 13.600 17.800 9.500 24 9.500z" />
              <path fill="#4285F4" d="M46.900 24.500c0-1.600-.1-3.100-.4-4.500H24v9h12.900c-.6 3-2.200 5.500-4.800 7.200l7.700 6c4.500-4.200 7.100-10.300 7.100-17.700z" />
              <path fill="#FBBC05" d="M10.600 28.600c-.5-1.400-.8-3-.8-4.600s.3-3.200.8-4.600l-8-6.200C.9 16.500 0 20.100 0 24s.9 7.500 2.600 10.800l8-6.200z" />
              <path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.400-4.900 2.300-8.200 2.300-6.200 0-11.500-4.100-13.400-9.900l-8 6.200C6.500 42.600 14.600 48 24 48z" />
            </svg>
            Ingresar con Google
          </PcBoton>
        </template>
      </form>
    </section>
    <PcThemeToggle class="fixed top-3 right-3" />

    <PcDialog v-model="dialogoRecuperar" titulo="Recuperar contraseña" descripcion="Le enviaremos un enlace a su correo para crear una contraseña nueva.">
      <form id="form-recuperar" class="space-y-4" @submit.prevent="recuperar">
        <PcInput v-model="correoRecuperar" etiqueta="Correo electrónico" tipo="email" icono="mail" autocompletar="username" requerido />
      </form>
      <template #pie>
        <PcBotonLimpiar class="sm:mr-auto" @click="correoRecuperar = ''" />
        <PcBoton variante="secundario" @click="dialogoRecuperar = false">Cancelar</PcBoton>
        <PcBoton tipo="submit" form="form-recuperar" :cargando="recuperando">Enviar enlace</PcBoton>
      </template>
    </PcDialog>
  </main>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/services/api';
import { esApp } from '@/services/base';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';
import { elegirFotos } from '@/utils/imagen';

// Fondo de la computadora (en el celular no se muestra): una de las fotos de «Inicio de sesión», al azar.
const fondo = ref(null);
if (window.matchMedia('(min-width: 1024px)').matches) {
  api.get('/publico/imagenes').catch(() => null).then((l) => { fondo.value = elegirFotos(l).INGRESO.src; });
}

const CLAVE_VOLVER = 'pc-login-volver';

const sesion = useSesion();
const toasts = useToasts();
const router = useRouter();
const route = useRoute();

const correo = ref('');
const password = ref('');
const codigo = ref('');
const error = ref('');
const aviso = ref('');
const cargando = ref(false);
const reenviando = ref(false);
const yendoAGoogle = ref(false);
const googleDisponible = ref(false);
const segundoPaso = ref(null);
const dialogoRecuperar = ref(false);
const correoRecuperar = ref('');
const recuperando = ref(false);

const limpiar = () => {
  correo.value = '';
  password.value = '';
  error.value = '';
};

const leerVolver = () => {
  try {
    const guardado = sessionStorage.getItem(CLAVE_VOLVER);
    sessionStorage.removeItem(CLAVE_VOLVER);
    return guardado;
  } catch {
    return null;
  }
};

const entrar = (destino = String(route.query.volver ?? '')) => {
  router.push(destino.startsWith('/') && !destino.startsWith('//') ? destino : '/inicio');
};

// Devuelve el destino que se recordó al salir hacia Google, para el segundo paso.
let destinoGoogle = null;
const seguir = (faltante) => {
  if (faltante) {
    segundoPaso.value = faltante;
    password.value = '';
    return;
  }
  entrar(destinoGoogle ?? undefined);
};

const enviar = async () => {
  error.value = '';
  cargando.value = true;
  try {
    seguir(await sesion.ingresar(correo.value, password.value));
  } catch (e) {
    error.value = e.message;
  } finally {
    cargando.value = false;
  }
};

const enviarCodigo = async () => {
  error.value = '';
  aviso.value = '';
  cargando.value = true;
  try {
    await sesion.confirmarCodigo(segundoPaso.value.desafio, codigo.value);
    entrar(destinoGoogle ?? undefined);
  } catch (e) {
    error.value = e.message;
    // El tiempo terminó: hay que repetir el primer paso.
    if (e.estado === 401) segundoPaso.value = null;
  } finally {
    cargando.value = false;
  }
};

const reenviar = async () => {
  error.value = '';
  aviso.value = '';
  reenviando.value = true;
  try {
    segundoPaso.value = await api.post('/auth/login/codigo/reenviar', { desafio: segundoPaso.value.desafio });
    aviso.value = 'Si no llega, revise el correo no deseado. Sólo vale el último código enviado.';
  } catch (e) {
    error.value = e.message;
    if (e.estado === 401) segundoPaso.value = null;
  } finally {
    reenviando.value = false;
  }
};

const volverAlInicio = () => {
  segundoPaso.value = null;
  codigo.value = '';
  error.value = '';
  aviso.value = '';
};

const abrirRecuperar = () => {
  correoRecuperar.value = correo.value;
  dialogoRecuperar.value = true;
};

const recuperar = async () => {
  recuperando.value = true;
  try {
    const { mensaje } = await api.post('/auth/recuperar', { correo: correoRecuperar.value });
    dialogoRecuperar.value = false;
    toasts.exito(mensaje);
  } catch (e) {
    toasts.error(e.message);
  } finally {
    recuperando.value = false;
  }
};

const irAGoogle = async () => {
  error.value = '';
  yendoAGoogle.value = true;
  try {
    const { url } = await api.get('/auth/google/url');
    try {
      sessionStorage.setItem(CLAVE_VOLVER, String(route.query.volver ?? ''));
    } catch {
      // Sin almacenamiento, al volver entra a la página de inicio.
    }
    window.location.assign(url);
  } catch (e) {
    error.value = e.message;
    yendoAGoogle.value = false;
  }
};

// Google vuelve a esta página con el código en la dirección.
const volverDeGoogle = async () => {
  const { code, state, error: rechazo } = route.query;
  if (!code && !rechazo) return;
  destinoGoogle = leerVolver();
  await router.replace('/login');
  if (rechazo) {
    if (rechazo !== 'access_denied') error.value = 'Google no pudo confirmar el ingreso. Vuelva a intentarlo';
    return;
  }
  cargando.value = true;
  try {
    seguir(await sesion.ingresarConGoogle(String(code), String(state ?? '')));
  } catch (e) {
    error.value = e.message;
  } finally {
    cargando.value = false;
  }
};

onMounted(() => {
  // En la app de Android Google volvería a la web y no a la app (falta su cliente de Android): sólo usuario y contraseña.
  if (!esApp()) api.get('/auth/opciones').then((o) => { googleDisponible.value = o.google; }).catch(() => {});
  volverDeGoogle();
});
</script>
