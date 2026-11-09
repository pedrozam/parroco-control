<template>
  <PcPageHeader titulo="Control de ticket" descripcion="Escanee el QR del ticket con la cámara del celular para abrir esta página" />
  <PcSkeleton v-if="cargando && !t" class="h-48" />
  <PcEmptyState v-else-if="!t" icono="confirmation_number" titulo="No encontramos el ticket">
    <p class="text-sm text-suave">{{ error || (route.meta.ticketsDeViaje ? 'Puede ser de otro viaje o no estar a su cargo.' : 'Puede ser de otra parroquia o de una campaña que no está a su cargo.') }}</p>
  </PcEmptyState>
  <section v-else class="mx-auto max-w-md rounded-2xl border-2 p-5 text-center" :class="estado.borde">
    <PcIcono :nombre="estado.icono" :tamano="56" :class="estado.color" />
    <p class="mt-2 text-xl font-semibold" :class="estado.color">{{ estado.texto }}</p>
    <p class="mt-4 font-titulo text-3xl font-semibold">{{ t.tipo === 'RIFA' ? 'Número' : 'Entrada' }} {{ t.numero }}</p>
    <p class="mt-1">{{ t.nombre }}</p>
    <p class="mt-1 text-sm text-suave">{{ t.campana }} · {{ t.oferta }} · {{ dmy(t.fecha_evento) }}</p>
    <p v-if="t.premio" class="mt-3 rounded-xl bg-alerta/15 p-2 text-sm text-alerta">Ganó: {{ t.premio }}</p>
    <p v-if="t.usado_en" class="mt-3 text-sm text-suave">Usado el {{ fechaHora(t.usado_en) }}{{ t.usado_por ? ` · lo marcó ${t.usado_por}` : '' }}</p>
    <PcBoton v-if="t.valido && t.tipo === 'ENTRADA' && !t.usado_en" class="mt-5" bloque icono="how_to_reg" :cargando="guardando" @click="usar">Dejar pasar</PcBoton>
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
const estado = computed(() => {
  if (!t.value.valido) return { texto: 'Ticket no válido', icono: 'block', color: 'text-peligro', borde: 'border-peligro' };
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

onMounted(() => ejecutar(cargar));
</script>
