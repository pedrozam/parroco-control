<template>
  <div>
    <div class="mb-3 flex flex-wrap items-center gap-2">
      <p class="flex-1 text-sm text-suave">Se muestran en la portada de la página con el logo de su red. Al pulsarlas, la persona abre la publicación en la red social.</p>
      <PcBoton v-if="puedeCrear" icono="add_link" @click="abrir(null)">Nueva publicación</PcBoton>
    </div>
    <PcEmptyState v-if="!publicaciones.length" icono="share" titulo="Todavía no hay publicaciones" />
    <ul v-else class="grid gap-3 md:grid-cols-2">
      <li v-for="u in publicaciones" :key="u.id" class="flex flex-col rounded-2xl border border-borde bg-superficie p-4">
        <div class="flex items-start gap-3">
          <PcRedIcono :codigo="u.codigo" :tamano="28" color />
          <div class="min-w-0 flex-1">
            <p class="font-semibold">{{ u.titulo }}</p>
            <p class="text-xs text-suave">{{ u.red }} · {{ vigencia(u) }}</p>
          </div>
          <PcEstadoBadge :texto="u.vigente ? 'En la página' : u.estado_descripcion" :tono="u.vigente ? 'exito' : u.estado === 'PUBLICADA' ? 'info' : 'neutro'" />
        </div>
        <p v-if="u.texto" class="mt-2 text-sm whitespace-pre-line">{{ u.texto }}</p>
        <a :href="u.url" target="_blank" rel="noopener noreferrer" class="mt-1 block truncate text-sm text-acento hover:underline">{{ u.url }}</a>
        <div class="mt-3 flex flex-wrap items-center justify-end gap-2">
          <PcBoton v-if="u.foto" variante="fantasma" icono="image" @click="ejecutar(() => abrirArchivo(`/web/publicaciones/${u.id}/foto`))">Ver foto</PcBoton>
          <PcBoton v-if="u.estado === 'PUBLICADA'" variante="secundario" icono="add_photo_alternate" @click="elegirFoto(u)">{{ u.foto ? 'Cambiar foto' : 'Agregar foto' }}</PcBoton>
          <PcAccionesWorkflow :acciones="u.acciones" @accion="(a) => accion(u, a)" :eliminar="{ clave: 'PUBLICACIONES_WEB', id: u.id, nombre: u.titulo }" @eliminado="emit('cambio')" />
        </div>
      </li>
    </ul>
    <input ref="entradaFoto" type="file" accept=".jpg,.jpeg,.png" class="sr-only" aria-label="Foto de la publicación" @change="subirFoto" />

    <PcDialog v-model="dialogo" :titulo="form.id ? 'Editar publicación' : 'Nueva publicación'" ancho="amplio" formulario>
      <form id="form-publicacion" class="space-y-4" @submit.prevent="guardar">
        <PcSelect v-model="form.tipo" etiqueta="Red social" :opciones="opcionesRed" :buscable="false" requerido />
        <PcInput v-model="form.titulo" etiqueta="Título" ayuda="Por ejemplo, Misa dominical en vivo" requerido />
        <PcTextarea v-model="form.texto" etiqueta="Texto breve (opcional)" :filas="3" :largo="500" />
        <PcInput v-model="form.url" etiqueta="Enlace de la publicación" tipo="url" :ayuda="ayudaDireccion(atributosRed)" patron="^https://\S+$" mensaje-patron="Debe empezar con https://" requerido />
        <div class="grid gap-4 sm:grid-cols-2">
          <PcFecha v-model="form.desde" etiqueta="Se muestra desde" :minimo="minimoDesde" requerido ayuda="Hoy o una fecha futura" />
          <PcFecha v-model="form.hasta" etiqueta="Se muestra hasta (opcional)" :minimo="form.desde && form.desde > hoy ? form.desde : hoy" ayuda="Vacío: hasta que la retire" />
        </div>
        <p v-if="!form.id" class="text-xs text-suave">Después de guardarla puede agregarle una foto (JPG o PNG de hasta 2 MB).</p>
      </form>
      <template #pie>
        <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { tipo: null, titulo: '', texto: '', url: 'https://', desde: hoy, hasta: '' })" />
        <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
        <PcBoton tipo="submit" form="form-publicacion" :cargando="cargando">{{ form.id ? 'Guardar' : 'Publicar' }}</PcBoton>
      </template>
    </PcDialog>
  </div>
</template>

<script setup>
// Publicaciones de redes sociales en la portada de la parroquia: tarjeta con el logo de la red, título, texto, foto
// opcional y enlace. Se muestran desde una fecha (hoy o futura) y, si se indica, hasta otra.
import { computed, reactive, ref } from 'vue';
import { abrirArchivo, api, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';
import { ayudaDireccion, dominiosDe } from '@/utils/redes';

const props = defineProps({
  publicaciones: { type: Array, default: () => [] },
  nueva: { type: Array, default: () => [] },
  tiposRed: { type: Array, default: () => [] },
});
const emit = defineEmits(['cambio']);
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const hoy = new Date().toLocaleDateString('en-CA');
const dialogo = ref(false);
const form = reactive({ id: null, tipo: null, titulo: '', texto: '', url: 'https://', desde: hoy, hasta: '', desdeAntes: null });
const entradaFoto = ref(null);
const conFoto = ref(null);

const puedeCrear = computed(() => props.nueva.some((a) => a.transaccion === 'CREAR_PUBLICACION'));
const opcionesRed = computed(() => props.tiposRed.filter((t) => t.codigo !== 'SITIO').map((t) => ({ id: t.id, nombre: t.nombre, descripcion: dominiosDe(t.atributos).join(' o ') })));
const atributosRed = computed(() => props.tiposRed.find((t) => t.id === form.tipo)?.atributos ?? null);
const minimoDesde = computed(() => (form.desdeAntes && form.desdeAntes < hoy ? form.desdeAntes : hoy));
const dmy = (v) => String(v).slice(0, 10).split('-').reverse().join('/');
const vigencia = (u) => (u.hasta ? `del ${dmy(u.desde)} al ${dmy(u.hasta)}` : `desde el ${dmy(u.desde)}`);

const abrir = (u) => {
  Object.assign(form, u
    ? { id: u.id, tipo: u.tipo, titulo: u.titulo, texto: u.texto ?? '', url: u.url, desde: String(u.desde).slice(0, 10), hasta: u.hasta ? String(u.hasta).slice(0, 10) : '', desdeAntes: String(u.desde).slice(0, 10) }
    : { id: null, tipo: null, titulo: '', texto: '', url: 'https://', desde: hoy, hasta: '', desdeAntes: null });
  dialogo.value = true;
};
const enviar = (datos, cerrar) => ejecutar(async () => {
  const { mensaje } = await api.post('/web/publicaciones', datos);
  toasts.exito(mensaje);
  cerrar?.();
  emit('cambio');
});
const guardar = () => enviar({ ...form, transaccion: form.id ? 'EDITAR_PUBLICACION' : 'CREAR_PUBLICACION' }, () => (dialogo.value = false));
const accion = (u, a) => (a.transaccion === 'EDITAR_PUBLICACION' ? abrir(u) : enviar({ id: u.id, transaccion: a.transaccion }));

const elegirFoto = (u) => { conFoto.value = u; entradaFoto.value.value = ''; entradaFoto.value.click(); };
const subirFoto = (e) => {
  const archivo = e.target.files?.[0];
  if (!archivo) return;
  if (archivo.size > 2 * 1024 * 1024) { toasts.error('La foto puede pesar hasta 2 MB'); return; }
  ejecutar(async () => {
    const { mensaje } = await subirArchivo(`/web/publicaciones/${conFoto.value.id}/foto`, archivo, { tipo: 'application/octet-stream' });
    toasts.exito(mensaje);
    emit('cambio');
  });
};
</script>
