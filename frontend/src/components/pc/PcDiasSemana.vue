<template>
  <fieldset>
    <legend class="mb-1.5 text-sm font-medium text-suave">{{ etiqueta }}<span v-if="requerido" class="text-peligro"> *</span></legend>
    <div class="grid grid-cols-4 gap-2 sm:grid-cols-7" :role="multiple ? 'group' : 'radiogroup'" :aria-label="etiqueta">
      <button v-for="d in dias" :key="d.id" type="button" :role="multiple ? 'checkbox' : 'radio'" :aria-checked="elegido(d.id)"
              class="min-h-11 rounded-xl border px-2 text-sm font-medium transition"
              :class="elegido(d.id) ? 'border-acento bg-acento/15 text-acento' : 'border-borde text-suave hover:bg-hover hover:text-texto'" @click="alternar(d.id)">
        {{ d.nombre }}
      </button>
    </div>
    <div v-if="multiple" class="mt-2 flex flex-wrap gap-2">
      <button type="button" class="min-h-9 rounded-lg px-3 text-sm font-semibold text-acento hover:bg-hover" @click="modelo = dias.map((d) => d.id)">Toda la semana</button>
      <button type="button" class="min-h-9 rounded-lg px-3 text-sm font-semibold text-acento hover:bg-hover" @click="modelo = dias.slice(0, 5).map((d) => d.id)">Lunes a viernes</button>
      <button type="button" class="min-h-9 rounded-lg px-3 text-sm font-semibold text-acento hover:bg-hover" @click="modelo = dias.slice(5).map((d) => d.id)">Fin de semana</button>
      <button v-if="modelo.length" type="button" class="min-h-9 rounded-lg px-3 text-sm text-suave hover:bg-hover" @click="modelo = []">Ninguno</button>
    </div>
  </fieldset>
</template>

<script setup>
// Días de la semana (clasificador DIA_SEMANA, de lunes a domingo) como botones a lo ancho. Con «multiple» el valor es una
// lista de ids y hay atajos para elegir varios días; sin él, un solo id.
import { onMounted, ref } from 'vue';
import { api } from '@/services/api';

const props = defineProps({
  etiqueta: { type: String, default: 'Días' },
  multiple: { type: Boolean, default: false },
  requerido: { type: Boolean, default: false },
});
const modelo = defineModel({ type: [Array, Number], default: null });

const dias = ref([]);
const elegido = (id) => (props.multiple ? (modelo.value ?? []).includes(id) : modelo.value === id);
const alternar = (id) => {
  if (!props.multiple) { modelo.value = id; return; }
  const lista = modelo.value ?? [];
  modelo.value = lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id].sort((a, b) => dias.value.findIndex((d) => d.id === a) - dias.value.findIndex((d) => d.id === b));
};

onMounted(async () => { dias.value = (await api.get('/parametricas/clasificador/DIA_SEMANA')).datos; });
</script>
