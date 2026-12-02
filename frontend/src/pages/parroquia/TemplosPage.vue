<template>
  <PcPageHeader titulo="Templos y capillas" descripcion="Lugares donde se celebran las misas de la parroquia">
    <PcBoton icono="add" @click="abrir(null)">Agregar</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="templos" :cargando="cargando" icono-vacio="location_city" texto-vacio="Todavía no hay templos registrados">
    <template #nombre="{ fila }">
      <span class="font-medium">{{ fila.nombre }}</span>
      <span v-if="fila.principal" class="ml-2 rounded-full bg-acento/15 px-2 py-0.5 text-xs font-medium text-acento">Principal</span>
    </template>
    <template #direccion="{ fila }">
      {{ fila.direccion ?? '—' }}
      <a v-if="fila.mapa_url" :href="fila.mapa_url" target="_blank" rel="noopener" class="ml-1 text-acento hover:underline">Mapa</a>
    </template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" :eliminar="{ clave: 'TEMPLOS', id: fila.id, nombre: fila.nombre }" @eliminado="cargar" /></template>
  </PcTable>

  <PcDialog v-model="dialogo" :titulo="form.id_templo ? 'Editar' : 'Agregar'">
    <form id="form-templo" class="space-y-4" @submit.prevent="guardar">
      <PcSelectClasificador v-model="form.tipo" grupo="TIPO_TEMPLO" etiqueta="Tipo" requerido />
      <PcInput v-model="form.nombre" etiqueta="Nombre" requerido />
      <PcInput v-model="form.direccion" etiqueta="Dirección" />
      <PcInput v-model="form.mapa_url" etiqueta="Enlace de Maps" />
      <label class="flex min-h-11 items-center gap-3 font-medium"><input v-model="form.principal" type="checkbox" class="size-5 accent-acento" />Templo principal de la parroquia</label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-templo" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'nombre', titulo: 'Nombre' },
  { campo: 'tipo_nombre', titulo: 'Tipo' },
  { campo: 'direccion', titulo: 'Dirección' },
  { campo: 'estado', titulo: 'Estado' },
];
const VACIO = { id_templo: null, tipo: null, nombre: '', direccion: '', mapa_url: '', principal: false };

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const templos = ref([]);
const dialogo = ref(false);
const form = reactive({ ...VACIO });

const cargar = () => ejecutar(async () => {
  templos.value = (await api.get('/misas/templos')).datos;
});

const limpiar = () => Object.assign(form, VACIO, { id_templo: form.id_templo });

const abrir = (fila) => {
  Object.assign(form, VACIO, fila ? { id_templo: fila.id, tipo: fila.tipo, nombre: fila.nombre, direccion: fila.direccion ?? '', mapa_url: fila.mapa_url ?? '', principal: fila.principal } : {});
  dialogo.value = true;
};

const enviar = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/misas/templos', datos);
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

const guardar = () => enviar({ ...form, transaccion: form.id_templo ? 'EDITAR_TEMPLO' : 'CREAR_TEMPLO' });

const accion = (fila, a) => {
  if (a.transaccion === 'EDITAR_TEMPLO') abrir(fila);
  else enviar({ id_templo: fila.id, transaccion: a.transaccion });
};

// Desde el enlace «Agregar un templo» de otro módulo se abre directo el formulario.
const route = useRoute();
onMounted(async () => {
  await cargar();
  if (route.query.nuevo) abrir(null);
});
</script>
