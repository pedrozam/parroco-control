<template>
  <PcPageHeader titulo="Tickets de soporte" descripcion="Consultas de parroquias, movimientos y del portal" />

  <PcSkeleton v-if="!d" class="h-48" />
  <template v-else>
    <div class="mb-4 grid gap-3 sm:grid-cols-3">
      <div class="rounded-2xl border border-borde bg-superficie p-4"><p class="text-sm text-suave">Por atender</p><p class="font-titulo text-2xl font-semibold">{{ d.por_atender }}</p></div>
      <div class="rounded-2xl border border-borde bg-superficie p-4"><p class="text-sm text-suave">Consultas del portal sin responder</p><p class="font-titulo text-2xl font-semibold">{{ d.consultas.length }}</p></div>
      <div class="rounded-2xl border border-borde bg-superficie p-4">
        <p class="text-sm text-suave">Calificación (90 días)</p><p class="font-titulo text-2xl font-semibold">{{ d.calificacion ? `${String(d.calificacion).replace('.', ',')} de 5` : '—' }}</p>
      </div>
    </div>

    <div class="mb-4 flex flex-wrap items-center gap-3">
      <div class="flex max-w-full overflow-x-auto rounded-xl border border-borde p-1" role="tablist" aria-label="Estado">
        <button v-for="f in FILTROS" :key="f.id" type="button" role="tab" :aria-selected="filtro === f.id" class="min-h-9 shrink-0 rounded-lg px-3 text-sm font-medium whitespace-nowrap"
                :class="filtro === f.id ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" @click="filtro = f.id">{{ f.nombre }} ({{ contar(f) }})</button>
      </div>
      <label v-if="filtro !== 'portal'" class="flex min-h-11 items-center gap-2 text-sm"><input v-model="mios" type="checkbox" class="size-5 accent-[var(--pc-acento)]" />Sólo los míos</label>
    </div>

    <template v-if="filtro === 'portal'">
      <PcEmptyState v-if="!d.consultas.length" icono="mail" titulo="No hay consultas del portal sin responder" />
      <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
        <li v-for="k in d.consultas" :key="k.id" class="flex flex-wrap items-start gap-3 p-4">
          <span class="min-w-0 flex-1">
            <b>{{ k.nombre }}</b> · {{ k.tema }} · {{ new Date(k.fecha).toLocaleString('es-BO', { dateStyle: 'medium', timeStyle: 'short' }) }}
            <span class="mt-1 block break-words whitespace-pre-line text-suave">{{ k.mensaje }}</span>
          </span>
          <PcBoton variante="secundario" icono="confirmation_number" :cargando="convirtiendo === k.id" @click="convertir(k)">Responder como ticket</PcBoton>
        </li>
      </ul>
    </template>
    <PcListaTickets v-else :tickets="visibles" base="/empresa/tickets" soporte vacio="No hay tickets en esta lista" />
  </template>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useToasts } from '@/stores/toasts';

const FILTROS = [
  { id: 'atender', nombre: 'Por atender', estados: ['ABIERTO', 'EN_ATENCION'] },
  { id: 'portal', nombre: 'Del portal' },
  { id: 'esperando', nombre: 'Esperando', estados: ['ESPERANDO'] },
  { id: 'resueltos', nombre: 'Resueltos', estados: ['RESUELTO'] },
  { id: 'cerrados', nombre: 'Cerrados', estados: ['CERRADO'] },
  { id: 'todos', nombre: 'Todos', estados: null },
];
const router = useRouter();
const toasts = useToasts();
const d = ref(null);
const filtro = ref('atender');
const mios = ref(false);
const convirtiendo = ref(null);

const deFiltro = (f) => (d.value?.tickets ?? []).filter((t) => (!f.estados || f.estados.includes(t.estado)) && (!mios.value || t.id_asignado === d.value.yo));
const contar = (f) => (f.id === 'portal' ? d.value.consultas.length : deFiltro(f).length);
const visibles = computed(() => deFiltro(FILTROS.find((f) => f.id === filtro.value)));

// La consulta del portal pasa a ser un ticket: al responder, la persona recibe un enlace para seguirlo.
const convertir = async (k) => {
  convirtiendo.value = k.id;
  try {
    const r = await api.post('/soporte/admin/tickets', { transaccion: 'CONVERTIR_CONSULTA', id_consulta: k.id });
    toasts.exito(r.mensaje);
    router.push(`/empresa/tickets/${r.id}`);
  } catch (e) {
    toasts.error(e.message);
  } finally {
    convirtiendo.value = null;
  }
};

onMounted(async () => { d.value = await api.get('/soporte/admin/tickets'); });
</script>
