<template>
  <div class="grid gap-3 sm:grid-cols-2">
    <PcSelect v-model="precision" :etiqueta="`${etiqueta}: precisión`" :opciones="opciones" :buscable="false" ayuda="Elija una opción" />
    <PcFecha v-if="precision !== 'ANIO'" v-model="fecha" :etiqueta="etiqueta" :minimo="minimo" :maximo="maximo" />
    <label v-else class="block">
      <span class="mb-1.5 block text-sm font-medium text-suave">{{ etiqueta }}: año</span>
      <input
        v-model="anio"
        type="number"
        :min="minimo?.slice(0, 4)"
        :max="maximo?.slice(0, 4)"
        class="min-h-11 w-full rounded-xl border border-borde bg-elevada px-3 text-base text-texto outline-none focus:border-acento sm:text-sm"
      />
    </label>
  </div>
</template>

<script setup>
// Una fecha exacta, o sólo el año cuando es lo único que se conoce (se guarda como 1 de enero).
import { computed, onMounted, ref } from 'vue';
import { api } from '@/services/api';

const fecha = defineModel('fecha', { type: String, default: '' });
const precision = defineModel('precision', { type: String, default: 'EXACTA' });

defineProps({
  etiqueta: { type: String, required: true },
  minimo: { type: String, default: null },
  maximo: { type: String, default: null },
});

const opciones = ref([]);

const anio = computed({
  get: () => fecha.value?.slice(0, 4) ?? '',
  set: (v) => {
    fecha.value = v ? `${String(v).padStart(4, '0')}-01-01` : '';
  },
});

onMounted(async () => {
  const { datos } = await api.get('/parametricas/clasificador/PRECISION_FECHA');
  opciones.value = datos.map((d) => ({ id: d.codigo, nombre: d.nombre }));
});
</script>
