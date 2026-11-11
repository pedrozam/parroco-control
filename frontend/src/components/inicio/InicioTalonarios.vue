<template>
  <section class="rounded-2xl border border-borde bg-superficie p-4">
    <div class="mb-3 flex flex-wrap items-center gap-2">
      <h2 class="flex flex-1 items-center gap-2 text-lg font-semibold"><PcIcono nombre="receipt_long" class="text-acento" />Talonarios en uso</h2>
      <RouterLink to="/cobros/talonarios" class="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-acento">Talonarios<PcIcono nombre="chevron_right" :tamano="18" /></RouterLink>
    </div>
    <p v-if="!d.length" class="text-sm text-suave">No hay talonarios activos.</p>
    <ul v-else class="space-y-3">
      <li v-for="t in d" :key="t.nombre" class="text-sm">
        <div class="flex flex-wrap justify-between gap-2">
          <span class="font-medium">{{ t.nombre }}</span>
          <span :class="poco(t) ? 'font-semibold text-alerta' : 'text-suave'">Siguiente Nº {{ t.siguiente }} · quedan {{ t.restantes }}{{ poco(t) ? ': pida uno nuevo' : '' }}</span>
        </div>
        <div class="mt-1 h-2 overflow-hidden rounded-full bg-elevada" role="progressbar" :aria-valuenow="usado(t)" aria-valuemin="0" aria-valuemax="100" :aria-label="`Uso de ${t.nombre}`">
          <div class="h-full rounded-full" :class="poco(t) ? 'bg-alerta' : 'bg-acento'" :style="{ width: `${usado(t)}%` }" />
        </div>
      </li>
    </ul>
  </section>
</template>

<script setup>
// Talonarios activos: cuántos números quedan y aviso cuando se están acabando.
defineProps({ d: { type: Array, required: true } });
const usado = (t) => Math.round(((Number(t.total) - Number(t.restantes)) * 100) / Math.max(1, Number(t.total)));
const poco = (t) => Number(t.restantes) <= Math.max(5, Number(t.total) * 0.1);
</script>
