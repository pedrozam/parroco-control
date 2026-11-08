<template>
  <section class="space-y-4 rounded-2xl border border-borde bg-superficie p-4 text-sm">
    <div class="flex flex-wrap items-center gap-2">
      <h3 class="flex-1 font-titulo text-lg font-semibold">Mis pagos</h3>
      <PcEstadoBadge v-if="c.cuenta.monto_inscripcion" :texto="c.cuenta.confirmada ? 'Inscripción confirmada' : 'Inscripción sin confirmar'" :tono="c.cuenta.confirmada ? 'exito' : 'alerta'" />
      <PcBoton v-if="c.puede_pagar && c.cuentas_pago.length" icono="qr_code_2" @click="abrir">Pagar</PcBoton>
    </div>
    <p v-if="c.suspension" class="rounded-xl bg-alerta/10 p-2 text-alerta">El viaje está en pausa por un trámite de la organización: por ahora no se reciben comprobantes.</p>
    <PcProgreso :valor="Number(c.cuenta.neto)" :total="Number(c.cuenta.precio) || 1" :etiqueta="`Abonado ${dinero(c.cuenta.neto)} de ${dinero(c.cuenta.precio)}`" />
    <p>Te falta <b>{{ dinero(c.cuenta.saldo) }}</b>{{ c.cuenta.por_verificar ? ` · ${c.cuenta.por_verificar} comprobante(s) por verificar` : '' }}{{ Number(c.cuenta.excedente) ? ` · pagaste de más ${dinero(c.cuenta.excedente)}` : '' }}</p>
    <p v-if="c.cuenta.monto_inscripcion && !c.cuenta.confirmada" class="text-suave">Tu inscripción queda confirmada cuando pagas el monto de inscripción: {{ dinero(c.cuenta.monto_inscripcion) }}.</p>
    <p class="text-xs text-suave">Puedes pagar todo de una vez o abonar cuando quieras, el monto que puedas.</p>

    <div v-if="c.plan.length">
      <h4 class="mb-1 font-semibold">Plan de pagos sugerido</h4>
      <ul class="divide-y divide-borde">
        <li v-for="p in c.plan" :key="p.fecha_limite" class="flex flex-wrap items-center gap-2 py-1.5">
          <span class="flex-1">{{ p.descripcion || 'Cuota' }} · hasta el {{ dmy(p.fecha_limite) }}<span class="block text-xs text-suave">Acumulado para esa fecha: {{ dinero(p.acumulado) }}</span></span>
          <span class="tabular-nums">{{ dinero(p.monto) }}</span>
          <PcEstadoBadge :texto="p.cumplida ? 'Al día' : p.vencida ? 'Pendiente' : 'Por venir'" :tono="p.cumplida ? 'exito' : p.vencida ? 'peligro' : 'neutro'" />
        </li>
      </ul>
    </div>

    <div v-if="c.pagos.length">
      <h4 class="mb-1 font-semibold">Mis comprobantes y pagos</h4>
      <ul class="divide-y divide-borde">
        <li v-for="g in c.pagos" :key="g.id" class="flex flex-wrap items-center gap-2 py-1.5">
          <span class="flex-1">{{ dmy(g.fecha) }} · {{ g.cuenta }}<span v-if="g.motivo" class="block text-xs text-peligro">{{ g.motivo }}</span></span>
          <span class="tabular-nums">{{ g.moneda }} {{ num(g.monto) }}</span>
          <PcEstadoBadge :texto="g.estado_descripcion" :tono="g.estado_tono" />
        </li>
      </ul>
    </div>
    <div v-if="c.abonos?.length">
      <h4 class="mb-1 font-semibold">Te apoyaron</h4>
      <ul class="divide-y divide-borde">
        <li v-for="b in c.abonos" :key="b.id" class="flex gap-2 py-1.5"><span class="flex-1">{{ ORIGENES[b.origen] }}{{ b.donante ? ` de ${b.donante}` : '' }}{{ b.descripcion !== ORIGENES[b.origen] ? ` · ${b.descripcion}` : '' }}</span>
          <span class="tabular-nums">{{ dinero(b.monto) }}</span></li>
      </ul>
    </div>
    <div v-if="c.reembolsos.length">
      <h4 class="mb-1 font-semibold">Te devolvieron</h4>
      <ul class="divide-y divide-borde"><li v-for="(r, k) in c.reembolsos" :key="k" class="flex gap-2 py-1.5"><span class="flex-1">{{ dmy(r.fecha) }} · {{ r.motivo }}</span><span class="tabular-nums">{{ dinero(r.monto) }}</span></li></ul>
    </div>

    <details class="rounded-xl bg-hover p-3">
      <summary class="cursor-pointer font-semibold">Si te retiras: política de reembolso</summary>
      <ul v-if="c.politica.tramos.length" class="mt-2 space-y-1">
        <li v-for="t in c.politica.tramos" :key="t.dias_antes">Hasta {{ t.dias_antes }} día(s) antes de la salida se devuelve el {{ Number(t.porcentaje) }} %</li>
      </ul>
      <p v-else class="mt-2">La organización no fijó reembolsos; cualquier caso se conversa con ella.</p>
      <p v-if="c.cuenta.monto_inscripcion" class="mt-1">{{ c.politica.reembolsa_inscripcion ? 'El monto de inscripción también se devuelve.' : 'El monto de inscripción no se devuelve.' }}</p>
      <p v-if="c.politica.aviso" class="mt-2 text-alerta">{{ c.politica.aviso }}</p>
    </details>
  </section>

  <PcDialog v-model="dialogo" titulo="Pagar" :descripcion="`Lo que pagues se abona a tu cuenta del viaje en ${c.moneda}`" formulario>
    <form :id="`form-pagar-${c.id_inscripcion}`" class="space-y-4" @submit.prevent="enviar">
      <PcSelect v-model="form.id_cuenta" etiqueta="Cuenta a la que depositas" :opciones="c.cuentas_pago.map((x) => ({ id: x.id, nombre: x.nombre, descripcion: x.moneda }))" :buscable="false" requerido />
      <div v-if="cuenta" class="flex flex-col items-center gap-3 rounded-xl border border-borde p-3 sm:flex-row sm:items-start">
        <img v-if="qr" :src="qr" alt="QR de la cuenta para pagar" class="size-44 shrink-0 rounded-lg bg-white object-contain p-1" />
        <dl class="grid gap-1 text-sm">
          <div v-if="cuenta.banco"><dt class="inline text-suave">Banco: </dt><dd class="inline font-medium">{{ cuenta.banco }}</dd></div>
          <div v-if="cuenta.titular"><dt class="inline text-suave">A nombre de: </dt><dd class="inline font-medium">{{ cuenta.titular }}</dd></div>
          <div v-if="cuenta.numero"><dt class="inline text-suave">Cuenta: </dt><dd class="inline font-medium">{{ cuenta.numero }}</dd></div>
          <p v-if="!cuenta.misma_moneda" class="mt-1 text-xs text-alerta">Esta cuenta es en {{ cuenta.moneda }} y el viaje en {{ c.moneda }}: la organización confirmará el cambio. Si puedes, paga en la moneda del viaje.</p>
        </dl>
      </div>
      <PcInput v-model="form.monto" :etiqueta="`Monto que depositaste${cuenta ? ` (${cuenta.moneda})` : ''}`" modo-entrada="decimal" patron="^[0-9]{1,9}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      <PcInput v-model="form.nota" etiqueta="Nota" ayuda="Opcional, por ejemplo el número de operación" />
      <PcArchivo v-model="archivo" etiqueta="Comprobante del depósito: PDF, JPG o PNG de hasta 5 MB" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" :form="`form-pagar-${c.id_inscripcion}`" :cargando="cargando">Enviar comprobante</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoResultado" titulo="Comprobante enviado">
    <p class="text-sm">{{ resultado }}</p>
    <template #pie><PcBoton @click="dialogoResultado = false">Entendido</PcBoton></template>
  </PcDialog>
</template>

<script setup>
// Estado de cuenta del participante en un viaje y el pago con el QR de una cuenta del organizador.
import { computed, reactive, ref, watch } from 'vue';
import { subirArchivo, urlArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const props = defineProps({ c: { type: Object, required: true } });
const emit = defineEmits(['cambio']);

const ORIGENES = { AYUDA: 'Ayuda', BECA: 'Beca', FONDO: 'Fondo común', ACTIVIDAD: 'Actividad' };
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const dialogo = ref(false);
const dialogoResultado = ref(false);
const resultado = ref('');
const form = reactive({ id_cuenta: null, monto: '', nota: '' });
const archivo = ref(null);
const qr = ref(null);

const dmy = (x) => String(x ?? '').slice(0, 10).split('-').reverse().join('/');
const num = (x) => Number(x ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dinero = (x) => `${props.c.moneda} ${num(x)}`;
const cuenta = computed(() => props.c.cuentas_pago.find((x) => x.id === form.id_cuenta) ?? null);

watch(cuenta, async (x) => {
  if (qr.value) URL.revokeObjectURL(qr.value);
  qr.value = null;
  if (x?.tiene_qr) qr.value = await urlArchivo(`/peregrinaciones/cuentas/${x.id}/qr`).catch(() => null);
});

const limpiar = () => { Object.assign(form, { id_cuenta: props.c.cuentas_pago.length === 1 ? props.c.cuentas_pago[0].id : null, monto: '', nota: '' }); archivo.value = null; };
const abrir = () => { limpiar(); dialogo.value = true; };
const enviar = () => ejecutar(async () => {
  if (!archivo.value) { toasts.error('Sube el comprobante del depósito'); return; }
  const p = new URLSearchParams({ inscripcion: String(props.c.id_inscripcion), cuenta: String(form.id_cuenta), monto: form.monto, nota: form.nota });
  const r = await subirArchivo(`/peregrinaciones/mis-pagos?${p}`, archivo.value, { tipo: 'application/octet-stream' });
  dialogo.value = false;
  resultado.value = r.mensaje;
  dialogoResultado.value = true;
  emit('cambio');
});
</script>
