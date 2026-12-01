<template>
  <PcPageHeader titulo="Suscripción" descripcion="Lo contratado para sus parroquias, su vigencia, el contrato y los pagos">
    <PcBoton v-if="puedeCambiar" variante="secundario" icono="tune" @click="dialogo = true">Cambiar plan</PcBoton>
  </PcPageHeader>

  <PcSkeleton v-if="!datos" class="h-64" />
  <div v-else class="space-y-8">
    <PcSuscripcionResumen :suscripcion="datos" />
    <PcCartasAval base="/parroquia/suscripcion" />
    <PcCobroSuscripcion v-if="cobro" :cobro="cobro" base="/parroquia/suscripcion" @cambio="consultar" />
  </div>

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
const cobro = ref(null);
const dialogo = ref(false);
const puedeCambiar = computed(() => datos.value?.acciones.some((a) => a.transaccion === 'CAMBIAR_PLAN'));

const consultar = () => ejecutar(async () => {
  [datos.value, cobro.value] = await Promise.all([api.get('/parroquia/suscripcion'), api.get('/parroquia/suscripcion/cobro')]);
  sesion.cargarInicio().catch(() => {});
});

onMounted(consultar);
</script>
