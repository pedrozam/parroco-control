<template>
  <div class="min-h-dvh overflow-x-clip">
    <header class="sticky top-0 z-30 border-b border-borde bg-fondo/85 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div class="mx-auto flex min-h-16 max-w-3xl items-center gap-2 px-4 sm:px-6">
        <RouterLink to="/" class="mr-auto" aria-label="Párroco Control, inicio"><PcLogo /></RouterLink>
        <PcThemeToggle />
      </div>
    </header>

    <main class="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <PcSkeleton v-if="cargando" class="h-96" />
      <PcEmptyState v-else-if="!datos" icono="privacy_tip" titulo="La política de privacidad no está disponible">
        <RouterLink to="/" class="font-semibold text-acento">Volver al inicio</RouterLink>
      </PcEmptyState>
      <article v-else>
        <h1 class="font-titulo text-3xl font-semibold sm:text-4xl">{{ datos.titulo }}</h1>
        <p class="mt-2 mb-8 text-sm text-suave">Versión {{ datos.version }} · vigente desde el {{ fecha(datos.publicada_en) }}</p>
        <PcTextoLegal :texto="datos.texto" />
      </article>
    </main>

    <footer class="border-t border-borde px-4 py-6 text-sm text-suave sm:px-6">
      <div class="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3">
        <span>© {{ new Date().getFullYear() }} {{ datos?.empresa ?? 'Párroco Control' }}</span>
        <RouterLink to="/" class="font-medium text-acento">Volver al inicio</RouterLink>
      </div>
    </footer>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { api } from '@/services/api';

const datos = ref(null);
const cargando = ref(true);
const fecha = (v) => new Date(v).toLocaleDateString('es-BO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/La_Paz' });

onMounted(async () => {
  document.title = 'Política de privacidad · Párroco Control';
  try {
    datos.value = await api.get('/publico/privacidad');
  } catch {
    datos.value = null;
  } finally {
    cargando.value = false;
  }
});
</script>
