<template>
  <!-- Vertical: como máximo 20rem de ancho y que entre entero en la pantalla del celular. -->
  <div class="mx-auto w-full" :class="horizontal ? 'max-w-3xl' : 'max-w-[min(20rem,calc(58dvh*9/16))]'">
    <div class="relative overflow-hidden rounded-2xl border border-borde bg-black" :class="esVertical(version(actual)) ? 'aspect-9/16' : 'aspect-video'"
         @touchstart.passive="inicioToque" @touchend.passive="finToque">
      <video
        :key="`${actual.id}-${version(actual).archivo}`"
        ref="reproductor"
        :src="urlApi(`/publico/videos/${version(actual).archivo}#t=0.1`)"
        :aria-label="actual.titulo"
        preload="metadata"
        playsinline
        controls
        controlslist="nodownload"
        class="animate-fade-in animate-duration-300 size-full object-contain"
        @play="reproduciendo = true"
        @pause="reproduciendo = false"
        @ended="alTerminar"
      />
      <template v-if="videos.length > 1">
        <button type="button" :class="[flecha, 'left-2']" aria-label="Video anterior" @click="ir(indice - 1)"><PcIcono nombre="chevron_left" :tamano="26" /></button>
        <button type="button" :class="[flecha, 'right-2']" aria-label="Video siguiente" @click="ir(indice + 1)"><PcIcono nombre="chevron_right" :tamano="26" /></button>
      </template>
    </div>

    <p class="mt-3 text-center text-sm font-semibold">{{ actual.titulo }}</p>
    <!-- Con varios videos: puntos para saltar de uno a otro; en el celular también se desliza el video. -->
    <div v-if="videos.length > 1" class="mt-2 flex items-center justify-center gap-1" role="tablist" aria-label="Videos">
      <button v-for="(v, i) in videos" :key="v.id" type="button" role="tab" :aria-selected="i === indice" :aria-label="v.titulo" :title="v.titulo"
              class="flex size-6 items-center justify-center" @click="ir(i)">
        <span class="h-2 rounded-full transition-all duration-300" :class="i === indice ? 'w-6 bg-acento' : 'w-2 bg-borde hover:bg-suave'" />
      </button>
    </div>
  </div>
</template>

<script setup>
// Videos de presentación del portal (Sistema > Portal). Uno a la vez; al terminar uno sigue el próximo.
// Cada video puede tener versión horizontal (computadora) y vertical (celular): se muestra la que va con la pantalla y,
// si falta, la otra.
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import { urlApi } from '@/services/base';

const props = defineProps({ videos: { type: Array, required: true } });

const indice = ref(0);
const reproductor = ref(null);
const reproduciendo = ref(false);
const actual = computed(() => props.videos[indice.value] ?? props.videos[0]);
const consulta = window.matchMedia('(max-width: 767px)');
const celular = ref(consulta.matches);
const alCambiar = (e) => { celular.value = e.matches; };
consulta.addEventListener('change', alCambiar);
onBeforeUnmount(() => consulta.removeEventListener('change', alCambiar));
const version = (v) => {
  const orden = celular.value ? ['VERTICAL', 'HORIZONTAL'] : ['HORIZONTAL', 'VERTICAL'];
  const formato = orden.find((f) => v.archivos[f]);
  return { ...v.archivos[formato], formato };
};
// Por sus medidas; si no se conocen, por la versión que es.
const esVertical = (a) => (a.ancho && a.alto ? a.alto > a.ancho : a.formato === 'VERTICAL');
// Si alguno es horizontal, el espacio se arma para él.
const horizontal = computed(() => props.videos.some((v) => !esVertical(version(v))));
const flecha = computed(() => ['absolute top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/65',
  reproduciendo.value && 'opacity-0 focus:opacity-100 sm:hover:opacity-100']);

const ir = async (i, reproducir = false) => {
  indice.value = (i + props.videos.length) % props.videos.length;
  reproduciendo.value = false;
  if (!reproducir) return;
  await nextTick();
  reproductor.value?.play().catch(() => {});
};
const alTerminar = () => { if (props.videos.length > 1) ir(indice.value + 1, true); };

let x0 = null;
const inicioToque = (e) => { x0 = e.touches[0]?.clientX ?? null; };
const finToque = (e) => {
  if (x0 === null || props.videos.length < 2) return;
  const dx = (e.changedTouches[0]?.clientX ?? x0) - x0;
  if (Math.abs(dx) > 60) ir(indice.value + (dx < 0 ? 1 : -1));
  x0 = null;
};
</script>
