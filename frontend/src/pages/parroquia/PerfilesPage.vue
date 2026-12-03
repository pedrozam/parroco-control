<template>
  <PcPageHeader titulo="Perfiles" descripcion="Qué puede hacer cada perfil y qué servicios atiende. Los cambios rigen sólo en esta parroquia.">
    <PcBoton variante="secundario" icono="group" @click="router.push('/parroquia/usuarios')">Usuarios</PcBoton>
    <PcBoton v-if="puedeCrear" icono="add" @click="abrir(null)">Nuevo perfil</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="perfiles" clave="perfil" :cargando="cargando" icono-vacio="badge">
    <template #nombre="{ fila }">
      <span class="font-medium">{{ fila.nombre }}</span>
      <span class="block text-xs text-suave">{{ fila.titular ? 'Titular de la parroquia' : fila.propio ? 'Creado por la parroquia' : 'Perfil del sistema' }}</span>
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
              <input v-model="form.roles" type="checkbox" :value="r.id" class="mt-0.5 size-5 shrink-0 accent-acento disabled:opacity-60" :disabled="fijo(r.id)" />
              <span>{{ r.nombre }}<span v-if="fijo(r.id)" class="block text-xs text-suave">El titular siempre lo conserva</span></span>
            </label>
          </fieldset>
        </div>
      </section>

      <p v-if="editando?.titular" class="rounded-xl border border-borde bg-elevada p-3 text-sm text-suave">
        El titular atiende todos los servicios. Los cambios rigen sólo en esta parroquia.
      </p>
      <section v-else>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="font-semibold">Servicios que atiende</h3>
          <p class="text-xs text-suave">{{ todosLosServicios ? 'Todos' : `${elegidos.length} de ${totalServicios}` }}</p>
        </div>
        <p class="mt-1 text-xs text-suave">Desmarque lo que este perfil no atiende: quienes sólo tengan este perfil podrán registrar, cobrar y
          consultar únicamente lo marcado.</p>
        <div class="mt-3 grid gap-3 sm:grid-cols-2">
          <fieldset v-for="g in gruposServicio" :key="g.clave" class="rounded-xl border border-borde p-3">
            <legend class="flex items-center gap-2 px-1 text-sm font-semibold"><PcIcono :nombre="g.icono" :tamano="18" class="text-acento" />{{ g.nombre }}</legend>
            <label v-if="g.opciones.length > 1" class="flex min-h-9 items-center gap-3 text-xs font-medium text-suave">
              <input type="checkbox" class="size-4 accent-acento" :checked="g.opciones.every((o) => form.servicios.includes(o.id))"
                :indeterminate.prop="g.opciones.some((o) => form.servicios.includes(o.id)) && !g.opciones.every((o) => form.servicios.includes(o.id))"
                @change="marcarServicios(g, $event.target.checked)" />
              Todos
            </label>
            <label v-for="o in g.opciones" :key="o.id" class="flex min-h-10 items-start gap-3 py-1 text-sm">
              <input v-model="form.servicios" type="checkbox" :value="o.id" class="mt-0.5 size-5 shrink-0 accent-acento" />
              <span>{{ o.nombre }}<span v-if="o.descripcion" class="block text-xs text-suave">{{ o.descripcion }}</span></span>
            </label>
            <p v-if="!g.opciones.length" class="text-xs text-suave">La parroquia todavía no tiene aranceles propios.</p>
          </fieldset>
        </div>
      </section>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-perfil" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoRestablecer" titulo="Restablecer el perfil">
    <p class="text-sm">«{{ restablecer?.nombre }}» vuelve a los permisos con los que viene el sistema y a atender todos los servicios.
      Se pierden los cambios que la parroquia le hizo.</p>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoRestablecer = false">Cancelar</PcBoton>
      <PcBoton icono="restart_alt" :cargando="guardando" @click="confirmarRestablecer">Restablecer</PcBoton>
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
const dialogoRestablecer = ref(false);
const restablecer = ref(null);
const form = reactive({ nombre: '', roles: [], servicios: [] });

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

// El titular no puede quitarse la administración de la parroquia: sin ella no podría volver a dar permisos.
const FIJOS_TITULAR = ['PARROQUIA_ADMIN'];
const fijo = (rol) => Boolean(editando.value?.titular) && FIJOS_TITULAR.includes(rol);

// Servicios: sin restricción se ven todos marcados; al guardar, «todos marcados» se envía como lista vacía (= todos, también
// los que se agreguen después).
const INTENCIONES = { id: 'INTENCION:0', nombre: 'Intenciones de misa' };
const gruposServicio = computed(() => [
  { clave: 'sacramentos', nombre: 'Sacramentos', icono: 'water_drop', opciones: servicios.value.sacramentos },
  { clave: 'intenciones', nombre: 'Misas', icono: 'church', opciones: [INTENCIONES] },
  { clave: 'conceptos', nombre: 'Otros servicios (aranceles)', icono: 'receipt_long', opciones: servicios.value.conceptos },
]);
const idsServicios = computed(() => gruposServicio.value.flatMap((g) => g.opciones.map((o) => o.id)));
const totalServicios = computed(() => idsServicios.value.length);
const elegidos = computed(() => form.servicios.filter((id) => idsServicios.value.includes(id)));
const todosLosServicios = computed(() => elegidos.value.length === totalServicios.value);
const marcarServicios = (g, marcar) => {
  const ids = g.opciones.map((o) => o.id);
  form.servicios = marcar ? [...new Set([...form.servicios, ...ids])] : form.servicios.filter((id) => !ids.includes(id));
};

const todos = (m) => m.roles.every((r) => form.roles.includes(r.id));
const algunos = (m) => !todos(m) && m.roles.some((r) => form.roles.includes(r.id));
const marcarModulo = (m, marcar) => {
  const ids = m.roles.map((r) => r.id);
  form.roles = marcar ? [...new Set([...form.roles, ...ids])] : form.roles.filter((id) => fijo(id) || !ids.includes(id));
};

const cargar = () => ejecutar(async () => {
  const d = await api.get('/parroquia/perfiles');
  perfiles.value = d.perfiles;
  modulos.value = d.roles;
  servicios.value = d.servicios;
  nuevo.value = d.nuevo;
});

// Limpiar deja el formulario como uno nuevo: sin permisos (salvo los fijos del titular) y con todos los servicios.
const limpiar = () => Object.assign(form, {
  nombre: editando.value && !editando.value.propio ? editando.value.nombre : '',
  roles: editando.value?.titular ? [...FIJOS_TITULAR] : [],
  servicios: [...idsServicios.value],
});

const abrir = (p) => {
  editando.value = p;
  if (!p) limpiar();
  else {
    Object.assign(form, {
      nombre: p.nombre,
      roles: [...p.roles],
      servicios: p.servicios.length ? [...p.servicios] : [...idsServicios.value],
    });
  }
  dialogo.value = true;
};

const guardar = () => ejecutarGuardado(async () => {
  if (!editando.value?.titular && !elegidos.value.length) throw new Error('Deje marcado al menos un servicio');
  const { mensaje } = await api.post('/parroquia/perfiles', {
    transaccion: editando.value ? 'EDITAR_PERFIL' : 'CREAR_PERFIL',
    perfil: editando.value?.perfil,
    nombre: form.nombre,
    roles: form.roles,
    servicios: todosLosServicios.value ? [] : elegidos.value,
  });
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

const ejecutarAccion = (fila, accion) => {
  if (accion.transaccion === 'EDITAR_PERFIL') return abrir(fila);
  if (accion.transaccion === 'RESTABLECER_PERFIL') {
    restablecer.value = fila;
    dialogoRestablecer.value = true;
    return undefined;
  }
  return ejecutarGuardado(async () => {
    const { mensaje } = await api.post('/parroquia/perfiles', { transaccion: accion.transaccion, perfil: fila.perfil });
    toasts.exito(mensaje);
    await cargar();
  });
};

const confirmarRestablecer = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/parroquia/perfiles', { transaccion: 'RESTABLECER_PERFIL', perfil: restablecer.value.perfil });
  toasts.exito(mensaje);
  dialogoRestablecer.value = false;
  await cargar();
});

onMounted(cargar);
</script>
