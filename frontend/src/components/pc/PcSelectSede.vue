<template>
  <div class="space-y-2">
    <PcSelect v-if="!otro" v-model="idSede" :etiqueta="etiqueta" :buscar="buscar" :iniciales="iniciales" limpiable ayuda="Escriba el nombre de la parroquia" @elegir="elegir" />
    <PcInput v-else v-model="modelo" :etiqueta="etiqueta" />
    <button type="button" class="text-sm text-acento hover:underline" @click="cambiar">{{ otro ? 'Elegir del directorio' : 'No está en la lista' }}</button>
  </div>
</template>

<script setup>
// Se elige del directorio de sedes y se guarda su nombre; si no está, se escribe.
import { computed, ref, watch } from 'vue';
import { api } from '@/services/api';

const modelo = defineModel({ type: String, default: '' });

defineProps({ etiqueta: { type: String, default: 'Parroquia' } });

const idSede = ref(null);
const otro = ref(false);
// Un nombre ya guardado se muestra como texto: no siempre coincide con el directorio actual.
watch(modelo, (v) => {
  if (v && !idSede.value) otro.value = true;
}, { immediate: true });

const iniciales = computed(() => (idSede.value && modelo.value ? [{ id: idSede.value, nombre: modelo.value }] : []));
const buscar = async (texto) => (await api.get(`/parametricas/sedes?buscar=${encodeURIComponent(texto)}`)).datos;

const elegir = (o) => {
  modelo.value = o?.nombre ?? '';
};

const cambiar = () => {
  otro.value = !otro.value;
  idSede.value = null;
  modelo.value = '';
};
</script>
