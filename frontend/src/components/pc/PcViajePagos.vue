<template>
  <div class="space-y-6">
    <!-- plan y política -->
    <section class="grid gap-3 lg:grid-cols-2">
      <div class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
        <div class="mb-2 flex flex-wrap items-center gap-2"><h2 class="flex-1 font-semibold">Plan de pagos</h2>
          <PcBoton v-if="f.puede_configurar" variante="secundario" icono="request_quote" @click="abrirPlan">Configurar</PcBoton></div>
        <p>Monto de inscripción: <b>{{ f.monto_inscripcion ? dinero(f.monto_inscripcion) : 'no se pide' }}</b></p>
        <p class="text-xs text-suave">Cada participante puede pagar todo de una vez o abonar cuando quiera; las cuotas son la meta para saber quién va al día.</p>
        <ul v-if="f.cuotas.length" class="mt-2 divide-y divide-borde">
          <li v-for="c in f.cuotas" :key="c.id" class="flex flex-wrap gap-2 py-1.5"><span class="flex-1">{{ c.descripcion || 'Cuota' }} · hasta el {{ dmy(c.fecha_limite) }}</span>
            <span class="font-medium tabular-nums">{{ c.tipo === 'PORCENTAJE' ? `${Number(c.valor)} %` : dinero(c.valor) }}</span>
            <span v-if="c.vencida" class="text-xs text-suave">vencida</span></li>
        </ul>
        <p v-else class="mt-2 text-suave">Sin cuotas: sólo se controla el total.</p>
      </div>
      <div class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
        <h2 class="mb-2 font-semibold">Política de reembolso</h2>
        <ul v-if="f.tramos.length" class="space-y-1">
          <li v-for="t in f.tramos" :key="t.dias_antes">Hasta {{ t.dias_antes }} día(s) antes de la salida: se devuelve el <b>{{ Number(t.porcentaje) }} %</b></li>
        </ul>
        <p v-else class="text-suave">Sin tramos: no hay reembolsos, salvo los excepcionales.</p>
        <p class="mt-1">{{ f.monto_inscripcion ? (f.reembolsa_inscripcion ? 'El monto de inscripción también se devuelve.' : 'El monto de inscripción no se devuelve.') : '' }}</p>
        <p class="mt-1 text-suave">Hoy rige el {{ Number(f.porcentaje_hoy) }} %.</p>
        <p v-if="f.aviso_reembolso" class="mt-2 rounded-xl bg-alerta/10 p-2 text-alerta">{{ f.aviso_reembolso }}</p>
      </div>
    </section>

    <dl v-if="f.resumen" class="grid gap-3 text-sm sm:grid-cols-3">
      <div class="rounded-2xl border border-borde bg-superficie p-4"><dt class="text-suave">Lo que deben los inscritos</dt><dd class="text-xl font-semibold tabular-nums">{{ dinero(f.resumen.esperado_total) }}</dd></div>
      <div class="rounded-2xl border border-borde bg-superficie p-4"><dt class="text-suave">Abonado</dt><dd class="text-xl font-semibold tabular-nums">{{ dinero(f.resumen.abonado_total) }}</dd></div>
      <div class="rounded-2xl border border-borde bg-superficie p-4"><dt class="text-suave">Falta</dt>
        <dd class="text-xl font-semibold tabular-nums">{{ dinero(Math.max(Number(f.resumen.esperado_total) - Number(f.resumen.abonado_total), 0)) }}</dd></div>
    </dl>

    <!-- alertas -->
    <section v-if="sinConfirmar.length || atrasados.length" class="space-y-2">
      <div v-if="sinConfirmar.length" class="rounded-2xl border border-alerta/40 bg-alerta/5 p-4 text-sm">
        <h2 class="font-semibold text-alerta">Inscripciones sin confirmar ({{ sinConfirmar.length }})</h2>
        <p class="text-suave">No cubrieron el monto de inscripción. Decida con cada uno: confirmarla igual, devolver lo que pagó o retirarlo del viaje para liberar el cupo.</p>
        <ul class="mt-2 space-y-1"><li v-for="i in sinConfirmar" :key="i.id">{{ i.nombre }}{{ i.delegacion ? ` (${i.delegacion})` : '' }}: abonó {{ dinero(i.cuenta.neto) }}
          <span v-if="i.cuenta.por_verificar" class="text-suave"> · {{ i.cuenta.por_verificar }} comprobante(s) por verificar</span></li></ul>
      </div>
      <div v-if="atrasados.length" class="rounded-2xl border border-peligro/40 bg-peligro/5 p-4 text-sm">
        <h2 class="font-semibold text-peligro">No llegaron al plan de pagos ({{ atrasados.length }})</h2>
        <ul class="mt-2 space-y-1"><li v-for="i in atrasados" :key="i.id">{{ i.nombre }}{{ i.delegacion ? ` (${i.delegacion})` : '' }}: le falta {{ dinero(i.cuenta.falta_cuotas) }}</li></ul>
      </div>
    </section>

    <!-- comprobantes por verificar -->
    <section v-if="porVerificar.length">
      <h2 class="mb-2 font-semibold">Comprobantes por verificar</h2>
      <ul class="space-y-2">
        <li v-for="g in porVerificar" :key="g.id" class="flex flex-wrap items-center gap-3 rounded-2xl border border-borde bg-superficie p-3 text-sm">
          <div class="min-w-0 flex-1"><p class="font-medium">{{ g.nombre }}<span v-if="g.delegacion" class="font-normal text-suave"> · {{ g.delegacion }}</span></p>
            <p class="text-suave">{{ g.moneda }} {{ num(g.monto) }} a {{ g.cuenta }} · {{ dmy(g.fecha) }}{{ g.nota ? ` · ${g.nota}` : '' }}</p></div>
          <PcBoton v-if="g.tiene_comprobante" variante="secundario" icono="receipt" @click="verComprobante(g)">Ver</PcBoton>
          <PcAccionesWorkflow :acciones="g.acciones" @accion="(a) => accionPago(g, a)" />
        </li>
      </ul>
    </section>

    <!-- participantes -->
    <section>
      <div class="mb-3 flex flex-wrap items-center gap-2"><h2 class="flex-1 font-titulo text-xl font-semibold">Estado de cuenta de cada participante</h2>
        <PcInput v-model="buscar" class="w-full sm:w-64" etiqueta="Buscar" icono="search" /></div>
      <PcEmptyState v-if="!listaInscritos.length" icono="payments" titulo="No hay participantes" />
      <ul v-else class="space-y-2">
        <li v-for="i in listaInscritos" :key="i.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
          <div class="flex flex-wrap items-start gap-2">
            <div class="min-w-0 flex-1"><p class="font-semibold">{{ i.nombre }}</p>
              <p class="text-suave">{{ i.opcion }}{{ i.delegacion ? ` · ${i.delegacion}` : '' }} · código {{ i.codigo }}</p></div>
            <PcEstadoBadge v-if="i.estado !== 'INSCRITA'" texto="Ya no está inscrito" tono="neutro" />
            <PcEstadoBadge v-else-if="!i.cuenta.confirmada" texto="Sin confirmar" tono="alerta" />
            <PcEstadoBadge v-if="i.cuenta.atrasado" texto="Atrasado" tono="peligro" />
          </div>
          <PcProgreso class="mt-3" :valor="Number(i.cuenta.neto)" :total="Number(i.cuenta.precio) || 1" :etiqueta="`Abonado ${dinero(i.cuenta.neto)} de ${dinero(i.cuenta.precio)}`" />
          <p class="mt-1 text-xs text-suave">Falta {{ dinero(i.cuenta.saldo) }}{{ Number(i.cuenta.excedente) ? ` · pagó de más ${dinero(i.cuenta.excedente)}` : '' }}{{ Number(i.cuenta.reembolsado) ? ` · devuelto ${dinero(i.cuenta.reembolsado)}` : '' }}
            {{ i.cuenta.confirmacion === 'MANUAL' ? ' · inscripción confirmada a mano' : '' }}</p>
          <div v-if="i.puede_pagar || i.puede_confirmar || i.puede_reembolsar" class="mt-3 flex flex-wrap justify-end gap-2">
            <PcBoton v-if="i.puede_confirmar" variante="secundario" icono="verified" @click="confirmarInscripcion(i)">Confirmar inscripción</PcBoton>
            <PcBoton v-if="i.puede_reembolsar" variante="secundario" icono="currency_exchange" @click="abrirReembolso(i)">Reembolso</PcBoton>
            <PcBoton v-if="i.puede_pagar" icono="payments" @click="abrirPago(i)">Registrar pago</PcBoton>
          </div>
        </li>
      </ul>
    </section>

    <!-- historial -->
    <section v-if="historial.length">
      <h2 class="mb-2 font-semibold">Pagos registrados</h2>
      <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
        <li v-for="g in historial" :key="g.id" class="flex flex-wrap items-center gap-3 p-3">
          <span class="min-w-0 flex-1"><b>{{ g.nombre }}</b> · {{ dmy(g.fecha) }} · {{ g.cuenta }}
            <span class="block text-xs text-suave">{{ g.canal === 'LINEA' ? 'Comprobante del participante' : 'Registrado por el equipo' }}{{ g.referencia ? ` · ${g.referencia}` : '' }}{{ !g.misma_moneda && g.monto_abonado ? ` · abonado ${dinero(g.monto_abonado)}` : '' }}{{ g.motivo ? ` · ${g.motivo}` : '' }}</span></span>
          <span class="font-semibold tabular-nums">{{ g.moneda }} {{ num(g.monto) }}</span>
          <PcEstadoBadge :texto="g.estado_descripcion" :tono="g.estado_tono" />
          <button v-if="g.tiene_comprobante" type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover" aria-label="Ver el comprobante" @click="verComprobante(g)"><PcIcono nombre="receipt" :tamano="18" /></button>
          <PcAccionesWorkflow :acciones="g.acciones" @accion="(a) => accionPago(g, a)" />
        </li>
      </ul>
    </section>
    <section v-if="f.reembolsos.length">
      <h2 class="mb-2 font-semibold">Reembolsos</h2>
      <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
        <li v-for="r in f.reembolsos" :key="r.id" class="flex flex-wrap items-center gap-3 p-3">
          <span class="min-w-0 flex-1"><b>{{ r.nombre }}</b> · {{ dmy(r.fecha) }} · {{ r.cuenta }}
            <span class="block text-xs text-suave">{{ r.motivo }}{{ r.excepcional ? ' · excepcional' : '' }} · la política sugería {{ dinero(r.sugerido) }}</span></span>
          <span class="font-semibold tabular-nums">{{ dinero(r.monto_descontado) }}</span>
          <PcEstadoBadge :texto="r.estado_descripcion" :tono="r.estado_tono" />
          <PcAccionesWorkflow :acciones="r.acciones" @accion="anularReembolso(r)" />
        </li>
      </ul>
    </section>
  </div>

  <!-- plan -->
  <PcDialog v-model="dialogoPlan" titulo="Plan de pagos y reembolsos" :descripcion="`Montos en ${f.moneda}. Puede cambiarlo cuando lo necesite.`" ancho="amplio" formulario>
    <form id="form-plan" class="space-y-5" @submit.prevent="guardarPlan">
      <PcInput v-model="plan.monto_inscripcion" :etiqueta="`Monto de inscripción (${f.moneda})`" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido"
               :ayuda="`Opcional. El primer pago que confirma la inscripción; hasta ${dinero(f.precio_minimo)}, el precio más bajo`" />
      <fieldset class="space-y-3">
        <legend class="text-sm font-semibold">Cuotas ideales</legend>
        <p class="text-xs text-suave">Cumplida cada fecha, el sistema avisa a quien no llegó y le manda la lista al equipo. Las fechas van de hoy a la salida del viaje.</p>
        <div v-for="(c, k) in plan.cuotas" :key="c.k" class="grid gap-3 rounded-2xl border border-borde p-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
          <PcFecha v-model="c.fecha_limite" etiqueta="Fecha límite" :minimo="c.fija && c.fecha_limite < f.hoy ? c.fecha_limite : f.hoy" :maximo="d10(f.fecha_salida)" requerido />
          <PcSelect v-model="c.tipo" etiqueta="Tipo" :opciones="[{ id: 'PORCENTAJE', nombre: 'Porcentaje del precio' }, { id: 'MONTO', nombre: 'Monto fijo' }]" :buscable="false" :limpiable="false" requerido />
          <PcInput v-model="c.valor" :etiqueta="c.tipo === 'PORCENTAJE' ? 'Porcentaje' : `Monto (${f.moneda})`" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un valor válido" requerido />
          <button type="button" class="inline-flex size-11 items-center justify-center self-end rounded-lg text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar la cuota ${k + 1}`" @click="plan.cuotas.splice(k, 1)"><PcIcono nombre="delete" :tamano="18" /></button>
          <PcInput v-model="c.descripcion" class="sm:col-span-4" etiqueta="Descripción" ayuda="Opcional, por ejemplo Pasajes o Hospedaje" />
        </div>
        <PcBoton v-if="plan.cuotas.length < 24" variante="secundario" icono="add" @click="plan.cuotas.push(nuevaCuota())">Agregar cuota</PcBoton>
      </fieldset>
      <fieldset class="space-y-3">
        <legend class="text-sm font-semibold">Política de reembolso</legend>
        <div v-for="(t, k) in plan.tramos" :key="t.k" class="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <PcInput v-model="t.dias_antes" etiqueta="Hasta cuántos días antes de la salida" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="De 0 a 730" requerido />
          <PcInput v-model="t.porcentaje" etiqueta="Se devuelve (%)" modo-entrada="decimal" patron="^[0-9]{1,3}([.][0-9]{1,2})?$" mensaje-patron="De 0 a 100" requerido />
          <button type="button" class="inline-flex size-11 items-center justify-center self-end rounded-lg text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar el tramo ${k + 1}`" @click="plan.tramos.splice(k, 1)"><PcIcono nombre="delete" :tamano="18" /></button>
        </div>
        <PcBoton v-if="plan.tramos.length < 10" variante="secundario" icono="add" @click="plan.tramos.push({ k: ++clave, dias_antes: '', porcentaje: '' })">Agregar tramo</PcBoton>
        <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="plan.reembolsa_inscripcion" type="checkbox" class="size-5 accent-acento" />El monto de inscripción también se devuelve</label>
        <PcTextarea v-model="plan.aviso_reembolso" etiqueta="Aviso a los participantes" :largo="1000" :filas="3"
                    ayuda="Opcional. Por ejemplo: «Ya contratamos el transporte y el hospedaje: desde ahora los reembolsos son muy difíciles»" />
      </fieldset>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(plan, { monto_inscripcion: '', cuotas: [], tramos: [], reembolsa_inscripcion: false, aviso_reembolso: '' })" />
      <PcBoton variante="secundario" @click="dialogoPlan = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-plan" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <!-- registrar pago -->
  <PcDialog v-model="dialogoPago" titulo="Registrar pago" :descripcion="pagando?.nombre" formulario>
    <form id="form-pago" class="space-y-4" @submit.prevent="guardarPago">
      <PcSelect v-model="pago.id_cuenta" etiqueta="Cuenta donde entró el dinero" :opciones="cuentasUsables" :buscable="false" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="pago.fecha" etiqueta="Fecha del pago" :minimo="d10(f.creado)" :maximo="f.hoy" requerido />
        <PcInput v-model="pago.monto" :etiqueta="`Monto (${monedaDe(pago.id_cuenta) ?? f.moneda})`" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
      </div>
      <PcInput v-if="otraMoneda(pago.id_cuenta)" v-model="pago.monto_abonado" :etiqueta="`Se abona a su cuenta (${f.moneda})`" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido"
               ayuda="Según el cambio real con el que se cambió el dinero" requerido />
      <PcInput v-model="pago.referencia" etiqueta="Referencia" ayuda="Opcional: número de operación o recibo" />
      <PcTextarea v-model="pago.nota" etiqueta="Nota" :largo="300" :filas="2" />
      <PcArchivo v-model="archivo" etiqueta="Comprobante (opcional): PDF, JPG o PNG de hasta 5 MB" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarPago" />
      <PcBoton variante="secundario" @click="dialogoPago = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-pago" :cargando="guardando">Registrar</PcBoton>
    </template>
  </PcDialog>

  <!-- confirmar pago en otra moneda -->
  <PcDialog v-model="dialogoCambio" titulo="Confirmar pago" :descripcion="confirmando ? `${confirmando.nombre}: ${confirmando.moneda} ${num(confirmando.monto)}` : ''" formulario>
    <form id="form-cambio" class="space-y-3" @submit.prevent="enviarPago(confirmando, 'CONFIRMAR_PAGO_VIAJE', { monto_abonado: abonado }, () => (dialogoCambio = false))">
      <p class="text-sm text-suave">El pago entró en otra moneda que la del viaje. Indique cuánto se abona según el cambio real.</p>
      <PcInput v-model="abonado" :etiqueta="`Se abona a su cuenta (${f.moneda})`" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="abonado = ''" />
      <PcBoton variante="secundario" @click="dialogoCambio = false">Volver</PcBoton>
      <PcBoton tipo="submit" form="form-cambio" :cargando="guardando">Confirmar</PcBoton>
    </template>
  </PcDialog>

  <!-- reembolso -->
  <PcDialog v-model="dialogoReembolso" titulo="Reembolso" :descripcion="reembolsando?.nombre" formulario>
    <form id="form-reembolso" class="space-y-4" @submit.prevent="guardarReembolso">
      <div v-if="reembolsando" class="rounded-xl bg-hover p-3 text-sm">
        <p>Abonado: <b>{{ dinero(reembolsando.cuenta.neto) }}</b> · la política sugiere devolver <b>{{ dinero(reembolsando.sugerido) }}</b> (hoy rige el {{ Number(f.porcentaje_hoy) }} %).</p>
        <p v-if="f.aviso_reembolso" class="mt-1 text-alerta">{{ f.aviso_reembolso }}</p>
      </div>
      <PcSelect v-model="reem.id_cuenta" etiqueta="Cuenta de donde sale el dinero" :opciones="cuentasUsables" :buscable="false" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="reem.fecha" etiqueta="Fecha" :minimo="d10(f.creado)" :maximo="f.hoy" requerido />
        <PcInput v-model="reem.monto_descontado" :etiqueta="`Se devuelve (${f.moneda})`" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
      </div>
      <PcInput v-if="otraMoneda(reem.id_cuenta)" v-model="reem.monto" :etiqueta="`Sale de la cuenta (${monedaDe(reem.id_cuenta)})`" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
      <p v-if="excepcional" class="rounded-xl bg-alerta/10 p-2 text-sm text-alerta">Es más de lo que sugiere la política: queda como reembolso excepcional.</p>
      <PcTextarea v-model="reem.motivo" etiqueta="Motivo" :largo="300" :filas="2" requerido />
      <PcInput v-model="reem.referencia" etiqueta="Referencia" ayuda="Opcional: número de operación o recibo" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarReembolso" />
      <PcBoton variante="secundario" @click="dialogoReembolso = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-reembolso" :cargando="guardando">Registrar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoMotivo" :titulo="motivoTitulo" formulario>
    <form id="form-motivo-pago" class="space-y-3" @submit.prevent="pendiente(motivo)">
      <p class="text-sm text-suave">{{ motivoAyuda }}</p>
      <PcTextarea v-model="motivo" etiqueta="Motivo" :largo="300" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoMotivo = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-motivo-pago" :cargando="guardando">{{ motivoTitulo }}</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoConfirmar" :titulo="confirmacion?.titulo ?? ''">
    <p class="text-sm text-suave">{{ confirmacion?.texto }}</p>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoConfirmar = false">Volver</PcBoton>
      <PcBoton :cargando="guardando" @click="confirmacion.accion()">{{ confirmacion?.boton }}</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Pagos de un viaje: plan de cuotas y política de reembolso, alertas, comprobantes por verificar y estado de cuenta.
import { computed, reactive, ref } from 'vue';
import { abrirArchivo, api, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const props = defineProps({ f: { type: Object, required: true }, idViaje: { type: Number, required: true } });
const emit = defineEmits(['cambio']);

const MONTO = '^[0-9]{1,9}([.][0-9]{1,2})?$';
const toasts = useToasts();
const { cargando: guardando, ejecutar } = useCarga();
const buscar = ref('');
const dialogoPlan = ref(false);
const dialogoPago = ref(false);
const dialogoCambio = ref(false);
const dialogoReembolso = ref(false);
const dialogoMotivo = ref(false);
const dialogoConfirmar = ref(false);
const plan = reactive({ monto_inscripcion: '', cuotas: [], tramos: [], reembolsa_inscripcion: false, aviso_reembolso: '' });
const pago = reactive({});
const reem = reactive({});
const archivo = ref(null);
const pagando = ref(null);
const confirmando = ref(null);
const reembolsando = ref(null);
const abonado = ref('');
const motivo = ref('');
const motivoTitulo = ref('');
const motivoAyuda = ref('');
const pendiente = ref(() => {});
const confirmacion = ref(null);
let clave = 0;

const d10 = (x) => (x ? String(x).slice(0, 10) : '');
const dmy = (x) => d10(x).split('-').reverse().join('/');
const num = (x) => Number(x ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dinero = (x) => `${props.f.moneda} ${num(x)}`;
const sinTilde = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const activos = computed(() => props.f.inscritos.filter((i) => i.estado === 'INSCRITA'));
const sinConfirmar = computed(() => activos.value.filter((i) => !i.cuenta.confirmada));
const atrasados = computed(() => activos.value.filter((i) => i.cuenta.atrasado));
const porVerificar = computed(() => props.f.pagos.filter((g) => g.estado === 'ENVIADO'));
const historial = computed(() => props.f.pagos.filter((g) => g.estado !== 'ENVIADO'));
const listaInscritos = computed(() => props.f.inscritos.filter((i) => !buscar.value || sinTilde(`${i.nombre} ${i.codigo} ${i.delegacion ?? ''}`).includes(sinTilde(buscar.value))));
const cuentasUsables = computed(() => props.f.cuentas.filter((c) => c.usa).map((c) => ({ id: c.id, nombre: c.nombre, descripcion: `${c.moneda} · saldo ${num(c.saldo)}` })));
const cuentaDe = (idc) => props.f.cuentas.find((c) => c.id === idc);
const monedaDe = (idc) => cuentaDe(idc)?.moneda;
const otraMoneda = (idc) => Boolean(cuentaDe(idc)) && cuentaDe(idc).id_moneda !== props.f.id_moneda;
const excepcional = computed(() => reembolsando.value && Number(reem.monto_descontado) > Number(reembolsando.value.sugerido));

const enviar = (ruta, datos, cerrar) => ejecutar(async () => {
  const r = await api.post(ruta, datos);
  toasts.exito(r.mensaje);
  cerrar?.();
  emit('cambio');
  return r;
});
const pedirMotivo = (titulo, ayuda, accion) => { motivoTitulo.value = titulo; motivoAyuda.value = ayuda; motivo.value = ''; pendiente.value = accion; dialogoMotivo.value = true; };
const confirmar = (titulo, texto, boton, accion) => { confirmacion.value = { titulo, texto, boton, accion }; dialogoConfirmar.value = true; };
const verComprobante = (g) => abrirArchivo(`/peregrinaciones/pagos/${g.id}/comprobante`).catch((e) => toasts.error(e.message));

// ---------------------------------------------------------------- plan
const nuevaCuota = () => ({ k: ++clave, id: null, fecha_limite: '', tipo: 'PORCENTAJE', valor: '', descripcion: '', fija: false });
const abrirPlan = () => {
  Object.assign(plan, {
    monto_inscripcion: props.f.monto_inscripcion ? String(Number(props.f.monto_inscripcion)) : '', reembolsa_inscripcion: props.f.reembolsa_inscripcion, aviso_reembolso: props.f.aviso_reembolso ?? '',
    cuotas: props.f.cuotas.map((c) => ({ k: ++clave, id: c.id, fecha_limite: d10(c.fecha_limite), tipo: c.tipo, valor: String(Number(c.valor)), descripcion: c.descripcion ?? '', fija: true })),
    tramos: props.f.tramos.map((t) => ({ k: ++clave, dias_antes: String(t.dias_antes), porcentaje: String(Number(t.porcentaje)) })),
  });
  dialogoPlan.value = true;
};
const guardarPlan = () => enviar('/peregrinaciones/plan-pagos', {
  id: props.idViaje, transaccion: 'CONFIGURAR_PAGOS', monto_inscripcion: plan.monto_inscripcion, reembolsa_inscripcion: plan.reembolsa_inscripcion, aviso_reembolso: plan.aviso_reembolso,
  cuotas: plan.cuotas.map(({ id, fecha_limite, tipo, valor, descripcion }) => ({ id, fecha_limite, tipo, valor, descripcion })),
  tramos: plan.tramos.map(({ dias_antes, porcentaje }) => ({ dias_antes, porcentaje })),
}, () => (dialogoPlan.value = false));

// ---------------------------------------------------------------- pagos
const limpiarPago = () => {
  Object.assign(pago, { id_cuenta: cuentasUsables.value.length === 1 ? cuentasUsables.value[0].id : null, fecha: props.f.hoy, monto: '', monto_abonado: '', referencia: '', nota: '' });
  archivo.value = null;
};
const abrirPago = (i) => { pagando.value = i; limpiarPago(); dialogoPago.value = true; };
const guardarPago = () => ejecutar(async () => {
  const r = await api.post('/peregrinaciones/pagos', { transaccion: 'REGISTRAR_PAGO_VIAJE', id_inscripcion: pagando.value.id, ...pago, monto_abonado: otraMoneda(pago.id_cuenta) ? pago.monto_abonado : null });
  if (archivo.value) await subirArchivo(`/peregrinaciones/pagos/${r.id}/comprobante`, archivo.value, { tipo: 'application/octet-stream' }).catch((e) => toasts.error(`El pago quedó registrado, pero el comprobante no: ${e.message}`));
  toasts.exito(r.mensaje);
  dialogoPago.value = false;
  emit('cambio');
});
const enviarPago = (g, transaccion, extra, cerrar) => enviar('/peregrinaciones/pagos', { id: g.id, transaccion, ...extra }, cerrar);
const accionPago = (g, a) => {
  if (a.transaccion === 'CONFIRMAR_PAGO_VIAJE') {
    if (!g.misma_moneda) { confirmando.value = g; abonado.value = ''; dialogoCambio.value = true; return; }
    confirmar('Confirmar el pago', `Se abonan ${g.moneda} ${num(g.monto)} a la cuenta de ${g.nombre} y entran a ${g.cuenta}. Verifique antes que el depósito llegó.`, 'Confirmar',
      () => enviarPago(g, a.transaccion, {}, () => (dialogoConfirmar.value = false)));
  } else if (a.transaccion === 'RECHAZAR_PAGO_VIAJE') {
    pedirMotivo('Rechazar', 'La persona recibe el motivo por correo.', (m) => enviarPago(g, a.transaccion, { motivo: m }, () => (dialogoMotivo.value = false)));
  } else {
    pedirMotivo('Anular el pago', 'El dinero deja de contar en la cuenta del participante y sale de la cuenta donde entró.', (m) => enviarPago(g, a.transaccion, { motivo: m }, () => (dialogoMotivo.value = false)));
  }
};
const confirmarInscripcion = (i) => confirmar('Confirmar la inscripción', `${i.nombre} abonó ${dinero(i.cuenta.neto)}, menos que el monto de inscripción (${dinero(props.f.monto_inscripcion)}). ¿La confirma igual?`,
  'Confirmar', () => enviar('/peregrinaciones/inscripciones/confirmar', { id: i.id, transaccion: 'CONFIRMAR_INSCRIPCION' }, () => (dialogoConfirmar.value = false)));

// ---------------------------------------------------------------- reembolsos
const limpiarReembolso = () => Object.assign(reem, {
  id_cuenta: cuentasUsables.value.length === 1 ? cuentasUsables.value[0].id : null, fecha: props.f.hoy,
  monto_descontado: reembolsando.value && Number(reembolsando.value.sugerido) ? String(Number(reembolsando.value.sugerido)) : '', monto: '', motivo: '', referencia: '',
});
const abrirReembolso = (i) => { reembolsando.value = i; limpiarReembolso(); dialogoReembolso.value = true; };
const guardarReembolso = () => enviar('/peregrinaciones/reembolsos', {
  transaccion: 'REGISTRAR_REEMBOLSO', id_inscripcion: reembolsando.value.id, ...reem, monto: otraMoneda(reem.id_cuenta) ? reem.monto : null,
}, () => (dialogoReembolso.value = false));
const anularReembolso = (r) => pedirMotivo('Anular el reembolso', 'El dinero vuelve a contar en la cuenta del participante y en la cuenta de donde salió.',
  (m) => enviar('/peregrinaciones/reembolsos', { id: r.id, transaccion: 'ANULAR_REEMBOLSO', motivo: m }, () => (dialogoMotivo.value = false)));
</script>
