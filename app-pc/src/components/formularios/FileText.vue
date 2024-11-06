<template>
  <q-file
    filled
    dense
    v-model="textComputed"
    lazy-rules
    :label="etiqueta"
    :rules="validacion"
    :accept="tipos"
  >
    <template v-if="textComputed" v-slot:append>
      <q-icon
        name="cancel"
        @click.stop.prevent="textComputed = null"
        class="cursor-pointer"
      />
    </template>
    <template v-slot:prepend>
      <q-icon name="attach_file" />
    </template>
  </q-file>
</template>

<script setup>
import { computed, toRefs } from "vue";

const props = defineProps({
  valor: {
    type: Blob,
  },
  validacion: Array,
  etiqueta: {
    type: String,
    default: "Cargar Documento (*)"
  },
  mascara: String,
  deshabilitar: {
    type: Boolean,
    default: false,
  },
  tipos : {
    type: String,
    default: ".doc, .docx, .xlsx, .xls, .png, .jpg, .jpeg, .pdf"
  }
});

const emit = defineEmits(["update:valor"]);

const { etiqueta, valor, validacion,  mascara, habilitado, tipos } =
  toRefs(props);

const textComputed = computed({
  get: () => valor.value,
  set: (val) => emit("update:valor", val),
});
</script>
