<template>
  <div class="space-y-5 text-sm">
    <PcSkeleton v-if="!listo" class="h-32" />
    <template v-else>
      <section class="space-y-3 rounded-2xl border border-borde p-4" aria-labelledby="t-google">
        <h3 id="t-google" class="flex items-center gap-2 font-semibold"><PcIcono nombre="event_available" :tamano="20" class="text-acento" />Google Calendar</h3>
        <template v-if="!google?.configurado">
          <p>La conexión directa con Google Calendar todavía no está activada en este servidor. Mientras tanto, agregue su calendario con el enlace de abajo: Google lo actualiza solo cada cierta hora.</p>
        </template>
        <template v-else-if="!google.conexion">
          <p>Conecte su cuenta de Google: se crea el calendario <b>{{ google.parroquia }} (Párroco Control)</b> con sus misas, sacramentos y actividades, y cada cambio llega en un minuto, también al celular.</p>
          <ol class="list-inside list-decimal space-y-1 text-suave">
            <li>Toque «Conectar con Google» y elija su cuenta.</li>
            <li>Acepte el permiso: el sistema sólo escribe en ese calendario nuevo.</li>
            <li>Vuelve aquí y el calendario aparece en su Google Calendar.</li>
          </ol>
          <p class="text-xs text-suave">No ve ni toca sus otros calendarios. Lo que cambie ahí en Google no vuelve al sistema. <a href="/privacidad" target="_blank" rel="noopener" class="text-acento underline-offset-2 hover:underline">Política de privacidad</a></p>
          <PcBoton icono="link" :cargando="conectando" @click="conectar">Conectar con Google</PcBoton>
        </template>
        <template v-else>
          <p class="flex items-center gap-2"><PcIcono :nombre="google.conexion.estado === 'ERROR' ? 'error' : 'check_circle'" :tamano="20" :class="google.conexion.estado === 'ERROR' ? 'text-peligro' : 'text-exito'" />
            Conectado como <b>{{ google.conexion.correo }}</b></p>
          <p v-if="google.conexion.estado === 'ERROR'" class="rounded-xl bg-peligro/10 p-3 text-peligro" role="alert">{{ google.conexion.error }}</p>
          <p v-else class="text-xs text-suave">
            {{ google.conexion.sincronizado_en ? `Última sincronización: ${new Date(google.conexion.sincronizado_en).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' })}` : 'Sincronizando por primera vez…' }}
            <span v-if="google.conexion.error"> · Último intento: {{ google.conexion.error }}</span>
          </p>
          <label class="flex min-h-11 items-center gap-3"><input :checked="google.conexion.solo_mio" type="checkbox" class="size-5 accent-acento" @change="(e) => accion('alcance', { solo_mio: e.target.checked })" />Sólo lo mío (mis misas, mis grupos)</label>
          <div class="flex flex-wrap gap-2">
            <PcBoton v-if="google.conexion.estado === 'ERROR'" icono="link" :cargando="conectando" @click="conectar">Volver a conectar</PcBoton>
            <PcBoton v-else variante="secundario" icono="sync" :cargando="cargando" @click="accion('sincronizar')">Sincronizar ahora</PcBoton>
            <PcBoton variante="secundario" icono="link_off" @click="dialogoDesconectar = true">Desconectar</PcBoton>
          </div>
        </template>
      </section>

      <section v-if="enlace" class="space-y-3" aria-labelledby="t-enlace">
        <h3 id="t-enlace" class="font-semibold">Enlace para otros calendarios</h3>
        <p>Agréguelo en Google Calendar (Otros calendarios › Desde URL), en el calendario del iPhone o en Outlook. Se actualiza solo cada cierta hora.</p>
        <div class="flex items-center gap-2">
          <input :value="urlEnlace" readonly class="min-h-11 min-w-0 flex-1 rounded-xl border border-borde bg-elevada px-3 text-xs" aria-label="Enlace del calendario" @focus="(e) => e.target.select()" />
          <PcBoton icono="content_copy" @click="copiar">Copiar</PcBoton>
        </div>
        <label class="flex min-h-11 items-center gap-3"><input :checked="enlace.solo_mio" type="checkbox" class="size-5 accent-acento" @change="(e) => guardarEnlace(false, e.target.checked)" />Sólo lo mío (mis misas, mis grupos)</label>
        <p class="text-xs text-suave">Los sacramentos van sin el nombre de la persona. Si comparte el enlace por error, renuévelo: el anterior deja de funcionar.</p>
        <PcBoton variante="secundario" icono="autorenew" @click="guardarEnlace(true)">Renovar enlace</PcBoton>
      </section>
    </template>

    <PcDialog v-model="dialogoDesconectar" titulo="Desconectar Google Calendar" descripcion="Se borra el calendario de la parroquia en su cuenta de Google">
      <p class="text-sm">El calendario <b>{{ google?.parroquia }} (Párroco Control)</b> desaparecerá de {{ google?.conexion?.correo }}. Sus otros calendarios no se tocan. Puede volver a conectar cuando quiera.</p>
      <template #pie>
        <PcBoton variante="secundario" @click="dialogoDesconectar = false">Volver</PcBoton>
        <PcBoton variante="peligro" icono="link_off" :cargando="cargando" @click="desconectar">Desconectar</PcBoton>
      </template>
    </PcDialog>
  </div>
</template>

<script setup>
// Conexión del usuario con Google Calendar y enlace iCal de su calendario. Google siempre vuelve a /calendario (la
// dirección registrada en Google); esa página termina la conexión y regresa a la página desde donde se pidió.
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';


const props = defineProps({
  datos: { type: Object, default: null }, // lo que devolvió /pastoral/google, si la página ya lo tiene
});
const emit = defineEmits(['cambio']);

const route = useRoute();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const google = ref(props.datos);
const enlace = ref(null);
const listo = ref(false);
const conectando = ref(false);
const dialogoDesconectar = ref(false);

const urlEnlace = computed(() => (enlace.value ? `${window.location.origin}/api/calendario/${enlace.value.token}.ics` : ''));

const conectar = async () => {
  conectando.value = true;
  try {
    try { sessionStorage.setItem('pc-google-volver', route.fullPath); } catch { /* vuelve al calendario */ }
    window.location.assign((await api.post('/pastoral/google/conectar')).url);
  } catch (e) {
    conectando.value = false;
    toasts.error(e.message);
  }
};
const accion = (nombre, datos = {}) => ejecutar(async () => {
  const r = await api.post(`/pastoral/google/${nombre}`, datos);
  google.value = r;
  (r.mensaje?.startsWith('No se pudo') ? toasts.error : toasts.exito)(r.mensaje);
  emit('cambio', r);
});
const desconectar = async () => {
  await accion('desconectar');
  dialogoDesconectar.value = false;
};
const guardarEnlace = (renovar, solo) => ejecutar(async () => {
  const r = await api.post('/pastoral/calendario/enlace', { renovar, solo_mio: solo });
  enlace.value = r;
  if (renovar || solo !== undefined) toasts.exito(r.mensaje);
});
const copiar = async () => {
  try {
    await navigator.clipboard.writeText(urlEnlace.value);
    toasts.exito('Enlace copiado');
  } catch {
    toasts.error('No se pudo copiar: selecciónelo y cópielo a mano');
  }
};

onMounted(async () => {
  try {
    const [g, e] = await Promise.all([props.datos ? Promise.resolve(props.datos) : api.get('/pastoral/google'), api.post('/pastoral/calendario/enlace', { renovar: false })]);
    google.value = g;
    enlace.value = e;
  } catch (e) {
    toasts.error(e.message);
  } finally {
    listo.value = true;
  }
});
</script>
