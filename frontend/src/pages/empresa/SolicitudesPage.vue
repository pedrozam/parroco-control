<template>
  <PcPageHeader titulo="Solicitudes" descripcion="Parroquias y movimientos que piden suscribirse desde el sitio público" />

  <PcTable :columnas="columnas" :filas="solicitudes" clave="id_solicitud" :cargando="cargando" icono-vacio="mail" texto-vacio="Todavía no hay solicitudes">
    <template #donde="{ fila }">
      <template v-if="fila.tipo === 'PEREGRINACIONES'">
        <span class="flex flex-wrap items-center gap-2 py-0.5">
          <span class="font-medium">{{ fila.grupo?.nombre }}</span>
          <PcEstadoBadge v-if="fila.grupo?.nuevo" texto="No está en la lista" tono="alerta" />
          <PcBoton v-if="fila.estado === 'NUEVA'" icono="check_circle" @click="router.push(`/empresa/movimientos?solicitud=${fila.id_solicitud}`)">Habilitar</PcBoton>
        </span>
        <span class="block text-suave">Peregrinaciones · {{ fila.grupo?.tipo ?? 'Sin tipo' }}{{ fila.departamento ? ` · ${fila.departamento}` : '' }}</span>
      </template>
      <template v-else-if="fila.parroquias?.length">
        <span v-for="(p, i) in fila.parroquias" :key="i" class="flex flex-wrap items-center gap-2 py-0.5">
          <span>{{ p.nombre }}</span>
          <PcEstadoBadge v-if="p.id_parroquia" texto="Habilitada" tono="exito" />
          <template v-else-if="p.rechazada">
            <PcEstadoBadge texto="Rechazada" tono="peligro" />
            <span class="basis-full text-xs text-suave">{{ p.motivo }}</span>
          </template>
          <template v-else-if="fila.estado === 'NUEVA'">
            <PcBoton icono="check_circle" @click="router.push(`/empresa/parroquias?solicitud=${fila.id_solicitud}&indice=${i}`)">Habilitar</PcBoton>
            <PcBoton v-if="fila.parroquias.length > 1" variante="secundario" icono="block" @click="abrirRechazo(fila, i)">Rechazar</PcBoton>
          </template>
        </span>
        <span v-if="fila.diocesis" class="block text-suave">{{ fila.diocesis }}</span>
      </template>
      <template v-else>{{ fila.parroquia }}</template>
    </template>
    <template #contacto="{ fila }">{{ fila.correo }}<span v-if="fila.telefono" class="block text-suave">{{ fila.telefono }}</span></template>
    <template #fecha="{ fila }">{{ new Date(fila.fecha_solicitud).toLocaleDateString('es-BO') }}</template>
    <template #estado="{ fila }">
      <PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" />
      <p v-if="fila.motivo" class="mt-1 text-xs text-suave">{{ fila.motivo }}</p>
    </template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => atender(fila, a)" /></template>
  </PcTable>

  <PcDialog v-model="dialogo" :titulo="rechazo.indice === null ? 'Rechazar solicitud' : 'Rechazar esta parroquia'" formulario>
    <form id="form-rechazo" class="space-y-3" @submit.prevent="rechazar">
      <p class="text-sm text-suave">
        <template v-if="rechazo.indice === null">{{ rechazo.fila?.nombre }} recibirá este motivo por correo en {{ rechazo.fila?.correo }}.</template>
        <template v-else>Se rechaza {{ rechazo.fila?.parroquias[rechazo.indice]?.nombre }}. {{ rechazo.fila?.nombre }} recibirá el motivo por correo; las demás parroquias siguen pendientes.</template>
      </p>
      <PcTextarea v-model="rechazo.motivo" etiqueta="Motivo" :largo="500" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="rechazo.motivo = ''" />
      <PcBoton variante="secundario" @click="dialogo = false">Volver</PcBoton>
      <PcBoton tipo="submit" form="form-rechazo" variante="peligro" :cargando="guardando">Rechazar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'nombre', titulo: 'Nombre' },
  { campo: 'donde', titulo: 'Qué pide' },
  { campo: 'contacto', titulo: 'Contacto' },
  { campo: 'plan', titulo: 'Plan' },
  { campo: 'mensaje', titulo: 'Mensaje' },
  { campo: 'fecha', titulo: 'Fecha' },
  { campo: 'estado', titulo: 'Estado' },
];

const router = useRouter();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const solicitudes = ref([]);
const dialogo = ref(false);
const rechazo = reactive({ fila: null, indice: null, motivo: '' });

const cargar = () => ejecutar(async () => {
  solicitudes.value = (await api.get('/empresa/solicitudes')).datos;
});

const abrirRechazo = (fila, indice = null) => {
  Object.assign(rechazo, { fila, indice, motivo: '' });
  dialogo.value = true;
};

const enviar = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/empresa/solicitudes', datos);
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

const rechazar = () => enviar({
  id_solicitud: rechazo.fila.id_solicitud, motivo: rechazo.motivo,
  ...(rechazo.indice === null ? { transaccion: 'RECHAZAR_SOLICITUD' } : { transaccion: 'RECHAZAR_PARROQUIA_SOLICITUD', indice: rechazo.indice }),
});

const atender = (fila, accion) => {
  if (accion.transaccion === 'RECHAZAR_SOLICITUD') abrirRechazo(fila);
  else enviar({ id_solicitud: fila.id_solicitud, transaccion: accion.transaccion });
};

onMounted(cargar);
</script>
