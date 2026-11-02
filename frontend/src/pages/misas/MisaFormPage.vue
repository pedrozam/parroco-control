<template>
  <PcPageHeader :titulo="esNueva ? 'Programar misa' : 'Misa'" :descripcion="misa ? `${misa.estado_descripcion}${misa.motivo ? ` · ${misa.motivo}` : ''}` : null">
    <PcBoton v-if="misa?.intenciones.length" variante="secundario" icono="print" class="print:hidden" @click="imprimir">Imprimir intenciones</PcBoton>
    <a v-if="misa?.intenciones.length && misa.celular_celebrante" :href="enlaceWhatsapp" target="_blank" rel="noopener"
      class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-borde bg-elevada px-4 text-sm font-semibold hover:bg-hover print:hidden">
      <PcIcono nombre="share" :tamano="18" />Enviar al celebrante
    </a>
  </PcPageHeader>

  <PcSkeleton v-if="!listo" class="h-96" />
  <div v-else class="max-w-3xl space-y-8">
    <form class="space-y-4 print:hidden" @submit.prevent="ejecutarAccion(accionPrincipal)">
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelectClasificador v-model="form.tipo_misa" grupo="TIPO_MISA" etiqueta="Tipo de misa" requerido />
        <PcInput v-model="form.descripcion" etiqueta="Descripción" ayuda="Por ejemplo, Fiesta patronal" />
      </div>
      <div class="grid gap-4 sm:grid-cols-3">
        <PcFecha v-model="form.fecha" etiqueta="Fecha" :minimo="minimoFecha" :maximo="fecha(parametros.fecha_maxima)" requerido />
        <PcInput v-model="form.hora" etiqueta="Hora" tipo="time" requerido />
        <PcInput v-model="form.duracion_min" etiqueta="Duración (min)" tipo="number" requerido />
      </div>
      <label class="flex min-h-11 items-center gap-3 font-medium"><input v-model="form.fuera_templo" type="checkbox" class="size-5 accent-acento" />Fuera del templo</label>
      <template v-if="form.fuera_templo">
        <PcInput v-model="form.direccion" etiqueta="Dirección" requerido />
        <PcInput v-model="form.mapa_url" etiqueta="Enlace de Maps" />
        <label class="flex min-h-11 items-center gap-3 font-medium"><input v-model="form.recogen_celebrante" type="checkbox" class="size-5 accent-acento" />Vendrán a recoger al celebrante</label>
      </template>
      <PcSelect v-else v-model="form.id_templo" etiqueta="Templo" :opciones="parametros.templos ?? []" mostrar-descripcion :buscable="false" requerido />
      <div class="flex flex-wrap items-end gap-2">
        <PcSelect v-model="form.id_clero" class="min-w-64 flex-1" etiqueta="Celebrante" :opciones="opcionesCelebrante" mostrar-descripcion limpiable :buscable="false" />
        <PcBoton variante="secundario" icono="auto_awesome" :cargando="proponiendo" @click="proponer">Proponer</PcBoton>
      </div>
      <p v-if="propuestos !== null" class="text-sm text-suave">
        {{ propuestos.length ? `Libres a esa hora: ${propuestos.map((p) => `${p.nombre} (${p.descripcion})`).join(', ')}.` : 'Ningún sacerdote está libre a esa hora.' }}
      </p>
      <PcTextarea v-model="form.notas" etiqueta="Notas" :filas="2" />
      <div class="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
        <PcBoton v-for="a in secundarias" :key="a.transaccion" :variante="a.transaccion === 'CANCELAR_MISA' ? 'peligro' : 'secundario'" :icono="a.icono" :cargando="guardando" @click="ejecutarAccion(a)">{{ a.descripcion }}</PcBoton>
        <PcBoton v-if="accionPrincipal" tipo="submit" :icono="accionPrincipal.icono" :cargando="guardando">{{ accionPrincipal.descripcion }}</PcBoton>
      </div>
      <p v-if="misa?.colecta !== null && misa?.colecta !== undefined" class="text-sm">Colecta registrada: <span class="font-semibold">Bs {{ bs(misa.colecta) }}</span></p>
    </form>

    <section v-if="misa" class="space-y-3">
      <div class="flex items-center justify-between gap-3 print:hidden">
        <h2 class="text-lg font-semibold">Intenciones ({{ misa.intenciones.length }}) · Bs {{ bs(totalOfrendas) }}</h2>
        <PcBoton v-if="misa.puede_intenciones && (misa.varias_intenciones || !misa.intenciones.length)" icono="add" @click="abrirIntencion(null)">Agregar intención</PcBoton>
      </div>
      <div class="hidden print:block">
        <h1 class="text-xl font-semibold">Intenciones · {{ nombreDia(misa.fecha) }}, {{ misa.hora.slice(0, 5) }}</h1>
        <p>{{ misa.fuera_templo ? misa.direccion : misa.templo }} · {{ misa.celebrante ?? '' }}</p>
      </div>
      <p v-if="!misa.intenciones.length" class="text-sm text-suave">Todavía no hay intenciones.</p>
      <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie print:border-0">
        <li v-for="(i, n) in misa.intenciones" :key="i.id_intencion" class="flex flex-wrap items-start gap-3 px-4 py-3">
          <div class="min-w-0 flex-1">
            <p><span class="font-semibold">{{ n + 1 }}. {{ i.tipo_nombre }}:</span> {{ i.nombres }}</p>
            <p class="text-sm text-suave print:hidden">
              {{ i.solicitante ? `Pide ${i.solicitante}` : '' }}{{ i.celular ? ` · ${i.celular}` : '' }} · Bs {{ bs(i.ofrenda ?? 0) }} {{ i.pagado ? '· pagado' : '· pendiente' }}{{ i.recibo ? ` · recibo ${i.recibo}` : '' }}
            </p>
          </div>
          <PcAccionesWorkflow class="print:hidden" :acciones="i.acciones" @accion="(a) => accionIntencion(i, a)" />
        </li>
      </ul>
    </section>
  </div>

  <PcDialog v-model="dialogoIntencion" :titulo="formIntencion.id_intencion ? 'Editar intención' : 'Agregar intención'">
    <form id="form-intencion" class="space-y-4" @submit.prevent="guardarIntencion">
      <PcSelectClasificador v-model="formIntencion.tipo" grupo="TIPO_INTENCION" etiqueta="Tipo" requerido />
      <PcTextarea v-model="formIntencion.nombres" etiqueta="Por quién se ofrece" :filas="2" requerido />
      <PcInput v-if="misa?.varias_intenciones" v-model="formIntencion.cantidad" etiqueta="Cantidad de nombres" tipo="number" ayuda="Para calcular la ofrenda de la misa comunitaria" />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="formIntencion.solicitante" etiqueta="Solicitante" />
        <PcInput v-model="formIntencion.celular" etiqueta="Celular" tipo="tel" />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="formIntencion.ofrenda" etiqueta="Ofrenda (Bs)" tipo="number" ayuda="Vacío: según los aranceles" />
        <PcInput v-model="formIntencion.recibo" etiqueta="Nº de recibo" />
      </div>
      <label class="flex min-h-11 items-center gap-3 font-medium"><input v-model="formIntencion.pagado" type="checkbox" class="size-5 accent-acento" />Pagado</label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formIntencion, INTENCION_VACIA, { id_intencion: formIntencion.id_intencion })" />
      <PcBoton variante="secundario" @click="dialogoIntencion = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-intencion" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoDato" :titulo="accionActual?.transaccion === 'REGISTRAR_COLECTA' ? 'Registrar colecta' : accionActual?.transaccion === 'CANCELAR_MISA' ? 'Cancelar misa' : 'Marcar celebrada'">
    <PcInput v-if="accionActual?.transaccion === 'REGISTRAR_COLECTA'" v-model="dato" etiqueta="Monto de la colecta (Bs)" tipo="number" requerido />
    <PcTextarea v-else-if="accionActual?.transaccion === 'CANCELAR_MISA'" v-model="dato" etiqueta="Motivo" :filas="2" requerido />
    <PcSelect v-else v-model="dato" etiqueta="¿Quién la celebró?" :opciones="parametros.celebrantes ?? []" :buscable="false" requerido />
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoDato = false">Volver</PcBoton>
      <PcBoton :variante="accionActual?.transaccion === 'CANCELAR_MISA' ? 'peligro' : 'primario'" :cargando="guardando" @click="confirmarDato">Confirmar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const INTENCION_VACIA = { id_intencion: null, tipo: null, nombres: '', cantidad: '1', solicitante: '', celular: '', ofrenda: '', recibo: '', pagado: false };
const AVANCE = ['PROGRAMAR_MISA', 'EDITAR_MISA', 'REGISTRAR_COLECTA'];

const route = useRoute();
const router = useRouter();
const toasts = useToasts();
const { cargando: guardando, ejecutar } = useCarga();
const { cargando: proponiendo, ejecutar: ejecutarPropuesta } = useCarga();

const listo = ref(false);
const parametros = ref({});
const misa = ref(null);
const form = reactive({});
const propuestos = ref(null);
const dialogoIntencion = ref(false);
const formIntencion = reactive({ ...INTENCION_VACIA });
const dialogoDato = ref(false);
const accionActual = ref(null);
const dato = ref('');

const esNueva = computed(() => route.params.id === 'nueva');
const fecha = (v) => (v ? String(v).slice(0, 10) : '');
const bs = (v) => Number(v).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nombreDia = (v) => new Date(`${fecha(v)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' });
const hoy = computed(() => fecha(parametros.value.hoy));
const minimoFecha = computed(() => (misa.value && fecha(misa.value.fecha) < hoy.value ? fecha(misa.value.fecha) : hoy.value));
const totalOfrendas = computed(() => (misa.value?.intenciones ?? []).reduce((s, i) => s + Number(i.ofrenda ?? 0), 0));
const opcionesCelebrante = computed(() => {
  const libres = new Set((propuestos.value ?? []).map((p) => p.id));
  return (parametros.value.celebrantes ?? []).map((c) => ({ ...c, descripcion: propuestos.value && libres.has(c.id) ? `${c.descripcion} · libre` : c.descripcion }));
});

const acciones = computed(() => (esNueva.value ? (parametros.value.acciones ?? []).filter((a) => a.transaccion === 'PROGRAMAR_MISA') : misa.value?.acciones ?? []));
const accionPrincipal = computed(() => AVANCE.map((t) => acciones.value.find((a) => a.transaccion === t && t !== 'REGISTRAR_COLECTA')).find(Boolean) ?? null);
const secundarias = computed(() => acciones.value.filter((a) => a !== accionPrincipal.value));

const enlaceWhatsapp = computed(() => {
  const m = misa.value;
  const lineas = [`*Intenciones · ${nombreDia(m.fecha)}, ${m.hora.slice(0, 5)}*`, m.fuera_templo ? m.direccion : m.templo, ''];
  m.intenciones.forEach((i, n) => lineas.push(`${n + 1}. ${i.tipo_nombre}: ${i.nombres}`));
  return `https://wa.me/591${m.celular_celebrante}?text=${encodeURIComponent(lineas.join('\n'))}`;
});

const llenar = (m) => Object.assign(form, m ? {
  tipo_misa: m.tipo_misa, descripcion: m.descripcion ?? '', fecha: fecha(m.fecha), hora: m.hora.slice(0, 5), duracion_min: String(m.duracion_min),
  fuera_templo: m.fuera_templo, direccion: m.direccion ?? '', mapa_url: m.mapa_url ?? '', recogen_celebrante: m.recogen_celebrante,
  id_templo: m.id_templo, id_clero: m.id_clero, notas: m.notas ?? '',
} : {
  tipo_misa: null, descripcion: '', fecha: '', hora: '', duracion_min: String(parametros.value.duracion ?? 60), fuera_templo: false, direccion: '',
  mapa_url: '', recogen_celebrante: false, id_templo: parametros.value.templos?.find((t) => t.principal)?.id ?? null, id_clero: null, notas: '',
});

const limpiar = () => { llenar(esNueva.value ? null : misa.value); propuestos.value = null; };

const cargarMisa = async () => {
  misa.value = await api.get(`/misas/${route.params.id}`);
  llenar(misa.value);
};

const proponer = () => ejecutarPropuesta(async () => {
  if (!form.fecha || !form.hora) { toasts.error('Indique primero fecha y hora'); return; }
  const q = new URLSearchParams({ fecha: form.fecha, hora: form.hora, duracion: form.duracion_min || 60, ...(misa.value ? { excluir: misa.value.id_misa } : {}) });
  propuestos.value = (await api.get(`/misas/proponer?${q}`)).datos;
  if (propuestos.value.length && !form.id_clero) form.id_clero = propuestos.value[0].id;
});

const enviar = (datos) => ejecutar(async () => {
  const { mensaje, id } = await api.post('/misas', { id_misa: misa.value?.id_misa ?? null, ...datos });
  toasts.exito(mensaje);
  dialogoDato.value = false;
  if (esNueva.value) router.push(`/misas/${id}`);
  else await cargarMisa();
});

const ejecutarAccion = (a) => {
  if (!a) return;
  if (['PROGRAMAR_MISA', 'EDITAR_MISA'].includes(a.transaccion)) { enviar({ ...form, transaccion: a.transaccion }); return; }
  accionActual.value = a;
  dato.value = a.transaccion === 'REGISTRAR_COLECTA' ? String(misa.value.colecta ?? '') : a.transaccion === 'MARCAR_CELEBRADA' ? misa.value.id_clero : '';
  dialogoDato.value = true;
};

const confirmarDato = () => {
  const t = accionActual.value.transaccion;
  enviar({ transaccion: t, ...(t === 'REGISTRAR_COLECTA' ? { colecta: dato.value } : t === 'CANCELAR_MISA' ? { motivo: dato.value } : { id_clero: dato.value }) });
};

const abrirIntencion = (i) => {
  Object.assign(formIntencion, INTENCION_VACIA, i ? {
    id_intencion: i.id_intencion, tipo: i.tipo, nombres: i.nombres, cantidad: String(i.cantidad), solicitante: i.solicitante ?? '', celular: i.celular ?? '',
    ofrenda: i.ofrenda ?? '', recibo: i.recibo ?? '', pagado: i.pagado,
  } : {});
  dialogoIntencion.value = true;
};

const enviarIntencion = (datos) => ejecutar(async () => {
  const { mensaje } = await api.post('/misas/intenciones', { id_misa: misa.value.id_misa, ...datos });
  toasts.exito(mensaje);
  dialogoIntencion.value = false;
  await cargarMisa();
});

const guardarIntencion = () => enviarIntencion({ ...formIntencion, transaccion: formIntencion.id_intencion ? 'EDITAR_INTENCION' : 'REGISTRAR_INTENCION' });

const accionIntencion = (i, a) => {
  if (a.transaccion === 'EDITAR_INTENCION') abrirIntencion(i);
  else enviarIntencion({ id_intencion: i.id_intencion, transaccion: a.transaccion });
};

const imprimir = () => window.print();

watch(() => route.params.id, (id, anterior) => {
  if (id && anterior && id !== 'nueva') ejecutar(cargarMisa);
});

onMounted(() => ejecutar(async () => {
  parametros.value = await api.get('/misas/parametros');
  if (esNueva.value) llenar(null);
  else await cargarMisa();
  listo.value = true;
}));
</script>
