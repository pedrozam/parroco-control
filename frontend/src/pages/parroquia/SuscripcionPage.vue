<template>
  <PcPageHeader titulo="Suscripción" descripcion="Lo contratado para sus parroquias, su vigencia, el contrato y los pagos">
    <PcBoton v-if="lugar?.puede" variante="secundario" icono="add_home" @click="abrirParroquia">Agregar parroquia</PcBoton>
    <PcBoton v-if="puedeCambiar" variante="secundario" icono="tune" @click="dialogo = true">Cambiar plan</PcBoton>
  </PcPageHeader>

  <PcSkeleton v-if="!datos" class="h-64" />
  <div v-else class="space-y-8">
    <PcSuscripcionResumen :suscripcion="datos" />
    <PcCartasAval base="/parroquia/suscripcion" />
    <PcCobroSuscripcion v-if="cobro" :cobro="cobro" base="/parroquia/suscripcion" @cambio="consultar" />
  </div>

  <PcDialog v-model="dialogoParroquia" titulo="Agregar parroquia" :descripcion="lugar ? `Su plan es para ${lugar.contratadas} y tiene ${lugar.en_uso} en uso` : null" ancho="amplio" formulario>
    <p v-if="lugar && lugar.en_uso >= lugar.contratadas" class="mb-4 rounded-xl bg-alerta/10 p-3 text-sm text-alerta" role="status">
      Su plan ya no tiene lugar para otra parroquia. Súmela primero en <b>Cambiar plan</b> (cada parroquia extra se cobra según el plan) y vuelva aquí.</p>
    <form id="form-parroquia" class="space-y-4" @submit.prevent="agregarParroquia">
      <PcSelectSede v-model="nueva.nombre" etiqueta="Nombre de la parroquia" />
      <PcSelectCircunscripcion v-model="nueva.id_circunscripcion" requerido />
      <PcSelectTerritorio v-model="nueva.id_territorio" :circunscripcion="nueva.id_circunscripcion" requerido />
      <PcInput v-model="nueva.direccion" etiqueta="Dirección (opcional)" />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="nueva.telefono_parroquia" etiqueta="Teléfono (opcional)" tipo="tel" />
        <PcInput v-model="nueva.correo_parroquia" etiqueta="Correo (opcional)" tipo="email" />
      </div>
      <p class="text-sm text-suave">Usted queda como su párroco. Después la elige arriba, en el nombre de la parroquia, para registrar sus templos, usuarios y datos.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarParroquia" />
      <PcBoton variante="secundario" @click="dialogoParroquia = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-parroquia" :cargando="guardandoParroquia" :deshabilitado="lugar && lugar.en_uso >= lugar.contratadas">Agregar</PcBoton>
    </template>
  </PcDialog>

  <PcCambioPlan v-if="datos" v-model="dialogo" :suscripcion="datos" ruta="/parroquia/suscripcion" @guardado="consultar" />
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const sesion = useSesion();
const { ejecutar } = useCarga();
const datos = ref(null);
const cobro = ref(null);
const dialogo = ref(false);
const puedeCambiar = computed(() => datos.value?.acciones.some((a) => a.transaccion === 'CAMBIAR_PLAN'));

const consultar = () => ejecutar(async () => {
  [datos.value, cobro.value, lugar.value] = await Promise.all([api.get('/parroquia/suscripcion'), api.get('/parroquia/suscripcion/cobro'), api.get('/parroquia/suscripcion/lugar').catch(() => null)]);
  sesion.cargarInicio().catch(() => {});
});

// Otra parroquia en la misma suscripción, si el plan tiene lugar.
const toasts = useToasts();
const lugar = ref(null);
const dialogoParroquia = ref(false);
const guardandoParroquia = ref(false);
const VACIA = { nombre: '', id_circunscripcion: null, id_territorio: null, direccion: '', telefono_parroquia: '', correo_parroquia: '' };
const nueva = reactive({ ...VACIA });
const limpiarParroquia = () => Object.assign(nueva, VACIA);
const abrirParroquia = () => { limpiarParroquia(); dialogoParroquia.value = true; };
const agregarParroquia = async () => {
  guardandoParroquia.value = true;
  try {
    const { mensaje } = await api.post('/parroquia/suscripcion/parroquias', { ...nueva });
    toasts.exito(mensaje);
    dialogoParroquia.value = false;
    await sesion.recargar();
    await consultar();
  } catch (e) {
    toasts.error(e.message);
  } finally {
    guardandoParroquia.value = false;
  }
};

onMounted(consultar);
</script>
