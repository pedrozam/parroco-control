<template>
  <PcSkeleton v-if="!t" class="h-64" />
  <template v-else>
    <PcPageHeader :titulo="t.asunto" :descripcion="`${t.codigo} · ${t.tema} · ${t.origen === 'PORTAL' ? 'Portal' : t.lugar}`">
      <PcBoton v-if="t.estado !== 'CERRADO'" variante="secundario" icono="person_add" @click="abrirAsignar">Asignar</PcBoton>
      <PcBoton v-if="t.estado !== 'CERRADO'" icono="reply" @click="responder = true">Responder</PcBoton>
    </PcPageHeader>
    <RouterLink to="/empresa/tickets" class="mb-4 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-acento"><PcIcono nombre="arrow_back" :tamano="18" />Tickets</RouterLink>

    <div class="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <PcTicketConversacion :ticket="t" class="order-2 lg:order-1" @adjunto="(x) => abrirArchivo(`/soporte/adjuntos/${x.id}`)" />
      <aside class="order-1 h-fit space-y-2 rounded-2xl border border-borde bg-superficie p-4 text-sm lg:order-2">
        <PcEstadoBadge :texto="t.estado_nombre" :tono="t.estado_tono" />
        <p><span class="text-suave">Solicitante:</span> {{ t.solicitante }}</p>
        <p class="break-all"><span class="text-suave">Correo:</span> <a :href="`mailto:${t.correo}`" class="text-acento">{{ t.correo }}</a></p>
        <p v-if="t.telefono"><span class="text-suave">Celular:</span> {{ t.telefono }}</p>
        <p v-if="t.lugar"><span class="text-suave">Lugar:</span> {{ t.lugar }}</p>
        <p><span class="text-suave">Responsable:</span> {{ t.asignado ?? 'Sin asignar' }}</p>
        <p><span class="text-suave">Abierto:</span> {{ new Date(t.fecha).toLocaleString('es-BO', { dateStyle: 'medium', timeStyle: 'short' }) }}</p>
        <p v-if="t.cierre_el"><span class="text-suave">Se cierra solo el</span> {{ new Date(t.cierre_el).toLocaleDateString('es-BO') }}</p>
        <p v-if="t.calificacion"><span class="text-suave">Calificación:</span> {{ t.calificacion }} de 5{{ t.comentario ? ` · «${t.comentario}»` : '' }}</p>
        <p v-if="t.cierre_automatico" class="text-suave">Se cerró solo, sin confirmación.</p>
      </aside>
    </div>
  </template>

  <PcTicketRespuesta v-model="responder" titulo="Responder" etiqueta="Respuesta" :subir="subir" :articulos="d?.articulos ?? []" permite-resolver :cargando="cargando"
                     @enviar="(datos) => enviar({ ...datos, transaccion: 'RESPONDER_TICKET' }, () => (responder = false))">
    <p v-if="t?.origen === 'PORTAL'" class="text-sm text-suave">La persona no tiene cuenta: recibe la respuesta por correo con un enlace nuevo para seguir el ticket.</p>
  </PcTicketRespuesta>

  <PcDialog v-model="asignar" titulo="Asignar el ticket">
    <form id="form-asignar-ticket" class="space-y-4" @submit.prevent="enviar({ transaccion: 'ASIGNAR_TICKET', id_asignado: idAsignado }, () => (asignar = false))">
      <PcSelect v-model="idAsignado" etiqueta="Persona de soporte" :opciones="d?.soporte ?? []" ayuda="Vacío deja el ticket sin responsable" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="idAsignado = null" />
      <PcBoton variante="secundario" @click="asignar = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-asignar-ticket" :cargando="cargando">Guardar</PcBoton>
    </template>
  </PcDialog>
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
const d = ref(null);
const responder = ref(false);
const asignar = ref(false);
const idAsignado = ref(null);

const subir = (a) => subirArchivo(`/soporte/adjuntos?nombre=${encodeURIComponent(a.name)}`, a, { tipo: 'application/octet-stream' });
const consultar = async () => { t.value = await api.get(`/soporte/admin/tickets/${route.params.id}`); };
const abrirAsignar = () => { idAsignado.value = t.value.id_asignado; asignar.value = true; };
const enviar = (datos, cerrar) => ejecutar(async () => {
  const { mensaje } = await api.post('/soporte/admin/tickets', { ...datos, id: t.value.id });
  toasts.exito(mensaje);
  cerrar();
  await consultar();
});

onMounted(async () => {
  [t.value, d.value] = await Promise.all([api.get(`/soporte/admin/tickets/${route.params.id}`), api.get('/soporte/admin/tickets')]);
});
</script>
