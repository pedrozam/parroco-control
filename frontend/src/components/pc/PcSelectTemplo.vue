<template>
  <div class="space-y-3">
    <PcSelect v-model="eleccion" :etiqueta="etiqueta" :opciones="opciones" mostrar-descripcion limpiable :buscable="false" ayuda="Elija el templo o capilla" :deshabilitar="deshabilitar" />
    <PcIrModulo v-if="!deshabilitar" ruta="/parroquia/templos?nuevo=1" texto="Agregar un templo o capilla" modulo="Misas e intenciones" />
    <PcInput v-if="eleccion === OTRO" v-model="lugar" :etiqueta="etiquetaOtro" :deshabilitado="deshabilitar" />
  </div>
</template>

<script setup>
// El lugar se elige de Templos y capillas. "Otro" permite escribirlo sólo si no está en el catálogo.
import { computed, onMounted, ref, watch } from 'vue';
import { api } from '@/services/api';

const OTRO = 0;

const idTemplo = defineModel('idTemplo', { type: Number, default: null });
const lugar = defineModel('lugar', { type: String, default: '' });

defineProps({
  etiqueta: { type: String, default: 'Lugar' },
  etiquetaOtro: { type: String, default: 'Otro lugar' },
  deshabilitar: { type: Boolean, default: false },
});

const templos = ref([]);
const opciones = computed(() => [...templos.value, { id: OTRO, nombre: 'Otro lugar' }]);
const eleccion = ref(null);

const sincronizar = () => {
  eleccion.value = idTemplo.value ?? (lugar.value ? OTRO : null);
};

watch(eleccion, (v) => {
  idTemplo.value = v && v !== OTRO ? v : null;
  if (v !== OTRO) lugar.value = v ? (templos.value.find((t) => t.id === v)?.nombre ?? '') : '';
});
watch([idTemplo, lugar], () => {
  if (idTemplo.value !== (eleccion.value === OTRO ? null : eleccion.value) || (!idTemplo.value && lugar.value && eleccion.value !== OTRO)) sincronizar();
});

onMounted(async () => {
  templos.value = (await api.get('/misas/parametros')).templos;
  sincronizar();
});
</script>
