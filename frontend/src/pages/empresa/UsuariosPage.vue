<template>
  <PcPageHeader titulo="Usuarios" descripcion="Todas las cuentas del sistema y el equipo de la empresa">
    <PcBoton v-if="ver === 'equipo'" icono="person_add" @click="abrirAgregar">Agregar</PcBoton>
  </PcPageHeader>

  <div v-if="equipo" class="mb-4 flex overflow-x-auto rounded-xl border border-borde p-1 sm:w-fit" role="tablist" aria-label="Secciones">
    <button v-for="t in PESTANAS" :key="t.id" type="button" role="tab" :aria-selected="ver === t.id" class="min-h-9 shrink-0 flex-1 rounded-lg px-4 text-sm font-medium whitespace-nowrap"
            :class="ver === t.id ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" @click="ver = t.id">{{ t.nombre }}</button>
  </div>

  <template v-if="ver === 'cuentas'">
    <form class="mb-4 grid gap-3 sm:grid-cols-[1fr_16rem_auto]" @submit.prevent="buscar()">
      <PcInput v-model="filtro.buscar" etiqueta="Buscar" icono="search" ayuda="Nombre o correo" />
      <PcSelect v-model="filtro.filtro" etiqueta="Mostrar" :opciones="FILTROS" :buscable="false" :limpiable="false" />
      <div class="flex items-end gap-2">
        <PcBotonLimpiar @click="limpiarFiltro" />
        <PcBoton tipo="submit" icono="search" :cargando="cargando">Buscar</PcBoton>
      </div>
    </form>
    <PcEmptyState v-if="!cargando && !cuentas.length" icono="person_search" titulo="No hay cuentas con esa búsqueda" />
    <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm" :class="!cuentas.length && 'hidden'">
      <li v-for="u in cuentas" :key="u.id">
        <button type="button" class="flex w-full flex-wrap items-center gap-x-3 gap-y-1 p-3 text-left hover:bg-hover" @click="abrirCuenta(u.id)">
          <span class="min-w-0 flex-1">
            <b>{{ u.nombre }}</b><span class="block text-xs break-all text-suave">{{ u.correo }}</span>
            <span class="block text-xs text-suave">{{ lugaresTexto(u) }}</span>
          </span>
          <span class="flex flex-wrap gap-1">
            <PcEstadoBadge v-if="u.estado === 'SUSPENDIDO'" texto="Suspendida" tono="peligro" />
            <PcEstadoBadge v-if="u.bloqueado" texto="Bloqueada" tono="alerta" />
            <PcEstadoBadge v-if="u.mfa_activo || u.mfa_obligatorio" texto="Dos pasos" tono="exito" />
          </span>
        </button>
      </li>
    </ul>
    <div class="mt-4 flex justify-center gap-2">
      <PcBoton v-if="pagina > 0" variante="secundario" icono="chevron_left" @click="buscar(pagina - 1)">Anterior</PcBoton>
      <PcBoton v-if="hayMas" variante="secundario" icono="chevron_right" @click="buscar(pagina + 1)">Siguiente</PcBoton>
    </div>
  </template>

  <template v-else>
    <p class="mb-3 max-w-2xl text-sm text-suave">Quienes administran el sistema. Superadministrador y Soporte ingresan siempre con un código enviado a su correo. Nadie puede quitarse su propio acceso ni dejar el sistema sin un Superadministrador.</p>
    <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
      <li v-for="m in equipo" :key="m.id" class="flex flex-wrap items-center gap-3 p-3">
        <span class="min-w-0 flex-1"><b>{{ m.nombre }}</b><span v-if="m.propio" class="text-suave"> (usted)</span>
          <span class="block text-xs break-all text-suave">{{ m.correo }} · {{ m.perfil_descripcion }}{{ m.ultimo_acceso ? ` · último ingreso ${fechaHora(m.ultimo_acceso)}` : '' }}</span></span>
        <PcEstadoBadge :texto="m.estado === 'ACTIVO' ? (m.cuenta === 'SUSPENDIDO' ? 'Cuenta suspendida' : 'Activo') : 'Sin acceso'" :tono="m.estado === 'ACTIVO' && m.cuenta !== 'SUSPENDIDO' ? 'exito' : 'neutro'" />
        <PcBoton v-if="!m.propio" variante="secundario" :icono="m.estado === 'ACTIVO' ? 'person_remove' : 'how_to_reg'"
          @click="enviarEquipo({ id: m.id, transaccion: m.estado === 'ACTIVO' ? 'RETIRAR_USUARIO_EMPRESA' : 'REACTIVAR_USUARIO_EMPRESA' })">{{ m.estado === 'ACTIVO' ? 'Quitar acceso' : 'Devolver acceso' }}</PcBoton>
      </li>
    </ul>
  </template>

  <!-- Detalle de una cuenta -->
  <PcDialog v-model="dialogoCuenta" :titulo="detalle?.nombre ?? 'Cuenta'" :descripcion="detalle?.correo" ancho="amplio">
    <PcSkeleton v-if="!detalle" class="h-40" />
    <div v-else class="space-y-5 text-sm">
      <div class="flex flex-wrap gap-1">
        <PcEstadoBadge :texto="detalle.estado === 'SUSPENDIDO' ? 'Suspendida' : 'Activa'" :tono="detalle.estado === 'SUSPENDIDO' ? 'peligro' : 'exito'" />
        <PcEstadoBadge v-if="detalle.bloqueado" :texto="`Bloqueada hasta las ${hora(detalle.bloqueado_hasta)}`" tono="alerta" />
        <PcEstadoBadge :texto="detalle.mfa_obligatorio ? 'Dos pasos (obligatorio)' : detalle.mfa_activo ? 'Dos pasos' : 'Sin dos pasos'" :tono="detalle.mfa_activo || detalle.mfa_obligatorio ? 'exito' : 'neutro'" />
        <PcEstadoBadge v-if="detalle.google" texto="Ingresa con Google" tono="neutro" />
      </div>
      <dl class="grid gap-x-4 gap-y-1 sm:grid-cols-2">
        <div><dt class="text-suave">Celular</dt><dd>{{ detalle.telefono ?? '—' }}</dd></div>
        <div><dt class="text-suave">Último ingreso</dt><dd>{{ detalle.ultimo_acceso ? fechaHora(detalle.ultimo_acceso) : 'Nunca' }}</dd></div>
        <div><dt class="text-suave">Cuenta creada</dt><dd>{{ fechaHora(detalle.fecha_creado) }}</dd></div>
        <div v-if="detalle.empresa.length"><dt class="text-suave">En la empresa</dt><dd>{{ detalle.empresa.join(', ') }}</dd></div>
      </dl>
      <section>
        <h3 class="mb-1 font-semibold">Dónde trabaja</h3>
        <p v-if="!detalle.lugares.length" class="text-suave">Sin acceso a ninguna parroquia ni movimiento.</p>
        <ul v-else class="space-y-1">
          <li v-for="l in detalle.lugares" :key="l.nombre">{{ l.nombre }} <span class="text-suave">· {{ l.tipo === 'MOVIMIENTO' ? 'Movimiento' : 'Parroquia' }} · {{ l.perfiles }}{{ l.estado !== 'ACTIVA' ? ' · suspendido' : '' }}</span></li>
        </ul>
      </section>

      <section v-if="detalle.puede.basicas">
        <h3 class="mb-2 font-semibold">Acciones</h3>
        <div class="flex flex-wrap gap-2">
          <PcBoton v-if="detalle.bloqueado" variante="secundario" icono="lock_open" :cargando="guardando" @click="accion('DESBLOQUEAR_CUENTA')">Desbloquear</PcBoton>
          <PcBoton variante="secundario" icono="logout" :cargando="guardando" @click="accion('CERRAR_SESIONES')">Cerrar sus sesiones</PcBoton>
          <PcBoton v-if="detalle.estado === 'ACTIVO'" variante="secundario" icono="mail" :cargando="guardando" @click="accion('ENVIAR_RECUPERACION')">Enviar enlace de recuperación</PcBoton>
          <template v-if="detalle.puede.avanzadas">
            <PcBoton variante="secundario" icono="alternate_email" @click="abrirMotivo('CORREGIR_CORREO')">Corregir correo</PcBoton>
            <PcBoton v-if="detalle.mfa_activo && !detalle.mfa_obligatorio" variante="secundario" icono="shield" @click="abrirMotivo('QUITAR_MFA')">Quitar dos pasos</PcBoton>
            <PcBoton v-if="detalle.estado === 'ACTIVO'" variante="peligro" icono="block" @click="abrirMotivo('SUSPENDER_CUENTA')">Suspender</PcBoton>
            <PcBoton v-else variante="secundario" icono="check_circle" :cargando="guardando" @click="accion('REACTIVAR_CUENTA')">Reactivar</PcBoton>
          </template>
        </div>
        <p class="mt-2 text-xs text-suave">La empresa nunca ve ni escribe contraseñas: la persona crea la suya con el enlace.</p>
      </section>
      <p v-else class="text-suave">Es una cuenta de Superadministrador: sólo otro Superadministrador puede atenderla.</p>

      <section>
        <h3 class="mb-1 font-semibold">Lo que hizo la empresa con esta cuenta</h3>
        <p v-if="!detalle.acciones.length" class="text-suave">Nada todavía.</p>
        <ul v-else class="space-y-1">
          <li v-for="(a, i) in detalle.acciones" :key="i">{{ fechaHora(a.fecha) }} · {{ a.accion }}<span class="text-suave"> · {{ a.por ?? 'El sistema' }}</span>
            <span v-if="a.motivo" class="block text-xs text-suave">Motivo: {{ a.motivo }}</span>
            <span v-if="a.detalle?.anterior" class="block text-xs text-suave">De {{ a.detalle.anterior }} a {{ a.detalle.nuevo }}</span></li>
        </ul>
      </section>
      <section>
        <h3 class="mb-1 font-semibold">Últimos ingresos</h3>
        <p v-if="!detalle.ingresos" class="text-suave">La auditoría no está disponible en este momento.</p>
        <p v-else-if="!detalle.ingresos.length" class="text-suave">Sin ingresos registrados.</p>
        <ul v-else class="space-y-1">
          <li v-for="(x, i) in detalle.ingresos" :key="i" class="flex flex-wrap items-center gap-2">
            <PcEstadoBadge :texto="x.resultado" :tono="x.tono" /><span class="text-suave">{{ fechaHora(x.fecha) }}{{ x.ip ? ` · IP ${x.ip}` : '' }}</span>
          </li>
        </ul>
      </section>
    </div>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoCuenta = false">Cerrar</PcBoton>
    </template>
  </PcDialog>

  <!-- Acciones con motivo -->
  <PcDialog v-model="dialogoMotivo" :titulo="MOTIVO[mot.transaccion]?.titulo ?? ''" :descripcion="detalle?.correo" formulario>
    <form id="form-motivo" class="space-y-4" @submit.prevent="guardarMotivo">
      <p class="text-sm text-suave">{{ MOTIVO[mot.transaccion]?.ayuda }}</p>
      <PcInput v-if="mot.transaccion === 'CORREGIR_CORREO'" v-model="mot.correo" etiqueta="Correo nuevo" tipo="email" requerido />
      <PcTextarea v-model="mot.motivo" etiqueta="Motivo" :largo="300" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(mot, { correo: '', motivo: '' })" />
      <PcBoton variante="secundario" @click="dialogoMotivo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-motivo" :variante="mot.transaccion === 'SUSPENDER_CUENTA' ? 'peligro' : 'primario'" :cargando="guardando">{{ MOTIVO[mot.transaccion]?.boton }}</PcBoton>
    </template>
  </PcDialog>

  <!-- Agregar al equipo -->
  <PcDialog v-model="dialogoAgregar" titulo="Agregar al equipo de la empresa" formulario>
    <form id="form-equipo" class="space-y-4" @submit.prevent="guardarAgregar">
      <PcSelect v-model="nuevo.perfil" etiqueta="Perfil" :opciones="PERFILES" :buscable="false" requerido />
      <PcInput v-model="nuevo.correo" etiqueta="Correo electrónico" tipo="email" ayuda="Ahí recibe su acceso o un aviso si ya tiene cuenta" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="nuevo.nombres" etiqueta="Nombres" requerido />
        <PcInput v-model="nuevo.apellidos" etiqueta="Apellidos" requerido />
      </div>
      <PcInput v-model="nuevo.telefono" etiqueta="Celular" tipo="tel" ayuda="Opcional" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(nuevo, VACIO_NUEVO)" />
      <PcBoton variante="secundario" @click="dialogoAgregar = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-equipo" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
  <PcClaveTemporal v-model="claveTemporal" />
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const PESTANAS = [{ id: 'cuentas', nombre: 'Todas las cuentas' }, { id: 'equipo', nombre: 'Equipo de la empresa' }];
const FILTROS = [{ id: 'TODOS', nombre: 'Todas' }, { id: 'BLOQUEADOS', nombre: 'Bloqueadas' }, { id: 'SUSPENDIDOS', nombre: 'Suspendidas' },
  { id: 'EMPRESA', nombre: 'De la empresa' }, { id: 'SIN_LUGAR', nombre: 'Sin parroquia ni movimiento' }];
const PERFILES = [{ id: 'SOPORTE', nombre: 'Soporte', descripcion: 'Consulta y atiende cuentas' }, { id: 'SUPERADMIN', nombre: 'Superadministrador', descripcion: 'Administra todo el sistema' },
  { id: 'CONTABILIDAD_EMPRESA', nombre: 'Contabilidad del Párroco Control', descripcion: 'Lleva los ingresos, gastos y comisiones de la empresa' }];
const MOTIVO = {
  SUSPENDER_CUENTA: { titulo: 'Suspender la cuenta', boton: 'Suspender', ayuda: 'No podrá entrar a ningún lugar hasta que la reactiven. Se cierran sus sesiones abiertas.' },
  CORREGIR_CORREO: { titulo: 'Corregir el correo', boton: 'Corregir', ayuda: 'Para quien perdió acceso a su correo. Se cierran sus sesiones y se avisa a los dos correos.' },
  QUITAR_MFA: { titulo: 'Quitar la verificación en dos pasos', boton: 'Quitar', ayuda: 'Ingresará sólo con su contraseña. Se le avisa por correo y puede volver a activarla en Mi cuenta.' },
};
const VACIO_NUEVO = { perfil: 'SOPORTE', correo: '', nombres: '', apellidos: '', telefono: '' };

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const ver = ref('cuentas');
const filtro = reactive({ buscar: '', filtro: 'TODOS' });
const cuentas = ref([]);
const pagina = ref(0);
const hayMas = ref(false);
const equipo = ref(null);
const detalle = ref(null);
const dialogoCuenta = ref(false);
const dialogoMotivo = ref(false);
const mot = reactive({ transaccion: '', correo: '', motivo: '' });
const dialogoAgregar = ref(false);
const nuevo = reactive({ ...VACIO_NUEVO });
const claveTemporal = ref(null);

const fechaHora = (x) => new Date(x).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' });
const hora = (x) => new Date(x).toLocaleTimeString('es-BO', { timeStyle: 'short' });
const lugaresTexto = (u) => [u.empresa.length ? u.empresa.join(', ') : null, ...u.lugares.map((l) => l.nombre)].filter(Boolean).join(' · ') || 'Sin parroquia ni movimiento';

const buscar = (n = 0) => ejecutar(async () => {
  const p = new URLSearchParams({ buscar: filtro.buscar, filtro: filtro.filtro, pagina: String(n) });
  const r = await api.get(`/auditoria/cuentas?${p}`);
  cuentas.value = r.filas;
  hayMas.value = r.mas;
  pagina.value = n;
});
const limpiarFiltro = () => { Object.assign(filtro, { buscar: '', filtro: 'TODOS' }); buscar(); };

const cargarDetalle = async (id) => { detalle.value = await api.get(`/auditoria/cuentas/${id}`); };
const abrirCuenta = (id) => ejecutar(async () => {
  detalle.value = null;
  dialogoCuenta.value = true;
  await cargarDetalle(id);
});
const enviarCuenta = (datos, cerrar) => ejecutarGuardado(async () => {
  const r = await api.post('/auditoria/cuentas', { id_usuario: detalle.value.id, ...datos });
  toasts.exito(r.mensaje);
  cerrar?.();
  await Promise.all([cargarDetalle(detalle.value.id), buscar(pagina.value)]);
});
const accion = (transaccion) => enviarCuenta({ transaccion });
const abrirMotivo = (transaccion) => { Object.assign(mot, { transaccion, correo: '', motivo: '' }); dialogoMotivo.value = true; };
const guardarMotivo = () => enviarCuenta({ transaccion: mot.transaccion, motivo: mot.motivo, correo: mot.correo }, () => (dialogoMotivo.value = false));

// El equipo sólo lo ve el Superadministrador: si la base lo niega, la pestaña no aparece.
const cargarEquipo = async () => {
  try {
    equipo.value = (await api.get('/auditoria/empresa')).datos;
  } catch {
    equipo.value = null;
  }
};
const enviarEquipo = (datos, cerrar) => ejecutarGuardado(async () => {
  const r = await api.post('/auditoria/empresa', datos);
  toasts.exito(r.mensaje);
  if (r.clave_temporal) claveTemporal.value = r.clave_temporal;
  cerrar?.();
  await cargarEquipo();
});
const abrirAgregar = () => { Object.assign(nuevo, VACIO_NUEVO); dialogoAgregar.value = true; };
const guardarAgregar = () => enviarEquipo({ ...nuevo, transaccion: 'AGREGAR_USUARIO_EMPRESA' }, () => (dialogoAgregar.value = false));

onMounted(() => Promise.all([buscar(), cargarEquipo()]));
</script>
