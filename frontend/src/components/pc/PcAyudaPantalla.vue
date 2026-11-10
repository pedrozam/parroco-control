<template>
  <button type="button" class="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-borde text-suave hover:bg-hover hover:text-texto"
          :aria-label="`Ayuda${modulo ? ` de ${modulo.nombre}` : ''}`" title="Ayuda de esta pantalla" @click="abrir">
    <PcIcono nombre="help" :tamano="22" />
  </button>

  <PcDialog v-model="abierto" :titulo="modulo ? `Ayuda: ${modulo.nombre}` : 'Ayuda'" descripcion="Artículos sobre esta parte del sistema">
    <PcInput v-model="texto" etiqueta="Buscar en la ayuda" icono="search" class="mb-4" />
    <PcSkeleton v-if="!lista" class="h-32" />
    <PcEmptyState v-else-if="!lista.length" icono="menu_book" :titulo="texto ? 'No encontramos artículos con esas palabras' : 'Todavía no hay artículos de esta pantalla'" />
    <ul v-else class="divide-y divide-borde rounded-2xl border border-borde">
      <li v-for="x in lista" :key="x.id">
        <button type="button" class="w-full p-3 text-left hover:bg-hover" @click="articulo = x.id">
          <b class="block text-sm">{{ x.titulo }}</b><span class="text-sm text-suave">{{ x.resumen }}</span>
        </button>
      </li>
    </ul>
    <template #pie>
      <RouterLink v-if="sesion.idParroquia" to="/ayuda/tickets?nuevo=1" class="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-acento sm:mr-auto" @click="abierto = false">
        <PcIcono nombre="confirmation_number" :tamano="18" />Escribir a soporte</RouterLink>
      <PcBoton variante="secundario" @click="irAyuda">Toda la ayuda</PcBoton>
    </template>
  </PcDialog>
  <PcAyudaArticulo v-model="articulo">Si necesita más ayuda, escriba a soporte: le respondemos por correo.</PcAyudaArticulo>
</template>

<script setup>
// Botón de ayuda de cada pantalla: ofrece los artículos del módulo al que pertenece la ruta actual (las rutas de cada
// módulo vienen del clasificador MODULO_AYUDA). Busca sobre todos los artículos si se escribe algo.
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useSesion } from '@/stores/sesion';

let modulosCache = null;

const route = useRoute();
const router = useRouter();
const sesion = useSesion();
const abierto = ref(false);
const modulos = ref(modulosCache);
const texto = ref('');
const lista = ref(null);
const articulo = ref(null);

// El módulo de la ruta más larga que coincide con la actual.
const modulo = computed(() => {
  let mejor = null;
  let largo = -1;
  for (const m of modulos.value ?? []) {
    for (const r of m.rutas) {
      if ((route.path === r || route.path.startsWith(`${r}/`)) && r.length > largo) { mejor = m; largo = r.length; }
    }
  }
  return mejor;
});

let espera;
const buscar = async () => {
  lista.value = null;
  const p = new URLSearchParams({ texto: texto.value });
  if (!texto.value.trim() && modulo.value) p.set('modulo', modulo.value.id);
  lista.value = await api.get(`/ayuda/articulos?${p}`).catch(() => []);
};
watch(texto, () => { clearTimeout(espera); espera = setTimeout(buscar, 350); });

const abrir = async () => {
  abierto.value = true;
  texto.value = '';
  if (!modulos.value) {
    modulosCache = await api.get('/ayuda/modulos').catch(() => []);
    modulos.value = modulosCache;
  }
  clearTimeout(espera);
  await buscar();
};
const irAyuda = () => { abierto.value = false; router.push('/ayuda'); };
</script>
