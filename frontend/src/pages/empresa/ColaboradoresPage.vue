<template>
  <PcPageHeader titulo="Colaboradores" descripcion="Comercializadores, transcriptores y profesionales que se postularon" />

  <PcTable :columnas="columnas" :filas="colaboradores" :cargando="cargando" icono-vacio="handshake" texto-vacio="Todavía no hay postulaciones">
    <template #nombre="{ fila }">
      <span class="font-medium">{{ fila.nombres }} {{ fila.apellidos }}</span>
      <span v-if="fila.negocio" class="block text-sm text-suave">{{ fila.negocio }}</span>
      <span v-if="fila.municipio" class="block text-sm text-suave">{{ fila.municipio }}</span>
    </template>
    <template #tipo="{ fila }">
      {{ fila.tipo_nombre }}
      <span v-if="fila.rubros" class="block text-sm text-suave">{{ fila.rubros }}</span>
    </template>
    <template #contacto="{ fila }">
      <a :href="`mailto:${fila.correo}`" class="text-acento hover:underline">{{ fila.correo }}</a>
      <a :href="`https://wa.me/591${fila.celular}`" target="_blank" rel="noopener" class="block text-sm text-suave hover:underline">{{ fila.celular }}</a>
    </template>
    <template #detalle="{ fila }">
      <span class="block max-w-xs text-sm text-suave">{{ fila.descripcion }}</span>
      <span v-if="fila.motivo" class="block text-xs text-peligro">{{ fila.motivo }}</span>
    </template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }">
      <div class="flex flex-wrap justify-end gap-2">
        <PcBoton v-if="fila.tiene_cv" variante="secundario" icono="description" @click="verCv(fila)">Currículum</PcBoton>
        <PcBoton v-if="fila.tipo_codigo === 'TRANSCRIPTOR' && fila.estado === 'ACEPTADO'" variante="secundario" icono="badge" :cargando="guardando" @click="crearOperador(fila)">Crear operador</PcBoton>
        <PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" />
      </div>
    </template>
  </PcTable>

  <PcDialog v-model="rechazando" titulo="Rechazar postulación">
    <form id="form-rechazo" @submit.prevent="rechazar">
      <PcTextarea v-model="motivo" etiqueta="Motivo" :filas="2" :largo="300" requerido />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="rechazando = false">Volver</PcBoton>
      <PcBoton tipo="submit" form="form-rechazo" variante="peligro" :cargando="guardando">Rechazar</PcBoton>
    </template>
  </PcDialog>
  <PcClaveTemporal v-model="claveTemporal" />
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { abrirArchivo, api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'nombre', titulo: 'Nombre' },
  { campo: 'tipo', titulo: 'Como' },
  { campo: 'contacto', titulo: 'Contacto' },
  { campo: 'detalle', titulo: 'Experiencia' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const claveTemporal = ref(null);
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const colaboradores = ref([]);
const rechazando = ref(false);
const actual = ref(null);
const motivo = ref('');

const cargar = () => ejecutar(async () => {
  colaboradores.value = (await api.get('/empresa/colaboradores')).datos;
});

const enviar = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/empresa/colaboradores', datos);
  toasts.exito(mensaje);
  rechazando.value = false;
  await cargar();
});

const accion = (f, a) => {
  if (a.transaccion === 'RECHAZAR_COLABORADOR') {
    actual.value = f;
    motivo.value = '';
    rechazando.value = true;
  } else {
    enviar({ id: f.id, transaccion: a.transaccion });
  }
};

const rechazar = () => enviar({ id: actual.value.id, transaccion: 'RECHAZAR_COLABORADOR', motivo: motivo.value });
const verCv = (f) => ejecutar(() => abrirArchivo(`/empresa/colaboradores/${f.id}/cv`));

const crearOperador = (f) => ejecutarGuardado(async () => {
  const { mensaje, clave_temporal: clave } = await api.post('/transcripcion/operadores', { transaccion: 'CREAR_OPERADOR', correo: f.correo, nombres: f.nombres, apellidos: f.apellidos });
  toasts.exito(mensaje);
  claveTemporal.value = clave ?? null;
});

onMounted(cargar);
</script>
