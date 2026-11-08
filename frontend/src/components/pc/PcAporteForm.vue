<template>
  <form :id="idForm" class="space-y-4" @submit.prevent="enviar">
    <PcSelect v-model="form.id_cuenta" etiqueta="Cuenta a la que depositó" :opciones="cuentas.map((c) => ({ id: c.id, nombre: c.nombre, descripcion: c.moneda }))" :buscable="false" requerido />
    <div v-if="cuenta" class="flex flex-col items-center gap-3 rounded-xl border border-borde p-3 sm:flex-row sm:items-start">
      <img v-if="qr" :src="qr" alt="QR de la cuenta para depositar" class="size-44 shrink-0 rounded-lg bg-white object-contain p-1" />
      <dl class="grid gap-1 text-sm">
        <div v-if="cuenta.banco"><dt class="inline text-suave">Banco: </dt><dd class="inline font-medium">{{ cuenta.banco }}</dd></div>
        <div v-if="cuenta.titular"><dt class="inline text-suave">A nombre de: </dt><dd class="inline font-medium">{{ cuenta.titular }}</dd></div>
        <div v-if="cuenta.numero"><dt class="inline text-suave">Cuenta: </dt><dd class="inline font-medium">{{ cuenta.numero }}</dd></div>
      </dl>
    </div>
    <PcInput v-model="form.monto" :etiqueta="`Monto que depositó${cuenta ? ` (${cuenta.moneda})` : ''}`" modo-entrada="decimal" patron="^[0-9]{1,9}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
    <div class="grid gap-4 sm:grid-cols-2">
      <PcInput v-model="form.nombre" etiqueta="Su nombre" requerido />
      <PcInput v-if="conCorreo" v-model="form.correo" etiqueta="Su correo" tipo="email" ayuda="Para avisarle cuando se confirme" requerido />
    </div>
    <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="form.anonimo" type="checkbox" class="size-5 accent-acento" />{{ textoAnonimo }}</label>
    <PcArchivo v-model="archivo" etiqueta="Comprobante del depósito: foto o PDF de hasta 5 MB" />
  </form>
</template>

<script setup>
// Formulario de un aporte (ayuda o beca): cuenta con su QR, monto, nombre y comprobante.
import { computed, reactive, ref, watch } from 'vue';
import { subirArchivo, urlArchivo } from '@/services/api';
import { useToasts } from '@/stores/toasts';

const props = defineProps({
  idForm: { type: String, required: true },
  cuentas: { type: Array, default: () => [] },
  urlQr: { type: Function, required: true },
  ruta: { type: String, required: true },
  conCorreo: { type: Boolean, default: false },
  textoAnonimo: { type: String, default: 'No mostrar mi nombre a la persona ni publicarlo' },
});
const emit = defineEmits(['enviado']);
const toasts = useToasts();
const form = reactive({ id_cuenta: props.cuentas.length === 1 ? props.cuentas[0].id : null, monto: '', nombre: '', correo: '', anonimo: false });
const archivo = ref(null);
const qr = ref(null);
const cuenta = computed(() => props.cuentas.find((c) => c.id === form.id_cuenta) ?? null);

watch(cuenta, async (c) => {
  if (qr.value) URL.revokeObjectURL(qr.value);
  qr.value = null;
  if (c?.tiene_qr) qr.value = await urlArchivo(props.urlQr(c.id)).catch(() => null);
}, { immediate: true });

const enviar = async () => {
  if (!archivo.value) { toasts.error('Suba el comprobante del depósito'); return; }
  try {
    const p = new URLSearchParams({ cuenta: String(form.id_cuenta ?? ''), monto: form.monto, nombre: form.nombre, correo: form.correo, anonimo: String(form.anonimo) });
    const r = await subirArchivo(`${props.ruta}?${p}`, archivo.value, { tipo: 'application/octet-stream' });
    emit('enviado', r.mensaje);
  } catch (e) {
    toasts.error(e.message);
  }
};
</script>
