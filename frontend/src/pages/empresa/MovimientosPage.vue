<template>
  <PcPageHeader titulo="Movimientos y peregrinaciones" descripcion="Movimientos de la Iglesia que organizan viajes, la tarifa por viaje y los cobros de cada mes">
    <PcBoton v-if="ver === 'movimientos'" icono="add" @click="abrirMovimiento(null)">Nuevo movimiento</PcBoton>
  </PcPageHeader>

  <div class="mb-5 flex overflow-x-auto rounded-xl border border-borde p-1 sm:w-fit" role="tablist" aria-label="Secciones">
    <button v-for="t in PESTANAS" :key="t.id" type="button" role="tab" :aria-selected="ver === t.id" class="min-h-9 shrink-0 flex-1 rounded-lg px-4 text-sm font-medium whitespace-nowrap"
            :class="ver === t.id ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" @click="ver = t.id">{{ t.nombre }}</button>
  </div>
  <PcSkeleton v-if="!d" class="h-48" />

  <template v-else-if="ver === 'movimientos'">
    <PcEmptyState v-if="!d.movimientos.length" icono="groups" titulo="Todavía no hay movimientos" />
    <ul v-else class="grid gap-4 md:grid-cols-2">
      <li v-for="m in d.movimientos" :key="m.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
        <div class="flex flex-wrap items-start gap-2">
          <h2 class="min-w-0 flex-1 font-semibold">{{ m.nombre }}<span v-if="m.sigla" class="font-normal text-suave"> ({{ m.sigla }})</span></h2>
          <PcEstadoBadge :texto="m.estado === 'ACTIVA' ? 'Activo' : 'Suspendido'" :tono="m.estado === 'ACTIVA' ? 'exito' : 'peligro'" />
        </div>
        <p class="text-suave">{{ m.codigo }} · sede en {{ m.municipio }} · {{ m.viajes }} viaje(s)</p>
        <p v-if="m.responsable">Responsable: {{ m.responsable.nombre }} · <a :href="`mailto:${m.responsable.correo}`" class="break-all text-acento">{{ m.responsable.correo }}</a></p>
        <div class="mt-3 flex flex-wrap justify-end gap-2">
          <PcBoton variante="secundario" icono="edit" @click="abrirMovimiento(m)">Editar</PcBoton>
          <PcBoton variante="secundario" :icono="m.estado === 'ACTIVA' ? 'block' : 'check_circle'" @click="cambiarEstado(m)">{{ m.estado === 'ACTIVA' ? 'Suspender' : 'Reactivar' }}</PcBoton>
        </div>
      </li>
    </ul>
  </template>

  <div v-else-if="ver === 'cobros'" class="space-y-6">
    <section>
      <h2 class="mb-2 font-semibold">Viajes en servicio este mes</h2>
      <PcEmptyState v-if="!d.en_curso.length" icono="luggage" titulo="Ningún viaje en servicio" />
      <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
        <li v-for="(x, i) in d.en_curso" :key="i" class="flex flex-wrap items-center gap-3 p-3">
          <span class="min-w-0 flex-1"><b>{{ x.viaje }}</b> · {{ x.organiza }}<span class="block text-xs text-suave">{{ detalle(x.estimado) }} · servicio hasta el {{ dmy(x.hasta) }}</span></span>
          <span class="font-semibold tabular-nums">{{ bs(x.estimado.monto) }}</span>
        </li>
      </ul>
    </section>
    <section>
      <h2 class="mb-2 font-semibold">Cobros registrados</h2>
      <PcEmptyState v-if="!d.cargos.length" icono="receipt_long" titulo="Todavía no hay meses cerrados" />
      <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
        <li v-for="k in d.cargos" :key="k.id" class="flex flex-wrap items-center gap-3 p-3">
          <span class="min-w-0 flex-1"><b>{{ mes(k.mes) }}</b> · {{ k.viaje }} · {{ k.organiza }}
            <span class="block text-xs text-suave">{{ detalle(k.detalle) }}{{ k.referencia ? ` · ${k.referencia}` : '' }}{{ k.motivo ? ` · ${k.motivo}` : '' }}</span></span>
          <span class="font-semibold tabular-nums">{{ bs(k.monto) }}</span>
          <PcEstadoBadge :texto="k.estado_descripcion" :tono="k.estado_tono" />
          <PcAccionesWorkflow :acciones="k.acciones" @accion="(a) => accionCargo(k, a)" />
        </li>
      </ul>
    </section>
  </div>

  <form v-else id="form-tarifa" class="max-w-2xl space-y-4" @submit.prevent="guardarTarifa">
    <p class="text-sm text-suave">Cada viaje paga por mes, desde que abre las inscripciones hasta los meses de cierre después del regreso. Se aplica sólo el mayor de los dos descuentos.</p>
    <div class="grid gap-4 sm:grid-cols-3">
      <PcInput v-model="t.cuota_mensual" etiqueta="Cuota del viaje (Bs/mes)" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
      <PcInput v-model="t.incluye_participantes" etiqueta="Participantes incluidos" modo-entrada="numeric" patron="^[0-9]{1,4}$" mensaje-patron="Un número entero" requerido />
      <PcInput v-model="t.incluye_organizadores" etiqueta="Organizadores incluidos" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="Un número entero" requerido />
    </div>
    <div class="grid gap-4 sm:grid-cols-2">
      <PcInput v-model="t.extra_participante" etiqueta="Cada participante adicional (Bs/mes)" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
      <PcInput v-model="t.extra_organizador" etiqueta="Cada organizador adicional (Bs/mes)" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
    </div>
    <div class="grid gap-4 sm:grid-cols-3">
      <PcInput v-model="t.umbral_participantes" etiqueta="Descuento desde (participantes)" modo-entrada="numeric" patron="^[0-9]{1,5}$" mensaje-patron="Un número entero" requerido />
      <PcInput v-model="t.descuento_cantidad" etiqueta="Descuento por cantidad (%)" modo-entrada="decimal" :patron="PCT" mensaje-patron="De 0 a 100" requerido />
      <PcInput v-model="t.descuento_parroquia" etiqueta="Descuento a parroquias (%)" modo-entrada="decimal" :patron="PCT" mensaje-patron="De 0 a 100" requerido />
    </div>
    <div class="grid gap-4 sm:grid-cols-2">
      <PcInput v-model="t.meses_cierre" etiqueta="Meses de cierre tras el regreso" modo-entrada="numeric" patron="^[0-9]{1,2}$" mensaje-patron="De 0 a 12" requerido />
      <PcInput v-model="t.dias_consulta" etiqueta="Días en sólo consulta después" modo-entrada="numeric" patron="^[0-9]{1,4}$" mensaje-patron="De 0 a 3.650" requerido />
    </div>
    <div class="flex flex-wrap justify-end gap-2">
      <PcBotonLimpiar @click="cargarTarifa" />
      <PcBoton tipo="submit" :cargando="guardando">Guardar tarifa</PcBoton>
    </div>
  </form>

  <PcDialog v-model="dialogo" :titulo="form.id ? 'Editar movimiento' : 'Nuevo movimiento'" ancho="amplio" formulario>
    <form id="form-movimiento" class="space-y-4" @submit.prevent="guardarMovimiento">
      <div class="grid gap-4 sm:grid-cols-3">
        <PcInput v-model="form.nombre" class="sm:col-span-2" etiqueta="Nombre del movimiento" ayuda="Por ejemplo, Renovación Carismática Católica" requerido />
        <PcInput v-model="form.sigla" etiqueta="Sigla" ayuda="Opcional" />
      </div>
      <PcSelectTerritorio v-model="form.id_territorio" etiqueta="Municipio de su sede" :iniciales="form.territorio ? [form.territorio] : []" requerido />
      <PcInput v-model="form.direccion" etiqueta="Dirección" ayuda="Opcional" />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="form.telefono_movimiento" etiqueta="Teléfono del movimiento" tipo="tel" ayuda="Opcional" />
        <PcInput v-model="form.correo_movimiento" etiqueta="Correo del movimiento" tipo="email" ayuda="Opcional" />
      </div>
      <fieldset v-if="!form.id" class="space-y-3 rounded-2xl border border-borde p-4">
        <legend class="px-1 text-sm font-semibold">Responsable</legend>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="form.nombres" etiqueta="Nombres" requerido />
          <PcInput v-model="form.apellidos" etiqueta="Apellidos" requerido />
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="form.correo" etiqueta="Correo" tipo="email" ayuda="Ahí recibe su acceso" requerido />
          <PcInput v-model="form.telefono" etiqueta="Celular" tipo="tel" ayuda="Opcional" />
        </div>
      </fieldset>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-movimiento" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoTexto" :titulo="texto.titulo" formulario>
    <form id="form-texto" class="space-y-3" @submit.prevent="texto.accion(texto.valor)">
      <PcInput v-if="texto.campo === 'referencia'" v-model="texto.valor" etiqueta="Referencia del pago" ayuda="Número de transferencia o comprobante" requerido />
      <PcTextarea v-else v-model="texto.valor" etiqueta="Motivo" :largo="300" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="texto.valor = ''" />
      <PcBoton variante="secundario" @click="dialogoTexto = false">Volver</PcBoton>
      <PcBoton tipo="submit" form="form-texto" :cargando="guardando">{{ texto.titulo }}</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const PESTANAS = [{ id: 'movimientos', nombre: 'Movimientos' }, { id: 'cobros', nombre: 'Cobros' }, { id: 'tarifa', nombre: 'Tarifa' }];
const MONTO = '^[0-9]{1,7}([.][0-9]{1,2})?$';
const PCT = '^[0-9]{1,3}([.][0-9]{1,2})?$';

const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const d = ref(null);
const ver = ref('movimientos');
const dialogo = ref(false);
const dialogoTexto = ref(false);
const form = reactive({});
const t = reactive({});
const texto = reactive({ titulo: '', campo: '', valor: '', accion: () => {} });

const dmy = (x) => String(x ?? '').slice(0, 10).split('-').reverse().join('/');
const mes = (x) => new Date(`${String(x).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { month: 'long', year: 'numeric' });
const bs = (x) => `Bs ${Number(x ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const detalle = (x) => [`${x.participantes} participante(s)`, `${x.organizadores} organizador(es)`,
  Number(x.descuento) ? `−${Number(x.descuento_pct)} % ${x.descuento_tipo === 'PARROQUIA' ? 'de parroquia' : 'por cantidad'}` : null].filter(Boolean).join(' · ');

const cargarTarifa = () => Object.assign(t, Object.fromEntries(Object.entries(d.value?.tarifa ?? {}).map(([k, x]) => [k, String(Number(x))])));
const cargar = async () => { d.value = await api.get('/empresa/movimientos'); cargarTarifa(); };
const enviar = (ruta, datos, cerrar) => ejecutarGuardado(async () => {
  const r = await api.post(ruta, datos);
  await cargar();
  toasts.exito(r.mensaje);
  if (r.clave_temporal) toasts.exito(`Contraseña temporal: ${r.clave_temporal}`);
  cerrar?.();
});

const vacio = () => ({ id: null, nombre: '', sigla: '', id_territorio: null, territorio: null, direccion: '', telefono_movimiento: '', correo_movimiento: '', nombres: '', apellidos: '', correo: '', telefono: '' });
const limpiar = () => Object.assign(form, vacio(), { id: form.id });
const abrirMovimiento = (m) => {
  Object.assign(form, vacio(), m ? { id: m.id, nombre: m.nombre, sigla: m.sigla ?? '', id_territorio: m.id_territorio, territorio: { id: m.id_territorio, nombre: m.municipio },
    direccion: m.direccion ?? '', telefono_movimiento: m.telefono ?? '', correo_movimiento: m.correo ?? '' } : {});
  dialogo.value = true;
};
const guardarMovimiento = () => enviar('/empresa/movimientos', { ...form, transaccion: form.id ? 'EDITAR_MOVIMIENTO' : 'CREAR_MOVIMIENTO' }, () => (dialogo.value = false));
const cambiarEstado = (m) => enviar('/empresa/movimientos', { id: m.id, transaccion: m.estado === 'ACTIVA' ? 'SUSPENDER_MOVIMIENTO' : 'REACTIVAR_MOVIMIENTO' });

const accionCargo = (k, a) => {
  Object.assign(texto, a.transaccion === 'MARCAR_PAGADO'
    ? { titulo: 'Marcar pagado', campo: 'referencia', valor: '', accion: (x) => enviar('/empresa/peregrinaciones/cargos', { id: k.id, transaccion: a.transaccion, referencia: x }, () => (dialogoTexto.value = false)) }
    : { titulo: 'Anular cobro', campo: 'motivo', valor: '', accion: (x) => enviar('/empresa/peregrinaciones/cargos', { id: k.id, transaccion: a.transaccion, motivo: x }, () => (dialogoTexto.value = false)) });
  dialogoTexto.value = true;
};
const guardarTarifa = () => enviar('/empresa/peregrinaciones/tarifa', { ...t });

onMounted(() => ejecutar(cargar));
</script>
