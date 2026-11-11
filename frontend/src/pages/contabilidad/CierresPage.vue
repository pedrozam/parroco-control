<template>
  <PcPageHeader titulo="Cierres de mes" :descripcion="`Un mes cerrado ya no recibe ni cambia movimientos. Se cierra en orden y reabre sólo ${esEmpresa ? 'quien tiene el perfil Contabilidad del Párroco Control' : 'el párroco'}, con un código a su correo`" />

  <PcTable :columnas="columnas" :filas="periodos" clave="periodo" :cargando="cargando" icono-vacio="lock" texto-vacio="No hay meses">
    <template #mes="{ fila }"><span class="font-medium">{{ nombreMes(fila.periodo) }}</span></template>
    <template #ingresos="{ fila }">Bs {{ bs(fila.ingresos) }}</template>
    <template #gastos="{ fila }">Bs {{ bs(fila.gastos) }}</template>
    <template #movs="{ fila }">{{ fila.movimientos }}</template>
    <template #estado="{ fila }">
      <PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" />
      <span v-if="fila.estado === 'CERRADO' && fila.cerrado_por" class="mt-1 block text-xs text-suave">{{ fila.cerrado_por }}</span>
    </template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" /></template>
  </PcTable>

  <PcDialog v-model="dialogoCerrar" :titulo="`Cerrar ${actual ? nombreMes(actual.periodo) : ''}`">
    <p class="text-suave">Ingresos Bs {{ bs(actual?.ingresos) }}, gastos Bs {{ bs(actual?.gastos) }}. Después ya no se podrá registrar ni corregir nada de este mes.</p>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoCerrar = false">Volver</PcBoton>
      <PcBoton icono="lock" :cargando="guardando" @click="cerrar">Cerrar el mes</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoReabrir" :titulo="`Reabrir ${actual ? nombreMes(actual.periodo) : ''}`">
    <form id="form-reabrir" class="space-y-4" @submit.prevent="reabrir">
      <PcTextarea v-model="motivo" etiqueta="Motivo" :filas="2" :largo="300" requerido />
      <p class="text-sm text-suave">Enviamos un código a su correo.</p>
      <PcOtp v-model="codigo" />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoReabrir = false">Volver</PcBoton>
      <PcBoton tipo="submit" form="form-reabrir" variante="peligro" :cargando="guardando" :deshabilitado="codigo.length < 6">Reabrir</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';
import { useSesion } from '@/stores/sesion';

// El lugar interno de la empresa usa esta misma contabilidad, sin lo propio de una parroquia.
const esEmpresa = computed(() => useSesion().parroquia?.tipo === 'EMPRESA');

const columnas = [
  { campo: 'mes', titulo: 'Mes' },
  { campo: 'ingresos', titulo: 'Ingresos' },
  { campo: 'gastos', titulo: 'Gastos' },
  { campo: 'movs', titulo: 'Movimientos' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const periodos = ref([]);
const actual = ref(null);
const dialogoCerrar = ref(false);
const dialogoReabrir = ref(false);
const motivo = ref('');
const codigo = ref('');

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nombreMes = (v) => {
  const t = new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { month: 'long', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

const consultar = async () => { periodos.value = (await api.get('/contabilidad/periodos')).datos; };

const accion = (f, a) => {
  actual.value = f;
  if (a.transaccion === 'CERRAR_PERIODO') {
    dialogoCerrar.value = true;
    return undefined;
  }
  return ejecutarGuardado(async () => {
    await api.post('/contabilidad/periodos/codigo', {});
    motivo.value = '';
    codigo.value = '';
    dialogoReabrir.value = true;
  });
};

const enviar = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/contabilidad/periodos', { periodo: String(actual.value.periodo).slice(0, 10), ...datos });
  toasts.exito(mensaje);
  dialogoCerrar.value = dialogoReabrir.value = false;
  await consultar();
});
const cerrar = () => enviar({ transaccion: 'CERRAR_PERIODO' });
const reabrir = () => enviar({ transaccion: 'REABRIR_PERIODO', motivo: motivo.value, codigo: codigo.value });

onMounted(() => ejecutar(consultar));
</script>
