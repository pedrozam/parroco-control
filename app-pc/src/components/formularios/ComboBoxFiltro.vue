<template>
  <q-select
    dense
    filled
    clearable
    v-model="valorComputed"
    use-input
    input-debounce="0"
    @filter="filterFn"
    :options="options"
    :label="etiqueta"
    option-value="id"
    option-label="value"
    emit-value
    map-options
    no-error-icon
    :use-chips="multiple"
    @update:model-value="emit('actualizar')"
    :rules="validacion"
    :disable="deshabilitar"
    :multiple="multiple"

  >
  </q-select>
</template>

<script setup>
import { computed, ref, toRefs } from "vue";

const props = defineProps({
  valor: Number,
  datos: Array,
  validacion: Array,
  etiqueta: String,
  deshabilitar: {
    type: Boolean,
    default: false,
  },
  multiple: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(["update:valor", "actualizar"]);

const { valor, datos, validacion } = toRefs(props);

const valorComputed = computed({
  get: () => valor.value,
  set: (val) => emit("update:valor", val),
});

const options = ref(datos.value);
const filterFn = (val, update) => {
  if (val === "") {
    update(() => {
      options.value = datos.value;
    });
  }
  update(() => {
    const needle = val.toLowerCase();
    options.value = datos.value.filter((v) => {
      //console.log(v);
      return v.value.toLowerCase().indexOf(needle) > -1;
    });
  });
};
</script>
