<template>
  <section class="rounded-2xl border border-borde bg-superficie p-4">
    <div class="mb-3 flex flex-wrap items-center gap-2">
      <h2 class="flex flex-1 items-center gap-2 text-lg font-semibold"><PcIcono nombre="today" class="text-acento" />{{ d.solo_mio ? 'Mi agenda' : 'Agenda de la parroquia' }}</h2>
      <RouterLink to="/calendario" class="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-acento">Ver el calendario<PcIcono nombre="chevron_right" :tamano="18" /></RouterLink>
    </div>

    <h3 class="text-sm font-semibold tracking-wide text-suave uppercase">Hoy, {{ largo(d.hoy) }}</h3>
    <p v-if="!hoy.length" class="py-3 text-sm text-suave">{{ d.solo_mio ? 'Hoy no tiene nada asignado.' : 'No hay nada programado para hoy.' }}</p>
    <ul v-else class="mt-1 divide-y divide-borde">
      <li v-for="(e, i) in hoy" :key="i"><component :is="e.ruta ? 'RouterLink' : 'div'" v-bind="e.ruta ? { to: e.ruta } : {}" :class="fila" :aria-label="`${hora(e)}, ${e.titulo}`">
        <span class="w-14 shrink-0 font-semibold" :class="pasado(e) ? 'text-suave' : 'text-acento'">{{ hora(e) }}</span>
        <PcIcono :nombre="ICONOS[e.tipo] ?? 'event'" class="shrink-0 text-suave" />
        <span class="min-w-0 flex-1"><span class="block font-medium" :class="pasado(e) && 'text-suave'">{{ e.titulo }}</span>
          <span class="block text-xs text-suave">{{ [e.lugar, d.solo_mio ? null : e.celebrante].filter(Boolean).join(' · ') }}</span></span>
      </component></li>
    </ul>

    <template v-if="proximos.length">
      <h3 class="mt-4 text-sm font-semibold tracking-wide text-suave uppercase">Próximos días</h3>
      <ul class="mt-1 divide-y divide-borde">
        <li v-for="(e, i) in proximos" :key="i"><component :is="e.ruta ? 'RouterLink' : 'div'" v-bind="e.ruta ? { to: e.ruta } : {}" :class="fila">
          <span class="w-14 shrink-0 text-xs text-suave">{{ corto(e.inicio) }}<span class="block font-semibold text-texto">{{ hora(e) }}</span></span>
          <PcIcono :nombre="ICONOS[e.tipo] ?? 'event'" class="shrink-0 text-suave" />
          <span class="min-w-0 flex-1"><span class="block font-medium">{{ e.titulo }}</span><span class="block text-xs text-suave">{{ e.lugar }}</span></span>
        </component></li>
      </ul>
    </template>
  </section>
</template>

<script setup>
// Agenda del día y de la semana: misas, sacramentos, catequesis y actividades. El clero ve sólo lo suyo.
import { computed } from 'vue';

const props = defineProps({ d: { type: Object, required: true } });
const ICONOS = { MISA: 'church', SACRAMENTO: 'water_drop', CATEQUESIS: 'school', ACTIVIDAD: 'event', GRUPO: 'groups', RESERVA: 'meeting_room', COMUNION: 'volunteer_activism', AGENDA: 'event_busy' };
const fila = 'flex min-h-14 items-center gap-3 py-2 text-sm transition hover:bg-hover rounded-lg px-1';
const dia = (v) => String(v).slice(0, 10);
const hoy = computed(() => props.d.eventos.filter((e) => dia(e.inicio) === dia(props.d.hoy)));
const proximos = computed(() => props.d.eventos.filter((e) => dia(e.inicio) > dia(props.d.hoy)).slice(0, 12));
const hora = (e) => (e.todo_el_dia ? 'Todo el día' : String(e.inicio).slice(11, 16));
const pasado = (e) => !e.todo_el_dia && new Date(String(e.fin ?? e.inicio)) < new Date();
const largo = (v) => new Date(`${dia(v)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' });
const corto = (v) => new Date(`${dia(v)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'short', day: 'numeric' });
</script>
