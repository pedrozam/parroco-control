<template>
  <PcPageHeader titulo="Página web" descripcion="La página pública de la parroquia, sus avisos y las solicitudes que llegan desde ella">
    <a v-if="datos" :href="`/p/${datos.pagina.slug}`" target="_blank" rel="noopener"
       class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-borde px-4 text-sm font-semibold transition hover:bg-hover">
      <PcIcono nombre="open_in_new" :tamano="18" />Ver la página</a>
  </PcPageHeader>

  <PcSkeleton v-if="!datos" class="h-64" />
  <template v-else>
    <div v-if="pestanas.length > 1" class="mb-5 flex overflow-x-auto rounded-xl border border-borde p-1 sm:w-fit" role="tablist" aria-label="Secciones">
      <button v-for="t in pestanas" :key="t.id" type="button" role="tab" :aria-selected="ver === t.id" class="min-h-9 shrink-0 flex-1 rounded-lg px-4 text-sm font-medium whitespace-nowrap"
              :class="ver === t.id ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" @click="ver = t.id">
        {{ t.nombre }}<span v-if="t.contador" class="ml-1.5 rounded-full bg-alerta/20 px-1.5 text-xs text-alerta">{{ t.contador }}</span>
      </button>
    </div>

    <!-- ---------------------------------------------------------------- página -->
    <div v-if="ver === 'pagina'" class="grid gap-4 lg:grid-cols-2">
      <p v-if="!datos.modulo" class="rounded-2xl border border-borde bg-superficie p-4 text-sm text-suave lg:col-span-2">
        Su parroquia tiene la ficha básica: dirección, contacto, templos y horarios de misa. Con el módulo <b class="text-texto">Página web parroquial</b>
        se agregan los colores, la presentación, las redes sociales, los avisos, las donaciones con QR, las actividades y las solicitudes de sacramento.
        Se agrega desde <RouterLink to="/parroquia/suscripcion" class="text-acento">Suscripción</RouterLink>.
      </p>

      <section class="rounded-2xl border border-borde bg-superficie p-4">
        <div class="mb-3 flex items-start justify-between gap-3">
          <h2 class="font-titulo text-lg font-semibold">Dirección{{ datos.modulo ? ' y colores' : '' }}</h2>
          <PcBoton v-if="puedeEditar" variante="secundario" icono="edit" @click="abrir('general')">Editar</PcBoton>
        </div>
        <p class="text-sm break-all"><a :href="`/p/${datos.pagina.slug}`" target="_blank" rel="noopener" class="text-acento">{{ origen }}/p/{{ datos.pagina.slug }}</a></p>
        <label class="mt-3 flex items-start gap-3 text-sm">
          <input type="checkbox" class="mt-0.5 size-5 shrink-0 accent-acento" :checked="datos.pagina.en_directorio" :disabled="!puedeEditar || guardandoDirectorio"
                 @change="cambiarDirectorio($event.target.checked)" />
          <span>Aparecer en el directorio de parroquias del portal<span class="block text-suave">Quien busque su parroquia en <RouterLink to="/parroquias" class="text-acento">Parroquias</RouterLink> llega a esta página. Sin marcar, la página sigue disponible con su enlace.</span></span>
        </label>
        <template v-if="datos.modulo">
          <p class="mt-3 flex items-center gap-2 text-sm"><span class="flex overflow-hidden rounded-md border border-borde">
            <span class="size-5" :style="{ background: paletaActual?.atributos.oscuro.acento }" /><span class="size-5" :style="{ background: paletaActual?.atributos.claro.acento }" /></span>
            {{ paletaActual?.nombre ?? 'Sin colores elegidos' }}</p>
          <p class="mt-3 text-sm whitespace-pre-line text-suave">{{ datos.pagina.presentacion || 'Sin presentación' }}</p>
        </template>
        <dl class="mt-4 grid gap-1 border-t border-borde pt-3 text-sm">
          <div class="flex gap-2"><dt class="text-suave">Dirección:</dt><dd>{{ datos.parroquia.direccion || '—' }}</dd></div>
          <div class="flex gap-2"><dt class="text-suave">Teléfono:</dt><dd>{{ datos.parroquia.telefono || '—' }}</dd></div>
          <div class="flex gap-2"><dt class="text-suave">Correo:</dt><dd class="break-all">{{ datos.parroquia.correo || '—' }}</dd></div>
        </dl>
        <p class="mt-2 text-xs text-suave">Estos datos, los templos y los horarios de misa se toman de lo que ya está en el sistema
          (<RouterLink to="/parroquia/templos" class="text-acento">Templos</RouterLink>, <RouterLink to="/misas/horarios" class="text-acento">Horarios de misa</RouterLink>).</p>
      </section>

      <template v-if="datos.modulo">
        <section class="rounded-2xl border border-borde bg-superficie p-4">
          <div class="mb-3 flex items-start justify-between gap-3">
            <h2 class="font-titulo text-lg font-semibold">Redes sociales</h2>
            <PcBoton v-if="puedeEditar" variante="secundario" icono="edit" @click="abrir('redes')">Editar</PcBoton>
          </div>
          <ul v-if="datos.redes.length" class="space-y-1 text-sm">
            <li v-for="r in datos.redes" :key="r.tipo" class="flex items-center gap-2 break-all"><PcRedIcono :codigo="codigoRed(r.tipo)" :tamano="18" color />
              <span><span class="text-suave">{{ r.cuenta || nombreRed(r.tipo) }}:</span> {{ r.url }}</span></li>
          </ul>
          <p v-else class="text-sm text-suave">Sin redes sociales</p>
        </section>

        <section class="rounded-2xl border border-borde bg-superficie p-4">
          <div class="mb-3 flex items-start justify-between gap-3">
            <h2 class="font-titulo text-lg font-semibold">Horario de oficina</h2>
            <PcBoton v-if="puedeEditar" variante="secundario" icono="edit" @click="abrir('oficina')">Editar</PcBoton>
          </div>
          <ul v-if="datos.oficina.length" class="space-y-1 text-sm">
            <li v-for="(o, i) in datos.oficina" :key="i">{{ nombreDia(o.dia) }} · {{ o.desde }} a {{ o.hasta }}</li>
          </ul>
          <p v-else class="text-sm text-suave">Sin horario de oficina</p>
        </section>

        <section class="rounded-2xl border border-borde bg-superficie p-4">
          <div class="mb-3 flex items-start justify-between gap-3">
            <h2 class="font-titulo text-lg font-semibold">Donaciones</h2>
            <PcBoton v-if="puedeEditar" variante="secundario" icono="edit" @click="abrir('donaciones')">Editar</PcBoton>
          </div>
          <ul v-if="datos.donaciones.length" class="space-y-1 text-sm">
            <li v-for="c in cuentasElegidas" :key="c.id">{{ c.nombre }} <span class="text-suave">· {{ c.descripcion }}</span></li>
          </ul>
          <p v-else class="text-sm text-suave">No se muestran cuentas para donaciones</p>
          <p class="mt-2 text-xs text-suave">Se eligen de las cuentas de banco de <RouterLink to="/contabilidad/cuentas" class="text-acento">Contabilidad</RouterLink>, que deben tener su QR.</p>
        </section>

        <section class="rounded-2xl border border-borde bg-superficie p-4 lg:col-span-2">
          <div class="mb-3 flex items-start justify-between gap-3">
            <div>
              <h2 class="font-titulo text-lg font-semibold">Pedidos en línea</h2>
              <p class="text-sm text-suave">Sacramentos e intenciones de misa que los fieles piden desde la página, eligiendo templo, fecha y hora.</p>
            </div>
            <PcBoton v-if="puedeEditar" variante="secundario" icono="edit" @click="abrirPedidos">Configurar</PcBoton>
          </div>
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <h3 class="mb-1 text-sm font-semibold">Sacramentos</h3>
              <p v-if="!pc.solicitudes" class="text-sm text-suave">No se reciben pedidos de sacramentos.</p>
              <ul v-else class="space-y-1 text-sm">
                <li v-for="s in pc.sacramentos.filter((x) => x.habilitado)" :key="s.id" class="flex justify-between gap-2">
                  <span>{{ s.nombre }}</span><span class="text-suave">de {{ s.dias_min }} a {{ s.dias_max }} días antes</span></li>
              </ul>
            </div>
            <div>
              <h3 class="mb-1 text-sm font-semibold">Intenciones de misa</h3>
              <p v-if="!pc.intenciones" class="text-sm text-suave">No se reciben pedidos de intenciones.</p>
              <template v-else>
                <p class="text-sm">De {{ pc.int_dias_min }} a {{ pc.int_dias_max }} días antes, {{ pc.int_no_programadas ? 'en misas programadas o a otra hora (misa particular)' : 'sólo en misas programadas' }}.</p>
                <p class="mt-1 text-sm text-suave">{{ cuentaOfrenda ? `Ofrenda por QR: ${cuentaOfrenda.nombre}` : 'Ofrenda sólo en la oficina (no hay cuenta con QR elegida).' }}</p>
              </template>
            </div>
          </div>
          <p class="mt-3 text-xs text-suave">La página avisa si el templo ya está ocupado a esa hora (misa, sacramento u otro pedido) y no deja enviar el pedido.
            Las actividades del plan pastoral se publican marcándolas en <RouterLink to="/pastoral" class="text-acento">Plan pastoral</RouterLink>.</p>
        </section>
      </template>
    </div>

    <!-- ---------------------------------------------------------------- fotos de la parroquia -->
    <section v-else-if="ver === 'fotos'">
      <p class="mb-4 text-sm text-suave">Fotos del templo, la fachada o la comunidad. En la página, la portada sale al azar en cada visita y las demás se muestran en «Nuestra parroquia».</p>
      <PcFotosWeb :fotos="datos.fotos ?? []" :limite="datos.limites?.fotos ?? 12" :editable="puedeEditar" vacio="La parroquia todavía no subió fotos" @cambio="cargar" />
    </section>

    <!-- ---------------------------------------------------------------- galerías de eventos -->
    <div v-else-if="ver === 'galerias'">
      <div class="mb-3 flex flex-wrap items-center gap-2">
        <p class="min-w-0 flex-1 text-sm text-suave">Fotos de cada evento, publicadas por el tiempo que elija (hasta un año). Treinta días después de terminar o retirarse, sus fotos se borran.</p>
        <PcBoton v-if="puedeCrearGaleria" icono="photo_library" @click="abrirGaleria(null)">Nueva galería</PcBoton>
      </div>
      <PcEmptyState v-if="!datos.galerias?.length" icono="photo_library" titulo="Todavía no hay galerías" />
      <ul v-else class="space-y-4">
        <li v-for="g in datos.galerias" :key="g.id" class="rounded-2xl border border-borde bg-superficie p-4">
          <div class="flex flex-wrap items-start gap-2">
            <h3 class="min-w-0 flex-1 font-semibold">{{ g.titulo }}</h3>
            <PcEstadoBadge v-if="g.estado !== 'PUBLICADA'" :texto="g.estado_descripcion" :tono="g.estado_tono" />
            <PcEstadoBadge v-else :texto="g.vigente ? 'En la página' : g.vencido ? 'Terminada' : 'Programada'" :tono="g.vigente ? 'exito' : g.vencido ? 'neutro' : 'info'" />
          </div>
          <p class="mt-1 text-xs text-suave">Se muestra del {{ dmy(g.desde) }} al {{ dmy(g.hasta) }}<template v-if="g.fecha_evento"> · Evento del {{ dmy(g.fecha_evento) }}</template></p>
          <p v-if="g.descripcion" class="mt-2 text-sm whitespace-pre-line text-suave">{{ g.descripcion }}</p>
          <p v-if="g.fotos_borradas" class="mt-3 text-sm text-suave">Sus fotos ya se borraron.</p>
          <PcFotosWeb v-else class="mt-3" :fotos="g.fotos" :galeria="g.id" :limite="datos.limites?.galeria ?? 40" :editable="g.estado === 'PUBLICADA' && !g.vencido"
                      vacio="Suba las fotos del evento" @cambio="cargar" />
          <div class="mt-3 flex justify-end"><PcAccionesWorkflow :acciones="g.acciones" @accion="(x) => accionGaleria(g, x)" :eliminar="{ clave: 'GALERIAS_WEB', id: g.id, nombre: g.titulo }" @eliminado="cargar" /></div>
        </li>
      </ul>
    </div>

    <!-- ---------------------------------------------------------------- publicaciones de redes -->
    <PcPublicacionesRedes v-else-if="ver === 'publicaciones'" :publicaciones="datos.publicaciones ?? []" :nueva="datos.nueva_publicacion ?? []" :tipos-red="datos.tipos_red" @cambio="cargar" />

    <!-- ---------------------------------------------------------------- avisos -->
    <div v-else-if="ver === 'avisos'">
      <div class="mb-3 flex justify-end"><PcBoton v-if="puedeCrearAviso" icono="campaign" @click="abrirAviso(null)">Nuevo aviso</PcBoton></div>
      <PcEmptyState v-if="!datos.avisos.length" icono="campaign" titulo="Todavía no hay avisos" />
      <ul v-else class="space-y-3">
        <li v-for="a in datos.avisos" :key="a.id" class="rounded-2xl border border-borde bg-superficie p-4">
          <div class="flex flex-wrap items-start gap-2">
            <h3 class="min-w-0 flex-1 font-semibold">{{ a.titulo }}</h3>
            <PcEstadoBadge v-if="a.estado !== 'PUBLICADO'" :texto="a.estado_descripcion" :tono="a.estado_tono" />
            <PcEstadoBadge v-else :texto="a.vigente ? 'En la página' : a.vencido ? 'Terminado' : 'Programado'" :tono="a.vigente ? 'exito' : a.vencido ? 'neutro' : 'info'" />
          </div>
          <p class="mt-1 text-xs text-suave">Del {{ dmy(a.desde) }} al {{ dmy(a.hasta) }}</p>
          <p class="mt-2 text-sm whitespace-pre-line text-suave">{{ a.texto }}</p>
          <div class="mt-3 flex flex-wrap items-center justify-end gap-2">
            <PcBoton v-if="a.foto" class="mr-auto" variante="secundario" icono="image" @click="verFotoAviso(a)">Ver imagen</PcBoton><PcAccionesWorkflow :acciones="a.acciones" @accion="(x) => accionAviso(a, x)" :eliminar="{ clave: 'AVISOS_WEB', id: a.id, nombre: a.titulo }" @eliminado="cargar" /></div>
        </li>
      </ul>
    </div>

    <!-- ---------------------------------------------------------------- solicitudes -->
    <div v-else-if="ver === 'solicitudes'">
      <PcEmptyState v-if="!pedidos.length" icono="inbox" titulo="No llegaron pedidos">
        <p class="text-sm text-suave">{{ pc.solicitudes || pc.intenciones ? 'Los pedidos enviados desde la página aparecen aquí.' : 'Active los pedidos en línea en la pestaña Página.' }}</p>
      </PcEmptyState>
      <ul v-else class="space-y-3">
        <li v-for="s in pedidos" :key="s.id" class="rounded-2xl border border-borde bg-superficie p-4">
          <div class="flex flex-wrap items-start gap-2">
            <PcIcono :nombre="s.clase === 'INTENCION' ? 'volunteer_activism' : 'church'" :tamano="20" class="mt-0.5 text-acento" />
            <h3 class="min-w-0 flex-1 font-semibold">{{ s.nombre }}
              <span class="font-normal text-suave">· {{ s.clase === 'INTENCION' ? (s.grupos?.length > 1 ? `${s.grupos.length} intenciones` : `Intención: ${s.tipo_intencion}`) : s.sacramento }}</span></h3>
            <PcEstadoBadge :texto="s.estado_descripcion" :tono="s.estado_tono" />
          </div>
          <p class="mt-1 text-sm">
            {{ dmy(s.fecha_deseada) }}<template v-if="s.hora"> a las {{ s.hora }}</template>
            · {{ s.a_domicilio ? `A domicilio: ${s.direccion}` : (s.templo ?? 'Sin templo') }}
            <template v-if="s.misa"> · {{ s.misa.tipo }}</template><template v-else-if="s.clase === 'INTENCION'"> · misa particular por programar</template>
          </p>
          <p class="mt-1 text-sm"><a :href="`tel:${s.telefono}`" class="text-acento">{{ s.telefono }}</a>
            <template v-if="s.correo"> · <a :href="`mailto:${s.correo}`" class="break-all text-acento">{{ s.correo }}</a></template></p>
          <div v-if="s.clase === 'INTENCION'" class="mt-2 rounded-xl bg-hover/60 p-3 text-sm">
            <ul v-if="s.grupos" class="space-y-2">
              <li v-for="(g, k) in s.grupos" :key="k">
                <span v-if="s.grupos.length > 1" class="font-medium">{{ g.tipo_nombre }}<span class="font-normal text-suave"> · {{ g.cantidad }} {{ g.cantidad === 1 ? 'nombre' : 'nombres' }}{{ g.ofrenda != null ? ` · ${bs(g.ofrenda)}` : '' }}</span><br></span>
                <span class="text-suave">Por:</span> <span class="whitespace-pre-line">{{ g.nombres }}</span><template v-if="g.detalle"> <span class="text-suave">·</span> {{ g.detalle }}</template>
              </li>
            </ul>
            <p v-else><span class="text-suave">Por:</span> {{ s.intencion }}<template v-if="s.detalle"> <span class="text-suave">·</span> {{ s.detalle }}</template></p>
            <p class="mt-1">
              <span class="text-suave">Ofrenda:</span> {{ s.ofrenda != null ? bs(s.ofrenda) : 'según arancel' }}
              · {{ s.pago === 'QR' ? `Pagó por QR (operación ${s.referencia})` : 'Paga en la oficina' }}
              <button v-if="s.comprobante" type="button" class="ml-1 font-semibold text-acento hover:underline" @click="verComprobante(s)">Ver comprobante</button>
            </p>
          </div>
          <p v-if="s.ocupado" class="mt-2 flex items-start gap-2 rounded-xl bg-alerta/10 p-2 text-sm text-alerta" role="status"><PcIcono nombre="warning" :tamano="18" />{{ s.ocupado }}</p>
          <p v-if="s.mensaje" class="mt-2 text-sm whitespace-pre-line text-suave">{{ s.mensaje }}</p>
          <p v-if="s.nota" class="mt-2 text-sm"><span class="text-suave">Nota:</span> {{ s.nota }}</p>
          <PcBoton v-if="s.intenciones_ids?.length > 1" variante="secundario" icono="point_of_sale" class="mt-3" @click="abrirCobroPedido(s)">Cobrar las intenciones con un solo recibo</PcBoton>
          <div v-else-if="s.id_intencion && s.pago" class="mt-3"><PcCobro origen="INTENCION" :id-origen="s.id_intencion" :medio-sugerido="s.pago === 'QR' ? 'QR' : null" :referencia-sugerida="s.referencia" /></div>
          <div class="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs text-suave">Enviado el {{ fechaHora(s.fecha) }}</span>
            <PcAccionesWorkflow :acciones="s.acciones" @accion="(x) => abrirSolicitud(s, x)" :eliminar="{ clave: 'SOLICITUDES_WEB', id: s.id, nombre: s.nombre }" @eliminado="cargar" />
          </div>
        </li>
      </ul>
    </div>
  </template>

  <!-- ---------------------------------------------------------------- diálogos de la página -->
  <PcDialog v-model="dialogo.general" titulo="Dirección y colores" ancho="amplio" formulario>
    <form id="form-general" class="space-y-4" @submit.prevent="guardar('general')">
      <PcInput v-model="form.slug" etiqueta="Nombre corto de la dirección" :ayuda="`${origen}/p/${form.slug || '…'}`" patron="^[a-z0-9]+(-[a-z0-9]+)*$"
               mensaje-patron="Letras minúsculas sin tildes, números y guiones" requerido />
      <template v-if="datos?.modulo">
        <fieldset>
          <legend class="mb-1.5 text-sm font-medium text-suave">Colores <span class="text-peligro">*</span></legend>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Colores">
            <button v-for="pl in datos.paletas" :key="pl.id" type="button" role="radio" :aria-checked="form.id_paleta === pl.id"
                    class="flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition"
                    :class="form.id_paleta === pl.id ? 'border-acento bg-acento/10' : 'border-borde hover:bg-hover'" @click="form.id_paleta = pl.id">
              <span class="flex shrink-0 overflow-hidden rounded-md border border-borde">
                <span class="size-5" :style="{ background: pl.atributos.oscuro.acento }" /><span class="size-5" :style="{ background: pl.atributos.claro.acento }" /></span>
              {{ pl.nombre }}
            </button>
          </div>
        </fieldset>
        <PcTextarea v-model="form.presentacion" etiqueta="Presentación" :largo="1500" :filas="5" ayuda="Unas líneas de bienvenida para la página" />
      </template>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { slug: '', id_paleta: null, presentacion: '' })" />
      <PcBoton variante="secundario" @click="dialogo.general = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-general" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogo.redes" titulo="Redes sociales" ancho="amplio" formulario>
    <form id="form-redes" class="space-y-5" @submit.prevent="guardar('redes')">
      <fieldset class="space-y-3">
        <legend class="sr-only">Redes sociales</legend>
        <div v-for="(r, i) in form.redes" :key="`r${i}`" class="grid items-start gap-2 sm:grid-cols-[11rem_12rem_1fr_auto]">
          <PcSelect v-model="r.tipo" etiqueta="Red" :opciones="datos.tipos_red" :buscable="false" requerido />
          <PcInput v-model="r.cuenta" etiqueta="Nombre de la cuenta" ayuda="Como aparece en la red" />
          <PcInput v-model="r.url" etiqueta="Dirección" tipo="url" :ayuda="ayudaRed(r.tipo)" patron="^https://\S+$" mensaje-patron="Debe empezar con https://" requerido />
          <button type="button" class="mt-7 flex size-11 items-center justify-center rounded-xl text-suave hover:bg-hover hover:text-peligro" aria-label="Quitar la red" @click="form.redes.splice(i, 1)"><PcIcono nombre="delete" /></button>
        </div>
        <PcBoton v-if="form.redes.length < datos.tipos_red.length" variante="secundario" icono="add" @click="form.redes.push({ tipo: null, url: 'https://', cuenta: '' })">Agregar red</PcBoton>
      </fieldset>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="form.redes = []" />
      <PcBoton variante="secundario" @click="dialogo.redes = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-redes" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogo.oficina" titulo="Horario de oficina" ancho="amplio" formulario>
    <form id="form-oficina" class="space-y-5" @submit.prevent="guardar('oficina')">
      <!-- Carga rápida: el mismo horario para varios días de una vez. -->
      <fieldset class="space-y-3 rounded-2xl border border-borde p-3">
        <legend class="px-1 text-sm font-semibold">Agregar un horario a varios días</legend>
        <PcDiasSemana v-model="nuevoOficina.dias" etiqueta="Días" multiple />
        <div class="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <PcInput v-model="nuevoOficina.desde" etiqueta="Abre" tipo="time" />
          <PcInput v-model="nuevoOficina.hasta" etiqueta="Cierra" tipo="time" />
          <PcBoton variante="secundario" icono="playlist_add" @click="agregarOficina">Agregar</PcBoton>
        </div>
      </fieldset>
      <fieldset class="space-y-3">
        <legend class="text-sm font-semibold">Horarios ({{ form.oficina?.length ?? 0 }} de 21)</legend>
        <p v-if="!form.oficina?.length" class="text-sm text-suave">Todavía no hay horarios: agréguelos arriba.</p>
        <div v-for="(o, i) in form.oficina" :key="`o${i}`" class="grid grid-cols-[1fr_1fr_auto_auto] items-start gap-2 sm:grid-cols-[12rem_1fr_1fr_auto_auto]">
          <PcSelect v-model="o.dia" class="col-span-4 sm:col-span-1" etiqueta="Día" :opciones="dias" :buscable="false" requerido />
          <PcInput v-model="o.desde" etiqueta="Abre" tipo="time" requerido />
          <PcInput v-model="o.hasta" etiqueta="Cierra" tipo="time" requerido />
          <button type="button" class="mt-7 flex size-11 items-center justify-center rounded-xl text-suave hover:bg-hover hover:text-acento" :aria-label="`Copiar el horario de ${nombreDia(o.dia) || 'este día'} a toda la semana`"
                  title="Copiar a toda la semana" @click="replicarOficina(o)"><PcIcono nombre="content_copy" /></button>
          <button type="button" class="mt-7 flex size-11 items-center justify-center rounded-xl text-suave hover:bg-hover hover:text-peligro" aria-label="Quitar el horario" @click="form.oficina.splice(i, 1)"><PcIcono nombre="delete" /></button>
        </div>
        <p v-if="form.oficina?.length" class="text-xs text-suave">Con <PcIcono nombre="content_copy" :tamano="14" class="align-middle" /> el horario de ese día se copia a los demás días de la semana que no lo tienen.</p>
      </fieldset>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="form.oficina = []" />
      <PcBoton variante="secundario" @click="dialogo.oficina = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-oficina" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogo.donaciones" titulo="Cuentas para donaciones" formulario>
    <form id="form-donaciones" class="space-y-3" @submit.prevent="guardar('donaciones')">
      <PcSelect v-model="form.donaciones" etiqueta="Cuentas de banco" :opciones="opcionesCuentas" multiple :buscable="false" ayuda="Hasta 5. Las cuentas sin QR no se pueden elegir." />
      <p v-if="!datos?.cuentas.length" class="text-sm text-suave">No hay cuentas de banco habilitadas en Contabilidad.</p>
      <p class="text-sm text-suave">El QR de cada cuenta se sube en <RouterLink to="/contabilidad/cuentas" class="text-acento">Contabilidad › Cuentas</RouterLink>.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="form.donaciones = []" />
      <PcBoton variante="secundario" @click="dialogo.donaciones = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-donaciones" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoPedidos" titulo="Pedidos en línea" descripcion="Qué se puede pedir desde la página y con cuánta anticipación" ancho="amplio" formulario>
    <form id="form-pedidos" class="space-y-6" @submit.prevent="guardarPedidos">
      <fieldset class="space-y-3">
        <legend class="text-sm font-semibold">Sacramentos</legend>
        <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="fp.solicitudes" type="checkbox" class="size-5 accent-acento" />Recibir pedidos de sacramentos desde la página</label>
        <div v-if="fp.solicitudes" class="overflow-x-auto rounded-xl border border-borde">
          <table class="w-full text-sm">
            <thead class="bg-hover/60 text-left text-xs text-suave">
              <tr><th class="px-3 py-2 font-medium">Se puede pedir</th><th class="px-3 py-2 font-medium">Mínimo (días antes)</th><th class="px-3 py-2 font-medium">Máximo (días antes)</th></tr>
            </thead>
            <tbody class="divide-y divide-borde">
              <tr v-for="s in fp.sacramentos" :key="s.id">
                <td class="px-3 py-1.5"><label class="flex min-h-11 items-center gap-3"><input v-model="s.habilitado" type="checkbox" class="size-5 accent-acento" />{{ s.nombre }}</label></td>
                <td class="px-3 py-1.5"><input v-model="s.dias_min" type="text" inputmode="numeric" pattern="[0-9]{1,3}" required :disabled="!s.habilitado" :aria-label="`${s.nombre}: mínimo de días`"
                                               class="min-h-11 w-24 rounded-xl border border-borde bg-elevada px-3 disabled:opacity-40" /></td>
                <td class="px-3 py-1.5"><input v-model="s.dias_max" type="text" inputmode="numeric" pattern="[0-9]{1,3}" required :disabled="!s.habilitado" :aria-label="`${s.nombre}: máximo de días`"
                                               class="min-h-11 w-24 rounded-xl border border-borde bg-elevada px-3 disabled:opacity-40" /></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="fp.solicitudes" class="text-xs text-suave">El mínimo va de 0 (hoy) a 365 días; el máximo, mayor que el mínimo y hasta 730. Por ejemplo, un matrimonio de 90 a 400 días.</p>
        <div v-if="fp.solicitudes" class="space-y-1 text-xs text-suave">
          <p>Al elegir el sacramento, el pedido muestra los requisitos y el curso que la parroquia configuró para él.</p>
          <PcIrModulo ruta="/sacramentos/requisitos" texto="Configurar los requisitos" modulo="Sacramentos" />
        </div>
      </fieldset>

      <fieldset class="space-y-3">
        <legend class="text-sm font-semibold">Intenciones de misa</legend>
        <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="fp.intenciones" type="checkbox" class="size-5 accent-acento" />Recibir pedidos de intenciones desde la página</label>
        <template v-if="fp.intenciones">
          <div class="grid gap-4 sm:grid-cols-2">
            <PcInput v-model="fp.int_dias_min" etiqueta="Mínimo (días antes)" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="De 0 a 365" ayuda="0 es hoy" requerido />
            <PcInput v-model="fp.int_dias_max" etiqueta="Máximo (días antes)" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="Hasta 730" ayuda="Mayor que el mínimo" requerido />
          </div>
          <label class="flex min-h-11 items-start gap-3 text-sm"><input v-model="fp.int_no_programadas" type="checkbox" class="mt-0.5 size-5 shrink-0 accent-acento" />
            <span>Aceptar también misas no programadas<span class="block text-suave">El fiel elige otra hora libre del templo y pide una misa particular; la secretaría la programa al anotar la intención.</span></span></label>
          <PcSelect v-model="fp.id_cuenta_ofrenda" etiqueta="Cuenta para la ofrenda por QR (opcional)" :opciones="opcionesCuentas" :buscable="false"
                    ayuda="Sin cuenta, la ofrenda se paga sólo en la oficina" />
        </template>
      </fieldset>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarPedidos" />
      <PcBoton variante="secundario" @click="dialogoPedidos = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-pedidos" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoGaleria" :titulo="formGaleria.id ? 'Editar galería' : 'Nueva galería'" ancho="amplio" formulario>
    <form id="form-galeria" class="space-y-4" @submit.prevent="guardarGaleria">
      <PcInput v-model="formGaleria.titulo" etiqueta="Título" ayuda="Por ejemplo: Fiesta patronal 2026" requerido />
      <PcTextarea v-model="formGaleria.descripcion" etiqueta="Descripción (opcional)" :largo="1000" :filas="3" />
      <div class="grid gap-4 sm:grid-cols-3">
        <PcFecha v-model="formGaleria.fecha_evento" etiqueta="Fecha del evento (opcional)" :maximo="hoy" ayuda="Hoy o antes" />
        <PcFecha v-model="formGaleria.desde" etiqueta="Se muestra desde" :minimo="minimoDesdeGaleria" requerido ayuda="Hoy o una fecha futura" />
        <PcFecha v-model="formGaleria.hasta" etiqueta="Se muestra hasta" :minimo="formGaleria.desde && formGaleria.desde > hoy ? formGaleria.desde : hoy" :maximo="maximoHastaGaleria" requerido ayuda="Hasta un año después del inicio" />
      </div>
      <p v-if="!formGaleria.id" class="text-sm text-suave">Después de crearla, suba las fotos en la misma galería.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formGaleria, { titulo: '', descripcion: '', fecha_evento: '', desde: '', hasta: '' })" />
      <PcBoton variante="secundario" @click="dialogoGaleria = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-galeria" :cargando="guardando">{{ formGaleria.id ? 'Guardar' : 'Crear' }}</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoRetirarGaleria" titulo="Retirar galería" :descripcion="retirandoGaleria?.titulo">
    <p class="text-sm text-suave">La galería deja de mostrarse en la página y sus fotos se borran en 30 días.</p>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoRetirarGaleria = false">Volver</PcBoton>
      <PcBoton variante="peligro" :cargando="guardando" @click="retirarGaleria">Retirar</PcBoton>
    </template>
  </PcDialog>

  <!-- ---------------------------------------------------------------- avisos y solicitudes -->
  <PcDialog v-model="dialogoAviso" :titulo="formAviso.id ? 'Editar aviso' : 'Nuevo aviso'" ancho="amplio" formulario>
    <form id="form-aviso" class="space-y-4" @submit.prevent="guardarAviso">
      <PcInput v-model="formAviso.titulo" etiqueta="Título" requerido />
      <PcTextarea v-model="formAviso.texto" etiqueta="Texto" :largo="3000" :filas="6" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="formAviso.desde" etiqueta="Se muestra desde" :minimo="minimoDesde" requerido ayuda="Hoy o una fecha futura" />
        <PcFecha v-model="formAviso.hasta" etiqueta="Se muestra hasta" :minimo="formAviso.desde && formAviso.desde > hoy ? formAviso.desde : hoy" requerido ayuda="Igual o posterior al inicio" />
      </div>
      <!-- Imagen opcional: un afiche o publicidad del aviso. En la página se amplía al tocarla. -->
      <div class="rounded-xl border border-borde p-3">
        <p class="text-sm font-medium">Imagen (opcional)</p>
        <p class="text-xs text-suave">Por ejemplo, el afiche del aviso. En la página se ve junto al aviso y se amplía al tocarla.</p>
        <div class="mt-3 flex flex-wrap items-center gap-3">
          <img v-if="vistaFotoAviso" :src="vistaFotoAviso" alt="Imagen del aviso" class="h-24 max-w-40 rounded-lg border border-borde object-cover" />
          <label class="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-borde bg-elevada px-3 text-sm font-semibold hover:bg-hover">
            <PcIcono nombre="add_photo_alternate" :tamano="18" />{{ vistaFotoAviso ? 'Cambiar imagen' : 'Elegir imagen' }}
            <input type="file" accept="image/png,image/jpeg,image/webp" class="hidden" @change="elegirFotoAviso" />
          </label>
          <PcBoton v-if="vistaFotoAviso" variante="secundario" icono="delete" @click="quitarFotoAviso">Quitar</PcBoton>
        </div>
      </div>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formAviso, { titulo: '', texto: '', desde: '', hasta: '' }); quitarFotoAviso()" />
      <PcBoton variante="secundario" @click="dialogoAviso = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-aviso" :cargando="guardando">{{ formAviso.id ? 'Guardar' : 'Publicar' }}</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoRetirar" titulo="Retirar aviso" :descripcion="retirando?.titulo">
    <p class="text-sm text-suave">El aviso deja de mostrarse en la página.</p>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoRetirar = false">Volver</PcBoton>
      <PcBoton variante="peligro" :cargando="guardando" @click="retirar">Retirar</PcBoton>
    </template>
  </PcDialog>

  <PcCobroVarios v-model="dialogoCobroPedido" origen="INTENCION" :items="itemsCobroPedido" titulo="Cobrar las intenciones con un solo recibo"
                 :medio-sugerido="pedidoCobro?.pago === 'QR' ? 'QR' : null" :referencia-sugerida="pedidoCobro?.referencia" @cambio="cargar" />

  <PcDialog v-model="dialogoSolicitud" :titulo="tituloAtencion" :descripcion="atendiendo ? `${atendiendo.s.nombre} · ${atendiendo.s.clase === 'INTENCION' ? atendiendo.s.tipo_intencion : atendiendo.s.sacramento}` : null" formulario>
    <form id="form-solicitud" class="space-y-3" @submit.prevent="atender">
      <template v-if="anotaIntencion">
        <p v-if="atendiendo.s.grupos?.length > 1" class="text-sm">Se anotan las {{ atendiendo.s.grupos.length }} intenciones del pedido
          {{ atendiendo.s.misa ? 'en la misa elegida' : 'y se programa una misa particular' }} del {{ dmy(atendiendo.s.fecha_deseada) }} a las {{ atendiendo.s.hora }} en {{ atendiendo.s.templo }}. Se cobran juntas con un solo recibo.</p>
        <p v-else class="text-sm">Se anota la intención por <b>{{ atendiendo.s.grupos ? atendiendo.s.grupos[0].nombres.replaceAll('\n', ', ') : atendiendo.s.intencion }}</b>{{ atendiendo.s.detalle ? ` (${atendiendo.s.detalle})` : '' }}
          {{ atendiendo.s.misa ? 'en la misa elegida' : 'y se programa una misa particular' }} del {{ dmy(atendiendo.s.fecha_deseada) }} a las {{ atendiendo.s.hora }} en {{ atendiendo.s.templo }}.</p>
        <p class="text-sm text-suave">{{ atendiendo.s.pago === 'QR' ? `Revise en el banco el pago por QR (operación ${atendiendo.s.referencia}) y luego cóbrelo con medio QR.` : 'Queda pendiente de pago hasta que pase por la oficina.' }}</p>
      </template>
      <PcTextarea v-model="nota" :etiqueta="atendiendo?.transaccion === 'DESCARTAR_SOLICITUD' ? 'Motivo' : 'Nota (opcional)'" :largo="500"
                  :requerido="atendiendo?.transaccion === 'DESCARTAR_SOLICITUD'" :ayuda="atendiendo?.transaccion === 'DESCARTAR_SOLICITUD' ? 'El motivo queda registrado; avísele al solicitante' : 'Por ejemplo, la fecha que se acordó'" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="nota = ''" />
      <PcBoton variante="secundario" @click="dialogoSolicitud = false">Volver</PcBoton>
      <PcBoton :variante="atendiendo?.transaccion === 'DESCARTAR_SOLICITUD' ? 'peligro' : 'primario'" tipo="submit" form="form-solicitud" :cargando="guardando">
        {{ atendiendo?.transaccion === 'DESCARTAR_SOLICITUD' ? 'Descartar' : anotaIntencion ? 'Anotar en la misa' : 'Marcar atendido' }}</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { abrirArchivo, api, subirArchivo, urlArchivo } from '@/services/api';
import { achicarImagen } from '@/utils/imagen';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';
import { ayudaDireccion } from '@/utils/redes';

const route = useRoute();
const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const datos = ref(null);
const dias = ref([]);
const ver = ref(route.query.ver ?? 'pagina');
const dialogo = reactive({ general: false, redes: false, oficina: false, donaciones: false });

// Horario de oficina: el mismo horario a varios días, o el de un día copiado a toda la semana (sin repetir).
const nuevoOficina = reactive({ dias: [], desde: '09:00', hasta: '12:00' });
const ponerOficina = (diasElegidos, desde, hasta) => {
  let agregados = 0;
  for (const dia of diasElegidos) {
    if (form.oficina.some((o) => o.dia === dia && o.desde === desde && o.hasta === hasta)) continue;
    if (form.oficina.length >= 21) { toasts.error('Caben hasta 21 horarios de oficina'); break; }
    form.oficina.push({ dia, desde, hasta });
    agregados += 1;
  }
  const orden = (id) => dias.value.findIndex((d) => d.id === id);
  form.oficina.sort((a, b) => orden(a.dia) - orden(b.dia) || String(a.desde).localeCompare(String(b.desde)));
  return agregados;
};
const agregarOficina = () => {
  if (!nuevoOficina.dias.length) { toasts.error('Elija los días'); return; }
  if (!nuevoOficina.desde || !nuevoOficina.hasta || nuevoOficina.hasta <= nuevoOficina.desde) { toasts.error('La hora de cierre va después de la de apertura'); return; }
  const n = ponerOficina(nuevoOficina.dias, nuevoOficina.desde, nuevoOficina.hasta);
  toasts.exito(n ? `Horario agregado a ${n} ${n === 1 ? 'día' : 'días'}` : 'Esos días ya tenían ese horario');
  nuevoOficina.dias = [];
};
const replicarOficina = (o) => {
  if (!o.dia || !o.desde || !o.hasta) { toasts.error('Complete el día y las horas antes de copiarlo'); return; }
  const n = ponerOficina(dias.value.map((d) => d.id).filter((id) => id !== o.dia), o.desde, o.hasta);
  toasts.exito(n ? `Copiado a ${n} ${n === 1 ? 'día' : 'días'}` : 'Toda la semana ya tenía ese horario');
};
const form = reactive({});
const dialogoAviso = ref(false);
const formAviso = reactive({ id: null, titulo: '', texto: '', desde: '', hasta: '', desdeAntes: null });
const dialogoRetirar = ref(false);
const retirando = ref(null);
const dialogoSolicitud = ref(false);
const atendiendo = ref(null);
const nota = ref('');

const origen = window.location.origin;
const hoy = new Date().toLocaleDateString('en-CA');
const dmy = (v) => String(v ?? '').slice(0, 10).split('-').reverse().join('/');
const fechaHora = (v) => new Date(v).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' });
const sumar = (n) => { const d = new Date(`${String(datos.value?.hoy ?? hoy).slice(0, 10)}T12:00:00`); d.setDate(d.getDate() + Number(n)); return d.toLocaleDateString('en-CA'); };

const puedeEditar = computed(() => datos.value?.puede_gestionar && datos.value.pagina.acciones.some((a) => a.transaccion === 'EDITAR_PAGINA'));
const puedeCrearAviso = computed(() => datos.value?.nuevo_aviso.some((a) => a.transaccion === 'CREAR_AVISO'));
const puedeCrearGaleria = computed(() => (datos.value?.nueva_galeria ?? []).some((a) => a.transaccion === 'CREAR_GALERIA'));
const pedidos = computed(() => datos.value?.pedidos ?? []);
const pc = computed(() => datos.value?.pedidos_config ?? { sacramentos: [] });
const pestanas = computed(() => {
  if (!datos.value) return [];
  const p = datos.value.puede_gestionar ? [{ id: 'pagina', nombre: 'Página' }] : [];
  if (datos.value.modulo) p.push({ id: 'fotos', nombre: 'Fotos' });
  if (datos.value.puede_avisos) {
    if (datos.value.modulo) p.push({ id: 'galerias', nombre: 'Galerías' });
    p.push({ id: 'avisos', nombre: 'Avisos' });
    if (datos.value.modulo) p.push({ id: 'publicaciones', nombre: 'Publicaciones de redes' });
    p.push({ id: 'solicitudes', nombre: 'Pedidos', contador: pedidos.value.filter((s) => s.estado === 'NUEVA').length });
  }
  return p;
});
watch(pestanas, (p) => { if (p.length && !p.some((t) => t.id === ver.value)) ver.value = p[0].id; });

const paletaActual = computed(() => datos.value?.paletas.find((p) => p.id === datos.value.pagina.id_paleta));
const cuentasElegidas = computed(() => (datos.value?.donaciones ?? []).map((id) => datos.value.cuentas.find((c) => c.id === id)).filter(Boolean));
const opcionesCuentas = computed(() => (datos.value?.cuentas ?? []).map((c) => ({ ...c, descripcion: c.tiene_qr ? c.descripcion : `${c.descripcion} · sin QR`, inactivo: !c.tiene_qr })));
const nombreRed = (t) => datos.value?.tipos_red.find((x) => x.id === t)?.nombre ?? '';
const codigoRed = (t) => datos.value?.tipos_red.find((x) => x.id === t)?.codigo ?? null;
const ayudaRed = (t) => ayudaDireccion(datos.value?.tipos_red.find((x) => x.id === t)?.atributos);
const nombreDia = (id) => dias.value.find((d) => d.id === id)?.nombre ?? '';
const cuentaOfrenda = computed(() => (datos.value?.cuentas ?? []).find((c) => c.id === pc.value.id_cuenta_ofrenda));
const bs = (v) => `Bs ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const minimoDesde = computed(() => (formAviso.desdeAntes && formAviso.desdeAntes < hoy ? formAviso.desdeAntes : hoy));

const cargar = async () => { datos.value = await api.get('/web'); };

const guardandoDirectorio = ref(false);
const cambiarDirectorio = async (valor) => {
  guardandoDirectorio.value = true;
  try {
    const { mensaje } = await api.post('/web/directorio', { en_directorio: valor });
    toasts.exito(mensaje);
  } catch (e) {
    toasts.error(e.message);
  } finally {
    await cargar();
    guardandoDirectorio.value = false;
  }
};

// Estado completo de la página: cada diálogo cambia su parte y se guarda todo junto.
const actual = () => {
  const p = datos.value.pagina;
  return {
    slug: p.slug, id_paleta: p.id_paleta, presentacion: p.presentacion ?? '', solicitudes: p.solicitudes, sol_dias_min: String(p.sol_dias_min), sol_dias_max: String(p.sol_dias_max),
    redes: datos.value.redes.map((r) => ({ ...r })), oficina: datos.value.oficina.map((o) => ({ ...o })), donaciones: [...datos.value.donaciones],
  };
};
const abrir = (seccion) => { Object.assign(form, actual()); dialogo[seccion] = true; };
const guardar = (seccion) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/web/pagina', { ...actual(), ...form, transaccion: 'EDITAR_PAGINA' });
  // Se recarga antes de cerrar: otra sección abierta enseguida debe partir de lo recién guardado.
  await cargar();
  toasts.exito(mensaje);
  dialogo[seccion] = false;
});

// Imagen del aviso: se elige en el formulario y se sube al guardar.
const fotoAviso = reactive({ archivo: null, quitar: false });
const vistaFotoAviso = ref(null);
const ponerVistaAviso = (url) => {
  if (vistaFotoAviso.value) URL.revokeObjectURL(vistaFotoAviso.value);
  vistaFotoAviso.value = url;
};
const elegirFotoAviso = (e) => {
  const archivo = e.target.files?.[0];
  e.target.value = '';
  if (!archivo) return;
  Object.assign(fotoAviso, { archivo, quitar: false });
  ponerVistaAviso(URL.createObjectURL(archivo));
};
const quitarFotoAviso = () => {
  Object.assign(fotoAviso, { archivo: null, quitar: Boolean(formAviso.id) });
  ponerVistaAviso(null);
};
const verFotoAviso = (a) => ejecutar(() => abrirArchivo(`/web/avisos/${a.id}/foto`));

const abrirAviso = (a) => {
  Object.assign(fotoAviso, { archivo: null, quitar: false });
  ponerVistaAviso(null);
  if (a?.foto) urlArchivo(`/web/avisos/${a.id}/foto`).then(ponerVistaAviso).catch(() => {});
  Object.assign(formAviso, a ? { id: a.id, titulo: a.titulo, texto: a.texto, desde: String(a.desde).slice(0, 10), hasta: String(a.hasta).slice(0, 10), desdeAntes: String(a.desde).slice(0, 10) }
    : { id: null, titulo: '', texto: '', desde: hoy, hasta: '', desdeAntes: null });
  dialogoAviso.value = true;
};
const guardarAviso = () => ejecutarGuardado(async () => {
  const { mensaje, id } = await api.post('/web/avisos', { ...formAviso, transaccion: formAviso.id ? 'EDITAR_AVISO' : 'CREAR_AVISO' });
  const idAviso = formAviso.id ?? id;
  try {
    if (fotoAviso.archivo) {
      const { blob } = await achicarImagen(fotoAviso.archivo, { lado: 1600 });
      await subirArchivo(`/web/avisos/${idAviso}/foto`, blob);
    } else if (fotoAviso.quitar) {
      await api.post(`/web/avisos/${idAviso}/foto/quitar`, {});
    }
    toasts.exito(mensaje);
  } catch (e) {
    toasts.error(`El aviso se guardó, pero la imagen no: ${e.message}`);
  }
  dialogoAviso.value = false;
  await cargar();
});
const accionAviso = (a, x) => {
  if (x.transaccion === 'EDITAR_AVISO') abrirAviso(a);
  else { retirando.value = a; dialogoRetirar.value = true; }
};
const retirar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/web/avisos', { id: retirando.value.id, transaccion: 'RETIRAR_AVISO' });
  toasts.exito(mensaje);
  dialogoRetirar.value = false;
  await cargar();
});

// Pedidos: una intención se anota en su misa al atenderla; lo demás se marca atendido o se descarta con su motivo.
const anotaIntencion = computed(() => atendiendo.value?.s.clase === 'INTENCION' && atendiendo.value.transaccion === 'ATENDER_SOLICITUD');
const tituloAtencion = computed(() => {
  if (atendiendo.value?.transaccion === 'DESCARTAR_SOLICITUD') return 'Descartar pedido';
  return anotaIntencion.value ? 'Anotar la intención' : 'Atender pedido';
});
const abrirSolicitud = (s, x) => { atendiendo.value = { s, transaccion: x.transaccion }; nota.value = ''; dialogoSolicitud.value = true; };
const atender = () => ejecutarGuardado(async () => {
  const { s, transaccion } = atendiendo.value;
  const { mensaje } = anotaIntencion.value
    ? await api.post('/web/solicitudes/intencion', { id: s.id, nota: nota.value })
    : await api.post('/web/solicitudes', { id: s.id, transaccion, nota: nota.value });
  toasts.exito(mensaje);
  dialogoSolicitud.value = false;
  await cargar();
});
// Las intenciones de un pedido con varios grupos se cobran juntas con un solo recibo.
const dialogoCobroPedido = ref(false);
const pedidoCobro = ref(null);
const itemsCobroPedido = ref([]);
const abrirCobroPedido = (s) => ejecutar(async () => {
  const estados = await Promise.all(s.intenciones_ids.map((id) => api.get(`/cobros/estado/INTENCION/${id}`)));
  pedidoCobro.value = s;
  itemsCobroPedido.value = s.intenciones_ids.map((id, k) => ({ id, titulo: `Intención de misa: ${s.grupos?.[k]?.tipo_nombre ?? ''}`, detalle: s.grupos?.[k]?.nombres, cobro: estados[k] }));
  if (estados.some((e) => e?.puede_cobrar)) dialogoCobroPedido.value = true;
  else toasts.exito('Las intenciones de este pedido ya están cobradas');
});
const verComprobante = (s) => abrirArchivo(`/web/solicitudes/${s.id}/comprobante`).catch((e) => toasts.error(e.message));

// Configuración de los pedidos en línea.
const dialogoPedidos = ref(false);
const fp = reactive({ solicitudes: false, sacramentos: [], intenciones: false, int_dias_min: '1', int_dias_max: '90', int_no_programadas: true, id_cuenta_ofrenda: null });
const abrirPedidos = () => {
  const c = pc.value;
  Object.assign(fp, {
    solicitudes: c.solicitudes, intenciones: c.intenciones, int_dias_min: String(c.int_dias_min), int_dias_max: String(c.int_dias_max),
    int_no_programadas: c.int_no_programadas, id_cuenta_ofrenda: c.id_cuenta_ofrenda,
    sacramentos: c.sacramentos.map((s) => ({ ...s, dias_min: String(s.dias_min), dias_max: String(s.dias_max) })),
  });
  dialogoPedidos.value = true;
};
const limpiarPedidos = () => Object.assign(fp, {
  solicitudes: false, intenciones: false, int_dias_min: '1', int_dias_max: '90', int_no_programadas: true, id_cuenta_ofrenda: null,
  sacramentos: fp.sacramentos.map((s) => ({ ...s, habilitado: false, dias_min: '7', dias_max: '365' })),
});
const guardarPedidos = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/web/pedidos', { ...fp });
  await cargar();
  toasts.exito(mensaje);
  dialogoPedidos.value = false;
});

// Galerías de eventos: se muestran hasta un año.
const dialogoGaleria = ref(false);
const formGaleria = reactive({ id: null, titulo: '', descripcion: '', fecha_evento: '', desde: '', hasta: '', desdeAntes: null });
const minimoDesdeGaleria = computed(() => (formGaleria.desdeAntes && formGaleria.desdeAntes < hoy ? formGaleria.desdeAntes : hoy));
const maximoHastaGaleria = computed(() => {
  if (!formGaleria.desde) return null;
  const d = new Date(`${formGaleria.desde}T12:00:00`);
  d.setDate(d.getDate() + 365);
  return d.toLocaleDateString('en-CA');
});
const abrirGaleria = (g) => {
  const f = (v) => (v ? String(v).slice(0, 10) : '');
  Object.assign(formGaleria, g ? { id: g.id, titulo: g.titulo, descripcion: g.descripcion ?? '', fecha_evento: f(g.fecha_evento), desde: f(g.desde), hasta: f(g.hasta), desdeAntes: f(g.desde) }
    : { id: null, titulo: '', descripcion: '', fecha_evento: '', desde: hoy, hasta: '', desdeAntes: null });
  dialogoGaleria.value = true;
};
const guardarGaleria = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/web/galerias', { ...formGaleria, transaccion: formGaleria.id ? 'EDITAR_GALERIA' : 'CREAR_GALERIA' });
  toasts.exito(mensaje);
  dialogoGaleria.value = false;
  await cargar();
});
const dialogoRetirarGaleria = ref(false);
const retirandoGaleria = ref(null);
const accionGaleria = (g, x) => {
  if (x.transaccion === 'EDITAR_GALERIA') abrirGaleria(g);
  else { retirandoGaleria.value = g; dialogoRetirarGaleria.value = true; }
};
const retirarGaleria = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/web/galerias', { id: retirandoGaleria.value.id, transaccion: 'RETIRAR_GALERIA' });
  toasts.exito(mensaje);
  dialogoRetirarGaleria.value = false;
  await cargar();
});

onMounted(() => ejecutar(async () => {
  const [, d] = await Promise.all([cargar(), api.get('/parametricas/clasificador/DIA_SEMANA')]);
  dias.value = d.datos;
}));
</script>
