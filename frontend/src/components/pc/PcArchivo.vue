<template>
  <label class="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-borde px-3 text-sm hover:bg-hover">
    <PcIcono :nombre="icono" :tamano="20" class="text-acento" />
    <span class="min-w-0 flex-1 truncate">{{ archivo ? archivo.name : etiqueta }}</span>
    <button v-if="archivo" type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:text-peligro" aria-label="Quitar el archivo" @click.prevent="archivo = null">
      <PcIcono nombre="close" :tamano="18" />
    </button>
    <input type="file" :accept="aceptar" class="sr-only" @change="elegir" />
  </label>
</template>

<script setup>
// Elige un archivo (comprobante, QR) y revisa su tamaño antes de subirlo.
import { useToasts } from '@/stores/toasts';

const archivo = defineModel({ type: Object, default: null });
const props = defineProps({
  etiqueta: { type: String, default: 'PDF, JPG o PNG de hasta 5 MB' },
  aceptar: { type: String, default: '.pdf,.jpg,.jpeg,.png' },
  icono: { type: String, default: 'upload_file' },
  limiteMb: { type: Number, default: 5 },
});
const toasts = useToasts();

const elegir = (e) => {
  const a = e.target.files?.[0] ?? null;
  e.target.value = '';
  if (a && a.size > props.limiteMb * 1024 * 1024) { toasts.error(`El archivo no puede pasar de ${props.limiteMb} MB`); return; }
  archivo.value = a;
};
</script>
