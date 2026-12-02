<template>
  <PcPageHeader :titulo="clero?.nombre ?? 'Clero'" :descripcion="clero ? [clero.tipo_nombre, clero.origen === 'EXTERNO' ? `externo${clero.parroquia_origen ? ` · ${clero.parroquia_origen}` : ''}` : null, clero.estado_descripcion].filter(Boolean).join(' · ') : null" />

  <PcSkeleton v-if="!clero" class="h-96" />
  <div v-else class="max-w-4xl space-y-8">
    <section v-if="acceso" class="space-y-2 rounded-2xl border border-borde bg-superficie p-4" aria-labelledby="t-acceso">
      <h2 id="t-acceso" class="text-lg font-semibold">Acceso al sistema y Google Calendar</h2>
      <template v-if="acceso.id_usuario">
        <p class="text-sm">Usuario <b>{{ acceso.usuario }}</b> ({{ acceso.correo }}) · {{ acceso.perfiles.length ? acceso.perfiles.join(', ') : 'sin perfil activo en esta parroquia' }}.</p>
        <p v-if="acceso.google" class="flex items-center gap-2 text-sm"><PcIcono :nombre="acceso.google.estado === 'ERROR' ? 'error' : 'event_available'" :tamano="20" :class="acceso.google.estado === 'ERROR' ? 'text-peligro' : 'text-exito'" />
          Su agenda se sincroniza con Google Calendar ({{ acceso.google.correo }}){{ acceso.google.estado === 'ERROR' ? ', pero la conexión tiene un error: debe volver a conectarla' : '' }}.</p>
        <p v-else class="text-sm text-suave">Todavía no conectó su Google Calendar. Lo hace al ingresar, en <b>Mi cuenta › Mi calendario en Google</b> o en <b>Mi agenda › Google Calendar</b>: cada uno conecta su propia cuenta de Google.</p>
      </template>
      <p v-else class="text-sm text-suave">No tiene usuario en el sistema. Para que vea su agenda y la conecte con Google Calendar, edite su registro en <RouterLink to="/clero" class="text-acento">Clero</RouterLink> y marque «Darle acceso al sistema».</p>
    </section>
    <template v-if="clero.puede_estipendio">
      <section class="space-y-3 rounded-2xl border border-borde bg-superficie p-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="text-lg font-semibold">Estipendio</h2>
          <PcBoton variante="secundario" icono="edit" @click="abrirEstipendio">Configurar</PcBoton>
        </div>
        <p class="text-sm text-suave">{{ resumenEstipendio }}</p>
      </section>

      <section class="space-y-4 rounded-2xl border border-borde bg-superficie p-4">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <h2 class="text-lg font-semibold">Liquidación</h2>
          <PcSelect v-model="periodo" class="min-w-48" etiqueta="Mes" :opciones="meses" :buscable="false" @elegir="cargarLiquidacion" />
        </div>
        <dl v-if="liquidacion.periodo" class="grid gap-3 text-sm sm:grid-cols-3">
          <div><dt class="text-suave">Celebraciones</dt><dd class="font-semibold">{{ liquidacion.misas }} misas · {{ liquidacion.sacramentos }} sacramentos</dd></div>
          <div><dt class="text-suave">Corresponde</dt><dd class="font-semibold">Bs {{ bs(liquidacion.total) }}</dd></div>
          <div><dt class="text-suave">Pagado como estipendio</dt><dd class="font-semibold">Bs {{ bs(liquidacion.pagado) }} · saldo Bs {{ bs(liquidacion.saldo) }}</dd></div>
        </dl>
        <p class="text-sm text-suave">Es un cálculo de referencia según la configuración: nada se paga automáticamente.</p>
        <PcBoton icono="add" @click="abrirPago">Registrar pago</PcBoton>
      </section>

      <section class="space-y-3">
        <h2 class="text-lg font-semibold">Pagos</h2>
        <p v-if="!clero.pagos.length" class="text-sm text-suave">Todavía no hay pagos.</p>
        <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
          <li v-for="p in clero.pagos" :key="p.id_pago" class="flex flex-wrap items-start gap-3 px-4 py-3 text-sm">
            <div class="min-w-0 flex-1">
              <p class="font-medium">Bs {{ bs(p.total) }} · {{ dmy(p.fecha_pago) }} · mes {{ nombreMes(p.periodo) }}</p>
              <p class="text-suave">{{ p.lineas.map((l) => `${l.concepto} Bs ${bs(l.monto)}${l.detalle ? ` (${l.detalle})` : ''}`).join(' · ') }}</p>
              <p v-if="p.motivo" class="text-suave">Anulado: {{ p.motivo }}</p>
            </div>
            <PcEstadoBadge :texto="p.estado_descripcion" :tono="p.estado_tono" />
            <PcAccionesWorkflow :acciones="p.acciones" @accion="() => abrirAnulacion(p)" :eliminar="{ clave: 'PAGOS_CLERO', id: p.id, nombre: 'el pago' }" @eliminado="cargar" />
          </li>
        </ul>
      </section>
    </template>

    <PcAusenciasClero :id-clero="id" />

    <section class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-lg font-semibold">Servicios de los últimos 90 días</h2>
      </div>
      <p v-if="!servicios.length" class="text-sm text-suave">No hay celebraciones registradas.</p>
      <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
        <li v-for="s in servicios" :key="`${s.tipo}-${s.id}`" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
          <span class="w-28">{{ dmy(s.fecha) }} {{ s.hora?.slice(0, 5) ?? '' }}</span>
          <RouterLink :to="s.tipo === 'MISA' ? `/misas/${s.id}` : `/sacramentos/${s.id}`" class="flex-1 text-acento hover:underline">{{ s.titulo }}</RouterLink>
          <span class="text-suave">{{ s.estado }}</span>
        </li>
      </ul>
    </section>
  </div>

  <PcDialog v-model="dialogoEstipendio" titulo="Configurar estipendio">
    <form id="form-estipendio" class="space-y-4" @submit.prevent="guardarEstipendio">
      <PcSelect v-model="estipendio.modalidad" etiqueta="Modalidad" :opciones="MODALIDADES" :buscable="false" requerido />
      <PcInput v-if="['MENSUAL', 'MIXTO'].includes(estipendio.modalidad)" v-model="estipendio.monto_mensual" etiqueta="Mensual (Bs)" tipo="number" />
      <template v-if="['SERVICIO', 'MIXTO'].includes(estipendio.modalidad)">
        <PcInput v-model="estipendio.monto_misa" etiqueta="Por misa (Bs)" tipo="number" />
        <PcInput v-model="estipendio.monto_sacramento" etiqueta="Por sacramento (Bs)" tipo="number" />
      </template>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="llenarEstipendio" />
      <PcBoton variante="secundario" @click="dialogoEstipendio = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-estipendio" icono="save" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoPago" titulo="Registrar pago">
    <form id="form-pago" class="space-y-4" @submit.prevent="registrarPago">
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="pago.periodo" etiqueta="Mes que se paga" :opciones="meses" :buscable="false" requerido />
        <PcFecha v-model="pago.fecha_pago" etiqueta="Fecha del pago" :minimo="fecha(clero?.pago_minimo)" :maximo="fecha(clero?.hoy)" requerido />
      </div>
      <div v-for="(l, i) in pago.lineas" :key="i" class="grid items-end gap-2 sm:grid-cols-[1fr_8rem_1fr_auto]">
        <PcSelectClasificador v-model="l.concepto" grupo="CONCEPTO_PAGO_CLERO" etiqueta="Concepto" requerido />
        <PcInput v-model="l.monto" etiqueta="Monto (Bs)" tipo="number" requerido />
        <PcInput v-model="l.detalle" etiqueta="Detalle" />
        <button type="button" class="grid size-11 place-items-center rounded-lg text-suave hover:bg-hover hover:text-peligro" aria-label="Quitar línea" :disabled="pago.lineas.length === 1" @click="pago.lineas.splice(i, 1)">
          <PcIcono nombre="delete" :tamano="18" />
        </button>
      </div>
      <PcBoton variante="secundario" icono="add" @click="pago.lineas.push({ concepto: null, monto: '', detalle: '' })">Agregar línea</PcBoton>
      <PcSelect v-model="pago.id_cuenta" etiqueta="Se paga desde" :opciones="cuentas" :buscable="false" ayuda="Si no elige, sale de su caja" />
      <PcInput v-model="pago.observacion" etiqueta="Observación" />
      <p class="text-sm font-semibold">Total: Bs {{ bs(pago.lineas.reduce((s, l) => s + (Number(l.monto) || 0), 0)) }}</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="abrirPago" />
      <PcBoton variante="secundario" @click="dialogoPago = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-pago" :cargando="guardando">Registrar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoAnular" titulo="Anular pago">
    <PcTextarea v-model="motivo" etiqueta="Motivo" :filas="2" requerido />
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoAnular = false">Volver</PcBoton>
      <PcBoton variante="peligro" :cargando="guardando" @click="anular">Anular</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const MODALIDADES = [
  { id: 'NINGUNO', nombre: 'Sin estipendio' }, { id: 'SERVICIO', nombre: 'Por servicio' },
  { id: 'MENSUAL', nombre: 'Mensual' }, { id: 'MIXTO', nombre: 'Mixto (mensual y por servicio)' },
];

const route = useRoute();
const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const clero = ref(null);
const servicios = ref([]);
const liquidacion = ref({});
const estipendio = reactive({ modalidad: 'NINGUNO', monto_mensual: '', monto_misa: '', monto_sacramento: '' });
const periodo = ref('');
const dialogoPago = ref(false);
const dialogoEstipendio = ref(false);
const dialogoAnular = ref(false);
const pago = reactive({ periodo: '', fecha_pago: '', observacion: '', lineas: [] });
const motivo = ref('');
const anulando = ref(null);

const id = computed(() => Number(route.params.id));
const acceso = ref(null);
const fecha = (v) => (v ? String(v).slice(0, 10) : '');
const dmy = (v) => fecha(v).split('-').reverse().join('/');
const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nombreMes = (v) => new Date(`${fecha(v)}T12:00:00`).toLocaleDateString('es-BO', { month: 'long', year: 'numeric' });
const sumarDias = (v, n) => { const d = new Date(`${v}T12:00:00`); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
// El mes actual y los 12 anteriores, que es lo que admite la base.
const meses = computed(() => {
  if (!clero.value) return [];
  const base = new Date(`${fecha(clero.value.hoy)}T12:00:00`);
  return Array.from({ length: 13 }, (_, i) => {
    const d = new Date(base.getFullYear(), base.getMonth() - i, 1, 12);
    const v = d.toLocaleDateString('en-CA');
    return { id: v, nombre: nombreMes(v) };
  });
});

const llenarEstipendio = () => Object.assign(estipendio, {
  modalidad: clero.value.estipendio?.modalidad ?? 'NINGUNO', monto_mensual: clero.value.estipendio?.monto_mensual ?? '',
  monto_misa: clero.value.estipendio?.monto_misa ?? '', monto_sacramento: clero.value.estipendio?.monto_sacramento ?? '',
});

const cargarLiquidacion = async () => {
  liquidacion.value = await api.get(`/parroquia/clero/${id.value}/liquidacion?periodo=${periodo.value}`);
};

const cargar = async () => {
  clero.value = await api.get(`/parroquia/clero/${id.value}`);
  const hoy = fecha(clero.value.hoy);
  servicios.value = (await api.get(`/parroquia/clero/${id.value}/servicios?desde=${sumarDias(hoy, -90)}&hasta=${hoy}`)).datos;
  if (clero.value.puede_estipendio) {
    llenarEstipendio();
    periodo.value = periodo.value || meses.value[0].id;
    await cargarLiquidacion();
  }
};

const abrirEstipendio = () => { llenarEstipendio(); dialogoEstipendio.value = true; };
const resumenEstipendio = computed(() => {
  const e = clero.value?.estipendio;
  const partes = [];
  if (['MENSUAL', 'MIXTO'].includes(e?.modalidad)) partes.push(`Bs ${bs(e.monto_mensual ?? 0)} al mes`);
  if (['SERVICIO', 'MIXTO'].includes(e?.modalidad)) partes.push(`Bs ${bs(e.monto_misa ?? 0)} por misa`, `Bs ${bs(e.monto_sacramento ?? 0)} por sacramento`);
  return partes.join(' · ') || 'Sin estipendio configurado.';
});

const guardarEstipendio = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/parroquia/clero/estipendio', { ...estipendio, id_clero: id.value, transaccion: 'EDITAR_ESTIPENDIO' });
  toasts.exito(mensaje);
  dialogoEstipendio.value = false;
  await cargar();
});

const cuentas = ref([]);
const abrirPago = async () => {
  cuentas.value = (await api.get('/contabilidad/parametros').catch(() => ({}))).cuentas ?? [];
  Object.assign(pago, { periodo: periodo.value, fecha_pago: fecha(clero.value.hoy), observacion: '', id_cuenta: null,
    lineas: [{ concepto: null, monto: liquidacion.value.saldo ? String(liquidacion.value.saldo) : '', detalle: '' }] });
  dialogoPago.value = true;
};

const registrarPago = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/parroquia/clero/pagos', { ...pago, id_clero: id.value, transaccion: 'REGISTRAR_PAGO' });
  toasts.exito(mensaje);
  dialogoPago.value = false;
  await cargar();
});

const abrirAnulacion = (p) => { anulando.value = p; motivo.value = ''; dialogoAnular.value = true; };

const anular = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/parroquia/clero/pagos', { id_pago: anulando.value.id_pago, motivo: motivo.value, transaccion: 'ANULAR_PAGO' });
  toasts.exito(mensaje);
  dialogoAnular.value = false;
  await cargar();
});

onMounted(() => {
  ejecutar(cargar);
  api.get(`/parroquia/clero/${id.value}/acceso`).then((a) => { acceso.value = a; }).catch(() => {});
});
</script>
