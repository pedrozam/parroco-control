<template>
  <div class="min-h-dvh overflow-x-clip">
    <header class="sticky top-0 z-30 border-b border-borde bg-fondo/85 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div class="mx-auto flex min-h-16 max-w-3xl items-center gap-2 px-4 sm:px-6">
        <RouterLink to="/" class="mr-auto" aria-label="Párroco Control, inicio"><PcLogo /></RouterLink>
        <PcThemeToggle />
      </div>
    </header>

    <main class="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <PcSkeleton v-if="cargandoDatos" class="h-48" />
      <PcEmptyState v-else-if="!d" icono="link_off" titulo="El enlace no es válido">
        <p class="mb-2 text-sm text-suave">Revise que lo copió completo, o use el del correo que le enviamos.</p>
        <RouterLink to="/" class="font-semibold text-acento">Ir al portal</RouterLink>
      </PcEmptyState>
      <template v-else>
        <p class="text-sm text-suave">Su donación a Párroco Control</p>
        <h1 class="font-titulo text-3xl font-semibold">Bs {{ dinero(d.monto) }}</h1>
        <div class="mt-3 flex flex-wrap items-center gap-2">
          <PcEstadoBadge :texto="d.estado_descripcion" :tono="d.estado_tono" />
          <span class="text-sm text-suave">Enviada el {{ fecha(d.fecha) }}{{ d.nombre ? ` por ${d.nombre}` : ' de forma anónima' }}</span>
        </div>

        <div class="mt-6 rounded-2xl border border-borde bg-superficie p-5 text-sm">
          <template v-if="d.estado === 'CONFIRMADA'">
            <p>Confirmamos su donación el {{ fecha(d.confirmada_el) }}. ¡Muchas gracias por apoyar este proyecto!</p>
            <PcBoton class="mt-4" icono="download" :cargando="cargando" @click="descargar">Descargar la constancia {{ d.numero }}</PcBoton>
          </template>
          <p v-else-if="d.estado === 'ENVIADA'">Estamos verificando el depósito. Cuando lo confirmemos podrá descargar aquí su constancia.</p>
          <template v-else>
            <p>No pudimos confirmar esta donación.</p>
            <p v-if="d.motivo" class="mt-1"><b>Motivo:</b> {{ d.motivo }}</p>
            <p class="mt-2 text-suave">Si cree que es un error, escríbanos desde el botón de soporte del portal.</p>
          </template>
        </div>
      </template>
    </main>
  </div>
</template>

<script setup>
// Seguimiento de una donación con el enlace privado que recibió quien donó: estado y constancia.
import { onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api, descargarArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';

const route = useRoute();
const { cargando, ejecutar } = useCarga();
const base = `/publico/donaciones/seguimiento/${encodeURIComponent(route.params.token)}`;
const d = ref(null);
const cargandoDatos = ref(true);
const dinero = (x) => Number(x ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fecha = (x) => new Date(x).toLocaleDateString('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric' });

const descargar = () => ejecutar(() => descargarArchivo(`${base}/constancia`, `constancia-${d.value.numero}.pdf`));

onMounted(async () => {
  d.value = await api.get(base).catch(() => null);
  cargandoDatos.value = false;
});
</script>
