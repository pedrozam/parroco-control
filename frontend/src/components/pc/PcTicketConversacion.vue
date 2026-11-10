<template>
  <ol class="space-y-3" aria-label="Conversación">
    <li v-for="m in ticket.mensajes" :key="m.id" :class="m.autor === 'SISTEMA' ? 'text-center' : ''">
      <p v-if="m.autor === 'SISTEMA'" class="inline-block rounded-full bg-hover px-3 py-1 text-xs text-suave">{{ m.texto }} · {{ cuando(m.fecha) }}</p>
      <article v-else class="rounded-2xl border p-4" :class="m.autor === 'SOPORTE' ? 'border-acento/40 bg-acento/5' : 'border-borde bg-superficie'">
        <header class="mb-2 flex flex-wrap items-center gap-x-2 text-sm">
          <PcIcono :nombre="m.autor === 'SOPORTE' ? 'support_agent' : 'person'" :tamano="18" :class="m.autor === 'SOPORTE' ? 'text-acento' : 'text-suave'" />
          <b class="min-w-0 truncate">{{ m.nombre }}</b>
          <span class="text-xs text-suave">{{ cuando(m.fecha) }}</span>
        </header>
        <p class="text-sm break-words whitespace-pre-line">{{ m.texto }}</p>
        <button v-if="m.articulo" type="button" class="mt-3 flex w-full items-start gap-3 rounded-xl border border-borde bg-elevada p-3 text-left text-sm hover:bg-hover"
                @click="articulo = m.articulo">
          <PcIcono nombre="menu_book" :tamano="20" class="mt-0.5 text-acento" />
          <span class="min-w-0"><b class="block">{{ m.articulo.titulo }}</b><span class="text-suave">{{ m.articulo.resumen }}</span></span>
        </button>
        <ul v-if="m.adjuntos.length" class="mt-3 flex flex-wrap gap-2">
          <li v-for="x in m.adjuntos" :key="x.id">
            <button type="button" class="inline-flex min-h-9 max-w-64 items-center gap-2 rounded-lg border border-borde px-2 text-xs hover:bg-hover" @click="$emit('adjunto', x)">
              <PcIcono :nombre="x.tipo === 'application/pdf' ? 'picture_as_pdf' : 'image'" :tamano="16" class="text-acento" /><span class="truncate">{{ x.nombre }}</span>
            </button>
          </li>
        </ul>
      </article>
    </li>
  </ol>

  <PcDialog :model-value="!!articulo" :titulo="articulo?.titulo ?? ''" @update:model-value="articulo = null">
    <PcTextoLegal v-if="articulo" :texto="articulo.contenido" />
    <template #pie><PcBoton variante="secundario" @click="articulo = null">Cerrar</PcBoton></template>
  </PcDialog>
</template>

<script setup>
// Mensajes de un ticket de soporte: los de soporte resaltados, los avisos del sistema al centro, con artículos y adjuntos.
import { ref } from 'vue';

defineProps({ ticket: { type: Object, required: true } });
defineEmits(['adjunto']);

const articulo = ref(null);
const cuando = (f) => new Date(f).toLocaleString('es-BO', { dateStyle: 'medium', timeStyle: 'short' });
</script>
