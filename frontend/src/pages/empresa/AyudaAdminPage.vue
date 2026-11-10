<template>
  <PcPageHeader titulo="Artículos de ayuda" descripcion="La ayuda que se ve en cada pantalla, en el portal y al abrir un ticket">
    <PcBoton v-if="d" icono="add" @click="abrir(null)">Nuevo artículo</PcBoton>
  </PcPageHeader>

  <div class="mb-5 flex overflow-x-auto rounded-xl border border-borde p-1 sm:w-fit" role="tablist" aria-label="Secciones">
    <button v-for="p in PESTANAS" :key="p.id" type="button" role="tab" :aria-selected="ver === p.id" class="min-h-9 shrink-0 flex-1 rounded-lg px-4 text-sm font-medium whitespace-nowrap"
            :class="ver === p.id ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" @click="ver = p.id">
      {{ p.nombre }}<span v-if="p.id === 'faltantes' && d?.faltantes.length" class="ml-1 rounded-full bg-acento px-1.5 text-xs text-sobre-acento">{{ d.faltantes.length }}</span>
    </button>
  </div>
  <PcSkeleton v-if="!d" class="h-48" />

  <PcTable v-else-if="ver === 'articulos'" :columnas="COLUMNAS" :filas="d.articulos" icono-vacio="menu_book" texto-vacio="Todavía no hay artículos">
    <template #titulo="{ fila }">{{ fila.titulo }}<span class="block text-xs text-suave">{{ fila.modulos_nombres ?? 'Sin módulo' }}</span></template>
    <template #quien="{ fila }">{{ fila.publico ? 'Público (portal)' : fila.perfiles_nombres ?? 'Todos los usuarios' }}</template>
    <template #uso="{ fila }">
      <span class="tabular-nums">{{ fila.vistas }} lecturas</span>
      <span v-if="Number(fila.util_si) + Number(fila.util_no)" class="block text-xs" :class="utilidad(fila) < 50 ? 'text-alerta' : 'text-suave'">
        Le sirvió al {{ utilidad(fila) }} % ({{ Number(fila.util_si) + Number(fila.util_no) }} votos)</span>
    </template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="ESTADOS[fila.estado].nombre" :tono="ESTADOS[fila.estado].tono" /></template>
    <template #acciones="{ fila }">
      <div class="flex flex-wrap justify-end gap-2">
        <PcBoton variante="fantasma" icono="edit" @click="abrir(fila)">Editar</PcBoton>
        <PcBoton v-if="fila.estado !== 'PUBLICADO'" variante="secundario" icono="publish" @click="enviar({ id: fila.id, transaccion: 'PUBLICAR_ARTICULO' })">Publicar</PcBoton>
        <PcBoton v-if="fila.estado === 'PUBLICADO'" variante="fantasma" icono="inventory_2" @click="enviar({ id: fila.id, transaccion: 'ARCHIVAR_ARTICULO' })">Archivar</PcBoton>
      </div>
    </template>
  </PcTable>

  <template v-else>
    <p class="mb-3 text-sm text-suave">Lo que se buscó en los últimos 90 días sin encontrar nada: una pista de qué artículos faltan.</p>
    <PcEmptyState v-if="!d.faltantes.length" icono="search_check" titulo="Todas las búsquedas encontraron algo" />
    <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
      <li v-for="f in d.faltantes" :key="f.texto" class="flex flex-wrap items-center gap-3 p-3">
        <span class="min-w-0 flex-1"><b>«{{ f.texto }}»</b><span class="block text-suave">{{ f.veces }} {{ Number(f.veces) === 1 ? 'vez' : 'veces' }}{{ f.publico ? ', también en el portal' : '' }}</span></span>
        <PcBoton variante="secundario" icono="edit_note" @click="abrir(null, f.texto)">Escribir artículo</PcBoton>
        <PcBoton variante="fantasma" icono="close" @click="enviar({ texto: f.texto, transaccion: 'DESCARTAR_BUSQUEDA' })">Descartar</PcBoton>
      </li>
    </ul>
  </template>

  <PcDialog v-model="dialogo" :titulo="form.id ? 'Editar artículo' : 'Nuevo artículo'">
    <form id="form-articulo" class="space-y-4" @submit.prevent="guardar">
      <PcInput v-model="form.titulo" etiqueta="Título" ayuda="Como lo buscaría alguien: Cómo emitir un certificado de bautismo" requerido />
      <PcTextarea v-model="form.resumen" etiqueta="Resumen" :largo="300" :filas="2" requerido />
      <div>
        <PcTextarea v-model="form.contenido" etiqueta="Contenido" :largo="20000" :filas="10" requerido />
        <p class="mt-1 text-xs text-suave">«# » al inicio de una línea es un título, «- » un punto de una lista y una línea en blanco separa párrafos. Las direcciones web se vuelven enlaces.</p>
      </div>
      <PcSelect v-model="form.modulos" etiqueta="Módulos" :opciones="d?.modulos ?? []" multiple :buscable="false" ayuda="En qué pantallas se ofrece; sin módulo, sólo en la búsqueda" />
      <label class="flex items-start gap-3 text-sm">
        <input v-model="form.publico" type="checkbox" class="mt-0.5 size-5 shrink-0 accent-[var(--pc-acento)]" />
        <span>Público<span class="block text-suave">Se ve en el portal, sin iniciar sesión. No ponga datos internos.</span></span>
      </label>
      <PcSelect v-if="!form.publico" v-model="form.perfiles" etiqueta="Sólo para estos perfiles" :opciones="d?.perfiles ?? []" multiple ayuda="Vacío: todos los usuarios con sesión" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { ...VACIO, id: form.id })" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-articulo" :cargando="cargando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const PESTANAS = [{ id: 'articulos', nombre: 'Artículos' }, { id: 'faltantes', nombre: 'Búsquedas sin resultado' }];
const COLUMNAS = [{ campo: 'titulo', titulo: 'Artículo' }, { campo: 'quien', titulo: 'Quién lo ve' }, { campo: 'uso', titulo: 'Uso' }, { campo: 'estado', titulo: 'Estado' }];
const ESTADOS = { BORRADOR: { nombre: 'Borrador', tono: 'neutro' }, PUBLICADO: { nombre: 'Publicado', tono: 'exito' }, ARCHIVADO: { nombre: 'Archivado', tono: 'neutro' } };
const VACIO = { titulo: '', resumen: '', contenido: '', modulos: [], publico: false, perfiles: [] };

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const d = ref(null);
const ver = ref('articulos');
const dialogo = ref(false);
const form = reactive({ id: null, ...VACIO });

const utilidad = (f) => Math.round((Number(f.util_si) * 100) / (Number(f.util_si) + Number(f.util_no)));
const consultar = async () => { d.value = await api.get('/ayuda/admin'); };

const abrir = (a, titulo = '') => {
  Object.assign(form, a
    ? { id: a.id, titulo: a.titulo, resumen: a.resumen, contenido: a.contenido, modulos: [...a.modulos], publico: a.publico, perfiles: [...a.perfiles] }
    : { id: null, ...VACIO, titulo });
  dialogo.value = true;
};
const enviar = (datos, cerrar) => ejecutar(async () => {
  const { mensaje } = await api.post('/ayuda/admin', datos);
  toasts.exito(mensaje);
  cerrar?.();
  await consultar();
});
const guardar = () => enviar({ ...form, transaccion: form.id ? 'EDITAR_ARTICULO' : 'CREAR_ARTICULO' }, () => { dialogo.value = false; });

onMounted(consultar);
</script>
