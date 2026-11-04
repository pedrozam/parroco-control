<template>
  <PcPageHeader titulo="Transcribir" :descripcion="actual ? `${actual.tipo_nombre} · ${actual.libros.map((l) => `Libro ${l.numero}`).join(', ')}` : 'Partidas de los trabajos asignados'" />

  <PcSkeleton v-if="!listo" class="h-64" />
  <PcEmptyState v-else-if="!trabajos.length" icono="edit_note" titulo="No tiene trabajos en curso en esta parroquia" />
  <div v-else class="max-w-4xl space-y-6">
    <PcSelect v-if="trabajos.length > 1" v-model="idTrabajo" etiqueta="Trabajo" :opciones="opcionesTrabajos" :buscable="false" @elegir="cargarTrabajo" />

    <div class="inline-flex rounded-xl border border-borde bg-superficie p-1">
      <button v-for="v in VISTAS" :key="v.id" type="button" class="min-h-10 rounded-lg px-4 text-sm font-semibold"
        :class="vista === v.id ? 'bg-acento text-sobre-acento' : 'text-suave hover:bg-hover'" @click="vista = v.id">{{ v.nombre }}</button>
    </div>

    <section v-if="vista === 'linea'" class="space-y-3 rounded-2xl border border-borde bg-superficie p-4">
      <p class="text-sm text-suave">Cargue las partidas una por una. El formulario queda abierto para seguir con la siguiente.</p>
      <PcBoton icono="edit_note" @click="dialogoPartida = true">Transcribir partida</PcBoton>
    </section>

    <PcDialog v-model="dialogoPartida" titulo="Transcribir partida" :descripcion="actual ? actual.tipo_nombre : null" ancho="completo" formulario>
      <form id="form-partida" class="space-y-6" @submit.prevent="guardar(false)">
      <section v-for="g in grupos" :key="g.titulo" class="space-y-3">
        <h2 class="text-lg font-semibold">{{ g.titulo }}</h2>
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <template v-for="c in g.columnas" :key="c.clave">
            <PcSelect v-if="c.tipo === 'LISTA'" v-model="fila[c.clave]" :etiqueta="c.etiqueta" :opciones="c.opciones.map((o) => ({ id: o, nombre: o }))" :buscable="false" limpiable />
            <PcInput v-else v-model="fila[c.clave]" :etiqueta="c.etiqueta" :requerido="c.obligatorio"
              :ayuda="c.tipo === 'FECHA' ? (c.clave.endsWith('nacimiento') ? 'dd/mm/aaaa o sólo el año' : 'dd/mm/aaaa') : ''" />
          </template>
        </div>
      </section>
      <p class="text-sm text-suave">Padres, padrinos y testigos se registran como feligreses al guardar. Se conservan libro, folio y lugar para la siguiente partida.</p>
      </form>
      <template #pie>
        <PcBotonLimpiar class="sm:mr-auto" @click="limpiar(true)" />
        <PcBoton variante="secundario" @click="dialogoPartida = false">Cerrar</PcBoton>
        <PcBoton tipo="submit" form="form-partida" icono="save" :cargando="guardando">Guardar partida</PcBoton>
      </template>
      <PcDialog v-model="repetida" titulo="Partida repetida">
        <p class="text-suave">{{ mensajeRepetida }}. En libros antiguos a veces ocurre. ¿Desea registrarla igual?</p>
        <template #pie>
          <PcBoton variante="secundario" @click="repetida = false">Volver</PcBoton>
          <PcBoton variante="peligro" :cargando="guardando" @click="guardar(true)">Registrar igual</PcBoton>
        </template>
      </PcDialog>
    </PcDialog>

    <section v-if="vista === 'excel'" class="space-y-4 rounded-2xl border border-borde bg-superficie p-4">
      <PcBoton variante="secundario" icono="download" @click="descargarArchivo(`/transcripcion/${idTrabajo}/plantilla`, 'plantilla.xlsx')">Descargar plantilla</PcBoton>
      <label class="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-borde bg-elevada p-4 text-center text-sm hover:bg-hover">
        <PcIcono nombre="upload_file" :tamano="28" class="text-acento" />
        <span class="font-medium">{{ archivo ? archivo.name : 'Elegir archivo .xlsx' }}</span>
        <input ref="entrada" type="file" accept=".xlsx" class="sr-only" @change="(e) => { archivo = e.target.files?.[0] ?? null; resultado = null; }" />
      </label>
      <label class="flex min-h-11 items-center gap-3 text-sm font-medium"><input v-model="repetidas" type="checkbox" class="size-5 accent-acento" />Admitir partidas con número repetido en el mismo libro</label>
      <div class="flex flex-wrap gap-2">
        <PcBotonLimpiar @click="limpiarArchivo" />
        <PcBoton icono="upload" :cargando="guardando" :deshabilitado="!archivo" @click="subirExcel">Importar</PcBoton>
      </div>
      <div v-if="resultado" class="space-y-2 text-sm">
        <p class="font-semibold">{{ resultado.mensaje }}</p>
        <p v-for="e in resultado.errores" :key="e.fila"><span class="font-medium">Fila {{ e.fila }}:</span> <span class="text-suave">{{ e.motivo }}</span></p>
        <PcBoton v-if="resultado.reporte" variante="secundario" icono="download" @click="descargarRechazadas">Descargar filas rechazadas</PcBoton>
      </div>
    </section>

    <section class="space-y-3">
      <h2 class="text-lg font-semibold">Mis últimas partidas ({{ registros.length }})</h2>
      <PcTable :columnas="columnas" :filas="registros" clave="id_sacramento" icono-vacio="list" texto-vacio="Todavía no transcribió partidas">
        <template #ubicacion="{ fila: r }">Libro {{ r.libro }}, folio {{ r.folio }}, partida {{ r.partida }}</template>
        <template #fecha_celebracion="{ fila: r }">{{ String(r.fecha_celebracion).slice(0, 10).split('-').reverse().join('/') }}</template>
        <template #acciones="{ fila: r }">
          <PcBoton variante="secundario" icono="delete" :cargando="guardando" @click="quitar(r)">Quitar</PcBoton>
        </template>
      </PcTable>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api, descargarArchivo, guardarBlob, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const VISTAS = [{ id: 'linea', nombre: 'En línea' }, { id: 'excel', nombre: 'Desde Excel' }];
const CONSERVAR = ['libro', 'folio', 'lugar', 'celebrante'];
const columnas = [
  { campo: 'ubicacion', titulo: 'Ubicación' },
  { campo: 'nombre', titulo: 'Persona' },
  { campo: 'fecha_celebracion', titulo: 'Celebración' },
];

const route = useRoute();
const toasts = useToasts();
const { cargando: guardando, ejecutar } = useCarga();

const listo = ref(false);
const trabajos = ref([]);
const idTrabajo = ref(null);
const definicion = ref([]);
const fila = ref({});
const registros = ref([]);
const vista = ref('linea');
const dialogoPartida = ref(false);
const repetida = ref(false);
const mensajeRepetida = ref('');
const archivo = ref(null);
const entrada = ref(null);
const repetidas = ref(false);
const resultado = ref(null);

const actual = computed(() => trabajos.value.find((t) => t.id_trabajo === idTrabajo.value) ?? null);
const opcionesTrabajos = computed(() => trabajos.value.map((t) => ({ id: t.id_trabajo, nombre: `${t.tipo_nombre} · ${t.libros.map((l) => `Libro ${l.numero}`).join(', ')}` })));

// Agrupa las columnas de la plantilla: datos de la partida, cada persona, participantes y datos del certificado.
const grupos = computed(() => {
  const g = [];
  const agregar = (titulo, c) => {
    let grupo = g.find((x) => x.titulo === titulo);
    if (!grupo) g.push((grupo = { titulo, columnas: [] }));
    grupo.columnas.push(c);
  };
  for (const c of definicion.value) {
    const [persona, etiqueta] = c.titulo.includes(': ') ? c.titulo.split(': ') : [null, c.titulo];
    const titulo = c.clave.startsWith('s') && c.clave[2] === '_' ? (persona ?? 'Persona') : c.clave.startsWith('rol_') ? 'Participantes' : c.clave.startsWith('dato_') ? 'Datos del certificado' : 'Partida';
    agregar(titulo, { ...c, etiqueta });
  }
  return g;
});

const limpiar = (todo) => {
  const nueva = {};
  if (!todo) for (const k of CONSERVAR) if (fila.value[k]) nueva[k] = fila.value[k];
  fila.value = nueva;
};

const cargarRegistros = async () => {
  registros.value = (await api.get(`/transcripcion/${idTrabajo.value}/registros`)).datos;
};

const cargarTrabajo = () => ejecutar(async () => {
  const d = await api.get(`/transcripcion/${idTrabajo.value}/columnas`);
  definicion.value = d.columnas;
  limpiar(true);
  await cargarRegistros();
});

const guardar = (confirmar) => ejecutar(async () => {
  const datos = Object.fromEntries(Object.entries(fila.value).filter(([, v]) => v !== null && v !== ''));
  try {
    await api.post(`/transcripcion/${idTrabajo.value}/fila`, { fila: datos, confirmar_partida: confirmar });
  } catch (e) {
    if (e.estado !== 409) throw e;
    mensajeRepetida.value = e.message;
    repetida.value = true;
    return;
  }
  repetida.value = false;
  toasts.exito('Partida guardada');
  limpiar(false);
  await cargarRegistros();
});

const quitar = (r) => ejecutar(async () => {
  const { mensaje } = await api.post(`/transcripcion/${idTrabajo.value}/quitar`, { id_sacramento: r.id_sacramento });
  toasts.exito(mensaje);
  await cargarRegistros();
});

const limpiarArchivo = () => {
  archivo.value = null;
  repetidas.value = false;
  resultado.value = null;
  if (entrada.value) entrada.value.value = '';
};

const subirExcel = () => ejecutar(async () => {
  resultado.value = await subirArchivo(`/transcripcion/${idTrabajo.value}/excel${repetidas.value ? '?repetidas=1' : ''}`, archivo.value,
    { tipo: XLSX, headers: { 'X-Archivo': encodeURIComponent(archivo.value.name) } });
  if (resultado.value.rechazadas) toasts.error(resultado.value.mensaje);
  else toasts.exito(resultado.value.mensaje);
  await cargarRegistros();
});

const descargarRechazadas = () => {
  const bytes = Uint8Array.from(atob(resultado.value.reporte), (c) => c.charCodeAt(0));
  guardarBlob(new Blob([bytes], { type: XLSX }), 'rechazadas.xlsx');
};

onMounted(() => ejecutar(async () => {
  trabajos.value = (await api.get('/transcripcion')).datos.filter((t) => t.estado === 'EN_PROCESO');
  const pedido = Number(route.query.trabajo);
  idTrabajo.value = trabajos.value.find((t) => t.id_trabajo === pedido)?.id_trabajo ?? trabajos.value[0]?.id_trabajo ?? null;
  if (idTrabajo.value) {
    const d = await api.get(`/transcripcion/${idTrabajo.value}/columnas`);
    definicion.value = d.columnas;
    await cargarRegistros();
  }
  listo.value = true;
}));
</script>
