<template>
  <label class="block">
    <span class="mb-1.5 block text-sm font-medium text-suave">{{ etiqueta }}<span v-if="requerido" class="text-peligro"> *</span></span>
    <span class="relative block">
      <input
        v-model="modelo"
        type="date"
        :min="minimo"
        :max="maximo"
        :required="requerido"
        class="min-h-11 w-full rounded-xl border border-borde bg-elevada pr-10 pl-3 text-base text-texto outline-none focus:border-acento sm:text-sm"
      />
      <button v-if="modelo" type="button" class="absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-suave hover:text-texto" :aria-label="`Limpiar ${etiqueta}`" @click="modelo = ''">
        <PcIcono nombre="close" :tamano="18" />
      </button>
    </span>
    <span v-if="ayuda" class="mt-1 block text-xs text-suave">{{ ayuda }}</span>
  </label>
</template>

<script setup>
// `minimo` y `maximo` son obligatorios en la práctica: cada campo de fecha define sus límites con el usuario.
const modelo = defineModel({ type: String, default: '' });

defineProps({
  etiqueta: { type: String, required: true },
  minimo: { type: String, default: null },
  maximo: { type: String, default: null },
  ayuda: { type: String, default: null },
  requerido: { type: Boolean, default: false },
});
</script>
