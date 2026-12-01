<template>
  <PcPageHeader titulo="Manuales y documentos" descripcion="PDF que cada usuario consulta en Ayuda › Manuales y documentos, según sus perfiles">
    <PcBoton v-if="datos" icono="upload_file" @click="abrir(null)">Subir documento</PcBoton>
  </PcPageHeader>

  <div class="mb-5 rounded-2xl border border-borde bg-superficie p-4 text-sm text-suave">
    Cada usuario ve los documentos de todos sus perfiles. El párroco ve además los de todos los perfiles operativos de la parroquia, y el responsable del
    movimiento, los del movimiento. La administración de la empresa ve todos, incluidos los técnicos y los del Taller de Grado.
  </div>

  <PcSkeleton v-if="!datos" class="h-64" />
  <PcEmptyState v-else-if="!datos.documentos.length" icono="menu_book" titulo="Todavía no hay documentos">
    <PcBoton icono="upload_file" @click="abrir(null)">Subir el primero</PcBoton>
  </PcEmptyState>
  <div v-else class="space-y-8">
    <section v-for="c in porCategoria" :key="c.codigo">
      <h2 class="mb-3 font-titulo text-lg font-semibold">{{ c.nombre }} <span class="text-sm font-normal text-suave">· {{ c.documentos.length }}</span></h2>
      <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
        <li v-for="(d, i) in c.documentos" :key="d.id" class="flex flex-wrap items-center gap-3 px-4 py-3 text-sm" :class="{ 'opacity-60': !d.visible }">
          <span class="flex flex-col">
            <button type="button" class="inline-flex size-7 items-center justify-center rounded-lg text-suave hover:text-acento disabled:opacity-30" :disabled="i === 0" aria-label="Subir en la lista" @click="gestion(d, 'SUBIR_DOCUMENTO')"><PcIcono nombre="keyboard_arrow_up" :tamano="18" /></button>
            <button type="button" class="inline-flex size-7 items-center justify-center rounded-lg text-suave hover:text-acento disabled:opacity-30" :disabled="i === c.documentos.length - 1" aria-label="Bajar en la lista" @click="gestion(d, 'BAJAR_DOCUMENTO')"><PcIcono nombre="keyboard_arrow_down" :tamano="18" /></button>
          </span>
          <span class="min-w-0 flex-1">
            <span class="font-medium">{{ d.titulo }}</span><span v-if="d.version" class="text-suave"> · versión {{ d.version }}</span>
            <span v-if="!d.visible" class="ml-2 rounded-lg bg-alerta/15 px-2 py-0.5 text-xs">Oculto</span>
            <span class="block text-xs text-suave">{{ d.perfiles.map((p) => p.descripcion).join(', ') }}</span>
            <span class="block text-xs text-suave">Actualizado el {{ dmy(d.fecha) }} · {{ mb(d.tamano) }}</span>
          </span>
          <span class="flex flex-wrap justify-end gap-2">
            <PcBoton variante="secundario" icono="visibility" @click="ver(d)">Ver</PcBoton>
            <PcBoton variante="secundario" icono="edit" @click="abrir(d)">Editar</PcBoton>
            <PcBoton variante="secundario" icono="sync" @click="pedirReemplazo(d)">Reemplazar PDF</PcBoton>
            <PcBoton variante="secundario" :icono="d.visible ? 'visibility_off' : 'visibility'" @click="gestion(d, d.visible ? 'OCULTAR_DOCUMENTO' : 'MOSTRAR_DOCUMENTO')">{{ d.visible ? 'Ocultar' : 'Mostrar' }}</PcBoton>
            <PcBoton variante="secundario" icono="delete" @click="quitando = d">Quitar</PcBoton>
          </span>
        </li>
      </ul>
    </section>
  </div>

  <PcDialog v-model="dialogo" :titulo="form.id ? 'Editar documento' : 'Subir documento'" formulario>
    <form id="form-documento" class="space-y-4" @submit.prevent="guardar">
      <PcInput v-model="form.titulo" etiqueta="Título" maxlength="160" ayuda="Por ejemplo: Manual de usuario: Secretaría" requerido />
      <PcSelect v-model="form.categoria" etiqueta="Categoría" :opciones="categorias" :buscable="false" requerido />
      <PcSelect v-model="form.perfiles" etiqueta="Perfiles que lo ven" :opciones="perfiles" multiple requerido
                ayuda="Elija uno o más. La administración de la empresa los ve todos." />
      <div class="flex flex-wrap gap-2 text-xs">
        <button v-for="g in gruposPerfiles" :key="g" type="button" class="rounded-lg bg-hover px-2 py-1 hover:text-acento" @click="agregarGrupo(g)">Todos los de {{ g.toLowerCase() }}</button>
      </div>
      <PcTextarea v-model="form.descripcion" etiqueta="Descripción" :filas="3" :largo="500" ayuda="Opcional: qué contiene y para quién es" />
      <PcInput v-model="form.version" etiqueta="Versión" maxlength="40" ayuda="Opcional, por ejemplo 2026-11 o 1.2" />
      <PcArchivo v-if="!form.id" v-model="archivo" aceptar=".pdf" icono="picture_as_pdf" :limite-mb="maxMb" :etiqueta="`PDF de hasta ${maxMb} MB`" />
      <PcProgreso v-if="avance !== null" etiqueta="Subiendo el PDF" :valor="avance" :total="100" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-documento" :cargando="guardando">{{ form.id ? 'Guardar' : 'Subir y publicar' }}</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoReemplazo" titulo="Reemplazar el PDF">
    <form id="form-reemplazo" class="space-y-4" @submit.prevent="reemplazar">
      <p class="text-sm text-suave">«{{ reemplazando?.titulo }}» conserva su título y sus perfiles; los usuarios verán el PDF nuevo. El anterior se borra del servidor.</p>
      <PcArchivo v-model="archivo" aceptar=".pdf" icono="picture_as_pdf" :limite-mb="maxMb" :etiqueta="`PDF de hasta ${maxMb} MB`" />
      <PcInput v-model="form.version" etiqueta="Versión nueva" maxlength="40" ayuda="Opcional" />
      <PcProgreso v-if="avance !== null" etiqueta="Subiendo el PDF" :valor="avance" :total="100" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="archivo = null; form.version = ''" />
      <PcBoton variante="secundario" @click="dialogoReemplazo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-reemplazo" :cargando="guardando">Reemplazar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog :model-value="!!quitando" titulo="Quitar documento" @update:model-value="quitando = null">
    <p class="text-sm">Se quitará «{{ quitando?.titulo }}» del sistema y su PDF del servidor. Si sólo quiere que deje de verse por un tiempo, use Ocultar.</p>
    <template #pie>
      <PcBoton variante="secundario" @click="quitando = null">Volver</PcBoton>
      <PcBoton variante="peligro" :cargando="guardando" @click="quitar">Quitar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { abrirArchivo, api, subirConAvance } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const BASE = '/empresa/documentos';
const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const datos = ref(null);
const dialogo = ref(false);
const dialogoReemplazo = ref(false);
const reemplazando = ref(null);
const quitando = ref(null);
const archivo = ref(null);
const avance = ref(null);
const VACIO = { id: null, titulo: '', categoria: null, perfiles: [], descripcion: '', version: '' };
const form = reactive({ ...VACIO });

const dmy = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const mb = (b) => `${(Number(b) / 1048576).toLocaleString('es-BO', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} MB`;
const maxMb = computed(() => datos.value?.limites.max_mb ?? 50);
const categorias = computed(() => (datos.value?.categorias ?? []).map((c) => ({ id: c.codigo, nombre: c.nombre, descripcion: c.descripcion })));
const perfiles = computed(() => (datos.value?.perfiles ?? []).map((p) => ({ id: p.perfil, nombre: p.descripcion, descripcion: p.grupo })));
const gruposPerfiles = computed(() => [...new Set((datos.value?.perfiles ?? []).map((p) => p.grupo))]);
const porCategoria = computed(() => (datos.value?.categorias ?? [])
  .map((c) => ({ ...c, documentos: datos.value.documentos.filter((d) => d.categoria === c.codigo) }))
  .filter((c) => c.documentos.length));

const cargar = () => ejecutar(async () => { datos.value = await api.get(BASE); });
const ver = (d) => ejecutar(() => abrirArchivo(`/documentos/${d.id}/archivo`));
const limpiar = () => { Object.assign(form, { ...VACIO, id: form.id }); archivo.value = null; };
const agregarGrupo = (g) => { form.perfiles = [...new Set([...form.perfiles, ...datos.value.perfiles.filter((p) => p.grupo === g).map((p) => p.perfil)])]; };

const abrir = (d) => {
  Object.assign(form, d ? { id: d.id, titulo: d.titulo, categoria: d.categoria, perfiles: d.perfiles.map((p) => p.perfil), descripcion: d.descripcion ?? '', version: d.version ?? '' } : { ...VACIO });
  archivo.value = null;
  avance.value = null;
  dialogo.value = true;
};

const guardar = () => ejecutarGuardado(async () => {
  if (!form.id && !archivo.value) { toasts.error('Elija el PDF'); return; }
  const meta = { titulo: form.titulo, categoria: form.categoria, perfiles: form.perfiles, descripcion: form.descripcion, version: form.version };
  try {
    const { mensaje } = form.id
      ? await api.post(`${BASE}/gestion`, { transaccion: 'EDITAR_DOCUMENTO', id: form.id, ...meta })
      : await subirConAvance(BASE, archivo.value, { parametros: { ...meta, perfiles: form.perfiles.join(',') }, alAvanzar: (p) => { avance.value = p; } });
    toasts.exito(mensaje);
    dialogo.value = false;
    await cargar();
  } finally {
    avance.value = null;
  }
});

const pedirReemplazo = (d) => { reemplazando.value = d; archivo.value = null; form.version = ''; avance.value = null; dialogoReemplazo.value = true; };
const reemplazar = () => ejecutarGuardado(async () => {
  if (!archivo.value) { toasts.error('Elija el PDF nuevo'); return; }
  try {
    const { mensaje } = await subirConAvance(`${BASE}/${reemplazando.value.id}/archivo`, archivo.value, { parametros: { version: form.version }, alAvanzar: (p) => { avance.value = p; } });
    toasts.exito(mensaje);
    dialogoReemplazo.value = false;
    await cargar();
  } finally {
    avance.value = null;
  }
});

const gestion = (d, transaccion) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post(`${BASE}/gestion`, { transaccion, id: d.id });
  if (!['SUBIR_DOCUMENTO', 'BAJAR_DOCUMENTO'].includes(transaccion)) toasts.exito(mensaje);
  await cargar();
});

const quitar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post(`${BASE}/gestion`, { transaccion: 'ELIMINAR_DOCUMENTO', id: quitando.value.id });
  toasts.exito(mensaje);
  quitando.value = null;
  await cargar();
});

onMounted(cargar);
</script>
