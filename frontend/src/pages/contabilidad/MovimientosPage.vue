<template>
  <PcPageHeader titulo="Movimientos" :descripcion="esEmpresa ? 'Ingresos, gastos y transferencias. Los pagos de suscripción, los servicios extra, los cobros de peregrinaciones, las devoluciones, las comisiones y los gastos programados entran solos' : 'Ingresos, gastos y transferencias. Los cobros, las colectas y los pagos al clero entran solos'">
    <PcBoton v-if="parametros.puede_registrar" icono="add" @click="abrir">Registrar</PcBoton>
  </PcPageHeader>

  <section v-if="cuentas.length" class="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
    <article v-for="c in cuentas" :key="c.id" class="rounded-2xl border border-borde bg-superficie p-4">
      <p class="truncate text-sm text-suave">{{ c.nombre }}</p>
      <p class="mt-1 font-titulo text-2xl font-semibold">Bs {{ bs(c.saldo) }}</p>
    </article>
  </section>

  <form class="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" @submit.prevent="cargar">
    <PcFecha v-model="filtro.desde" etiqueta="Desde" :maximo="filtro.hasta || hoy" />
    <PcFecha v-model="filtro.hasta" etiqueta="Hasta" :minimo="filtro.desde" :maximo="hoy" />
    <PcSelect v-model="filtro.cuenta" etiqueta="Cuenta" :opciones="parametros.cuentas ?? []" :buscable="false" ayuda="Todas" />
    <PcSelect v-model="filtro.tipo" etiqueta="Tipo" :opciones="TIPOS" :buscable="false" ayuda="Todos" />
    <PcSelect v-model="filtro.categoria" etiqueta="Categoría" :opciones="parametros.categorias ?? []" ayuda="Todas" />
    <PcSelect v-model="filtro.centro" etiqueta="Centro de costo" :opciones="parametros.centros ?? []" ayuda="Todos" />
    <div class="flex items-end gap-2 sm:col-span-2">
      <PcBoton tipo="submit" icono="search" :cargando="cargando">Ver</PcBoton>
      <PcBotonLimpiar @click="limpiarFiltro" />
    </div>
  </form>

  <p class="mb-3 text-sm text-suave">
    Ingresos: <span class="font-semibold text-texto">Bs {{ bs(total('INGRESO')) }}</span> · Gastos: <span class="font-semibold text-texto">Bs {{ bs(total('GASTO')) }}</span>
  </p>

  <PcTable :columnas="columnas" :filas="movimientos" clave="id_movimiento" :cargando="cargando" icono-vacio="swap_vert" texto-vacio="No hay movimientos con esos filtros">
    <template #fecha="{ fila }">{{ dmy(fila.fecha) }}<span class="block text-xs text-suave">{{ fila.numero }}</span></template>
    <template #detalle="{ fila }">
      <span class="font-medium">{{ fila.categoria ?? `A ${fila.cuenta_destino}` }}</span>
      <span class="block text-sm text-suave">{{ fila.descripcion }}</span>
      <span v-if="fila.centro || fila.cajita" class="block text-xs text-suave">{{ [fila.centro, fila.cajita].filter(Boolean).join(' · ') }}</span>
      <span v-if="fila.motivo" class="block text-xs text-peligro">{{ fila.estado === 'RECHAZADO' ? 'Rechazado' : 'Anulado' }}: {{ fila.motivo }}</span>
    </template>
    <template #cuenta="{ fila }">{{ fila.cuenta }}<span v-if="fila.por_verificar" class="block text-xs text-alerta">Pago por verificar</span><span v-if="fila.medio" class="block text-xs text-suave">{{ fila.medio }}{{ fila.referencia ? ` · ${fila.referencia}` : '' }}</span></template>
    <template #monto="{ fila }">
      <span class="font-semibold" :class="fila.tipo === 'GASTO' ? 'text-peligro' : ''">{{ fila.tipo === 'GASTO' ? '−' : '' }}Bs {{ bs(fila.monto) }}</span>
      <span class="block text-xs text-suave">{{ ETIQUETAS[fila.tipo] }}{{ fila.origen !== 'MANUAL' ? ' automático' : '' }}</span>
    </template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }">
      <div class="flex flex-wrap justify-end gap-2">
        <PcBoton v-if="fila.puede_confirmar" icono="task_alt" :cargando="guardando" @click="confirmar(fila)">Confirmar</PcBoton>
        <PcBoton v-if="fila.puede_confirmar" variante="secundario" icono="cancel" @click="abrirRechazo(fila)">Rechazar</PcBoton>
        <PcBoton v-if="fila.por_verificar" variante="secundario" icono="verified" :cargando="guardando" @click="verificar(fila)">Verificar pago</PcBoton>
        <PcBoton variante="secundario" icono="print" @click="comprobante(fila)">Comprobante</PcBoton>
        <PcBoton v-if="fila.tiene_adjunto" variante="secundario" icono="attach_file" @click="verAdjunto(fila)">Adjunto</PcBoton>
        <PcEliminar v-if="fila.origen === 'MANUAL' && fila.estado === 'REGISTRADO'" clave="MOVIMIENTOS" :id="fila.id_movimiento" :nombre="fila.numero" compacto @eliminado="cargar" />
        <PcBoton v-else-if="fila.puede_adjuntar" variante="secundario" icono="upload_file" @click="elegirAdjunto(fila)">Adjuntar</PcBoton>
        <PcBoton v-if="fila.puede_anular" variante="secundario" icono="block" @click="abrirAnular(fila)">Anular</PcBoton>
      </div>
    </template>
  </PcTable>
  <input ref="entrada" type="file" accept=".pdf,.jpg,.jpeg,.png" class="sr-only" @change="subirAdjunto" />

  <PcDialog v-model="dialogo" titulo="Registrar movimiento" ancho="amplio" formulario>
    <form id="form-movimiento" class="space-y-4" @submit.prevent="guardar">
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="form.tipo" etiqueta="Tipo" :opciones="tiposForm" :buscable="false" requerido @elegir="form.id_categoria = null" />
        <PcFecha v-model="form.fecha" etiqueta="Fecha" :minimo="fechaMinima" :maximo="hoy" requerido />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-if="form.tipo === RECIBIDO" v-model="form.id_origen" etiqueta="De qué cuenta salió" :opciones="origenes" :buscable="false" requerido />
        <PcSelect v-else v-model="form.id_cuenta" :etiqueta="form.tipo === 'TRANSFERENCIA' ? 'Sale de' : 'Cuenta'" :opciones="parametros.cuentas ?? []" :buscable="false" requerido />
        <PcSelect v-if="form.tipo === 'TRANSFERENCIA'" v-model="form.id_cuenta_destino" etiqueta="Entra a" :opciones="destinos" :buscable="false" requerido />
        <PcInput v-model="form.monto" etiqueta="Monto (Bs)" modo-entrada="decimal" patron="^[0-9]{1,10}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      </div>
      <p v-if="form.tipo === RECIBIDO" class="text-sm text-suave">Entra a su caja. El párroco debe confirmarlo para descontarlo de la otra cuenta; si lo rechaza, sale de su caja.</p>
      <template v-if="form.tipo !== 'TRANSFERENCIA' && form.tipo !== RECIBIDO">
        <div class="grid gap-4 sm:grid-cols-2">
          <PcSelect v-model="form.id_categoria" etiqueta="Categoría" :opciones="categorias" requerido />
          <PcSelect v-model="form.id_centro" etiqueta="Centro de costo (opcional)" :opciones="parametros.centros ?? []" />
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcSelect v-model="form.medio" etiqueta="Medio de pago" :opciones="parametros.medios ?? []" :buscable="false" requerido />
          <PcInput v-if="medio?.requiere_referencia" v-model="form.referencia" etiqueta="Nº de referencia o comprobante" requerido />
        </div>
      </template>
      <PcTextarea v-model="form.descripcion" etiqueta="Detalle" :filas="2" :largo="300" requerido />
      <label class="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-borde bg-elevada px-3 text-sm hover:bg-hover">
        <PcIcono nombre="upload_file" :tamano="20" class="text-acento" />
        <span class="min-w-0 flex-1 truncate">{{ archivo ? archivo.name : 'Adjuntar comprobante (opcional): PDF, JPG o PNG de hasta 2 MB' }}</span>
        <input type="file" accept=".pdf,.jpg,.jpeg,.png" class="sr-only" @change="(e) => (archivo = e.target.files?.[0] ?? null)" />
      </label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="abrir" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-movimiento" :cargando="guardando">Registrar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoRechazo" titulo="Rechazar el dinero registrado">
    <form id="form-rechazo-mov" class="space-y-3" @submit.prevent="rechazar">
      <p class="text-sm text-suave">{{ actual?.descripcion }}: Bs {{ bs(actual?.monto) }}. Sale de {{ actual?.cuenta_destino }}.</p>
      <PcTextarea v-model="motivo" etiqueta="Motivo" :filas="2" :largo="300" requerido />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoRechazo = false">Volver</PcBoton>
      <PcBoton tipo="submit" form="form-rechazo-mov" variante="peligro" :cargando="guardando">Rechazar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoAnular" titulo="Anular movimiento">
    <form id="form-anular-mov" @submit.prevent="anular">
      <PcTextarea v-model="motivo" etiqueta="Motivo" :filas="2" :largo="300" requerido />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoAnular = false">Volver</PcBoton>
      <PcBoton tipo="submit" form="form-anular-mov" variante="peligro" :cargando="guardando">Anular</PcBoton>
    </template>
  </PcDialog>
  <PcImprimirRecibo v-model="recibo" />
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { abrirArchivo, api, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';
import { useSesion } from '@/stores/sesion';

const TIPOS = [{ id: 'INGRESO', nombre: 'Ingreso' }, { id: 'GASTO', nombre: 'Gasto' }, { id: 'TRANSFERENCIA', nombre: 'Transferencia' }];
const ETIQUETAS = { INGRESO: 'Ingreso', GASTO: 'Gasto', TRANSFERENCIA: 'Transferencia' };
const RECIBIDO = 'RECIBIDO';
// El lugar interno de la empresa usa esta misma contabilidad, sin lo propio de una parroquia.
const esEmpresa = computed(() => useSesion().parroquia?.tipo === 'EMPRESA');
const MAXIMO = 2 * 1024 * 1024;
const columnas = [
  { campo: 'fecha', titulo: 'Fecha' },
  { campo: 'detalle', titulo: 'Detalle' },
  { campo: 'cuenta', titulo: 'Cuenta' },
  { campo: 'monto', titulo: 'Monto' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const parametros = ref({});
const cuentas = ref([]);
const movimientos = ref([]);
const dialogo = ref(false);
const dialogoAnular = ref(false);
const dialogoRechazo = ref(false);
const actual = ref(null);
const motivo = ref('');
const archivo = ref(null);
const entrada = ref(null);
const inicioMes = () => `${new Date().toLocaleDateString('en-CA').slice(0, 7)}-01`;
const filtro = reactive({ desde: inicioMes(), hasta: new Date().toLocaleDateString('en-CA'), cuenta: null, tipo: null, categoria: null, centro: null });
const form = reactive({});

const hoy = computed(() => String(parametros.value.hoy ?? '').slice(0, 10));
const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => String(v).slice(0, 10).split('-').reverse().join('/');
const total = (t) => movimientos.value.filter((m) => m.tipo === t && m.estado === 'REGISTRADO').reduce((s, m) => s + Number(m.monto), 0);

// Quien no administra también registra lo que recibe de otra cuenta, sin ver su saldo.
const tiposForm = computed(() => (parametros.value.es_admin ? TIPOS : [...TIPOS, { id: RECIBIDO, nombre: 'Recibí dinero de otra cuenta' }]));
const origenes = computed(() => (parametros.value.destinos ?? []).filter((c) => c.id !== parametros.value.mi_caja));
const categorias = computed(() => (parametros.value.categorias ?? []).filter((c) => c.tipo === form.tipo));
const destinos = computed(() => (parametros.value.destinos ?? []).filter((c) => c.id !== form.id_cuenta));
const medio = computed(() => (parametros.value.medios ?? []).find((m) => m.id === form.medio));
const cuentaElegida = computed(() => (parametros.value.cuentas ?? []).find((c) => c.id === form.id_cuenta));
// Ni antes del saldo inicial de la cuenta ni dentro de un mes cerrado.
const fechaMinima = computed(() => [cuentaElegida.value?.fecha_saldo, parametros.value.abierto_desde].filter(Boolean).map((f) => String(f).slice(0, 10)).sort().pop() ?? null);

const limpiarFiltro = () => {
  Object.assign(filtro, { desde: inicioMes(), hasta: new Date().toLocaleDateString('en-CA'), cuenta: null, tipo: null, categoria: null, centro: null });
  cargar();
};

const consultar = async () => {
  const q = new URLSearchParams({ desde: filtro.desde, hasta: filtro.hasta });
  for (const k of ['cuenta', 'tipo', 'categoria', 'centro']) if (filtro[k]) q.set(k, filtro[k]);
  const [m, c] = await Promise.all([api.get(`/contabilidad/movimientos?${q}`), api.get('/contabilidad/cuentas')]);
  movimientos.value = m.datos;
  cuentas.value = c.datos.filter((x) => x.estado === 'ACTIVA');
};
const cargar = () => ejecutar(consultar);

const abrir = () => {
  const lista = parametros.value.cuentas ?? [];
  archivo.value = null;
  Object.assign(form, {
    tipo: 'INGRESO', fecha: hoy.value, id_cuenta: parametros.value.mi_caja ?? (lista.length === 1 ? lista[0].id : null), id_cuenta_destino: null, monto: '', id_categoria: null, id_centro: null,
    medio: parametros.value.medios?.[0]?.id ?? null, referencia: '', descripcion: '', id_origen: null,
  });
  dialogo.value = true;
};

const validarArchivo = (a) => {
  if (a && a.size > MAXIMO) throw new Error('El comprobante no puede pasar de 2 MB');
};

const guardar = () => ejecutarGuardado(async () => {
  validarArchivo(archivo.value);
  const datos = form.tipo === RECIBIDO
    ? { ...form, tipo: 'TRANSFERENCIA', id_cuenta: form.id_origen, id_cuenta_destino: parametros.value.mi_caja }
    : form;
  const { mensaje, id } = await api.post('/contabilidad/movimientos', { ...datos, transaccion: 'REGISTRAR_MOVIMIENTO' });
  if (archivo.value) await subirArchivo(`/contabilidad/movimientos/${id}/adjunto`, archivo.value, { tipo: 'application/octet-stream' });
  toasts.exito(mensaje);
  dialogo.value = false;
  await Promise.all([consultar(), recargarParametros()]);
});

const abrirAnular = (f) => { actual.value = f; motivo.value = ''; dialogoAnular.value = true; };
const anular = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/contabilidad/movimientos', { transaccion: 'ANULAR_MOVIMIENTO', id_movimiento: actual.value.id_movimiento, motivo: motivo.value });
  toasts.exito(mensaje);
  dialogoAnular.value = false;
  await consultar();
});

const accionSimple = (f, transaccion, extra = {}) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/contabilidad/movimientos', { transaccion, id_movimiento: f.id_movimiento, ...extra });
  toasts.exito(mensaje);
  dialogoRechazo.value = false;
  await consultar();
});
const confirmar = (f) => accionSimple(f, 'CONFIRMAR_TRANSFERENCIA');
const verificar = (f) => accionSimple(f, 'VERIFICAR_PAGO');
const abrirRechazo = (f) => { actual.value = f; motivo.value = ''; dialogoRechazo.value = true; };
const rechazar = () => accionSimple(actual.value, 'RECHAZAR_TRANSFERENCIA', { motivo: motivo.value });

const recibo = ref(null);
const comprobante = (f) => { recibo.value = `/contabilidad/movimientos/${f.id_movimiento}/comprobante`; };
const verAdjunto = (f) => ejecutar(() => abrirArchivo(`/contabilidad/movimientos/${f.id_movimiento}/adjunto`));
const elegirAdjunto = (f) => { actual.value = f; entrada.value.click(); };
const subirAdjunto = (e) => ejecutarGuardado(async () => {
  const a = e.target.files?.[0];
  e.target.value = '';
  if (!a) return;
  validarArchivo(a);
  const { mensaje } = await subirArchivo(`/contabilidad/movimientos/${actual.value.id_movimiento}/adjunto`, a, { tipo: 'application/octet-stream' });
  toasts.exito(mensaje);
  await consultar();
});

const recargarParametros = async () => { parametros.value = await api.get('/contabilidad/parametros'); };

onMounted(() => ejecutar(async () => {
  await recargarParametros();
  await consultar();
}));
</script>
