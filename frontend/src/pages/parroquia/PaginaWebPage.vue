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
            <h2 class="font-titulo text-lg font-semibold">Redes y horario de oficina</h2>
            <PcBoton v-if="puedeEditar" variante="secundario" icono="edit" @click="abrir('contacto')">Editar</PcBoton>
          </div>
          <ul v-if="datos.redes.length" class="space-y-1 text-sm">
            <li v-for="r in datos.redes" :key="r.tipo" class="flex items-center gap-2 break-all"><PcRedIcono :codigo="codigoRed(r.tipo)" :tamano="18" color />
              <span><span class="text-suave">{{ r.cuenta || nombreRed(r.tipo) }}:</span> {{ r.url }}</span></li>
          </ul>
          <p v-else class="text-sm text-suave">Sin redes sociales</p>
          <h3 class="mt-4 mb-1 text-sm font-semibold">Horario de oficina</h3>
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

        <section class="rounded-2xl border border-borde bg-superficie p-4">
          <div class="mb-3 flex items-start justify-between gap-3">
            <h2 class="font-titulo text-lg font-semibold">Solicitudes de sacramento</h2>
            <PcBoton v-if="puedeEditar" variante="secundario" icono="edit" @click="abrir('solicitudes')">Editar</PcBoton>
          </div>
          <p class="text-sm">{{ datos.pagina.solicitudes ? 'La página recibe solicitudes.' : 'La página no recibe solicitudes.' }}</p>
          <p v-if="datos.pagina.solicitudes" class="mt-1 text-sm text-suave">
            La fecha deseada va de {{ datos.pagina.sol_dias_min }} a {{ datos.pagina.sol_dias_max }} días adelante (hoy: del {{ dmy(sumar(datos.pagina.sol_dias_min)) }} al {{ dmy(sumar(datos.pagina.sol_dias_max)) }}).</p>
          <p class="mt-2 text-xs text-suave">Las actividades del plan pastoral se publican marcándolas al registrarlas en
            <RouterLink to="/pastoral" class="text-acento">Plan pastoral</RouterLink>.</p>
        </section>
      </template>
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
          <div class="mt-3 flex justify-end"><PcAccionesWorkflow :acciones="a.acciones" @accion="(x) => accionAviso(a, x)" /></div>
        </li>
      </ul>
    </div>

    <!-- ---------------------------------------------------------------- solicitudes -->
    <div v-else-if="ver === 'solicitudes'">
      <PcEmptyState v-if="!datos.solicitudes.length" icono="inbox" titulo="No llegaron solicitudes">
        <p class="text-sm text-suave">{{ datos.pagina.solicitudes ? 'Las solicitudes enviadas desde la página aparecen aquí.' : 'Active las solicitudes en la pestaña Página.' }}</p>
      </PcEmptyState>
      <ul v-else class="space-y-3">
        <li v-for="s in datos.solicitudes" :key="s.id" class="rounded-2xl border border-borde bg-superficie p-4">
          <div class="flex flex-wrap items-start gap-2">
            <h3 class="min-w-0 flex-1 font-semibold">{{ s.nombre }} <span class="font-normal text-suave">· {{ s.sacramento }}</span></h3>
            <PcEstadoBadge :texto="s.estado_descripcion" :tono="s.estado_tono" />
          </div>
          <p class="mt-1 text-sm">Para el {{ dmy(s.fecha_deseada) }} · <a :href="`tel:${s.telefono}`" class="text-acento">{{ s.telefono }}</a>
            <template v-if="s.correo"> · <a :href="`mailto:${s.correo}`" class="break-all text-acento">{{ s.correo }}</a></template></p>
          <p v-if="s.mensaje" class="mt-2 text-sm whitespace-pre-line text-suave">{{ s.mensaje }}</p>
          <p v-if="s.nota" class="mt-2 text-sm"><span class="text-suave">Nota:</span> {{ s.nota }}</p>
          <div class="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs text-suave">Enviada el {{ fechaHora(s.fecha) }}</span>
            <PcAccionesWorkflow :acciones="s.acciones" @accion="(x) => abrirSolicitud(s, x)" />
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

  <PcDialog v-model="dialogo.contacto" titulo="Redes y horario de oficina" ancho="amplio" formulario>
    <form id="form-contacto" class="space-y-5" @submit.prevent="guardar('contacto')">
      <fieldset class="space-y-3">
        <legend class="text-sm font-semibold">Redes sociales</legend>
        <div v-for="(r, i) in form.redes" :key="`r${i}`" class="grid items-start gap-2 sm:grid-cols-[11rem_12rem_1fr_auto]">
          <PcSelect v-model="r.tipo" etiqueta="Red" :opciones="datos.tipos_red" :buscable="false" requerido />
          <PcInput v-model="r.cuenta" etiqueta="Nombre de la cuenta" ayuda="Como aparece en la red" />
          <PcInput v-model="r.url" etiqueta="Dirección" tipo="url" :ayuda="ayudaRed(r.tipo)" patron="^https://\S+$" mensaje-patron="Debe empezar con https://" requerido />
          <button type="button" class="mt-7 flex size-11 items-center justify-center rounded-xl text-suave hover:bg-hover hover:text-peligro" aria-label="Quitar la red" @click="form.redes.splice(i, 1)"><PcIcono nombre="delete" /></button>
        </div>
        <PcBoton v-if="form.redes.length < datos.tipos_red.length" variante="secundario" icono="add" @click="form.redes.push({ tipo: null, url: 'https://', cuenta: '' })">Agregar red</PcBoton>
      </fieldset>
      <fieldset class="space-y-3">
        <legend class="text-sm font-semibold">Horario de oficina</legend>
        <div v-for="(o, i) in form.oficina" :key="`o${i}`" class="grid grid-cols-[1fr_1fr_auto] items-start gap-2 sm:grid-cols-[12rem_1fr_1fr_auto]">
          <PcSelect v-model="o.dia" class="col-span-3 sm:col-span-1" etiqueta="Día" :opciones="dias" :buscable="false" requerido />
          <PcInput v-model="o.desde" etiqueta="Abre" tipo="time" requerido />
          <PcInput v-model="o.hasta" etiqueta="Cierra" tipo="time" requerido />
          <button type="button" class="mt-7 flex size-11 items-center justify-center rounded-xl text-suave hover:bg-hover hover:text-peligro" aria-label="Quitar el horario" @click="form.oficina.splice(i, 1)"><PcIcono nombre="delete" /></button>
        </div>
        <PcBoton v-if="form.oficina.length < 21" variante="secundario" icono="add" @click="form.oficina.push({ dia: null, desde: '09:00', hasta: '12:00' })">Agregar horario</PcBoton>
      </fieldset>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { redes: [], oficina: [] })" />
      <PcBoton variante="secundario" @click="dialogo.contacto = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-contacto" :cargando="guardando">Guardar</PcBoton>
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

  <PcDialog v-model="dialogo.solicitudes" titulo="Solicitudes de sacramento" formulario>
    <form id="form-solicitudes" class="space-y-4" @submit.prevent="guardar('solicitudes')">
      <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="form.solicitudes" type="checkbox" class="size-5 accent-acento" />Recibir solicitudes de bautismo, primera comunión, confirmación y matrimonio desde la página</label>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="form.sol_dias_min" etiqueta="Desde (días adelante)" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="De 0 a 365" ayuda="0 es hoy; máximo 365" requerido />
        <PcInput v-model="form.sol_dias_max" etiqueta="Hasta (días adelante)" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="Hasta 730" ayuda="Mayor que el anterior; máximo 730" requerido />
      </div>
      <p v-if="rangoValido" class="text-sm text-suave">Hoy se podría pedir una fecha del {{ dmy(sumar(form.sol_dias_min)) }} al {{ dmy(sumar(form.sol_dias_max)) }}.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { solicitudes: false, sol_dias_min: '7', sol_dias_max: '365' })" />
      <PcBoton variante="secundario" @click="dialogo.solicitudes = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-solicitudes" :cargando="guardando">Guardar</PcBoton>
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
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formAviso, { titulo: '', texto: '', desde: '', hasta: '' })" />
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

  <PcDialog v-model="dialogoSolicitud" :titulo="atendiendo?.transaccion === 'DESCARTAR_SOLICITUD' ? 'Descartar solicitud' : 'Atender solicitud'" :descripcion="atendiendo ? `${atendiendo.s.nombre} · ${atendiendo.s.sacramento}` : null" formulario>
    <form id="form-solicitud" class="space-y-3" @submit.prevent="atender">
      <PcTextarea v-model="nota" :etiqueta="atendiendo?.transaccion === 'DESCARTAR_SOLICITUD' ? 'Motivo' : 'Nota (opcional)'" :largo="500"
                  :requerido="atendiendo?.transaccion === 'DESCARTAR_SOLICITUD'" :ayuda="atendiendo?.transaccion === 'DESCARTAR_SOLICITUD' ? null : 'Por ejemplo, la fecha que se acordó'" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="nota = ''" />
      <PcBoton variante="secundario" @click="dialogoSolicitud = false">Volver</PcBoton>
      <PcBoton :variante="atendiendo?.transaccion === 'DESCARTAR_SOLICITUD' ? 'peligro' : 'primario'" tipo="submit" form="form-solicitud" :cargando="guardando">
        {{ atendiendo?.transaccion === 'DESCARTAR_SOLICITUD' ? 'Descartar' : 'Marcar atendida' }}</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const route = useRoute();
const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const datos = ref(null);
const dias = ref([]);
const ver = ref(route.query.ver ?? 'pagina');
const dialogo = reactive({ general: false, contacto: false, donaciones: false, solicitudes: false });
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
const pestanas = computed(() => {
  if (!datos.value) return [];
  const p = datos.value.puede_gestionar ? [{ id: 'pagina', nombre: 'Página' }] : [];
  if (datos.value.puede_avisos) {
    p.push({ id: 'avisos', nombre: 'Avisos' });
    if (datos.value.modulo) p.push({ id: 'publicaciones', nombre: 'Publicaciones de redes' });
    p.push({ id: 'solicitudes', nombre: 'Solicitudes', contador: datos.value.solicitudes.filter((s) => s.estado === 'NUEVA').length });
  }
  return p;
});
watch(pestanas, (p) => { if (p.length && !p.some((t) => t.id === ver.value)) ver.value = p[0].id; });

const paletaActual = computed(() => datos.value?.paletas.find((p) => p.id === datos.value.pagina.id_paleta));
const cuentasElegidas = computed(() => (datos.value?.donaciones ?? []).map((id) => datos.value.cuentas.find((c) => c.id === id)).filter(Boolean));
const opcionesCuentas = computed(() => (datos.value?.cuentas ?? []).map((c) => ({ ...c, descripcion: c.tiene_qr ? c.descripcion : `${c.descripcion} · sin QR`, inactivo: !c.tiene_qr })));
const nombreRed = (t) => datos.value?.tipos_red.find((x) => x.id === t)?.nombre ?? '';
const codigoRed = (t) => datos.value?.tipos_red.find((x) => x.id === t)?.codigo ?? null;
const ayudaRed = (t) => { const d = datos.value?.tipos_red.find((x) => x.id === t)?.atributos?.dominio; return d ? `Una dirección de ${d}` : 'Empieza con https://'; };
const nombreDia = (id) => dias.value.find((d) => d.id === id)?.nombre ?? '';
const rangoValido = computed(() => /^\d{1,3}$/.test(String(form.sol_dias_min)) && /^\d{1,3}$/.test(String(form.sol_dias_max)) && Number(form.sol_dias_max) > Number(form.sol_dias_min));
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

const abrirAviso = (a) => {
  Object.assign(formAviso, a ? { id: a.id, titulo: a.titulo, texto: a.texto, desde: String(a.desde).slice(0, 10), hasta: String(a.hasta).slice(0, 10), desdeAntes: String(a.desde).slice(0, 10) }
    : { id: null, titulo: '', texto: '', desde: hoy, hasta: '', desdeAntes: null });
  dialogoAviso.value = true;
};
const guardarAviso = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/web/avisos', { ...formAviso, transaccion: formAviso.id ? 'EDITAR_AVISO' : 'CREAR_AVISO' });
  toasts.exito(mensaje);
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

const abrirSolicitud = (s, x) => { atendiendo.value = { s, transaccion: x.transaccion }; nota.value = ''; dialogoSolicitud.value = true; };
const atender = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/web/solicitudes', { id: atendiendo.value.s.id, transaccion: atendiendo.value.transaccion, nota: nota.value });
  toasts.exito(mensaje);
  dialogoSolicitud.value = false;
  await cargar();
});

onMounted(() => ejecutar(async () => {
  const [, d] = await Promise.all([cargar(), api.get('/parametricas/clasificador/DIA_SEMANA')]);
  dias.value = d.datos;
}));
</script>
