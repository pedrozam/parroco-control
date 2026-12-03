<template>
  <PcPageHeader titulo="Control de ticket" descripcion="Escanee el QR del ticket con la cámara del celular para abrir esta página" />
  <PcSkeleton v-if="cargando && !t" class="h-48" />
  <PcEmptyState v-else-if="!t" icono="confirmation_number" titulo="No encontramos el ticket">
    <p class="text-sm text-suave">{{ error || (route.meta.ticketsDeViaje ? 'Puede ser de otro viaje o no estar a su cargo.' : 'Puede ser de otra parroquia o de una campaña que no está a su cargo.') }}</p>
  </PcEmptyState>
  <section v-else class="mx-auto max-w-md rounded-2xl border-2 p-5 text-center" :class="estado.borde">
    <PcIcono :nombre="estado.icono" :tamano="56" :class="estado.color" />
    <p class="mt-2 text-xl font-semibold" :class="estado.color">{{ estado.texto }}</p>
    <p class="mt-4 font-titulo text-3xl font-semibold">{{ ETIQUETA[t.tipo] ?? 'Ticket' }} {{ t.numero }}</p>
    <p class="mt-1">{{ t.nombre }}</p>
    <p class="mt-1 text-sm text-suave">{{ t.campana }} · {{ t.oferta }} · {{ dmy(t.fecha_evento) }}</p>
    <p v-if="t.premio" class="mt-3 rounded-xl bg-alerta/15 p-2 text-sm text-alerta">Ganó: {{ t.premio }}</p>
    <p v-if="t.usado_en" class="mt-3 text-sm text-suave">Usado el {{ fechaHora(t.usado_en) }}{{ t.usado_por ? ` · lo marcó ${t.usado_por}` : '' }}</p>
    <PcBoton v-if="t.valido && t.tipo === 'ENTRADA' && !t.usado_en" class="mt-5" bloque icono="how_to_reg" :cargando="guardando" @click="usar">Dejar pasar</PcBoton>

    <!-- Comida y productos: el pedido entero se entrega con un solo escaneo. -->
    <div v-if="t.pedido" class="mt-5 space-y-3 text-left">
      <p v-if="t.pedido.modalidad" class="rounded-xl bg-hover p-3 text-sm"><PcIcono :nombre="t.pedido.modalidad === 'DELIVERY' ? 'delivery_dining' : 'restaurant'" :tamano="18" class="text-acento" />
        {{ modalidad(t.pedido) }}</p>
      <ul class="divide-y divide-borde rounded-xl border border-borde text-sm">
        <li v-for="l in t.pedido.items" :key="l.id_compra" class="flex flex-wrap items-center gap-2 px-3 py-2">
          <span class="min-w-0 flex-1"><b>{{ l.cantidad }} × {{ l.oferta }}</b><span class="block text-xs text-suave">N° {{ l.numeros.join(', ') }}</span></span>
          <span v-if="l.entrega" class="rounded-full px-2 text-xs" :class="ENTREGA[l.entrega].clase">{{ ENTREGA[l.entrega].texto }}</span>
        </li>
      </ul>
      <template v-if="t.valido">
        <PcBoton v-if="comidaPendiente" bloque variante="secundario" icono="skillet" :cargando="guardando" @click="entregar('EN_PROCESO')">Marcar en proceso de entrega</PcBoton>
        <PcBoton v-if="porEntregar" bloque icono="task_alt" :cargando="guardando" @click="entregar('ENTREGADO')">Marcar todo el pedido como entregado</PcBoton>
      </template>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const route = useRoute();
// Los tickets de las actividades de un viaje llegan por /tv; los de las campañas, por /t.
const base = computed(() => (route.meta.ticketsDeViaje ? '/peregrinaciones' : '/campanas'));
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const t = ref(null);
const error = ref('');

const dmy = (v) => String(v ?? '').slice(0, 10).split('-').reverse().join('/');
const fechaHora = (v) => new Date(v).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' });
const ETIQUETA = { RIFA: 'Número', ENTRADA: 'Entrada', COMIDA: 'Pedido', PRODUCTO: 'Producto' };
const ENTREGA = {
  PENDIENTE: { texto: 'Por entregar', clase: 'bg-alerta/15 text-alerta' },
  EN_PROCESO: { texto: 'En proceso de entrega', clase: 'bg-info/15 text-info' },
  ENTREGADO: { texto: 'Entregado', clase: 'bg-exito/15 text-exito' },
};
const items = computed(() => t.value?.pedido?.items.filter((l) => l.entrega) ?? []);
const comidaPendiente = computed(() => items.value.some((l) => l.tipo === 'COMIDA' && l.entrega === 'PENDIENTE'));
const porEntregar = computed(() => items.value.some((l) => l.entrega !== 'ENTREGADO'));
const bs = (v) => `Bs ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const modalidad = (p) => {
  if (p.modalidad === 'LLEVAR') return `Para llevar, a las ${p.hora}`;
  if (p.modalidad === 'DELIVERY') return `Delivery a las ${p.hora} · ${p.zona} · ${p.direccion} (costo estimado ${bs(p.costo_delivery)}, se cobra al entregar)`;
  return 'Para servirse en el lugar';
};
const estado = computed(() => {
  if (!t.value.valido) return { texto: 'Ticket no válido', icono: 'block', color: 'text-peligro', borde: 'border-peligro' };
  if (t.value.pedido) {
    if (!porEntregar.value) return { texto: 'Pedido entregado', icono: 'task_alt', color: 'text-exito', borde: 'border-exito' };
    if (items.value.some((l) => l.entrega === 'EN_PROCESO')) return { texto: 'En proceso de entrega', icono: 'skillet', color: 'text-info', borde: 'border-info' };
    return { texto: 'Pedido por entregar', icono: 'pending_actions', color: 'text-alerta', borde: 'border-alerta' };
  }
  if (t.value.usado_en) return { texto: 'Ya se usó', icono: 'warning', color: 'text-alerta', borde: 'border-alerta' };
  return { texto: 'Ticket válido', icono: 'verified', color: 'text-exito', borde: 'border-exito' };
});

const cargar = async () => {
  try {
    t.value = await api.get(`${base.value}/tickets/${encodeURIComponent(route.params.codigo)}`);
  } catch (e) {
    error.value = e.message;
  }
};
const usar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post(`${base.value}/tickets/usar`, { codigo: route.params.codigo });
  await cargar();
  toasts.exito(mensaje);
});

const entregar = (etapa) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post(`${base.value}/tickets/entregar`, { codigo: route.params.codigo, etapa });
  await cargar();
  toasts.exito(mensaje);
});

onMounted(() => ejecutar(cargar));
</script>
