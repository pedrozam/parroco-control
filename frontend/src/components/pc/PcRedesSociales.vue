<template>
  <ul v-if="redes.length" class="flex flex-wrap gap-2" :aria-label="titulo">
    <li v-for="r in redes" :key="r.codigo ?? r.tipo">
      <a :href="r.url" target="_blank" rel="noopener noreferrer" :aria-label="`${r.red ?? r.nombre}: ${r.cuenta || r.url} (se abre en otra pestaña)`"
         class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-borde bg-superficie px-3 text-sm font-medium text-texto transition hover:border-acento hover:bg-hover">
        <PcRedIcono :codigo="r.codigo" :tamano="20" color />
        <span class="max-w-48 truncate">{{ r.cuenta || r.red || r.nombre }}</span>
      </a>
    </li>
  </ul>
</template>

<script setup>
// Botones de las redes sociales: logo de la red, nombre de la cuenta y enlace que se abre en otra pestaña.
defineProps({
  redes: { type: Array, default: () => [] },
  titulo: { type: String, default: 'Redes sociales' },
});
</script>
