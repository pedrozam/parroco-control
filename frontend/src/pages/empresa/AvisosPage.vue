<template>
  <PcPageHeader titulo="Avisos" descripcion="Comunicados de la empresa: por correo, en la campana de cada persona y, si se elige, como popup o en la página pública">
    <PcBoton icono="add" @click="abrir">Nuevo aviso</PcBoton>
  </PcPageHeader>

  <PcSkeleton v-if="!d" class="h-40" />
  <template v-else>
    <PcEmptyState v-if="!d.avisos.length" icono="campaign" titulo="Todavía no hay avisos" />
    <ul v-else class="space-y-2">
      <li v-for="a in d.avisos" :key="a.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
        <div class="flex flex-wrap items-start gap-3">
          <span class="min-w-0 flex-1"><b>{{ a.titulo }}</b>
            <span class="block text-xs text-suave">{{ a.estado === 'PROGRAMADO' ? 'Sale el' : 'Salió el' }} {{ fechaHora(a.enviar_en) }} · {{ a.por }} · {{ resumenFiltros(a.filtros) }}</span>
            <span class="block text-xs text-suave">Publicado {{ a.dias_publicacion }} día(s), hasta el {{ fechaHora(a.hasta) }} · {{ a.popup ? `popup ${a.dias_popup} día(s)` : 'sin popup' }}</span>
            <span v-if="a.total !== null && a.filtros.destinatarios !== 'PUBLICO'" class="block text-xs text-suave">{{ a.total }} persona(s) · {{ a.correos }} correo(s) enviados{{ a.errores ? ` · ${a.errores} con error` : '' }} · {{ a.leidos }} lo leyeron</span></span>
          <PcEstadoBadge v-if="a.vigente" texto="Vigente" tono="exito" />
          <PcEstadoBadge :texto="ESTADOS[a.estado].texto" :tono="ESTADOS[a.estado].tono" />
          <PcBoton v-if="a.estado === 'PROGRAMADO'" variante="secundario" icono="cancel" :cargando="guardando" @click="cancelar(a)">Cancelar</PcBoton>
        </div>
        <details class="mt-2 text-suave"><summary class="cursor-pointer">Ver el mensaje</summary><p class="mt-1 whitespace-pre-line text-texto">{{ a.mensaje }}</p></details>
      </li>
    </ul>
  </template>

  <PcDialog v-model="dialogo" titulo="Nuevo aviso" ancho="amplio" formulario>
    <form id="form-aviso" class="space-y-4" @submit.prevent="guardar">
      <PcInput v-model="f.titulo" etiqueta="Título" ayuda="También es el asunto del correo" requerido />
      <PcTextarea v-model="f.mensaje" etiqueta="Mensaje" :filas="8" :largo="5000" requerido />
      <fieldset class="space-y-3 rounded-2xl border border-borde p-4">
        <legend class="px-1 text-sm font-semibold">A quién le llega</legend>
        <div class="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Destinatarios">
          <label v-for="x in DESTINATARIOS" :key="x.id" class="flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm" :class="f.destinatarios === x.id ? 'border-acento bg-acento/10' : 'border-borde'">
            <input v-model="f.destinatarios" type="radio" :value="x.id" class="mt-0.5 size-5 accent-acento" />
            <span><b>{{ x.nombre }}</b><span class="block text-suave">{{ x.texto }}</span></span>
          </label>
        </div>
        <template v-if="deLugares">
          <PcSelect v-model="f.tipos" etiqueta="Tipo de lugar" :opciones="TIPOS" multiple :buscable="false" ayuda="Todos" />
          <PcSelect v-model="f.circunscripciones" etiqueta="Diócesis" :opciones="d?.filtros.diocesis ?? []" multiple ayuda="Todas" />
          <PcSelect v-model="f.estados" etiqueta="Estado de la suscripción" :opciones="d?.filtros.estados ?? []" multiple :buscable="false" ayuda="Todos" />
        </template>
        <p v-if="f.destinatarios === 'PUBLICO'" class="text-sm text-suave" role="status"><PcIcono nombre="public" :tamano="18" class="align-middle text-acento" />
          Lo ve cualquier visitante del portal en la campana. No se envían correos; «Ya he leído» se recuerda en su navegador.</p>
        <p v-else class="text-sm" role="status"><PcIcono nombre="group" :tamano="18" class="align-middle text-acento" />
          {{ total === null ? 'Calculando…' : total === 0 ? 'Hoy no le llega a nadie con estos filtros.' : `Hoy le llegaría a ${total} persona(s).` }}</p>
      </fieldset>
      <fieldset class="space-y-3 rounded-2xl border border-borde p-4">
        <legend class="px-1 text-sm font-semibold">Cuánto tiempo se ve</legend>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="f.dias_publicacion" etiqueta="Días de publicación" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="Un número de días"
            :ayuda="`En la campana desde que sale; de 1 a ${d?.filtros.dias_maximo ?? 90}`" requerido />
          <PcInput v-if="f.popup" v-model="f.dias_popup" etiqueta="Días como popup" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="Un número de días"
            ayuda="No más que los de publicación" requerido />
        </div>
        <label class="flex min-h-11 items-start gap-3 text-sm"><input v-model="f.popup" type="checkbox" class="mt-0.5 size-5 accent-acento" />
          <span>Que salga como popup<span class="block text-suave">Se abre solo al entrar y pide pulsar «Ya he leído»; después no vuelve a abrirse, pero se puede releer desde la campana.</span></span></label>
      </fieldset>
      <fieldset class="space-y-3 rounded-2xl border border-borde p-4">
        <legend class="px-1 text-sm font-semibold">Cuándo sale</legend>
        <div class="flex flex-wrap gap-4 text-sm">
          <label class="flex min-h-11 items-center gap-2"><input v-model="f.programar" type="radio" :value="false" class="size-5 accent-acento" />Ahora</label>
          <label class="flex min-h-11 items-center gap-2"><input v-model="f.programar" type="radio" :value="true" class="size-5 accent-acento" />Programarlo</label>
        </div>
        <div v-if="f.programar" class="grid gap-4 sm:grid-cols-2">
          <PcFecha v-model="f.fecha" etiqueta="Fecha" :minimo="hoy" :maximo="maximo" :ayuda="`Hasta ${d?.filtros.dias_programar ?? 90} días adelante`" requerido />
          <PcInput v-model="f.hora" etiqueta="Hora" tipo="time" requerido />
        </div>
        <p class="text-xs text-suave">Los destinatarios se calculan cuando sale. Los correos salen por tandas para no pasar el límite diario; en el sistema se ve enseguida.</p>
      </fieldset>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-aviso" icono="send" :cargando="guardando">{{ f.programar ? 'Programar' : 'Enviar ahora' }}</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const ESTADOS = { PROGRAMADO: { texto: 'Programado', tono: 'info' }, ENVIANDO: { texto: 'Enviando', tono: 'alerta' }, ENVIADO: { texto: 'Enviado', tono: 'exito' }, CANCELADO: { texto: 'Cancelado', tono: 'neutro' } };
const DESTINATARIOS = [
  { id: 'TITULARES', nombre: 'Titulares', texto: 'Párrocos y responsables de movimiento', corto: 'titulares' },
  { id: 'TODOS', nombre: 'Todo el personal de los lugares', texto: 'Todos los usuarios de parroquias y movimientos, menos los participantes de viajes', corto: 'todo el personal' },
  { id: 'EMPRESA', nombre: 'Personal de la empresa', texto: 'Superadministración, soporte, contabilidad y demás perfiles de la empresa', corto: 'personal de la empresa' },
  { id: 'COLABORADORES', nombre: 'Colaboradores aceptados', texto: 'Comercializadores, transcriptores y profesionales aceptados que tienen cuenta', corto: 'colaboradores' },
  { id: 'TRANSCRIPTORES', nombre: 'Transcriptores', texto: 'Operadores de transcripción y colaboradores transcriptores con cuenta', corto: 'transcriptores' },
  { id: 'PUBLICO', nombre: 'Página pública', texto: 'Los visitantes del portal, en la campana', corto: 'página pública' },
];
const TIPOS = [{ id: 'PARROQUIA', nombre: 'Parroquias' }, { id: 'MOVIMIENTO', nombre: 'Movimientos' }];

const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const d = ref(null);
const dialogo = ref(false);
const total = ref(null);
// Los días por defecto vienen de la configuración (7 de publicación y 3 de popup).
const VACIO = () => ({ titulo: '', mensaje: '', destinatarios: 'TITULARES', tipos: [], circunscripciones: [], estados: [], programar: false, fecha: '', hora: '09:00',
  dias_publicacion: String(d.value?.filtros.dias_publicacion ?? 7), popup: Number(d.value?.filtros.dias_popup ?? 3) > 0, dias_popup: String(d.value?.filtros.dias_popup || 3) });
const f = reactive(VACIO());
// Los filtros de lugar sólo valen para parroquias y movimientos.
const deLugares = computed(() => ['TITULARES', 'TODOS'].includes(f.destinatarios));

const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/La_Paz' });
const maximo = computed(() => { const x = new Date(`${hoy}T12:00:00`); x.setDate(x.getDate() + (d.value?.filtros.dias_programar ?? 90)); return x.toLocaleDateString('en-CA'); });
const fechaHora = (x) => new Date(x).toLocaleString('es-BO', { dateStyle: 'medium', timeStyle: 'short' });
const nombres = (lista, opciones) => lista.map((id) => opciones.find((o) => String(o.id) === String(id))?.nombre ?? id).join(', ');
const resumenFiltros = (x) => [DESTINATARIOS.find((g) => g.id === (x.destinatarios ?? 'TITULARES'))?.corto,
  x.tipos?.length ? nombres(x.tipos, TIPOS).toLowerCase() : null,
  x.circunscripciones?.length ? nombres(x.circunscripciones, d.value?.filtros.diocesis ?? []) : null,
  x.estados?.length ? nombres(x.estados, d.value?.filtros.estados ?? []) : null].filter(Boolean).join(' · ');

const filtros = () => (deLugares.value ? { destinatarios: f.destinatarios, tipos: f.tipos, circunscripciones: f.circunscripciones, estados: f.estados }
  : { destinatarios: f.destinatarios, tipos: [], circunscripciones: [], estados: [] });
let espera;
watch(() => JSON.stringify(filtros()), () => {
  if (!dialogo.value) return;
  total.value = null;
  clearTimeout(espera);
  espera = setTimeout(async () => { total.value = (await api.post('/avisos/empresa/contar', filtros()).catch(() => ({ total: null }))).total; }, 300);
}, { immediate: false });

const cargar = () => ejecutar(async () => { d.value = await api.get('/avisos/empresa'); });
const limpiar = () => Object.assign(f, VACIO());
const abrir = async () => {
  limpiar();
  dialogo.value = true;
  total.value = (await api.post('/avisos/empresa/contar', filtros()).catch(() => ({ total: null }))).total;
};
const guardar = () => ejecutarGuardado(async () => {
  const r = await api.post('/avisos/empresa', { transaccion: 'CREAR_AVISO', titulo: f.titulo, mensaje: f.mensaje, ...filtros(),
    enviar_en: f.programar ? `${f.fecha}T${f.hora}` : null, dias_publicacion: f.dias_publicacion, popup: f.popup, dias_popup: f.popup ? f.dias_popup : null });
  toasts.exito(r.mensaje);
  dialogo.value = false;
  await cargar();
});
const cancelar = (a) => ejecutarGuardado(async () => {
  const r = await api.post('/avisos/empresa', { transaccion: 'CANCELAR_AVISO', id: a.id });
  toasts.exito(r.mensaje);
  await cargar();
});

onMounted(cargar);
</script>
