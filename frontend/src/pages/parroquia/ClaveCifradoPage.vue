<template>
  <PcPageHeader titulo="Clave de cifrado" descripcion="Protege nombres, apellidos y documentos de las personas de su parroquia" />

  <div v-if="cargandoInicial" class="space-y-3"><PcSkeleton class="h-40" /></div>

  <div v-else-if="clave" class="grid gap-4 lg:grid-cols-[2fr_3fr]">
    <section class="animate-fade-in-up animate-duration-300 rounded-2xl border border-borde bg-superficie p-5">
      <div class="flex items-center gap-3">
        <span class="flex size-11 items-center justify-center rounded-xl bg-acento/10 text-acento"><PcIcono nombre="key" :tamano="24" /></span>
        <div>
          <p class="font-semibold">Versión {{ clave.version }}</p>
          <p class="text-sm text-suave">Vigente desde {{ fecha(clave.creada_en) }}</p>
        </div>
      </div>
      <p class="mt-4 text-sm text-suave">{{ Number(clave.registros_protegidos).toLocaleString('es-BO') }} registros protegidos con esta clave.</p>

      <div v-if="enCurso" class="mt-5">
        <PcProgreso etiqueta="Recifrando datos" :valor="Number(clave.procesados)" :total="Number(clave.total)" />
        <p class="mt-2 text-sm text-suave">Puede seguir trabajando; sus datos siguen disponibles.</p>
      </div>
      <p v-if="clave.ultimo_error" class="mt-4 rounded-xl bg-peligro/10 px-3 py-2.5 text-sm text-peligro">{{ clave.ultimo_error }} Sus datos están a salvo.</p>

      <div v-if="clave.acciones.length" class="mt-5 space-y-2">
        <PcBoton v-for="a in clave.acciones" :key="a.transaccion" bloque variante="secundario" :icono="a.icono" @click="abrir(a)">{{ a.descripcion }}</PcBoton>
      </div>
      <p v-else-if="!enCurso" class="mt-5 text-sm text-suave">Sólo el párroco puede rotar la clave.</p>
    </section>

    <section class="animate-fade-in-up animate-duration-300 rounded-2xl border border-borde bg-superficie p-5">
      <h2 class="text-lg font-semibold">Cómo funciona</h2>
      <ul class="mt-3 space-y-2 text-sm text-suave">
        <li>Rotar genera una clave nueva y recifra todos los registros de forma automática.</li>
        <li>La clave anterior se destruye al terminar; nadie la escribe ni la conoce.</li>
        <li>Rótela si sospecha un acceso indebido o cambia el personal de confianza.</li>
      </ul>
      <h2 class="mt-6 text-lg font-semibold">Rotaciones anteriores</h2>
      <ul v-if="historial.length" class="mt-3 divide-y divide-borde text-sm">
        <li v-for="h in historial" :key="h.id_rotacion" class="flex items-center justify-between gap-3 py-2.5">
          <span>Versión {{ h.version_origen }} a {{ h.version_destino }} · {{ fecha(h.fecha_solicitud) }}</span>
          <PcEstadoBadge :texto="estados[h.estado]?.texto ?? h.estado" :tono="estados[h.estado]?.tono" />
        </li>
      </ul>
      <p v-else class="mt-3 text-sm text-suave">Aún no se rotó la clave.</p>
    </section>
  </div>

  <PcDialog v-model="dialogo" :titulo="accion?.descripcion ?? ''">
    <div class="space-y-4">
      <p class="text-sm text-suave">Enviamos un código a {{ sesion.usuario?.correo }}. Ingréselo para confirmar.</p>
      <PcOtp v-model="codigo" @completo="confirmar" />
    </div>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton :cargando="enviando" :deshabilitado="codigo.length < 6" @click="confirmar">Confirmar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const INTERVALO_MS = 4000;

const estados = {
  COMPLETADA: { texto: 'Completada', tono: 'exito' },
  PENDIENTE: { texto: 'En cola', tono: 'info' },
  EN_PROCESO: { texto: 'En proceso', tono: 'info' },
  FALLIDA: { texto: 'Detenida', tono: 'peligro' },
};

const sesion = useSesion();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: enviando, ejecutar: ejecutarEnvio } = useCarga();

const clave = ref(null);
const historial = ref([]);
const cargado = ref(false);
const dialogo = ref(false);
const accion = ref(null);
const codigo = ref('');
let temporizador = null;

const cargandoInicial = computed(() => cargando.value && !cargado.value);
const enCurso = computed(() => ['PENDIENTE', 'EN_PROCESO'].includes(clave.value?.estado_rotacion));

const fecha = (f) => new Date(f).toLocaleDateString('es-BO', { day: 'numeric', month: 'short', year: 'numeric' });

const leer = async () => {
  const datos = await api.get('/parroquia/clave');
  clave.value = datos.clave;
  historial.value = datos.historial;
  cargado.value = true;
};

const abrir = (a) => ejecutarEnvio(async () => {
  await api.post('/parroquia/clave/codigo', { transaccion: a.transaccion });
  accion.value = a;
  codigo.value = '';
  dialogo.value = true;
});

const confirmar = () => {
  if (enviando.value) return undefined;
  return ejecutarEnvio(async () => {
    const { mensaje } = await api.post('/parroquia/clave/gestion', { transaccion: accion.value.transaccion, codigo: codigo.value });
    toasts.exito(mensaje);
    dialogo.value = false;
    await leer();
  });
};

// Sólo se consulta el avance mientras haya una rotación en curso.
watch(enCurso, (activo) => {
  clearInterval(temporizador);
  temporizador = activo ? setInterval(() => leer().catch(() => {}), INTERVALO_MS) : null;
});

onMounted(() => ejecutar(leer));
onBeforeUnmount(() => clearInterval(temporizador));
</script>
