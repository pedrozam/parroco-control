<template>
  <div>
    <div class="mb-2 flex flex-wrap items-center gap-2">
      <select v-if="paginas > 1" v-model.number="pagina" class="min-h-11 rounded-xl border border-borde bg-elevada px-3 text-sm" aria-label="Números">
        <option v-for="i in paginas" :key="i" :value="i - 1">{{ desde + (i - 1) * TAMANO }} al {{ desde + Math.min(i * TAMANO, cupo) - 1 }}</option>
      </select>
      <span class="text-sm text-suave">Elegidos: {{ modelo.length ? modelo.join(', ') : 'ninguno' }} <template v-if="max">(hasta {{ max }})</template></span>
    </div>
    <div class="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5" role="group" aria-label="Números de la rifa">
      <button v-for="n in visibles" :key="n" type="button" :disabled="ocupado(n)" :aria-pressed="modelo.includes(n)"
              class="min-h-11 rounded-lg border text-sm font-medium tabular-nums transition disabled:cursor-not-allowed disabled:border-transparent disabled:bg-hover disabled:text-suave/50 disabled:line-through"
              :class="modelo.includes(n) ? 'border-acento bg-acento text-sobre-acento' : 'border-borde hover:border-acento'" @click="alternar(n)">{{ n }}</button>
    </div>
    <p class="mt-2 text-xs text-suave">Los números tachados ya están vendidos o reservados.</p>
  </div>
</template>

<script setup>
// Grilla para elegir números libres de una rifa, de a cien por página. Con talonario preimpreso los números empiezan en «desde».
import { computed, ref } from 'vue';

const TAMANO = 100;
const modelo = defineModel({ type: Array, default: () => [] });
const props = defineProps({ cupo: { type: Number, required: true }, desde: { type: Number, default: 1 }, ocupados: { type: Array, default: () => [] }, max: { type: Number, default: null } });

const pagina = ref(0);
const tomados = computed(() => new Set(props.ocupados));
const paginas = computed(() => Math.ceil(props.cupo / TAMANO));
const visibles = computed(() => Array.from({ length: Math.min(TAMANO, props.cupo - pagina.value * TAMANO) }, (_, i) => props.desde + pagina.value * TAMANO + i));
const ocupado = (n) => tomados.value.has(n) && !modelo.value.includes(n);
const alternar = (n) => {
  if (modelo.value.includes(n)) modelo.value = modelo.value.filter((x) => x !== n);
  else if (!props.max || modelo.value.length < props.max) modelo.value = [...modelo.value, n].sort((a, b) => a - b);
};
</script>
