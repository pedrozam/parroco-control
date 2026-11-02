<template>
  <button
    type="button"
    class="flex size-11 items-center justify-center rounded-xl text-suave transition hover:bg-hover hover:text-texto"
    :aria-label="tema === 'claro' ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'"
    @click="alternar"
  >
    <PcIcono :nombre="tema === 'claro' ? 'dark_mode' : 'light_mode'" />
  </button>
</template>

<script setup>
import { useTema } from '@/composables/useTema';

const { tema, alternar } = useTema();
</script>
