<template>
  <PcPageHeader titulo="Mejoras y mantenimiento" :descripcion="parametros.con_cotizacion ? 'Lo que hay que arreglar, mantener o construir, con sus cotizaciones y pagos' : 'Lista de lo que hay que arreglar, mantener o construir'">
    <PcBoton v-if="puede(parametros.nueva_mejora, 'CREAR_MEJORA')" icono="add" @click="abrirForm(null)">Nueva mejora</PcBoton>
  </PcPageHeader>

  <div class="mb-4 flex flex-wrap items-end gap-3">
    <div class="flex rounded-xl border border-borde p-1" role="tablist">
      <button v-for="v in vistas" :key="v.id" type="button" role="tab" :aria-selected="vista === v.id" class="min-h-9 rounded-lg px-3 text-sm font-medium"
              :class="vista === v.id ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" @click="vista = v.id">{{ v.nombre }}</button>
    </div>
    <p v-if="filtroBien" class="flex items-center gap-2 text-sm text-suave">Sólo de un bien
      <button type="button" class="text-acento hover:underline" @click="filtroBien = null">Ver todas</button></p>
  </div>

  <PcTable :columnas="columnas" :filas="filtradas" clave="id" :cargando="cargando" icono-vacio="construction" texto-vacio="No hay mejoras en esta vista">
    <template #titulo="{ fila }"><span class="font-medium">{{ fila.titulo }}</span><span class="block text-suave">{{ fila.tipo }} · {{ fila.bien }}</span></template>
    <template #prioridad="{ fila }"><PcEstadoBadge :texto="fila.prioridad.charAt(0) + fila.prioridad.slice(1).toLowerCase()" :tono="{ ALTA: 'peligro', MEDIA: 'alerta', BAJA: 'neutro' }[fila.prioridad]" />
      <span v-if="fila.fecha_limite" class="mt-1 block text-xs text-suave">Hasta el {{ dmy(fila.fecha_limite) }}</span></template>
    <template #costo="{ fila }">{{ fila.costo_estimado != null ? `Bs ${bs(fila.costo_estimado)}` : '—' }}
      <span v-if="Number(fila.pagado) > 0" class="block text-suave">Pagado Bs {{ bs(fila.pagado) }}</span></template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><div class="flex justify-end"><PcBoton variante="secundario" icono="visibility" @click="ver(fila.id)">Ver</PcBoton></div></template>
  </PcTable>

  <PcDialog v-model="dialogoVer" :titulo="detalle?.titulo ?? 'Mejora'" :descripcion="detalle ? `${detalle.tipo_nombre} · ${detalle.activo ?? [detalle.inmueble, detalle.ambiente].filter(Boolean).join(' · ')}` : null" ancho="amplio">
    <PcSkeleton v-if="!detalle" class="h-48" />
    <div v-else class="space-y-5">
      <div class="flex flex-wrap items-center gap-2">
        <PcEstadoBadge :texto="detalle.estado_descripcion" :tono="detalle.estado_tono" />
        <span class="text-sm text-suave">Prioridad {{ detalle.prioridad.toLowerCase() }}{{ detalle.fecha_limite ? ` · hasta el ${dmy(detalle.fecha_limite)}` : '' }}</span>
        <span class="flex-1" />
        <PcBoton v-if="puede(detalle.acciones, 'EDITAR_MEJORA')" variante="secundario" icono="edit" @click="abrirForm(detalle)">Editar</PcBoton>
        <PcAccionesWorkflow :acciones="detalle.acciones.filter((a) => a.transaccion !== 'EDITAR_MEJORA')" @accion="accion" :eliminar="{ clave: 'MEJORAS', id: detalle.id_mejora, nombre: detalle.titulo }" @eliminado="detalle = null; cargar()" />
      </div>
      <p v-if="detalle.descripcion" class="text-sm">{{ detalle.descripcion }}</p>
      <p v-if="detalle.motivo" class="text-sm text-suave">Motivo: {{ detalle.motivo }}</p>
      <p class="text-sm">Costo {{ detalle.cotizaciones.some((c) => c.estado === 'APROBADA') ? 'aprobado' : 'estimado' }}: <b>{{ detalle.costo_estimado != null ? `Bs ${bs(detalle.costo_estimado)}` : 'sin estimar' }}</b>
        <template v-if="detalle.con_cotizacion"> · pagado: <b>Bs {{ bs(detalle.pagado) }}</b></template></p>

      <section v-if="detalle.con_cotizacion">
        <div class="mb-2 flex items-center justify-between gap-3">
          <h3 class="font-semibold">Cotizaciones</h3>
          <PcBoton v-if="puede(detalle.nueva_cotizacion, 'REGISTRAR_COTIZACION')" variante="secundario" icono="request_quote" @click="abrirCotizacion">Agregar cotización</PcBoton>
        </div>
        <ul v-if="detalle.cotizaciones.length" class="divide-y divide-borde rounded-2xl border border-borde">
          <li v-for="c in detalle.cotizaciones" :key="c.id" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
            <span class="min-w-0 flex-1"><span class="font-medium">{{ c.proveedor }}</span> · Bs {{ bs(c.monto) }}<span v-if="c.detalle" class="block text-xs text-suave">{{ c.detalle }}</span></span>
            <PcEstadoBadge :texto="c.estado_descripcion" :tono="c.estado_tono" />
            <PcBoton v-if="c.tiene_archivo" variante="secundario" icono="attach_file" @click="verArchivo(c.id)">Ver</PcBoton>
            <PcAccionesWorkflow :acciones="c.acciones" @accion="(a) => accionCotizacion(c, a)" :eliminar="{ clave: 'COTIZACIONES', id: c.id, nombre: c.proveedor }" @eliminado="recargarDetalle" />
          </li>
        </ul>
        <p v-else class="text-sm text-suave">Agregue las cotizaciones y el párroco aprueba una.</p>
      </section>

      <section v-if="detalle.con_cotizacion && (detalle.pagos.length || detalle.puede_pagar)">
        <div class="mb-2 flex items-center justify-between gap-3">
          <h3 class="font-semibold">Pagos</h3>
          <PcBoton v-if="detalle.puede_pagar" variante="secundario" icono="payments" @click="dialogoPago = true">Registrar pago</PcBoton>
        </div>
        <ul v-if="detalle.pagos.length" class="divide-y divide-borde rounded-2xl border border-borde">
          <li v-for="p in detalle.pagos" :key="p.id" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
            <span class="min-w-0 flex-1">{{ dmy(p.fecha) }} · {{ p.cuenta }} · {{ p.medio }}{{ p.referencia ? ` ${p.referencia}` : '' }}
              <span v-if="p.motivo" class="block text-xs text-suave">{{ p.motivo }}</span></span>
            <span class="font-medium">Bs {{ bs(p.monto) }}</span>
            <PcEstadoBadge :texto="p.estado_descripcion" :tono="p.estado_tono" />
            <PcAccionesWorkflow :acciones="p.acciones" @accion="(a) => pedirMotivo('pago', p, a)" :eliminar="{ clave: 'PAGOS_MEJORA', id: p.id, nombre: 'el pago' }" @eliminado="recargarDetalle" />
          </li>
        </ul>
      </section>
    </div>
    <template #pie><PcBoton variante="secundario" @click="dialogoVer = false">Cerrar</PcBoton></template>
  </PcDialog>

  <PcDialog v-model="dialogoForm" :titulo="form.id ? 'Editar mejora' : 'Nueva mejora'" ancho="amplio" formulario>
    <form id="form-mejora" class="space-y-4" @submit.prevent="guardar">
      <template v-if="!form.id">
        <div class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Qué hay que mejorar">
          <button v-for="o in [['INMUEBLE', 'Un inmueble o ambiente'], ['ACTIVO', 'Un activo']]" :key="o[0]" type="button" role="radio" :aria-checked="form.sobre === o[0]"
                  class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium" :class="form.sobre === o[0] ? 'bg-acento/15 text-acento' : 'text-suave'" @click="form.sobre = o[0]">{{ o[1] }}</button>
        </div>
        <div v-if="form.sobre === 'INMUEBLE'" class="grid gap-4 sm:grid-cols-2">
          <PcSelect v-model="form.id_inmueble" etiqueta="Inmueble" :opciones="parametros.inmuebles ?? []" requerido @update:model-value="form.id_ambiente = null" />
          <PcSelect v-model="form.id_ambiente" etiqueta="Ambiente" :opciones="ambientes" :buscable="false" :deshabilitar="!ambientes.length" ayuda="Opcional" />
        </div>
        <PcSelect v-else v-model="form.id_activo" etiqueta="Activo" :opciones="parametros.activos ?? []" requerido />
      </template>
      <PcInput v-model="form.titulo" etiqueta="Qué hay que hacer" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="form.tipo" etiqueta="Tipo" :opciones="clas('TIPO_MEJORA')" :buscable="false" requerido />
        <PcSelect v-model="form.prioridad" etiqueta="Prioridad" :opciones="prioridades" :buscable="false" requerido />
        <PcInput v-model="form.costo_estimado" etiqueta="Costo estimado (Bs)" modo-entrada="decimal" patron="^[0-9]{1,10}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" ayuda="Opcional" />
        <PcFecha v-model="form.fecha_limite" etiqueta="Fecha límite" :minimo="hoy" :maximo="String(parametros.mejora_maxima ?? '').slice(0, 10)" ayuda="Opcional, hasta 3 años" />
      </div>
      <PcTextarea v-model="form.descripcion" etiqueta="Descripción" :largo="1000" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { ...VACIO, id: form.id, sobre: form.sobre })" />
      <PcBoton variante="secundario" @click="dialogoForm = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-mejora" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoCotizacion" titulo="Agregar cotización">
    <form id="form-cotizacion" class="space-y-4" @submit.prevent="guardarCotizacion">
      <PcInput v-model="formCotizacion.proveedor" etiqueta="Proveedor" requerido />
      <PcInput v-model="formCotizacion.monto" etiqueta="Monto (Bs)" modo-entrada="decimal" patron="^[0-9]{1,10}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      <PcTextarea v-model="formCotizacion.detalle" etiqueta="Detalle" :largo="1000" />
      <label class="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-borde px-3 text-sm hover:bg-hover">
        <PcIcono nombre="upload_file" :tamano="20" class="text-acento" />
        <span class="min-w-0 flex-1 truncate">{{ archivoCotizacion ? archivoCotizacion.name : 'Cotización escaneada (opcional): PDF, JPG o PNG de hasta 5 MB' }}</span>
        <input type="file" accept=".pdf,.jpg,.jpeg,.png" class="sr-only" @change="(e) => (archivoCotizacion = e.target.files?.[0] ?? null)" />
      </label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formCotizacion, { proveedor: '', monto: '', detalle: '' }); archivoCotizacion = null" />
      <PcBoton variante="secundario" @click="dialogoCotizacion = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-cotizacion" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoMotivo" :titulo="motivoPara?.a.descripcion ?? ''">
    <form id="form-motivo-mejora" @submit.prevent="enviarMotivo"><PcTextarea v-model="motivo" etiqueta="Motivo" requerido /></form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoMotivo = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-motivo-mejora" :cargando="guardando">Confirmar</PcBoton>
    </template>
  </PcDialog>

  <PcPagoGasto v-if="detalle" v-model="dialogoPago" :parametros="parametros" ruta="/bienes/pagos" :datos="{ transaccion: 'REGISTRAR_PAGO_MEJORA', id_mejora: detalle.id_mejora }"
               :titulo="`Pagar: ${detalle.titulo}`" :descripcion="`Pendiente: Bs ${bs(Math.max(Number(detalle.costo_estimado ?? 0) - Number(detalle.pagado), 0))}`"
               :monto="Math.max(Number(detalle.costo_estimado ?? 0) - Number(detalle.pagado), 0)" nota="Se registra como gasto de mantenimiento y mejoras de bienes en la contabilidad." @registrado="recargarDetalle" />
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { abrirArchivo, api, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'titulo', titulo: 'Mejora' },
  { campo: 'prioridad', titulo: 'Prioridad' },
  { campo: 'costo', titulo: 'Costo' },
  { campo: 'estado', titulo: 'Estado' },
];
const vistas = [{ id: 'PENDIENTES', nombre: 'Pendientes' }, { id: 'TODAS', nombre: 'Todas' }];
const prioridades = [{ id: 'ALTA', nombre: 'Alta' }, { id: 'MEDIA', nombre: 'Media' }, { id: 'BAJA', nombre: 'Baja' }];
const VACIO = { id: null, sobre: 'INMUEBLE', id_inmueble: null, id_ambiente: null, id_activo: null, titulo: '', tipo: null, prioridad: 'MEDIA', costo_estimado: '', fecha_limite: '', descripcion: '' };

const route = useRoute();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const parametros = ref({ clasificadores: {} });
const mejoras = ref([]);
const detalle = ref(null);
const vista = ref('PENDIENTES');
const filtroBien = ref(route.query.inmueble ? { inmueble: Number(route.query.inmueble) } : route.query.activo ? { activo: Number(route.query.activo) } : null);
const dialogoVer = ref(false);
const dialogoForm = ref(false);
const dialogoCotizacion = ref(false);
const dialogoMotivo = ref(false);
const dialogoPago = ref(false);
const motivoPara = ref(null);
const motivo = ref('');
const form = reactive({ ...VACIO });
const formCotizacion = reactive({ proveedor: '', monto: '', detalle: '' });
const archivoCotizacion = ref(null);

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const clas = (g) => parametros.value.clasificadores?.[g] ?? [];
const puede = (acciones, t) => (acciones ?? []).some((a) => a.transaccion === t);
const hoy = computed(() => String(parametros.value.hoy ?? '').slice(0, 10));
const ambientes = computed(() => (parametros.value.inmuebles ?? []).find((i) => i.id === form.id_inmueble)?.ambientes ?? []);
const filtradas = computed(() => mejoras.value.filter((m) => (vista.value === 'TODAS' || !['CONCLUIDA', 'DESCARTADA'].includes(m.estado))
  && (!filtroBien.value || (filtroBien.value.inmueble ? m.id_inmueble === filtroBien.value.inmueble : m.id_activo === filtroBien.value.activo))));

const cargar = () => ejecutar(async () => {
  [parametros.value, mejoras.value] = await Promise.all([api.get('/bienes/parametros'), api.get('/bienes/mejoras').then((r) => r.datos)]);
});
const recargarDetalle = () => ejecutar(async () => {
  detalle.value = await api.get(`/bienes/mejoras/${detalle.value.id_mejora}`);
  mejoras.value = (await api.get('/bienes/mejoras')).datos;
});
const ver = (id) => ejecutar(async () => { detalle.value = null; dialogoVer.value = true; detalle.value = await api.get(`/bienes/mejoras/${id}`); });
const verArchivo = (id) => ejecutar(() => abrirArchivo(`/bienes/archivos/cotizacion/${id}`));

const abrirForm = (d) => {
  Object.assign(form, VACIO, d ? {
    id: d.id_mejora, titulo: d.titulo, tipo: d.tipo, prioridad: d.prioridad, costo_estimado: d.costo_estimado ?? '', fecha_limite: d.fecha_limite ? String(d.fecha_limite).slice(0, 10) : '',
    descripcion: d.descripcion ?? '',
  } : filtroBien.value?.activo ? { sobre: 'ACTIVO', id_activo: filtroBien.value.activo } : { id_inmueble: filtroBien.value?.inmueble ?? null });
  dialogoForm.value = true;
};
const guardar = () => ejecutarGuardado(async () => {
  const datos = { ...form, transaccion: form.id ? 'EDITAR_MEJORA' : 'CREAR_MEJORA' };
  if (form.sobre === 'ACTIVO') Object.assign(datos, { id_inmueble: null, id_ambiente: null }); else datos.id_activo = null;
  const { mensaje, id } = await api.post('/bienes/mejoras', datos);
  toasts.exito(mensaje);
  dialogoForm.value = false;
  await cargar();
  await ver(id);
});

const accion = (a) => {
  if (a.transaccion === 'DESCARTAR_MEJORA') { pedirMotivo('mejora', detalle.value, a); return; }
  ejecutarGuardado(async () => {
    const { mensaje } = await api.post('/bienes/mejoras', { id: detalle.value.id_mejora, transaccion: a.transaccion });
    toasts.exito(mensaje);
    await recargarDetalle();
  });
};
const accionCotizacion = (c, a) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/bienes/cotizaciones/accion', { id: c.id, transaccion: a.transaccion });
  toasts.exito(mensaje);
  await recargarDetalle();
});
const abrirCotizacion = () => { Object.assign(formCotizacion, { proveedor: '', monto: '', detalle: '' }); archivoCotizacion.value = null; dialogoCotizacion.value = true; };
const guardarCotizacion = () => ejecutarGuardado(async () => {
  if (archivoCotizacion.value?.size > 5 * 1024 * 1024) { toasts.error('El archivo no puede pasar de 5 MB'); return; }
  const p = new URLSearchParams({ id_mejora: String(detalle.value.id_mejora), ...formCotizacion });
  const { mensaje } = await subirArchivo(`/bienes/cotizaciones?${p}`, archivoCotizacion.value ?? new Blob([]), { tipo: 'application/octet-stream' });
  toasts.exito(mensaje);
  dialogoCotizacion.value = false;
  await recargarDetalle();
});

const pedirMotivo = (que, fila, a) => { motivoPara.value = { que, fila, a }; motivo.value = ''; dialogoMotivo.value = true; };
const enviarMotivo = () => ejecutarGuardado(async () => {
  const { que, fila, a } = motivoPara.value;
  const { mensaje } = que === 'pago'
    ? await api.post('/bienes/pagos', { id: fila.id, transaccion: a.transaccion, motivo: motivo.value })
    : await api.post('/bienes/mejoras', { id: fila.id_mejora, transaccion: a.transaccion, motivo: motivo.value });
  toasts.exito(mensaje);
  dialogoMotivo.value = false;
  await recargarDetalle();
});

onMounted(cargar);
</script>
