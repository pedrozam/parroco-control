<template>
  <PcSelect v-model="modelo" :etiqueta="etiqueta" :requerido="requerido" :opciones="opciones" ayuda="Elija una opción" />
</template>

<script setup>
// Ningún clasificador se escribe en el código: basta indicar el grupo.
import { onMounted, ref } from 'vue';
import { api } from '@/services/api';

const modelo = defineModel({ type: [Number, Array], default: null });

const props = defineProps({
  grupo: { type: String, required: true },
  etiqueta: { type: String, required: true },
  requerido: { type: Boolean, default: false },
});

const opciones = ref([]);

onMounted(async () => {
  opciones.value = (await api.get(`/parametricas/clasificador/${props.grupo}`)).datos;
});
</script>
