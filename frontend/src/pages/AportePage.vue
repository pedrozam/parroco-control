<template>
  <PcMarcoParroquia :nombre="d?.organiza" slug="" :paleta="null">
    <PcSkeleton v-if="cargando" class="h-64" />
    <PcEmptyState v-else-if="!d" icono="volunteer_activism" titulo="No encontramos este enlace">
      <p class="text-sm text-suave">Pida otro desde la página del viaje.</p>
    </PcEmptyState>
    <div v-else class="mx-auto max-w-xl space-y-5">
      <div>
        <p class="text-sm font-semibold tracking-wide text-acento uppercase">Ayuda para un peregrino</p>
        <h1 class="mt-1 font-titulo text-3xl leading-tight font-semibold">{{ d.participante }}</h1>
        <p class="mt-1 text-suave">{{ d.viaje }} · {{ d.organiza }}</p>
      </div>
      <PcEmptyState v-if="listo" icono="favorite" titulo="¡Gracias!"><p class="text-sm">{{ mensaje }}</p></PcEmptyState>
      <template v-else-if="d.abierto">
        <p class="text-sm">Deposite a una de estas cuentas, luego suba el comprobante y el monto. Puede ayudar con hasta <b>{{ dinero(d.cupo) }}</b>: es lo que le falta para su viaje.</p>
        <section class="rounded-2xl border border-borde bg-superficie p-4">
          <PcAporteForm id-form="form-aporte" :cuentas="d.cuentas" :url-qr="(c) => `/publico/peregrinacion/aporte/${token}/qr/${c}`" :ruta="`/publico/peregrinacion/aporte/${token}`"
                        texto-anonimo="No mostrar mi nombre a la persona" @enviado="enviado" />
          <div class="mt-4 flex justify-end"><PcBoton tipo="submit" form="form-aporte">Enviar comprobante</PcBoton></div>
        </section>
      </template>
      <p v-else-if="d.estado === 'ENVIADO' || d.estado === 'CONFIRMADO'" class="rounded-xl bg-hover p-3 text-sm">Ya recibimos su aporte. Gracias.</p>
      <p v-else class="rounded-xl bg-hover p-3 text-sm">Este enlace ya no está disponible. Pida otro desde la <RouterLink :to="`/peregrinacion/${d.codigo_viaje}`" class="text-acento">página del viaje</RouterLink>.</p>
    </div>
  </PcMarcoParroquia>
</template>

<script setup>
// Enlace que recibe por correo quien quiere ayudar a un participante: cuentas con QR y el comprobante.
import { onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '@/services/api';

const route = useRoute();
const token = String(route.params.token ?? '');
const d = ref(null);
const cargando = ref(true);
const listo = ref(false);
const mensaje = ref('');
const dinero = (x) => `${d.value?.moneda ?? ''} ${Number(x ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const enviado = (m) => { mensaje.value = m; listo.value = true; };

onMounted(async () => {
  try {
    d.value = await api.get(`/publico/peregrinacion/aporte/${encodeURIComponent(token)}`);
    document.title = `Ayuda para ${d.value.participante}`;
  } catch {
    d.value = null;
  } finally {
    cargando.value = false;
  }
});
</script>
