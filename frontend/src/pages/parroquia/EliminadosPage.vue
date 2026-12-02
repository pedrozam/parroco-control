<template>
  <PcPageHeader titulo="Registros eliminados" descripcion="Copia de lo que el párroco eliminó: qué era, quién lo eliminó, cuándo y por qué" />

  <PcTable :columnas="columnas" :filas="filas" :cargando="cargando" icono-vacio="delete_history" texto-vacio="Todavía no se eliminó ningún registro">
    <template #registro="{ fila }">
      <span class="font-medium">{{ fila.etiqueta }}</span>
      <span class="block text-xs text-suave">{{ fila.descripcion }}{{ fila.relacionados ? ` · con ${fila.relacionados} registro(s) relacionado(s), también copiados` : '' }}</span>
    </template>
    <template #fecha="{ fila }">{{ new Date(fila.fecha).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' }) }}</template>
    <template #acciones="{ fila }">
      <div class="flex justify-end"><PcBoton variante="secundario" icono="data_object" @click="viendo = fila">Ver copia</PcBoton></div>
    </template>
  </PcTable>

  <PcDialog :model-value="Boolean(viendo)" titulo="Copia del registro" :descripcion="viendo ? `${viendo.descripcion} · ${viendo.etiqueta}` : null" ancho="amplio" @update:model-value="viendo = null">
    <dl v-if="viendo" class="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[12rem_1fr]">
      <template v-for="(v, k) in visibles(viendo.datos)" :key="k">
        <dt class="text-suave">{{ k }}</dt>
        <dd class="break-all">{{ v }}</dd>
      </template>
    </dl>
    <p class="mt-3 text-xs text-suave">Los datos cifrados (nombres de personas) se guardan cifrados y no se muestran aquí.</p>
    <template #pie><PcBoton variante="secundario" @click="viendo = null">Cerrar</PcBoton></template>
  </PcDialog>
</template>

<script setup>
// Copias de los registros eliminados, para el párroco. Si se borró algo por error, aquí están sus datos.
import { onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';

const columnas = [
  { campo: 'registro', titulo: 'Registro' },
  { campo: 'motivo', titulo: 'Motivo' },
  { campo: 'usuario', titulo: 'Eliminó' },
  { campo: 'fecha', titulo: 'Fecha' },
];
const { cargando, ejecutar } = useCarga();
const filas = ref([]);
const viendo = ref(null);

// Se muestran los datos legibles: sin cifrados (bytea en hexadecimal), sin vacíos ni datos de control.
const visibles = (d) => Object.fromEntries(Object.entries(d ?? {})
  .filter(([k, v]) => v !== null && v !== '' && !k.endsWith('_cif') && !['transaccion', 'version_clave'].includes(k) && !(typeof v === 'string' && v.startsWith('\\x')))
  .map(([k, v]) => [k.replaceAll('_', ' '), typeof v === 'object' ? JSON.stringify(v) : String(v)]));

onMounted(() => ejecutar(async () => { filas.value = (await api.get('/parroquia/eliminados')).datos; }));
</script>
