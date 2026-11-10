<template>
  <div class="flex min-h-dvh flex-col print:block">
    <header class="sticky top-0 z-30 border-b border-borde bg-fondo/90 pt-[env(safe-area-inset-top)] backdrop-blur print:hidden">
      <div class="mx-auto flex min-h-16 max-w-[96rem] items-center gap-3 px-4 sm:px-6">
        <RouterLink to="/inicio" class="shrink-0" aria-label="Ir al inicio"><PcLogo :letras="false" /></RouterLink>
        <AppMenu :menu="menu" class="hidden flex-1 xl:flex" />
        <div class="min-w-0 flex-1 xl:max-w-44 xl:flex-none xl:text-right">
          <button
            v-if="sesion.parroquias.length > 1 || sesion.esEmpresa"
            type="button"
            class="flex max-w-full items-center gap-1 rounded-lg py-1 text-left hover:text-acento xl:ml-auto"
            @click="cambiarParroquia"
          >
            <span class="truncate text-sm font-semibold">{{ tituloAmbito }}</span>
            <PcIcono nombre="swap_horiz" :tamano="18" class="shrink-0" />
          </button>
          <p v-else class="truncate text-sm font-semibold">{{ tituloAmbito }}</p>
          <RouterLink to="/mi-cuenta" class="block truncate text-xs text-suave hover:text-acento" title="Mi cuenta">{{ sesion.usuario?.nombre }}</RouterLink>
        </div>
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

    <main class="mx-auto w-full max-w-7xl flex-1 px-4 py-6 pb-28 sm:px-6 lg:py-8 xl:pb-8">
      <RouterView :key="sesion.idParroquia ?? 'empresa'" />
    </main>

    <!-- En el celular, los accesos más usados y el menú completo quedan al alcance del pulgar. -->
    <nav class="fixed inset-x-0 bottom-0 z-30 flex border-t border-borde bg-superficie/95 pb-[env(safe-area-inset-bottom)] backdrop-blur xl:hidden print:hidden" aria-label="Navegación principal">
      <RouterLink
        v-for="m in rapidos"
        :key="m.nro_menu"
        :to="m.ruta"
        class="flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[11px] text-suave"
        active-class="!text-acento"
      >
        <PcIcono :nombre="m.icono" :tamano="22" />
        <span class="max-w-full truncate">{{ m.nombre }}</span>
      </RouterLink>
      <button type="button" class="flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-acento" :aria-expanded="menuAbierto" @click="menuAbierto = true">
        <PcIcono nombre="apps" :tamano="24" />
        <span>Menú</span>
      </button>
    </nav>

    <!-- Menú a pantalla completa -->
    <div v-if="menuAbierto" class="animate-fade-in animate-duration-150 fixed inset-0 z-40 overflow-y-auto bg-fondo pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] xl:hidden" role="dialog" aria-modal="true" aria-label="Menú" @keydown.esc="menuAbierto = false">
      <div class="sticky top-0 z-10 flex min-h-16 items-center justify-between border-b border-borde bg-fondo px-4">
        <PcLogo />
        <button ref="botonCerrar" type="button" class="flex size-11 items-center justify-center rounded-xl hover:bg-hover" aria-label="Cerrar menú" @click="menuAbierto = false">
          <PcIcono nombre="close" />
        </button>
      </div>
      <div class="px-4 py-5">
        <AppMenu :menu="menu" modo="completo" @elegir="menuAbierto = false" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { useInstalacion } from '@/composables/useInstalacion';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';
import AppMenu from './AppMenu.vue';

const sesion = useSesion();
const toasts = useToasts();
const { aviso: avisoLicencia } = useInstalacion();
const router = useRouter();
const route = useRoute();
const menuAbierto = ref(false);
const botonCerrar = ref(null);

// En la administración del sistema, quien entra a la contabilidad de la empresa la tiene a un toque. Va antes de
// Ayuda y soporte, que cierra la barra.
const menu = computed(() => {
  if (sesion.idParroquia || !sesion.parroquias.some((p) => p.tipo === 'EMPRESA')) return sesion.menu;
  const contabilidad = { nro_menu: -1, nro_menu_padre: null, nombre: 'Contabilidad', ruta: '/contabilidad-empresa', icono: 'account_balance' };
  const i = sesion.menu.findIndex((m) => m.ruta === '/ayuda');
  return i < 0 ? [...sesion.menu, contabilidad] : [...sesion.menu.slice(0, i), contabilidad, ...sesion.menu.slice(i)];
});

const MAXIMO_RAPIDOS = 3;
// En la barra del celular van primero los enlaces directos y luego las opciones de cada grupo.
const rapidos = computed(() => {
  const conRuta = menu.value.filter((m) => m.ruta);
  return [...conRuta.filter((m) => !m.nro_menu_padre), ...conRuta.filter((m) => m.nro_menu_padre)].slice(0, MAXIMO_RAPIDOS);
});

// Aviso de la suscripción de la parroquia: por vencer, en días de gracia, sólo consulta o suspendida.
const aviso = computed(() => sesion.avisoSuscripcion);
const textoAviso = computed(() => {
  const a = aviso.value;
  const fecha = (v) => String(v).slice(0, 10).split('-').reverse().join('/');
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
  await sesion.salir();
  router.push('/login');
};

onMounted(cargar);
watch(() => sesion.idParroquia, cargar);
watch(menuAbierto, async (abierto) => {
  document.body.style.overflow = abierto ? 'hidden' : '';
  if (abierto) {
    await nextTick();
    botonCerrar.value?.focus();
  }
});
</script>
