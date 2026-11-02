<template>
  <div>
    <span class="mb-1.5 block text-sm font-medium text-suave">{{ etiqueta }}<span v-if="requerido" class="text-peligro"> *</span></span>
    <ComboboxRoot v-model="modelo" :ignore-filter="Boolean(buscar)" :by="(a, b) => a === b" open-on-click @update:open="abierto">
      <ComboboxAnchor class="flex min-h-11 w-full items-center rounded-xl border border-borde bg-elevada px-3 transition focus-within:border-acento">
        <ComboboxInput
          :key="refresco"
          class="w-full bg-transparent text-base text-texto outline-none placeholder:text-suave/60 sm:text-sm"
          :display-value="etiquetaDe"
          :placeholder="ayuda"
          @input="alEscribir"
        />
        <ComboboxTrigger class="flex size-8 items-center justify-center text-suave" aria-label="Abrir lista">
          <PcIcono nombre="expand_more" />
        </ComboboxTrigger>
      </ComboboxAnchor>
      <ComboboxPortal>
        <ComboboxContent
          position="popper"
          :side-offset="6"
          class="animate-fade-in animate-duration-150 z-50 max-h-72 w-(--reka-combobox-trigger-width) overflow-hidden rounded-xl border border-borde bg-elevada shadow-2xl"
        >
          <ComboboxViewport class="max-h-72 overflow-y-auto p-1">
            <ComboboxEmpty class="px-3 py-3 text-sm text-suave">{{ cargando ? 'Buscando…' : 'Sin resultados' }}</ComboboxEmpty>
            <ComboboxItem
              v-for="o in visibles"
              :key="o.id"
              :value="o.id"
              class="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-3 text-sm text-texto outline-none data-highlighted:bg-hover"
            >
              <span>{{ o.etiqueta ?? o.nombre }}</span>
              <ComboboxItemIndicator><PcIcono nombre="check" class="text-acento" /></ComboboxItemIndicator>
            </ComboboxItem>
          </ComboboxViewport>
        </ComboboxContent>
      </ComboboxPortal>
    </ComboboxRoot>
  </div>
</template>

<script setup>
// Combo único con búsqueda. Con `opciones` filtra en memoria; con `buscar` consulta al servidor, que
// es lo que usan territorio y circunscripciones.
import { computed, onMounted, ref, watch } from 'vue';
import {
  ComboboxAnchor, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxItemIndicator,
  ComboboxPortal, ComboboxRoot, ComboboxTrigger, ComboboxViewport,
} from 'reka-ui';

const modelo = defineModel({ type: [String, Number], default: null });

const props = defineProps({
  etiqueta: { type: String, required: true },
  opciones: { type: Array, default: () => [] },
  buscar: { type: Function, default: null },
  ayuda: { type: String, default: 'Escriba para buscar' },
  requerido: { type: Boolean, default: false },
});

const emit = defineEmits(['elegir']);

const remotas = ref([]);
const cargando = ref(false);
const elegida = ref(null);
const refresco = ref(0);
let temporizador;

const visibles = computed(() => (props.buscar ? remotas.value : props.opciones));

const etiquetaDe = (id) => {
  const o = visibles.value.find((v) => v.id === id) ?? (elegida.value?.id === id ? elegida.value : null);
  return o ? (o.etiqueta ?? o.nombre) : '';
};

const consultar = async (texto) => {
  cargando.value = true;
  try {
    remotas.value = await props.buscar(texto);
  } catch {
    remotas.value = [];
  } finally {
    cargando.value = false;
  }
};

// Las opciones llegan después que el valor: el campo se vuelve a montar para mostrar su etiqueta.
const cargarValorExterno = async () => {
  await consultar('');
  elegida.value = visibles.value.find((v) => v.id === modelo.value) ?? elegida.value;
  refresco.value += 1;
};

const alEscribir = (e) => {
  if (!props.buscar) return;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => consultar(e.target.value), 250);
};

const abierto = (valor) => {
  if (valor && props.buscar && !remotas.value.length) consultar('');
};

// El valor también puede cambiar desde fuera (autocompletado): si no está en la lista, se consulta.
watch(modelo, (id) => {
  const opcion = visibles.value.find((v) => v.id === id);
  if (opcion) {
    elegida.value = opcion;
    emit('elegir', opcion);
  } else if (id && props.buscar) {
    cargarValorExterno();
  }
});

onMounted(() => {
  if (props.buscar && modelo.value) cargarValorExterno();
});
</script>
