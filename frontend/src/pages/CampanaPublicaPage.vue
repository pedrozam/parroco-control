<template>
  <PcMarcoParroquia :nombre="c?.parroquia" :slug="String(route.params.slug)" :paleta="c?.paleta">
    <PcSkeleton v-if="cargando" class="h-96" />
    <PcEmptyState v-else-if="!c" icono="campaign" titulo="No encontramos esta campaña">
      <RouterLink :to="`/p/${route.params.slug}`" class="font-semibold text-acento">Ver la página de la parroquia</RouterLink>
    </PcEmptyState>
    <template v-else>
      <RouterLink :to="`/p/${route.params.slug}`" class="inline-flex min-h-11 items-center gap-1 text-sm text-acento"><PcIcono nombre="arrow_back" :tamano="18" />{{ c.parroquia }}</RouterLink>
      <p class="mt-2 text-sm font-semibold tracking-wide text-acento uppercase">{{ c.tipo }}<template v-if="c.estado === 'CERRADA'"> · terminada</template></p>
      <h1 class="mt-1 font-titulo text-3xl leading-tight font-semibold sm:text-4xl">{{ c.titulo }}</h1>
      <p v-if="c.descripcion" class="mt-3 max-w-2xl whitespace-pre-line text-suave">{{ c.descripcion }}</p>

      <section class="mt-6 rounded-2xl border border-borde bg-superficie p-5" aria-labelledby="t-fondos">
        <h2 id="t-fondos" class="sr-only">Fondos</h2>
        <div class="flex flex-wrap items-end justify-between gap-3">
          <p><span class="text-3xl font-semibold">{{ bs(c.recaudado) }}</span><span v-if="c.meta" class="text-suave"> recaudados de {{ bs(c.meta) }}</span><span v-else class="text-suave"> recaudados</span></p>
          <p class="text-sm text-suave">Gastado: {{ bs(c.gastado) }}</p>
        </div>
        <PcProgreso v-if="c.meta" class="mt-3" etiqueta="Avance de la meta" :valor="Number(c.recaudado)" :total="Number(c.meta)" />
        <template v-if="c.gastos.length">
          <h3 class="mt-5 mb-2 font-semibold">En qué se usaron los fondos</h3>
          <ul class="divide-y divide-borde text-sm">
            <li v-for="g in c.gastos" :key="g.categoria" class="flex justify-between gap-3 py-2"><span>{{ g.categoria }}</span><span class="font-medium tabular-nums">{{ bs(g.monto) }}</span></li>
          </ul>
        </template>
      </section>

      <section v-if="c.ofertas.length" class="mt-8" aria-labelledby="t-ofertas">
        <h2 id="t-ofertas" class="mb-4 font-titulo text-2xl font-semibold">Entradas y rifas</h2>
        <ul class="grid gap-4 sm:grid-cols-2">
          <li v-for="o in c.ofertas" :key="o.id" class="flex flex-col rounded-2xl border border-borde bg-superficie p-4">
            <h3 class="font-semibold">{{ o.tipo === 'RIFA' ? 'Rifa' : 'Entrada' }}: {{ o.nombre }}</h3>
            <p class="mt-1 text-sm text-suave">{{ Number(o.precio) ? bs(o.precio) : 'Gratis' }} · {{ o.tipo === 'RIFA' ? 'sorteo' : 'fecha' }} el {{ dmy(o.fecha_evento) }}</p>
            <p v-if="o.descripcion" class="mt-2 text-sm text-suave">{{ o.descripcion }}</p>
            <ul v-if="o.premios.length" class="mt-3 space-y-1 text-sm">
              <li v-for="(pr, i) in o.premios" :key="i"><PcIcono nombre="emoji_events" :tamano="16" class="text-alerta" /> {{ pr.descripcion }}
                <span v-if="pr.numero_ganador" class="font-semibold"> · ganó el {{ pr.numero_ganador }} ({{ pr.ganador }})</span></li>
            </ul>
            <div class="mt-auto pt-4">
              <PcBoton v-if="o.a_la_venta && o.disponibles > 0" bloque icono="shopping_cart" @click="abrir(o)">{{ o.tipo === 'RIFA' ? 'Elegir mis números' : 'Comprar' }}</PcBoton>
              <p v-else-if="o.a_la_venta" class="text-sm font-medium text-alerta">Agotado</p>
              <p v-else-if="hoy < String(o.venta_desde).slice(0, 10)" class="text-sm text-suave">A la venta desde el {{ dmy(o.venta_desde) }}</p>
            </div>
          </li>
        </ul>
      </section>
    </template>

    <PcDialog v-model="dialogo" :titulo="ofreciendo ? `${ofreciendo.tipo === 'RIFA' ? 'Rifa' : 'Entrada'}: ${ofreciendo.nombre}` : ''" :descripcion="ofreciendo ? (Number(ofreciendo.precio) ? `${bs(ofreciendo.precio)} cada uno` : 'Gratis') : null" ancho="amplio" formulario>
      <form v-if="ofreciendo" id="form-compra" class="space-y-4" @submit.prevent="reservar">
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
        <p v-if="Number(ofreciendo.precio)" class="text-sm">Total: <b>{{ bs(total) }}</b>. Al reservar tendrá {{ c.horas_reserva }} horas para pagar por QR y subir el comprobante.</p>
        <p class="text-xs text-suave">La parroquia usará estos datos sólo para su compra. <RouterLink to="/privacidad" class="text-acento">Política de privacidad</RouterLink></p>
      </form>
      <template #pie>
        <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
        <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
        <PcBoton tipo="submit" form="form-compra" :cargando="enviando">{{ ofreciendo && Number(ofreciendo.precio) ? 'Reservar' : 'Pedir mis tickets' }}</PcBoton>
      </template>
    </PcDialog>
  </PcMarcoParroquia>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useToasts } from '@/stores/toasts';

const route = useRoute();
const router = useRouter();
const toasts = useToasts();
const c = ref(null);
const cargando = ref(true);
const dialogo = ref(false);
const enviando = ref(false);
const ofreciendo = ref(null);
const form = reactive({});

const hoy = new Date().toLocaleDateString('en-CA');
const bs = (v) => `Bs ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dmy = (v) => String(v ?? '').slice(0, 10).split('-').reverse().join('/');
const cuentas = computed(() => (c.value?.cuentas ?? []).map((x) => ({ id: x.id, nombre: x.nombre, descripcion: [x.banco, x.numero].filter(Boolean).join(' · ') })));
const total = computed(() => Number(ofreciendo.value?.precio ?? 0) * (ofreciendo.value?.tipo === 'RIFA' ? form.numeros.length : Number(form.cantidad) || 0));

const limpiar = () => Object.assign(form, { numeros: [], cantidad: '1', nombre: '', telefono: '', correo: '', id_cuenta: cuentas.value.length === 1 ? cuentas.value[0].id : null, sitio_web: '' });
const abrir = (o) => { ofreciendo.value = o; limpiar(); dialogo.value = true; };
const cargar = async () => { c.value = await api.get(`/publico/p/${encodeURIComponent(route.params.slug)}/campanas/${Number(route.params.id) || 0}`); };

const reservar = async () => {
  if (ofreciendo.value.tipo === 'RIFA' && !form.numeros.length) { toasts.error('Elija sus números'); return; }
  enviando.value = true;
  try {
    const r = await api.post(`/publico/p/${encodeURIComponent(route.params.slug)}/campanas/reservar`, { ...form, id_oferta: ofreciendo.value.id });
    toasts.exito(r.mensaje);
    dialogo.value = false;
    router.push(`/p/${route.params.slug}/compra/${r.codigo}`);
  } catch (e) {
    toasts.error(e.message);
    await cargar().catch(() => {});
    ofreciendo.value = c.value?.ofertas.find((o) => o.id === ofreciendo.value.id) ?? ofreciendo.value;
  } finally {
    enviando.value = false;
  }
};

onMounted(async () => {
  try {
    await cargar();
    document.title = c.value.titulo;
  } catch {
    c.value = null;
  } finally {
    cargando.value = false;
  }
});
</script>
