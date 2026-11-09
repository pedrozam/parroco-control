<template>
  <PcPageHeader titulo="Mi peregrinación" descripcion="Tu inscripción, tus pagos, tus documentos, tu ficha médica, las reuniones y el itinerario" />
  <PcSkeleton v-if="cargando && !viajes.length" class="h-48" />
  <PcEmptyState v-else-if="!viajes.length" icono="hiking" titulo="No tienes inscripciones aquí">
    <p class="text-sm text-suave">Si te inscribiste en un viaje de otra parroquia o movimiento, elígelo arriba, en el cambio de parroquia.</p>
  </PcEmptyState>
  <div v-else class="space-y-8">
    <PcDescargaViaje />
    <article v-for="i in viajes" :key="i.id" class="space-y-4">
      <div class="flex flex-wrap items-start gap-2">
        <h2 class="min-w-0 flex-1 font-titulo text-2xl font-semibold">{{ i.viaje.titulo }}</h2>
        <PcEstadoBadge :texto="i.estado_descripcion" :tono="i.estado_tono" />
      </div>
      <dl class="grid gap-3 text-sm sm:grid-cols-3">
        <div class="rounded-2xl border border-borde bg-superficie p-4"><dt class="text-suave">Fechas</dt><dd>Del {{ dmy(i.viaje.fecha_salida) }} al {{ dmy(i.viaje.fecha_regreso) }}</dd></div>
        <div class="rounded-2xl border border-borde bg-superficie p-4"><dt class="text-suave">Tu opción</dt><dd>{{ i.opcion }} · {{ i.moneda }} {{ num(i.precio) }}</dd></div>
        <div class="rounded-2xl border border-borde bg-superficie p-4"><dt class="text-suave">Código de participante</dt><dd class="font-semibold tracking-wider">{{ i.codigo }}</dd>
          <dd v-if="i.delegacion" class="text-suave">{{ i.delegacion }}</dd></div>
      </dl>
      <PcMiCuentaViaje v-if="pagos[i.id]" :c="pagos[i.id]" @cambio="cargar" />
      <PcMiLogistica v-if="logistica[i.id]" :c="logistica[i.id]" />
      <PcMisApoyos v-if="apoyos[i.id]" :c="apoyos[i.id]" @cambio="cargar" />
      <PcMiPreparacion v-if="preparacion[i.id]" :c="preparacion[i.id]" :ficha="ficha" @cambio="cargar" />
      <section class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
        <h3 class="font-semibold">Objetivo</h3><p class="whitespace-pre-line text-suave">{{ i.viaje.objetivo }}</p>
        <template v-if="i.viaje.condiciones"><h3 class="mt-3 font-semibold">Condiciones</h3><p class="whitespace-pre-line text-suave">{{ i.viaje.condiciones }}</p></template>
      </section>
      <section>
        <h3 class="mb-2 font-semibold">Destinos</h3>
        <ol class="space-y-2 text-sm">
          <li v-for="(d, k) in i.viaje.destinos" :key="d.id" class="rounded-xl border border-borde bg-superficie p-3"><b>{{ k + 1 }}. {{ d.lugar }}</b>
            <span class="text-suave"> · {{ d.ciudad }}, {{ d.pais }}{{ d.llegada ? ` · desde el ${dmy(d.llegada)}` : '' }}</span></li>
        </ol>
      </section>
      <section v-if="i.viaje.itinerario.length">
        <h3 class="mb-2 font-semibold">Itinerario</h3>
        <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
          <li v-for="a in i.viaje.itinerario" :key="a.id" class="p-3"><span class="text-acento">{{ dmy(a.fecha) }}</span> · <b>{{ a.titulo }}</b>
            <p v-if="a.descripcion" class="whitespace-pre-line text-suave">{{ a.descripcion }}</p></li>
        </ul>
      </section>
      <section v-if="i.contactos.length">
        <h3 class="mb-2 font-semibold">A quién consultar</h3>
        <ul class="grid gap-2 sm:grid-cols-2 text-sm">
          <li v-for="c in i.contactos" :key="c.correo" class="rounded-xl border border-borde bg-superficie p-3"><p class="font-medium">{{ c.nombre }}</p>
            <p class="text-suave">{{ c.funcion === 'ORGANIZADOR' ? 'Organiza' : c.funcion === 'COORDINADOR' ? 'Coordina tu delegación' : 'Agencia' }}</p>
            <p><a :href="`mailto:${c.correo}`" class="break-all text-acento">{{ c.correo }}</a><template v-if="c.telefono"> · <a :href="`tel:${c.telefono}`" class="text-acento">{{ c.telefono }}</a></template></p></li>
        </ul>
      </section>
    </article>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';

const { cargando, ejecutar } = useCarga();
const viajes = ref([]);
const pagos = ref({});
const preparacion = ref({});
const apoyos = ref({});
const logistica = ref({});
const ficha = ref(null);
const dmy = (x) => String(x ?? '').slice(0, 10).split('-').reverse().join('/');
const num = (x) => Number(x ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const cargar = async () => {
  const [v, p, pr, fi, ap, lo] = await Promise.all([api.get('/peregrinaciones/mis-viajes'), api.get('/peregrinaciones/mis-pagos'), api.get('/peregrinaciones/mi-preparacion'), api.get('/peregrinaciones/mi-ficha'), api.get('/peregrinaciones/mis-apoyos'), api.get('/peregrinaciones/mi-logistica')]);
  viajes.value = v.datos;
  pagos.value = Object.fromEntries(p.datos.map((x) => [x.id_inscripcion, x]));
  preparacion.value = Object.fromEntries(pr.datos.map((x) => [x.id_inscripcion, x]));
  ficha.value = fi;
  logistica.value = Object.fromEntries(lo.datos.map((x) => [x.id_inscripcion, x]));
  apoyos.value = Object.fromEntries(ap.datos.map((x) => [x.id_inscripcion, x]));
};

onMounted(() => ejecutar(cargar));
</script>
