<template>
  <PcDialog v-model="abierto" :titulo="titulo">
    <form :id="idForm" class="space-y-4" @submit.prevent="enviar">
      <slot />
      <PcTextarea v-model="texto" :etiqueta="etiqueta" :largo="4000" :filas="5" :requerido="!resolver" />
      <PcSelect v-if="articulos" v-model="idArticulo" etiqueta="Artículo de ayuda (opcional)" :opciones="articulos" ayuda="Se adjunta a la respuesta para que lo lea" />
      <div>
        <p class="mb-1 text-sm font-medium">Archivos <span class="font-normal text-suave">(hasta 3: PDF, JPG o PNG de hasta 5 MB)</span></p>
        <ul v-if="adjuntos.length" class="mb-2 flex flex-wrap gap-2">
          <li v-for="(a, i) in adjuntos" :key="a.id" class="inline-flex min-h-9 max-w-64 items-center gap-1 rounded-lg border border-borde pl-2 text-xs">
            <span class="truncate">{{ a.nombre }}</span>
            <button type="button" class="inline-flex size-9 items-center justify-center text-suave hover:text-peligro" :aria-label="`Quitar ${a.nombre}`" @click="adjuntos.splice(i, 1)">
              <PcIcono nombre="close" :tamano="16" />
            </button>
          </li>
        </ul>
        <label v-if="adjuntos.length < 3" class="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-borde px-3 text-sm hover:bg-hover">
          <PcIcono :nombre="subiendo ? 'hourglass_top' : 'attach_file'" :tamano="20" class="text-acento" />
          <span>{{ subiendo ? 'Subiendo…' : 'Adjuntar una captura o un documento' }}</span>
          <input type="file" accept=".pdf,.jpg,.jpeg,.png" class="sr-only" :disabled="subiendo" @change="elegir" />
        </label>
      </div>
      <label v-if="permiteResolver" class="flex items-start gap-3 text-sm">
        <input v-model="resolver" type="checkbox" class="mt-0.5 size-5 shrink-0 accent-[var(--pc-acento)]" />
        <span>Marcar como resuelto<span class="block text-suave">Se pide al solicitante que lo confirme; si no responde, se cierra solo.</span></span>
      </label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="abierto = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" :form="idForm" :cargando="cargando" :deshabilitado="subiendo">{{ boton }}</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Diálogo para escribir en un ticket: texto, hasta tres archivos que se suben al elegirlos y, para soporte, un artículo
// de ayuda y la opción de resolver. Quien lo usa decide a dónde se sube y a dónde se envía.
import { ref, useId, watch } from 'vue';
import { useToasts } from '@/stores/toasts';

const abierto = defineModel({ type: Boolean, default: false });
const props = defineProps({
  titulo: { type: String, default: 'Responder' },
  etiqueta: { type: String, default: 'Mensaje' },
  boton: { type: String, default: 'Enviar' },
  subir: { type: Function, required: true },
  articulos: { type: Array, default: null },
  permiteResolver: { type: Boolean, default: false },
  cargando: { type: Boolean, default: false },
});
const emit = defineEmits(['enviar', 'limpiar']);
const toasts = useToasts();
const idForm = `form-ticket-${useId()}`;

const texto = ref('');
const idArticulo = ref(null);
const resolver = ref(false);
const adjuntos = ref([]);
const subiendo = ref(false);

const limpiar = () => {
  texto.value = '';
  idArticulo.value = null;
  resolver.value = false;
  adjuntos.value = [];
  emit('limpiar');
};
watch(abierto, (v) => { if (v) limpiar(); });

const elegir = async (e) => {
  const a = e.target.files?.[0];
  e.target.value = '';
  if (!a) return;
  if (a.size > 5 * 1024 * 1024) { toasts.error('El archivo no puede pasar de 5 MB'); return; }
  subiendo.value = true;
  try {
    const r = await props.subir(a);
    adjuntos.value.push({ id: r.id, nombre: a.name });
  } catch (x) {
    toasts.error(x.message);
  } finally {
    subiendo.value = false;
  }
};

const enviar = () => emit('enviar', {
  texto: texto.value, adjuntos: adjuntos.value.map((a) => a.id), ...(props.articulos ? { id_articulo: idArticulo.value } : {}),
  ...(props.permiteResolver ? { resolver: resolver.value } : {}),
});
</script>
