<template>
  <PcPageHeader titulo="Ayuda y soporte" descripcion="Busque cómo hacer algo en el sistema o escríbanos" />
  <PcAyudaPestanas />

  <div class="mb-5 grid gap-3 sm:grid-cols-[1fr_16rem]">
    <PcInput v-model="texto" etiqueta="¿Qué necesita hacer?" icono="search" ayuda="Por ejemplo: certificado de bautismo, cerrar el mes, agregar un usuario" />
    <PcSelect v-model="idModulo" etiqueta="Módulo" :opciones="modulos" :buscable="false" />
  </div>

  <PcSkeleton v-if="!lista" class="h-48" />
  <PcEmptyState v-else-if="!lista.length" icono="menu_book" :titulo="texto ? 'No encontramos artículos con esas palabras' : 'Todavía no hay artículos'">
    <RouterLink v-if="sesion.idParroquia" to="/ayuda/tickets?nuevo=1" class="font-semibold text-acento">Escribir a soporte</RouterLink>
  </PcEmptyState>
  <ul v-else class="grid gap-3 md:grid-cols-2">
    <li v-for="x in lista" :key="x.id">
      <button type="button" class="h-full w-full rounded-2xl border border-borde bg-superficie p-4 text-left hover:bg-hover" @click="articulo = x.id">
        <b class="block">{{ x.titulo }}</b>
        <span class="mt-1 block text-sm text-suave">{{ x.resumen }}</span>
        <span v-if="x.modulos.length" class="mt-2 block text-xs text-acento">{{ x.modulos.join(' · ') }}</span>
      </button>
    </li>
  </ul>

  <PcAyudaArticulo v-model="articulo">
    Si necesita más ayuda, <RouterLink v-if="sesion.idParroquia" to="/ayuda/tickets?nuevo=1" class="font-semibold text-acento">escriba a soporte</RouterLink><template v-else>escriba a soporte</template>.
  </PcAyudaArticulo>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue';
import { api } from '@/services/api';
import { useSesion } from '@/stores/sesion';

const sesion = useSesion();
const texto = ref('');
const idModulo = ref(null);
const modulos = ref([]);
const lista = ref(null);
const articulo = ref(null);

// La búsqueda que se queda quieta un momento cuenta como búsqueda: si no encuentra nada, soporte lo ve.
let espera;
const buscar = async (registrar) => {
  const p = new URLSearchParams({ texto: texto.value, registrar: registrar ? '1' : '0' });
  if (idModulo.value) p.set('modulo', idModulo.value);
  lista.value = await api.get(`/ayuda/articulos?${p}`).catch(() => []);
};
watch(texto, () => { clearTimeout(espera); espera = setTimeout(() => buscar(texto.value.trim().length >= 3), 900); });
watch(idModulo, () => buscar(false));

onMounted(async () => {
  modulos.value = await api.get('/ayuda/modulos').catch(() => []);
  await buscar(false);
});
</script>
