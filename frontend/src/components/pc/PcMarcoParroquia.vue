<template>
  <div class="min-h-dvh overflow-x-clip" :style="colores">
    <header class="sticky top-0 z-30 border-b border-borde bg-fondo/85 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div class="mx-auto flex min-h-16 max-w-5xl items-center gap-2 px-4 sm:px-6">
        <RouterLink v-if="slug" :to="`/p/${slug}`" class="mr-auto min-w-0 truncate font-titulo text-lg font-semibold">{{ nombre || 'Parroquia' }}</RouterLink>
        <span v-else class="mr-auto font-titulo text-lg font-semibold">{{ nombre || 'Parroquia' }}</span>
        <PcThemeToggle />
      </div>
    </header>
    <main class="mx-auto max-w-5xl px-4 pt-6 pb-16 sm:px-6"><slot /></main>
    <footer class="border-t border-borde py-6 text-sm text-suave">
      <div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
        <span>Página hecha con <RouterLink to="/" class="font-medium text-acento">Párroco Control</RouterLink></span>
        <RouterLink to="/privacidad" class="inline-flex min-h-11 items-center text-acento">Política de privacidad</RouterLink>
      </div>
    </footer>
  </div>
</template>

<script setup>
// Cabecera, pie y colores de la página pública de una parroquia, para sus páginas internas.
import { computed } from 'vue';
import { useTema } from '@/composables/useTema';

const props = defineProps({ nombre: { type: String, default: '' }, slug: { type: String, default: '' }, paleta: { type: Object, default: null } });
const { tema } = useTema();
const colores = computed(() => {
  const c = props.paleta?.[tema.value === 'claro' ? 'claro' : 'oscuro'];
  return c ? { '--pc-acento': c.acento, '--pc-acento-fuerte': c.acento_fuerte, '--pc-sobre-acento': c.sobre_acento } : {};
});
</script>
