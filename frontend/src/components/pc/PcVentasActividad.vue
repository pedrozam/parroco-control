<template>
  <div class="mt-3 rounded-xl border border-borde">
    <button type="button" class="flex min-h-11 w-full items-center gap-2 px-3 text-left font-medium" :aria-expanded="abierto" @click="alternar">
      <PcIcono nombre="confirmation_number" :tamano="18" class="text-acento" /><span class="flex-1">Venta en línea de entradas y rifas</span>
      <PcIcono :nombre="abierto ? 'expand_less' : 'expand_more'" />
    </button>
    <div v-if="abierto" class="space-y-3 border-t border-borde p-3">
      <PcSkeleton v-if="!d" class="h-24" />
      <template v-else>
        <p v-if="!d.publica" class="rounded-xl bg-alerta/10 p-2 text-xs">El viaje no está publicado: quien quiera comprar en línea no verá la venta hasta que lo publique.</p>
        <PcBoton v-if="d.puede_crear" variante="secundario" icono="add" @click="abrirOferta(null)">Nueva entrada o rifa</PcBoton>
        <p v-if="!d.ofertas.length" class="text-suave">Todavía no hay nada a la venta.</p>
        <article v-for="o in d.ofertas" :key="o.id" class="rounded-xl border border-borde p-3">
          <div class="flex flex-wrap items-start gap-2">
            <div class="min-w-0 flex-1">
              <p class="font-semibold">{{ o.nombre }}</p>
              <p class="text-xs text-suave">{{ o.tipo === 'RIFA' ? `Rifa, sorteo ${o.modo_sorteo === 'AZAR' ? 'al azar en el sistema' : 'a mano'}` : 'Entrada' }} · {{ dinero(o.precio) }} · {{ dmy(o.fecha_evento) }} · se vende del {{ dmy(o.venta_desde) }} al {{ dmy(o.venta_hasta) }}</p>
              <p class="text-xs text-suave">{{ o.ocupados.length }} de {{ o.cupo }} {{ o.tipo === 'RIFA' ? 'números ocupados' : 'entradas ocupadas' }}</p>
            </div>
            <PcEstadoBadge :texto="o.estado_descripcion" :tono="o.estado_tono" />
          </div>
          <ul v-if="o.premios.length" class="mt-2 space-y-0.5 text-xs">
            <li v-for="p in o.premios" :key="p.id">{{ p.descripcion }}<template v-if="p.numero_ganador">: <b>número {{ p.numero_ganador }}</b>{{ p.ganador ? ` · ${p.ganador}` : '' }}</template></li>
          </ul>
          <div class="mt-2 flex flex-wrap justify-end gap-2">
            <PcBoton v-if="o.estado === 'ACTIVA' && d.puede_crear" variante="secundario" icono="point_of_sale" @click="abrirVenta(o)">Registrar una venta</PcBoton>
            <PcAccionesWorkflow :acciones="o.acciones" @accion="(a) => accionOferta(o, a)" :eliminar="{ clave: 'OFERTAS_ACTIVIDAD', id: o.id, nombre: o.nombre }" @eliminado="cargar" />
          </div>
          <ul v-if="o.compras.length" class="mt-2 divide-y divide-borde rounded-lg border border-borde">
            <li v-for="k in o.compras" :key="k.id" class="flex flex-wrap items-center gap-2 p-2">
              <span class="min-w-0 flex-1">{{ k.nombre }} · {{ o.tipo === 'RIFA' ? `números ${k.numeros.join(', ')}` : `${k.cantidad} entrada(s)` }} · {{ dinero(k.monto) }}
                <span class="block text-xs text-suave">{{ k.correo || k.telefono || '' }}{{ k.cuenta ? ` · ${k.cuenta}` : '' }}{{ k.motivo ? ` · ${k.motivo}` : '' }}</span></span>
              <PcEstadoBadge :texto="k.estado_descripcion" :tono="k.estado_tono" />
              <button v-if="k.tiene_comprobante" type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover" aria-label="Ver el comprobante" @click="ver(`/peregrinaciones/ventas/${k.id}/comprobante`)"><PcIcono nombre="receipt" :tamano="18" /></button>
              <button v-if="k.estado === 'CONFIRMADA'" type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover" aria-label="Ver los tickets" @click="ver(`/peregrinaciones/ventas/${k.id}/tickets`)"><PcIcono nombre="confirmation_number" :tamano="18" /></button>
              <PcAccionesWorkflow :acciones="k.acciones" @accion="(a) => accionCompra(k, a)" />
            </li>
          </ul>
        </article>
      </template>
    </div>

    <PcDialog v-model="dialogoOferta" :titulo="oferta.id ? 'Editar' : 'Nueva entrada o rifa'" ancho="amplio" formulario>
      <form id="form-oferta-viaje" class="space-y-4" @submit.prevent="guardarOferta">
        <PcSelect v-if="!oferta.id" v-model="oferta.tipo" etiqueta="Qué se vende" :opciones="TIPOS" :buscable="false" :limpiable="false" requerido />
        <PcInput v-model="oferta.nombre" etiqueta="Nombre" ayuda="Por ejemplo, Rifa de una canasta" requerido />
        <PcTextarea v-model="oferta.descripcion" etiqueta="Detalle (opcional)" :largo="1000" />
        <div class="grid gap-4 sm:grid-cols-3">
          <PcInput v-model="oferta.precio" :etiqueta="`Precio (${d?.moneda})`" modo-entrada="decimal" patron="^[0-9]{1,6}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido; 0 si es gratis" requerido />
          <PcInput v-model="oferta.cupo" :etiqueta="oferta.tipo === 'RIFA' ? 'Cuántos números' : 'Cupo'" modo-entrada="numeric" patron="^[0-9]{1,6}$" mensaje-patron="Un número entero" requerido />
          <PcInput v-model="oferta.max_por_compra" etiqueta="Máximo por compra" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="De 1 a 100" requerido />
        </div>
        <div class="grid gap-4 sm:grid-cols-3">
          <PcFecha v-model="oferta.fecha_evento" :etiqueta="oferta.tipo === 'RIFA' ? 'Fecha del sorteo' : 'Fecha del evento'" :minimo="d10(d?.fecha_minima)" :maximo="d10(d?.fecha_maxima)" requerido />
          <PcFecha v-model="oferta.venta_desde" etiqueta="Se vende desde" :minimo="d10(d?.fecha_minima)" :maximo="oferta.venta_hasta || oferta.fecha_evento || d10(d?.fecha_maxima)" requerido />
          <PcFecha v-model="oferta.venta_hasta" etiqueta="Se vende hasta" :minimo="oferta.venta_desde || d10(d?.fecha_minima)" :maximo="oferta.fecha_evento || d10(d?.fecha_maxima)" ayuda="Como tarde, el día del evento o sorteo" requerido />
        </div>
        <PcInput v-model="oferta.horas_reserva" etiqueta="Horas para pagar la reserva" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="De 1 a 168" ayuda="Si no suben el comprobante en ese tiempo, los tickets se liberan" requerido />
        <fieldset v-if="oferta.tipo === 'RIFA'" class="space-y-3 rounded-2xl border border-borde p-4">
          <legend class="px-1 text-sm font-semibold">Sorteo</legend>
          <PcSelect v-model="oferta.modo_sorteo" etiqueta="Cómo se sortea" :opciones="MODOS" :buscable="false" :limpiable="false" requerido />
          <div v-for="(_, i) in oferta.premios" :key="i" class="flex gap-2">
            <PcInput v-model="oferta.premios[i]" class="flex-1" :etiqueta="`Premio ${i + 1}`" requerido />
            <button v-if="oferta.premios.length > 1" type="button" class="flex size-11 items-center justify-center self-end rounded-lg text-peligro hover:bg-hover" :aria-label="`Quitar el premio ${i + 1}`" @click="oferta.premios.splice(i, 1)"><PcIcono nombre="delete" /></button>
          </div>
          <PcBoton variante="secundario" icono="add" @click="oferta.premios.push('')">Agregar premio</PcBoton>
        </fieldset>
      </form>
      <template #pie>
        <PcBotonLimpiar class="sm:mr-auto" @click="limpiarOferta" />
        <PcBoton variante="secundario" @click="dialogoOferta = false">Cancelar</PcBoton>
        <PcBoton tipo="submit" form="form-oferta-viaje" :cargando="guardando">Guardar</PcBoton>
      </template>
    </PcDialog>

    <PcDialog v-model="dialogoVenta" titulo="Registrar una venta" :descripcion="venta.oferta?.nombre" ancho="amplio" formulario>
      <form id="form-venta-viaje" class="space-y-4" @submit.prevent="guardarVenta">
        <PcNumerosRifa v-if="venta.oferta?.tipo === 'RIFA'" v-model="venta.numeros" :cupo="venta.oferta.cupo" :ocupados="venta.oferta.ocupados" :max="venta.oferta.max_por_compra" />
        <PcInput v-else v-model="venta.cantidad" etiqueta="Cantidad" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="Un número entero" requerido />
        <PcInput v-model="venta.nombre" etiqueta="Nombre del comprador" requerido />
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="venta.telefono" etiqueta="Celular (opcional)" tipo="tel" />
          <PcInput v-model="venta.correo" etiqueta="Correo (opcional)" tipo="email" ayuda="Ahí le llegan sus tickets" />
        </div>
        <PcSelect v-if="Number(venta.oferta?.precio)" v-model="venta.id_cuenta" etiqueta="Cuenta que recibió el pago" :opciones="d?.cuentas_venta ?? []" :buscable="false" requerido />
      </form>
      <template #pie>
        <PcBotonLimpiar class="sm:mr-auto" @click="limpiarVenta" />
        <PcBoton variante="secundario" @click="dialogoVenta = false">Cancelar</PcBoton>
        <PcBoton tipo="submit" form="form-venta-viaje" :cargando="guardando">Registrar</PcBoton>
      </template>
    </PcDialog>

    <PcDialog v-model="dialogoGanadores" titulo="Registrar ganadores" :descripcion="enOferta?.nombre" formulario>
      <form id="form-ganadores-viaje" class="space-y-3" @submit.prevent="guardarGanadores">
        <p class="text-sm text-suave">Escriba el número que ganó cada premio. Sólo pueden ganar números vendidos y confirmados.</p>
        <PcInput v-for="p in enOferta?.premios ?? []" :key="p.id" v-model="ganadores[p.id]" :etiqueta="p.descripcion" modo-entrada="numeric" patron="^[0-9]{1,6}$" mensaje-patron="Un número" />
      </form>
      <template #pie>
        <PcBotonLimpiar class="sm:mr-auto" @click="Object.keys(ganadores).forEach((k) => (ganadores[k] = ''))" />
        <PcBoton variante="secundario" @click="dialogoGanadores = false">Cancelar</PcBoton>
        <PcBoton tipo="submit" form="form-ganadores-viaje" :cargando="guardando">Guardar</PcBoton>
      </template>
    </PcDialog>

    <PcDialog v-model="dialogoConfirma" :titulo="confirma.titulo">
      <p class="text-sm">{{ confirma.texto }}</p>
      <template #pie>
        <PcBoton variante="secundario" @click="dialogoConfirma = false">Volver</PcBoton>
        <PcBoton :cargando="guardando" @click="confirma.accion()">{{ confirma.titulo }}</PcBoton>
      </template>
    </PcDialog>

    <PcDialog v-model="dialogoMotivo" :titulo="motivo.titulo" formulario>
      <form id="form-motivo-venta" @submit.prevent="motivo.accion(motivo.valor)"><PcTextarea v-model="motivo.valor" etiqueta="Motivo" :largo="300" requerido /></form>
      <template #pie>
        <PcBotonLimpiar class="sm:mr-auto" @click="motivo.valor = ''" />
        <PcBoton variante="secundario" @click="dialogoMotivo = false">Volver</PcBoton>
        <PcBoton tipo="submit" form="form-motivo-venta" :cargando="guardando">{{ motivo.titulo }}</PcBoton>
      </template>
    </PcDialog>
  </div>
</template>

<script setup>
// Venta de entradas y rifas de una actividad del viaje; lo confirmado entra como ingreso de la actividad.
import { reactive, ref } from 'vue';
import { abrirArchivo, api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const props = defineProps({ idActividad: { type: Number, required: true } });
const emit = defineEmits(['cambio']);

const TIPOS = [{ id: 'ENTRADA', nombre: 'Entradas' }, { id: 'RIFA', nombre: 'Rifa numerada' }];
const MODOS = [{ id: 'AZAR', nombre: 'Al azar en el sistema', descripcion: 'Se sortea entre los números vendidos, una sola vez' },
  { id: 'MANUAL', nombre: 'A mano', descripcion: 'Se sortea en persona y se registran los números ganadores' }];

const toasts = useToasts();
const { cargando: guardando, ejecutar } = useCarga();
const abierto = ref(false);
const d = ref(null);
const dialogoOferta = ref(false);
const dialogoVenta = ref(false);
const dialogoGanadores = ref(false);
const dialogoConfirma = ref(false);
const dialogoMotivo = ref(false);
const enOferta = ref(null);
const oferta = reactive({});
const venta = reactive({ oferta: null });
const ganadores = reactive({});
const confirma = reactive({ titulo: '', texto: '', accion: () => {} });
const motivo = reactive({ titulo: '', valor: '', accion: () => {} });

const dmy = (v) => String(v ?? '').slice(0, 10).split('-').reverse().join('/');
const d10 = (v) => (v ? String(v).slice(0, 10) : null);
const dinero = (v) => `${d.value?.moneda ?? ''} ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const cargar = async () => { d.value = await api.get(`/peregrinaciones/actividades/${props.idActividad}/ventas`); };
const alternar = () => {
  abierto.value = !abierto.value;
  if (abierto.value && !d.value) cargar().catch((e) => toasts.error(e.message));
};
const enviar = (ruta, datos, cerrar) => ejecutar(async () => {
  const { mensaje } = await api.post(ruta, datos);
  toasts.exito(mensaje);
  await cargar();
  emit('cambio');
  cerrar?.();
});
const ver = (ruta) => abrirArchivo(ruta).catch((e) => toasts.error(e.message));

const vacia = () => ({ id: null, tipo: 'ENTRADA', nombre: '', descripcion: '', precio: '', cupo: '', max_por_compra: '10', fecha_evento: '', venta_desde: d10(d.value?.hoy) ?? '', venta_hasta: '', horas_reserva: '24', modo_sorteo: 'AZAR', premios: [''] });
const limpiarOferta = () => Object.assign(oferta, vacia(), { id: oferta.id, tipo: oferta.tipo });
const abrirOferta = (o) => {
  Object.assign(oferta, vacia(), o ? { id: o.id, tipo: o.tipo, nombre: o.nombre, descripcion: o.descripcion ?? '', precio: String(Number(o.precio)), cupo: String(o.cupo), max_por_compra: String(o.max_por_compra),
    fecha_evento: d10(o.fecha_evento), venta_desde: d10(o.venta_desde), venta_hasta: d10(o.venta_hasta), horas_reserva: String(o.horas_reserva), modo_sorteo: o.modo_sorteo ?? 'AZAR',
    premios: o.premios.length ? o.premios.map((p) => p.descripcion) : [''] } : {});
  dialogoOferta.value = true;
};
const guardarOferta = () => enviar('/peregrinaciones/ofertas', { ...oferta, id_actividad: props.idActividad, transaccion: oferta.id ? 'EDITAR_OFERTA_VIAJE' : 'CREAR_OFERTA_VIAJE' }, () => (dialogoOferta.value = false));

const accionOferta = (o, a) => {
  enOferta.value = o;
  if (a.transaccion === 'EDITAR_OFERTA_VIAJE') abrirOferta(o);
  else if (a.transaccion === 'GANADORES_OFERTA_VIAJE') {
    Object.keys(ganadores).forEach((k) => delete ganadores[k]);
    o.premios.forEach((p) => { ganadores[p.id] = p.numero_ganador ? String(p.numero_ganador) : ''; });
    dialogoGanadores.value = true;
  } else {
    const azar = a.transaccion === 'SORTEAR_OFERTA_VIAJE';
    Object.assign(confirma, { titulo: azar ? 'Sortear ahora' : 'Cerrar la venta',
      texto: azar ? `El sistema elegirá al azar los ganadores de "${o.nombre}" entre los números vendidos y les avisará por correo. Se hace una sola vez y no se puede repetir.`
        : `Ya no se venderá "${o.nombre}" y las reservas sin comprobante se liberan.`,
      accion: () => enviar('/peregrinaciones/ofertas', { id: o.id, transaccion: a.transaccion }, () => (dialogoConfirma.value = false)) });
    dialogoConfirma.value = true;
  }
};
const guardarGanadores = () => enviar('/peregrinaciones/ofertas', { id: enOferta.value.id, transaccion: 'GANADORES_OFERTA_VIAJE',
  ganadores: Object.entries(ganadores).map(([id_premio, numero]) => ({ id_premio, numero })) }, () => (dialogoGanadores.value = false));

const limpiarVenta = () => Object.assign(venta, { numeros: [], cantidad: '1', nombre: '', telefono: '', correo: '', id_cuenta: null });
const abrirVenta = (o) => { venta.oferta = o; limpiarVenta(); dialogoVenta.value = true; };
const guardarVenta = () => {
  if (venta.oferta.tipo === 'RIFA' && !venta.numeros.length) { toasts.error('Elija los números'); return; }
  const { oferta: o, ...datos } = venta;
  enviar('/peregrinaciones/ventas', { ...datos, id_oferta: o.id, transaccion: 'VENDER_LOCAL_VIAJE' }, () => (dialogoVenta.value = false));
};

const accionCompra = (k, a) => {
  if (a.transaccion === 'CONFIRMAR_COMPRA_VIAJE') {
    Object.assign(confirma, { titulo: 'Confirmar el pago', texto: `Entra como ingreso de la actividad y ${k.nombre} recibe sus tickets por correo.`,
      accion: () => enviar('/peregrinaciones/ventas', { id: k.id, transaccion: a.transaccion }, () => (dialogoConfirma.value = false)) });
    dialogoConfirma.value = true;
  } else {
    Object.assign(motivo, { titulo: a.transaccion === 'RECHAZAR_COMPRA_VIAJE' ? 'Rechazar el pago' : 'Anular la compra', valor: '',
      accion: (m) => enviar('/peregrinaciones/ventas', { id: k.id, transaccion: a.transaccion, motivo: m }, () => (dialogoMotivo.value = false)) });
    dialogoMotivo.value = true;
  }
};
</script>
