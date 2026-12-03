<template>
  <div
    v-if="mantenimiento.activo"
    class="fixed inset-0 z-70 flex items-center justify-center bg-fondo/95 p-6 backdrop-blur-sm"
    role="alertdialog"
    aria-modal="true"
    aria-labelledby="pc-mantenimiento-titulo"
  >
    <div class="w-full max-w-md rounded-3xl border border-borde bg-superficie p-8 text-center shadow-xl">
      <PcLogo class="justify-center" />
      <div class="mx-auto mt-8 mb-5 size-16 animate-spin rounded-full border-[6px] border-acento/20 border-t-acento motion-reduce:animate-none" />
      <h2 id="pc-mantenimiento-titulo" class="text-2xl font-semibold">
        El sistema se está actualizando
        <template v-if="mantenimiento.version">a la versión <span class="whitespace-nowrap text-acento">{{ mantenimiento.version }}</span></template>
        <template v-else>a una nueva versión</template>
      </h2>
      <p class="mt-3 text-suave">Sus datos están seguros. En unos minutos podrá seguir trabajando; esta pantalla se cierra sola.</p>
      <p class="mt-6 border-t border-borde pt-4 text-xs text-suave">{{ revisando ? 'Revisando…' : 'Se revisa cada 20 segundos.' }}</p>
    </div>
  </div>
</template>

<script setup>
// Pantalla de actualización: aparece cuando la API responde con el aviso de mantenimiento (services/mantenimiento.js) y
// consulta /api/salud hasta que el sistema vuelve; entonces recarga para usar la versión nueva.
import { onBeforeUnmount, ref, watch } from 'vue';
import { urlApi } from '@/services/base';
import { mantenimiento, revisarMantenimiento } from '@/services/mantenimiento';

const CADA_MS = 20000;
const revisando = ref(false);
let temporizador = null;

const revisar = async () => {
  revisando.value = true;
  try {
    const r = await fetch(`${urlApi('/salud')}?t=${Date.now()}`, { cache: 'no-store' });
    if (r.ok) {
      window.location.reload();
      return;
    }
    revisarMantenimiento(r.status, await r.json().catch(() => ({})));
  } catch {
    // Sin conexión: se vuelve a intentar.
  } finally {
    revisando.value = false;
  }
  temporizador = setTimeout(revisar, CADA_MS);
};

watch(() => mantenimiento.activo, (activo) => {
  clearTimeout(temporizador);
  // La primera consulta trae la versión (las respuestas a lo que se guarda no la incluyen).
  if (activo) revisar();
}, { immediate: true });

onBeforeUnmount(() => clearTimeout(temporizador));
</script>
