<template>
  <PcEmptyState v-if="!tickets.length" icono="confirmation_number" :titulo="vacio" />
  <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
    <li v-for="t in tickets" :key="t.id">
      <RouterLink :to="`${base}/${t.id}`" class="flex flex-wrap items-start gap-x-3 gap-y-1 p-4 hover:bg-hover">
        <span class="min-w-0 flex-1">
          <span class="text-xs text-suave">{{ t.codigo }} · {{ t.tema }}</span>
          <b class="block break-words">{{ t.asunto }}</b>
          <span class="block text-sm text-suave">{{ detalle(t) }}</span>
        </span>
        <PcEstadoBadge :texto="t.estado_nombre" :tono="t.estado_tono" />
      </RouterLink>
    </li>
  </ul>
</template>

<script setup>
// Lista de tickets de soporte que lleva a cada uno. "soporte" agrega quién lo pidió, de dónde y quién lo atiende.
defineProps({
  tickets: { type: Array, required: true },
  base: { type: String, required: true },
  soporte: { type: Boolean, default: false },
  vacio: { type: String, default: 'No hay tickets' },
});

const fecha = (f) => new Date(f).toLocaleString('es-BO', { dateStyle: 'medium', timeStyle: 'short' });
const detalle = (t) => [
  t.solicitante, t.lugar ?? (t.origen === 'PORTAL' ? 'Portal' : null), `${t.mensajes} mensaje${Number(t.mensajes) === 1 ? '' : 's'}`, `último movimiento: ${fecha(t.fecha_actividad)}`,
].filter(Boolean).join(' · ');
</script>
