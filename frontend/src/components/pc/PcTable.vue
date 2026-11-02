<template>
  <div v-if="cargando" class="space-y-2">
    <PcSkeleton v-for="n in 4" :key="n" class="h-16" />
  </div>
  <PcEmptyState v-else-if="!filas.length" :icono="iconoVacio" :titulo="textoVacio"><slot name="vacio" /></PcEmptyState>

  <template v-else>
    <!-- Celular: tarjetas. -->
    <ul class="space-y-3 md:hidden">
      <li v-for="(fila, i) in filas" :key="fila[clave]" class="animate-fade-in-up animate-duration-300 rounded-2xl border border-borde bg-superficie p-4" :style="{ animationDelay: `${Math.min(i, 8) * 30}ms` }">
        <dl class="space-y-2">
          <div v-for="col in columnas" :key="col.campo" class="flex items-start justify-between gap-4">
            <dt class="shrink-0 text-sm text-suave">{{ col.titulo }}</dt>
            <dd class="min-w-0 text-right text-sm break-words">
              <slot :name="col.campo" :fila="fila">{{ fila[col.campo] ?? '—' }}</slot>
            </dd>
          </div>
        </dl>
        <div v-if="$slots.acciones" class="mt-3 border-t border-borde pt-3"><slot name="acciones" :fila="fila" /></div>
      </li>
    </ul>

    <!-- Pantallas medianas en adelante: tabla. -->
    <div class="hidden overflow-x-auto rounded-2xl border border-borde bg-superficie md:block">
      <table class="w-full text-left text-sm">
        <thead class="border-b border-borde text-suave">
          <tr>
            <th v-for="col in columnas" :key="col.campo" class="px-4 py-3 font-medium">{{ col.titulo }}</th>
            <th v-if="$slots.acciones" class="px-4 py-3 text-right font-medium">Acciones</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="fila in filas" :key="fila[clave]" class="border-b border-borde last:border-0 hover:bg-elevada">
            <td v-for="col in columnas" :key="col.campo" class="px-4 py-3">
              <slot :name="col.campo" :fila="fila">{{ fila[col.campo] ?? '—' }}</slot>
            </td>
            <td v-if="$slots.acciones" class="px-4 py-3"><div class="flex justify-end"><slot name="acciones" :fila="fila" /></div></td>
          </tr>
        </tbody>
      </table>
    </div>
  </template>
</template>

<script setup>
defineProps({
  columnas: { type: Array, required: true }, // [{ campo, titulo }]
  filas: { type: Array, required: true },
  clave: { type: String, default: 'id' },
  cargando: { type: Boolean, default: false },
  textoVacio: { type: String, default: 'Todavía no hay registros' },
  iconoVacio: { type: String, default: 'inbox' },
});
</script>
