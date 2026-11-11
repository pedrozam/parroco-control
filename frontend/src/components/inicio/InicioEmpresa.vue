<template>
  <section class="space-y-4">
    <div v-if="pendientes.length" class="flex flex-wrap gap-2">
      <RouterLink v-for="p in pendientes" :key="p.t" :to="p.ruta" class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-acento/40 bg-acento/10 px-3 text-sm font-medium hover:bg-acento/15">
        <PcIcono :nombre="p.icono" :tamano="20" class="text-acento" /><b>{{ p.n }}</b> {{ p.t }}</RouterLink>
    </div>

    <div class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <RouterLink v-for="k in kpis" :key="k.t" :to="k.ruta" class="rounded-2xl border border-borde bg-superficie p-3 transition hover:bg-hover">
        <p class="text-xs text-suave">{{ k.t }}</p>
        <p class="mt-1 text-2xl font-semibold" :class="k.c">{{ k.v }}</p>
      </RouterLink>
    </div>

    <div class="grid gap-4 lg:grid-cols-2">
      <article class="rounded-2xl border border-borde bg-superficie p-4">
        <h2 class="mb-2 font-semibold">Nuevas suscripciones por mes</h2>
        <Grafica :filas="d.altas.map((m) => ({ etiqueta: mesCorto(m.mes), cantidad: Number(m.cantidad) }))" :alto="260" />
      </article>
      <article class="rounded-2xl border border-borde bg-superficie p-4">
        <h2 class="mb-2 font-semibold">Ingresos confirmados por mes</h2>
        <Grafica :filas="d.ingresos.map((m) => ({ etiqueta: mesCorto(m.mes), cantidad: Number(m.cantidad) }))" tipo="line" moneda :alto="260" />
      </article>
      <article class="rounded-2xl border border-borde bg-superficie p-4">
        <h2 class="mb-2 font-semibold">Situación de las suscripciones</h2>
        <Grafica v-if="d.situacion.length" :filas="porcentajes(d.situacion)" tipo="doughnut" :alto="260" />
      </article>
      <article class="rounded-2xl border border-borde bg-superficie p-4">
        <h2 class="mb-2 font-semibold">Suscripciones vigentes por plan</h2>
        <Grafica v-if="d.planes.length" :filas="porcentajes(d.planes)" tipo="pie" :alto="260" />
      </article>
      <article v-if="d.modulos.length" class="rounded-2xl border border-borde bg-superficie p-4 lg:col-span-2">
        <h2 class="mb-2 font-semibold">Módulos adicionales contratados</h2>
        <Grafica :filas="porcentajes(d.modulos)" />
      </article>
    </div>

    <div class="grid gap-4 lg:grid-cols-2">
      <article class="rounded-2xl border border-borde bg-superficie p-4">
        <h2 class="mb-2 flex items-center gap-2 font-semibold"><PcIcono nombre="event_busy" class="text-alerta" />Vencen pronto o vencidas</h2>
        <p v-if="!d.vencen.length" class="text-sm text-suave">Ninguna suscripción vence en los próximos 15 días.</p>
        <ul v-else class="divide-y divide-borde text-sm">
          <li v-for="s in d.vencen" :key="s.id" class="flex flex-wrap items-center gap-2 py-2">
            <RouterLink :to="`/empresa/suscripciones?id=${s.id}`" class="min-w-0 flex-1 font-medium text-acento hover:underline">{{ s.lugares }}</RouterLink>
            <span class="text-suave">{{ s.prueba ? 'Uso gratis hasta' : 'Vence' }} el {{ fechaCorta(s.vence) }} · Bs {{ numero(s.monto, 2) }}/mes</span>
            <PcEstadoBadge :texto="s.estado" :tono="s.tono" />
          </li>
        </ul>
      </article>
      <article class="rounded-2xl border border-borde bg-superficie p-4">
        <h2 class="mb-2 flex items-center gap-2 font-semibold"><PcIcono nombre="mail" class="text-acento" />Solicitudes nuevas</h2>
        <p v-if="!d.nuevas.length" class="text-sm text-suave">No hay solicitudes por atender.</p>
        <ul v-else class="divide-y divide-borde text-sm">
          <li v-for="s in d.nuevas" :key="s.id" class="py-2">
            <RouterLink to="/empresa/solicitudes" class="font-medium text-acento hover:underline">{{ s.lugar ?? s.nombre }}</RouterLink>
            <span class="block text-suave">{{ s.nombre }} · {{ fechaCorta(s.fecha) }}{{ s.monto ? ` · Bs ${numero(s.monto, 2)}/mes` : '' }}</span>
          </li>
        </ul>
      </article>
    </div>
  </section>
</template>

<script setup>
// Inicio de la empresa: crecer en suscripciones. Pendientes, indicadores, tendencias y a quién llamar.
import { computed, defineAsyncComponent } from 'vue';
import { numero } from '@/utils/estadisticas';

const Grafica = defineAsyncComponent(() => import('@/components/Grafica.vue'));
const props = defineProps({ d: { type: Object, required: true } });
const k = computed(() => props.d.kpi);
const pendientes = computed(() => [
  { n: k.value.solicitudes, t: 'solicitudes nuevas', ruta: '/empresa/solicitudes', icono: 'mail' },
  { n: k.value.pagos, t: 'pagos por confirmar', ruta: '/empresa/pagos', icono: 'payments' },
  { n: k.value.donaciones, t: 'donaciones por verificar', ruta: '/empresa/donaciones', icono: 'volunteer_activism' },
  { n: k.value.tickets, t: 'tickets por atender', ruta: '/empresa/tickets', icono: 'confirmation_number' },
].filter((p) => Number(p.n) > 0));
const kpis = computed(() => [
  { t: 'Lugares activos', v: numero(k.value.lugares), ruta: '/empresa/parroquias' },
  { t: 'Pagando', v: numero(k.value.pagando), ruta: '/empresa/suscripciones', c: 'text-exito' },
  { t: 'En uso gratis', v: numero(k.value.prueba), ruta: '/empresa/suscripciones' },
  { t: 'Vencidas o por vencer', v: numero(Number(k.value.vencidas) + Number(k.value.por_vencer)), ruta: '/empresa/suscripciones', c: Number(k.value.vencidas) ? 'text-alerta' : '' },
  { t: 'Ingreso mensual', v: `Bs ${numero(k.value.mensual)}`, ruta: '/estadisticas' },
  { t: 'Cobrado este mes', v: `Bs ${numero(k.value.cobrado_mes)}`, ruta: '/empresa/pagos' },
]);
const mesCorto = (v) => new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { month: 'short', year: '2-digit' });
const fechaCorta = (v) => new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { day: 'numeric', month: 'short' });
const porcentajes = (filas) => {
  const total = filas.reduce((s, f) => s + Number(f.cantidad), 0);
  return filas.map((f) => ({ etiqueta: f.etiqueta, cantidad: Number(f.cantidad), porcentaje: total ? Math.round((Number(f.cantidad) * 1000) / total) / 10 : 0 }));
};
</script>
