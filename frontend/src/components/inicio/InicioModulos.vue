<template>
  <section v-if="hay" class="rounded-2xl border border-borde bg-superficie p-4">
    <div class="mb-3 flex flex-wrap items-center gap-2">
      <h2 class="flex flex-1 items-center gap-2 text-lg font-semibold"><PcIcono nombre="insights" class="text-acento" />La parroquia en números</h2>
      <RouterLink v-if="estadisticas" to="/estadisticas" class="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-acento">Generar estadísticas<PcIcono nombre="chevron_right" :tamano="18" /></RouterLink>
    </div>
    <div v-if="d.feligreses" class="mb-4 grid grid-cols-2 gap-3 sm:w-fit">
      <RouterLink to="/feligreses" class="rounded-xl border border-borde bg-elevada p-3 hover:bg-hover"><p class="text-xs text-suave">Feligreses</p><p class="text-2xl font-semibold">{{ numero(d.feligreses.total) }}</p></RouterLink>
      <div class="rounded-xl border border-borde bg-elevada p-3"><p class="text-xs text-suave">Registrados este mes</p><p class="text-2xl font-semibold">{{ numero(d.feligreses.nuevos_mes) }}</p></div>
    </div>
    <div class="grid gap-4 lg:grid-cols-2">
      <div v-if="d.sacramentos">
        <h3 class="mb-2 text-sm font-semibold">Sacramentos celebrados en {{ new Date().getFullYear() }}</h3>
        <Grafica v-if="d.sacramentos.length" :filas="d.sacramentos" :alto="260" />
        <p v-else class="rounded-xl border border-dashed border-borde p-6 text-center text-sm text-suave">Todavía no hay sacramentos celebrados este año.</p>
      </div>
      <div v-if="d.misas">
        <h3 class="mb-2 text-sm font-semibold">Misas e intenciones de los últimos 6 meses</h3>
        <Grafica :etiquetas="d.misas.map((m) => mesCorto(m.mes))" :series="[{ nombre: 'Misas', valores: d.misas.map((m) => Number(m.misas)) },
          { nombre: 'Intenciones', valores: d.misas.map((m) => Number(m.intenciones)) }]" :alto="260" />
      </div>
      <div v-if="d.catequesis">
        <h3 class="mb-2 text-sm font-semibold">Inscritos en catequesis por curso</h3>
        <Grafica v-if="d.catequesis.length" :filas="d.catequesis" :alto="260" />
        <p v-else class="rounded-xl border border-dashed border-borde p-6 text-center text-sm text-suave">No hay personas inscritas en este momento.</p>
      </div>
    </div>
  </section>
</template>

<script setup>
// Resumen de los módulos contratados, para el párroco.
import { computed, defineAsyncComponent } from 'vue';
import { numero } from '@/utils/estadisticas';

const Grafica = defineAsyncComponent(() => import('@/components/Grafica.vue'));
// solo: partes del módulo en que se trabaja (feligreses, sacramentos, misas, catequesis); sin él, todas.
const props = defineProps({ d: { type: Object, required: true }, estadisticas: { type: Boolean, default: false }, solo: { type: Array, default: null } });
const d = computed(() => (props.solo ? Object.fromEntries(Object.entries(props.d).filter(([k]) => props.solo.includes(k))) : props.d));
const hay = computed(() => ['sacramentos', 'misas', 'catequesis', 'feligreses'].some((k) => d.value[k]));
const mesCorto = (v) => new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { month: 'short', year: '2-digit' });
</script>
