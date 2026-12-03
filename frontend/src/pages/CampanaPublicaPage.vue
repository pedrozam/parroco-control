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
        <h2 id="t-ofertas" class="mb-4 font-titulo text-2xl font-semibold">A la venta</h2>
        <ul class="grid gap-4 sm:grid-cols-2">
          <li v-for="o in c.ofertas" :key="o.id" class="flex flex-col rounded-2xl border border-borde bg-superficie p-4">
            <h3 class="flex items-start gap-2 font-semibold"><PcIcono :nombre="TIPOS_VENTA[o.tipo]?.icono ?? 'sell'" :tamano="20" class="mt-0.5 text-acento" />
              <span>{{ TIPOS_VENTA[o.tipo]?.nombre }}{{ o.categoria ? ` · ${o.categoria}` : '' }}: {{ o.nombre }}</span></h3>
            <p class="mt-1 text-sm text-suave">{{ Number(o.precio) ? bs(o.precio) : 'Gratis' }} · {{ FECHA_DE[o.tipo] }} {{ dmy(o.fecha_evento) }}<template v-if="o.tipo === 'COMIDA'"> de {{ o.entrega_desde }} a {{ o.entrega_hasta }}</template></p>
            <p v-if="o.tipo === 'COMIDA'" class="text-sm text-suave">{{ ['En el lugar', o.para_llevar ? 'para llevar' : null, o.delivery ? 'con delivery' : null].filter(Boolean).join(', ') }}</p>
            <p v-if="o.lugar_recojo" class="text-sm text-suave">Se recoge {{ o.lugar_recojo }}</p>
            <p v-if="o.descripcion" class="mt-2 text-sm text-suave">{{ o.descripcion }}</p>
            <ul v-if="o.premios.length" class="mt-3 space-y-1 text-sm">
              <li v-for="(pr, i) in o.premios" :key="i"><PcIcono nombre="emoji_events" :tamano="16" class="text-alerta" /> {{ pr.descripcion }}
                <span v-if="pr.numero_ganador" class="font-semibold"> · ganó el {{ pr.numero_ganador }} ({{ pr.ganador }})</span></li>
            </ul>
            <div class="mt-auto pt-4">
              <template v-if="o.a_la_venta && o.disponibles > 0">
                <p v-if="enCarrito(o)" class="mb-2 text-sm text-exito"><PcIcono nombre="check_circle" :tamano="16" /> En su carrito: {{ resumenLinea(enCarrito(o)) }}</p>
                <PcBoton bloque :variante="enCarrito(o) ? 'secundario' : 'primario'" icono="add_shopping_cart" @click="abrir(o)">
                  {{ enCarrito(o) ? 'Cambiar' : o.tipo === 'RIFA' ? 'Elegir mis números' : 'Agregar al carrito' }}</PcBoton>
              </template>
              <p v-else-if="o.a_la_venta" class="text-sm font-medium text-alerta">Agotado</p>
              <p v-else-if="hoy < String(o.venta_desde).slice(0, 10)" class="text-sm text-suave">A la venta desde el {{ dmy(o.venta_desde) }}</p>
            </div>
          </li>
        </ul>
      </section>
      <div v-if="carrito.length" class="h-24" aria-hidden="true"></div>
    </template>

    <!-- Barra del carrito: lo elegido de esta campaña se paga junto. -->
    <div v-if="carrito.length" class="fixed inset-x-0 bottom-0 z-30 border-t border-borde bg-elevada/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div class="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-3">
        <PcIcono nombre="shopping_cart" class="text-acento" />
        <p class="min-w-0 flex-1 text-sm"><b>{{ carrito.length }}</b> {{ carrito.length === 1 ? 'producto' : 'productos' }} en su carrito · <b>{{ bs(total) }}</b></p>
        <PcBoton icono="shopping_cart_checkout" @click="pagar">Finalizar compra</PcBoton>
      </div>
    </div>

    <!-- Elegir cantidad o números de una oferta. -->
    <PcDialog v-model="dialogo" :titulo="ofreciendo ? `${TIPOS_VENTA[ofreciendo.tipo]?.nombre}: ${ofreciendo.nombre}` : ''" :descripcion="ofreciendo ? (Number(ofreciendo.precio) ? `${bs(ofreciendo.precio)} cada uno` : 'Gratis') : null" ancho="amplio" formulario>
      <form v-if="ofreciendo" id="form-agregar" class="space-y-4" @submit.prevent="agregar">
        <PcNumerosRifa v-if="ofreciendo.tipo === 'RIFA'" v-model="eleccion.numeros" :cupo="ofreciendo.cupo" :desde="ofreciendo.numero_desde ?? 1" :ocupados="ofreciendo.ocupados ?? []" :max="ofreciendo.max_por_compra" />
        <PcInput v-else v-model="eleccion.cantidad" etiqueta="Cantidad" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="Un número entero"
                 :ayuda="`Quedan ${ofreciendo.disponibles}; hasta ${ofreciendo.max_por_compra} por compra`" requerido />
        <p v-if="ofreciendo.lugar_recojo" class="rounded-xl bg-info/10 p-3 text-sm">{{ ofreciendo.tipo === 'PRODUCTO' ? 'Lo que compre' : 'Sus tickets' }}: pase a recoger {{ ofreciendo.lugar_recojo }}.</p>
      </form>
      <template #pie>
        <PcBoton v-if="enCarrito(ofreciendo)" variante="secundario" class="sm:mr-auto" icono="remove_shopping_cart" @click="quitar(ofreciendo)">Quitar del carrito</PcBoton>
        <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
        <PcBoton tipo="submit" form="form-agregar" icono="add_shopping_cart">{{ enCarrito(ofreciendo) ? 'Guardar' : 'Agregar al carrito' }}</PcBoton>
      </template>
    </PcDialog>

    <!-- Pagar el carrito: datos del comprador, entrega de la comida y la cuenta. -->
    <PcDialog v-model="dialogoPago" titulo="Su compra" :descripcion="c?.titulo" ancho="amplio" formulario>
      <form v-if="c" id="form-compra" class="space-y-4" @submit.prevent="reservar">
        <ul class="divide-y divide-borde rounded-2xl border border-borde text-sm">
          <li v-for="l in carrito" :key="l.oferta.id" class="flex flex-wrap items-center gap-2 px-3 py-2">
            <span class="min-w-0 flex-1"><b>{{ l.oferta.nombre }}</b> <span class="text-suave">· {{ resumenLinea(l) }}</span></span>
            <span class="tabular-nums">{{ bs(Number(l.oferta.precio) * cantidadDe(l)) }}</span>
            <button type="button" class="flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar ${l.oferta.nombre}`" @click="quitar(l.oferta)"><PcIcono nombre="close" :tamano="18" /></button>
          </li>
        </ul>
        <template v-if="entrega">
          <p v-if="!entrega.mismoDia" class="text-sm text-peligro">La comida de una compra debe ser del mismo día de entrega: compre por separado la de otros días.</p>
          <fieldset v-else class="space-y-3 rounded-2xl border border-borde p-4">
            <legend class="px-1 text-sm font-semibold">Entrega de la comida · {{ dmy(entrega.fecha) }}</legend>
            <div class="flex flex-wrap rounded-xl border border-borde p-1" role="radiogroup" aria-label="Cómo la recibe">
              <button v-for="m in entrega.modalidades" :key="m" type="button" role="radio" :aria-checked="form.modalidad === m"
                      class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium" :class="form.modalidad === m ? 'bg-acento/15 text-acento' : 'text-suave'" @click="form.modalidad = m">{{ MODALIDADES[m] }}</button>
            </div>
            <label v-if="form.modalidad === 'LLEVAR' || form.modalidad === 'DELIVERY'" class="block text-sm font-medium">
              {{ form.modalidad === 'LLEVAR' ? 'Hora en que la recoge' : 'Hora en que la recibe' }} <span class="text-peligro">*</span>
              <input v-model="form.hora" type="time" required :min="entrega.desde" :max="entrega.hasta" class="mt-1 block min-h-11 w-40 rounded-xl border border-borde bg-elevada px-3" />
              <span class="mt-1 block text-xs font-normal text-suave">Entre las {{ entrega.desde }} y las {{ entrega.hasta }}</span>
            </label>
            <template v-if="form.modalidad === 'DELIVERY'">
              <PcSelect v-model="form.id_zona" etiqueta="Su zona" :opciones="zonas" :buscable="false" requerido />
              <PcInput v-model="form.direccion" etiqueta="Dirección de entrega" autocompletar="street-address" requerido />
              <p class="rounded-xl bg-alerta/10 p-3 text-sm">
                <template v-if="zonaElegida">El delivery a {{ zonaElegida.nombre }} cuesta aproximadamente <b>{{ bs(zonaElegida.costo) }}</b>. </template>
                Es un costo estimado: se paga al recibir el pedido y no entra en este pago.</p>
            </template>
          </fieldset>
        </template>
        <p v-for="r in recojos" :key="r" class="rounded-xl bg-info/10 p-3 text-sm"><PcIcono nombre="storefront" :tamano="16" /> Pase a recoger {{ r }}.</p>
        <PcInput v-model="form.nombre" etiqueta="Nombre completo" autocompletar="name" requerido />
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="form.telefono" etiqueta="Celular" tipo="tel" autocompletar="tel-national" requerido />
          <PcInput v-model="form.correo" etiqueta="Correo" tipo="email" autocompletar="email" ayuda="Ahí le llegan sus tickets" requerido />
        </div>
        <PcSelect v-if="total > 0" v-model="form.id_cuenta" etiqueta="Cuenta a la que va a pagar" :opciones="cuentas" :buscable="false" requerido />
        <div class="hidden" aria-hidden="true"><input v-model="form.sitio_web" type="text" tabindex="-1" autocomplete="off" /></div>
        <p v-if="total > 0" class="text-sm">Total: <b>{{ bs(total) }}</b>. Al reservar tendrá {{ c.horas_reserva }} horas para pagar por QR y subir un solo comprobante por todo.</p>
        <p class="text-xs text-suave">La parroquia usará estos datos sólo para su compra. <RouterLink to="/privacidad" class="text-acento">Política de privacidad</RouterLink></p>
      </form>
      <template #pie>
        <PcBoton variante="secundario" @click="dialogoPago = false">Seguir comprando</PcBoton>
        <PcBoton tipo="submit" form="form-compra" :cargando="enviando">{{ total > 0 ? 'Reservar' : 'Pedir mis tickets' }}</PcBoton>
      </template>
    </PcDialog>
  </PcMarcoParroquia>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useToasts } from '@/stores/toasts';
import { MODALIDADES, TIPOS_VENTA, entregaComun } from '@/utils/talonario';

const route = useRoute();
const router = useRouter();
const toasts = useToasts();
const c = ref(null);
const cargando = ref(true);
const dialogo = ref(false);
const dialogoPago = ref(false);
const enviando = ref(false);
const ofreciendo = ref(null);
const eleccion = reactive({ numeros: [], cantidad: '1' });
const form = reactive({});
// El carrito vive mientras la persona está en la página: [{ oferta, numeros, cantidad }].
const carrito = ref([]);

const hoy = new Date().toLocaleDateString('en-CA');
const FECHA_DE = { RIFA: 'sorteo el', ENTRADA: 'fecha', COMIDA: 'entrega el', PRODUCTO: 'se entrega desde el' };
const bs = (v) => `Bs ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dmy = (v) => String(v ?? '').slice(0, 10).split('-').reverse().join('/');
const cuentas = computed(() => (c.value?.cuentas ?? []).map((x) => ({ id: x.id, nombre: x.nombre, descripcion: [x.banco, x.numero].filter(Boolean).join(' · ') })));
const zonas = computed(() => (c.value?.zonas ?? []).map((z) => ({ id: z.id, nombre: z.nombre, descripcion: `Costo estimado ${bs(z.costo)}`, costo: z.costo })));
const zonaElegida = computed(() => zonas.value.find((z) => z.id === form.id_zona));
const cantidadDe = (l) => (l.oferta.tipo === 'RIFA' ? l.numeros.length : Number(l.cantidad) || 0);
const resumenLinea = (l) => (l.oferta.tipo === 'RIFA' ? `números ${l.numeros.join(', ')}` : `${l.cantidad} unidad(es)`);
const total = computed(() => carrito.value.reduce((t, l) => t + Number(l.oferta.precio) * cantidadDe(l), 0));
const entrega = computed(() => entregaComun(carrito.value.map((l) => l.oferta), c.value?.zonas ?? []));
// Lo que se recoge en la parroquia (talonario preimpreso o productos): «Pase a recoger …».
const recojos = computed(() => [...new Set(carrito.value.map((l) => l.oferta.lugar_recojo).filter(Boolean))]);
const enCarrito = (o) => (o ? carrito.value.find((l) => l.oferta.id === o.id) : null);

const abrir = (o) => {
  ofreciendo.value = o;
  const l = enCarrito(o);
  Object.assign(eleccion, { numeros: l ? [...l.numeros] : [], cantidad: l ? l.cantidad : '1' });
  dialogo.value = true;
};
const agregar = () => {
  const o = ofreciendo.value;
  if (o.tipo === 'RIFA' && !eleccion.numeros.length) { toasts.error('Elija sus números'); return; }
  const linea = { oferta: o, numeros: [...eleccion.numeros], cantidad: eleccion.cantidad };
  const i = carrito.value.findIndex((l) => l.oferta.id === o.id);
  if (i >= 0) carrito.value.splice(i, 1, linea); else carrito.value.push(linea);
  dialogo.value = false;
  toasts.exito('Agregado a su carrito');
};
const quitar = (o) => {
  carrito.value = carrito.value.filter((l) => l.oferta.id !== o.id);
  dialogo.value = false;
  if (!carrito.value.length) dialogoPago.value = false;
};
const pagar = () => {
  if (!form.nombre) Object.assign(form, { nombre: '', telefono: '', correo: '', id_cuenta: cuentas.value.length === 1 ? cuentas.value[0].id : null, sitio_web: '', modalidad: null, hora: '', id_zona: null, direccion: '' });
  dialogoPago.value = true;
};
const cargar = async () => { c.value = await api.get(`/publico/p/${encodeURIComponent(route.params.slug)}/campanas/${Number(route.params.id) || 0}`); };

const reservar = async () => {
  if (entrega.value && !entrega.value.mismoDia) { toasts.error('La comida de una compra debe ser del mismo día de entrega'); return; }
  if (entrega.value && !form.modalidad) { toasts.error('Indique cómo recibe la comida'); return; }
  enviando.value = true;
  try {
    const items = carrito.value.map((l) => (l.oferta.tipo === 'RIFA' ? { id_oferta: l.oferta.id, numeros: l.numeros } : { id_oferta: l.oferta.id, cantidad: l.cantidad }));
    const r = await api.post(`/publico/p/${encodeURIComponent(route.params.slug)}/campanas/reservar`, { ...form, items });
    toasts.exito(r.mensaje);
    dialogoPago.value = false;
    carrito.value = [];
    router.push(`/p/${route.params.slug}/compra/${r.codigo}`);
  } catch (e) {
    toasts.error(e.message);
    // Lo ocupado por otros mientras tanto: se actualiza la oferta en el carrito.
    await cargar().catch(() => {});
    carrito.value = carrito.value.map((l) => ({ ...l, oferta: c.value?.ofertas.find((o) => o.id === l.oferta.id) ?? l.oferta }));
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
