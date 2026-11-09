<template>
  <section v-if="ventas.ofertas?.length" class="mt-8" aria-labelledby="t-ventas">
    <h2 id="t-ventas" class="font-titulo text-2xl font-semibold">Entradas y rifas</h2>
    <p class="mt-1 text-sm text-suave">Lo que se recauda ayuda a los peregrinos de este viaje.</p>
    <ul class="mt-3 grid gap-3 sm:grid-cols-2">
      <li v-for="o in ventas.ofertas" :key="o.id" class="flex flex-col rounded-2xl border border-borde bg-superficie p-5 text-sm">
        <div class="flex items-start gap-2"><p class="min-w-0 flex-1 font-semibold">{{ o.nombre }}</p><p class="text-lg font-semibold tabular-nums">{{ Number(o.precio) ? dinero(o.precio) : 'Gratis' }}</p></div>
        <p class="text-xs text-suave">{{ o.actividad }} · {{ o.tipo === 'RIFA' ? 'sorteo' : 'fecha' }}: {{ dmy(o.fecha_evento) }}</p>
        <p v-if="o.descripcion" class="mt-1 whitespace-pre-line text-suave">{{ o.descripcion }}</p>
        <ul v-if="o.premios.length" class="mt-2 list-inside list-disc">
          <li v-for="(p, i) in o.premios" :key="i">{{ p.descripcion }}<b v-if="p.numero_ganador">: ganó el número {{ p.numero_ganador }}</b></li>
        </ul>
        <template v-if="o.a_la_venta">
          <p class="mt-2 flex-1 text-xs text-suave">Quedan {{ o.disponibles }}. Se vende hasta el {{ dmy(o.venta_hasta) }}.</p>
          <div class="mt-3"><PcBoton icono="shopping_cart" :deshabilitado="o.disponibles <= 0" @click="abrir(o)">{{ o.disponibles > 0 ? 'Comprar' : 'Agotado' }}</PcBoton></div>
        </template>
      </li>
    </ul>
  </section>

  <PcDialog v-model="dialogo" :titulo="ofreciendo?.nombre ?? ''" ancho="amplio" formulario>
    <form v-if="ofreciendo" id="form-compra-viaje" class="space-y-4" @submit.prevent="reservar">
      <PcNumerosRifa v-if="ofreciendo.tipo === 'RIFA'" v-model="form.numeros" :cupo="ofreciendo.cupo" :ocupados="ofreciendo.ocupados ?? []" :max="ofreciendo.max_por_compra" />
      <PcInput v-else v-model="form.cantidad" etiqueta="Cantidad" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="Un número entero"
               :ayuda="`Quedan ${ofreciendo.disponibles}; hasta ${ofreciendo.max_por_compra} por compra`" requerido />
      <PcInput v-model="form.nombre" etiqueta="Nombre completo" autocompletar="name" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="form.telefono" etiqueta="Celular" tipo="tel" autocompletar="tel-national" requerido />
        <PcInput v-model="form.correo" etiqueta="Correo" tipo="email" autocompletar="email" ayuda="Ahí le llegan sus tickets" requerido />
      </div>
      <PcSelect v-if="Number(ofreciendo.precio)" v-model="form.id_cuenta" etiqueta="Cuenta a la que va a pagar" :opciones="cuentas" :buscable="false" requerido />
      <div class="hidden" aria-hidden="true"><input v-model="form.sitio_web" type="text" tabindex="-1" autocomplete="off" /></div>
      <p v-if="Number(ofreciendo.precio)" class="text-sm">Total: <b>{{ dinero(total) }}</b>. Al reservar tendrá {{ ofreciendo.horas_reserva }} horas para pagar por QR y subir el comprobante.</p>
      <p class="text-xs text-suave">Quien organiza usará estos datos sólo para su compra. <RouterLink to="/privacidad" class="text-acento">Política de privacidad</RouterLink></p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-compra-viaje" :cargando="cargando">{{ ofreciendo && Number(ofreciendo.precio) ? 'Reservar' : 'Pedir mis tickets' }}</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Compra en línea de entradas y rifas en la página del viaje.
import { computed, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const props = defineProps({
  ventas: { type: Object, required: true },
  codigo: { type: String, required: true },
  moneda: { type: String, default: '' },
});
const emit = defineEmits(['cambio']);

const router = useRouter();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const dialogo = ref(false);
const ofreciendo = ref(null);
const form = reactive({});

const dmy = (v) => String(v ?? '').slice(0, 10).split('-').reverse().join('/');
const dinero = (v) => `${props.moneda} ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const cuentas = computed(() => (props.ventas.cuentas ?? []).map((x) => ({ id: x.id, nombre: x.nombre, descripcion: [x.banco, x.numero].filter(Boolean).join(' · ') })));
const total = computed(() => Number(ofreciendo.value?.precio ?? 0) * (ofreciendo.value?.tipo === 'RIFA' ? form.numeros.length : Number(form.cantidad) || 0));

const limpiar = () => Object.assign(form, { numeros: [], cantidad: '1', nombre: '', telefono: '', correo: '', id_cuenta: cuentas.value.length === 1 ? cuentas.value[0].id : null, sitio_web: '' });
const abrir = (o) => { ofreciendo.value = o; limpiar(); dialogo.value = true; };

const reservar = () => {
  if (ofreciendo.value.tipo === 'RIFA' && !form.numeros.length) { toasts.error('Elija sus números'); return; }
  ejecutar(async () => {
    try {
      const r = await api.post(`/publico/peregrinacion/${encodeURIComponent(props.codigo)}/ventas/reservar`, { ...form, id_oferta: ofreciendo.value.id });
      toasts.exito(r.mensaje);
      dialogo.value = false;
      router.push(`/peregrinacion/${props.codigo}/compra/${r.codigo}`);
    } catch (e) {
      // Otro pudo ganar esos números: se actualiza la lista.
      emit('cambio');
      throw e;
    }
  });
};
</script>
