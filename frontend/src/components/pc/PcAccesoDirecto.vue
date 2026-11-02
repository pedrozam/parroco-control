<template>
  <RouterLink
    :to="acceso.ruta"
    class="group animate-fade-in-up animate-duration-300 flex min-h-28 flex-col justify-between rounded-2xl border border-borde bg-superficie p-4 transition hover:-translate-y-0.5 hover:border-acento/60 hover:bg-elevada active:scale-[0.99] sm:p-5"
    :style="{ animationDelay: `${indice * 50}ms` }"
  >
    <span class="flex items-start justify-between gap-3">
      <span class="flex size-11 items-center justify-center rounded-xl bg-acento/10 text-acento transition group-hover:bg-acento/20">
        <PcIcono :nombre="acceso.icono" :tamano="24" />
      </span>
      <span v-if="acceso.pendientes !== null" class="text-right">
        <span class="block font-titulo text-2xl leading-none font-semibold">{{ acceso.pendientes }}</span>
        <span class="text-xs text-suave">{{ acceso.etiqueta_contador }}</span>
      </span>
    </span>
    <span class="mt-4 block">
      <span class="block font-semibold">{{ acceso.titulo }}</span>
      <span class="mt-0.5 block text-sm text-suave">{{ acceso.descripcion }}</span>
    </span>
  </RouterLink>
</template>

<script setup>
defineProps({
  acceso: { type: Object, required: true },
  indice: { type: Number, default: 0 },
});
</script>
