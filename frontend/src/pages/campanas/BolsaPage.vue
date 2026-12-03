<template>
  <PcPageHeader titulo="Bolsa de profesionales" descripcion="Fieles y empresas que pueden ayudar con su oficio en obras y actividades">
    <PcBoton v-if="puedeCrear" icono="person_add" @click="abrir(null)">Agregar</PcBoton>
  </PcPageHeader>

  <div class="mb-4 grid gap-3 sm:grid-cols-[1fr_16rem]">
    <PcInput v-model="buscar" etiqueta="Buscar" icono="search" ayuda="Por nombre o descripción" />
    <PcSelect v-model="oficio" etiqueta="Oficio" :opciones="oficios" :buscable="false" />
  </div>
  <div class="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar por estado">
    <button v-for="f in FILTROS" :key="f.id" type="button" class="min-h-11 rounded-xl border px-3 text-sm" :class="estado === f.id ? 'border-acento text-acento' : 'border-borde text-suave'" @click="estado = f.id">
      {{ f.nombre }}<span v-if="f.id === 'PENDIENTE' && pendientes" class="ml-1.5 rounded-full bg-alerta/20 px-1.5 text-xs text-alerta">{{ pendientes }}</span></button>
  </div>

  <PcSkeleton v-if="!datos" class="h-48" />
  <PcEmptyState v-else-if="!lista.length" icono="engineering" titulo="No hay profesionales con ese filtro">
    <p class="text-sm text-suave">Quienes se ofrecen desde la página de la parroquia aparecen aquí para aprobarlos.</p>
  </PcEmptyState>
  <ul v-else class="grid gap-3 md:grid-cols-2">
    <li v-for="x in lista" :key="x.id" class="rounded-2xl border border-borde bg-superficie p-4">
      <div class="flex flex-wrap items-start gap-2">
        <h2 class="min-w-0 flex-1 font-semibold">{{ x.nombre }} <span class="text-sm font-normal text-suave">· {{ x.tipo === 'EMPRESA' ? 'Empresa' : 'Persona' }}</span></h2>
        <PcEstadoBadge :texto="x.estado_descripcion" :tono="x.estado_tono" />
      </div>
      <p class="mt-1 flex flex-wrap gap-1.5"><span v-for="o in x.oficios_nombres" :key="o" class="rounded-full bg-hover px-2 py-0.5 text-xs">{{ o }}</span></p>
      <p v-if="x.descripcion" class="mt-2 text-sm whitespace-pre-line text-suave">{{ x.descripcion }}</p>
      <p class="mt-2 text-sm"><a v-if="x.telefono" :href="`tel:${x.telefono}`" class="text-acento">{{ x.telefono }}</a><template v-if="x.telefono && x.correo"> · </template>
        <a v-if="x.correo" :href="`mailto:${x.correo}`" class="break-all text-acento">{{ x.correo }}</a></p>
      <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span class="text-xs text-suave">{{ x.origen === 'PAGINA' ? 'Se ofreció desde la página' : 'Registrado por la parroquia' }}</span>
        <PcAccionesWorkflow :acciones="x.acciones" @accion="(a) => accion(x, a)" :eliminar="{ clave: 'PROFESIONALES', id: x.id, nombre: x.nombre }" @eliminado="cargar" />
      </div>
    </li>
  </ul>

  <PcDialog v-model="dialogo" :titulo="form.id ? 'Editar' : 'Agregar a la bolsa'" ancho="amplio" formulario>
    <form id="form-profesional" class="space-y-4" @submit.prevent="guardar">
      <div v-if="!form.id" class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Tipo">
        <button v-for="t in [{ id: 'PERSONA', n: 'Feligrés' }, { id: 'EMPRESA', n: 'Empresa' }]" :key="t.id" type="button" role="radio" :aria-checked="form.tipo === t.id"
                class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium" :class="form.tipo === t.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="form.tipo = t.id">{{ t.n }}</button>
      </div>
      <PcPersonaPicker v-if="form.tipo === 'PERSONA' && form.de_feligres" v-model="form.id_persona" etiqueta="Feligrés" :nombre-inicial="form.nombre || null" requerido
        @persona="(p) => llenarDesdeFeligres(form, p, { telefono: 'celular', correo: 'correo' })" />
      <PcInput v-else v-model="form.nombre" :etiqueta="form.tipo === 'EMPRESA' ? 'Nombre de la empresa' : 'Nombre'" requerido />
      <PcSelect v-model="form.oficios" etiqueta="Oficios" :opciones="oficios" multiple requerido ayuda="De 1 a 10" />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="form.telefono" etiqueta="Celular" tipo="tel" ayuda="Opcional" />
        <PcInput v-model="form.correo" etiqueta="Correo" tipo="email" ayuda="Opcional" />
      </div>
      <PcTextarea v-model="form.descripcion" etiqueta="Descripción" :largo="1000" :filas="3" ayuda="Experiencia, horarios en que puede ayudar" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-profesional" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoRetirar" titulo="Retirar de la bolsa" :descripcion="retirando?.nombre">
    <p class="text-sm text-suave">Deja de figurar en la bolsa de profesionales.</p>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoRetirar = false">Volver</PcBoton>
      <PcBoton variante="peligro" :cargando="guardando" @click="retirar">Retirar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { actualizarFeligres, llenarDesdeFeligres } from '@/services/feligres';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const FILTROS = [{ id: 'APROBADO', nombre: 'En la bolsa' }, { id: 'PENDIENTE', nombre: 'Por aprobar' }, { id: 'RETIRADO', nombre: 'Retirados' }];
const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const datos = ref(null);
const oficios = ref([]);
const buscar = ref('');
const oficio = ref(null);
const estado = ref('APROBADO');
const dialogo = ref(false);
const dialogoRetirar = ref(false);
const retirando = ref(null);
const form = reactive({});

const sinTildes = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const puedeCrear = computed(() => datos.value?.nuevo.some((a) => a.transaccion === 'REGISTRAR_PROFESIONAL'));
const pendientes = computed(() => (datos.value?.datos ?? []).filter((x) => x.estado === 'PENDIENTE').length);
const lista = computed(() => (datos.value?.datos ?? []).filter((x) => x.estado === estado.value
  && (!oficio.value || x.oficios.includes(oficio.value))
  && (!buscar.value || sinTildes(`${x.nombre} ${x.descripcion ?? ''} ${x.oficios_nombres.join(' ')}`).includes(sinTildes(buscar.value)))));

const cargar = async () => { datos.value = await api.get('/campanas/bolsa'); };
const vacio = () => ({ id: null, tipo: 'PERSONA', de_feligres: true, id_persona: null, nombre: '', oficios: [], telefono: '', correo: '', descripcion: '' });
const limpiar = () => Object.assign(form, vacio(), { id: form.id, tipo: form.tipo, de_feligres: form.de_feligres, nombre: form.id && !form.de_feligres ? '' : form.nombre });
// Una persona registrada por la parroquia se elige de los feligreses; quien se ofreció desde la página guarda el nombre que escribió.
const abrir = (x) => {
  Object.assign(form, vacio(), x ? { id: x.id, tipo: x.tipo, de_feligres: Boolean(x.id_persona), id_persona: x.id_persona, nombre: x.nombre, oficios: [...x.oficios],
    telefono: x.telefono ?? '', correo: x.correo ?? '', descripcion: x.descripcion ?? '' } : {});
  dialogo.value = true;
};
const enviar = (d, cerrar) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/campanas/bolsa', d);
  await cargar();
  toasts.exito(mensaje);
  await cerrar?.();
});
const retirar = () => enviar({ id: retirando.value.id, transaccion: 'RETIRAR_PROFESIONAL' }, () => { dialogoRetirar.value = false; });
// Si es un feligrés, el celular y el correo escritos pasan también a su registro.
const guardar = () => enviar({ ...form, transaccion: form.id ? 'EDITAR_PROFESIONAL' : 'REGISTRAR_PROFESIONAL' }, async () => {
  dialogo.value = false;
  if (form.tipo !== 'PERSONA' || !form.de_feligres) return;
  const aviso = await actualizarFeligres(form.id_persona, { celular: form.telefono, correo: form.correo });
  if (aviso) toasts.exito(aviso);
});
const accion = (x, a) => {
  if (a.transaccion === 'EDITAR_PROFESIONAL') abrir(x);
  else if (a.transaccion === 'RETIRAR_PROFESIONAL') { retirando.value = x; dialogoRetirar.value = true; }
  else enviar({ id: x.id, transaccion: a.transaccion });
};

onMounted(() => ejecutar(async () => {
  const [o] = await Promise.all([api.get('/parametricas/clasificador/OFICIO'), cargar()]);
  oficios.value = o.datos;
}));
</script>
