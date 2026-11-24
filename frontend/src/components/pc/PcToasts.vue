<template>
  <div class="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
    <div
      v-for="t in toasts.lista"
      :key="t.id"
      class="animate-fade-in-up animate-duration-200 pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-xl border border-borde bg-elevada px-4 py-3 text-sm shadow-2xl"
    >
      <PcIcono :nombre="t.tono === 'exito' ? 'check_circle' : 'error'" :class="t.tono === 'exito' ? 'text-exito' : 'text-peligro'" />
      <span class="min-w-0 flex-1">{{ t.texto }}</span>
      <button type="button" class="flex size-8 items-center justify-center text-suave" aria-label="Cerrar aviso" @click="toasts.quitar(t.id)">
        <PcIcono nombre="close" :tamano="18" />
      </button>
    </div>
  </div>
</template>

<script setup>
import { useToasts } from '@/stores/toasts';

const toasts = useToasts();
</script>
