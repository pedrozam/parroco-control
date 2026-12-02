<template>
  <PcPageHeader titulo="Activos fijos" descripcion="Vehículos, mobiliario, imágenes, signos sacramentales y herramientas de la parroquia">
    <PcBoton v-if="puede(parametros.nuevo_activo, 'CREAR_ACTIVO')" icono="add" @click="abrirForm(null)">Nuevo activo</PcBoton>
  </PcPageHeader>

  <div class="mb-4 grid gap-3 sm:grid-cols-3">
    <PcInput v-model="filtro.buscar" etiqueta="Buscar" ayuda="Código o nombre" icono="search" />
    <PcSelect v-model="filtro.tipo" etiqueta="Tipo" :opciones="clas('TIPO_ACTIVO')" :buscable="false" />
    <PcSelect v-model="filtro.inmueble" etiqueta="Dónde está" :opciones="parametros.inmuebles ?? []" />
  </div>

  <PcTable :columnas="columnas" :filas="filtrados" clave="id" :cargando="cargando" icono-vacio="inventory_2" texto-vacio="No hay activos con ese filtro">
    <template #nombre="{ fila }"><span class="font-medium">{{ fila.codigo }} · {{ fila.nombre }}</span><span class="block text-suave">{{ fila.tipo_nombre }}</span></template>
    <template #ubicacion="{ fila }">{{ fila.ubicacion || 'Sin ubicar' }}</template>
    <template #valor="{ fila }">{{ fila.valor_estimado != null ? `Bs ${bs(fila.valor_estimado)}` : '—' }}
      <span v-if="fila.conservacion" class="block text-suave">Estado {{ fila.conservacion.toLowerCase() }}</span></template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" />
      <span v-if="fila.mejoras_pendientes" class="mt-1 block text-xs text-alerta">{{ fila.mejoras_pendientes }} mejoras pendientes</span></template>
    <template #acciones="{ fila }"><div class="flex justify-end"><PcBoton variante="secundario" icono="visibility" @click="ver(fila.id)">Ver</PcBoton></div></template>
  </PcTable>
  <p class="mt-3 text-sm text-suave">Valor estimado de los activos en uso: <b>Bs {{ bs(total) }}</b></p>

  <PcDialog v-model="dialogoVer" :titulo="detalle ? `${detalle.codigo} · ${detalle.nombre}` : 'Activo'" :descripcion="detalle?.tipo_nombre" ancho="amplio">
    <PcSkeleton v-if="!detalle" class="h-48" />
    <div v-else class="space-y-5">
      <div class="flex flex-wrap items-center gap-2">
        <PcEstadoBadge :texto="detalle.estado_descripcion" :tono="detalle.estado_tono" />
        <span class="flex-1" />
        <PcBoton v-if="puede(detalle.acciones, 'EDITAR_ACTIVO')" variante="secundario" icono="edit" @click="abrirForm(detalle)">Editar</PcBoton>
        <PcBoton v-if="puede(detalle.acciones, 'DAR_BAJA_ACTIVO')" variante="secundario" icono="block" @click="dialogoBaja = true">Dar de baja</PcBoton>
        <PcBoton v-if="puede(detalle.acciones, 'REACTIVAR_ACTIVO')" variante="secundario" icono="check_circle" @click="reactivar">Reactivar</PcBoton>
      </div>
      <dl class="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <div v-for="d in datos" :key="d[0]"><dt class="text-suave">{{ d[0] }}</dt><dd class="font-medium">{{ d[1] || '—' }}</dd></div>
      </dl>
      <p v-if="detalle.descripcion" class="text-sm">{{ detalle.descripcion }}</p>
      <p v-if="detalle.motivo && detalle.estado === 'BAJA'" class="text-sm text-suave">Motivo de la baja: {{ detalle.motivo }}</p>
      <section>
        <h3 class="mb-2 font-semibold">Fotos</h3>
        <PcFotosBien :fotos="detalle.fotos" :id-activo="detalle.id_activo" :editable="parametros.puede_gestionar && detalle.estado === 'ACTIVO'" @cambio="recargarDetalle" />
      </section>
      <section>
        <div class="mb-2 flex items-center justify-between"><h3 class="font-semibold">Mejoras</h3>
          <RouterLink :to="`/bienes/mejoras?activo=${detalle.id_activo}`" class="text-sm font-semibold text-acento hover:underline">Ver en Mejoras</RouterLink></div>
        <ul v-if="detalle.mejoras.length" class="divide-y divide-borde rounded-2xl border border-borde">
          <li v-for="m in detalle.mejoras" :key="m.id" class="flex items-center gap-3 px-4 py-2 text-sm"><span class="flex-1">{{ m.titulo }}</span><PcEstadoBadge :texto="m.estado_descripcion" :tono="m.estado_tono" /></li>
        </ul>
        <p v-else class="text-sm text-suave">Sin mejoras.</p>
      </section>
    </div>
    <template #pie>
      <PcEliminar v-if="detalle" class="sm:mr-auto" clave="ACTIVOS" :id="detalle.id_activo" :nombre="detalle.nombre" @eliminado="dialogoVer = false; cargar()" />
      <PcBoton variante="secundario" @click="dialogoVer = false">Cerrar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoForm" :titulo="form.id ? 'Editar activo' : 'Nuevo activo'" ancho="amplio" formulario>
    <form id="form-activo" class="space-y-4" @submit.prevent="guardar">
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="form.tipo" etiqueta="Tipo" :opciones="clas('TIPO_ACTIVO')" :buscable="false" requerido />
        <PcInput v-model="form.nombre" etiqueta="Nombre" requerido />
        <PcSelect v-model="form.id_inmueble" etiqueta="Inmueble donde está" :opciones="parametros.inmuebles ?? []" @update:model-value="form.id_ambiente = null" />
        <PcSelect v-model="form.id_ambiente" etiqueta="Ambiente" :opciones="ambientes" :buscable="false" :deshabilitar="!ambientes.length" />
        <PcInput v-model="form.marca" etiqueta="Marca" />
        <PcInput v-model="form.modelo" etiqueta="Modelo" />
        <PcInput v-model="form.serie" :etiqueta="esVehiculo ? 'Placa' : 'Número de serie'" />
        <PcFecha v-model="form.fecha_adquisicion" etiqueta="Fecha de adquisición" :maximo="hoy" ayuda="Opcional; no puede ser futura" />
        <PcInput v-model="form.valor_estimado" etiqueta="Valor estimado (Bs)" modo-entrada="decimal" patron="^[0-9]{1,10}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" />
        <PcSelect v-model="form.conservacion" etiqueta="Estado de conservación" :opciones="clas('ESTADO_CONSERVACION')" :buscable="false" />
      </div>
      <PcTextarea v-model="form.descripcion" etiqueta="Descripción" :largo="1000" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { ...VACIO, id: form.id })" />
      <PcBoton variante="secundario" @click="dialogoForm = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-activo" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoBaja" titulo="Dar de baja el activo">
    <form id="form-baja" @submit.prevent="darBaja"><PcTextarea v-model="motivo" etiqueta="Motivo" requerido /></form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoBaja = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-baja" :cargando="guardando">Dar de baja</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'nombre', titulo: 'Activo' },
  { campo: 'ubicacion', titulo: 'Dónde está' },
  { campo: 'valor', titulo: 'Valor estimado' },
  { campo: 'estado', titulo: 'Estado' },
];
const VACIO = { id: null, tipo: null, nombre: '', descripcion: '', id_inmueble: null, id_ambiente: null, marca: '', modelo: '', serie: '', fecha_adquisicion: '', valor_estimado: '', conservacion: null };

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const parametros = ref({ clasificadores: {} });
const activos = ref([]);
const detalle = ref(null);
const dialogoVer = ref(false);
const dialogoForm = ref(false);
const dialogoBaja = ref(false);
const motivo = ref('');
const filtro = reactive({ buscar: '', tipo: null, inmueble: null });
const form = reactive({ ...VACIO });

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const clas = (g) => parametros.value.clasificadores?.[g] ?? [];
const puede = (acciones, t) => (acciones ?? []).some((a) => a.transaccion === t);
const hoy = computed(() => String(parametros.value.hoy ?? '').slice(0, 10));
const ambientes = computed(() => (parametros.value.inmuebles ?? []).find((i) => i.id === form.id_inmueble)?.ambientes ?? []);
const esVehiculo = computed(() => clas('TIPO_ACTIVO').find((t) => t.id === form.tipo)?.codigo === 'VEHICULO');
const sinTilde = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const filtrados = computed(() => activos.value.filter((a) => (!filtro.tipo || a.tipo === filtro.tipo) && (!filtro.inmueble || a.id_inmueble === filtro.inmueble)
  && (!filtro.buscar || sinTilde(`${a.codigo} ${a.nombre}`).includes(sinTilde(filtro.buscar)))));
const total = computed(() => activos.value.filter((a) => a.estado === 'ACTIVO').reduce((t, a) => t + Number(a.valor_estimado ?? 0), 0));
const datos = computed(() => {
  const d = detalle.value;
  return [['Dónde está', [d.inmueble, d.ambiente].filter(Boolean).join(' · ')], ['Marca', d.marca], ['Modelo', d.modelo], ['Serie o placa', d.serie],
    ['Adquirido', dmy(d.fecha_adquisicion)], ['Valor estimado', d.valor_estimado != null ? `Bs ${bs(d.valor_estimado)}` : ''], ['Conservación', d.conservacion_nombre]];
});

const cargar = () => ejecutar(async () => {
  [parametros.value, activos.value] = await Promise.all([api.get('/bienes/parametros'), api.get('/bienes/activos').then((r) => r.datos)]);
});
const recargarDetalle = () => ejecutar(async () => {
  detalle.value = await api.get(`/bienes/activos/${detalle.value.id_activo}`);
  activos.value = (await api.get('/bienes/activos')).datos;
});
const ver = (id) => ejecutar(async () => { detalle.value = null; dialogoVer.value = true; detalle.value = await api.get(`/bienes/activos/${id}`); });

const abrirForm = (d) => {
  Object.assign(form, VACIO, d ? {
    id: d.id_activo, tipo: d.tipo, nombre: d.nombre, descripcion: d.descripcion ?? '', id_inmueble: d.id_inmueble, id_ambiente: d.id_ambiente, marca: d.marca ?? '', modelo: d.modelo ?? '',
    serie: d.serie ?? '', fecha_adquisicion: d.fecha_adquisicion ? String(d.fecha_adquisicion).slice(0, 10) : '', valor_estimado: d.valor_estimado ?? '', conservacion: d.conservacion,
  } : {});
  dialogoForm.value = true;
};
const guardar = () => ejecutarGuardado(async () => {
  const { mensaje, id } = await api.post('/bienes/activos', { ...form, transaccion: form.id ? 'EDITAR_ACTIVO' : 'CREAR_ACTIVO' });
  toasts.exito(mensaje);
  dialogoForm.value = false;
  await cargar();
  await ver(id);
});
const darBaja = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/bienes/activos', { id: detalle.value.id_activo, transaccion: 'DAR_BAJA_ACTIVO', motivo: motivo.value });
  toasts.exito(mensaje);
  dialogoBaja.value = false;
  motivo.value = '';
  await recargarDetalle();
});
const reactivar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/bienes/activos', { id: detalle.value.id_activo, transaccion: 'REACTIVAR_ACTIVO' });
  toasts.exito(mensaje);
  await recargarDetalle();
});

onMounted(cargar);
</script>
