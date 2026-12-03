<template>
  <PcMarcoParroquia :nombre="k?.parroquia" :slug="String(route.params.slug)" :paleta="k?.paleta">
    <PcSkeleton v-if="cargando" class="h-96" />
    <PcEmptyState v-else-if="!k" icono="receipt_long" titulo="No encontramos esta compra">
      <p class="text-sm text-suave">Revise el enlace que recibió por correo.</p>
    </PcEmptyState>
    <div v-else class="mx-auto max-w-2xl">
      <RouterLink :to="`/p/${route.params.slug}/campana/${k.id_campana}`" class="inline-flex min-h-11 items-center gap-1 text-sm text-acento"><PcIcono nombre="arrow_back" :tamano="18" />{{ k.campana }}</RouterLink>
      <div class="mt-2 flex flex-wrap items-start gap-2">
        <h1 class="min-w-0 flex-1 font-titulo text-3xl font-semibold">Su compra</h1>
        <PcEstadoBadge :texto="k.estado_descripcion" :tono="k.estado_tono" />
      </div>
      <p class="mt-2">{{ k.nombre }}</p>
      <ul class="mt-3 divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
        <li v-for="l in k.items" :key="l.id_compra" class="flex flex-wrap items-start gap-2 px-4 py-3">
          <span class="min-w-0 flex-1"><b>{{ l.oferta }}</b>
            <span class="block text-suave">{{ l.tipo === 'RIFA' ? `Números ${l.numeros.join(', ')} · sorteo el ${dmy(l.fecha_evento)}` : `${l.cantidad} unidad(es)` }}
              <template v-if="l.tipo === 'COMIDA'"> · entrega el {{ dmy(l.fecha_evento) }} de {{ l.entrega_desde }} a {{ l.entrega_hasta }}</template>
              <template v-else-if="l.tipo === 'ENTRADA'"> · {{ dmy(l.fecha_evento) }}</template></span>
            <span v-if="l.entrega" class="mt-1 inline-block rounded-full px-2 text-xs" :class="ENTREGA[l.entrega].clase">{{ ENTREGA[l.entrega].texto }}</span></span>
          <span class="tabular-nums">{{ bs(l.monto) }}</span>
        </li>
        <li class="flex justify-between px-4 py-3 font-semibold"><span>Total</span><span class="tabular-nums">{{ bs(k.monto) }}</span></li>
      </ul>
      <p v-if="k.modalidad" class="mt-3 rounded-xl bg-hover p-3 text-sm"><PcIcono :nombre="k.modalidad === 'DELIVERY' ? 'delivery_dining' : 'restaurant'" :tamano="16" class="text-acento" />
        {{ k.modalidad === 'LLEVAR' ? `Para llevar: recójala a las ${k.hora}` : k.modalidad === 'DELIVERY'
          ? `Delivery a las ${k.hora} en ${k.direccion} (${k.zona}). El costo estimado es ${bs(k.costo_delivery)} y se paga al recibir: no entra en este pago.` : 'Para servirse en el lugar' }}</p>
      <p v-for="r in recojos" :key="r" class="mt-3 rounded-xl bg-info/10 p-3 text-sm"><PcIcono nombre="storefront" :tamano="16" /> Pase a recoger {{ r }}.</p>

      <section v-if="k.estado === 'RESERVADA' || (k.estado === 'ENVIADA')" class="mt-6 rounded-2xl border border-borde bg-superficie p-5">
        <template v-if="k.estado === 'RESERVADA'">
          <h2 class="font-semibold">1. Pague por QR</h2>
          <p class="text-sm text-suave">Escanee el QR desde la aplicación de su banco y pague {{ bs(k.monto) }}.</p>
          <img v-if="k.cuenta" :src="urlApi(`/publico/p/${route.params.slug}/campanas/${k.id_campana}/qr/${k.cuenta.id}`)" :alt="`QR de ${k.cuenta.nombre}`" class="mx-auto mt-3 aspect-square w-full max-w-64 rounded-xl bg-white object-contain p-2" />
          <p v-if="k.cuenta" class="mt-2 text-center text-sm">{{ k.cuenta.nombre }} · {{ k.cuenta.banco }}{{ k.cuenta.numero ? ` · ${k.cuenta.numero}` : '' }}</p>
          <h2 class="mt-5 font-semibold">2. Suba el comprobante</h2>
          <p class="text-sm text-suave">Antes del {{ fechaHora(k.reserva_hasta) }}. Si no, sus tickets se liberan.</p>
        </template>
        <template v-else>
          <h2 class="font-semibold">Comprobante recibido</h2>
          <p class="text-sm text-suave">La parroquia está revisando su pago. Le avisaremos por correo cuando lo confirme. Si se equivocó de archivo, puede subirlo de nuevo.</p>
        </template>
        <input ref="entrada" type="file" accept=".png,.jpg,.jpeg,.pdf" class="sr-only" aria-label="Comprobante de pago" @change="subir" />
        <PcBoton class="mt-3" icono="upload" :cargando="subiendo" @click="entrada.click()">{{ k.tiene_comprobante ? 'Cambiar el comprobante' : 'Subir el comprobante' }}</PcBoton>
        <p class="mt-2 text-xs text-suave">Imagen JPG o PNG, o PDF; hasta 5 MB.</p>
      </section>

      <section v-else-if="k.estado === 'CONFIRMADA'" class="mt-6 rounded-2xl border border-exito/40 bg-exito/10 p-5">
        <h2 class="font-semibold text-exito">¡Compra confirmada!</h2>
        <p class="mt-1 text-sm">Vea o descargue sus tickets. Cada uno tiene un código QR que se controla una sola vez.</p>
        <button type="button" class="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-acento px-4 text-sm font-semibold text-sobre-acento hover:bg-acento-fuerte" @click="verTickets">
          <PcIcono nombre="confirmation_number" :tamano="18" />Ver mis tickets</button>
      </section>

      <section v-else class="mt-6 rounded-2xl border border-borde bg-superficie p-5">
        <p class="text-sm">{{ k.estado === 'VENCIDA' ? 'La reserva venció sin comprobante y los tickets se liberaron.' : 'Esta compra no está vigente.' }}</p>
        <p v-if="k.motivo" class="mt-1 text-sm text-peligro">{{ k.motivo }}</p>
        <RouterLink :to="`/p/${route.params.slug}/campana/${k.id_campana}`" class="mt-3 inline-flex min-h-11 items-center font-semibold text-acento">Volver a comprar</RouterLink>
      </section>
      <p class="mt-6 text-xs text-suave">Guarde esta página: es la dirección de su compra.</p>
    </div>
  </PcMarcoParroquia>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { abrirArchivo, api, subirArchivo } from '@/services/api';
import { urlApi } from '@/services/base';
import { useToasts } from '@/stores/toasts';

const route = useRoute();
const toasts = useToasts();
const k = ref(null);
const ENTREGA = {
  PENDIENTE: { texto: 'Por entregar', clase: 'bg-alerta/15 text-alerta' },
  EN_PROCESO: { texto: 'En proceso de entrega', clase: 'bg-info/15 text-info' },
  ENTREGADO: { texto: 'Entregado', clase: 'bg-exito/15 text-exito' },
};
// Lo que se recoge en la parroquia: tickets de talonario preimpreso o productos.
const recojos = computed(() => [...new Set((k.value?.items ?? []).map((l) => l.lugar_recojo).filter(Boolean))]);
const cargando = ref(true);
const subiendo = ref(false);
const entrada = ref(null);

const bs = (v) => `Bs ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dmy = (v) => String(v ?? '').slice(0, 10).split('-').reverse().join('/');
const fechaHora = (v) => new Date(v).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' });
const cargar = async () => { k.value = await api.get(`/publico/compras/${encodeURIComponent(route.params.codigo)}`); };

const verTickets = () => abrirArchivo(`/publico/compras/${encodeURIComponent(k.value.codigo)}/tickets`).catch((e) => toasts.error(e.message));

const subir = async (e) => {
  const a = e.target.files?.[0];
  e.target.value = '';
  if (!a) return;
  if (a.size > 5 * 1024 * 1024) { toasts.error('El archivo no puede pasar de 5 MB'); return; }
  subiendo.value = true;
  try {
    const { mensaje } = await subirArchivo(`/publico/compras/${encodeURIComponent(route.params.codigo)}/comprobante`, a, { tipo: 'application/octet-stream' });
    await cargar();
    toasts.exito(mensaje);
  } catch (err) {
    toasts.error(err.message);
  } finally {
    subiendo.value = false;
  }
};

onMounted(async () => {
  try {
    await cargar();
    document.title = `Compra · ${k.value.campana}`;
  } catch {
    k.value = null;
  } finally {
    cargando.value = false;
  }
});
</script>
