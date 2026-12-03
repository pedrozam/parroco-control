<template>
  <!-- Antes de imprimir un recibo se elige el tamaño de hoja y si van las líneas de firma. Lo elegido se recuerda en este equipo. -->
  <PcDialog :model-value="Boolean(ruta)" titulo="Imprimir recibo" @update:model-value="(v) => !v && cerrar()">
    <form id="form-imprimir-recibo" class="space-y-4" @submit.prevent="imprimir">
      <fieldset>
        <legend class="mb-2 text-sm font-medium">Tamaño de la impresión</legend>
        <div class="grid gap-2 sm:grid-cols-2">
          <label v-for="t in TAMANOS" :key="t.id" class="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-3 transition"
            :class="opciones.tamano === t.id ? 'border-acento bg-acento/10' : 'border-borde hover:bg-hover'">
            <input v-model="opciones.tamano" type="radio" name="tamano-recibo" :value="t.id" class="mt-1 size-4 accent-acento" />
            <span class="min-w-0">
              <span class="flex items-center gap-2 font-medium"><PcIcono :nombre="t.icono" :tamano="18" />{{ t.nombre }}</span>
              <span class="block text-xs text-suave">{{ t.descripcion }}</span>
            </span>
          </label>
        </div>
      </fieldset>
      <label class="flex min-h-11 items-center gap-3 text-sm font-medium">
        <input v-model="opciones.firmas" type="checkbox" class="size-5 accent-acento" />
        Imprimir las firmas «Entregué conforme» y «Recibí conforme»
      </label>
      <p class="text-xs text-suave">Se recuerda lo elegido para los próximos recibos de este equipo.</p>
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="cerrar">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-imprimir-recibo" icono="print" :cargando="cargando">Imprimir</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { reactive } from 'vue';
import { abrirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';

// v-model: la ruta del PDF del recibo (por ejemplo /cobros/15/comprobante); null cierra el diálogo.
const ruta = defineModel({ type: String, default: null });

const TAMANOS = [
  { id: 'CARTA_VERTICAL', nombre: 'Carta vertical', icono: 'crop_portrait', descripcion: 'Hoja carta parada; el recibo va arriba' },
  { id: 'CARTA_HORIZONTAL', nombre: 'Carta horizontal', icono: 'crop_landscape', descripcion: 'Hoja carta echada' },
  { id: 'MEDIA_CARTA', nombre: 'Media carta', icono: 'crop_7_5', descripcion: 'Media hoja carta (21,6 × 14 cm)' },
  { id: 'FACTURA', nombre: 'Tamaño factura', icono: 'receipt_long', descripcion: 'Tira angosta (40 % del ancho de la carta): ahorra papel' },
];
const CLAVE = 'pc.recibo.opciones';

const leer = () => {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) ?? '{}');
    return { tamano: TAMANOS.some((t) => t.id === v.tamano) ? v.tamano : 'CARTA_VERTICAL', firmas: v.firmas !== false };
  } catch {
    return { tamano: 'CARTA_VERTICAL', firmas: true };
  }
};
const opciones = reactive(leer());
const { cargando, ejecutar } = useCarga();

const cerrar = () => { ruta.value = null; };

const imprimir = () => ejecutar(async () => {
  localStorage.setItem(CLAVE, JSON.stringify(opciones));
  const separador = ruta.value.includes('?') ? '&' : '?';
  await abrirArchivo(`${ruta.value}${separador}tamano=${opciones.tamano}&firmas=${opciones.firmas ? 1 : 0}`);
  cerrar();
});
</script>
