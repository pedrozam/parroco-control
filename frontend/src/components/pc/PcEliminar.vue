<template>
  <PcBoton v-if="sesion.puedeEliminar" variante="secundario" icono="delete" :aria-label="`Eliminar ${nombre ?? 'el registro'}`" :cargando="consultando" @click="abrir">
    <span :class="compacto && 'sr-only'">Eliminar</span>
  </PcBoton>

  <PcDialog v-model="dialogo" titulo="Eliminar registro" :descripcion="nombre" formulario>
    <template v-if="estado && !estado.puede">
      <p class="flex items-start gap-2 rounded-xl bg-alerta/10 p-3 text-sm text-alerta" role="alert"><PcIcono nombre="block" :tamano="20" class="shrink-0" />{{ estado.motivo }}</p>
      <ul v-if="estado.dependencias?.length" class="mt-3 divide-y divide-borde rounded-xl border border-borde text-sm">
        <li v-for="d in estado.dependencias" :key="d.nombre" class="flex justify-between px-3 py-2"><span>{{ d.nombre }}</span><b>{{ d.cantidad }}</b></li>
      </ul>
    </template>
    <form v-else-if="estado" id="form-eliminar" class="space-y-4" @submit.prevent="eliminar">
      <p class="text-sm">El registro se borra del sistema. Queda una copia en <b>Configuración › Registros eliminados</b> con usted como responsable y el motivo.</p>
      <p v-if="estado.dinero" class="rounded-xl bg-alerta/10 p-3 text-sm text-alerta">Mueve dinero: también se borra su movimiento de caja o banco; si es un cobro, su recibo queda anulado.</p>
      <PcTextarea v-model="motivo" etiqueta="Motivo" :largo="500" :filas="2" requerido />
      <p class="text-xs text-suave">Por ejemplo: registro duplicado, era una prueba.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar v-if="estado?.puede" class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogo = false">{{ estado?.puede ? 'Cancelar' : 'Cerrar' }}</PcBoton>
      <PcBoton v-if="estado?.puede" variante="peligro" tipo="submit" form="form-eliminar" icono="delete" :cargando="eliminando">Eliminar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Botón para que el párroco elimine un registro. Antes se pregunta a la base si se puede (dependencias, mes cerrado,
// caja arqueada); si se puede, pide el motivo y borra con copia de respaldo. La clave es la del registro en
// workflow.wf_eliminables (la misma del flujo: PERSONAS, MISAS, COBROS...).
import { ref } from 'vue';
import { api } from '@/services/api';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const props = defineProps({
  clave: { type: String, required: true },
  id: { type: Number, required: true },
  nombre: { type: String, default: null },
  compacto: { type: Boolean, default: false },
});
const emit = defineEmits(['eliminado']);

const sesion = useSesion();
const toasts = useToasts();
const dialogo = ref(false);
const estado = ref(null);
const motivo = ref('');
const consultando = ref(false);
const eliminando = ref(false);

const abrir = async () => {
  consultando.value = true;
  try {
    estado.value = await api.get(`/parroquia/eliminar/${props.clave}/${props.id}`);
    motivo.value = '';
    dialogo.value = true;
  } catch (e) {
    toasts.error(e.message);
  } finally {
    consultando.value = false;
  }
};
const eliminar = async () => {
  eliminando.value = true;
  try {
    const { mensaje } = await api.post('/parroquia/eliminar', { clave: props.clave, id: props.id, motivo: motivo.value });
    toasts.exito(mensaje);
    dialogo.value = false;
    emit('eliminado');
  } catch (e) {
    toasts.error(e.message);
  } finally {
    eliminando.value = false;
  }
};
</script>
