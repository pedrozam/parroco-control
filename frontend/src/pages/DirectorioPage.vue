<template>
  <div class="min-h-dvh overflow-x-clip">
    <header class="sticky top-0 z-30 border-b border-borde bg-fondo/85 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div class="mx-auto flex min-h-16 max-w-5xl items-center gap-2 px-4 sm:px-6">
        <RouterLink to="/" class="mr-auto" aria-label="Párroco Control, inicio"><PcLogo /></RouterLink>
        <RouterLink to="/login" class="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-acento">Ingresar</RouterLink>
        <PcThemeToggle />
      </div>
    </header>

    <main class="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <h1 class="font-titulo text-3xl font-semibold sm:text-4xl">Parroquias</h1>
      <p class="mt-2 mb-6 text-suave">Encuentre su parroquia: dirección, contacto, templos y horarios de misa.</p>

      <div class="mb-6 grid gap-3 sm:grid-cols-[1fr_18rem]">
        <PcInput v-model="texto" etiqueta="Buscar" icono="search" ayuda="Nombre de la parroquia, municipio o zona" />
        <PcSelect v-model="diocesis" etiqueta="Diócesis" :opciones="d?.diocesis ?? []" :buscable="false" ayuda="Todas" />
      </div>

      <PcSkeleton v-if="!d" class="h-64" />
      <PcEmptyState v-else-if="!d.parroquias.length" icono="church" titulo="No encontramos parroquias con esa búsqueda" />
      <template v-else>
        <p class="mb-3 text-sm text-suave">{{ d.total }} {{ d.total === 1 ? 'parroquia' : 'parroquias' }}{{ d.total > d.parroquias.length ? `; se muestran ${d.parroquias.length}: afine la búsqueda` : '' }}</p>
        <ul class="grid gap-3 md:grid-cols-2">
          <li v-for="p in d.parroquias" :key="p.slug">
            <RouterLink :to="`/p/${p.slug}`" class="flex h-full flex-col rounded-2xl border border-borde bg-superficie p-4 hover:bg-hover">
              <span class="flex items-start gap-3">
                <PcIcono nombre="church" :tamano="24" class="mt-0.5 text-acento" />
                <span class="min-w-0 flex-1">
                  <b class="block">{{ p.nombre }}</b>
                  <span class="block text-sm text-suave">{{ [p.direccion, p.municipio].filter(Boolean).join(' · ') }}</span>
                  <span v-if="p.diocesis" class="block text-xs text-suave">{{ p.diocesis }}</span>
                </span>
              </span>
              <span class="mt-3 text-sm">
                <template v-if="p.misas_hoy.length"><span class="text-suave">Misas hoy:</span> {{ p.misas_hoy.join(' · ') }}</template>
                <span v-else class="text-suave">Sin misas programadas para hoy</span>
              </span>
            </RouterLink>
          </li>
        </ul>
      </template>
    </main>

    <footer class="border-t border-borde px-4 py-6 text-sm text-suave sm:px-6">
      <div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
        <span>© {{ new Date().getFullYear() }} Párroco Control</span>
        <RouterLink to="/" class="font-medium text-acento">Volver al inicio</RouterLink>
      </div>
    </footer>
  </div>
</template>

<script setup>
// Directorio público de las parroquias que usan el sistema; cada una lleva a su página.
import { onMounted, ref, watch } from 'vue';
import { api } from '@/services/api';

const texto = ref('');
const diocesis = ref(null);
const d = ref(null);

const buscar = async () => {
  const p = new URLSearchParams({ texto: texto.value });
  if (diocesis.value) p.set('diocesis', diocesis.value);
  const r = await api.get(`/publico/directorio?${p}`).catch(() => ({ total: 0, parroquias: [], diocesis: d.value?.diocesis ?? [] }));
  d.value = r;
};
let espera;
watch(texto, () => { clearTimeout(espera); espera = setTimeout(buscar, 350); });
watch(diocesis, buscar);
onMounted(buscar);
</script>
