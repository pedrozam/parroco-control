<template>
  <PcPageHeader titulo="Categorías y centros de costo" :descripcion="esEmpresa ? 'Las categorías de ingresos y gastos de la empresa, con sus subcategorías' : 'Las categorías base son de todo el sistema; la parroquia agrega las suyas y sus subcategorías'">
    <PcBoton icono="add" @click="vista === 'categorias' ? abrirCategoria(null) : abrirCentro(null)">{{ vista === 'categorias' ? 'Nueva categoría' : 'Nuevo centro' }}</PcBoton>
  </PcPageHeader>

  <div class="mb-4 inline-flex rounded-xl border border-borde bg-superficie p-1">
    <button v-for="v in VISTAS" :key="v.id" type="button" class="min-h-10 rounded-lg px-4 text-sm font-semibold" :class="vista === v.id ? 'bg-acento text-sobre-acento' : 'text-suave hover:bg-hover'" @click="vista = v.id">{{ v.nombre }}</button>
  </div>

  <PcTable v-if="vista === 'categorias'" :columnas="columnasCategoria" :filas="categorias" :cargando="cargando" icono-vacio="category" texto-vacio="No hay categorías">
    <template #tipo="{ fila }">{{ fila.tipo === 'INGRESO' ? 'Ingreso' : 'Gasto' }}</template>
    <template #origen="{ fila }">{{ fila.propia ? (esEmpresa ? 'Propia' : 'De la parroquia') : 'Base' }}</template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accionCategoria(fila, a)" :eliminar="{ clave: 'CATEGORIAS_CONTABLES', id: fila.id, nombre: fila.nombre }" @eliminado="consultar" /></template>
  </PcTable>

  <PcTable v-else :columnas="columnasCentro" :filas="centros" :cargando="cargando" icono-vacio="hub" texto-vacio="Todavía no hay centros de costo">
    <template #templo="{ fila }">{{ fila.templo ?? '—' }}</template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accionCentro(fila, a)" :eliminar="{ clave: 'CENTROS_COSTO', id: fila.id, nombre: fila.nombre }" @eliminado="consultar" /></template>
  </PcTable>

  <PcDialog v-model="dialogoCategoria" :titulo="formCategoria.id ? 'Editar categoría' : 'Nueva categoría'">
    <form id="form-categoria" class="space-y-4" @submit.prevent="guardarCategoria">
      <template v-if="!formCategoria.id">
        <PcSelect v-model="formCategoria.id_padre" etiqueta="Subcategoría de (opcional)" :opciones="principales" ayuda="Déjelo vacío para una categoría principal" />
        <PcSelect v-if="!formCategoria.id_padre" v-model="formCategoria.tipo" etiqueta="Tipo" :opciones="TIPOS" :buscable="false" requerido />
      </template>
      <PcInput v-model="formCategoria.nombre" etiqueta="Nombre" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formCategoria, { nombre: '', id_padre: null, tipo: null })" />
      <PcBoton variante="secundario" @click="dialogoCategoria = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-categoria" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoCentro" :titulo="formCentro.id ? 'Editar centro de costo' : 'Nuevo centro de costo'">
    <form id="form-centro" class="space-y-4" @submit.prevent="guardarCentro">
      <PcSelectClasificador v-model="formCentro.tipo" grupo="TIPO_CENTRO_COSTO" etiqueta="Tipo" requerido />
      <PcInput v-model="formCentro.nombre" etiqueta="Nombre" ayuda="Por ejemplo, Kermesse de agosto" requerido />
      <PcSelect v-model="formCentro.id_templo" etiqueta="Templo o capilla (opcional)" :opciones="templos" :buscable="false" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formCentro, { tipo: null, nombre: '', id_templo: null })" />
      <PcBoton variante="secundario" @click="dialogoCentro = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-centro" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';
import { useSesion } from '@/stores/sesion';

// El lugar interno de la empresa usa esta misma contabilidad, sin lo propio de una parroquia.
const esEmpresa = computed(() => useSesion().parroquia?.tipo === 'EMPRESA');

const VISTAS = [{ id: 'categorias', nombre: 'Categorías' }, { id: 'centros', nombre: 'Centros de costo' }];
const TIPOS = [{ id: 'INGRESO', nombre: 'Ingreso' }, { id: 'GASTO', nombre: 'Gasto' }];
const columnasCategoria = [{ campo: 'nombre', titulo: 'Categoría' }, { campo: 'tipo', titulo: 'Tipo' }, { campo: 'origen', titulo: 'Origen' }, { campo: 'estado', titulo: 'Estado' }];
const columnasCentro = [{ campo: 'nombre', titulo: 'Centro' }, { campo: 'tipo_nombre', titulo: 'Tipo' }, { campo: 'templo', titulo: 'Templo' }, { campo: 'estado', titulo: 'Estado' }];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const vista = ref('categorias');
const categorias = ref([]);
const centros = ref([]);
const templos = ref([]);
const dialogoCategoria = ref(false);
const dialogoCentro = ref(false);
const formCategoria = reactive({ id: null, id_padre: null, tipo: null, nombre: '' });
const formCentro = reactive({ id: null, tipo: null, nombre: '', id_templo: null });

const principales = computed(() => categorias.value.filter((c) => !c.id_padre && c.estado === 'ACTIVA').map((c) => ({ id: c.id, nombre: c.nombre, descripcion: c.tipo === 'INGRESO' ? 'Ingreso' : 'Gasto' })));

const consultar = async () => {
  const [a, b] = await Promise.all([api.get('/contabilidad/categorias'), api.get('/contabilidad/centros')]);
  categorias.value = a.datos;
  centros.value = b.datos;
};

const enviar = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/contabilidad/catalogos', datos);
  toasts.exito(mensaje);
  dialogoCategoria.value = dialogoCentro.value = false;
  await consultar();
});

const abrirCategoria = (f) => {
  Object.assign(formCategoria, { id: f?.id ?? null, id_padre: null, tipo: null, nombre: f ? f.nombre.split(' › ').pop() : '' });
  dialogoCategoria.value = true;
};
const guardarCategoria = () => enviar({ ...formCategoria, transaccion: formCategoria.id ? 'EDITAR_CATEGORIA' : 'CREAR_CATEGORIA' });
const accionCategoria = (f, a) => (a.transaccion === 'EDITAR_CATEGORIA' ? abrirCategoria(f) : enviar({ id: f.id, transaccion: a.transaccion }));

const abrirCentro = (f) => {
  Object.assign(formCentro, { id: f?.id ?? null, tipo: f?.tipo ?? null, nombre: f?.nombre ?? '', id_templo: f?.id_templo ?? null });
  dialogoCentro.value = true;
};
const guardarCentro = () => enviar({ ...formCentro, transaccion: formCentro.id ? 'EDITAR_CENTRO' : 'CREAR_CENTRO' });
const accionCentro = (f, a) => (a.transaccion === 'EDITAR_CENTRO' ? abrirCentro(f) : enviar({ id: f.id, transaccion: a.transaccion }));

onMounted(() => ejecutar(async () => {
  templos.value = (await api.get('/misas/parametros')).templos ?? [];
  await consultar();
}));
</script>
