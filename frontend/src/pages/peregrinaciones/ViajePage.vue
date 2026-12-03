<template>
  <!-- Los diálogos usan los países, monedas y usuarios de parametros: la página se muestra cuando llegó todo. -->
  <PcSkeleton v-if="!v || !parametrosListos" class="h-64" />
  <template v-else-if="v.suspension === 'DEFINITIVA'">
    <PcPageHeader :titulo="v.titulo" descripcion="Servicio suspendido por un cobro impago" />
    <RouterLink to="/peregrinaciones" class="mb-4 inline-flex min-h-11 items-center gap-1 text-sm text-acento"><PcIcono nombre="arrow_back" :tamano="18" />Todos los viajes</RouterLink>
    <PcServicioViaje :s="v.servicio" :meses-cierre="tarifa.meses_cierre" @cambio="cargar" />
  </template>
  <template v-else>
    <PcPageHeader :titulo="v.titulo" :descripcion="`Del ${dmy(v.fecha_salida)} al ${dmy(v.fecha_regreso)}${v.grupo ? ` · ${v.grupo}` : ''}`">
      <PcEstadoBadge :texto="v.estado_descripcion" :tono="v.estado_tono" />
      <PcAccionesWorkflow :acciones="v.acciones.filter((x) => !['CONFIGURAR_PAGOS', 'CONFIGURAR_PREPARACION', 'CONFIGURAR_APOYOS'].includes(x.transaccion))" @accion="accionViaje" :eliminar="{ clave: 'VIAJES', id: v.id, nombre: v.titulo }" @eliminado="$router.push('/peregrinaciones')" />
    </PcPageHeader>
    <RouterLink to="/peregrinaciones" class="mb-4 inline-flex min-h-11 items-center gap-1 text-sm text-acento"><PcIcono nombre="arrow_back" :tamano="18" />Todos los viajes</RouterLink>
    <p v-if="v.solo_consulta" class="mb-4 rounded-xl p-3 text-sm" :class="v.suspension ? 'bg-alerta/10 text-alerta' : 'bg-hover text-suave'">{{ v.motivo_consulta }}.</p>

    <div class="mb-5 flex overflow-x-auto rounded-xl border border-borde p-1 sm:w-fit" role="tablist" aria-label="Secciones">
      <button v-for="t in pestanas" :key="t.id" type="button" role="tab" :aria-selected="ver === t.id" class="min-h-9 shrink-0 flex-1 rounded-lg px-4 text-sm font-medium whitespace-nowrap"
              :class="ver === t.id ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" @click="ver = t.id">
        {{ t.nombre }}<span v-if="t.contador" class="ml-1.5 rounded-full bg-alerta/20 px-1.5 text-xs text-alerta">{{ t.contador }}</span>
      </button>
    </div>

    <!-- ---------------------------------------------------------------- resumen -->
    <div v-if="ver === 'resumen'" class="space-y-5">
      <dl class="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <div class="rounded-2xl border border-borde bg-superficie p-4"><dt class="text-suave">Inscritos</dt>
          <dd class="text-2xl font-semibold">{{ inscritos.length }}<span v-if="v.cupo" class="text-base font-normal text-suave"> de {{ v.cupo }}</span></dd></div>
        <div class="rounded-2xl border border-borde bg-superficie p-4"><dt class="text-suave">Inscripciones</dt>
          <dd>{{ v.inscripcion_desde ? `Desde el ${dmy(v.inscripcion_desde)}` : 'Desde que se abren' }}{{ v.inscripcion_hasta ? ` hasta el ${dmy(v.inscripcion_hasta)}` : '' }}</dd></div>
        <div class="rounded-2xl border border-borde bg-superficie p-4"><dt class="text-suave">Página del viaje</dt>
          <dd v-if="v.publica" class="flex flex-wrap items-center gap-2"><a :href="enlacePublico" target="_blank" rel="noopener" class="break-all text-acento">{{ enlacePublico }}</a>
            <button type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover" aria-label="Copiar el enlace" @click="copiar"><PcIcono nombre="content_copy" :tamano="18" /></button></dd>
          <dd v-else class="text-suave">No publicada</dd></div>
      </dl>
      <section class="space-y-3 rounded-2xl border border-borde bg-superficie p-4 text-sm">
        <div><h2 class="font-semibold">Objetivo</h2><p class="whitespace-pre-line text-suave">{{ v.objetivo }}</p></div>
        <div v-if="v.condiciones"><h2 class="font-semibold">Condiciones</h2><p class="whitespace-pre-line text-suave">{{ v.condiciones }}</p></div>
        <div v-if="v.descripcion"><h2 class="font-semibold">Presentación</h2><p class="whitespace-pre-line text-suave">{{ v.descripcion }}</p></div>
        <p v-if="v.motivo" class="text-peligro">Motivo: {{ v.motivo }}</p>
      </section>
      <p v-if="v.estado === 'BORRADOR'" class="text-sm text-suave">Para abrir las inscripciones necesita al menos un destino y una opción de precio.</p>
    </div>

    <!-- ---------------------------------------------------------------- destinos e itinerario -->
    <div v-else-if="ver === 'ruta'" class="space-y-6">
      <section>
        <div class="mb-3 flex flex-wrap items-center gap-2"><h2 class="flex-1 font-titulo text-xl font-semibold">Destinos</h2>
          <PcBoton v-if="v.maneja" variante="secundario" icono="edit" @click="abrirDestinos">Editar destinos</PcBoton></div>
        <PcEmptyState v-if="!v.destinos.length" icono="place" titulo="Todavía no hay destinos" />
        <ol v-else class="space-y-2">
          <li v-for="(d, i) in v.destinos" :key="d.id" class="flex gap-3 rounded-2xl border border-borde bg-superficie p-4">
            <span class="flex size-8 shrink-0 items-center justify-center rounded-full bg-acento/15 text-sm font-semibold text-acento">{{ i + 1 }}</span>
            <div class="min-w-0 text-sm"><p class="font-semibold">{{ d.lugar }}</p><p class="text-suave">{{ d.ciudad }}, {{ d.pais }}{{ rango(d.llegada, d.salida) }}</p>
              <p v-if="d.descripcion" class="mt-1 text-suave">{{ d.descripcion }}</p></div>
          </li>
        </ol>
      </section>
      <section>
        <div class="mb-3 flex flex-wrap items-center gap-2"><h2 class="flex-1 font-titulo text-xl font-semibold">Itinerario</h2>
          <PcBoton v-if="v.maneja" variante="secundario" icono="edit" @click="abrirItinerario">Editar itinerario</PcBoton></div>
        <PcEmptyState v-if="!v.itinerario.length" icono="calendar_month" titulo="Todavía no hay itinerario" />
        <div v-else class="space-y-3">
          <section v-for="g in itinerarioPorDia" :key="g.fecha" class="rounded-2xl border border-borde bg-superficie p-4">
            <h3 class="mb-2 text-sm font-semibold text-acento">{{ fechaLarga(g.fecha) }}</h3>
            <ul class="space-y-2 text-sm"><li v-for="a in g.actividades" :key="a.id"><p class="font-medium">{{ a.titulo }}<span v-if="a.destino" class="font-normal text-suave"> · {{ a.destino }}</span></p>
              <p v-if="a.descripcion" class="whitespace-pre-line text-suave">{{ a.descripcion }}</p></li></ul>
          </section>
        </div>
      </section>
    </div>

    <!-- ---------------------------------------------------------------- precios y delegaciones -->
    <div v-else-if="ver === 'precios'" class="space-y-6">
      <section>
        <div class="mb-3 flex flex-wrap items-center gap-2"><h2 class="flex-1 font-titulo text-xl font-semibold">Opciones de precio</h2>
          <PcBoton v-if="v.maneja" variante="secundario" icono="edit" @click="abrirOpciones">Editar opciones</PcBoton></div>
        <PcEmptyState v-if="!v.opciones.length" icono="sell" titulo="Todavía no hay opciones de precio" />
        <ul v-else class="grid gap-3 sm:grid-cols-2">
          <li v-for="o in v.opciones" :key="o.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm" :class="o.estado === 'INACTIVA' && 'opacity-60'">
            <div class="flex items-start gap-2"><p class="min-w-0 flex-1 font-semibold">{{ o.nombre }}</p><p class="font-semibold tabular-nums">{{ dinero(o.precio) }}</p></div>
            <p v-if="o.descripcion" class="mt-1 text-suave">{{ o.descripcion }}</p>
            <p class="mt-2 text-xs text-suave">{{ o.inscritos }} inscrito(s){{ o.estado === 'INACTIVA' ? ' · ya no se ofrece' : '' }}</p>
          </li>
        </ul>
      </section>
      <section>
        <div class="mb-3 flex flex-wrap items-center gap-2"><h2 class="flex-1 font-titulo text-xl font-semibold">Delegaciones</h2>
          <PcBoton v-if="v.maneja" variante="secundario" icono="edit" @click="abrirDelegaciones">Editar delegaciones</PcBoton></div>
        <p class="mb-3 text-sm text-suave">Cada parroquia que se suma o ciudad donde hay presencia. Sus coordinadores manejan sólo a sus inscritos.</p>
        <PcEmptyState v-if="!v.delegaciones.length" icono="groups" titulo="Sin delegaciones: todos viajan juntos" />
        <ul v-else class="grid gap-3 sm:grid-cols-2">
          <li v-for="d in v.delegaciones" :key="d.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm" :class="d.estado === 'INACTIVA' && 'opacity-60'">
            <p class="font-semibold">{{ d.nombre }}</p>
            <p class="text-suave">{{ [d.parroquia, d.municipio].filter(Boolean).join(' · ') || 'Sin parroquia ni municipio' }}</p>
            <p class="mt-2 text-xs text-suave">{{ d.inscritos }} inscrito(s) · {{ coordinadoresDe(d.id) || 'sin coordinador' }}</p>
          </li>
        </ul>
      </section>
    </div>

    <!-- ---------------------------------------------------------------- equipo -->
    <div v-else-if="ver === 'equipo'">
      <div class="mb-3 flex flex-wrap items-center gap-2"><p class="flex-1 text-sm text-suave">Organizadores, coordinadores de cada delegación y la agencia, si hay.</p>
        <PcBoton v-if="v.maneja" icono="group_add" @click="abrirEquipo(null)">Agregar al equipo</PcBoton></div>
      <ul class="space-y-3">
        <li v-for="e in v.equipo" :key="e.id" class="flex flex-wrap items-center gap-3 rounded-2xl border border-borde bg-superficie p-4 text-sm">
          <div class="min-w-0 flex-1"><p class="font-semibold">{{ e.nombre }}</p>
            <p class="text-suave">{{ FUNCIONES[e.funcion] }}{{ e.delegacion ? ` · ${e.delegacion}` : '' }}</p>
            <p class="text-suave"><a :href="`mailto:${e.correo}`" class="break-all text-acento">{{ e.correo }}</a><template v-if="e.telefono"> · <a :href="`tel:${e.telefono}`" class="text-acento">{{ e.telefono }}</a></template></p></div>
          <PcAccionesWorkflow :acciones="e.acciones" @accion="(a) => accionEquipo(e, a)" :eliminar="{ clave: 'EQUIPO_VIAJE', id: e.id, nombre: e.nombre }" @eliminado="cargar" />
        </li>
      </ul>
    </div>

    <!-- ---------------------------------------------------------------- inscritos -->
    <div v-else-if="ver === 'inscritos'">
      <div class="mb-3 flex flex-wrap items-center gap-2">
        <div class="flex flex-1 flex-wrap gap-2" role="group" aria-label="Filtrar inscripciones">
          <button v-for="f in FILTROS" :key="f.id" type="button" class="min-h-11 rounded-xl border px-3 text-sm" :class="filtro === f.id ? 'border-acento text-acento' : 'border-borde text-suave'" @click="filtro = f.id">{{ f.nombre }}</button>
        </div>
        <PcBoton v-if="v.puede_inscribir" icono="person_add" @click="abrirInscribir">Inscribir</PcBoton>
      </div>
      <PcEmptyState v-if="!listaInscritos.length" icono="how_to_reg" titulo="No hay inscripciones" />
      <ul v-else class="space-y-3">
        <li v-for="i in listaInscritos" :key="i.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
          <div class="flex flex-wrap items-start gap-2">
            <h3 class="min-w-0 flex-1 font-semibold">{{ i.nombre }}</h3>
            <PcEstadoBadge :texto="i.estado_descripcion" :tono="i.estado_tono" />
          </div>
          <p class="mt-1">{{ i.opcion }} · {{ dinero(i.precio) }}{{ i.delegacion ? ` · ${i.delegacion}` : '' }}</p>
          <p class="text-suave"><a v-if="i.celular" :href="`tel:${i.celular}`" class="text-acento">{{ i.celular }}</a><template v-if="i.celular && i.correo"> · </template>
            <a v-if="i.correo" :href="`mailto:${i.correo}`" class="break-all text-acento">{{ i.correo }}</a></p>
          <p class="text-xs text-suave">{{ i.canal === 'LINEA' ? 'Desde la página' : 'Inscrito por el equipo' }}{{ i.parroquia_origen ? ` · ${i.parroquia_origen}` : '' }}
            · código {{ i.codigo }}{{ i.estado === 'INSCRITA' && !i.tiene_cuenta ? ' · sin cuenta' : '' }}</p>
          <p v-if="i.motivo" class="mt-1 text-peligro">{{ i.motivo }}</p>
          <div v-if="i.acciones.length" class="mt-3 flex justify-end"><PcAccionesWorkflow :acciones="i.acciones" @accion="(a) => accionInscripcion(i, a)" :eliminar="{ clave: 'INSCRIPCIONES_VIAJE', id: i.id, nombre: i.nombre }" @eliminado="cargar" /></div>
        </li>
      </ul>
    </div>

    <!-- ---------------------------------------------------------------- pagos y cuentas -->
    <PcViajePreparacion v-else-if="ver === 'preparacion' && prep" :p="prep" :id-viaje="v.id" @cambio="cargar" />
    <PcViajeLogistica v-else-if="ver === 'logistica' && log" :l="log" :id-viaje="v.id" @cambio="cargar" />
    <PcViajeApoyos v-else-if="ver === 'apoyos' && apo" :a="apo" :id-viaje="v.id" @cambio="cargar" />
    <PcViajePagos v-else-if="ver === 'pagos' && fin" :f="fin" :id-viaje="v.id" @cambio="cargar" />
    <PcViajeCuentas v-else-if="ver === 'cuentas' && fin" :f="fin" :id-viaje="v.id" :monedas="parametros.monedas ?? []" @cambio="cargar" />

    <!-- ---------------------------------------------------------------- servicio -->
    <PcServicioViaje v-else-if="ver === 'servicio' && v.servicio" :s="v.servicio" :meses-cierre="tarifa.meses_cierre" @cambio="cargar" />
  </template>

  <PcViajeForm v-model="dialogoViaje" :viaje="v" :parametros="parametros" @guardado="cargar" />

  <!-- destinos -->
  <PcDialog v-model="dialogoDestinos" titulo="Destinos del viaje" descripcion="En orden de visita. En Bolivia elija el municipio; afuera, escriba la ciudad." ancho="amplio" formulario>
    <form id="form-destinos" class="space-y-4" @submit.prevent="guardarParte('DESTINOS', { destinos: destinos.map(limpiarDestino) }, () => (dialogoDestinos = false))">
      <fieldset v-for="(d, i) in destinos" :key="d.k" class="space-y-3 rounded-2xl border border-borde p-4">
        <legend class="flex items-center gap-2 px-1 text-sm font-semibold">Destino {{ i + 1 }}
          <button v-if="destinos.length > 1" type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar el destino ${i + 1}`" @click="destinos.splice(i, 1)"><PcIcono nombre="delete" :tamano="18" /></button></legend>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcSelect v-model="d.id_pais" etiqueta="País" :opciones="parametros.paises ?? []" :limpiable="false" requerido />
          <PcSelectTerritorio v-if="esNacional(d.id_pais)" v-model="d.id_territorio" :iniciales="d.territorio ? [d.territorio] : []" requerido />
          <PcInput v-else v-model="d.ciudad" etiqueta="Ciudad" requerido />
        </div>
        <PcInput v-model="d.lugar" etiqueta="Lugar o santuario" requerido />
        <div class="grid gap-4 sm:grid-cols-2">
          <PcFecha v-model="d.llegada" etiqueta="Llegada" :minimo="f(v.fecha_salida)" :maximo="d.salida || f(v.fecha_regreso)" ayuda="Opcional" />
          <PcFecha v-model="d.salida" etiqueta="Salida" :minimo="d.llegada || f(v.fecha_salida)" :maximo="f(v.fecha_regreso)" ayuda="Opcional" />
        </div>
        <PcTextarea v-model="d.descripcion" etiqueta="Detalle" :largo="1000" :filas="2" />
      </fieldset>
      <PcBoton v-if="destinos.length < 20" variante="secundario" icono="add" @click="destinos.push(nuevoDestino())">Agregar destino</PcBoton>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="destinos = [nuevoDestino()]" />
      <PcBoton variante="secundario" @click="dialogoDestinos = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-destinos" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <!-- itinerario -->
  <PcDialog v-model="dialogoItinerario" titulo="Itinerario" :descripcion="`Del ${dmy(v?.fecha_salida)} al ${dmy(v?.fecha_regreso)}`" ancho="amplio" formulario>
    <form id="form-itinerario" class="space-y-4" @submit.prevent="guardarParte('ITINERARIO', { itinerario }, () => (dialogoItinerario = false))">
      <fieldset v-for="(a, i) in itinerario" :key="a.k" class="space-y-3 rounded-2xl border border-borde p-4">
        <legend class="flex items-center gap-2 px-1 text-sm font-semibold">Actividad {{ i + 1 }}
          <button type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar la actividad ${i + 1}`" @click="itinerario.splice(i, 1)"><PcIcono nombre="delete" :tamano="18" /></button></legend>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcFecha v-model="a.fecha" etiqueta="Día" :minimo="f(v.fecha_salida)" :maximo="f(v.fecha_regreso)" requerido />
          <PcSelect v-model="a.id_destino" etiqueta="Destino" :opciones="v.destinos.map((d) => ({ id: d.id, nombre: d.lugar }))" :buscable="false" ayuda="Opcional" />
        </div>
        <PcInput v-model="a.titulo" etiqueta="Qué se hace" ayuda="Por ejemplo, Misa de envío, Traslado a Puno, Visita al santuario" requerido />
        <PcTextarea v-model="a.descripcion" etiqueta="Detalle" :largo="2000" :filas="2" />
      </fieldset>
      <PcBoton v-if="itinerario.length < 300" variante="secundario" icono="add" @click="itinerario.push(nuevaActividad())">Agregar actividad</PcBoton>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="itinerario = []" />
      <PcBoton variante="secundario" @click="dialogoItinerario = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-itinerario" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <!-- opciones de precio -->
  <PcDialog v-model="dialogoOpciones" titulo="Opciones de precio" :descripcion="`Precios en ${v?.moneda}. Una opción que ya eligió alguien deja de ofrecerse en vez de borrarse.`" ancho="amplio" formulario>
    <form id="form-opciones" class="space-y-4" @submit.prevent="guardarParte('OPCIONES', { opciones }, () => (dialogoOpciones = false))">
      <fieldset v-for="(o, i) in opciones" :key="o.k" class="space-y-3 rounded-2xl border border-borde p-4">
        <legend class="flex items-center gap-2 px-1 text-sm font-semibold">Opción {{ i + 1 }}
          <button v-if="opciones.length > 1" type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar la opción ${i + 1}`" @click="opciones.splice(i, 1)"><PcIcono nombre="delete" :tamano="18" /></button></legend>
        <div class="grid gap-4 sm:grid-cols-3">
          <PcInput v-model="o.nombre" class="sm:col-span-2" etiqueta="Nombre" ayuda="Por ejemplo, Habitación doble, Niños, Sin pasaje aéreo" requerido />
          <PcInput v-model="o.precio" :etiqueta="`Precio (${v.moneda})`" modo-entrada="decimal" patron="^[0-9]{1,9}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
        </div>
        <PcTextarea v-model="o.descripcion" etiqueta="Qué incluye" :largo="500" :filas="2" />
      </fieldset>
      <PcBoton v-if="opciones.length < 20" variante="secundario" icono="add" @click="opciones.push(nuevaOpcion())">Agregar opción</PcBoton>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="opciones = [nuevaOpcion()]" />
      <PcBoton variante="secundario" @click="dialogoOpciones = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-opciones" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <!-- delegaciones -->
  <PcDialog v-model="dialogoDelegaciones" titulo="Delegaciones" descripcion="Una parroquia del sistema que se suma o una ciudad donde hay presencia." ancho="amplio" formulario>
    <form id="form-delegaciones" class="space-y-4" @submit.prevent="guardarParte('DELEGACIONES', { delegaciones }, () => (dialogoDelegaciones = false))">
      <fieldset v-for="(d, i) in delegaciones" :key="d.k" class="space-y-3 rounded-2xl border border-borde p-4">
        <legend class="flex items-center gap-2 px-1 text-sm font-semibold">Delegación {{ i + 1 }}
          <button type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar la delegación ${i + 1}`" @click="delegaciones.splice(i, 1)"><PcIcono nombre="delete" :tamano="18" /></button></legend>
        <PcInput v-model="d.nombre" etiqueta="Nombre" ayuda="Por ejemplo, Parroquia San José o Delegación Cochabamba" requerido />
        <div class="grid gap-4 sm:grid-cols-2">
          <PcSelect v-model="d.id_parroquia_ref" etiqueta="Parroquia del sistema" :buscar="buscarParroquias" :iniciales="d.parroquia ? [d.parroquia] : []" ayuda="Opcional" />
          <PcSelectTerritorio v-model="d.id_territorio" :iniciales="d.territorio ? [d.territorio] : []" />
        </div>
      </fieldset>
      <PcBoton v-if="delegaciones.length < 100" variante="secundario" icono="add" @click="delegaciones.push(nuevaDelegacion())">Agregar delegación</PcBoton>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="delegaciones = []" />
      <PcBoton variante="secundario" @click="dialogoDelegaciones = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-delegaciones" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <!-- equipo -->
  <PcDialog v-model="dialogoEquipo" :titulo="formEquipo.id ? 'Cambiar en el equipo' : 'Agregar al equipo'" formulario>
    <form id="form-equipo" class="space-y-4" @submit.prevent="guardarEquipo">
      <template v-if="!formEquipo.id">
        <div class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Quién">
          <button v-for="m in [{ id: 'EXISTENTE', n: 'Ya tiene acceso' }, { id: 'NUEVO', n: 'Persona nueva' }]" :key="m.id" type="button" role="radio" :aria-checked="formEquipo.modo === m.id"
                  class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium" :class="formEquipo.modo === m.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="formEquipo.modo = m.id">{{ m.n }}</button>
        </div>
        <PcSelect v-if="formEquipo.modo === 'EXISTENTE'" v-model="formEquipo.id_usuario" etiqueta="Usuario" :opciones="parametros.usuarios ?? []" requerido />
        <template v-else>
          <div class="grid gap-4 sm:grid-cols-2">
            <PcInput v-model="formEquipo.nombres" etiqueta="Nombres" requerido />
            <PcInput v-model="formEquipo.apellidos" etiqueta="Apellidos" requerido />
          </div>
          <div class="grid gap-4 sm:grid-cols-2">
            <PcInput v-model="formEquipo.correo" etiqueta="Correo" tipo="email" ayuda="Ahí recibe su acceso" requerido />
            <PcInput v-model="formEquipo.telefono" etiqueta="Celular" tipo="tel" ayuda="Opcional" />
          </div>
        </template>
      </template>
      <PcSelect v-model="formEquipo.funcion" etiqueta="Función" :opciones="Object.entries(FUNCIONES).map(([id, nombre]) => ({ id, nombre }))" :buscable="false" :limpiable="false" requerido />
      <PcSelect v-if="formEquipo.funcion === 'COORDINADOR'" v-model="formEquipo.id_delegacion" etiqueta="Delegación que coordina" :opciones="delegacionesActivas" :buscable="false" requerido />
      <p class="text-xs text-suave">{{ AYUDA_FUNCION[formEquipo.funcion] }}</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarEquipo" />
      <PcBoton variante="secundario" @click="dialogoEquipo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-equipo" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <!-- inscribir -->
  <PcDialog v-model="dialogoInscribir" titulo="Inscribir" ancho="amplio" formulario>
    <form id="form-inscribir" class="space-y-4" @submit.prevent="inscribir">
      <div class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Quién">
        <button v-for="m in [{ id: 'REGISTRO', n: 'Del registro' }, { id: 'NUEVO', n: 'Con sus datos' }]" :key="m.id" type="button" role="radio" :aria-checked="formIns.modo === m.id"
                class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium" :class="formIns.modo === m.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="formIns.modo = m.id">{{ m.n }}</button>
      </div>
      <template v-if="formIns.modo === 'REGISTRO'">
        <PcPersonaPicker v-model="formIns.id_persona" etiqueta="Persona" requerido @persona="(p) => llenarDesdeFeligres(formIns, p, { correo: 'correo' })" />
        <PcInput v-model="formIns.correo" etiqueta="Correo" tipo="email" ayuda="Ahí recibe su cuenta; si cambia, se actualiza en el registro" />
        <PcSelect v-model="formIns.id_parroquia_origen" etiqueta="Su parroquia" :buscar="buscarParroquias" ayuda="Opcional: si usa el sistema, también queda registrada allí" />
      </template>
      <PcDatosViajero v-else v-model="formIns" :tipos-documento="parametros.tipos_documento ?? []" :buscar-parroquias="buscarParroquias" />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="formIns.id_opcion" etiqueta="Opción de precio" :opciones="opcionesActivas" :buscable="false" requerido />
        <PcSelect v-if="delegacionesParaInscribir.length" v-model="formIns.id_delegacion" etiqueta="Delegación" :opciones="delegacionesParaInscribir" :buscable="false" requerido />
      </div>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarInscribir" />
      <PcBoton variante="secundario" @click="dialogoInscribir = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-inscribir" :cargando="guardando">Inscribir</PcBoton>
    </template>
  </PcDialog>

  <!-- cambiar opción o delegación -->
  <PcDialog v-model="dialogoCambio" titulo="Cambiar opción o delegación" :descripcion="cambiando?.nombre" formulario>
    <form id="form-cambio" class="space-y-4" @submit.prevent="enviar('/peregrinaciones/inscripciones', { id: cambiando.id, transaccion: 'CAMBIAR_INSCRIPCION', id_opcion: formCambio.id_opcion, id_delegacion: formCambio.id_delegacion }, () => (dialogoCambio = false))">
      <PcSelect v-model="formCambio.id_opcion" etiqueta="Opción de precio" :opciones="opcionesActivas" :buscable="false" requerido />
      <PcSelect v-if="delegacionesParaInscribir.length" v-model="formCambio.id_delegacion" etiqueta="Delegación" :opciones="delegacionesParaInscribir" :buscable="false" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formCambio, { id_opcion: null, id_delegacion: null })" />
      <PcBoton variante="secundario" @click="dialogoCambio = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-cambio" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoMotivo" :titulo="motivoTitulo" formulario>
    <form id="form-motivo" class="space-y-3" @submit.prevent="pendiente(motivo)">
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
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '@/services/api';
import { actualizarFeligres, llenarDesdeFeligres } from '@/services/feligres';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const FUNCIONES = { ORGANIZADOR: 'Organizador', COORDINADOR: 'Coordinador de delegación', AGENCIA: 'Agencia de viajes' };
const AYUDA_FUNCION = {
  ORGANIZADOR: 'Maneja todo el viaje: datos, equipo e inscripciones.',
  COORDINADOR: 'Ve, inscribe y acepta sólo a los de su delegación.',
  AGENCIA: 'Consulta el viaje y la lista de inscritos.',
};
const FILTROS = [{ id: 'PREINSCRITA', nombre: 'Por aceptar' }, { id: 'INSCRITA', nombre: 'Inscritos' }, { id: 'TODAS', nombre: 'Todas' }];

const route = useRoute();
const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const v = ref(null);
const fin = ref(null);
const prep = ref(null);
const apo = ref(null);
const log = ref(null);
const parametros = ref({});
const parametrosListos = ref(false);
const ver = ref('resumen');
const filtro = ref('PREINSCRITA');
const dialogoViaje = ref(false);
const dialogoDestinos = ref(false);
const dialogoItinerario = ref(false);
const dialogoOpciones = ref(false);
const dialogoDelegaciones = ref(false);
const dialogoEquipo = ref(false);
const dialogoInscribir = ref(false);
const dialogoCambio = ref(false);
const dialogoMotivo = ref(false);
const dialogoConfirmar = ref(false);
const destinos = ref([]);
const itinerario = ref([]);
const opciones = ref([]);
const delegaciones = ref([]);
const formEquipo = reactive({});
const formIns = reactive({});
const formCambio = reactive({});
const cambiando = ref(null);
const motivo = ref('');
const motivoTitulo = ref('');
const motivoAyuda = ref('');
const pendiente = ref(() => {});
const confirmacion = ref(null);
let clave = 0;

const f = (x) => (x ? String(x).slice(0, 10) : '');
const dmy = (x) => f(x).split('-').reverse().join('/');
const fechaLarga = (x) => new Date(`${f(x)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' });
const rango = (a, b) => (a && b ? ` · del ${dmy(a)} al ${dmy(b)}` : a ? ` · desde el ${dmy(a)}` : b ? ` · hasta el ${dmy(b)}` : '');
const num = (x) => Number(x ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dinero = (x) => `${v.value?.moneda ?? ''} ${num(x)}`;
const tarifa = computed(() => parametros.value.tarifa ?? {});
const enlacePublico = computed(() => `${window.location.origin}/peregrinacion/${v.value?.codigo}`);
const inscritos = computed(() => (v.value?.inscripciones ?? []).filter((i) => i.estado === 'INSCRITA'));
const listaInscritos = computed(() => (v.value?.inscripciones ?? []).filter((i) => filtro.value === 'TODAS' || i.estado === filtro.value));
const pestanas = computed(() => [
  { id: 'resumen', nombre: 'Resumen' },
  { id: 'ruta', nombre: 'Destinos e itinerario' },
  { id: 'precios', nombre: 'Precios y delegaciones' },
  { id: 'equipo', nombre: 'Equipo' },
  { id: 'inscritos', nombre: 'Inscritos', contador: (v.value?.inscripciones ?? []).filter((i) => i.estado === 'PREINSCRITA').length },
  ...(log.value ? [{ id: 'logistica', nombre: 'Logística' }] : []),
  ...(prep.value ? [{ id: 'preparacion', nombre: 'Preparación', contador: prep.value.inscritos.reduce((n, i) => n + i.documentos.filter((d) => d.estado === 'ENVIADO').length, 0) }] : []),
  ...(fin.value ? [{ id: 'pagos', nombre: 'Pagos', contador: fin.value.pagos.filter((g) => g.estado === 'ENVIADO').length }, { id: 'cuentas', nombre: 'Cuentas' }] : []),
  ...(apo.value ? [{ id: 'apoyos', nombre: 'Apoyos', contador: apo.value.aportes.filter((x) => x.estado === 'ENVIADO' || x.excedente_destino === 'PENDIENTE').length
    + apo.value.actividades.reduce((n, x) => n + x.registros.filter((y) => y.estado === 'DECLARADO').length, 0) }] : []),
  ...(v.value?.servicio ? [{ id: 'servicio', nombre: 'Servicio', contador: v.value.servicio.cargos.filter((k) => k.estado === 'PENDIENTE').length }] : []),
]);
const itinerarioPorDia = computed(() => {
  const grupos = new Map();
  for (const a of v.value?.itinerario ?? []) {
    const k = f(a.fecha);
    if (!grupos.has(k)) grupos.set(k, { fecha: k, actividades: [] });
    grupos.get(k).actividades.push(a);
  }
  return [...grupos.values()];
});
const delegacionesActivas = computed(() => (v.value?.delegaciones ?? []).filter((d) => d.estado === 'ACTIVA').map((d) => ({ id: d.id, nombre: d.nombre })));
const delegacionesParaInscribir = computed(() => (v.value?.maneja ? delegacionesActivas.value : delegacionesActivas.value.filter((d) => v.value.mis_delegaciones.includes(d.id))));
const opcionesActivas = computed(() => (v.value?.opciones ?? []).filter((o) => o.estado === 'ACTIVA').map((o) => ({ id: o.id, nombre: o.nombre, descripcion: dinero(o.precio) })));
const coordinadoresDe = (idDel) => (v.value?.equipo ?? []).filter((e) => e.id_delegacion === idDel).map((e) => e.nombre).join(', ');
const esNacional = (idPais) => (parametros.value.paises ?? []).find((p) => p.id === idPais)?.atributos?.nacional === true;

const cargar = async () => {
  v.value = await api.get(`/peregrinaciones/${route.params.id}`);
  const ruta = `/peregrinaciones/${route.params.id}`;
  const opcional = (parte) => api.get(`${ruta}/${parte}`).catch(() => null);
  const definitiva = v.value.suspension === 'DEFINITIVA';
  const sinFinanzas = definitiva || v.value.mi_rol === 'AGENCIA';
  [log.value, fin.value, prep.value, apo.value] = await Promise.all([
    definitiva ? null : opcional('logistica'),
    sinFinanzas ? null : opcional('finanzas'),
    sinFinanzas ? null : opcional('preparacion'),
    sinFinanzas ? null : opcional('apoyos'),
  ]);
};
const enviar = (ruta, datos, cerrar) => ejecutarGuardado(async () => {
  const r = await api.post(ruta, datos);
  await cargar();
  toasts.exito(r.mensaje);
  if (r.clave_temporal) toasts.exito(`Contraseña temporal: ${r.clave_temporal}`);
  await cerrar?.();
});
const guardarParte = (parte, datos, cerrar) => enviar('/peregrinaciones', { id: v.value.id, transaccion: 'EDITAR_VIAJE', parte, ...datos }, cerrar);
const copiar = async () => { try { await navigator.clipboard.writeText(enlacePublico.value); toasts.exito('Enlace copiado'); } catch { toasts.error('No se pudo copiar'); } };
const buscarParroquias = async (texto) => (await api.get(`/peregrinaciones/parroquias?buscar=${encodeURIComponent(texto)}`)).datos;

const pedirMotivo = (titulo, ayuda, accion) => { motivoTitulo.value = titulo; motivoAyuda.value = ayuda; motivo.value = ''; pendiente.value = accion; dialogoMotivo.value = true; };
const confirmar = (titulo, texto, boton, accion) => { confirmacion.value = { titulo, texto, boton, accion }; dialogoConfirmar.value = true; };
const cerrarConfirmar = () => { dialogoConfirmar.value = false; };

// ---------------------------------------------------------------- viaje
const TEXTOS = {
  ABRIR_INSCRIPCIONES: ['Abrir inscripciones', 'Se reciben inscripciones desde la página y el equipo puede inscribir. Desde la primera apertura corre el servicio del viaje.'],
  CERRAR_INSCRIPCIONES: ['Cerrar inscripciones', 'La página deja de recibir inscripciones. El equipo todavía puede inscribir.'],
  FINALIZAR_VIAJE: ['Finalizar el viaje', `El viaje queda como finalizado. El servicio sigue el mes de cierre para terminar las cuentas.`],
};
const accionViaje = (a) => {
  if (a.transaccion === 'EDITAR_VIAJE') { dialogoViaje.value = true; return; }
  if (a.transaccion === 'CANCELAR_VIAJE') {
    pedirMotivo('Cancelar el viaje', 'Las inscripciones por aceptar se rechazan y el viaje deja de mostrarse.', (m) => enviar('/peregrinaciones', { id: v.value.id, transaccion: a.transaccion, motivo: m }, () => (dialogoMotivo.value = false)));
    return;
  }
  const [titulo, texto] = TEXTOS[a.transaccion];
  confirmar(titulo, texto, titulo, () => enviar('/peregrinaciones', { id: v.value.id, transaccion: a.transaccion }, cerrarConfirmar));
};

const nuevoDestino = () => ({ k: ++clave, id: null, id_pais: (parametros.value.paises ?? []).find((p) => p.atributos?.nacional)?.id ?? null, id_territorio: null, territorio: null, ciudad: '', lugar: '', llegada: '', salida: '', descripcion: '' });
const abrirDestinos = () => {
  destinos.value = v.value.destinos.length ? v.value.destinos.map((d) => ({ k: ++clave, id: d.id, id_pais: d.id_pais, id_territorio: d.id_territorio, territorio: d.id_territorio ? { id: d.id_territorio, nombre: d.ciudad } : null,
    ciudad: d.nacional ? '' : d.ciudad, lugar: d.lugar, llegada: f(d.llegada), salida: f(d.salida), descripcion: d.descripcion ?? '' })) : [nuevoDestino()];
  dialogoDestinos.value = true;
};
const limpiarDestino = (d) => ({ id: d.id, id_pais: d.id_pais, id_territorio: esNacional(d.id_pais) ? d.id_territorio : null, ciudad: esNacional(d.id_pais) ? null : d.ciudad,
  lugar: d.lugar, llegada: d.llegada, salida: d.salida, descripcion: d.descripcion });

const nuevaActividad = () => ({ k: ++clave, fecha: itinerario.value.at(-1)?.fecha || f(v.value.fecha_salida), titulo: '', descripcion: '', id_destino: null });
const abrirItinerario = () => {
  itinerario.value = v.value.itinerario.map((a) => ({ k: ++clave, fecha: f(a.fecha), titulo: a.titulo, descripcion: a.descripcion ?? '', id_destino: a.id_destino }));
  if (!itinerario.value.length) itinerario.value.push(nuevaActividad());
  dialogoItinerario.value = true;
};

const nuevaOpcion = () => ({ k: ++clave, id: null, nombre: '', precio: '', descripcion: '' });
const abrirOpciones = () => {
  const activas = v.value.opciones.filter((o) => o.estado === 'ACTIVA');
  opciones.value = activas.length ? activas.map((o) => ({ k: ++clave, id: o.id, nombre: o.nombre, precio: String(Number(o.precio)), descripcion: o.descripcion ?? '' })) : [nuevaOpcion()];
  dialogoOpciones.value = true;
};

const nuevaDelegacion = () => ({ k: ++clave, id: null, nombre: '', id_parroquia_ref: null, parroquia: null, id_territorio: null, territorio: null });
const abrirDelegaciones = () => {
  delegaciones.value = v.value.delegaciones.filter((d) => d.estado === 'ACTIVA').map((d) => ({ k: ++clave, id: d.id, nombre: d.nombre,
    id_parroquia_ref: d.id_parroquia_ref, parroquia: d.id_parroquia_ref ? { id: d.id_parroquia_ref, nombre: d.parroquia } : null,
    id_territorio: d.id_territorio, territorio: d.id_territorio ? { id: d.id_territorio, nombre: d.municipio } : null }));
  if (!delegaciones.value.length) delegaciones.value.push(nuevaDelegacion());
  dialogoDelegaciones.value = true;
};

// ---------------------------------------------------------------- equipo
const limpiarEquipo = () => Object.assign(formEquipo, { modo: 'EXISTENTE', id_usuario: null, nombres: '', apellidos: '', correo: '', telefono: '', funcion: 'COORDINADOR', id_delegacion: null }, formEquipo.id ? { modo: null } : {});
const abrirEquipo = (e) => {
  Object.assign(formEquipo, { id: e?.id ?? null });
  limpiarEquipo();
  if (e) Object.assign(formEquipo, { funcion: e.funcion, id_delegacion: e.id_delegacion });
  else if (!delegacionesActivas.value.length) formEquipo.funcion = 'ORGANIZADOR';
  dialogoEquipo.value = true;
};
const guardarEquipo = () => {
  const base = { id: formEquipo.id, id_viaje: v.value.id, funcion: formEquipo.funcion, id_delegacion: formEquipo.funcion === 'COORDINADOR' ? formEquipo.id_delegacion : null };
  const datos = formEquipo.id ? { ...base, transaccion: 'CAMBIAR_EQUIPO' }
    : formEquipo.modo === 'EXISTENTE' ? { ...base, transaccion: 'AGREGAR_EQUIPO', id_usuario: formEquipo.id_usuario }
      : { ...base, transaccion: 'AGREGAR_EQUIPO', nombres: formEquipo.nombres, apellidos: formEquipo.apellidos, correo: formEquipo.correo, telefono: formEquipo.telefono };
  enviar('/peregrinaciones/equipo', datos, () => (dialogoEquipo.value = false));
};
const accionEquipo = (e, a) => {
  if (a.transaccion === 'CAMBIAR_EQUIPO') abrirEquipo(e);
  else confirmar('Retirar del equipo', `${e.nombre} deja de trabajar en este viaje.`, 'Retirar', () => enviar('/peregrinaciones/equipo', { id: e.id, transaccion: a.transaccion }, cerrarConfirmar));
};

// ---------------------------------------------------------------- inscripciones
const limpiarInscribir = () => Object.assign(formIns, {
  modo: formIns.modo ?? 'REGISTRO', id_persona: null, correo: '', id_parroquia_origen: null, nombres: '', primer_apellido: '', segundo_apellido: '',
  tipo_documento: (parametros.value.tipos_documento ?? []).find((t) => t.codigo === 'CI_NACIONAL')?.id ?? null, documento: '', complemento: '', fecha_nacimiento: '', celular: '',
  id_opcion: opcionesActivas.value.length === 1 ? opcionesActivas.value[0].id : null, id_delegacion: delegacionesParaInscribir.value.length === 1 ? delegacionesParaInscribir.value[0].id : null,
});
const abrirInscribir = () => { formIns.modo = 'REGISTRO'; limpiarInscribir(); dialogoInscribir.value = true; };
const inscribir = () => {
  const { modo, ...resto } = formIns;
  const datos = modo === 'REGISTRO'
    ? { id_persona: resto.id_persona, correo: resto.correo, id_parroquia_origen: resto.id_parroquia_origen, id_opcion: resto.id_opcion, id_delegacion: resto.id_delegacion }
    : { ...resto, id_persona: null };
  enviar('/peregrinaciones/inscripciones', { ...datos, id_viaje: v.value.id, transaccion: 'INSCRIBIR' }, async () => {
    dialogoInscribir.value = false;
    if (modo !== 'REGISTRO') return;
    const aviso = await actualizarFeligres(datos.id_persona, { correo: datos.correo });
    if (aviso) toasts.exito(aviso);
  });
};
const accionInscripcion = (i, a) => {
  const ir = (extra, cerrar) => enviar('/peregrinaciones/inscripciones', { id: i.id, transaccion: a.transaccion, ...extra }, cerrar);
  if (a.transaccion === 'ACEPTAR_INSCRIPCION') {
    confirmar('Aceptar la inscripción', `${i.nombre} queda inscrito: entra al registro${i.parroquia_origen ? ` y al de ${i.parroquia_origen}` : ''} y recibe por correo su acceso para seguir el viaje.`, 'Aceptar', () => ir({}, cerrarConfirmar));
  } else if (a.transaccion === 'RECHAZAR_INSCRIPCION') {
    pedirMotivo('Rechazar', 'La persona recibe el motivo por correo.', (m) => ir({ motivo: m }, () => (dialogoMotivo.value = false)));
  } else if (a.transaccion === 'RETIRAR_INSCRIPCION') {
    pedirMotivo('Retirar del viaje', 'Deja de contar como participante desde hoy.', (m) => ir({ motivo: m }, () => (dialogoMotivo.value = false)));
  } else {
    cambiando.value = i;
    Object.assign(formCambio, { id_opcion: i.id_opcion, id_delegacion: i.id_delegacion });
    dialogoCambio.value = true;
  }
};

onMounted(() => ejecutar(async () => {
  const [p] = await Promise.all([api.get('/peregrinaciones/parametros'), cargar()]);
  parametros.value = p;
  parametrosListos.value = true;
  if (v.value.suspension === 'DEFINITIVA') return;
  if (v.value.inscripciones.some((i) => i.estado === 'PREINSCRITA')) filtro.value = 'PREINSCRITA';
  else filtro.value = 'INSCRITA';
}));
</script>
