<template>
  <div class="space-y-6">
    <dl v-if="f.resumen" class="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
      <div v-for="r in f.resumen.por_moneda" :key="r.moneda" class="rounded-2xl border border-borde bg-superficie p-4">
        <dt class="text-suave">Saldo en {{ r.moneda }}</dt><dd class="text-xl font-semibold tabular-nums">{{ r.moneda }} {{ num(r.saldo) }}</dd>
        <dd class="text-xs text-suave">Entró {{ num(r.ingresos) }} · salió {{ num(r.gastos) }} (sin contar traspasos)</dd>
      </div>
    </dl>
    <p v-if="f.contable" class="rounded-xl bg-hover p-3 text-sm text-suave">Las cuentas en bolivianos son las de Contabilidad de la parroquia: todo lo del viaje entra allí con su centro de costo.</p>

    <section>
      <div class="mb-3 flex flex-wrap items-center gap-2"><h2 class="flex-1 font-titulo text-xl font-semibold">Cuentas</h2>
        <PcBoton v-if="f.activo || f.maneja" icono="add" @click="abrirCuenta(null)">Nueva cuenta</PcBoton></div>
      <PcEmptyState v-if="!f.cuentas.length" icono="account_balance_wallet" titulo="Todavía no hay cuentas">
        <p class="text-sm text-suave">Cree una cuenta de banco con su QR para que los participantes paguen, y las de efectivo de quienes reciben dinero.</p>
      </PcEmptyState>
      <ul v-else class="grid gap-3 md:grid-cols-2">
        <li v-for="c in f.cuentas" :key="c.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm" :class="c.estado === 'INACTIVA' && 'opacity-60'">
          <div class="flex flex-wrap items-start gap-2">
            <PcIcono :nombre="c.tipo === 'BANCO' ? 'account_balance' : 'payments'" :tamano="20" class="text-acento" />
            <div class="min-w-0 flex-1"><p class="font-semibold">{{ c.nombre }}</p>
              <p class="text-suave">{{ c.tipo === 'BANCO' ? [c.banco, c.numero].filter(Boolean).join(' · ') : `A cargo de ${c.responsable}` }}</p>
              <p v-if="c.cuenta_contable" class="text-xs text-suave">En Contabilidad: {{ c.cuenta_contable }}</p>
              <p v-if="c.tipo === 'BANCO'" class="text-xs text-suave">{{ c.para_pagos ? 'Los participantes pagan aquí' : 'No se muestra a los participantes' }}{{ c.para_pagos && !c.tiene_qr ? ' · falta el QR' : '' }}</p></div>
            <p class="text-right font-semibold tabular-nums">{{ c.moneda }} {{ num(c.saldo) }}</p>
          </div>
          <div class="mt-3 flex flex-wrap justify-end gap-2">
            <PcBoton v-if="c.tipo === 'BANCO' && c.tiene_qr" variante="secundario" icono="qr_code_2" @click="verQr(c)">Ver QR</PcBoton>
            <PcBoton v-if="c.tipo === 'BANCO' && c.qr_propio && c.puede_editar && c.estado === 'ACTIVA'" variante="secundario" icono="upload" @click="abrirQr(c)">{{ c.tiene_qr ? 'Cambiar QR' : 'Subir QR' }}</PcBoton>
            <PcAccionesWorkflow :acciones="c.acciones" @accion="(a) => accionCuenta(c, a)" />
          </div>
        </li>
      </ul>
    </section>

    <section v-if="f.resumen?.gastos.length">
      <h2 class="mb-2 font-semibold">Gastos por categoría</h2>
      <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
        <li v-for="g in f.resumen.gastos" :key="`${g.categoria}${g.moneda}`" class="flex gap-3 p-3"><span class="flex-1">{{ g.categoria }}</span><span class="font-semibold tabular-nums">{{ g.moneda }} {{ num(g.monto) }}</span></li>
      </ul>
    </section>

    <section>
      <div class="mb-3 flex flex-wrap items-center gap-2"><h2 class="flex-1 font-titulo text-xl font-semibold">Movimientos</h2>
        <PcBoton v-if="f.activo && (f.maneja || propias.length)" icono="add" @click="abrirMovimiento">{{ f.maneja ? 'Registrar movimiento' : 'Depositar efectivo' }}</PcBoton></div>
      <p class="mb-3 text-xs text-suave">Los pagos de los participantes y los reembolsos entran solos. Se registran hasta el {{ dmy(f.ventana_hasta) }}.</p>
      <PcEmptyState v-if="!f.movimientos.length" icono="receipt_long" titulo="Todavía no hay movimientos" />
      <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
        <li v-for="m in f.movimientos" :key="m.id" class="flex flex-wrap items-center gap-3 p-3" :class="m.estado === 'ANULADO' && 'opacity-60'">
          <PcIcono :nombre="ICONOS[m.tipo]" :tamano="18" :class="m.tipo === 'INGRESO' ? 'text-exito' : m.tipo === 'GASTO' ? 'text-peligro' : 'text-acento'" />
          <span class="min-w-0 flex-1"><b>{{ m.descripcion }}</b>
            <span class="block text-xs text-suave">{{ dmy(m.fecha) }} · {{ m.tipo === 'TRASPASO' ? `${m.cuenta} → ${m.cuenta_destino}` : m.cuenta }}{{ m.categoria ? ` · ${m.categoria}` : '' }}{{ m.referencia ? ` · ${m.referencia}` : '' }}{{ m.motivo ? ` · ${m.motivo}` : '' }}</span></span>
          <span class="text-right font-semibold tabular-nums">{{ m.tipo === 'GASTO' ? '−' : '' }}{{ m.moneda }} {{ num(m.monto) }}
            <span v-if="m.tipo === 'TRASPASO' && m.moneda !== m.moneda_destino" class="block text-xs font-normal text-suave">→ {{ m.moneda_destino }} {{ num(m.monto_destino) }}</span></span>
          <PcEstadoBadge v-if="m.estado === 'ANULADO'" :texto="m.estado_descripcion" :tono="m.estado_tono" />
          <button v-if="m.tiene_adjunto" type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover" aria-label="Ver el comprobante" @click="verAdjunto(m)"><PcIcono nombre="receipt" :tamano="18" /></button>
          <button v-else-if="m.puede_adjuntar && m.origen === 'MANUAL'" type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover" aria-label="Adjuntar el comprobante" @click="abrirAdjunto(m)"><PcIcono nombre="attach_file" :tamano="18" /></button>
          <PcAccionesWorkflow :acciones="m.acciones" @accion="anular(m)" />
        </li>
      </ul>
    </section>
  </div>

  <!-- cuenta -->
  <PcDialog v-model="dialogoCuenta" :titulo="cuenta.id ? 'Editar cuenta' : 'Nueva cuenta'" formulario>
    <form id="form-cuenta" class="space-y-4" @submit.prevent="guardarCuenta">
      <div v-if="!cuenta.id && f.maneja" class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Tipo de cuenta">
        <button v-for="t in [{ id: 'BANCO', n: 'De banco' }, { id: 'EFECTIVO', n: 'De efectivo' }]" :key="t.id" type="button" role="radio" :aria-checked="cuenta.tipo === t.id"
                class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium" :class="cuenta.tipo === t.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="cuenta.tipo = t.id">{{ t.n }}</button>
      </div>
      <PcSelect v-model="cuenta.id_moneda" etiqueta="Moneda" :opciones="monedas" :buscable="false" :limpiable="false" requerido />
      <template v-if="cuenta.tipo === 'BANCO'">
        <PcSelect v-if="deContabilidad" v-model="cuenta.id_cuenta_contable" etiqueta="Cuenta de banco de Contabilidad" :opciones="contables" :buscable="false" requerido
                  ayuda="Las cuentas en bolivianos de la parroquia se eligen de Contabilidad" />
        <template v-else>
          <PcInput v-model="cuenta.nombre" etiqueta="Nombre" ayuda="Por ejemplo, Cuenta del viaje en el BNB" requerido />
          <div class="grid gap-4 sm:grid-cols-2">
            <PcInput v-model="cuenta.banco" etiqueta="Banco" requerido />
            <PcInput v-model="cuenta.numero" etiqueta="Número de cuenta" patron="^[0-9A-Za-z -]{4,40}$" mensaje-patron="De 4 a 40 letras o números" requerido />
          </div>
        </template>
        <PcInput v-model="cuenta.titular" etiqueta="A nombre de" :requerido="!deContabilidad" :ayuda="deContabilidad ? 'Opcional' : null" />
        <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="cuenta.para_pagos" type="checkbox" class="size-5 accent-acento" />Los participantes pagan a esta cuenta (ven sus datos y el QR)</label>
      </template>
      <template v-else>
        <PcSelect v-if="f.maneja" v-model="cuenta.id_responsable" etiqueta="A cargo de" :opciones="f.responsables ?? []" :buscable="false" ayuda="Si no elige a nadie, queda a su cargo" />
        <PcInput v-model="cuenta.nombre" etiqueta="Nombre" ayuda="Opcional. Por defecto, Efectivo de y el nombre de quien la tiene" />
      </template>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarCuenta" />
      <PcBoton variante="secundario" @click="dialogoCuenta = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-cuenta" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <!-- movimiento -->
  <PcDialog v-model="dialogoMov" :titulo="f.maneja ? 'Registrar movimiento' : 'Depositar efectivo'" formulario>
    <form id="form-mov" class="space-y-4" @submit.prevent="guardarMovimiento">
      <div v-if="f.maneja" class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Tipo de movimiento">
        <button v-for="t in TIPOS" :key="t.id" type="button" role="radio" :aria-checked="mov.tipo === t.id"
                class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium" :class="mov.tipo === t.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="cambiarTipo(t.id)">{{ t.nombre }}</button>
      </div>
      <PcSelect v-model="mov.id_cuenta" :etiqueta="mov.tipo === 'INGRESO' ? 'Cuenta donde entra' : 'Cuenta de donde sale'" :opciones="origenes" :buscable="false" requerido />
      <PcSelect v-if="mov.tipo === 'TRASPASO'" v-model="mov.id_cuenta_destino" etiqueta="Cuenta a la que pasa" :opciones="destinos" :buscable="false" requerido />
      <PcSelect v-else v-model="mov.id_categoria" etiqueta="Categoría" :opciones="categorias" :buscable="false" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="mov.fecha" etiqueta="Fecha" :minimo="mov.tipo === 'GASTO' ? null : d10(f.creado)" :maximo="f.hoy" :ayuda="mov.tipo === 'GASTO' ? 'Puede ser anterior a la creación del viaje' : null" requerido />
        <PcInput v-model="mov.monto" :etiqueta="`Monto${monedaDe(mov.id_cuenta) ? ` (${monedaDe(mov.id_cuenta)})` : ''}`" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
      </div>
      <PcInput v-if="mov.tipo === 'TRASPASO' && cambioDeMoneda" v-model="mov.monto_destino" :etiqueta="`Entra (${monedaDe(mov.id_cuenta_destino)})`" modo-entrada="decimal" :patron="MONTO"
               mensaje-patron="Un monto válido" ayuda="Según el cambio real con el que se cambió el dinero" requerido />
      <PcInput v-model="mov.descripcion" etiqueta="Detalle" :ayuda="mov.tipo === 'TRASPASO' ? 'Por ejemplo, Depósito del efectivo de la kermesse' : 'Por ejemplo, Adelanto del bus a Copacabana'" requerido />
      <PcInput v-model="mov.referencia" etiqueta="Referencia" ayuda="Opcional: número de factura, recibo u operación" />
      <PcArchivo v-model="archivo" etiqueta="Comprobante (opcional): PDF, JPG o PNG de hasta 5 MB" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarMovimiento" />
      <PcBoton variante="secundario" @click="dialogoMov = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-mov" :cargando="guardando">Registrar</PcBoton>
    </template>
  </PcDialog>

  <!-- QR o comprobante -->
  <PcDialog v-model="dialogoArchivo" :titulo="subida.titulo" formulario>
    <form id="form-archivo" class="space-y-3" @submit.prevent="subir">
      <PcArchivo v-model="archivo" :etiqueta="subida.etiqueta" :aceptar="subida.aceptar" />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoArchivo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-archivo" :cargando="guardando">Subir</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoQr" :titulo="qrDe?.nombre ?? 'QR'">
    <img v-if="qr" :src="qr" :alt="`QR de ${qrDe?.nombre}`" class="mx-auto size-64 rounded-lg bg-white object-contain p-2" />
    <template #pie><PcBoton variante="secundario" @click="dialogoQr = false">Cerrar</PcBoton></template>
  </PcDialog>

  <PcDialog v-model="dialogoMotivo" :titulo="motivoTitulo" formulario>
    <form id="form-motivo-cuenta" class="space-y-3" @submit.prevent="pendiente(motivo)">
      <PcTextarea v-model="motivo" etiqueta="Motivo" :largo="300" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoMotivo = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-motivo-cuenta" :cargando="guardando">{{ motivoTitulo }}</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Cuentas del viaje (banco con QR y cajas de efectivo), traspasos y contabilidad simplificada.
import { computed, reactive, ref } from 'vue';
import { abrirArchivo, api, subirArchivo, urlArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const props = defineProps({
  f: { type: Object, required: true },
  idViaje: { type: Number, required: true },
  monedas: { type: Array, default: () => [] },
});
const emit = defineEmits(['cambio']);

const MONTO = '^[0-9]{1,9}([.][0-9]{1,2})?$';
const TIPOS = [{ id: 'GASTO', nombre: 'Gasto' }, { id: 'INGRESO', nombre: 'Ingreso' }, { id: 'TRASPASO', nombre: 'Traspaso' }];
const ICONOS = { INGRESO: 'south_west', GASTO: 'north_east', TRASPASO: 'swap_horiz' };
const toasts = useToasts();
const { cargando: guardando, ejecutar } = useCarga();
const dialogoCuenta = ref(false);
const dialogoMov = ref(false);
const dialogoArchivo = ref(false);
const dialogoQr = ref(false);
const dialogoMotivo = ref(false);
const cuenta = reactive({});
const mov = reactive({});
const archivo = ref(null);
const subida = reactive({ titulo: '', etiqueta: '', aceptar: '', ruta: '' });
const qr = ref(null);
const qrDe = ref(null);
const motivo = ref('');
const motivoTitulo = ref('');
const pendiente = ref(() => {});

const d10 = (x) => (x ? String(x).slice(0, 10) : '');
const dmy = (x) => d10(x).split('-').reverse().join('/');
const num = (x) => Number(x ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const activas = computed(() => props.f.cuentas.filter((c) => c.estado === 'ACTIVA'));
const propias = computed(() => activas.value.filter((c) => c.tipo === 'EFECTIVO' && c.puede_editar));
const opcion = (c) => ({ id: c.id, nombre: c.nombre, descripcion: `${c.moneda} · saldo ${num(c.saldo)}` });
const origenes = computed(() => (props.f.maneja ? activas.value : propias.value).map(opcion));
const destinos = computed(() => activas.value.filter((c) => c.id !== mov.id_cuenta && (props.f.maneja || c.tipo === 'BANCO')).map(opcion));
const categorias = computed(() => props.f.categorias.filter((k) => k.tipo === mov.tipo));
const monedaDe = (idc) => props.f.cuentas.find((c) => c.id === idc)?.moneda;
const cambioDeMoneda = computed(() => {
  const a = props.f.cuentas.find((c) => c.id === mov.id_cuenta);
  const b = props.f.cuentas.find((c) => c.id === mov.id_cuenta_destino);
  return Boolean(a && b && a.id_moneda !== b.id_moneda);
});
const deContabilidad = computed(() => props.f.contable && cuenta.id_moneda === props.f.id_moneda_local);
const contables = computed(() => (props.f.cuentas_contables ?? []).map((c) => ({ id: c.id, nombre: c.nombre, descripcion: [c.banco, c.numero].filter(Boolean).join(' · ') })));

const enviar = (ruta, datos, cerrar) => ejecutar(async () => {
  const r = await api.post(ruta, datos);
  toasts.exito(r.mensaje);
  cerrar?.();
  emit('cambio');
  return r;
});

// ---------------------------------------------------------------- cuentas
const limpiarCuenta = () => Object.assign(cuenta, { tipo: cuenta.id ? cuenta.tipo : (props.f.maneja ? 'BANCO' : 'EFECTIVO'), id_moneda: props.f.id_moneda, id_cuenta_contable: null,
  nombre: '', banco: '', numero: '', titular: '', para_pagos: true, id_responsable: null });
const abrirCuenta = (c) => {
  Object.assign(cuenta, { id: c?.id ?? null, tipo: c?.tipo ?? (props.f.maneja ? 'BANCO' : 'EFECTIVO') });
  limpiarCuenta();
  if (c) Object.assign(cuenta, { id_moneda: c.id_moneda, id_cuenta_contable: c.id_cuenta_contable, nombre: c.nombre, banco: c.banco ?? '', numero: c.numero ?? '', titular: c.titular ?? '', para_pagos: c.para_pagos, id_responsable: c.id_responsable });
  dialogoCuenta.value = true;
};
const guardarCuenta = () => enviar('/peregrinaciones/cuentas', {
  id: cuenta.id, id_viaje: props.idViaje, transaccion: cuenta.id ? 'EDITAR_CUENTA_VIAJE' : 'CREAR_CUENTA_VIAJE', tipo: cuenta.tipo, id_moneda: cuenta.id_moneda,
  id_cuenta_contable: deContabilidad.value ? cuenta.id_cuenta_contable : null, nombre: cuenta.nombre, banco: cuenta.banco, numero: cuenta.numero, titular: cuenta.titular,
  para_pagos: cuenta.para_pagos, id_responsable: cuenta.tipo === 'EFECTIVO' ? cuenta.id_responsable : null,
}, () => (dialogoCuenta.value = false));
const accionCuenta = (c, a) => {
  if (a.transaccion === 'EDITAR_CUENTA_VIAJE') abrirCuenta(c);
  else enviar('/peregrinaciones/cuentas', { id: c.id, transaccion: a.transaccion });
};
const verQr = async (c) => {
  qrDe.value = c;
  if (qr.value) URL.revokeObjectURL(qr.value);
  qr.value = await urlArchivo(`/peregrinaciones/cuentas/${c.id}/qr`).catch((e) => { toasts.error(e.message); return null; });
  if (qr.value) dialogoQr.value = true;
};
const abrirQr = (c) => {
  Object.assign(subida, { titulo: `QR de ${c.nombre}`, etiqueta: 'Imagen del QR de cobro: JPG o PNG de hasta 5 MB', aceptar: '.jpg,.jpeg,.png', ruta: `/peregrinaciones/cuentas/${c.id}/qr` });
  archivo.value = null;
  dialogoArchivo.value = true;
};
const abrirAdjunto = (m) => {
  Object.assign(subida, { titulo: 'Comprobante del movimiento', etiqueta: 'PDF, JPG o PNG de hasta 5 MB', aceptar: '.pdf,.jpg,.jpeg,.png', ruta: `/peregrinaciones/movimientos/${m.id}/adjunto` });
  archivo.value = null;
  dialogoArchivo.value = true;
};
const subir = () => ejecutar(async () => {
  if (!archivo.value) { toasts.error('Elija el archivo'); return; }
  const r = await subirArchivo(subida.ruta, archivo.value, { tipo: 'application/octet-stream' });
  toasts.exito(r.mensaje);
  dialogoArchivo.value = false;
  emit('cambio');
});
const verAdjunto = (m) => abrirArchivo(`/peregrinaciones/movimientos/${m.id}/adjunto`).catch((e) => toasts.error(e.message));

// ---------------------------------------------------------------- movimientos
const limpiarMovimiento = () => {
  Object.assign(mov, { tipo: props.f.maneja ? (mov.tipo ?? 'GASTO') : 'TRASPASO', id_cuenta: origenes.value.length === 1 ? origenes.value[0].id : null, id_cuenta_destino: null,
    id_categoria: null, fecha: props.f.hoy, monto: '', monto_destino: '', descripcion: '', referencia: '' });
  archivo.value = null;
};
const cambiarTipo = (t) => { mov.tipo = t; mov.id_categoria = null; mov.id_cuenta_destino = null; };
const abrirMovimiento = () => { mov.tipo = props.f.maneja ? 'GASTO' : 'TRASPASO'; limpiarMovimiento(); dialogoMov.value = true; };
const guardarMovimiento = () => ejecutar(async () => {
  const r = await api.post('/peregrinaciones/movimientos', {
    transaccion: 'REGISTRAR_MOVIMIENTO_VIAJE', id_viaje: props.idViaje, ...mov,
    id_cuenta_destino: mov.tipo === 'TRASPASO' ? mov.id_cuenta_destino : null, id_categoria: mov.tipo === 'TRASPASO' ? null : mov.id_categoria,
    monto_destino: mov.tipo === 'TRASPASO' && cambioDeMoneda.value ? mov.monto_destino : null,
  });
  if (archivo.value) await subirArchivo(`/peregrinaciones/movimientos/${r.id}/adjunto`, archivo.value, { tipo: 'application/octet-stream' }).catch((e) => toasts.error(`Quedó registrado, pero el comprobante no: ${e.message}`));
  toasts.exito(r.mensaje);
  dialogoMov.value = false;
  emit('cambio');
});
const anular = (m) => {
  motivoTitulo.value = 'Anular el movimiento';
  motivo.value = '';
  pendiente.value = (x) => enviar('/peregrinaciones/movimientos', { id: m.id, transaccion: 'ANULAR_MOVIMIENTO_VIAJE', motivo: x }, () => (dialogoMotivo.value = false));
  dialogoMotivo.value = true;
};
</script>
