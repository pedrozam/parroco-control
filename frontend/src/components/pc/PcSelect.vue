<template>
  <div>
    <span class="mb-1.5 block text-sm font-medium text-suave">{{ etiqueta }}<span v-if="requerido" class="text-peligro"> *</span></span>
    <ComboboxRoot v-model="modelo" v-model:open="abierto" ignore-filter :multiple="multiple" :disabled="deshabilitar" open-on-click>
      <ComboboxAnchor
        class="flex w-full flex-wrap items-center gap-1 rounded-xl border border-borde bg-elevada px-3 transition focus-within:border-acento"
        :class="[compacto ? 'min-h-9' : 'min-h-11', deshabilitar && 'opacity-50']"
      >
        <PcIcono v-if="buscable" nombre="search" :tamano="18" class="text-suave" />
        <template v-if="multiple">
          <span v-for="c in chips" :key="c.id" class="inline-flex max-w-40 items-center gap-1 rounded-full bg-acento/15 py-0.5 pr-1 pl-2.5 text-xs font-medium text-acento">
            <span class="truncate">{{ textoDe(c) }}</span>
            <button type="button" class="flex size-5 items-center justify-center" :aria-label="`Quitar ${textoDe(c)}`" @click.stop="quitar(c.id)"><PcIcono nombre="close" :tamano="14" /></button>
          </span>
          <span v-if="sobrantes" class="rounded-full bg-hover px-2 py-0.5 text-xs text-suave">+{{ sobrantes }}</span>
        </template>
        <ComboboxInput
          :key="`entrada-${refresco}`"
          class="min-w-16 flex-1 bg-transparent text-base text-texto outline-none placeholder:text-suave/60 sm:text-sm"
          :display-value="etiquetaDe"
          :placeholder="tieneValor && multiple ? '' : ayuda"
          :readonly="!buscable"
          :required="requerido && !tieneValor"
          @input="alEscribir"
        />
        <button v-if="limpiable && tieneValor && !deshabilitar" type="button" class="flex size-8 items-center justify-center text-suave hover:text-texto" :aria-label="`Limpiar ${etiqueta}`" @click.stop="limpiar">
          <PcIcono nombre="close" :tamano="18" />
        </button>
        <ComboboxTrigger class="flex size-8 items-center justify-center text-suave" aria-label="Abrir lista">
          <PcIcono nombre="expand_more" />
        </ComboboxTrigger>
      </ComboboxAnchor>
      <ComboboxPortal>
        <ComboboxContent
          position="popper"
          :side-offset="6"
          class="animate-fade-in animate-duration-150 z-50 w-(--reka-combobox-trigger-width) overflow-hidden rounded-xl border border-borde bg-elevada shadow-2xl"
        >
          <ComboboxViewport class="max-h-64 overflow-y-auto p-1">
            <ComboboxEmpty class="flex items-center justify-center gap-2 px-3 py-4 text-sm text-suave">
              <PcIcono :nombre="cargando ? 'hourglass_top' : 'search_off'" :tamano="18" />{{ cargando ? 'Buscando…' : 'No hay resultados' }}
            </ComboboxEmpty>
            <ComboboxItem
              v-for="o in visibles"
              :key="o.id"
              :value="o.id"
              :disabled="o.inactivo"
              class="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 py-1.5 text-sm text-texto outline-none data-disabled:cursor-not-allowed data-disabled:opacity-40 data-highlighted:bg-hover"
            >
              <span class="min-w-0 flex-1">
                <span class="block truncate">{{ textoDe(o) }}</span>
                <span v-if="mostrarDescripcion && o.descripcion" class="block truncate text-xs text-suave">{{ o.descripcion }}</span>
              </span>
              <ComboboxItemIndicator><PcIcono nombre="check_circle" :tamano="18" class="text-acento" /></ComboboxItemIndicator>
            </ComboboxItem>
          </ComboboxViewport>
          <div v-if="multiple" class="border-t border-borde p-1">
            <button type="button" class="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg text-sm font-medium text-suave hover:bg-hover" @click="abierto = false">
              <PcIcono nombre="close" :tamano="18" />Cerrar listado
            </button>
          </div>
        </ComboboxContent>
      </ComboboxPortal>
    </ComboboxRoot>
  </div>
</template>

<script setup>
// Combo con las características del ComboBoxFiltro del SINNA: búsqueda en nombre y descripción,
// selección múltiple con chips, opciones inactivas, descripción y modo compacto. Con `opciones` filtra
// en memoria; con `buscar` consulta al servidor. Un id 0 es una opción válida.
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import {
  ComboboxAnchor, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxItemIndicator,
  ComboboxPortal, ComboboxRoot, ComboboxTrigger, ComboboxViewport,
} from 'reka-ui';

const modelo = defineModel({ type: [String, Number, Array], default: null });

const props = defineProps({
  etiqueta: { type: String, required: true },
  opciones: { type: Array, default: () => [] }, // [{ id, nombre o etiqueta, descripcion, inactivo }]
  buscar: { type: Function, default: null },
  ayuda: { type: String, default: 'Escriba para buscar' },
  requerido: { type: Boolean, default: false },
  deshabilitar: { type: Boolean, default: false },
  multiple: { type: Boolean, default: false },
  limpiable: { type: Boolean, default: true },
  mostrarDescripcion: { type: Boolean, default: true },
  compacto: { type: Boolean, default: false },
  buscable: { type: Boolean, default: true },
  iniciales: { type: Array, default: () => [] }, // opciones ya elegidas que no hace falta buscar
});

const emit = defineEmits(['elegir', 'actualizar', 'filtrar', 'escribir']);

const MAXIMO_CHIPS = 3;

const remotas = ref([]);
const conocidas = ref(new Map());
const texto = ref('');
const abierto = ref(false);
const cargando = ref(false);
const refresco = ref(0);
let temporizador;

const textoDe = (o) => o.etiqueta ?? o.nombre ?? '';
const normalizar = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const visibles = computed(() => {
  if (props.buscar) return remotas.value;
  const aguja = normalizar(texto.value);
  if (!aguja) return props.opciones;
  return props.opciones.filter((o) => normalizar(`${textoDe(o)} ${o.descripcion ?? ''}`).includes(aguja));
});

const tieneValor = computed(() => (props.multiple ? (modelo.value?.length ?? 0) > 0 : modelo.value !== null && modelo.value !== undefined && modelo.value !== ''));

const elegidos = computed(() => (props.multiple ? modelo.value ?? [] : []).map((id) => conocidas.value.get(id)).filter(Boolean));
const chips = computed(() => elegidos.value.slice(0, MAXIMO_CHIPS));
const sobrantes = computed(() => Math.max(0, elegidos.value.length - MAXIMO_CHIPS));

const etiquetaDe = (id) => {
  if (props.multiple) return '';
  const o = conocidas.value.get(id);
  if (!o) return '';
  return props.mostrarDescripcion && o.descripcion ? `${textoDe(o)} • ${o.descripcion}` : textoDe(o);
};

const recordar = (lista) => {
  for (const o of lista) conocidas.value.set(o.id, o);
};

const consultar = async (t) => {
  cargando.value = true;
  try {
    remotas.value = await props.buscar(t);
    recordar(remotas.value);
  } catch {
    remotas.value = [];
  } finally {
    cargando.value = false;
  }
};

// Las opciones pueden llegar después que el valor: el campo se vuelve a montar para mostrar su etiqueta.
const refrescar = () => {
  refresco.value += 1;
};

const cargarValorExterno = async () => {
  await consultar('');
  refrescar();
};

const alEscribir = (e) => {
  texto.value = e.target.value;
  emit('escribir', texto.value);
  if (!props.buscar) {
    nextTick(() => emit('filtrar', visibles.value));
    return;
  }
  clearTimeout(temporizador);
  temporizador = setTimeout(() => consultar(texto.value), 250);
};

const limpiar = () => {
  modelo.value = props.multiple ? [] : null;
  texto.value = '';
  abierto.value = false;
};

const quitar = (id) => {
  modelo.value = modelo.value.filter((v) => v !== id);
};

watch(abierto, (valor) => {
  if (!valor) return;
  texto.value = '';
  if (props.buscar) consultar('');
});

watch(() => props.iniciales, (lista) => {
  recordar(lista);
  if (lista.length) refrescar();
}, { immediate: true });

watch(() => props.opciones, (lista) => {
  recordar(lista);
  if (tieneValor.value) refrescar();
}, { immediate: true });

// El valor también cambia desde fuera (autocompletado o limpiar el formulario).
watch(modelo, (id) => {
  nextTick(() => emit('actualizar', id));
  if (props.multiple) return;
  if (id === null || id === undefined || id === '') {
    refrescar();
    return;
  }
  const opcion = conocidas.value.get(id);
  if (opcion) {
    emit('elegir', opcion);
    if (!abierto.value) refrescar();
  } else if (props.buscar) {
    cargarValorExterno();
  }
});

onMounted(() => {
  if (props.buscar && tieneValor.value) cargarValorExterno();
});
</script>
