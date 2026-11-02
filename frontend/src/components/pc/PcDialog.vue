<template>
  <DialogRoot v-model:open="abierto">
    <DialogPortal>
      <DialogOverlay class="animate-fade-in animate-duration-200 fixed inset-0 z-40 bg-black/60 backdrop-blur-sm" />
      <DialogContent
        class="animate-fade-in-up animate-duration-200 fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-2xl border border-borde bg-superficie shadow-2xl sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-full sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl"
        :aria-describedby="undefined"
      >
        <header class="flex items-center justify-between gap-3 border-b border-borde px-5 py-4">
          <DialogTitle class="text-lg font-semibold">{{ titulo }}</DialogTitle>
          <DialogClose class="flex size-10 items-center justify-center rounded-lg text-suave hover:bg-hover" aria-label="Cerrar">
            <PcIcono nombre="close" />
          </DialogClose>
        </header>
        <div class="overflow-y-auto px-5 py-4"><slot /></div>
        <footer v-if="$slots.pie" class="flex flex-col-reverse gap-2 border-t border-borde px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end">
          <slot name="pie" />
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup>
// En celular se abre como hoja inferior, y en pantallas grandes como modal centrado.
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';

const abierto = defineModel({ type: Boolean, default: false });

defineProps({ titulo: { type: String, required: true } });
</script>
