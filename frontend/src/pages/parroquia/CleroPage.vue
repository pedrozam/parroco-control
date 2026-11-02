<template>
  <PcPageHeader titulo="Clero" descripcion="Obispos, sacerdotes, diáconos y ministros autorizados">
    <PcBoton variante="secundario" icono="travel_explore" @click="abrirDirectorio">Buscar en el directorio</PcBoton>
    <PcBoton icono="person_add" @click="abrir(null)">Agregar</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="clero" :cargando="cargando" icono-vacio="person" texto-vacio="Todavía no hay registros">
    <template #nombre="{ fila }">
      <RouterLink :to="`/clero/${fila.id}`" class="font-medium text-acento hover:underline">{{ fila.nombre }}</RouterLink>
      <span v-if="origen(fila)?.origen === 'EXTERNO'" class="ml-2 rounded-full bg-hover px-2 py-0.5 text-xs text-suave">Externo{{ origen(fila).parroquia_origen ? ` · ${origen(fila).parroquia_origen}` : '' }}</span>
    </template>
    <template #usuario="{ fila }">
      <button v-if="usuarios.length" type="button" class="text-left text-sm hover:underline" :class="vinculo(fila) ? '' : 'text-suave'" @click="abrirVinculo(fila)">
        {{ vinculo(fila)?.usuario ?? 'Vincular usuario' }}
      </button>
      <span v-else class="text-sm text-suave">{{ vinculo(fila)?.usuario ?? '—' }}</span>
    </template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" /></template>
  </PcTable>

  <PcDialog v-model="dialogoDirectorio" titulo="Directorio de sacerdotes">
    <p class="mb-3 text-sm text-suave">Sacerdotes que decidieron aparecer en el directorio. Al invitarlos, reciben el aviso en el sistema y por correo; si aceptan, quedan como colaboradores.</p>
    <PcInput v-model="buscar" etiqueta="Buscar" ayuda="Nombre o parroquia" @update:model-value="buscarDirectorio" />
    <ul class="mt-3 max-h-80 divide-y divide-borde overflow-y-auto">
      <li v-for="d in directorio" :key="d.id_usuario" class="flex flex-wrap items-center justify-between gap-2 py-2">
        <span><span class="font-medium">{{ d.nombre }}</span><br><span class="text-sm text-suave">{{ [d.tipo_nombre, d.jurisdiccion, d.parroquia_texto].filter(Boolean).join(' · ') }}</span></span>
        <span v-if="d.invitado" class="text-sm text-suave">Invitación pendiente</span>
        <PcBoton v-else variante="secundario" icono="mail" :cargando="guardando" @click="invitar(d)">Invitar</PcBoton>
      </li>
      <li v-if="!directorio.length" class="py-3 text-sm text-suave">No hay sacerdotes en el directorio con ese nombre.</li>
    </ul>
    <template #pie><PcBoton variante="secundario" @click="dialogoDirectorio = false">Cerrar</PcBoton></template>
  </PcDialog>

  <PcDialog v-model="dialogoVinculo" titulo="Usuario del sistema">
    <p class="mb-3 text-sm text-suave">Vincule a {{ actual?.nombre }} con su usuario para que vea su agenda de misas y sacramentos.</p>
    <PcSelect v-model="idUsuario" etiqueta="Usuario" :opciones="usuarios" mostrar-descripcion limpiable :buscable="false" />
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoVinculo = false">Cancelar</PcBoton>
      <PcBoton :cargando="guardando" @click="vincular">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogo" :titulo="form.id ? 'Editar' : 'Agregar'">
    <form id="form-clero" class="space-y-4" @submit.prevent="guardar">
      <PcSelectClasificador v-model="form.tipo" grupo="TIPO_CLERO" etiqueta="Tipo" requerido />
      <PcInput v-model="form.nombres" etiqueta="Nombres" requerido />
      <PcInput v-model="form.apellidos" etiqueta="Apellidos" requerido />
      <PcInput v-model="form.celular" etiqueta="Celular" tipo="tel" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-clero" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'nombre', titulo: 'Nombre' },
  { campo: 'tipo_nombre', titulo: 'Tipo' },
  { campo: 'celular', titulo: 'Celular' },
  { campo: 'usuario', titulo: 'Usuario' },
  { campo: 'estado', titulo: 'Estado' },
];

const VACIO = { id: null, tipo: null, nombres: '', apellidos: '', celular: '' };

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const clero = ref([]);
const usuarios = ref([]);
const vinculos = ref([]);
const origenes = ref([]);
const dialogoDirectorio = ref(false);
const directorio = ref([]);
const buscar = ref('');
const dialogoVinculo = ref(false);
const actual = ref(null);
const idUsuario = ref(null);

const vinculo = (fila) => vinculos.value.find((v) => v.id_clero === fila.id);
const origen = (fila) => origenes.value.find((v) => v.id_clero === fila.id);
const dialogo = ref(false);
const form = reactive({ ...VACIO });

const cargar = () => ejecutar(async () => {
  const [c, u] = await Promise.all([api.get('/parroquia/clero'), api.get('/misas/usuarios-clero').catch(() => ({ usuarios: [], vinculos: [], origenes: [] }))]);
  clero.value = c.datos;
  usuarios.value = u.usuarios;
  vinculos.value = u.vinculos;
  origenes.value = u.origenes ?? [];
});

const limpiar = () => Object.assign(form, VACIO, { id: form.id });

const abrir = (fila) => {
  Object.assign(form, VACIO, fila ? { id: fila.id, tipo: fila.tipo, nombres: fila.nombres, apellidos: fila.apellidos, celular: fila.celular ?? '' } : {});
  dialogo.value = true;
};

const enviar = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/parroquia/clero', datos);
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

const abrirVinculo = (fila) => {
  actual.value = fila;
  idUsuario.value = vinculo(fila)?.id_usuario ?? null;
  dialogoVinculo.value = true;
};

const vincular = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/misas/vincular-clero', { id_clero: actual.value.id, id_usuario: idUsuario.value });
  toasts.exito(mensaje);
  dialogoVinculo.value = false;
  await cargar();
});

let temporizador;
const buscarDirectorio = () => {
  clearTimeout(temporizador);
  temporizador = setTimeout(async () => { directorio.value = (await api.get(`/misas/directorio?buscar=${encodeURIComponent(buscar.value)}`)).datos; }, 300);
};

const abrirDirectorio = () => ejecutar(async () => {
  buscar.value = '';
  directorio.value = (await api.get('/misas/directorio')).datos;
  dialogoDirectorio.value = true;
});

const invitar = (d) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/misas/solicitudes', { transaccion: 'INVITAR_SISTEMA', id_usuario: d.id_usuario });
  toasts.exito(mensaje);
  d.invitado = true;
});

const guardar = () => enviar({ ...form, transaccion: form.id ? 'EDITAR_CLERO' : 'CREAR_CLERO' });

const accion = (fila, a) => {
  if (a.transaccion === 'EDITAR_CLERO') abrir(fila);
  else enviar({ id: fila.id, transaccion: a.transaccion });
};

onMounted(cargar);
</script>
