<template>
  <PcPageHeader titulo="Libros" descripcion="Libros sacramentales de la parroquia">
    <PcBoton icono="add" @click="abrir(null)">Nuevo libro</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="libros" :cargando="cargando" icono-vacio="menu_book" texto-vacio="Todavía no hay libros">
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" :eliminar="{ clave: 'LIBROS', id: fila.id, nombre: `Libro ${fila.numero}` }" @eliminado="cargar" /></template>
  </PcTable>

  <PcDialog v-model="dialogo" :titulo="form.id ? 'Editar libro' : 'Nuevo libro'">
    <form id="form-libro" class="space-y-4" @submit.prevent="guardar">
      <PcSelect v-model="form.tipo" etiqueta="Sacramento" :opciones="tipos" :buscable="false" :deshabilitar="Boolean(form.id)" ayuda="Elija el sacramento" requerido />
      <PcInput v-model="form.numero" etiqueta="Número de libro" requerido mayusculas />
      <PcInput v-model="form.descripcion" etiqueta="Descripción" ayuda="Por ejemplo, años que abarca" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-libro" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'tipo_nombre', titulo: 'Sacramento' },
  { campo: 'numero', titulo: 'Libro' },
  { campo: 'descripcion', titulo: 'Descripción' },
  { campo: 'partidas', titulo: 'Partidas' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const libros = ref([]);
const tipos = ref([]);
const dialogo = ref(false);
const form = reactive({ id: null, tipo: null, numero: '', descripcion: '' });

const cargar = () => ejecutar(async () => {
  libros.value = (await api.get('/sacramentos/libros')).datos;
});

const limpiar = () => Object.assign(form, { numero: '', descripcion: '', tipo: form.id ? form.tipo : null });

const abrir = (fila) => {
  Object.assign(form, { id: fila?.id ?? null, tipo: fila?.tipo ?? null, numero: fila?.numero ?? '', descripcion: fila?.descripcion ?? '' });
  dialogo.value = true;
};

const enviar = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/sacramentos/libros', datos);
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

const guardar = () => enviar({ ...form, transaccion: form.id ? 'EDITAR_LIBRO' : 'CREAR_LIBRO' });

const accion = (fila, a) => {
  if (a.transaccion === 'EDITAR_LIBRO') abrir(fila);
  else enviar({ id: fila.id, transaccion: a.transaccion });
};

onMounted(() => ejecutar(async () => {
  const { datos } = await api.get('/parametricas/clasificador/TIPO_SACRAMENTO');
  tipos.value = datos.filter((d) => d.atributos.registro_por_persona).map((d) => ({ id: d.id, nombre: d.nombre }));
  await cargar();
}));
</script>
