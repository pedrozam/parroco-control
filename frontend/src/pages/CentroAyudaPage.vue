<template>
  <div class="min-h-dvh overflow-x-clip">
    <header class="sticky top-0 z-30 border-b border-borde bg-fondo/85 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div class="mx-auto flex min-h-16 max-w-4xl items-center gap-2 px-4 sm:px-6">
        <RouterLink to="/" class="mr-auto" aria-label="Párroco Control, inicio"><PcLogo /></RouterLink>
        <RouterLink to="/login" class="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-acento">Ingresar</RouterLink>
        <PcThemeToggle />
      </div>
    </header>

    <main class="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <h1 class="font-titulo text-3xl font-semibold sm:text-4xl">Centro de ayuda</h1>
      <p class="mt-2 mb-6 text-suave">Respuestas a las preguntas frecuentes sobre Párroco Control. Si no encuentra lo que busca, use el botón de soporte.</p>
      <PcInput v-model="texto" etiqueta="¿Qué necesita saber?" icono="search" class="mb-6" />

      <PcSkeleton v-if="!lista" class="h-48" />
      <PcEmptyState v-else-if="!lista.length" icono="menu_book" :titulo="texto ? 'No encontramos artículos con esas palabras' : 'Todavía no hay artículos'">
        <p class="text-sm text-suave">Escríbanos con el botón de soporte y le responderemos.</p>
      </PcEmptyState>
      <ul v-else class="grid gap-3 md:grid-cols-2">
        <li v-for="x in lista" :key="x.id">
          <button type="button" class="h-full w-full rounded-2xl border border-borde bg-superficie p-4 text-left hover:bg-hover" @click="articulo = x.id">
            <b class="block">{{ x.titulo }}</b><span class="mt-1 block text-sm text-suave">{{ x.resumen }}</span>
          </button>
        </li>
      </ul>
    </main>

    <footer class="border-t border-borde px-4 py-6 text-sm text-suave sm:px-6">
      <div class="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3">
        <span>© {{ new Date().getFullYear() }} Párroco Control</span>
        <RouterLink to="/" class="font-medium text-acento">Volver al inicio</RouterLink>
      </div>
    </footer>
    <PcAyudaArticulo v-model="articulo" base="/publico/ayuda">Si necesita más ayuda, use el botón de soporte: le responderemos por correo.</PcAyudaArticulo>
    <PcSoporte />
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '@/services/api';

const route = useRoute();
const texto = ref(String(route.query.buscar ?? ''));
const lista = ref(null);
const articulo = ref(Number(route.query.articulo) || null);

let espera;
const buscar = async (registrar) => {
  lista.value = await api.get(`/publico/ayuda?${new URLSearchParams({ texto: texto.value, registrar: registrar ? '1' : '0' })}`).catch(() => []);
};
watch(texto, () => { clearTimeout(espera); espera = setTimeout(() => buscar(texto.value.trim().length >= 3), 900); });
onMounted(() => buscar(false));
</script>
