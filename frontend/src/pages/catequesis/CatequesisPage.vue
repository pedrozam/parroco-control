<template>
  <PcPageHeader titulo="Catequesis" :descripcion="parametros.gestor ? 'Cursos, grupos y asistencia' : 'Los cursos en los que usted es responsable'">
    <PcBoton v-if="parametros.puede_requisitos" variante="secundario" icono="rule" @click="dialogoRequisitos = true">Requisitos</PcBoton>
    <PcBoton v-if="puedeCrear" icono="add" @click="abrir">Nuevo curso</PcBoton>
  </PcPageHeader>

  <!-- ---------------------------------------------------------------- reservas desde la página -->
  <section v-if="reservas.length" ref="seccionReservas" class="mb-6 space-y-3" aria-label="Reservas desde la página">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="text-lg font-semibold">Reservas desde la página<span v-if="porConfirmar" class="ml-2 rounded-full bg-alerta/15 px-2 py-0.5 text-sm text-alerta">{{ porConfirmar }} por confirmar</span></h2>
      <button v-if="reservas.length > porConfirmar" type="button" class="min-h-11 text-sm font-medium text-acento hover:underline" @click="verTodas = !verTodas">{{ verTodas ? 'Ver sólo las por confirmar' : 'Ver también las atendidas' }}</button>
    </div>
    <ul class="grid gap-3 lg:grid-cols-2">
      <li v-for="r in reservasVisibles" :key="r.id" class="rounded-2xl border border-borde bg-superficie p-4">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 class="font-semibold">{{ r.curso }} <span class="font-normal text-suave">· {{ r.grupo }}</span></h3>
            <p class="text-sm text-suave">{{ r.sacramento }} · {{ fechaHora(r.fecha) }}</p>
          </div>
          <PcEstadoBadge :texto="r.estado_descripcion" :tono="r.estado_tono" />
        </div>
        <ul class="mt-3 space-y-1 text-sm">
          <li v-for="(p, k) in r.personas" :key="k" class="flex gap-2"><PcIcono nombre="person" :tamano="18" class="shrink-0 text-suave" />{{ p.nombre }}<span class="text-suave">{{ [p.quien, p.ci ? `CI ${p.ci}` : null].filter(Boolean).join(' · ') }}</span></li>
        </ul>
        <p class="mt-3 text-sm">Reservó: {{ r.nombre }} · <a :href="`https://wa.me/591${r.telefono}`" target="_blank" rel="noopener" class="text-acento hover:underline">{{ r.telefono }}</a><template v-if="r.correo"> · {{ r.correo }}</template></p>
        <p v-if="r.mensaje" class="mt-1 text-sm text-suave">«{{ r.mensaje }}»</p>
        <p v-if="r.nota" class="mt-1 text-sm text-suave">Nota: {{ r.nota }}</p>
        <p v-if="r.estado === 'CONFIRMADA'" class="mt-1 text-sm text-exito">{{ r.inscritos === 1 ? '1 persona inscrita' : `${r.inscritos} personas inscritas` }}</p>
        <div v-if="r.acciones.length" class="mt-3 flex flex-wrap gap-2">
          <PcBoton v-if="r.acciones.some((a) => a.transaccion === 'CONFIRMAR_RESERVA')" icono="how_to_reg" :deshabilitado="!r.curso_abierto" @click="abrirConfirmar(r)">Confirmar e inscribir</PcBoton>
          <PcBoton v-if="r.acciones.some((a) => a.transaccion === 'DESCARTAR_RESERVA')" variante="secundario" icono="block" @click="abrirDescartar(r)">Descartar</PcBoton>
          <span v-if="!r.curso_abierto" class="self-center text-xs text-suave">El curso está cerrado</span>
        </div>
      </li>
    </ul>
  </section>

  <PcTable :columnas="columnas" :filas="cursos" clave="id_curso" :cargando="cargando" icono-vacio="school"
    :texto-vacio="parametros.gestor ? 'Todavía no hay cursos' : 'No es responsable de ningún grupo'">
    <template #nombre="{ fila }"><RouterLink :to="`/catequesis/${fila.id_curso}`" class="font-medium text-acento hover:underline">{{ fila.nombre }}</RouterLink></template>
    <template #periodo="{ fila }">{{ dmy(fila.fecha_inicio) }} – {{ dmy(fila.fecha_fin) }}</template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
  </PcTable>

  <PcDialog v-model="dialogo" titulo="Nuevo curso">
    <form id="form-curso" class="space-y-4" @submit.prevent="guardar">
      <PcSelect v-model="form.tipo" etiqueta="Prepara para" :opciones="sacramentos" :buscable="false" requerido />
      <PcInput v-model="form.nombre" etiqueta="Nombre del curso" ayuda="Por ejemplo, Primera Comunión niños 2027" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="form.fecha_inicio" etiqueta="Inicio" :minimo="fecha(parametros.inicio_minimo)" :maximo="fecha(parametros.inicio_maximo)" requerido />
        <PcFecha v-model="form.fecha_fin" etiqueta="Cierre" :minimo="form.fecha_inicio || fecha(parametros.inicio_minimo)" :maximo="maximoCierre" requerido />
      </div>
      <PcInput v-model="form.porcentaje_minimo" etiqueta="Asistencia mínima (%)" tipo="number" ayuda="Con este porcentaje el responsable puede marcar que cumplió" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-curso" :cargando="guardando">Crear</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoConfirmar" titulo="Confirmar la reserva" :descripcion="reserva ? `${reserva.curso} · ${reserva.grupo}` : null" ancho="amplio" formulario>
    <form v-if="reserva" id="form-confirmar" class="space-y-4" @submit.prevent="confirmar">
      <p class="text-sm text-suave">Busque a cada persona en feligreses; si no está, regístrela con el botón del buscador. Quien no se elija no se inscribe.</p>
      <div v-for="(p, k) in formConfirmar.personas" :key="k" class="space-y-2 rounded-xl border border-borde p-3">
        <p class="text-sm font-medium">{{ p.nombre }}<span class="font-normal text-suave">{{ [p.quien, p.ci ? `CI ${p.ci}` : null].filter(Boolean).map((x) => ` · ${x}`).join('') }}</span></p>
        <PcPersonaPicker v-model="p.id_persona" :etiqueta="`Feligrés: ${p.nombre}`" />
      </div>
      <PcTextarea v-model="formConfirmar.nota" etiqueta="Nota (opcional)" :largo="500" :filas="2" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarConfirmar" />
      <PcBoton variante="secundario" @click="dialogoConfirmar = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-confirmar" :cargando="guardando">Confirmar e inscribir</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoDescartar" titulo="Descartar la reserva" :descripcion="reserva ? `${reserva.nombre} · ${reserva.curso}` : null" formulario>
    <form id="form-descartar" class="space-y-4" @submit.prevent="descartar">
      <p class="text-sm text-suave">Los lugares apartados quedan libres para otros.</p>
      <PcTextarea v-model="motivo" etiqueta="Motivo" :largo="500" :filas="2" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoDescartar = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-descartar" :cargando="guardando">Descartar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoRequisitos" titulo="Sacramentos que piden catequesis">
    <p class="mb-3 text-sm text-suave">Al programar uno de estos sacramentos, el sistema avisa si la persona no tiene la catequesis aprobada. No lo impide.
      La descripción del curso, los requisitos y qué se muestra en la página se configuran en Sacramentos › Requisitos y preparación.</p>
    <ul class="divide-y divide-borde">
      <li v-for="r in requisitos" :key="r.id">
        <label class="flex min-h-12 items-center gap-3 font-medium">
          <input type="checkbox" class="size-5 accent-acento" :checked="r.exige" :disabled="!r.puede_editar" @change="(e) => cambiarRequisito(r, e.target.checked)" />{{ r.nombre }}
        </label>
      </li>
    </ul>
    <template #pie><PcBoton variante="secundario" @click="dialogoRequisitos = false">Cerrar</PcBoton></template>
  </PcDialog>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'nombre', titulo: 'Curso' },
  { campo: 'tipo_nombre', titulo: 'Prepara para' },
  { campo: 'periodo', titulo: 'Periodo' },
  { campo: 'grupos', titulo: 'Grupos' },
  { campo: 'inscritos', titulo: 'Inscritos' },
  { campo: 'estado', titulo: 'Estado' },
];

const router = useRouter();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const cursos = ref([]);
const parametros = ref({});
const requisitos = ref([]);
const dialogo = ref(false);
const dialogoRequisitos = ref(false);
const vacio = () => ({ tipo: null, nombre: '', fecha_inicio: '', fecha_fin: '', porcentaje_minimo: String(parametros.value.porcentaje ?? '') });
const form = reactive(vacio());

const fecha = (v) => (v ? String(v).slice(0, 10) : '');
const dmy = (v) => fecha(v).split('-').reverse().join('/');
const sacramentos = computed(() => requisitos.value.map((r) => ({ id: r.id, nombre: r.nombre })));
const puedeCrear = computed(() => (parametros.value.acciones ?? []).some((a) => a.transaccion === 'CREAR_CURSO'));
const maximoCierre = computed(() => {
  if (!form.fecha_inicio) return '';
  const d = new Date(`${form.fecha_inicio}T12:00:00`);
  d.setFullYear(d.getFullYear() + 2);
  return d.toLocaleDateString('en-CA');
});

const cargar = () => ejecutar(async () => {
  const [p, c, r, rs] = await Promise.all([api.get('/catequesis/parametros'), api.get('/catequesis'), api.get('/catequesis/requisitos'), api.get('/catequesis/reservas')]);
  parametros.value = p;
  cursos.value = c.datos;
  requisitos.value = r.datos;
  reservas.value = rs.datos ?? [];
});

// Reservas de cupo hechas desde la página: se confirman eligiendo a cada persona en feligreses, o se descartan con motivo.
const route = useRoute();
const reservas = ref([]);
const verTodas = ref(false);
const seccionReservas = ref(null);
const porConfirmar = computed(() => reservas.value.filter((r) => r.estado === 'NUEVA').length);
const reservasVisibles = computed(() => (verTodas.value || !porConfirmar.value ? reservas.value : reservas.value.filter((r) => r.estado === 'NUEVA')));
const fechaHora = (v) => new Date(v).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' });
const reserva = ref(null);
const dialogoConfirmar = ref(false);
const dialogoDescartar = ref(false);
const formConfirmar = reactive({ personas: [], nota: '' });
const motivo = ref('');
const limpiarConfirmar = () => { formConfirmar.personas.forEach((p) => { p.id_persona = null; }); formConfirmar.nota = ''; };
const abrirConfirmar = (r) => {
  reserva.value = r;
  Object.assign(formConfirmar, { personas: r.personas.map((p) => ({ ...p, id_persona: null })), nota: '' });
  dialogoConfirmar.value = true;
};
const abrirDescartar = (r) => { reserva.value = r; motivo.value = ''; dialogoDescartar.value = true; };
const confirmar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/catequesis/reservas', { transaccion: 'CONFIRMAR_RESERVA', id_reserva: reserva.value.id, nota: formConfirmar.nota,
    personas: formConfirmar.personas.map((p) => ({ id_persona: p.id_persona })) });
  toasts.exito(mensaje);
  dialogoConfirmar.value = false;
  await cargar();
});
const descartar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/catequesis/reservas', { transaccion: 'DESCARTAR_RESERVA', id_reserva: reserva.value.id, nota: motivo.value });
  toasts.exito(mensaje);
  dialogoDescartar.value = false;
  await cargar();
});

const limpiar = () => Object.assign(form, vacio());
const abrir = () => { limpiar(); dialogo.value = true; };

const guardar = () => ejecutarGuardado(async () => {
  const { mensaje, id } = await api.post('/catequesis', { ...form, transaccion: 'CREAR_CURSO' });
  toasts.exito(mensaje);
  router.push(`/catequesis/${id}`);
});

const cambiarRequisito = (r, exige) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/catequesis/requisitos', { transaccion: 'EDITAR_REQUISITO', tipo: r.id, exige });
  r.exige = exige;
  toasts.exito(mensaje);
});

// El correo de una reserva nueva abre la página en sus reservas.
onMounted(async () => {
  await cargar();
  if (route.query.ver === 'reservas') { await nextTick(); seccionReservas.value?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
});
</script>
