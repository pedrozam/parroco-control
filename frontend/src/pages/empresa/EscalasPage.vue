<template>
  <PcPageHeader titulo="Escalas de ofrendas" descripcion="Montos que publica cada jurisdicción para sus parroquias" />

  <div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
    <div class="min-w-0 flex-1"><PcSelectCircunscripcion v-model="jurisdiccion" etiqueta="Jurisdicción" /></div>
    <PcBoton v-if="jurisdiccion" icono="add" @click="abrir(null)">Nuevo concepto</PcBoton>
  </div>

  <PcTable v-if="jurisdiccion" :columnas="columnas" :filas="escala" clave="concepto" :cargando="cargando" icono-vacio="payments">
    <template #nombre="{ fila }">{{ fila.nombre }}<span v-if="fila.nota" class="block text-xs text-suave">{{ fila.nota }}</span></template>
    <template #monto="{ fila }">{{ fila.monto === null ? '—' : `Bs ${Number(fila.monto).toLocaleString('es-BO')}` }}</template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" /></template>
  </PcTable>
  <PcEmptyState v-else icono="payments" titulo="Elija una jurisdicción" />

  <PcDialog v-model="dialogo" :titulo="form.concepto ? form.nombre : 'Nuevo concepto'">
    <form id="form-escala" class="space-y-4" @submit.prevent="guardar">
      <PcInput v-if="!form.concepto" v-model="form.nombre" etiqueta="Concepto" requerido />
      <PcInput v-model="form.monto" etiqueta="Monto (Bs)" modo-entrada="decimal" patron="^[0-9]{1,7}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      <PcInput v-model="form.nota" etiqueta="Nota" />
      <PcInput v-model="form.vigencia" etiqueta="Vigencia" ayuda="Por ejemplo, Enero de 2022" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { monto: '', nota: '', vigencia: '', nombre: form.concepto ? form.nombre : '' })" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-escala" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { reactive, ref, watch } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'nombre', titulo: 'Concepto' },
  { campo: 'monto', titulo: 'Monto' },
  { campo: 'vigencia', titulo: 'Vigencia' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const jurisdiccion = ref(null);
const escala = ref([]);
const dialogo = ref(false);
const form = reactive({ concepto: null, nombre: '', monto: '', nota: '', vigencia: '' });

const cargar = () => ejecutar(async () => {
  escala.value = (await api.get(`/empresa/escalas?jurisdiccion=${jurisdiccion.value}`)).datos;
});

const abrir = (fila) => {
  Object.assign(form, { concepto: fila?.concepto ?? null, nombre: fila?.nombre ?? '', monto: fila?.monto ?? '', nota: fila?.nota ?? '', vigencia: fila?.vigencia ?? '' });
  dialogo.value = true;
};

const enviar = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/empresa/escalas', { ...datos, id_circunscripcion: jurisdiccion.value });
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

const guardar = () => enviar({ ...form, transaccion: 'EDITAR_ESCALA' });

const accion = (fila, a) => {
  if (a.transaccion === 'EDITAR_ESCALA') abrir(fila);
  else enviar({ concepto: fila.concepto, transaccion: a.transaccion });
};

watch(jurisdiccion, (v) => {
  if (v) cargar();
});
</script>
