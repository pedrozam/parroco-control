<template>
  <template v-for="grupo in arbol" :key="grupo.nro_menu">
    <RouterLink v-if="grupo.ruta" :to="grupo.ruta" :class="enlace" active-class="!bg-acento/10 !text-acento">
      <PcIcono :nombre="grupo.icono" />
      {{ grupo.nombre }}
    </RouterLink>
    <div v-else class="pt-4">
      <p class="px-3 pb-1 text-xs font-medium tracking-wide text-suave uppercase">{{ grupo.nombre }}</p>
      <RouterLink v-for="h in grupo.hijos" :key="h.nro_menu" :to="h.ruta" :class="enlace" active-class="!bg-acento/10 !text-acento">
        <PcIcono :nombre="h.icono" />
        {{ h.nombre }}
      </RouterLink>
    </div>
  </template>
</template>

<script setup>
// El menú llega de workflow.f_menu_usuario; aquí sólo se arma el árbol.
import { computed } from 'vue';

const props = defineProps({ menu: { type: Array, default: () => [] } });

const enlace = 'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-suave transition hover:bg-hover hover:text-texto';

// Los enlaces directos van primero: un enlace ubicado después de un grupo parecería parte de él.
const arbol = computed(() => {
  const raiz = props.menu
    .filter((m) => !m.nro_menu_padre)
    .map((m) => ({ ...m, hijos: props.menu.filter((h) => h.nro_menu_padre === m.nro_menu) }));
  return [...raiz.filter((m) => m.ruta), ...raiz.filter((m) => !m.ruta)];
});
</script>
