<template>
  <PcPageHeader titulo="Sacramentos" descripcion="Encuentre una partida por nombre y rango de fechas, aunque no conozca la fecha exacta">
    <template v-if="puede('SOLICITAR_SACRAMENTO')">
      <RouterLink to="/sacramentos/nuevo?modo=solicitud" :class="boton">Nueva solicitud</RouterLink>
    </template>
    <RouterLink v-if="puede('REGISTRAR_DIRECTO')" to="/sacramentos/nuevo?modo=partida" :class="boton">Registrar partida</RouterLink>
  </PcPageHeader>

  <form class="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" @submit.prevent="irA(0)">
    <PcInput v-model="filtro.buscar" etiqueta="Nombre" icono="search" ayuda="Sujeto, padres o padrinos" />
    <PcSelect v-model="filtro.tipo" etiqueta="Sacramento" :opciones="tipos" :buscable="false" ayuda="Todos" />
    <PcFecha v-model="filtro.desde" etiqueta="Desde" :minimo="parametros.fecha_minima" :maximo="maxima" />
    <PcFecha v-model="filtro.hasta" etiqueta="Hasta" :minimo="filtro.desde || parametros.fecha_minima" :maximo="maxima" />
    <div class="flex gap-2 sm:col-span-2 lg:col-span-4">
      <PcBoton tipo="submit" icono="search" :cargando="cargando">Buscar</PcBoton>
      <PcBotonLimpiar @click="limpiar" />
    </div>
  </form>

  <PcTable :columnas="columnas" :filas="registros" clave="id_sacramento" :cargando="cargando" icono-vacio="church" texto-vacio="No hay registros con esos filtros">
    <template #sujeto="{ fila }">
      <RouterLink :to="`/sacramentos/${fila.id_sacramento}`" class="font-medium text-acento hover:underline">{{ fila.sujeto }}<template v-if="fila.segundo"> y {{ fila.segundo }}</template></RouterLink>
      <span v-if="fila.emergencia" class="ml-2 text-xs text-peligro">Emergencia</span>
    </template>
    <template #fecha="{ fila }">{{ textoFecha(fila.fecha) }}</template>
    <template #ubicacion="{ fila }">{{ fila.libro ? `Libro ${fila.libro}, folio ${fila.folio}, partida ${fila.partida}` : '—' }}</template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
  </PcTable>

  <div class="mt-4 flex justify-center gap-2">
    <PcBoton v-if="pagina > 0" variante="secundario" icono="chevron_left" @click="irA(pagina - 1)">Anterior</PcBoton>
    <PcBoton v-if="hayMas" variante="secundario" icono="chevron_right" @click="irA(pagina + 1)">Siguiente</PcBoton>
  </div>

  <RouterView />
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';

const columnas = [
  { campo: 'tipo_nombre', titulo: 'Sacramento' },
  { campo: 'sujeto', titulo: 'Persona' },
  { campo: 'fecha', titulo: 'Fecha' },
  { campo: 'ubicacion', titulo: 'Ubicación en el libro' },
  { campo: 'estado', titulo: 'Estado' },
];

const VACIO = { buscar: '', tipo: null, desde: '', hasta: '' };
const boton = 'inline-flex min-h-11 items-center gap-2 rounded-xl bg-acento px-4 text-sm font-semibold text-sobre-acento transition hover:bg-acento-fuerte';

const route = useRoute();
const { cargando, ejecutar } = useCarga();
const filtro = reactive({ ...VACIO });
const registros = ref([]);
const parametros = ref({});
const tipos = ref([]);
const pagina = ref(0);
const hayMas = ref(false);

const maxima = computed(() => String(parametros.value.programacion_maxima ?? '').slice(0, 10));
const puede = (t) => (parametros.value.acciones ?? []).some((a) => a.transaccion === t);
const textoFecha = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '—');

const cargar = () => ejecutar(async () => {
  const q = new URLSearchParams({ buscar: filtro.buscar, tipo: filtro.tipo ?? '', desde: filtro.desde, hasta: filtro.hasta, pagina: pagina.value });
  const { datos, hayMas: mas } = await api.get(`/sacramentos?${q}`);
  registros.value = datos;
  hayMas.value = mas;
});

const irA = (p) => {
  pagina.value = p;
  return cargar();
};

const limpiar = () => {
  Object.assign(filtro, VACIO);
  irA(0);
};

watch(() => route.params.id, (id, anterior) => {
  if (anterior && !id) cargar();
});

onMounted(() => ejecutar(async () => {
  const [p, t] = await Promise.all([api.get('/sacramentos/parametros'), api.get('/parametricas/clasificador/TIPO_SACRAMENTO')]);
  parametros.value = p;
  tipos.value = t.datos.filter((d) => d.atributos.registro_por_persona).map((d) => ({ id: d.id, nombre: d.nombre }));
  await cargar();
}));
</script>
