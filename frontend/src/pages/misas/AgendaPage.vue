<template>
  <PcPageHeader titulo="Mi agenda" descripcion="Misas y sacramentos que tiene asignados en todas las parroquias donde celebra">
    <PcBoton v-if="google" variante="secundario" icono="event_available" @click="dialogoGoogle = true">Google Calendar</PcBoton>
  </PcPageHeader>

  <div v-if="google && !google.conexion" class="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-acento/40 bg-acento/5 p-4 text-sm">
    <PcIcono nombre="event_available" :tamano="24" class="text-acento" />
    <span class="min-w-0 flex-1"><b>Lleve su agenda en el celular.</b> Conecte su Google Calendar y cada misa o sacramento que le asignen aparece ahí en un minuto.</span>
    <PcBoton icono="link" @click="dialogoGoogle = true">Conectar</PcBoton>
  </div>

  <div class="mb-4 flex items-center gap-2">
    <button type="button" class="grid size-10 place-items-center rounded-lg hover:bg-hover" aria-label="Semanas anteriores" @click="mover(-14)"><PcIcono nombre="chevron_left" /></button>
    <span class="text-sm font-medium">{{ dmy(desde) }} al {{ dmy(sumar(desde, 13)) }}</span>
    <button type="button" class="grid size-10 place-items-center rounded-lg hover:bg-hover" aria-label="Semanas siguientes" @click="mover(14)"><PcIcono nombre="chevron_right" /></button>
  </div>

  <PcSkeleton v-if="cargando && !agenda.length" class="h-48" />
  <PcEmptyState v-else-if="!agenda.length" icono="calendar_month" titulo="No tiene celebraciones en estas dos semanas">
    <p class="text-sm text-suave">Si espera ver su agenda, pida al párroco que vincule su usuario con su registro en Clero.</p>
  </PcEmptyState>
  <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
    <li v-for="e in agenda" :key="`${e.tipo}-${e.id}`" class="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
      <span class="w-36 text-sm font-medium capitalize">{{ nombreDia(e.fecha) }}<br><span class="text-lg">{{ e.hora?.slice(0, 5) ?? '—' }}</span></span>
      <span class="min-w-0 flex-1">
        <span class="block font-medium">{{ e.titulo }}</span>
        <span class="block text-sm text-suave">{{ e.parroquia }}{{ e.lugar ? ` · ${e.lugar}` : '' }}{{ e.intenciones ? ` · ${e.intenciones} ${e.intenciones === '1' ? 'intención' : 'intenciones'}` : '' }} · {{ e.duracion_min }} min</span>
      </span>
      <PcEstadoBadge :texto="e.tipo === 'MISA' ? 'Misa' : 'Sacramento'" :tono="e.tipo === 'MISA' ? 'info' : 'exito'" />
    </li>
  </ul>

  <div class="mt-8"><PcAgendaClero /></div>

  <PcDialog v-model="dialogoGoogle" titulo="Google Calendar y celular" descripcion="Su agenda en Google Calendar o en cualquier calendario">
    <PcGoogleCalendar v-if="dialogoGoogle" :datos="google" @cambio="(g) => (google = g)" />
    <template #pie><PcBoton variante="secundario" @click="dialogoGoogle = false">Cerrar</PcBoton></template>
  </PcDialog>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';

const { cargando, ejecutar } = useCarga();
const agenda = ref([]);
const google = ref(null);
const dialogoGoogle = ref(false);
const desde = ref(new Date().toLocaleDateString('en-CA'));

const fecha = (v) => (v ? String(v).slice(0, 10) : '');
const dmy = (v) => fecha(v).split('-').reverse().join('/');
const sumar = (v, n) => { const d = new Date(`${v}T12:00:00`); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const nombreDia = (v) => new Date(`${fecha(v)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'short', day: 'numeric', month: 'short' });

const cargar = () => ejecutar(async () => {
  agenda.value = (await api.get(`/colaboraciones/agenda?desde=${desde.value}&hasta=${sumar(desde.value, 13)}`)).datos;
});
const mover = (n) => { desde.value = sumar(desde.value, n); cargar(); };

onMounted(async () => {
  cargar();
  google.value = await api.get('/pastoral/google').catch(() => null);
});
</script>
