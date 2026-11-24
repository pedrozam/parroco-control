<template>
  <template v-if="visible">
    <button type="button" :class="clase" :aria-label="texto" @click="instalar">
      <PcIcono :nombre="plataforma === 'android' && apk ? 'android' : plataforma === 'escritorio' ? 'install_desktop' : 'install_mobile'" :tamano="20" />
      <span :class="compacto && 'sr-only sm:not-sr-only'">{{ compacto ? 'Instalar' : texto }}</span>
    </button>

    <PcDialog v-model="ayuda.abierto" :titulo="ayuda.titulo">
      <div class="space-y-3 text-sm">
        <template v-if="ayuda.tipo === 'apk'">
          <p>La descarga de <b>Párroco Control {{ apk?.version }}</b> ({{ apk?.tamano_mb }} MB) ya empezó.</p>
          <ol class="list-decimal space-y-1.5 pl-5">
            <li>Abre el archivo <b>parroco-control.apk</b> desde la notificación de descarga o desde Archivos.</li>
            <li>Si Android lo pide, permite <b>instalar apps de este origen</b> para tu navegador o tu gestor de archivos.</li>
            <li>Pulsa <b>Instalar</b> y abre Párroco Control desde tu pantalla de inicio.</li>
          </ol>
          <p class="text-suave">Si ya la tenías, se actualiza sin perder nada. Después, la app avisa sola cuando haya una versión nueva.</p>
        </template>
        <template v-else-if="ayuda.tipo === 'ios'">
          <ol class="list-decimal space-y-1.5 pl-5">
            <li>Abre esta página en <b>Safari</b>.</li>
            <li>Toca <b>Compartir</b> <PcIcono nombre="ios_share" :tamano="16" class="align-middle" />.</li>
            <li>Elige <b>Agregar a inicio</b> y luego <b>Agregar</b>.</li>
          </ol>
          <p class="text-suave">Párroco Control queda en tu pantalla de inicio como una app.</p>
        </template>
        <template v-else>
          <p v-if="nav === 'Firefox' || nav === 'Safari'">
            {{ nav }} no permite instalar aplicaciones web. Abre <b>{{ dominio }}</b> en <b>Microsoft Edge</b> o <b>Google Chrome</b> y pulsa de nuevo <b>Instalar</b>.
          </p>
          <template v-else>
            <p>Tu navegador no mostró el instalador automático. Puedes instalarlo así:</p>
            <ol class="list-decimal space-y-1.5 pl-5">
              <li>Busca el ícono <PcIcono nombre="install_desktop" :tamano="16" class="align-middle" /> al final de la barra de direcciones, o abre el menú <b>⋮</b> del navegador.</li>
              <li>Elige <b>{{ nav === 'Edge' ? 'Aplicaciones > Instalar este sitio como una aplicación' : 'Transmitir, guardar y compartir > Instalar página como aplicación' }}</b>.</li>
              <li>Confirma con <b>Instalar</b>. Párroco Control queda en el menú Inicio (o en Aplicaciones, en una Mac) y en la barra de tareas.</li>
            </ol>
            <p class="text-suave">Si ya lo instalaste, ábrelo desde el menú Inicio.</p>
          </template>
        </template>
      </div>
      <template #pie><PcBoton @click="ayuda.abierto = false">Entendido</PcBoton></template>
    </PcDialog>
  </template>
</template>

<script setup>
// Botón «Instalar» del portal y de la página de cada parroquia: el APK en Android, la app del navegador en Windows o Mac
// e instrucciones en iPhone. No aparece dentro de la app ni cuando ya se abrió como app instalada.
import { computed, onMounted, reactive, ref } from 'vue';
import { APK, instalacion, instalarDelNavegador, navegador, plataformaInstalacion, versionApk } from '@/services/instalar';

// compacto: en la cabecera, sólo el ícono en pantallas chicas.
defineProps({ clase: { type: String, default: '' }, compacto: { type: Boolean, default: false } });

const plataforma = plataformaInstalacion();
const nav = navegador();
const dominio = window.location.host;
const apk = ref(null);
const ayuda = reactive({ abierto: false, tipo: '', titulo: '' });

const visible = computed(() => plataforma !== 'app' && !instalacion.instalada);
const texto = computed(() => (plataforma === 'android' && apk.value ? `Instalar app${apk.value.version ? ` ${apk.value.version}` : ''}` : 'Instalar'));

const descargarApk = () => {
  const a = Object.assign(document.createElement('a'), { href: APK, download: 'parroco-control.apk' });
  document.body.appendChild(a);
  a.click();
  a.remove();
  Object.assign(ayuda, { abierto: true, tipo: 'apk', titulo: 'Instalar en tu Android' });
};

const instalar = async () => {
  if (plataforma === 'android' && apk.value) return descargarApk();
  if (plataforma === 'ios') return Object.assign(ayuda, { abierto: true, tipo: 'ios', titulo: 'Instalar en tu iPhone' });
  if (instalacion.aviso) {
    await instalarDelNavegador();
    return undefined;
  }
  return Object.assign(ayuda, { abierto: true, tipo: 'escritorio', titulo: plataforma === 'android' ? 'Instalar en tu Android' : 'Instalar en tu computadora' });
};

onMounted(async () => {
  if (plataforma === 'android') apk.value = await versionApk();
});
</script>
