<template>
  <!-- Lugar de una misa o de un horario: un templo o capilla, o un salón de la parroquia en lugar del templo. Con
       Inmuebles y activos el salón se elige de los ambientes; sin el módulo se escribe su nombre. -->
  <div class="space-y-3">
    <div class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Lugar">
      <button v-for="l in LUGARES" :key="l.id" type="button" role="radio" :aria-checked="donde === l.id" class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium"
              :class="donde === l.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="donde = l.id">{{ l.nombre }}</button>
    </div>
    <template v-if="donde === 'TEMPLO'">
      <PcSelect v-model="templo" etiqueta="Templo o capilla" :opciones="parametros.templos ?? []" mostrar-descripcion :buscable="false" requerido />
      <PcIrModulo v-if="enlaces" ruta="/parroquia/templos?nuevo=1" texto="Agregar un templo o capilla" modulo="Misas e intenciones" />
    </template>
    <template v-else-if="parametros.inmuebles">
      <PcSelect v-model="ambiente" etiqueta="Salón" :opciones="opcionesAmbiente" mostrar-descripcion requerido />
      <p v-if="!opcionesAmbiente.length" class="text-sm text-suave">Todavía no hay salones, aulas ni otros ambientes registrados en sus inmuebles.</p>
      <PcIrModulo ruta="/bienes/inmuebles" texto="Agregar un salón en un inmueble" modulo="Inmuebles y activos" />
    </template>
    <PcInput v-else v-model="salon" etiqueta="Nombre del salón" ayuda="Por ejemplo, Salón parroquial" patron="^.{2,120}$" mensaje-patron="Entre 2 y 120 caracteres" requerido />
  </div>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  parametros: { type: Object, required: true },
  // Datos guardados, para no perder un salón que ya no está en la lista (dado de baja o sin el módulo).
  actual: { type: Object, default: null },
  enlaces: { type: Boolean, default: true },
});
const donde = defineModel('donde', { type: String, default: 'TEMPLO' });
const templo = defineModel('templo', { default: null });
const ambiente = defineModel('ambiente', { default: null });
const salon = defineModel('salon', { type: String, default: '' });

const LUGARES = [{ id: 'TEMPLO', nombre: 'Templo o capilla' }, { id: 'SALON', nombre: 'Salón' }];

const opcionesAmbiente = computed(() => {
  const lista = props.parametros.ambientes ?? [];
  const a = props.actual;
  if (a?.id_ambiente && !lista.some((x) => x.id === a.id_ambiente)) return [...lista, { id: a.id_ambiente, nombre: a.templo ?? 'Salón guardado', descripcion: 'ya no disponible' }];
  return lista;
});
</script>
