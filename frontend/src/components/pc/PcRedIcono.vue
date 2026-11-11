<template>
  <svg v-if="icono" :width="tamano" :height="tamano" viewBox="0 0 24 24" role="img" :aria-label="icono.title" :fill="color && icono.hex !== '000000' ? `#${icono.hex}` : 'currentColor'" class="shrink-0">
    <path :d="icono.path" />
  </svg>
  <PcIcono v-else nombre="public" :tamano="tamano" />
</template>

<script setup>
// Logo de una red social por el código del clasificador RED_SOCIAL (logos de simple-icons, de dominio público).
// "color" lo pinta con el color de la marca; si no, toma el color del texto.
import { computed } from 'vue';
import { siFacebook, siInstagram, siSpotify, siTelegram, siThreads, siTiktok, siWhatsapp, siX, siYoutube } from 'simple-icons';

const ICONOS = { FACEBOOK: siFacebook, INSTAGRAM: siInstagram, YOUTUBE: siYoutube, TIKTOK: siTiktok, WHATSAPP: siWhatsapp, X: siX, TELEGRAM: siTelegram, THREADS: siThreads, SPOTIFY: siSpotify };
const props = defineProps({
  codigo: { type: String, default: null },
  tamano: { type: Number, default: 22 },
  color: { type: Boolean, default: false },
});
const icono = computed(() => ICONOS[props.codigo] ?? null);
</script>
