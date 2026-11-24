<template>
  <div class="space-y-4">
    <PcInput v-model="titulo" etiqueta="Título" ayuda="Se lee debajo del video y en los lectores de pantalla" requerido />
    <PcSelect v-model="seccion" etiqueta="Sección del portal" :opciones="SECCIONES" :buscable="false" requerido @update:model-value="(v) => { if (v !== 'MODULOS') idModulo = null; }" />
    <PcSelect v-if="seccion === 'MODULOS'" v-model="idModulo" etiqueta="Tarjeta del módulo" :opciones="modulos.map((m) => ({ id: m.id, nombre: m.nombre }))"
      ayuda="Escriba para buscar el módulo" requerido />
  </div>
</template>

<script setup>
// Título y lugar de un video del portal: la sección y, si es la de los módulos, la tarjeta. Igual al subir y al editar.
defineProps({ modulos: { type: Array, default: () => [] } });
const titulo = defineModel('titulo', { type: String, default: '' });
const seccion = defineModel('seccion', { type: String, default: null });
const idModulo = defineModel('idModulo', { type: Number, default: null });
const SECCIONES = [{ id: 'QUE_ES', nombre: '¿Qué es Párroco Control?' }, { id: 'MODULOS', nombre: 'Todo lo que administra una parroquia' }];
</script>
