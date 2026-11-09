<template>
  <div class="space-y-5">
    <div v-if="s.suspension" class="rounded-2xl border p-4 text-sm" :class="s.suspension === 'DEFINITIVA' ? 'border-peligro/50 bg-peligro/10' : 'border-alerta/50 bg-alerta/10'">
      <p class="font-semibold" :class="s.suspension === 'DEFINITIVA' ? 'text-peligro' : 'text-alerta'">
        {{ s.suspension === 'DEFINITIVA' ? 'Servicio suspendido' : 'Servicio suspendido temporalmente' }}</p>
      <p>{{ s.suspension === 'DEFINITIVA'
        ? 'Hay un cobro impago desde hace más de ' + s.plazos.definitiva + ' días: el equipo y los participantes no pueden entrar al viaje. Pague el cobro para reactivarlo.'
        : 'Hay un cobro impago desde hace más de ' + s.plazos.temporal + ' días: el viaje queda sólo para consulta hasta que se pague. A los ' + s.plazos.definitiva + ' días nadie podrá entrar.' }}</p>
    </div>
    <p v-else-if="s.prorroga_hasta && s.prorroga_hasta >= hoy" class="rounded-xl bg-hover p-3 text-sm">Párroco Control dio una prórroga hasta el {{ dmy(s.prorroga_hasta) }}.</p>

    <p class="text-sm text-suave">
      <template v-if="s.pago_unico !== null && s.pago_unico !== undefined">Este viaje tiene un pago único acordado con Párroco Control: no tiene cobros mensuales.</template>
      <template v-else>El servicio corre desde que se abrieron las inscripciones hasta {{ mesesCierre }} mes(es) después del regreso. Cada mes se cuenta el máximo de participantes y organizadores activos;
        no se cobra a quien ya tiene un perfil pagado en una parroquia.</template>
      Pague cada cobro con el QR de Párroco Control y suba el comprobante. Con un cobro impago, a los {{ s.plazos.temporal }} días el viaje queda sólo para consulta y a los {{ s.plazos.definitiva }} días se suspende.
    </p>
    <dl class="grid gap-3 text-sm sm:grid-cols-2">
      <div class="rounded-2xl border border-borde bg-superficie p-4"><dt class="text-suave">Servicio</dt>
        <dd>{{ s.desde ? `Del ${dmy(s.desde)} al ${dmy(s.hasta)}` : 'Empieza al abrir las inscripciones' }}</dd></div>
      <div v-if="s.estimado" class="rounded-2xl border border-borde bg-superficie p-4"><dt class="text-suave">Este mes, hasta hoy</dt>
        <dd class="text-2xl font-semibold">{{ bs(s.estimado.monto) }}</dd><dd class="text-suave">{{ detalle(s.estimado) }}</dd></div>
    </dl>
    <section v-if="s.cargos.length">
      <h2 class="mb-2 font-semibold">Cobros</h2>
      <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
        <li v-for="k in s.cargos" :key="k.id" class="flex flex-wrap items-center gap-3 p-3">
          <span class="min-w-0 flex-1">{{ k.tipo === 'UNICO' ? 'Pago único acordado' : mes(k.mes) }}
            <span class="block text-xs text-suave">{{ k.tipo === 'UNICO' ? k.motivo : detalle(k.detalle) }}{{ k.estado === 'PENDIENTE' && k.motivo && k.tipo !== 'UNICO' ? ` · No se aceptó el pago: ${k.motivo}` : '' }}{{ k.referencia ? ` · ${k.referencia}` : '' }}</span></span>
          <span class="font-semibold tabular-nums">{{ bs(k.monto) }}</span><PcEstadoBadge :texto="k.estado_descripcion" :tono="k.estado_tono" />
          <button v-if="k.tiene_comprobante" type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover" aria-label="Ver el comprobante" @click="verComprobante(k)"><PcIcono nombre="receipt" :tamano="18" /></button>
          <PcBoton v-if="k.estado === 'PENDIENTE' && s.puede_pagar" icono="qr_code_2" @click="abrir(k)">Pagar</PcBoton>
        </li>
      </ul>
    </section>
  </div>

  <PcDialog v-model="dialogo" titulo="Pagar el servicio" :descripcion="cargo ? `${cargo.tipo === 'UNICO' ? 'Pago único' : mes(cargo.mes)}: ${bs(cargo.monto)}` : ''" formulario>
    <form id="form-servicio" class="space-y-4" @submit.prevent="enviar">
      <PcSelect v-model="idCuenta" etiqueta="Cuenta de Párroco Control a la que pagó" :opciones="cuentas.map((c) => ({ id: c.id, nombre: `${c.banco} · ${c.numero}` }))" :buscable="false" requerido />
      <div v-if="cuenta" class="flex flex-col items-center gap-3 rounded-xl border border-borde p-3 sm:flex-row sm:items-start">
        <img v-if="qr" :src="qr" alt="QR de la cuenta para pagar" class="size-44 shrink-0 rounded-lg bg-white object-contain p-1" />
        <dl class="grid gap-1 text-sm">
          <div><dt class="inline text-suave">Banco: </dt><dd class="inline font-medium">{{ cuenta.banco }}</dd></div>
          <div><dt class="inline text-suave">Titular: </dt><dd class="inline font-medium">{{ cuenta.titular }}</dd></div>
          <div><dt class="inline text-suave">Cuenta: </dt><dd class="inline font-medium">{{ cuenta.numero }}</dd></div>
          <p class="mt-1 text-xs text-suave">Pague {{ bs(cargo?.monto) }} desde su banco con el QR o por transferencia y suba el comprobante.</p>
        </dl>
      </div>
      <PcArchivo v-model="archivo" etiqueta="Comprobante: PDF, JPG o PNG de hasta 5 MB" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-servicio" :cargando="cargando">Enviar comprobante</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Cobros del servicio de un viaje y su pago con el QR de la empresa.
import { computed, ref, watch } from 'vue';
import { abrirArchivo, api, subirArchivo, urlArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const props = defineProps({
  s: { type: Object, required: true },
  mesesCierre: { type: [Number, String], default: 1 },
});
const emit = defineEmits(['cambio']);

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const dialogo = ref(false);
const cargo = ref(null);
const cuentas = ref([]);
const idCuenta = ref(null);
const archivo = ref(null);
const qr = ref(null);
const hoy = new Date().toLocaleDateString('en-CA');

const dmy = (x) => String(x ?? '').slice(0, 10).split('-').reverse().join('/');
const mes = (x) => new Date(`${String(x).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { month: 'long', year: 'numeric' });
const bs = (x) => `Bs ${Number(x ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const detalle = (x) => (x ? [`${x.participantes} participante(s)`, `${x.organizadores} organizador(es)`,
  Number(x.descuento) ? `descuento ${Number(x.descuento_pct)} % ${x.descuento_tipo === 'PARROQUIA' ? 'de parroquia' : 'por cantidad'}` : null,
  Number(x.pagina) ? `página pública ${bs(x.pagina)}` : null].filter(Boolean).join(' · ') : '');
const cuenta = computed(() => cuentas.value.find((c) => c.id === idCuenta.value) ?? null);

watch(cuenta, async (c) => {
  if (qr.value) URL.revokeObjectURL(qr.value);
  qr.value = null;
  if (c?.tiene_qr) qr.value = await urlArchivo(`/peregrinaciones/servicio/cuentas/${c.id}/qr`).catch(() => null);
});

const limpiar = () => { idCuenta.value = cuentas.value.length === 1 ? cuentas.value[0].id : null; archivo.value = null; };
const abrir = (k) => ejecutar(async () => {
  cargo.value = k;
  cuentas.value = (await api.get('/peregrinaciones/servicio/cuentas')).datos;
  if (!cuentas.value.length) { toasts.error('Párroco Control todavía no tiene cuentas para pagar: comuníquese con el soporte'); return; }
  limpiar();
  dialogo.value = true;
});
const enviar = () => ejecutar(async () => {
  if (!archivo.value) { toasts.error('Suba el comprobante del pago'); return; }
  const r = await subirArchivo(`/peregrinaciones/servicio/cargos/${cargo.value.id}/pago?cuenta=${idCuenta.value}`, archivo.value, { tipo: 'application/octet-stream' });
  toasts.exito(r.mensaje);
  dialogo.value = false;
  emit('cambio');
});
const verComprobante = (k) => abrirArchivo(`/peregrinaciones/servicio/cargos/${k.id}/comprobante`).catch((e) => toasts.error(e.message));
</script>
