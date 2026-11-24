<template>
  <!-- Pantalla completa (se abre desde la barra inferior): mosaicos grandes, fáciles de tocar. -->
  <nav class="space-y-6" aria-label="Menú principal">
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

const props = defineProps({
  menu: { type: Array, default: () => [] },
});
defineEmits(['elegir']);

const mosaico = 'flex min-h-24 flex-col items-start justify-between gap-2 rounded-2xl border border-borde bg-superficie p-3 text-sm font-semibold transition hover:bg-hover';

const arbol = computed(() => props.menu
  .filter((m) => !m.nro_menu_padre)
  .map((m) => ({ ...m, hijos: props.menu.filter((h) => h.nro_menu_padre === m.nro_menu && h.ruta) }))
  .filter((m) => m.ruta || m.hijos.length)
  .map((m) => (!m.ruta && m.hijos.length === 1 ? { ...m.hijos[0], hijos: [] } : m)));

const sueltos = computed(() => arbol.value.filter((m) => m.ruta));
const grupos = computed(() => arbol.value.filter((m) => !m.ruta));
</script>
