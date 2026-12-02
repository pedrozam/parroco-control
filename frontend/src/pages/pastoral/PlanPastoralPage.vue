<template>
  <PcPageHeader titulo="Plan pastoral" descripcion="Objetivos del año y las actividades que apuntan a cada uno">
    <PcBoton v-if="puede(parametros.nuevo_objetivo, 'CREAR_OBJETIVO') && gestion >= parametros.gestion_actual" variante="secundario" icono="flag" @click="abrirObjetivo(null)">Nuevo objetivo</PcBoton>
    <PcBoton v-if="objetivosActivos.length && gestion >= parametros.gestion_actual" icono="add" @click="abrirActividad(null)">Nueva actividad</PcBoton>
  </PcPageHeader>

  <div class="mb-4 flex rounded-xl border border-borde p-1 sm:w-fit" role="tablist" aria-label="Gestión">
    <button v-for="g in gestiones" :key="g" type="button" role="tab" :aria-selected="gestion === g" class="min-h-9 flex-1 rounded-lg px-4 text-sm font-medium"
            :class="gestion === g ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" @click="gestion = g">{{ g }}</button>
  </div>

  <PcSkeleton v-if="!plan" class="h-64" />
  <PcEmptyState v-else-if="!plan.objetivos.length" icono="flag" :titulo="`Todavía no hay objetivos para ${gestion}`" />
  <div v-else class="space-y-5">
    <section v-for="o in plan.objetivos" :key="o.id" class="rounded-2xl border border-borde bg-superficie p-4" :class="{ 'opacity-70': o.estado !== 'ACTIVO' }">
      <div class="flex flex-wrap items-start gap-3">
        <div class="min-w-0 flex-1">
          <h2 class="font-titulo text-lg font-semibold">{{ o.titulo }}</h2>
          <p v-if="o.descripcion" class="text-sm text-suave">{{ o.descripcion }}</p>
        </div>
        <PcEstadoBadge v-if="o.estado !== 'ACTIVO'" :texto="o.estado_descripcion" :tono="o.estado_tono" />
        <PcBoton v-if="puede(o.acciones, 'EDITAR_OBJETIVO')" variante="secundario" icono="edit" @click="abrirObjetivo(o)">Editar</PcBoton>
        <PcAccionesWorkflow :acciones="o.acciones.filter((a) => a.transaccion !== 'EDITAR_OBJETIVO')" @accion="(a) => estadoObjetivo(o, a)" :eliminar="{ clave: 'OBJETIVOS_PASTORALES', id: o.id, nombre: o.titulo }" @eliminado="cargarPlan" />
      </div>
      <div class="mt-3 flex items-center gap-3 text-sm">
        <div class="h-2 flex-1 overflow-hidden rounded-full bg-hover" role="progressbar" :aria-valuenow="o.realizadas" :aria-valuemax="o.total" :aria-label="`Avance de ${o.titulo}`">
          <div class="h-full rounded-full bg-exito" :style="{ width: `${o.total ? (100 * o.realizadas) / o.total : 0}%` }" />
        </div>
        <span class="text-suave">{{ o.realizadas }} de {{ o.total }} realizadas</span>
      </div>
      <ul v-if="o.actividades.length" class="mt-3 divide-y divide-borde rounded-xl border border-borde">
        <li v-for="a in o.actividades" :id="`actividad-${a.id}`" :key="a.id" class="flex flex-wrap items-center gap-3 px-3 py-2 text-sm" :class="{ 'bg-acento/10': resaltada === a.id }">
          <span class="w-28 shrink-0 tabular-nums">{{ dmy(a.fecha) }} · {{ a.hora }}</span>
          <span class="min-w-0 flex-1"><span class="font-medium" :class="{ 'line-through': a.estado === 'CANCELADA' }">{{ a.titulo }}</span>
            <span class="block text-xs text-suave">{{ [a.donde, a.grupo, a.persona, a.sacerdote].filter(Boolean).join(' · ') }}</span>
            <span v-if="a.choques && a.estado === 'PLANIFICADA'" class="block text-xs text-alerta">Choca con: {{ a.choques }}</span>
            <span v-if="a.motivo" class="block text-xs text-suave">{{ a.motivo }}</span></span>
          <PcEstadoBadge :texto="ESTADOS[a.estado].texto" :tono="ESTADOS[a.estado].tono" />
          <template v-if="a.registra && a.estado === 'PLANIFICADA'">
            <PcBoton variante="secundario" icono="edit" @click="abrirActividad(a, o)">Editar</PcBoton>
            <PcBoton v-if="a.fecha.slice(0, 10) <= hoy" variante="secundario" icono="task_alt" @click="cambiar(a, 'MARCAR_REALIZADA')">Realizada</PcBoton>
            <PcBoton variante="secundario" icono="block" @click="pedirCancelar(a)">Cancelar</PcBoton>
          </template>
          <PcEliminar clave="ACTIVIDADES_PASTORAL" :id="a.id" :nombre="a.titulo" @eliminado="cargarPlan" />
        </li>
      </ul>
    </section>
  </div>

  <PcDialog v-model="dialogoObjetivo" :titulo="formObjetivo.id ? 'Editar objetivo' : `Nuevo objetivo para ${gestion}`">
    <form id="form-objetivo" class="space-y-4" @submit.prevent="guardarObjetivo">
      <PcInput v-model="formObjetivo.titulo" etiqueta="Objetivo" requerido />
      <PcTextarea v-model="formObjetivo.descripcion" etiqueta="Descripción" :largo="1000" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formObjetivo, { titulo: '', descripcion: '' })" />
      <PcBoton variante="secundario" @click="dialogoObjetivo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-objetivo" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoActividad" :titulo="form.id ? 'Editar actividad' : 'Nueva actividad'" ancho="amplio" formulario>
    <form id="form-actividad" class="space-y-4" @submit.prevent="guardarActividad(false)">
      <PcSelect v-model="form.id_objetivo" etiqueta="Objetivo al que apunta" :opciones="objetivosActivos.map((o) => ({ id: o.id, nombre: o.titulo }))" :buscable="false" requerido />
      <PcInput v-model="form.titulo" etiqueta="Actividad" requerido />
      <div class="grid gap-4 sm:grid-cols-3">
        <PcFecha v-model="form.fecha" etiqueta="Fecha" :minimo="`${gestion}-01-01`" :maximo="`${gestion}-12-31`" requerido />
        <label class="block"><span class="mb-1.5 block text-sm font-medium text-suave">Hora <span class="text-peligro">*</span></span>
          <input v-model="form.hora" type="time" required class="min-h-11 w-full rounded-xl border border-borde bg-elevada px-3 text-base sm:text-sm" /></label>
        <PcInput v-model="form.duracion_min" etiqueta="Duración (minutos)" modo-entrada="numeric" patron="^[0-9]{2,4}$" mensaje-patron="Entre 10 y 1440" requerido />
      </div>
      <div class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Lugar">
        <button v-for="l in lugares" :key="l.id" type="button" role="radio" :aria-checked="form.donde === l.id" class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium"
                :class="form.donde === l.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="form.donde = l.id">{{ l.nombre }}</button>
      </div>
      <PcSelect v-if="form.donde === 'TEMPLO'" v-model="form.id_templo" etiqueta="Templo o capilla" :opciones="parametros.templos ?? []" :buscable="false" requerido />
      <PcSelect v-else-if="form.donde === 'AMBIENTE'" v-model="form.id_ambiente" etiqueta="Ambiente" :opciones="parametros.ambientes ?? []" requerido />
      <PcInput v-else v-model="form.lugar" etiqueta="Lugar" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="form.id_grupo" etiqueta="Grupo responsable" :opciones="parametros.grupos ?? []" :buscable="false" :requerido="!parametros.puede_gestionar" />
        <PcSelect v-model="form.id_clero" etiqueta="Sacerdote" :opciones="parametros.clero ?? []" :buscable="false" ayuda="Si hace falta" />
      </div>
      <PcPersonaPicker v-model="form.id_persona" etiqueta="Persona responsable (opcional)" :nombre-inicial="form.persona || null" />
      <PcTextarea v-model="form.descripcion" etiqueta="Descripción" :largo="1000" />
      <label v-if="parametros.web" class="flex min-h-11 items-center gap-3 text-sm"><input v-model="form.publica" type="checkbox" class="size-5 accent-acento" />Publicar en la página web de la parroquia</label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarActividad" />
      <PcBoton variante="secundario" @click="dialogoActividad = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-actividad" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoChoque" titulo="La actividad choca">
    <p class="text-sm">{{ choque }}</p>
    <p class="mt-2 text-sm text-suave">Puede cambiar la hora o el lugar, o guardarla igual.</p>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoChoque = false">Revisar</PcBoton>
      <PcBoton :cargando="guardando" @click="guardarActividad(true)">Guardar igual</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoCancelar" titulo="Cancelar actividad">
    <form id="form-cancelar-actividad" @submit.prevent="cancelar"><PcTextarea v-model="motivo" etiqueta="Motivo" requerido /></form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoCancelar = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-cancelar-actividad" :cargando="guardando">Cancelar actividad</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const ESTADOS = { PLANIFICADA: { texto: 'Planificada', tono: 'alerta' }, REALIZADA: { texto: 'Realizada', tono: 'exito' }, CANCELADA: { texto: 'Cancelada', tono: 'neutro' } };
const VACIO = { id: null, id_objetivo: null, titulo: '', fecha: '', hora: '', duracion_min: '60', donde: 'TEMPLO', id_templo: null, id_ambiente: null, lugar: '',
  id_grupo: null, id_clero: null, id_persona: null, persona: '', descripcion: '', publica: false };

const route = useRoute();
const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const parametros = ref({});
const plan = ref(null);
const gestion = ref(new Date().getFullYear());
const resaltada = ref(Number(route.query.actividad) || null);
const dialogoObjetivo = ref(false);
const dialogoActividad = ref(false);
const dialogoChoque = ref(false);
const dialogoCancelar = ref(false);
const choque = ref('');
const motivo = ref('');
const cancelando = ref(null);
const formObjetivo = reactive({ id: null, titulo: '', descripcion: '' });
const form = reactive({ ...VACIO });

const hoy = new Date().toLocaleDateString('en-CA');
const dmy = (v) => String(v).slice(0, 10).split('-').reverse().slice(0, 2).join('/');
const puede = (acciones, t) => (acciones ?? []).some((a) => a.transaccion === t);
const gestiones = computed(() => { const a = parametros.value.gestion_actual ?? new Date().getFullYear(); return [a - 2, a - 1, a, a + 1]; });
const objetivosActivos = computed(() => (plan.value?.objetivos ?? []).filter((o) => o.estado === 'ACTIVO'));
const lugares = computed(() => [{ id: 'TEMPLO', nombre: 'Templo' }, ...(parametros.value.ambientes?.length ? [{ id: 'AMBIENTE', nombre: 'Ambiente' }] : []), { id: 'OTRO', nombre: 'Otro lugar' }]);

const cargarPlan = async () => {
  plan.value = (await api.get(`/pastoral/plan?gestion=${gestion.value}`));
  if (resaltada.value) { await nextTick(); document.getElementById(`actividad-${resaltada.value}`)?.scrollIntoView({ block: 'center' }); }
};
watch(gestion, () => ejecutar(async () => { plan.value = null; await cargarPlan(); }));

const abrirObjetivo = (o) => { Object.assign(formObjetivo, o ? { id: o.id, titulo: o.titulo, descripcion: o.descripcion ?? '' } : { id: null, titulo: '', descripcion: '' }); dialogoObjetivo.value = true; };
const guardarObjetivo = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/pastoral/objetivos', { ...formObjetivo, gestion: gestion.value, transaccion: formObjetivo.id ? 'EDITAR_OBJETIVO' : 'CREAR_OBJETIVO' });
  toasts.exito(mensaje);
  dialogoObjetivo.value = false;
  await cargarPlan();
});
const estadoObjetivo = (o, a) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/pastoral/objetivos', { id: o.id, transaccion: a.transaccion });
  toasts.exito(mensaje);
  await cargarPlan();
});

const limpiarActividad = () => Object.assign(form, { ...VACIO, id: form.id, id_objetivo: form.id_objetivo });
const abrirActividad = (a, o) => {
  Object.assign(form, VACIO, a ? {
    id: a.id, id_objetivo: o.id, titulo: a.titulo, fecha: String(a.fecha).slice(0, 10), hora: a.hora, duracion_min: String(a.duracion_min),
    donde: a.id_templo ? 'TEMPLO' : a.id_ambiente ? 'AMBIENTE' : 'OTRO', id_templo: a.id_templo, id_ambiente: a.id_ambiente, lugar: a.lugar ?? '',
    id_grupo: a.id_grupo, id_clero: a.id_clero, id_persona: a.id_persona, persona: a.persona ?? '', descripcion: a.descripcion ?? '', publica: Boolean(a.publica),
  } : { id_objetivo: objetivosActivos.value.length === 1 ? objetivosActivos.value[0].id : null });
  dialogoActividad.value = true;
};
const guardarActividad = (confirmar) => ejecutarGuardado(async () => {
  const datos = {
    ...form, transaccion: form.id ? 'EDITAR_ACTIVIDAD' : 'CREAR_ACTIVIDAD', confirmar,
    id_templo: form.donde === 'TEMPLO' ? form.id_templo : null, id_ambiente: form.donde === 'AMBIENTE' ? form.id_ambiente : null, lugar: form.donde === 'OTRO' ? form.lugar : '',
  };
  try {
    const { mensaje } = await api.post('/pastoral/actividades', datos);
    toasts.exito(mensaje);
    dialogoChoque.value = false;
    dialogoActividad.value = false;
    await cargarPlan();
  } catch (e) {
    if (e.estado !== 409) throw e;
    choque.value = e.message;
    dialogoChoque.value = true;
  }
});
const cambiar = (a, transaccion) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/pastoral/actividades', { id: a.id, transaccion });
  toasts.exito(mensaje);
  await cargarPlan();
});
const pedirCancelar = (a) => { cancelando.value = a; motivo.value = ''; dialogoCancelar.value = true; };
const cancelar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/pastoral/actividades', { id: cancelando.value.id, transaccion: 'CANCELAR_ACTIVIDAD', motivo: motivo.value });
  toasts.exito(mensaje);
  dialogoCancelar.value = false;
  await cargarPlan();
});

onMounted(() => ejecutar(async () => {
  parametros.value = await api.get('/pastoral/parametros');
  await cargarPlan();
}));
</script>
