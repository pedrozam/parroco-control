<template>
  <PcPageHeader titulo="Acuerdos de confidencialidad" descripcion="Lo que acepta, al ingresar, quien ve datos que no son suyos">
    <PcBoton v-if="puedeCrear" icono="add" @click="abrir(null)">Nueva versión</PcBoton>
  </PcPageHeader>

  <div class="mb-4 flex overflow-x-auto rounded-xl border border-borde p-1 sm:w-fit" role="tablist" aria-label="Grupos">
    <button v-for="g in GRUPOS" :key="g.id" type="button" role="tab" :aria-selected="grupo === g.id" class="min-h-9 shrink-0 flex-1 rounded-lg px-4 text-sm font-medium whitespace-nowrap"
            :class="grupo === g.id ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" @click="grupo = g.id">{{ g.nombre }}</button>
  </div>

  <PcSkeleton v-if="!datos" class="h-64" />
  <template v-else>
    <p class="mb-3 max-w-3xl text-sm text-suave">Lo aceptan: {{ (datos.perfiles[grupo] ?? []).join(', ') }}. El párroco, el responsable del movimiento y los participantes no lo aceptan.
      Mientras no haya una versión publicada, no se pide a nadie.</p>
    <PcEmptyState v-if="!versiones.length" icono="verified_user" titulo="Todavía no hay versiones para este grupo" />
    <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
      <li v-for="v in versiones" :key="v.id" class="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
        <span class="min-w-0 flex-1"><span class="font-medium">Versión {{ v.version }}</span> · {{ v.titulo }}
          <span class="block text-xs text-suave">{{ v.publicada_en ? `Publicada el ${dmy(v.publicada_en)} · ` : '' }}{{ v.aceptaciones }} aceptación(es){{ v.pendientes !== null ? ` · ${v.pendientes} persona(s) sin aceptar` : '' }}</span></span>
        <PcEstadoBadge :texto="v.estado_descripcion" :tono="v.estado_tono" />
        <PcBoton variante="secundario" icono="visibility" @click="verVersion(v)">Ver</PcBoton>
        <PcAccionesWorkflow :acciones="v.acciones" @accion="(a) => accion(v, a)" />
      </li>
    </ul>
    <p class="mt-2 text-xs text-suave">Al publicar una versión se retira la anterior del mismo grupo y todo el grupo debe aceptar la nueva antes de seguir trabajando.</p>
  </template>

  <PcDialog v-model="dialogo" :titulo="form.id ? `Editar versión ${form.version}` : `Nueva versión: ${nombreGrupo}`" ancho="completo" formulario>
    <form id="form-confidencialidad" class="space-y-4" @submit.prevent="guardar">
      <PcInput v-model="form.titulo" etiqueta="Título" requerido />
      <PcTextarea v-model="form.texto" etiqueta="Texto" :filas="18" :largo="60000" requerido />
      <div class="text-sm text-suave">
        <p>Una línea que empieza con <code># </code> es un título y una que empieza con <code>- </code> es un punto de una lista; deje una línea en blanco entre párrafos. Variables que se reemplazan al mostrarlo:</p>
        <p class="mt-2 flex flex-wrap gap-1.5">
          <button v-for="x in datos?.variables ?? []" :key="x" type="button" class="rounded-lg bg-hover px-2 py-1 font-mono text-xs hover:text-acento" @click="insertar(x)">{{ marca(x) }}</button>
        </p>
      </div>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { titulo: '', texto: '' })" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-confidencialidad" :cargando="guardando">Guardar borrador</PcBoton>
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

const BASE = '/empresa/confidencialidad';
const GRUPOS = [{ id: 'EMPRESA', nombre: 'Equipo de la empresa' }, { id: 'PARROQUIA', nombre: 'Personal de parroquias y movimientos' }, { id: 'VIAJE', nombre: 'Equipo de viaje' }];
const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const datos = ref(null);
const grupo = ref('EMPRESA');
const dialogo = ref(false);
const dialogoVer = ref(false);
const viendo = ref(null);
const form = reactive({ id: null, version: null, titulo: '', texto: '' });

const versiones = computed(() => (datos.value?.versiones ?? []).filter((v) => v.grupo === grupo.value));
const nombreGrupo = computed(() => GRUPOS.find((g) => g.id === grupo.value)?.nombre ?? '');
const dmy = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const puedeCrear = computed(() => datos.value?.nueva.some((a) => a.transaccion === 'CREAR_VERSION'));

const cargar = () => ejecutar(async () => { datos.value = await api.get(BASE); });

// Una versión nueva parte del texto de la última del mismo grupo.
const abrir = (v) => {
  const base = v ?? versiones.value[0];
  Object.assign(form, { id: v?.id ?? null, version: v?.version ?? null, titulo: base?.titulo ?? '', texto: base?.texto ?? '' });
  dialogo.value = true;
};
const verVersion = (v) => { viendo.value = v; dialogoVer.value = true; };
const marca = (x) => `${'{'.repeat(2)}${x}${'}'.repeat(2)}`;
const insertar = (x) => { form.texto = `${form.texto}${marca(x)}`; };

const guardar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post(BASE, { id: form.id, grupo: grupo.value, titulo: form.titulo, texto: form.texto, transaccion: form.id ? 'EDITAR_VERSION' : 'CREAR_VERSION' });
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
