<template>
  <PcDialog :model-value="true" :titulo="esNueva ? 'Programar misa' : 'Misa'" :descripcion="misa ? `${misa.estado_descripcion}${misa.motivo ? ` · ${misa.motivo}` : ''}` : null" ancho="amplio" formulario @update:model-value="cerrar">
  <PcSkeleton v-if="!listo" class="h-96" />
  <div v-else class="space-y-8">
    <div v-if="misa?.intenciones.length" class="flex flex-wrap gap-2 print:hidden">
      <PcBoton variante="secundario" icono="print" @click="imprimir">Imprimir intenciones</PcBoton>
      <a v-if="misa.celular_celebrante" :href="enlaceWhatsapp" target="_blank" rel="noopener"
        class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-borde bg-elevada px-4 text-sm font-semibold hover:bg-hover">
        <img src="/img/marca/whatsapp.png" alt="" class="size-5" />Enviar al celebrante por WhatsApp
      </a>
    </div>
    <form id="form-misa" class="space-y-4 print:hidden" @submit.prevent="ejecutarAccion(accionPrincipal)">
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelectClasificador v-model="form.tipo_misa" grupo="TIPO_MISA" etiqueta="Tipo de misa" requerido />
        <PcInput v-model="form.descripcion" etiqueta="Descripción" ayuda="Por ejemplo, Fiesta patronal" />
      </div>
      <div class="grid gap-4 sm:grid-cols-3">
        <PcFecha v-model="form.fecha" etiqueta="Fecha" :minimo="minimoFecha" :maximo="fecha(parametros.fecha_maxima)" requerido />
        <PcInput v-model="form.hora" etiqueta="Hora" tipo="time" requerido />
        <PcInput v-model="form.duracion_min" etiqueta="Duración (min)" tipo="number" requerido />
      </div>
      <label class="flex min-h-11 items-center gap-3 font-medium"><input v-model="form.fuera_templo" type="checkbox" class="size-5 accent-acento" />Fuera del templo</label>
      <template v-if="form.fuera_templo">
        <PcInput v-model="form.direccion" etiqueta="Dirección" requerido />
        <PcInput v-model="form.mapa_url" etiqueta="Enlace de Maps" />
        <label class="flex min-h-11 items-center gap-3 font-medium"><input v-model="form.recogen_celebrante" type="checkbox" class="size-5 accent-acento" />Vendrán a recoger al celebrante</label>
      </template>
      <PcLugarMisa v-else v-model:donde="form.donde" v-model:templo="form.id_templo" v-model:ambiente="form.id_ambiente" v-model:salon="form.salon" :parametros="parametros" :actual="misa" />
      <div class="flex flex-wrap items-end gap-2">
        <PcSelect v-model="form.id_clero" class="min-w-64 flex-1" etiqueta="Celebrante" :opciones="opcionesCelebrante" mostrar-descripcion limpiable :buscable="false" />
        <PcBoton variante="secundario" icono="auto_awesome" :cargando="proponiendo" @click="proponer">Proponer</PcBoton>
      </div>
      <PcIrModulo ruta="/clero?nuevo=1" texto="Agregar un sacerdote" modulo="Clero" />
      <p v-if="propuestos !== null" class="text-sm text-suave">
        {{ propuestos.length ? `Libres a esa hora: ${propuestos.map((p) => `${p.nombre} (${p.descripcion})`).join(', ')}.` : 'Ningún sacerdote está libre a esa hora.' }}
      </p>
      <PcTextarea v-model="form.notas" etiqueta="Notas" :filas="2" />
      <p v-if="misa?.colecta !== null && misa?.colecta !== undefined" class="text-sm">Colecta registrada: <span class="font-semibold">Bs {{ bs(misa.colecta) }}</span></p>
    </form>

    <section v-if="misa?.puede_intenciones" class="space-y-3 print:hidden">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-lg font-semibold">Celebrante externo</h2>
        <div class="flex flex-wrap gap-2">
          <PcBoton variante="secundario" icono="chat" @click="abrirWhatsapp">Pedir por WhatsApp</PcBoton>
          <PcBoton variante="secundario" icono="travel_explore" @click="abrirDirectorio">Invitar del directorio</PcBoton>
        </div>
      </div>
      <ul v-if="solicitudes.length" class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
        <li v-for="s in solicitudes" :key="s.id_solicitud" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
          <span class="min-w-0 flex-1"><span class="font-medium">{{ s.nombre }}</span> <span class="text-suave">· {{ s.medio === 'WHATSAPP' ? 'por WhatsApp' : 'invitado en el sistema' }}</span></span>
          <PcEstadoBadge :texto="s.estado_descripcion" :tono="s.estado_tono" />
          <PcAccionesWorkflow :acciones="s.acciones" @accion="(a) => responderSolicitud(s, a)" />
        </li>
      </ul>
      <p v-else class="text-sm text-suave">Si los celebrantes propios están ocupados, pida a un sacerdote externo que la celebre.</p>
    </section>

    <section v-if="misa?.servicios?.length" class="space-y-3 print:hidden">
      <h2 class="text-lg font-semibold">Servicios litúrgicos</h2>
      <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
        <li v-for="s in misa.servicios" :key="s.servicio" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm"><span class="flex-1 font-medium">{{ s.servicio }}</span><span class="text-suave">{{ s.grupo }}</span></li>
      </ul>
    </section>

    <section v-if="misa?.sacramentos?.length" class="space-y-3 print:hidden">
      <h2 class="text-lg font-semibold">Sacramentos dentro de la misa ({{ misa.sacramentos.length }})</h2>
      <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
        <li v-for="s in misa.sacramentos" :key="s.id_sacramento" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
          <RouterLink :to="`/sacramentos/${s.id_sacramento}`" class="min-w-0 flex-1 text-acento hover:underline">{{ s.tipo }} · {{ s.persona }}</RouterLink>
          <PcEstadoBadge :texto="s.estado_descripcion" :tono="s.estado_tono" />
        </li>
      </ul>
      <p class="text-sm text-suave">Si la misa cambia de fecha, hora o templo, estos sacramentos la siguen.</p>
    </section>

    <section v-if="misa" class="space-y-3">
      <div class="flex items-center justify-between gap-3 print:hidden">
        <h2 class="text-lg font-semibold">Intenciones ({{ misa.intenciones.length }}) · Bs {{ bs(totalOfrendas) }}</h2>
        <PcBoton v-if="misa.puede_intenciones && (misa.varias_intenciones || !misa.intenciones.length)" icono="add" @click="abrirIntencion(null)">Agregar intención</PcBoton>
      </div>
      <div class="hidden print:block">
        <h1 class="text-xl font-semibold">Intenciones · {{ nombreDia(misa.fecha) }}, {{ misa.hora.slice(0, 5) }}</h1>
        <p>{{ misa.fuera_templo ? misa.direccion : misa.templo }} · {{ misa.celebrante ?? '' }}</p>
      </div>
      <p v-if="!misa.intenciones.length" class="text-sm text-suave">Todavía no hay intenciones.</p>
      <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie print:border-0">
        <li v-for="(i, n) in misa.intenciones" :key="i.id_intencion" class="flex flex-wrap items-start gap-3 px-4 py-3">
          <div class="min-w-0 flex-1">
            <p class="flex flex-wrap items-center gap-2"><span class="font-semibold">{{ n + 1 }}.</span>
              <span class="rounded-full bg-acento/10 px-2.5 py-0.5 text-xs font-semibold text-acento">{{ i.tipo_nombre }}</span>
              <span v-if="i.cantidad > 1" class="text-xs text-suave">{{ i.cantidad }} nombres</span></p>
            <p class="mt-1 whitespace-pre-line">{{ i.nombres }}</p>
            <p class="text-sm text-suave print:hidden">
              {{ i.solicitante ? `Pide ${i.solicitante}` : '' }}{{ i.celular ? ` · ${i.celular}` : '' }}{{ i.solicitante || i.celular ? ' · ' : '' }}{{ textoCobro(i) }}
            </p>
          </div>
          <PcBoton variante="secundario" icono="point_of_sale" class="print:hidden" @click="abrirCobro(i)">Cobro</PcBoton>
          <PcAccionesWorkflow class="print:hidden" :acciones="i.acciones" @accion="(a) => accionIntencion(i, a)" :eliminar="{ clave: 'INTENCIONES', id: i.id_intencion, nombre: 'la intención' }" @eliminado="cargarMisa" />
        </li>
      </ul>
    </section>
  </div>

  <PcDialog v-model="dialogoWhatsapp" titulo="Pedir por WhatsApp">
    <form id="form-whatsapp" class="space-y-4" @submit.prevent="enviarWhatsapp">
      <PcSelect v-model="externo.id_clero" etiqueta="Sacerdote" :opciones="externos" mostrar-descripcion limpiable :buscable="externos.length > 6" ayuda="Elija uno o registre uno nuevo" @actualizar="actualizarMensaje" />
      <template v-if="!externo.id_clero">
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="externo.nombres" etiqueta="Nombres" requerido @update:model-value="mensajeConRetardo" />
          <PcInput v-model="externo.apellidos" etiqueta="Apellidos" requerido />
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="externo.celular" etiqueta="Celular" tipo="tel" requerido />
          <PcSelectSede v-model="externo.parroquia_origen" etiqueta="Parroquia donde trabaja (opcional)" />
        </div>
      </template>
      <PcTextarea v-model="externo.mensaje" etiqueta="Mensaje" :filas="5" requerido />
      <p class="text-sm text-suave">Se abrirá WhatsApp con este mensaje. Cuando responda, márquelo aquí como confirmado o que no puede.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="abrirWhatsapp" />
      <PcBoton variante="secundario" @click="dialogoWhatsapp = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-whatsapp" icono="chat" :cargando="guardando">Abrir WhatsApp</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoDirectorio" titulo="Invitar del directorio">
    <PcInput v-model="buscar" etiqueta="Buscar" ayuda="Nombre o parroquia" @update:model-value="buscarDirectorio" />
    <ul class="mt-3 max-h-80 divide-y divide-borde overflow-y-auto">
      <li v-for="d in directorio" :key="d.id_usuario" class="flex flex-wrap items-center justify-between gap-2 py-2">
        <span><span class="font-medium">{{ d.nombre }}</span><br><span class="text-sm text-suave">{{ [d.tipo_nombre, d.jurisdiccion, d.parroquia_texto].filter(Boolean).join(' · ') }}</span></span>
        <PcBoton variante="secundario" icono="mail" :cargando="guardando" @click="invitar(d)">Invitar a esta misa</PcBoton>
      </li>
      <li v-if="!directorio.length" class="py-3 text-sm text-suave">No hay sacerdotes en el directorio con ese nombre.</li>
    </ul>
    <template #pie><PcBoton variante="secundario" @click="dialogoDirectorio = false">Cerrar</PcBoton></template>
  </PcDialog>

  <PcCobroVarios v-model="dialogoCobroLote" origen="INTENCION" :items="itemsLote" titulo="Cobrar las intenciones con un solo recibo" @cambio="cargarMisa" />

  <PcDialog v-model="dialogoCobro" titulo="Cobro de la intención">
    <p class="mb-3 text-sm text-suave">{{ intencionCobro?.nombres }}</p>
    <PcCobro v-if="intencionCobro" origen="INTENCION" :id-origen="intencionCobro.id_intencion" @cambio="cargarMisa" />
    <template #pie><PcBoton variante="secundario" @click="dialogoCobro = false">Cerrar</PcBoton></template>
  </PcDialog>

  <PcDialog v-model="dialogoIntencion" :titulo="formIntencion.id_intencion ? 'Editar intención' : 'Agregar intenciones'" ancho="amplio">
    <form id="form-intencion" class="space-y-5" @submit.prevent="guardarIntencion">
      <section class="space-y-3">
        <h3 class="text-sm font-semibold tracking-wide text-suave uppercase">Quién las pide</h3>
        <PcSolicitante v-model:id-persona="formIntencion.id_solicitante" v-model:nombre="formIntencion.solicitante" v-model:celular="formIntencion.celular" />
        <PcInput v-model="formIntencion.celular" etiqueta="Celular" tipo="tel" />
      </section>

      <section class="space-y-3">
        <h3 class="text-sm font-semibold tracking-wide text-suave uppercase">{{ formIntencion.id_intencion ? 'Intención' : 'Intenciones' }}</h3>
        <div v-for="(r, k) in filasIntencion" :key="r.clave" class="space-y-3 rounded-2xl border border-borde bg-superficie p-4">
          <div class="flex items-center justify-between gap-2">
            <span class="text-sm font-semibold">{{ filasIntencion.length > 1 ? `Intención ${k + 1}` : 'Tipo y nombres' }}</span>
            <button v-if="filasIntencion.length > 1" type="button" class="grid size-9 place-items-center rounded-lg text-suave hover:bg-hover hover:text-peligro"
              :aria-label="`Quitar la intención ${k + 1}`" @click="filasIntencion.splice(k, 1)"><PcIcono nombre="delete" :tamano="18" /></button>
          </div>
          <PcSelect v-model="r.tipo" etiqueta="Tipo de intención" :opciones="tiposIntencion" :buscable="tiposIntencion.length > 8" ayuda="Elija el tipo" requerido />
          <PcTextarea v-model="r.nombres" etiqueta="Por quién se ofrece" :filas="Math.max(2, Math.min(6, lineasDe(r.nombres).length + 1))" ayuda="Un nombre por renglón" requerido
            @update:model-value="sincronizarCantidad(r)" />
          <PcInput v-if="misa?.varias_intenciones" v-model="r.cantidad" etiqueta="Cantidad de nombres" tipo="number"
            ayuda="Se cuenta sola con los renglones; cámbiela si un renglón incluye a varias personas" @update:model-value="r.manual = true" />
        </div>
        <PcBoton v-if="!formIntencion.id_intencion && misa?.varias_intenciones && filasIntencion.length < 30" variante="secundario" icono="add" bloque @click="agregarFila">
          Agregar otro tipo de intención
        </PcBoton>
      </section>

      <section v-if="resumenIntencion.length" class="space-y-2">
        <h3 class="text-sm font-semibold tracking-wide text-suave uppercase">Resumen · {{ resumenIntencion.length }} {{ resumenIntencion.length === 1 ? 'nombre' : 'nombres' }}</h3>
        <div class="overflow-hidden rounded-2xl border border-borde">
          <table class="w-full text-sm">
            <thead class="bg-elevada text-left text-xs text-suave uppercase"><tr><th class="px-4 py-2 font-semibold">Nombre</th><th class="px-4 py-2 font-semibold">Tipo de intención</th></tr></thead>
            <tbody class="divide-y divide-borde">
              <tr v-for="(x, k) in resumenIntencion" :key="k"><td class="px-4 py-2">{{ x.nombre }}</td><td class="px-4 py-2 text-suave">{{ x.tipo }}</td></tr>
            </tbody>
          </table>
        </div>
      </section>
      <p class="text-sm text-suave">La ofrenda sale de los aranceles. {{ formIntencion.id_intencion ? 'Se cobra con el botón Cobro.' : 'Al guardar se cobran todas juntas con un solo recibo.' }}</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarIntencion" />
      <PcBoton variante="secundario" @click="dialogoIntencion = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-intencion" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoDato" :titulo="accionActual?.transaccion === 'REGISTRAR_COLECTA' ? 'Registrar colecta' : accionActual?.transaccion === 'CANCELAR_MISA' ? 'Cancelar misa' : 'Marcar celebrada'">
    <!-- Monto y destino van juntos: el selector del celebrante es sólo para marcar la misa celebrada. -->
    <template v-if="accionActual?.transaccion === 'REGISTRAR_COLECTA'">
      <PcInput v-model="dato" etiqueta="Monto de la colecta (Bs)" modo-entrada="decimal" patron="^[0-9]{1,9}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido, por ejemplo 150.50" requerido />
      <PcSelect v-if="misa?.campanas?.length" v-model="campanaColecta" class="mt-4" etiqueta="Destino" :opciones="[{ id: 0, nombre: 'Colecta ordinaria de la parroquia' }, ...misa.campanas]" :buscable="false" :limpiable="false"
                ayuda="Una colecta especial queda reservada para la arquidiócesis" />
    </template>
    <PcTextarea v-else-if="accionActual?.transaccion === 'CANCELAR_MISA'" v-model="dato" etiqueta="Motivo" :filas="2" requerido />
    <PcSelect v-else v-model="dato" etiqueta="¿Quién la celebró?" :opciones="parametros.celebrantes ?? []" :buscable="false" requerido />
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoDato = false">Volver</PcBoton>
      <PcBoton :variante="accionActual?.transaccion === 'CANCELAR_MISA' ? 'peligro' : 'primario'" :cargando="guardando" @click="confirmarDato">Confirmar</PcBoton>
    </template>
  </PcDialog>

  <template #pie>
    <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
    <PcBoton variante="secundario" @click="cerrar">Cerrar</PcBoton>
    <PcEliminarSerie v-if="!esNueva && misa?.id_horario" :id-horario="misa.id_horario" :id-misa="misa.id_misa" :fecha-misa="misa.fecha" nombre="Misa de un horario" @eliminado="cerrar" />
    <PcEliminar v-else-if="!esNueva && misa" clave="MISAS" :id="misa.id_misa" nombre="esta misa" @eliminado="cerrar" />
    <PcBoton v-for="a in secundarias" :key="a.transaccion" :variante="a.transaccion === 'CANCELAR_MISA' ? 'peligro' : 'secundario'" :icono="a.icono" :cargando="guardando" @click="ejecutarAccion(a)">{{ a.descripcion }}</PcBoton>
    <PcBoton v-if="accionPrincipal" tipo="submit" form="form-misa" :icono="accionPrincipal.icono" :cargando="guardando">{{ accionPrincipal.descripcion }}</PcBoton>
  </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { abrirArchivo, api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useCerrarDialogo } from '@/composables/useCerrarDialogo';
import { useToasts } from '@/stores/toasts';
import { enlaceWhatsappIntenciones } from '@/utils/intenciones';
import { lugarDesde, lugarParaEnviar } from '@/utils/lugarMisa';
import { actualizarFeligres } from '@/services/feligres';

const INTENCION_VACIA = { id_intencion: null, solicitante: '', id_solicitante: null, celular: '' };
const AVANCE = ['PROGRAMAR_MISA', 'EDITAR_MISA', 'REGISTRAR_COLECTA'];

const route = useRoute();
const router = useRouter();
const cerrar = useCerrarDialogo('/misas');
const toasts = useToasts();
const { cargando: guardando, ejecutar } = useCarga();
const { cargando: proponiendo, ejecutar: ejecutarPropuesta } = useCarga();

const listo = ref(false);
const parametros = ref({});
const misa = ref(null);
const form = reactive({});
const propuestos = ref(null);
const dialogoIntencion = ref(false);
const formIntencion = reactive({ ...INTENCION_VACIA });
// Cada fila es una intención de un tipo, con uno o varios nombres (uno por renglón).
let claveFila = 0;
const filaVacia = (tipo = null) => ({ clave: (claveFila += 1), tipo, nombres: '', cantidad: '1', manual: false });
const filasIntencion = ref([filaVacia()]);
const tiposIntencion = ref([]);
const lineasDe = (t) => String(t ?? '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
const sincronizarCantidad = (r) => { if (!r.manual) r.cantidad = String(Math.max(1, lineasDe(r.nombres).length)); };
const agregarFila = () => filasIntencion.value.push(filaVacia());
const nombreTipo = (id) => tiposIntencion.value.find((x) => x.id === id)?.nombre ?? 'Sin tipo';
const resumenIntencion = computed(() => filasIntencion.value.flatMap((r) => lineasDe(r.nombres).map((nombre) => ({ nombre, tipo: nombreTipo(r.tipo) }))));
const limpiarIntencion = () => {
  Object.assign(formIntencion, INTENCION_VACIA, { id_intencion: formIntencion.id_intencion });
  filasIntencion.value = [filaVacia()];
};
// Cobro de todas las intenciones de un pedido con un solo recibo.
const dialogoCobroLote = ref(false);
const loteCobro = ref(null);
const itemsLote = computed(() => (misa.value?.intenciones ?? []).filter((i) => loteCobro.value && i.id_lote === loteCobro.value)
  .map((i) => ({ id: i.id_intencion, titulo: `Intención de misa: ${i.tipo_nombre}`, detalle: i.nombres, cobro: i.cobro })));
const abrirCobroLote = (lote) => {
  loteCobro.value = lote;
  if (itemsLote.value.some((i) => i.cobro?.puede_cobrar)) dialogoCobroLote.value = true;
};
const dialogoDato = ref(false);
const accionActual = ref(null);
const dato = ref('');
const campanaColecta = ref(0);

const esNueva = computed(() => route.params.id === 'nueva');
const fecha = (v) => (v ? String(v).slice(0, 10) : '');
const bs = (v) => Number(v).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nombreDia = (v) => new Date(`${fecha(v)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' });
const hoy = computed(() => fecha(parametros.value.hoy));
const minimoFecha = computed(() => (misa.value && fecha(misa.value.fecha) < hoy.value ? fecha(misa.value.fecha) : hoy.value));
const totalOfrendas = computed(() => (misa.value?.intenciones ?? []).reduce((s, i) => s + Number(i.cobro?.monto ?? 0), 0));
const dialogoCobro = ref(false);
const intencionCobro = ref(null);
// Si la intención es parte de un pedido con otras por cobrar, se cobran juntas; si no, sola.
const abrirCobro = (i) => {
  const pendientes = (misa.value?.intenciones ?? []).filter((x) => i.id_lote && x.id_lote === i.id_lote && x.cobro?.puede_cobrar);
  if (!i.cobro?.cobro && pendientes.length > 1) return abrirCobroLote(i.id_lote);
  intencionCobro.value = i;
  dialogoCobro.value = true;
  return undefined;
};
const textoCobro = (i) => {
  const c = i.cobro;
  if (c.cobro) return `Bs ${bs(c.cobro.monto)} · cobrado, recibo ${c.cobro.numero}`;
  if (c.sin_configurar) return 'sin monto en Aranceles';
  if (c.no_cobra) return 'no se cobra';
  if (c.exonerado) return 'exonerada';
  return `Bs ${bs(c.monto)} · por cobrar${c.ajuste?.estado === 'SOLICITADO' ? ' · ajuste por autorizar' : ''}`;
};
const opcionesCelebrante = computed(() => {
  const libres = new Set((propuestos.value ?? []).map((p) => p.id));
  return (parametros.value.celebrantes ?? []).map((c) => ({ ...c, descripcion: propuestos.value && libres.has(c.id) ? `${c.descripcion} · libre` : c.descripcion }));
});

const acciones = computed(() => (esNueva.value ? (parametros.value.acciones ?? []).filter((a) => a.transaccion === 'PROGRAMAR_MISA') : misa.value?.acciones ?? []));
const accionPrincipal = computed(() => AVANCE.map((t) => acciones.value.find((a) => a.transaccion === t && t !== 'REGISTRAR_COLECTA')).find(Boolean) ?? null);
const secundarias = computed(() => acciones.value.filter((a) => a !== accionPrincipal.value));

const enlaceWhatsapp = computed(() => enlaceWhatsappIntenciones(misa.value));

const llenar = (m) => Object.assign(form, m ? {
  tipo_misa: m.tipo_misa, descripcion: m.descripcion ?? '', fecha: fecha(m.fecha), hora: m.hora.slice(0, 5), duracion_min: String(m.duracion_min),
  fuera_templo: m.fuera_templo, direccion: m.direccion ?? '', mapa_url: m.mapa_url ?? '', recogen_celebrante: m.recogen_celebrante,
  id_templo: m.id_templo ?? parametros.value.templos?.find((t) => t.principal)?.id ?? null, ...lugarDesde(m, parametros.value), id_clero: m.id_clero, notas: m.notas ?? '',
} : {
  tipo_misa: null, descripcion: '', fecha: '', hora: '', duracion_min: String(parametros.value.duracion ?? 60), fuera_templo: false, direccion: '',
  mapa_url: '', recogen_celebrante: false, id_templo: parametros.value.templos?.find((t) => t.principal)?.id ?? null, donde: 'TEMPLO', id_ambiente: null, salon: '', id_clero: null, notas: '',
});

const limpiar = () => { llenar(esNueva.value ? null : misa.value); propuestos.value = null; };

const cargarMisa = async () => {
  misa.value = await api.get(`/misas/${route.params.id}`);
  llenar(misa.value);
  if (misa.value.puede_intenciones) await cargarSolicitudes();
};

const proponer = () => ejecutarPropuesta(async () => {
  if (!form.fecha || !form.hora) { toasts.error('Indique primero fecha y hora'); return; }
  const q = new URLSearchParams({ fecha: form.fecha, hora: form.hora, duracion: form.duracion_min || 60, ...(misa.value ? { excluir: misa.value.id_misa } : {}) });
  propuestos.value = (await api.get(`/misas/proponer?${q}`)).datos;
  if (propuestos.value.length && !form.id_clero) form.id_clero = propuestos.value[0].id;
});

const enviar = (datos) => ejecutar(async () => {
  const { mensaje, id } = await api.post('/misas', { id_misa: misa.value?.id_misa ?? null, ...datos });
  toasts.exito(mensaje);
  dialogoDato.value = false;
  // Se queda donde se abrió: en Misas o sobre el Inicio.
  if (esNueva.value) router.replace(route.path.replace(/nueva$/, String(id)));
  else await cargarMisa();
});

const ejecutarAccion = (a) => {
  if (!a) return;
  if (['PROGRAMAR_MISA', 'EDITAR_MISA'].includes(a.transaccion)) { const { donde, ...datos } = form; enviar({ ...datos, ...(form.fuera_templo ? {} : lugarParaEnviar(form, parametros.value)), transaccion: a.transaccion }); return; }
  accionActual.value = a;
  campanaColecta.value = misa.value?.id_campana ?? 0;
  dato.value = a.transaccion === 'REGISTRAR_COLECTA' ? String(misa.value.colecta ?? '') : a.transaccion === 'MARCAR_CELEBRADA' ? misa.value.id_clero : '';
  dialogoDato.value = true;
};

const confirmarDato = () => {
  const t = accionActual.value.transaccion;
  enviar({ transaccion: t, ...(t === 'REGISTRAR_COLECTA' ? { colecta: dato.value, id_campana: campanaColecta.value || null } : t === 'CANCELAR_MISA' ? { motivo: dato.value } : { id_clero: dato.value }) });
};

const abrirIntencion = async (i) => {
  if (!tiposIntencion.value.length) tiposIntencion.value = (await api.get('/parametricas/clasificador/TIPO_INTENCION')).datos;
  Object.assign(formIntencion, INTENCION_VACIA, i ? { id_intencion: i.id_intencion, solicitante: i.solicitante ?? '', id_solicitante: i.id_solicitante, celular: i.celular ?? '' } : {});
  filasIntencion.value = [i ? { ...filaVacia(i.tipo), nombres: i.nombres, cantidad: String(i.cantidad), manual: true } : filaVacia()];
  dialogoIntencion.value = true;
};

const enviarIntencion = (datos) => ejecutar(async () => {
  const { mensaje } = await api.post('/misas/intenciones', { id_misa: misa.value.id_misa, ...datos });
  toasts.exito(mensaje);
  dialogoIntencion.value = false;
  await cargarMisa();
  return true;
});

const datosFila = (r) => ({ tipo: r.tipo, nombres: lineasDe(r.nombres).join('\n'), cantidad: misa.value?.varias_intenciones ? r.cantidad : '1' });
// El celular escrito pasa al registro del feligrés que pide la intención.
const actualizarSolicitante = async () => {
  const aviso = await actualizarFeligres(formIntencion.id_solicitante, { celular: formIntencion.celular });
  if (aviso) toasts.exito(aviso);
};
const guardarIntencion = () => {
  if (formIntencion.id_intencion) {
    return enviarIntencion({ ...formIntencion, ...datosFila(filasIntencion.value[0]), transaccion: 'EDITAR_INTENCION' }).then((ok) => ok && actualizarSolicitante());
  }
  // Un pedido: todas se registran juntas y luego se cobran con un solo recibo.
  return ejecutar(async () => {
    const { mensaje, id } = await api.post('/misas/intenciones', { id_misa: misa.value.id_misa, ...formIntencion, intenciones: filasIntencion.value.map(datosFila) });
    toasts.exito(mensaje);
    await actualizarSolicitante();
    dialogoIntencion.value = false;
    await cargarMisa();
    abrirCobroLote(id);
  });
};

const accionIntencion = (i, a) => {
  if (a.transaccion === 'EDITAR_INTENCION') abrirIntencion(i);
  else enviarIntencion({ id_intencion: i.id_intencion, transaccion: a.transaccion });
};

// ---------------------------------------------------------------- celebrante externo
const solicitudes = ref([]);
const externos = ref([]);
const dialogoWhatsapp = ref(false);
const dialogoDirectorio = ref(false);
const directorio = ref([]);
const buscar = ref('');
const EXTERNO_VACIO = { id_clero: null, nombres: '', apellidos: '', celular: '', parroquia_origen: '', mensaje: '' };
const externo = reactive({ ...EXTERNO_VACIO });

const cargarSolicitudes = async () => {
  const d = await api.get(`/misas/${misa.value.id_misa}/solicitudes`);
  solicitudes.value = d.solicitudes;
  externos.value = d.externos;
};

const mensajePara = async (nombre) => (await api.get(`/misas/${misa.value.id_misa}/mensaje?nombre=${encodeURIComponent(nombre)}`)).mensaje;

const actualizarMensaje = async () => {
  const elegido = externos.value.find((e) => e.id === externo.id_clero);
  externo.mensaje = await mensajePara((elegido?.nombre ?? externo.nombres).split(' ')[0]);
};

let retardoMensaje;
const mensajeConRetardo = () => {
  clearTimeout(retardoMensaje);
  retardoMensaje = setTimeout(actualizarMensaje, 400);
};

const abrirWhatsapp = async () => {
  Object.assign(externo, EXTERNO_VACIO);
  await actualizarMensaje();
  dialogoWhatsapp.value = true;
};

const enviarWhatsapp = () => ejecutar(async () => {
  const celular = externos.value.find((e) => e.id === externo.id_clero)?.celular ?? externo.celular;
  const { mensaje } = await api.post('/misas/solicitudes', { ...externo, id_misa: misa.value.id_misa, transaccion: 'SOLICITAR_WHATSAPP' });
  window.open(`https://wa.me/591${celular}?text=${encodeURIComponent(externo.mensaje)}`, '_blank', 'noopener');
  toasts.exito(mensaje);
  dialogoWhatsapp.value = false;
  await cargarSolicitudes();
});

let temporizador;
const buscarDirectorio = () => {
  clearTimeout(temporizador);
  temporizador = setTimeout(async () => { directorio.value = (await api.get(`/misas/directorio?buscar=${encodeURIComponent(buscar.value)}`)).datos; }, 300);
};

const abrirDirectorio = () => ejecutar(async () => {
  buscar.value = '';
  directorio.value = (await api.get('/misas/directorio')).datos;
  dialogoDirectorio.value = true;
});

const invitar = (d) => ejecutar(async () => {
  const { mensaje } = await api.post('/misas/solicitudes', {
    transaccion: 'INVITAR_SISTEMA', id_usuario: d.id_usuario, id_misa: misa.value.id_misa, mensaje: await mensajePara(d.nombre.split(' ')[0]),
  });
  toasts.exito(mensaje);
  dialogoDirectorio.value = false;
  await cargarSolicitudes();
});

const responderSolicitud = (s, a) => ejecutar(async () => {
  const { mensaje } = await api.post('/misas/solicitudes', { id_solicitud: s.id_solicitud, transaccion: a.transaccion });
  toasts.exito(mensaje);
  // Quien confirma pasa a la lista de celebrantes.
  parametros.value = await api.get('/misas/parametros');
  await cargarMisa();
});

// Hoja con los datos de la misa y sus intenciones, agrupadas por tipo, para el celebrante.
const imprimir = () => ejecutar(() => abrirArchivo(`/misas/${misa.value.id_misa}/intenciones.pdf`));

watch(() => route.params.id, (id, anterior) => {
  if (id && anterior && id !== 'nueva') ejecutar(cargarMisa);
});

onMounted(() => ejecutar(async () => {
  parametros.value = await api.get('/misas/parametros');
  if (esNueva.value) llenar(null);
  else await cargarMisa();
  listo.value = true;
  // Desde el registro rápido del Inicio llega a agregar una intención.
  if (route.query.intencion && misa.value?.puede_intenciones) abrirIntencion(null);
}));
</script>
