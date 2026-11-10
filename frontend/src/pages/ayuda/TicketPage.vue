<template>
  <PcSkeleton v-if="!t" class="h-64" />
  <template v-else>
    <PcPageHeader :titulo="t.asunto" :descripcion="`${t.codigo} · ${t.tema} · abierto por ${t.solicitante}`">
      <PcBoton v-if="t.estado === 'RESUELTO'" icono="task_alt" @click="calificar = true">Confirmar y calificar</PcBoton>
      <PcBoton v-if="t.estado !== 'CERRADO'" :variante="t.estado === 'RESUELTO' ? 'secundario' : 'primario'" icono="reply" @click="responder = true">Responder</PcBoton>
    </PcPageHeader>
    <RouterLink to="/ayuda/tickets" class="mb-4 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-acento"><PcIcono nombre="arrow_back" :tamano="18" />Mis tickets</RouterLink>

    <div class="mb-4 flex flex-wrap items-center gap-2 text-sm">
      <PcEstadoBadge :texto="t.estado_nombre" :tono="t.estado_tono" />
      <span v-if="t.asignado" class="text-suave">Lo atiende {{ t.asignado }}</span>
      <span v-if="t.cierre_el" class="text-suave">· Si no responde, se cierra solo el {{ new Date(t.cierre_el).toLocaleDateString('es-BO') }}</span>
      <span v-if="t.calificacion" class="text-suave">· Calificó la atención con {{ t.calificacion }} de 5</span>
    </div>
    <PcTicketConversacion :ticket="t" @adjunto="(x) => abrirArchivo(`/soporte/adjuntos/${x.id}`)" />
  </template>

  <PcTicketRespuesta v-model="responder" :subir="subir" :cargando="cargando" @enviar="(datos) => enviar({ ...datos, transaccion: 'RESPONDER_TICKET' }, () => (responder = false))" />
  <PcTicketCalificar v-model="calificar" :cargando="cargando" @confirmar="(datos) => enviar({ ...datos, transaccion: 'CONFIRMAR_TICKET' }, () => (calificar = false))" />
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { abrirArchivo, api, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const route = useRoute();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const t = ref(null);
const responder = ref(false);
const calificar = ref(false);

const subir = (a) => subirArchivo(`/soporte/adjuntos?nombre=${encodeURIComponent(a.name)}`, a, { tipo: 'application/octet-stream' });
const consultar = async () => { t.value = await api.get(`/soporte/tickets/${route.params.id}`); };
const enviar = (datos, cerrar) => ejecutar(async () => {
  const { mensaje } = await api.post('/soporte/tickets', { ...datos, id: t.value.id });
  toasts.exito(mensaje);
  cerrar();
  await consultar();
});

onMounted(consultar);
</script>
