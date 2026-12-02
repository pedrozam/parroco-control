<template>
  <div class="space-y-6">
    <section class="flex flex-wrap items-start gap-3 rounded-2xl border border-borde bg-superficie p-4 text-sm">
      <div class="min-w-0 flex-1">
        <h2 class="font-semibold">Ayuda y becas desde la página del viaje</h2>
        <p class="text-suave">Ayuda por código: <b>{{ a.ayuda_publica ? 'activa' : 'desactivada' }}</b>{{ a.tope_ayuda ? ` · tope de ${dinero(a.tope_ayuda)} por persona` : ' · tope: lo que le falta a cada uno' }}
          · Becas: <b>{{ a.becas_publica ? 'activas' : 'desactivadas' }}</b>{{ (a.ayuda_publica || a.becas_publica) && !a.abiertos ? ' · fuera de plazo (se reciben hasta la salida)' : '' }}</p>
      </div>
      <PcBoton v-if="a.puede_configurar" variante="secundario" icono="volunteer_activism" @click="abrirConfig">Configurar</PcBoton>
    </section>

    <dl class="grid gap-3 text-sm sm:grid-cols-2">
      <div v-for="fo in FONDOS" :key="fo.id" class="rounded-2xl border border-borde bg-superficie p-4">
        <dt class="text-suave">{{ fo.nombre }}</dt><dd class="text-2xl font-semibold tabular-nums">{{ dinero(a.fondos[fo.id]) }}</dd>
        <dd class="text-xs text-suave">{{ fo.ayuda }}</dd>
        <dd v-if="a.maneja && Number(a.fondos[fo.id]) > 0" class="mt-2"><PcBoton variante="secundario" icono="redeem" @click="abrirAsignar(fo.id)">Asignar</PcBoton></dd>
      </div>
    </dl>

    <section v-if="porVerificar.length">
      <h2 class="mb-2 font-semibold">Aportes por verificar</h2>
      <ul class="space-y-2">
        <li v-for="x in porVerificar" :key="x.id" class="flex flex-wrap items-center gap-3 rounded-2xl border border-borde bg-superficie p-3 text-sm">
          <div class="min-w-0 flex-1"><p class="font-medium">{{ x.destino === 'AYUDA' ? `Ayuda para ${x.participante}` : 'Donación para becas' }}</p>
            <p class="text-suave">{{ x.donante }}{{ x.anonimo ? ' (pidió quedar anónimo)' : '' }} · {{ x.correo }} · {{ x.moneda }} {{ num(x.monto) }} a {{ x.cuenta }}</p>
            <p v-if="x.destino === 'AYUDA'" class="text-xs text-suave">Puede recibir hasta {{ dinero(x.cupo) }}; lo demás quedará como excedente.</p></div>
          <PcBoton v-if="x.tiene_comprobante" variante="secundario" icono="receipt" @click="ver(`/peregrinaciones/aportes/${x.id}/comprobante`)">Ver</PcBoton>
          <PcAccionesWorkflow :acciones="x.acciones" @accion="(ac) => accionAporte(x, ac)" />
        </li>
      </ul>
    </section>

    <section v-if="excedentes.length">
      <h2 class="mb-2 font-semibold">Excedentes por decidir</h2>
      <ul class="space-y-2">
        <li v-for="x in excedentes" :key="x.id" class="flex flex-wrap items-center gap-3 rounded-2xl border border-alerta/40 bg-alerta/5 p-3 text-sm">
          <span class="min-w-0 flex-1">Ayuda de {{ x.donante }} para {{ x.participante }}: sobran <b>{{ dinero(x.excedente) }}</b></span>
          <PcBoton v-if="x.puede_resolver" variante="secundario" icono="call_split" @click="abrirExcedente(x)">Decidir</PcBoton>
        </li>
      </ul>
    </section>

    <!-- actividades -->
    <section>
      <div class="mb-3 flex flex-wrap items-center gap-2"><h2 class="flex-1 font-titulo text-xl font-semibold">Actividades para recaudar</h2>
        <PcBoton v-if="a.maneja" icono="storefront" @click="abrirActividad(null)">Nueva actividad</PcBoton></div>
      <PcEmptyState v-if="!a.actividades.length" icono="storefront" titulo="Todavía no hay actividades" />
      <ul v-else class="space-y-3">
        <li v-for="x in a.actividades" :key="x.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
          <div class="flex flex-wrap items-start gap-2">
            <div class="min-w-0 flex-1"><p class="font-semibold">{{ x.titulo }}</p>
              <p class="text-suave">{{ x.tipo_nombre }} · {{ dmy(x.fecha) }} · {{ REPARTOS[x.reparto] }}</p>
              <p class="text-xs text-suave">{{ x.miembros.map((m) => m.nombre + (m.responsable ? ' (responsable)' : '')).join(', ') || 'Sin participantes' }}</p></div>
            <PcEstadoBadge :texto="x.estado_descripcion" :tono="x.estado_tono" />
          </div>
          <p class="mt-2">Ingresos {{ dinero(x.ingresos) }} · gastos {{ dinero(x.gastos) }} · <b>ganancia {{ dinero(Number(x.ingresos) - Number(x.gastos)) }}</b></p>
          <ul v-if="x.registros.length" class="mt-2 divide-y divide-borde rounded-xl border border-borde">
            <li v-for="r in x.registros" :key="r.id" class="flex flex-wrap items-center gap-2 p-2">
              <span class="min-w-0 flex-1">{{ r.tipo === 'INGRESO' ? 'Ingreso' : 'Gasto' }}: {{ r.descripcion }}<span class="block text-xs text-suave">{{ dmy(r.fecha) }} · {{ r.por }}{{ r.cuenta ? ` · ${r.cuenta}` : '' }}{{ r.motivo ? ` · ${r.motivo}` : '' }}</span></span>
              <span class="tabular-nums">{{ dinero(r.monto) }}</span>
              <PcEstadoBadge :texto="r.estado_descripcion" :tono="r.estado_tono" />
              <button v-if="r.tiene_comprobante" type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover" aria-label="Ver el comprobante" @click="ver(`/peregrinaciones/actividades/registros/${r.id}/comprobante`)"><PcIcono nombre="receipt" :tamano="18" /></button>
              <PcAccionesWorkflow :acciones="r.acciones" @accion="(ac) => accionRegistro(r, ac)" :eliminar="{ clave: 'REGISTROS_ACTIVIDAD', id: r.id, nombre: 'el registro' }" @eliminado="emit('cambio')" />
            </li>
          </ul>
          <PcVentasActividad v-if="x.estado !== 'CANCELADA'" :id-actividad="x.id" @cambio="$emit('cambio')" />
          <div v-if="x.acciones.length" class="mt-3 flex flex-wrap justify-end gap-2">
            <PcBoton v-if="x.estado === 'ABIERTA' && a.maneja" variante="secundario" icono="add" @click="abrirRegistro(x)">Ingreso o gasto</PcBoton>
            <PcAccionesWorkflow :acciones="x.acciones" @accion="(ac) => accionActividad(x, ac)" :eliminar="{ clave: 'ACTIVIDADES_VIAJE', id: x.id, nombre: x.titulo }" @eliminado="emit('cambio')" />
          </div>
        </li>
      </ul>
    </section>

    <!-- abonos -->
    <section>
      <h2 class="mb-2 font-titulo text-xl font-semibold">Abonos de otros a cada participante</h2>
      <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
        <li v-for="i in a.inscritos" :key="i.id" class="p-3">
          <p><b>{{ i.nombre }}</b> · código {{ i.codigo }}{{ i.delegacion ? ` · ${i.delegacion}` : '' }} · le falta {{ dinero(i.falta) }}</p>
          <ul v-if="i.abonos.length" class="mt-1 space-y-1">
            <li v-for="b in i.abonos" :key="b.id" class="flex flex-wrap items-center gap-2 text-xs">
              <span class="flex-1">{{ ORIGENES[b.origen] }}{{ b.donante ? ` de ${b.donante}` : '' }}{{ b.descripcion !== ORIGENES[b.origen] ? ` · ${b.descripcion}` : '' }}</span><span class="tabular-nums">{{ dinero(b.monto) }}</span>
              <button v-if="a.maneja" type="button" class="rounded-lg px-2 py-1 text-suave hover:bg-hover hover:text-peligro" @click="anularAbono(b)">Anular</button>
            </li>
          </ul>
          <p v-else class="text-xs text-suave">Sin abonos de otros</p>
        </li>
      </ul>
    </section>

    <section v-if="historial.length">
      <h2 class="mb-2 font-semibold">Aportes recibidos</h2>
      <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
        <li v-for="x in historial" :key="x.id" class="flex flex-wrap items-center gap-3 p-3">
          <span class="min-w-0 flex-1">{{ x.destino === 'AYUDA' ? `Ayuda para ${x.participante}` : 'Becas' }} · {{ x.donante }}{{ x.anonimo ? ' (anónimo)' : '' }}
            <span class="block text-xs text-suave">{{ dmy(x.fecha) }}{{ x.destino === 'AYUDA' && x.estado === 'CONFIRMADO' ? ` · abonado ${dinero(x.abonado)}` : '' }}{{ Number(x.excedente) ? ` · excedente ${dinero(x.excedente)} (${DESTINOS[x.excedente_destino]})` : '' }}{{ x.motivo ? ` · ${x.motivo}` : '' }}</span></span>
          <span class="tabular-nums">{{ x.moneda }} {{ num(x.monto) }}</span>
          <PcEstadoBadge :texto="x.estado_descripcion" :tono="x.estado_tono" />
        </li>
      </ul>
    </section>
  </div>

  <PcDialog v-model="dialogoConfig" titulo="Ayuda y becas" descripcion="Se reciben desde la página pública del viaje, hasta la salida." formulario>
    <form id="form-apoyos" class="space-y-3" @submit.prevent="enviar('/peregrinaciones/apoyos', { id: idViaje, transaccion: 'CONFIGURAR_APOYOS', ...config }, () => (dialogoConfig = false))">
      <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="config.ayuda_publica" type="checkbox" class="size-5 accent-acento" />Recibir ayudas para cada participante con su código</label>
      <PcInput v-if="config.ayuda_publica" v-model="config.tope_ayuda" :etiqueta="`Tope de ayuda por persona (${a.moneda})`" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido"
               ayuda="Opcional. Sin tope, cada uno recibe hasta lo que le falta pagar" />
      <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="config.becas_publica" type="checkbox" class="size-5 accent-acento" />Recibir donaciones para becas (sólo se publica el total)</label>
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoConfig = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-apoyos" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoAsignar" :titulo="asignar.fondo === 'BECAS' ? 'Asignar una beca' : 'Asignar del fondo común'" :descripcion="`Disponible: ${dinero(a.fondos[asignar.fondo])}`" formulario>
    <form id="form-asignar" class="space-y-4" @submit.prevent="enviar('/peregrinaciones/fondos', { transaccion: 'ASIGNAR_FONDO', ...asignar }, () => (dialogoAsignar = false))">
      <PcSelect v-model="asignar.id_inscripcion" etiqueta="Participante" :opciones="a.inscritos.filter((i) => Number(i.falta) > 0).map((i) => ({ id: i.id, nombre: i.nombre, descripcion: `le falta ${dinero(i.falta)}` }))" requerido />
      <PcInput v-model="asignar.monto" :etiqueta="`Monto (${a.moneda})`" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
      <PcInput v-model="asignar.descripcion" etiqueta="Detalle" ayuda="Opcional, por ejemplo Beca parcial" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(asignar, { id_inscripcion: null, monto: '', descripcion: '' })" />
      <PcBoton variante="secundario" @click="dialogoAsignar = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-asignar" :cargando="guardando">Asignar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoCambio" titulo="Confirmar aporte" :descripcion="aporte ? `${aporte.moneda} ${num(aporte.monto)}` : ''" formulario>
    <form id="form-cambio-aporte" class="space-y-3" @submit.prevent="enviar('/peregrinaciones/aportes', { id: aporte.id, transaccion: 'CONFIRMAR_APORTE', monto_viaje: montoViaje }, () => (dialogoCambio = false))">
      <p class="text-sm text-suave">El aporte entró en otra moneda que la del viaje. Indique cuánto vale según el cambio real.</p>
      <PcInput v-model="montoViaje" :etiqueta="`Vale (${a.moneda})`" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoCambio = false">Volver</PcBoton>
      <PcBoton tipo="submit" form="form-cambio-aporte" :cargando="guardando">Confirmar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoExcedente" titulo="Excedente de una ayuda" :descripcion="aporte ? `Sobran ${dinero(aporte.excedente)}` : ''" formulario>
    <form id="form-excedente" class="space-y-4" @submit.prevent="enviar('/peregrinaciones/aportes', { id: aporte.id, transaccion: 'RESOLVER_EXCEDENTE', ...excedente }, () => (dialogoExcedente = false))">
      <PcSelect v-model="excedente.destino" etiqueta="Qué se hace" :opciones="Object.entries(DESTINOS).filter(([k]) => k !== 'PENDIENTE' && k !== 'DEVUELTO').map(([id, nombre]) => ({ id, nombre })).concat([{ id: 'DEVOLVER', nombre: 'Devolver al donante' }])" :buscable="false" requerido />
      <template v-if="excedente.destino === 'DEVOLVER'">
        <PcSelect v-model="excedente.id_cuenta" etiqueta="Cuenta de donde sale" :opciones="a.cuentas.map((c) => ({ id: c.id, nombre: c.nombre, descripcion: `${c.moneda} · saldo ${num(c.saldo)}` }))" :buscable="false" requerido />
        <PcInput v-if="otraMoneda(excedente.id_cuenta)" v-model="excedente.monto" etiqueta="Sale de la cuenta" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
      </template>
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoExcedente = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-excedente" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoActividad" :titulo="act.id ? 'Editar actividad' : 'Nueva actividad'" ancho="amplio" formulario>
    <form id="form-actividad" class="space-y-4" @submit.prevent="guardarActividad">
      <PcInput v-model="act.titulo" etiqueta="Actividad" ayuda="Por ejemplo, Venta de api y buñuelos" requerido />
      <div class="grid gap-4 sm:grid-cols-3">
        <PcSelect v-model="act.tipo" etiqueta="Tipo" :opciones="a.tipos" :buscable="false" requerido />
        <PcFecha v-model="act.fecha" etiqueta="Fecha" :minimo="d10(a.creado)" :maximo="d10(a.fecha_regreso)" requerido />
        <PcSelect v-model="act.reparto" etiqueta="Cómo se reparte la ganancia" :opciones="Object.entries(REPARTOS).map(([id, nombre]) => ({ id, nombre }))" :buscable="false" :limpiable="false" requerido />
      </div>
      <PcSelect v-model="act.miembros" etiqueta="Participantes que organizan" multiple :opciones="opcionesInscritos" :requerido="act.reparto !== 'FONDO_COMUN'"
                :ayuda="act.reparto === 'FONDO_COMUN' ? 'Opcional' : 'Entre ellos se reparte la ganancia'" />
      <PcSelect v-model="act.responsables" etiqueta="Responsables (declaran ingresos y gastos)" multiple :opciones="opcionesInscritos.filter((o) => act.miembros.includes(o.id))" ayuda="Opcional" />
      <PcTextarea v-model="act.descripcion" etiqueta="Detalle" :largo="2000" :filas="2" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarActividad" />
      <PcBoton variante="secundario" @click="dialogoActividad = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-actividad" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoRegistro" :titulo="registro.id ? 'Confirmar' : 'Ingreso o gasto'" :descripcion="enActividad?.titulo" formulario>
    <form id="form-registro" class="space-y-4" @submit.prevent="guardarRegistro">
      <template v-if="!registro.id">
        <div class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Tipo">
          <button v-for="t in [{ id: 'INGRESO', n: 'Ingreso' }, { id: 'GASTO', n: 'Gasto' }]" :key="t.id" type="button" role="radio" :aria-checked="registro.tipo === t.id"
                  class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium" :class="registro.tipo === t.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="registro.tipo = t.id">{{ t.n }}</button>
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcFecha v-model="registro.fecha" etiqueta="Fecha" :minimo="registro.tipo === 'GASTO' ? null : d10(a.creado)" :maximo="a.hoy" requerido />
          <PcInput v-model="registro.monto" :etiqueta="`Monto (${a.moneda})`" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
        </div>
        <PcInput v-model="registro.descripcion" etiqueta="Detalle" requerido />
      </template>
      <PcSelect v-model="registro.id_cuenta" :etiqueta="registro.tipo === 'GASTO' ? 'Cuenta de donde sale' : 'Cuenta donde entra'"
                :opciones="a.cuentas.filter((c) => c.id_moneda === a.id_moneda).map((c) => ({ id: c.id, nombre: c.nombre, descripcion: `saldo ${num(c.saldo)}` }))" :buscable="false" requerido />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoRegistro = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-registro" :cargando="guardando">{{ registro.id ? 'Confirmar' : 'Registrar' }}</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoMontos" titulo="Repartir la ganancia" :descripcion="enActividad ? `Ganancia: ${dinero(Number(enActividad.ingresos) - Number(enActividad.gastos))}. Lo que no reparta va al fondo común.` : ''" formulario>
    <form id="form-montos" class="space-y-3" @submit.prevent="enviar('/peregrinaciones/actividades', { id: enActividad.id, transaccion: 'REPARTIR_ACTIVIDAD', montos: Object.fromEntries(Object.entries(montos).filter(([, m]) => m)) }, () => (dialogoMontos = false))">
      <PcInput v-for="m in enActividad?.miembros ?? []" :key="m.id_inscripcion" v-model="montos[m.id_inscripcion]" :etiqueta="m.nombre" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoMontos = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-montos" :cargando="guardando">Repartir</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoMotivo" :titulo="motivoTitulo" formulario>
    <form id="form-motivo-apoyo" class="space-y-3" @submit.prevent="pendiente(motivo)">
      <PcTextarea v-model="motivo" etiqueta="Motivo" :largo="300" requerido />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoMotivo = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-motivo-apoyo" :cargando="guardando">{{ motivoTitulo }}</PcBoton>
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
// Apoyos de un viaje: ayudas por código, becas, fondo común, actividades para recaudar y los abonos de cada participante.
import { computed, reactive, ref } from 'vue';
import { abrirArchivo, api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const props = defineProps({ a: { type: Object, required: true }, idViaje: { type: Number, required: true } });
const emit = defineEmits(['cambio']);

const MONTO = '^[0-9]{1,9}([.][0-9]{1,2})?$';
const FONDOS = [{ id: 'BECAS', nombre: 'Fondo de becas', ayuda: 'Donaciones para becas y excedentes que usted destine' },
  { id: 'COMUN', nombre: 'Fondo común', ayuda: 'Lo que sobra de las actividades y de las ayudas' }];
const REPARTOS = { IGUALES: 'En partes iguales entre quienes organizan', MONTOS: 'En montos que usted fija', FONDO_COMUN: 'Todo al fondo común' };
const ORIGENES = { AYUDA: 'Ayuda', BECA: 'Beca', FONDO: 'Fondo común', ACTIVIDAD: 'Actividad' };
const DESTINOS = { PENDIENTE: 'por decidir', COMUN: 'Al fondo común', BECAS: 'Al fondo de becas', DEVUELTO: 'devuelto' };
const toasts = useToasts();
const { cargando: guardando, ejecutar } = useCarga();
const dialogoConfig = ref(false);
const dialogoAsignar = ref(false);
const dialogoCambio = ref(false);
const dialogoExcedente = ref(false);
const dialogoActividad = ref(false);
const dialogoRegistro = ref(false);
const dialogoMontos = ref(false);
const dialogoMotivo = ref(false);
const dialogoConfirmar = ref(false);
const config = reactive({});
const asignar = reactive({ fondo: 'BECAS' });
const aporte = ref(null);
const montoViaje = ref('');
const excedente = reactive({});
const act = reactive({ miembros: [], responsables: [] });
const registro = reactive({});
const enActividad = ref(null);
const montos = reactive({});
const motivo = ref('');
const motivoTitulo = ref('');
const pendiente = ref(() => {});
const confirmacion = ref(null);

const d10 = (x) => (x ? String(x).slice(0, 10) : '');
const dmy = (x) => d10(x).split('-').reverse().join('/');
const num = (x) => Number(x ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dinero = (x) => `${props.a.moneda} ${num(x)}`;
const porVerificar = computed(() => props.a.aportes.filter((x) => x.estado === 'ENVIADO'));
const excedentes = computed(() => props.a.aportes.filter((x) => x.excedente_destino === 'PENDIENTE'));
const historial = computed(() => props.a.aportes.filter((x) => x.estado !== 'ENVIADO'));
const opcionesInscritos = computed(() => props.a.inscritos.map((i) => ({ id: i.id, nombre: i.nombre, descripcion: i.delegacion })));
const otraMoneda = (idc) => { const c = props.a.cuentas.find((x) => x.id === idc); return Boolean(c) && c.id_moneda !== props.a.id_moneda; };

const enviar = (ruta, datos, cerrar) => ejecutar(async () => {
  const r = await api.post(ruta, datos);
  toasts.exito(r.mensaje);
  cerrar?.();
  emit('cambio');
});
const ver = (ruta) => abrirArchivo(ruta).catch((e) => toasts.error(e.message));
const pedirMotivo = (titulo, accion) => { motivoTitulo.value = titulo; motivo.value = ''; pendiente.value = accion; dialogoMotivo.value = true; };

const abrirConfig = () => { Object.assign(config, { ayuda_publica: props.a.ayuda_publica, becas_publica: props.a.becas_publica, tope_ayuda: props.a.tope_ayuda ? String(Number(props.a.tope_ayuda)) : '' }); dialogoConfig.value = true; };
const abrirAsignar = (fondo) => { Object.assign(asignar, { fondo, id_inscripcion: null, monto: '', descripcion: '' }); dialogoAsignar.value = true; };

const accionAporte = (x, ac) => {
  aporte.value = x;
  if (ac.transaccion === 'RECHAZAR_APORTE') {
    pedirMotivo('Rechazar el aporte', (m) => enviar('/peregrinaciones/aportes', { id: x.id, transaccion: ac.transaccion, motivo: m }, () => (dialogoMotivo.value = false)));
  } else if (!x.misma_moneda) { montoViaje.value = ''; dialogoCambio.value = true; }
  else {
    confirmacion.value = { titulo: 'Confirmar el aporte', boton: 'Confirmar', texto: `Verifique que llegaron ${x.moneda} ${num(x.monto)} a ${x.cuenta}.`,
      accion: () => enviar('/peregrinaciones/aportes', { id: x.id, transaccion: ac.transaccion }, () => (dialogoConfirmar.value = false)) };
    dialogoConfirmar.value = true;
  }
};
const abrirExcedente = (x) => { aporte.value = x; Object.assign(excedente, { destino: 'BECAS', id_cuenta: null, monto: '' }); dialogoExcedente.value = true; };
const anularAbono = (b) => pedirMotivo('Anular el abono', (m) => enviar('/peregrinaciones/fondos', { transaccion: 'ANULAR_ABONO', id_abono: b.id, motivo: m }, () => (dialogoMotivo.value = false)));

// ---------------------------------------------------------------- actividades
const limpiarActividad = () => Object.assign(act, { titulo: '', tipo: null, fecha: props.a.hoy, reparto: 'IGUALES', miembros: [], responsables: [], descripcion: '' });
const abrirActividad = (x) => {
  Object.assign(act, { id: x?.id ?? null });
  limpiarActividad();
  if (x) Object.assign(act, { titulo: x.titulo, tipo: x.tipo, fecha: d10(x.fecha), reparto: x.reparto, descripcion: x.descripcion ?? '',
    miembros: x.miembros.map((m) => m.id_inscripcion), responsables: x.miembros.filter((m) => m.responsable).map((m) => m.id_inscripcion) });
  dialogoActividad.value = true;
};
const guardarActividad = () => enviar('/peregrinaciones/actividades', {
  id: act.id, id_viaje: props.idViaje, transaccion: act.id ? 'EDITAR_ACTIVIDAD' : 'CREAR_ACTIVIDAD', titulo: act.titulo, tipo: act.tipo, fecha: act.fecha, reparto: act.reparto,
  descripcion: act.descripcion, miembros: act.miembros.map((idm) => ({ id_inscripcion: idm, responsable: act.responsables.includes(idm) })),
}, () => (dialogoActividad.value = false));
const accionActividad = (x, ac) => {
  enActividad.value = x;
  if (ac.transaccion === 'EDITAR_ACTIVIDAD') abrirActividad(x);
  else if (ac.transaccion === 'CANCELAR_ACTIVIDAD') pedirMotivo('Cancelar la actividad', (m) => enviar('/peregrinaciones/actividades', { id: x.id, transaccion: ac.transaccion, motivo: m }, () => (dialogoMotivo.value = false)));
  else if (x.reparto === 'MONTOS') { Object.keys(montos).forEach((k) => delete montos[k]); dialogoMontos.value = true; }
  else {
    confirmacion.value = { titulo: 'Cerrar y repartir', boton: 'Repartir',
      texto: x.reparto === 'IGUALES' ? `La ganancia de ${dinero(Number(x.ingresos) - Number(x.gastos))} se reparte en partes iguales entre ${x.miembros.length} participante(s); nadie recibe más de lo que le falta y lo que sobra va al fondo común.`
        : `La ganancia de ${dinero(Number(x.ingresos) - Number(x.gastos))} va al fondo común.`,
      accion: () => enviar('/peregrinaciones/actividades', { id: x.id, transaccion: ac.transaccion }, () => (dialogoConfirmar.value = false)) };
    dialogoConfirmar.value = true;
  }
};
const abrirRegistro = (x) => {
  enActividad.value = x;
  Object.assign(registro, { id: null, tipo: 'INGRESO', fecha: props.a.hoy, monto: '', descripcion: '', id_cuenta: null });
  dialogoRegistro.value = true;
};
const guardarRegistro = () => enviar('/peregrinaciones/actividades/registros', registro.id
  ? { id: registro.id, transaccion: 'CONFIRMAR_REGISTRO', id_cuenta: registro.id_cuenta }
  : { id_actividad: enActividad.value.id, transaccion: 'REGISTRAR_DIRECTO', tipo: registro.tipo, fecha: registro.fecha, monto: registro.monto, descripcion: registro.descripcion, id_cuenta: registro.id_cuenta },
() => (dialogoRegistro.value = false));
const accionRegistro = (r, ac) => {
  if (ac.transaccion === 'RECHAZAR_REGISTRO') { pedirMotivo('Rechazar', (m) => enviar('/peregrinaciones/actividades/registros', { id: r.id, transaccion: ac.transaccion, motivo: m }, () => (dialogoMotivo.value = false))); return; }
  Object.assign(registro, { id: r.id, tipo: r.tipo, id_cuenta: null });
  dialogoRegistro.value = true;
};
</script>
