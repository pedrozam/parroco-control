<template>
  <div class="space-y-6">
    <section>
      <h2 class="mb-3 font-titulo text-lg font-semibold">Contrato</h2>
      <div class="rounded-2xl border border-borde bg-superficie p-4">
        <template v-if="contrato">
          <div class="flex flex-wrap items-center gap-3">
            <p class="min-w-0 flex-1 text-sm"><span class="font-medium">Versión {{ contrato.version }}</span> · generado el {{ dmy(contrato.fecha) }}
              <span v-if="contrato.fecha_firmado"> · firmado el {{ dmy(contrato.fecha_firmado) }}</span></p>
            <PcEstadoBadge :texto="contrato.estado_descripcion" :tono="contrato.estado_tono" />
          </div>
          <div class="mt-3 flex flex-wrap gap-2">
            <PcBoton variante="secundario" icono="print" @click="ver(`/contratos/${contrato.id}/pdf`)">Contrato para imprimir</PcBoton>
            <PcBoton v-if="contrato.tiene_firmado" variante="secundario" icono="visibility" @click="ver(`/contratos/${contrato.id}/firmado`)">Ver firmado</PcBoton>
            <PcBoton v-if="puedeSubirFirmado" icono="upload_file" :cargando="guardando" @click="entrada.click()">Subir contrato firmado</PcBoton>
          </div>
          <p v-if="contrato.estado === 'GENERADO'" class="mt-3 text-sm text-suave">Imprímalo, fírmelo y suba el escaneo en PDF, JPG o PNG. Hasta entonces no se puede pagar.</p>
        </template>
        <template v-else>
          <p class="text-sm text-suave">{{ cobro.contrato_publicado ? 'Genere su contrato con los datos de su suscripción, imprímalo, fírmelo y suba el escaneo. Se necesita para pagar.' : 'Todavía no hay un contrato publicado.' }}</p>
          <PcBoton v-if="cobro.contrato_publicado && cobro.puede_generar" class="mt-3" icono="description" :cargando="guardando" @click="generar">Generar contrato</PcBoton>
        </template>
        <input ref="entrada" type="file" accept=".pdf,.jpg,.jpeg,.png" class="sr-only" @change="subirFirmado" />
      </div>
    </section>

    <section>
      <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 class="font-titulo text-lg font-semibold">Pagos</h2>
        <PcBoton v-if="cobro.puede_pagar && cobro.contrato_firmado && !cobro.pendiente" icono="payments" @click="extra = null; dialogoPago = true">{{ empresa ? 'Registrar pago' : 'Pagar' }}</PcBoton>
      </div>
      <p v-if="cobro.pendiente" class="mb-3 rounded-xl bg-alerta/10 p-3 text-sm">Hay un comprobante por confirmar. {{ empresa ? 'Revíselo en Pagos.' : 'Le avisaremos por correo cuando la empresa lo revise.' }}</p>
      <p v-else-if="!cobro.contrato_firmado" class="mb-3 text-sm text-suave">Para pagar, primero suba el contrato firmado.</p>
      <p v-else-if="!cobro.cuentas.length" class="mb-3 text-sm text-suave">La empresa todavía no configuró cuentas para cobrar.</p>
      <ul v-if="cobro.pagos.length" class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
        <li v-for="pg in cobro.pagos" :key="pg.id" class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm">
          <span class="min-w-0 flex-1">
            <span class="font-medium">{{ concepto(pg) }}</span> · Bs {{ bs(pg.monto) }}<span v-if="Number(pg.extras) && pg.modalidad !== 'EXTRA'" class="text-suave"> (incluye Bs {{ bs(pg.extras) }} de servicios extra)</span>
            <span class="block text-xs text-suave">{{ dmy(pg.fecha) }}<template v-if="pg.desde"> · cubre del {{ dmy(pg.desde) }} al {{ dmy(pg.hasta) }}</template><template v-if="pg.cuenta"> · {{ pg.cuenta }}</template><template v-if="pg.referencia"> · ref. {{ pg.referencia }}</template></span>
            <span v-if="pg.motivo" class="block text-xs text-peligro">{{ pg.motivo }}</span>
          </span>
          <PcEstadoBadge :texto="pg.estado_descripcion" :tono="pg.estado_tono" />
          <span class="flex flex-wrap gap-2">
            <PcBoton v-if="pg.tiene_comprobante" variante="secundario" icono="attach_file" @click="ver(`/pagos/${pg.id}/comprobante`)">Comprobante</PcBoton>
            <PcBoton v-if="pg.factura" variante="secundario" icono="receipt_long" @click="ver(`/facturas/${pg.factura.id}/pdf`)">Factura {{ pg.factura.numero }}</PcBoton>
            <PcBoton v-if="pg.factura?.tiene_xml" variante="secundario" icono="code" @click="bajar(`/facturas/${pg.factura.id}/xml`, `factura-${pg.factura.numero}.xml`)">XML</PcBoton>
          </span>
        </li>
      </ul>
      <p v-else class="text-sm text-suave">Todavía no hay pagos.</p>
    </section>

    <section>
      <h2 class="mb-1 font-titulo text-lg font-semibold">Servicios extra</h2>
      <p class="mb-3 text-sm text-suave">Como la transcripción de libros. Se pueden pagar desde que el trabajo concluye hasta la siguiente mensualidad; si no, se suman solos a ella. También se pueden pedir en cuotas.</p>
      <PcServiciosExtra :extras="cobro.extras ?? []" :ruta="`${base}/extras`" :cuotas-por-defecto="cobro.extras_cuotas ?? 3"
        :puede-pagar="cobro.puede_pagar && cobro.contrato_firmado && !cobro.pendiente && cobro.cuentas.length > 0" @pagar="pagarExtra" @cambio="$emit('cambio')" />
    </section>

    <PcPagoSuscripcion v-model="dialogoPago" :cobro="cobro" :base="base" :empresa="empresa" :extra="extra" @enviado="$emit('cambio')" />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { abrirArchivo, api, descargarArchivo, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const props = defineProps({
  cobro: { type: Object, required: true },
  base: { type: String, required: true }, // '/parroquia/suscripcion' o '/empresa/cobro'
  empresa: { type: Boolean, default: false },
});
const emit = defineEmits(['cambio']);

const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const dialogoPago = ref(false);
const entrada = ref(null);

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const contrato = computed(() => props.cobro.contratos.find((k) => k.estado !== 'ANULADO') ?? null);
const puedeSubirFirmado = computed(() => contrato.value?.acciones.some((a) => a.transaccion === 'SUBIR_FIRMADO'));
const concepto = (pg) => (pg.modalidad === 'EXTRA' ? 'Servicio extra' : pg.modalidad === 'CUOTA' ? `Cuota ${pg.cuota_nro} de 3` : pg.modalidad === 'ANUAL' ? 'Un año' : `${pg.meses} ${pg.meses === 1 ? 'mes' : 'meses'}`);
const extra = ref(null);
const pagarExtra = (k) => { extra.value = k; dialogoPago.value = true; };

const ver = (ruta) => ejecutar(() => abrirArchivo(`${props.base}${ruta}`));
const bajar = (ruta, nombre) => ejecutar(() => descargarArchivo(`${props.base}${ruta}`, nombre));

const generar = () => ejecutarGuardado(async () => {
  const datos = props.empresa ? { transaccion: 'GENERAR_CONTRATO', id_suscripcion: props.cobro.id } : {};
  const { mensaje, id } = await api.post(props.empresa ? '/empresa/cobro/contratos' : '/parroquia/suscripcion/contrato', datos);
  toasts.exito(mensaje);
  emit('cambio');
  await abrirArchivo(`${props.base}/contratos/${id}/pdf`);
});

const subirFirmado = (e) => ejecutarGuardado(async () => {
  const a = e.target.files?.[0];
  e.target.value = '';
  if (!a || !contrato.value) return;
  if (a.size > 5 * 1024 * 1024) { toasts.error('El archivo no puede pasar de 5 MB'); return; }
  const { mensaje } = await subirArchivo(`${props.base}/contratos/${contrato.value.id}/firmado`, a, { tipo: 'application/octet-stream' });
  toasts.exito(mensaje);
  emit('cambio');
});
</script>
