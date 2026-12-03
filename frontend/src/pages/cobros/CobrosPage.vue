<template>
  <PcPageHeader titulo="Cobros" descripcion="Lo cobrado por servicios, con su recibo">
    <PcOtrosServicios @cambio="cargar" />
  </PcPageHeader>

  <div class="mb-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
    <PcFecha v-model="desde" etiqueta="Desde" :maximo="hasta" />
    <PcFecha v-model="hasta" etiqueta="Hasta" :minimo="desde" :maximo="hoy" />
    <PcBoton variante="secundario" icono="search" :cargando="cargando" @click="cargar">Ver</PcBoton>
  </div>

  <p class="mb-3 text-sm text-suave">Total cobrado: <span class="font-semibold text-texto">Bs {{ bs(total) }}</span></p>

  <PcTable :columnas="columnas" :filas="cobros" clave="id_cobro" :cargando="cargando" icono-vacio="receipt_long" texto-vacio="No hay cobros en estas fechas">
    <template #numero="{ fila }">
      {{ fila.numero }}
      <span v-if="fila.recibos_anulados" class="block text-xs text-suave">Reemplaza a {{ fila.recibos_anulados }}</span>
    </template>
    <template #fecha="{ fila }">{{ new Date(fila.fecha).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' }) }}</template>
    <template #concepto="{ fila }">
      <span class="font-medium">{{ fila.concepto }}</span>
      <span v-if="fila.detalle" class="block text-sm text-suave">{{ fila.detalle }}</span>
    </template>
    <template #monto="{ fila }">
      Bs {{ bs(fila.monto) }}
      <span v-if="Number(fila.monto) !== Number(fila.monto_arancel)" class="block text-xs text-suave">Arancel Bs {{ bs(fila.monto_arancel) }}</span>
    </template>
    <template #medio="{ fila }">{{ fila.medio }}{{ fila.referencia ? ` · ${fila.referencia}` : '' }}</template>
    <template #estado="{ fila }">
      <PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" />
      <span v-if="fila.motivo" class="mt-1 block text-xs text-suave">{{ fila.motivo }}</span>
    </template>
    <template #acciones="{ fila }">
      <div class="flex flex-wrap justify-end gap-2">
        <PcBoton v-if="fila.automatico" variante="secundario" icono="print" @click="imprimir(fila)">Comprobante</PcBoton>
        <PcBoton v-if="fila.correccion?.puede_corregir" variante="secundario" icono="edit_note" @click="actual = fila">Corregir</PcBoton>
        <PcBoton v-else-if="fila.correccion?.puede_pedir" variante="secundario" icono="send" @click="actual = fila">Pedir corrección</PcBoton>
        <span v-else-if="fila.correccion?.pedido?.estado === 'SOLICITADA'" class="text-xs text-alerta">Corrección por autorizar</span>
        <PcEliminar v-if="fila.estado === 'REGISTRADO'" clave="COBROS" :id="fila.id_cobro" :nombre="fila.concepto" compacto @eliminado="cargar" />
      </div>
    </template>
  </PcTable>

  <PcCorregirCobro v-if="actual" :origen="actual.origen" :id-origen="actual.id_origen" @update:model-value="actual = null" @listo="cargar" />
  <PcImprimirRecibo v-model="recibo" />
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';

const columnas = [
  { campo: 'fecha', titulo: 'Fecha' },
  { campo: 'numero', titulo: 'Recibo' },
  { campo: 'concepto', titulo: 'Concepto' },
  { campo: 'monto', titulo: 'Monto' },
  { campo: 'medio', titulo: 'Medio' },
  { campo: 'cajero', titulo: 'Recibió' },
  { campo: 'estado', titulo: 'Estado' },
];

const { cargando, ejecutar } = useCarga();

const hoy = new Date().toLocaleDateString('en-CA');
const desde = ref(hoy);
const hasta = ref(hoy);
const cobros = ref([]);
const actual = ref(null);

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const total = computed(() => cobros.value.filter((c) => c.estado === 'REGISTRADO').reduce((s, c) => s + Number(c.monto), 0));

const cargar = () => ejecutar(async () => {
  cobros.value = (await api.get(`/cobros?desde=${desde.value}&hasta=${hasta.value}`)).datos;
});

const recibo = ref(null);
const imprimir = (f) => { recibo.value = `/cobros/${f.id_cobro}/comprobante`; };

onMounted(cargar);
</script>
