<template>
  <div>
    <div class="mb-3 flex flex-wrap items-center gap-2">
      <p class="min-w-0 flex-1 text-sm text-suave">{{ fotos.length }} de {{ limite }} fotos{{ ayuda ? ` · ${ayuda}` : '' }}</p>
      <template v-if="editable">
        <input ref="entrada" type="file" accept="image/jpeg,image/png,image/webp" multiple class="hidden" @change="elegir" />
        <PcBoton icono="add_photo_alternate" :cargando="subiendo" :deshabilitado="fotos.length >= limite" @click="entrada?.click()">
          {{ subiendo ? `Subiendo ${avance.hecho} de ${avance.total}` : 'Subir fotos' }}
        </PcBoton>
      </template>
    </div>
    <PcEmptyState v-if="!fotos.length" icono="photo_library" :titulo="vacio" />
    <ul v-else class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      <li v-for="(f, i) in fotos" :key="f.id" class="overflow-hidden rounded-2xl border border-borde bg-superficie">
        <img v-if="urls[f.id]" :src="urls[f.id]" :alt="f.descripcion || `Foto ${i + 1}`" class="aspect-4/3 w-full object-cover" />
        <div v-else class="aspect-4/3 w-full animate-pulse bg-hover" />
        <div class="p-2">
          <p class="truncate text-xs" :class="f.descripcion ? '' : 'text-suave'" :title="f.descripcion">{{ f.descripcion || 'Sin descripción' }}</p>
          <div v-if="editable" class="mt-1 flex items-center justify-between">
            <span class="flex">
              <button type="button" class="flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover hover:text-texto disabled:opacity-30" :disabled="i === 0 || ocupado" aria-label="Mover antes" @click="mover(f, -1)"><PcIcono nombre="arrow_back" :tamano="18" /></button>
              <button type="button" class="flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover hover:text-texto disabled:opacity-30" :disabled="i === fotos.length - 1 || ocupado" aria-label="Mover después" @click="mover(f, 1)"><PcIcono nombre="arrow_forward" :tamano="18" /></button>
            </span>
            <span class="flex">
              <button type="button" class="flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover hover:text-texto" aria-label="Cambiar la descripción" @click="abrirDescripcion(f)"><PcIcono nombre="edit" :tamano="18" /></button>
              <button type="button" class="flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover hover:text-peligro" aria-label="Quitar la foto" @click="quitando = f"><PcIcono nombre="delete" :tamano="18" /></button>
            </span>
          </div>
        </div>
      </li>
    </ul>

    <PcDialog :model-value="Boolean(editando)" titulo="Descripción de la foto" descripcion="Se lee en voz alta para quien no ve la foto y ayuda a los buscadores" formulario @update:model-value="editando = null">
      <form id="form-foto" @submit.prevent="guardarDescripcion">
        <PcInput v-model="descripcion" etiqueta="Descripción" ayuda="Por ejemplo: Procesión de la fiesta patronal" />
      </form>
      <template #pie>
        <PcBotonLimpiar class="sm:mr-auto" @click="descripcion = ''" />
        <PcBoton variante="secundario" @click="editando = null">Cancelar</PcBoton>
        <PcBoton tipo="submit" form="form-foto" :cargando="ocupado">Guardar</PcBoton>
      </template>
    </PcDialog>

    <PcDialog :model-value="Boolean(quitando)" titulo="Quitar foto" @update:model-value="quitando = null">
      <p class="text-sm text-suave">La foto se borra y deja de mostrarse en la página.</p>
      <template #pie>
        <PcBoton variante="secundario" @click="quitando = null">Volver</PcBoton>
        <PcBoton variante="peligro" :cargando="ocupado" @click="quitar">Quitar</PcBoton>
      </template>
    </PcDialog>
  </div>
</template>

<script setup>
// Fotos de la parroquia (galeria = null) o de una galería de la página web. Se achican en el navegador a WebP de
// 1600 px antes de subirlas y se muestran con la sesión, porque una galería programada todavía no es pública.
import { onBeforeUnmount, reactive, ref, watch } from 'vue';
import { api, subirConAvance, urlArchivo } from '@/services/api';
import { achicarImagen } from '@/utils/imagen';
import { useToasts } from '@/stores/toasts';

const props = defineProps({
  fotos: { type: Array, default: () => [] },
  galeria: { type: Number, default: null },
  limite: { type: Number, required: true },
  editable: { type: Boolean, default: false },
  ayuda: { type: String, default: null },
  vacio: { type: String, default: 'Todavía no hay fotos' },
});
const emit = defineEmits(['cambio']);

const LADO = 1600;
const toasts = useToasts();
const entrada = ref(null);
const urls = reactive({});
const subiendo = ref(false);
const avance = reactive({ hecho: 0, total: 0 });
const ocupado = ref(false);
const editando = ref(null);
const descripcion = ref('');
const quitando = ref(null);

const cargarUrls = async (lista) => {
  for (const f of lista) {
    if (urls[f.id]) continue;
    try { urls[f.id] = await urlArchivo(`/web/fotos/${f.id}`); } catch { /* se queda con el marco vacío */ }
  }
  for (const id of Object.keys(urls)) {
    if (!lista.some((f) => String(f.id) === id)) { URL.revokeObjectURL(urls[id]); delete urls[id]; }
  }
};
watch(() => props.fotos, cargarUrls, { immediate: true });
onBeforeUnmount(() => Object.values(urls).forEach((u) => URL.revokeObjectURL(u)));

const elegir = async (e) => {
  const archivos = [...(e.target.files ?? [])];
  e.target.value = '';
  const libres = props.limite - props.fotos.length;
  if (!archivos.length) return;
  if (archivos.length > libres) toasts.error(`Caben ${libres} fotos más: se suben las primeras ${libres}`);
  const lista = archivos.slice(0, libres);
  subiendo.value = true;
  Object.assign(avance, { hecho: 0, total: lista.length });
  let subidas = 0;
  try {
    for (const archivo of lista) {
      avance.hecho += 1;
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(archivo.type)) { toasts.error(`${archivo.name}: elija fotos JPG, PNG o WebP`); continue; }
      try {
        const { blob } = await achicarImagen(archivo, { lado: LADO });
        await subirConAvance('/web/fotos', blob, { parametros: { galeria: props.galeria } });
        subidas += 1;
      } catch (err) {
        toasts.error(`${archivo.name}: ${err.message}`);
      }
    }
  } finally {
    subiendo.value = false;
    if (subidas) { toasts.exito(subidas === 1 ? 'Foto subida' : `${subidas} fotos subidas`); emit('cambio'); }
  }
};

const accion = async (fn) => {
  ocupado.value = true;
  try { await fn(); emit('cambio'); } catch (e) { toasts.error(e.message); } finally { ocupado.value = false; }
};
const mover = (f, hacia) => accion(() => api.post(`/web/fotos/${f.id}`, { mover: hacia }));
const abrirDescripcion = (f) => { editando.value = f; descripcion.value = f.descripcion ?? ''; };
const guardarDescripcion = () => accion(async () => {
  const { mensaje } = await api.post(`/web/fotos/${editando.value.id}`, { descripcion: descripcion.value });
  toasts.exito(mensaje);
  editando.value = null;
});
const quitar = () => accion(async () => {
  const { mensaje } = await api.post(`/web/fotos/${quitando.value.id}/quitar`);
  toasts.exito(mensaje);
  quitando.value = null;
});
</script>
