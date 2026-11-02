<template>
  <main class="grid min-h-dvh lg:grid-cols-2">
    <section class="relative hidden overflow-hidden bg-superficie lg:flex lg:flex-col lg:justify-end lg:p-14">
      <div class="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,color-mix(in_srgb,var(--pc-acento)_16%,transparent),transparent_60%)]" />
      <div class="animate-fade-in-up relative max-w-md">
        <img src="/icono.svg" alt="" class="mb-6 size-14" />
        <h2 class="text-4xl leading-tight font-semibold">La vida de tu parroquia, en orden y al alcance.</h2>
        <p class="mt-4 text-suave">Sacramentos, misas, contabilidad y comunidad en un solo lugar.</p>
      </div>
    </section>

    <section class="flex items-center justify-center px-5 py-10">
      <form class="animate-fade-in-up animate-duration-300 w-full max-w-sm space-y-5" @submit.prevent="enviar">
        <div class="lg:hidden"><img src="/icono.svg" alt="" class="size-12" /></div>
        <div>
          <h1 class="text-3xl font-semibold">Ingresar</h1>
          <p class="mt-1 text-sm text-suave">Use su correo y contraseña de Párroco Control.</p>
        </div>
        <PcInput v-model="correo" etiqueta="Correo electrónico" tipo="email" icono="mail" autocompletar="username" modo-entrada="email" requerido />
        <PcInput v-model="password" etiqueta="Contraseña" tipo="password" icono="lock" autocompletar="current-password" requerido />
        <p v-if="error" class="rounded-xl bg-peligro/10 px-3 py-2.5 text-sm text-peligro" role="alert">{{ error }}</p>
        <PcBoton tipo="submit" bloque :cargando="cargando">Ingresar</PcBoton>
      </form>
    </section>
    <PcThemeToggle class="fixed top-3 right-3" />
  </main>
</template>

<script setup>
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useSesion } from '@/stores/sesion';

const sesion = useSesion();
const router = useRouter();
const route = useRoute();

const correo = ref('');
const password = ref('');
const error = ref('');
const cargando = ref(false);

const enviar = async () => {
  error.value = '';
  cargando.value = true;
  try {
    await sesion.ingresar(correo.value, password.value);
    const volver = String(route.query.volver ?? '');
    router.push(volver.startsWith('/') && !volver.startsWith('//') ? volver : '/inicio');
  } catch (e) {
    error.value = e.message;
  } finally {
    cargando.value = false;
  }
};
</script>
