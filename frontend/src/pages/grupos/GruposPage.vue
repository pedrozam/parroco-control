<template>
  <PcPageHeader titulo="Grupos parroquiales" descripcion="Coros, lectores, monitores, catequistas y demás grupos, con sus miembros y servicios en las misas">
    <PcBoton v-if="parametros.puede_crear" icono="group_add" @click="abrirForm(null)">Nuevo grupo</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="grupos" clave="id" :cargando="cargando" icono-vacio="groups" texto-vacio="Todavía no hay grupos">
    <template #nombre="{ fila }"><span class="font-medium">{{ fila.nombre }}</span><span class="block text-suave">{{ fila.tipo }}{{ fila.horario ? ` · ${fila.horario}` : '' }}</span></template>
    <template #miembros="{ fila }">{{ fila.miembros }} miembros<span class="block text-suave">{{ fila.responsables ? `Responsable: ${fila.responsables}` : 'Sin responsable' }}</span></template>
    <template #servicios="{ fila }">{{ fila.servicios || '—' }}</template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><div class="flex justify-end"><PcBoton variante="secundario" :icono="fila.gestiona ? 'edit_note' : 'visibility'" @click="ver(fila.id)">{{ fila.gestiona ? 'Manejar' : 'Ver' }}</PcBoton></div></template>
  </PcTable>

  <PcDialog v-model="dialogoVer" :titulo="detalle?.nombre ?? 'Grupo'" :descripcion="detalle ? `${detalle.tipo_nombre}${detalle.horario ? ` · ${detalle.horario}` : ''}` : null" ancho="completo">
    <PcSkeleton v-if="!detalle" class="h-64" />
    <div v-else class="space-y-6">
      <div class="flex flex-wrap items-center gap-2">
        <PcEstadoBadge :texto="detalle.estado_descripcion" :tono="detalle.estado_tono" />
        <span v-if="detalle.servicios_nombres" class="text-sm text-suave">Hace: {{ detalle.servicios_nombres }}</span>
        <span class="flex-1" />
        <PcBoton v-if="puede(detalle.acciones, 'EDITAR_GRUPO')" variante="secundario" icono="edit" @click="abrirForm(detalle)">Editar</PcBoton>
        <PcAccionesWorkflow :acciones="detalle.acciones.filter((a) => a.transaccion !== 'EDITAR_GRUPO')" @accion="estadoGrupo" :eliminar="{ clave: 'GRUPOS', id: detalle.id_grupo, nombre: detalle.nombre }" @eliminado="detalle = null; cargar()" />
      </div>
      <p v-if="detalle.descripcion" class="text-sm">{{ detalle.descripcion }}</p>
      <p v-if="detalle.ambientes.length" class="text-sm text-suave">A su cargo: {{ detalle.ambientes.join(', ') }}</p>

      <section>
        <div class="mb-2 flex items-center justify-between gap-3">
          <h3 class="font-semibold">Miembros</h3>
          <PcBoton v-if="manejable" variante="secundario" icono="person_add" @click="abrirMiembro(null)">Agregar miembro</PcBoton>
        </div>
        <ul v-if="detalle.miembros.length" class="divide-y divide-borde rounded-2xl border border-borde">
          <li v-for="m in detalle.miembros" :key="m.id" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm" :class="{ 'opacity-60': m.estado !== 'ACTIVO' }">
            <span class="min-w-0 flex-1"><span class="font-medium">{{ m.nombre }}</span> · {{ m.rol_nombre }}
              <span class="block text-xs text-suave">{{ [m.aptitudes_nombres, m.usuario].filter(Boolean).join(' · ') || 'Sin usuario' }}</span></span>
            <PcEstadoBadge v-if="m.estado !== 'ACTIVO'" texto="Retirado" tono="neutro" />
            <template v-if="manejable">
              <PcBoton v-if="m.estado === 'ACTIVO'" variante="secundario" icono="edit" @click="abrirMiembro(m)">Editar</PcBoton>
              <PcBoton variante="secundario" :icono="m.estado === 'ACTIVO' ? 'person_remove' : 'person_add'" @click="estadoMiembro(m)">{{ m.estado === 'ACTIVO' ? 'Retirar' : 'Reincorporar' }}</PcBoton>
            </template>
            <PcEliminar clave="MIEMBROS_GRUPO" :id="m.id" :nombre="m.nombre" @eliminado="recargarDetalle" />
          </li>
        </ul>
        <p v-else class="text-sm text-suave">Todavía no tiene miembros.</p>
        <p v-if="manejable" class="mt-1 text-xs text-suave">El coordinador o subcoordinador con usuario es responsable: maneja los miembros y los servicios de este grupo.</p>
      </section>

      <section v-if="detalle.servicios.length">
        <div class="mb-2 flex items-center justify-between gap-3">
          <h3 class="font-semibold">Servicios en las misas</h3>
          <PcBoton v-if="manejable" variante="secundario" icono="event" @click="abrirServicios">Asignar servicios</PcBoton>
        </div>
        <ul v-if="detalle.proximos.length" class="divide-y divide-borde rounded-2xl border border-borde">
          <li v-for="s in detalle.proximos" :key="s.id" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
            <span class="min-w-0 flex-1"><span class="font-medium">{{ s.servicio }}</span> · {{ diaLargo(s.fecha) }} a las {{ s.hora }}<span class="block text-xs text-suave">{{ s.templo }}</span></span>
          </li>
        </ul>
        <p v-else class="text-sm text-suave">No tiene servicios asignados en las próximas misas.</p>
      </section>
    </div>
    <template #pie><PcBoton variante="secundario" @click="dialogoVer = false">Cerrar</PcBoton></template>
  </PcDialog>

  <PcDialog v-model="dialogoForm" :titulo="form.id ? 'Editar grupo' : 'Nuevo grupo'" ancho="amplio">
    <form id="form-grupo" class="space-y-4" @submit.prevent="guardar">
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="form.tipo" etiqueta="Tipo" :opciones="clas('TIPO_GRUPO')" :buscable="false" requerido />
        <PcInput v-model="form.nombre" etiqueta="Nombre" requerido />
      </div>
      <PcInput v-model="form.horario" etiqueta="Cuándo se reúne" ayuda="Por ejemplo: sábados a las 16:00" />
      <fieldset>
        <legend class="mb-1.5 text-sm font-medium text-suave">Servicios litúrgicos que hace</legend>
        <div class="flex flex-wrap gap-2">
          <label v-for="s in clas('SERVICIO_LITURGICO')" :key="s.id" class="flex min-h-11 items-center gap-2 rounded-xl border border-borde px-3 text-sm">
            <input v-model="form.servicios" type="checkbox" :value="s.id" class="size-5 accent-acento" />{{ s.nombre }}
          </label>
        </div>
      </fieldset>
      <PcTextarea v-model="form.descripcion" etiqueta="Descripción" :largo="1000" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { tipo: null, nombre: '', horario: '', servicios: [], descripcion: '' })" />
      <PcBoton variante="secundario" @click="dialogoForm = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-grupo" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoMiembro" :titulo="formMiembro.id ? 'Editar miembro' : 'Agregar miembro'">
    <form id="form-miembro" class="space-y-4" @submit.prevent="guardarMiembro">
      <PcPersonaPicker v-if="!formMiembro.id" v-model="formMiembro.id_persona" etiqueta="Persona (de los feligreses)" requerido />
      <PcSelect v-model="formMiembro.rol" etiqueta="Rol en el grupo" :opciones="clas('ROL_GRUPO')" :buscable="false" requerido />
      <PcSelect v-model="formMiembro.aptitudes" etiqueta="Aptitudes" :opciones="clas('APTITUD_MIEMBRO')" :buscable="false" multiple />
      <PcSelect v-model="formMiembro.id_usuario" etiqueta="Usuario del sistema" :opciones="parametros.usuarios ?? []" ayuda="Opcional: para que vea sus servicios o sea responsable" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formMiembro, { id_persona: formMiembro.id ? formMiembro.id_persona : null, rol: null, aptitudes: [], id_usuario: null })" />
      <PcBoton variante="secundario" @click="dialogoMiembro = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-miembro" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoServicios" :titulo="`Servicios de ${detalle?.nombre ?? ''}`" descripcion="Misas programadas de los próximos 90 días" ancho="amplio">
    <PcSkeleton v-if="!misas" class="h-40" />
    <ul v-else-if="misas.length" class="divide-y divide-borde rounded-2xl border border-borde">
      <li v-for="m in misas" :key="m.id" class="px-4 py-3 text-sm">
        <p class="font-medium">{{ diaLargo(m.fecha) }} · {{ m.hora }}<span class="font-normal text-suave"> · {{ m.tipo }} · {{ m.templo }}</span></p>
        <div class="mt-2 flex flex-wrap gap-2">
          <template v-for="s in serviciosDelGrupo" :key="s.id">
            <PcBoton v-if="asignado(m, s.id)?.id_grupo === detalle.id_grupo" icono="check" @click="quitar(m, s.id)">{{ s.nombre }}</PcBoton>
            <PcBoton v-else variante="secundario" :icono="asignado(m, s.id) ? 'swap_horiz' : 'add'" :title="asignado(m, s.id) ? `Lo tiene ${asignado(m, s.id).grupo}` : null" @click="asignar(m, s.id)">
              {{ s.nombre }}{{ asignado(m, s.id) ? ` (${asignado(m, s.id).grupo})` : '' }}
            </PcBoton>
          </template>
        </div>
      </li>
    </ul>
    <p v-else class="text-sm text-suave">No hay misas programadas en los próximos 90 días.</p>
    <template #pie><PcBoton variante="secundario" @click="dialogoServicios = false">Listo</PcBoton></template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'nombre', titulo: 'Grupo' },
  { campo: 'miembros', titulo: 'Miembros' },
  { campo: 'servicios', titulo: 'Servicios' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const parametros = ref({ clasificadores: {} });
const grupos = ref([]);
const detalle = ref(null);
const misas = ref(null);
const dialogoVer = ref(false);
const dialogoForm = ref(false);
const dialogoMiembro = ref(false);
const dialogoServicios = ref(false);
const form = reactive({ id: null, tipo: null, nombre: '', horario: '', servicios: [], descripcion: '' });
const formMiembro = reactive({ id: null, id_persona: null, rol: null, aptitudes: [], id_usuario: null });

const clas = (g) => parametros.value.clasificadores?.[g] ?? [];
const puede = (acciones, t) => (acciones ?? []).some((a) => a.transaccion === t);
const manejable = computed(() => detalle.value?.gestiona && detalle.value.estado === 'ACTIVO');
const serviciosDelGrupo = computed(() => clas('SERVICIO_LITURGICO').filter((s) => detalle.value?.servicios.includes(s.id)));
const diaLargo = (v) => new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' });
const asignado = (m, servicio) => m.asignados.find((a) => a.servicio === servicio);

const cargar = () => ejecutar(async () => {
  [parametros.value, grupos.value] = await Promise.all([api.get('/grupos/parametros'), api.get('/grupos').then((r) => r.datos)]);
});
const recargarDetalle = async () => {
  detalle.value = await api.get(`/grupos/${detalle.value.id_grupo}`);
  grupos.value = (await api.get('/grupos')).datos;
};
const ver = (id) => ejecutar(async () => { detalle.value = null; dialogoVer.value = true; detalle.value = await api.get(`/grupos/${id}`); });

const abrirForm = (g) => {
  Object.assign(form, g ? { id: g.id_grupo, tipo: g.tipo, nombre: g.nombre, horario: g.horario ?? '', servicios: [...g.servicios], descripcion: g.descripcion ?? '' }
    : { id: null, tipo: null, nombre: '', horario: '', servicios: [], descripcion: '' });
  dialogoForm.value = true;
};
const guardar = () => ejecutarGuardado(async () => {
  const { mensaje, id } = await api.post('/grupos', { ...form, transaccion: form.id ? 'EDITAR_GRUPO' : 'CREAR_GRUPO' });
  toasts.exito(mensaje);
  dialogoForm.value = false;
  await cargar();
  await ver(id);
});
const estadoGrupo = (a) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/grupos', { id: detalle.value.id_grupo, transaccion: a.transaccion });
  toasts.exito(mensaje);
  await recargarDetalle();
});

const abrirMiembro = (m) => {
  Object.assign(formMiembro, m ? { id: m.id, id_persona: m.id_persona, rol: m.rol, aptitudes: [...m.aptitudes], id_usuario: m.id_usuario }
    : { id: null, id_persona: null, rol: clas('ROL_GRUPO').find((r) => r.codigo === 'MIEMBRO')?.id ?? null, aptitudes: [], id_usuario: null });
  dialogoMiembro.value = true;
};
const guardarMiembro = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/grupos/miembros', { ...formMiembro, id_grupo: detalle.value.id_grupo, transaccion: formMiembro.id ? 'EDITAR_MIEMBRO' : 'AGREGAR_MIEMBRO' });
  toasts.exito(mensaje);
  dialogoMiembro.value = false;
  await recargarDetalle();
});
const estadoMiembro = (m) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/grupos/miembros', { id: m.id, transaccion: m.estado === 'ACTIVO' ? 'RETIRAR_MIEMBRO' : 'REINCORPORAR_MIEMBRO' });
  toasts.exito(mensaje);
  await recargarDetalle();
});

const cargarMisas = async () => { misas.value = (await api.get(`/grupos/${detalle.value.id_grupo}/misas`)).datos; };
const abrirServicios = () => ejecutar(async () => { misas.value = null; dialogoServicios.value = true; await cargarMisas(); });
const asignar = (m, servicio) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/grupos/servicios', { transaccion: 'ASIGNAR_SERVICIO', id_grupo: detalle.value.id_grupo, id_misa: m.id, servicio });
  toasts.exito(mensaje);
  await cargarMisas();
  await recargarDetalle();
});
const quitar = (m, servicio) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/grupos/servicios', { transaccion: 'QUITAR_SERVICIO', id: asignado(m, servicio).id });
  toasts.exito(mensaje);
  await cargarMisas();
  await recargarDetalle();
});

onMounted(cargar);
</script>
