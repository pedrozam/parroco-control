<template>
  <PcPageHeader titulo="Pagos" descripcion="Comprobantes de las suscripciones, facturas del SIAT y cuentas donde se cobra" />

  <PcTable :columnas="columnas" :filas="pagos" clave="id" :cargando="cargando" icono-vacio="payments" texto-vacio="Todavía no hay pagos">
    <template #quien="{ fila }"><span class="font-medium">{{ fila.titular }}</span><span class="block text-suave">{{ fila.parroquias }}</span></template>
    <template #concepto="{ fila }">{{ concepto(fila) }} · Bs {{ bs(fila.monto) }}
      <span class="block text-suave">{{ dmy(fila.fecha) }}<template v-if="fila.cuenta"> · {{ fila.cuenta }}</template><template v-if="fila.referencia"> · ref. {{ fila.referencia }}</template></span>
      <span v-if="fila.desde" class="block text-suave">Cubre del {{ dmy(fila.desde) }} al {{ dmy(fila.hasta) }}</span>
      <span v-if="fila.motivo" class="block text-peligro">{{ fila.motivo }}</span>
    </template>
    <template #estado="{ fila }">
      <PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" />
      <span v-if="fila.factura" class="mt-1 block text-xs text-suave">Factura {{ fila.factura.numero }}{{ fila.factura.enviada_en ? ' · enviada' : ' · sin enviar' }}</span>
      <span v-else-if="fila.estado === 'CONFIRMADO'" class="mt-1 block text-xs text-alerta">Falta la factura</span>
    </template>
    <template #acciones="{ fila }">
      <div class="flex flex-wrap justify-end gap-2">
        <PcBoton v-if="fila.tiene_comprobante" variante="secundario" icono="attach_file" @click="ver(`/pagos/${fila.id}/comprobante`)">Comprobante</PcBoton>
        <PcBoton v-if="puede(fila, 'CONFIRMAR_PAGO')" icono="task_alt" :cargando="guardando" @click="confirmar(fila)">Confirmar</PcBoton>
        <PcBoton v-if="puede(fila, 'RECHAZAR_PAGO')" variante="secundario" icono="cancel" @click="pedirMotivo('RECHAZAR_PAGO', fila)">Rechazar</PcBoton>
        <PcBoton v-if="fila.estado === 'CONFIRMADO' && !fila.factura" icono="receipt_long" @click="abrirFactura(fila)">Subir factura</PcBoton>
        <template v-if="fila.factura">
          <PcBoton variante="secundario" icono="receipt_long" @click="ver(`/facturas/${fila.factura.id}/pdf`)">Factura</PcBoton>
          <PcBoton variante="secundario" icono="forward_to_inbox" :cargando="guardando" @click="reenviar(fila)">{{ fila.factura.enviada_en ? 'Reenviar' : 'Enviar' }}</PcBoton>
          <PcBoton v-if="!fila.factura.tiene_xml" variante="secundario" icono="code" @click="elegirXml(fila)">Subir XML</PcBoton>
          <PcBoton v-if="fila.factura.acciones.some((a) => a.transaccion === 'ANULAR_FACTURA')" variante="secundario" icono="block" @click="pedirMotivo('ANULAR_FACTURA', fila)">Anular factura</PcBoton>
        </template>
      </div>
    </template>
  </PcTable>
  <input ref="entradaXml" type="file" accept=".xml" class="sr-only" @change="subirXml" />

  <section class="mt-10">
    <h2 class="font-titulo text-lg font-semibold">Servicios extra</h2>
    <p class="mb-3 text-sm text-suave">Cargos de transcripciones concluidas. Se pagan aparte o con la mensualidad; aquí se aprueban las cuotas que piden. Un pago aparte se registra desde la suscripción.</p>
    <PcServiciosExtra :extras="extras" :ruta="`${BASE}/extras`" @cambio="cargar" />
  </section>

  <section class="mt-10">
    <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="font-titulo text-lg font-semibold">Cuentas para cobrar</h2>
        <p class="text-sm text-suave">El párroco las ve al pagar, con su QR. Cada una es una cuenta de banco de la Contabilidad del Párroco Control.</p>
      </div>
      <PcBoton icono="add" @click="abrirCuenta(null)">Nueva cuenta</PcBoton>
    </div>
    <PcTable :columnas="columnasCuentas" :filas="cuentas" clave="id" icono-vacio="account_balance" texto-vacio="Agregue al menos una cuenta para que los párrocos puedan pagar">
      <template #cuenta="{ fila }"><span class="font-medium">{{ fila.banco }}</span><span class="block text-suave">{{ fila.numero }} · {{ fila.titular }}</span>
        <span v-if="fila.cuenta_contable" class="block text-xs text-suave">En contabilidad: {{ fila.cuenta_contable }}</span></template>
      <template #qr="{ fila }">{{ fila.tiene_qr ? 'Cargado' : 'Sin QR' }}</template>
      <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
      <template #acciones="{ fila }">
        <div class="flex flex-wrap justify-end gap-2">
          <PcBoton v-if="fila.tiene_qr" variante="secundario" icono="qr_code_2" @click="ver(`/cuentas/${fila.id}/qr`)">Ver QR</PcBoton>
          <PcBoton variante="secundario" icono="upload" @click="elegirQr(fila)">{{ fila.tiene_qr ? 'Cambiar QR' : 'Subir QR' }}</PcBoton>
          <PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accionCuenta(fila, a)" />
        </div>
      </template>
    </PcTable>
    <input ref="entradaQr" type="file" accept=".png,.jpg,.jpeg" class="sr-only" @change="subirQr" />
  </section>

  <PcDialog v-model="dialogoFactura" titulo="Subir factura del SIAT">
    <form id="form-factura" class="space-y-4" @submit.prevent="guardarFactura">
      <p v-if="actual" class="text-sm text-suave">{{ actual.titular }} · {{ concepto(actual) }} · Bs {{ bs(actual.monto) }}</p>
      <PcInput v-model="formFactura.numero" etiqueta="Número de factura" patron="^[0-9A-Za-z-]{1,30}$" mensaje-patron="Letras, números o guiones" requerido />
      <PcInput v-model="formFactura.cuf" etiqueta="Código CUF" patron="^[0-9A-Za-z]{0,100}$" mensaje-patron="Sólo letras y números" ayuda="Opcional" />
      <label class="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-borde px-3 text-sm hover:bg-hover">
        <PcIcono nombre="upload_file" :tamano="20" class="text-acento" />
        <span class="min-w-0 flex-1 truncate">{{ pdfFactura ? pdfFactura.name : 'PDF de la factura, de hasta 5 MB' }}</span>
        <input type="file" accept=".pdf" class="sr-only" @change="(e) => (pdfFactura = e.target.files?.[0] ?? null)" />
      </label>
      <p class="text-sm text-suave">Al guardar se envía por correo al párroco. El XML se puede subir después.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarFactura" />
      <PcBoton variante="secundario" @click="dialogoFactura = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-factura" :cargando="guardando">Guardar y enviar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoMotivo" :titulo="motivoPara?.transaccion === 'RECHAZAR_PAGO' ? 'Rechazar comprobante' : 'Anular factura'">
    <form id="form-motivo-cobro" @submit.prevent="enviarMotivo">
      <PcTextarea v-model="motivo" etiqueta="Motivo" :ayuda="motivoPara?.transaccion === 'RECHAZAR_PAGO' ? 'El párroco lo recibe por correo' : null" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoMotivo = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-motivo-cobro" :cargando="guardando">Confirmar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoCuenta" :titulo="formCuenta.id ? 'Editar cuenta' : 'Nueva cuenta'">
    <form id="form-cuenta-cobro" class="space-y-4" @submit.prevent="guardarCuenta">
      <PcSelect v-model="formCuenta.id_cuenta_contable" etiqueta="Cuenta de banco" :opciones="opcionesContables" :buscable="opcionesContables.length > 8" requerido
                ayuda="Las cuentas de banco de la Contabilidad del Párroco Control" />
      <p v-if="!opcionesContables.length" class="rounded-xl border border-alerta/40 bg-alerta/10 p-3 text-sm">
        No hay cuentas de banco libres. Créela en la Contabilidad del Párroco Control › Cuentas (botón Contabilidad de la barra), con el banco y el número.</p>
      <PcInput v-model="formCuenta.titular" etiqueta="Titular de la cuenta" ayuda="El nombre que verá el párroco al pagar" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formCuenta, { id_cuenta_contable: null, titular: '' })" />
      <PcBoton variante="secundario" @click="dialogoCuenta = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-cuenta-cobro" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { abrirArchivo, api, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const BASE = '/empresa/cobro';
const columnas = [
  { campo: 'quien', titulo: 'Párroco' },
  { campo: 'concepto', titulo: 'Pago' },
  { campo: 'estado', titulo: 'Estado' },
];
const columnasCuentas = [
  { campo: 'cuenta', titulo: 'Cuenta' },
  { campo: 'qr', titulo: 'QR' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const pagos = ref([]);
const extras = ref([]);
const cuentas = ref([]);
const actual = ref(null);
const dialogoFactura = ref(false);
const dialogoMotivo = ref(false);
const dialogoCuenta = ref(false);
const motivoPara = ref(null);
const motivo = ref('');
const pdfFactura = ref(null);
const formFactura = reactive({ numero: '', cuf: '' });
const formCuenta = reactive({ id: null, id_cuenta_contable: null, titular: '' });
const contables = ref([]);
// Las cuentas de banco que todavía no cobran, más la que ya tiene esta cuenta.
const opcionesContables = computed(() => contables.value
  .filter((c) => !c.id_cuenta_cobro || c.id_cuenta_cobro === formCuenta.id)
  .map((c) => ({ id: c.id, nombre: c.nombre, descripcion: c.descripcion })));
const entradaXml = ref(null);
const entradaQr = ref(null);

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const concepto = (p) => (p.modalidad === 'EXTRA' ? 'Servicio extra' : p.modalidad === 'CUOTA' ? `Cuota ${p.cuota_nro} de 3` : p.modalidad === 'ANUAL' ? 'Un año' : `${p.meses} ${p.meses === 1 ? 'mes' : 'meses'}`);
const puede = (f, t) => f.acciones.some((a) => a.transaccion === t);

const cargar = () => ejecutar(async () => {
  [pagos.value, cuentas.value, extras.value] = await Promise.all([api.get(`${BASE}/pagos`).then((r) => r.datos), api.get(`${BASE}/cuentas`).then((r) => r.datos),
    api.get(`${BASE}/extras`).then((r) => r.datos)]);
});
const ver = (ruta) => ejecutar(() => abrirArchivo(`${BASE}${ruta}`));

const confirmar = (f) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post(`${BASE}/pagos/atender`, { transaccion: 'CONFIRMAR_PAGO', id_pago: f.id });
  toasts.exito(mensaje);
  await cargar();
});

const pedirMotivo = (transaccion, fila) => { motivoPara.value = { transaccion, fila }; motivo.value = ''; dialogoMotivo.value = true; };
const enviarMotivo = () => ejecutarGuardado(async () => {
  const { transaccion, fila } = motivoPara.value;
  const { mensaje } = transaccion === 'RECHAZAR_PAGO'
    ? await api.post(`${BASE}/pagos/atender`, { transaccion, id_pago: fila.id, motivo: motivo.value })
    : await api.post(`${BASE}/facturas`, { transaccion, id_factura: fila.factura.id, motivo: motivo.value });
  toasts.exito(mensaje);
  dialogoMotivo.value = false;
  await cargar();
});

const limpiarFactura = () => { Object.assign(formFactura, { numero: '', cuf: '' }); pdfFactura.value = null; };
const abrirFactura = (f) => { actual.value = f; limpiarFactura(); dialogoFactura.value = true; };
const guardarFactura = () => ejecutarGuardado(async () => {
  if (!pdfFactura.value) { toasts.error('Elija el PDF de la factura'); return; }
  const p = new URLSearchParams({ numero: formFactura.numero, cuf: formFactura.cuf });
  const { mensaje } = await subirArchivo(`${BASE}/pagos/${actual.value.id}/factura?${p}`, pdfFactura.value, { tipo: 'application/octet-stream' });
  toasts.exito(mensaje);
  dialogoFactura.value = false;
  await cargar();
});
const reenviar = (f) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post(`${BASE}/facturas/${f.factura.id}/reenviar`);
  toasts.exito(mensaje);
  await cargar();
});
const elegirXml = (f) => { actual.value = f; entradaXml.value.click(); };
const subirXml = (e) => ejecutarGuardado(async () => {
  const a = e.target.files?.[0];
  e.target.value = '';
  if (!a) return;
  const { mensaje } = await subirArchivo(`${BASE}/facturas/${actual.value.factura.id}/xml`, a, { tipo: 'application/octet-stream' });
  toasts.exito(mensaje);
  await cargar();
});

const abrirCuenta = (f) => {
  Object.assign(formCuenta, f ? { id: f.id, id_cuenta_contable: f.id_cuenta_contable, titular: f.titular } : { id: null, id_cuenta_contable: null, titular: '' });
  dialogoCuenta.value = true;
  ejecutar(async () => { contables.value = (await api.get(`${BASE}/cuentas/contables`)).datos; });
};
const guardarCuenta = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post(`${BASE}/cuentas`, { ...formCuenta, transaccion: formCuenta.id ? 'EDITAR_CUENTA_COBRO' : 'CREAR_CUENTA_COBRO' });
  toasts.exito(mensaje);
  dialogoCuenta.value = false;
  await cargar();
});
const accionCuenta = (f, a) => {
  if (a.transaccion === 'EDITAR_CUENTA_COBRO') { abrirCuenta(f); return; }
  ejecutarGuardado(async () => {
    const { mensaje } = await api.post(`${BASE}/cuentas`, { id: f.id, transaccion: a.transaccion });
    toasts.exito(mensaje);
    await cargar();
  });
};
const elegirQr = (f) => { actual.value = f; entradaQr.value.click(); };
const subirQr = (e) => ejecutarGuardado(async () => {
  const a = e.target.files?.[0];
  e.target.value = '';
  if (!a) return;
  if (a.size > 5 * 1024 * 1024) { toasts.error('La imagen no puede pasar de 5 MB'); return; }
  const { mensaje } = await subirArchivo(`${BASE}/cuentas/${actual.value.id}/qr`, a, { tipo: 'application/octet-stream' });
  toasts.exito(mensaje);
  await cargar();
});

onMounted(cargar);
</script>
