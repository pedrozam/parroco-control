<template>
  <PcPageHeader titulo="Parroquias" descripcion="Parroquias registradas en el sistema">
    <PcBoton v-if="puedeCrear" icono="add" @click="abrir">Nueva parroquia</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="parroquias" clave="id_parroquia" :cargando="cargando" icono-vacio="church">
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }">
      <div class="flex flex-wrap items-center justify-end gap-1">
        <!-- Afiche para imprimir con el QR de su página pública. -->
        <RouterLink :to="`/afiche/${fila.id_parroquia}`" class="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm text-suave hover:bg-hover hover:text-texto" title="Afiche de la página pública"><PcIcono nombre="qr_code_2" :tamano="18" />Afiche</RouterLink>
        <PcAccionesWorkflow :acciones="fila.acciones.filter((a) => a.transaccion !== 'EDITAR_PARROQUIA')" @accion="(a) => accion(fila, a)" />
      </div>
    </template>
  </PcTable>

  <PcDialog v-model="dialogo" :titulo="solicitud ? 'Habilitar parroquia de la solicitud' : 'Nueva parroquia'">
    <form id="form-parroquia" class="space-y-4" @submit.prevent="guardar">
      <p v-if="solicitud" class="rounded-xl bg-hover p-3 text-sm">
        Solicitud de {{ solicitud.nombre }}<span v-if="solicitud.plan">: {{ solicitud.plan }}</span>.
        La primera parroquia crea la suscripción con lo pedido y el uso gratis de la promoción; las demás se suman a ella.
      </p>
      <PcSelect v-model="form.id_sede" etiqueta="Buscar en el directorio" :buscar="buscarSede" ayuda="Escriba el nombre o la zona" @elegir="autocompletar" />
      <PcInput v-model="form.nombre" etiqueta="Nombre de la parroquia" requerido />
      <PcSelectCircunscripcion v-model="form.id_circunscripcion" requerido />
      <PcSelectTerritorio v-model="form.id_territorio" :circunscripcion="form.id_circunscripcion" requerido />
      <PcInput v-model="form.direccion" etiqueta="Dirección" />
      <PcInput v-model="form.telefono_parroquia" etiqueta="Teléfono de la parroquia" tipo="tel" />
      <PcInput v-model="form.correo_parroquia" etiqueta="Correo de la parroquia" tipo="email" />
      <p class="pt-2 text-sm font-semibold">Párroco titular de la suscripción</p>
      <p v-if="solicitud?.titular" class="rounded-xl border border-alerta/40 bg-alerta/10 p-3 text-sm">
        Otra parroquia de esta solicitud ya se habilitó con este párroco titular. La suscripción tiene un solo titular para todas sus parroquias:
        si corrige sus datos aquí, se corrigen también en las demás. No se puede poner a otra persona.
      </p>
      <p v-else-if="solicitud && solicitud.parroquias.length > 1" class="rounded-xl border border-borde bg-hover p-3 text-sm">
        Esta solicitud pide {{ solicitud.parroquias.length }} parroquias y todas tendrán este mismo párroco titular: al habilitar las demás, sus datos se copiarán.
      </p>
      <PcInput v-model="form.correo" etiqueta="Correo del párroco" tipo="email" requerido />
      <PcInput v-model="form.nombres" etiqueta="Nombres" requerido />
      <PcInput v-model="form.apellidos" etiqueta="Apellidos" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-parroquia" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
  <PcClaveTemporal v-model="claveTemporal" />
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';
import { telefonoValido } from '@/utils/validaciones';

const columnas = [
  { campo: 'nombre', titulo: 'Parroquia' },
  { campo: 'circunscripcion', titulo: 'Diócesis' },
  { campo: 'territorio', titulo: 'Municipio' },
  { campo: 'titular', titulo: 'Párroco' },
  { campo: 'estado', titulo: 'Estado' },
];

const VACIO = { id_sede: null, nombre: '', id_circunscripcion: null, id_territorio: null, direccion: '', telefono_parroquia: '', correo_parroquia: '', correo: '', nombres: '', apellidos: '' };

const toasts = useToasts();
const route = useRoute();
const router = useRouter();
const solicitud = ref(null);
const claveTemporal = ref(null);
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const parroquias = ref([]);
const accionesAlta = ref([]);
const dialogo = ref(false);
const form = reactive({ ...VACIO });

const puedeCrear = computed(() => accionesAlta.value.some((a) => a.transaccion === 'CREAR_PARROQUIA'));

const cargar = () => ejecutar(async () => {
  const datos = await api.get('/empresa/parroquias');
  parroquias.value = datos.parroquias;
  accionesAlta.value = datos.acciones;
});

const buscarSede = async (texto) => (await api.get(`/empresa/sedes?buscar=${encodeURIComponent(texto)}`)).datos;

const autocompletar = (sede) => {
  Object.assign(form, { nombre: sede.nombre, id_circunscripcion: sede.id_circunscripcion, direccion: sede.direccion ?? '', telefono_parroquia: telefonoValido(sede.telefono) });
};

// Con un titular ya fijado por la solicitud, limpiar no lo borra.
const limpiar = () => Object.assign(form, VACIO, solicitud.value?.titular ? { correo: form.correo, nombres: form.nombres, apellidos: form.apellidos } : {});

const abrir = () => {
  solicitud.value = null;
  limpiar();
  dialogo.value = true;
};

// Alta desde una solicitud del sitio: el formulario llega completo con lo que la persona escribió.
const abrirDesdeSolicitud = async (id, indice) => {
  const s = (await api.get('/empresa/solicitudes')).datos.find((x) => x.id_solicitud === id);
  const p = s?.parroquias?.[indice];
  if (!p || p.id_parroquia || p.rechazada || s.estado !== 'NUEVA') {
    toasts.error('Esa parroquia de la solicitud ya fue atendida');
    return;
  }
  limpiar();
  const palabras = String(s.nombre).trim().split(/\s+/);
  const corte = palabras.length > 2 ? palabras.length - 2 : 1;
  // Si otra parroquia de la solicitud ya se habilitó, el titular es el mismo.
  Object.assign(form, {
    nombre: p.nombre, id_sede: p.id_sede ?? null, id_circunscripcion: s.id_circunscripcion,
    ...(s.titular
      ? { correo: s.titular.correo, nombres: s.titular.nombres, apellidos: s.titular.apellidos }
      : { correo: s.correo, nombres: palabras.slice(0, corte).join(' '), apellidos: palabras.slice(corte).join(' ') }),
  });
  solicitud.value = { ...s, indice };
  dialogo.value = true;
};

const guardar = () => ejecutarGuardado(async () => {
  const datos = { ...form, transaccion: 'CREAR_PARROQUIA' };
  if (solicitud.value) Object.assign(datos, { id_solicitud: solicitud.value.id_solicitud, solicitud_indice: solicitud.value.indice });
  const { mensaje, clave_temporal: clave } = await api.post('/empresa/parroquias', datos);
  toasts.exito(mensaje);
  claveTemporal.value = clave ?? null;
  dialogo.value = false;
  if (solicitud.value) router.replace('/empresa/parroquias');
  solicitud.value = null;
  await cargar();
});

const accion = (fila, a) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/empresa/parroquias', { id_parroquia: fila.id_parroquia, transaccion: a.transaccion });
  toasts.exito(mensaje);
  await cargar();
});

onMounted(async () => {
  await cargar();
  const id = Number(route.query.solicitud);
  if (id) ejecutar(() => abrirDesdeSolicitud(id, Number(route.query.indice) || 0));
});
</script>
