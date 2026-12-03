<template>
  <!-- Venta en la parroquia como un carrito: varias líneas (rifa, entradas, comida, productos) de la misma campaña,
       un comprador, un pago, un recibo. La comida dice cómo se entrega; los productos, si se llevan en el momento. -->
  <PcDialog v-model="abierto" titulo="Vender en la parroquia" :descripcion="campana?.titulo" ancho="amplio" formulario>
    <form v-if="campana" id="form-venta-pedido" class="space-y-5" @submit.prevent="vender">
      <section class="space-y-3">
        <h3 class="text-sm font-semibold">Lo que lleva</h3>
        <article v-for="(l, i) in lineas" :key="l.clave" class="space-y-3 rounded-2xl border border-borde p-3">
          <div class="flex items-start gap-2">
            <PcIcono :nombre="TIPOS_VENTA[l.oferta.tipo]?.icono ?? 'sell'" :tamano="20" class="mt-0.5 text-acento" />
            <p class="min-w-0 flex-1 font-medium">{{ l.oferta.nombre }}
              <span class="block text-xs font-normal text-suave">{{ TIPOS_VENTA[l.oferta.tipo]?.nombre }}{{ l.oferta.categoria ? ` · ${l.oferta.categoria}` : '' }} · {{ Number(l.oferta.precio) ? bs(l.oferta.precio) : 'Gratis' }}
                <template v-if="l.oferta.tipo === 'COMIDA'"> · entrega el {{ dmy(l.oferta.fecha_evento) }} de {{ l.oferta.entrega_desde }} a {{ l.oferta.entrega_hasta }}</template></span></p>
            <span class="text-sm font-semibold tabular-nums">{{ bs(Number(l.oferta.precio) * cantidadDe(l)) }}</span>
            <button type="button" class="flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar ${l.oferta.nombre}`" @click="lineas.splice(i, 1)">
              <PcIcono nombre="close" :tamano="18" /></button>
          </div>
          <PcNumerosRifa v-if="l.oferta.tipo === 'RIFA'" v-model="l.numeros" :cupo="l.oferta.cupo" :desde="l.oferta.numero_desde ?? 1" :ocupados="l.oferta.ocupados ?? []" :max="l.oferta.max_por_compra" />
          <div v-else-if="l.oferta.talonario === 'PREIMPRESO'" class="space-y-1">
            <PcInput v-model="l.tickets" etiqueta="Números de los tickets vendidos" requerido
                     :ayuda="`Del talonario impreso (${l.oferta.numero_desde} al ${l.oferta.numero_desde + l.oferta.cupo - 1}). Por ejemplo: 1001, 1002 o 1001-1005`" />
            <p v-if="talonario(l).error" class="text-sm text-peligro">{{ talonario(l).error }}</p>
            <p v-else-if="talonario(l).numeros.length" class="text-sm text-suave">{{ talonario(l).numeros.length }} ticket(s): {{ talonario(l).numeros.join(', ') }}</p>
          </div>
          <PcInput v-else v-model="l.cantidad" etiqueta="Cantidad" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="Un número entero"
                   :ayuda="`Quedan ${l.oferta.cupo - l.oferta.vendidos}; hasta ${l.oferta.max_por_compra} por venta`" requerido />
        </article>
        <PcSelect v-if="disponibles.length" :model-value="null" etiqueta="Agregar al pedido" :opciones="disponibles" ayuda="Rifas, entradas, comida y productos de esta campaña"
                  @update:model-value="agregar" />
        <p v-if="!lineas.length" class="text-sm text-suave">Agregue lo que se vende.</p>
      </section>

      <!-- Comida: cómo se entrega. -->
      <section v-if="entrega" class="space-y-3 rounded-2xl border border-borde p-3">
        <h3 class="text-sm font-semibold">Entrega de la comida</h3>
        <p v-if="!entrega.mismoDia" class="text-sm text-peligro">La comida de un pedido debe ser del mismo día de entrega: véndala en pedidos separados.</p>
        <template v-else>
          <div class="flex flex-wrap rounded-xl border border-borde p-1" role="radiogroup" aria-label="Cómo se entrega">
            <button v-for="m in entrega.modalidades" :key="m" type="button" role="radio" :aria-checked="form.modalidad === m"
                    class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium" :class="form.modalidad === m ? 'bg-acento/15 text-acento' : 'text-suave'" @click="form.modalidad = m">{{ MODALIDADES[m] }}</button>
          </div>
          <template v-if="form.modalidad === 'LLEVAR' || form.modalidad === 'DELIVERY'">
            <label class="block text-sm font-medium">{{ form.modalidad === 'LLEVAR' ? 'Hora en que la recoge' : 'Hora de entrega' }} <span class="text-peligro">*</span>
              <input v-model="form.hora" type="time" required :min="entrega.desde" :max="entrega.hasta" class="mt-1 block min-h-11 w-40 rounded-xl border border-borde bg-elevada px-3" />
              <span class="mt-1 block text-xs font-normal text-suave">Entre las {{ entrega.desde }} y las {{ entrega.hasta }} del {{ dmy(entrega.fecha) }}</span>
            </label>
          </template>
          <template v-if="form.modalidad === 'DELIVERY'">
            <PcSelect v-model="form.id_zona" etiqueta="Zona" :opciones="zonas" :buscable="false" requerido />
            <PcInput v-model="form.direccion" etiqueta="Dirección de entrega" requerido />
            <p v-if="zonaElegida" class="rounded-xl bg-alerta/10 p-2 text-sm">Costo estimado del delivery a {{ zonaElegida.nombre }}: <b>{{ bs(zonaElegida.costo) }}</b>. Es aproximado y se paga al recibir; no entra en este cobro.</p>
          </template>
        </template>
      </section>

      <!-- Productos: si se llevan ahora o quedan por entregar. -->
      <section v-if="hayProductos" class="space-y-2">
        <div class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Entrega de los productos">
          <button v-for="e in [{ id: true, n: 'Se los lleva ahora' }, { id: false, n: 'Quedan por entregar' }]" :key="String(e.id)" type="button" role="radio" :aria-checked="form.entregado === e.id"
                  class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium" :class="form.entregado === e.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="form.entregado = e.id">{{ e.n }}</button>
        </div>
      </section>

      <section class="space-y-3">
        <h3 class="text-sm font-semibold">Comprador</h3>
        <PcInput v-model="form.nombre" etiqueta="Nombre del comprador" requerido />
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="form.telefono" etiqueta="Celular" tipo="tel" :requerido="form.modalidad === 'DELIVERY'" :ayuda="form.modalidad === 'DELIVERY' ? 'Para coordinar la entrega' : 'Opcional'" />
          <PcInput v-model="form.correo" etiqueta="Correo" tipo="email" ayuda="Opcional: le llegan sus tickets" />
        </div>
      </section>

      <section v-if="total > 0" class="space-y-3">
        <h3 class="text-sm font-semibold">Pago</h3>
        <PcSelect v-model="form.medio" etiqueta="Pagó con" :opciones="MEDIOS" :buscable="false" requerido />
        <PcSelect v-if="form.medio && form.medio !== 'EFECTIVO'" v-model="form.id_cuenta" etiqueta="Cuenta que recibió el pago" :opciones="cuentas" :buscable="false" requerido />
        <p v-if="form.medio === 'EFECTIVO'" class="text-sm text-suave">El efectivo entra a su caja en Contabilidad.</p>
      </section>
      <p class="text-lg font-semibold">Total: {{ bs(total) }}</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="iniciar" />
      <PcBoton variante="secundario" @click="abierto = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-venta-pedido" icono="point_of_sale" :cargando="cargando" :disabled="!lineas.length">Registrar venta</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';
import { MODALIDADES, TIPOS_VENTA, entregaComun, leerNumerosTalonario } from '@/utils/talonario';

const abierto = defineModel({ type: Boolean, default: false });
// campana: la de f_campana; inicial: la oferta con que se abre; vendibles: las que se pueden vender hoy; cuentas: de banco.
const props = defineProps({
  campana: { type: Object, default: null },
  inicial: { type: Object, default: null },
  vendibles: { type: Array, default: () => [] },
  cuentas: { type: Array, default: () => [] },
});
const emit = defineEmits(['vendido']);

const MEDIOS = [{ id: 'EFECTIVO', nombre: 'Efectivo' }, { id: 'QR', nombre: 'QR' }, { id: 'TRANSFERENCIA', nombre: 'Transferencia' }];
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const lineas = ref([]);
const form = reactive({});
let clave = 0;

const bs = (v) => `Bs ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dmy = (v) => String(v ?? '').slice(0, 10).split('-').reverse().join('/');
const talonario = (l) => leerNumerosTalonario(l.tickets, l.oferta);
const cantidadDe = (l) => {
  if (l.oferta.tipo === 'RIFA') return l.numeros.length;
  return l.oferta.talonario === 'PREIMPRESO' ? talonario(l).numeros.length : Number(l.cantidad) || 0;
};
const total = computed(() => lineas.value.reduce((t, l) => t + Number(l.oferta.precio) * cantidadDe(l), 0));
const zonas = computed(() => (props.campana?.zonas ?? []).map((z) => ({ id: z.id, nombre: z.nombre, descripcion: `Costo estimado ${bs(z.costo)}`, costo: z.costo })));
const zonaElegida = computed(() => zonas.value.find((z) => z.id === form.id_zona));
const entrega = computed(() => entregaComun(lineas.value.map((l) => l.oferta), props.campana?.zonas ?? []));
const hayProductos = computed(() => lineas.value.some((l) => l.oferta.tipo === 'PRODUCTO'));
const disponibles = computed(() => props.vendibles.filter((o) => !lineas.value.some((l) => l.oferta.id === o.id))
  .map((o) => ({ id: o.id, nombre: o.nombre, descripcion: `${TIPOS_VENTA[o.tipo]?.nombre ?? ''} · ${Number(o.precio) ? bs(o.precio) : 'Gratis'}` })));

const linea = (o) => ({ clave: (clave += 1), oferta: o, cantidad: '1', numeros: [], tickets: '' });
const agregar = (id) => {
  const o = props.vendibles.find((x) => x.id === id);
  if (o) lineas.value.push(linea(o));
};
const iniciar = () => {
  lineas.value = props.inicial ? [linea(props.inicial)] : [];
  Object.assign(form, { nombre: '', telefono: '', correo: '', medio: null, id_cuenta: null, modalidad: null, hora: '', id_zona: null, direccion: '', entregado: true });
};
watch(abierto, (v) => { if (v) iniciar(); });
// Si cambian las comidas, la modalidad elegida tiene que seguir siendo posible.
watch(entrega, (e) => { if (form.modalidad && !e?.modalidades.includes(form.modalidad)) form.modalidad = null; });

const vender = () => ejecutar(async () => {
  if (entrega.value && !entrega.value.mismoDia) throw new Error('La comida de un pedido debe ser del mismo día de entrega');
  if (entrega.value && !form.modalidad) throw new Error('Indique cómo se entrega la comida');
  const items = lineas.value.map((l) => {
    if (l.oferta.tipo === 'RIFA') return { id_oferta: l.oferta.id, numeros: l.numeros };
    if (l.oferta.talonario === 'PREIMPRESO') {
      const t = talonario(l);
      if (!t.numeros.length) throw new Error(`${l.oferta.nombre}: ${t.error ?? 'indique los números de los tickets vendidos'}`);
      return { id_oferta: l.oferta.id, numeros: t.numeros };
    }
    return { id_oferta: l.oferta.id, cantidad: l.cantidad };
  });
  const { mensaje, id } = await api.post('/campanas/pedidos', { ...form, items });
  toasts.exito(mensaje);
  abierto.value = false;
  emit('vendido', id);
});
</script>
