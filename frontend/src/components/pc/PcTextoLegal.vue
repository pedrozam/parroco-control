<template>
  <div class="space-y-4 leading-relaxed">
    <template v-for="(b, i) in bloques" :key="i">
      <h2 v-if="b.tipo === 'titulo'" class="pt-4 font-titulo text-xl font-semibold text-texto first:pt-0">{{ b.texto }}</h2>
      <ul v-else-if="b.tipo === 'lista'" class="list-disc space-y-2 pl-5 text-suave marker:text-acento">
        <li v-for="(l, k) in b.lineas" :key="k"><PcTextoLegalLinea :partes="l" /></li>
      </ul>
      <p v-else class="text-suave"><PcTextoLegalLinea :partes="b.partes" /></p>
    </template>
  </div>
</template>

<script setup>
// Muestra un texto con el formato de los documentos del sistema: "# " es un título, "- " un punto de una lista y una
// línea en blanco separa párrafos. Las direcciones web y los correos se vuelven enlaces sin usar HTML del texto.
import { computed, h } from 'vue';

const props = defineProps({ texto: { type: String, default: '' } });

const ENLACE = /(https?:\/\/[^\s)]+[^\s).,;:]|[^\s@()]+@[^\s@()]+\.[a-z]{2,})/gi;
const partir = (t) => t.split(ENLACE).filter(Boolean).map((x) => {
  if (/^https?:\/\//i.test(x)) return { texto: x, href: x };
  if (/^[^\s@()]+@[^\s@()]+\.[a-z]{2,}$/i.test(x)) return { texto: x, href: `mailto:${x}` };
  return { texto: x };
});

const bloques = computed(() => props.texto.replace(/\r/g, '').split(/\n\s*\n/).flatMap((bloque) => {
  const lineas = bloque.split('\n').map((l) => l.trim()).filter(Boolean);
  const salida = [];
  for (const l of lineas) {
    if (l.startsWith('# ')) salida.push({ tipo: 'titulo', texto: l.slice(2) });
    else if (l.startsWith('- ')) {
      const ultimo = salida.at(-1);
      if (ultimo?.tipo === 'lista') ultimo.lineas.push(partir(l.slice(2)));
      else salida.push({ tipo: 'lista', lineas: [partir(l.slice(2))] });
    } else {
      const ultimo = salida.at(-1);
      if (ultimo?.tipo === 'parrafo') ultimo.partes.push({ texto: ' ' }, ...partir(l));
      else salida.push({ tipo: 'parrafo', partes: partir(l) });
    }
  }
  return salida;
}));

const PcTextoLegalLinea = (p) => p.partes.map((x) => (x.href
  ? h('a', { href: x.href, class: 'break-words text-acento underline-offset-2 hover:underline', ...(x.href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {}) }, x.texto)
  : x.texto));
PcTextoLegalLinea.props = ['partes'];
</script>
