<template>
  <div class="space-y-4">
    <PcSelect v-model="lugar" etiqueta="Lugar del portal" :opciones="lugares.map((l) => ({ id: l.codigo, nombre: l.nombre, descripcion: l.descripcion }))" :buscable="false" requerido />
    <div>
      <PcInput v-model="descripcion" etiqueta="Descripción de la foto" ayuda="Por ejemplo, Templo colonial de piedra bajo un cielo azul" requerido />
      <p class="mt-1 text-xs text-suave">Qué se ve, en pocas palabras (de 3 a 160 letras). La leen quienes usan lector de pantalla.</p>
    </div>
  </div>
</template>

<script setup>
// Lugar y descripción de una foto del portal: igual al subir y al editar.
defineProps({ lugares: { type: Array, default: () => [] } });
const lugar = defineModel('lugar', { type: String, default: null });
const descripcion = defineModel('descripcion', { type: String, default: '' });
</script>
