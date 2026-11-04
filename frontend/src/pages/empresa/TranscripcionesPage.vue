<template>
  <PcPageHeader titulo="Transcripciones" descripcion="Trabajos de transcripción, operadores y tarifas">
    <PcBoton v-if="vista === 'operadores'" icono="person_add" @click="abrirOperador">Agregar operador</PcBoton>
  </PcPageHeader>

  <div class="mb-4 inline-flex rounded-xl border border-borde bg-superficie p-1">
    <button v-for="v in VISTAS" :key="v.id" type="button" class="min-h-10 rounded-lg px-4 text-sm font-semibold"
      :class="vista === v.id ? 'bg-acento text-sobre-acento' : 'text-suave hover:bg-hover'" @click="vista = v.id">{{ v.nombre }}</button>
  </div>

  <PcTable v-if="vista === 'trabajos'" :columnas="columnasTrabajos" :filas="trabajos" clave="id_trabajo" :cargando="cargando" icono-vacio="history_edu" texto-vacio="No hay trabajos">
    <template #parroquia="{ fila }">
      <p class="font-medium">{{ fila.parroquia }}</p>
      <p class="text-sm text-suave">{{ fila.tipo_nombre }} · {{ fila.libros.map((l) => `Libro ${l.numero}`).join(', ') }}{{ fila.descripcion ? ` · ${fila.descripcion}` : '' }}</p>
    </template>
    <template #avance="{ fila }">{{ fila.transcritos }} de {{ fila.registros_estimados }}</template>
    <template #monto="{ fila }">Bs {{ bs(fila.monto_final ?? fila.monto_cotizado) }}<span v-if="fila.monto_final === null" class="text-suave"> cotizado</span></template>
    <template #operadores="{ fila }">{{ fila.operadores.map((o) => o.nombre).join(', ') || '—' }}</template>
    <template #estado="{ fila }">
      <PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" />
      <p v-if="fila.motivo" class="mt-1 text-xs text-suave">{{ fila.motivo }}</p>
    </template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" /></template>
  </PcTable>

  <PcTable v-else-if="vista === 'operadores'" :columnas="columnasOperadores" :filas="operadores" clave="id" :cargando="cargando" icono-vacio="badge" texto-vacio="Todavía no hay operadores">
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => enviar('/transcripcion/operadores', { id_usuario: fila.id, transaccion: a.transaccion })" /></template>
  </PcTable>

  <div v-else class="max-w-xl space-y-3">
    <p class="text-sm text-suave">El total de registros define el tramo, y su precio se aplica a todos los registros del trabajo.</p>
    <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
      <li v-for="t in parametros.tarifas" :key="t.id" class="flex items-center justify-between gap-3 px-4 py-3">
        <span>{{ t.hasta ? `De ${t.desde} a ${t.hasta} registros` : `Desde ${t.desde} registros` }}</span>
        <span class="flex items-center gap-2">
          <span class="font-semibold">Bs {{ bs(t.precio) }}</span>
          <PcBoton v-if="parametros.puede_tarifas" variante="secundario" icono="edit" @click="abrirTarifa(t)">Editar</PcBoton>
        </span>
      </li>
    </ul>
  </div>

  <PcDialog v-model="dialogoAsignar" titulo="Asignar operadores">
    <p class="mb-3 text-sm text-suave">{{ actual?.parroquia }} · {{ (actual?.libros ?? []).map((l) => `Libro ${l.numero}`).join(', ') }}</p>
    <PcSelect v-model="seleccion" etiqueta="Operadores" :opciones="parametros.operadores ?? []" multiple mostrar-descripcion requerido />
    <p class="mt-3 text-sm text-suave">Los operadores pueden trabajar en varias parroquias a la vez. Mientras el trabajo esté en proceso tendrán acceso sólo para transcribir en esta parroquia.</p>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="seleccion = []" />
      <PcBoton variante="secundario" @click="dialogoAsignar = false">Cancelar</PcBoton>
      <PcBoton :cargando="guardando" @click="enviar('/transcripcion', { id_trabajo: actual.id_trabajo, transaccion: 'ASIGNAR_OPERADORES', operadores: seleccion })">Asignar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoMotivo" :titulo="transaccion === 'CONCLUIR_TRANSCRIPCION' ? 'Concluir trabajo' : 'Rechazar solicitud'">
    <p v-if="transaccion === 'CONCLUIR_TRANSCRIPCION'" class="text-suave">
      Se cobrarán {{ actual?.transcritos }} registros transcritos y los operadores perderán el acceso a la parroquia. ¿Concluir?
    </p>
    <PcTextarea v-else v-model="motivo" etiqueta="Motivo" :filas="2" requerido />
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoMotivo = false">Volver</PcBoton>
      <PcBoton :variante="transaccion === 'CONCLUIR_TRANSCRIPCION' ? 'primario' : 'peligro'" :cargando="guardando"
        @click="enviar('/transcripcion', { id_trabajo: actual.id_trabajo, transaccion, motivo })">Confirmar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoOperador" titulo="Agregar operador">
    <form id="form-operador" class="space-y-4" @submit.prevent="enviar('/transcripcion/operadores', { ...formOperador, transaccion: 'CREAR_OPERADOR' })">
      <PcInput v-model="formOperador.correo" etiqueta="Correo" tipo="email" requerido />
      <PcInput v-model="formOperador.nombres" etiqueta="Nombres" requerido />
      <PcInput v-model="formOperador.apellidos" etiqueta="Apellidos" requerido />
      <p class="text-sm text-suave">Si es un usuario nuevo, recibirá por correo una contraseña temporal.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formOperador, OPERADOR_VACIO)" />
      <PcBoton variante="secundario" @click="dialogoOperador = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-operador" :cargando="guardando">Agregar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoTarifa" titulo="Editar tarifa">
    <PcInput v-model="precio" etiqueta="Precio por registro (Bs)" tipo="number" requerido />
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoTarifa = false">Cancelar</PcBoton>
      <PcBoton :cargando="guardando" @click="enviar('/transcripcion/tarifas', { id_tarifa: actual.id, precio, transaccion: 'EDITAR_TARIFA' })">Guardar</PcBoton>
    </template>
  </PcDialog>
  <PcClaveTemporal v-model="claveTemporal" />
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const VISTAS = [{ id: 'trabajos', nombre: 'Trabajos' }, { id: 'operadores', nombre: 'Operadores' }, { id: 'tarifas', nombre: 'Tarifas' }];
const columnasTrabajos = [
  { campo: 'parroquia', titulo: 'Parroquia' },
  { campo: 'avance', titulo: 'Transcritos' },
  { campo: 'monto', titulo: 'Monto' },
  { campo: 'operadores', titulo: 'Operadores' },
  { campo: 'estado', titulo: 'Estado' },
];
const columnasOperadores = [
  { campo: 'nombre', titulo: 'Nombre' },
  { campo: 'correo', titulo: 'Correo' },
  { campo: 'trabajos', titulo: 'Trabajos en curso' },
  { campo: 'estado', titulo: 'Estado' },
];
const OPERADOR_VACIO = { correo: '', nombres: '', apellidos: '' };

const toasts = useToasts();
const claveTemporal = ref(null);
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const vista = ref('trabajos');
const parametros = ref({});
const trabajos = ref([]);
const operadores = ref([]);
const actual = ref(null);
const seleccion = ref([]);
const transaccion = ref('');
const motivo = ref('');
const precio = ref('');
const dialogoAsignar = ref(false);
const dialogoMotivo = ref(false);
const dialogoOperador = ref(false);
const dialogoTarifa = ref(false);
const formOperador = reactive({ ...OPERADOR_VACIO });

const bs = (v) => Number(v).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const cargar = () => ejecutar(async () => {
  const [p, t, o] = await Promise.all([api.get('/transcripcion/parametros'), api.get('/transcripcion'), api.get('/transcripcion/operadores')]);
  parametros.value = p;
  trabajos.value = t.datos;
  operadores.value = o.datos;
});

const enviar = (ruta, datos) => ejecutarGuardado(async () => {
  const { mensaje, clave_temporal: clave } = await api.post(ruta, datos);
  toasts.exito(mensaje);
  claveTemporal.value = clave ?? null;
  dialogoAsignar.value = dialogoMotivo.value = dialogoOperador.value = dialogoTarifa.value = false;
  await cargar();
});

const accion = (fila, a) => {
  actual.value = fila;
  if (a.transaccion === 'ASIGNAR_OPERADORES') {
    seleccion.value = fila.operadores.map((o) => o.id);
    dialogoAsignar.value = true;
  } else {
    transaccion.value = a.transaccion;
    motivo.value = '';
    dialogoMotivo.value = true;
  }
};

const abrirOperador = () => { Object.assign(formOperador, OPERADOR_VACIO); dialogoOperador.value = true; };
const abrirTarifa = (t) => { actual.value = t; precio.value = String(t.precio); dialogoTarifa.value = true; };

onMounted(cargar);
</script>
