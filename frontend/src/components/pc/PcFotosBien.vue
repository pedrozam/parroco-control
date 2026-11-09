<template>
  <div>
    <div class="flex flex-wrap gap-2">
      <div v-for="f in urls" :key="f.id" class="group relative size-24 overflow-hidden rounded-xl border border-borde bg-hover">
        <button type="button" class="size-full" :aria-label="`Ver foto ${f.id}`" @click="abrir(f.url)"><img :src="f.url" alt="" class="size-full object-cover" /></button>
        <button v-if="editable" type="button" class="absolute top-1 right-1 flex size-7 items-center justify-center rounded-lg bg-fondo/80 text-peligro" aria-label="Quitar foto" @click="quitar(f.id)">
          <PcIcono nombre="delete" :tamano="16" />
        </button>
      </div>
      <label v-if="editable && fotos.length < 6" class="flex size-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-borde text-xs text-suave hover:bg-hover">
        <PcIcono nombre="add_a_photo" :tamano="22" class="text-acento" />Agregar
        <input type="file" accept=".jpg,.jpeg,.png" class="sr-only" @change="agregar" />
      </label>
    </div>
    <p v-if="!fotos.length && !editable" class="text-sm text-suave">Sin fotos.</p>
  </div>
</template>

<script setup>
// Fotos de un inmueble o un activo (hasta 6, JPG o PNG de hasta 5 MB).
import { onBeforeUnmount, ref, watch } from 'vue';
import { api, subirArchivo, urlArchivo, verUrl } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const props = defineProps({
  fotos: { type: Array, default: () => [] },
  idInmueble: { type: Number, default: null },
  idActivo: { type: Number, default: null },
  editable: { type: Boolean, default: false },
});
const emit = defineEmits(['cambio']);
const toasts = useToasts();
const { ejecutar } = useCarga();
const urls = ref([]);

const liberar = () => { urls.value.forEach((f) => URL.revokeObjectURL(f.url)); urls.value = []; };
watch(() => props.fotos, async (lista) => {
  liberar();
  urls.value = (await Promise.all(lista.map(async (id) => ({ id, url: await urlArchivo(`/bienes/archivos/foto/${id}`).catch(() => null) })))).filter((f) => f.url);
}, { immediate: true });
onBeforeUnmount(liberar);

const abrir = (url) => verUrl(url, 'image/jpeg', 'foto.jpg');
const agregar = (e) => ejecutar(async () => {
  const a = e.target.files?.[0];
  e.target.value = '';
  if (!a) return;
  if (a.size > 5 * 1024 * 1024) { toasts.error('La foto no puede pasar de 5 MB'); return; }
  const p = props.idActivo ? `id_activo=${props.idActivo}` : `id_inmueble=${props.idInmueble}`;
  const { mensaje } = await subirArchivo(`/bienes/fotos?${p}`, a, { tipo: 'application/octet-stream' });
  toasts.exito(mensaje);
  emit('cambio');
});
const quitar = (id) => ejecutar(async () => {
  const { mensaje } = await api.post(`/bienes/fotos/${id}/quitar`);
  toasts.exito(mensaje);
  emit('cambio');
});
</script>
