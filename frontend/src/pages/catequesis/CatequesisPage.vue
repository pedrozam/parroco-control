<template>
  <PcPageHeader titulo="Catequesis" :descripcion="parametros.gestor ? 'Cursos, grupos y asistencia' : 'Los cursos en los que usted es responsable'">
    <PcBoton v-if="parametros.puede_requisitos" variante="secundario" icono="rule" @click="dialogoRequisitos = true">Requisitos</PcBoton>
    <PcBoton v-if="puedeCrear" icono="add" @click="abrir">Nuevo curso</PcBoton>
  </PcPageHeader>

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

  <PcDialog v-model="dialogoRequisitos" titulo="Sacramentos que exigen catequesis">
    <p class="mb-3 text-sm text-suave">Al programar uno de estos sacramentos, el sistema avisa si la persona no tiene la catequesis aprobada. No lo impide.</p>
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
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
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
  const [p, c, r] = await Promise.all([api.get('/catequesis/parametros'), api.get('/catequesis'), api.get('/catequesis/requisitos')]);
  parametros.value = p;
  cursos.value = c.datos;
  requisitos.value = r.datos;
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

onMounted(cargar);
</script>
