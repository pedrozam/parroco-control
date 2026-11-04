<template>
  <PcPageHeader titulo="Transcripción de libros" descripcion="Pida que la empresa transcriba sus libros sacramentales">
    <PcBoton v-if="puedeSolicitar" icono="send" @click="abrir">Solicitar</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="trabajos" clave="id_trabajo" :cargando="cargando" icono-vacio="history_edu" texto-vacio="Todavía no pidió transcripciones">
    <template #descripcion="{ fila }">
      <p class="font-medium">{{ fila.tipo_nombre }}</p>
      <p class="text-sm text-suave">{{ textoLibros(fila) }}{{ fila.descripcion ? ` · ${fila.descripcion}` : '' }}</p>
    </template>
    <template #avance="{ fila }">{{ fila.transcritos }} de {{ fila.registros_estimados }}</template>
    <template #monto="{ fila }">
      <span v-if="fila.monto_final !== null">Bs {{ bs(fila.monto_final) }}</span>
      <span v-else class="text-suave">Bs {{ bs(fila.monto_cotizado) }} cotizado</span>
    </template>
    <template #operadores="{ fila }">{{ fila.operadores.map((o) => o.nombre).join(', ') || '—' }}</template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" /></template>
  </PcTable>

  <PcDialog v-model="dialogo" titulo="Solicitar transcripción">
    <form id="form-transcripcion" class="space-y-4" @submit.prevent="solicitar">
      <PcSelect v-model="form.tipo" etiqueta="Sacramento" :opciones="parametros.tipos ?? []" :buscable="false" requerido @elegir="cargarLibros" />
      <PcSelect v-model="form.libros" etiqueta="Libros a transcribir" :opciones="libros" multiple :buscable="false" requerido ayuda="Elija uno o varios" />
      <p v-if="form.tipo && !libros.length" class="text-sm text-alerta">Este sacramento no tiene libros. <RouterLink to="/sacramentos/libros" class="underline">Créelos primero en Libros.</RouterLink></p>
      <PcTextarea v-model="form.descripcion" etiqueta="Observaciones" :filas="2" />
      <PcInput v-model="form.registros_estimados" etiqueta="Registros aproximados" tipo="number" ayuda="Cuántas partidas tienen esos libros" requerido @update:model-value="cotizar" />
      <div class="rounded-xl border border-borde bg-elevada p-3 text-sm">
        <p v-if="cotizacion" class="font-semibold">Cotización: Bs {{ bs(cotizacion.monto) }} <span class="font-normal text-suave">(Bs {{ bs(cotizacion.precio) }} por registro)</span></p>
        <p class="mt-1 text-suave">Tarifa por registro según el total: {{ tarifas }}. Al concluir se cobra lo realmente transcrito.</p>
      </div>
      <p class="text-sm text-suave">Al solicitar acepta la cotización y autoriza que los operadores asignados por la empresa registren partidas en su parroquia mientras dure el trabajo. Puede suspender ese acceso cuando quiera.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-transcripcion" :cargando="guardando">Solicitar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoMotivo" titulo="Cancelar solicitud">
    <PcTextarea v-model="motivo" etiqueta="Motivo" :filas="2" requerido />
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoMotivo = false">Volver</PcBoton>
      <PcBoton variante="peligro" :cargando="guardando" @click="enviar({ id_trabajo: actual.id_trabajo, transaccion: 'CANCELAR_TRANSCRIPCION', motivo })">Cancelar solicitud</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'descripcion', titulo: 'Libros' },
  { campo: 'avance', titulo: 'Transcritos' },
  { campo: 'monto', titulo: 'Monto' },
  { campo: 'operadores', titulo: 'Operadores' },
  { campo: 'estado', titulo: 'Estado' },
];
const VACIO = { tipo: null, libros: [], descripcion: '', registros_estimados: '' };

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const parametros = ref({});
const trabajos = ref([]);
const dialogo = ref(false);
const dialogoMotivo = ref(false);
const form = reactive({ ...VACIO });
const cotizacion = ref(null);
const motivo = ref('');
const libros = ref([]);
const textoLibros = (f) => `Libros ${f.libros.map((l) => l.numero).join(', ')}`;
const cargarLibros = async () => {
  form.libros = [];
  libros.value = form.tipo ? (await api.get(`/sacramentos/libros?tipo=${form.tipo}`)).datos.map((l) => ({ id: l.id, nombre: l.nombre })) : [];
};
const actual = ref(null);

const bs = (v) => Number(v).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const puedeSolicitar = computed(() => (parametros.value.acciones ?? []).some((a) => a.transaccion === 'SOLICITAR_TRANSCRIPCION'));
const tarifas = computed(() => (parametros.value.tarifas ?? [])
  .map((t) => `${t.hasta ? `${t.desde} a ${t.hasta}` : `desde ${t.desde}`}: Bs ${bs(t.precio)}`).join('; '));

const cargar = () => ejecutar(async () => {
  const [p, t] = await Promise.all([api.get('/transcripcion/parametros'), api.get('/transcripcion')]);
  parametros.value = p;
  trabajos.value = t.datos;
});

let temporizador;
const cotizar = () => {
  clearTimeout(temporizador);
  const n = Number(form.registros_estimados);
  if (!n || n < 1 || n > 100000) { cotizacion.value = null; return; }
  temporizador = setTimeout(async () => { cotizacion.value = await api.get(`/transcripcion/cotizar?registros=${n}`).catch(() => null); }, 300);
};

const limpiar = () => { Object.assign(form, VACIO, { libros: [] }); libros.value = []; cotizacion.value = null; };
const abrir = () => { limpiar(); dialogo.value = true; };

const enviar = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/transcripcion', datos);
  toasts.exito(mensaje);
  dialogo.value = false;
  dialogoMotivo.value = false;
  await cargar();
});

const solicitar = () => enviar({ ...form, transaccion: 'SOLICITAR_TRANSCRIPCION' });

const accion = (fila, a) => {
  if (a.transaccion === 'CANCELAR_TRANSCRIPCION') {
    actual.value = fila;
    motivo.value = '';
    dialogoMotivo.value = true;
  } else {
    enviar({ id_trabajo: fila.id_trabajo, transaccion: a.transaccion });
  }
};

onMounted(cargar);
</script>
