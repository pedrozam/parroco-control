<template>
  <PcPageHeader titulo="Suscripciones" descripcion="Lo contratado por cada párroco, su vigencia y su situación" />

  <PcTable :columnas="columnas" :filas="filas" clave="id" :cargando="cargando" icono-vacio="workspace_premium" texto-vacio="Todavía no hay suscripciones">
    <template #titular="{ fila }"><span class="font-medium">{{ fila.titular }}</span><span class="block text-suave">{{ fila.correo }}</span></template>
    <template #plan="{ fila }">{{ fila.plan }}<span class="block text-suave">Bs {{ bs(fila.monto_mensual) }} al mes · {{ fila.periodicidad === 'ANUAL' ? 'pago anual' : 'pago mensual' }}</span></template>
    <template #vence="{ fila }">{{ fila.vence ? dmy(fila.vence) : '—' }}</template>
    <template #situacion="{ fila }"><PcEstadoBadge :texto="fila.situacion.descripcion" :tono="fila.situacion.tono" /></template>
    <template #acciones="{ fila }">
      <div class="flex justify-end gap-2">
        <PcBoton variante="secundario" icono="visibility" @click="ver(fila)">Ver</PcBoton>
        <PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" />
      </div>
    </template>
  </PcTable>

  <PcDialog v-model="dialogoVer" :titulo="detalle ? `Suscripción de ${detalle.titular.nombres} ${detalle.titular.apellidos}` : 'Suscripción'" ancho="completo">
    <PcSkeleton v-if="!detalle" class="h-64" />
    <div v-else class="space-y-8">
      <PcSuscripcionResumen :suscripcion="detalle" />
      <PcCobroSuscripcion v-if="cobro" :cobro="cobro" base="/empresa/cobro" empresa @cambio="refrescar" />
      <PcCartasAval v-if="cobro" base="/empresa/cobro" empresa :id-suscripcion="cobro.id" />
    </div>
    <template #pie><PcBoton variante="secundario" @click="dialogoVer = false">Cerrar</PcBoton></template>
  </PcDialog>

  <PcCambioPlan v-if="detalle" v-model="dialogoPlan" :suscripcion="detalle" ruta="/empresa/suscripciones" empresa @guardado="cargar" />

  <PcDialog v-model="dialogoDato" :titulo="pendiente?.a.descripcion ?? ''">
    <form id="form-dato-suscripcion" class="space-y-4" @submit.prevent="enviar">
      <PcInput v-if="pendiente?.a.transaccion === 'EXTENDER_PRUEBA'" v-model="dato" etiqueta="Días de uso gratis a sumar" modo-entrada="numeric"
               patron="^[1-9][0-9]{0,2}$" mensaje-patron="Entre 1 y 365" ayuda="Se cuentan desde el fin actual, o desde hoy si ya venció" requerido />
      <PcTextarea v-else v-model="dato" etiqueta="Motivo" requerido />
      <p v-if="pendiente?.a.transaccion === 'SUSPENDER_SUSCRIPCION'" class="text-sm text-suave">Sus parroquias quedan en sólo consulta hasta que la reactive.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="dato = ''" />
      <PcBoton variante="secundario" @click="dialogoDato = false">Volver</PcBoton>
      <PcBoton tipo="submit" form="form-dato-suscripcion" :variante="pendiente?.a.transaccion === 'SUSPENDER_SUSCRIPCION' ? 'peligro' : 'primario'" :cargando="guardando">Confirmar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoDevolver" titulo="Devolver saldo y cancelar">
    <form id="form-devolucion" class="space-y-4" @submit.prevent="devolver">
      <p class="text-sm">Saldo a favor calculado por los días que faltan: <b>Bs {{ bs(devolucion.propuesto) }}</b>.</p>
      <PcInput v-model="devolucion.monto" etiqueta="Monto que se devuelve (Bs)" modo-entrada="decimal" patron="^[0-9]{1,7}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      <PcInput v-model="devolucion.referencia" etiqueta="Referencia de la transferencia" ayuda="Opcional" />
      <PcTextarea v-model="devolucion.motivo" etiqueta="Motivo" :requerido="Number(devolucion.monto) !== Number(devolucion.propuesto)" />
      <p class="text-sm text-suave">La suscripción queda cancelada. Si el párroco vuelve a tener una parroquia, se le crea otra.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(devolucion, { monto: String(devolucion.propuesto), referencia: '', motivo: '' })" />
      <PcBoton variante="secundario" @click="dialogoDevolver = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-devolucion" :cargando="guardando">Registrar y cancelar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'titular', titulo: 'Párroco' },
  { campo: 'parroquias', titulo: 'Parroquias' },
  { campo: 'plan', titulo: 'Plan' },
  { campo: 'vence', titulo: 'Vence' },
  { campo: 'situacion', titulo: 'Situación' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const filas = ref([]);
const detalle = ref(null);
const dialogoDevolver = ref(false);
const devolucion = reactive({ id: null, propuesto: 0, monto: '', referencia: '', motivo: '' });
const cobro = ref(null);
const dialogoVer = ref(false);
const dialogoPlan = ref(false);
const dialogoDato = ref(false);
const pendiente = ref(null);
const dato = ref('');

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => String(v).slice(0, 10).split('-').reverse().join('/');

const cargar = () => ejecutar(async () => {
  filas.value = (await api.get('/empresa/suscripciones')).datos;
  if (detalle.value) detalle.value = await api.get(`/empresa/suscripciones/${detalle.value.id}`);
});

const ver = (fila) => ejecutar(async () => {
  detalle.value = null;
  cobro.value = null;
  dialogoVer.value = true;
  [detalle.value, cobro.value] = await Promise.all([api.get(`/empresa/suscripciones/${fila.id}`), api.get(`/empresa/cobro/suscripciones/${fila.id}`)]);
});

const refrescar = () => ejecutar(async () => {
  cobro.value = await api.get(`/empresa/cobro/suscripciones/${detalle.value.id}`);
  await cargar();
});

const accion = (fila, a) => {
  if (a.transaccion === 'CAMBIAR_PLAN') {
    ejecutar(async () => {
      detalle.value = await api.get(`/empresa/suscripciones/${fila.id}`);
      dialogoPlan.value = true;
    });
  } else if (a.transaccion === 'DEVOLVER_SALDO') {
    ejecutar(async () => {
      const d = await api.get(`/empresa/suscripciones/${fila.id}`);
      Object.assign(devolucion, { id: fila.id, propuesto: Number(d.saldo_a_favor), monto: String(Number(d.saldo_a_favor)), referencia: '', motivo: '' });
      dialogoDevolver.value = true;
    });
  } else if (a.transaccion === 'REACTIVAR_SUSCRIPCION') {
    pendiente.value = { fila, a };
    enviar();
  } else {
    pendiente.value = { fila, a };
    dato.value = '';
    dialogoDato.value = true;
  }
};

const enviar = () => ejecutarGuardado(async () => {
  const { fila, a } = pendiente.value;
  const datos = { id: fila.id, transaccion: a.transaccion };
  if (a.transaccion === 'EXTENDER_PRUEBA') datos.dias = dato.value;
  if (a.transaccion === 'SUSPENDER_SUSCRIPCION') datos.motivo = dato.value;
  const { mensaje } = await api.post('/empresa/suscripciones', datos);
  toasts.exito(mensaje);
  dialogoDato.value = false;
  await cargar();
});

const devolver = () => ejecutarGuardado(async () => {
  const { id, monto, referencia, motivo } = devolucion;
  const { mensaje } = await api.post('/empresa/suscripciones', { id, transaccion: 'DEVOLVER_SALDO', monto, referencia, motivo });
  toasts.exito(mensaje);
  dialogoDevolver.value = false;
  await cargar();
});

onMounted(cargar);
</script>
