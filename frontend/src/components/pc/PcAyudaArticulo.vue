<template>
  <PcDialog :model-value="id !== null" :titulo="a?.titulo ?? 'Ayuda'" @update:model-value="cerrar">
    <PcSkeleton v-if="!a" class="h-48" />
    <article v-else>
      <p v-if="a.modulos.length" class="mb-4 text-xs text-suave">{{ a.modulos.join(' · ') }} · actualizado el {{ new Date(a.actualizado).toLocaleDateString('es-BO') }}</p>
      <PcTextoLegal :texto="a.contenido" />
      <div class="mt-6 flex flex-wrap items-center gap-2 rounded-xl border border-borde p-3 text-sm">
        <span class="mr-auto font-medium">¿Le sirvió este artículo?</span>
        <PcBoton :variante="a.mi_voto === true ? 'primario' : 'secundario'" icono="thumb_up" :cargando="cargando && voto === true" @click="votar(true)">Sí</PcBoton>
        <PcBoton :variante="a.mi_voto === false ? 'primario' : 'secundario'" icono="thumb_down" :cargando="cargando && voto === false" @click="votar(false)">No</PcBoton>
      </div>
      <p v-if="a.mi_voto === false && $slots.default" class="mt-3 text-sm text-suave"><slot /></p>
    </article>
    <template #pie><PcBoton variante="secundario" @click="cerrar">Cerrar</PcBoton></template>
  </PcDialog>
</template>

<script setup>
// Muestra un artículo de ayuda y pregunta si sirvió. "base" es la ruta de la API: con sesión o pública.
import { ref, watch } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const id = defineModel({ type: Number, default: null });
const props = defineProps({ base: { type: String, default: '/ayuda/articulos' } });
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const a = ref(null);
const voto = ref(null);

const cerrar = () => { id.value = null; };
watch(id, async (v) => {
  a.value = null;
  if (v === null) return;
  try {
    a.value = await api.get(`${props.base}/${v}`);
  } catch (e) {
    toasts.error(e.message);
    cerrar();
  }
}, { immediate: true });

const votar = (util) => ejecutar(async () => {
  voto.value = util;
  const { mensaje } = await api.post(`${props.base}/${id.value}/voto`, { util });
  a.value.mi_voto = util;
  toasts.exito(mensaje);
});
</script>
