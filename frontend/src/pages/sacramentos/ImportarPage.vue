<template>
  <PcPageHeader titulo="Importar y exportar" descripcion="Libros sacramentales en Excel" />

  <PcSkeleton v-if="!listo" class="h-64" />
  <div v-else class="max-w-4xl space-y-8">
    <PcSelect v-model="tipo" etiqueta="Sacramento" :opciones="parametros.tipos" :buscable="false" ayuda="Elija el sacramento" @elegir="cargarLibros" />

    <div v-if="tipo" class="grid gap-4 lg:grid-cols-2">
      <section class="space-y-4 rounded-2xl border border-borde bg-superficie p-4">
        <h2 class="text-lg font-semibold">Importar</h2>
        <p class="text-sm text-suave">Descargue la plantilla, llene una fila por partida y súbala. Las filas correctas se registran; las que tengan errores vuelven en un archivo con el motivo.</p>
        <PcBoton variante="secundario" icono="download" :cargando="bajando" @click="descargarPlantilla">Descargar plantilla</PcBoton>
        <label class="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-borde bg-elevada p-4 text-center text-sm hover:bg-hover">
          <PcIcono nombre="upload_file" :tamano="28" class="text-acento" />
          <span class="font-medium">{{ archivo ? archivo.name : 'Elegir archivo .xlsx' }}</span>
          <span class="text-suave">Hasta {{ parametros.max_filas }} filas y 5 MB</span>
          <input ref="entrada" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" class="sr-only" @change="elegirArchivo" />
        </label>
        <label class="flex min-h-11 items-center gap-3 text-sm font-medium"><input v-model="repetidas" type="checkbox" class="size-5 accent-acento" />Admitir partidas con número repetido en el mismo libro</label>
        <div class="flex flex-wrap gap-2">
          <PcBotonLimpiar @click="limpiar" />
          <PcBoton icono="upload" :cargando="importando" :deshabilitado="!archivo" @click="importar">Importar</PcBoton>
        </div>
        <p v-if="importando" class="text-sm text-suave">Importando… un libro grande puede tardar unos minutos. No cierre esta página.</p>
      </section>

      <section class="space-y-4 rounded-2xl border border-borde bg-superficie p-4">
        <h2 class="text-lg font-semibold">Exportar</h2>
        <p class="text-sm text-suave">Descarga las partidas registradas con el mismo formato de la plantilla. El archivo contiene nombres y documentos: guárdelo con cuidado. Cada exportación queda registrada.</p>
        <PcSelect v-model="libro" etiqueta="Libro" :opciones="libros" :buscable="libros.length > 8" limpiable ayuda="Todos los libros" />
        <PcBoton icono="download" :cargando="exportando" @click="exportar">Exportar</PcBoton>
      </section>
    </div>

    <section v-if="resultado" class="space-y-3 rounded-2xl border p-4" :class="resultado.rechazadas ? 'border-peligro/40' : 'border-exito/40'">
      <h2 class="font-semibold">{{ resultado.mensaje }}</h2>
      <ul v-if="resultado.errores.length" class="max-h-64 space-y-1 overflow-y-auto text-sm">
        <li v-for="e in resultado.errores" :key="e.fila"><span class="font-medium">Fila {{ e.fila }}:</span> <span class="text-suave">{{ e.motivo }}</span></li>
      </ul>
      <PcBoton v-if="resultado.reporte" variante="secundario" icono="download" @click="descargarRechazadas">Descargar filas rechazadas</PcBoton>
    </section>

    <section class="space-y-3">
      <h2 class="text-lg font-semibold">Importaciones anteriores</h2>
      <PcTable :columnas="columnas" :filas="historial" clave="id_importacion" :cargando="cargando" icono-vacio="history" texto-vacio="Todavía no hay importaciones">
        <template #fecha_creado="{ fila }">{{ new Date(fila.fecha_creado).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' }) }}</template>
        <template #resultado="{ fila }">{{ fila.importadas }} de {{ fila.filas }}</template>
        <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
      </PcTable>
    </section>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { api, descargarArchivo, guardarBlob, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const columnas = [
  { campo: 'fecha_creado', titulo: 'Fecha' },
  { campo: 'tipo_nombre', titulo: 'Sacramento' },
  { campo: 'archivo', titulo: 'Archivo' },
  { campo: 'resultado', titulo: 'Importadas' },
  { campo: 'usuario', titulo: 'Usuario' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: importando, ejecutar: ejecutarImportacion } = useCarga();
const { cargando: exportando, ejecutar: ejecutarExportacion } = useCarga();
const { cargando: bajando, ejecutar: ejecutarDescarga } = useCarga();

const listo = ref(false);
const parametros = ref({});
const historial = ref([]);
const tipo = ref(null);
const libros = ref([]);
const libro = ref(null);
const archivo = ref(null);
const entrada = ref(null);
const repetidas = ref(false);
const resultado = ref(null);

const nombreTipo = () => parametros.value.tipos.find((t) => t.id === tipo.value)?.nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '-') ?? 'libro';

const cargarHistorial = () => ejecutar(async () => {
  historial.value = (await api.get('/importacion')).datos;
});

const cargarLibros = async () => {
  libro.value = null;
  libros.value = (await api.get(`/sacramentos/libros?tipo=${tipo.value}`)).datos.map((l) => ({ id: l.id, nombre: l.nombre }));
};

const elegirArchivo = (e) => {
  archivo.value = e.target.files?.[0] ?? null;
  resultado.value = null;
};

const limpiar = () => {
  archivo.value = null;
  repetidas.value = false;
  resultado.value = null;
  if (entrada.value) entrada.value.value = '';
};

const descargarPlantilla = () => ejecutarDescarga(() => descargarArchivo(`/importacion/plantilla/${tipo.value}`, `plantilla-${nombreTipo()}.xlsx`));

const importar = () => ejecutarImportacion(async () => {
  resultado.value = await subirArchivo(`/importacion/${tipo.value}${repetidas.value ? '?repetidas=1' : ''}`, archivo.value,
    { tipo: XLSX, headers: { 'X-Archivo': encodeURIComponent(archivo.value.name) } });
  if (resultado.value.rechazadas) toasts.error(resultado.value.mensaje);
  else toasts.exito(resultado.value.mensaje);
  await Promise.all([cargarHistorial(), cargarLibros()]);
});

const descargarRechazadas = () => {
  const bytes = Uint8Array.from(atob(resultado.value.reporte), (c) => c.charCodeAt(0));
  guardarBlob(new Blob([bytes], { type: XLSX }), `rechazadas-${nombreTipo()}.xlsx`);
};

const exportar = () => ejecutarExportacion(async () => {
  await descargarArchivo(`/importacion/exportar/${tipo.value}${libro.value ? `?libro=${libro.value}` : ''}`, `${nombreTipo()}.xlsx`);
  toasts.exito('Libro exportado');
});

onMounted(() => ejecutar(async () => {
  parametros.value = await api.get('/importacion/parametros');
  await cargarHistorial();
  listo.value = true;
}));
</script>
