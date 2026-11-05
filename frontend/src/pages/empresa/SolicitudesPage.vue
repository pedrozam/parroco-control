<template>
  <PcPageHeader titulo="Solicitudes" descripcion="Personas interesadas desde el sitio público" />

  <PcTable :columnas="columnas" :filas="solicitudes" clave="id_solicitud" :cargando="cargando" icono-vacio="mail" texto-vacio="Todavía no hay solicitudes">
    <template #donde="{ fila }">
      <template v-if="fila.parroquias?.length">
        <span v-for="(p, i) in fila.parroquias" :key="i" class="flex flex-wrap items-center gap-2 py-0.5">
          <span>{{ p.nombre }}</span>
          <PcEstadoBadge v-if="p.id_parroquia" texto="Dada de alta" tono="exito" />
          <RouterLink v-else-if="fila.estado === 'NUEVA'" :to="`/empresa/parroquias?solicitud=${fila.id_solicitud}&indice=${i}`" class="text-sm font-semibold text-acento hover:underline">Dar de alta</RouterLink>
        </span>
      </template>
      <template v-else>{{ fila.parroquia }}</template>
      <span v-if="fila.diocesis" class="block text-suave">{{ fila.diocesis }}</span>
    </template>
    <template #contacto="{ fila }">{{ fila.correo }}<span v-if="fila.telefono" class="block text-suave">{{ fila.telefono }}</span></template>
    <template #fecha="{ fila }">{{ new Date(fila.fecha_solicitud).toLocaleDateString('es-BO') }}</template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => atender(fila, a)" /></template>
  </PcTable>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'nombre', titulo: 'Nombre' },
  { campo: 'donde', titulo: 'Parroquias' },
  { campo: 'contacto', titulo: 'Contacto' },
  { campo: 'plan', titulo: 'Plan' },
  { campo: 'mensaje', titulo: 'Mensaje' },
  { campo: 'fecha', titulo: 'Fecha' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const solicitudes = ref([]);

const cargar = () => ejecutar(async () => {
  solicitudes.value = (await api.get('/empresa/solicitudes')).datos;
});

const atender = (fila, accion) => ejecutar(async () => {
  const { mensaje } = await api.post('/empresa/solicitudes', { id_solicitud: fila.id_solicitud, transaccion: accion.transaccion });
  toasts.exito(mensaje);
  await cargar();
});

onMounted(cargar);
</script>
