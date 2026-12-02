<template>
  <PcSkeleton v-if="!c" class="h-64" />
  <template v-else>
    <PcPageHeader :titulo="c.titulo" :descripcion="`${c.tipo_nombre} · desde el ${dmy(c.desde)}${c.hasta ? ` hasta el ${dmy(c.hasta)}` : ''}`">
      <PcEstadoBadge :texto="c.estado_descripcion" :tono="c.estado_tono" />
      <PcAccionesWorkflow :acciones="c.acciones" @accion="accionCampana" :eliminar="{ clave: 'CAMPANAS', id: c.id, nombre: c.titulo }" @eliminado="$router.push('/campanas')" />
    </PcPageHeader>
    <RouterLink to="/campanas" class="mb-4 inline-flex min-h-11 items-center gap-1 text-sm text-acento"><PcIcono nombre="arrow_back" :tamano="18" />Todas las campañas</RouterLink>

    <div class="mb-5 flex overflow-x-auto rounded-xl border border-borde p-1 sm:w-fit" role="tablist" aria-label="Secciones">
      <button v-for="t in pestanas" :key="t.id" type="button" role="tab" :aria-selected="ver === t.id" class="min-h-9 shrink-0 flex-1 rounded-lg px-4 text-sm font-medium whitespace-nowrap"
              :class="ver === t.id ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" @click="ver = t.id">
        {{ t.nombre }}<span v-if="t.contador" class="ml-1.5 rounded-full bg-info/20 px-1.5 text-xs text-info">{{ t.contador }}</span>
      </button>
    </div>

    <!-- ---------------------------------------------------------------- resumen -->
    <div v-if="ver === 'resumen'" class="space-y-5">
      <div class="grid gap-3 sm:grid-cols-3">
        <div class="rounded-2xl border border-borde bg-superficie p-4">
          <p class="text-sm text-suave">Recaudado</p><p class="text-2xl font-semibold">{{ bs(c.recaudado) }}</p>
          <PcProgreso v-if="c.meta" class="mt-2" :etiqueta="`Meta ${bs(c.meta)}`" :valor="Number(c.recaudado)" :total="Number(c.meta)" />
        </div>
        <div class="rounded-2xl border border-borde bg-superficie p-4"><p class="text-sm text-suave">Gastado</p><p class="text-2xl font-semibold">{{ bs(c.gastado) }}</p></div>
        <div class="rounded-2xl border border-borde bg-superficie p-4"><p class="text-sm text-suave">Saldo</p><p class="text-2xl font-semibold">{{ bs(Number(c.recaudado) - Number(c.gastado)) }}</p></div>
      </div>
      <p v-if="c.descripcion" class="text-sm whitespace-pre-line text-suave">{{ c.descripcion }}</p>
      <p v-if="c.motivo" class="text-sm text-peligro">Motivo: {{ c.motivo }}</p>
      <div class="grid gap-4 md:grid-cols-2">
        <section v-for="s in [{ t: 'Ingresos por categoría', d: c.ingresos }, { t: 'Uso de los fondos', d: c.gastos }]" :key="s.t" class="rounded-2xl border border-borde bg-superficie p-4">
          <h2 class="mb-2 font-semibold">{{ s.t }}</h2>
          <ul v-if="s.d.length" class="divide-y divide-borde text-sm">
            <li v-for="x in s.d" :key="x.categoria" class="flex justify-between gap-3 py-2"><span>{{ x.categoria }}</span><span class="font-medium tabular-nums">{{ bs(x.monto) }}</span></li>
          </ul>
          <p v-else class="text-sm text-suave">Sin movimientos</p>
        </section>
      </div>
      <p class="text-sm text-suave">Las donaciones y los gastos de la campaña se registran en
        <RouterLink to="/contabilidad" class="text-acento">Contabilidad › Movimientos</RouterLink> con el centro de costo «{{ c.titulo }}». Las ventas de tickets entran solas.</p>
      <section v-if="c.movimientos.length" class="rounded-2xl border border-borde bg-superficie p-4">
        <h2 class="mb-2 font-semibold">Movimientos</h2>
        <ul class="divide-y divide-borde text-sm">
          <li v-for="m in c.movimientos" :key="m.id" class="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2">
            <span class="min-w-0 flex-1">{{ dmy(m.fecha) }} · {{ m.categoria }}<span class="block truncate text-xs text-suave">{{ m.numero }} · {{ m.descripcion }}</span></span>
            <span class="font-medium tabular-nums" :class="m.tipo === 'GASTO' ? 'text-peligro' : 'text-exito'">{{ m.tipo === 'GASTO' ? '−' : '+' }}{{ bs(m.monto) }}</span>
          </li>
        </ul>
      </section>
      <dl class="grid gap-2 text-sm sm:grid-cols-2">
        <div><dt class="text-suave">Responsables</dt><dd>{{ [...c.responsables.map((r) => r.nombre), c.grupo ? `Grupo ${c.grupo}` : null].filter(Boolean).join(', ') || 'El párroco y el administrador' }}</dd></div>
        <div><dt class="text-suave">Cuentas para pagar en línea</dt><dd>{{ c.cuentas_pago.map((x) => x.nombre).join(', ') || 'Ninguna' }}</dd></div>
        <div><dt class="text-suave">En la página de la parroquia</dt><dd>{{ c.publica ? 'Sí' : 'No' }}</dd></div>
        <div><dt class="text-suave">Plazo para subir el comprobante</dt><dd>{{ c.horas_reserva }} horas</dd></div>
      </dl>
    </div>

    <!-- ---------------------------------------------------------------- entradas y rifas -->
    <div v-else-if="ver === 'ofertas'">
      <div class="mb-3 flex justify-end"><PcBoton v-if="c.nueva_oferta.length" icono="confirmation_number" @click="abrirOferta(null)">Nueva entrada o rifa</PcBoton></div>
      <PcEmptyState v-if="!c.ofertas.length" icono="confirmation_number" titulo="Todavía no hay entradas ni rifas" />
      <ul v-else class="space-y-3">
        <li v-for="o in c.ofertas" :key="o.id" class="rounded-2xl border border-borde bg-superficie p-4">
          <div class="flex flex-wrap items-start gap-2">
            <h3 class="min-w-0 flex-1 font-semibold">{{ o.tipo === 'RIFA' ? 'Rifa' : 'Entrada' }}: {{ o.nombre }}</h3>
            <PcEstadoBadge :texto="o.estado_descripcion" :tono="o.estado_tono" />
          </div>
          <p class="mt-1 text-sm text-suave">{{ Number(o.precio) ? bs(o.precio) : 'Gratis' }} · {{ o.tipo === 'RIFA' ? 'sorteo' : 'evento' }} el {{ dmy(o.fecha_evento) }} ·
            venta del {{ dmy(o.venta_desde) }} al {{ dmy(o.venta_hasta) }}{{ o.en_linea ? ' · también en línea' : '' }}</p>
          <PcProgreso class="mt-3" :etiqueta="`${o.confirmados} confirmados, ${o.vendidos - o.confirmados} reservados${o.tipo === 'ENTRADA' ? `, ${o.usados} usados` : ''}`" :valor="o.vendidos" :total="o.cupo" />
          <ul v-if="o.premios.length" class="mt-3 space-y-1 text-sm">
            <li v-for="pr in o.premios" :key="pr.id"><PcIcono nombre="emoji_events" :tamano="16" class="text-alerta" /> {{ pr.descripcion }}
              <span v-if="pr.numero_ganador" class="font-semibold"> · ganó el {{ pr.numero_ganador }}</span></li>
          </ul>
          <div class="mt-3 flex flex-wrap justify-end gap-2">
            <PcBoton v-if="puedeVender(o)" icono="point_of_sale" @click="abrirVenta(o)">Vender</PcBoton>
            <PcAccionesWorkflow :acciones="o.acciones.filter((a) => a.transaccion !== 'REGISTRAR_GANADORES' || o.tipo === 'RIFA')" @accion="(a) => accionOferta(o, a)" :eliminar="{ clave: 'OFERTAS_CAMPANA', id: o.id, nombre: o.nombre }" @eliminado="cargar" />
          </div>
        </li>
      </ul>
    </div>

    <!-- ---------------------------------------------------------------- compras -->
    <div v-else-if="ver === 'compras'">
      <div class="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filtrar compras">
        <button v-for="f in FILTROS" :key="f.id" type="button" class="min-h-11 rounded-xl border px-3 text-sm" :class="filtro === f.id ? 'border-acento text-acento' : 'border-borde text-suave'" @click="filtro = f.id">{{ f.nombre }}</button>
      </div>
      <PcEmptyState v-if="!compras.length" icono="receipt_long" titulo="No hay compras" />
      <ul v-else class="space-y-3">
        <li v-for="k in compras" :key="k.id" class="rounded-2xl border border-borde bg-superficie p-4">
          <div class="flex flex-wrap items-start gap-2">
            <h3 class="min-w-0 flex-1 font-semibold">{{ k.nombre }} <span class="font-normal text-suave">· {{ k.oferta }}</span></h3>
            <PcEstadoBadge :texto="k.estado_descripcion" :tono="k.estado_tono" />
          </div>
          <p class="mt-1 text-sm">{{ k.tipo === 'RIFA' ? `Números ${k.numeros.join(', ')}` : `${k.cantidad} entrada(s)` }} · {{ bs(k.monto) }} ·
            {{ k.canal === 'LOCAL' ? 'en la parroquia' : 'en línea' }}{{ k.cuenta ? ` · ${k.cuenta}` : '' }}</p>
          <p class="text-sm text-suave"><a v-if="k.telefono" :href="`tel:${k.telefono}`" class="text-acento">{{ k.telefono }}</a><template v-if="k.telefono && k.correo"> · </template>
            <a v-if="k.correo" :href="`mailto:${k.correo}`" class="break-all text-acento">{{ k.correo }}</a></p>
          <p v-if="k.estado === 'RESERVADA'" class="text-xs text-suave">Esperando el comprobante hasta el {{ fechaHora(k.reserva_hasta) }}</p>
          <p v-if="k.motivo" class="mt-1 text-sm text-peligro">{{ k.motivo }}</p>
          <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs text-suave">{{ fechaHora(k.fecha) }}</span>
            <div class="flex flex-wrap gap-2">
              <PcBoton v-if="k.tiene_comprobante" variante="secundario" icono="visibility" @click="ver_(`/campanas/compras/${k.id}/comprobante`)">Comprobante</PcBoton>
              <PcBoton v-if="k.estado === 'CONFIRMADA'" variante="secundario" icono="print" @click="ver_(`/campanas/compras/${k.id}/tickets`)">Tickets</PcBoton>
              <PcAccionesWorkflow :acciones="k.acciones" @accion="(a) => accionCompra(k, a)" :eliminar="{ clave: 'COMPRAS_CAMPANA', id: k.id, nombre: 'la compra' }" @eliminado="cargar" />
            </div>
          </div>
        </li>
      </ul>
    </div>
  </template>

  <PcCampanaForm v-model="dialogoCampana" :campana="c" :parametros="parametros" @guardado="cargar" />

  <PcDialog v-model="dialogoOferta" :titulo="formOferta.id ? 'Editar' : 'Nueva entrada o rifa'" ancho="amplio" formulario>
    <form id="form-oferta" class="space-y-4" @submit.prevent="guardarOferta">
      <div v-if="!formOferta.id" class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Tipo">
        <button v-for="t in [{ id: 'ENTRADA', n: 'Entrada (precio y cupo)' }, { id: 'RIFA', n: 'Rifa (números)' }]" :key="t.id" type="button" role="radio" :aria-checked="formOferta.tipo === t.id"
                class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium" :class="formOferta.tipo === t.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="formOferta.tipo = t.id">{{ t.n }}</button>
      </div>
      <PcInput v-model="formOferta.nombre" etiqueta="Nombre" :ayuda="formOferta.tipo === 'RIFA' ? 'Por ejemplo, Gran rifa pro templo' : 'Por ejemplo, Cena de la kermesse'" requerido />
      <PcTextarea v-model="formOferta.descripcion" etiqueta="Descripción" :largo="1000" :filas="3" />
      <div class="grid gap-4 sm:grid-cols-3">
        <PcInput v-model="formOferta.precio" etiqueta="Precio (Bs)" modo-entrada="decimal" patron="^[0-9]{1,6}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" ayuda="0 si es gratis" requerido />
        <PcInput v-model="formOferta.cupo" :etiqueta="formOferta.tipo === 'RIFA' ? 'Cantidad de números' : 'Cupo'" modo-entrada="numeric" patron="^[0-9]{1,6}$" mensaje-patron="Un número entero"
                 :ayuda="formOferta.tipo === 'RIFA' ? 'Del 1 al que indique; hasta 10.000' : 'Hasta 100.000'" requerido />
        <PcInput v-model="formOferta.max_por_compra" etiqueta="Máximo por compra" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="De 1 a 100" requerido />
      </div>
      <div class="grid gap-4 sm:grid-cols-3">
        <PcFecha v-model="formOferta.fecha_evento" :etiqueta="formOferta.tipo === 'RIFA' ? 'Fecha del sorteo' : 'Fecha del evento'" requerido />
        <PcFecha v-model="formOferta.venta_desde" etiqueta="Se vende desde" :maximo="formOferta.venta_hasta || formOferta.fecha_evento || null" requerido />
        <PcFecha v-model="formOferta.venta_hasta" etiqueta="Se vende hasta" :minimo="formOferta.venta_desde || null" :maximo="formOferta.fecha_evento || null" ayuda="Como tarde, el día del evento o sorteo" requerido />
      </div>
      <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="formOferta.en_linea" type="checkbox" class="size-5 accent-acento" />
        Vender también en línea desde la página (pago por QR con comprobante)</label>
      <fieldset v-if="formOferta.tipo === 'RIFA'" class="space-y-2">
        <legend class="mb-1 text-sm font-semibold">Premios, en orden</legend>
        <div v-for="(pr, i) in formOferta.premios" :key="i" class="flex items-start gap-2">
          <PcInput v-model="formOferta.premios[i]" class="flex-1" :etiqueta="`Premio ${i + 1}`" requerido />
          <button type="button" class="mt-7 flex size-11 items-center justify-center rounded-xl text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar el premio ${i + 1}`" @click="formOferta.premios.splice(i, 1)"><PcIcono nombre="delete" /></button>
        </div>
        <PcBoton v-if="formOferta.premios.length < 20" variante="secundario" icono="add" @click="formOferta.premios.push('')">Agregar premio</PcBoton>
      </fieldset>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarOferta" />
      <PcBoton variante="secundario" @click="dialogoOferta = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-oferta" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoVenta" titulo="Vender en la parroquia" :descripcion="vendiendo ? `${vendiendo.nombre} · ${Number(vendiendo.precio) ? bs(vendiendo.precio) : 'Gratis'}` : null" ancho="amplio" formulario>
    <form v-if="vendiendo" id="form-venta" class="space-y-4" @submit.prevent="vender">
      <PcInput v-model="venta.nombre" etiqueta="Nombre del comprador" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="venta.telefono" etiqueta="Celular" tipo="tel" ayuda="Opcional" />
        <PcInput v-model="venta.correo" etiqueta="Correo" tipo="email" ayuda="Opcional: le llegan sus tickets" />
      </div>
      <PcNumerosRifa v-if="vendiendo.tipo === 'RIFA'" v-model="venta.numeros" :cupo="vendiendo.cupo" :ocupados="vendiendo.ocupados ?? []" :max="vendiendo.max_por_compra" />
      <PcInput v-else v-model="venta.cantidad" etiqueta="Cantidad" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="Un número entero" :ayuda="`Quedan ${vendiendo.cupo - vendiendo.vendidos}; hasta ${vendiendo.max_por_compra} por compra`" requerido />
      <template v-if="Number(vendiendo.precio)">
        <PcSelect v-model="venta.medio" etiqueta="Pagó con" :opciones="MEDIOS" :buscable="false" requerido />
        <PcSelect v-if="venta.medio && venta.medio !== 'EFECTIVO'" v-model="venta.id_cuenta" etiqueta="Cuenta que recibió el pago" :opciones="parametros.cuentas ?? []" :buscable="false" requerido />
        <p v-if="venta.medio === 'EFECTIVO'" class="text-sm text-suave">El efectivo entra a su caja en Contabilidad.</p>
        <p class="text-sm font-semibold">Total: {{ bs(Number(vendiendo.precio) * (vendiendo.tipo === 'RIFA' ? venta.numeros.length : Number(venta.cantidad) || 0)) }}</p>
      </template>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarVenta" />
      <PcBoton variante="secundario" @click="dialogoVenta = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-venta" :cargando="guardando">Registrar venta</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoMotivo" :titulo="motivoTitulo" formulario>
    <form id="form-motivo" class="space-y-3" @submit.prevent="confirmarMotivo">
      <p class="text-sm text-suave">{{ motivoAyuda }}</p>
      <PcTextarea v-model="motivo" etiqueta="Motivo" :largo="300" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoMotivo = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-motivo" :cargando="guardando">{{ motivoTitulo }}</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoConfirmar" :titulo="confirmacion?.titulo ?? ''">
    <p class="text-sm text-suave">{{ confirmacion?.texto }}</p>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoConfirmar = false">Volver</PcBoton>
      <PcBoton :cargando="guardando" @click="confirmacion.accion()">{{ confirmacion?.boton }}</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoGanadores" titulo="Registrar ganadores" :descripcion="sorteando?.nombre" formulario>
    <form v-if="sorteando" id="form-ganadores" class="space-y-3" @submit.prevent="guardarGanadores">
      <PcInput v-for="pr in sorteando.premios" :key="pr.id" v-model="ganadores[pr.id]" :etiqueta="pr.descripcion" modo-entrada="numeric" patron="^[0-9]{1,6}$" mensaje-patron="Un número" ayuda="Número ganador" />
      <p class="text-sm text-suave">Se avisa por correo a cada ganador y los números se publican en la página, con las iniciales del comprador.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="ganadores = {}" />
      <PcBoton variante="secundario" @click="dialogoGanadores = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-ganadores" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { abrirArchivo, api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const MEDIOS = [{ id: 'EFECTIVO', nombre: 'Efectivo' }, { id: 'QR', nombre: 'QR' }, { id: 'TRANSFERENCIA', nombre: 'Transferencia' }];
const FILTROS = [{ id: 'PENDIENTES', nombre: 'Por confirmar' }, { id: 'CONFIRMADA', nombre: 'Confirmadas' }, { id: 'TODAS', nombre: 'Todas' }];

const route = useRoute();
const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const c = ref(null);
const parametros = ref({});
const ver = ref('resumen');
const filtro = ref('PENDIENTES');
const dialogoCampana = ref(false);
const dialogoOferta = ref(false);
const dialogoVenta = ref(false);
const dialogoMotivo = ref(false);
const dialogoConfirmar = ref(false);
const dialogoGanadores = ref(false);
const formOferta = reactive({});
const venta = reactive({});
const vendiendo = ref(null);
const sorteando = ref(null);
const ganadores = ref({});
const motivo = ref('');
const pendiente = ref(null);
const confirmacion = ref(null);

const bs = (v) => `Bs ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dmy = (v) => String(v ?? '').slice(0, 10).split('-').reverse().join('/');
const fechaHora = (v) => (v ? new Date(v).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' }) : '');
const hoy = computed(() => String(parametros.value.hoy ?? new Date().toLocaleDateString('en-CA')).slice(0, 10));

const pestanas = computed(() => [
  { id: 'resumen', nombre: 'Resumen' },
  { id: 'ofertas', nombre: 'Entradas y rifas' },
  { id: 'compras', nombre: 'Compras', contador: (c.value?.compras ?? []).filter((k) => k.estado === 'ENVIADA').length },
]);
const compras = computed(() => (c.value?.compras ?? []).filter((k) => (filtro.value === 'TODAS' ? true
  : filtro.value === 'PENDIENTES' ? ['ENVIADA', 'RESERVADA'].includes(k.estado) : k.estado === filtro.value)));
const puedeVender = (o) => c.value.venta_local.length && o.estado === 'ACTIVA' && hoy.value >= String(o.venta_desde).slice(0, 10) && hoy.value <= String(o.venta_hasta).slice(0, 10);

const cargar = async () => { c.value = await api.get(`/campanas/${route.params.id}`); };
const ver_ = (ruta) => ejecutar(() => abrirArchivo(ruta));
const enviar = (ruta, datos, cerrar) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post(ruta, datos);
  await cargar();
  toasts.exito(mensaje);
  cerrar?.();
});

// ---------------------------------------------------------------- campaña
const accionCampana = (a) => {
  if (a.transaccion === 'EDITAR_CAMPANA') { dialogoCampana.value = true; return; }
  if (a.transaccion === 'CANCELAR_CAMPANA') { pedirMotivo('Cancelar campaña', 'La campaña deja de mostrarse y no se venden más tickets.', (m) => enviar('/campanas', { id: c.value.id, transaccion: a.transaccion, motivo: m }, cerrarMotivo)); return; }
  confirmacion.value = { titulo: 'Cerrar campaña', boton: 'Cerrar', texto: 'Se cierra la venta de tickets y el centro de costo deja de recibir movimientos. Lo recaudado sigue a la vista.',
    accion: () => enviar('/campanas', { id: c.value.id, transaccion: a.transaccion }, () => { dialogoConfirmar.value = false; }) };
  dialogoConfirmar.value = true;
};

// ---------------------------------------------------------------- entradas y rifas
const vacioOferta = () => ({ id: null, tipo: 'ENTRADA', nombre: '', descripcion: '', precio: '', cupo: '', max_por_compra: '10', fecha_evento: '', venta_desde: hoy.value, venta_hasta: '', en_linea: c.value?.cuentas_pago.length > 0, premios: [''] });
const limpiarOferta = () => Object.assign(formOferta, vacioOferta(), { id: formOferta.id, tipo: formOferta.tipo });
const abrirOferta = (o) => {
  Object.assign(formOferta, vacioOferta(), o ? {
    id: o.id, tipo: o.tipo, nombre: o.nombre, descripcion: o.descripcion ?? '', precio: String(Number(o.precio)), cupo: String(o.cupo), max_por_compra: String(o.max_por_compra),
    fecha_evento: String(o.fecha_evento).slice(0, 10), venta_desde: String(o.venta_desde).slice(0, 10), venta_hasta: String(o.venta_hasta).slice(0, 10), en_linea: o.en_linea,
    premios: o.premios.length ? o.premios.map((p) => p.descripcion) : [''],
  } : {});
  dialogoOferta.value = true;
};
const guardarOferta = () => enviar('/campanas/ofertas', { ...formOferta, id_campana: c.value.id, transaccion: formOferta.id ? 'EDITAR_OFERTA' : 'CREAR_OFERTA',
  premios: formOferta.tipo === 'RIFA' ? formOferta.premios : undefined }, () => { dialogoOferta.value = false; });
const accionOferta = (o, a) => {
  if (a.transaccion === 'EDITAR_OFERTA') abrirOferta(o);
  else if (a.transaccion === 'REGISTRAR_GANADORES') { sorteando.value = o; ganadores.value = Object.fromEntries(o.premios.map((p) => [p.id, p.numero_ganador ? String(p.numero_ganador) : ''])); dialogoGanadores.value = true; }
  else {
    confirmacion.value = { titulo: 'Cerrar la venta', boton: 'Cerrar la venta', texto: 'Ya no se venden más; las reservas sin comprobante se liberan.',
      accion: () => enviar('/campanas/ofertas', { id: o.id, transaccion: a.transaccion }, () => { dialogoConfirmar.value = false; }) };
    dialogoConfirmar.value = true;
  }
};
const guardarGanadores = () => enviar('/campanas/ofertas', { id: sorteando.value.id, transaccion: 'REGISTRAR_GANADORES',
  ganadores: Object.entries(ganadores.value).map(([idPremio, numero]) => ({ id_premio: Number(idPremio), numero })) }, () => { dialogoGanadores.value = false; });

const limpiarVenta = () => Object.assign(venta, { nombre: '', telefono: '', correo: '', numeros: [], cantidad: '1', medio: null, id_cuenta: null });
const abrirVenta = (o) => { vendiendo.value = o; limpiarVenta(); dialogoVenta.value = true; };
const vender = () => enviar('/campanas/compras', { ...venta, id_oferta: vendiendo.value.id, transaccion: 'VENDER_LOCAL' }, () => { dialogoVenta.value = false; });

// ---------------------------------------------------------------- compras
const motivoTitulo = ref('');
const motivoAyuda = ref('');
const pedirMotivo = (titulo, ayuda, accion) => { motivoTitulo.value = titulo; motivoAyuda.value = ayuda; motivo.value = ''; pendiente.value = accion; dialogoMotivo.value = true; };
const cerrarMotivo = () => { dialogoMotivo.value = false; };
const confirmarMotivo = () => pendiente.value(motivo.value);
const accionCompra = (k, a) => {
  if (a.transaccion === 'CONFIRMAR_COMPRA') {
    confirmacion.value = { titulo: 'Confirmar pago', boton: 'Confirmar', texto: `Revise que el pago de ${bs(k.monto)} llegó a ${k.cuenta ?? 'la cuenta'}. Al confirmar, el ingreso entra a Contabilidad y ${k.nombre} recibe sus tickets.`,
      accion: () => enviar('/campanas/compras', { id: k.id, transaccion: a.transaccion }, () => { dialogoConfirmar.value = false; }) };
    dialogoConfirmar.value = true;
  } else if (a.transaccion === 'RECHAZAR_COMPRA') {
    pedirMotivo('Rechazar', 'Los tickets quedan libres y el comprador recibe el motivo por correo.', (m) => enviar('/campanas/compras', { id: k.id, transaccion: a.transaccion, motivo: m }, cerrarMotivo));
  } else {
    pedirMotivo('Anular', 'Los tickets dejan de valer y el ingreso se revierte en Contabilidad. La devolución del dinero se hace aparte.', (m) => enviar('/campanas/compras', { id: k.id, transaccion: a.transaccion, motivo: m }, cerrarMotivo));
  }
};

onMounted(() => ejecutar(async () => {
  const [p] = await Promise.all([api.get('/campanas/parametros'), cargar()]);
  parametros.value = p;
}));
</script>
