<template>
  <div>
    <div class="mb-1.5 flex justify-between text-sm">
      <span class="text-suave">{{ etiqueta }}</span>
      <span class="font-medium">{{ porcentaje }}%</span>
    </div>
    <div class="h-2 overflow-hidden rounded-full bg-hover" role="progressbar" :aria-valuenow="porcentaje" aria-valuemin="0" aria-valuemax="100">
      <div class="h-full rounded-full bg-acento transition-all duration-500" :style="{ width: `${porcentaje}%` }" />
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  etiqueta: { type: String, required: true },
  valor: { type: Number, required: true },
  total: { type: Number, required: true },
});

const porcentaje = computed(() => (props.total > 0 ? Math.min(100, Math.round((props.valor / props.total) * 100)) : 100));
</script>
