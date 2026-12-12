<template>
  <div class="space-y-3">
    <section v-for="d in dias.filter((x) => mostrarVacios || x.eventos.length)" :key="d.fecha" class="rounded-2xl border border-borde bg-superficie p-3">
      <h3 class="mb-1 text-sm font-semibold first-letter:uppercase" :class="d.fecha === hoy ? 'text-acento' : ''">{{ titulo(d.fecha) }}</h3>
      <ul v-if="d.eventos.length" class="divide-y divide-borde">
        <li v-for="e in d.eventos" :key="`${e.tipo}${e.id}`">
          <button type="button" class="flex w-full items-start gap-3 py-2 text-left text-sm hover:text-acento" @click="$emit('abrir', e)">
            <span class="w-12 shrink-0 font-medium tabular-nums">{{ e.todo_el_dia ? 'Día' : String(e.inicio).slice(11, 16) }}</span>
            <span class="mt-1.5 size-2 shrink-0 rounded-full" :class="COLORES[e.tipo]" />
            <span class="min-w-0 flex-1"><span class="block">{{ e.titulo }}</span>
              <span class="block text-xs text-suave">{{ [e.lugar, e.celebrante].filter(Boolean).join(' · ') }}</span>
              <!-- Intenciones de la misa, para que el celebrante las vea en su agenda. -->
              <span v-if="e.intenciones?.length" class="mt-1 block rounded-lg bg-hover px-2 py-1 text-xs">
                <span class="font-medium">Intenciones ({{ e.intenciones.length }})</span>
                <span v-for="(i, k) in e.intenciones" :key="k" class="block text-suave">• {{ i }}</span>
              </span></span>
          </button>
        </li>
      </ul>
      <p v-else class="text-xs text-suave">Nada programado.</p>
    </section>
    <p v-if="!dias.some((d) => d.eventos.length) && !mostrarVacios" class="text-sm text-suave">No hay nada programado en este período.</p>
  </div>
</template>

<script setup>
// Lista de días con sus eventos: la vista de semana y el mes en el celular.
defineProps({
  dias: { type: Array, required: true },
  hoy: { type: String, required: true },
  mostrarVacios: { type: Boolean, default: false },
});
defineEmits(['abrir']);
const COLORES = { MISA: 'bg-acento', SACRAMENTO: 'bg-alerta', CATEQUESIS: 'bg-info', ACTIVIDAD: 'bg-exito', AGENDA: 'bg-peligro' };
const titulo = (f) => new Date(`${f}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' });
</script>
