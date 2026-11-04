<template>
  <PcDialog v-model="abierto" :titulo="correccion?.puede_corregir ? 'Corregir cobro' : 'Pedir corrección al párroco'" ancho="amplio" formulario>
    <PcSkeleton v-if="!estado" class="h-40" />
    <form v-else :id="idFormulario" class="space-y-4" @submit.prevent="enviar">
      <p class="text-sm text-suave">
        {{ estado.concepto }} · recibo {{ cobro.numero }} · Bs {{ bs(cobro.monto) }} · {{ cobro.medio }}{{ cobro.referencia ? ` (ref. ${cobro.referencia})` : '' }} · {{ fechaCobro }}
      </p>
      <p v-if="!correccion.libre" class="rounded-xl bg-alerta/10 px-3 py-2.5 text-sm text-alerta">{{ correccion.del_dia ? 'La caja de este cobro ya se arqueó' : 'Este cobro es de otro día' }}: corregirlo afecta el arqueo.{{ correccion.puede_corregir ? '' : ' Primero debe autorizarlo el párroco; cuando lo haga, aquí mismo podrá corregirlo.' }}</p>
      <PcTextarea v-model="form.motivo" etiqueta="Motivo" :filas="2" :largo="300" ayuda="Qué estuvo mal" requerido />

      <template v-if="correccion.puede_corregir">
        <div class="grid gap-4 sm:grid-cols-2">
          <PcSelect v-model="form.medio" etiqueta="Medio de pago" :opciones="parametros.medios ?? []" :buscable="false" requerido />
          <PcInput v-if="medio?.requiere_referencia" v-model="form.referencia" etiqueta="Nº de referencia o comprobante" requerido />
        </div>

        <label class="flex min-h-11 items-center gap-3 font-medium"><input v-model="otroServicio" type="checkbox" class="size-5 accent-acento" />Se cobró a un servicio equivocado</label>
        <PcSelect v-if="otroServicio" v-model="form.servicio" etiqueta="Servicio correcto" :buscar="buscarServicios" ayuda="Persona o servicio sin cobrar" requerido />
        <label v-else-if="montoDistinto" class="flex min-h-11 items-center gap-3 font-medium"><input v-model="form.actualizar_monto" type="checkbox" class="size-5 accent-acento" />Dejar el monto vigente: Bs {{ bs(estado.monto) }}</label>
        <p v-if="!otroServicio" class="text-sm text-suave">El monto no se escribe: sale del arancel o de lo que autorizó el párroco. Para otro monto, antes pida el ajuste con "Pedir otro monto".</p>

        <PcSelect v-if="(parametros.talonarios ?? []).length > 1" v-model="form.id_talonario" etiqueta="Talonario del recibo nuevo" :opciones="parametros.talonarios" mostrar-descripcion :buscable="false" requerido />
        <PcInput v-if="talonario?.tipo === 'PREIMPRESO'" v-model="form.numero" etiqueta="Nº del recibo nuevo" modo-entrada="numeric" :ayuda="`Del ${rango(talonario)}`" requerido />
        <p v-else class="text-sm text-suave">Se genera un recibo nuevo automáticamente.</p>
        <p class="text-sm text-suave">El recibo {{ cobro.numero }} queda anulado y no se podrá volver a usar. El cobro conserva su fecha y su cajero.</p>
      </template>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="preparar" />
      <PcBoton variante="secundario" @click="abierto = false">Volver</PcBoton>
      <PcBoton tipo="submit" :form="idFormulario" :cargando="cargando" :deshabilitado="!estado">{{ correccion?.puede_corregir ? 'Corregir' : 'Enviar al párroco' }}</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref, useId, watch } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const abierto = defineModel({ type: Boolean, default: true });

const props = defineProps({
  origen: { type: String, required: true },
  idOrigen: { type: Number, required: true },
});
const emit = defineEmits(['listo']);

const idFormulario = `form-corregir-${useId()}`;
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();

const estado = ref(null);
const parametros = ref({});
const otroServicio = ref(false);
const form = reactive({ motivo: '', medio: null, referencia: '', actualizar_monto: false, servicio: null, id_talonario: null, numero: '' });

const cobro = computed(() => estado.value?.cobro ?? {});
const correccion = computed(() => estado.value?.correccion ?? null);
const medio = computed(() => (parametros.value.medios ?? []).find((m) => m.id === form.medio));
const talonario = computed(() => (parametros.value.talonarios ?? []).find((t) => t.id === form.id_talonario));
const montoDistinto = computed(() => estado.value?.monto > 0 && Number(estado.value.monto) !== Number(cobro.value.monto));
const fechaCobro = computed(() => (cobro.value.fecha ? new Date(cobro.value.fecha).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' }) : ''));

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rango = (t) => `${String(t.desde).padStart(t.digitos, '0')} al ${String(t.hasta).padStart(t.digitos, '0')}`;
const buscarServicios = async (t) => (await api.get(`/cobros/servicios?buscar=${encodeURIComponent(t)}`)).datos;

const preparar = () => {
  const lista = parametros.value.talonarios ?? [];
  otroServicio.value = false;
  Object.assign(form, { motivo: '', medio: cobro.value.id_medio ?? null, referencia: cobro.value.referencia ?? '', actualizar_monto: false, servicio: null, id_talonario: lista.length === 1 ? lista[0].id : null, numero: '' });
};

// El número sugerido cambia con el talonario; se puede corregir si la hoja se dañó.
watch(talonario, (t) => {
  form.numero = t?.tipo === 'PREIMPRESO' ? String(t.siguiente).padStart(t.digitos, '0') : '';
});

const enviar = () => ejecutar(async () => {
  const id_cobro = cobro.value.id_cobro;
  const { mensaje } = correccion.value.puede_corregir
    ? await api.post('/cobros', { ...form, servicio: otroServicio.value ? form.servicio : null, referencia: medio.value?.requiere_referencia ? form.referencia : '', transaccion: 'CORREGIR_COBRO', id_cobro })
    : await api.post('/cobros/correcciones', { transaccion: 'SOLICITAR_CORRECCION', id_cobro, motivo: form.motivo });
  toasts.exito(mensaje);
  abierto.value = false;
  emit('listo');
});

onMounted(() => ejecutar(async () => {
  const [e, p] = await Promise.all([api.get(`/cobros/estado/${props.origen}/${props.idOrigen}`), api.get('/cobros/parametros')]);
  estado.value = e;
  parametros.value = p;
  preparar();
}));
</script>
