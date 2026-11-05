<template>
  <PcPageHeader titulo="Entregas de parroquia" descripcion="Traspasos de parroquias entre párrocos; la empresa inicia uno sólo con respaldo del arzobispado">
    <PcBoton icono="move_down" @click="abrir">Iniciar entrega</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="entregas" clave="id" :cargando="cargando" icono-vacio="move_down" texto-vacio="Todavía no hay entregas">
    <template #parroquia="{ fila }"><span class="font-medium">{{ fila.parroquia }}</span><span class="block text-suave">{{ dmy(fila.fecha) }}{{ fila.iniciada_por_empresa ? ' · iniciada por la empresa' : '' }}</span></template>
    <template #partes="{ fila }">De P. {{ fila.saliente }}<span class="block">a P. {{ fila.entrante }}</span><span v-if="fila.motivo" class="block text-suave">{{ fila.motivo }}</span></template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" />
      <span v-if="fila.personas_copiadas" class="mt-1 block text-xs text-suave">{{ fila.personas_copiadas }} personas copiadas</span></template>
    <template #acciones="{ fila }">
      <div class="flex flex-wrap justify-end gap-2">
        <PcBoton variante="secundario" icono="description" @click="ver(`/empresa/entregas/${fila.id}/acta`)">Acta</PcBoton>
        <PcBoton v-if="fila.tiene_respaldo" variante="secundario" icono="attach_file" @click="ver(`/empresa/entregas/${fila.id}/respaldo`)">Respaldo</PcBoton>
        <PcBoton v-if="fila.acciones.length" variante="secundario" icono="block" @click="pedirCancelar(fila)">Cancelar</PcBoton>
      </div>
    </template>
  </PcTable>

  <PcDialog v-model="dialogo" titulo="Iniciar entrega de parroquia" formulario>
    <form id="form-entrega-empresa" class="space-y-4" @submit.prevent="iniciar">
      <PcSelect v-model="form.id_parroquia" etiqueta="Parroquia" :opciones="parroquias" requerido />
      <PcInput v-model="form.correo" etiqueta="Correo del nuevo párroco" tipo="email" requerido />
      <PcInput v-model="form.nombres" etiqueta="Nombres" requerido />
      <PcInput v-model="form.apellidos" etiqueta="Apellidos" requerido />
      <PcTextarea v-model="form.observaciones" etiqueta="Observaciones para el acta" :largo="1000" />
      <label class="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-borde px-3 text-sm hover:bg-hover">
        <PcIcono nombre="upload_file" :tamano="20" class="text-acento" />
        <span class="min-w-0 flex-1 truncate">{{ respaldo ? respaldo.name : 'Documento del arzobispado: PDF, JPG o PNG de hasta 5 MB' }}</span>
        <input type="file" accept=".pdf,.jpg,.jpeg,.png" class="sr-only" @change="(e) => (respaldo = e.target.files?.[0] ?? null)" />
      </label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-entrega-empresa" :cargando="guardando">Iniciar entrega</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoCancelar" titulo="Cancelar la entrega">
    <form id="form-cancelar-entrega-empresa" @submit.prevent="cancelar">
      <PcTextarea v-model="motivo" etiqueta="Motivo" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoCancelar = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-cancelar-entrega-empresa" :cargando="guardando">Cancelar entrega</PcBoton>
    </template>
  </PcDialog>
  <PcClaveTemporal v-model="claveTemporal" />
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { abrirArchivo, api, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'parroquia', titulo: 'Parroquia' },
  { campo: 'partes', titulo: 'Párrocos' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const entregas = ref([]);
const parroquias = ref([]);
const dialogo = ref(false);
const dialogoCancelar = ref(false);
const cancelando = ref(null);
const motivo = ref('');
const respaldo = ref(null);
const claveTemporal = ref(null);
const form = reactive({ id_parroquia: null, correo: '', nombres: '', apellidos: '', observaciones: '' });

const dmy = (v) => String(v).slice(0, 10).split('-').reverse().join('/');
const cargar = () => ejecutar(async () => {
  const [e, p] = await Promise.all([api.get('/empresa/entregas'), api.get('/empresa/parroquias')]);
  entregas.value = e.datos;
  parroquias.value = p.parroquias.filter((x) => x.estado === 'ACTIVA').map((x) => ({ id: x.id_parroquia, nombre: x.nombre, descripcion: x.titular }));
});
const ver = (ruta) => ejecutar(() => abrirArchivo(ruta));
const limpiar = () => { Object.assign(form, { id_parroquia: null, correo: '', nombres: '', apellidos: '', observaciones: '' }); respaldo.value = null; };
const abrir = () => { limpiar(); dialogo.value = true; };

const iniciar = () => ejecutarGuardado(async () => {
  if (!respaldo.value) { toasts.error('Adjunte el documento del arzobispado'); return; }
  if (respaldo.value.size > 5 * 1024 * 1024) { toasts.error('El documento no puede pasar de 5 MB'); return; }
  const p = new URLSearchParams(Object.entries(form).map(([k, v]) => [k, String(v ?? '')]));
  const { mensaje, clave_temporal: clave } = await subirArchivo(`/empresa/entregas?${p}`, respaldo.value, { tipo: 'application/octet-stream' });
  toasts.exito(mensaje);
  claveTemporal.value = clave ?? null;
  dialogo.value = false;
  await cargar();
});

const pedirCancelar = (e) => { cancelando.value = e; motivo.value = ''; dialogoCancelar.value = true; };
const cancelar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/empresa/entregas/cancelar', { id_entrega: cancelando.value.id, motivo: motivo.value });
  toasts.exito(mensaje);
  dialogoCancelar.value = false;
  await cargar();
});

onMounted(cargar);
</script>
