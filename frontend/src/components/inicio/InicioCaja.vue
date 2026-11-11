<template>
  <section class="rounded-2xl border border-borde bg-superficie p-4">
    <div class="mb-3 flex flex-wrap items-center gap-2">
      <h2 class="flex flex-1 items-center gap-2 text-lg font-semibold"><PcIcono nombre="point_of_sale" class="text-acento" />{{ d.nombre }}</h2>
      <RouterLink to="/contabilidad" class="inline-flex min-h-11 items-center gap-1 rounded-xl bg-acento px-3 text-sm font-semibold text-sobre-acento hover:bg-acento-fuerte">
        <PcIcono nombre="add" :tamano="20" />Registrar ingreso o gasto</RouterLink>
      <RouterLink to="/contabilidad/cajas" class="inline-flex min-h-11 items-center gap-1 rounded-xl border border-borde bg-elevada px-3 text-sm font-semibold hover:bg-hover">
        <PcIcono nombre="fact_check" :tamano="20" />{{ d.sesion ? 'Arqueo' : 'Abrir caja' }}</RouterLink>
    </div>
    <RouterLink v-if="d.por_confirmar" to="/contabilidad" class="mb-3 flex min-h-11 items-center gap-3 rounded-xl border border-alerta/40 bg-alerta/10 px-3 text-sm font-medium">
      <PcIcono nombre="pending_actions" class="text-alerta" /><span class="flex-1">{{ d.por_confirmar }} entrega(s) de dinero por confirmar</span><PcIcono nombre="chevron_right" />
    </RouterLink>
    <div class="grid grid-cols-3 gap-3">
      <div class="rounded-xl border border-borde bg-elevada p-3"><p class="text-xs text-suave">Saldo</p><p class="mt-1 text-xl font-semibold">Bs {{ numero(d.saldo, 2) }}</p></div>
      <div class="rounded-xl border border-borde bg-elevada p-3"><p class="text-xs text-suave">Recibido hoy</p><p class="mt-1 text-xl font-semibold text-exito">Bs {{ numero(d.hoy?.ingresos, 2) }}</p></div>
      <div class="rounded-xl border border-borde bg-elevada p-3"><p class="text-xs text-suave">Gastado o entregado hoy</p><p class="mt-1 text-xl font-semibold">Bs {{ numero(d.hoy?.gastos, 2) }}</p></div>
    </div>
    <p class="mt-2 text-xs text-suave">{{ d.sesion ? `Caja abierta desde el ${new Date(d.sesion.desde).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' })}` : 'La caja no está abierta.' }}</p>
    <h3 v-if="d.ultimos.length" class="mt-4 text-sm font-semibold">Últimos movimientos</h3>
    <ul class="divide-y divide-borde text-sm">
      <li v-for="m in d.ultimos" :key="m.id" class="flex items-center gap-3 py-2">
        <PcIcono :nombre="m.entra ? 'south_west' : 'north_east'" :class="m.entra ? 'text-exito' : 'text-suave'" :tamano="20" />
        <span class="min-w-0 flex-1 truncate">{{ m.descripcion }}</span>
        <span class="shrink-0 font-medium" :class="m.entra && 'text-exito'">{{ m.entra ? '+' : '−' }} Bs {{ numero(m.monto, 2) }}</span>
      </li>
    </ul>
  </section>
</template>

<script setup>
// La caja de quien cobra: saldo, lo de hoy, lo que tiene por confirmar y sus últimos movimientos.
import { numero } from '@/utils/estadisticas';

defineProps({ d: { type: Object, required: true } });
</script>
