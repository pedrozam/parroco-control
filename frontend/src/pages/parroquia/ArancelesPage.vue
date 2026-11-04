<template>
  <PcPageHeader titulo="Aranceles" descripcion="Ofrendas por servicios religiosos de su parroquia">
    <PcBoton v-if="puedeAceptar && hayEscala" icono="task_alt" :cargando="guardando" @click="aceptar">Aceptar escala</PcBoton>
  </PcPageHeader>

  <p v-if="pendientes" class="mb-4 rounded-xl bg-alerta/10 px-3 py-2.5 text-sm text-alerta">
    {{ pendientes }} {{ pendientes === 1 ? 'concepto difiere' : 'conceptos difieren' }} de la escala de su jurisdicción. Acepte la escala para adoptarlos; sus montos propios se conservan.
  </p>

  <PcTable :columnas="columnas" :filas="aranceles" clave="concepto" :cargando="cargando" icono-vacio="payments" texto-vacio="Todavía no hay conceptos">
    <template #nombre="{ fila }">{{ fila.nombre }}<span v-if="fila.nota" class="block text-xs text-suave">{{ fila.nota }}</span></template>
    <template #monto_escala="{ fila }">{{ dinero(fila.monto_escala) }}</template>
    <template #monto="{ fila }">{{ noCobra(fila) ? 'No se cobra' : dinero(fila.monto) }}</template>
    <template #origen="{ fila }"><PcEstadoBadge :texto="origen(fila).texto" :tono="origen(fila).tono" /></template>
    <template #acciones="{ fila }">
      <div class="flex flex-wrap justify-end gap-2">
        <PcBoton v-if="fila.acciones.length && !noCobra(fila)" variante="secundario" icono="money_off" :cargando="guardando" @click="enviar({ transaccion: 'EDITAR_ARANCEL', concepto: fila.concepto, monto: '0' })">No se cobra</PcBoton>
        <PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" />
      </div>
    </template>
  </PcTable>

  <PcDialog v-model="dialogo" :titulo="editando?.nombre ?? ''">
    <form id="form-arancel" @submit.prevent="guardar">
      <PcInput v-model="monto" etiqueta="Monto (Bs)" modo-entrada="decimal" patron="^[0-9]{1,7}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      <p v-if="editando?.monto_escala !== null" class="mt-2 text-sm text-suave">La escala de su jurisdicción indica {{ dinero(editando?.monto_escala) }}.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="monto = ''" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-arancel" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'nombre', titulo: 'Concepto' },
  { campo: 'monto_escala', titulo: 'Escala' },
  { campo: 'monto', titulo: 'Su parroquia' },
  { campo: 'origen', titulo: 'Origen' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const aranceles = ref([]);
const puedeAceptar = ref(false);
const dialogo = ref(false);
const editando = ref(null);
const monto = ref('');

const noCobra = (f) => f.monto !== null && Number(f.monto) === 0;
const dinero = (v) => (v === null || v === undefined ? '—' : `Bs ${Number(v).toLocaleString('es-BO')}`);
const hayEscala = computed(() => aranceles.value.some((a) => a.monto_escala !== null));
const pendientes = computed(() => aranceles.value.filter((a) => a.diferente).length);

const origen = (f) => {
  if (f.propio) return { texto: 'Propio', tono: 'info' };
  if (f.monto === null) return { texto: 'Sin definir: no se puede cobrar', tono: 'alerta' };
  return f.diferente ? { texto: 'Desactualizado', tono: 'alerta' } : { texto: 'Escala', tono: 'exito' };
};

const cargar = () => ejecutar(async () => {
  const d = await api.get('/parroquia/aranceles');
  aranceles.value = d.datos;
  puedeAceptar.value = d.puedeAceptar;
});

const enviar = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/parroquia/aranceles', datos);
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

const aceptar = () => enviar({ transaccion: 'ACEPTAR_ESCALA' });
const guardar = () => enviar({ transaccion: 'EDITAR_ARANCEL', concepto: editando.value.concepto, monto: monto.value });

const accion = (fila, a) => {
  if (a.transaccion === 'EDITAR_ARANCEL') {
    editando.value = fila;
    monto.value = fila.monto ?? '';
    dialogo.value = true;
  } else {
    enviar({ transaccion: a.transaccion, concepto: fila.concepto });
  }
};

onMounted(cargar);
</script>
