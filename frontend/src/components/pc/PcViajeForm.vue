<template>
  <PcDialog v-model="abierto" :titulo="viaje ? 'Editar el viaje' : 'Nuevo viaje'" ancho="amplio" formulario>
    <form id="form-viaje" class="space-y-4" @submit.prevent="guardar">
      <PcInput v-model="form.titulo" etiqueta="Nombre del viaje" ayuda="Por ejemplo, Peregrinación al Santuario de Copacabana" requerido />
      <PcTextarea v-model="form.objetivo" etiqueta="Objetivo" :largo="2000" :filas="3" requerido />
      <PcTextarea v-model="form.condiciones" etiqueta="Condiciones" :largo="5000" :filas="4" ayuda="Requisitos, qué incluye, qué no incluye, política de pagos y devoluciones" />
      <PcTextarea v-model="form.descripcion" etiqueta="Presentación para la página" :largo="3000" :filas="3" ayuda="Opcional" />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="form.fecha_salida" etiqueta="Salida" :maximo="form.fecha_regreso || null" requerido />
        <PcFecha v-model="form.fecha_regreso" etiqueta="Regreso" :minimo="form.fecha_salida || null" requerido />
      </div>
      <fieldset class="space-y-3 rounded-2xl border border-borde p-4">
        <legend class="px-1 text-sm font-semibold">Inscripciones</legend>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcFecha v-model="form.inscripcion_desde" etiqueta="Desde" :maximo="form.inscripcion_hasta || null" ayuda="Opcional: sin fecha, desde que las abre" />
          <PcFecha v-model="form.inscripcion_hasta" etiqueta="Hasta" :minimo="form.inscripcion_desde || null" ayuda="Opcional: sin fecha, hasta que las cierra" />
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="form.cupo" etiqueta="Cupo" modo-entrada="numeric" patron="^[0-9]{1,5}$" mensaje-patron="De 1 a 10.000" ayuda="Opcional: sin cupo no hay límite" />
          <PcSelect v-model="form.id_moneda" etiqueta="Moneda de los precios" :opciones="monedas" :buscable="false" :limpiable="false" requerido />
        </div>
      </fieldset>
      <PcSelect v-if="(parametros.grupos ?? []).length" v-model="form.id_grupo" etiqueta="Grupo que lo organiza" :opciones="parametros.grupos" :buscable="false" ayuda="Opcional" />
      <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="form.publica" type="checkbox" class="size-5 accent-acento" />
        Publicar el viaje: tiene su página con inscripción en línea, ayuda y becas{{ parametros.es_movimiento ? '' : ', y aparece en la página de la parroquia' }}</label>
      <p class="-mt-2 text-xs" :class="form.publica && Number(parametros.costo_pagina) ? 'font-medium text-alerta' : 'text-suave'">{{ textoCostoPagina }}</p>
      <p v-if="!viaje" class="text-xs text-suave">Usted queda como organizador. El cobro del servicio empieza recién cuando abre las inscripciones.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="abierto = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-viaje" :cargando="cargando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, reactive, watch } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const abierto = defineModel({ type: Boolean, default: false });
const props = defineProps({ viaje: { type: Object, default: null }, parametros: { type: Object, default: () => ({}) } });
const emit = defineEmits(['guardado']);

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const form = reactive({});

const f = (v) => (v ? String(v).slice(0, 10) : '');
const monedas = computed(() => (props.parametros.monedas ?? []).map((m) => ({ id: m.id, nombre: `${m.nombre} (${m.simbolo})` })));
const bob = () => (props.parametros.monedas ?? []).find((m) => m.codigo === 'BOB')?.id ?? null;
const textoCostoPagina = computed(() => (Number(props.parametros.costo_pagina)
  ? `La página pública cuesta Bs ${Number(props.parametros.costo_pagina).toLocaleString('es-BO', { minimumFractionDigits: 2 })} al mes, sumados al cobro del viaje, mientras esté publicada y hasta que el viaje concluya.`
  : 'La página pública está incluida en su módulo de página web: no tiene costo adicional.'));
const vacio = () => ({ titulo: '', objetivo: '', condiciones: '', descripcion: '', fecha_salida: '', fecha_regreso: '', inscripcion_desde: '', inscripcion_hasta: '', cupo: '', id_moneda: bob(), id_grupo: null, publica: true });
const limpiar = () => Object.assign(form, vacio());
watch(abierto, (v) => {
  if (!v) return;
  const x = props.viaje;
  Object.assign(form, vacio(), x ? {
    titulo: x.titulo, objetivo: x.objetivo, condiciones: x.condiciones ?? '', descripcion: x.descripcion ?? '', fecha_salida: f(x.fecha_salida), fecha_regreso: f(x.fecha_regreso),
    inscripcion_desde: f(x.inscripcion_desde), inscripcion_hasta: f(x.inscripcion_hasta), cupo: x.cupo ? String(x.cupo) : '', id_moneda: x.id_moneda, id_grupo: x.id_grupo, publica: x.publica,
  } : {});
});

const guardar = () => ejecutar(async () => {
  const r = await api.post('/peregrinaciones', { ...form, id: props.viaje?.id ?? null, parte: 'DATOS', transaccion: props.viaje ? 'EDITAR_VIAJE' : 'CREAR_VIAJE' });
  toasts.exito(r.mensaje);
  emit('guardado', r.id);
  abierto.value = false;
});
</script>
