<template>
  <section v-if="d && !d.sin_clero" class="space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 class="text-lg font-semibold">{{ mio ? 'Mi disponibilidad' : 'Agenda' }}</h2>
      <PcBoton v-if="d.puede" variante="secundario" icono="event_busy" @click="abrir()">Agregar</PcBoton>
    </div>
    <p class="text-sm text-suave">
      Compromisos y tiempos en que {{ mio ? 'usted no está disponible' : 'no está disponible' }}. En lo que no está disponible no se le asignan misas ni sacramentos, ni a mano ni de forma automática.
      <template v-if="mio"> Lo que anota usted rige en todas las parroquias donde celebra.</template>
    </p>
    <p v-if="!d.entradas.length" class="text-sm text-suave">No hay nada anotado.</p>
    <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
      <li v-for="e in d.entradas" :key="e.id" class="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
        <span class="min-w-0 flex-1">
          <b class="first-letter:uppercase block">{{ e.cuando }}</b>
          <span class="block text-suave">{{ e.titulo ?? (e.clase === 'NO_DISPONIBLE' ? 'No disponible' : 'Ocupado') }}</span>
          <span class="mt-1 flex flex-wrap gap-1.5 text-xs text-suave">
            <span v-if="e.personal" class="rounded-md bg-hover px-1.5 py-0.5">Rige en todas sus parroquias</span>
            <span v-if="e.parroquia" class="rounded-md bg-hover px-1.5 py-0.5">Sólo en {{ e.parroquia }}</span>
            <span v-if="e.privado" class="rounded-md bg-hover px-1.5 py-0.5">Privado</span>
            <span v-if="e.publicar" class="rounded-md bg-hover px-1.5 py-0.5">En la página</span>
            <span v-if="e.clase === 'COMPROMISO' && !e.bloquea" class="rounded-md bg-hover px-1.5 py-0.5">Sólo se ve en el calendario</span>
          </span>
        </span>
        <PcEstadoBadge :texto="e.pasada ? 'Pasado' : e.clase === 'NO_DISPONIBLE' ? 'No disponible' : 'Compromiso'" :tono="e.pasada ? 'neutro' : e.bloquea ? 'alerta' : 'info'" />
        <span v-if="e.puede && !e.pasada" class="flex gap-1">
          <PcBoton variante="fantasma" icono="edit" :aria-label="`Editar: ${e.cuando}`" @click="abrir(e)" />
          <PcBoton variante="fantasma" icono="delete" :aria-label="`Quitar: ${e.cuando}`" @click="anular(e)" />
        </span>
      </li>
    </ul>
  </section>

  <PcDialog v-model="dialogo" :titulo="form.id ? 'Editar' : 'Agregar a la agenda'" :descripcion="mio || d?.propio ? 'Sus compromisos y los tiempos en que no atiende' : `Agenda de ${d?.nombre ?? ''}`">
    <form id="form-agenda" class="space-y-4" @submit.prevent="guardar">
      <fieldset>
        <legend class="mb-1.5 text-sm font-medium text-suave">Qué es<span class="text-peligro"> *</span></legend>
        <div class="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Qué es">
          <button v-for="c in CLASES" :key="c.id" type="button" role="radio" :aria-checked="form.clase === c.id"
                  class="min-h-11 rounded-xl border px-3 py-2 text-left text-sm transition"
                  :class="form.clase === c.id ? 'border-acento bg-acento/15 text-acento' : 'border-borde text-suave hover:bg-hover hover:text-texto'" @click="form.clase = c.id">
            <b class="block">{{ c.nombre }}</b><span class="text-xs">{{ c.ayuda }}</span>
          </button>
        </div>
      </fieldset>
      <PcInput v-model="form.titulo" etiqueta="Motivo" :ayuda="form.clase === 'COMPROMISO' ? 'Por ejemplo: reunión en el arzobispado' : 'Por ejemplo: día de descanso, clases en el colegio'" requerido />
      <label v-if="form.clase === 'COMPROMISO'" class="flex items-start gap-2 text-sm">
        <input v-model="form.bloquea" type="checkbox" class="mt-0.5 size-4 accent-acento" />
        <span>Me deja no disponible<span class="block text-xs text-suave">Si no lo marca, sólo se ve en el calendario y se le pueden asignar celebraciones.</span></span>
      </label>

      <PcSelect v-model="form.repeticion" etiqueta="Cuándo" :opciones="REPETICIONES" :buscable="false" :limpiable="false" requerido />
      <fieldset v-if="form.repeticion === 'SEMANAL'">
        <legend class="mb-1.5 text-sm font-medium text-suave">Días de la semana<span class="text-peligro"> *</span></legend>
        <div class="grid grid-cols-4 gap-2 sm:grid-cols-7" role="group" aria-label="Días de la semana">
          <button v-for="(n, i) in DIAS" :key="n" type="button" role="checkbox" :aria-checked="form.dias.includes(i + 1)"
                  class="min-h-11 rounded-xl border px-2 text-sm font-medium transition"
                  :class="form.dias.includes(i + 1) ? 'border-acento bg-acento/15 text-acento' : 'border-borde text-suave hover:bg-hover hover:text-texto'" @click="alternarDia(i + 1)">{{ n }}</button>
        </div>
      </fieldset>
      <PcSelect v-if="form.repeticion === 'MENSUAL_DIA'" v-model="form.dia_mes" etiqueta="Día del mes" :opciones="DIAS_MES" :buscable="false" ayuda="El 29, 30 o 31 cae el último día en los meses más cortos" requerido />
      <div v-if="form.repeticion === 'MENSUAL_SEMANA'" class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="form.semana" etiqueta="Semana del mes" :opciones="SEMANAS" :buscable="false" requerido />
        <PcSelect v-model="form.dia_semana" etiqueta="Día" :opciones="DIAS_LARGOS" :buscable="false" requerido />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="form.desde" :etiqueta="form.repeticion === 'UNA_VEZ' ? 'Desde' : 'Empieza'" :minimo="minimoDesde" requerido />
        <PcFecha v-model="form.hasta" :etiqueta="form.repeticion === 'UNA_VEZ' ? 'Hasta' : 'Termina'" :minimo="form.desde || hoy"
                 :ayuda="form.repeticion === 'UNA_VEZ' ? null : 'Déjelo vacío si sigue sin fin'" :requerido="form.repeticion === 'UNA_VEZ'" />
      </div>
      <label class="flex items-center gap-2 text-sm"><input v-model="form.todo_el_dia" type="checkbox" class="size-4 accent-acento" />Todo el día</label>
      <div v-if="!form.todo_el_dia" class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="form.hora_desde" etiqueta="Desde la hora" tipo="time" requerido />
        <PcInput v-model="form.hora_hasta" etiqueta="Hasta la hora" tipo="time" requerido />
      </div>

      <label v-if="personal" class="flex items-start gap-2 text-sm">
        <input v-model="form.privado" type="checkbox" class="mt-0.5 size-4 accent-acento" />
        <span>Privado<span class="block text-xs text-suave">Los demás verán sólo «{{ form.clase === 'NO_DISPONIBLE' ? 'No disponible' : 'Ocupado' }}», sin el motivo.</span></span>
      </label>
      <label v-if="bloquea" class="flex items-start gap-2 text-sm">
        <input v-model="form.publicar" type="checkbox" class="mt-0.5 size-4 accent-acento" />
        <span>Mostrar en la página de la parroquia<span class="block text-xs text-suave">Aparece junto al horario de oficina{{ form.privado ? ', sin el motivo' : '' }}. Aunque no lo marque, la página no deja pedir una hora en que ningún sacerdote está disponible.</span></span>
      </label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-agenda" :cargando="cargando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Agenda de un sacerdote: compromisos y tiempos no disponibles, una vez o repetidos. Sin «idClero» es la del usuario
// (Mi agenda): lo que anota él rige en todas sus parroquias y puede ser privado.
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const props = defineProps({ idClero: { type: Number, default: null } });
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const d = ref(null);
const dialogo = ref(false);

const CLASES = [
  { id: 'NO_DISPONIBLE', nombre: 'No disponible', ayuda: 'Días u horas en que no atiende' },
  { id: 'COMPROMISO', nombre: 'Compromiso', ayuda: 'Algo que no es de la parroquia' },
];
const REPETICIONES = [
  { id: 'UNA_VEZ', nombre: 'Una vez (de una fecha a otra)' },
  { id: 'SEMANAL', nombre: 'Cada semana' },
  { id: 'MENSUAL_DIA', nombre: 'Cada mes, un día del mes (el 15)' },
  { id: 'MENSUAL_SEMANA', nombre: 'Cada mes, un día de la semana (el primer lunes)' },
];
const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const DIAS_LARGOS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map((nombre, i) => ({ id: i + 1, nombre }));
const DIAS_MES = Array.from({ length: 31 }, (_, i) => ({ id: i + 1, nombre: String(i + 1) }));
const SEMANAS = ['Primer', 'Segundo', 'Tercer', 'Cuarto', 'Último'].map((nombre, i) => ({ id: i + 1, nombre }));

const VACIO = () => ({ id: null, clase: 'NO_DISPONIBLE', titulo: '', bloquea: false, repeticion: 'UNA_VEZ', dias: [], dia_mes: null, semana: null, dia_semana: null,
  desde: '', hasta: '', todo_el_dia: true, hora_desde: '', hora_hasta: '', privado: false, publicar: false, desdeOriginal: null });
const form = reactive(VACIO());

const mio = computed(() => props.idClero === null);
const hoy = computed(() => String(d.value?.hoy ?? '').slice(0, 10));
const fecha = (v) => (v ? String(v).slice(0, 10) : '');
// Lo que ya empezó conserva su fecha de inicio; lo nuevo empieza de hoy en adelante.
const minimoDesde = computed(() => (form.desdeOriginal && form.desdeOriginal < hoy.value ? form.desdeOriginal : hoy.value));
const personal = computed(() => (form.id ? d.value?.entradas.find((e) => e.id === form.id)?.personal : d.value?.propio) ?? false);
const bloquea = computed(() => form.clase === 'NO_DISPONIBLE' || form.bloquea);

const url = computed(() => (mio.value ? '/colaboraciones/disponibilidad' : `/parroquia/clero/${props.idClero}/agenda`));
const cargar = async () => { d.value = await api.get(url.value).catch(() => null); };

const alternarDia = (n) => { form.dias = form.dias.includes(n) ? form.dias.filter((x) => x !== n) : [...form.dias, n].sort(); };
const limpiar = () => { const id = form.id; Object.assign(form, VACIO(), { id }); };
const abrir = (e = null) => {
  Object.assign(form, VACIO());
  if (e) {
    Object.assign(form, {
      id: e.id, clase: e.clase, titulo: e.titulo ?? '', bloquea: e.bloquea, repeticion: e.repeticion, dias: e.dias ?? [], dia_mes: e.dia_mes, semana: e.semana,
      dia_semana: e.dia_semana, desde: fecha(e.desde), hasta: fecha(e.hasta), todo_el_dia: !e.hora_desde, hora_desde: e.hora_desde ?? '', hora_hasta: e.hora_hasta ?? '',
      privado: e.privado, publicar: e.publicar, desdeOriginal: fecha(e.desde),
    });
  }
  dialogo.value = true;
};

const enviar = (datos, despues) => ejecutar(async () => {
  const destino = mio.value ? '/colaboraciones/disponibilidad' : '/parroquia/clero/agenda';
  const { mensaje } = await api.post(destino, datos);
  toasts.exito(mensaje);
  despues?.();
  await cargar();
});
const guardar = () => {
  const { desdeOriginal, ...datos } = form;
  enviar({ ...datos, transaccion: form.id ? 'EDITAR_AGENDA' : 'CREAR_AGENDA', id_clero: props.idClero }, () => { dialogo.value = false; });
};
const anular = (e) => enviar({ id: e.id, transaccion: 'ANULAR_AGENDA' });

onMounted(cargar);
</script>
