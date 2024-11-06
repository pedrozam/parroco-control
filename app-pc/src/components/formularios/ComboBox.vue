<template>
  <q-select
    dense
    filled
    v-model="valorComputed"
    :options="datos"
    :label="etiqueta"
    option-value="id"
    option-label="value"
    option-disable="inactive"
    emit-value
    :use-chips="multiple"
    map-options
    no-error-icon
    @update:model-value="emit('actualizar')"
    :rules="validacion"
    :multiple="multiple"
    :disable="disabled"
    :class="{ 'disabled': disabled }"

  >
  </q-select>
</template>

<script setup>
import { computed, toRefs } from "vue";

const props = defineProps({
  valor: {
    type: [Number, Array],
  },
  datos: Array,
  validacion: Array,
  etiqueta: String,
  multiple: {
    type: Boolean,
    default: false,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(["update:valor", "actualizar"]);

const { valor, datos, validacion, disabled } = toRefs(props);

const valorComputed = computed({
  get: () => valor.value,
  set: (val) => emit("update:valor", val),
});
</script>
