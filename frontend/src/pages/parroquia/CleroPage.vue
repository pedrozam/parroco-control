<template>
  <PcPageHeader titulo="Clero" descripcion="Obispos, sacerdotes, diáconos y ministros autorizados">
    <PcBoton icono="person_add" @click="abrir(null)">Agregar</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="clero" :cargando="cargando" icono-vacio="person" texto-vacio="Todavía no hay registros">
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" /></template>
  </PcTable>

  <PcDialog v-model="dialogo" :titulo="form.id ? 'Editar' : 'Agregar'">
    <form id="form-clero" class="space-y-4" @submit.prevent="guardar">
      <PcSelectClasificador v-model="form.tipo" grupo="TIPO_CLERO" etiqueta="Tipo" requerido />
      <PcInput v-model="form.nombres" etiqueta="Nombres" requerido />
      <PcInput v-model="form.apellidos" etiqueta="Apellidos" requerido />
      <PcInput v-model="form.celular" etiqueta="Celular" tipo="tel" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-clero" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'nombre', titulo: 'Nombre' },
  { campo: 'tipo_nombre', titulo: 'Tipo' },
  { campo: 'celular', titulo: 'Celular' },
  { campo: 'estado', titulo: 'Estado' },
];

const VACIO = { id: null, tipo: null, nombres: '', apellidos: '', celular: '' };

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const clero = ref([]);
const dialogo = ref(false);
const form = reactive({ ...VACIO });

const cargar = () => ejecutar(async () => {
  clero.value = (await api.get('/parroquia/clero')).datos;
});

const limpiar = () => Object.assign(form, VACIO, { id: form.id });

const abrir = (fila) => {
  Object.assign(form, VACIO, fila ? { id: fila.id, tipo: fila.tipo, nombres: fila.nombres, apellidos: fila.apellidos, celular: fila.celular ?? '' } : {});
  dialogo.value = true;
};

const enviar = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/parroquia/clero', datos);
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

const guardar = () => enviar({ ...form, transaccion: form.id ? 'EDITAR_CLERO' : 'CREAR_CLERO' });

const accion = (fila, a) => {
  if (a.transaccion === 'EDITAR_CLERO') abrir(fila);
  else enviar({ id: fila.id, transaccion: a.transaccion });
};

onMounted(cargar);
</script>
