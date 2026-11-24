<template>
  <div class="mb-3 flex flex-wrap items-center gap-2">
    <p class="flex-1 text-sm text-suave">
      Elija dónde se ve cada video: en «¿Qué es Párroco Control?», con el botón «Ver videos de presentación», o en la tarjeta de un módulo de
      «Todo lo que administra una parroquia», con el botón «Ver video». Cada video lleva una versión horizontal, para la computadora, y una vertical,
      para el celular: el portal muestra la que va con la pantalla y, si falta, la otra. Hasta {{ limites.max_cantidad }} videos por lugar, {{ formatosTexto }} de {{ limites.max_mb }} MB cada archivo.
    </p>
    <PcBoton icono="cloud_upload" :deshabilitado="!d" @click="abrirSubida(null)">Subir video</PcBoton>
  </div>

  <PcSkeleton v-if="!d" class="h-40" />
  <PcEmptyState v-else-if="!lista.length" icono="video_library" titulo="Todavía no hay videos">
    <p class="text-sm text-suave">Sin videos, el portal no muestra los botones para verlos.</p>
  </PcEmptyState>

  <!-- Por lugar, en el orden en que se ven -->
  <section v-for="g in grupos" :key="g.clave" class="mb-5">
    <h3 class="mb-2 flex items-center gap-1.5 text-sm font-semibold">
      <PcIcono :nombre="g.clave === QUE_ES ? 'info' : 'widgets'" :tamano="18" class="text-acento" />{{ g.nombre }}<span class="font-normal text-suave">· {{ g.videos.length }}</span>
    </h3>
    <ul class="grid gap-3 lg:grid-cols-2">
      <li v-for="(v, i) in g.videos" :key="v.id" class="rounded-2xl border border-borde bg-superficie p-3">
        <div class="flex flex-wrap items-start gap-1">
          <p class="min-w-0 flex-1 pt-2 font-semibold break-words">{{ v.titulo }}</p>
          <button type="button" :class="icono" :disabled="i === 0 || ocupado" :aria-label="`Subir ${v.titulo} en el orden`" @click="mover(g, i, -1)"><PcIcono nombre="arrow_upward" :tamano="20" /></button>
          <button type="button" :class="icono" :disabled="i === g.videos.length - 1 || ocupado" :aria-label="`Bajar ${v.titulo} en el orden`" @click="mover(g, i, 1)"><PcIcono nombre="arrow_downward" :tamano="20" /></button>
          <button type="button" :class="icono" :disabled="ocupado" :aria-label="`Editar ${v.titulo}`" @click="abrirEdicion(v)"><PcIcono nombre="edit" :tamano="20" /></button>
          <button type="button" :class="[icono, 'hover:text-peligro']" :disabled="ocupado" :aria-label="`Eliminar ${v.titulo}`" @click="porEliminar = v"><PcIcono nombre="delete" :tamano="20" /></button>
        </div>
        <div class="mt-2 grid grid-cols-2 gap-3">
          <div v-for="f in FORMATOS" :key="f.id" class="flex flex-col gap-1 rounded-xl border border-borde bg-elevada p-2">
            <p class="flex items-center gap-1 text-xs font-semibold"><PcIcono :nombre="f.icono" :tamano="16" class="text-acento" />{{ f.nombre }}</p>
            <template v-if="v.archivos[f.id]">
              <video :src="urlApi(`/publico/videos/${v.archivos[f.id].archivo}#t=0.1`)" preload="metadata" muted playsinline controls
                     class="mx-auto max-h-48 w-full rounded-lg bg-black object-contain" :class="f.id === 'VERTICAL' ? 'aspect-9/16 max-w-27' : 'aspect-video'" />
              <p class="text-xs text-suave">{{ detalle(v.archivos[f.id]) }}</p>
              <p v-if="v.archivos[f.id].sin_archivo" class="flex items-start gap-1 text-xs text-alerta">
                <PcIcono nombre="warning" :tamano="16" class="shrink-0" />El archivo no está en el servidor (por ejemplo, tras restaurar un respaldo). Quítelo y vuelva a subirlo.
              </p>
              <button v-if="Object.keys(v.archivos).length > 1" type="button" class="mt-auto inline-flex min-h-9 items-center gap-1 self-start text-xs font-semibold text-suave hover:text-peligro"
                      :disabled="ocupado" @click="quitarVersion(v, f)"><PcIcono nombre="delete" :tamano="16" />Quitar</button>
            </template>
            <button v-else type="button" class="flex min-h-24 flex-1 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-borde text-center text-xs text-suave hover:bg-hover"
                    @click="abrirSubida(v, f.id)">
              <PcIcono nombre="upload" :tamano="22" class="text-acento" />Subir la versión {{ f.corto }}
            </button>
          </div>
        </div>
      </li>
    </ul>
  </section>

  <!-- Subir un video nuevo o la otra versión de uno existente -->
  <PcDialog v-model="dialogoSubida" :titulo="nuevo.video ? `Versión ${FORMATOS.find((f) => f.id === nuevo.formato)?.corto}: ${nuevo.video.titulo}` : 'Subir video'" formulario>
    <form id="form-video-subir" class="space-y-4" @submit.prevent="subir">
      <label class="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-borde bg-elevada p-3 text-center text-sm transition hover:bg-hover"
             :class="subiendo && 'pointer-events-none opacity-60'">
        <PcIcono nombre="upload_file" :tamano="26" class="text-acento" />
        <span class="font-semibold break-all">{{ nuevo.archivo ? nuevo.archivo.name : 'Elegir video *' }}</span>
        <span class="text-xs text-suave">{{ nuevo.archivo ? detalle({ tamano: nuevo.archivo.size, duracion: nuevo.duracion, ancho: nuevo.ancho, alto: nuevo.alto }) : `${formatosTexto}, hasta ${limites.max_mb} MB` }}</span>
        <input ref="entrada" type="file" class="sr-only" :accept="aceptar" @change="elegir" />
      </label>
      <fieldset v-if="!nuevo.video">
        <legend class="mb-2 text-sm font-medium">Versión <span class="text-peligro">*</span></legend>
        <div class="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Versión del video">
          <label v-for="f in FORMATOS" :key="f.id" class="flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm" :class="nuevo.formato === f.id ? 'border-acento bg-acento/10' : 'border-borde'">
            <input v-model="nuevo.formato" type="radio" :value="f.id" class="mt-0.5 size-5 accent-acento" />
            <span><b>{{ f.nombre }}</b><span class="block text-suave">{{ f.texto }}</span></span>
          </label>
        </div>
        <p v-if="aviso" class="mt-2 text-xs text-alerta">{{ aviso }}</p>
      </fieldset>
      <p v-else-if="aviso" class="text-xs text-alerta">{{ aviso }}</p>
      <VideoLugar v-if="!nuevo.video" v-model:titulo="nuevo.titulo" v-model:seccion="nuevo.seccion" v-model:id-modulo="nuevo.id_modulo" :modulos="d?.modulos ?? []" />
      <p v-if="!nuevo.video && llena(nuevo)" class="rounded-xl bg-acento/10 px-3 py-2 text-sm text-acento">Ese lugar ya tiene {{ limites.max_cantidad }} videos, el máximo. Elimine uno o elija otro lugar.</p>
      <div v-if="subiendo" class="space-y-1">
        <PcProgreso etiqueta="Subiendo" :valor="avance" :total="100" />
        <p v-if="avance === 100" class="text-xs text-suave">Guardando en el servidor…</p>
      </div>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" :deshabilitado="subiendo" @click="limpiarSubida(nuevo.video, nuevo.video ? nuevo.formato : null)" />
      <PcBoton variante="secundario" :deshabilitado="subiendo" @click="dialogoSubida = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-video-subir" icono="cloud_upload" :cargando="subiendo" :deshabilitado="!nuevo.archivo || !nuevo.formato || (!nuevo.video && llena(nuevo))">Subir</PcBoton>
    </template>
  </PcDialog>

  <!-- Editar título y lugar -->
  <PcDialog v-model="dialogoEdicion" titulo="Editar video" formulario>
    <form id="form-video-editar" class="space-y-4" @submit.prevent="guardarEdicion">
      <VideoLugar v-model:titulo="edicion.titulo" v-model:seccion="edicion.seccion" v-model:id-modulo="edicion.id_modulo" :modulos="d?.modulos ?? []" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(edicion, { titulo: '', seccion: null, id_modulo: null })" />
      <PcBoton variante="secundario" @click="dialogoEdicion = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-video-editar" :cargando="ocupado">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog :model-value="Boolean(porEliminar)" titulo="Eliminar video" @update:model-value="porEliminar = null">
    <p class="text-suave">«{{ porEliminar?.titulo }}» se quita del portal con sus dos versiones, y los archivos se borran del servidor. No se puede recuperar.</p>
    <template #pie>
      <PcBoton variante="secundario" @click="porEliminar = null">Cancelar</PcBoton>
      <PcBoton variante="peligro" icono="delete" :cargando="ocupado" @click="eliminar">Eliminar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Sistema > Portal > Videos: subir (con avance) cada video en versión horizontal y vertical, elegir dónde se ve (Qué es
// Párroco Control o la tarjeta de un módulo), ordenar, editar y eliminar (borra los archivos del servidor).
import { computed, onMounted, reactive, ref } from 'vue';
import { api, subirConAvance } from '@/services/api';
import { urlApi } from '@/services/base';
import { useToasts } from '@/stores/toasts';
import VideoLugar from './PortalVideoLugar.vue';

const QUE_ES = 'QUE_ES';
const FORMATOS = [
  { id: 'HORIZONTAL', nombre: 'Horizontal', corto: 'horizontal', icono: 'computer', texto: 'Se ve en la computadora o laptop' },
  { id: 'VERTICAL', nombre: 'Vertical', corto: 'vertical', icono: 'smartphone', texto: 'Se ve en el celular' },
];

const toasts = useToasts();
const icono = 'flex size-10 items-center justify-center rounded-lg text-suave hover:bg-hover disabled:opacity-30';
const d = ref(null);
const lista = computed(() => d.value?.videos ?? []);
const limites = computed(() => d.value?.limites ?? { max_mb: 150, max_cantidad: 6, formatos: 'mp4,webm' });
const formatos = computed(() => String(limites.value.formatos ?? '').split(',').map((f) => f.trim().toLowerCase()).filter(Boolean));
const formatosTexto = computed(() => formatos.value.map((f) => f.toUpperCase()).join(' o '));
const aceptar = computed(() => formatos.value.map((f) => `video/${f},.${f}`).join(','));

const clave = (v) => (v.seccion === QUE_ES ? QUE_ES : `M${v.id_modulo}`);
// Primero Qué es Párroco Control y después cada tarjeta, en el orden de los módulos.
const grupos = computed(() => [{ clave: QUE_ES, nombre: '¿Qué es Párroco Control?' },
  ...(d.value?.modulos ?? []).map((m) => ({ clave: `M${m.id}`, nombre: `Módulo: ${m.nombre}` }))]
  .map((g) => ({ ...g, videos: lista.value.filter((v) => clave(v) === g.clave) }))
  .filter((g) => g.videos.length));
const llena = (x) => Boolean(x.seccion) && (x.seccion === QUE_ES || x.id_modulo)
  && lista.value.filter((v) => clave(v) === clave(x)).length >= limites.value.max_cantidad;

const bytes = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const duracion = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const detalle = (a) => [a.tamano ? bytes(a.tamano) : null, a.duracion ? duracion(a.duracion) : null, a.ancho ? `${a.ancho}×${a.alto}` : null].filter(Boolean).join(' · ');

const cargar = async () => { d.value = await api.get('/empresa/portal/videos'); };

const ocupado = ref(false);
const gestionar = async (datos) => {
  ocupado.value = true;
  try {
    const r = await api.post('/empresa/portal/videos/gestion', datos);
    toasts.exito(r.mensaje);
    await cargar();
    return true;
  } catch (e) {
    toasts.error(e.message);
    return false;
  } finally {
    ocupado.value = false;
  }
};

// El orden se guarda para todos los videos juntos: se cambia el lugar de dos del mismo grupo.
const mover = (g, i, paso) => {
  const ids = grupos.value.flatMap((x) => x.videos.map((v) => v.id));
  const a = ids.indexOf(g.videos[i].id);
  const b = ids.indexOf(g.videos[i + paso].id);
  [ids[a], ids[b]] = [ids[b], ids[a]];
  gestionar({ transaccion: 'ORDENAR_VIDEOS', ids });
};
const quitarVersion = (v, f) => gestionar({ transaccion: 'QUITAR_VERSION', id: v.id, formato: f.id });

const dialogoEdicion = ref(false);
const edicion = reactive({ id: null, titulo: '', seccion: null, id_modulo: null });
const abrirEdicion = (v) => { Object.assign(edicion, { id: v.id, titulo: v.titulo, seccion: v.seccion, id_modulo: v.id_modulo }); dialogoEdicion.value = true; };
const guardarEdicion = async () => {
  if (await gestionar({ transaccion: 'EDITAR_VIDEO', id: edicion.id, titulo: edicion.titulo.trim(), seccion: edicion.seccion, id_modulo: edicion.id_modulo })) dialogoEdicion.value = false;
};

const porEliminar = ref(null);
const eliminar = async () => {
  if (await gestionar({ transaccion: 'ELIMINAR_VIDEO', id: porEliminar.value.id })) porEliminar.value = null;
};

// ---------------------------------------------------------------- subida
const vacio = (video = null, formato = null) => ({ video, archivo: null, titulo: '', seccion: null, id_modulo: null, formato, ancho: null, alto: null, duracion: null });
const nuevo = reactive(vacio());
const entrada = ref(null);
const dialogoSubida = ref(false);
const subiendo = ref(false);
const avance = ref(0);
const limpiarSubida = (video = null, formato = null) => { Object.assign(nuevo, vacio(video, formato)); if (entrada.value) entrada.value.value = ''; };
const abrirSubida = (video, formato = null) => { limpiarSubida(video, formato); dialogoSubida.value = true; };

// Si las medidas no coinciden con la versión elegida, se avisa (no se impide: puede ser a propósito).
const aviso = computed(() => {
  if (!nuevo.ancho || !nuevo.alto || !nuevo.formato) return null;
  const vertical = nuevo.alto > nuevo.ancho;
  if (vertical && nuevo.formato === 'HORIZONTAL') return 'El video parece vertical: en la computadora se verá angosto.';
  if (!vertical && nuevo.formato === 'VERTICAL') return 'El video parece horizontal: en el celular se verá pequeño.';
  return null;
});

// Medidas y duración leídas en el navegador: sirven para acomodar el video y proponer la versión.
const medidas = (archivo) => new Promise((resolver) => {
  const v = document.createElement('video');
  const url = URL.createObjectURL(archivo);
  const fin = (x) => { URL.revokeObjectURL(url); resolver(x); };
  v.preload = 'metadata';
  v.onloadedmetadata = () => fin({ ancho: v.videoWidth || null, alto: v.videoHeight || null, duracion: Number.isFinite(v.duration) ? v.duration : null });
  v.onerror = () => fin({ ancho: null, alto: null, duracion: null });
  v.src = url;
});

const elegir = async (e) => {
  const archivo = e.target.files?.[0];
  e.target.value = '';
  if (!archivo) return;
  const ext = archivo.name.split('.').pop().toLowerCase();
  if (!formatos.value.includes(ext)) { toasts.error(`Elija un video ${formatosTexto.value}`); return; }
  if (archivo.size > limites.value.max_mb * 1048576) { toasts.error(`El video pesa ${bytes(archivo.size)}; el máximo es ${limites.value.max_mb} MB`); return; }
  Object.assign(nuevo, { archivo, ...(await medidas(archivo)) });
  if (!nuevo.formato && nuevo.ancho && nuevo.alto) nuevo.formato = nuevo.alto > nuevo.ancho ? 'VERTICAL' : 'HORIZONTAL';
  if (!nuevo.video && !nuevo.titulo) nuevo.titulo = archivo.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim().slice(0, 120);
};

const subir = async () => {
  if (!nuevo.archivo) { toasts.error('Elija el video'); return; }
  subiendo.value = true;
  avance.value = 0;
  const medidasUrl = { formato: nuevo.formato, ancho: nuevo.ancho, alto: nuevo.alto, duracion: nuevo.duracion };
  try {
    const r = nuevo.video
      ? await subirConAvance(`/empresa/portal/videos/${nuevo.video.id}/version`, nuevo.archivo, { parametros: medidasUrl, alAvanzar: (p) => { avance.value = p; } })
      : await subirConAvance('/empresa/portal/videos', nuevo.archivo, {
        parametros: { titulo: nuevo.titulo.trim(), seccion: nuevo.seccion, id_modulo: nuevo.id_modulo, ...medidasUrl }, alAvanzar: (p) => { avance.value = p; } });
    toasts.exito(r.mensaje);
    dialogoSubida.value = false;
    limpiarSubida();
    await cargar();
  } catch (e) {
    toasts.error(e.message);
  } finally {
    subiendo.value = false;
  }
};

onMounted(() => cargar().catch((e) => toasts.error(e.message)));
</script>
