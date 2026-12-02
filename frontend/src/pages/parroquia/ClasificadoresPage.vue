<template>
  <PcPageHeader titulo="Clasificadores" :descripcion="`Listas que su ${sesion.esMovimiento ? 'movimiento' : 'parroquia'} puede ampliar con valores propios`" />

  <div class="mb-4 max-w-md">
    <PcSelect v-model="grupo" etiqueta="Clasificador" :opciones="grupos" ayuda="Elija una lista" />
  </div>

  <template v-if="grupo">
    <div class="mb-4 flex justify-end">
      <PcBoton icono="add" @click="abrir(null)">Agregar valor</PcBoton>
    </div>
    <PcTable :columnas="columnas" :filas="valores" :cargando="cargando" icono-vacio="category">
      <template #origen="{ fila }">{{ fila.propio ? 'Propio' : 'Del sistema' }}</template>
      <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado === 'ACTIVO' ? 'Activo' : 'Inactivo'" :tono="fila.estado_tono" /></template>
      <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" :eliminar="{ clave: 'CLASIFICADORES', id: fila.propio ? fila.id : null, nombre: fila.nombre }" @eliminado="cargar" /></template>
    </PcTable>
  </template>
  <PcEmptyState v-else icono="category" titulo="Elija una lista para ver sus valores" />

  <PcDialog v-model="dialogo" :titulo="form.id ? 'Editar valor' : 'Agregar valor'">
    <form id="form-clasificador" class="space-y-4" @submit.prevent="guardar">
      <PcInput v-model="form.nombre" etiqueta="Nombre" requerido />
      <PcInput v-model="form.descripcion" etiqueta="Descripción" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-clasificador" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { onMounted, reactive, ref, watch } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const sesion = useSesion();

const columnas = [
  { campo: 'nombre', titulo: 'Nombre' },
  { campo: 'origen', titulo: 'Origen' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const grupos = ref([]);
const grupo = ref(null);
const valores = ref([]);
const dialogo = ref(false);
const form = reactive({ id: null, nombre: '', descripcion: '' });

const cargar = () => ejecutar(async () => {
  valores.value = (await api.get(`/parametricas/clasificador/${grupo.value}/gestion`)).datos;
});

const abrir = (fila) => {
  Object.assign(form, { id: fila?.id ?? null, nombre: fila?.nombre ?? '', descripcion: fila?.descripcion ?? '' });
  dialogo.value = true;
};

const limpiar = () => Object.assign(form, { nombre: '', descripcion: '' });

const enviar = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/parametricas/clasificador', datos);
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

const guardar = () => enviar({
  ...form,
  grupo: grupo.value,
  transaccion: form.id ? 'EDITAR_CLASIFICADOR' : 'CREAR_CLASIFICADOR',
});

const accion = (fila, a) => {
  if (a.transaccion === 'EDITAR_CLASIFICADOR') abrir(fila);
  else enviar({ id: fila.id, transaccion: a.transaccion });
};

watch(grupo, (g) => {
  if (g) cargar();
});

onMounted(() => ejecutar(async () => {
  const { datos } = await api.get('/parametricas/grupos');
  grupos.value = datos.map((g) => ({ id: g.codigo, nombre: g.nombre }));
}));
</script>
