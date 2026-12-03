<template>
  <PcPageHeader titulo="Personal" descripcion="Quienes trabajan en la parroquia a contrato, eventuales o voluntarios">
    <PcBoton v-if="puede(parametros.nuevo, 'CREAR_PERSONAL')" icono="person_add" @click="abrirForm(null)">Nueva persona</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="personal" clave="id" :cargando="cargando" icono-vacio="badge" texto-vacio="Todavía no hay personal registrado">
    <template #nombre="{ fila }"><span class="font-medium">{{ fila.nombre }}</span><span class="block text-suave">{{ [fila.cargo, fila.area].filter(Boolean).join(' · ') }}</span></template>
    <template #vinculo="{ fila }">{{ fila.vinculo }}<span v-if="fila.sueldo_mensual" class="block text-suave">Bs {{ bs(fila.sueldo_mensual) }} al mes</span></template>
    <template #fechas="{ fila }">Desde {{ dmy(fila.fecha_ingreso) }}<span v-if="fila.fecha_retiro" class="block text-suave">Hasta {{ dmy(fila.fecha_retiro) }}</span></template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><div class="flex justify-end"><PcBoton variante="secundario" icono="visibility" @click="ver(fila.id)">Ver</PcBoton></div></template>
  </PcTable>

  <PcDialog v-model="dialogoVer" :titulo="detalle?.nombre ?? 'Persona'" :descripcion="detalle ? `${detalle.vinculo} · ${detalle.area_nombre}${detalle.cargo ? ` · ${detalle.cargo}` : ''}` : null" ancho="completo">
    <PcSkeleton v-if="!detalle" class="h-64" />
    <div v-else class="space-y-6">
      <div class="flex flex-wrap items-center gap-2">
        <PcEstadoBadge :texto="detalle.estado_descripcion" :tono="detalle.estado_tono" />
        <span class="flex-1" />
        <PcBoton v-if="puede(detalle.acciones, 'EDITAR_PERSONAL')" variante="secundario" icono="edit" @click="abrirForm(detalle)">Editar</PcBoton>
        <PcBoton v-if="puede(detalle.acciones, 'RETIRAR_PERSONAL')" variante="secundario" icono="logout" @click="abrirRetiro">Registrar retiro</PcBoton>
        <PcBoton v-if="puede(detalle.acciones, 'REINCORPORAR_PERSONAL')" variante="secundario" icono="login" @click="accion('REINCORPORAR_PERSONAL')">Reincorporar</PcBoton>
        <PcBoton v-if="detalle.puede_pagar" icono="payments" @click="abrirPago(null)">Registrar pago</PcBoton>
      </div>
      <dl class="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <div v-for="d in datos" :key="d[0]"><dt class="text-suave">{{ d[0] }}</dt><dd class="font-medium">{{ d[1] || '—' }}</dd></div>
      </dl>

      <section v-if="detalle.beneficios">
        <h3 class="mb-2 font-semibold">Beneficios sociales</h3>
        <p class="mb-2 text-sm text-suave">Sueldo promedio Bs {{ bs(detalle.beneficios.promedio) }} · {{ detalle.beneficios.dias_trabajados }} {{ detalle.beneficios.dias_trabajados === 1 ? 'día trabajado' : 'días trabajados' }} al {{ dmy(detalle.beneficios.hasta) }}</p>
        <ul class="divide-y divide-borde rounded-2xl border border-borde">
          <li v-for="b in detalle.beneficios.items" :key="b.codigo" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
            <span class="min-w-0 flex-1"><span class="font-medium">{{ b.concepto }}</span><span class="block text-xs text-suave">{{ b.base }}</span></span>
            <span class="text-right">Bs {{ bs(b.calculado) }}<span class="block text-xs text-suave">Pagado Bs {{ bs(b.pagado) }}</span></span>
            <PcBoton v-if="detalle.puede_pagar && Number(b.pendiente) > 0 && (b.codigo !== 'INDEMNIZACION' && b.codigo !== 'DESAHUCIO' || detalle.beneficios.retirado)" variante="secundario" icono="payments" @click="abrirPago(b)">Pagar Bs {{ bs(b.pendiente) }}</PcBoton>
          </li>
        </ul>
        <p class="mt-1 text-xs text-suave">Indemnización y desahucio se pagan al retiro. Los montos son una guía según la normativa; revíselos antes de pagar.</p>
      </section>

      <section v-if="detalle.con_sueldo">
        <div class="mb-2 flex items-center justify-between gap-3">
          <h3 class="font-semibold">Vacaciones</h3>
          <PcBoton v-if="detalle.estado === 'ACTIVO' && puede(detalle.nueva_vacacion, 'REGISTRAR_VACACION')" variante="secundario" icono="beach_access" @click="abrirVacacion">Registrar vacaciones</PcBoton>
        </div>
        <p class="mb-2 text-sm">{{ detalle.vacaciones.anios }} años cumplidos · ganó {{ detalle.vacaciones.ganados }} días hábiles · tomó {{ detalle.vacaciones.tomados }} · <b>le quedan {{ detalle.vacaciones.saldo }}</b></p>
        <ul v-if="detalle.vacaciones_tomadas.length" class="divide-y divide-borde rounded-2xl border border-borde">
          <li v-for="v in detalle.vacaciones_tomadas" :key="v.id" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
            <span class="min-w-0 flex-1">Del {{ dmy(v.desde) }} al {{ dmy(v.hasta) }} · {{ v.dias }} días<span v-if="v.observacion || v.motivo" class="block text-xs text-suave">{{ v.motivo ?? v.observacion }}</span></span>
            <PcEstadoBadge :texto="v.estado_descripcion" :tono="v.estado_tono" />
            <PcAccionesWorkflow :acciones="v.acciones" @accion="(a) => pedirMotivo('vacacion', v, a)" :eliminar="{ clave: 'VACACIONES', id: v.id, nombre: 'las vacaciones' }" @eliminado="recargarDetalle" />
          </li>
        </ul>
      </section>

      <section v-if="detalle.pagos.length || detalle.planillas.length">
        <h3 class="mb-2 font-semibold">Pagos</h3>
        <ul class="divide-y divide-borde rounded-2xl border border-borde">
          <li v-for="pl in detalle.planillas" :key="`pl${pl.periodo}`" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
            <span class="min-w-0 flex-1">Planilla de {{ mesLargo(pl.periodo) }}</span><span class="font-medium">Bs {{ bs(pl.liquido) }}</span>
            <PcEstadoBadge :texto="pl.estado === 'PAGADA' ? 'Pagada' : 'Por pagar'" :tono="pl.estado === 'PAGADA' ? 'exito' : 'alerta'" />
          </li>
          <li v-for="pg in detalle.pagos" :key="pg.id" class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
            <span class="min-w-0 flex-1">{{ pg.concepto }} · {{ dmy(pg.fecha) }} · {{ pg.cuenta }}<span v-if="pg.detalle || pg.motivo" class="block text-xs text-suave">{{ pg.motivo ?? pg.detalle }}</span></span>
            <span class="font-medium">Bs {{ bs(pg.monto) }}</span>
            <PcEstadoBadge :texto="pg.estado_descripcion" :tono="pg.estado_tono" />
            <PcAccionesWorkflow :acciones="pg.acciones" @accion="(a) => pedirMotivo('pago', pg, a)" :eliminar="{ clave: 'PAGOS_PERSONAL', id: pg.id, nombre: 'el pago' }" @eliminado="recargarDetalle" />
          </li>
        </ul>
      </section>
    </div>
    <template #pie>
      <PcEliminar v-if="detalle" class="sm:mr-auto" clave="PERSONAL" :id="detalle.id_personal" :nombre="detalle.nombre" @eliminado="dialogoVer = false; cargar()" />
      <PcBoton variante="secundario" @click="dialogoVer = false">Cerrar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoForm" :titulo="form.id ? 'Editar datos' : 'Nueva persona del personal'" ancho="amplio" formulario>
    <form id="form-personal" class="space-y-4" @submit.prevent="guardar">
      <!-- Si es usuario del sistema, basta elegir el usuario: la persona sale de su nombre en feligreses (o se agrega ahí). -->
      <PcSelect v-model="form.id_usuario" etiqueta="Usuario del sistema" :opciones="parametros.usuarios ?? []" mostrar-descripcion
        :ayuda="form.id ? 'Opcional: para que marque sus tareas' : 'Si la persona es usuario del sistema, elíjala aquí y no hace falta buscarla en feligreses'" />
      <PcPersonaPicker v-if="!form.id && !form.id_usuario" v-model="form.id_persona" etiqueta="Persona (de los feligreses)" requerido />
      <p v-if="!form.id && form.id_usuario" class="text-xs text-suave">La ficha de feligrés se toma del nombre del usuario; si no existe, se agrega en Feligreses.</p>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="form.tipo_vinculo" etiqueta="Vínculo" :opciones="clas('TIPO_VINCULO')" :buscable="false" requerido />
        <PcSelect v-model="form.area" etiqueta="Área" :opciones="clas('AREA_PERSONAL')" :buscable="false" requerido />
        <PcInput v-model="form.cargo" etiqueta="Cargo" ayuda="Opcional" />
        <PcFecha v-model="form.fecha_ingreso" etiqueta="Fecha de ingreso" :minimo="String(parametros.ingreso_minimo ?? '').slice(0, 10)" :maximo="hoy" requerido />
        <PcInput v-if="conSueldo" v-model="form.sueldo_mensual" etiqueta="Sueldo mensual (Bs)" modo-entrada="decimal" patron="^[0-9]{1,10}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      </div>
      <p class="text-xs text-suave">Para darle un usuario, primero agréguelo en Usuarios y seguridad &gt; Usuarios.</p>
      <PcTextarea v-model="form.observaciones" etiqueta="Observaciones" :largo="1000" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { ...VACIO, id: form.id })" />
      <PcBoton variante="secundario" @click="dialogoForm = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-personal" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoRetiro" titulo="Registrar retiro">
    <form id="form-retiro" class="space-y-4" @submit.prevent="retirar">
      <PcFecha v-model="formRetiro.fecha_retiro" etiqueta="Fecha de retiro" :minimo="String(detalle?.fecha_ingreso ?? '').slice(0, 10)" :maximo="hoy" requerido />
      <PcSelect v-model="formRetiro.motivo_retiro" etiqueta="Motivo" :opciones="clas('MOTIVO_RETIRO')" :buscable="false" requerido />
      <label v-if="esDespido" class="flex min-h-11 items-center gap-3 text-sm font-medium"><input v-model="formRetiro.con_preaviso" type="checkbox" class="size-5 accent-acento" />Se le avisó con 90 días de anticipación</label>
      <p class="text-sm text-suave">Sus turnos se inhabilitan. Después verá los beneficios que le corresponden.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formRetiro, { fecha_retiro: hoy, motivo_retiro: null, con_preaviso: false })" />
      <PcBoton variante="secundario" @click="dialogoRetiro = false">Cancelar</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-retiro" :cargando="guardando">Registrar retiro</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoVacacion" titulo="Registrar vacaciones">
    <form id="form-vacacion" class="space-y-4" @submit.prevent="registrarVacacion">
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="formVacacion.desde" etiqueta="Desde" :minimo="String(detalle?.fecha_ingreso ?? '').slice(0, 10)" :maximo="maxVacacion" requerido />
        <PcFecha v-model="formVacacion.hasta" etiqueta="Hasta" :minimo="formVacacion.desde || String(detalle?.fecha_ingreso ?? '').slice(0, 10)" :maximo="maxVacacion" requerido />
      </div>
      <PcInput v-model="formVacacion.observacion" etiqueta="Observación" ayuda="Opcional" />
      <p class="text-sm text-suave">Se cuentan los días de lunes a viernes. Le quedan {{ detalle?.vacaciones.saldo }} días.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formVacacion, { desde: '', hasta: '', observacion: '' })" />
      <PcBoton variante="secundario" @click="dialogoVacacion = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-vacacion" :cargando="guardando">Registrar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoConcepto" titulo="Registrar pago">
    <form id="form-concepto" class="space-y-4" @submit.prevent="seguirPago">
      <PcSelect v-model="pago.concepto" etiqueta="Concepto" :opciones="conceptos" :buscable="false" requerido />
      <PcInput v-model="pago.detalle" etiqueta="Detalle" ayuda="Opcional" />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoConcepto = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-concepto">Siguiente</PcBoton>
    </template>
  </PcDialog>
  <PcPagoGasto v-if="detalle" v-model="dialogoPago" :parametros="parametros" ruta="/personal/pagos"
               :datos="{ transaccion: 'REGISTRAR_PAGO_PERSONAL', id_personal: detalle.id_personal, concepto: pago.concepto, detalle: pago.detalle }"
               :titulo="`Pagar a ${detalle.nombre}`" :monto="pago.monto" nota="Se registra como gasto del personal en la contabilidad." @registrado="recargarDetalle" />

  <PcDialog v-model="dialogoMotivo" :titulo="motivoPara?.a.descripcion ?? ''">
    <form id="form-motivo-personal" @submit.prevent="enviarMotivo"><PcTextarea v-model="motivo" etiqueta="Motivo" requerido /></form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoMotivo = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-motivo-personal" :cargando="guardando">Confirmar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'nombre', titulo: 'Persona' },
  { campo: 'vinculo', titulo: 'Vínculo' },
  { campo: 'fechas', titulo: 'Fechas' },
  { campo: 'estado', titulo: 'Estado' },
];
const VACIO = { id: null, id_persona: null, tipo_vinculo: null, area: null, cargo: '', fecha_ingreso: '', sueldo_mensual: '', id_usuario: null, observaciones: '' };

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const parametros = ref({ clasificadores: {} });
const personal = ref([]);
const detalle = ref(null);
const dialogoVer = ref(false);
const dialogoForm = ref(false);
const dialogoRetiro = ref(false);
const dialogoVacacion = ref(false);
const dialogoConcepto = ref(false);
const dialogoPago = ref(false);
const dialogoMotivo = ref(false);
const motivoPara = ref(null);
const motivo = ref('');
const form = reactive({ ...VACIO });
const formRetiro = reactive({ fecha_retiro: '', motivo_retiro: null, con_preaviso: false });
const formVacacion = reactive({ desde: '', hasta: '', observacion: '' });
const pago = reactive({ concepto: null, detalle: '', monto: '' });

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const mesLargo = (v) => { const t = new Date(`${String(v).slice(0, 7)}-15T12:00:00`).toLocaleDateString('es-BO', { month: 'long', year: 'numeric' }); return t; };
const clas = (g) => parametros.value.clasificadores?.[g] ?? [];
const puede = (acciones, t) => (acciones ?? []).some((a) => a.transaccion === t);
const hoy = computed(() => String(parametros.value.hoy ?? '').slice(0, 10));
const maxVacacion = computed(() => String(parametros.value.vacacion_maxima ?? '').slice(0, 10));
const conSueldo = computed(() => Boolean(clas('TIPO_VINCULO').find((t) => t.id === form.tipo_vinculo)?.atributos?.con_sueldo));
// Al elegir el usuario en un alta, la persona sale de él: no se manda la elegida antes.
watch(() => form.id_usuario, (v) => { if (v && !form.id) form.id_persona = null; });
const esDespido = computed(() => Boolean(clas('MOTIVO_RETIRO').find((t) => t.id === formRetiro.motivo_retiro)?.atributos?.desahucio));
const conceptos = computed(() => clas('CONCEPTO_PAGO_PERSONAL').filter((c) => detalle.value?.con_sueldo || !c.atributos?.beneficio));
const datos = computed(() => {
  const d = detalle.value;
  return [['Ingreso', dmy(d.fecha_ingreso)], ['Sueldo mensual', d.sueldo_mensual ? `Bs ${bs(d.sueldo_mensual)}` : ''], ['Usuario', d.usuario],
    ...(d.fecha_retiro ? [['Retiro', `${dmy(d.fecha_retiro)} · ${d.motivo_nombre}${d.con_preaviso ? ' con preaviso' : ''}`]] : []), ['Observaciones', d.observaciones]];
});

const cargar = () => ejecutar(async () => {
  [parametros.value, personal.value] = await Promise.all([api.get('/personal/parametros'), api.get('/personal/personas').then((r) => r.datos)]);
});
const recargarDetalle = () => ejecutar(async () => {
  detalle.value = await api.get(`/personal/personas/${detalle.value.id_personal}`);
  personal.value = (await api.get('/personal/personas')).datos;
});
const ver = (id) => ejecutar(async () => { detalle.value = null; dialogoVer.value = true; detalle.value = await api.get(`/personal/personas/${id}`); });

const abrirForm = (d) => {
  Object.assign(form, VACIO, d ? {
    id: d.id_personal, tipo_vinculo: d.tipo_vinculo, area: d.area, cargo: d.cargo ?? '', fecha_ingreso: String(d.fecha_ingreso).slice(0, 10), sueldo_mensual: d.sueldo_mensual ?? '',
    id_usuario: d.id_usuario, observaciones: d.observaciones ?? '',
  } : { fecha_ingreso: hoy.value });
  dialogoForm.value = true;
};
const guardar = () => ejecutarGuardado(async () => {
  const { mensaje, id } = await api.post('/personal/personas', { ...form, transaccion: form.id ? 'EDITAR_PERSONAL' : 'CREAR_PERSONAL' });
  toasts.exito(mensaje);
  dialogoForm.value = false;
  await cargar();
  await ver(id);
});
const accion = (t) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/personal/personas', { id: detalle.value.id_personal, transaccion: t });
  toasts.exito(mensaje);
  await recargarDetalle();
});
const abrirRetiro = () => { Object.assign(formRetiro, { fecha_retiro: hoy.value, motivo_retiro: null, con_preaviso: false }); dialogoRetiro.value = true; };
const retirar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/personal/personas', { id: detalle.value.id_personal, transaccion: 'RETIRAR_PERSONAL', ...formRetiro });
  toasts.exito(mensaje);
  dialogoRetiro.value = false;
  await recargarDetalle();
});
const abrirVacacion = () => { Object.assign(formVacacion, { desde: '', hasta: '', observacion: '' }); dialogoVacacion.value = true; };
const registrarVacacion = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/personal/vacaciones', { transaccion: 'REGISTRAR_VACACION', id_personal: detalle.value.id_personal, ...formVacacion });
  toasts.exito(mensaje);
  dialogoVacacion.value = false;
  await recargarDetalle();
});
// Un beneficio ya trae su concepto y monto; un pago suelto pide antes el concepto.
const abrirPago = (b) => {
  if (b) {
    Object.assign(pago, { concepto: clas('CONCEPTO_PAGO_PERSONAL').find((c) => c.codigo === b.codigo)?.id, detalle: b.base, monto: b.pendiente });
    dialogoPago.value = true;
  } else {
    Object.assign(pago, { concepto: null, detalle: '', monto: '' });
    dialogoConcepto.value = true;
  }
};
const seguirPago = () => { dialogoConcepto.value = false; dialogoPago.value = true; };
const pedirMotivo = (que, fila, a) => { motivoPara.value = { que, fila, a }; motivo.value = ''; dialogoMotivo.value = true; };
const enviarMotivo = () => ejecutarGuardado(async () => {
  const { que, fila, a } = motivoPara.value;
  const { mensaje } = await api.post(que === 'pago' ? '/personal/pagos' : '/personal/vacaciones', { id: fila.id, transaccion: a.transaccion, motivo: motivo.value });
  toasts.exito(mensaje);
  dialogoMotivo.value = false;
  await recargarDetalle();
});

onMounted(cargar);
</script>
