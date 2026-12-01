<template>
  <PcPageHeader titulo="Manuales y documentos" descripcion="Los manuales de sus perfiles y los documentos que la empresa comparte con usted" />
  <PcAyudaPestanas />

  <PcInput v-if="total > 4" v-model="texto" etiqueta="Buscar" icono="search" ayuda="Por título, descripción o perfil" class="mb-5 sm:max-w-md" />

  <PcSkeleton v-if="!categorias" class="h-48" />
  <PcEmptyState v-else-if="!total" icono="menu_book" titulo="Todavía no hay manuales para sus perfiles">
    <span class="text-sm text-suave">Cuando la empresa los publique, aparecerán aquí.</span>
  </PcEmptyState>
  <PcEmptyState v-else-if="!visibles.length" icono="search_off" titulo="No encontramos documentos con esas palabras" />
  <div v-else class="space-y-8">
    <section v-for="c in visibles" :key="c.codigo">
      <h2 class="font-titulo text-lg font-semibold">{{ c.nombre }}</h2>
      <p class="mb-3 text-sm text-suave">{{ c.descripcion }}</p>
      <ul class="grid gap-3 md:grid-cols-2">
        <li v-for="d in c.documentos" :key="d.id" class="flex flex-col rounded-2xl border border-borde bg-superficie p-4">
          <div class="flex gap-3">
            <span class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-acento/10 text-acento"><PcIcono nombre="picture_as_pdf" :tamano="24" /></span>
            <div class="min-w-0 flex-1">
              <b class="block">{{ d.titulo }}</b>
              <span v-if="d.descripcion" class="mt-1 block text-sm text-suave">{{ d.descripcion }}</span>
              <span class="mt-1 block text-xs text-suave">{{ [d.version ? `Versión ${d.version}` : null, `Actualizado el ${dmy(d.fecha)}`, mb(d.tamano)].filter(Boolean).join(' · ') }}</span>
              <span class="mt-2 flex flex-wrap gap-1.5">
                <span v-for="p in d.perfiles" :key="p.perfil" class="rounded-lg bg-hover px-2 py-0.5 text-xs">{{ p.descripcion }}</span>
              </span>
            </div>
          </div>
          <div class="mt-3 flex flex-wrap justify-end gap-2">
            <PcBoton variante="secundario" icono="download" @click="bajar(d)">Descargar</PcBoton>
            <PcBoton icono="visibility" @click="ver(d)">Ver</PcBoton>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup>
// Cada usuario ve los manuales de sus perfiles; el párroco, también los de los perfiles operativos de la parroquia; la
// administración de la empresa, todos. La base decide qué se lista y qué se puede abrir.
import { computed, onMounted, ref } from 'vue';
import { abrirArchivo, api, descargarArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';

const { ejecutar } = useCarga();
const categorias = ref(null);
const texto = ref('');

const dmy = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const mb = (b) => (b ? `${(b / 1048576).toLocaleString('es-BO', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} MB` : null);
const normalizar = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const total = computed(() => (categorias.value ?? []).reduce((n, c) => n + c.documentos.length, 0));
const visibles = computed(() => {
  const aguja = normalizar(texto.value).trim();
  if (!aguja) return categorias.value ?? [];
  return (categorias.value ?? []).map((c) => ({
    ...c, documentos: c.documentos.filter((d) => normalizar(`${d.titulo} ${d.descripcion ?? ''} ${d.perfiles.map((p) => p.descripcion).join(' ')}`).includes(aguja)),
  })).filter((c) => c.documentos.length);
});

const ver = (d) => ejecutar(() => abrirArchivo(`/documentos/${d.id}/archivo`));
const bajar = (d) => ejecutar(() => descargarArchivo(`/documentos/${d.id}/archivo?descargar=1`, `${d.titulo}.pdf`));

onMounted(() => ejecutar(async () => { categorias.value = (await api.get('/documentos')).categorias; }));
</script>
