<template>
  <section class="rounded-2xl border border-borde bg-superficie p-4">
    <div class="mb-3 flex flex-wrap items-center gap-2">
      <h2 class="flex flex-1 items-center gap-2 text-lg font-semibold"><PcIcono nombre="account_balance_wallet" class="text-acento" />Estado de situación</h2>
      <RouterLink to="/contabilidad/reportes" class="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-acento">Reportes<PcIcono nombre="chevron_right" :tamano="18" /></RouterLink>
    </div>

    <ul v-if="d.alertas.length" class="mb-4 space-y-2">
      <li v-for="(a, i) in d.alertas" :key="i">
        <RouterLink :to="a.ruta" class="flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2 text-sm font-medium transition hover:bg-hover"
                    :class="a.tono === 'peligro' ? 'border-peligro/40 bg-peligro/10' : 'border-alerta/40 bg-alerta/10'">
          <PcIcono :nombre="a.tono === 'peligro' ? 'error' : 'warning'" :class="a.tono === 'peligro' ? 'text-peligro' : 'text-alerta'" />
          <span class="flex-1">{{ a.texto }}</span><PcIcono nombre="chevron_right" class="text-suave" />
        </RouterLink>
      </li>
    </ul>
    <p v-else class="mb-4 flex items-center gap-2 text-sm text-exito"><PcIcono nombre="check_circle" :tamano="20" />Sin alertas: el flujo económico está en orden.</p>

    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div v-for="k in kpis" :key="k.t" class="rounded-xl border border-borde bg-elevada p-3">
        <p class="text-xs text-suave">{{ k.t }}</p>
        <p class="mt-1 text-xl font-semibold" :class="k.c">Bs {{ numero(k.v, 2) }}</p>
      </div>
    </div>

    <div class="mt-4 grid gap-4 lg:grid-cols-2">
      <div>
        <h3 class="mb-2 text-sm font-semibold">Ingresos y gastos de los últimos 6 meses</h3>
        <Grafica :etiquetas="d.meses.map((m) => mesCorto(m.mes))" :series="[{ nombre: 'Ingresos', valores: d.meses.map((m) => Number(m.ingresos)), color: '#1E9E5A' },
          { nombre: 'Gastos', valores: d.meses.map((m) => Number(m.gastos)), color: '#D64545' }]" moneda :alto="260" />
      </div>
      <div>
        <h3 class="mb-2 text-sm font-semibold">Gastos de este mes por categoría</h3>
        <Grafica v-if="d.gastos_categoria.length" :filas="porcentajes(d.gastos_categoria)" tipo="doughnut" moneda :alto="260" />
        <p v-else class="rounded-xl border border-dashed border-borde p-6 text-center text-sm text-suave">Todavía no hay gastos este mes.</p>
      </div>
    </div>

    <details class="mt-3 text-sm">
      <summary class="min-h-11 cursor-pointer py-2 font-medium text-acento">Saldo de cada cuenta ({{ d.cuentas.length }})</summary>
      <ul class="divide-y divide-borde">
        <li v-for="c in d.cuentas" :key="c.nombre" class="flex justify-between gap-3 py-2"><span>{{ c.nombre }} <span class="text-suave">· {{ c.tipo }}</span></span>
          <b :class="Number(c.saldo) < 0 && 'text-peligro'">Bs {{ numero(c.saldo, 2) }}</b></li>
      </ul>
    </details>
  </section>
</template>

<script setup>
// Estado de situación de la parroquia: saldos, resultado del mes, tendencia y alertas del flujo económico.
import { computed, defineAsyncComponent } from 'vue';
import { numero } from '@/utils/estadisticas';

const Grafica = defineAsyncComponent(() => import('@/components/Grafica.vue'));
const props = defineProps({ d: { type: Object, required: true } });
const resultado = computed(() => Number(props.d.mes.ingresos) - Number(props.d.mes.gastos));
const kpis = computed(() => [
  { t: 'Saldo en cuentas', v: props.d.total, c: Number(props.d.total) < 0 ? 'text-peligro' : '' },
  { t: 'Ingresos del mes', v: props.d.mes.ingresos, c: 'text-exito' },
  { t: 'Gastos del mes', v: props.d.mes.gastos, c: '' },
  { t: 'Resultado del mes', v: resultado.value, c: resultado.value < 0 ? 'text-peligro' : 'text-exito' },
]);
const mesCorto = (v) => new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { month: 'short', year: '2-digit' });
const porcentajes = (filas) => {
  const total = filas.reduce((s, f) => s + Number(f.cantidad), 0);
  return filas.map((f) => ({ etiqueta: f.etiqueta, cantidad: Number(f.cantidad), porcentaje: total ? Math.round((Number(f.cantidad) * 1000) / total) / 10 : 0 }));
};
</script>
