<template>
  <button
    :type="tipo"
    :disabled="deshabilitado || cargando"
    class="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
    :class="[estilos[variante], { 'w-full': bloque }]"
  >
    <span v-if="cargando" class="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
    <PcIcono v-else-if="icono" :nombre="icono" :tamano="18" />
    <slot />
  </button>
</template>

<script setup>
defineProps({
  tipo: { type: String, default: 'button' },
  variante: { type: String, default: 'primario' },
  icono: { type: String, default: null },
  cargando: { type: Boolean, default: false },
  deshabilitado: { type: Boolean, default: false },
  bloque: { type: Boolean, default: false },
});

const estilos = {
  primario: 'bg-acento text-sobre-acento hover:bg-acento-fuerte',
  secundario: 'border border-borde bg-elevada text-texto hover:bg-hover',
  fantasma: 'text-suave hover:bg-hover hover:text-texto',
  peligro: 'bg-peligro/15 text-peligro hover:bg-peligro/25',
};
</script>
