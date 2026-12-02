<template>
  <PcPageHeader :titulo="saludo" :descripcion="descripcion" />
  <!-- Tablero del módulo en que se trabaja: su logotipo, lo importante y sus accesos. -->
  <div v-if="actual" class="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-acento/40 bg-acento/5 p-4">
    <span class="flex size-12 shrink-0 items-center justify-center rounded-xl bg-acento text-sobre-acento"><PcIcono :nombre="actual.icono" :tamano="28" /></span>
    <span class="min-w-0 flex-1"><span class="block text-xs text-suave">Está trabajando en</span><span class="block font-titulo text-xl font-semibold">{{ actual.nombre }}</span></span>
  </div>
  <!-- Recordatorio del asistente de configuración: lo pendiente de este módulo y el avance general. -->
  <section v-if="asistente.hayPendientes" class="mb-6 rounded-2xl border border-acento/40 bg-acento/5 p-4" aria-labelledby="t-configuracion">
    <div class="flex flex-wrap items-center gap-3">
      <PcIcono nombre="checklist" :tamano="28" class="shrink-0 text-acento" />
      <div class="min-w-0 flex-1">
        <h2 id="t-configuracion" class="font-semibold">{{ asistente.datos.completo ? 'Puede completar su configuración' : 'Falta configurar su parroquia' }}</h2>
        <p class="text-sm text-suave">{{ asistente.datos.hechos }} de {{ asistente.datos.total }} pasos listos<template v-if="pendientesModulo.length"> · en {{ actual.nombre }}: {{ pendientesModulo.map((p) => p.titulo).join(', ') }}</template></p>
      </div>
      <PcBoton icono="arrow_forward" @click="asistente.continuar()">Continuar configuración</PcBoton>
    </div>
    <div v-if="pendientesModulo.length" class="mt-3 flex flex-wrap gap-2">
      <button v-for="p in pendientesModulo" :key="p.clave" type="button" class="inline-flex min-h-9 items-center gap-1 rounded-full border border-borde bg-superficie px-3 text-sm hover:border-acento"
              @click="irPaso(p)"><PcIcono nombre="radio_button_unchecked" :tamano="16" class="text-suave" />{{ p.titulo }}</button>
    </div>
  </section>

  <RouterLink v-if="sesion.entregasRecibidas" to="/entregas" class="mb-6 flex items-center gap-3 rounded-2xl border border-acento/40 bg-acento/10 p-4 transition hover:bg-acento/15">
    <PcIcono nombre="move_down" :tamano="28" class="shrink-0 text-acento" />
    <span class="min-w-0 flex-1"><span class="block font-semibold">{{ sesion.entregasRecibidas === 1 ? 'Le entregan una parroquia' : `Le entregan ${sesion.entregasRecibidas} parroquias` }}</span>
      <span class="text-sm text-suave">Revise el acta y acepte la entrega para empezar a administrarla.</span></span>
    <PcIcono nombre="chevron_right" class="text-suave" />
  </RouterLink>
  <section v-if="sesion.tareas.length" class="mb-6 rounded-2xl border border-borde bg-superficie p-4">
    <h2 class="mb-2 flex items-center gap-2 font-semibold"><PcIcono nombre="cleaning_services" class="text-acento" />Sus tareas de hoy</h2>
    <ul class="divide-y divide-borde">
      <li v-for="t in sesion.tareas" :key="t.id" class="flex flex-wrap items-center gap-3 py-2 text-sm">
        <span class="min-w-0 flex-1"><span class="font-medium">{{ t.tarea }}</span><span class="block text-suave">{{ t.ambiente }} · {{ t.inmueble }}</span></span>
        <PcEstadoBadge v-if="t.cumplido" texto="Cumplida" tono="exito" />
        <PcBoton v-else icono="task_alt" :cargando="marcando === t.id" @click="marcar(t)">Marcar cumplida</PcBoton>
      </li>
    </ul>
  </section>
  <section v-if="sesion.servicios.length" class="mb-6 rounded-2xl border border-borde bg-superficie p-4">
    <h2 class="mb-2 flex items-center gap-2 font-semibold"><PcIcono nombre="groups" class="text-acento" />Sus próximos servicios</h2>
    <ul class="divide-y divide-borde">
      <li v-for="(s, i) in sesion.servicios" :key="i" class="py-2 text-sm">
        <span class="font-medium">{{ s.servicio }}</span> con {{ s.grupo }}
        <span class="block text-suave">{{ new Date(`${String(s.fecha).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' }) }} a las {{ s.hora }} · {{ s.templo }}</span>
      </li>
    </ul>
  </section>
  <!-- Bloques según el perfil: el de mayor responsabilidad decide qué va primero. -->
  <PcSkeleton v-if="!tablero" class="mb-6 h-48" />
  <div v-else class="mb-6 space-y-4">
    <component :is="BLOQUES[b]" v-for="b in orden" :key="b" :d="tablero.bloques[b]" :estadisticas="b === 'modulos' ? tieneEstadisticas : undefined" :solo="filtro[b]" />
  </div>

  <h2 v-if="accesos.length" class="mb-3 text-sm font-semibold tracking-wide text-suave uppercase">{{ actual ? `Accesos de ${actual.nombre}` : 'Accesos directos' }}</h2>
  <div v-if="!sesion.accesos.length && cargando" class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    <PcSkeleton v-for="n in 3" :key="n" class="h-36" />
  </div>
  <div v-else-if="accesos.length" class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    <PcAccesoDirecto v-for="(a, i) in accesos" :key="a.id_acceso" :acceso="a" :indice="i" />
  </div>
  <!-- Opciones del módulo que no tienen acceso directo. -->
  <template v-if="actual && otrasOpciones.length">
    <h2 class="mt-6 mb-3 text-sm font-semibold tracking-wide text-suave uppercase">Más en {{ actual.nombre }}</h2>
    <div class="flex flex-wrap gap-2">
      <RouterLink v-for="m in otrasOpciones" :key="m.nro_menu" :to="m.ruta" class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-borde bg-superficie px-3 text-sm font-medium transition hover:border-acento/60 hover:bg-hover">
        <PcIcono :nombre="m.icono" :tamano="18" class="text-acento" />{{ m.nombre }}</RouterLink>
    </div>
  </template>
  <PcEmptyState v-else-if="!accesos.length && !sesion.entregasRecibidas && !sesion.tareas.length && !sesion.servicios.length && !orden.length && tablero" icono="dashboard" titulo="Aún no hay accesos directos para su perfil" />

  <!-- Registros rápidos: los formularios de sacramento, misa y certificado se abren sobre el Inicio. -->
  <RouterView />
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import InicioAgenda from '@/components/inicio/InicioAgenda.vue';
import InicioAtencion from '@/components/inicio/InicioAtencion.vue';
import InicioCaja from '@/components/inicio/InicioCaja.vue';
import InicioClero from '@/components/inicio/InicioClero.vue';
import InicioContabilidad from '@/components/inicio/InicioContabilidad.vue';
import InicioEmpresa from '@/components/inicio/InicioEmpresa.vue';
import InicioModulos from '@/components/inicio/InicioModulos.vue';
import InicioSoporte from '@/components/inicio/InicioSoporte.vue';
import InicioSuscripcion from '@/components/inicio/InicioSuscripcion.vue';
import InicioTalonarios from '@/components/inicio/InicioTalonarios.vue';
import { api } from '@/services/api';
import { useToasts } from '@/stores/toasts';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';
import { rutaBase, useModulos } from '@/composables/useModulos';
import { useAsistente } from '@/stores/asistente';
import { useRouter } from 'vue-router';

const sesion = useSesion();
// Los avisos de la empresa están en la campana del encabezado (y como popup si corresponde).
const { cargando, ejecutar } = useCarga();
const toasts = useToasts();
const marcando = ref(null);

const marcar = async (t) => {
  marcando.value = t.id;
  try {
    const { mensaje } = await api.post('/personal/mis-tareas', { id_turno: t.id });
    toasts.exito(mensaje);
    await sesion.cargarInicio();
  } catch (e) {
    toasts.error(e.message);
  } finally {
    marcando.value = null;
  }
};

const saludo = computed(() => {
  const hora = new Date().getHours();
  const parte = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches';
  return `${parte}, ${sesion.usuario?.nombre.split(' ')[0] ?? ''}`;
});

const descripcion = computed(() => sesion.parroquia?.nombre ?? 'Administración del sistema');

// Tablero del Inicio: cada perfil ve primero lo suyo y después lo de sus otros perfiles.
const BLOQUES = { suscripcion: InicioSuscripcion, agenda: InicioAgenda, contabilidad: InicioContabilidad, caja: InicioCaja, talonarios: InicioTalonarios,
  atencion: InicioAtencion, modulos: InicioModulos, clero: InicioClero, empresa: InicioEmpresa, soporte: InicioSoporte };
const PARROCO = ['suscripcion', 'agenda', 'contabilidad', 'modulos', 'atencion', 'talonarios', 'caja', 'clero'];
const ORDEN = {
  SUPERADMIN: ['empresa', 'soporte'],
  SOPORTE: ['soporte'],
  PARROCO,
  RESPONSABLE_MOVIMIENTO: PARROCO,
  ADMINISTRADOR: ['agenda', 'modulos', 'atencion', 'contabilidad', 'talonarios', 'caja'],
  CONTADOR: ['suscripcion', 'contabilidad', 'talonarios', 'caja', 'agenda', 'atencion'],
  CONTABILIDAD_EMPRESA: ['contabilidad'],
  SECRETARIA: ['atencion', 'caja', 'talonarios', 'agenda', 'suscripcion'],
  VICARIO: ['agenda', 'clero', 'atencion'],
  DIACONO: ['agenda', 'clero', 'atencion'],
};
const tablero = ref(null);
// Cada módulo muestra sólo sus bloques. El módulo se reconoce por una de sus páginas, no por su número de menú.
// bloques: los que van; filtro: qué parte de cada bloque se muestra.
const TABLEROS = [
  { ruta: '/sacramentos', bloques: ['atencion', 'modulos'], filtro: { atencion: ['SACRAMENTO', 'CERTIFICADO'], modulos: ['sacramentos'] } },
  { ruta: '/misas', bloques: ['agenda', 'atencion', 'modulos'], filtro: { atencion: ['INTENCION'], modulos: ['misas'] } },
  { ruta: '/clero', bloques: ['clero', 'agenda'], filtro: {} },
  { ruta: '/cobros', bloques: ['contabilidad', 'caja', 'talonarios'], filtro: {} },
  { ruta: '/feligreses', bloques: ['atencion', 'modulos'], filtro: { atencion: ['FELIGRES'], modulos: ['feligreses'] } },
  { ruta: '/catequesis', bloques: ['atencion', 'modulos'], filtro: { atencion: ['CATEQUESIS'], modulos: ['catequesis'] } },
  { ruta: '/parroquia/usuarios', bloques: ['suscripcion'], filtro: {} },
];
const { actual, moduloDe } = useModulos();
// Pasos de configuración pendientes que pertenecen al módulo en que se trabaja.
const asistente = useAsistente();
const router = useRouter();
const pendientesModulo = computed(() => (actual.value ? asistente.pendientes.filter((p) => moduloDe(p.ruta)?.nro_menu === actual.value.nro_menu) : []));
const irPaso = (p) => { const ruta = asistente.comenzar(p.clave); if (ruta) router.push(ruta); };
const tableroModulo = computed(() => (actual.value ? TABLEROS.find((t) => actual.value.hijos.some((h) => rutaBase(h.ruta) === t.ruta)) ?? { bloques: [], filtro: {} } : null));
const filtro = computed(() => tableroModulo.value?.filtro ?? {});
const orden = computed(() => {
  const b = tablero.value?.bloques ?? {};
  const primero = ORDEN[tablero.value?.principal] ?? ['agenda', 'atencion', 'caja'];
  // La suscripción vencida o por vencer se avisa en cualquier módulo.
  const permitidos = tableroModulo.value ? new Set([...tableroModulo.value.bloques, 'suscripcion']) : null;
  return [...new Set([...primero, ...Object.keys(BLOQUES)])].filter((k) => b[k] && (!Array.isArray(b[k]) || b[k].length) && (!permitidos || permitidos.has(k)));
});
// Accesos directos: los del módulo; sin módulo, todos.
const accesos = computed(() => (actual.value ? sesion.accesos.filter((a) => moduloDe(a.ruta)?.nro_menu === actual.value.nro_menu) : sesion.accesos));
const otrasOpciones = computed(() => (actual.value ? actual.value.hijos.filter((h) => !accesos.value.some((a) => rutaBase(a.ruta) === rutaBase(h.ruta))) : []));
const tieneEstadisticas = computed(() => sesion.menu.some((m) => m.ruta === '/estadisticas'));
const cargarTablero = async () => {
  try {
    tablero.value = await api.get('/inicio/tablero');
  } catch (e) {
    tablero.value = { bloques: {} };
    toasts.error(e.message);
  }
};

onMounted(() => { ejecutar(() => sesion.cargarInicio()); cargarTablero(); });
watch(() => sesion.idParroquia, () => { tablero.value = null; cargarTablero(); });
</script>
