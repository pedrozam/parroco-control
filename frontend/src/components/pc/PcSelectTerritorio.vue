<template>
  <PcSelect v-model="modelo" :etiqueta="etiqueta" :requerido="requerido" :buscar="buscar" ayuda="Escriba el municipio o departamento" />
</template>

<script setup>
import { api } from '@/services/api';

const modelo = defineModel({ type: [Number, Array], default: null });

const props = defineProps({
  etiqueta: { type: String, default: 'Municipio' },
  requerido: { type: Boolean, default: false },
  circunscripcion: { type: Number, default: null }, // muestra primero los municipios de su sede
});

const buscar = async (texto) => {
  const filtro = props.circunscripcion ? `&circunscripcion=${props.circunscripcion}` : '';
  return (await api.get(`/parametricas/territorios?buscar=${encodeURIComponent(texto)}${filtro}`)).datos;
};
</script>
