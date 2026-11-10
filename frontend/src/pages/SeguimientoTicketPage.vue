<template>
  <div class="min-h-dvh overflow-x-clip">
    <header class="sticky top-0 z-30 border-b border-borde bg-fondo/85 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div class="mx-auto flex min-h-16 max-w-3xl items-center gap-2 px-4 sm:px-6">
        <RouterLink to="/" class="mr-auto" aria-label="Párroco Control, inicio"><PcLogo /></RouterLink>
        <PcThemeToggle />
      </div>
    </header>

    <main class="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <PcSkeleton v-if="cargandoTicket" class="h-64" />
      <PcEmptyState v-else-if="!t" icono="link_off" titulo="El enlace venció o no es válido">
        <p class="mb-2 text-sm text-suave">Use el enlace del último correo que le enviamos, o escríbanos de nuevo desde el portal.</p>
        <RouterLink to="/" class="font-semibold text-acento">Ir al portal</RouterLink>
      </PcEmptyState>
      <template v-else>
        <p class="text-sm text-suave">{{ t.codigo }} · {{ t.tema }}</p>
        <h1 class="font-titulo text-2xl font-semibold sm:text-3xl">{{ t.asunto }}</h1>
        <div class="mt-3 mb-6 flex flex-wrap items-center gap-2">
          <PcEstadoBadge :texto="t.estado_nombre" :tono="t.estado_tono" />
          <span v-if="t.cierre_el" class="text-sm text-suave">Si no responde, se cierra solo el {{ new Date(t.cierre_el).toLocaleDateString('es-BO') }}</span>
          <span class="flex-1" />
          <PcBoton v-if="t.estado === 'RESUELTO'" icono="task_alt" @click="calificar = true">Confirmar y calificar</PcBoton>
          <PcBoton v-if="t.estado !== 'CERRADO'" :variante="t.estado === 'RESUELTO' ? 'secundario' : 'primario'" icono="reply" @click="responder = true">Responder</PcBoton>
        </div>
        <PcTicketConversacion :ticket="t" @adjunto="(x) => abrirArchivo(`${base}/adjuntos/${x.id}`)" />
      </template>
    </main>

    <PcTicketRespuesta v-model="responder" :subir="subir" :cargando="cargando" @enviar="(datos) => enviar({ ...datos, transaccion: 'RESPONDER_TICKET' }, () => (responder = false))" />
    <PcTicketCalificar v-model="calificar" :cargando="cargando" @confirmar="(datos) => enviar({ ...datos, transaccion: 'CONFIRMAR_TICKET' }, () => (calificar = false))" />
  </div>
</template>

<script setup>
// Seguimiento de un ticket para quien no tiene cuenta: el enlace del correo es la llave.
import { onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { abrirArchivo, api, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const route = useRoute();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const base = `/publico/soporte/seguimiento/${encodeURIComponent(route.params.token)}`;
const t = ref(null);
const cargandoTicket = ref(true);
const responder = ref(false);
const calificar = ref(false);

const subir = (a) => subirArchivo(`${base}/adjuntos?nombre=${encodeURIComponent(a.name)}`, a, { tipo: 'application/octet-stream' });
const consultar = async () => {
  t.value = await api.get(base).catch(() => null);
  cargandoTicket.value = false;
};
const enviar = (datos, cerrar) => ejecutar(async () => {
  const { mensaje } = await api.post(base, datos);
  toasts.exito(mensaje);
  cerrar();
  await consultar();
});

onMounted(consultar);
</script>
