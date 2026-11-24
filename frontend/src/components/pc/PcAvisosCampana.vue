<template>
  <button type="button" class="relative flex size-11 items-center justify-center rounded-xl text-suave transition hover:bg-hover hover:text-texto"
          :aria-label="pendientes ? `Avisos: ${pendientes} sin leer` : 'Avisos'" @click="panel = true">
    <PcIcono :nombre="pendientes ? 'notifications_active' : 'notifications'" />
    <span v-if="pendientes" class="absolute top-1 right-1 flex min-w-5 items-center justify-center rounded-full bg-[#e5372b] px-1 text-[11px] leading-5 font-bold text-white ring-2 ring-fondo">
      {{ pendientes > 9 ? '9+' : pendientes }}
    </span>
  </button>

  <!-- Todos los avisos vigentes, para releerlos cuando se quiera. -->
  <PcDialog v-model="panel" titulo="Avisos" :descripcion="pendientes ? `${pendientes} sin leer` : 'Todo leído'" ancho="amplio">
    <PcEmptyState v-if="!avisos.length" icono="notifications" titulo="No hay avisos por ahora" />
    <ul v-else class="space-y-3">
      <li v-for="a in avisos" :key="a.id" class="rounded-2xl border p-4" :class="a.leido ? 'border-borde' : 'border-acento/50 bg-acento/5'">
        <div class="flex flex-wrap items-start gap-2">
          <p class="min-w-0 flex-1 font-semibold">{{ a.titulo }}</p>
          <PcEstadoBadge v-if="!a.leido" texto="Nuevo" tono="info" />
        </div>
        <p class="text-xs text-suave">{{ fecha(a.fecha) }}</p>
        <p class="mt-2 text-sm whitespace-pre-line">{{ a.mensaje }}</p>
        <PcBoton v-if="!a.leido" class="mt-3" variante="secundario" icono="done" :cargando="marcando === a.id" @click="leer(a)">Ya he leído</PcBoton>
      </li>
    </ul>
  </PcDialog>

  <!-- Popup: se abre solo y únicamente se cierra con «Ya he leído». -->
  <PcDialog :model-value="Boolean(emergente)" :titulo="emergente?.titulo ?? ''" :descripcion="emergente ? `Aviso de Párroco Control · ${fecha(emergente.fecha)}` : null" formulario
            @update:model-value="() => {}">
    <p class="whitespace-pre-line">{{ emergente?.mensaje }}</p>
    <template #pie>
      <PcBoton icono="done" :cargando="marcando === emergente?.id" @click="leer(emergente)">Ya he leído</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Campana de avisos de la empresa, junto al botón de claro y oscuro. En el sistema son los avisos de la persona (los leídos
// quedan en la base); en el portal, los de la página pública, y lo leído se recuerda en este navegador.
import { computed, onMounted, ref, watch } from 'vue';
import { api } from '@/services/api';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const props = defineProps({ publico: { type: Boolean, default: false } });

const CLAVE = 'pc_avisos_leidos';
const sesion = useSesion();
const toasts = useToasts();
const panel = ref(false);
const marcando = ref(null);
const publicos = ref([]);
const leidosLocales = ref(new Set(JSON.parse(localStorage.getItem(CLAVE) ?? '[]')));

// Misma forma en los dos casos: { id, titulo, mensaje, fecha, leido, popup }.
const avisos = computed(() => (props.publico
  ? publicos.value.map((a) => ({ ...a, leido: leidosLocales.value.has(a.id), popup: Boolean(a.popup_hasta) && new Date(a.popup_hasta) > new Date() && !leidosLocales.value.has(a.id) }))
  : sesion.avisos ?? []));
const pendientes = computed(() => avisos.value.filter((a) => !a.leido).length);
// Uno a la vez, el más reciente primero.
const emergente = computed(() => avisos.value.find((a) => a.popup) ?? null);

const fecha = (x) => new Date(x).toLocaleDateString('es-BO', { dateStyle: 'medium' });

const leer = async (a) => {
  if (!a) return;
  if (props.publico) {
    // Sólo se guardan los que siguen vigentes, para que la lista no crezca sin fin.
    const vigentes = new Set(publicos.value.map((x) => x.id));
    leidosLocales.value = new Set([...leidosLocales.value].filter((id) => vigentes.has(id)).concat(a.id));
    localStorage.setItem(CLAVE, JSON.stringify([...leidosLocales.value]));
    return;
  }
  marcando.value = a.id;
  try {
    await api.post(`/avisos/${a.id}/leido`);
    sesion.avisos = sesion.avisos.map((x) => (x.id === a.id ? { ...x, leido: true, popup: false } : x));
  } catch (e) {
    toasts.error(e.message);
  } finally {
    marcando.value = null;
  }
};

// Con el popup abierto, la lista se cierra para que no queden dos ventanas encima.
watch(emergente, (x) => { if (x) panel.value = false; });

onMounted(async () => {
  if (props.publico) publicos.value = await api.get('/publico/avisos').catch(() => []);
});
</script>
