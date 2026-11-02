<template>
  <label class="block">
    <span class="mb-1.5 block text-sm font-medium text-suave">{{ etiqueta }}<span v-if="requerido" class="text-peligro"> *</span></span>
    <span class="relative block">
      <PcIcono v-if="icono" :nombre="icono" class="absolute top-1/2 left-3 -translate-y-1/2 text-suave" />
      <input
        v-model="modelo"
        :type="tipoReal"
        :required="requerido"
        :disabled="deshabilitado"
        :autocomplete="autocompletar"
        :placeholder="ayuda"
        :inputmode="modoEntrada"
        class="min-h-11 w-full rounded-xl border border-borde bg-elevada px-3 text-base text-texto transition outline-none placeholder:text-suave/60 focus:border-acento disabled:opacity-50 sm:text-sm"
        :class="{ 'pl-10': icono, 'pr-11': tipo === 'password', 'border-peligro': error }"
      />
      <button
        v-if="tipo === 'password'"
        type="button"
        class="absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-suave hover:text-texto"
        :aria-label="visible ? 'Ocultar contraseña' : 'Mostrar contraseña'"
        @click="visible = !visible"
      >
        <PcIcono :nombre="visible ? 'visibility_off' : 'visibility'" />
      </button>
    </span>
    <span v-if="error" class="mt-1 block text-sm text-peligro">{{ error }}</span>
  </label>
</template>

<script setup>
import { computed, ref } from 'vue';

const modelo = defineModel({ type: [String, Number], default: '' });

const props = defineProps({
  etiqueta: { type: String, required: true },
  tipo: { type: String, default: 'text' },
  icono: { type: String, default: null },
  ayuda: { type: String, default: null },
  error: { type: String, default: null },
  autocompletar: { type: String, default: 'off' },
  modoEntrada: { type: String, default: null },
  requerido: { type: Boolean, default: false },
  deshabilitado: { type: Boolean, default: false },
});

const visible = ref(false);
const tipoReal = computed(() => (props.tipo === 'password' && visible.value ? 'text' : props.tipo));
</script>
