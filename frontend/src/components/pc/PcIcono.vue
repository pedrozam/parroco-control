<template>
  <span class="material-symbols-rounded select-none leading-none" :style="{ fontSize: `${tamano}px` }" aria-hidden="true">{{ nombre }}</span>
</template>

<script setup>
defineProps({
  nombre: { type: String, required: true },
  tamano: { type: Number, default: 20 },
});
</script>
