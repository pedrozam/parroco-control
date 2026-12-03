<template>
  <PcPageHeader titulo="Planillas de sueldos" descripcion="Planilla mensual del personal que cobra: sueldo o pago por días trabajados, bonos y descuentos">
    <PcBoton v-if="puede(parametros.nueva_planilla, 'GENERAR_PLANILLA')" icono="request_page" @click="abrirGenerar">Generar planilla</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="planillas" clave="id" :cargando="cargando" icono-vacio="request_page" texto-vacio="Todavía no hay planillas">
    <template #periodo="{ fila }"><span class="font-medium">{{ mesLargo(fila.periodo) }}</span><span class="block text-suave">{{ fila.personas }} personas</span></template>
    <template #total="{ fila }">Bs {{ bs(fila.total) }}<span v-if="fila.fecha" class="block text-suave">Pagada el {{ dmy(fila.fecha) }} · {{ fila.cuenta }}</span>
      <span v-if="fila.motivo" class="block text-suave">{{ fila.motivo }}</span></template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><div class="flex justify-end"><PcBoton variante="secundario" icono="visibility" @click="ver(fila.id)">Ver</PcBoton></div></template>
  </PcTable>

  <PcDialog v-model="dialogoVer" :titulo="detalle ? `Planilla de ${mesLargo(detalle.periodo)}` : 'Planilla'" ancho="completo" :formulario="editable">
    <PcSkeleton v-if="!detalle" class="h-48" />
    <div v-else class="space-y-4">
      <div class="flex flex-wrap items-center gap-2">
        <PcEstadoBadge :texto="detalle.estado_descripcion" :tono="detalle.estado_tono" />
        <span class="text-sm text-suave">Total Bs {{ bs(total) }}</span>
        <span class="flex-1" />
        <PcBoton v-if="editable" variante="secundario" icono="save" :cargando="guardando" @click="guardarLineas">Guardar cambios</PcBoton>
        <PcBoton v-if="puede(detalle.acciones, 'PAGAR_PLANILLA')" icono="payments" @click="pagar">Pagar</PcBoton>
        <PcBoton v-if="puede(detalle.acciones, 'ANULAR_PLANILLA')" variante="secundario" icono="block" @click="dialogoAnular = true">Anular</PcBoton>
      </div>
      <div class="overflow-x-auto rounded-2xl border border-borde">
        <table class="w-full min-w-[44rem] text-sm">
          <thead class="text-left text-suave"><tr class="border-b border-borde">
            <th class="px-3 py-2 font-medium">Persona</th><th class="px-3 py-2 text-right font-medium">Días</th><th class="px-3 py-2 text-right font-medium">Sueldo</th>
            <th class="px-3 py-2 font-medium">Bonos</th><th class="px-3 py-2 font-medium">Descuentos</th><th class="px-3 py-2 font-medium">Detalle</th><th class="px-3 py-2 text-right font-medium">Líquido</th>
          </tr></thead>
          <tbody>
            <tr v-for="l in lineas" :key="l.id" class="border-b border-borde last:border-0">
              <td class="px-3 py-2"><span class="font-medium">{{ l.nombre }}</span><span v-if="l.cargo" class="block text-xs text-suave">{{ l.cargo }}</span></td>
              <td class="px-3 py-2 text-right">{{ l.dias }}</td>
              <td class="px-3 py-2 text-right">{{ bs(l.sueldo) }}</td>
              <template v-if="editable">
                <td class="px-2 py-1"><input v-model="l.bonos" inputmode="decimal" class="min-h-10 w-24 rounded-lg border border-borde bg-elevada px-2 text-right" :aria-label="`Bonos de ${l.nombre}`" /></td>
                <td class="px-2 py-1"><input v-model="l.descuentos" inputmode="decimal" class="min-h-10 w-24 rounded-lg border border-borde bg-elevada px-2 text-right" :aria-label="`Descuentos de ${l.nombre}`" /></td>
                <td class="px-2 py-1"><input v-model="l.detalle" maxlength="200" class="min-h-10 w-full min-w-32 rounded-lg border border-borde bg-elevada px-2" :aria-label="`Detalle de ${l.nombre}`" /></td>
              </template>
              <template v-else>
                <td class="px-3 py-2">{{ bs(l.bonos) }}</td><td class="px-3 py-2">{{ bs(l.descuentos) }}</td><td class="px-3 py-2 text-suave">{{ l.detalle }}</td>
              </template>
              <td class="px-3 py-2 text-right font-medium">{{ bs(liquido(l)) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="editable" class="text-xs text-suave">Guarde los cambios antes de pagar. Al pagarla sale como un gasto de sueldos en la contabilidad.</p>
    </div>
    <template #pie>
      <PcEliminar v-if="detalle" class="sm:mr-auto" clave="PLANILLAS" :id="detalle.id" :nombre="'la planilla'" @eliminado="dialogoVer = false; cargar()" />
      <PcBoton variante="secundario" @click="dialogoVer = false">Cerrar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoGenerar" titulo="Generar planilla">
    <form id="form-generar" class="space-y-4" @submit.prevent="generar">
      <PcSelect v-model="periodo" etiqueta="Mes" :opciones="meses" :buscable="false" requerido />
      <p class="text-sm text-suave">Incluye a todo el personal con pago que trabajó en ese mes: el sueldo o pago mensual, proporcional a los días; el pago por día, por los días de su horario en el mes.</p>
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoGenerar = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-generar" :cargando="guardando">Generar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoAnular" titulo="Anular planilla">
    <form id="form-anular-planilla" @submit.prevent="anular"><PcTextarea v-model="motivo" etiqueta="Motivo" requerido /></form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoAnular = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-anular-planilla" :cargando="guardando">Anular</PcBoton>
    </template>
  </PcDialog>

  <PcPagoGasto v-if="detalle" v-model="dialogoPago" :parametros="parametros" ruta="/personal/planillas" :datos="{ transaccion: 'PAGAR_PLANILLA', id: detalle.id }" monto-fijo
               :titulo="`Pagar la planilla de ${mesLargo(detalle.periodo)}`" :descripcion="`Total Bs ${bs(total)}`" nota="Se registra un gasto de sueldos por el total de la planilla." @registrado="recargar" />
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'periodo', titulo: 'Mes' },
  { campo: 'total', titulo: 'Total' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const parametros = ref({});
const planillas = ref([]);
const detalle = ref(null);
const lineas = ref([]);
const dialogoVer = ref(false);
const dialogoGenerar = ref(false);
const dialogoAnular = ref(false);
const dialogoPago = ref(false);
const periodo = ref(null);
const motivo = ref('');

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const mesLargo = (v) => { const t = new Date(`${String(v).slice(0, 7)}-15T12:00:00`).toLocaleDateString('es-BO', { month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1); };
const puede = (acciones, t) => (acciones ?? []).some((a) => a.transaccion === t);
const editable = computed(() => puede(detalle.value?.acciones, 'EDITAR_PLANILLA'));
const liquido = (l) => Number(l.sueldo) + Number(l.bonos || 0) - Number(l.descuentos || 0);
const total = computed(() => lineas.value.reduce((t, l) => t + liquido(l), 0));
const meses = computed(() => {
  const ini = String(parametros.value.periodo_minimo ?? '').slice(0, 10);
  const fin = String(parametros.value.periodo_maximo ?? '').slice(0, 10);
  const lista = [];
  if (!ini || !fin) return lista;
  let [y, m] = ini.split('-').map(Number);
  for (;;) {
    const iso = `${y}-${String(m).padStart(2, '0')}-01`;
    if (iso > fin) break;
    lista.push({ id: iso, nombre: mesLargo(iso) });
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return lista.reverse();
});

const cargar = () => ejecutar(async () => {
  [parametros.value, planillas.value] = await Promise.all([api.get('/personal/parametros'), api.get('/personal/planillas').then((r) => r.datos)]);
});
const abrirDetalle = async (id) => {
  detalle.value = await api.get(`/personal/planillas/${id}`);
  lineas.value = detalle.value.lineas.map((l) => ({ ...l, bonos: String(Number(l.bonos)), descuentos: String(Number(l.descuentos)), detalle: l.detalle ?? '' }));
};
const ver = (id) => ejecutar(async () => { detalle.value = null; dialogoVer.value = true; await abrirDetalle(id); });
const recargar = () => ejecutar(async () => { await abrirDetalle(detalle.value.id); planillas.value = (await api.get('/personal/planillas')).datos; });

const abrirGenerar = () => { periodo.value = meses.value[0]?.id ?? null; dialogoGenerar.value = true; };
const generar = () => ejecutarGuardado(async () => {
  const { mensaje, id } = await api.post('/personal/planillas', { transaccion: 'GENERAR_PLANILLA', periodo: periodo.value });
  toasts.exito(mensaje);
  dialogoGenerar.value = false;
  await cargar();
  await ver(id);
});
const guardarLineas = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/personal/planillas', { id: detalle.value.id, transaccion: 'EDITAR_PLANILLA', lineas: lineas.value.map((l) => ({ id: l.id, bonos: l.bonos, descuentos: l.descuentos, detalle: l.detalle })) });
  toasts.exito(mensaje);
  await recargar();
});
const pagar = () => { dialogoPago.value = true; };
const anular = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/personal/planillas', { id: detalle.value.id, transaccion: 'ANULAR_PLANILLA', motivo: motivo.value });
  toasts.exito(mensaje);
  dialogoAnular.value = false;
  motivo.value = '';
  await recargar();
});

onMounted(cargar);
</script>
