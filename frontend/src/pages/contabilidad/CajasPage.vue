<template>
  <PcPageHeader titulo="Cajas y arqueo" descripcion="Una caja se abre sola con su primer movimiento y se cierra cuando el párroco lo decide" />

  <PcSkeleton v-if="!datos" class="h-64" />
  <template v-else>
    <PcEmptyState v-if="!datos.cajas.length" icono="point_of_sale" titulo="Todavía no hay cajas" />
    <div class="grid gap-4 lg:grid-cols-2">
      <article v-for="c in datos.cajas" :key="c.id_cuenta" class="space-y-3 rounded-2xl border border-borde bg-superficie p-4">
        <header class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <h2 class="truncate text-lg font-semibold">{{ c.nombre }}</h2>
            <p class="text-sm text-suave">{{ c.responsable }}</p>
          </div>
          <PcBoton v-if="!abierta(c)" variante="secundario" icono="calculate" @click="abrirArqueo(c, null)">Arquear</PcBoton>
        </header>

        <p v-if="!c.sesiones.length" class="text-sm text-suave">Sin movimientos desde el último cierre. Se abre con el primer cobro.</p>
        <div v-for="s in c.sesiones" :key="s.id_sesion" class="space-y-2 rounded-xl bg-elevada p-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <PcEstadoBadge :texto="s.estado_descripcion" :tono="s.estado_tono" />
            <span class="text-xs text-suave">Desde {{ fechaHora(s.fecha_apertura) }}</span>
          </div>
          <dl class="grid grid-cols-2 gap-x-3 gap-y-1 text-sm sm:grid-cols-4">
            <div><dt class="text-suave">Al abrir</dt><dd class="font-medium">Bs {{ bs(s.saldo_inicial) }}</dd></div>
            <div><dt class="text-suave">Entradas</dt><dd class="font-medium">Bs {{ bs(s.ingresos) }}</dd></div>
            <div><dt class="text-suave">Salidas</dt><dd class="font-medium">Bs {{ bs(s.gastos) }}</dd></div>
            <div><dt class="text-suave">Efectivo esperado</dt><dd class="font-semibold">Bs {{ bs(s.esperado) }}</dd></div>
            <template v-if="s.estado === 'ARQUEADA'">
              <div><dt class="text-suave">Contado</dt><dd class="font-semibold">Bs {{ bs(s.contado) }}</dd></div>
              <div><dt class="text-suave">Diferencia</dt><dd class="font-semibold" :class="Number(s.diferencia) ? 'text-alerta' : ''">Bs {{ bs(s.diferencia) }}</dd></div>
            </template>
          </dl>
          <p v-if="s.por_confirmar > 0" class="text-sm text-alerta">Hay dinero recibido por confirmar: el párroco debe resolverlo antes de cerrar.</p>
          <div class="flex flex-wrap gap-2">
            <PcBoton v-if="s.puede_arquear" variante="secundario" icono="calculate" @click="abrirArqueo(c, s)">{{ s.estado === 'ARQUEADA' ? 'Volver a contar' : 'Arquear' }}</PcBoton>
            <PcBoton v-if="s.puede_cerrar" icono="lock" @click="abrirCierre(c, s)">Cerrar caja</PcBoton>
            <template v-if="s.estado === 'ARQUEADA'">
              <PcBoton variante="secundario" icono="picture_as_pdf" @click="reporte(s)">Reporte PDF</PcBoton>
              <PcBoton variante="secundario" icono="table_view" @click="reporteExcel(s)">Excel</PcBoton>
            </template>
          </div>
        </div>

        <section v-if="Number(c.digital_pendiente) !== 0 || c.por_verificar.length" class="space-y-2">
          <h3 class="text-sm font-semibold">QR y transferencias: Bs {{ bs(c.digital_pendiente) }}, verificado Bs {{ bs(c.digital_verificado) }}</h3>
          <p v-if="c.por_verificar.length" class="text-xs text-suave">Confirme cada pago en la aplicación con que cobra (por ejemplo Altoke) o en la cuenta. Al cerrar, sólo lo verificado pasa al banco.</p>
          <ul class="divide-y divide-borde rounded-xl border border-borde">
            <li v-for="m in c.por_verificar" :key="m.id_movimiento" class="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <span class="min-w-0 flex-1">{{ m.medio }}{{ m.referencia ? ` · ${m.referencia}` : '' }} · Bs {{ bs(m.monto) }}<span class="block truncate text-xs text-suave">{{ dmy(m.fecha) }} · {{ m.descripcion }}</span></span>
              <PcBoton variante="secundario" icono="verified" :cargando="guardando" @click="verificar(m)">Verificar</PcBoton>
            </li>
          </ul>
        </section>
      </article>
    </div>

    <section v-if="datos.historial.length" class="mt-8">
      <h2 class="mb-3 text-lg font-semibold">Cajas cerradas</h2>
      <PcTable :columnas="columnas" :filas="datos.historial" clave="id_sesion" :cargando="false" icono-vacio="lock" texto-vacio="Todavía no hay cierres">
        <template #cierre="{ fila }">{{ fechaHora(fila.fecha_cierre) }}<span class="block text-xs text-suave">{{ fila.cerrado_por }}</span></template>
        <template #contado="{ fila }">Bs {{ bs(fila.contado) }}<span v-if="Number(fila.diferencia)" class="block text-xs text-alerta">Diferencia Bs {{ bs(fila.diferencia) }}</span></template>
        <template #destino="{ fila }">
          <span v-if="Number(fila.entrega)" class="block text-sm">Bs {{ bs(fila.entrega) }} a {{ fila.cuenta_entrega }}</span>
          <span v-if="Number(fila.digital_entregado)" class="block text-sm">Bs {{ bs(fila.digital_entregado) }} digital a {{ fila.cuenta_digital }}</span>
          <span class="block text-sm text-suave">Quedó Bs {{ bs(fila.remanente) }}</span>
        </template>
        <template #acciones="{ fila }">
          <PcBoton variante="secundario" icono="picture_as_pdf" @click="reporte(fila)">PDF</PcBoton>
          <PcBoton variante="secundario" icono="table_view" @click="reporteExcel(fila)">Excel</PcBoton>
        </template>
      </PcTable>
    </section>
  </template>

  <PcDialog v-model="dialogoArqueo" :titulo="`Arqueo: ${caja?.nombre ?? ''}`" :descripcion="esperadoActual === null ? null : `Efectivo esperado: Bs ${bs(esperadoActual)}`" ancho="amplio" formulario>
    <form id="form-arqueo" class="space-y-4" @submit.prevent="arquear">
      <p class="text-sm text-suave">Cuente sólo el efectivo. Desde este arqueo, lo que entre a la caja abre otra apertura.</p>
      <div v-for="grupo in GRUPOS" :key="grupo.tipo" class="space-y-2">
        <h3 class="text-sm font-semibold">{{ grupo.titulo }}</h3>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <PcInput v-for="d in denominaciones(grupo.tipo)" :key="d.id" v-model="conteo[d.id]" :etiqueta="d.nombre" modo-entrada="numeric" patron="^[0-9]{0,7}$" mensaje-patron="Sólo números enteros" />
        </div>
      </div>
      <div class="rounded-xl bg-elevada p-3">
        <p class="font-titulo text-2xl font-semibold">Contado: Bs {{ bs(totalContado) }}</p>
        <p v-if="esperadoActual !== null" class="text-sm" :class="diferenciaActual ? 'text-alerta' : 'text-suave'">{{ diferenciaActual ? `Diferencia: Bs ${bs(diferenciaActual)}. Al cerrar debe explicarse.` : 'Cuadra con lo esperado.' }}</p>
      </div>
      <PcTextarea v-model="observacion" etiqueta="Observación (opcional)" :filas="2" :largo="300" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarConteo" />
      <PcBoton variante="secundario" @click="dialogoArqueo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-arqueo" :cargando="guardando">Registrar arqueo</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoCierre" :titulo="`Cerrar: ${caja?.nombre ?? ''}`" ancho="amplio" formulario>
    <form id="form-cierre" class="space-y-4" @submit.prevent="cerrar">
      <dl class="grid grid-cols-3 gap-3 rounded-xl bg-elevada p-3 text-sm">
        <div><dt class="text-suave">Esperado</dt><dd class="font-semibold">Bs {{ bs(sesion?.esperado) }}</dd></div>
        <div><dt class="text-suave">Contado</dt><dd class="font-semibold">Bs {{ bs(sesion?.contado) }}</dd></div>
        <div><dt class="text-suave">Diferencia</dt><dd class="font-semibold" :class="Number(sesion?.diferencia) ? 'text-alerta' : ''">Bs {{ bs(sesion?.diferencia) }}</dd></div>
      </dl>
      <PcTextarea v-if="Number(sesion?.diferencia)" v-model="cierre.motivo_diferencia" etiqueta="Explique la diferencia" :filas="2" :largo="250" requerido />
      <p v-if="Number(sesion?.diferencia)" class="text-sm text-suave">Queda registrada como {{ Number(sesion?.diferencia) > 0 ? 'sobrante' : 'faltante' }} de caja.</p>

      <div class="space-y-2">
        <h3 class="text-sm font-semibold">¿Qué pasa con el efectivo?</h3>
        <label v-for="o in DESTINOS" :key="o.id" class="flex min-h-11 items-center gap-3"><input v-model="destinoEfectivo" type="radio" :value="o.id" class="size-5 accent-acento" />{{ o.nombre }}</label>
      </div>
      <div v-if="destinoEfectivo === 'PASA'" class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="cierre.id_cuenta_entrega" etiqueta="Pasa a la cuenta" :opciones="otrasCuentas" mostrar-descripcion :buscable="false" requerido />
        <PcInput v-model="cierre.entrega" etiqueta="Monto (Bs)" modo-entrada="decimal" patron="^[0-9]{1,10}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      </div>
      <p class="text-sm text-suave">Quedan en la caja Bs {{ bs(remanenteActual) }} para la siguiente apertura.</p>

      <div v-if="Number(caja?.digital_pendiente)" class="space-y-2">
        <h3 class="text-sm font-semibold">QR y transferencias</h3>
        <PcSelect v-if="Number(caja?.digital_verificado) > 0" v-model="cierre.id_cuenta_digital" :etiqueta="`Los Bs ${bs(caja?.digital_verificado)} verificados pasan al banco`" :opciones="bancos" :buscable="false" requerido />
        <p v-if="Number(caja?.digital_pendiente) !== Number(caja?.digital_verificado)" class="text-sm text-alerta">Bs {{ bs(Number(caja?.digital_pendiente) - Number(caja?.digital_verificado)) }} sin verificar siguen pendientes en esta caja.</p>
      </div>
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoCierre = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-cierre" icono="lock" :cargando="guardando">Cerrar caja</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { abrirArchivo, api, descargarArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const GRUPOS = [{ tipo: 'BILLETE', titulo: 'Billetes' }, { tipo: 'MONEDA', titulo: 'Monedas' }];
const DESTINOS = [{ id: 'QUEDA', nombre: 'Se queda en la caja' }, { id: 'PASA', nombre: 'Pasa a otra cuenta' }];
const columnas = [
  { campo: 'caja', titulo: 'Caja' },
  { campo: 'cierre', titulo: 'Cierre' },
  { campo: 'contado', titulo: 'Contado' },
  { campo: 'destino', titulo: 'Destino' },
];

const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const datos = ref(null);
const caja = ref(null);
const sesion = ref(null);
const dialogoArqueo = ref(false);
const dialogoCierre = ref(false);
const conteo = reactive({});
const observacion = ref('');
const destinoEfectivo = ref('QUEDA');
const cierre = reactive({ motivo_diferencia: '', id_cuenta_entrega: null, entrega: '', id_cuenta_digital: null });

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => String(v).slice(0, 10).split('-').reverse().join('/');
const fechaHora = (v) => new Date(v).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' });
const abierta = (c) => c.sesiones.some((s) => s.estado === 'ABIERTA');
const denominaciones = (tipo) => (datos.value?.denominaciones ?? []).filter((d) => d.tipo === tipo);

const totalContado = computed(() => (datos.value?.denominaciones ?? []).reduce((t, d) => t + (Number(conteo[d.id]) || 0) * Number(d.valor), 0));
const esperadoActual = computed(() => (sesion.value ? Number(sesion.value.esperado) : null));
const diferenciaActual = computed(() => (esperadoActual.value === null ? 0 : Math.round((totalContado.value - esperadoActual.value) * 100) / 100));
const otrasCuentas = computed(() => (datos.value?.destinos ?? []).filter((d) => d.id !== caja.value?.id_cuenta));
const bancos = computed(() => (datos.value?.destinos ?? []).filter((d) => d.tipo_codigo === 'BANCO'));
const remanenteActual = computed(() => Number(sesion.value?.contado ?? 0) - (destinoEfectivo.value === 'PASA' ? Number(cierre.entrega) || 0 : 0));

watch(destinoEfectivo, (v) => { if (v === 'PASA' && !cierre.entrega) cierre.entrega = String(sesion.value?.contado ?? ''); });

const consultar = async () => { datos.value = await api.get('/contabilidad/cajas'); };

const limpiarConteo = () => {
  for (const d of datos.value.denominaciones) conteo[d.id] = '';
  observacion.value = '';
};

const abrirArqueo = (c, s) => {
  caja.value = c;
  sesion.value = s;
  limpiarConteo();
  for (const l of s?.conteo ?? []) conteo[l.id] = l.cantidad ? String(l.cantidad) : '';
  observacion.value = s?.observacion ?? '';
  dialogoArqueo.value = true;
};

const arquear = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/contabilidad/cajas', {
    transaccion: 'REGISTRAR_ARQUEO', id_cuenta: caja.value.id_cuenta, id_sesion: sesion.value?.estado === 'ARQUEADA' ? sesion.value.id_sesion : null, observacion: observacion.value,
    conteo: datos.value.denominaciones.map((d) => ({ id: d.id, cantidad: conteo[d.id] || '0' })),
  });
  toasts.exito(mensaje);
  dialogoArqueo.value = false;
  await consultar();
});

const abrirCierre = (c, s) => {
  caja.value = c;
  sesion.value = s;
  destinoEfectivo.value = 'QUEDA';
  Object.assign(cierre, { motivo_diferencia: '', id_cuenta_entrega: null, entrega: '', id_cuenta_digital: bancos.value.length === 1 ? bancos.value[0].id : null });
  dialogoCierre.value = true;
};

const cerrar = () => ejecutarGuardado(async () => {
  const pasa = destinoEfectivo.value === 'PASA';
  const { mensaje } = await api.post('/contabilidad/cajas', {
    transaccion: 'CERRAR_CAJA', id_cuenta: caja.value.id_cuenta, id_sesion: sesion.value.id_sesion, motivo_diferencia: cierre.motivo_diferencia, id_cuenta_digital: cierre.id_cuenta_digital,
    entrega: pasa ? cierre.entrega : 0, id_cuenta_entrega: pasa ? cierre.id_cuenta_entrega : null,
  });
  toasts.exito(mensaje);
  dialogoCierre.value = false;
  await consultar();
});

const verificar = (m) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/contabilidad/movimientos', { transaccion: 'VERIFICAR_PAGO', id_movimiento: m.id_movimiento });
  toasts.exito(mensaje);
  await consultar();
});

const reporte = (s) => ejecutar(() => abrirArchivo(`/contabilidad/cajas/${s.id_sesion}/reporte`));
const reporteExcel = (s) => ejecutar(() => descargarArchivo(`/contabilidad/cajas/${s.id_sesion}/reporte?formato=xlsx`, `arqueo-${s.id_sesion}.xlsx`));

onMounted(() => ejecutar(consultar));
</script>
