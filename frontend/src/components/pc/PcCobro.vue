<template>
  <div class="space-y-3 rounded-2xl border border-borde bg-superficie p-4">
    <PcSkeleton v-if="!estado" class="h-16" />
    <template v-else>
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p class="text-xs font-medium tracking-wide text-suave uppercase">{{ estado.cobro ? 'Cobrado' : 'A cobrar' }}</p>
          <p v-if="estado.sin_configurar" class="mt-1 text-sm font-semibold text-alerta">Sin monto en Aranceles: no se puede cobrar hasta que el párroco lo defina.</p>
          <PcIrModulo v-if="estado.sin_configurar" ruta="/parroquia/aranceles" texto="Definir el arancel" modulo="Configuración" />
          <p v-else-if="estado.no_cobra" class="mt-1 text-lg font-semibold">No se cobra por este servicio</p>
          <p v-else-if="estado.exonerado" class="mt-1 text-lg font-semibold">Exonerado por el párroco</p>
          <p v-else class="mt-1 font-titulo text-3xl font-semibold">Bs {{ bs(estado.cobro?.monto ?? estado.monto) }}</p>
          <p v-if="estado.ajuste?.estado === 'APROBADO' && !estado.exonerado" class="text-sm text-suave">Arancel Bs {{ bs(estado.monto_arancel) }}; autorizado por el párroco: {{ estado.ajuste.motivo }}</p>
          <p v-if="estado.ajuste?.estado === 'SOLICITADO'" class="mt-1 text-sm text-alerta">Por autorizar: Bs {{ bs(estado.ajuste.monto) }}. {{ estado.ajuste.motivo }}</p>
          <p v-if="estado.cobro" class="mt-1 text-sm text-suave">Recibo {{ estado.cobro.numero }} · {{ estado.cobro.medio }}{{ estado.cobro.referencia ? ` (ref. ${estado.cobro.referencia})` : '' }}</p>
          <p v-if="estado.cobro && estado.monto > 0 && Number(estado.monto) !== Number(estado.cobro.monto)" class="text-sm text-alerta">El monto vigente es Bs {{ bs(estado.monto) }}: corrija el cobro para aplicarlo.</p>
          <p v-if="correccion?.reiniciado" class="text-sm text-suave">Es anterior al reinicio de la contabilidad: ya no se puede corregir.</p>
          <p v-if="correccion?.pedido?.estado === 'SOLICITADA'" class="text-sm text-alerta">Corrección por autorizar: {{ correccion.pedido.motivo }}</p>
          <p v-if="correccion?.pedido?.estado === 'AUTORIZADA'" class="text-sm text-suave">Corrección autorizada por el párroco: {{ correccion.pedido.motivo }}</p>
          <p v-if="correccion?.pedido?.estado === 'RECHAZADA'" class="text-sm text-suave">El párroco rechazó la corrección: {{ correccion.pedido.motivo }}</p>
          <p v-for="r in estado.cobro?.recibos_anulados ?? []" :key="r.numero" class="text-sm text-suave">Reemplaza al recibo {{ r.numero }}: {{ r.motivo }}</p>
        </div>
        <PcEstadoBadge v-if="estado.cobro" texto="Cobrado" tono="exito" />
      </div>
      <div class="flex flex-wrap gap-2">
        <PcBoton v-if="estado.puede_cobrar" icono="point_of_sale" @click="abrirCobro">Registrar cobro</PcBoton>
        <PcBoton v-if="estado.puede_ajustar" variante="secundario" icono="request_quote" @click="abrirAjuste">Pedir otro monto</PcBoton>
        <PcBoton v-if="estado.puede_fijar" variante="secundario" icono="gavel" @click="abrirAjuste">Fijar monto</PcBoton>
        <PcBoton v-if="estado.cobro?.talonario === 'AUTOMATICO'" variante="secundario" icono="print" @click="imprimir">Imprimir comprobante</PcBoton>
        <PcBoton v-if="correccion?.puede_corregir" variante="secundario" icono="edit_note" @click="cambiando = true">Corregir cobro</PcBoton>
        <PcBoton v-else-if="correccion?.puede_pedir" variante="secundario" icono="send" @click="cambiando = true">Pedir corrección</PcBoton>
      </div>
    </template>

    <PcDialog v-model="cobrando" titulo="Registrar cobro">
      <form :id="`form-cobro-${uid}`" class="space-y-4" @submit.prevent="cobrar">
        <p class="font-titulo text-2xl font-semibold">Bs {{ bs(estado?.monto) }}</p>
        <PcSelect v-model="form.medio" etiqueta="Medio de pago" :opciones="parametros.medios ?? []" :buscable="false" requerido />
        <PcInput v-if="medio?.requiere_referencia" v-model="form.referencia" etiqueta="Nº de referencia o comprobante" requerido />
        <PcSelect v-if="(parametros.talonarios ?? []).length > 1" v-model="form.id_talonario" etiqueta="Talonario" :opciones="parametros.talonarios" mostrar-descripcion :buscable="false" requerido />
        <PcInput v-if="talonario?.tipo === 'PREIMPRESO'" v-model="form.numero" etiqueta="Nº de recibo" modo-entrada="numeric" :ayuda="`Del ${rango(talonario)}`" requerido />
        <p v-if="!(parametros.talonarios ?? []).length" class="text-sm text-suave">Se emitirá un recibo automático de la parroquia.</p>
      </form>
      <template #pie>
        <PcBotonLimpiar class="sm:mr-auto" @click="abrirCobro" />
        <PcBoton variante="secundario" @click="cobrando = false">Cancelar</PcBoton>
        <PcBoton tipo="submit" :form="`form-cobro-${uid}`" :cargando="cargando">Cobrar</PcBoton>
      </template>
    </PcDialog>

    <PcDialog v-model="ajustando" :titulo="estado?.puede_fijar ? 'Fijar monto' : 'Pedir otro monto'">
      <form :id="`form-ajuste-${uid}`" class="space-y-4" @submit.prevent="ajustar">
        <p class="text-sm text-suave">El arancel es Bs {{ bs(estado?.monto_arancel) }}.{{ estado?.cobro ? ' Ya se cobró: para aplicar el monto nuevo, luego corrija el cobro.' : ' Para exonerar, indique 0.' }}{{ estado?.puede_fijar ? '' : ' El párroco debe autorizarlo.' }}</p>
        <PcInput v-model="formAjuste.monto" etiqueta="Monto (Bs)" modo-entrada="decimal" patron="^[0-9]{1,7}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
        <PcTextarea v-model="formAjuste.motivo" etiqueta="Motivo" :filas="2" :largo="300" requerido />
      </form>
      <template #pie>
        <PcBotonLimpiar class="sm:mr-auto" @click="abrirAjuste" />
        <PcBoton variante="secundario" @click="ajustando = false">Cancelar</PcBoton>
        <PcBoton tipo="submit" :form="`form-ajuste-${uid}`" :cargando="cargando">{{ estado?.puede_fijar ? 'Fijar' : 'Enviar al párroco' }}</PcBoton>
      </template>
    </PcDialog>

    <PcCorregirCobro v-if="cambiando" :origen="origen" :id-origen="idOrigen" @update:model-value="cambiando = false" @listo="alCambiar" />
    <PcImprimirRecibo v-model="recibo" />
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, useId, watch } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const props = defineProps({
  origen: { type: String, required: true },
  idOrigen: { type: Number, required: true },
  // Lo que el fiel indicó al pedir desde la página: medio (código del clasificador) y número de operación.
  medioSugerido: { type: String, default: null },
  referenciaSugerida: { type: String, default: null },
});
const emit = defineEmits(['cambio']);

const uid = useId();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();

const estado = ref(null);
const parametros = ref({});
const cobrando = ref(false);
const ajustando = ref(false);
const cambiando = ref(false);
const form = reactive({ medio: null, referencia: '', id_talonario: null, numero: '' });
const formAjuste = reactive({ monto: '', motivo: '' });

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const correccion = computed(() => estado.value?.correccion ?? null);
const medio = computed(() => (parametros.value.medios ?? []).find((m) => m.id === form.medio));
const talonario = computed(() => (parametros.value.talonarios ?? []).find((t) => t.id === form.id_talonario));
const rango = (t) => `${String(t.desde).padStart(t.digitos, '0')} al ${String(t.hasta).padStart(t.digitos, '0')}`;

const cargar = async () => {
  estado.value = await api.get(`/cobros/estado/${props.origen}/${props.idOrigen}`);
};

const abrirCobro = async () => {
  parametros.value = await api.get('/cobros/parametros');
  const lista = parametros.value.talonarios;
  const sugerido = props.medioSugerido ? parametros.value.medios.find((m) => m.codigo === props.medioSugerido) : null;
  Object.assign(form, { medio: sugerido?.id ?? parametros.value.medios[0]?.id ?? null, referencia: sugerido ? (props.referenciaSugerida ?? '') : '', id_talonario: lista.length === 1 ? lista[0].id : null, numero: '' });
  cobrando.value = true;
};

// El número sugerido cambia con el talonario; quien cobra puede corregirlo si la hoja se dañó.
watch(talonario, (t) => {
  form.numero = t?.tipo === 'PREIMPRESO' ? String(t.siguiente).padStart(t.digitos, '0') : '';
});

const abrirAjuste = () => {
  Object.assign(formAjuste, { monto: '', motivo: '' });
  ajustando.value = true;
};

const terminar = async (mensaje) => {
  toasts.exito(mensaje);
  cobrando.value = ajustando.value = false;
  await cargar();
  emit('cambio');
};

const cobrar = () => ejecutar(async () => {
  const { mensaje } = await api.post('/cobros', { ...form, transaccion: 'REGISTRAR_COBRO', origen: props.origen, id_origen: props.idOrigen });
  await terminar(mensaje);
});

const ajustar = () => ejecutar(async () => {
  const { mensaje } = await api.post('/cobros/ajustes', {
    ...formAjuste, transaccion: estado.value.puede_fijar ? 'FIJAR_MONTO' : 'SOLICITAR_AJUSTE', origen: props.origen, id_origen: props.idOrigen,
  });
  await terminar(mensaje);
});

const alCambiar = () => ejecutar(async () => {
  await cargar();
  emit('cambio');
});

// Se elige el tamaño de hoja y las firmas en PcImprimirRecibo.
const recibo = ref(null);
const imprimir = () => { recibo.value = `/cobros/${estado.value.cobro.id_cobro}/comprobante`; };

onMounted(() => ejecutar(cargar));
watch(() => props.idOrigen, () => ejecutar(cargar));
</script>
