<template>
  <label class="block">
    <span class="mb-1.5 block text-sm font-medium text-suave">{{ etiqueta }}<span v-if="requerido" class="text-peligro"> *</span></span>
    <span class="relative block">
      <textarea
        v-model="modelo"
        :rows="filas"
        :maxlength="largo"
        :required="requerido"
        class="w-full rounded-xl border border-borde bg-elevada py-2.5 pr-10 pl-3 text-base text-texto outline-none focus:border-acento sm:text-sm"
      />
      <button v-if="modelo" type="button" class="absolute top-1 right-1 flex size-9 items-center justify-center rounded-lg text-suave hover:text-texto" :aria-label="`Limpiar ${etiqueta}`" @click="modelo = ''">
        <PcIcono nombre="close" :tamano="18" />
      </button>
    </span>
  </label>
</template>

<script setup>
const modelo = defineModel({ type: String, default: '' });

defineProps({
  etiqueta: { type: String, required: true },
  filas: { type: Number, default: 3 },
  largo: { type: Number, default: 2000 },
  requerido: { type: Boolean, default: false },
});
</script>
