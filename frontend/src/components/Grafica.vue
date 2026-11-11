<template>
  <!-- Fondo siempre claro (como en el SINNA): la misma gráfica se descarga o se pega en un documento con fondo blanco. -->
  <div class="relative w-full rounded-xl bg-white p-2" :style="{ height: `${altoFinal}px` }">
    <canvas ref="lienzo" role="img" :aria-label="descripcion" />
  </div>
</template>

<script setup>
// Gráfica de barras, circular, de anillo o de líneas con Chart.js. Una serie con "filas" ({ etiqueta, cantidad, porcentaje }),
// o varias con "etiquetas" y "series" ({ nombre, valores, color }). Muestra los valores sobre las barras y la cantidad y el
// porcentaje dentro de las porciones.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Chart, registerables } from 'chart.js';
import { COLOR_PRINCIPAL, colorDe, numero } from '@/utils/estadisticas';

Chart.register(...registerables);

const props = defineProps({
  filas: { type: Array, default: () => [] },
  etiquetas: { type: Array, default: null },
  series: { type: Array, default: null },
  tipo: { type: String, default: 'bar' }, // bar | pie | doughnut | line
  moneda: { type: Boolean, default: false },
  alto: { type: Number, default: null },
  valores: { type: Boolean, default: true },
  leyenda: { type: Boolean, default: true },
});

const lienzo = ref(null);
let grafica = null;

const multiple = computed(() => Array.isArray(props.series) && props.series.length > 0);
const circular = computed(() => props.tipo === 'pie' || props.tipo === 'doughnut');
const etiquetasFinal = computed(() => (multiple.value ? props.etiquetas ?? [] : props.filas.map((f) => f.etiqueta)));
const horizontal = computed(() => props.tipo === 'bar' && !multiple.value && props.filas.length > 8);
const altoFinal = computed(() => props.alto ?? (horizontal.value ? Math.max(320, 60 + props.filas.length * 34) : 340));
const formato = (v) => (props.moneda ? `Bs ${numero(v, 2)}` : numero(v));
const descripcion = computed(() => (multiple.value
  ? props.series.map((s) => `${s.nombre}: ${s.valores.map(formato).join(', ')}`).join('. ')
  : props.filas.map((f) => `${f.etiqueta}: ${formato(f.cantidad)}`).join(', ')));

const etiquetasValor = {
  id: 'etiquetasValor',
  afterDatasetsDraw(chart, _args, opciones) {
    if (!opciones?.mostrar) return;
    const { ctx } = chart;
    const tipo = chart.config.type;
    ctx.save();
    chart.data.datasets.forEach((ds, d) => {
      const meta = chart.getDatasetMeta(d);
      if (meta.hidden) return;
      meta.data.forEach((el, i) => {
        const valor = ds.data[i];
        if (!valor) return;
        if (tipo === 'pie' || tipo === 'doughnut') {
          const p = opciones.filas?.[i]?.porcentaje ?? 0;
          if (p < 5) return;
          const { x, y } = el.tooltipPosition();
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 12px Inter, Arial';
          ctx.textAlign = 'center';
          ctx.fillText(opciones.formato(valor), x, y - 2);
          ctx.font = '11px Inter, Arial';
          ctx.fillText(`${p.toLocaleString('es-BO')} %`, x, y + 12);
          return;
        }
        if (chart.data.datasets.length > 2 || chart.data.labels.length > 14) return;
        ctx.fillStyle = '#111827';
        ctx.font = 'bold 11px Inter, Arial';
        if (chart.options.indexAxis === 'y') {
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(opciones.formato(valor), el.x + 6, el.y);
        } else {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(opciones.formato(valor), el.x, el.y - 4);
        }
      });
    });
    ctx.restore();
  },
};

const partir = (texto, largo) => {
  const lineas = [];
  let actual = '';
  String(texto ?? '').split(' ').forEach((p) => {
    if ((`${actual} ${p}`).trim().length > largo && actual) { lineas.push(actual); actual = p; } else actual = (`${actual} ${p}`).trim();
  });
  if (actual) lineas.push(actual);
  return lineas.length > 3 ? [...lineas.slice(0, 2), `${lineas[2]}…`] : lineas;
};

function opciones() {
  const base = { responsive: true, maintainAspectRatio: false, animation: false };
  const plugins = { etiquetasValor: { mostrar: props.valores, filas: props.filas, formato } };
  if (circular.value) {
    return {
      ...base,
      layout: { padding: 8 },
      plugins: {
        ...plugins,
        legend: {
          display: props.leyenda,
          position: 'right',
          labels: {
            boxWidth: 14, color: '#374151',
            generateLabels: (chart) => Chart.overrides.pie.plugins.legend.labels.generateLabels(chart).map((item, i) => ({
              ...item, text: `${props.filas[i]?.etiqueta}: ${formato(props.filas[i]?.cantidad)} (${(props.filas[i]?.porcentaje ?? 0).toLocaleString('es-BO')} %)`,
            })),
          },
        },
        tooltip: { callbacks: { label: (c) => ` ${c.label}: ${formato(c.raw)} (${(props.filas[c.dataIndex]?.porcentaje ?? 0).toLocaleString('es-BO')} %)` } },
      },
    };
  }
  const etiquetas = etiquetasFinal.value;
  const ejeCategorias = { ticks: { autoSkip: !horizontal.value, color: '#374151', callback: (_v, i) => partir(etiquetas[i], horizontal.value ? 48 : 16) }, grid: { display: false } };
  const ejeValores = { beginAtZero: true, grace: '12%', ticks: { precision: props.moneda ? undefined : 0, color: '#374151', callback: (v) => (props.moneda ? numero(v) : v) }, grid: { color: '#e5e7eb' } };
  return {
    ...base,
    indexAxis: horizontal.value ? 'y' : 'x',
    layout: { padding: { top: 20, right: horizontal.value ? 56 : 8, left: 4, bottom: 0 } },
    plugins: { ...plugins, legend: { display: multiple.value && props.leyenda, labels: { color: '#374151', boxWidth: 14 } },
      tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${formato(c.raw)}` } } },
    scales: horizontal.value ? { y: ejeCategorias, x: ejeValores } : { x: ejeCategorias, y: ejeValores },
  };
}

function conjuntos() {
  if (multiple.value) {
    return props.series.map((s, i) => {
      const color = s.color ?? colorDe(i);
      return { label: s.nombre, data: s.valores, backgroundColor: props.tipo === 'line' ? `${color}26` : color, borderColor: color, borderWidth: 2, fill: props.tipo === 'line', tension: 0.25, pointRadius: 3 };
    });
  }
  const colores = props.filas.map((_, i) => colorDe(i));
  return [{
    label: props.moneda ? 'Monto' : 'Cantidad',
    data: props.filas.map((f) => f.cantidad),
    backgroundColor: props.tipo === 'line' ? 'rgba(14,124,145,0.15)' : colores,
    borderColor: props.tipo === 'line' ? COLOR_PRINCIPAL : props.tipo === 'bar' ? colores : '#ffffff',
    borderWidth: props.tipo === 'bar' ? 1 : 2, fill: props.tipo === 'line', tension: 0.25, pointRadius: 4,
  }];
}

function dibujar() {
  if (!lienzo.value) return;
  grafica?.destroy();
  grafica = new Chart(lienzo.value, { type: props.tipo, data: { labels: etiquetasFinal.value, datasets: conjuntos() }, options: opciones(), plugins: [etiquetasValor] });
}

onMounted(dibujar);
watch(() => [props.filas, props.series, props.etiquetas, props.tipo, props.moneda], () => requestAnimationFrame(dibujar), { deep: true });
onBeforeUnmount(() => grafica?.destroy());

// Imagen PNG con fondo blanco, para descargar o copiar.
const imagen = () => new Promise((resolver) => {
  const c = lienzo.value;
  const lienzoBlanco = document.createElement('canvas');
  lienzoBlanco.width = c.width;
  lienzoBlanco.height = c.height;
  const ctx = lienzoBlanco.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(c, 0, 0);
  lienzoBlanco.toBlob(resolver, 'image/png');
});
defineExpose({ imagen });
</script>
