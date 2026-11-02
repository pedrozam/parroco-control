<template>
  <PcPageHeader titulo="Parámetros" descripcion="Ajustes que el párroco define para esta parroquia" />

  <PcTable :columnas="columnas" :filas="parametros" clave="clave" :cargando="cargando" icono-vacio="tune">
    <template #valor="{ fila }">{{ textoValor(fila) }}</template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="abrir(fila)" /></template>
  </PcTable>

  <h2 class="mt-8 mb-3 text-lg font-semibold">Certificados</h2>
  <PcTable :columnas="columnasTipos" :filas="tipos" :cargando="cargando" icono-vacio="verified">
    <template #arancel="{ fila }">{{ fila.tiene_arancel ? `Bs ${Number(fila.monto).toLocaleString('es-BO')}` : 'Sin arancel' }}</template>
    <template #portal="{ fila }">{{ fila.permite_portal ? 'Sí' : 'No' }}</template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="abrirTipo(fila)" /></template>
  </PcTable>

  <PcDialog v-model="dialogo" :titulo="editando?.descripcion ?? ''">
    <form id="form-parametro" @submit.prevent="guardar">
      <PcSelect v-if="editando?.tipo === 'BOOLEANO'" v-model="valor" etiqueta="Valor" :opciones="SI_NO" :buscable="false" :limpiable="false" requerido />
      <PcInput v-else v-model="valor" etiqueta="Valor" modo-entrada="numeric" patron="^[1-9][0-9]?$" mensaje-patron="Un número entre 1 y 99" requerido />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-parametro" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoTipo" :titulo="tipoEditado.nombre ?? ''">
    <form id="form-tipo" class="space-y-4" @submit.prevent="guardarTipo">
      <label class="flex min-h-11 items-center gap-3"><input v-model="tipoEditado.tiene_arancel" type="checkbox" class="size-5 accent-acento" />Cobrar arancel</label>
      <PcInput v-if="tipoEditado.tiene_arancel" v-model="tipoEditado.monto" etiqueta="Monto (Bs)" modo-entrada="decimal" patron="^[0-9]{1,7}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      <label class="flex min-h-11 items-center gap-3"><input v-model="tipoEditado.permite_portal" type="checkbox" class="size-5 accent-acento" />Se puede solicitar por el portal</label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(tipoEditado, { tiene_arancel: false, monto: '', permite_portal: false })" />
      <PcBoton variante="secundario" @click="dialogoTipo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-tipo" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const SI_NO = [{ id: 'true', nombre: 'Sí' }, { id: 'false', nombre: 'No' }];

const columnas = [
  { campo: 'descripcion', titulo: 'Parámetro' },
  { campo: 'valor', titulo: 'Valor' },
];
const columnasTipos = [
  { campo: 'nombre', titulo: 'Certificado' },
  { campo: 'arancel', titulo: 'Arancel' },
  { campo: 'portal', titulo: 'Por el portal' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const parametros = ref([]);
const tipos = ref([]);
const dialogo = ref(false);
const dialogoTipo = ref(false);
const editando = ref(null);
const valor = ref('');
const tipoEditado = reactive({});

const textoValor = (f) => (f.tipo === 'BOOLEANO' ? (f.valor === 'true' ? 'Sí' : 'No') : f.valor);

const cargar = () => ejecutar(async () => {
  const [p, t] = await Promise.all([api.get('/parroquia/parametros'), api.get('/certificados/tipos')]);
  parametros.value = p.datos;
  tipos.value = t.datos;
});

const abrir = (fila) => {
  editando.value = fila;
  valor.value = fila.valor;
  dialogo.value = true;
};

const abrirTipo = (fila) => {
  Object.assign(tipoEditado, fila, { monto: fila.monto ?? '' });
  dialogoTipo.value = true;
};

const guardar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/parroquia/parametros', { transaccion: 'EDITAR_PARAMETRO', clave: editando.value.clave, valor: valor.value });
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

const guardarTipo = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/certificados/config', { tipo: tipoEditado.id, tiene_arancel: tipoEditado.tiene_arancel, monto: tipoEditado.monto, permite_portal: tipoEditado.permite_portal, transaccion: 'EDITAR_CONFIG_CERTIFICADO' });
  toasts.exito(mensaje);
  dialogoTipo.value = false;
  await cargar();
});

onMounted(cargar);
</script>
