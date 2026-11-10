<template>
  <PcPageHeader titulo="Avisos" descripcion="Comunicados de la empresa a parroquias y movimientos, por correo y en el inicio de cada persona">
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
            <span v-if="a.total !== null" class="block text-xs text-suave">{{ a.total }} persona(s) · {{ a.correos }} correo(s) enviados{{ a.errores ? ` · ${a.errores} con error` : '' }} · {{ a.leidos }} lo leyeron</span></span>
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
        <PcSelect v-model="f.tipos" etiqueta="Tipo de lugar" :opciones="TIPOS" multiple :buscable="false" ayuda="Todos" />
        <PcSelect v-model="f.circunscripciones" etiqueta="Diócesis" :opciones="d?.filtros.diocesis ?? []" multiple ayuda="Todas" />
        <PcSelect v-model="f.estados" etiqueta="Estado de la suscripción" :opciones="d?.filtros.estados ?? []" multiple :buscable="false" ayuda="Todos" />
        <p class="text-sm" role="status"><PcIcono nombre="group" :tamano="18" class="align-middle text-acento" />
          {{ total === null ? 'Calculando…' : total === 0 ? 'Hoy no le llega a nadie con estos filtros.' : `Hoy le llegaría a ${total} persona(s).` }}</p>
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
const DESTINATARIOS = [{ id: 'TITULARES', nombre: 'Sólo titulares', texto: 'Párrocos y responsables de movimiento' }, { id: 'TODOS', nombre: 'Todo el personal', texto: 'Todos los usuarios de esos lugares, menos los participantes de viajes' }];
const TIPOS = [{ id: 'PARROQUIA', nombre: 'Parroquias' }, { id: 'MOVIMIENTO', nombre: 'Movimientos' }];

const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const d = ref(null);
const dialogo = ref(false);
const total = ref(null);
const VACIO = () => ({ titulo: '', mensaje: '', destinatarios: 'TITULARES', tipos: [], circunscripciones: [], estados: [], programar: false, fecha: '', hora: '09:00' });
const f = reactive(VACIO());

const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/La_Paz' });
const maximo = computed(() => { const x = new Date(`${hoy}T12:00:00`); x.setDate(x.getDate() + (d.value?.filtros.dias_programar ?? 90)); return x.toLocaleDateString('en-CA'); });
const fechaHora = (x) => new Date(x).toLocaleString('es-BO', { dateStyle: 'medium', timeStyle: 'short' });
const nombres = (lista, opciones) => lista.map((id) => opciones.find((o) => String(o.id) === String(id))?.nombre ?? id).join(', ');
const resumenFiltros = (x) => [x.destinatarios === 'TODOS' ? 'todo el personal' : 'titulares',
  x.tipos?.length ? nombres(x.tipos, TIPOS).toLowerCase() : null,
  x.circunscripciones?.length ? nombres(x.circunscripciones, d.value?.filtros.diocesis ?? []) : null,
  x.estados?.length ? nombres(x.estados, d.value?.filtros.estados ?? []) : null].filter(Boolean).join(' · ');

const filtros = () => ({ destinatarios: f.destinatarios, tipos: f.tipos, circunscripciones: f.circunscripciones, estados: f.estados });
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
    enviar_en: f.programar ? `${f.fecha}T${f.hora}` : null });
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
