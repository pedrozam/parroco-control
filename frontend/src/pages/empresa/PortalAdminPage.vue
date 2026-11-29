<template>
  <PcPageHeader titulo="Portal" descripcion="El texto de «Qué es Párroco Control», las fotos de parroquias, los videos de presentación y las redes sociales del portal">
    <a href="/quienes-somos" target="_blank" rel="noopener" class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-borde bg-elevada px-4 text-sm font-semibold hover:bg-hover">
      <PcIcono nombre="open_in_new" :tamano="20" />Ver la página</a>
  </PcPageHeader>

  <div class="mb-5 flex overflow-x-auto rounded-xl border border-borde p-1 sm:w-fit" role="tablist" aria-label="Secciones">
    <button v-for="t in PESTANAS" :key="t.id" type="button" role="tab" :aria-selected="ver === t.id" class="min-h-9 shrink-0 flex-1 rounded-lg px-4 text-sm font-medium whitespace-nowrap"
            :class="ver === t.id ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" @click="ver = t.id">{{ t.nombre }}</button>
  </div>
  <PortalVideos v-if="ver === 'videos'" />
  <PortalImagenes v-else-if="ver === 'imagenes'" />
  <PcSkeleton v-else-if="!d" class="h-64" />

  <!-- ---------------------------------------------------------------- qué es Párroco Control -->
  <template v-else-if="ver === 'quienes'">
    <section class="rounded-2xl border border-borde bg-superficie p-4">
      <div class="flex flex-wrap items-start gap-2">
        <div class="min-w-0 flex-1">
          <h2 class="text-lg font-semibold">{{ doc.titulo }}</h2>
          <p class="mt-1 text-sm text-suave">{{ doc.resumen }}</p>
          <p class="mt-2 text-xs text-suave">El título y el resumen también aparecen en el portal, con el botón «Conocer más».</p>
        </div>
        <PcBoton variante="secundario" icono="edit" @click="abrirGeneral">Editar</PcBoton>
      </div>
    </section>

    <div class="mt-6 mb-2 flex flex-wrap items-center gap-2">
      <h2 class="flex-1 text-lg font-semibold">Secciones ({{ doc.secciones.length }})</h2>
      <PcBoton icono="add" @click="abrirSeccion(null)">Agregar sección</PcBoton>
    </div>
    <ol class="space-y-2">
      <li v-for="(s, i) in doc.secciones" :key="i" class="flex flex-wrap items-start gap-2 rounded-2xl border border-borde bg-superficie p-3">
        <div class="min-w-0 flex-1"><p class="font-semibold">{{ i + 1 }}. {{ s.titulo }}</p><p class="line-clamp-2 text-sm text-suave">{{ s.texto }}</p></div>
        <div class="flex">
          <button type="button" :class="icono" :disabled="i === 0" :aria-label="`Subir ${s.titulo}`" @click="mover(doc.secciones, i, -1)"><PcIcono nombre="arrow_upward" /></button>
          <button type="button" :class="icono" :disabled="i === doc.secciones.length - 1" :aria-label="`Bajar ${s.titulo}`" @click="mover(doc.secciones, i, 1)"><PcIcono nombre="arrow_downward" /></button>
          <button type="button" :class="icono" :aria-label="`Editar ${s.titulo}`" @click="abrirSeccion(i)"><PcIcono nombre="edit" /></button>
          <button type="button" :class="[icono, 'hover:text-peligro']" :disabled="doc.secciones.length === 1" :aria-label="`Quitar ${s.titulo}`" @click="quitar(doc.secciones, i)"><PcIcono nombre="delete" /></button>
        </div>
      </li>
    </ol>

    <div class="mt-6 mb-2 flex flex-wrap items-center gap-2">
      <h2 class="flex-1 text-lg font-semibold">Del canon al sistema ({{ doc.canones.length }})</h2>
      <PcBoton icono="add" @click="abrirCanon(null)">Agregar fila</PcBoton>
    </div>
    <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
      <li v-for="(c, i) in doc.canones" :key="i" class="flex flex-wrap items-center gap-2 p-3">
        <span class="w-24 shrink-0 font-semibold text-acento">{{ c.canon }}</span>
        <span class="min-w-0 flex-1">{{ c.exigencia }}<span class="block text-suave">{{ c.respuesta }}</span></span>
        <div class="flex">
          <button type="button" :class="icono" :disabled="i === 0" :aria-label="`Subir el canon ${c.canon}`" @click="mover(doc.canones, i, -1)"><PcIcono nombre="arrow_upward" /></button>
          <button type="button" :class="icono" :aria-label="`Editar el canon ${c.canon}`" @click="abrirCanon(i)"><PcIcono nombre="edit" /></button>
          <button type="button" :class="[icono, 'hover:text-peligro']" :aria-label="`Quitar el canon ${c.canon}`" @click="quitar(doc.canones, i)"><PcIcono nombre="delete" /></button>
        </div>
      </li>
    </ul>
  </template>

  <!-- ---------------------------------------------------------------- redes sociales -->
  <template v-else>
    <div class="mb-3 flex flex-wrap items-center gap-2">
      <p class="flex-1 text-sm text-suave">Se muestran en el pie del portal y en «Qué es Párroco Control», con su logo y el nombre de la cuenta. Al pulsarlas se abren en otra pestaña.</p>
      <PcBoton v-if="redes.length < d.tipos_red.length" icono="add" @click="abrirRed(null)">Agregar red</PcBoton>
    </div>
    <PcEmptyState v-if="!redes.length" icono="share" titulo="Todavía no hay redes sociales">
      <p class="text-sm text-suave">Sin redes, el pie del portal no muestra esta sección.</p>
    </PcEmptyState>
    <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
      <li v-for="(r, i) in redes" :key="r.tipo" class="flex flex-wrap items-center gap-3 p-3">
        <PcRedIcono :codigo="codigoDe(r.tipo)" :tamano="28" color />
        <span class="min-w-0 flex-1"><span class="block font-semibold">{{ r.cuenta }}</span><a :href="r.url" target="_blank" rel="noopener noreferrer" class="block break-all text-acento hover:underline">{{ r.url }}</a></span>
        <div class="flex">
          <button type="button" :class="icono" :disabled="i === 0" :aria-label="`Subir ${r.cuenta}`" @click="mover(redes, i, -1, guardarRedes)"><PcIcono nombre="arrow_upward" /></button>
          <button type="button" :class="icono" :aria-label="`Editar ${r.cuenta}`" @click="abrirRed(i)"><PcIcono nombre="edit" /></button>
          <button type="button" :class="[icono, 'hover:text-peligro']" :aria-label="`Quitar ${r.cuenta}`" @click="quitar(redes, i, guardarRedes)"><PcIcono nombre="delete" /></button>
        </div>
      </li>
    </ul>
  </template>

  <PcDialog v-model="dialogo.general" titulo="Título y resumen" ancho="amplio" formulario>
    <form id="form-portal-general" class="space-y-4" @submit.prevent="aplicar(() => Object.assign(doc, { titulo: general.titulo, resumen: general.resumen, fuentes: general.fuentes }), 'general')">
      <PcInput v-model="general.titulo" etiqueta="Título" requerido />
      <PcTextarea v-model="general.resumen" etiqueta="Resumen para el portal" :filas="4" :largo="600" requerido />
      <PcTextarea v-model="general.fuentes" etiqueta="Fuentes (al final de la página)" :filas="3" :largo="2000" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(general, { titulo: '', resumen: '', fuentes: '' })" />
      <PcBoton variante="secundario" @click="dialogo.general = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-portal-general" :cargando="cargando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogo.seccion" :titulo="seccion.i === null ? 'Agregar sección' : 'Editar sección'" ancho="amplio" formulario>
    <form id="form-portal-seccion" class="space-y-4" @submit.prevent="guardarSeccion">
      <PcInput v-model="seccion.titulo" etiqueta="Título" requerido />
      <PcTextarea v-model="seccion.texto" etiqueta="Texto" :filas="12" :largo="6000" requerido />
      <p class="text-xs text-suave">Deje una línea en blanco entre párrafos. Las citas del Código se escriben así: (can. 535 §1).</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(seccion, { titulo: '', texto: '' })" />
      <PcBoton variante="secundario" @click="dialogo.seccion = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-portal-seccion" :cargando="cargando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogo.canon" :titulo="canon.i === null ? 'Agregar fila' : 'Editar fila'" formulario>
    <form id="form-portal-canon" class="space-y-4" @submit.prevent="guardarCanon">
      <PcInput v-model="canon.canon" etiqueta="Canon" ayuda="Por ejemplo, 535 §1" requerido />
      <PcInput v-model="canon.exigencia" etiqueta="Lo que exige" requerido />
      <PcInput v-model="canon.respuesta" etiqueta="Cómo lo cumple el sistema" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(canon, { canon: '', exigencia: '', respuesta: '' })" />
      <PcBoton variante="secundario" @click="dialogo.canon = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-portal-canon" :cargando="cargando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogo.red" :titulo="red.i === null ? 'Agregar red social' : 'Editar red social'" formulario>
    <form id="form-portal-red" class="space-y-4" @submit.prevent="guardarRed">
      <PcSelect v-model="red.tipo" etiqueta="Red social" :opciones="opcionesRed" :buscable="false" requerido />
      <PcInput v-model="red.cuenta" etiqueta="Nombre de la cuenta" ayuda="Como aparece en la red, por ejemplo Párroco Control" requerido />
      <PcInput v-model="red.url" etiqueta="Enlace de la cuenta" tipo="url" :ayuda="ayudaDireccion(atributosRed)" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(red, { tipo: null, cuenta: '', url: 'https://' })" />
      <PcBoton variante="secundario" @click="dialogo.red = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-portal-red" :cargando="cargando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Sistema > Portal: el contenido de «Qué es Párroco Control», los videos de presentación y las redes sociales de la empresa. Cada cambio se guarda
// completo; si la base lo rechaza, se vuelve a lo guardado.
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';
import { ayudaDireccion, dominiosDe } from '@/utils/redes';
import PortalVideos from './PortalVideos.vue';
import PortalImagenes from './PortalImagenes.vue';

const PESTANAS = [{ id: 'quienes', nombre: 'Qué es Párroco Control' }, { id: 'imagenes', nombre: 'Imágenes' }, { id: 'videos', nombre: 'Videos' }, { id: 'redes', nombre: 'Redes sociales' }];
const icono = 'flex size-10 items-center justify-center rounded-lg text-suave hover:bg-hover disabled:opacity-30';
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const ver = ref('quienes');
const d = ref(null);
const doc = reactive({ titulo: '', resumen: '', fuentes: '', secciones: [], canones: [] });
const redes = ref([]);
const dialogo = reactive({ general: false, seccion: false, canon: false, red: false });
const general = reactive({ titulo: '', resumen: '', fuentes: '' });
const seccion = reactive({ i: null, titulo: '', texto: '' });
const canon = reactive({ i: null, canon: '', exigencia: '', respuesta: '' });
const red = reactive({ i: null, tipo: null, cuenta: '', url: 'https://' });

const codigoDe = (tipo) => d.value?.tipos_red.find((t) => t.id === tipo)?.codigo;
const atributosRed = computed(() => d.value?.tipos_red.find((t) => t.id === red.tipo)?.atributos ?? null);
const opcionesRed = computed(() => (d.value?.tipos_red ?? [])
  .filter((t) => t.id === red.tipo || !redes.value.some((r, i) => r.tipo === t.id && i !== red.i))
  .map((t) => ({ id: t.id, nombre: t.nombre, descripcion: dominiosDe(t.atributos).join(' o ') })));

const copia = (x) => JSON.parse(JSON.stringify(x));
const cargar = async () => {
  d.value = await api.get('/empresa/portal');
  Object.assign(doc, copia(d.value.quienes));
  redes.value = d.value.redes.map((r) => ({ tipo: r.tipo, cuenta: r.cuenta, url: r.url }));
};

const guardarDoc = () => ejecutar(async () => {
  const r = await api.post('/empresa/portal', { transaccion: 'GUARDAR_QUIENES_SOMOS', quienes: copia(doc) });
  toasts.exito(r.mensaje);
  return true;
});
const guardarRedes = () => ejecutar(async () => {
  const r = await api.post('/empresa/portal', { transaccion: 'GUARDAR_REDES', redes: redes.value });
  toasts.exito(r.mensaje);
  return true;
});
// Aplica el cambio y guarda; si no se pudo, vuelve a lo guardado y deja el dialog abierto.
const aplicar = async (cambio, cual, guardar = guardarDoc) => {
  cambio();
  if (await guardar()) { dialogo[cual] = false; await cargar(); } else await cargar();
};

const mover = (lista, i, paso, guardar = guardarDoc) => {
  const [x] = lista.splice(i, 1);
  lista.splice(i + paso, 0, x);
  guardar().then(cargar);
};
const quitar = (lista, i, guardar = guardarDoc) => { lista.splice(i, 1); guardar().then(cargar); };

const abrirGeneral = () => { Object.assign(general, { titulo: doc.titulo, resumen: doc.resumen, fuentes: doc.fuentes ?? '' }); dialogo.general = true; };
const abrirSeccion = (i) => { Object.assign(seccion, { i, titulo: i === null ? '' : doc.secciones[i].titulo, texto: i === null ? '' : doc.secciones[i].texto }); dialogo.seccion = true; };
const guardarSeccion = () => aplicar(() => {
  const s = { titulo: seccion.titulo, texto: seccion.texto };
  if (seccion.i === null) doc.secciones.push(s); else doc.secciones[seccion.i] = s;
}, 'seccion');
const abrirCanon = (i) => { Object.assign(canon, { i, ...(i === null ? { canon: '', exigencia: '', respuesta: '' } : doc.canones[i]) }); dialogo.canon = true; };
const guardarCanon = () => aplicar(() => {
  const c = { canon: canon.canon, exigencia: canon.exigencia, respuesta: canon.respuesta };
  if (canon.i === null) doc.canones.push(c); else doc.canones[canon.i] = c;
}, 'canon');
const abrirRed = (i) => { Object.assign(red, { i, ...(i === null ? { tipo: null, cuenta: '', url: 'https://' } : redes.value[i]) }); dialogo.red = true; };
const guardarRed = () => aplicar(() => {
  const r = { tipo: red.tipo, cuenta: red.cuenta, url: red.url };
  if (red.i === null) redes.value.push(r); else redes.value[red.i] = r;
}, 'red', guardarRedes);

onMounted(() => ejecutar(cargar));
</script>
