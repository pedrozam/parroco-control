<template>
  <div>
    <span class="mb-2 block text-sm font-medium text-suave">{{ etiqueta }}</span>
    <PinInputRoot v-model="digitos" otp type="number" :mask="oculto" class="flex justify-between gap-2" @complete="emit('completo', texto)">
      <PinInputInput
        v-for="(_, i) in largo"
        :key="i"
        :index="i"
        class="size-12 min-w-0 rounded-xl border border-borde bg-elevada text-center text-lg font-semibold text-texto outline-none focus:border-acento"
      />
    </PinInputRoot>
    <button v-if="digitos.length" type="button" class="mt-2 text-sm text-suave hover:text-texto" @click="modelo = ''">{{ oculto ? 'Borrar' : 'Borrar código' }}</button>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { PinInputInput, PinInputRoot } from 'reka-ui';

const modelo = defineModel({ type: String, default: '' });

const props = defineProps({
  etiqueta: { type: String, default: 'Código recibido por correo' },
  largo: { type: Number, default: 6 },
  oculto: { type: Boolean, default: false }, // para un PIN: no se ve lo que se escribe
});

const emit = defineEmits(['completo']);

const digitos = ref([]);
const texto = computed(() => digitos.value.join(''));

watch(texto, (v) => {
  modelo.value = v;
});

watch(modelo, (v) => {
  if (!v) digitos.value = [];
});
</script>
