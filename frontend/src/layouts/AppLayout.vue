<template>
  <div class="min-h-dvh lg:grid lg:grid-cols-[17rem_1fr] print:block">
    <!-- Barra lateral en pantallas grandes -->
    <aside class="print:hidden sticky top-0 hidden h-dvh flex-col border-r border-borde bg-superficie lg:flex">
      <RouterLink to="/inicio" class="px-5 py-5" aria-label="Ir al inicio"><PcLogo /></RouterLink>
      <nav class="flex-1 space-y-1 overflow-y-auto px-3 pb-4" aria-label="Menú principal">
        <AppMenu :menu="sesion.menu" />
      </nav>
    </aside>

    <div class="flex min-h-dvh min-w-0 flex-col">
      <header class="print:hidden sticky top-0 z-30 flex min-h-16 items-center gap-2 border-b border-borde bg-fondo/85 px-4 pt-[env(safe-area-inset-top)] backdrop-blur sm:px-6">
        <div class="min-w-0 flex-1">
          <button
            v-if="sesion.parroquias.length > 1 || sesion.esEmpresa"
            type="button"
            class="flex max-w-full items-center gap-1 rounded-lg py-1 text-left hover:text-acento"
            @click="cambiarParroquia"
          >
            <span class="truncate font-semibold">{{ tituloAmbito }}</span>
            <PcIcono nombre="swap_horiz" :tamano="18" class="shrink-0" />
          </button>
          <p v-else class="truncate font-semibold">{{ tituloAmbito }}</p>
          <p class="truncate text-xs text-suave">{{ sesion.usuario?.nombre }}</p>
        </div>
        <PcThemeToggle />
        <button type="button" class="flex size-11 items-center justify-center rounded-xl text-suave hover:bg-hover hover:text-texto" aria-label="Cerrar sesión" @click="cerrar">
          <PcIcono nombre="logout" />
        </button>
      </header>

      <main class="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-28 sm:px-6 lg:py-8 lg:pb-8">
        <RouterView :key="sesion.idParroquia ?? 'empresa'" />
      </main>
    </div>

    <!-- Navegación inferior en celular -->
    <nav class="print:hidden fixed inset-x-0 bottom-0 z-30 flex border-t border-borde bg-superficie/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Navegación principal">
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
      <button v-if="sobrantes.length" type="button" class="flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] text-suave" @click="masAbierto = true">
        <PcIcono nombre="menu" :tamano="22" />
        <span>Más</span>
      </button>
    </nav>

    <PcDialog v-model="masAbierto" titulo="Menú">
      <nav class="space-y-1" aria-label="Más opciones" @click="masAbierto = false">
        <AppMenu :menu="sesion.menu" />
      </nav>
    </PcDialog>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';
import AppMenu from './AppMenu.vue';

const sesion = useSesion();
const toasts = useToasts();
const router = useRouter();
const masAbierto = ref(false);

const MAXIMO_RAPIDOS = 3;
// En la barra del celular van primero las opciones principales, no las de configuración.
const hojas = computed(() => {
  const conRuta = sesion.menu.filter((m) => m.ruta);
  return [...conRuta.filter((m) => !m.nro_menu_padre), ...conRuta.filter((m) => m.nro_menu_padre)];
});
const rapidos = computed(() => hojas.value.slice(0, MAXIMO_RAPIDOS));
const sobrantes = computed(() => hojas.value.slice(MAXIMO_RAPIDOS));

const tituloAmbito = computed(() => sesion.parroquia?.nombre ?? (sesion.esEmpresa ? 'Administración del sistema' : 'Párroco Control'));

const cargar = () => sesion.cargarInicio().catch((e) => toasts.error(e.message));

const cambiarParroquia = () => router.push('/elegir-parroquia');

const cerrar = async () => {
  await sesion.salir();
  router.push('/login');
};

onMounted(cargar);
watch(() => sesion.idParroquia, cargar);
</script>
