<template>
  <section class="space-y-4">
    <div class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <RouterLink v-for="k in kpis" :key="k.t" :to="k.ruta" class="rounded-2xl border border-borde bg-superficie p-3 transition hover:bg-hover">
        <p class="text-xs text-suave">{{ k.t }}</p>
        <p class="mt-1 text-2xl font-semibold" :class="k.c">{{ k.v }}</p>
      </RouterLink>
    </div>
    <div class="grid gap-4 lg:grid-cols-3">
      <article class="rounded-2xl border border-borde bg-superficie p-4">
        <h2 class="mb-2 font-semibold">Tickets abiertos por estado</h2>
        <Grafica v-if="d.estados.length" :filas="porcentajes(d.estados)" tipo="doughnut" :alto="250" :leyenda="true" />
        <p v-else class="text-sm text-suave">No hay tickets abiertos.</p>
      </article>
      <article class="rounded-2xl border border-borde bg-superficie p-4">
        <h2 class="mb-2 font-semibold">Temas de los últimos 30 días</h2>
        <Grafica v-if="d.temas.length" :filas="porcentajes(d.temas)" :alto="250" />
        <p v-else class="text-sm text-suave">Sin tickets en los últimos 30 días.</p>
      </article>
      <article class="rounded-2xl border border-borde bg-superficie p-4">
        <h2 class="mb-2 font-semibold">Tickets nuevos por semana</h2>
        <Grafica :filas="d.semanas.map((s) => ({ etiqueta: semana(s.mes), cantidad: Number(s.cantidad) }))" tipo="line" :alto="250" />
      </article>
    </div>
  </section>
</template>

<script setup>
// Inicio de Soporte: lo que hay que atender y cómo viene la atención.
import { computed, defineAsyncComponent } from 'vue';
import { numero } from '@/utils/estadisticas';

const Grafica = defineAsyncComponent(() => import('@/components/Grafica.vue'));
const props = defineProps({ d: { type: Object, required: true } });
const kpis = computed(() => [
  { t: 'Por atender', v: numero(props.d.por_atender), ruta: '/empresa/tickets', c: Number(props.d.por_atender) ? 'text-alerta' : '' },
  { t: 'Sin asignar', v: numero(props.d.sin_asignar), ruta: '/empresa/tickets' },
  { t: 'Asignados a mí', v: numero(props.d.mios), ruta: '/empresa/tickets' },
  { t: 'Consultas del portal', v: numero(props.d.consultas), ruta: '/empresa/soporte' },
  { t: 'Calificación (90 días)', v: props.d.calificacion ? `${String(props.d.calificacion).replace('.', ',')} de 5` : '—', ruta: '/empresa/tickets' },
  { t: 'Horas para resolver', v: props.d.horas_resolver ? String(props.d.horas_resolver).replace('.', ',') : '—', ruta: '/empresa/tickets' },
]);
const semana = (v) => `Sem. ${new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { day: 'numeric', month: 'short' })}`;
const porcentajes = (filas) => {
  const total = filas.reduce((s, f) => s + Number(f.cantidad), 0);
  return filas.map((f) => ({ etiqueta: f.etiqueta, cantidad: Number(f.cantidad), porcentaje: total ? Math.round((Number(f.cantidad) * 1000) / total) / 10 : 0 }));
};
</script>
