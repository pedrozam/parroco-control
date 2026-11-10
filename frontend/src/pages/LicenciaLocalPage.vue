<template>
  <PcPageHeader titulo="Licencia" descripcion="La vigencia de esta instalación local la da la licencia que emite Párroco Control">
    <template v-if="d?.local">
      <PcBoton variante="secundario" icono="sync" :cargando="renovando" @click="renovar">Renovar por internet</PcBoton>
      <PcBoton icono="upload_file" @click="abrir">Cargar licencia</PcBoton>
    </template>
  </PcPageHeader>

  <PcSkeleton v-if="!d" class="h-48" />
  <PcEmptyState v-else-if="!d.local" icono="cloud_done" titulo="Este sistema funciona en la nube: no usa licencia" />
  <div v-else class="grid gap-4 md:grid-cols-2">
    <section class="rounded-2xl border border-borde bg-superficie p-4">
      <h2 class="mb-3 font-semibold">Estado</h2>
      <PcEstadoBadge :texto="d.vigente ? 'Vigente' : 'Sin licencia vigente'" :tono="d.vigente ? 'exito' : 'peligro'" />
      <p v-if="d.vigente_hasta" class="mt-3 text-sm">Vigente hasta el <b>{{ dmy(d.vigente_hasta) }}</b></p>
      <p v-if="!d.vigente" class="mt-3 text-sm text-suave">{{ d.motivo }}. Puede ingresar y consultar, pero no registrar ni cambiar datos.</p>
      <p v-if="d.parroquias?.length" class="mt-3 text-sm"><span class="text-suave">Parroquias:</span> {{ d.parroquias.join(', ') }}</p>
      <p v-if="d.titular" class="mt-1 text-sm"><span class="text-suave">Titular:</span> {{ d.titular.nombres }} {{ d.titular.apellidos }}</p>
    </section>
    <section class="rounded-2xl border border-borde bg-superficie p-4">
      <h2 class="mb-3 font-semibold">Código de esta instalación</h2>
      <p class="font-mono text-2xl tracking-widest">{{ d.codigo }}</p>
      <p class="mt-3 text-sm text-suave">Párroco Control emite la licencia para este código. Si renueva el pago, la licencia se extiende con «Renovar por internet»; sin internet, pida la licencia nueva y cárguela aquí.</p>
    </section>
  </div>

  <PcDialog v-model="dialogo" titulo="Cargar licencia" descripcion="Pegue el texto de la licencia o elija el archivo .licencia que le envió Párroco Control">
    <form id="form-licencia" class="space-y-4" @submit.prevent="cargar">
      <PcTextarea v-model="texto" etiqueta="Licencia" :largo="20000" :filas="6" requerido />
      <label class="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-borde px-3 text-sm hover:bg-hover">
        <PcIcono nombre="upload_file" :tamano="20" class="text-acento" /><span>Elegir el archivo .licencia</span>
        <input type="file" accept=".licencia,.txt" class="sr-only" @change="leerArchivo" />
      </label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="texto = ''" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-licencia" :cargando="cargando">Cargar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useInstalacion } from '@/composables/useInstalacion';
import { useToasts } from '@/stores/toasts';

const toasts = useToasts();
const { recargar } = useInstalacion();
const { cargando, ejecutar } = useCarga();
const { cargando: renovando, ejecutar: ejecutarRenovar } = useCarga();
const d = ref(null);
const dialogo = ref(false);
const texto = ref('');

const dmy = (v) => String(v ?? '').split('-').reverse().join('/');
const consultar = async () => {
  const e = await api.get('/licencia-local/estado');
  d.value = e.local ? await api.get('/licencia-local/detalle') : e;
};
const abrir = () => { texto.value = ''; dialogo.value = true; };
const leerArchivo = async (e) => {
  const a = e.target.files?.[0];
  e.target.value = '';
  if (a) texto.value = (await a.text()).trim();
};
const despues = async (mensaje) => {
  toasts.exito(mensaje);
  await Promise.all([consultar(), recargar()]);
};
const cargar = () => ejecutar(async () => {
  const { mensaje } = await api.post('/licencia-local/cargar', { licencia: texto.value });
  dialogo.value = false;
  await despues(mensaje);
});
const renovar = () => ejecutarRenovar(async () => despues((await api.post('/licencia-local/renovar')).mensaje));

onMounted(consultar);
</script>
