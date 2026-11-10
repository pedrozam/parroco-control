<template>
  <PcDialog v-model="abierto" titulo="Confirmar y calificar" descripcion="Si el problema quedó resuelto, califique la atención: el ticket se cierra">
    <form id="form-calificar" class="space-y-4" @submit.prevent="emit('confirmar', { calificacion, comentario })">
      <fieldset>
        <legend class="mb-2 text-sm font-medium">¿Cómo fue la atención? <span class="text-peligro">*</span></legend>
        <div class="flex gap-1" role="radiogroup">
          <label v-for="n in 5" :key="n" class="cursor-pointer" :title="NOMBRES[n - 1]">
            <input v-model="calificacion" type="radio" name="calificacion" :value="n" class="peer sr-only" required />
            <span class="flex size-11 items-center justify-center rounded-xl peer-focus-visible:ring-2 peer-focus-visible:ring-acento" :class="n <= (calificacion ?? 0) ? 'text-alerta' : 'text-suave'">
              <PcIcono :nombre="n <= (calificacion ?? 0) ? 'star' : 'star_outline'" :tamano="30" />
              <span class="sr-only">{{ n }} de 5: {{ NOMBRES[n - 1] }}</span>
            </span>
          </label>
        </div>
        <p v-if="calificacion" class="mt-1 text-sm text-suave">{{ NOMBRES[calificacion - 1] }}</p>
      </fieldset>
      <PcTextarea v-model="comentario" etiqueta="Comentario (opcional)" :largo="500" :filas="3" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="calificacion = null; comentario = ''" />
      <PcBoton variante="secundario" @click="abierto = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-calificar" :cargando="cargando" :deshabilitado="!calificacion">Confirmar y cerrar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { ref, watch } from 'vue';

const NOMBRES = ['Mala', 'Regular', 'Buena', 'Muy buena', 'Excelente'];
const abierto = defineModel({ type: Boolean, default: false });
defineProps({ cargando: { type: Boolean, default: false } });
const emit = defineEmits(['confirmar']);
const calificacion = ref(null);
const comentario = ref('');
watch(abierto, (v) => { if (v) { calificacion.value = null; comentario.value = ''; } });
</script>
