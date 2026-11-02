<template>
  <header class="animate-fade-in-up animate-duration-300 mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
    <div class="min-w-0">
      <h1 class="text-2xl font-semibold sm:text-3xl">{{ titulo }}</h1>
      <p v-if="descripcion" class="mt-1 text-sm text-suave sm:text-base">{{ descripcion }}</p>
    </div>
    <div v-if="$slots.default" class="flex shrink-0 gap-2"><slot /></div>
  </header>
</template>

<script setup>
defineProps({
  titulo: { type: String, required: true },
  descripcion: { type: String, default: null },
});
</script>
