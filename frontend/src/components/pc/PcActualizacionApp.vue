<template>
  <!-- Descarga en curso: una franja chica abajo, sin interrumpir. -->
  <div
    v-if="actualizacion.fase === 'descargando' || actualizacion.fase === 'lista'"
    class="animate-fade-in-up fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-sm rounded-2xl border border-borde bg-superficie p-3 text-sm shadow-xl"
    role="status"
  >
    <div class="flex items-center gap-2">
      <PcIcono nombre="system_update" :tamano="20" class="text-acento" />
      <span class="min-w-0 flex-1 truncate">
        {{ actualizacion.fase === 'lista' ? `Versión ${actualizacion.version} lista para instalar` : `Descargando la versión ${actualizacion.version}…` }}
      </span>
      <span v-if="actualizacion.fase === 'descargando'" class="tabular-nums text-suave">{{ actualizacion.progreso }}%</span>
    </div>
    <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-hover">
      <div class="h-full rounded-full bg-acento transition-all" :style="{ width: `${actualizacion.fase === 'lista' ? 100 : actualizacion.progreso}%` }" />
    </div>
  </div>

  <!-- Sólo la primera vez: Android pide permitir que la app instale sus propias versiones nuevas. -->
  <PcDialog :model-value="actualizacion.fase === 'permiso'" :titulo="`Nueva versión ${actualizacion.version ?? ''}`" @update:model-value="(v) => !v && posponer()">
    <p class="text-sm">Ya descargamos la versión nueva de Párroco Control. Para instalarla, Android pide que permitas a Párroco Control instalar actualizaciones (sólo esta vez).</p>
    <ol class="mt-3 list-decimal space-y-1 pl-5 text-sm text-suave">
      <li>Toca <b class="text-texto">Ir a ajustes</b>.</li>
      <li>Activa <b class="text-texto">Permitir de esta fuente</b>.</li>
      <li>Vuelve a Párroco Control: la instalación sigue sola.</li>
    </ol>
    <template #pie>
      <PcBoton variante="secundario" @click="posponer">Más tarde</PcBoton>
      <PcBoton icono="settings" @click="abrirPermisoInstalar">Ir a ajustes</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Aviso de la versión nueva de la app de Android (ver services/actualizador.js).
import { abrirPermisoInstalar, actualizacion, posponer } from '@/services/actualizador';
</script>
