<template>
  <PcSelect v-model="modelo" :etiqueta="etiqueta" :buscar="buscar" :iniciales="iniciales" ayuda="Escriba nombre o documento" />
</template>

<script setup>
import { computed } from 'vue';
import { api } from '@/services/api';

const modelo = defineModel({ type: Number, default: null });

const props = defineProps({
  etiqueta: { type: String, required: true },
  nombreInicial: { type: String, default: null }, // para mostrar la persona ya guardada sin buscarla
});

const iniciales = computed(() => (modelo.value && props.nombreInicial ? [{ id: modelo.value, nombre: props.nombreInicial }] : []));

const buscar = async (texto) => (await api.get(`/personas/buscar?buscar=${encodeURIComponent(texto)}`)).datos;
</script>
