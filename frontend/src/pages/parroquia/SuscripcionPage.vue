<template>
  <PcPageHeader titulo="Suscripción" descripcion="Lo contratado para sus parroquias, su vigencia y lo que paga">
    <PcBoton v-if="puedeCambiar" icono="tune" @click="dialogo = true">Cambiar plan</PcBoton>
  </PcPageHeader>

  <PcSkeleton v-if="!datos" class="h-64" />
  <PcSuscripcionResumen v-else :suscripcion="datos" />

  <PcCambioPlan v-if="datos" v-model="dialogo" :suscripcion="datos" ruta="/parroquia/suscripcion" @guardado="consultar" />
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';

const sesion = useSesion();
const { ejecutar } = useCarga();
const datos = ref(null);
const dialogo = ref(false);
const puedeCambiar = computed(() => datos.value?.acciones.some((a) => a.transaccion === 'CAMBIAR_PLAN'));

const consultar = () => ejecutar(async () => {
  datos.value = await api.get('/parroquia/suscripcion');
  sesion.cargarInicio().catch(() => {});
});

onMounted(consultar);
</script>
