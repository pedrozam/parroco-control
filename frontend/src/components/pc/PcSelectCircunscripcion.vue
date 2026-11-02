<template>
  <PcSelect v-model="modelo" :etiqueta="etiqueta" :requerido="requerido" :buscar="buscar" ayuda="Escriba la diócesis" />
</template>

<script setup>
import { api } from '@/services/api';

const modelo = defineModel({ type: [Number, Array], default: null });

defineProps({
  etiqueta: { type: String, default: 'Diócesis' },
  requerido: { type: Boolean, default: false },
});

const buscar = async (texto) => (await api.get(`/parametricas/circunscripciones?buscar=${encodeURIComponent(texto)}`)).datos;
</script>
