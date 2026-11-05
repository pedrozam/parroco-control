<template>
  <div class="space-y-6">
    <section class="grid gap-3 sm:grid-cols-3">
      <article class="rounded-2xl border border-borde bg-superficie p-4">
        <p class="text-sm text-suave">Situación</p>
        <p class="mt-2"><PcEstadoBadge :texto="s.situacion.descripcion" :tono="s.situacion.tono" /></p>
        <p v-if="s.motivo && s.situacion.estado === 'SUSPENDIDA'" class="mt-2 text-xs text-suave">{{ s.motivo }}</p>
      </article>
      <article class="rounded-2xl border border-borde bg-superficie p-4">
        <p class="text-sm text-suave">{{ s.situacion.prueba ? 'Uso gratis hasta' : 'Vigente hasta' }}</p>
        <p class="mt-1 font-titulo text-2xl font-semibold">{{ s.situacion.vence ? dmy(s.situacion.vence) : 'Sin vencimiento' }}</p>
        <p class="text-xs text-suave">{{ textoVence }}</p>
      </article>
      <article class="rounded-2xl border border-borde bg-superficie p-4">
        <p class="text-sm text-suave">{{ s.periodicidad === 'ANUAL' ? 'Pago anual' : 'Pago mensual' }}</p>
        <p class="mt-1 font-titulo text-2xl font-semibold">Bs {{ bs(s.monto_periodo) }}</p>
        <p v-if="s.periodicidad === 'ANUAL'" class="text-xs text-suave">Equivale a Bs {{ bs(s.monto_mensual) }} al mes, con {{ 12 - s.plan.meses_pagados_anual }} meses sin costo</p>
      </article>
    </section>

    <section>
      <h2 class="mb-3 font-titulo text-lg font-semibold">Lo contratado</h2>
      <div class="grid gap-3 sm:grid-cols-3">
        <article v-for="r in recursos" :key="r.clave" class="rounded-2xl border border-borde bg-superficie p-4">
          <div class="flex items-baseline justify-between gap-2">
            <p class="text-sm font-medium">{{ r.titulo }}</p>
            <p class="text-sm text-suave">{{ s.uso[r.clave] }} de {{ s.cantidades[r.clave] }}</p>
          </div>
          <div class="mt-2 h-2 overflow-hidden rounded-full bg-hover" role="progressbar" :aria-valuenow="s.uso[r.clave]" :aria-valuemax="s.cantidades[r.clave]" :aria-label="r.titulo">
            <div class="h-full rounded-full" :class="s.uso[r.clave] >= s.cantidades[r.clave] ? 'bg-alerta' : 'bg-acento'" :style="{ width: `${Math.min(100, (100 * s.uso[r.clave]) / s.cantidades[r.clave])}%` }" />
          </div>
        </article>
      </div>
    </section>

    <section class="grid gap-6 lg:grid-cols-2">
      <div>
        <h2 class="mb-3 font-titulo text-lg font-semibold">Módulos</h2>
        <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
          <li v-for="t in s.incluidos" :key="t" class="flex items-center justify-between gap-3 px-4 py-2"><span>{{ t }}</span><span class="text-suave">Incluido</span></li>
          <li v-for="m in contratados" :key="m.id" class="flex items-center justify-between gap-3 px-4 py-2"><span>{{ m.titulo }}</span><span class="text-suave">Bs {{ bs(m.precio_mensual) }} al mes</span></li>
        </ul>
      </div>
      <div>
        <h2 class="mb-3 font-titulo text-lg font-semibold">Parroquias</h2>
        <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
          <li v-for="p in s.parroquias" :key="p.id" class="px-4 py-2">{{ p.nombre }}</li>
        </ul>
        <p class="mt-3 text-xs text-suave">Titular: {{ s.titular.nombres }} {{ s.titular.apellidos }} · {{ s.titular.correo }}. Desde el {{ dmy(s.fecha_inicio) }}.</p>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({ suscripcion: { type: Object, required: true } });
const s = computed(() => props.suscripcion);

const recursos = [
  { clave: 'parroquias', titulo: 'Parroquias' },
  { clave: 'templos', titulo: 'Templos y capillas' },
  { clave: 'usuarios', titulo: 'Usuarios' },
];
const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => String(v).slice(0, 10).split('-').reverse().join('/');
const contratados = computed(() => s.value.opciones.filter((m) => s.value.modulos.includes(m.id)));
const textoVence = computed(() => {
  const x = s.value.situacion;
  if (x.dias == null) return '';
  if (x.estado === 'SUSPENDIDA') return 'Sólo consulta mientras esté suspendida';
  if (x.dias > 1) return `Faltan ${x.dias} días`;
  if (x.dias === 1) return 'Vence mañana';
  if (x.dias === 0) return 'Vence hoy';
  if (x.estado === 'EN_GRACIA') return `Días de gracia hasta el ${dmy(x.gracia_hasta)}; después, sólo consulta`;
  return 'Sólo consulta hasta renovar';
});
</script>
