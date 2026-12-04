<template>
  <PcPageHeader titulo="Horarios de misa" descripcion="Cada horario programa sus misas hasta la fecha máxima configurada">
    <PcBoton v-if="puedeCrear" icono="add" @click="abrir(null)">Nuevo horario</PcBoton>
  </PcPageHeader>

  <p v-if="listo && !parametros.templos?.length" class="mb-4 rounded-xl border border-borde bg-elevada p-3 text-sm">
    Primero registre los templos y capillas en <RouterLink to="/parroquia/templos" class="text-acento hover:underline">Templos y capillas</RouterLink>.
  </p>

  <PcTable :columnas="columnas" :filas="horarios" :cargando="cargando" icono-vacio="schedule" texto-vacio="Todavía no hay horarios">
    <template #cuando="{ fila }"><span class="font-medium">{{ fila.dia }} {{ fila.hora.slice(0, 5) }}</span> <span class="text-suave">· {{ fila.duracion_min }} min</span></template>
    <template #misa="{ fila }">{{ fila.tipo_misa_nombre }}{{ fila.descripcion ? ` · ${fila.descripcion}` : '' }}</template>
    <template #celebrante="{ fila }">{{ fila.celebrante ?? 'Se asigna en cada misa' }}</template>
    <template #vigencia="{ fila }">{{ dmy(fila.vigente_desde) }}{{ fila.vigente_hasta ? ` – ${dmy(fila.vigente_hasta)}` : ' en adelante' }}</template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><div class="flex flex-wrap justify-end gap-2"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" /><PcEliminarSerie :id-horario="fila.id" :nombre="`${fila.dia} ${fila.hora.slice(0, 5)}`" @eliminado="cargar" /></div></template>
  </PcTable>

  <PcDialog v-model="dialogo" :titulo="form.id_horario ? 'Editar horario' : 'Nuevo horario'" ancho="amplio">
    <form id="form-horario" class="space-y-4" @submit.prevent="guardar">
      <!-- Un horario nuevo se crea para varios días a la vez (uno por día); al editar se cambia el de un día. -->
      <PcDiasSemana v-if="form.id_horario" v-model="form.dia_semana" etiqueta="Día" requerido />
      <PcDiasSemana v-else v-model="form.dias" etiqueta="Días" multiple requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="form.hora" etiqueta="Hora" tipo="time" requerido />
        <PcInput v-model="form.duracion_min" etiqueta="Duración (min)" tipo="number" requerido />
      </div>
      <PcLugarMisa v-model:donde="form.donde" v-model:templo="form.id_templo" v-model:ambiente="form.id_ambiente" v-model:salon="form.salon" :parametros="parametros" :actual="actual" />
      <PcSelectClasificador v-model="form.tipo_misa" grupo="TIPO_MISA" etiqueta="Tipo de misa" requerido />
      <PcInput v-model="form.descripcion" etiqueta="Descripción" ayuda="Por ejemplo, Misa de niños" />
      <PcSelect v-model="form.id_clero" etiqueta="Celebrante fijo (opcional)" :opciones="parametros.celebrantes ?? []" mostrar-descripcion limpiable :buscable="false" />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="form.vigente_desde" etiqueta="Desde" :minimo="minimoDesde" :maximo="fecha(parametros.fecha_maxima)" requerido />
        <PcFecha v-model="form.vigente_hasta" etiqueta="Hasta (opcional)" :minimo="form.vigente_desde || hoy" />
      </div>
      <p class="text-sm text-suave">Al editar, las misas futuras de este horario que aún no tienen intenciones se vuelven a programar.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-horario" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';
import { lugarDesde, lugarParaEnviar } from '@/utils/lugarMisa';

const columnas = [
  { campo: 'cuando', titulo: 'Día y hora' },
  { campo: 'templo', titulo: 'Lugar' },
  { campo: 'misa', titulo: 'Misa' },
  { campo: 'celebrante', titulo: 'Celebrante' },
  { campo: 'vigencia', titulo: 'Vigencia' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const listo = ref(false);
const parametros = ref({});
const horarios = ref([]);
const dialogo = ref(false);
const desdeOriginal = ref('');
const actual = ref(null);
const vacio = () => ({ id_horario: null, dia_semana: null, dias: [], hora: '', duracion_min: String(parametros.value.duracion ?? 60), id_templo: parametros.value.templos?.find((t) => t.principal)?.id ?? null,
  donde: 'TEMPLO', id_ambiente: null, salon: '', tipo_misa: null, descripcion: '', id_clero: null, vigente_desde: hoy.value, vigente_hasta: '' });
const form = reactive({});

const fecha = (v) => (v ? String(v).slice(0, 10) : '');
const dmy = (v) => fecha(v).split('-').reverse().join('/');
const hoy = computed(() => fecha(parametros.value.hoy));
const minimoDesde = computed(() => (desdeOriginal.value && desdeOriginal.value < hoy.value ? desdeOriginal.value : hoy.value));
const puedeCrear = computed(() => (parametros.value.acciones_horario ?? []).some((a) => a.transaccion === 'CREAR_HORARIO'));

const cargar = () => ejecutar(async () => {
  const [p, h] = await Promise.all([api.get('/misas/parametros'), api.get('/misas/horarios')]);
  parametros.value = p;
  horarios.value = h.datos;
  listo.value = true;
});

const limpiar = () => Object.assign(form, vacio(), { id_horario: form.id_horario });

const abrir = (fila) => {
  desdeOriginal.value = fila ? fecha(fila.vigente_desde) : '';
  actual.value = fila;
  Object.assign(form, vacio(), fila ? {
    id_horario: fila.id, dia_semana: fila.dia_semana, hora: fila.hora.slice(0, 5), duracion_min: String(fila.duracion_min), id_templo: fila.id_templo ?? vacio().id_templo, ...lugarDesde(fila, parametros.value),
    tipo_misa: fila.tipo_misa, descripcion: fila.descripcion ?? '', id_clero: fila.id_clero, vigente_desde: fecha(fila.vigente_desde), vigente_hasta: fecha(fila.vigente_hasta),
  } : {});
  dialogo.value = true;
};

const enviar = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/misas/horarios', datos);
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

const guardar = () => {
  if (form.id_horario ? !form.dia_semana : !form.dias.length) { toasts.error(form.id_horario ? 'Elija el día' : 'Elija al menos un día'); return; }
  const { dias, donde, ...resto } = form;
  const datos = { ...resto, ...lugarParaEnviar(form, parametros.value) };
  enviar(form.id_horario ? { ...datos, transaccion: 'EDITAR_HORARIO' } : { ...datos, dias, transaccion: 'CREAR_HORARIO' });
};

const accion = (fila, a) => {
  if (a.transaccion === 'EDITAR_HORARIO') abrir(fila);
  else enviar({ id_horario: fila.id, transaccion: a.transaccion });
};

onMounted(cargar);
</script>
