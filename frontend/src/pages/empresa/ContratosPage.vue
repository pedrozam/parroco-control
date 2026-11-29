<template>
  <PcPageHeader titulo="Contratos" descripcion="Versiones del contrato de servicio y los contratos de cada párroco">
    <PcBoton v-if="puedeCrear" icono="add" @click="abrir(null)">Nueva versión</PcBoton>
  </PcPageHeader>

  <PcSkeleton v-if="!datos" class="h-64" />
  <template v-else>
    <h2 class="mb-3 font-titulo text-lg font-semibold">Versiones</h2>
    <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
      <li v-for="v in datos.versiones" :key="v.id" class="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
        <span class="min-w-0 flex-1"><span class="font-medium">Versión {{ v.version }}</span> · {{ v.titulo }}
          <span v-if="v.publicada_en" class="block text-xs text-suave">Publicada el {{ dmy(v.publicada_en) }}</span></span>
        <PcEstadoBadge :texto="v.estado_descripcion" :tono="v.estado_tono" />
        <PcBoton v-if="!puedeEditar(v)" variante="secundario" icono="visibility" @click="abrir(v, true)">Ver</PcBoton>
        <!-- Las publicadas (vigente o retiradas) se descargan como modelo, con los datos de cada párroco en blanco. -->
        <PcBoton v-if="v.publicada_en" variante="secundario" icono="download" @click="descargarVersion(v)">PDF</PcBoton>
        <PcAccionesWorkflow :acciones="v.acciones" @accion="(a) => accionVersion(v, a)" />
      </li>
    </ul>
    <p class="mt-2 text-xs text-suave">Al publicar una versión, la anterior se retira. Los contratos ya firmados siguen valiendo.</p>

    <h2 class="mt-8 mb-3 font-titulo text-lg font-semibold">Contratos de los párrocos</h2>
    <PcTable :columnas="columnas" :filas="datos.contratos" clave="id" icono-vacio="contract" texto-vacio="Todavía no se generó ningún contrato">
      <template #version="{ fila }">Versión {{ fila.version }}</template>
      <template #fechas="{ fila }">Generado el {{ dmy(fila.fecha) }}<span v-if="fila.fecha_firmado" class="block text-suave">Firmado el {{ dmy(fila.fecha_firmado) }}</span>
        <span v-if="fila.motivo" class="block text-peligro">{{ fila.motivo }}</span></template>
      <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
      <template #acciones="{ fila }">
        <div class="flex flex-wrap justify-end gap-2">
          <PcBoton variante="secundario" icono="print" @click="ver(`/contratos/${fila.id}/pdf`)">Contrato</PcBoton>
          <PcBoton v-if="fila.tiene_firmado" variante="secundario" icono="visibility" @click="ver(`/contratos/${fila.id}/firmado`)">Firmado</PcBoton>
          <PcBoton v-if="fila.acciones.some((a) => a.transaccion === 'ANULAR_CONTRATO')" variante="secundario" icono="block" @click="pedirAnular(fila)">Anular</PcBoton>
        </div>
      </template>
    </PcTable>
  </template>

  <PcDialog v-model="dialogo" :titulo="soloVer ? `Versión ${form.version}` : form.id ? `Editar versión ${form.version}` : 'Nueva versión'" ancho="completo" :formulario="!soloVer">
    <form id="form-version" class="space-y-4" @submit.prevent="guardar">
      <PcInput v-model="form.titulo" etiqueta="Título" :deshabilitado="soloVer" requerido />
      <PcTextarea v-if="!soloVer" v-model="form.texto" etiqueta="Texto" :filas="18" :largo="60000" requerido />
      <pre v-else class="max-h-[60dvh] overflow-y-auto rounded-xl bg-hover p-3 font-sans text-sm whitespace-pre-wrap">{{ form.texto }}</pre>
      <div v-if="!soloVer" class="text-sm text-suave">
        <p>Una línea que empieza con <code>#</code> y un espacio es un título; deje una línea en blanco entre párrafos. Variables que se reemplazan con los datos de cada suscripción:</p>
        <p class="mt-2 flex flex-wrap gap-1.5">
          <button v-for="v in datos?.variables ?? []" :key="v" type="button" class="rounded-lg bg-hover px-2 py-1 font-mono text-xs hover:text-acento" @click="insertar(v)">{{ marca(v) }}</button>
        </p>
        <p class="mt-2">Los datos de la empresa (razón social, NIT, representante y domicilio) se cambian en Configuración.</p>
      </div>
    </form>
    <template #pie>
      <PcBotonLimpiar v-if="!soloVer" class="sm:mr-auto" @click="Object.assign(form, { titulo: '', texto: '' })" />
      <PcBoton variante="secundario" @click="dialogo = false">{{ soloVer ? 'Cerrar' : 'Cancelar' }}</PcBoton>
      <PcBoton v-if="!soloVer" tipo="submit" form="form-version" :cargando="guardando">Guardar borrador</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoAnular" titulo="Anular contrato">
    <form id="form-anular-contrato" class="space-y-3" @submit.prevent="anular">
      <p class="text-sm text-suave">El párroco deberá generar y firmar uno nuevo antes de su próximo pago.</p>
      <PcTextarea v-model="motivo" etiqueta="Motivo" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoAnular = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-anular-contrato" :cargando="guardando">Anular</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { abrirArchivo, api, descargarArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const BASE = '/empresa/cobro';
const columnas = [
  { campo: 'titular', titulo: 'Párroco' },
  { campo: 'version', titulo: 'Versión' },
  { campo: 'fechas', titulo: 'Fechas' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const datos = ref(null);
const dialogo = ref(false);
const soloVer = ref(false);
const dialogoAnular = ref(false);
const anulando = ref(null);
const motivo = ref('');
const form = reactive({ id: null, version: null, titulo: '', texto: '' });

const dmy = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const puedeCrear = computed(() => datos.value?.nueva.some((a) => a.transaccion === 'CREAR_VERSION'));
const puedeEditar = (v) => v.acciones.some((a) => a.transaccion === 'EDITAR_VERSION');

const cargar = () => ejecutar(async () => { datos.value = await api.get(`${BASE}/contratos`); });
const ver = (ruta) => ejecutar(() => abrirArchivo(`${BASE}${ruta}`));
const descargarVersion = (v) => ejecutar(() => descargarArchivo(`${BASE}/contratos/versiones/${v.id}/pdf`, `contrato-version-${v.version}.pdf`));

// Una versión nueva parte del texto de la última.
const abrir = (v, lectura = false) => {
  const base = v ?? datos.value.versiones[0];
  Object.assign(form, { id: v?.id ?? null, version: v?.version ?? null, titulo: base?.titulo ?? '', texto: base?.texto ?? '' });
  soloVer.value = lectura;
  dialogo.value = true;
};
const marca = (v) => `${'{'.repeat(2)}${v}${'}'.repeat(2)}`;
const insertar = (v) => { form.texto = `${form.texto}${marca(v)}`; };

const guardar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post(`${BASE}/contratos/versiones`, { id: form.id, titulo: form.titulo, texto: form.texto, transaccion: form.id ? 'EDITAR_VERSION' : 'CREAR_VERSION' });
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

const accionVersion = (v, a) => {
  if (a.transaccion === 'EDITAR_VERSION') { abrir(v); return; }
  ejecutarGuardado(async () => {
    const { mensaje } = await api.post(`${BASE}/contratos/versiones`, { id: v.id, transaccion: a.transaccion });
    toasts.exito(mensaje);
    await cargar();
  });
};

const pedirAnular = (k) => { anulando.value = k; motivo.value = ''; dialogoAnular.value = true; };
const anular = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post(`${BASE}/contratos`, { transaccion: 'ANULAR_CONTRATO', id_contrato: anulando.value.id, motivo: motivo.value });
  toasts.exito(mensaje);
  dialogoAnular.value = false;
  await cargar();
});

onMounted(cargar);
</script>
