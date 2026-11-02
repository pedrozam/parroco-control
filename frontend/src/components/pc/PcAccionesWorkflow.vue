<template>
  <div v-if="acciones.length" class="flex flex-wrap justify-end gap-2">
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
  </div>
  <span v-else class="text-sm text-suave">—</span>
</template>

<script setup>
// Las acciones llegan calculadas por workflow.f_acciones_disponibles: cada pantalla sólo reacciona
// a la que se elija, sin decidir permisos.
defineProps({ acciones: { type: Array, default: () => [] } });

const emit = defineEmits(['accion']);
</script>
