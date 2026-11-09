<template>
  <PcPageHeader titulo="Usuarios" :descripcion="sesion.esMovimiento ? 'Quienes organizan los viajes de este movimiento' : 'Personal con acceso a esta parroquia'">
    <PcBoton v-if="puedeAgregar" icono="person_add" @click="abrir">Agregar</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="usuarios" clave="id_perfil_usuario" :cargando="cargando" icono-vacio="group">
    <template #nombre="{ fila }">{{ fila.nombres }} {{ fila.apellidos }}</template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => ejecutarAccion(fila, a)" /></template>
  </PcTable>

  <PcDialog v-model="dialogo" titulo="Agregar usuario">
    <form id="form-usuario" class="space-y-4" @submit.prevent="guardar">
      <PcInput v-model="form.correo" etiqueta="Correo electrónico" tipo="email" requerido />
      <PcInput v-model="form.nombres" etiqueta="Nombres" requerido />
      <PcInput v-model="form.apellidos" etiqueta="Apellidos" requerido />
      <PcInput v-model="form.telefono" etiqueta="Celular" tipo="tel" />
      <PcSelect v-model="form.perfil" etiqueta="Perfil" :opciones="perfiles" ayuda="Elija un perfil" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-usuario" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
  <PcClaveTemporal v-model="claveTemporal" />
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const sesion = useSesion();
const columnas = [
  { campo: 'nombre', titulo: 'Nombre' },
  { campo: 'correo', titulo: 'Correo' },
  { campo: 'perfil_descripcion', titulo: 'Perfil' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const claveTemporal = ref(null);
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const usuarios = ref([]);
const perfiles = ref([]);
const accionesAlta = ref([]);
const dialogo = ref(false);
const VACIO = { correo: '', nombres: '', apellidos: '', telefono: '', perfil: null };
const form = reactive({ ...VACIO });

const puedeAgregar = computed(() => accionesAlta.value.some((a) => a.transaccion === 'ASIGNAR_USUARIO'));

const cargar = () => ejecutar(async () => {
  const datos = await api.get('/parroquia/usuarios');
  usuarios.value = datos.usuarios;
  perfiles.value = datos.perfiles;
  accionesAlta.value = datos.acciones;
});

const limpiar = () => Object.assign(form, VACIO);

const abrir = () => {
  limpiar();
  dialogo.value = true;
};

const guardar = () => ejecutarGuardado(async () => {
  const { mensaje, clave_temporal: clave } = await api.post('/parroquia/usuarios', { ...form, transaccion: 'ASIGNAR_USUARIO' });
  toasts.exito(mensaje);
  claveTemporal.value = clave ?? null;
  dialogo.value = false;
  await cargar();
});

const ejecutarAccion = (fila, accion) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/parroquia/usuarios', { id_perfil_usuario: fila.id_perfil_usuario, transaccion: accion.transaccion });
  toasts.exito(mensaje);
  await cargar();
});

onMounted(cargar);
</script>
