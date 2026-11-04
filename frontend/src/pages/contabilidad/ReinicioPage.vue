<template>
  <PcPageHeader titulo="Reiniciar contabilidad" descripcion="Borra para siempre lo registrado y deja la contabilidad en cero. No se puede deshacer" />

  <PcSkeleton v-if="cargando && !estado" class="h-48" />
  <template v-else-if="estado">
    <section class="mb-6 max-w-3xl rounded-2xl border border-borde bg-superficie p-5">
      <h2 class="mb-3 font-titulo text-lg font-semibold">Qué se borra</h2>
      <ul class="space-y-1.5 text-sm">
        <li>{{ estado.movimientos }} movimientos, con su numeración</li>
        <li>{{ estado.adjuntos }} comprobantes adjuntos. <span class="text-alerta">No vienen en el Excel: guarde antes los que necesite.</span></li>
        <li>{{ estado.aperturas }} aperturas de caja y arqueos</li>
        <li>{{ estado.conciliaciones }} conciliaciones de banco</li>
        <li>{{ estado.cierres }} cierres de mes</li>
      </ul>
      <h2 class="mb-3 mt-5 font-titulo text-lg font-semibold">Qué queda</h2>
      <ul class="space-y-1.5 text-sm">
        <li>Cuentas, categorías, centros de costo y cajitas. Los saldos iniciales vuelven a 0 y usted declara los nuevos.</li>
        <li>Cobros, recibos, colectas y pagos al clero, como historial. Los anteriores al reinicio ya no se pueden corregir ni anular.</li>
      </ul>
    </section>

    <section class="mb-6 max-w-3xl rounded-2xl border border-borde bg-superficie p-5">
      <h2 class="mb-1 font-titulo text-lg font-semibold">1. Descargue el respaldo</h2>
      <p class="mb-3 text-sm text-suave">Es obligatorio. Si se registra algo después, habrá que descargarlo de nuevo.</p>
      <div class="flex flex-wrap items-center gap-3">
        <PcBoton :variante="huella ? 'secundario' : 'primario'" icono="download" :cargando="descargando" @click="respaldar">Descargar respaldo en Excel</PcBoton>
        <span v-if="huella" class="flex items-center gap-1 text-sm text-exito"><PcIcono nombre="check_circle" /> Descargado</span>
      </div>
      <template v-if="huella">
        <h2 class="mb-1 mt-6 font-titulo text-lg font-semibold">2. Confirme</h2>
        <p class="mb-3 text-sm text-suave">Revise que el archivo abra y tenga sus datos. Después se le enviará un código a su correo.</p>
        <PcBoton variante="peligro" icono="restart_alt" :cargando="guardando" @click="pedirCodigo">Continuar con el reinicio</PcBoton>
      </template>
    </section>

    <p v-if="estado.ultimo" class="max-w-3xl text-sm text-suave">Último reinicio: {{ fechaHora(estado.ultimo.fecha) }}, por {{ estado.ultimo.por }}. Motivo: {{ estado.ultimo.motivo }}</p>
  </template>

  <PcDialog v-model="dialogo" titulo="Reiniciar contabilidad" formulario>
    <form id="form-reinicio" class="space-y-4" @submit.prevent="reiniciar">
      <PcTextarea v-model="form.motivo" etiqueta="Motivo" :filas="2" :largo="300" requerido />
      <PcInput v-model="form.confirmacion" etiqueta="Escriba REINICIAR para confirmar" mayusculas requerido />
      <p class="text-sm text-suave">Enviamos un código a su correo.</p>
      <PcOtp v-model="form.codigo" />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogo = false">Volver</PcBoton>
      <PcBotonLimpiar @click="limpiarForm">Limpiar formulario</PcBotonLimpiar>
      <PcBoton tipo="submit" form="form-reinicio" variante="peligro" :cargando="guardando" :deshabilitado="!puedeEnviar">Borrar y reiniciar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api, descargarConEncabezado, ErrorApi } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: descargando, ejecutar: ejecutarDescarga } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const estado = ref(null);
const huella = ref('');
const dialogo = ref(false);
const form = reactive({ motivo: '', confirmacion: '', codigo: '' });

const puedeEnviar = computed(() => form.motivo.trim().length >= 5 && form.confirmacion.trim().toUpperCase() === 'REINICIAR' && form.codigo.length === 6);
const fechaHora = (v) => new Date(v).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/La_Paz' });
const limpiarForm = () => Object.assign(form, { motivo: '', confirmacion: '', codigo: '' });
const consultar = async () => { estado.value = await api.get('/contabilidad/reinicio'); };

const respaldar = () => ejecutarDescarga(async () => {
  huella.value = await descargarConEncabezado('/contabilidad/reinicio/respaldo', 'respaldo-contabilidad.xlsx', 'X-Respaldo-Huella');
});

const pedirCodigo = () => ejecutarGuardado(async () => {
  try {
    await api.post('/contabilidad/reinicio/codigo', { huella: huella.value });
  } catch (e) {
    if (e instanceof ErrorApi && e.estado === 409) huella.value = '';
    throw e;
  }
  limpiarForm();
  dialogo.value = true;
});

const reiniciar = () => ejecutarGuardado(async () => {
  try {
    const { mensaje } = await api.post('/contabilidad/reinicio', { ...form, huella: huella.value });
    toasts.exito(mensaje);
    dialogo.value = false;
    huella.value = '';
    await consultar();
  } catch (e) {
    // La contabilidad cambió: ese respaldo ya no sirve.
    if (e instanceof ErrorApi && e.estado === 409) {
      huella.value = '';
      dialogo.value = false;
    }
    throw e;
  }
});

onMounted(() => ejecutar(consultar));
</script>
