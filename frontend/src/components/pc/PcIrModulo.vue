<template>
  <!-- Se abre en otra pestaña para no perder lo que se está llenando; al volver, el dato ya aparece en la lista. -->
  <a :href="ruta" target="_blank" rel="noopener" class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-acento hover:underline">
    <PcIcono nombre="add_circle" :tamano="18" />{{ texto }}<span class="font-normal text-suave">· {{ modulo }}</span><PcIcono nombre="open_in_new" :tamano="14" />
  </a>
</template>

<script setup>
// Acceso para registrar un dato que pertenece a otro módulo (un sacerdote en Clero, un templo en Misas e intenciones,
// un arancel en Configuración), sin mezclar las opciones de los módulos.
defineProps({
  ruta: { type: String, required: true },
  texto: { type: String, required: true },
  modulo: { type: String, required: true },
});
</script>
