<template>
  <PcPageHeader titulo="Calendario" descripcion="Misas, sacramentos, catequesis y actividades de la parroquia">
    <PcBoton variante="secundario" icono="event_available" @click="abrirEnlace">Google Calendar y celular</PcBoton>
  </PcPageHeader>

  <div class="mb-4 flex flex-wrap items-center gap-2">
    <div class="flex rounded-xl border border-borde p-1" role="tablist" aria-label="Vista">
      <button v-for="v in VISTAS" :key="v.id" type="button" role="tab" :aria-selected="vista === v.id" class="min-h-9 rounded-lg px-3 text-sm font-medium"
              :class="vista === v.id ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" @click="cambiarVista(v.id)">{{ v.nombre }}</button>
    </div>
    <PcBoton variante="secundario" icono="chevron_left" aria-label="Anterior" @click="mover(-1)" />
    <PcBoton variante="secundario" @click="irHoy">Hoy</PcBoton>
    <PcBoton variante="secundario" icono="chevron_right" aria-label="Siguiente" @click="mover(1)" />
    <h2 class="min-w-40 flex-1 font-titulo text-lg font-semibold first-letter:uppercase">{{ tituloPeriodo }}</h2>
  </div>

  <div class="mb-4 flex flex-wrap items-end gap-3">
    <div class="flex flex-wrap gap-2">
      <label v-for="t in tiposVisibles" :key="t.id" class="flex min-h-10 items-center gap-2 rounded-xl border border-borde px-3 text-sm">
        <input v-model="tipos" type="checkbox" :value="t.id" class="size-4 accent-acento" /><span class="size-2.5 rounded-full" :class="t.color" />{{ t.nombre }}
      </label>
    </div>
    <PcSelect v-model="clero" class="w-56" etiqueta="Sacerdote" :opciones="parametros.clero ?? []" :buscable="false" compacto @update:model-value="cargar" />
    <label class="flex min-h-10 items-center gap-2 text-sm"><input v-model="soloMio" type="checkbox" class="size-4 accent-acento" @change="cargar" />Sólo lo mío</label>
  </div>

  <PcSkeleton v-if="cargando && !eventos.length" class="h-96" />

  <!-- Año: un resumen por mes -->
  <div v-else-if="vista === 'ANIO'" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
    <button v-for="m in mesesDelAnio" :key="m.inicio" type="button" class="rounded-2xl border border-borde bg-superficie p-3 text-left transition hover:border-acento/60" @click="abrirMes(m.inicio)">
      <p class="font-semibold first-letter:uppercase">{{ m.nombre }}</p>
      <p class="mt-1 text-sm text-suave">{{ m.total }} {{ m.total === 1 ? 'evento' : 'eventos' }}</p>
      <div class="mt-2 flex flex-wrap gap-1.5 text-xs">
        <span v-for="t in TIPOS.filter((x) => m.porTipo[x.id])" :key="t.id" class="flex items-center gap-1"><span class="size-2 rounded-full" :class="t.color" />{{ m.porTipo[t.id] }}</span>
      </div>
    </button>
  </div>

  <!-- Mes: cuadrícula en pantallas grandes -->
  <div v-else-if="vista === 'MES'">
    <div class="hidden overflow-hidden rounded-2xl border border-borde md:block">
      <div class="grid grid-cols-7 border-b border-borde bg-superficie text-center text-xs font-semibold text-suave">
        <span v-for="d in DIAS" :key="d" class="py-2">{{ d }}</span>
      </div>
      <div class="grid grid-cols-7">
        <div v-for="c in celdas" :key="c.fecha" class="min-h-28 border-r border-b border-borde p-1.5 text-xs [&:nth-child(7n)]:border-r-0" :class="c.delMes ? '' : 'bg-hover/40 text-suave'">
          <p class="mb-1 font-semibold" :class="c.fecha === hoy ? 'text-acento' : ''">{{ Number(c.fecha.slice(8)) }}</p>
          <button v-for="e in c.eventos.slice(0, 3)" :key="`${e.tipo}${e.id}`" type="button" class="mb-0.5 flex w-full items-center gap-1 truncate rounded px-1 text-left hover:bg-hover" :title="tituloEvento(e)" @click="abrir(e)">
            <span class="size-2 shrink-0 rounded-full" :class="color(e.tipo)" /><span class="truncate">{{ e.todo_el_dia ? '' : hora(e.inicio) }} {{ e.titulo }}</span>
            <span v-if="e.intenciones?.length" class="ml-auto shrink-0 rounded bg-hover px-1 text-[10px] text-suave" :aria-label="`${e.intenciones.length} intenciones`">{{ e.intenciones.length }} int.</span>
          </button>
          <button v-if="c.eventos.length > 3" type="button" class="px-1 text-acento hover:underline" @click="verDia(c.fecha)">+{{ c.eventos.length - 3 }} más</button>
        </div>
      </div>
    </div>
    <PcAgendaDias class="md:hidden" :dias="diasConEventos" :hoy="hoy" @abrir="abrir" />
  </div>

  <!-- Semana: agenda por día -->
  <PcAgendaDias v-else :dias="diasSemana" :hoy="hoy" mostrar-vacios @abrir="abrir" />

  <PcDialog v-model="dialogoEnlace" titulo="Google Calendar y celular" descripcion="Sus misas, sacramentos y actividades en Google Calendar o en cualquier calendario">
    <PcGoogleCalendar v-if="dialogoEnlace" :datos="google" />
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoEnlace = false">Cerrar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';
import PcAgendaDias from '@/components/PcAgendaDias.vue';

const VISTAS = [{ id: 'SEMANA', nombre: 'Semana' }, { id: 'MES', nombre: 'Mes' }, { id: 'ANIO', nombre: 'Año' }];
const TIPOS = [
  { id: 'MISA', nombre: 'Misas', color: 'bg-acento' },
  { id: 'SACRAMENTO', nombre: 'Sacramentos', color: 'bg-alerta' },
  { id: 'CATEQUESIS', nombre: 'Catequesis', color: 'bg-info' },
  { id: 'ACTIVIDAD', nombre: 'Actividades', color: 'bg-exito' },
  { id: 'AGENDA', nombre: 'Agenda del clero', color: 'bg-peligro' },
];
const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

const router = useRouter();
const route = useRoute();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const parametros = ref({});
const eventos = ref([]);
const vista = ref('MES');
const tipos = ref(TIPOS.map((t) => t.id));
const clero = ref(null);
const soloMio = ref(false);
const dialogoEnlace = ref(false);
const hoy = new Date().toLocaleDateString('en-CA');
const ancla = ref(hoy);

const iso = (d) => d.toLocaleDateString('en-CA');
const fechaDe = (s) => new Date(`${s}T12:00:00`);
const sumar = (s, n) => { const d = fechaDe(s); d.setDate(d.getDate() + n); return iso(d); };
const lunesDe = (s) => { const d = fechaDe(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };
const hora = (v) => String(v).slice(11, 16);
const color = (t) => TIPOS.find((x) => x.id === t)?.color ?? 'bg-suave';
const tiposVisibles = computed(() => TIPOS.filter((t) => (t.id !== 'CATEQUESIS' || parametros.value.catequesis) && (t.id !== 'ACTIVIDAD' || parametros.value.pastoral)));

const rango = computed(() => {
  if (vista.value === 'SEMANA') { const l = lunesDe(ancla.value); return [l, sumar(l, 6)]; }
  if (vista.value === 'ANIO') { const y = ancla.value.slice(0, 4); return [`${y}-01-01`, `${y}-12-31`]; }
  const ini = `${ancla.value.slice(0, 7)}-01`;
  const fin = fechaDe(ini); fin.setMonth(fin.getMonth() + 1); fin.setDate(0);
  return [lunesDe(ini), sumar(lunesDe(iso(fin)), 6)];
});
const tituloPeriodo = computed(() => {
  const d = fechaDe(ancla.value);
  if (vista.value === 'ANIO') return String(d.getFullYear());
  if (vista.value === 'MES') return d.toLocaleDateString('es-BO', { month: 'long', year: 'numeric' });
  const [a, b] = rango.value;
  return `${fechaDe(a).toLocaleDateString('es-BO', { day: 'numeric', month: 'short' })} al ${fechaDe(b).toLocaleDateString('es-BO', { day: 'numeric', month: 'short', year: 'numeric' })}`;
});

const filtrados = computed(() => eventos.value.filter((e) => tipos.value.includes(e.tipo)));
const porDia = computed(() => {
  const m = {};
  for (const e of filtrados.value) (m[String(e.inicio).slice(0, 10)] ??= []).push(e);
  return m;
});
const celdas = computed(() => {
  const [a, b] = rango.value;
  const lista = [];
  for (let f = a; f <= b; f = sumar(f, 1)) lista.push({ fecha: f, delMes: f.slice(0, 7) === ancla.value.slice(0, 7), eventos: porDia.value[f] ?? [] });
  return lista;
});
const diasConEventos = computed(() => celdas.value.filter((c) => c.delMes && c.eventos.length));
const diasSemana = computed(() => celdas.value);
const mesesDelAnio = computed(() => Array.from({ length: 12 }, (_, i) => {
  const inicio = `${ancla.value.slice(0, 4)}-${String(i + 1).padStart(2, '0')}-01`;
  const delMes = filtrados.value.filter((e) => String(e.inicio).slice(0, 7) === inicio.slice(0, 7));
  const porTipo = {};
  delMes.forEach((e) => { porTipo[e.tipo] = (porTipo[e.tipo] ?? 0) + 1; });
  return { inicio, nombre: fechaDe(inicio).toLocaleDateString('es-BO', { month: 'long' }), total: delMes.length, porTipo };
}));

const cargar = () => ejecutar(async () => {
  const [desde, hasta] = rango.value;
  const p = new URLSearchParams({ desde, hasta, mio: String(soloMio.value) });
  if (clero.value) p.set('clero', String(clero.value));
  eventos.value = (await api.get(`/pastoral/calendario?${p}`)).eventos;
});
const cambiarVista = (v) => { vista.value = v; };
const mover = (n) => {
  const d = fechaDe(ancla.value);
  if (vista.value === 'SEMANA') d.setDate(d.getDate() + 7 * n);
  else if (vista.value === 'MES') { d.setDate(1); d.setMonth(d.getMonth() + n); } else d.setFullYear(d.getFullYear() + n);
  ancla.value = iso(d);
};
const irHoy = () => { ancla.value = hoy; };
const abrirMes = (inicio) => { ancla.value = inicio; vista.value = 'MES'; };
const verDia = (f) => { ancla.value = f; vista.value = 'SEMANA'; };
const abrir = (e) => router.push(e.ruta);
// Al pasar el mouse sobre una misa se ven sus intenciones.
const tituloEvento = (e) => [e.titulo, ...(e.intenciones?.length ? ['Intenciones:', ...e.intenciones.map((i) => `• ${i}`)] : [])].join('\n');
watch([vista, ancla], cargar);

const abrirEnlace = () => { google.value = null; dialogoEnlace.value = true; };

// Google Calendar: se va a Google y Google vuelve siempre a esta página con ?code y ?state. Si la conexión se pidió
// desde otra página (Mi cuenta, Mi agenda), se regresa a ella.
const google = ref(null);
const volverDeGoogle = async () => {
  const { code, state, error } = route.query;
  if (!code && !error) return;
  let volver = null;
  try { volver = sessionStorage.getItem('pc-google-volver'); sessionStorage.removeItem('pc-google-volver'); } catch { /* se queda aquí */ }
  router.replace(volver && !volver.startsWith('/calendario') ? volver : { query: {} });
  if (error) { toasts.error('No se conectó Google Calendar'); return; }
  try {
    google.value = await api.post('/pastoral/google/retorno', { codigo: code, estado: state });
    toasts.exito(google.value.mensaje);
    if (!volver || volver.startsWith('/calendario')) dialogoEnlace.value = true;
  } catch (e) {
    toasts.error(e.message);
  }
};

onMounted(() => ejecutar(async () => {
  volverDeGoogle();
  parametros.value = await api.get('/pastoral/calendario/parametros');
  await cargar();
}));
</script>
