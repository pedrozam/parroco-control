<template>
  <PcPageHeader titulo="Inmuebles" descripcion="Templos, casas, oficinas, salones y terrenos de la parroquia, con su estado legal y sus ambientes">
    <PcBoton v-if="puede(parametros.nuevo_inmueble, 'CREAR_INMUEBLE')" icono="add" @click="abrirForm(null)">Nuevo inmueble</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="inmuebles" clave="id" :cargando="cargando" icono-vacio="apartment" texto-vacio="Todavía no hay inmuebles">
    <template #nombre="{ fila }"><span class="font-medium">{{ fila.nombre }}</span><span class="block text-suave">{{ fila.tipo }}{{ fila.direccion ? ` · ${fila.direccion}` : '' }}</span></template>
    <template #legal="{ fila }">{{ fila.situacion ?? 'Sin dato' }}<span class="block text-suave">{{ fila.conservacion ? `Estado ${fila.conservacion.toLowerCase()}` : '' }}</span></template>
    <template #contenido="{ fila }">{{ fila.ambientes }} ambientes · {{ fila.activos }} activos
      <span v-if="fila.mejoras_pendientes" class="block text-alerta">{{ fila.mejoras_pendientes }} mejoras pendientes</span></template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><div class="flex justify-end"><PcBoton variante="secundario" icono="visibility" @click="ver(fila.id)">Ver</PcBoton></div></template>
  </PcTable>

  <!-- Detalle -->
  <PcDialog v-model="dialogoVer" :titulo="detalle?.nombre ?? 'Inmueble'" :descripcion="detalle ? `${detalle.tipo_nombre}${detalle.id_templo ? ' · también en Templos y capillas' : ''}` : null" ancho="completo">
    <PcSkeleton v-if="!detalle" class="h-64" />
    <div v-else class="space-y-6">
      <div class="flex flex-wrap items-center gap-2">
        <PcEstadoBadge :texto="detalle.estado_descripcion" :tono="detalle.estado_tono" />
        <span class="flex-1" />
        <PcBoton v-if="puede(detalle.acciones, 'EDITAR_INMUEBLE')" variante="secundario" icono="edit" @click="abrirForm(detalle)">Editar</PcBoton>
        <PcAccionesWorkflow :acciones="detalle.acciones.filter((a) => a.transaccion !== 'EDITAR_INMUEBLE')" @accion="(a) => estadoInmueble(a)" :eliminar="{ clave: 'INMUEBLES', id: detalle.id_inmueble, nombre: detalle.nombre }" @eliminado="detalle = null; cargar()" />
      </div>
      <dl class="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <div v-for="d in datosLegales" :key="d[0]"><dt class="text-suave">{{ d[0] }}</dt><dd class="font-medium">{{ d[1] || '—' }}</dd></div>
      </dl>
      <p v-if="detalle.observaciones" class="text-sm">{{ detalle.observaciones }}</p>

      <section>
        <h3 class="mb-2 font-semibold">Fotos</h3>
        <PcFotosBien :fotos="detalle.fotos" :id-inmueble="detalle.id_inmueble" :editable="parametros.puede_gestionar" @cambio="recargarDetalle" />
      </section>

      <section>
        <div class="mb-2 flex items-center justify-between gap-3">
          <h3 class="font-semibold">Ambientes</h3>
          <PcBoton v-if="detalle.estado === 'ACTIVO' && puede(detalle.nuevo_ambiente, 'CREAR_AMBIENTE')" variante="secundario" icono="add" @click="abrirAmbiente(null)">Nuevo ambiente</PcBoton>
        </div>
        <ul v-if="detalle.ambientes.length" class="divide-y divide-borde rounded-2xl border border-borde">
          <li v-for="a in detalle.ambientes" :key="a.id_ambiente" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
            <span class="min-w-0 flex-1"><span class="font-medium">{{ a.nombre }}</span> · {{ a.tipo_nombre }}<template v-if="a.capacidad"> · {{ a.capacidad }} personas</template>
              <span class="block text-xs text-suave">{{ a.activos }} activos{{ a.conservacion_nombre ? ` · estado ${a.conservacion_nombre.toLowerCase()}` : '' }}{{ a.grupo ? ` · a cargo de ${a.grupo}` : '' }}</span></span>
            <PcEstadoBadge :texto="a.estado_descripcion" :tono="a.estado_tono" />
            <PcBoton v-if="puede(a.acciones, 'EDITAR_AMBIENTE')" variante="secundario" icono="edit" @click="abrirAmbiente(a)">Editar</PcBoton>
            <PcAccionesWorkflow :acciones="a.acciones.filter((x) => x.transaccion !== 'EDITAR_AMBIENTE')" @accion="(x) => estadoAmbiente(a, x)" :eliminar="{ clave: 'AMBIENTES', id: a.id_ambiente, nombre: a.nombre }" @eliminado="recargarDetalle" />
          </li>
        </ul>
        <p v-else class="text-sm text-suave">Sin ambientes registrados.</p>
      </section>

      <section>
        <div class="mb-2 flex items-center justify-between gap-3">
          <h3 class="font-semibold">Documentos</h3>
          <PcBoton v-if="puede(detalle.nuevo_documento, 'SUBIR_DOCUMENTO')" variante="secundario" icono="upload_file" @click="abrirDocumento">Subir documento</PcBoton>
        </div>
        <ul v-if="detalle.documentos.length" class="divide-y divide-borde rounded-2xl border border-borde">
          <li v-for="d in detalle.documentos" :key="d.id" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
            <span class="min-w-0 flex-1"><span class="font-medium">{{ d.tipo }}</span>{{ d.descripcion ? ` · ${d.descripcion}` : '' }}<span class="block text-xs text-suave">{{ dmy(d.fecha) }}</span></span>
            <PcBoton variante="secundario" icono="visibility" @click="verArchivo(`documento/${d.id}`)">Ver</PcBoton>
            <PcBoton v-if="puede(d.acciones, 'ELIMINAR_DOCUMENTO')" variante="secundario" icono="delete" @click="quitarDocumento(d)">Quitar</PcBoton>
          </li>
        </ul>
        <p v-else class="text-sm text-suave">Sin documentos.</p>
      </section>

      <section>
        <div class="mb-2 flex items-center justify-between gap-3">
          <h3 class="font-semibold">Mejoras</h3>
          <RouterLink :to="`/bienes/mejoras?inmueble=${detalle.id_inmueble}`" class="text-sm font-semibold text-acento hover:underline">Ver en Mejoras</RouterLink>
        </div>
        <ul v-if="detalle.mejoras.length" class="divide-y divide-borde rounded-2xl border border-borde">
          <li v-for="m in detalle.mejoras" :key="m.id" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
            <span class="min-w-0 flex-1">{{ m.titulo }}<span class="text-suave">{{ m.ambiente ? ` · ${m.ambiente}` : '' }} · prioridad {{ m.prioridad.toLowerCase() }}</span></span>
            <PcEstadoBadge :texto="m.estado_descripcion" :tono="m.estado_tono" />
          </li>
        </ul>
        <p v-else class="text-sm text-suave">Sin mejoras.</p>
      </section>
    </div>
    <template #pie><PcBoton variante="secundario" @click="dialogoVer = false">Cerrar</PcBoton></template>
  </PcDialog>

  <!-- Formulario de inmueble -->
  <PcDialog v-model="dialogoForm" :titulo="form.id ? 'Editar inmueble' : 'Nuevo inmueble'" ancho="amplio" formulario>
    <form id="form-inmueble" class="space-y-4" @submit.prevent="guardar">
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="form.tipo" etiqueta="Tipo" :opciones="tiposInmueble" :buscable="false" requerido />
        <PcInput v-model="form.nombre" etiqueta="Nombre" requerido />
      </div>
      <p v-if="esTemplo" class="rounded-xl bg-hover p-3 text-sm text-suave">Un templo o capilla también aparece en Templos y capillas y se usa en misas y sacramentos.</p>
      <label v-if="esTemplo" class="flex min-h-11 items-center gap-3 text-sm font-medium"><input v-model="form.principal" type="checkbox" class="size-5 accent-acento" />Templo principal de la parroquia</label>
      <PcInput v-model="form.direccion" etiqueta="Dirección" />
      <PcInput v-model="form.mapa_url" etiqueta="Enlace del mapa" patron="^https://\S{5,490}$" mensaje-patron="Un enlace que empiece con https://" ayuda="Opcional" />
      <h3 class="pt-2 text-sm font-semibold">Estado legal</h3>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="form.titular" etiqueta="Titular del derecho" :opciones="clas('TITULAR_INMUEBLE')" :buscable="false" />
        <PcSelect v-model="form.situacion_legal" etiqueta="Situación" :opciones="clas('SITUACION_LEGAL')" :buscable="false" />
        <PcInput v-model="form.folio_real" etiqueta="Folio real o matrícula" />
        <PcInput v-model="form.codigo_catastral" etiqueta="Código catastral" />
        <PcInput v-model="form.superficie_terreno" etiqueta="Superficie del terreno (m²)" modo-entrada="decimal" patron="^[0-9]{1,8}([.][0-9]{1,2})?$" mensaje-patron="Un número" />
        <PcInput v-model="form.superficie_construida" etiqueta="Superficie construida (m²)" modo-entrada="decimal" patron="^[0-9]{1,8}([.][0-9]{1,2})?$" mensaje-patron="Un número" />
      </div>
      <PcSelect v-model="form.conservacion" etiqueta="Estado de conservación" :opciones="clas('ESTADO_CONSERVACION')" :buscable="false" />
      <PcTextarea v-model="form.observaciones" etiqueta="Observaciones" :largo="1000" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarForm" />
      <PcBoton variante="secundario" @click="dialogoForm = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-inmueble" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <!-- Ambiente -->
  <PcDialog v-model="dialogoAmbiente" :titulo="formAmbiente.id ? 'Editar ambiente' : 'Nuevo ambiente'">
    <form id="form-ambiente" class="space-y-4" @submit.prevent="guardarAmbiente">
      <PcInput v-model="formAmbiente.nombre" etiqueta="Nombre" ayuda="Por ejemplo: Oficina del párroco, Salón Juan Méndez" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="formAmbiente.tipo" etiqueta="Tipo" :opciones="clas('TIPO_AMBIENTE')" :buscable="false" requerido />
        <PcInput v-model="formAmbiente.capacidad" etiqueta="Capacidad (personas)" modo-entrada="numeric" patron="^[0-9]{1,5}$" mensaje-patron="Un número" />
      </div>
      <PcSelect v-model="formAmbiente.conservacion" etiqueta="Estado de conservación" :opciones="clas('ESTADO_CONSERVACION')" :buscable="false" />
      <PcSelect v-if="parametros.grupos?.length" v-model="formAmbiente.id_grupo" etiqueta="Grupo a cargo" :opciones="parametros.grupos" ayuda="Opcional" />
      <PcTextarea v-model="formAmbiente.observaciones" etiqueta="Observaciones" :largo="500" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formAmbiente, { nombre: '', tipo: null, capacidad: '', conservacion: null, observaciones: '', id_grupo: null })" />
      <PcBoton variante="secundario" @click="dialogoAmbiente = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-ambiente" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <!-- Documento -->
  <PcDialog v-model="dialogoDocumento" titulo="Subir documento">
    <form id="form-documento" class="space-y-4" @submit.prevent="subirDocumento">
      <PcSelect v-model="formDocumento.tipo" etiqueta="Tipo de documento" :opciones="clas('TIPO_DOCUMENTO_INMUEBLE')" :buscable="false" requerido />
      <PcInput v-model="formDocumento.descripcion" etiqueta="Descripción" ayuda="Opcional" />
      <label class="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-borde px-3 text-sm hover:bg-hover">
        <PcIcono nombre="upload_file" :tamano="20" class="text-acento" />
        <span class="min-w-0 flex-1 truncate">{{ archivoDocumento ? archivoDocumento.name : 'PDF, JPG o PNG de hasta 5 MB' }}</span>
        <input type="file" accept=".pdf,.jpg,.jpeg,.png" class="sr-only" @change="(e) => (archivoDocumento = e.target.files?.[0] ?? null)" />
      </label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formDocumento, { tipo: null, descripcion: '' }); archivoDocumento = null" />
      <PcBoton variante="secundario" @click="dialogoDocumento = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-documento" :cargando="guardando">Subir</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { abrirArchivo, api, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'nombre', titulo: 'Inmueble' },
  { campo: 'legal', titulo: 'Situación legal' },
  { campo: 'contenido', titulo: 'Contenido' },
  { campo: 'estado', titulo: 'Estado' },
];
const VACIO = { id: null, tipo: null, nombre: '', direccion: '', mapa_url: '', principal: false, titular: null, situacion_legal: null, folio_real: '', codigo_catastral: '',
  superficie_terreno: '', superficie_construida: '', conservacion: null, observaciones: '' };

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const parametros = ref({ clasificadores: {} });
const inmuebles = ref([]);
const detalle = ref(null);
const dialogoVer = ref(false);
const dialogoForm = ref(false);
const dialogoAmbiente = ref(false);
const dialogoDocumento = ref(false);
const form = reactive({ ...VACIO });
const formAmbiente = reactive({ id: null, nombre: '', tipo: null, capacidad: '', conservacion: null, observaciones: '', id_grupo: null });
const formDocumento = reactive({ tipo: null, descripcion: '' });
const archivoDocumento = ref(null);

const dmy = (v) => String(v).slice(0, 10).split('-').reverse().join('/');
const clas = (g) => parametros.value.clasificadores?.[g] ?? [];
const puede = (acciones, t) => (acciones ?? []).some((a) => a.transaccion === t);
const tiposInmueble = computed(() => clas('TIPO_INMUEBLE').filter((t) => !form.id || Boolean(t.templo) === Boolean(detalleTemplo.value)));
const detalleTemplo = computed(() => (form.id ? detalle.value?.id_templo : null));
const esTemplo = computed(() => Boolean(clas('TIPO_INMUEBLE').find((t) => t.id === form.tipo)?.templo));
const datosLegales = computed(() => {
  const d = detalle.value;
  const m2 = (v) => (v ? `${Number(v).toLocaleString('es-BO')} m²` : '');
  return [['Dirección', d.direccion], ['Titular del derecho', d.titular_nombre], ['Situación', d.situacion_nombre], ['Folio real', d.folio_real], ['Código catastral', d.codigo_catastral],
    ['Superficie del terreno', m2(d.superficie_terreno)], ['Superficie construida', m2(d.superficie_construida)], ['Conservación', d.conservacion_nombre]];
});

const cargar = () => ejecutar(async () => {
  [parametros.value, inmuebles.value] = await Promise.all([api.get('/bienes/parametros'), api.get('/bienes/inmuebles').then((r) => r.datos)]);
});
const recargarDetalle = () => ejecutar(async () => {
  detalle.value = await api.get(`/bienes/inmuebles/${detalle.value.id_inmueble}`);
  inmuebles.value = (await api.get('/bienes/inmuebles')).datos;
});
const ver = (id) => ejecutar(async () => {
  detalle.value = null;
  dialogoVer.value = true;
  detalle.value = await api.get(`/bienes/inmuebles/${id}`);
});
const verArchivo = (ruta) => ejecutar(() => abrirArchivo(`/bienes/archivos/${ruta}`));

const limpiarForm = () => Object.assign(form, { ...VACIO, id: form.id, tipo: form.id ? form.tipo : null });
const abrirForm = (d) => {
  Object.assign(form, VACIO, d ? {
    id: d.id_inmueble, tipo: d.tipo, nombre: d.nombre, direccion: d.direccion ?? '', mapa_url: d.mapa_url ?? '', principal: Boolean(d.principal), titular: d.titular, situacion_legal: d.situacion_legal,
    folio_real: d.folio_real ?? '', codigo_catastral: d.codigo_catastral ?? '', superficie_terreno: d.superficie_terreno ?? '', superficie_construida: d.superficie_construida ?? '',
    conservacion: d.conservacion, observaciones: d.observaciones ?? '',
  } : {});
  dialogoForm.value = true;
};
const guardar = () => ejecutarGuardado(async () => {
  const { mensaje, id } = await api.post('/bienes/inmuebles', { ...form, transaccion: form.id ? 'EDITAR_INMUEBLE' : 'CREAR_INMUEBLE' });
  toasts.exito(mensaje);
  dialogoForm.value = false;
  await cargar();
  if (dialogoVer.value || !form.id) await ver(id);
});
const estadoInmueble = (a) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/bienes/inmuebles', { id: detalle.value.id_inmueble, transaccion: a.transaccion });
  toasts.exito(mensaje);
  await recargarDetalle();
});

const abrirAmbiente = (a) => {
  Object.assign(formAmbiente, a ? { id: a.id_ambiente, nombre: a.nombre, tipo: a.tipo, capacidad: a.capacidad ?? '', conservacion: a.conservacion, observaciones: a.observaciones ?? '', id_grupo: a.id_grupo ?? null }
    : { id: null, nombre: '', tipo: null, capacidad: '', conservacion: null, observaciones: '', id_grupo: null });
  dialogoAmbiente.value = true;
};
const guardarAmbiente = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/bienes/ambientes', { ...formAmbiente, id_inmueble: detalle.value.id_inmueble, transaccion: formAmbiente.id ? 'EDITAR_AMBIENTE' : 'CREAR_AMBIENTE' });
  toasts.exito(mensaje);
  dialogoAmbiente.value = false;
  await recargarDetalle();
});
const estadoAmbiente = (a, x) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/bienes/ambientes', { id: a.id_ambiente, transaccion: x.transaccion });
  toasts.exito(mensaje);
  await recargarDetalle();
});

const abrirDocumento = () => { Object.assign(formDocumento, { tipo: null, descripcion: '' }); archivoDocumento.value = null; dialogoDocumento.value = true; };
const subirDocumento = () => ejecutarGuardado(async () => {
  if (!archivoDocumento.value) { toasts.error('Elija el archivo'); return; }
  if (archivoDocumento.value.size > 5 * 1024 * 1024) { toasts.error('El archivo no puede pasar de 5 MB'); return; }
  const p = new URLSearchParams({ id_inmueble: String(detalle.value.id_inmueble), tipo: String(formDocumento.tipo), descripcion: formDocumento.descripcion });
  const { mensaje } = await subirArchivo(`/bienes/documentos?${p}`, archivoDocumento.value, { tipo: 'application/octet-stream' });
  toasts.exito(mensaje);
  dialogoDocumento.value = false;
  await recargarDetalle();
});
const quitarDocumento = (d) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/bienes/documentos/accion', { id: d.id, transaccion: 'ELIMINAR_DOCUMENTO' });
  toasts.exito(mensaje);
  await recargarDetalle();
});

onMounted(cargar);
</script>
