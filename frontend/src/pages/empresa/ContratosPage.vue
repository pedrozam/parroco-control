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

    <!-- Carta aval institucional: documento opcional que se genera desde la suscripción de cada párroco. -->
    <template v-if="aval">
      <div class="mt-10 mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 class="font-titulo text-lg font-semibold">Carta aval institucional</h2>
        <PcBoton variante="secundario" icono="edit" @click="abrirPlantilla">Editar plantilla</PcBoton>
      </div>
      <p class="mb-3 text-sm text-suave">Se genera desde Suscripciones › Ver, para las parroquias que forman parte de la implementación del proyecto de grado.
        Plantilla «{{ aval.plantilla.titulo }}», modificada el {{ dmy(aval.plantilla.fecha) }}.</p>
      <PcTable :columnas="columnasAval" :filas="aval.cartas" clave="id" icono-vacio="verified" texto-vacio="Todavía no se generó ninguna carta aval">
        <template #fechas="{ fila }">Generada el {{ dmy(fila.fecha) }}<span v-if="fila.fecha_firmado" class="block text-suave">Firmada subida el {{ dmy(fila.fecha_firmado) }}</span>
          <span v-if="fila.motivo" class="block text-peligro">{{ fila.motivo }}</span></template>
        <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
        <template #acciones="{ fila }">
          <div class="flex flex-wrap justify-end gap-2">
            <PcBoton variante="secundario" icono="print" @click="ver(`/cartas-aval/${fila.id}/pdf`)">Carta</PcBoton>
            <PcBoton v-if="fila.tiene_firmado" variante="secundario" icono="visibility" @click="ver(`/cartas-aval/${fila.id}/firmado`)">Firmada</PcBoton>
          </div>
        </template>
      </PcTable>
    </template>
  </template>

  <PcDialog v-model="dialogoPlantilla" titulo="Plantilla de la carta aval" ancho="completo" formulario>
    <form id="form-plantilla-aval" class="space-y-4" @submit.prevent="guardarPlantilla">
      <PcInput v-model="plantilla.titulo" etiqueta="Título" maxlength="160" requerido />
      <PcTextarea v-model="plantilla.texto" etiqueta="Texto de la carta" :filas="16" :largo="20000" requerido />
      <PcTextarea v-model="plantilla.aviso" etiqueta="Aviso que ve la parroquia en su suscripción" :filas="3" :largo="1000" requerido />
      <div class="text-sm text-suave">
        <p>Deje una línea en blanco entre bloques. Un bloque que empieza con <code>&gt;</code> y un espacio va centrado; con <code>&gt;&gt;</code>, a la derecha;
          con <code>-</code>, es una viñeta. El texto entre <code>**</code> va en negrita. El membrete de la parroquia y la firma del párroco se agregan solos.</p>
        <p class="mt-2">Variables que se llenan con los datos de cada parroquia el día en que se genera la carta:</p>
        <p class="mt-2 flex flex-wrap gap-1.5">
          <button v-for="v in aval?.variables ?? []" :key="v" type="button" class="rounded-lg bg-hover px-2 py-1 font-mono text-xs hover:text-acento" @click="plantilla.texto += marca(v)">{{ marca(v) }}</button>
        </p>
        <p class="mt-2">Las cartas ya generadas conservan su texto; para usar la plantilla nueva en una parroquia, anule su carta y genérela otra vez.</p>
      </div>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(plantilla, { titulo: '', texto: '', aviso: '' })" />
      <PcBoton variante="secundario" @click="dialogoPlantilla = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-plantilla-aval" :cargando="guardando">Guardar plantilla</PcBoton>
    </template>
  </PcDialog>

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

const columnasAval = [
  { campo: 'parroquia', titulo: 'Parroquia' },
  { campo: 'parroco', titulo: 'Párroco' },
  { campo: 'fechas', titulo: 'Fechas' },
  { campo: 'estado', titulo: 'Estado' },
];
const aval = ref(null);
const dialogoPlantilla = ref(false);
const plantilla = reactive({ titulo: '', texto: '', aviso: '' });

const cargar = () => ejecutar(async () => {
  [datos.value, aval.value] = await Promise.all([api.get(`${BASE}/contratos`), api.get(`${BASE}/cartas-aval/admin`)]);
});
const abrirPlantilla = () => { Object.assign(plantilla, aval.value.plantilla); dialogoPlantilla.value = true; };
const guardarPlantilla = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post(`${BASE}/cartas-aval/plantilla`, { titulo: plantilla.titulo, texto: plantilla.texto, aviso: plantilla.aviso });
  toasts.exito(mensaje);
  dialogoPlantilla.value = false;
  await cargar();
});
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
