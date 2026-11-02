<template>
  <PcSelect v-model="modelo" :etiqueta="etiqueta" :requerido="requerido" :buscar="buscar" ayuda="Escriba el municipio o departamento" />
</template>

<script setup>
import { api } from '@/services/api';

const modelo = defineModel({ type: Number, default: null });

defineProps({
  etiqueta: { type: String, default: 'Municipio' },
  requerido: { type: Boolean, default: false },
});

const buscar = async (texto) => (await api.get(`/parametricas/territorios?buscar=${encodeURIComponent(texto)}`)).datos;
</script>
