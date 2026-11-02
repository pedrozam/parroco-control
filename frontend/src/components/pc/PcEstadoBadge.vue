<template>
  <span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium" :class="tonos[tono] ?? tonos.neutro">
    <span class="size-1.5 rounded-full bg-current" />
    {{ texto }}
  </span>
</template>

<script setup>
// El texto y el tono vienen de wf_estados.
defineProps({
  texto: { type: String, required: true },
  tono: { type: String, default: 'neutro' },
});

const tonos = {
  neutro: 'bg-hover text-suave',
  exito: 'bg-exito/15 text-exito',
  alerta: 'bg-alerta/15 text-alerta',
  peligro: 'bg-peligro/15 text-peligro',
  info: 'bg-info/15 text-info',
};
</script>
