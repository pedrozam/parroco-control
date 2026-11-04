<template>
  <div class="flex min-h-dvh flex-col print:block">
    <header class="sticky top-0 z-30 border-b border-borde bg-fondo/90 pt-[env(safe-area-inset-top)] backdrop-blur print:hidden">
      <div class="mx-auto flex min-h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
        <RouterLink to="/inicio" class="shrink-0" aria-label="Ir al inicio"><PcLogo :letras="false" /></RouterLink>
        <AppMenu :menu="sesion.menu" class="hidden flex-1 lg:flex" />
        <div class="min-w-0 flex-1 lg:max-w-56 lg:flex-none lg:text-right">
          <button
            v-if="sesion.parroquias.length > 1 || sesion.esEmpresa"
            type="button"
            class="flex max-w-full items-center gap-1 rounded-lg py-1 text-left hover:text-acento lg:ml-auto"
            @click="cambiarParroquia"
          >
            <span class="truncate text-sm font-semibold">{{ tituloAmbito }}</span>
            <PcIcono nombre="swap_horiz" :tamano="18" class="shrink-0" />
          </button>
          <p v-else class="truncate text-sm font-semibold">{{ tituloAmbito }}</p>
          <p class="truncate text-xs text-suave">{{ sesion.usuario?.nombre }}</p>
        </div>
        <PcThemeToggle />
        <button type="button" class="flex size-11 shrink-0 items-center justify-center rounded-xl text-suave hover:bg-hover hover:text-texto" aria-label="Cerrar sesión" @click="cerrar">
          <PcIcono nombre="logout" />
        </button>
      </div>
    </header>

    <main class="mx-auto w-full max-w-7xl flex-1 px-4 py-6 pb-28 sm:px-6 lg:py-8 lg:pb-8">
      <RouterView :key="sesion.idParroquia ?? 'empresa'" />
    </main>

    <!-- En el celular, los accesos más usados y el menú completo quedan al alcance del pulgar. -->
    <nav class="fixed inset-x-0 bottom-0 z-30 flex border-t border-borde bg-superficie/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden print:hidden" aria-label="Navegación principal">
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
    <div v-if="menuAbierto" class="animate-fade-in animate-duration-150 fixed inset-0 z-40 overflow-y-auto bg-fondo pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] lg:hidden" role="dialog" aria-modal="true" aria-label="Menú" @keydown.esc="menuAbierto = false">
      <div class="sticky top-0 z-10 flex min-h-16 items-center justify-between border-b border-borde bg-fondo px-4">
        <PcLogo />
        <button ref="botonCerrar" type="button" class="flex size-11 items-center justify-center rounded-xl hover:bg-hover" aria-label="Cerrar menú" @click="menuAbierto = false">
          <PcIcono nombre="close" />
        </button>
      </div>
      <div class="px-4 py-5">
        <AppMenu :menu="sesion.menu" modo="completo" @elegir="menuAbierto = false" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';
import AppMenu from './AppMenu.vue';

const sesion = useSesion();
const toasts = useToasts();
const router = useRouter();
const menuAbierto = ref(false);
const botonCerrar = ref(null);

const MAXIMO_RAPIDOS = 3;
// En la barra del celular van primero los enlaces directos y luego las opciones de cada grupo.
const rapidos = computed(() => {
  const conRuta = sesion.menu.filter((m) => m.ruta);
  return [...conRuta.filter((m) => !m.nro_menu_padre), ...conRuta.filter((m) => m.nro_menu_padre)].slice(0, MAXIMO_RAPIDOS);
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
