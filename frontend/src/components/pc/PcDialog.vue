<template>
  <DialogRoot v-model:open="abierto">
    <DialogPortal>
      <DialogOverlay class="animate-fade-in animate-duration-200 fixed inset-0 z-40 bg-black/60 backdrop-blur-sm print:hidden" />
      <DialogContent
        data-pc-dialogo
        class="animate-fade-in-up animate-duration-200 fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-2xl border border-borde bg-superficie shadow-2xl sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-full sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl print:static print:max-h-none print:translate-x-0 print:translate-y-0 print:border-0 print:shadow-none"
        :class="anchos[ancho]"
        :aria-describedby="undefined"
        @interact-outside="(e) => formulario && e.preventDefault()"
        @escape-key-down="(e) => formulario && e.preventDefault()"
      >
        <header class="flex items-start justify-between gap-3 border-b border-borde px-5 py-4 print:hidden">
          <div class="min-w-0">
            <DialogTitle class="text-lg font-semibold">{{ titulo }}</DialogTitle>
            <p v-if="descripcion" class="text-sm text-suave">{{ descripcion }}</p>
          </div>
          <DialogClose class="flex size-10 shrink-0 items-center justify-center rounded-lg text-suave hover:bg-hover" aria-label="Cerrar">
            <PcIcono nombre="close" />
          </DialogClose>
        </header>
        <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4 print:overflow-visible"><slot /></div>
        <footer v-if="$slots.pie" class="flex gap-2 border-t border-borde px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:flex-wrap sm:justify-end sm:py-4 print:hidden" :class="formulario ? 'flex-row-reverse flex-wrap *:flex-1 sm:*:flex-none' : 'flex-col-reverse'">
          <slot name="pie" />
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup>
// En celular se abre como hoja inferior, y en pantallas grandes como modal centrado.
// Un formulario largo sólo se cierra con sus botones: un clic afuera o Esc harían perder lo escrito.
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';

const abierto = defineModel({ type: Boolean, default: false });

defineProps({
  titulo: { type: String, required: true },
  descripcion: { type: String, default: null },
  ancho: { type: String, default: 'normal' },
  formulario: { type: Boolean, default: false },
});

const anchos = { normal: 'sm:max-w-lg', amplio: 'sm:max-w-3xl', completo: 'sm:max-w-5xl' };
</script>
