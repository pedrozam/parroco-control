<template>
  <!-- Pantalla completa (se abre desde la barra inferior): mosaicos grandes, fáciles de tocar. -->
  <nav class="space-y-6" aria-label="Menú principal">
    <!-- ---------------------------------------------------------------- elegir módulo -->
    <template v-if="eligiendo">
      <div>
        <h2 class="font-titulo text-xl font-semibold">¿En qué módulo va a trabajar?</h2>
        <p class="text-sm text-suave">El menú y la barra de abajo muestran sólo las opciones del módulo elegido. Puede cambiarlo cuando quiera desde el menú.</p>
      </div>
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" role="radiogroup" aria-label="Módulos">
        <button v-for="m in modulos" :key="m.nro_menu" type="button" role="radio" :aria-checked="actual?.nro_menu === m.nro_menu"
                class="flex min-h-28 flex-col items-start justify-between gap-2 rounded-2xl border p-3 text-left transition hover:bg-hover"
                :class="actual?.nro_menu === m.nro_menu ? 'border-acento bg-acento/10' : 'border-borde bg-superficie'" @click="$emit('elegir-modulo', m.nro_menu)">
          <span class="flex size-12 items-center justify-center rounded-xl bg-acento/15 text-acento"><PcIcono :nombre="m.icono" :tamano="28" /></span>
          <span><span class="block font-semibold">{{ m.nombre }}</span><span class="block text-xs text-suave">{{ m.hijos.length === 1 ? '1 opción' : `${m.hijos.length} opciones` }}</span></span>
        </button>
      </div>
      <div v-if="actual" class="flex justify-end"><PcBoton variante="secundario" icono="arrow_back" @click="$emit('ver-opciones')">Volver a {{ actual.nombre }}</PcBoton></div>
    </template>

    <!-- ---------------------------------------------------------------- opciones del módulo -->
    <template v-else>
      <div v-if="actual" class="flex flex-wrap items-center gap-3 rounded-2xl border border-acento/40 bg-acento/5 p-3">
        <span class="flex size-12 shrink-0 items-center justify-center rounded-xl bg-acento text-sobre-acento"><PcIcono :nombre="actual.icono" :tamano="28" /></span>
        <span class="min-w-0 flex-1"><span class="block text-xs text-suave">Módulo</span><span class="block truncate font-titulo text-lg font-semibold">{{ actual.nombre }}</span></span>
        <PcBoton v-if="varios" variante="secundario" icono="swap_horiz" @click="$emit('cambiar-modulo')">Cambiar de módulo</PcBoton>
      </div>
      <div v-if="actual" class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <RouterLink v-for="h in actual.hijos" :key="h.nro_menu" :to="h.ruta" :class="mosaico" active-class="!border-acento !text-acento" @click="$emit('elegir')">
          <PcIcono :nombre="h.icono" :tamano="28" class="text-acento" />{{ h.nombre }}
        </RouterLink>
      </div>

      <section v-if="sueltos.length">
        <h2 class="mb-2 text-xs font-semibold tracking-wide text-suave uppercase">General</h2>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <RouterLink v-for="m in sueltos" :key="m.nro_menu" :to="m.ruta" :class="mosaico" active-class="!border-acento !text-acento" @click="$emit('elegir')">
            <PcIcono :nombre="m.icono" :tamano="28" class="text-acento" />{{ m.nombre }}
          </RouterLink>
        </div>
      </section>
      <section v-for="g in ayuda" :key="g.nro_menu">
        <h2 class="mb-2 text-xs font-semibold tracking-wide text-suave uppercase">{{ g.nombre }}</h2>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <RouterLink v-for="h in g.hijos" :key="h.nro_menu" :to="h.ruta" :class="mosaico" active-class="!border-acento !text-acento" @click="$emit('elegir')">
            <PcIcono :nombre="h.icono" :tamano="28" class="text-acento" />{{ h.nombre }}
          </RouterLink>
        </div>
      </section>
      <div class="flex justify-end border-t border-borde pt-4">
        <PcBoton variante="secundario" icono="tune" @click="$emit('personalizar')">Personalizar la barra de accesos</PcBoton>
      </div>
    </template>
  </nav>
</template>

<script setup>
// El árbol del menú llega armado por módulos desde useModulos (los datos vienen de workflow.f_menu_usuario).
defineProps({
  modulos: { type: Array, default: () => [] },
  actual: { type: Object, default: null },
  varios: { type: Boolean, default: false },
  sueltos: { type: Array, default: () => [] },
  ayuda: { type: Array, default: () => [] },
  eligiendo: { type: Boolean, default: false },
});
defineEmits(['elegir', 'elegir-modulo', 'cambiar-modulo', 'ver-opciones', 'personalizar']);

const mosaico = 'flex min-h-24 flex-col items-start justify-between gap-2 rounded-2xl border border-borde bg-superficie p-3 text-sm font-semibold transition hover:bg-hover';
</script>
