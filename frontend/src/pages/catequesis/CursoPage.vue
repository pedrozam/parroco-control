<template>
  <PcPageHeader :titulo="curso?.nombre ?? 'Curso'" :descripcion="curso ? `${dmy(curso.fecha_inicio)} – ${dmy(curso.fecha_fin)} · asistencia mínima ${curso.porcentaje_minimo} %` : null">
    <PcAccionesWorkflow v-if="accionesCurso.length" :acciones="accionesCurso" @accion="accionCurso" />
  </PcPageHeader>

  <PcSkeleton v-if="!curso" class="h-96" />
  <div v-else class="max-w-4xl space-y-8">
    <section class="space-y-3">
      <div class="flex items-center justify-between gap-3">
        <h2 class="text-lg font-semibold">Grupos ({{ curso.grupos.length }})</h2>
        <PcBoton v-if="abierto && curso.gestor" variante="secundario" icono="group_add" @click="abrirGrupo(null)">Agregar grupo</PcBoton>
      </div>
      <p v-if="!curso.grupos.length" class="text-sm text-suave">Cree al menos un grupo con su día y responsables para generar las sesiones.</p>
      <article v-for="g in curso.grupos" :key="g.id_grupo" class="space-y-3 rounded-2xl border border-borde bg-superficie p-4">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 class="font-semibold">{{ g.nombre }}</h3>
            <p class="text-sm text-suave">{{ [g.dia, g.hora?.slice(0, 5), g.lugar].filter(Boolean).join(' · ') || 'Sin horario fijo' }}</p>
            <p class="text-sm text-suave">Responsables: {{ g.responsables.map((r) => r.nombre).join(', ') || 'sin asignar' }}</p>
          </div>
          <div v-if="abierto && curso.gestor" class="flex gap-2">
            <PcBoton variante="secundario" icono="event" @click="abrirSesion(g)">Sesión</PcBoton>
            <PcBoton variante="secundario" icono="edit" @click="abrirGrupo(g)">Editar</PcBoton>
          </div>
        </div>
        <div class="flex flex-wrap gap-2">
          <button v-for="s in g.sesiones" :key="s.id_sesion" type="button" :disabled="!puedeLista(g, s)"
            class="inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 text-sm disabled:cursor-default disabled:opacity-50"
            :class="s.lista_tomada ? 'border-exito/40 bg-exito/10' : 'border-borde bg-elevada hover:bg-hover'"
            :title="s.tema ?? ''" @click="abrirLista(g, s)">
            <PcIcono :nombre="s.lista_tomada ? 'task_alt' : 'event'" :tamano="16" />{{ dm(s.fecha) }}
          </button>
        </div>
      </article>
    </section>

    <section class="space-y-3">
      <div class="flex items-center justify-between gap-3">
        <h2 class="text-lg font-semibold">Inscritos ({{ curso.inscritos.length }})</h2>
        <PcBoton v-if="abierto && curso.gestor && curso.grupos.length" icono="person_add" @click="abrirInscripcion">Inscribir</PcBoton>
      </div>
      <PcTable :columnas="columnasInscritos" :filas="curso.inscritos" clave="id_inscripcion" icono-vacio="group" texto-vacio="Todavía no hay inscritos">
        <template #grupo="{ fila }">{{ nombreGrupo(fila.id_grupo) }}</template>
        <template #asistencia="{ fila }">
          <span :class="fila.asistencia >= curso.porcentaje_minimo ? 'text-exito' : 'text-suave'">{{ fila.asistencia }} %</span>
        </template>
        <template #estado="{ fila }">
          <PcEstadoBadge :texto="fila.estado_descripcion + (fila.excepcion ? ' (por el párroco)' : '')" :tono="fila.estado_tono" />
        </template>
        <template #acciones="{ fila }"><PcAccionesWorkflow v-if="abierto" :acciones="fila.acciones" @accion="(a) => evaluar(fila, a)" /></template>
      </PcTable>
    </section>
  </div>

  <PcDialog v-model="dialogoCurso" titulo="Editar curso">
    <form id="form-curso" class="space-y-4" @submit.prevent="guardarCurso">
      <PcInput v-model="formCurso.nombre" etiqueta="Nombre del curso" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="formCurso.fecha_inicio" etiqueta="Inicio" :minimo="fecha(parametros.inicio_minimo)" :maximo="fecha(parametros.inicio_maximo)" requerido />
        <PcFecha v-model="formCurso.fecha_fin" etiqueta="Cierre" :minimo="formCurso.fecha_inicio" :maximo="masDosAnios(formCurso.fecha_inicio)" requerido />
      </div>
      <PcInput v-model="formCurso.porcentaje_minimo" etiqueta="Asistencia mínima (%)" tipo="number" requerido />
      <p class="text-sm text-suave">Las sesiones sin lista que queden fuera de las nuevas fechas se quitan y se agregan las que falten.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="abrirCurso" />
      <PcBoton variante="secundario" @click="dialogoCurso = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-curso" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoGrupo" :titulo="formGrupo.id_grupo ? 'Editar grupo' : 'Agregar grupo'">
    <form id="form-grupo" class="space-y-4" @submit.prevent="guardarGrupo">
      <PcInput v-model="formGrupo.nombre" etiqueta="Nombre" ayuda="Por ejemplo, Grupo 1" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelectClasificador v-model="formGrupo.dia_semana" grupo="DIA_SEMANA" etiqueta="Día" />
        <PcInput v-model="formGrupo.hora" etiqueta="Hora" tipo="time" />
      </div>
      <PcInput v-model="formGrupo.lugar" etiqueta="Lugar" />
      <PcSelect v-model="formGrupo.responsables" etiqueta="Responsables" :opciones="parametros.usuarios ?? []" multiple ayuda="Usuarios de la parroquia" />
      <p class="text-sm text-suave">Con un día elegido se crean las sesiones de cada semana hasta el cierre. Al cambiar el día se rehacen las que aún no tienen lista.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarGrupo" />
      <PcBoton variante="secundario" @click="dialogoGrupo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-grupo" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoSesion" :titulo="`Sesiones de ${grupoActual?.nombre ?? ''}`">
    <form id="form-sesion" class="space-y-4" @submit.prevent="guardarSesion">
      <PcFecha v-model="formSesion.fecha" etiqueta="Fecha" :minimo="fecha(curso?.fecha_inicio)" :maximo="fecha(curso?.fecha_fin)" requerido />
      <PcInput v-model="formSesion.tema" etiqueta="Tema" />
    </form>
    <ul v-if="sesionesSinLista.length" class="mt-4 max-h-56 divide-y divide-borde overflow-y-auto rounded-xl border border-borde">
      <li v-for="s in sesionesSinLista" :key="s.id_sesion" class="flex items-center justify-between gap-2 px-3 py-1.5 text-sm">
        {{ dmy(s.fecha) }}{{ s.tema ? ` · ${s.tema}` : '' }}
        <button type="button" class="grid size-10 place-items-center rounded-lg text-suave hover:bg-hover hover:text-peligro" aria-label="Quitar sesión" @click="quitarSesion(s)">
          <PcIcono nombre="delete" :tamano="18" />
        </button>
      </li>
    </ul>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formSesion, { fecha: '', tema: '' })" />
      <PcBoton variante="secundario" @click="dialogoSesion = false">Cerrar</PcBoton>
      <PcBoton tipo="submit" form="form-sesion" :cargando="guardando">Agregar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoLista" :titulo="`Lista del ${dmy(sesionActual?.fecha)}`">
    <div class="space-y-4">
      <PcInput v-model="tema" etiqueta="Tema" />
      <p v-if="!lista.length" class="text-sm text-suave">El grupo no tiene inscritos.</p>
      <ul v-else class="divide-y divide-borde">
        <li v-for="p in lista" :key="p.id_inscripcion">
          <label class="flex min-h-12 items-center gap-3"><input v-model="p.presente" type="checkbox" class="size-5 accent-acento" />{{ p.nombre }}</label>
        </li>
      </ul>
    </div>
    <template #pie>
      <PcBoton variante="secundario" class="sm:mr-auto" @click="lista.forEach((p) => (p.presente = true))">Todos presentes</PcBoton>
      <PcBoton variante="secundario" @click="dialogoLista = false">Cancelar</PcBoton>
      <PcBoton :cargando="guardando" @click="guardarLista">Guardar lista</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoInscripcion" titulo="Inscribir">
    <form id="form-inscripcion" class="space-y-4" @submit.prevent="inscribir">
      <PcPersonaPicker v-model="formInscripcion.id_persona" etiqueta="Persona" />
      <RouterLink to="/feligreses/nuevo" target="_blank" class="inline-block text-sm text-acento hover:underline">¿No está registrada? Registrar feligrés</RouterLink>
      <PcSelect v-model="formInscripcion.id_grupo" etiqueta="Grupo" :opciones="opcionesGrupos" :buscable="false" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formInscripcion, { id_persona: null, id_grupo: null })" />
      <PcBoton variante="secundario" @click="dialogoInscripcion = false">Cerrar</PcBoton>
      <PcBoton tipo="submit" form="form-inscripcion" :cargando="guardando">Inscribir</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnasInscritos = [
  { campo: 'nombre', titulo: 'Nombre' },
  { campo: 'grupo', titulo: 'Grupo' },
  { campo: 'asistencia', titulo: 'Asistencia' },
  { campo: 'estado', titulo: 'Estado' },
];

const route = useRoute();
const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const curso = ref(null);
const parametros = ref({});
const dialogoCurso = ref(false);
const dialogoGrupo = ref(false);
const dialogoSesion = ref(false);
const dialogoLista = ref(false);
const dialogoInscripcion = ref(false);
const formCurso = reactive({});
const GRUPO_VACIO = { id_grupo: null, nombre: '', dia_semana: null, hora: '', lugar: '', responsables: [] };
const formGrupo = reactive({ ...GRUPO_VACIO });
const formSesion = reactive({ fecha: '', tema: '' });
const formInscripcion = reactive({ id_persona: null, id_grupo: null });
const grupoActual = ref(null);
const sesionActual = ref(null);
const lista = ref([]);
const tema = ref('');

const fecha = (v) => (v ? String(v).slice(0, 10) : '');
const dmy = (v) => fecha(v).split('-').reverse().join('/');
const dm = (v) => dmy(v).slice(0, 5);
const hoy = computed(() => fecha(parametros.value.hoy));
const masDosAnios = (v) => {
  if (!v) return '';
  const d = new Date(`${v}T12:00:00`);
  d.setFullYear(d.getFullYear() + 2);
  return d.toLocaleDateString('en-CA');
};
const id = computed(() => Number(route.params.id));
const abierto = computed(() => curso.value?.estado === 'ABIERTO');
const accionesCurso = computed(() => (curso.value?.acciones ?? []).filter((a) => ['EDITAR_CURSO', 'CERRAR_CURSO', 'REABRIR_CURSO'].includes(a.transaccion)));
const opcionesGrupos = computed(() => (curso.value?.grupos ?? []).map((g) => ({ id: g.id_grupo, nombre: g.nombre, descripcion: g.dia })));
const nombreGrupo = (idGrupo) => curso.value.grupos.find((g) => g.id_grupo === idGrupo)?.nombre ?? '';
const sesionesSinLista = computed(() => (grupoActual.value?.sesiones ?? []).filter((s) => !s.lista_tomada));
// La lista se pasa el día de la sesión o después, nunca antes.
const puedeLista = (g, s) => abierto.value && (curso.value.gestor || g.mio) && fecha(s.fecha) <= hoy.value;

const cargar = async () => {
  curso.value = await api.get(`/catequesis/${id.value}`);
  if (grupoActual.value) grupoActual.value = curso.value.grupos.find((g) => g.id_grupo === grupoActual.value.id_grupo) ?? null;
};

const enviar = async (datos) => {
  const r = await api.post('/catequesis', { id_curso: id.value, ...datos });
  toasts.exito(r.mensaje);
  await cargar();
  return r;
};

const abrirCurso = () => {
  const c = curso.value;
  Object.assign(formCurso, { nombre: c.nombre, fecha_inicio: fecha(c.fecha_inicio), fecha_fin: fecha(c.fecha_fin), porcentaje_minimo: String(c.porcentaje_minimo) });
  dialogoCurso.value = true;
};

const accionCurso = (a) => {
  if (a.transaccion === 'EDITAR_CURSO') abrirCurso();
  else ejecutarGuardado(() => enviar({ transaccion: a.transaccion }));
};

const guardarCurso = () => ejecutarGuardado(async () => {
  await enviar({ ...formCurso, transaccion: 'EDITAR_CURSO' });
  dialogoCurso.value = false;
});

const limpiarGrupo = () => Object.assign(formGrupo, GRUPO_VACIO, { id_grupo: formGrupo.id_grupo });
const abrirGrupo = (g) => {
  Object.assign(formGrupo, GRUPO_VACIO, g ? {
    id_grupo: g.id_grupo, nombre: g.nombre, dia_semana: g.dia_semana, hora: g.hora?.slice(0, 5) ?? '', lugar: g.lugar ?? '', responsables: g.responsables.map((r) => r.id),
  } : { nombre: `Grupo ${(curso.value.grupos.length ?? 0) + 1}` });
  dialogoGrupo.value = true;
};

const guardarGrupo = () => ejecutarGuardado(async () => {
  await enviar({ ...formGrupo, transaccion: 'GESTIONAR_GRUPO' });
  dialogoGrupo.value = false;
});

const abrirSesion = (g) => {
  grupoActual.value = g;
  Object.assign(formSesion, { fecha: '', tema: '' });
  dialogoSesion.value = true;
};

const guardarSesion = () => ejecutarGuardado(async () => {
  await enviar({ transaccion: 'GESTIONAR_SESION', id_grupo: grupoActual.value.id_grupo, ...formSesion });
  Object.assign(formSesion, { fecha: '', tema: '' });
});

const quitarSesion = (s) => ejecutarGuardado(() => enviar({ transaccion: 'GESTIONAR_SESION', id_grupo: grupoActual.value.id_grupo, id_sesion: s.id_sesion, eliminar: true }));

const abrirLista = (g, s) => ejecutar(async () => {
  grupoActual.value = g;
  sesionActual.value = s;
  tema.value = s.tema ?? '';
  // Si aún no se pasó lista, todos empiezan presentes: suele ser más rápido marcar las ausencias.
  lista.value = (await api.get(`/catequesis/sesiones/${s.id_sesion}`)).datos.map((p) => ({ ...p, presente: s.lista_tomada ? Boolean(p.presente) : true }));
  dialogoLista.value = true;
});

const guardarLista = () => ejecutarGuardado(async () => {
  await enviar({ transaccion: 'TOMAR_ASISTENCIA', id_sesion: sesionActual.value.id_sesion, tema: tema.value,
    lista: lista.value.map((p) => ({ id_inscripcion: p.id_inscripcion, presente: p.presente })) });
  dialogoLista.value = false;
});

const abrirInscripcion = () => {
  Object.assign(formInscripcion, { id_persona: null, id_grupo: curso.value.grupos.length === 1 ? curso.value.grupos[0].id_grupo : formInscripcion.id_grupo });
  dialogoInscripcion.value = true;
};

const inscribir = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/catequesis/inscripciones', { transaccion: 'INSCRIBIR', id_curso: id.value, ...formInscripcion });
  toasts.exito(mensaje);
  formInscripcion.id_persona = null;
  await cargar();
});

const evaluar = (fila, a) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/catequesis/inscripciones', { transaccion: a.transaccion, id_inscripcion: fila.id_inscripcion });
  toasts.exito(mensaje);
  await cargar();
});

onMounted(() => ejecutar(async () => {
  parametros.value = await api.get('/catequesis/parametros');
  await cargar();
}));
</script>
