<template>
  <PcPageHeader titulo="Estipendio mensual" descripcion="Monto fijo que la parroquia aporta cada mes a la arquidiócesis. Cada mes queda pendiente hasta pagarlo">
    <PcBoton v-if="datos?.puede_fijar" icono="edit" @click="abrirMonto">Fijar monto</PcBoton>
  </PcPageHeader>

  <PcSkeleton v-if="!datos" class="h-64" />
  <template v-else>
    <section class="mb-6 grid gap-3 sm:grid-cols-3">
      <article class="rounded-2xl border border-borde bg-superficie p-4">
        <p class="text-sm text-suave">Monto vigente</p>
        <p class="mt-1 font-titulo text-2xl font-semibold">{{ vigente ? `Bs ${bs(vigente.monto)}` : 'Sin configurar' }}</p>
        <p v-if="vigente" class="text-xs text-suave">Desde {{ mesLargo(vigente.desde) }}</p>
      </article>
      <article class="rounded-2xl border border-borde bg-superficie p-4">
        <p class="text-sm text-suave">Adeudado a la fecha</p>
        <p class="mt-1 font-titulo text-2xl font-semibold" :class="{ 'text-alerta': Number(datos.adeudado) > 0 }">Bs {{ bs(datos.adeudado) }}</p>
      </article>
      <article class="rounded-2xl border border-borde bg-superficie p-4">
        <p class="text-sm text-suave">Último mes con pagos</p>
        <p class="mt-1 font-titulo text-2xl font-semibold">{{ datos.ultimo_pagado ? mesLargo(datos.ultimo_pagado) : 'Ninguno' }}</p>
      </article>
    </section>

    <h2 class="mb-3 font-titulo text-lg font-semibold">Meses</h2>
    <PcTable :columnas="columnas" :filas="meses" clave="periodo" icono-vacio="event_repeat" texto-vacio="Fije el monto para empezar a llevar los meses">
      <template #mes="{ fila }"><span class="font-medium">{{ mesLargo(fila.periodo) }}</span></template>
      <template #monto="{ fila }">Bs {{ bs(fila.monto) }}</template>
      <template #pagado="{ fila }">Bs {{ bs(fila.pagado) }}</template>
      <template #pendiente="{ fila }"><span :class="{ 'font-semibold text-alerta': Number(fila.pendiente) > 0 }">Bs {{ bs(fila.pendiente) }}</span></template>
      <template #estado="{ fila }"><PcEstadoBadge :texto="estado(fila).texto" :tono="estado(fila).tono" /></template>
      <template #acciones="{ fila }">
        <div class="flex justify-end">
          <PcBoton v-if="parametros.puede_entregar && Number(fila.pendiente) > 0" icono="payments" @click="pagar(fila)">Pagar</PcBoton>
        </div>
      </template>
    </PcTable>

    <h2 class="mt-8 mb-3 font-titulo text-lg font-semibold">Pagos registrados</h2>
    <ul v-if="datos.entregas.length" class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
      <li v-for="e in datos.entregas" :key="e.id_entrega" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
        <span class="min-w-0 flex-1"><span class="font-medium">{{ mesLargo(e.periodo) }}</span> · {{ dmy(e.fecha) }} · {{ e.cuenta }} · {{ e.medio }}{{ e.referencia ? ` ${e.referencia}` : '' }}
          <span v-if="e.motivo" class="block text-xs text-suave">{{ e.motivo }}</span></span>
        <span class="font-medium">Bs {{ bs(e.monto) }}</span>
        <PcEstadoBadge :texto="e.estado_descripcion" :tono="e.estado_tono" />
        <PcAccionesWorkflow v-if="parametros.puede_entregar" :acciones="e.acciones" @accion="(a) => pedirMotivo(e, a)" />
      </li>
    </ul>
    <p v-else class="text-sm text-suave">Todavía no hay pagos.</p>

    <h2 v-if="datos.montos.length > 1" class="mt-8 mb-3 font-titulo text-lg font-semibold">Cambios de monto</h2>
    <ul v-if="datos.montos.length > 1" class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
      <li v-for="m in datos.montos" :key="m.desde" class="flex justify-between px-4 py-2 text-sm"><span>Desde {{ mesLargo(m.desde) }}</span><span class="font-medium">Bs {{ bs(m.monto) }}</span></li>
    </ul>
  </template>

  <PcDialog v-model="dialogoMonto" titulo="Fijar monto del estipendio">
    <form id="form-estipendio" class="space-y-4" @submit.prevent="fijar">
      <PcInput v-model="formMonto.monto" etiqueta="Monto mensual (Bs)" modo-entrada="decimal" patron="^[0-9]{1,10}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" ayuda="0 si ya no corresponde" requerido />
      <PcSelect v-model="formMonto.desde" etiqueta="Desde el mes" :opciones="mesesElegibles" :buscable="false" requerido />
      <p class="text-sm text-suave">Los meses anteriores conservan su monto. No se puede cambiar un mes que ya tiene pagos.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formMonto, { monto: '', desde: null })" />
      <PcBoton variante="secundario" @click="dialogoMonto = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-estipendio" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoMotivo" titulo="Anular pago">
    <form id="form-motivo-pago" @submit.prevent="anular">
      <PcTextarea v-model="motivo" etiqueta="Motivo" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoMotivo = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-motivo-pago" :cargando="guardando">Anular</PcBoton>
    </template>
  </PcDialog>

  <PcEntregaArquidiocesis v-model="dialogoPago" :parametros="parametros" concepto="ESTIPENDIO" :periodo="actual?.periodo ?? null" :pendiente="actual?.pendiente ?? 0"
                          :titulo="`Pagar ${actual ? mesLargo(actual.periodo).toLowerCase() : ''}`" @registrada="consultar" />
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'mes', titulo: 'Mes' },
  { campo: 'monto', titulo: 'Monto' },
  { campo: 'pagado', titulo: 'Pagado' },
  { campo: 'pendiente', titulo: 'Pendiente' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const parametros = ref({});
const datos = ref(null);
const dialogoMonto = ref(false);
const dialogoPago = ref(false);
const dialogoMotivo = ref(false);
const actual = ref(null);
const anulando = ref(null);
const motivo = ref('');
const formMonto = reactive({ monto: '', desde: null });

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => String(v).slice(0, 10).split('-').reverse().join('/');
const mesLargo = (v) => { const t = new Date(`${String(v).slice(0, 7)}-15T12:00:00`).toLocaleDateString('es-BO', { month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1); };
const meses = computed(() => datos.value?.meses ?? []);
const vigente = computed(() => (datos.value?.montos ?? []).find((m) => String(m.desde).slice(0, 10) <= String(parametros.value.hoy ?? '').slice(0, 10)) ?? null);
const estado = (f) => {
  if (Number(f.pendiente) <= 0.005) return { texto: 'Pagado', tono: 'exito' };
  return Number(f.pagado) > 0 ? { texto: 'Pago parcial', tono: 'alerta' } : { texto: 'Pendiente', tono: 'peligro' };
};

// Del mes más antiguo admitido al siguiente; los meses con pagos no se ofrecen.
const mesesElegibles = computed(() => {
  const ini = String(parametros.value.estipendio_desde_minimo ?? '').slice(0, 10);
  const fin = String(parametros.value.estipendio_desde_maximo ?? '').slice(0, 10);
  const pagado = datos.value?.ultimo_pagado ? String(datos.value.ultimo_pagado).slice(0, 10) : '';
  const lista = [];
  if (!ini || !fin) return lista;
  let [y, m] = ini.split('-').map(Number);
  for (;;) {
    const iso = `${y}-${String(m).padStart(2, '0')}-01`;
    if (iso > fin) break;
    if (iso > pagado) lista.push({ id: iso, nombre: mesLargo(iso) });
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return lista.reverse();
});

const consultar = () => ejecutar(async () => { datos.value = await api.get('/arquidiocesis/estipendio'); });
const abrirMonto = () => {
  Object.assign(formMonto, { monto: vigente.value ? String(vigente.value.monto) : '', desde: `${String(parametros.value.hoy).slice(0, 7)}-01` });
  if (!mesesElegibles.value.some((x) => x.id === formMonto.desde)) formMonto.desde = null;
  dialogoMonto.value = true;
};
const fijar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/arquidiocesis/estipendio', { ...formMonto, transaccion: 'FIJAR_ESTIPENDIO' });
  toasts.exito(mensaje);
  dialogoMonto.value = false;
  await consultar();
});
const pagar = (f) => { actual.value = { ...f, periodo: String(f.periodo).slice(0, 10) }; dialogoPago.value = true; };
const pedirMotivo = (e, a) => { anulando.value = { e, a }; motivo.value = ''; dialogoMotivo.value = true; };
const anular = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/arquidiocesis/entregas', { id_entrega: anulando.value.e.id_entrega, transaccion: anulando.value.a.transaccion, motivo: motivo.value });
  toasts.exito(mensaje);
  dialogoMotivo.value = false;
  await consultar();
});

onMounted(() => ejecutar(async () => {
  parametros.value = await api.get('/arquidiocesis/parametros');
  await consultar();
}));
</script>
