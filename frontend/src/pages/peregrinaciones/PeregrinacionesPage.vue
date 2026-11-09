<template>
  <PcPageHeader titulo="Peregrinaciones" descripcion="Viajes con sus destinos, itinerario, precios, delegaciones, equipo e inscritos">
    <PcBoton v-if="parametros.puede_crear" icono="add" @click="dialogo = true">Nuevo viaje</PcBoton>
  </PcPageHeader>
  <PcDescargaViaje class="mb-5" />

  <PcSkeleton v-if="cargando && !viajes.length" class="h-48" />
  <PcEmptyState v-else-if="!viajes.length" icono="luggage" titulo="Todavía no hay viajes">
    <p class="text-sm text-suave">{{ parametros.puede_crear ? 'Cree el primero con el botón Nuevo viaje.' : 'Aquí aparecen los viajes de cuyo equipo forma parte.' }}</p>
  </PcEmptyState>
  <ul v-else class="grid gap-4 md:grid-cols-2">
    <li v-for="v in viajes" :key="v.id">
      <RouterLink :to="`/peregrinaciones/${v.id}`" class="block h-full rounded-2xl border border-borde bg-superficie p-4 transition hover:border-acento/50">
        <div class="flex flex-wrap items-start gap-2">
          <h2 class="min-w-0 flex-1 font-titulo text-lg font-semibold">{{ v.titulo }}</h2>
          <PcEstadoBadge :texto="v.estado_descripcion" :tono="v.estado_tono" />
        </div>
        <p class="mt-1 text-sm text-suave">Del {{ dmy(v.fecha_salida) }} al {{ dmy(v.fecha_regreso) }}<template v-if="v.destinos"> · {{ v.destinos }}</template></p>
        <PcProgreso v-if="v.cupo" class="mt-3" :etiqueta="`${v.inscritos} inscritos de ${v.cupo}`" :valor="Number(v.inscritos)" :total="Number(v.cupo)" />
        <p v-else class="mt-3 text-sm">{{ v.inscritos }} inscrito(s)</p>
        <div class="mt-3 flex flex-wrap gap-2 text-xs">
          <span v-if="Number(v.por_aceptar)" class="inline-flex items-center gap-1 rounded-full bg-alerta/15 px-2.5 py-1 font-medium text-alerta"><PcIcono nombre="how_to_reg" :tamano="16" />{{ v.por_aceptar }} por aceptar</span>
          <span v-if="ROLES[v.mi_rol]" class="rounded-full bg-hover px-2.5 py-1 text-suave">{{ ROLES[v.mi_rol] }}</span>
        </div>
      </RouterLink>
    </li>
  </ul>

  <PcViajeForm v-model="dialogo" :parametros="parametros" @guardado="(id) => router.push(`/peregrinaciones/${id}`)" />
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';

const ROLES = { ORGANIZADOR: 'Organiza', COORDINADOR: 'Coordina una delegación', AGENCIA: 'Agencia', CONSULTA: 'Consulta' };

const router = useRouter();
const { cargando, ejecutar } = useCarga();
const viajes = ref([]);
const parametros = ref({});
const dialogo = ref(false);
const dmy = (v) => String(v ?? '').slice(0, 10).split('-').reverse().join('/');

onMounted(() => ejecutar(async () => {
  const [p, l] = await Promise.all([api.get('/peregrinaciones/parametros'), api.get('/peregrinaciones')]);
  parametros.value = p;
  viajes.value = l.datos;
}));
</script>
