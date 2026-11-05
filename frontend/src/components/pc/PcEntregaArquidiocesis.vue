<template>
  <PcDialog v-model="abierto" :titulo="titulo" :descripcion="`Pendiente: Bs ${bs(pendiente)}`">
    <form :id="idForm" class="space-y-4" @submit.prevent="registrar">
      <PcSelect v-model="form.id_cuenta" etiqueta="Sale de" :opciones="parametros.cuentas ?? []" :buscable="false" ayuda="Elija la caja o cuenta" requerido />
      <PcFecha v-model="form.fecha" etiqueta="Fecha" :minimo="fechaMinima" :maximo="hoy" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="form.id_medio" etiqueta="Medio" :opciones="parametros.medios ?? []" :buscable="false" :limpiable="false" requerido />
        <PcInput v-if="requiereReferencia" v-model="form.referencia" etiqueta="Nº de referencia" requerido />
      </div>
      <PcInput v-model="form.monto" etiqueta="Monto (Bs)" modo-entrada="decimal" patron="^[0-9]{1,10}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      <p class="text-sm text-suave">Se registra como gasto en la contabilidad. Si sale de varias cajas, registre una entrega por cada una.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="abierto = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" :form="idForm" icono="outbox" :cargando="cargando">Registrar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Entrega a la arquidiócesis de una colecta especial o del estipendio de un mes, desde una caja o cuenta.
import { computed, reactive, watch } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const abierto = defineModel({ type: Boolean, default: false });
const props = defineProps({
  parametros: { type: Object, required: true },
  concepto: { type: String, required: true }, // COLECTA o ESTIPENDIO
  idCampana: { type: Number, default: null },
  periodo: { type: String, default: null },
  pendiente: { type: [Number, String], default: 0 },
  titulo: { type: String, default: 'Registrar entrega' },
});
const emit = defineEmits(['registrada']);

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const idForm = `form-entrega-${Math.random().toString(36).slice(2, 8)}`;
const form = reactive({ id_cuenta: null, fecha: '', id_medio: null, referencia: '', monto: '' });

const hoy = computed(() => String(props.parametros.hoy ?? '').slice(0, 10));
const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const requiereReferencia = computed(() => Boolean((props.parametros.medios ?? []).find((m) => m.id === form.id_medio)?.requiere_referencia));
const fechaMinima = computed(() => {
  const c = (props.parametros.cuentas ?? []).find((x) => x.id === form.id_cuenta);
  return [c?.fecha_saldo, props.parametros.abierto_desde].filter(Boolean).map((f) => String(f).slice(0, 10)).sort().pop() ?? null;
});

const limpiar = () => {
  const cuentas = props.parametros.cuentas ?? [];
  Object.assign(form, {
    id_cuenta: cuentas.length === 1 ? cuentas[0].id : null,
    fecha: hoy.value,
    id_medio: (props.parametros.medios ?? [])[0]?.id ?? null,
    referencia: '',
    monto: Number(props.pendiente) > 0 ? String(Number(props.pendiente).toFixed(2)) : '',
  });
};
watch(abierto, (si) => { if (si) limpiar(); });

const registrar = () => ejecutar(async () => {
  const { mensaje } = await api.post('/arquidiocesis/entregas', {
    ...form, referencia: requiereReferencia.value ? form.referencia : '', transaccion: 'REGISTRAR_ENTREGA',
    concepto: props.concepto, id_campana: props.idCampana, periodo: props.periodo,
  });
  toasts.exito(mensaje);
  abierto.value = false;
  emit('registrada');
});
</script>
