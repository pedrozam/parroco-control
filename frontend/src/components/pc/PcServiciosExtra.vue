<template>
  <div>
    <ul v-if="extras.length" class="space-y-3">
      <li v-for="k in extras" :key="k.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
        <div class="flex flex-wrap items-start gap-2">
          <p class="min-w-0 flex-1"><span class="font-medium">{{ k.concepto }}</span>
            <span class="block text-xs text-suave"><template v-if="k.titular">{{ k.titular }} · </template>{{ k.parroquia }} · {{ dmy(k.fecha) }}</span></p>
          <span class="font-semibold tabular-nums">Bs {{ bs(k.monto) }}</span>
          <PcEstadoBadge :texto="k.estado_descripcion" :tono="k.estado_tono" />
        </div>
        <p v-if="k.en_mora" class="mt-2 rounded-xl bg-peligro/10 p-2 text-peligro">Acceso suspendido a los libros transcritos hasta que se pague la cuota vencida.</p>
        <p v-else-if="abierto(k) && k.estado === 'PENDIENTE'" class="mt-2 text-suave">
          Puede pagarlo hasta el {{ dmy(k.vence) }}. Si no, se suma solo a la mensualidad de esa fecha. Sin pagar, el acceso a los libros se suspende el {{ dmy(k.suspende_el) }}.</p>
        <p v-else-if="k.estado === 'CUOTAS_PEDIDAS'" class="mt-2 text-suave">Pidió pagarlo en {{ k.cuotas_pedidas }} cuotas; la empresa lo está revisando.</p>
        <p v-if="k.motivo && k.estado !== 'PAGADO'" class="mt-1 text-xs text-suave">Motivo: {{ k.motivo }}</p>
        <ul v-if="k.cuotas.length > 1" class="mt-2 divide-y divide-borde rounded-xl border border-borde">
          <li v-for="c in k.cuotas" :key="c.nro" class="flex flex-wrap items-center gap-2 px-3 py-2">
            <span class="min-w-0 flex-1">Cuota {{ c.nro }} · con la mensualidad del {{ dmy(c.vence) }}</span>
            <span class="tabular-nums">Bs {{ bs(c.monto) }}</span>
            <PcEstadoBadge :texto="c.estado === 'PAGADA' ? 'Pagada' : c.por_confirmar ? 'Por confirmar' : 'Por pagar'" :tono="c.estado === 'PAGADA' ? 'exito' : c.por_confirmar ? 'info' : 'alerta'" />
          </li>
        </ul>
        <div v-if="abierto(k)" class="mt-3 flex flex-wrap justify-end gap-2">
          <PcBoton v-if="puedePagar && !porConfirmar(k)" icono="payments" @click="$emit('pagar', k)">{{ k.cuotas.length > 1 ? 'Pagar la cuota que sigue' : 'Pagar ahora' }}</PcBoton>
          <PcAccionesWorkflow :acciones="k.acciones" @accion="(a) => abrir(k, a)" />
        </div>
      </li>
    </ul>
    <p v-else class="text-sm text-suave">No hay servicios extra.</p>

    <PcDialog v-model="dialogo" :titulo="accion?.descripcion ?? ''" formulario>
      <form id="form-extra" class="space-y-3" @submit.prevent="enviar">
        <template v-if="['PEDIR_CUOTAS', 'APROBAR_CUOTAS'].includes(accion?.transaccion)">
          <p class="text-sm text-suave">{{ accion.transaccion === 'PEDIR_CUOTAS'
            ? 'Cada cuota se suma a una mensualidad, desde la siguiente. La empresa debe aprobarlo.'
            : 'Se reparte lo que falta pagar en estas cuotas, una con cada mensualidad desde la siguiente.' }}</p>
          <PcInput v-model="form.cuotas" etiqueta="Cuotas" modo-entrada="numeric" patron="^[0-9]{1,2}$" mensaje-patron="Un número entero" requerido />
          <p v-if="actual && Number(form.cuotas) >= 2" class="text-sm">Unos Bs {{ bs((actual.monto - actual.pagado) / Number(form.cuotas)) }} por cuota.</p>
        </template>
        <PcTextarea v-else v-model="form.motivo" etiqueta="Motivo" :largo="300" requerido />
      </form>
      <template #pie>
        <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { cuotas: '', motivo: '' })" />
        <PcBoton variante="secundario" @click="dialogo = false">Volver</PcBoton>
        <PcBoton tipo="submit" form="form-extra" :cargando="cargando">{{ accion?.descripcion }}</PcBoton>
      </template>
    </PcDialog>
  </div>
</template>

<script setup>
// Servicios extra de la suscripción (transcripción): se pagan aparte o se suman a la mensualidad; también en cuotas.
import { reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const props = defineProps({
  extras: { type: Array, default: () => [] },
  ruta: { type: String, required: true }, // '/parroquia/suscripcion/extras' o '/empresa/cobro/extras'
  puedePagar: { type: Boolean, default: false },
  cuotasPorDefecto: { type: Number, default: 3 },
});
const emit = defineEmits(['pagar', 'cambio']);

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const dialogo = ref(false);
const actual = ref(null);
const accion = ref(null);
const form = reactive({ cuotas: '', motivo: '' });

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const abierto = (k) => !['PAGADO', 'ANULADO'].includes(k.estado);
const porConfirmar = (k) => k.cuotas.some((c) => c.por_confirmar);

const abrir = (k, a) => {
  actual.value = k;
  accion.value = a;
  Object.assign(form, { cuotas: String(a.transaccion === 'APROBAR_CUOTAS' ? k.cuotas_pedidas ?? props.cuotasPorDefecto : props.cuotasPorDefecto), motivo: '' });
  dialogo.value = true;
};

const enviar = () => ejecutar(async () => {
  const { mensaje } = await api.post(props.ruta, { id: actual.value.id, transaccion: accion.value.transaccion, cuotas: form.cuotas, motivo: form.motivo });
  toasts.exito(mensaje);
  dialogo.value = false;
  emit('cambio');
});
</script>
