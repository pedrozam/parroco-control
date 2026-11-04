<template>
  <PcPageHeader titulo="Parroquias" descripcion="Parroquias registradas en el sistema">
    <PcBoton v-if="puedeCrear" icono="add" @click="abrir">Nueva parroquia</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="parroquias" clave="id_parroquia" :cargando="cargando" icono-vacio="church">
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones.filter((a) => a.transaccion !== 'EDITAR_PARROQUIA')" @accion="(a) => accion(fila, a)" /></template>
  </PcTable>

  <PcDialog v-model="dialogo" titulo="Nueva parroquia">
    <form id="form-parroquia" class="space-y-4" @submit.prevent="guardar">
      <PcSelect v-model="form.id_sede" etiqueta="Buscar en el directorio" :buscar="buscarSede" ayuda="Escriba el nombre o la zona" @elegir="autocompletar" />
      <PcInput v-model="form.nombre" etiqueta="Nombre de la parroquia" requerido />
      <PcSelectCircunscripcion v-model="form.id_circunscripcion" requerido />
      <PcSelectTerritorio v-model="form.id_territorio" :circunscripcion="form.id_circunscripcion" requerido />
      <PcInput v-model="form.direccion" etiqueta="Dirección" />
      <PcInput v-model="form.telefono_parroquia" etiqueta="Teléfono de la parroquia" tipo="tel" />
      <PcInput v-model="form.correo_parroquia" etiqueta="Correo de la parroquia" tipo="email" />
      <p class="pt-2 text-sm font-semibold">Párroco titular de la suscripción</p>
      <PcInput v-model="form.correo" etiqueta="Correo del párroco" tipo="email" requerido />
      <PcInput v-model="form.nombres" etiqueta="Nombres" requerido />
      <PcInput v-model="form.apellidos" etiqueta="Apellidos" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-parroquia" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
  <PcClaveTemporal v-model="claveTemporal" />
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';
import { telefonoValido } from '@/utils/validaciones';

const columnas = [
  { campo: 'nombre', titulo: 'Parroquia' },
  { campo: 'circunscripcion', titulo: 'Diócesis' },
  { campo: 'territorio', titulo: 'Municipio' },
  { campo: 'titular', titulo: 'Párroco' },
  { campo: 'estado', titulo: 'Estado' },
];

const VACIO = { id_sede: null, nombre: '', id_circunscripcion: null, id_territorio: null, direccion: '', telefono_parroquia: '', correo_parroquia: '', correo: '', nombres: '', apellidos: '' };

const toasts = useToasts();
const claveTemporal = ref(null);
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const parroquias = ref([]);
const accionesAlta = ref([]);
const dialogo = ref(false);
const form = reactive({ ...VACIO });

const puedeCrear = computed(() => accionesAlta.value.some((a) => a.transaccion === 'CREAR_PARROQUIA'));

const cargar = () => ejecutar(async () => {
  const datos = await api.get('/empresa/parroquias');
  parroquias.value = datos.parroquias;
  accionesAlta.value = datos.acciones;
});

const buscarSede = async (texto) => (await api.get(`/empresa/sedes?buscar=${encodeURIComponent(texto)}`)).datos;

const autocompletar = (sede) => {
  Object.assign(form, { nombre: sede.nombre, id_circunscripcion: sede.id_circunscripcion, direccion: sede.direccion ?? '', telefono_parroquia: telefonoValido(sede.telefono) });
};

const limpiar = () => Object.assign(form, VACIO);

const abrir = () => {
  limpiar();
  dialogo.value = true;
};

const guardar = () => ejecutarGuardado(async () => {
  const { mensaje, clave_temporal: clave } = await api.post('/empresa/parroquias', { ...form, transaccion: 'CREAR_PARROQUIA' });
  toasts.exito(mensaje);
  claveTemporal.value = clave ?? null;
  dialogo.value = false;
  await cargar();
});

const accion = (fila, a) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/empresa/parroquias', { id_parroquia: fila.id_parroquia, transaccion: a.transaccion });
  toasts.exito(mensaje);
  await cargar();
});

onMounted(cargar);
</script>
