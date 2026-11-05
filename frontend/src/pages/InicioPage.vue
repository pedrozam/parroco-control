<template>
  <PcPageHeader :titulo="saludo" :descripcion="descripcion" />
  <RouterLink v-if="sesion.entregasRecibidas" to="/entregas" class="mb-6 flex items-center gap-3 rounded-2xl border border-acento/40 bg-acento/10 p-4 transition hover:bg-acento/15">
    <PcIcono nombre="move_down" :tamano="28" class="shrink-0 text-acento" />
    <span class="min-w-0 flex-1"><span class="block font-semibold">{{ sesion.entregasRecibidas === 1 ? 'Le entregan una parroquia' : `Le entregan ${sesion.entregasRecibidas} parroquias` }}</span>
      <span class="text-sm text-suave">Revise el acta y acepte la entrega para empezar a administrarla.</span></span>
    <PcIcono nombre="chevron_right" class="text-suave" />
  </RouterLink>
  <section v-if="sesion.tareas.length" class="mb-6 rounded-2xl border border-borde bg-superficie p-4">
    <h2 class="mb-2 flex items-center gap-2 font-semibold"><PcIcono nombre="cleaning_services" class="text-acento" />Sus tareas de hoy</h2>
    <ul class="divide-y divide-borde">
      <li v-for="t in sesion.tareas" :key="t.id" class="flex flex-wrap items-center gap-3 py-2 text-sm">
        <span class="min-w-0 flex-1"><span class="font-medium">{{ t.tarea }}</span><span class="block text-suave">{{ t.ambiente }} · {{ t.inmueble }}</span></span>
        <PcEstadoBadge v-if="t.cumplido" texto="Cumplida" tono="exito" />
        <PcBoton v-else icono="task_alt" :cargando="marcando === t.id" @click="marcar(t)">Marcar cumplida</PcBoton>
      </li>
    </ul>
  </section>
  <div v-if="!sesion.accesos.length && cargando" class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    <PcSkeleton v-for="n in 3" :key="n" class="h-36" />
  </div>
  <div v-else-if="sesion.accesos.length" class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    <PcAccesoDirecto v-for="(a, i) in sesion.accesos" :key="a.id_acceso" :acceso="a" :indice="i" />
  </div>
  <PcEmptyState v-else-if="!sesion.entregasRecibidas && !sesion.tareas.length" icono="dashboard" titulo="Aún no hay accesos directos para su perfil" />
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { useToasts } from '@/stores/toasts';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';

const sesion = useSesion();
const { cargando, ejecutar } = useCarga();
const toasts = useToasts();
const marcando = ref(null);

const marcar = async (t) => {
  marcando.value = t.id;
  try {
    const { mensaje } = await api.post('/personal/mis-tareas', { id_turno: t.id });
    toasts.exito(mensaje);
    await sesion.cargarInicio();
  } catch (e) {
    toasts.error(e.message);
  } finally {
    marcando.value = null;
  }
};

const saludo = computed(() => {
  const hora = new Date().getHours();
  const parte = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches';
  return `${parte}, ${sesion.usuario?.nombre.split(' ')[0] ?? ''}`;
});

const descripcion = computed(() => sesion.parroquia?.nombre ?? 'Administración del sistema');

onMounted(() => ejecutar(() => sesion.cargarInicio()));
</script>
