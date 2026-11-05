<template>
  <!-- Barra superior: enlaces directos y grupos que se despliegan. -->
  <nav v-if="modo === 'barra'" class="flex min-w-0 items-center gap-0.5" aria-label="Menú principal">
    <!-- Inicio no va en la barra: el logo ya lleva ahí y el espacio es justo. -->
    <template v-for="g in arbol.filter((x) => x.ruta !== '/inicio')" :key="g.nro_menu">
      <RouterLink v-if="g.ruta" :to="g.ruta" :class="enlaceBarra" active-class="!bg-acento/15 !text-acento">{{ g.nombre }}</RouterLink>
      <DropdownMenuRoot v-else :modal="false">
        <DropdownMenuTrigger :class="[enlaceBarra, grupoActivo(g) && '!bg-acento/15 !text-acento']">
          {{ g.nombre }}<PcIcono nombre="expand_more" :tamano="18" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent :side-offset="8" align="start" class="animate-fade-in animate-duration-150 z-40 grid max-h-[80dvh] w-[34rem] max-w-[95vw] grid-cols-2 gap-1 overflow-y-auto rounded-2xl border border-borde bg-superficie p-2 shadow-2xl">
            <DropdownMenuItem v-for="h in g.hijos" :key="h.nro_menu" as-child>
              <RouterLink :to="h.ruta" class="flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-medium outline-none hover:bg-hover focus:bg-hover" active-class="text-acento">
                <PcIcono :nombre="h.icono" class="text-acento" />{{ h.nombre }}
              </RouterLink>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </template>
  </nav>

  <!-- Pantalla completa: mosaicos grandes, fáciles de tocar. -->
  <nav v-else class="space-y-6" aria-label="Menú principal">
    <div v-if="sueltos.length" class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      <RouterLink v-for="m in sueltos" :key="m.nro_menu" :to="m.ruta" :class="mosaico" active-class="!border-acento !text-acento" @click="$emit('elegir')">
        <PcIcono :nombre="m.icono" :tamano="28" class="text-acento" />{{ m.nombre }}
      </RouterLink>
    </div>
    <section v-for="g in grupos" :key="g.nro_menu">
      <h2 class="mb-2 text-xs font-semibold tracking-wide text-suave uppercase">{{ g.nombre }}</h2>
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <RouterLink v-for="h in g.hijos" :key="h.nro_menu" :to="h.ruta" :class="mosaico" active-class="!border-acento !text-acento" @click="$emit('elegir')">
          <PcIcono :nombre="h.icono" :tamano="28" class="text-acento" />{{ h.nombre }}
        </RouterLink>
      </div>
    </section>
  </nav>
</template>

<script setup>
// El menú llega de workflow.f_menu_usuario; aquí sólo se arma el árbol. Un grupo con una sola opción
// se muestra como enlace directo, porque desplegar una lista de uno sólo agrega un toque.
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui';

const props = defineProps({
  menu: { type: Array, default: () => [] },
  modo: { type: String, default: 'barra' },
});
defineEmits(['elegir']);

const route = useRoute();

const enlaceBarra = 'inline-flex min-h-10 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-sm font-medium text-suave outline-none transition hover:bg-hover hover:text-texto focus-visible:ring-2 focus-visible:ring-acento';
const mosaico = 'flex min-h-24 flex-col items-start justify-between gap-2 rounded-2xl border border-borde bg-superficie p-3 text-sm font-semibold transition hover:bg-hover';

const arbol = computed(() => props.menu
  .filter((m) => !m.nro_menu_padre)
  .map((m) => ({ ...m, hijos: props.menu.filter((h) => h.nro_menu_padre === m.nro_menu && h.ruta) }))
  .filter((m) => m.ruta || m.hijos.length)
  .map((m) => (!m.ruta && m.hijos.length === 1 ? { ...m.hijos[0], hijos: [] } : m)));

const sueltos = computed(() => arbol.value.filter((m) => m.ruta));
const grupos = computed(() => arbol.value.filter((m) => !m.ruta));
const grupoActivo = (g) => g.hijos.some((h) => route.path.startsWith(h.ruta));
</script>
