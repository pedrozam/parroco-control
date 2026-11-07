<template>
  <PcPageHeader titulo="Política de privacidad" descripcion="Texto que se publica en la página pública de privacidad">
    <a href="/privacidad" target="_blank" rel="noopener" class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-borde px-4 text-sm font-semibold transition hover:bg-hover">
      <PcIcono nombre="open_in_new" :tamano="18" />Ver la página</a>
    <PcBoton v-if="puedeCrear" icono="add" @click="abrir(null)">Nueva versión</PcBoton>
  </PcPageHeader>

  <PcSkeleton v-if="!datos" class="h-64" />
  <template v-else>
    <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
      <li v-for="v in datos.versiones" :key="v.id" class="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
        <span class="min-w-0 flex-1"><span class="font-medium">Versión {{ v.version }}</span> · {{ v.titulo }}
          <span v-if="v.publicada_en" class="block text-xs text-suave">Publicada el {{ dmy(v.publicada_en) }}</span></span>
        <PcEstadoBadge :texto="v.estado_descripcion" :tono="v.estado_tono" />
        <PcBoton variante="secundario" icono="visibility" @click="verVersion(v)">Ver</PcBoton>
        <PcAccionesWorkflow :acciones="v.acciones" @accion="(a) => accion(v, a)" />
      </li>
    </ul>
    <p class="mt-2 text-xs text-suave">Al publicar una versión, la anterior se retira y la página pública muestra la nueva. La razón social, el domicilio y el correo de la empresa se cambian en Configuración.</p>
  </template>

  <PcDialog v-model="dialogo" :titulo="form.id ? `Editar versión ${form.version}` : 'Nueva versión'" ancho="completo" formulario>
    <form id="form-privacidad" class="space-y-4" @submit.prevent="guardar">
      <PcInput v-model="form.titulo" etiqueta="Título" requerido />
      <PcTextarea v-model="form.texto" etiqueta="Texto" :filas="18" :largo="60000" requerido />
      <div class="text-sm text-suave">
        <p>Una línea que empieza con <code># </code> es un título y una que empieza con <code>- </code> es un punto de una lista; deje una línea en blanco entre párrafos. Variables que se reemplazan con los datos de la empresa:</p>
        <p class="mt-2 flex flex-wrap gap-1.5">
          <button v-for="v in datos?.variables ?? []" :key="v" type="button" class="rounded-lg bg-hover px-2 py-1 font-mono text-xs hover:text-acento" @click="insertar(v)">{{ marca(v) }}</button>
        </p>
      </div>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { titulo: '', texto: '' })" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-privacidad" :cargando="guardando">Guardar borrador</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoVer" :titulo="viendo ? `Versión ${viendo.version}` : ''" ancho="completo">
    <div v-if="viendo" class="max-h-[65dvh] overflow-y-auto">
      <h2 class="mb-4 font-titulo text-2xl font-semibold">{{ viendo.titulo }}</h2>
      <PcTextoLegal :texto="viendo.vista" />
    </div>
    <template #pie><PcBoton variante="secundario" @click="dialogoVer = false">Cerrar</PcBoton></template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const BASE = '/empresa/privacidad';
const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const datos = ref(null);
const dialogo = ref(false);
const dialogoVer = ref(false);
const viendo = ref(null);
const form = reactive({ id: null, version: null, titulo: '', texto: '' });

const dmy = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const puedeCrear = computed(() => datos.value?.nueva.some((a) => a.transaccion === 'CREAR_VERSION'));

const cargar = () => ejecutar(async () => { datos.value = await api.get(BASE); });

// Una versión nueva parte del texto de la última.
const abrir = (v) => {
  const base = v ?? datos.value.versiones[0];
  Object.assign(form, { id: v?.id ?? null, version: v?.version ?? null, titulo: base?.titulo ?? '', texto: base?.texto ?? '' });
  dialogo.value = true;
};
const verVersion = (v) => { viendo.value = v; dialogoVer.value = true; };
const marca = (v) => `${'{'.repeat(2)}${v}${'}'.repeat(2)}`;
const insertar = (v) => { form.texto = `${form.texto}${marca(v)}`; };

const guardar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post(BASE, { id: form.id, titulo: form.titulo, texto: form.texto, transaccion: form.id ? 'EDITAR_VERSION' : 'CREAR_VERSION' });
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

const accion = (v, a) => {
  if (a.transaccion === 'EDITAR_VERSION') { abrir(v); return; }
  ejecutarGuardado(async () => {
    const { mensaje } = await api.post(BASE, { id: v.id, transaccion: a.transaccion });
    toasts.exito(mensaje);
    await cargar();
  });
};

onMounted(cargar);
</script>
