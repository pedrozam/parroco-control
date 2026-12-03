<template>
  <PcPageHeader titulo="Usuarios" :descripcion="sesion.esMovimiento ? 'Quienes organizan los viajes de este movimiento' : 'Personal con acceso a esta parroquia'">
    <PcBoton v-if="puedePerfiles" variante="secundario" icono="badge" @click="router.push('/parroquia/perfiles')">Perfiles</PcBoton>
    <PcBoton v-if="puedeAgregar" icono="person_add" @click="abrirNuevo">Agregar</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="usuarios" clave="id_usuario" :cargando="cargando" icono-vacio="group">
    <template #nombre="{ fila }">
      <span class="font-medium">{{ fila.nombres }} {{ fila.apellidos }}</span>
      <span class="block text-xs text-suave">{{ fila.correo }}</span>
    </template>
    <template #perfiles="{ fila }">
      <div class="flex flex-wrap gap-1">
        <span v-for="p in fila.perfiles" :key="p.id" class="rounded-full bg-acento/10 px-2 py-0.5 text-xs font-medium text-acento">{{ p.nombre }}</span>
      </div>
    </template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => ejecutarAccion(fila, a)" /></template>
  </PcTable>

  <PcDialog v-model="dialogo" :titulo="editando ? 'Editar usuario' : 'Agregar usuario'">
    <form id="form-usuario" class="space-y-4" @submit.prevent="guardar()">
      <PcInput v-model="form.correo" etiqueta="Correo electrónico" tipo="email" :deshabilitado="!!editando" requerido />
      <PcInput v-model="form.nombres" etiqueta="Nombres" :deshabilitado="!datosEditables" requerido />
      <PcInput v-model="form.apellidos" etiqueta="Apellidos" :deshabilitado="!datosEditables" requerido />
      <PcInput v-model="form.telefono" etiqueta="Celular" tipo="tel" :deshabilitado="!datosEditables" />
      <p v-if="!datosEditables" class="text-xs text-suave">Esta persona también tiene acceso a otro lugar: su nombre y celular los cambia ella desde Mi cuenta.</p>
      <PcSelect v-model="form.perfiles" etiqueta="Perfiles" :opciones="perfiles" multiple ayuda="Elija uno o varios perfiles" requerido />
      <p v-if="otrosPerfiles.length" class="text-xs text-suave">También tiene: {{ otrosPerfiles.join(', ') }} (se dan desde su propio módulo).</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-usuario" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <!-- Pasar el límite del plan: sólo el párroco, después de ver la mensualidad nueva. -->
  <PcDialog v-model="dialogoLimite" titulo="Ampliar el plan">
    <p class="text-sm">{{ limite }}</p>
    <p class="mt-3 text-sm text-suave">El cambio queda en Configuración › Suscripción, donde puede volver a bajarlo si retira a alguien.</p>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoLimite = false">Cancelar</PcBoton>
      <PcBoton icono="trending_up" :cargando="guardando" @click="ampliar">Ampliar y guardar</PcBoton>
    </template>
  </PcDialog>
  <PcClaveTemporal v-model="claveTemporal" />
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const sesion = useSesion();
const router = useRouter();
const columnas = [
  { campo: 'nombre', titulo: 'Nombre' },
  { campo: 'perfiles', titulo: 'Perfiles' },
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
const editando = ref(null); // fila del usuario que se edita
const dialogoLimite = ref(false);
const limite = ref('');
const pendiente = ref(null); // datos a reenviar con «ampliar»
const VACIO = { correo: '', nombres: '', apellidos: '', telefono: '', perfiles: [] };
const form = reactive({ ...VACIO, perfiles: [] });

const puedeAgregar = computed(() => accionesAlta.value.some((a) => a.transaccion === 'ASIGNAR_USUARIO'));
const puedePerfiles = computed(() => sesion.menu.some((m) => m.ruta === '/parroquia/perfiles'));
const datosEditables = computed(() => !editando.value || editando.value.datos_editables);
// Perfiles que no se dan desde aquí (transcriptor, equipo de un viaje, participante).
const otrosPerfiles = computed(() => (editando.value?.perfiles ?? []).filter((p) => !p.asignable).map((p) => p.nombre));

const cargar = () => ejecutar(async () => {
  const datos = await api.get('/parroquia/usuarios');
  usuarios.value = datos.usuarios;
  perfiles.value = datos.perfiles;
  accionesAlta.value = datos.acciones;
});

const limpiar = () => {
  if (editando.value) {
    form.perfiles = [];
    if (datosEditables.value) Object.assign(form, { nombres: '', apellidos: '', telefono: '' });
  } else Object.assign(form, VACIO, { perfiles: [] });
};

const abrirNuevo = () => {
  editando.value = null;
  limpiar();
  dialogo.value = true;
};

const abrirEdicion = (fila) => {
  editando.value = fila;
  Object.assign(form, {
    correo: fila.correo, nombres: fila.nombres, apellidos: fila.apellidos, telefono: fila.telefono ?? '',
    perfiles: fila.perfiles.filter((p) => p.asignable).map((p) => p.id),
  });
  dialogo.value = true;
};

// Envía y, si el plan no alcanza y quien guarda es el párroco, pide confirmar la mensualidad nueva.
const enviar = async (datos) => {
  try {
    const r = await api.post('/parroquia/usuarios', datos);
    pendiente.value = null;
    dialogoLimite.value = false;
    return r;
  } catch (e) {
    if (e.estado !== 409) throw e;
    pendiente.value = datos;
    limite.value = e.message;
    dialogoLimite.value = true;
    return null;
  }
};

const terminar = async (r) => {
  if (!r) return;
  toasts.exito(r.mensaje);
  claveTemporal.value = r.clave_temporal ?? null;
  dialogo.value = false;
  await cargar();
};

const guardar = () => ejecutarGuardado(async () => {
  const datos = editando.value
    ? { transaccion: 'EDITAR_USUARIO', id_usuario: editando.value.id_usuario, perfiles: form.perfiles,
        ...(datosEditables.value ? { nombres: form.nombres, apellidos: form.apellidos, telefono: form.telefono } : {}) }
    : { ...form, transaccion: 'ASIGNAR_USUARIO' };
  await terminar(await enviar(datos));
});

const ampliar = () => ejecutarGuardado(async () => {
  await terminar(await enviar({ ...pendiente.value, ampliar: true }));
});

const ejecutarAccion = (fila, accion) => {
  if (accion.transaccion === 'EDITAR_USUARIO') return abrirEdicion(fila);
  return ejecutarGuardado(async () => {
    const r = await enviar({ id_usuario: fila.id_usuario, transaccion: accion.transaccion });
    if (!r) return;
    toasts.exito(r.mensaje);
    await cargar();
  });
};

onMounted(cargar);
</script>
