<template>
  <PcPageHeader titulo="Estadísticas" :descripcion="sesion.parroquia ? 'Elija un reporte, grafique por la variable que necesite y fíltrelo' : 'Suscripciones, solicitudes, ingresos y soporte de Párroco Control'">
    <PcBoton v-if="actual && graficas.some((g) => g.resultado)" variante="secundario" icono="table_view" :cargando="exportando" @click="excel">Descargar Excel</PcBoton>
  </PcPageHeader>

  <PcSkeleton v-if="!disponibles" class="h-28" />
  <PcEmptyState v-else-if="!disponibles.length" icono="query_stats" titulo="No hay reportes para su perfil" />
  <div v-else class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4" role="radiogroup" aria-label="Reporte">
    <button v-for="r in disponibles" :key="r.clave" type="button" role="radio" :aria-checked="tipo === r.clave"
            class="flex min-h-20 items-center gap-3 rounded-2xl border p-3 text-left transition"
            :class="tipo === r.clave ? 'border-acento bg-acento/15' : 'border-borde bg-superficie hover:bg-hover'" @click="elegir(r.clave)">
      <PcIcono :nombre="r.icono" :tamano="28" class="shrink-0 text-acento" />
      <span class="min-w-0"><span class="block text-sm font-semibold">{{ r.titulo }}</span>
        <span v-if="tipo === r.clave && datos" class="block text-xs text-suave">{{ numero(datos.length) }} {{ r.unidad }}</span></span>
    </button>
  </div>

  <template v-if="actual">
    <section class="mt-5 flex flex-wrap items-end gap-3 rounded-2xl border border-borde bg-superficie p-4">
      <PcIcono nombre="date_range" class="mb-3 text-acento" />
      <PcFecha v-model="desde" class="w-48" etiqueta="Desde" :maximo="hasta || hoy" :ayuda="actual.textoFecha" />
      <PcFecha v-model="hasta" class="w-48" etiqueta="Hasta" :minimo="desde || null" :maximo="hoy" />
      <PcBoton icono="refresh" :cargando="cargando" @click="cargar">Aplicar</PcBoton>
      <PcBoton v-if="desde || hasta" variante="fantasma" icono="close" @click="desde = hasta = ''; cargar()">Todas las fechas</PcBoton>
    </section>

    <PcSkeleton v-if="cargando && !datos" class="mt-5 h-64" />
    <template v-else-if="datos">
      <article v-for="(g, n) in graficas" :key="g.id" class="mt-5 rounded-2xl border border-borde bg-superficie p-4">
        <div class="flex flex-wrap items-end gap-3">
          <span class="mb-2 flex size-8 shrink-0 items-center justify-center rounded-full bg-acento text-sm font-bold text-sobre-acento">{{ n + 1 }}</span>
          <PcSelect v-model="g.variable" class="min-w-56 flex-1" etiqueta="Graficar por" :opciones="opcionesVariables" :limpiable="false" />
          <div class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Tipo de gráfica">
            <button v-for="t in TIPOS" :key="t.id" type="button" role="radio" :aria-checked="g.tipo === t.id" :title="t.nombre" :aria-label="t.nombre"
                    class="flex size-9 items-center justify-center rounded-lg" :class="g.tipo === t.id ? 'bg-acento text-sobre-acento' : 'text-suave hover:bg-hover'" @click="g.tipo = t.id">
              <PcIcono :nombre="t.icono" :tamano="20" />
            </button>
          </div>
          <div v-if="actual.medida" class="flex rounded-xl border border-borde p-1 text-sm" role="radiogroup" aria-label="Qué medir">
            <button v-for="m in [{ id: false, nombre: 'Cantidad' }, { id: true, nombre: 'Monto' }]" :key="String(m.id)" type="button" role="radio" :aria-checked="g.sumar === m.id"
                    class="min-h-9 rounded-lg px-3 font-medium" :class="g.sumar === m.id ? 'bg-acento text-sobre-acento' : 'text-suave hover:bg-hover'" @click="g.sumar = m.id">{{ m.nombre }}</button>
          </div>
          <PcBoton icono="query_stats" :deshabilitado="!g.variable" @click="generar(g)">{{ g.resultado ? 'Actualizar' : 'Generar' }}</PcBoton>
          <button v-if="graficas.length > 1" type="button" class="flex size-11 items-center justify-center rounded-xl text-peligro hover:bg-hover" aria-label="Quitar esta gráfica"
                  @click="graficas = graficas.filter((x) => x.id !== g.id)"><PcIcono nombre="delete" /></button>
        </div>

        <div class="mt-3 space-y-2">
          <div v-for="(f, i) in g.filtros" :key="i" class="flex flex-wrap items-end gap-2">
            <PcSelect v-model="f.variable" class="min-w-48 flex-1" etiqueta="Filtrar por" :opciones="opcionesVariables" @update:model-value="f.valores = []" />
            <PcSelect v-model="f.valores" class="min-w-56 flex-[2]" etiqueta="Valores" :opciones="valoresDe(f.variable)" multiple :deshabilitar="!f.variable" />
            <button type="button" class="flex size-11 items-center justify-center rounded-xl text-suave hover:bg-hover" :aria-label="`Quitar el filtro ${i + 1}`" @click="g.filtros.splice(i, 1)"><PcIcono nombre="close" /></button>
          </div>
          <div class="flex flex-wrap items-center gap-3">
            <PcBoton variante="fantasma" icono="filter_alt" @click="g.filtros.push({ variable: null, valores: [] })">Agregar filtro</PcBoton>
            <span v-if="g.filtros.some((f) => f.valores.length)" class="text-sm text-suave">{{ numero(cumplen(g)) }} de {{ numero(datos.length) }} {{ actual.unidad }} cumplen los filtros</span>
          </div>
        </div>

        <div v-if="g.resultado" class="mt-4">
          <div class="mb-2 flex flex-wrap items-start gap-2">
            <div class="min-w-0 flex-1">
              <h2 class="font-semibold">{{ g.resultado.titulo }}</h2>
              <p class="text-sm text-suave">{{ g.resultado.subtitulo }}</p>
              <p v-for="t in g.resultado.filtros" :key="t" class="text-xs text-suave italic">Filtro: {{ t }}</p>
            </div>
            <PcBoton variante="secundario" icono="content_copy" @click="copiar(g)">Copiar imagen</PcBoton>
            <PcBoton variante="secundario" icono="image" @click="descargar(g)">Descargar imagen</PcBoton>
          </div>
          <PcEmptyState v-if="!g.resultado.filas.length" icono="filter_alt_off" titulo="Ningún registro cumple los filtros" />
          <template v-else>
            <Grafica :ref="(el) => (lienzos[g.id] = el)" :filas="g.resultado.filas" :tipo="g.resultado.tipo" :moneda="g.resultado.moneda" />
            <details class="mt-3 text-sm">
              <summary class="min-h-11 cursor-pointer py-2 font-medium text-acento">Ver la tabla</summary>
              <table class="w-full">
                <thead><tr class="border-b border-borde text-left text-suave"><th class="py-2">{{ g.resultado.variable }}</th><th class="py-2 text-right">{{ g.resultado.moneda ? 'Monto (Bs)' : 'Cantidad' }}</th><th class="py-2 text-right">%</th></tr></thead>
                <tbody>
                  <tr v-for="f in g.resultado.filas" :key="f.etiqueta" class="border-b border-borde/60"><td class="py-1.5">{{ f.etiqueta }}</td>
                    <td class="py-1.5 text-right">{{ numero(f.cantidad, g.resultado.moneda ? 2 : 0) }}</td><td class="py-1.5 text-right">{{ f.porcentaje.toLocaleString('es-BO') }}</td></tr>
                </tbody>
                <tfoot><tr class="font-semibold"><td class="py-2">Total</td><td class="py-2 text-right">{{ numero(g.resultado.total, g.resultado.moneda ? 2 : 0) }}</td><td class="py-2 text-right">100</td></tr></tfoot>
              </table>
            </details>
          </template>
        </div>
      </article>
      <PcBoton class="mt-4" variante="secundario" icono="add_chart" @click="agregar">Agregar otra gráfica</PcBoton>
    </template>
  </template>
</template>

<script setup>
// Generador de estadísticas (como en el SINNA): se elige el reporte y el rango, y cada gráfica cuenta (o suma) por una
// variable, con sus filtros. Se descargan como imagen y, todo junto, en Excel.
import { computed, onMounted, reactive, ref } from 'vue';
import Grafica from '@/components/Grafica.vue';
import { api, descargarPost, guardarBlob as guardarBlobImagen } from '@/services/api';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';
import { REPORTES } from '@/utils/definicionesEstadisticas';
import { aplicarFiltros, conCalendario, contar, numero, textoFiltros, valoresDistintos } from '@/utils/estadisticas';

const TIPOS = [{ id: 'bar', nombre: 'Barras', icono: 'bar_chart' }, { id: 'pie', nombre: 'Circular', icono: 'pie_chart' }, { id: 'doughnut', nombre: 'Anillo', icono: 'donut_large' }, { id: 'line', nombre: 'Líneas', icono: 'show_chart' }];
const sesion = useSesion();
const toasts = useToasts();
const hoy = new Date().toLocaleDateString('en-CA');
const disponibles = ref(null);
const tipo = ref(null);
const datos = ref(null);
const cargando = ref(false);
const exportando = ref(false);
const desde = ref('');
const hasta = ref('');
const graficas = ref([]);
const lienzos = reactive({});
let siguiente = 1;

const actual = computed(() => REPORTES.find((r) => r.clave === tipo.value) ?? null);
const opcionesVariables = computed(() => (actual.value?.variables ?? []).map((x) => ({ id: x.clave, nombre: x.etiqueta, descripcion: x.grupo })));
const variable = (clave) => actual.value?.variables.find((x) => x.clave === clave);
const valoresDe = (clave) => (variable(clave) && datos.value ? valoresDistintos(datos.value, variable(clave)).map((x) => ({ id: x, nombre: x })) : []);
const cumplen = (g) => aplicarFiltros(datos.value, g.filtros, actual.value.variables).length;
const textoRango = () => (desde.value || hasta.value
  ? `del ${desde.value ? desde.value.split('-').reverse().join('/') : 'inicio'} al ${(hasta.value || hoy).split('-').reverse().join('/')}` : 'todas las fechas');

const nueva = (clave) => ({ id: siguiente++, variable: clave, tipo: 'bar', sumar: Boolean(actual.value?.medidaPorDefecto), filtros: [], resultado: null });

function generar(g) {
  const v = variable(g.variable);
  if (!v) return;
  const medida = g.sumar && actual.value.medida ? actual.value.medida.campo : null;
  const { filas, total, registros } = contar(datos.value, v, g.filtros, actual.value.variables, medida);
  g.resultado = {
    titulo: `${actual.value.titulo} por ${v.etiqueta.toLowerCase()}`,
    subtitulo: `${medida ? `Bs ${numero(total, 2)} en ` : ''}${numero(registros)} ${actual.value.unidad}, ${textoRango()}`,
    filtros: textoFiltros(g.filtros, actual.value.variables), filas, total, tipo: g.tipo, moneda: Boolean(medida), variable: v.etiqueta,
  };
}

const cargar = async () => {
  if (!tipo.value) return;
  cargando.value = true;
  try {
    const q = new URLSearchParams({ ...(desde.value ? { desde: desde.value } : {}), ...(hasta.value ? { hasta: hasta.value } : {}) });
    datos.value = conCalendario((await api.get(`/estadisticas/${tipo.value}?${q}`)).datos);
    graficas.value.filter((g) => g.resultado).forEach(generar);
  } catch (e) {
    toasts.error(e.message);
  } finally {
    cargando.value = false;
  }
};

const elegir = async (clave) => {
  if (tipo.value === clave) return;
  tipo.value = clave;
  datos.value = null;
  const primera = actual.value.variables.find((x) => x.grupo !== 'Fecha');
  graficas.value = [nueva(primera?.clave ?? 'gestion')];
  await cargar();
  if (datos.value) generar(graficas.value[0]);
};
const agregar = () => graficas.value.push(nueva(null));

const nombreImagen = (g) => `${g.resultado.titulo}.png`.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9.]+/g, '-').toLowerCase();
const descargar = async (g) => guardarBlobImagen(await lienzos[g.id].imagen(), nombreImagen(g));
const copiar = async (g) => {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': await lienzos[g.id].imagen() })]);
    toasts.exito('Imagen copiada: péguela en su documento');
  } catch {
    toasts.error('Su navegador no permite copiar imágenes: use Descargar imagen');
  }
};

const excel = async () => {
  exportando.value = true;
  try {
    const hojas = graficas.value.filter((g) => g.resultado).map((g, i) => ({
      nombre: `${i + 1}. ${g.resultado.variable}`, subtitulo: [g.resultado.titulo, g.resultado.subtitulo, ...g.resultado.filtros.map((t) => `Filtro: ${t}`)].join(' · '),
      columnas: [{ campo: 'etiqueta', etiqueta: g.resultado.variable }, { campo: 'cantidad', etiqueta: g.resultado.moneda ? 'Monto (Bs)' : 'Cantidad' }, { campo: 'porcentaje', etiqueta: '%' }],
      filas: g.resultado.filas,
    }));
    hojas.push({ nombre: 'Datos', subtitulo: `${actual.value.titulo}, ${textoRango()}`, columnas: actual.value.columnas, filas: datos.value });
    await descargarPost('/estadisticas/excel', { titulo: `estadisticas-${actual.value.clave}`, hojas }, `estadisticas-${actual.value.clave}.xlsx`);
  } catch (e) {
    toasts.error(e.message);
  } finally {
    exportando.value = false;
  }
};

onMounted(async () => {
  try {
    const { reportes } = await api.get('/estadisticas');
    disponibles.value = REPORTES.filter((r) => reportes.includes(r.clave));
    if (disponibles.value.length) await elegir(disponibles.value[0].clave);
  } catch (e) {
    disponibles.value = [];
    toasts.error(e.message);
  }
});
</script>
