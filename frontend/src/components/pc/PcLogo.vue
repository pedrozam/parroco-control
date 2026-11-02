<template>
  <span class="inline-flex items-center gap-3">
    <img src="/img/marca/isotipo.png" alt="" :class="tamanoIcono" />
    <img v-if="letras" :src="tema === 'claro' ? '/img/marca/logo-letras-oscuro.png' : '/img/marca/logo-letras-claro.png'" alt="Párroco Control" :class="tamanoLetras" />
  </span>
</template>

<script setup>
import { computed } from 'vue';
import { useTema } from '@/composables/useTema';

const props = defineProps({
  letras: { type: Boolean, default: true },
  grande: { type: Boolean, default: false },
});

const { tema } = useTema();

const tamanoIcono = computed(() => (props.grande ? 'size-16' : 'size-10'));
const tamanoLetras = computed(() => (props.grande ? 'h-14 w-auto' : 'h-8 w-auto'));
</script>
