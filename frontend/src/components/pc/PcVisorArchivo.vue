<template>
  <DialogRoot :open="!!visor.actual" @update:open="(v) => !v && visor.cerrar()">
    <DialogPortal>
      <DialogOverlay class="animate-fade-in animate-duration-200 fixed inset-0 z-60 bg-black/80 backdrop-blur-sm" />
      <DialogContent :aria-describedby="undefined"
        class="fixed inset-0 z-60 flex flex-col bg-fondo sm:inset-6 sm:rounded-2xl sm:border sm:border-borde sm:shadow-2xl">
        <header class="flex items-center gap-2 border-b border-borde px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <DialogTitle class="min-w-0 flex-1 truncate px-2 font-semibold">{{ visor.actual?.nombre }}</DialogTitle>
          <template v-if="esImagen">
            <button type="button" class="flex size-11 items-center justify-center rounded-lg text-suave hover:bg-hover" aria-label="Alejar" @click="zoom = Math.max(0.5, zoom - 0.25)"><PcIcono nombre="zoom_out" /></button>
            <button type="button" class="flex size-11 items-center justify-center rounded-lg text-suave hover:bg-hover" aria-label="Acercar" @click="zoom = Math.min(4, zoom + 0.25)"><PcIcono nombre="zoom_in" /></button>
          </template>
          <button v-if="puedeImprimir" type="button" class="flex h-11 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium text-texto hover:bg-hover disabled:opacity-50"
            aria-label="Imprimir" :disabled="imprimiendo" @click="imprimir"><PcIcono nombre="print" /><span class="hidden sm:inline">Imprimir</span></button>
          <button type="button" class="flex size-11 items-center justify-center rounded-lg text-suave hover:bg-hover" aria-label="Descargar" @click="descargar"><PcIcono nombre="download" /></button>
          <DialogClose class="flex size-11 items-center justify-center rounded-lg text-suave hover:bg-hover" aria-label="Cerrar"><PcIcono nombre="close" /></DialogClose>
        </header>
        <div ref="area" class="min-h-0 flex-1 overflow-auto bg-hover/40 p-2 sm:p-4" data-pc-visor>
          <div v-if="esImagen" class="flex min-h-full items-center justify-center">
            <img :src="visor.actual.url" :alt="visor.actual.nombre" class="max-w-none rounded-lg bg-white" :style="{ width: `${zoom * 100}%`, maxWidth: zoom === 1 ? '100%' : 'none' }" />
          </div>
          <template v-else-if="esPdf">
            <p v-if="cargandoPdf" class="py-10 text-center text-suave">Cargando el documento…</p>
            <div ref="paginas" class="mx-auto flex max-w-4xl flex-col items-center gap-3" />
          </template>
          <div v-else class="py-10 text-center text-suave">
            <p>Este archivo no se puede mostrar aquí.</p>
            <PcBoton class="mt-3" icono="download" @click="descargar">Descargarlo</PcBoton>
          </div>
          <p v-if="errorPdf" class="py-10 text-center text-peligro">No se pudo mostrar el documento. Puede descargarlo.</p>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup>
// Muestra fotos y PDF dentro del sistema. El PDF se dibuja página por página para que también se vea en el celular.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { registerPlugin } from '@capacitor/core';
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import { useVisor } from '@/stores/visor';
import { useToasts } from '@/stores/toasts';
import { guardarBlob } from '@/services/api';
import { esApp } from '@/services/base';

const visor = useVisor();
const zoom = ref(1);
const paginas = ref(null);
const area = ref(null);
const cargandoPdf = ref(false);
const errorPdf = ref(false);
const imprimiendo = ref(false);
const Impresora = registerPlugin('Impresora');

const esImagen = computed(() => visor.actual?.tipo.startsWith('image/'));
const esPdf = computed(() => visor.actual?.tipo === 'application/pdf');
// En la app de Android se imprimen los PDF (diálogo de impresión de Android); en el navegador, también las fotos.
const puedeImprimir = computed(() => esPdf.value || (esImagen.value && !esApp()));

let turno = 0;
const dibujarPdf = async (url) => {
  const mio = ++turno;
  cargandoPdf.value = true;
  errorPdf.value = false;
  try {
    const pdfjs = await import('pdfjs-dist');
    // El worker se empaqueta como .js: un .mjs suelto lo sirve nginx como application/octet-stream y el navegador lo rechaza.
    if (!pdfjs.GlobalWorkerOptions.workerPort) {
      const { default: PdfWorker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?worker');
      pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker();
    }
    const doc = await pdfjs.getDocument({ url }).promise;
    await nextTick();
    if (mio !== turno || !paginas.value) return;
    cargandoPdf.value = false;
    const ancho = Math.min(area.value.clientWidth - 16, 900);
    const escalaPantalla = window.devicePixelRatio || 1;
    for (let n = 1; n <= doc.numPages; n++) {
      const pagina = await doc.getPage(n);
      if (mio !== turno || !paginas.value) return;
      const base = pagina.getViewport({ scale: 1 });
      const vista = pagina.getViewport({ scale: (ancho / base.width) * escalaPantalla });
      const lienzo = document.createElement('canvas');
      lienzo.width = vista.width;
      lienzo.height = vista.height;
      lienzo.style.width = `${ancho}px`;
      lienzo.className = 'rounded-lg bg-white shadow';
      lienzo.setAttribute('aria-label', `Página ${n} de ${doc.numPages}`);
      paginas.value.appendChild(lienzo);
      await pagina.render({ canvasContext: lienzo.getContext('2d'), viewport: vista }).promise;
    }
  } catch {
    if (mio === turno) { cargandoPdf.value = false; errorPdf.value = true; }
  }
};

watch(() => visor.actual, async (a) => {
  quitarMarco();
  zoom.value = 1;
  turno++;
  errorPdf.value = false;
  paginas.value?.replaceChildren();
  if (a?.tipo === 'application/pdf') { await nextTick(); dibujarPdf(a.url); }
});

// En la app de Android se guarda en el teléfono y se ofrece abrirlo o enviarlo; en el navegador, una descarga normal.
const descargar = async () => {
  const { url, nombre } = visor.actual;
  if (!esApp()) {
    Object.assign(document.createElement('a'), { href: url, download: nombre }).click();
    return;
  }
  await guardarBlob(await (await fetch(url)).blob(), nombre).catch((e) => useToasts().error(e.message));
};

// Imprimir sin descargar. En el navegador, el archivo se carga en un marco oculto y se abre el diálogo de impresión del
// propio navegador (con el tamaño de hoja del PDF: carta, media carta o factura). En la app de Android, el WebView no
// imprime: se pasa el PDF al diálogo de impresión de Android (ImpresoraPlugin).
let marco = null;
const quitarMarco = () => { marco?.remove(); marco = null; };

const aBase64 = (b) => new Promise((resolve, reject) => {
  const lector = new FileReader();
  lector.onload = () => resolve(String(lector.result).split(',')[1]);
  lector.onerror = () => reject(lector.error);
  lector.readAsDataURL(b);
});

const imprimir = async () => {
  const { url, nombre } = visor.actual;
  imprimiendo.value = true;
  try {
    if (esApp()) {
      await Impresora.imprimir({ base64: await aBase64(await (await fetch(url)).blob()), nombre });
      return;
    }
    quitarMarco();
    marco = Object.assign(document.createElement('iframe'), { src: url, title: 'Impresión' });
    marco.setAttribute('aria-hidden', 'true');
    Object.assign(marco.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0', visibility: 'hidden' });
    await new Promise((resolve) => {
      marco.onload = () => setTimeout(() => {
        try {
          marco.contentWindow.focus();
          marco.contentWindow.print();
        } catch {
          // Si el navegador no deja imprimir desde el marco, se abre el archivo en otra pestaña para imprimirlo desde ahí.
          window.open(url, '_blank');
        }
        resolve();
      }, 250);
      document.body.appendChild(marco);
    });
  } catch (e) {
    useToasts().error(e?.message || 'No se pudo imprimir el documento');
  } finally {
    imprimiendo.value = false;
  }
};

onBeforeUnmount(quitarMarco);
</script>
