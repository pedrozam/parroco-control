<template>
  <PcPageHeader titulo="Ajustes y correcciones" descripcion="Pedidos para cobrar otro monto y correcciones de cobros" />

  <h2 class="mb-3 text-lg font-semibold">Montos distintos al arancel</h2>

  <PcTable :columnas="columnas" :filas="ajustes" clave="id_ajuste" :cargando="cargando" icono-vacio="request_quote" texto-vacio="No hay pedidos">
    <template #concepto="{ fila }">
      <RouterLink v-if="ruta(fila)" :to="ruta(fila)" class="font-medium text-acento hover:underline">{{ fila.concepto }}</RouterLink>
      <span v-else class="font-medium">{{ fila.concepto }}</span>
      <span v-if="fila.detalle" class="block text-sm text-suave">{{ fila.detalle }}</span>
    </template>
    <template #montos="{ fila }">
      <span class="font-semibold">{{ Number(fila.monto) === 0 ? 'Exonerar' : `Bs ${bs(fila.monto)}` }}</span>
      <span class="block text-xs text-suave">Arancel Bs {{ bs(fila.monto_arancel) }}</span>
    </template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => resolver(fila, a)" :eliminar="{ clave: 'AJUSTES_COBRO', id: fila.id_ajuste, nombre: fila.concepto }" @eliminado="cargar" /></template>
  </PcTable>

  <section class="mt-8">
    <h2 class="mb-1 text-lg font-semibold">Correcciones de cobros</h2>
    <p class="mb-3 text-sm text-suave">Las de días pasados necesitan autorización porque afectan el arqueo. Al autorizar, quien la pidió la aplica una sola vez.</p>
    <PcTable :columnas="columnasCorreccion" :filas="correcciones" clave="id_correccion" :cargando="cargando" icono-vacio="edit_note" texto-vacio="No hay correcciones">
      <template #cobro="{ fila }">
        <span class="font-medium">{{ fila.concepto }}</span>
        <span v-if="fila.detalle" class="block text-sm text-suave">{{ fila.detalle }}</span>
        <span class="block text-xs text-suave">Cobrado el {{ new Date(fila.fecha_cobro).toLocaleDateString('es-BO') }} · Bs {{ bs(fila.monto) }} · recibo {{ fila.numero }}</span>
      </template>
      <template #cambio="{ fila }">
        <template v-if="fila.antes">
          <span class="block text-sm">Recibo {{ fila.antes.numero }} → {{ fila.despues.numero }}</span>
          <span v-if="Number(fila.antes.monto) !== Number(fila.despues.monto)" class="block text-sm">Bs {{ bs(fila.antes.monto) }} → Bs {{ bs(fila.despues.monto) }}</span>
          <span v-if="fila.antes.medio !== fila.despues.medio" class="block text-sm">{{ fila.antes.medio }} → {{ fila.despues.medio }}</span>
          <span v-if="fila.antes.concepto !== fila.despues.concepto" class="block text-sm">{{ fila.antes.concepto }} → {{ fila.despues.concepto }}</span>
        </template>
        <span v-else class="text-sm text-suave">Todavía sin aplicar</span>
      </template>
      <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
      <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => resolverCorreccion(fila, a)" /></template>
    </PcTable>
  </section>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'concepto', titulo: 'Servicio' },
  { campo: 'montos', titulo: 'Monto pedido' },
  { campo: 'motivo', titulo: 'Motivo' },
  { campo: 'solicitante', titulo: 'Pidió' },
  { campo: 'estado', titulo: 'Estado' },
];

const columnasCorreccion = [
  { campo: 'cobro', titulo: 'Cobro' },
  { campo: 'motivo', titulo: 'Motivo' },
  { campo: 'cambio', titulo: 'Qué cambió' },
  { campo: 'solicitante', titulo: 'Pidió' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const ajustes = ref([]);
const correcciones = ref([]);

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ruta = (f) => ({ SACRAMENTO: `/sacramentos/${f.id_origen}`, CERTIFICADO: `/certificados/${f.id_origen}` }[f.origen] ?? null);

const consultar = async () => {
  const [a, c] = await Promise.all([api.get('/cobros/ajustes'), api.get('/cobros/correcciones')]);
  ajustes.value = a.datos;
  correcciones.value = c.datos;
};
const cargar = () => ejecutar(consultar);

const resolver = (f, a) => ejecutar(async () => {
  const { mensaje } = await api.post('/cobros/ajustes', { id_ajuste: f.id_ajuste, transaccion: a.transaccion });
  toasts.exito(mensaje);
  await consultar();
});

const resolverCorreccion = (f, a) => ejecutar(async () => {
  const { mensaje } = await api.post('/cobros/correcciones', { id_correccion: f.id_correccion, transaccion: a.transaccion });
  toasts.exito(mensaje);
  await consultar();
});

onMounted(cargar);
</script>
