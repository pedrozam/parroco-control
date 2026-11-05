<template>
  <main class="flex min-h-dvh items-center justify-center px-5 py-10">
    <div class="w-full max-w-md">
      <h1 class="animate-fade-in-up animate-duration-300 text-3xl font-semibold">¿Dónde va a trabajar?</h1>
      <p class="mt-1 text-sm text-suave">Elija la parroquia para esta sesión.</p>
      <ul class="mt-6 space-y-3">
        <li v-for="(p, i) in sesion.parroquias" :key="p.id_parroquia">
          <button
            type="button"
            class="animate-fade-in-up animate-duration-300 flex min-h-16 w-full items-center gap-3 rounded-2xl border border-borde bg-superficie p-4 text-left transition hover:border-acento/60 hover:bg-elevada"
            :style="{ animationDelay: `${i * 50}ms` }"
            @click="elegir(p.id_parroquia)"
          >
            <PcIcono nombre="church" :tamano="24" class="text-acento" />
            <span class="min-w-0 flex-1">
              <span class="block truncate font-semibold">{{ p.nombre }}</span>
              <span class="block truncate text-sm text-suave">{{ p.perfiles.join(', ') }}</span>
            </span>
          </button>
        </li>
        <li v-if="sesion.esEmpresa">
          <button type="button" class="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-borde bg-superficie p-4 text-left transition hover:bg-elevada" @click="elegir(null)">
            <PcIcono nombre="admin_panel_settings" :tamano="24" class="text-acento" />
            <span class="font-semibold">Administración del sistema</span>
          </button>
        </li>
      </ul>
      <RouterLink v-if="sesion.entregasRecibidas" to="/entregas" class="mt-3 flex min-h-16 items-center gap-3 rounded-2xl border border-acento/40 bg-acento/10 p-4">
        <PcIcono nombre="move_down" :tamano="24" class="text-acento" />
        <span class="min-w-0 flex-1 font-semibold">{{ sesion.entregasRecibidas === 1 ? 'Le entregan una parroquia' : `Le entregan ${sesion.entregasRecibidas} parroquias` }}</span>
        <PcIcono nombre="chevron_right" class="text-suave" />
      </RouterLink>
      <PcEmptyState v-else-if="!sesion.parroquias.length && !sesion.esEmpresa" class="mt-6" icono="church" titulo="Su usuario no tiene parroquias asignadas" />
      <PcBoton variante="fantasma" bloque class="mt-4" icono="logout" @click="salir">Cerrar sesión</PcBoton>
    </div>
  </main>
</template>

<script setup>
import { onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useSesion } from '@/stores/sesion';

const sesion = useSesion();
const router = useRouter();

onMounted(() => sesion.cargarInicio().catch(() => {}));

const elegir = (id) => {
  sesion.elegirParroquia(id);
  router.push('/inicio');
};

const salir = async () => {
  await sesion.salir();
  router.push('/login');
};
</script>
