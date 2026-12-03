<template>
  <PcPageHeader titulo="Perfiles" descripcion="Qué puede hacer cada perfil y qué servicios atiende. Los cambios rigen sólo en esta parroquia.">
    <PcBoton variante="secundario" icono="group" @click="router.push('/parroquia/usuarios')">Usuarios</PcBoton>
    <PcBoton v-if="puedeCrear" icono="add" @click="abrir(null)">Nuevo perfil</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="perfiles" clave="perfil" :cargando="cargando" icono-vacio="badge">
    <template #nombre="{ fila }">
      <span class="font-medium">{{ fila.nombre }}</span>
      <span class="block text-xs text-suave">{{ fila.propio ? 'Creado por la parroquia' : 'Perfil del sistema' }}</span>
    </template>
    <template #alcance="{ fila }">
      <span class="text-sm">{{ resumenPermisos(fila) }}</span>
      <span class="block text-xs text-suave">{{ resumenServicios(fila) }}</span>
    </template>
    <template #usuarios="{ fila }">{{ fila.usuarios }}</template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => ejecutarAccion(fila, a)" /></template>
  </PcTable>

  <PcDialog v-model="dialogo" :titulo="editando ? `Perfil: ${editando.nombre}` : 'Nuevo perfil'" ancho="amplio">
    <form id="form-perfil" class="space-y-6" @submit.prevent="guardar">
      <PcInput v-if="!editando || editando.propio" v-model="form.nombre" etiqueta="Nombre del perfil" ayuda="Por ejemplo: Secretaría de bautismos" requerido />

      <section>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="font-semibold">Permisos por módulo</h3>
          <p class="text-xs text-suave">{{ form.roles.length }} elegidos</p>
        </div>
        <div class="mt-3 grid gap-3 sm:grid-cols-2">
          <fieldset v-for="m in modulos" :key="m.modulo" class="rounded-xl border border-borde p-3">
            <legend class="flex items-center gap-2 px-1 text-sm font-semibold">
              <PcIcono :nombre="m.icono || 'apps'" :tamano="18" class="text-acento" />{{ m.nombre }}
            </legend>
            <label class="flex min-h-9 items-center gap-3 text-xs font-medium text-suave">
              <input type="checkbox" class="size-4 accent-acento" :checked="todos(m)" :indeterminate.prop="algunos(m)" @change="marcarModulo(m, $event.target.checked)" />
              Todo el módulo
            </label>
            <label v-for="r in m.roles" :key="r.id" class="flex min-h-10 items-start gap-3 py-1 text-sm">
              <input v-model="form.roles" type="checkbox" :value="r.id" class="mt-0.5 size-5 shrink-0 accent-acento" />
              <span>{{ r.nombre }}</span>
            </label>
          </fieldset>
        </div>
      </section>

      <section>
        <h3 class="font-semibold">Servicios que atiende</h3>
        <p class="mt-1 text-xs text-suave">Deje la lista vacía para que atienda todos. Si elige algunos, quienes sólo tengan este perfil
          podrán registrar, cobrar y consultar únicamente esos sacramentos, las intenciones de misa o esos aranceles.</p>
        <div class="mt-3 space-y-3">
          <PcSelect v-model="form.sacramentos" etiqueta="Sacramentos" :opciones="servicios.sacramentos" multiple :mostrar-descripcion="false" ayuda="Todos" />
          <label class="flex min-h-11 items-center gap-3 text-sm font-medium">
            <input v-model="form.intenciones" type="checkbox" class="size-5 accent-acento" />
            Intenciones de misa
          </label>
          <PcSelect v-model="form.conceptos" etiqueta="Otros servicios (aranceles)" :opciones="servicios.conceptos" multiple ayuda="Todos" />
        </div>
      </section>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-perfil" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const router = useRouter();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const columnas = [
  { campo: 'nombre', titulo: 'Perfil' },
  { campo: 'alcance', titulo: 'Alcance' },
  { campo: 'usuarios', titulo: 'Usuarios' },
  { campo: 'estado', titulo: 'Estado' },
];

const perfiles = ref([]);
const modulos = ref([]);
const servicios = ref({ sacramentos: [], conceptos: [] });
const nuevo = ref([]);
const dialogo = ref(false);
const editando = ref(null);
const VACIO = { nombre: '', roles: [], sacramentos: [], intenciones: false, conceptos: [] };
const form = reactive(structuredClone(VACIO));

const puedeCrear = computed(() => nuevo.value.some((a) => a.transaccion === 'CREAR_PERFIL'));

// Resumen de la fila: en qué módulos tiene permisos y qué servicios atiende.
const resumenPermisos = (p) => {
  const nombres = modulos.value.filter((m) => m.roles.some((r) => p.roles.includes(r.id))).map((m) => m.nombre);
  return nombres.length ? nombres.join(', ') : 'Sin permisos';
};
const nombreServicio = (id) => [...servicios.value.sacramentos, ...servicios.value.conceptos].find((s) => s.id === id)?.nombre
  ?? (id === 'INTENCION:0' ? 'Intenciones de misa' : null);
const resumenServicios = (p) => (p.servicios.length
  ? `Atiende: ${p.servicios.map(nombreServicio).filter(Boolean).join(', ')}`
  : 'Atiende todos los servicios');

const todos = (m) => m.roles.every((r) => form.roles.includes(r.id));
const algunos = (m) => !todos(m) && m.roles.some((r) => form.roles.includes(r.id));
const marcarModulo = (m, marcar) => {
  const ids = m.roles.map((r) => r.id);
  form.roles = marcar ? [...new Set([...form.roles, ...ids])] : form.roles.filter((id) => !ids.includes(id));
};

const cargar = () => ejecutar(async () => {
  const d = await api.get('/parroquia/perfiles');
  perfiles.value = d.perfiles;
  modulos.value = d.roles;
  servicios.value = d.servicios;
  nuevo.value = d.nuevo;
});

const limpiar = () => Object.assign(form, structuredClone(VACIO), editando.value && !editando.value.propio ? { nombre: editando.value.nombre } : {});

const abrir = (p) => {
  editando.value = p;
  if (!p) limpiar();
  else {
    Object.assign(form, {
      nombre: p.nombre,
      roles: [...p.roles],
      sacramentos: p.servicios.filter((s) => s.startsWith('SACRAMENTO:')),
      intenciones: p.servicios.includes('INTENCION:0'),
      conceptos: p.servicios.filter((s) => s.startsWith('CONCEPTO:')),
    });
  }
  dialogo.value = true;
};

const guardar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/parroquia/perfiles', {
    transaccion: editando.value ? 'EDITAR_PERFIL' : 'CREAR_PERFIL',
    perfil: editando.value?.perfil,
    nombre: form.nombre,
    roles: form.roles,
    servicios: [...form.sacramentos, ...(form.intenciones ? ['INTENCION:0'] : []), ...form.conceptos],
  });
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

const ejecutarAccion = (fila, accion) => {
  if (accion.transaccion === 'EDITAR_PERFIL') return abrir(fila);
  return ejecutarGuardado(async () => {
    const { mensaje } = await api.post('/parroquia/perfiles', { transaccion: accion.transaccion, perfil: fila.perfil });
    toasts.exito(mensaje);
    await cargar();
  });
};

onMounted(cargar);
</script>
