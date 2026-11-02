<template>
  <div class="animate-fade-in flex flex-col items-center rounded-2xl border border-dashed border-borde px-6 py-12 text-center">
    <PcIcono :nombre="icono" :tamano="36" class="text-suave" />
    <p class="mt-3 font-medium">{{ titulo }}</p>
    <div v-if="$slots.default" class="mt-4"><slot /></div>
  </div>
</template>

<script setup>
defineProps({
  icono: { type: String, default: 'inbox' },
  titulo: { type: String, required: true },
});
</script>
