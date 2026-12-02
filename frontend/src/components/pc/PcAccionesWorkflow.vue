<template>
  <div v-if="acciones.length || borrable" class="flex flex-wrap justify-end gap-2">
    <PcBoton
      v-for="a in acciones"
      :key="a.transaccion"
      variante="secundario"
      :icono="a.icono"
      :aria-label="a.descripcion"
      @click="emit('accion', a)"
    >
      {{ a.descripcion }}
    </PcBoton>
    <PcEliminar v-if="borrable" :clave="eliminar.clave" :id="eliminar.id" :nombre="eliminar.nombre" @eliminado="emit('eliminado')" />
  </div>
  <span v-else class="text-sm text-suave">—</span>
</template>

<script setup>
// Las acciones llegan calculadas por workflow.f_acciones_disponibles: cada pantalla sólo reacciona
// a la que se elija, sin decidir permisos. Con «eliminar» ({ clave, id, nombre }) se agrega el botón para que el párroco
// borre el registro con copia de respaldo; la base decide si se puede.
import { computed } from 'vue';
import { useSesion } from '@/stores/sesion';

const props = defineProps({
  acciones: { type: Array, default: () => [] },
  eliminar: { type: Object, default: null },
});
const emit = defineEmits(['accion', 'eliminado']);

const sesion = useSesion();
const borrable = computed(() => Boolean(props.eliminar?.id) && sesion.puedeEliminar);
</script>
