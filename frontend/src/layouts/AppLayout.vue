<template>
  <div class="flex min-h-dvh flex-col print:block">
    <header class="sticky top-0 z-30 border-b border-borde bg-fondo/90 pt-[env(safe-area-inset-top)] backdrop-blur print:hidden">
      <div class="mx-auto flex min-h-16 max-w-[96rem] items-center gap-3 px-4 sm:px-6">
        <RouterLink to="/inicio" class="shrink-0" aria-label="Ir al inicio"><PcLogo :letras="false" /></RouterLink>
        <!-- Logotipo del módulo en que se trabaja: un toque lo cambia. -->
        <button v-if="actual" type="button" class="flex min-h-11 min-w-0 shrink items-center gap-2 rounded-xl border border-acento/40 bg-acento/10 py-1 pr-2 pl-1 text-left transition hover:bg-acento/20"
                :title="varios ? 'Cambiar de módulo' : actual.nombre" :aria-label="varios ? `Módulo ${actual.nombre}. Cambiar de módulo` : `Módulo ${actual.nombre}`" @click="abrirMenu(varios)">
          <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-acento text-sobre-acento"><PcIcono :nombre="actual.icono" :tamano="22" /></span>
          <span class="hidden max-w-40 truncate text-sm font-semibold sm:block">{{ actual.nombre }}</span>
          <PcIcono v-if="varios" nombre="unfold_more" :tamano="18" class="shrink-0 text-acento" />
        </button>
        <div class="min-w-0 flex-1 sm:text-right">
          <button
            v-if="sesion.parroquias.length > 1 || sesion.esEmpresa"
            type="button"
            class="flex max-w-full items-center gap-1 rounded-lg py-1 text-left hover:text-acento sm:ml-auto"
            @click="cambiarParroquia"
          >
            <span class="truncate text-sm font-semibold">{{ tituloAmbito }}</span>
            <PcIcono nombre="swap_horiz" :tamano="18" class="shrink-0" />
          </button>
          <p v-else class="truncate text-sm font-semibold">{{ tituloAmbito }}</p>
          <RouterLink to="/mi-cuenta" class="block truncate text-xs text-suave hover:text-acento" title="Mi cuenta">{{ sesion.usuario?.nombre }}</RouterLink>
        </div>
        <PcAvisosCampana />
        <PcThemeToggle />
        <button type="button" class="flex size-11 shrink-0 items-center justify-center rounded-xl text-suave hover:bg-hover hover:text-texto" aria-label="Cerrar sesión" @click="cerrar">
          <PcIcono nombre="logout" />
        </button>
      </div>
    </header>

    <div v-if="aviso" class="border-b print:hidden" :class="aviso.tono === 'peligro' ? 'border-peligro/30 bg-peligro/10' : 'border-alerta/30 bg-alerta/10'" role="status">
      <div class="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm sm:px-6">
        <PcIcono :nombre="aviso.tono === 'peligro' ? 'lock' : 'schedule'" :tamano="18" :class="aviso.tono === 'peligro' ? 'text-peligro' : 'text-alerta'" />
        <span class="min-w-0 flex-1">{{ textoAviso }}</span>
        <RouterLink v-if="aviso.titular && route.path !== '/parroquia/suscripcion'" to="/parroquia/suscripcion" class="font-semibold text-acento hover:underline">Ver suscripción</RouterLink>
      </div>
    </div>

    <div v-if="avisoLicencia" class="border-b print:hidden" :class="avisoLicencia.tono === 'peligro' ? 'border-peligro/30 bg-peligro/10' : 'border-alerta/30 bg-alerta/10'" role="status">
      <div class="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm sm:px-6">
        <PcIcono nombre="dns" :tamano="18" :class="avisoLicencia.tono === 'peligro' ? 'text-peligro' : 'text-alerta'" />
        <span class="min-w-0 flex-1">{{ avisoLicencia.texto }}</span>
        <RouterLink v-if="route.path !== '/licencia'" to="/licencia" class="font-semibold text-acento hover:underline">Ver licencia</RouterLink>
      </div>
    </div>

    <!-- El espacio de abajo queda reservado para la barra: el contenido nunca pasa por debajo de ella. -->
    <main class="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 lg:pt-8 print:p-0">
      <RouterView :key="sesion.idParroquia ?? 'empresa'" />
    </main>

    <!-- En todas las pantallas, los accesos más usados y el menú completo van en la barra inferior: al alcance del pulgar
         y sin chocar con el logo ni con el contenido. Desde la tableta caben más accesos. -->
    <nav class="fixed inset-x-0 bottom-0 z-30 border-t border-borde bg-superficie/95 pb-[env(safe-area-inset-bottom)] backdrop-blur print:hidden" aria-label="Navegación principal">
      <div class="mx-auto flex max-w-3xl">
        <RouterLink
          v-for="(m, i) in rapidos"
          :key="m.nro_menu"
          :to="m.ruta"
          class="min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[11px] text-suave transition hover:text-texto sm:text-xs"
          :class="i < MAXIMO_RAPIDOS_CELULAR ? 'flex' : 'hidden md:flex'"
          active-class="!text-acento"
        >
          <PcIcono :nombre="m.icono" :tamano="22" />
          <span class="max-w-full truncate">{{ m.nombre }}</span>
        </RouterLink>
        <button type="button" class="flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-acento sm:text-xs" :aria-expanded="menuAbierto" @click="abrirMenu(false)">
          <PcIcono nombre="apps" :tamano="24" />
          <span>Menú</span>
        </button>
      </div>
    </nav>

    <!-- Menú a pantalla completa -->
    <div v-if="menuAbierto" class="animate-fade-in animate-duration-150 fixed inset-0 z-40 overflow-y-auto bg-fondo pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]" role="dialog" aria-modal="true" aria-label="Menú" @keydown.esc="menuAbierto = false">
      <div class="sticky top-0 z-10 border-b border-borde bg-fondo">
        <div class="mx-auto flex min-h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <PcLogo />
          <button ref="botonCerrar" type="button" class="flex size-11 items-center justify-center rounded-xl hover:bg-hover" aria-label="Cerrar menú" @click="menuAbierto = false">
            <PcIcono nombre="close" />
          </button>
        </div>
      </div>
      <div class="mx-auto max-w-6xl px-4 py-5 sm:px-6">
        <AppMenu :modulos="modulos" :actual="actual" :varios="varios" :sueltos="sueltos" :ayuda="ayuda" :eligiendo="eligiendo"
                 @elegir="menuAbierto = false" @elegir-modulo="elegirModulo" @cambiar-modulo="eligiendo = true" @ver-opciones="eligiendo = false" @personalizar="abrirPersonalizar" />
      </div>
    </div>

    <!-- Asistente de configuración del párroco -->
    <PcAsistente />

    <!-- Accesos de la barra inferior para este módulo -->
    <PcDialog v-model="personalizando" titulo="Barra de accesos" :descripcion="actual ? `Módulo ${actual.nombre}` : 'Accesos generales'" formulario>
      <p class="mb-3 text-sm text-suave">Elija hasta {{ MAXIMO_RAPIDOS }} opciones para la barra de abajo, en el orden en que quiere verlas. En el celular caben las {{ MAXIMO_RAPIDOS_CELULAR }} primeras.</p>
      <ol v-if="elegidos.length" class="mb-4 space-y-1">
        <li v-for="(m, i) in elegidos" :key="m.nro_menu" class="flex items-center gap-2 rounded-xl border border-acento/40 bg-acento/5 px-2 py-1 text-sm">
          <span class="w-5 text-center text-xs text-suave">{{ i + 1 }}</span><PcIcono :nombre="m.icono" :tamano="20" class="text-acento" /><span class="min-w-0 flex-1 truncate">{{ m.nombre }}</span>
          <button type="button" class="flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover disabled:opacity-30" :disabled="i === 0" :aria-label="`Subir ${m.nombre}`" @click="moverElegido(i, -1)"><PcIcono nombre="arrow_upward" :tamano="18" /></button>
          <button type="button" class="flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover disabled:opacity-30" :disabled="i === elegidos.length - 1" :aria-label="`Bajar ${m.nombre}`" @click="moverElegido(i, 1)"><PcIcono nombre="arrow_downward" :tamano="18" /></button>
          <button type="button" class="flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar ${m.nombre}`" @click="alternar(m)"><PcIcono nombre="close" :tamano="18" /></button>
        </li>
      </ol>
      <ul class="grid gap-1 sm:grid-cols-2">
        <li v-for="m in disponibles" :key="m.nro_menu">
          <label class="flex min-h-11 items-center gap-3 rounded-xl px-2 text-sm hover:bg-hover">
            <input type="checkbox" class="size-5 accent-acento" :checked="seleccion.includes(m.nro_menu)" :disabled="!seleccion.includes(m.nro_menu) && seleccion.length >= MAXIMO_RAPIDOS" @change="alternar(m)" />
            <PcIcono :nombre="m.icono" :tamano="20" class="text-suave" />{{ m.nombre }}
          </label>
        </li>
      </ul>
      <template #pie>
        <PcBotonLimpiar class="sm:mr-auto" @click="seleccion = []" />
        <PcBoton variante="secundario" @click="personalizando = false">Cancelar</PcBoton>
        <PcBoton :cargando="guardandoBarra" @click="guardarBarra">{{ seleccion.length ? 'Guardar' : 'Usar los de siempre' }}</PcBoton>
      </template>
    </PcDialog>
  </div>
</template>

<script setup>
import { useInstalacion } from '@/composables/useInstalacion';
import { useModulos } from '@/composables/useModulos';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useSesion } from '@/stores/sesion';
import { useAsistente } from '@/stores/asistente';
import { useToasts } from '@/stores/toasts';
import AppMenu from './AppMenu.vue';

const sesion = useSesion();
const toasts = useToasts();
const { aviso: avisoLicencia } = useInstalacion();
const router = useRouter();
const route = useRoute();
const menuAbierto = ref(false);
const botonCerrar = ref(null);

// En el celular caben tres accesos y el menú; desde la tableta, cinco. Los accesos son los del módulo en que se trabaja:
// los que eligió el usuario o, si no eligió, el Inicio y las primeras opciones del módulo.
const MAXIMO_RAPIDOS_CELULAR = 3;
const { modulos, actual, varios, debeElegir, elegir, sueltos, ayuda, area, disponibles, rapidos, MAXIMO_RAPIDOS } = useModulos();

const eligiendo = ref(false);
const abrirMenu = (elegirModulo) => { eligiendo.value = elegirModulo; menuAbierto.value = true; };
// Al elegir un módulo se abre su Inicio (su tablero), no la lista de opciones. Desde el buscador, en cambio, se va a la
// opción buscada y el módulo cambia de paso.
const elegirModulo = (nro, alInicio = false) => {
  elegir(nro);
  eligiendo.value = false;
  if (!alInicio) return;
  menuAbierto.value = false;
  if (route.path !== '/inicio') router.push('/inicio');
  else window.scrollTo({ top: 0 });
};
// Quien tiene varios módulos y todavía no eligió uno en este equipo lo elige al entrar.
// Si se abre la bienvenida del asistente de configuración, el selector espera a que se cierre.
const asistente = useAsistente();
watch([debeElegir, () => asistente.bienvenida, () => asistente.guia], ([v, bienvenida, guia]) => {
  if (v && !bienvenida && !guia && !menuAbierto.value) abrirMenu(true);
}, { immediate: true });

const personalizando = ref(false);
const guardandoBarra = ref(false);
const seleccion = ref([]);
const elegidos = computed(() => seleccion.value.map((n) => disponibles.value.find((m) => m.nro_menu === n)).filter(Boolean));
const abrirPersonalizar = () => {
  seleccion.value = rapidos.value.map((m) => m.nro_menu);
  menuAbierto.value = false;
  personalizando.value = true;
};
const alternar = (m) => {
  const i = seleccion.value.indexOf(m.nro_menu);
  if (i >= 0) seleccion.value.splice(i, 1);
  else if (seleccion.value.length < MAXIMO_RAPIDOS) seleccion.value.push(m.nro_menu);
};
const moverElegido = (i, d) => {
  const x = [...seleccion.value];
  [x[i], x[i + d]] = [x[i + d], x[i]];
  seleccion.value = x;
};
const guardarBarra = async () => {
  guardandoBarra.value = true;
  try {
    // El acceso virtual de la contabilidad de la empresa no está en el menú de la base.
    const { mensaje } = await api.post('/inicio/barra', { area: area.value, menus: seleccion.value.filter((n) => n > 0) });
    await sesion.cargarInicio();
    toasts.exito(mensaje);
    personalizando.value = false;
  } catch (e) {
    toasts.error(e.message);
  } finally {
    guardandoBarra.value = false;
  }
};

// Aviso de la suscripción de la parroquia: por vencer, en días de gracia, sólo consulta o suspendida.
const aviso = computed(() => sesion.avisoSuscripcion);
const textoAviso = computed(() => {
  const a = aviso.value;
  const fecha = (v) => String(v).slice(0, 10).split('-').reverse().join('/');
  if (a.estado === 'SUSPENDIDA' && a.parroquia) return 'La parroquia está suspendida: puede consultar, pero no registrar ni cambiar datos.';
  if (a.estado === 'SUSPENDIDA') return 'La suscripción está suspendida: puede consultar, pero no registrar ni cambiar datos.';
  if (a.estado === 'SOLO_CONSULTA') return `La suscripción venció el ${fecha(a.vence)}: puede consultar, pero no registrar ni cambiar datos hasta renovarla.`;
  if (a.estado === 'EN_GRACIA') return `La suscripción venció el ${fecha(a.vence)}. Puede seguir trabajando hasta el ${fecha(a.gracia_hasta)}; después quedará en sólo consulta.`;
  const cuando = a.dias === 0 ? 'hoy' : a.dias === 1 ? 'mañana' : `en ${a.dias} días, el ${fecha(a.vence)}`;
  return `${a.prueba ? 'El uso gratis' : 'La suscripción'} vence ${cuando}.`;
});

const tituloAmbito = computed(() => sesion.parroquia?.nombre ?? (sesion.esEmpresa ? 'Administración del sistema' : 'Párroco Control'));

const cargar = () => sesion.cargarInicio().catch((e) => toasts.error(e.message));

const cambiarParroquia = () => router.push('/elegir-parroquia');

const cerrar = async () => {
  router.push(await sesion.salir());
};

onMounted(cargar);
watch(() => sesion.idParroquia, cargar);
watch(menuAbierto, async (abierto) => {
  document.body.style.overflow = abierto ? 'hidden' : '';
  if (!abierto) eligiendo.value = false;
  if (abierto) {
    await nextTick();
    botonCerrar.value?.focus();
  }
});
</script>
