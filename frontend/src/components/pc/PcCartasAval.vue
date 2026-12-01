<template>
  <!-- La parroquia sólo ve esta sección cuando la empresa generó su carta; la empresa la ve siempre. -->
  <section v-if="datos && (empresa || datos.parroquias.length)">
    <h2 class="mb-1 font-titulo text-lg font-semibold">Carta aval institucional</h2>
    <p v-if="empresa" class="mb-3 text-sm text-suave">Documento opcional para las parroquias que forman parte de la implementación del proyecto de grado. Genérela, imprímala para que la firme el párroco y suba el escaneo: la parroquia lo verá en su suscripción.</p>
    <ul class="space-y-3">
      <li v-for="p in datos.parroquias" :key="p.id_parroquia" class="rounded-2xl border border-borde bg-superficie p-4">
        <div class="flex flex-wrap items-center gap-3">
          <p class="min-w-0 flex-1 text-sm"><span class="font-medium">{{ p.parroquia }}</span>
            <span v-if="p.carta" class="block text-xs text-suave">Generada el {{ dmy(p.carta.fecha) }}<template v-if="p.carta.fecha_firmado"> · firmada subida el {{ dmy(p.carta.fecha_firmado) }}</template></span>
            <span v-else class="block text-xs text-suave">Sin carta aval</span></p>
          <PcEstadoBadge v-if="p.carta" :texto="p.carta.estado_descripcion" :tono="p.carta.estado_tono" />
        </div>
        <p v-if="p.carta" class="mt-3 flex gap-2 rounded-xl bg-acento/10 p-3 text-sm">
          <PcIcono nombre="school" :tamano="20" class="shrink-0 text-acento" /><span>{{ p.carta.aviso }}</span>
        </p>
        <div class="mt-3 flex flex-wrap gap-2">
          <PcBoton v-if="p.puede_generar" icono="verified" :cargando="guardando === p.id_parroquia" @click="generar(p)">Generar carta aval</PcBoton>
          <PcBoton v-if="empresa && p.carta" variante="secundario" icono="print" @click="ver(`/cartas-aval/${p.carta.id}/pdf`)">Carta para imprimir</PcBoton>
          <PcBoton v-if="p.carta?.tiene_firmado" variante="secundario" icono="visibility" @click="ver(`/cartas-aval/${p.carta.id}/firmado`)">Ver carta firmada</PcBoton>
          <PcBoton v-if="puede(p, 'SUBIR_AVAL_FIRMADO')" icono="upload_file" :cargando="guardando === p.id_parroquia" @click="elegirArchivo(p)">
            {{ p.carta.tiene_firmado ? 'Reemplazar escaneo' : 'Subir carta firmada' }}</PcBoton>
          <PcBoton v-if="puede(p, 'ANULAR_CARTA_AVAL')" variante="secundario" icono="block" @click="pedirAnular(p)">Anular</PcBoton>
        </div>
        <p v-if="!empresa && p.carta && !p.carta.tiene_firmado" class="mt-2 text-xs text-suave">Cuando la empresa suba la carta firmada, podrá verla aquí.</p>
      </li>
    </ul>
    <input ref="entrada" type="file" accept=".pdf,.jpg,.jpeg,.png" class="sr-only" @change="subir" />

    <PcDialog v-model="dialogoAnular" titulo="Anular carta aval">
      <form id="form-anular-aval" class="space-y-3" @submit.prevent="anular">
        <p class="text-sm text-suave">La parroquia deja de ver el aviso y la carta. Después se puede generar otra con la plantilla vigente.</p>
        <PcTextarea v-model="motivo" etiqueta="Motivo" :largo="300" requerido />
      </form>
      <template #pie>
        <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
        <PcBoton variante="secundario" @click="dialogoAnular = false">Volver</PcBoton>
        <PcBoton variante="peligro" tipo="submit" form="form-anular-aval" :cargando="guardando !== null">Anular</PcBoton>
      </template>
    </PcDialog>
  </section>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue';
import { abrirArchivo, api, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const props = defineProps({
  base: { type: String, required: true }, // '/parroquia/suscripcion' o '/empresa/cobro'
  empresa: { type: Boolean, default: false },
  idSuscripcion: { type: Number, default: null }, // sólo la empresa
});

const toasts = useToasts();
const { ejecutar } = useCarga();
const datos = ref(null);
const guardando = ref(null);
const entrada = ref(null);
const destino = ref(null);
const dialogoAnular = ref(false);
const anulando = ref(null);
const motivo = ref('');

const dmy = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const puede = (p, tr) => p.carta?.acciones?.some((a) => a.transaccion === tr);

const cargar = () => ejecutar(async () => {
  datos.value = await api.get(`${props.base}/cartas-aval${props.empresa ? `?id_suscripcion=${props.idSuscripcion}` : ''}`);
});
const ver = (ruta) => ejecutar(() => abrirArchivo(`${props.base}${ruta}`));

// Acciones que esperan respuesta: el botón de la parroquia muestra la carga y los errores salen como aviso.
const conGuardado = async (clave, fn) => {
  guardando.value = clave;
  try {
    await fn();
  } catch (e) {
    toasts.error(e.message);
  } finally {
    guardando.value = null;
  }
};

const generar = (p) => conGuardado(p.id_parroquia, async () => {
  const { mensaje, id } = await api.post(`${props.base}/cartas-aval`, { transaccion: 'GENERAR_CARTA_AVAL', id_parroquia: p.id_parroquia });
  toasts.exito(mensaje);
  await cargar();
  await abrirArchivo(`${props.base}/cartas-aval/${id}/pdf`);
});

const elegirArchivo = (p) => { destino.value = p; entrada.value.click(); };
const subir = (e) => {
  const a = e.target.files?.[0];
  e.target.value = '';
  const p = destino.value;
  if (!a || !p) return;
  if (a.size > 5 * 1024 * 1024) { toasts.error('El archivo no puede pasar de 5 MB'); return; }
  conGuardado(p.id_parroquia, async () => {
    const { mensaje } = await subirArchivo(`${props.base}/cartas-aval/${p.carta.id}/firmado`, a, { tipo: 'application/octet-stream' });
    toasts.exito(mensaje);
    await cargar();
  });
};

const pedirAnular = (p) => { anulando.value = p; motivo.value = ''; dialogoAnular.value = true; };
const anular = () => conGuardado(anulando.value.id_parroquia, async () => {
  const { mensaje } = await api.post(`${props.base}/cartas-aval`, { transaccion: 'ANULAR_CARTA_AVAL', id: anulando.value.carta.id, motivo: motivo.value });
  toasts.exito(mensaje);
  dialogoAnular.value = false;
  await cargar();
});

onMounted(cargar);
watch(() => props.idSuscripcion, cargar);
defineExpose({ cargar });
</script>
