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

    <!-- ---------------------------------------------------------------- lo que se vende -->
    <div v-else-if="ver === 'ofertas'">
      <div class="mb-3 flex flex-wrap justify-end gap-2">
        <PcBoton v-if="vendibles.length" variante="secundario" icono="shopping_cart" @click="abrirVenta(null)">Vender</PcBoton>
        <PcBoton v-if="c.nueva_oferta.length" icono="add_business" @click="abrirOferta(null)">Agregar a la venta</PcBoton>
      </div>
      <PcEmptyState v-if="!c.ofertas.length" icono="confirmation_number" titulo="Todavía no hay nada a la venta" />
      <ul v-else class="space-y-3">
        <li v-for="o in c.ofertas" :key="o.id" class="rounded-2xl border border-borde bg-superficie p-4">
          <div class="flex flex-wrap items-start gap-2">
            <PcIcono :nombre="TIPOS_VENTA[o.tipo]?.icono ?? 'sell'" :tamano="20" class="mt-0.5 text-acento" />
            <h3 class="min-w-0 flex-1 font-semibold">{{ TIPOS_VENTA[o.tipo]?.nombre }}{{ o.categoria ? ` · ${o.categoria}` : '' }}: {{ o.nombre }}</h3>
            <PcEstadoBadge :texto="o.estado_descripcion" :tono="o.estado_tono" />
          </div>
          <p class="mt-1 text-sm text-suave">{{ Number(o.precio) ? bs(o.precio) : 'Gratis' }} · {{ FECHA_DE[o.tipo] }} {{ dmy(o.fecha_evento) }}<template v-if="o.tipo === 'COMIDA'"> de {{ o.entrega_desde }} a {{ o.entrega_hasta }}</template> ·
            venta del {{ dmy(o.venta_desde) }} al {{ dmy(o.venta_hasta) }}{{ o.en_linea ? ' · también en línea' : '' }}
            · {{ o.talonario === 'PREIMPRESO' ? `talonario preimpreso del ${o.numero_desde} al ${o.numero_desde + o.cupo - 1}` : 'talonario automático' }}</p>
          <p v-if="o.tipo === 'COMIDA'" class="text-sm text-suave">{{ ['Se sirve en el lugar', o.para_llevar ? 'para llevar' : null, o.delivery ? 'con delivery' : null].filter(Boolean).join(', ') }}</p>
          <p v-if="o.lugar_recojo" class="text-sm text-suave">Se recoge {{ o.lugar_recojo }}</p>
          <PcProgreso class="mt-3" :etiqueta="progreso(o)" :valor="o.vendidos" :total="o.cupo" />
          <ul v-if="o.premios.length" class="mt-3 space-y-1 text-sm">
            <li v-for="pr in o.premios" :key="pr.id"><PcIcono nombre="emoji_events" :tamano="16" class="text-alerta" /> {{ pr.descripcion }}
              <span v-if="pr.numero_ganador" class="font-semibold"> · ganó el {{ pr.numero_ganador }}</span></li>
          </ul>
          <div class="mt-3 flex flex-wrap justify-end gap-2">
            <PcBoton v-if="c.compras.some((k) => k.id_oferta === o.id)" variante="secundario" icono="receipt_long" @click="abrirVentas(o)">Ventas</PcBoton>
            <PcBoton v-if="puedeVender(o)" icono="point_of_sale" @click="abrirVenta(o)">Vender</PcBoton>
            <PcAccionesWorkflow :acciones="o.acciones.filter((a) => a.transaccion !== 'REGISTRAR_GANADORES' || o.tipo === 'RIFA')" @accion="(a) => accionOferta(o, a)" :eliminar="{ clave: 'OFERTAS_CAMPANA', id: o.id, nombre: o.nombre }" @eliminado="cargar" />
          </div>
        </li>
      </ul>
    </div>

    <!-- ---------------------------------------------------------------- pedidos -->
    <div v-else-if="ver === 'compras'">
      <div class="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filtrar pedidos">
        <button v-for="f in FILTROS" :key="f.id" type="button" class="min-h-11 rounded-xl border px-3 text-sm" :class="filtro === f.id ? 'border-acento text-acento' : 'border-borde text-suave'" @click="filtro = f.id">{{ f.nombre }}</button>
      </div>
      <PcEmptyState v-if="!pedidosFiltrados.length" icono="receipt_long" titulo="No hay pedidos" />
      <ul v-else class="space-y-3">
        <li v-for="p in pedidosFiltrados" :key="p.id" class="rounded-2xl border border-borde bg-superficie p-4">
          <PcPedidoResumen :pedido="p" :mostrar-vendedor="true" />
          <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs text-suave">{{ fechaHora(p.fecha) }}</span>
            <div class="flex flex-wrap gap-2">
              <PcBoton v-if="p.tiene_comprobante" variante="secundario" icono="visibility" @click="ver_(`/campanas/compras/${p.lineas[0].id}/comprobante`)">Comprobante</PcBoton>
              <PcBoton v-if="['CONFIRMADA', 'ANULADA'].includes(p.estado)" variante="secundario" icono="receipt" @click="recibo = `/campanas/pedidos/${p.id}/recibo`">Recibo</PcBoton>
              <PcBoton v-if="p.estado === 'CONFIRMADA'" variante="secundario" icono="print" @click="ver_(`/campanas/pedidos/${p.id}/tickets`)">Tickets</PcBoton>
              <PcAccionesWorkflow :acciones="p.acciones" @accion="(a) => accionPedido(p, a)"
                                  :eliminar="p.lineas.length === 1 ? { clave: 'COMPRAS_CAMPANA', id: p.lineas[0].id, nombre: 'la compra' } : null" @eliminado="cargar" />
            </div>
          </div>
        </li>
      </ul>
    </div>
  </template>

  <PcCampanaForm v-model="dialogoCampana" :campana="c" :parametros="parametros" @guardado="cargar" />

  <PcDialog v-model="dialogoOferta" :titulo="formOferta.id ? 'Editar' : 'Agregar a la venta'" ancho="amplio" formulario>
    <form id="form-oferta" class="space-y-4" @submit.prevent="guardarOferta">
      <div v-if="!formOferta.id" class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Tipo">
        <button v-for="(t, idt) in TIPOS_VENTA" :key="idt" type="button" role="radio" :aria-checked="formOferta.tipo === idt"
                class="flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium" :class="formOferta.tipo === idt ? 'bg-acento/15 text-acento' : 'text-suave'"
                @click="formOferta.tipo = idt; formOferta.id_categoria = null"><PcIcono :nombre="t.icono" :tamano="18" />{{ t.nombre }}</button>
      </div>
      <div class="space-y-1">
        <div class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Talonario">
          <button v-for="t in TALONARIOS" :key="t.id" type="button" role="radio" :aria-checked="formOferta.talonario === t.id"
                  class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium" :class="formOferta.talonario === t.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="formOferta.talonario = t.id">{{ t.n }}</button>
        </div>
        <p class="text-xs text-suave">{{ TALONARIOS.find((t) => t.id === formOferta.talonario)?.ayuda }}</p>
      </div>
      <PcInput v-model="formOferta.nombre" etiqueta="Nombre" :ayuda="EJEMPLO[formOferta.tipo]" requerido />
      <PcSelect v-if="esMercaderia" v-model="formOferta.id_categoria" etiqueta="Categoría" :opciones="categoriasDe(formOferta.tipo)" :buscable="false" requerido
                ayuda="La parroquia puede agregar categorías propias en Configuración › Clasificadores" />
      <PcTextarea v-model="formOferta.descripcion" etiqueta="Descripción" :largo="1000" :filas="3" />
      <div class="grid gap-4 sm:grid-cols-3">
        <PcInput v-model="formOferta.precio" etiqueta="Precio (Bs)" modo-entrada="decimal" patron="^[0-9]{1,6}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" ayuda="0 si es gratis" requerido />
        <PcInput v-if="formOferta.talonario !== 'PREIMPRESO'" v-model="formOferta.cupo" :etiqueta="ETIQUETA_CUPO[formOferta.tipo]" modo-entrada="numeric" patron="^[0-9]{1,6}$" mensaje-patron="Un número entero"
                 :ayuda="formOferta.tipo === 'RIFA' ? 'Del 1 al que indique; hasta 10.000' : 'Hasta 100.000'" requerido />
        <div v-else class="grid grid-cols-2 gap-2">
          <PcInput v-model="formOferta.numero_desde" etiqueta="Del número" modo-entrada="numeric" patron="^[0-9]{1,6}$" mensaje-patron="Un número entero" requerido />
          <PcInput v-model="formOferta.numero_hasta" etiqueta="Al número" modo-entrada="numeric" patron="^[0-9]{1,6}$" mensaje-patron="Un número entero"
                   :ayuda="cantidadTalonario ? `${cantidadTalonario} ${formOferta.tipo === 'RIFA' ? 'números' : 'tickets'}` : 'Último número del talonario'" requerido />
        </div>
        <PcInput v-model="formOferta.max_por_compra" etiqueta="Máximo por compra" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="De 1 a 100" requerido />
      </div>
      <div class="grid gap-4 sm:grid-cols-3">
        <PcFecha v-model="formOferta.fecha_evento" :etiqueta="ETIQUETA_FECHA[formOferta.tipo]" requerido />
        <PcFecha v-model="formOferta.venta_desde" etiqueta="Se vende desde" :maximo="formOferta.venta_hasta || formOferta.fecha_evento || null" requerido />
        <PcFecha v-model="formOferta.venta_hasta" etiqueta="Se vende hasta" :minimo="formOferta.venta_desde || null" :maximo="formOferta.fecha_evento || null" ayuda="Como tarde, el día del evento o sorteo" requerido />
      </div>
      <fieldset v-if="formOferta.tipo === 'COMIDA'" class="space-y-3 rounded-2xl border border-borde p-4">
        <legend class="px-1 text-sm font-semibold">Entrega de la comida</legend>
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="text-sm font-medium">Se entrega desde <span class="text-peligro">*</span>
            <input v-model="formOferta.entrega_desde" type="time" required class="mt-1 block min-h-11 w-full rounded-xl border border-borde bg-elevada px-3" /></label>
          <label class="text-sm font-medium">Hasta <span class="text-peligro">*</span>
            <input v-model="formOferta.entrega_hasta" type="time" required :min="formOferta.entrega_desde || null" class="mt-1 block min-h-11 w-full rounded-xl border border-borde bg-elevada px-3" /></label>
        </div>
        <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="formOferta.para_llevar" type="checkbox" class="size-5 accent-acento" />Se puede pedir para llevar (se anota la hora en que la recogen)</label>
        <label class="flex min-h-11 items-center gap-3 text-sm" :class="c.zonas?.length ? '' : 'opacity-60'">
          <input v-model="formOferta.delivery" type="checkbox" class="size-5 accent-acento" :disabled="!c.zonas?.length" />
          Con delivery<span v-if="!c.zonas?.length" class="text-xs text-suave"> · configure antes las zonas en Editar campaña</span></label>
        <p v-if="formOferta.delivery" class="text-xs text-suave">Al comprador se le muestra el costo estimado de su zona; se paga al recibir y no entra en el pago del pedido.</p>
      </fieldset>
      <PcInput v-if="formOferta.talonario === 'PREIMPRESO' || formOferta.tipo === 'PRODUCTO'" v-model="formOferta.lugar_recojo"
               :etiqueta="formOferta.tipo === 'PRODUCTO' ? 'Dónde se recoge lo comprado' : 'De dónde recogen los tickets'" requerido
               ayuda="Por ejemplo: en la secretaría parroquial o en las misas comunitarias. En línea se le dice al comprador «Pase a recoger …»" />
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

  <PcVentaPedido v-model="dialogoVenta" :campana="c" :inicial="vendiendo" :vendibles="vendibles" :cuentas="parametros.cuentas ?? []" @vendido="vendido" />

  <PcDialog v-model="dialogoVentas" :titulo="viendoVentas ? `Ventas · ${viendoVentas.nombre}` : 'Ventas'" ancho="amplio">
    <div v-if="viendoVentas" class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm">{{ ventasVistas.filter((p) => p.estado === 'CONFIRMADA').length }} pedido(s) confirmado(s) · <b>{{ bs(ventasVistas.filter((p) => p.estado === 'CONFIRMADA').reduce((t, p) => t + p.lineas.filter((l) => l.id_oferta === viendoVentas.id).reduce((x, l) => x + Number(l.monto), 0), 0)) }}</b> de {{ viendoVentas.nombre }}</p>
        <div v-if="c.puede_gestionar" class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Qué ventas ver">
          <button v-for="t in [{ id: false, n: 'Mis ventas' }, { id: true, n: 'Todas' }]" :key="String(t.id)" type="button" role="radio" :aria-checked="todasVentas === t.id"
                  class="min-h-9 rounded-lg px-3 text-sm font-medium" :class="todasVentas === t.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="todasVentas = t.id">{{ t.n }}</button>
        </div>
      </div>
      <PcEmptyState v-if="!ventasVistas.length" icono="receipt_long" :titulo="todasVentas ? 'Todavía no hay ventas' : 'Todavía no registró ventas'" />
      <ul v-else class="divide-y divide-borde rounded-2xl border border-borde">
        <li v-for="p in ventasVistas" :key="p.id" class="space-y-2 px-4 py-3 text-sm">
          <PcPedidoResumen :pedido="p" :mostrar-vendedor="todasVentas" compacto />
          <div class="flex flex-wrap justify-end gap-2">
            <PcBoton v-if="['CONFIRMADA', 'ANULADA'].includes(p.estado)" variante="secundario" icono="receipt" @click="recibo = `/campanas/pedidos/${p.id}/recibo`">Recibo</PcBoton>
            <PcBoton v-if="p.estado === 'CONFIRMADA'" variante="secundario" icono="print" @click="ver_(`/campanas/pedidos/${p.id}/tickets`)">Tickets</PcBoton>
          </div>
        </li>
      </ul>
    </div>
    <template #pie>
      <PcBoton v-if="viendoVentas && puedeVender(viendoVentas)" variante="secundario" icono="point_of_sale" @click="dialogoVentas = false; abrirVenta(viendoVentas)">Vender</PcBoton>
      <PcBoton @click="dialogoVentas = false">Cerrar</PcBoton>
    </template>
  </PcDialog>

  <PcImprimirRecibo v-model="recibo" />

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
import { TIPOS_VENTA } from '@/utils/talonario';
import { useToasts } from '@/stores/toasts';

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
  { id: 'ofertas', nombre: 'Lo que se vende' },
  { id: 'compras', nombre: 'Pedidos', contador: pedidos.value.filter((p) => p.estado === 'ENVIADA').length },
]);
// Las compras de un mismo pedido (el carrito) van juntas: un comprador, un pago, un estado.
const pedidos = computed(() => {
  const mapa = new Map();
  for (const k of c.value?.compras ?? []) {
    const clave = k.id_pedido ?? `c${k.id}`;
    if (!mapa.has(clave)) mapa.set(clave, { id: k.id_pedido, nombre: k.nombre, telefono: k.telefono, correo: k.correo, canal: k.canal, cuenta: k.cuenta, medio: k.medio, vendedor: k.vendedor,
      mia: k.mia, fecha: k.fecha, estado: k.estado, estado_descripcion: k.estado_descripcion, estado_tono: k.estado_tono, reserva_hasta: k.reserva_hasta, motivo: k.motivo,
      tiene_comprobante: k.tiene_comprobante, acciones: k.acciones, pedido: k.pedido, lineas: [] });
    mapa.get(clave).lineas.push(k);
  }
  return [...mapa.values()].map((p) => ({ ...p, monto: p.lineas.reduce((t, l) => t + Number(l.monto), 0) }));
});
const pedidosFiltrados = computed(() => pedidos.value.filter((p) => (filtro.value === 'TODAS' ? true
  : filtro.value === 'PENDIENTES' ? ['ENVIADA', 'RESERVADA'].includes(p.estado) : p.estado === filtro.value)));
const vendibles = computed(() => (c.value?.ofertas ?? []).filter((o) => puedeVender(o)));
const EJEMPLO = { RIFA: 'Por ejemplo, Gran rifa pro templo', ENTRADA: 'Por ejemplo, Cena de la kermesse', COMIDA: 'Por ejemplo, Costillas a la barbacoa', PRODUCTO: 'Por ejemplo, Rosario de madera' };
const ETIQUETA_CUPO = { RIFA: 'Cantidad de números', ENTRADA: 'Cupo', COMIDA: 'Cantidad de platos o porciones', PRODUCTO: 'Cantidad disponible' };
const ETIQUETA_FECHA = { RIFA: 'Fecha del sorteo', ENTRADA: 'Fecha del evento', COMIDA: 'Día de entrega', PRODUCTO: 'Se entrega desde' };
const esMercaderia = computed(() => ['COMIDA', 'PRODUCTO'].includes(formOferta.tipo));
// Categorías de comida o de productos (las sin tipo sirven para ambos, como «Otro» o las propias de la parroquia).
const categorias = ref([]);
const categoriasDe = (tipo) => categorias.value.filter((x) => !x.atributos?.tipo || x.atributos.tipo === tipo);
const FECHA_DE = { RIFA: 'sorteo el', ENTRADA: 'evento el', COMIDA: 'entrega el', PRODUCTO: 'entrega desde el' };
const progreso = (o) => {
  const base = `${o.confirmados} confirmados, ${o.vendidos - o.confirmados} reservados`;
  if (o.tipo === 'ENTRADA') return `${base}, ${o.usados} usados`;
  if (o.tipo === 'COMIDA' || o.tipo === 'PRODUCTO') return `${base}, ${o.entregados} entregados`;
  return base;
};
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
const TALONARIOS = [
  { id: 'AUTOMATICO', n: 'Talonario automático', ayuda: 'El sistema numera los tickets desde el 1 y los imprime, cada uno con su QR.' },
  { id: 'PREIMPRESO', n: 'Talonario preimpreso', ayuda: 'Tickets ya impresos con su número: se indica el rango y, al vender, el número de cada ticket vendido.' },
];
const cantidadTalonario = computed(() => {
  const a = Number(formOferta.numero_desde);
  const b = Number(formOferta.numero_hasta);
  return a >= 1 && b >= a ? b - a + 1 : 0;
});
const vacioOferta = () => ({ id: null, tipo: 'ENTRADA', talonario: 'AUTOMATICO', numero_desde: '', numero_hasta: '', id_categoria: null, entrega_desde: '', entrega_hasta: '',
  para_llevar: false, delivery: false, lugar_recojo: '', nombre: '', descripcion: '', precio: '', cupo: '', max_por_compra: '10', fecha_evento: '', venta_desde: hoy.value, venta_hasta: '', en_linea: c.value?.cuentas_pago.length > 0, premios: [''] });
const limpiarOferta = () => Object.assign(formOferta, vacioOferta(), { id: formOferta.id, tipo: formOferta.tipo });
const abrirOferta = (o) => {
  Object.assign(formOferta, vacioOferta(), o ? {
    id: o.id, tipo: o.tipo, talonario: o.talonario ?? 'AUTOMATICO', numero_desde: String(o.numero_desde ?? 1), numero_hasta: String((o.numero_desde ?? 1) + o.cupo - 1), id_categoria: o.id_categoria ?? null,
    entrega_desde: o.entrega_desde ?? '', entrega_hasta: o.entrega_hasta ?? '', para_llevar: Boolean(o.para_llevar), delivery: Boolean(o.delivery), lugar_recojo: o.lugar_recojo ?? '', nombre: o.nombre, descripcion: o.descripcion ?? '', precio: String(Number(o.precio)), cupo: String(o.cupo), max_por_compra: String(o.max_por_compra),
    fecha_evento: String(o.fecha_evento).slice(0, 10), venta_desde: String(o.venta_desde).slice(0, 10), venta_hasta: String(o.venta_hasta).slice(0, 10), en_linea: o.en_linea,
    premios: o.premios.length ? o.premios.map((p) => p.descripcion) : [''],
  } : {});
  dialogoOferta.value = true;
};
const guardarOferta = () => {
  const preimpreso = formOferta.talonario === 'PREIMPRESO';
  if (preimpreso && !cantidadTalonario.value) { toasts.error('El último número del talonario no puede ser menor que el primero'); return; }
  return enviar('/campanas/ofertas', { ...formOferta, id_campana: c.value.id, transaccion: formOferta.id ? 'EDITAR_OFERTA' : 'CREAR_OFERTA',
    cupo: preimpreso ? String(cantidadTalonario.value) : formOferta.cupo, numero_desde: preimpreso ? formOferta.numero_desde : '1',
    premios: formOferta.tipo === 'RIFA' ? formOferta.premios : undefined }, () => { dialogoOferta.value = false; });
};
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

// Venta en la parroquia: el carrito se abre con lo elegido (o vacío) y, registrada, se ofrece imprimir el recibo.
const abrirVenta = (o) => { vendiendo.value = o; dialogoVenta.value = true; };
const vendido = async (idPedido) => {
  await cargar();
  if (idPedido) recibo.value = `/campanas/pedidos/${idPedido}/recibo`;
};
// Lista de ventas de lo que se vende: los pedidos que lo incluyen; los del usuario y, para quien gestiona la campaña, todos.
const dialogoVentas = ref(false);
const viendoVentas = ref(null);
const todasVentas = ref(false);
const recibo = ref(null);
const ventasVistas = computed(() => pedidos.value.filter((p) => p.lineas.some((l) => l.id_oferta === viendoVentas.value?.id) && (todasVentas.value || p.mia)));
const abrirVentas = (o) => { viendoVentas.value = o; todasVentas.value = false; dialogoVentas.value = true; };

// ---------------------------------------------------------------- compras
const motivoTitulo = ref('');
const motivoAyuda = ref('');
const pedirMotivo = (titulo, ayuda, accion) => { motivoTitulo.value = titulo; motivoAyuda.value = ayuda; motivo.value = ''; pendiente.value = accion; dialogoMotivo.value = true; };
const cerrarMotivo = () => { dialogoMotivo.value = false; };
const confirmarMotivo = () => pendiente.value(motivo.value);
const accionPedido = (p, a) => {
  const accion = (motivo) => enviar('/campanas/pedidos/accion', { id: p.id, transaccion: a.transaccion, motivo }, motivo === undefined ? () => { dialogoConfirmar.value = false; } : cerrarMotivo);
  if (a.transaccion === 'CONFIRMAR_COMPRA') {
    confirmacion.value = { titulo: 'Confirmar pago', boton: 'Confirmar', texto: `Revise que el pago de ${bs(p.monto)} llegó a ${p.cuenta ?? 'la cuenta'}. Al confirmar, el ingreso entra a Contabilidad y ${p.nombre} recibe sus tickets.`,
      accion: () => accion(undefined) };
    dialogoConfirmar.value = true;
  } else if (a.transaccion === 'RECHAZAR_COMPRA') {
    pedirMotivo('Rechazar', 'Lo reservado queda libre y el comprador recibe el motivo por correo.', accion);
  } else {
    pedirMotivo('Anular', 'Los tickets del pedido dejan de valer y su ingreso se revierte en Contabilidad. La devolución del dinero se hace aparte.', accion);
  }
};

onMounted(() => ejecutar(async () => {
  const [p, cat] = await Promise.all([api.get('/campanas/parametros'), api.get('/parametricas/clasificador/CATEGORIA_VENTA'), cargar()]);
  parametros.value = p;
  categorias.value = cat.datos;
}));
</script>
