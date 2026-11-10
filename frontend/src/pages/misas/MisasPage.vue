<template>
  <PcPageHeader titulo="Misas" descripcion="Programación, intenciones y colectas">
    <RouterLink to="/misas/horarios" class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-borde bg-elevada px-4 text-sm font-semibold hover:bg-hover">
      <PcIcono nombre="schedule" :tamano="18" />Horarios
    </RouterLink>
    <PcBoton v-if="puedeProgramar" variante="secundario" icono="auto_awesome" @click="abrirAsignar">Asignar celebrantes</PcBoton>
    <PcBoton v-if="puedeProgramar" icono="add" @click="router.push('/misas/nueva')">Programar misa</PcBoton>
  </PcPageHeader>

  <div class="mb-4 flex flex-wrap items-center gap-2">
    <button type="button" class="grid size-10 place-items-center rounded-lg hover:bg-hover" aria-label="Semana anterior" @click="mover(-7)"><PcIcono nombre="chevron_left" /></button>
    <span class="text-sm font-medium">{{ dmy(lunes) }} al {{ dmy(sumar(lunes, 6)) }}</span>
    <button type="button" class="grid size-10 place-items-center rounded-lg hover:bg-hover" aria-label="Semana siguiente" @click="mover(7)"><PcIcono nombre="chevron_right" /></button>
    <PcBoton variante="secundario" @click="irHoy">Esta semana</PcBoton>
    <PcSelect v-model="clero" class="min-w-56" etiqueta="" :opciones="parametros.celebrantes ?? []" ayuda="Todos los celebrantes" limpiable compacto :buscable="false" @actualizar="cargar" />
  </div>

  <PcSkeleton v-if="cargando && !misas.length" class="h-64" />
  <PcEmptyState v-else-if="!misas.length" icono="church" titulo="No hay misas en esta semana" />
  <div v-else class="space-y-5">
    <section v-for="d in dias" :key="d.fecha" class="space-y-2">
      <h2 class="font-semibold capitalize" :class="d.fecha === hoy ? 'text-acento' : ''">{{ nombreDia(d.fecha) }}</h2>
      <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
        <li v-for="m in d.misas" :key="m.id_misa">
          <RouterLink :to="`/misas/${m.id_misa}`" class="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-hover">
            <span class="w-14 text-lg font-semibold">{{ m.hora.slice(0, 5) }}</span>
            <span class="min-w-0 flex-1">
              <span class="block font-medium">{{ m.tipo_misa_nombre }}{{ m.descripcion ? ` · ${m.descripcion}` : '' }}</span>
              <span class="block text-sm text-suave">{{ m.lugar }} · {{ m.celebrante ?? 'Sin celebrante' }}</span>
            </span>
            <span class="text-sm text-suave">{{ m.intenciones }} {{ m.intenciones === '1' ? 'intención' : 'intenciones' }}</span>
            <PcEstadoBadge :texto="m.estado_descripcion" :tono="m.estado_tono" />
          </RouterLink>
        </li>
      </ul>
    </section>
  </div>

  <PcDialog v-model="asignar" titulo="Asignar celebrantes" descripcion="Completa las misas sin celebrante: a cada una, el sacerdote libre que menos misas tiene en el mes. Las ya asignadas no cambian">
    <form id="form-asignar" class="grid gap-4 sm:grid-cols-2" @submit.prevent="asignarCelebrantes">
      <PcFecha v-model="rango.desde" etiqueta="Desde" :minimo="hoy" :maximo="maxima" ayuda="De hoy en adelante" requerido />
      <PcFecha v-model="rango.hasta" etiqueta="Hasta" :minimo="rango.desde || hoy" :maximo="maxima" ayuda="Hasta donde se programan misas" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(rango, { desde: '', hasta: '' })" />
      <PcBoton variante="secundario" @click="asignar = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-asignar" :cargando="asignando">Asignar</PcBoton>
    </template>
  </PcDialog>

  <RouterView />
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const route = useRoute();
const router = useRouter();
const { cargando, ejecutar } = useCarga();
const parametros = ref({});
const misas = ref([]);
const lunes = ref('');
const clero = ref(null);

const fecha = (v) => (v ? String(v).slice(0, 10) : '');
const dmy = (v) => fecha(v).split('-').reverse().join('/');
const sumar = (v, n) => { const d = new Date(`${v}T12:00:00`); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const lunesDe = (v) => { const d = new Date(`${v}T12:00:00`); return sumar(v, -((d.getDay() + 6) % 7)); };
const nombreDia = (v) => new Date(`${v}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' });
const hoy = computed(() => fecha(parametros.value.hoy));
const puedeProgramar = computed(() => (parametros.value.acciones ?? []).some((a) => a.transaccion === 'PROGRAMAR_MISA'));
const dias = computed(() => {
  const grupos = new Map();
  for (const m of misas.value) {
    const f = fecha(m.fecha);
    if (!grupos.has(f)) grupos.set(f, { fecha: f, misas: [] });
    grupos.get(f).misas.push(m);
  }
  return [...grupos.values()];
});

const cargar = () => ejecutar(async () => {
  const q = new URLSearchParams({ desde: lunes.value, hasta: sumar(lunes.value, 6), ...(clero.value ? { clero: clero.value } : {}) });
  misas.value = (await api.get(`/misas?${q}`)).datos;
});

const toasts = useToasts();
const { cargando: asignando, ejecutar: ejecutarAsignar } = useCarga();
const asignar = ref(false);
const rango = reactive({ desde: '', hasta: '' });
const maxima = computed(() => fecha(parametros.value.fecha_maxima));
const abrirAsignar = () => {
  const desde = lunes.value < hoy.value ? hoy.value : lunes.value;
  Object.assign(rango, { desde, hasta: sumar(lunes.value, 6) < desde ? desde : sumar(lunes.value, 6) });
  asignar.value = true;
};
const asignarCelebrantes = () => ejecutarAsignar(async () => {
  const { mensaje } = await api.post('/misas/asignar', rango);
  toasts.exito(mensaje);
  asignar.value = false;
  await cargar();
});

const mover = (n) => { lunes.value = sumar(lunes.value, n); cargar(); };
const irHoy = () => { lunes.value = lunesDe(hoy.value); cargar(); };

watch(() => route.params.id, (id, anterior) => {
  if (anterior && !id) cargar();
});

onMounted(() => ejecutar(async () => {
  parametros.value = await api.get('/misas/parametros');
  lunes.value = lunesDe(hoy.value);
  await cargar();
}));
</script>
