<template>
  <div class="space-y-3">
    <PcPersonaPicker v-model="idPersona" :etiqueta="etiqueta" :nombre-inicial="nombre || null" :deshabilitar="deshabilitar" @update:model-value="alElegir" />
    <PcInput v-if="conTexto && !idPersona" v-model="nombre" :etiqueta="`${etiqueta}, ${textoAyuda}`" :deshabilitado="deshabilitar" />
  </div>
</template>

<script setup>
// La persona se busca entre los feligreses y llena sola su nombre y celular.
import { api } from '@/services/api';

const idPersona = defineModel('idPersona', { type: Number, default: null });
const nombre = defineModel('nombre', { type: String, default: '' });
const celular = defineModel('celular', { type: String, default: '' });

defineProps({
  etiqueta: { type: String, default: 'Solicitante' },
  deshabilitar: { type: Boolean, default: false },
  conTexto: { type: Boolean, default: true },
  textoAyuda: { type: String, default: 'si no está registrado' },
});

const alElegir = async (id) => {
  if (!id) {
    nombre.value = '';
    return;
  }
  const p = await api.get(`/personas/${id}`);
  nombre.value = [p.nombres, p.primer_apellido, p.segundo_apellido].filter(Boolean).join(' ');
  if (p.celular) celular.value = p.celular;
};
</script>
