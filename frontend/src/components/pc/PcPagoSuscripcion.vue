<template>
  <PcDialog v-model="abierto" :titulo="extra ? 'Pagar el servicio extra' : empresa ? 'Registrar pago' : 'Pagar la suscripción'" ancho="amplio" formulario>
    <form id="form-pago-suscripcion" class="space-y-4" @submit.prevent="enviar">
      <PcSelect v-if="!extra" v-model="form.modalidad" etiqueta="Qué paga" :opciones="modalidades" :buscable="false" requerido />
      <PcSelect v-if="form.modalidad === 'MESES'" v-model="form.meses" etiqueta="Meses" :opciones="listaMeses" :buscable="false" requerido />

      <div v-if="resumen" class="rounded-xl bg-hover p-3 text-sm">
        <p class="flex justify-between gap-3"><span>{{ resumen.texto }}</span><span class="font-titulo text-lg font-semibold">Bs {{ bs(resumen.monto) }}</span></p>
        <p v-if="Number(resumen.extras)" class="mt-1 flex justify-between gap-3 text-suave"><span>Incluye los servicios extra que vencen</span><span>Bs {{ bs(resumen.extras) }}</span></p>
        <p v-if="!extra" class="mt-1 text-xs text-suave">Cubre del {{ dmy(cobro.desde) }} al {{ dmy(hasta) }} si se confirma hoy.</p>
      </div>

      <PcSelect v-model="form.id_cuenta_cobro" etiqueta="Cuenta a la que pagó" :opciones="cuentas" :buscable="false" :requerido="!empresa" />
      <div v-if="cuenta" class="flex flex-col items-center gap-3 rounded-xl border border-borde p-3 sm:flex-row sm:items-start">
        <img v-if="qr" :src="qr" alt="QR de la cuenta para pagar" class="size-44 shrink-0 rounded-lg bg-white object-contain p-1" />
        <dl class="grid gap-1 text-sm">
          <div><dt class="inline text-suave">Banco: </dt><dd class="inline font-medium">{{ cuenta.banco }}</dd></div>
          <div><dt class="inline text-suave">Titular: </dt><dd class="inline font-medium">{{ cuenta.titular }}</dd></div>
          <div><dt class="inline text-suave">Cuenta: </dt><dd class="inline font-medium">{{ cuenta.numero }}</dd></div>
          <p class="mt-1 text-xs text-suave">Pague el monto exacto desde su banco con el QR o por transferencia y guarde el comprobante.</p>
        </dl>
      </div>

      <PcInput v-model="form.referencia" etiqueta="Número de operación o referencia" ayuda="Opcional" />
      <label class="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-borde px-3 text-sm hover:bg-hover">
        <PcIcono nombre="upload_file" :tamano="20" class="text-acento" />
        <span class="min-w-0 flex-1 truncate">{{ archivo ? archivo.name : `Comprobante${empresa ? ' (opcional)' : ''}: PDF, JPG o PNG de hasta 5 MB` }}</span>
        <input type="file" accept=".pdf,.jpg,.jpeg,.png" class="sr-only" @change="elegir" />
      </label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="abierto = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-pago-suscripcion" :cargando="cargando">{{ empresa ? 'Registrar' : 'Enviar comprobante' }}</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Pago de una suscripción: el párroco envía su comprobante; la empresa registra un pago directo.
import { computed, reactive, ref, watch } from 'vue';
import { subirArchivo, urlArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const abierto = defineModel({ type: Boolean, default: false });
const props = defineProps({
  cobro: { type: Object, required: true },
  base: { type: String, required: true },
  empresa: { type: Boolean, default: false },
  extra: { type: Object, default: null }, // un servicio extra que se paga aparte
});
const emit = defineEmits(['enviado']);

const LIMITE = 5 * 1024 * 1024;
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const form = reactive({ modalidad: 'MESES', meses: 1, id_cuenta_cobro: null, referencia: '' });
const archivo = ref(null);
const qr = ref(null);

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const listaMeses = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, nombre: i ? `${i + 1} meses` : '1 mes' }));
const modalidades = computed(() => [
  { id: 'MESES', nombre: `Por meses (Bs ${bs(props.cobro.monto_mensual)} al mes)` },
  { id: 'ANUAL', nombre: `Un año (paga ${props.cobro.meses_anual} meses)` },
  ...(props.cobro.cuotas ? [{ id: 'CUOTA', nombre: `El año en 3 cuotas (cuota ${props.cobro.cuotas.cuota_nro} de 3)` }] : []),
]);
const cuentas = computed(() => props.cobro.cuentas.map((c) => ({ id: c.id, nombre: `${c.banco} · ${c.numero}` })));
const cuenta = computed(() => props.cobro.cuentas.find((c) => c.id === form.id_cuenta_cobro) ?? null);

// A una mensualidad se le suman los servicios extra que ya vencen; un servicio extra se paga solo.
const resumenBase = computed(() => {
  const c = props.cobro;
  if (props.extra) {
    const cuota = props.extra.cuotas.find((x) => x.estado === 'PENDIENTE' && !x.por_confirmar);
    return { texto: props.extra.cuotas.length > 1 ? `${props.extra.concepto}, cuota ${cuota?.nro}` : props.extra.concepto, monto: Number(cuota?.monto ?? 0), meses: 0 };
  }
  if (form.modalidad === 'MESES') return { texto: `${form.meses} ${form.meses === 1 ? 'mes' : 'meses'}`, monto: Number(c.monto_mensual) * form.meses, meses: form.meses };
  if (form.modalidad === 'ANUAL') return { texto: `Un año, ${12 - c.meses_anual} meses sin costo`, monto: c.monto_anual, meses: 12 };
  if (form.modalidad === 'CUOTA' && c.cuotas) {
    return { texto: `Cuota ${c.cuotas.cuota_nro} de 3 (${c.cuotas.montos.map(bs).join(' + ')}), cubre 4 meses`, monto: c.cuotas.monto, meses: 4 };
  }
  return null;
});
const resumen = computed(() => {
  const r = resumenBase.value;
  if (!r || props.extra) return r;
  const extras = Number(props.cobro.extras_a_sumar ?? 0);
  return { ...r, extras, monto: Number(r.monto) + extras };
});
const hasta = computed(() => {
  if (!resumen.value || !props.cobro.desde) return null;
  const d = new Date(`${String(props.cobro.desde).slice(0, 10)}T12:00:00`);
  d.setMonth(d.getMonth() + resumen.value.meses);
  d.setDate(d.getDate() - 1);
  return d.toLocaleDateString('en-CA');
});

watch(cuenta, async (c) => {
  if (qr.value) URL.revokeObjectURL(qr.value);
  qr.value = null;
  if (c?.tiene_qr) qr.value = await urlArchivo(`${props.base}/cuentas/${c.id}/qr`).catch(() => null);
});

const limpiar = () => {
  Object.assign(form, { modalidad: 'MESES', meses: 1, id_cuenta_cobro: props.cobro.cuentas.length === 1 ? props.cobro.cuentas[0].id : null, referencia: '' });
  archivo.value = null;
};
watch(abierto, (v) => { if (v) limpiar(); });

const elegir = (e) => {
  const a = e.target.files?.[0] ?? null;
  e.target.value = '';
  if (a && a.size > LIMITE) { toasts.error('El comprobante no puede pasar de 5 MB'); return; }
  archivo.value = a;
};

const enviar = () => ejecutar(async () => {
  if (!props.empresa && !archivo.value) { toasts.error('Suba el comprobante del pago'); return; }
  const p = new URLSearchParams({ modalidad: props.extra ? 'EXTRA' : form.modalidad, referencia: form.referencia });
  if (props.extra) p.set('id_cargo_extra', String(props.extra.id));
  if (!props.extra && form.modalidad === 'MESES') p.set('meses', String(form.meses));
  if (form.id_cuenta_cobro) p.set('id_cuenta_cobro', String(form.id_cuenta_cobro));
  if (props.empresa) p.set('id_suscripcion', String(props.cobro.id));
  const { mensaje } = await subirArchivo(`${props.base}/pagos?${p}`, archivo.value ?? new Blob([]), { tipo: 'application/octet-stream' });
  toasts.exito(mensaje);
  abierto.value = false;
  emit('enviado');
});
</script>
