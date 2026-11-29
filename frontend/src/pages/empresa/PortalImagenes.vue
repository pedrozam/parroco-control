<template>
  <p class="mb-4 text-sm text-suave">
    Fotos de parroquias que usa el portal. En cada visita se elige al azar entre las fotos visibles de cada lugar, así van rotando.
    Para dejar de usar una foto sin perderla, ocúltela; para sacarla del todo, quítela. Hasta {{ limites.max_cantidad }} fotos por lugar, JPG, PNG o WebP de hasta {{ limites.max_mb }} MB:
    antes de subirla se achica a {{ LADO }} píxeles y se convierte a WebP para que el portal cargue rápido.
  </p>

  <PcSkeleton v-if="!d" class="h-64" />
  <section v-for="l in lugares" v-else :key="l.codigo" class="mb-6">
    <div class="mb-2 flex flex-wrap items-end gap-2">
      <div class="min-w-0 flex-1">
        <h3 class="font-semibold">{{ l.nombre }} <span class="font-normal text-suave">· {{ l.visibles }} visible{{ l.visibles === 1 ? '' : 's' }} de {{ l.fotos.length }}</span></h3>
        <p class="text-sm text-suave">{{ l.descripcion }}.
          {{ l.muestra > 1 ? `En cada visita se muestran ${l.muestra} al azar.` : 'En cada visita se muestra una al azar.' }}
          <span v-if="l.minimo" class="text-xs">Debe quedar al menos una visible.</span></p>
      </div>
      <PcBoton icono="add_photo_alternate" :deshabilitado="l.fotos.length >= limites.max_cantidad" @click="abrirSubida(l.codigo)">Agregar foto</PcBoton>
    </div>

    <p v-if="!l.fotos.length" class="rounded-2xl border border-dashed border-borde p-4 text-center text-sm text-suave">
      Sin fotos: {{ l.minimo ? 'el portal usa la de siempre' : 'el portal no muestra esta sección' }}.
    </p>
    <ul v-else class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      <li v-for="i in l.fotos" :key="i.id" class="flex flex-col overflow-hidden rounded-2xl border border-borde bg-superficie" :class="!i.visible && 'opacity-70'">
        <div class="relative">
          <img :src="urlImagenPortal(i)" :alt="i.descripcion" class="aspect-4/3 w-full bg-hover object-cover" :class="!i.visible && 'grayscale'" loading="lazy" />
          <div class="absolute top-2 left-2 flex flex-wrap gap-1">
            <PcEstadoBadge v-if="!i.visible" texto="Oculta" tono="neutro" />
            <PcEstadoBadge v-if="i.incluida" texto="Del sistema" tono="info" />
          </div>
        </div>
        <div class="flex flex-1 flex-col gap-1 p-2">
          <p class="line-clamp-2 text-sm">{{ i.descripcion }}</p>
          <p v-if="i.ancho" class="text-xs text-suave">{{ i.ancho }}×{{ i.alto }}{{ i.tamano ? ` · ${bytes(i.tamano)}` : '' }}</p>
          <p v-if="i.sin_archivo" class="flex items-start gap-1 text-xs text-alerta">
            <PcIcono nombre="warning" :tamano="16" class="shrink-0" />El archivo no está en el servidor (por ejemplo, tras restaurar un respaldo). Quítela y vuelva a subirla.
          </p>
          <div class="mt-auto flex justify-end">
            <button type="button" :class="icono" :disabled="ocupado" :aria-label="`Editar ${i.descripcion}`" @click="abrirEdicion(i)"><PcIcono nombre="edit" :tamano="20" /></button>
            <button type="button" :class="icono" :disabled="ocupado" :aria-label="`${i.visible ? 'Ocultar' : 'Mostrar'} ${i.descripcion}`" :title="i.visible ? 'Ocultar' : 'Mostrar'"
                    @click="gestionar({ transaccion: i.visible ? 'OCULTAR_IMAGEN' : 'MOSTRAR_IMAGEN', id: i.id })">
              <PcIcono :nombre="i.visible ? 'visibility_off' : 'visibility'" :tamano="20" /></button>
            <button type="button" :class="[icono, 'hover:text-peligro']" :disabled="ocupado" :aria-label="`Quitar ${i.descripcion}`" @click="porQuitar = i"><PcIcono nombre="delete" :tamano="20" /></button>
          </div>
        </div>
      </li>
    </ul>
  </section>

  <!-- Agregar una foto -->
  <PcDialog v-model="dialogoSubida" titulo="Agregar foto" formulario>
    <form id="form-imagen-subir" class="space-y-4" @submit.prevent="subir">
      <label class="flex min-h-32 cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border border-dashed border-borde bg-elevada text-center text-sm transition hover:bg-hover"
             :class="subiendo && 'pointer-events-none opacity-60'">
        <img v-if="nuevo.vista" :src="nuevo.vista" alt="Vista previa de la foto elegida" class="aspect-video w-full object-cover" />
        <template v-else>
          <PcIcono nombre="add_photo_alternate" :tamano="28" class="text-acento" />
          <span class="font-semibold">Elegir foto *</span>
          <span class="text-xs text-suave">JPG, PNG o WebP, hasta {{ limites.max_mb }} MB</span>
        </template>
        <span v-if="nuevo.blob" class="pb-2 text-xs text-suave">{{ nuevo.ancho }}×{{ nuevo.alto }} · {{ bytes(nuevo.blob.size) }} al subir · pulse para cambiarla</span>
        <input ref="entrada" type="file" class="sr-only" accept="image/jpeg,image/png,image/webp" @change="elegir" />
      </label>
      <p v-if="nuevo.ancho && nuevo.ancho < 1200" class="text-xs text-alerta">La foto es pequeña ({{ nuevo.ancho }} píxeles de ancho): en pantallas grandes puede verse borrosa.</p>
      <ImagenDatos v-model:lugar="nuevo.lugar" v-model:descripcion="nuevo.descripcion" :lugares="d?.lugares ?? []" />
      <p v-if="llena(nuevo.lugar)" class="rounded-xl bg-acento/10 px-3 py-2 text-sm text-acento">Ese lugar ya tiene {{ limites.max_cantidad }} fotos, el máximo. Quite una o elija otro lugar.</p>
      <PcProgreso v-if="subiendo" etiqueta="Subiendo" :valor="avance" :total="100" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" :deshabilitado="subiendo" @click="limpiarSubida(null)" />
      <PcBoton variante="secundario" :deshabilitado="subiendo" @click="dialogoSubida = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-imagen-subir" icono="cloud_upload" :cargando="subiendo" :deshabilitado="!nuevo.blob || !nuevo.lugar || llena(nuevo.lugar)">Subir</PcBoton>
    </template>
  </PcDialog>

  <!-- Cambiar descripción o lugar -->
  <PcDialog v-model="dialogoEdicion" titulo="Editar foto" formulario>
    <form id="form-imagen-editar" class="space-y-4" @submit.prevent="guardarEdicion">
      <img v-if="edicion.foto" :src="urlImagenPortal(edicion.foto)" alt="" class="aspect-video w-full rounded-xl object-cover" />
      <ImagenDatos v-model:lugar="edicion.lugar" v-model:descripcion="edicion.descripcion" :lugares="d?.lugares ?? []" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(edicion, { lugar: null, descripcion: '' })" />
      <PcBoton variante="secundario" @click="dialogoEdicion = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-imagen-editar" :cargando="ocupado">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog :model-value="Boolean(porQuitar)" titulo="Quitar foto" @update:model-value="porQuitar = null">
    <p class="text-suave">
      «{{ porQuitar?.descripcion }}» deja de usarse en el portal.
      {{ porQuitar?.incluida ? 'Es una foto que viene con el sistema: no se borra ningún archivo.' : 'El archivo se borra del servidor y no se puede recuperar.' }}
      Si sólo quiere dejar de mostrarla por un tiempo, ocúltela.
    </p>
    <template #pie>
      <PcBoton variante="secundario" @click="porQuitar = null">Cancelar</PcBoton>
      <PcBoton variante="peligro" icono="delete" :cargando="ocupado" @click="quitar">Quitar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Sistema > Portal > Imágenes: las fotos de parroquias de cada lugar del portal. El portal elige al azar entre las visibles.
import { computed, onMounted, reactive, ref } from 'vue';
import { api, subirConAvance } from '@/services/api';
import { useToasts } from '@/stores/toasts';
import { achicarImagen, urlImagenPortal } from '@/utils/imagen';
import ImagenDatos from './PortalImagenDatos.vue';

const LADO = 1920;
const toasts = useToasts();
const icono = 'flex size-10 items-center justify-center rounded-lg text-suave hover:bg-hover disabled:opacity-30';
const d = ref(null);
const limites = computed(() => d.value?.limites ?? { max_mb: 5, max_cantidad: 20 });
const lugares = computed(() => (d.value?.lugares ?? []).map((l) => {
  const fotos = d.value.imagenes.filter((i) => i.lugar === l.codigo).sort((a, b) => b.visible - a.visible);
  return { ...l, fotos, visibles: fotos.filter((i) => i.visible).length };
}));
const llena = (lugar) => Boolean(lugar) && d.value.imagenes.filter((i) => i.lugar === lugar).length >= limites.value.max_cantidad;
const bytes = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

const cargar = async () => { d.value = await api.get('/empresa/portal/imagenes'); };

const ocupado = ref(false);
const gestionar = async (datos) => {
  ocupado.value = true;
  try {
    const r = await api.post('/empresa/portal/imagenes/gestion', datos);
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

const dialogoEdicion = ref(false);
const edicion = reactive({ foto: null, lugar: null, descripcion: '' });
const abrirEdicion = (i) => { Object.assign(edicion, { foto: i, lugar: i.lugar, descripcion: i.descripcion }); dialogoEdicion.value = true; };
const guardarEdicion = async () => {
  if (await gestionar({ transaccion: 'EDITAR_IMAGEN', id: edicion.foto.id, lugar: edicion.lugar, descripcion: edicion.descripcion.trim() })) dialogoEdicion.value = false;
};

const porQuitar = ref(null);
const quitar = async () => {
  if (await gestionar({ transaccion: 'ELIMINAR_IMAGEN', id: porQuitar.value.id })) porQuitar.value = null;
};

// ---------------------------------------------------------------- subida
const nuevo = reactive({ lugar: null, descripcion: '', blob: null, vista: null, ancho: null, alto: null });
const entrada = ref(null);
const dialogoSubida = ref(false);
const subiendo = ref(false);
const avance = ref(0);
const limpiarSubida = (lugar) => {
  if (nuevo.vista) URL.revokeObjectURL(nuevo.vista);
  Object.assign(nuevo, { lugar, descripcion: '', blob: null, vista: null, ancho: null, alto: null });
  if (entrada.value) entrada.value.value = '';
};
const abrirSubida = (lugar) => { limpiarSubida(lugar); dialogoSubida.value = true; };

const elegir = async (e) => {
  const archivo = e.target.files?.[0];
  e.target.value = '';
  if (!archivo) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(archivo.type)) { toasts.error('Elija una foto JPG, PNG o WebP'); return; }
  try {
    const { blob, ancho, alto } = await achicarImagen(archivo, { lado: LADO });
    if (blob.size > limites.value.max_mb * 1048576) { toasts.error(`La foto pesa ${bytes(blob.size)} aun achicada; el máximo es ${limites.value.max_mb} MB`); return; }
    if (nuevo.vista) URL.revokeObjectURL(nuevo.vista);
    Object.assign(nuevo, { blob, ancho, alto, vista: URL.createObjectURL(blob) });
  } catch {
    toasts.error('No se pudo leer la foto. Pruebe con otra');
  }
};

const subir = async () => {
  if (!nuevo.blob) { toasts.error('Elija la foto'); return; }
  subiendo.value = true;
  avance.value = 0;
  try {
    const r = await subirConAvance('/empresa/portal/imagenes', nuevo.blob, {
      parametros: { lugar: nuevo.lugar, descripcion: nuevo.descripcion.trim(), ancho: nuevo.ancho, alto: nuevo.alto }, alAvanzar: (p) => { avance.value = p; } });
    toasts.exito(r.mensaje);
    dialogoSubida.value = false;
    limpiarSubida(null);
    await cargar();
  } catch (e) {
    toasts.error(e.message);
  } finally {
    subiendo.value = false;
  }
};

onMounted(() => cargar().catch((e) => toasts.error(e.message)));
</script>
