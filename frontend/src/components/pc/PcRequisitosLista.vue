<template>
  <div class="space-y-4">
    <div v-for="(g, i) in grupos" :key="i">
      <h4 v-if="g.seccion" class="mb-1.5 text-sm font-semibold">{{ g.seccion }}</h4>
      <ul class="space-y-1.5">
        <li v-for="(r, k) in g.items" :key="k" class="flex gap-2 text-sm">
          <PcIcono nombre="check_circle" :tamano="18" class="mt-0.5 shrink-0 text-acento" />
          <span>{{ r.nombre }}<span v-if="r.detalle" class="block text-suave">{{ r.detalle }}</span></span>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup>
// Requisitos de un sacramento agrupados por sección, en el orden en que la parroquia los anotó.
import { computed } from 'vue';

const props = defineProps({ requisitos: { type: Array, required: true } });
const grupos = computed(() => props.requisitos.reduce((lista, r) => {
  const ultimo = lista.at(-1);
  if (ultimo && ultimo.seccion === (r.seccion ?? null)) ultimo.items.push(r);
  else lista.push({ seccion: r.seccion ?? null, items: [r] });
  return lista;
}, []));
</script>
