<template>
  <PcPageHeader titulo="Sostenibilidad" descripcion="Lo que entra y lo que sale de la empresa en los últimos 12 meses" />
  <PcSkeleton v-if="!d" class="h-64" />
  <div v-else class="space-y-6">
    <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div v-for="t in tarjetas" :key="t.titulo" class="rounded-2xl border border-borde bg-superficie p-4">
        <p class="text-sm text-suave">{{ t.titulo }}</p>
        <p class="mt-1 font-titulo text-2xl font-semibold tabular-nums">{{ t.valor }}</p>
        <p v-if="t.ayuda" class="mt-1 text-xs text-suave">{{ t.ayuda }}</p>
      </div>
    </div>

    <section class="rounded-2xl border border-borde bg-superficie p-4">
      <div class="mb-3 flex flex-wrap items-center gap-3">
        <h2 class="min-w-0 basis-full font-semibold sm:flex-1 sm:basis-auto">Ingresos y gastos por mes</h2>
        <ul class="flex flex-1 gap-4 text-sm sm:flex-none" aria-label="Leyenda">
          <li class="flex items-center gap-2"><span class="size-3 rounded-sm" style="background: var(--pc-serie-1)" />Ingresos</li>
          <li class="flex items-center gap-2"><span class="size-3 rounded-sm" style="background: var(--pc-serie-2)" />Gastos</li>
        </ul>
        <button type="button" class="text-sm text-acento hover:underline" @click="tabla = !tabla">{{ tabla ? 'Ver gráfico' : 'Ver tabla' }}</button>
      </div>

      <div v-if="!tabla" class="relative">
        <div class="flex h-56 items-end gap-1 border-b border-borde sm:gap-2" role="img" :aria-label="`Ingresos y gastos de ${d.meses.length} meses. El detalle está en Ver tabla.`">
          <div v-for="(m, i) in d.meses" :key="m.mes" class="group relative flex h-full min-w-0 flex-1 items-end justify-center gap-[2px]" tabindex="0"
               @mouseenter="activo = i" @mouseleave="activo = null" @focus="activo = i" @blur="activo = null">
            <span class="w-full max-w-4 rounded-t-[4px]" :style="{ height: alto(m.ingresos), background: 'var(--pc-serie-1)' }" />
            <span class="w-full max-w-4 rounded-t-[4px]" :style="{ height: alto(m.gastos), background: 'var(--pc-serie-2)' }" />
            <span v-if="activo === i" class="pointer-events-none absolute bottom-full z-10 mb-2 w-max rounded-xl border border-borde bg-elevada px-3 py-2 text-xs shadow-xl"
                  :class="i < d.meses.length / 2 ? 'left-0' : 'right-0'">
              <b class="block">{{ nombreMes(m.mes) }}</b>
              <span class="block">Ingresos: {{ bs(m.ingresos) }}</span>
              <span class="block">Gastos: {{ bs(m.gastos) }}</span>
              <span class="block">Resultado: {{ bs(m.resultado) }}</span>
            </span>
          </div>
        </div>
        <div class="mt-1 flex gap-1 text-[10px] text-suave sm:gap-2 sm:text-xs">
          <span v-for="m in d.meses" :key="m.mes" class="min-w-0 flex-1 truncate text-center">{{ mesCorto(m.mes) }}</span>
        </div>
      </div>
      <div v-else class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="text-left text-suave"><tr><th class="py-1 pr-3 font-medium">Mes</th><th class="py-1 pr-3 text-right font-medium">Ingresos</th><th class="py-1 pr-3 text-right font-medium">Gastos</th><th class="py-1 text-right font-medium">Resultado</th></tr></thead>
          <tbody class="divide-y divide-borde tabular-nums">
            <tr v-for="m in d.meses" :key="m.mes"><td class="py-1.5 pr-3">{{ nombreMes(m.mes) }}</td><td class="py-1.5 pr-3 text-right">{{ bs(m.ingresos) }}</td>
              <td class="py-1.5 pr-3 text-right">{{ bs(m.gastos) }}</td><td class="py-1.5 text-right font-medium">{{ bs(m.resultado) }}</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="grid gap-4 md:grid-cols-2">
      <div v-for="tipo in ['INGRESO', 'GASTO']" :key="tipo" class="rounded-2xl border border-borde bg-superficie p-4">
        <h2 class="mb-2 font-semibold">{{ tipo === 'INGRESO' ? 'De dónde vienen los ingresos' : 'En qué se gasta' }}</h2>
        <p v-if="!porTipo(tipo).length" class="text-sm text-suave">Nada en los últimos 12 meses.</p>
        <ul v-else class="space-y-1 text-sm">
          <li v-for="c in porTipo(tipo)" :key="c.categoria" class="flex justify-between gap-3"><span class="min-w-0 truncate">{{ c.categoria }}</span><span class="tabular-nums">{{ bs(c.monto) }}</span></li>
        </ul>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';

const { ejecutar } = useCarga();
const d = ref(null);
const tabla = ref(false);
const activo = ref(null);

const bs = (v) => `Bs ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fechaMes = (m) => new Date(`${m}-15T12:00:00`);
const nombreMes = (m) => fechaMes(m).toLocaleDateString('es-BO', { month: 'long', year: 'numeric' });
const mesCorto = (m) => fechaMes(m).toLocaleDateString('es-BO', { month: 'short' }).replace('.', '');
const maximo = computed(() => Math.max(1, ...(d.value?.meses ?? []).flatMap((m) => [Number(m.ingresos), Number(m.gastos)])));
// Un valor mayor que cero siempre se ve, aunque sea pequeño.
const alto = (v) => (Number(v) > 0 ? `max(2px, ${(Number(v) / maximo.value) * 100}%)` : '0');
const porTipo = (t) => (d.value?.por_categoria ?? []).filter((c) => c.tipo === t);

const tarjetas = computed(() => {
  const x = d.value;
  return [
    { titulo: 'Saldo en cuentas', valor: bs(x.saldo) },
    { titulo: 'Meses que cubre el saldo', valor: x.meses_cubiertos === null ? '—' : String(x.meses_cubiertos).replace('.', ','), ayuda: `Con ${bs(x.gasto_referencia)} al mes: el mayor entre el gasto promedio (${bs(x.gasto_promedio)}) y el costo fijo` },
    { titulo: 'Costo fijo mensual', valor: bs(x.costo_fijo_mensual), ayuda: 'Gastos programados llevados a un mes' },
    { titulo: 'Ingreso mensual de suscripciones', valor: bs(x.ingreso_mensual_suscripciones), ayuda: Number(x.comisiones_pendientes) ? `Comisiones por pagar: ${bs(x.comisiones_pendientes)}` : 'De las suscripciones al día' },
  ];
});

onMounted(() => ejecutar(async () => { d.value = await api.get('/empresa-contable/sostenibilidad'); }));
</script>
