<template>
  <main class="flex min-h-dvh items-center justify-center px-5 py-10">
    <form v-if="token" class="animate-fade-in-up animate-duration-300 w-full max-w-sm space-y-5" @submit.prevent="enviar">
      <RouterLink to="/" class="block" aria-label="Volver al sitio público"><PcLogo /></RouterLink>
      <div>
        <h1 class="text-3xl font-semibold">Contraseña nueva</h1>
        <p class="mt-1 text-sm text-suave">Al guardarla se cerrarán las sesiones abiertas de su cuenta.</p>
      </div>
      <PcInput v-model="nueva" etiqueta="Nueva contraseña" tipo="password" autocompletar="new-password" requerido />
      <PcInput v-model="confirmacion" etiqueta="Repita la nueva contraseña" tipo="password" autocompletar="new-password" requerido :error="distintas ? 'Las contraseñas no coinciden' : null" />
      <p v-if="error" class="rounded-xl bg-peligro/10 px-3 py-2.5 text-sm text-peligro" role="alert">{{ error }}</p>
      <PcBoton tipo="submit" bloque :cargando="cargando" :deshabilitado="distintas">Guardar</PcBoton>
      <PcBotonLimpiar bloque @click="limpiar" />
      <RouterLink to="/login" class="block py-2 text-center text-sm text-suave hover:text-acento">Volver a ingresar</RouterLink>
    </form>

    <div v-else class="animate-fade-in-up animate-duration-300 w-full max-w-sm space-y-5">
      <RouterLink to="/" class="block" aria-label="Volver al sitio público"><PcLogo /></RouterLink>
      <h1 class="text-3xl font-semibold">Enlace no válido</h1>
      <p class="text-sm text-suave">Este enlace no se puede usar. Pida uno nuevo desde "¿Olvidó su contraseña?".</p>
      <RouterLink to="/login" class="block py-2 text-sm text-acento">Ir a ingresar</RouterLink>
    </div>
  </main>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const route = useRoute();
const router = useRouter();
const sesion = useSesion();
const toasts = useToasts();

// El token se quita de la dirección para que no quede en el historial del navegador.
const token = ref(String(route.query.token ?? ''));
if (token.value) router.replace('/restablecer');

const nueva = ref('');
const confirmacion = ref('');
const error = ref('');
const cargando = ref(false);
const distintas = computed(() => Boolean(confirmacion.value) && nueva.value !== confirmacion.value);

const limpiar = () => {
  nueva.value = '';
  confirmacion.value = '';
  error.value = '';
};

const enviar = async () => {
  error.value = '';
  cargando.value = true;
  try {
    const { mensaje } = await api.post('/auth/restablecer', { token: token.value, nueva: nueva.value });
    // Las sesiones se cerraron también en este navegador, si había una.
    if (sesion.usuario) await sesion.salir();
    toasts.exito(mensaje);
    router.push('/login');
  } catch (e) {
    error.value = e.message;
  } finally {
    cargando.value = false;
  }
};
</script>
