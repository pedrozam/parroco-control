<template>
  <PcPageHeader titulo="Campañas" descripcion="Rifas, kermesses, ventas y obras, con su meta, lo recaudado y en qué se usó">
    <PcBoton v-if="puedeCrear" icono="add" @click="dialogo = true">Nueva campaña</PcBoton>
  </PcPageHeader>

  <PcSkeleton v-if="cargando && !campanas.length" class="h-48" />
  <PcEmptyState v-else-if="!campanas.length" icono="campaign" titulo="Todavía no hay campañas">
    <p class="text-sm text-suave">{{ puedeCrear ? 'Cree la primera con el botón Nueva campaña.' : 'Aquí aparecen las campañas a su cargo.' }}</p>
  </PcEmptyState>
  <ul v-else class="grid gap-4 md:grid-cols-2">
    <li v-for="c in campanas" :key="c.id">
      <RouterLink :to="`/campanas/${c.id}`" class="block h-full rounded-2xl border border-borde bg-superficie p-4 transition hover:border-acento/50">
        <div class="flex flex-wrap items-start gap-2">
          <h2 class="min-w-0 flex-1 font-titulo text-lg font-semibold">{{ c.titulo }}</h2>
          <PcEstadoBadge :texto="c.estado_descripcion" :tono="c.estado_tono" />
        </div>
        <p class="mt-1 text-sm text-suave">{{ c.tipo }} · desde el {{ dmy(c.desde) }}{{ c.hasta ? ` hasta el ${dmy(c.hasta)}` : '' }}{{ c.publica ? ' · en la página' : '' }}</p>
        <div class="mt-4 flex items-end justify-between gap-2 text-sm">
          <span><span class="text-xl font-semibold">{{ bs(c.recaudado) }}</span><span v-if="c.meta" class="text-suave"> de {{ bs(c.meta) }}</span></span>
          <span class="text-suave">Gastado {{ bs(c.gastado) }}</span>
        </div>
        <PcProgreso v-if="c.meta" class="mt-2" etiqueta="Avance de la meta" :valor="Number(c.recaudado)" :total="Number(c.meta)" />
        <p v-if="c.por_confirmar" class="mt-3 inline-flex items-center gap-1 rounded-full bg-info/15 px-2.5 py-1 text-xs font-medium text-info">
          <PcIcono nombre="receipt_long" :tamano="16" />{{ c.por_confirmar }} comprobante(s) por confirmar</p>
      </RouterLink>
    </li>
  </ul>

  <PcCampanaForm v-model="dialogo" :parametros="parametros" @guardado="(id) => router.push(`/campanas/${id}`)" />
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';

const router = useRouter();
const { cargando, ejecutar } = useCarga();
const campanas = ref([]);
const parametros = ref({});
const dialogo = ref(false);

const bs = (v) => `Bs ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dmy = (v) => String(v ?? '').slice(0, 10).split('-').reverse().join('/');
const puedeCrear = computed(() => parametros.value.nueva?.some((a) => a.transaccion === 'CREAR_CAMPANA'));

onMounted(() => ejecutar(async () => {
  const [p, l] = await Promise.all([api.get('/campanas/parametros'), api.get('/campanas')]);
  parametros.value = p;
  campanas.value = l.datos;
}));
</script>
