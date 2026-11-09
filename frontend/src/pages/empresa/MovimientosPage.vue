<template>
  <PcPageHeader titulo="Movimientos y peregrinaciones" descripcion="Movimientos de la Iglesia que organizan viajes, la tarifa por viaje y los cobros de cada mes">
    <PcBoton v-if="ver === 'movimientos'" icono="add" @click="abrirMovimiento(null)">Nuevo movimiento</PcBoton>
    <PcBoton v-else-if="ver === 'grupos'" icono="add" @click="abrirGrupo(null)">Nuevo grupo</PcBoton>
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
        <p v-if="m.grupo" class="text-suave">Grupo de la Iglesia: {{ m.grupo }}</p>
        <p v-if="m.responsable">Responsable: {{ m.responsable.nombre }} · <a :href="`mailto:${m.responsable.correo}`" class="break-all text-acento">{{ m.responsable.correo }}</a></p>
        <details v-if="m.cambios.length" class="mt-2 text-suave">
          <summary class="cursor-pointer">Cambios de responsable ({{ m.cambios.length }})</summary>
          <ul class="mt-1 space-y-1">
            <li v-for="k in m.cambios" :key="k.fecha">{{ dmy(k.fecha) }}: de {{ k.anterior }} a {{ k.nuevo }}. {{ k.motivo }}</li>
          </ul>
        </details>
        <div class="mt-3 flex flex-wrap justify-end gap-2">
          <PcBoton variante="secundario" icono="swap_horiz" @click="abrirResponsable(m)">Cambiar responsable</PcBoton>
          <PcBoton variante="secundario" icono="edit" @click="abrirMovimiento(m)">Editar</PcBoton>
          <PcBoton variante="secundario" :icono="m.estado === 'ACTIVA' ? 'block' : 'check_circle'" @click="cambiarEstado(m)">{{ m.estado === 'ACTIVA' ? 'Suspender' : 'Reactivar' }}</PcBoton>
        </div>
      </li>
    </ul>
  </template>

  <template v-else-if="ver === 'grupos'">
    <p class="mb-3 max-w-2xl text-sm text-suave">Los movimientos, carismas y grupos que se eligen al solicitar el módulo de peregrinaciones. Un grupo inhabilitado ya no aparece en la lista del portal.</p>
    <PcSkeleton v-if="!grupos" class="h-40" />
    <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
      <li v-for="g in grupos.grupos" :key="g.id" class="flex flex-wrap items-center gap-3 p-3">
        <span class="min-w-0 flex-1"><b>{{ g.nombre }}</b><span class="block text-xs text-suave">{{ g.tipo ?? 'Sin tipo' }} · {{ g.movimientos }} movimiento(s)</span></span>
        <PcEstadoBadge :texto="g.estado === 'ACTIVO' ? 'En la lista' : 'Inhabilitado'" :tono="g.estado === 'ACTIVO' ? 'exito' : 'neutro'" />
        <PcBoton variante="secundario" icono="edit" @click="abrirGrupo(g)">Editar</PcBoton>
        <PcBoton variante="secundario" :icono="g.estado === 'ACTIVO' ? 'block' : 'check_circle'"
          @click="enviarGrupo({ id: g.id, transaccion: g.estado === 'ACTIVO' ? 'INHABILITAR_GRUPO_IGLESIA' : 'HABILITAR_GRUPO_IGLESIA' })">{{ g.estado === 'ACTIVO' ? 'Inhabilitar' : 'Habilitar' }}</PcBoton>
      </li>
    </ul>
  </template>

  <div v-else-if="ver === 'cobros'" class="space-y-6">
    <section>
      <h2 class="mb-2 font-semibold">Viajes en servicio o con cobros pendientes</h2>
      <PcEmptyState v-if="!d.viajes.length" icono="luggage" titulo="Ningún viaje en servicio" />
      <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
        <li v-for="x in d.viajes" :key="x.id" class="flex flex-wrap items-center gap-3 p-3">
          <span class="min-w-0 flex-1"><b>{{ x.viaje }}</b> · {{ x.organiza }}<span class="block text-xs text-suave">{{ resumenViaje(x) }}</span></span>
          <span v-if="x.estimado" class="font-semibold tabular-nums">{{ bs(x.estimado.monto) }}</span>
          <PcEstadoBadge v-if="x.suspension" :texto="x.suspension === 'DEFINITIVA' ? 'Suspendido' : 'Sólo consulta'" :tono="x.suspension === 'DEFINITIVA' ? 'peligro' : 'alerta'" />
          <PcBoton variante="secundario" icono="event_repeat" @click="abrirProrroga(x)">Prórroga</PcBoton>
          <PcBoton v-if="x.pago_unico === null" variante="secundario" icono="handshake" @click="abrirUnico(x)">Pago único</PcBoton>
        </li>
      </ul>
    </section>
    <section>
      <h2 class="mb-2 font-semibold">Cobros registrados</h2>
      <PcEmptyState v-if="!d.cargos.length" icono="receipt_long" titulo="Todavía no hay meses cerrados" />
      <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
        <li v-for="k in d.cargos" :key="k.id" class="flex flex-wrap items-center gap-3 p-3">
          <span class="min-w-0 flex-1"><b>{{ k.tipo === 'UNICO' ? 'Pago único' : mes(k.mes) }}</b> · {{ k.viaje }} · {{ k.organiza }}
            <span class="block text-xs text-suave">{{ resumenCargo(k) }}</span></span>
          <span class="font-semibold tabular-nums">{{ bs(k.monto) }}</span>
          <PcEstadoBadge :texto="k.estado_descripcion" :tono="k.estado_tono" />
          <button v-if="k.tiene_comprobante" type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover" aria-label="Ver el comprobante" @click="verComprobante(k)"><PcIcono nombre="receipt" :tamano="18" /></button>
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
    <p class="text-sm text-suave">Página pública del viaje: se suma al cobro de cada mes en que esté publicada, sin descuentos. La parroquia con módulo de página web no paga nada adicional.</p>
    <div class="grid gap-4 sm:grid-cols-2">
      <PcInput v-model="t.pagina_movimiento" etiqueta="Página de un movimiento (Bs/mes)" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
      <PcInput v-model="t.pagina_parroquia" etiqueta="Página de una parroquia sin módulo web (Bs/mes)" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
    </div>
    <p class="text-sm text-suave">Con un cobro impago, el viaje queda sólo para consulta y después se suspende. Los pagos y gastos del viaje se registran hasta unos meses después del regreso.</p>
    <div class="grid gap-4 sm:grid-cols-3">
      <PcInput v-model="t.dias_suspension_temporal" etiqueta="Sólo consulta a los (días)" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="De 1 a 365" requerido />
      <PcInput v-model="t.dias_suspension_definitiva" etiqueta="Suspensión a los (días)" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="Hasta 365, después de la anterior" requerido />
      <PcInput v-model="t.meses_gastos" etiqueta="Meses para registrar gastos tras el regreso" modo-entrada="numeric" patron="^[0-9]{1,2}$" mensaje-patron="De 0 a 12" requerido />
    </div>
    <div class="flex flex-wrap justify-end gap-2">
      <PcBotonLimpiar @click="cargarTarifa" />
      <PcBoton tipo="submit" :cargando="guardando">Guardar tarifa</PcBoton>
    </div>
  </form>

  <PcDialog v-model="dialogo" :titulo="form.id ? 'Editar movimiento' : solicitud ? 'Habilitar el movimiento de la solicitud' : 'Nuevo movimiento'" ancho="amplio" formulario>
    <form id="form-movimiento" class="space-y-4" @submit.prevent="guardarMovimiento">
      <p v-if="solicitud" class="rounded-xl bg-hover p-3 text-sm">
        Solicitud de {{ solicitud.nombre }} ({{ solicitud.correo }}{{ solicitud.telefono ? ` · ${solicitud.telefono}` : '' }}){{ solicitud.departamento ? `, de ${solicitud.departamento}` : '' }}.
        {{ solicitud.plan }}. Al guardar, la solicitud queda atendida y el responsable recibe por correo su acceso, o un aviso si ya tiene cuenta.
      </p>
      <div class="grid gap-4 sm:grid-cols-3">
        <PcInput v-model="form.nombre" class="sm:col-span-2" etiqueta="Nombre del movimiento" ayuda="Por ejemplo, Renovación Carismática Católica" requerido />
        <PcInput v-model="form.sigla" etiqueta="Sigla" ayuda="Opcional" />
      </div>
      <div class="space-y-3 rounded-2xl border border-borde p-4">
        <PcSelect v-if="!form.grupo_es_nuevo" v-model="form.id_grupo_iglesia" etiqueta="Grupo de la Iglesia" :opciones="gruposActivos" mostrar-descripcion limpiable
          ayuda="Movimiento, carisma o grupo al que pertenece" />
        <div v-else class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="form.grupo_nuevo" etiqueta="Nombre del grupo nuevo" requerido />
          <PcSelect v-model="form.id_tipo_grupo" etiqueta="Tipo de grupo" :opciones="grupos?.tipos ?? []" :buscable="false" requerido />
        </div>
        <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="form.grupo_es_nuevo" type="checkbox" class="size-5 accent-acento" />No está en la lista: crear el grupo</label>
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

  <PcDialog v-model="dialogoResponsable" titulo="Cambiar responsable" :descripcion="resp.movimiento ? `${resp.movimiento.nombre}. Responsable actual: ${resp.movimiento.responsable?.nombre ?? 'sin registrar'}` : ''" formulario>
    <form id="form-responsable" class="space-y-4" @submit.prevent="guardarResponsable">
      <p class="text-sm text-suave">Se hace a pedido del movimiento. Quien deja de ser responsable se queda sin acceso y recibe un aviso por correo; el nuevo responsable puede volver a habilitarlo como organizador en Usuarios.</p>
      <PcSelect v-if="!resp.otra" v-model="resp.id_usuario" etiqueta="Nuevo responsable" :opciones="resp.movimiento?.usuarios ?? []" mostrar-descripcion requerido ayuda="Personas que ya trabajan en el movimiento" />
      <label v-if="resp.movimiento?.usuarios.length" class="flex min-h-11 items-center gap-3 text-sm"><input v-model="resp.otra" type="checkbox" class="size-5 accent-acento" />No está en la lista: es otra persona</label>
      <template v-if="resp.otra">
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="resp.nombres" etiqueta="Nombres" requerido />
          <PcInput v-model="resp.apellidos" etiqueta="Apellidos" requerido />
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="resp.correo" etiqueta="Correo" tipo="email" ayuda="Ahí recibe su acceso o el aviso" requerido />
          <PcInput v-model="resp.telefono" etiqueta="Celular" tipo="tel" ayuda="Opcional" />
        </div>
      </template>
      <PcTextarea v-model="resp.motivo" etiqueta="Motivo" :largo="300" ayuda="Queda en el historial del movimiento" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarResponsable" />
      <PcBoton variante="secundario" @click="dialogoResponsable = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-responsable" :cargando="guardando">Cambiar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoGrupo" :titulo="grupo.id ? 'Editar grupo' : 'Nuevo grupo de la Iglesia'" formulario>
    <form id="form-grupo" class="space-y-4" @submit.prevent="guardarGrupo">
      <PcInput v-model="grupo.nombre" etiqueta="Nombre" ayuda="Por ejemplo, Legión de María" requerido />
      <PcSelect v-model="grupo.id_tipo" etiqueta="Tipo" :opciones="grupos?.tipos ?? []" :buscable="false" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(grupo, { nombre: '', id_tipo: null })" />
      <PcBoton variante="secundario" @click="dialogoGrupo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-grupo" :cargando="guardando">Guardar</PcBoton>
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

  <PcDialog v-model="dialogoAcuerdo" :titulo="acuerdo.tipo === 'PRORROGA' ? 'Prórroga del servicio' : 'Pago único'" :descripcion="acuerdo.viaje ? `${acuerdo.viaje.viaje} · ${acuerdo.viaje.organiza}` : ''" formulario>
    <form id="form-acuerdo" class="space-y-4" @submit.prevent="guardarAcuerdo">
      <p class="text-sm text-suave">{{ acuerdo.tipo === 'PRORROGA'
        ? 'Durante la prórroga el viaje funciona normalmente aunque tenga cobros impagos. Se cuenta desde hoy.'
        : 'Es la excepción: reemplaza los cobros mensuales pendientes y ya no se generan otros para este viaje. No se puede deshacer.' }}</p>
      <PcInput v-if="acuerdo.tipo === 'PRORROGA'" v-model="acuerdo.dias" etiqueta="Días de prórroga" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="De 1 a 180" requerido />
      <PcInput v-else v-model="acuerdo.monto" etiqueta="Monto acordado (Bs)" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
      <PcTextarea v-model="acuerdo.motivo" etiqueta="Motivo" :largo="300" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(acuerdo, { dias: '', monto: '', motivo: '' })" />
      <PcBoton variante="secundario" @click="dialogoAcuerdo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-acuerdo" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { abrirArchivo, api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const PESTANAS = [{ id: 'movimientos', nombre: 'Movimientos' }, { id: 'grupos', nombre: 'Grupos de la Iglesia' }, { id: 'cobros', nombre: 'Cobros' }, { id: 'tarifa', nombre: 'Tarifa' }];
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
const dialogoAcuerdo = ref(false);
const acuerdo = reactive({ tipo: 'PRORROGA', viaje: null, dias: '', monto: '', motivo: '' });
const route = useRoute();
const router = useRouter();
const grupos = ref(null);
const solicitud = ref(null);
const dialogoGrupo = ref(false);
const grupo = reactive({ id: null, nombre: '', id_tipo: null });
const gruposActivos = computed(() => (grupos.value?.grupos ?? []).filter((g) => g.estado === 'ACTIVO').map((g) => ({ id: g.id, nombre: g.nombre, descripcion: g.tipo })));

const dmy = (x) => String(x ?? '').slice(0, 10).split('-').reverse().join('/');
const mes = (x) => new Date(`${String(x).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { month: 'long', year: 'numeric' });
const bs = (x) => `Bs ${Number(x ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const detalle = (x) => [`${x.participantes} participante(s)`, `${x.organizadores} organizador(es)`,
  Number(x.descuento) ? `−${Number(x.descuento_pct)} % ${x.descuento_tipo === 'PARROQUIA' ? 'de parroquia' : 'por cantidad'}` : null,
  Number(x.pagina) ? `página pública ${bs(x.pagina)}` : null].filter(Boolean).join(' · ');

const cargarTarifa = () => Object.assign(t, Object.fromEntries(Object.entries(d.value?.tarifa ?? {}).map(([k, x]) => [k, String(Number(x))])));
const cargarGrupos = async () => { grupos.value = await api.get('/empresa/grupos-iglesia'); };
const cargar = async () => { [d.value] = await Promise.all([api.get('/empresa/movimientos'), cargarGrupos()]); cargarTarifa(); };
const enviar = (ruta, datos, cerrar) => ejecutarGuardado(async () => {
  const r = await api.post(ruta, datos);
  await cargar();
  toasts.exito(r.mensaje);
  if (r.clave_temporal) toasts.exito(`Contraseña temporal: ${r.clave_temporal}`);
  cerrar?.();
});

const vacio = () => ({ id: null, nombre: '', sigla: '', id_territorio: null, territorio: null, direccion: '', telefono_movimiento: '', correo_movimiento: '', nombres: '', apellidos: '', correo: '', telefono: '',
  id_grupo_iglesia: null, grupo_es_nuevo: false, grupo_nuevo: '', id_tipo_grupo: null });
const limpiar = () => Object.assign(form, vacio(), { id: form.id });
const abrirMovimiento = (m) => {
  solicitud.value = null;
  Object.assign(form, vacio(), m ? { id: m.id, nombre: m.nombre, sigla: m.sigla ?? '', id_territorio: m.id_territorio, territorio: { id: m.id_territorio, nombre: m.municipio },
    direccion: m.direccion ?? '', telefono_movimiento: m.telefono ?? '', correo_movimiento: m.correo ?? '', id_grupo_iglesia: m.id_grupo_iglesia ?? null } : {});
  dialogo.value = true;
};
// Habilitar desde una solicitud del portal: el formulario llega con lo que la persona escribió.
const abrirDesdeSolicitud = async (id) => {
  const s = (await api.get('/empresa/solicitudes')).datos.find((x) => x.id_solicitud === id);
  if (!s || s.tipo !== 'PEREGRINACIONES' || s.estado !== 'NUEVA') { toasts.error('Esa solicitud ya fue atendida'); return; }
  const palabras = String(s.nombre).trim().split(/\s+/);
  const corte = palabras.length > 2 ? palabras.length - 2 : 1;
  Object.assign(form, vacio(), {
    nombre: s.grupo?.nombre ?? '', id_grupo_iglesia: s.grupo?.nuevo ? null : s.grupo?.id ?? null, grupo_es_nuevo: Boolean(s.grupo?.nuevo),
    grupo_nuevo: s.grupo?.nuevo ? s.grupo.nombre : '', id_tipo_grupo: s.grupo?.nuevo ? s.grupo.id_tipo : null,
    nombres: palabras.slice(0, corte).join(' '), apellidos: palabras.slice(corte).join(' '), correo: s.correo, telefono: s.telefono ?? '',
  });
  solicitud.value = s;
  dialogo.value = true;
};
const guardarMovimiento = () => enviar('/empresa/movimientos', {
  ...form, id_grupo_iglesia: form.grupo_es_nuevo ? null : form.id_grupo_iglesia, grupo_nuevo: form.grupo_es_nuevo ? form.grupo_nuevo : null,
  id_solicitud: solicitud.value?.id_solicitud ?? null, transaccion: form.id ? 'EDITAR_MOVIMIENTO' : 'CREAR_MOVIMIENTO',
}, async () => {
  dialogo.value = false;
  if (solicitud.value) { solicitud.value = null; router.replace('/empresa/movimientos'); }
  await cargarGrupos();
});
const abrirGrupo = (g) => { Object.assign(grupo, { id: g?.id ?? null, nombre: g?.nombre ?? '', id_tipo: g?.id_tipo ?? null }); dialogoGrupo.value = true; };
const enviarGrupo = (datos, cerrar) => ejecutarGuardado(async () => {
  const r = await api.post('/empresa/grupos-iglesia', datos);
  await cargarGrupos();
  toasts.exito(r.mensaje);
  cerrar?.();
});
const guardarGrupo = () => enviarGrupo({ ...grupo, transaccion: grupo.id ? 'EDITAR_GRUPO_IGLESIA' : 'CREAR_GRUPO_IGLESIA' }, () => (dialogoGrupo.value = false));
const dialogoResponsable = ref(false);
const VACIO_RESP = { id_usuario: null, otra: false, nombres: '', apellidos: '', correo: '', telefono: '', motivo: '' };
const resp = reactive({ movimiento: null, ...VACIO_RESP });
const limpiarResponsable = () => Object.assign(resp, VACIO_RESP, { otra: !resp.movimiento?.usuarios.length });
const abrirResponsable = (m) => { resp.movimiento = m; limpiarResponsable(); dialogoResponsable.value = true; };
const guardarResponsable = () => enviar('/empresa/movimientos', {
  transaccion: 'CAMBIAR_RESPONSABLE', id: resp.movimiento.id, motivo: resp.motivo,
  ...(resp.otra ? { correo: resp.correo, nombres: resp.nombres, apellidos: resp.apellidos, telefono: resp.telefono } : { id_usuario: resp.id_usuario }),
}, () => (dialogoResponsable.value = false));
const cambiarEstado = (m) => enviar('/empresa/movimientos', { id: m.id, transaccion: m.estado === 'ACTIVA' ? 'SUSPENDER_MOVIMIENTO' : 'REACTIVAR_MOVIMIENTO' });

const resumenViaje = (x) => [x.estimado ? detalle(x.estimado) : null, `servicio hasta el ${dmy(x.hasta)}`, Number(x.pendiente) ? `por cobrar ${bs(x.pendiente)}` : null,
  x.pago_unico !== null ? `pago único de ${bs(x.pago_unico)}` : null, x.prorroga_hasta ? `prórroga hasta el ${dmy(x.prorroga_hasta)}` : null].filter(Boolean).join(' · ');
const resumenCargo = (k) => [k.tipo === 'UNICO' ? 'Pago único acordado' : detalle(k.detalle), k.cuenta ? `pagó a ${k.cuenta}` : null, k.referencia, k.motivo,
  k.estado === 'PENDIENTE' ? `generado hace ${k.dias} día(s)` : null].filter(Boolean).join(' · ');
const verComprobante = (k) => abrirArchivo(`/empresa/peregrinaciones/cargos/${k.id}/comprobante`).catch((e) => toasts.error(e.message));

const CARGO = {
  MARCAR_PAGADO: { titulo: 'Confirmar pago', campo: 'referencia', ruta: '/empresa/peregrinaciones/cargos' },
  ANULAR_CARGO: { titulo: 'Anular cobro', campo: 'motivo', ruta: '/empresa/peregrinaciones/cargos' },
  RECHAZAR_PAGO_SERVICIO: { titulo: 'Rechazar el pago', campo: 'motivo', ruta: '/empresa/peregrinaciones/servicio' },
};
const accionCargo = (k, a) => {
  const c = CARGO[a.transaccion];
  Object.assign(texto, { titulo: c.titulo, campo: c.campo, valor: '',
    accion: (x) => enviar(c.ruta, { id: k.id, transaccion: a.transaccion, [c.campo]: x }, () => (dialogoTexto.value = false)) });
  dialogoTexto.value = true;
};
const abrirProrroga = (x) => { Object.assign(acuerdo, { tipo: 'PRORROGA', viaje: x, dias: '', monto: '', motivo: '' }); dialogoAcuerdo.value = true; };
const abrirUnico = (x) => { Object.assign(acuerdo, { tipo: 'UNICO', viaje: x, dias: '', monto: '', motivo: '' }); dialogoAcuerdo.value = true; };
const guardarAcuerdo = () => enviar('/empresa/peregrinaciones/servicio', {
  transaccion: acuerdo.tipo === 'PRORROGA' ? 'PRORROGAR_SERVICIO' : 'PAGO_UNICO', id_viaje: acuerdo.viaje.id, dias: acuerdo.dias, monto: acuerdo.monto, motivo: acuerdo.motivo,
}, () => (dialogoAcuerdo.value = false));
const guardarTarifa = () => enviar('/empresa/peregrinaciones/tarifa', { ...t });

onMounted(() => ejecutar(async () => {
  await cargar();
  const id = Number(route.query.solicitud);
  if (id) await abrirDesdeSolicitud(id);
}));
</script>
