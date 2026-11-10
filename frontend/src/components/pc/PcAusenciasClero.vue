<template>
  <section v-if="d" class="space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 class="text-lg font-semibold">Ausencias</h2>
      <PcBoton v-if="d.puede" variante="secundario" icono="event_busy" @click="abrir">Registrar ausencia</PcBoton>
    </div>
    <p class="text-sm text-suave">Mientras está ausente no se le asignan misas ni sacramentos, ni a mano ni solos.</p>
    <p v-if="!d.ausencias.length" class="text-sm text-suave">No tiene ausencias registradas.</p>
    <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
      <li v-for="a in d.ausencias" :key="a.id" class="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
        <span class="min-w-0 flex-1"><b>{{ dmy(a.desde) }} al {{ dmy(a.hasta) }}</b><span class="block text-suave">{{ a.motivo }}</span></span>
        <PcEstadoBadge :texto="a.estado === 'ANULADA' ? 'Anulada' : a.pasada ? 'Pasada' : 'Vigente'" :tono="a.estado === 'ANULADA' || a.pasada ? 'neutro' : 'alerta'" />
        <PcBoton v-if="d.puede && a.estado === 'ACTIVA' && !a.pasada" variante="fantasma" icono="block" @click="anular(a)">Anular</PcBoton>
      </li>
    </ul>
  </section>

  <PcDialog v-model="dialogo" titulo="Registrar ausencia" descripcion="Vacaciones, viajes o retiros. Sus misas programadas de esos días quedan sin celebrante para reasignar">
    <form id="form-ausencia" class="space-y-4" @submit.prevent="guardar">
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="form.desde" etiqueta="Desde" :minimo="hoy" :maximo="String(d?.hasta_max ?? '').slice(0, 10)" ayuda="De hoy a un año adelante" requerido />
        <PcFecha v-model="form.hasta" etiqueta="Hasta" :minimo="form.desde || hoy" :maximo="hastaMax" ayuda="Hasta 90 días después de «Desde»" requerido />
      </div>
      <PcInput v-model="form.motivo" etiqueta="Motivo" ayuda="Por ejemplo: vacaciones, retiro espiritual" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { desde: '', hasta: '', motivo: '' })" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-ausencia" :cargando="cargando">Registrar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Ausencias de un sacerdote, diácono u obispo: lo sacan de la asignación esos días.
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const props = defineProps({ idClero: { type: Number, required: true } });
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const d = ref(null);
const dialogo = ref(false);
const form = reactive({ desde: '', hasta: '', motivo: '' });

const dmy = (v) => String(v ?? '').slice(0, 10).split('-').reverse().join('/');
const hoy = computed(() => String(d.value?.hoy ?? '').slice(0, 10));
const hastaMax = computed(() => {
  if (!form.desde) return null;
  const x = new Date(`${form.desde}T12:00:00`);
  x.setDate(x.getDate() + 90);
  return x.toLocaleDateString('en-CA');
});

const cargar = async () => { d.value = await api.get(`/parroquia/clero/${props.idClero}/ausencias`).catch(() => null); };
const abrir = () => { Object.assign(form, { desde: '', hasta: '', motivo: '' }); dialogo.value = true; };
const enviar = (datos, despues) => ejecutar(async () => {
  const { mensaje } = await api.post('/parroquia/clero/ausencias', datos);
  toasts.exito(mensaje);
  despues?.();
  await cargar();
});
const guardar = () => enviar({ ...form, id_clero: props.idClero, transaccion: 'CREAR_AUSENCIA' }, () => { dialogo.value = false; });
const anular = (a) => enviar({ id: a.id, transaccion: 'ANULAR_AUSENCIA' });

onMounted(cargar);
</script>
