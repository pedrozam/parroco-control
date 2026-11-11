<template>
  <PcPageHeader titulo="Donaciones" descripcion="La sección «Apoya este proyecto» del portal y las donaciones que llegan: verifique el depósito y confirme para emitir la constancia">
    <PcBoton v-if="d" icono="tune" @click="abrirConfiguracion">Configurar</PcBoton>
  </PcPageHeader>

  <PcSkeleton v-if="!d" class="h-48" />
  <template v-else>
    <div class="mb-6 grid gap-3 sm:grid-cols-3">
      <div class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
        <p class="text-suave">En el portal</p>
        <p class="mt-1 flex items-center gap-2 font-semibold">
          <PcEstadoBadge :texto="d.configuracion.publicada ? 'Visible' : 'Oculta'" :tono="d.configuracion.publicada ? 'exito' : 'neutro'" />
          <span class="truncate">{{ cuentaElegida?.nombre ?? 'Sin cuenta' }}</span>
        </p>
      </div>
      <div class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
        <p class="text-suave">Por verificar</p>
        <p class="mt-1 text-2xl font-semibold">{{ d.pendientes }}</p>
      </div>
      <div class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
        <p class="text-suave">Total confirmado</p>
        <p class="mt-1 text-2xl font-semibold">Bs {{ dinero(d.confirmado) }}</p>
      </div>
    </div>
    <p v-if="d.configuracion.activas && !d.configuracion.publicada" class="mb-4 rounded-xl border border-alerta/40 bg-alerta/10 p-3 text-sm">
      Las donaciones están activadas, pero la cuenta elegida ya no está activa o no tiene QR. Elija otra en Configurar.</p>

    <div class="mb-4 flex overflow-x-auto rounded-xl border border-borde p-1 sm:w-fit" role="tablist" aria-label="Filtrar por estado">
      <button v-for="t in FILTROS" :key="t.id ?? 'todas'" type="button" role="tab" :aria-selected="filtro === t.id" class="min-h-9 shrink-0 rounded-lg px-4 text-sm font-medium whitespace-nowrap"
              :class="filtro === t.id ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" @click="filtro = t.id">{{ t.nombre }}</button>
    </div>

    <PcTable :columnas="COLUMNAS" :filas="filas" icono-vacio="volunteer_activism" texto-vacio="No hay donaciones">
      <template #fecha="{ fila }">{{ new Date(fila.fecha).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' }) }}</template>
      <template #donante="{ fila }">
        <span class="block">{{ fila.nombre ?? 'Anónima' }}</span>
        <span v-if="fila.correo" class="block text-xs break-all text-suave">{{ fila.correo }}</span>
      </template>
      <template #monto="{ fila }"><b>Bs {{ dinero(fila.monto) }}</b><span class="block text-xs text-suave">{{ fila.cuenta }}</span></template>
      <template #estado="{ fila }">
        <PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" />
        <span v-if="fila.numero" class="block text-xs text-suave">{{ fila.numero }}</span>
        <span v-if="fila.motivo" class="block text-xs text-suave">{{ fila.motivo }}</span>
      </template>
      <template #acciones="{ fila }">
        <div class="flex flex-wrap justify-end gap-2">
          <PcBoton variante="secundario" icono="receipt" @click="ejecutar(() => abrirArchivo(`/empresa/donaciones/${fila.id}/comprobante`))">Comprobante</PcBoton>
          <PcBoton v-if="fila.numero" variante="secundario" icono="workspace_premium" @click="ejecutar(() => abrirArchivo(`/empresa/donaciones/${fila.id}/constancia`))">Constancia</PcBoton>
          <PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" />
        </div>
      </template>
    </PcTable>
  </template>

  <PcDialog v-model="dialogoConfig" titulo="Configurar las donaciones" ancho="amplio" formulario>
    <form id="form-config-donaciones" class="space-y-4" @submit.prevent="guardarConfiguracion">
      <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="config.activas" type="checkbox" class="size-5 accent-acento" />Mostrar «Apoya este proyecto» en el portal</label>
      <PcSelect v-model="config.id_cuenta" etiqueta="Cuenta para recibir las donaciones" :opciones="d?.cuentas ?? []" :requerido="config.activas"
                ayuda="Las cuentas de cobro de Cobros › Pagos. El portal muestra su QR, así que debe tenerlo" />
      <PcTextarea v-model="config.mensaje" etiqueta="Mensaje para quienes visitan el portal" :filas="5" :largo="1000" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(config, { activas: false, id_cuenta: null, mensaje: '' })" />
      <PcBoton variante="secundario" @click="dialogoConfig = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-config-donaciones" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoRechazo" titulo="Rechazar la donación" :descripcion="rechazo.fila ? `Bs ${dinero(rechazo.fila.monto)} de ${rechazo.fila.nombre ?? 'una persona anónima'}` : null" formulario>
    <form id="form-rechazo-donacion" class="space-y-4" @submit.prevent="rechazar">
      <PcTextarea v-model="rechazo.motivo" etiqueta="Motivo" :largo="300" requerido />
      <p class="text-sm text-suave">Lo verá quien donó en su enlace y, si dejó correo, le llegará por ahí.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="rechazo.motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoRechazo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-rechazo-donacion" variante="peligro" :cargando="guardando">Rechazar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Donaciones al proyecto: configuración de la sección del portal y verificación de cada depósito.
import { computed, onMounted, reactive, ref } from 'vue';
import { abrirArchivo, api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const COLUMNAS = [
  { campo: 'fecha', titulo: 'Fecha' },
  { campo: 'donante', titulo: 'Donante' },
  { campo: 'monto', titulo: 'Monto' },
  { campo: 'estado', titulo: 'Estado' },
  { campo: 'acciones', titulo: 'Acciones' },
];
const FILTROS = [{ id: 'ENVIADA', nombre: 'Por verificar' }, { id: 'CONFIRMADA', nombre: 'Confirmadas' }, { id: 'RECHAZADA', nombre: 'Rechazadas' }, { id: null, nombre: 'Todas' }];

const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const d = ref(null);
const filtro = ref('ENVIADA');
const dialogoConfig = ref(false);
const dialogoRechazo = ref(false);
const config = reactive({ activas: false, id_cuenta: null, mensaje: '' });
const rechazo = reactive({ fila: null, motivo: '' });

const dinero = (x) => Number(x ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const filas = computed(() => (d.value?.donaciones ?? []).filter((x) => !filtro.value || x.estado === filtro.value));
const cuentaElegida = computed(() => (d.value?.cuentas ?? []).find((c) => c.id === d.value?.configuracion.id_cuenta) ?? null);

const cargar = async () => { d.value = await api.get('/empresa/donaciones'); };
const enviar = (datos, cerrar) => ejecutarGuardado(async () => {
  const r = await api.post('/empresa/donaciones', datos);
  await cargar();
  toasts.exito(r.mensaje);
  cerrar?.();
});

const abrirConfiguracion = () => {
  const c = d.value.configuracion;
  Object.assign(config, { activas: c.activas, id_cuenta: c.id_cuenta, mensaje: c.mensaje });
  dialogoConfig.value = true;
};
const guardarConfiguracion = () => enviar({ transaccion: 'CONFIGURAR_DONACIONES', ...config }, () => (dialogoConfig.value = false));
const rechazar = () => enviar({ transaccion: 'RECHAZAR_DONACION', id: rechazo.fila.id, motivo: rechazo.motivo }, () => (dialogoRechazo.value = false));
const accion = (fila, a) => {
  if (a.transaccion === 'RECHAZAR_DONACION') {
    Object.assign(rechazo, { fila, motivo: '' });
    dialogoRechazo.value = true;
  } else {
    enviar({ transaccion: a.transaccion, id: fila.id });
  }
};

onMounted(() => ejecutar(cargar));
</script>
