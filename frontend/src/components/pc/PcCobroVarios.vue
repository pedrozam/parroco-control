<template>
  <!-- Cobra varios servicios del mismo origen (por ejemplo, las intenciones de un pedido) con un solo recibo. -->
  <PcDialog v-model="abierto" :titulo="titulo" ancho="amplio">
    <form :id="`form-cobro-varios-${uid}`" class="space-y-4" @submit.prevent="cobrar">
      <ul class="divide-y divide-borde rounded-2xl border border-borde">
        <li v-for="i in items" :key="i.id" class="flex items-start gap-3 px-4 py-3">
          <input v-model="elegidos" type="checkbox" :value="i.id" :disabled="!cobrable(i)" class="mt-1 size-5 shrink-0 accent-acento disabled:opacity-40"
            :aria-label="`Cobrar ${i.titulo}`" />
          <span class="min-w-0 flex-1">
            <span class="block font-medium">{{ i.titulo }}</span>
            <span v-if="i.detalle" class="block text-sm whitespace-pre-line text-suave">{{ i.detalle }}</span>
            <span v-if="!cobrable(i)" class="block text-sm" :class="i.cobro?.sin_configurar ? 'text-alerta' : 'text-suave'">{{ motivo(i) }}</span>
            <span v-else-if="i.cobro?.ajuste?.estado === 'SOLICITADO'" class="block text-sm text-alerta">Hay otro monto por autorizar: se cobra el del arancel.</span>
          </span>
          <span class="shrink-0 font-semibold whitespace-nowrap" :class="cobrable(i) ? '' : 'text-suave line-through'">Bs {{ bs(i.cobro?.cobro?.monto ?? i.cobro?.monto) }}</span>
        </li>
      </ul>
      <div class="flex items-baseline justify-between gap-3 rounded-2xl bg-elevada px-4 py-3">
        <span class="text-sm text-suave">{{ elegidos.length }} de {{ items.filter(cobrable).length }} por cobrar · un solo recibo</span>
        <span class="font-titulo text-2xl font-semibold">Bs {{ bs(total) }}</span>
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="form.medio" etiqueta="Medio de pago" :opciones="parametros.medios ?? []" :buscable="false" requerido />
        <PcInput v-if="medio?.requiere_referencia" v-model="form.referencia" etiqueta="Nº de referencia o comprobante" requerido />
        <PcSelect v-if="(parametros.talonarios ?? []).length > 1" v-model="form.id_talonario" etiqueta="Talonario" :opciones="parametros.talonarios" mostrar-descripcion :buscable="false" requerido />
        <PcInput v-if="talonario?.tipo === 'PREIMPRESO'" v-model="form.numero" etiqueta="Nº de recibo" modo-entrada="numeric" :ayuda="`Del ${rango(talonario)}`" requerido />
      </div>
      <p v-if="!(parametros.talonarios ?? []).length" class="text-sm text-suave">Se emitirá un recibo automático de la parroquia.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="preparar" />
      <PcBoton variante="secundario" @click="abierto = false">{{ items.some(cobrable) ? 'Cobrar después' : 'Cerrar' }}</PcBoton>
      <PcBoton tipo="submit" :form="`form-cobro-varios-${uid}`" icono="point_of_sale" :cargando="cargando" :deshabilitado="!elegidos.length">Cobrar Bs {{ bs(total) }}</PcBoton>
    </template>
  </PcDialog>
  <PcImprimirRecibo v-model="recibo" />
</template>

<script setup>
import { computed, reactive, ref, useId, watch } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const abierto = defineModel({ type: Boolean, default: false });
const props = defineProps({
  origen: { type: String, required: true },
  // Cada uno: { id, titulo, detalle, cobro } donde cobro es el estado que da /cobros/estado (f_estado_cobro).
  items: { type: Array, required: true },
  titulo: { type: String, default: 'Cobrar con un solo recibo' },
  // Lo que el fiel indicó al pedir desde la página: medio (código del clasificador) y número de operación.
  medioSugerido: { type: String, default: null },
  referenciaSugerida: { type: String, default: null },
});
const emit = defineEmits(['cambio']);

const uid = useId();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const parametros = ref({});
const elegidos = ref([]);
const form = reactive({ medio: null, referencia: '', id_talonario: null, numero: '' });
const recibo = ref(null);

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cobrable = (i) => Boolean(i.cobro?.puede_cobrar);
const motivo = (i) => {
  const c = i.cobro;
  if (c?.cobro) return `Ya cobrado, recibo ${c.cobro.numero}`;
  if (c?.sin_configurar) return 'Sin monto en Aranceles: el párroco debe definirlo';
  if (c?.exonerado) return 'Exonerado por el párroco';
  if (c?.no_cobra) return 'No se cobra';
  return 'No se puede cobrar';
};
const total = computed(() => props.items.filter((i) => elegidos.value.includes(i.id)).reduce((s, i) => s + Number(i.cobro?.monto ?? 0), 0));
const medio = computed(() => (parametros.value.medios ?? []).find((m) => m.id === form.medio));
const talonario = computed(() => (parametros.value.talonarios ?? []).find((t) => t.id === form.id_talonario));
const rango = (t) => `${String(t.desde).padStart(t.digitos, '0')} al ${String(t.hasta).padStart(t.digitos, '0')}`;

const preparar = () => ejecutar(async () => {
  parametros.value = await api.get('/cobros/parametros');
  const lista = parametros.value.talonarios;
  elegidos.value = props.items.filter(cobrable).map((i) => i.id);
  const sugerido = props.medioSugerido ? parametros.value.medios.find((m) => m.codigo === props.medioSugerido) : null;
  Object.assign(form, { medio: sugerido?.id ?? parametros.value.medios[0]?.id ?? null, referencia: sugerido ? (props.referenciaSugerida ?? '') : '', id_talonario: lista.length === 1 ? lista[0].id : null, numero: '' });
});

watch(abierto, (v) => { if (v) preparar(); }, { immediate: true });
watch(talonario, (t) => {
  form.numero = t?.tipo === 'PREIMPRESO' ? String(t.siguiente).padStart(t.digitos, '0') : '';
});

const cobrar = () => ejecutar(async () => {
  const { mensaje, id } = await api.post('/cobros', { ...form, transaccion: 'REGISTRAR_COBRO', origen: props.origen, ids: elegidos.value });
  toasts.exito(mensaje);
  abierto.value = false;
  emit('cambio');
  // El recibo automático se imprime desde aquí; el preimpreso ya está en papel.
  if (!talonario.value || talonario.value.tipo === 'AUTOMATICO') recibo.value = `/cobros/${id}/comprobante`;
});
</script>
