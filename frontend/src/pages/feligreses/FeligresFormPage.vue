<template>
  <PcFeligresDialog :key="route.params.id" :id-persona="esNuevo ? null : Number(route.params.id)" @update:model-value="cerrar" />
</template>

<script setup>
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useCerrarDialogo } from '@/composables/useCerrarDialogo';

const route = useRoute();
const cerrar = useCerrarDialogo('/feligreses');
const esNuevo = computed(() => route.params.id === 'nuevo');
</script>
