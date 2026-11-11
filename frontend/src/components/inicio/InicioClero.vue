<template>
  <section class="grid grid-cols-1 gap-3 sm:grid-cols-3">
    <RouterLink v-for="k in tarjetas" :key="k.t" :to="k.ruta" class="flex items-center gap-3 rounded-2xl border border-borde bg-superficie p-4 transition hover:bg-hover">
      <PcIcono :nombre="k.icono" :tamano="30" class="shrink-0 text-acento" />
      <span><span class="block text-2xl font-semibold">{{ k.n }}</span><span class="text-sm text-suave">{{ k.t }}</span></span>
    </RouterLink>
  </section>
</template>

<script setup>
// Lo que le asignaron al vicario o al diácono.
import { computed } from 'vue';

const props = defineProps({ d: { type: Object, required: true } });
const tarjetas = computed(() => [
  { t: 'Misas asignadas este mes', n: props.d.misas_mes, icono: 'church', ruta: '/agenda' },
  { t: 'Sacramentos en los próximos 30 días', n: props.d.sacramentos_proximos, icono: 'water_drop', ruta: '/agenda' },
  { t: 'Celebrados sin registrar la partida', n: props.d.por_registrar, icono: 'edit_document', ruta: '/sacramentos' },
]);
</script>
