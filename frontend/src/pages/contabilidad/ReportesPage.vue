<template>
  <PcPageHeader titulo="Reportes" descripcion="Balance, flujo de caja, por categoría y por centro de costo. Se pueden abrir en PDF o descargar en Excel" />

  <div class="mb-4 flex flex-wrap gap-2" role="tablist">
    <PcBoton v-for="t in TIPOS" :key="t.id" :variante="tipo === t.id ? 'primario' : 'secundario'" :icono="t.icono" role="tab" :aria-selected="tipo === t.id" @click="elegirTipo(t.id)">{{ t.nombre }}</PcBoton>
  </div>

  <form class="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" @submit.prevent="ver">
    <template v-if="tipo === 'balance'">
      <PcSelect v-model="modo" etiqueta="Balance" :opciones="MODOS" :buscable="false" :limpiable="false" />
      <PcSelect v-model="anio" etiqueta="Año" :opciones="anios" :buscable="false" :limpiable="false" requerido @update:model-value="ajustarMes" />
      <PcSelect v-if="modo === 'MES'" v-model="mes" etiqueta="Mes" :opciones="meses" :buscable="false" :limpiable="false" requerido />
    </template>
    <template v-else>
      <PcFecha v-model="rango.desde" etiqueta="Desde" :maximo="rango.hasta || parametros.hoy" requerido />
      <PcFecha v-model="rango.hasta" etiqueta="Hasta" :minimo="rango.desde" :maximo="parametros.hoy" requerido />
    </template>
    <div class="flex items-end gap-2 sm:col-span-2 lg:col-span-1">
      <PcBoton tipo="submit" icono="search" :cargando="cargando">Ver</PcBoton>
      <PcBotonLimpiar @click="limpiar" />
    </div>
  </form>

  <template v-if="reporte">
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <p class="text-sm text-suave">{{ reporte.parroquia }}. {{ reporte.periodo }}</p>
      <div class="flex flex-wrap gap-2">
        <PcBoton variante="secundario" icono="picture_as_pdf" :cargando="abriendo" @click="pdf">PDF</PcBoton>
        <PcBoton variante="secundario" icono="download" :cargando="abriendo" @click="excel">Excel</PcBoton>
      </div>
    </div>

    <section class="mb-6 grid gap-3 sm:grid-cols-3">
      <article v-for="r in reporte.resumen" :key="r.etiqueta" class="rounded-2xl border border-borde bg-superficie p-4">
        <p class="text-sm text-suave">{{ r.etiqueta }}</p>
        <p class="mt-1 font-titulo text-2xl font-semibold">Bs {{ bs(r.valor) }}</p>
      </article>
    </section>

    <section v-for="s in secciones" :key="s.titulo" class="mb-6">
      <h2 class="mb-3 font-titulo text-lg font-semibold">{{ s.titulo }}</h2>
      <PcTable :columnas="s.columnas" :filas="s.filas" clave="_clave" icono-vacio="bar_chart" texto-vacio="Sin movimientos en este período">
        <template v-for="c in s.columnas" :key="c.campo" #[c.campo]="{ fila }">
          <span :class="{ 'font-semibold': fila._clave === 'total' }">{{ fila[c.campo] }}</span>
        </template>
      </PcTable>
    </section>

    <p v-for="n in reporte.notas" :key="n" class="mb-2 max-w-3xl text-sm text-suave">{{ n }}</p>
  </template>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { abrirArchivo, api, descargarArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';

const TIPOS = [
  { id: 'balance', nombre: 'Balance', icono: 'balance' },
  { id: 'flujo', nombre: 'Flujo de caja', icono: 'trending_up' },
  { id: 'categorias', nombre: 'Por categoría', icono: 'category' },
  { id: 'centros', nombre: 'Por centro de costo', icono: 'donut_small' },
];
const MODOS = [{ id: 'MES', nombre: 'Mensual' }, { id: 'ANIO', nombre: 'Anual' }];

const { cargando, ejecutar } = useCarga();
const { cargando: abriendo, ejecutar: ejecutarArchivo } = useCarga();

const parametros = ref({});
const tipo = ref('balance');
const modo = ref('MES');
const anio = ref(null);
const mes = ref(null);
const rango = reactive({ desde: '', hasta: '' });
const reporte = ref(null);

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dos = (n) => String(n).padStart(2, '0');
const anioHoy = computed(() => Number(String(parametros.value.hoy ?? '').slice(0, 4)));
const mesHoy = computed(() => Number(String(parametros.value.hoy ?? '').slice(5, 7)));

const anios = computed(() => {
  const primero = Number(String(parametros.value.primera_fecha ?? parametros.value.hoy ?? '').slice(0, 4));
  const lista = [];
  for (let a = anioHoy.value; a >= primero && a > 0; a -= 1) lista.push({ id: a, nombre: String(a) });
  return lista;
});

// El mes en curso se puede ver, hasta hoy. Los siguientes aún no existen.
const meses = computed(() => {
  const ultimo = anio.value === anioHoy.value ? mesHoy.value : 12;
  return Array.from({ length: ultimo }, (_, i) => {
    const t = new Date(2000, i, 15).toLocaleDateString('es-BO', { month: 'long' });
    return { id: i + 1, nombre: t.charAt(0).toUpperCase() + t.slice(1) };
  });
});
const ajustarMes = () => { if (mes.value > (anio.value === anioHoy.value ? mesHoy.value : 12)) mes.value = mesHoy.value; };

const periodo = () => {
  if (tipo.value !== 'balance') return { desde: rango.desde, hasta: rango.hasta };
  const hoy = parametros.value.hoy.slice(0, 10);
  const inicio = modo.value === 'MES' ? `${anio.value}-${dos(mes.value)}-01` : `${anio.value}-01-01`;
  const fin = modo.value === 'MES'
    ? `${anio.value}-${dos(mes.value)}-${dos(new Date(anio.value, mes.value, 0).getDate())}`
    : `${anio.value}-12-31`;
  return { desde: inicio, hasta: fin > hoy ? hoy : fin };
};
const consulta = (extra = {}) => `?${new URLSearchParams({ ...periodo(), ...extra })}`;

const secciones = computed(() => (reporte.value?.secciones ?? []).map((s) => {
  const formato = (f) => Object.fromEntries(s.columnas.map((c) => {
    const v = f[c.campo];
    if (c.tipo === 'dinero') return [c.campo, v === null || v === undefined ? '' : `Bs ${bs(v)}`];
    return [c.campo, v ?? ''];
  }));
  const filas = s.filas.map((f, i) => ({ ...formato(f), _clave: i }));
  if (s.filas.length && s.total) filas.push({ ...formato(s.total), _clave: 'total' });
  return { titulo: s.titulo, columnas: s.columnas, filas };
}));

const ver = () => ejecutar(async () => {
  reporte.value = await api.get(`/contabilidad/reportes/${tipo.value}${consulta()}`);
});
const elegirTipo = (t) => { tipo.value = t; reporte.value = null; };
const predeterminar = () => {
  const hoy = parametros.value.hoy.slice(0, 10);
  anio.value = anioHoy.value;
  mes.value = mesHoy.value;
  modo.value = 'MES';
  rango.desde = `${hoy.slice(0, 8)}01`;
  rango.hasta = hoy;
};
const limpiar = () => { predeterminar(); reporte.value = null; };
const pdf = () => ejecutarArchivo(() => abrirArchivo(`/contabilidad/reportes/${tipo.value}${consulta({ formato: 'pdf' })}`));
const excel = () => ejecutarArchivo(() => descargarArchivo(`/contabilidad/reportes/${tipo.value}${consulta({ formato: 'xlsx' })}`, `${tipo.value}.xlsx`));

onMounted(() => ejecutar(async () => {
  parametros.value = await api.get('/contabilidad/reportes/parametros');
  predeterminar();
  await ver();
}));
</script>
