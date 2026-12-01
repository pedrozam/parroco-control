<template>
  <nav class="mb-5 flex overflow-x-auto rounded-xl border border-borde p-1 sm:w-fit" aria-label="Ayuda y soporte">
    <RouterLink v-for="t in pestanas" :key="t.ruta" :to="t.ruta" class="flex min-h-9 shrink-0 flex-1 items-center justify-center rounded-lg px-4 text-sm font-medium whitespace-nowrap"
                :class="activa(t) ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" :aria-current="activa(t) ? 'page' : undefined">{{ t.nombre }}</RouterLink>
  </nav>
</template>

<script setup>
// Artículos, manuales y tickets: los tickets se piden dentro de una parroquia o movimiento.
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useSesion } from '@/stores/sesion';

const route = useRoute();
const sesion = useSesion();
const pestanas = computed(() => [
  { ruta: '/ayuda', nombre: 'Artículos' },
  { ruta: '/manuales', nombre: 'Manuales y documentos' },
  ...(sesion.idParroquia ? [{ ruta: '/ayuda/tickets', nombre: 'Mis tickets' }] : []),
]);
const activa = (t) => (t.ruta === '/ayuda' ? route.path === '/ayuda' : route.path.startsWith(t.ruta));
</script>
