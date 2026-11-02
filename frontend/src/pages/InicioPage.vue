<template>
  <PcPageHeader :titulo="saludo" :descripcion="descripcion" />
  <div v-if="!sesion.accesos.length && cargando" class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    <PcSkeleton v-for="n in 3" :key="n" class="h-36" />
  </div>
  <div v-else-if="sesion.accesos.length" class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    <PcAccesoDirecto v-for="(a, i) in sesion.accesos" :key="a.id_acceso" :acceso="a" :indice="i" />
  </div>
  <PcEmptyState v-else icono="dashboard" titulo="Aún no hay accesos directos para su perfil" />
</template>

<script setup>
import { computed, onMounted } from 'vue';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';

const sesion = useSesion();
const { cargando, ejecutar } = useCarga();

const saludo = computed(() => {
  const hora = new Date().getHours();
  const parte = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches';
  return `${parte}, ${sesion.usuario?.nombre.split(' ')[0] ?? ''}`;
});

const descripcion = computed(() => sesion.parroquia?.nombre ?? 'Administración del sistema');

onMounted(() => ejecutar(() => sesion.cargarInicio()));
</script>
