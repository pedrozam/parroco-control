<template>
  <header class="animate-fade-in-up animate-duration-300 mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
    <div class="flex min-w-0 items-start gap-3">
      <div class="min-w-0 flex-1">
        <h1 class="text-2xl font-semibold sm:text-3xl">{{ titulo }}</h1>
        <p v-if="descripcion" class="mt-1 text-sm text-suave sm:text-base">{{ descripcion }}</p>
      </div>
      <span v-if="conAyuda" class="sm:hidden"><PcAyudaPantalla /></span>
    </div>
    <div v-if="$slots.default || conAyuda" class="flex shrink-0 flex-wrap gap-2" :class="{ 'max-sm:hidden': !$slots.default }">
      <slot />
      <span v-if="conAyuda" class="max-sm:hidden"><PcAyudaPantalla /></span>
    </div>
  </header>
</template>

<script setup>
// Encabezado de cada página. Con sesión, trae el botón de ayuda de la pantalla.
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useSesion } from '@/stores/sesion';

defineProps({
  titulo: { type: String, required: true },
  descripcion: { type: String, default: null },
});
const route = useRoute();
const sesion = useSesion();
const conAyuda = computed(() => !!sesion.usuario && !route.meta.publica && !route.path.startsWith('/ayuda'));
</script>
