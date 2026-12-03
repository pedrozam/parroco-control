<template>
  <!-- Un pedido (una o varias líneas de la misma campaña): comprador, lo que lleva con su entrega, cómo se entrega y el pago. -->
  <div class="space-y-1.5">
    <div class="flex flex-wrap items-start gap-2">
      <p class="min-w-0 flex-1 font-semibold">{{ pedido.nombre }}<span v-if="pedido.id" class="font-normal text-suave"> · pedido {{ pedido.id }}</span></p>
      <PcEstadoBadge :texto="pedido.estado_descripcion" :tono="pedido.estado_tono" />
    </div>
    <ul class="space-y-0.5 text-sm">
      <li v-for="l in pedido.lineas" :key="l.id" class="flex flex-wrap items-center gap-x-2">
        <span class="min-w-0 flex-1">{{ l.oferta }} <span class="text-suave">· {{ detalle(l) }}</span></span>
        <span v-if="l.entrega" class="rounded-full px-2 text-xs" :class="ENTREGA[l.entrega].clase">{{ ENTREGA[l.entrega].texto }}</span>
        <span class="tabular-nums">{{ bs(l.monto) }}</span>
      </li>
    </ul>
    <p v-if="pedido.pedido?.modalidad" class="text-sm"><PcIcono :nombre="pedido.pedido.modalidad === 'DELIVERY' ? 'delivery_dining' : 'restaurant'" :tamano="16" class="text-acento" />
      {{ modalidad(pedido.pedido) }}</p>
    <p class="text-sm"><b>{{ bs(pedido.monto) }}</b> · {{ pedido.canal === 'LOCAL' ? 'en la parroquia' : 'en línea' }}{{ pedido.medio ? ` · ${pedido.medio}` : '' }}{{ pedido.cuenta ? ` · ${pedido.cuenta}` : '' }}
      <template v-if="mostrarVendedor && pedido.vendedor"> · vendió {{ pedido.vendedor }}</template>
      <template v-if="compacto"> · {{ fechaHora(pedido.fecha) }}</template></p>
    <p v-if="!compacto && (pedido.telefono || pedido.correo)" class="text-sm text-suave">
      <a v-if="pedido.telefono" :href="`tel:${pedido.telefono}`" class="text-acento">{{ pedido.telefono }}</a><template v-if="pedido.telefono && pedido.correo"> · </template>
      <a v-if="pedido.correo" :href="`mailto:${pedido.correo}`" class="break-all text-acento">{{ pedido.correo }}</a></p>
    <p v-if="pedido.estado === 'RESERVADA'" class="text-xs text-suave">Esperando el comprobante hasta el {{ fechaHora(pedido.reserva_hasta) }}</p>
    <p v-if="pedido.motivo" class="text-sm text-peligro">{{ pedido.motivo }}</p>
  </div>
</template>

<script setup>
import { MODALIDADES } from '@/utils/talonario';

defineProps({
  pedido: { type: Object, required: true },
  mostrarVendedor: { type: Boolean, default: false },
  compacto: { type: Boolean, default: false },
});

const ENTREGA = {
  PENDIENTE: { texto: 'Por entregar', clase: 'bg-alerta/15 text-alerta' },
  EN_PROCESO: { texto: 'En proceso de entrega', clase: 'bg-info/15 text-info' },
  ENTREGADO: { texto: 'Entregado', clase: 'bg-exito/15 text-exito' },
};
const bs = (v) => `Bs ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fechaHora = (v) => (v ? new Date(v).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' }) : '');
const detalle = (l) => {
  if (l.tipo === 'RIFA') return `números ${l.numeros.join(', ')}`;
  if (l.numeros?.length && l.numeros.length <= 6) return `${l.cantidad} · N° ${l.numeros.join(', ')}`;
  return `${l.cantidad} unidad(es)`;
};
const modalidad = (p) => {
  if (p.modalidad === 'LLEVAR') return `${MODALIDADES.LLEVAR}, a las ${p.hora}`;
  if (p.modalidad === 'DELIVERY') return `Delivery a las ${p.hora}, ${p.zona}: ${p.direccion} (costo estimado ${bs(p.costo_delivery)}, se paga al recibir)`;
  return MODALIDADES[p.modalidad];
};
</script>
