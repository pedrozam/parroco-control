<template>
  <PcPageHeader titulo="Colectas especiales" descripcion="Colectas para la arquidiócesis. Lo recaudado en las misas queda reservado hasta entregarlo">
    <PcBoton v-if="parametros.puede_campanas" icono="add" @click="abrir(null)">Nueva colecta especial</PcBoton>
  </PcPageHeader>

  <section v-if="totalPendiente > 0" class="mb-4 rounded-2xl border border-borde bg-superficie p-4">
    <p class="text-sm text-suave">Reservado para entregar a la arquidiócesis</p>
    <p class="mt-1 font-titulo text-2xl font-semibold">Bs {{ bs(totalPendiente) }}</p>
  </section>

  <PcTable :columnas="columnas" :filas="campanas" clave="id_campana" :cargando="cargando" icono-vacio="volunteer_activism" texto-vacio="Todavía no hay colectas especiales">
    <template #colecta="{ fila }"><span class="font-medium">{{ fila.tipo_nombre }}</span><span v-if="fila.descripcion" class="block text-xs text-suave">{{ fila.descripcion }}</span></template>
    <template #fechas="{ fila }">{{ rango(fila) }}</template>
    <template #recaudado="{ fila }">Bs {{ bs(fila.recaudado) }}<span class="block text-xs text-suave">{{ fila.misas }} {{ Number(fila.misas) === 1 ? 'misa' : 'misas' }}</span></template>
    <template #entregado="{ fila }">Bs {{ bs(fila.entregado) }}</template>
    <template #pendiente="{ fila }"><span :class="{ 'font-semibold text-alerta': Number(fila.pendiente) > 0 }">Bs {{ bs(fila.pendiente) }}</span></template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }">
      <div class="flex flex-wrap justify-end gap-2">
        <PcBoton variante="secundario" icono="visibility" @click="verDetalle(fila)">Ver</PcBoton>
        <PcBoton v-if="parametros.puede_entregar && fila.estado === 'ACTIVA' && Number(fila.pendiente) > 0" icono="outbox" @click="entregar(fila)">Entregar</PcBoton>
        <PcAccionesWorkflow v-if="parametros.puede_campanas" :acciones="fila.acciones" @accion="(a) => accion(fila, a)" :eliminar="{ clave: 'CAMPANAS_ARQUIDIOCESIS', id: fila.id_campana, nombre: fila.nombre }" @eliminado="consultar" />
      </div>
    </template>
  </PcTable>

  <PcDialog v-model="dialogo" :titulo="form.id_campana ? 'Editar colecta especial' : 'Nueva colecta especial'">
    <form id="form-campana" class="space-y-4" @submit.prevent="guardar">
      <PcSelect v-model="form.tipo" etiqueta="Tipo" :opciones="parametros.tipos ?? []" :buscable="false" requerido />
      <PcInput v-model="form.descripcion" etiqueta="Descripción" ayuda="Opcional, por ejemplo: Domingo 29 de junio" />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="form.desde" etiqueta="Desde" :maximo="form.hasta || maxima" requerido />
        <PcFecha v-model="form.hasta" etiqueta="Hasta" :minimo="form.desde" :maximo="maxima" requerido />
      </div>
      <p class="text-sm text-suave">Al registrar la colecta de una misa de esas fechas se podrá elegir esta colecta especial.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { tipo: null, descripcion: '', desde: '', hasta: '' })" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-campana" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoDetalle" :titulo="detalle ? `${detalle.tipo_nombre}${detalle.descripcion ? ` · ${detalle.descripcion}` : ''}` : 'Colecta especial'" :descripcion="detalle ? rango(detalle) : null" ancho="amplio">
    <template v-if="detalle">
      <section class="mb-6 grid gap-3 sm:grid-cols-3">
        <article v-for="r in [['Recaudado', detalle.recaudado], ['Entregado', detalle.entregado], ['Por entregar', detalle.pendiente]]" :key="r[0]" class="rounded-2xl border border-borde bg-elevada p-4">
          <p class="text-sm text-suave">{{ r[0] }}</p>
          <p class="mt-1 font-titulo text-xl font-semibold">Bs {{ bs(r[1]) }}</p>
        </article>
      </section>
      <h3 class="mb-2 font-semibold">Misas ({{ detalle.misas.length }})</h3>
      <ul v-if="detalle.misas.length" class="mb-6 divide-y divide-borde rounded-2xl border border-borde">
        <li v-for="m in detalle.misas" :key="m.id_misa" class="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
          <RouterLink :to="`/misas/${m.id_misa}`" class="text-acento hover:underline">{{ dmy(m.fecha) }}, {{ m.hora.slice(0, 5) }}{{ m.lugar ? ` · ${m.lugar}` : '' }}</RouterLink>
          <span>Bs {{ bs(m.colecta) }}</span>
        </li>
      </ul>
      <p v-else class="mb-6 text-sm text-suave">Todavía no se registró la colecta de ninguna misa en esta colecta especial.</p>
      <h3 class="mb-2 font-semibold">Entregas ({{ detalle.entregas.length }})</h3>
      <ul v-if="detalle.entregas.length" class="divide-y divide-borde rounded-2xl border border-borde">
        <li v-for="e in detalle.entregas" :key="e.id_entrega" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
          <span class="min-w-0 flex-1">{{ dmy(e.fecha) }} · {{ e.cuenta }} · {{ e.medio }}{{ e.referencia ? ` ${e.referencia}` : '' }}{{ e.numero ? ` · ${e.numero}` : '' }}
            <span v-if="e.motivo" class="block text-xs text-suave">{{ e.motivo }}</span></span>
          <span class="font-medium">Bs {{ bs(e.monto) }}</span>
          <PcEstadoBadge :texto="e.estado_descripcion" :tono="e.estado_tono" />
          <PcAccionesWorkflow v-if="parametros.puede_entregar" :acciones="e.acciones" @accion="(a) => pedirMotivo(a, { id_entrega: e.id_entrega }, '/arquidiocesis/entregas')" :eliminar="{ clave: 'ENTREGAS_ARQUIDIOCESIS', id: e.id_entrega, nombre: 'la entrega' }" @eliminado="detalle = null; consultar()" />
        </li>
      </ul>
      <p v-else class="text-sm text-suave">Todavía no se entregó nada.</p>
    </template>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoDetalle = false">Cerrar</PcBoton>
      <PcBoton v-if="detalle && parametros.puede_entregar && detalle.estado === 'ACTIVA' && Number(detalle.pendiente) > 0" icono="outbox" @click="entregar(detalle)">Entregar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoMotivo" :titulo="anulando?.accion.descripcion ?? 'Anular'">
    <form id="form-motivo" @submit.prevent="anular">
      <PcTextarea v-model="motivo" etiqueta="Motivo" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoMotivo = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-motivo" :cargando="guardando">Anular</PcBoton>
    </template>
  </PcDialog>

  <PcEntregaArquidiocesis v-model="dialogoEntrega" :parametros="parametros" concepto="COLECTA" :id-campana="actual?.id_campana ?? null" :pendiente="actual?.pendiente ?? 0"
                          :titulo="`Entregar: ${actual?.tipo_nombre ?? ''}`" @registrada="refrescar" />
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'colecta', titulo: 'Colecta' },
  { campo: 'fechas', titulo: 'Fechas' },
  { campo: 'recaudado', titulo: 'Recaudado' },
  { campo: 'entregado', titulo: 'Entregado' },
  { campo: 'pendiente', titulo: 'Por entregar' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const parametros = ref({});
const campanas = ref([]);
const dialogo = ref(false);
const dialogoDetalle = ref(false);
const dialogoEntrega = ref(false);
const dialogoMotivo = ref(false);
const detalle = ref(null);
const actual = ref(null);
const anulando = ref(null);
const motivo = ref('');
const form = reactive({ id_campana: null, tipo: null, descripcion: '', desde: '', hasta: '' });

const maxima = computed(() => String(parametros.value.campana_maxima ?? '').slice(0, 10));
const totalPendiente = computed(() => campanas.value.filter((c) => c.estado === 'ACTIVA').reduce((t, c) => t + Number(c.pendiente), 0));
const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => String(v).slice(0, 10).split('-').reverse().join('/');
const rango = (f) => (String(f.desde).slice(0, 10) === String(f.hasta).slice(0, 10) ? dmy(f.desde) : `${dmy(f.desde)} al ${dmy(f.hasta)}`);

const consultar = async () => { campanas.value = (await api.get('/arquidiocesis/campanas')).datos; };
const cargarDetalle = async (id) => { detalle.value = await api.get(`/arquidiocesis/campanas/${id}`); };
const refrescar = () => ejecutar(async () => {
  await consultar();
  if (dialogoDetalle.value && detalle.value) await cargarDetalle(detalle.value.id_campana);
});

const abrir = (f) => {
  const d = (v) => (v ? String(v).slice(0, 10) : '');
  Object.assign(form, { id_campana: f?.id_campana ?? null, tipo: f?.tipo ?? null, descripcion: f?.descripcion ?? '', desde: d(f?.desde), hasta: d(f?.hasta) });
  dialogo.value = true;
};
const verDetalle = (f) => ejecutar(async () => { await cargarDetalle(f.id_campana); dialogoDetalle.value = true; });
const entregar = (f) => { actual.value = f; dialogoEntrega.value = true; };

const guardar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/arquidiocesis/campanas', { ...form, transaccion: form.id_campana ? 'EDITAR_CAMPANA' : 'CREAR_CAMPANA' });
  toasts.exito(mensaje);
  dialogo.value = false;
  await consultar();
});

const pedirMotivo = (a, datos, ruta) => { anulando.value = { accion: a, datos, ruta }; motivo.value = ''; dialogoMotivo.value = true; };
const accion = (f, a) => (a.transaccion === 'EDITAR_CAMPANA' ? abrir(f) : pedirMotivo(a, { id_campana: f.id_campana }, '/arquidiocesis/campanas'));
const anular = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post(anulando.value.ruta, { ...anulando.value.datos, transaccion: anulando.value.accion.transaccion, motivo: motivo.value });
  toasts.exito(mensaje);
  dialogoMotivo.value = false;
  await refrescar();
});

onMounted(() => ejecutar(async () => {
  parametros.value = await api.get('/arquidiocesis/parametros');
  await consultar();
}));
</script>
