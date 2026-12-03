<template>
  <div class="space-y-5">
    <div class="flex overflow-x-auto rounded-xl border border-borde p-1 sm:w-fit" role="tablist" aria-label="Logística">
      <button v-for="t in SECCIONES" :key="t.id" type="button" role="tab" :aria-selected="sec === t.id" class="min-h-9 flex-1 shrink-0 rounded-lg px-4 text-sm font-medium whitespace-nowrap"
              :class="sec === t.id ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" @click="sec = t.id">{{ t.nombre }}</button>
    </div>

    <!-- ---------------------------------------------------------------- transporte -->
    <template v-if="sec === 'transporte'">
      <div class="flex flex-wrap items-center gap-2"><p class="flex-1 text-sm text-suave">Cada vehículo de cada tramo, con la hora en que espera a los participantes.</p>
        <PcBoton v-if="l.puede_cargar" icono="directions_bus" @click="abrirTransporte(null)">Nuevo vehículo</PcBoton></div>
      <PcEmptyState v-if="!l.transportes.length" icono="directions_bus" titulo="Todavía no hay transporte" />
      <ul v-else class="grid gap-3 md:grid-cols-2">
        <li v-for="x in l.transportes" :key="x.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
          <p class="font-semibold">{{ x.nombre }} · {{ x.origen }} a {{ x.destino }}</p>
          <p class="text-suave">{{ x.tipo_nombre }}{{ x.empresa ? ` · ${x.empresa}` : '' }}</p>
          <p>{{ fechaLarga(x.fecha) }}: espera de {{ x.hora_desde }} a {{ x.hora_hasta }}{{ x.punto_encuentro ? ` en ${x.punto_encuentro}` : '' }}</p>
          <p v-if="x.contacto || x.telefono" class="text-suave">{{ x.contacto }}<a v-if="x.telefono" :href="`tel:${x.telefono}`" class="ml-1 text-acento">{{ x.telefono }}</a></p>
          <p class="mt-1 text-xs text-suave">{{ x.pasajeros.length }}{{ x.capacidad ? ` de ${x.capacidad}` : '' }} pasajero(s){{ x.pasajeros.length ? `: ${nombres(x.pasajeros)}` : '' }}</p>
          <div class="mt-3 flex justify-end"><PcAccionesWorkflow :acciones="x.acciones" @accion="(a) => accionTransporte(x, a)" :eliminar="{ clave: 'TRANSPORTES_VIAJE', id: x.id, nombre: 'el transporte' }" @eliminado="emit('cambio')" /></div>
        </li>
      </ul>
    </template>

    <!-- ---------------------------------------------------------------- hospedaje -->
    <template v-else-if="sec === 'hospedaje'">
      <div class="flex flex-wrap items-center gap-2"><p class="flex-1 text-sm text-suave">Establecimientos y casas de acogida de voluntarios, con o sin costo. La opción de precio de cada uno es sólo informativa.</p>
        <PcBoton v-if="l.puede_cargar" icono="hotel" @click="abrirHospedaje(null)">Nuevo hospedaje</PcBoton></div>
      <PcEmptyState v-if="!l.hospedajes.length" icono="hotel" titulo="Todavía no hay hospedaje" />
      <ul v-else class="space-y-3">
        <li v-for="h in l.hospedajes" :key="h.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
          <div class="flex flex-wrap items-start gap-2">
            <div class="min-w-0 flex-1"><p class="font-semibold">{{ h.nombre }}</p>
              <p class="text-suave">{{ h.tipo_nombre }}{{ h.destino ? ` · ${h.destino}` : '' }}{{ h.direccion ? ` · ${h.direccion}` : '' }}</p>
              <p v-if="h.anfitrion">Acoge: {{ h.anfitrion }}{{ h.pertenece ? ` (${h.pertenece})` : '' }}</p>
              <p v-if="h.telefono"><a :href="`tel:${h.telefono}`" class="text-acento">{{ h.telefono }}</a></p>
              <p>Entrada: {{ fechaLarga(h.entrada_fecha) }}, de {{ h.entrada_desde }} a {{ h.entrada_hasta }} · salida: {{ fechaLarga(h.salida_fecha) }}{{ h.salida_hora ? `, ${h.salida_hora}` : '' }}</p>
              <p class="text-suave">{{ h.costo !== null ? `Costo: ${l.moneda} ${num(h.costo)}${h.costo_detalle ? ` (${h.costo_detalle})` : ''}` : 'Sin costo' }}</p></div>
          </div>
          <ul v-if="h.habitaciones.length" class="mt-2 divide-y divide-borde rounded-xl border border-borde">
            <li v-for="a in h.habitaciones" :key="a.id" class="p-2"><b>{{ a.nombre }}</b><span class="text-suave">{{ a.tipo_nombre ? ` · ${a.tipo_nombre}` : '' }} · {{ a.huespedes.length }} de {{ a.capacidad }}</span>
              <span v-if="a.huespedes.length" class="block text-xs text-suave">{{ nombres(a.huespedes) }}</span></li>
          </ul>
          <div class="mt-3 flex justify-end"><PcAccionesWorkflow :acciones="h.acciones" @accion="(a) => accionHospedaje(h, a)" :eliminar="{ clave: 'HOSPEDAJES_VIAJE', id: h.id, nombre: 'el hospedaje' }" @eliminado="emit('cambio')" /></div>
        </li>
      </ul>
    </template>

    <!-- ---------------------------------------------------------------- grupos -->
    <template v-else-if="sec === 'grupos'">
      <div class="flex flex-wrap items-center gap-2"><p class="flex-1 text-sm text-suave">Cada grupo tiene sus coordinadores, del equipo o de los mismos participantes. Ven la lista, la ficha médica y los contactos de emergencia de su grupo.</p>
        <PcBoton v-if="l.puede_grupos" icono="diversity_3" @click="abrirGrupo(null)">Nuevo grupo</PcBoton></div>
      <p v-if="sinGrupo.length && l.grupos.length" class="rounded-xl bg-hover p-3 text-sm">Sin grupo: {{ sinGrupo.map((i) => i.nombre).join(', ') }}</p>
      <PcEmptyState v-if="!l.grupos.length" icono="diversity_3" titulo="Todavía no hay grupos" />
      <ul v-else class="grid gap-3 md:grid-cols-2">
        <li v-for="g in l.grupos" :key="g.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
          <p class="font-semibold">{{ g.nombre }}</p>
          <p class="text-suave">Coordina: {{ g.coordinadores.map((c) => c.nombre).join(', ') || 'sin coordinador' }}</p>
          <p class="mt-1 text-xs text-suave">{{ g.miembros.length }} participante(s){{ g.miembros.length ? `: ${nombres(g.miembros)}` : '' }}</p>
          <div class="mt-3 flex flex-wrap justify-end gap-2">
            <RouterLink v-if="g.coordina || l.puede_grupos" :to="`/grupo-viaje/${g.id}`" class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-borde px-4 text-sm font-semibold transition hover:bg-hover"><PcIcono nombre="checklist" :tamano="18" />Abrir el grupo</RouterLink>
            <PcAccionesWorkflow :acciones="g.acciones" @accion="(a) => accionGrupo(g, a)" :eliminar="{ clave: 'GRUPOS_DE_VIAJE', id: g.id, nombre: g.nombre }" @eliminado="emit('cambio')" />
          </div>
        </li>
      </ul>
    </template>

    <!-- ---------------------------------------------------------------- encargos -->
    <template v-else-if="sec === 'encargos'">
      <div class="flex flex-wrap items-center gap-2"><p class="flex-1 text-sm text-suave">Lo que cada coordinador de grupo debe recoger y entregar, como alimentación o materiales. El coordinador confirma cada entrega.</p>
        <PcBoton v-if="l.puede_grupos && l.grupos.length" icono="inventory_2" @click="abrirEncargo">Nuevo encargo</PcBoton></div>
      <PcEmptyState v-if="!l.encargos.length" icono="inventory_2" titulo="Todavía no hay encargos" />
      <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
        <li v-for="e in l.encargos" :key="e.id" class="flex flex-wrap items-center gap-3 p-3">
          <span class="min-w-0 flex-1"><b>{{ e.descripcion }}</b>{{ e.cantidad ? ` · ${e.cantidad}` : '' }}
            <span class="block text-xs text-suave">{{ e.grupo }}{{ e.fecha ? ` · ${dmy(e.fecha)}` : '' }}{{ e.lugar ? ` · ${e.lugar}` : '' }}{{ e.atendido_por ? ` · ${e.atendido_por}` : '' }}{{ e.observacion ? ` · ${e.observacion}` : '' }}</span></span>
          <PcEstadoBadge :texto="e.estado_descripcion" :tono="e.estado_tono" />
          <PcAccionesWorkflow :acciones="e.acciones" @accion="(a) => accionEncargo(e, a)" :eliminar="{ clave: 'ENCARGOS_VIAJE', id: e.id, nombre: 'el encargo' }" @eliminado="emit('cambio')" />
        </li>
      </ul>
    </template>

    <!-- ---------------------------------------------------------------- reportes -->
    <template v-else>
      <ul class="grid gap-3 sm:grid-cols-2">
        <li v-for="r in reportesVisibles" :key="r.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
          <p class="font-semibold">{{ r.nombre }}</p><p class="text-suave">{{ r.ayuda }}</p>
          <div class="mt-3 flex flex-wrap gap-2">
            <PcBoton variante="secundario" icono="picture_as_pdf" @click="verReporte(r)">PDF</PcBoton>
            <PcBoton variante="secundario" icono="table_view" @click="bajarReporte(r)">Excel</PcBoton>
          </div>
        </li>
      </ul>
    </template>
  </div>

  <!-- vehículo -->
  <PcDialog v-model="dialogoTransporte" :titulo="tr.id ? 'Editar vehículo' : 'Nuevo vehículo'" ancho="amplio" formulario>
    <form id="form-transporte" class="space-y-4" @submit.prevent="guardarTransporte">
      <div class="grid gap-4 sm:grid-cols-3">
        <PcInput v-model="tr.nombre" etiqueta="Vehículo" ayuda="Por ejemplo, Bus 1" requerido />
        <PcSelect v-model="tr.tipo" etiqueta="Tipo" :opciones="l.tipos_transporte" :buscable="false" requerido />
        <PcInput v-model="tr.capacidad" etiqueta="Capacidad" modo-entrada="numeric" patron="^[0-9]{1,4}$" mensaje-patron="Un número" ayuda="Opcional" />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="tr.origen" etiqueta="Sale de" requerido />
        <PcInput v-model="tr.destino" etiqueta="Va a" requerido />
      </div>
      <div class="grid gap-4 sm:grid-cols-3">
        <PcFecha v-model="tr.fecha" etiqueta="Fecha" :minimo="d10(l.fecha_salida)" :maximo="d10(l.fecha_regreso)" requerido />
        <PcInput v-model="tr.hora_desde" etiqueta="Espera desde" tipo="time" requerido />
        <PcInput v-model="tr.hora_hasta" etiqueta="Espera hasta" tipo="time" requerido />
      </div>
      <PcInput v-model="tr.punto_encuentro" etiqueta="Punto de encuentro" ayuda="Opcional" />
      <div class="grid gap-4 sm:grid-cols-3">
        <PcInput v-model="tr.empresa" etiqueta="Empresa" ayuda="Opcional" />
        <PcInput v-model="tr.contacto" etiqueta="Conductor o contacto" ayuda="Opcional" />
        <PcInput v-model="tr.telefono" etiqueta="Teléfono" tipo="tel" ayuda="Opcional" />
      </div>
      <PcTextarea v-model="tr.notas" etiqueta="Notas" :largo="1000" :filas="2" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarTransporte" />
      <PcBoton variante="secundario" @click="dialogoTransporte = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-transporte" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoPasajeros" titulo="Pasajeros" :descripcion="enTransporte ? `${enTransporte.nombre}${enTransporte.capacidad ? ` · capacidad ${enTransporte.capacidad}` : ''}` : ''" formulario>
    <form id="form-pasajeros" class="space-y-1" @submit.prevent="enviar('/peregrinaciones/transportes', { id: enTransporte.id, transaccion: 'ASIGNAR_PASAJEROS', pasajeros: marcados }, () => (dialogoPasajeros = false))">
      <p class="mb-2 text-sm text-suave">{{ marcados.length }} elegido(s)</p>
      <label v-for="i in l.inscritos" :key="i.id" class="flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm hover:bg-hover">
        <input v-model="marcados" :value="i.id" type="checkbox" class="size-5 accent-acento" /><span class="flex-1">{{ i.nombre }}<span v-if="i.delegacion" class="text-suave"> · {{ i.delegacion }}</span></span></label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="marcados = []" />
      <PcBoton variante="secundario" @click="dialogoPasajeros = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-pasajeros" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <!-- hospedaje -->
  <PcDialog v-model="dialogoHospedaje" :titulo="ho.id ? 'Editar hospedaje' : 'Nuevo hospedaje'" ancho="amplio" formulario>
    <form id="form-hospedaje" class="space-y-4" @submit.prevent="guardarHospedaje">
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="ho.tipo" etiqueta="Tipo" :opciones="l.tipos_hospedaje" :buscable="false" requerido />
        <PcSelect v-model="ho.id_destino" etiqueta="Destino" :opciones="l.destinos" :buscable="false" ayuda="Opcional" />
      </div>
      <PcInput v-model="ho.nombre" :etiqueta="esAcogida ? 'Nombre de la casa o familia' : 'Nombre'" requerido />
      <PcInput v-model="ho.direccion" etiqueta="Dirección" ayuda="Opcional" />
      <fieldset class="space-y-3 rounded-2xl border border-borde p-4">
        <legend class="px-1 text-sm font-semibold">Quien acoge{{ esAcogida ? '' : ' (opcional)' }}</legend>
        <div class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="De dónde se toma">
          <button v-for="m in [{ id: 'REGISTRO', n: 'Del registro' }, { id: 'ESCRITO', n: 'Otra persona' }]" :key="m.id" type="button" role="radio" :aria-checked="ho.modo === m.id"
                  class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium" :class="ho.modo === m.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="ho.modo = m.id">{{ m.n }}</button>
        </div>
        <PcPersonaPicker v-if="ho.modo === 'REGISTRO'" v-model="ho.id_persona_anfitrion" etiqueta="Persona" :nombre-inicial="ho.nombre_persona" @persona="llenarAnfitrion" />
        <PcInput v-else v-model="ho.anfitrion" etiqueta="Nombre" />
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="ho.telefono" etiqueta="Teléfono" tipo="tel" ayuda="Opcional" />
          <PcInput v-model="ho.pertenece" etiqueta="Movimiento o carisma" ayuda="Opcional" />
        </div>
      </fieldset>
      <div class="grid gap-4 sm:grid-cols-3">
        <PcFecha v-model="ho.entrada_fecha" etiqueta="Entrada" :minimo="d10(l.fecha_salida)" :maximo="ho.salida_fecha || d10(l.fecha_regreso)" requerido />
        <PcInput v-model="ho.entrada_desde" etiqueta="Esperan desde" tipo="time" requerido />
        <PcInput v-model="ho.entrada_hasta" etiqueta="Esperan hasta" tipo="time" requerido />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="ho.salida_fecha" etiqueta="Salida" :minimo="ho.entrada_fecha || d10(l.fecha_salida)" :maximo="d10(l.fecha_regreso)" requerido />
        <PcInput v-model="ho.salida_hora" etiqueta="Hora de salida" tipo="time" ayuda="Opcional" />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="ho.costo" :etiqueta="`Costo (${l.moneda})`" modo-entrada="decimal" patron="^[0-9]{1,9}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" ayuda="Déjelo vacío si no tiene costo" />
        <PcInput v-model="ho.costo_detalle" etiqueta="Detalle del costo" ayuda="Opcional, por ejemplo por persona y noche" />
      </div>
      <PcTextarea v-model="ho.notas" etiqueta="Notas" :largo="1000" :filas="2" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarHospedaje" />
      <PcBoton variante="secundario" @click="dialogoHospedaje = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-hospedaje" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoHabitaciones" titulo="Habitaciones" :descripcion="enHospedaje?.nombre" ancho="amplio" formulario>
    <form id="form-habitaciones" class="space-y-4" @submit.prevent="guardarHabitaciones">
      <fieldset v-for="(a, k) in habitaciones" :key="a.k" class="space-y-3 rounded-2xl border border-borde p-4">
        <legend class="flex items-center gap-2 px-1 text-sm font-semibold">Habitación {{ k + 1 }}
          <button type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar la habitación ${k + 1}`" @click="habitaciones.splice(k, 1)"><PcIcono nombre="delete" :tamano="18" /></button></legend>
        <div class="grid gap-4 sm:grid-cols-3">
          <PcInput v-model="a.nombre" etiqueta="Nombre o número" requerido />
          <PcSelect v-model="a.tipo" etiqueta="Tipo" :opciones="l.tipos_habitacion" :buscable="false" ayuda="Opcional" />
          <PcInput v-model="a.capacidad" etiqueta="Capacidad" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="De 1 a 100" requerido />
        </div>
        <PcSelect v-model="a.huespedes" etiqueta="Participantes" multiple :opciones="opcionesHuesped(a)" ayuda="En una habitación pueden ir varios" />
      </fieldset>
      <PcBoton variante="secundario" icono="add" @click="habitaciones.push(nuevaHabitacion())">Agregar habitación</PcBoton>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="habitaciones = []" />
      <PcBoton variante="secundario" @click="dialogoHabitaciones = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-habitaciones" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <!-- grupo -->
  <PcDialog v-model="dialogoGrupo" :titulo="gr.id ? 'Editar grupo' : 'Nuevo grupo'" formulario>
    <form id="form-grupo" class="space-y-4" @submit.prevent="enviar('/peregrinaciones/grupos', { id: gr.id, id_viaje: idViaje, transaccion: gr.id ? 'EDITAR_GRUPO_VIAJE' : 'CREAR_GRUPO_VIAJE', nombre: gr.nombre, miembros: gr.miembros, coordinadores: gr.coordinadores }, () => (dialogoGrupo = false))">
      <PcInput v-model="gr.nombre" etiqueta="Nombre" ayuda="Por ejemplo, Grupo San José" requerido />
      <PcSelect v-model="gr.coordinadores" etiqueta="Coordinadores" multiple :opciones="l.coordinables ?? []" ayuda="Del equipo o participantes con cuenta" />
      <PcSelect v-model="gr.miembros" etiqueta="Participantes" multiple :opciones="l.inscritos.map((i) => ({ id: i.id, nombre: i.nombre, descripcion: i.delegacion }))" ayuda="Quien ya está en otro grupo pasa a este" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(gr, { nombre: '', miembros: [], coordinadores: [] })" />
      <PcBoton variante="secundario" @click="dialogoGrupo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-grupo" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <!-- encargo -->
  <PcDialog v-model="dialogoEncargo" titulo="Nuevo encargo" formulario>
    <form id="form-encargo" class="space-y-4" @submit.prevent="enviar('/peregrinaciones/encargos', { id_viaje: idViaje, transaccion: 'CREAR_ENCARGO', ...en }, () => (dialogoEncargo = false))">
      <PcInput v-model="en.descripcion" etiqueta="Qué se debe entregar" ayuda="Por ejemplo, Almuerzos del día o Velas para la procesión" requerido />
      <PcSelect v-model="en.grupos" etiqueta="Grupos" multiple :opciones="l.grupos.map((g) => ({ id: g.id, nombre: g.nombre }))" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="en.cantidad" etiqueta="Cantidad" ayuda="Opcional" />
        <PcFecha v-model="en.fecha" etiqueta="Fecha" :minimo="d10(l.fecha_salida)" :maximo="d10(l.fecha_regreso)" ayuda="Opcional" />
      </div>
      <PcInput v-model="en.lugar" etiqueta="Dónde se recoge" ayuda="Opcional" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(en, { descripcion: '', grupos: [], cantidad: '', fecha: '', lugar: '' })" />
      <PcBoton variante="secundario" @click="dialogoEncargo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-encargo" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoMotivo" :titulo="motivoTitulo" formulario>
    <form id="form-motivo-log" class="space-y-3" @submit.prevent="pendiente(motivo)">
      <PcTextarea v-model="motivo" etiqueta="Motivo" :largo="300" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoMotivo = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-motivo-log" :cargando="guardando">{{ motivoTitulo }}</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Logística de un viaje: transporte, hospedaje, grupos de viaje, encargos y reportes.
import { computed, reactive, ref } from 'vue';
import { abrirArchivo, api, descargarArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';
import { actualizarFeligres, llenarDesdeFeligres } from '@/services/feligres';

const props = defineProps({ l: { type: Object, required: true }, idViaje: { type: Number, required: true } });
const emit = defineEmits(['cambio']);

const SECCIONES = [{ id: 'transporte', nombre: 'Transporte' }, { id: 'hospedaje', nombre: 'Hospedaje' }, { id: 'grupos', nombre: 'Grupos' }, { id: 'encargos', nombre: 'Encargos' }, { id: 'reportes', nombre: 'Reportes' }];
const REPORTES = [
  { id: 'participantes', nombre: 'Participantes y estado de cuenta', ayuda: 'Lo que pagó cada uno, sus apoyos y lo que le falta', roles: ['GESTION', 'ORGANIZADOR', 'CONSULTA', 'COORDINADOR'] },
  { id: 'documentos', nombre: 'Documentos pendientes', ayuda: 'Quién debe entregar qué', roles: ['GESTION', 'ORGANIZADOR', 'COORDINADOR'] },
  { id: 'emergencia', nombre: 'Lista de emergencia', ayuda: 'Fichas médicas y contactos, para llevar en el viaje', roles: ['GESTION', 'ORGANIZADOR', 'COORDINADOR'] },
  { id: 'habitaciones', nombre: 'Lista de habitaciones', ayuda: 'Quién duerme en cada habitación', roles: null },
  { id: 'vehiculos', nombre: 'Pasajeros por vehículo', ayuda: 'Quién va en cada vehículo', roles: null },
  { id: 'finanzas', nombre: 'Ingresos y gastos', ayuda: 'Por categoría, con el saldo de las cuentas', roles: ['GESTION', 'ORGANIZADOR', 'CONSULTA'] },
];
const toasts = useToasts();
const { cargando: guardando, ejecutar } = useCarga();
const sec = ref('transporte');
const dialogoTransporte = ref(false);
const dialogoPasajeros = ref(false);
const dialogoHospedaje = ref(false);
const dialogoHabitaciones = ref(false);
const dialogoGrupo = ref(false);
const dialogoEncargo = ref(false);
const dialogoMotivo = ref(false);
const tr = reactive({});
const ho = reactive({});
const gr = reactive({ miembros: [], coordinadores: [] });
const en = reactive({ grupos: [] });
const enTransporte = ref(null);
const enHospedaje = ref(null);
const marcados = ref([]);
const habitaciones = ref([]);
const motivo = ref('');
const motivoTitulo = ref('');
const pendiente = ref(() => {});
let clave = 0;

const d10 = (x) => (x ? String(x).slice(0, 10) : '');
const dmy = (x) => d10(x).split('-').reverse().join('/');
const fechaLarga = (x) => new Date(`${d10(x)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' });
const num = (x) => Number(x ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nombres = (ids) => ids.map((x) => props.l.inscritos.find((i) => i.id === x)?.nombre).filter(Boolean).join(', ');
const sinGrupo = computed(() => props.l.inscritos.filter((i) => !i.id_grupo_viaje));
const reportesVisibles = computed(() => REPORTES.filter((r) => !r.roles || r.roles.includes(props.l.mi_rol)));
const esAcogida = computed(() => props.l.tipos_hospedaje.find((t) => t.id === ho.tipo)?.atributos?.acogida === true);

const enviar = (ruta, datos, cerrar) => ejecutar(async () => {
  const r = await api.post(ruta, datos);
  toasts.exito(r.mensaje);
  await cerrar?.();
  emit('cambio');
});
const pedirMotivo = (titulo, accion) => { motivoTitulo.value = titulo; motivo.value = ''; pendiente.value = accion; dialogoMotivo.value = true; };

// ---------------------------------------------------------------- transporte
const limpiarTransporte = () => Object.assign(tr, { nombre: '', tipo: null, capacidad: '', origen: '', destino: '', fecha: d10(props.l.fecha_salida), hora_desde: '', hora_hasta: '', punto_encuentro: '', empresa: '', contacto: '', telefono: '', notas: '' });
const abrirTransporte = (x) => {
  Object.assign(tr, { id: x?.id ?? null });
  limpiarTransporte();
  if (x) Object.assign(tr, { nombre: x.nombre, tipo: x.tipo, capacidad: x.capacidad ? String(x.capacidad) : '', origen: x.origen, destino: x.destino, fecha: d10(x.fecha), hora_desde: x.hora_desde, hora_hasta: x.hora_hasta,
    punto_encuentro: x.punto_encuentro ?? '', empresa: x.empresa ?? '', contacto: x.contacto ?? '', telefono: x.telefono ?? '', notas: x.notas ?? '' });
  dialogoTransporte.value = true;
};
const guardarTransporte = () => enviar('/peregrinaciones/transportes', { ...tr, id_viaje: props.idViaje, transaccion: tr.id ? 'EDITAR_TRANSPORTE' : 'CREAR_TRANSPORTE' }, () => (dialogoTransporte.value = false));
const accionTransporte = (x, a) => {
  enTransporte.value = x;
  if (a.transaccion === 'EDITAR_TRANSPORTE') abrirTransporte(x);
  else if (a.transaccion === 'ASIGNAR_PASAJEROS') { marcados.value = [...x.pasajeros]; dialogoPasajeros.value = true; }
  else pedirMotivo('Anular el vehículo', (m) => enviar('/peregrinaciones/transportes', { id: x.id, transaccion: a.transaccion, motivo: m }, () => (dialogoMotivo.value = false)));
};

// ---------------------------------------------------------------- hospedaje
const limpiarHospedaje = () => Object.assign(ho, { tipo: null, id_destino: null, nombre: '', direccion: '', modo: 'REGISTRO', id_persona_anfitrion: null, nombre_persona: null, anfitrion: '', telefono: '', pertenece: '',
  entrada_fecha: d10(props.l.fecha_salida), entrada_desde: '', entrada_hasta: '', salida_fecha: '', salida_hora: '', costo: '', costo_detalle: '', notas: '' });
const abrirHospedaje = (h) => {
  Object.assign(ho, { id: h?.id ?? null });
  limpiarHospedaje();
  if (h) Object.assign(ho, { tipo: h.tipo, id_destino: h.id_destino, nombre: h.nombre, direccion: h.direccion ?? '', modo: h.id_persona_anfitrion || !h.anfitrion ? 'REGISTRO' : 'ESCRITO', id_persona_anfitrion: h.id_persona_anfitrion,
    nombre_persona: h.id_persona_anfitrion ? h.anfitrion : null, anfitrion: h.id_persona_anfitrion ? '' : (h.anfitrion ?? ''), telefono: h.telefono ?? '', pertenece: h.pertenece ?? '', entrada_fecha: d10(h.entrada_fecha), entrada_desde: h.entrada_desde,
    entrada_hasta: h.entrada_hasta, salida_fecha: d10(h.salida_fecha), salida_hora: h.salida_hora ?? '', costo: h.costo !== null ? String(Number(h.costo)) : '', costo_detalle: h.costo_detalle ?? '', notas: h.notas ?? '' });
  dialogoHospedaje.value = true;
};
// Quien acoge, del registro: su celular y, en una casa de acogida, su dirección llenan el formulario; al guardar, lo
// nuevo que se escribió pasa a su registro (un teléfono fijo no se copia como celular).
const llenarAnfitrion = (p) => llenarDesdeFeligres(ho, p, esAcogida.value ? { telefono: 'celular', direccion: 'direccion' } : { telefono: 'celular' });
const guardarHospedaje = () => {
  const { modo, nombre_persona: _n, ...resto } = ho;
  const acogida = esAcogida.value;
  enviar('/peregrinaciones/hospedajes', { ...resto, id_viaje: props.idViaje, transaccion: ho.id ? 'EDITAR_HOSPEDAJE' : 'CREAR_HOSPEDAJE', id_persona_anfitrion: modo === 'REGISTRO' ? ho.id_persona_anfitrion : null, anfitrion: modo === 'ESCRITO' ? ho.anfitrion : '' }, async () => {
    dialogoHospedaje.value = false;
    if (modo !== 'REGISTRO') return;
    const aviso = await actualizarFeligres(resto.id_persona_anfitrion, {
      celular: /^[1-9][0-9]{7}$/.test(String(resto.telefono ?? '').trim()) ? resto.telefono : '',
      direccion: acogida ? resto.direccion : '',
    });
    if (aviso) toasts.exito(aviso);
  });
};
const nuevaHabitacion = () => ({ k: ++clave, id: null, nombre: '', tipo: null, capacidad: '2', huespedes: [] });
const opcionesHuesped = (a) => {
  const usados = new Set(habitaciones.value.filter((x) => x !== a).flatMap((x) => x.huespedes));
  return props.l.inscritos.filter((i) => !usados.has(i.id)).map((i) => ({ id: i.id, nombre: i.nombre, descripcion: i.opcion }));
};
const accionHospedaje = (h, a) => {
  enHospedaje.value = h;
  if (a.transaccion === 'EDITAR_HOSPEDAJE') abrirHospedaje(h);
  else if (a.transaccion === 'ASIGNAR_HABITACIONES') {
    habitaciones.value = h.habitaciones.map((x) => ({ k: ++clave, id: x.id, nombre: x.nombre, tipo: x.tipo, capacidad: String(x.capacidad), huespedes: [...x.huespedes] }));
    if (!habitaciones.value.length) habitaciones.value.push(nuevaHabitacion());
    dialogoHabitaciones.value = true;
  } else pedirMotivo('Anular el hospedaje', (m) => enviar('/peregrinaciones/hospedajes', { id: h.id, transaccion: a.transaccion, motivo: m }, () => (dialogoMotivo.value = false)));
};
const guardarHabitaciones = () => enviar('/peregrinaciones/hospedajes', { id: enHospedaje.value.id, transaccion: 'ASIGNAR_HABITACIONES',
  habitaciones: habitaciones.value.map(({ id, nombre, tipo, capacidad, huespedes }) => ({ id, nombre, tipo, capacidad, huespedes })) }, () => (dialogoHabitaciones.value = false));

// ---------------------------------------------------------------- grupos y encargos
const abrirGrupo = (g) => {
  Object.assign(gr, { id: g?.id ?? null, nombre: g?.nombre ?? '', miembros: g ? [...g.miembros] : [], coordinadores: g ? g.coordinadores.map((c) => c.id) : [] });
  dialogoGrupo.value = true;
};
const accionGrupo = (g, a) => {
  if (a.transaccion === 'EDITAR_GRUPO_VIAJE') abrirGrupo(g);
  else pedirMotivo('Anular el grupo', (m) => enviar('/peregrinaciones/grupos', { id: g.id, transaccion: a.transaccion, motivo: m }, () => (dialogoMotivo.value = false)));
};
const abrirEncargo = () => { Object.assign(en, { descripcion: '', grupos: props.l.grupos.length === 1 ? [props.l.grupos[0].id] : [], cantidad: '', fecha: '', lugar: '' }); dialogoEncargo.value = true; };
const accionEncargo = (e, a) => {
  const ir = (extra, cerrar) => enviar('/peregrinaciones/encargos', { id: e.id, transaccion: a.transaccion, ...extra }, cerrar);
  if (['NO_ENTREGAR_ENCARGO', 'ANULAR_ENCARGO'].includes(a.transaccion)) pedirMotivo(a.transaccion === 'ANULAR_ENCARGO' ? 'Anular el encargo' : 'No se pudo entregar', (m) => ir({ observacion: m }, () => (dialogoMotivo.value = false)));
  else ir({});
};

// ---------------------------------------------------------------- reportes
const verReporte = (r) => abrirArchivo(`/peregrinaciones/${props.idViaje}/reportes/${r.id}`).catch((e) => toasts.error(e.message));
const bajarReporte = (r) => descargarArchivo(`/peregrinaciones/${props.idViaje}/reportes/${r.id}?formato=xlsx`, `${r.id}.xlsx`).catch((e) => toasts.error(e.message));
</script>
