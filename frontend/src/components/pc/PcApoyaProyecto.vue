<template>
  <section v-if="d" id="apoya" class="scroll-mt-20 border-t border-borde bg-superficie" aria-labelledby="t-apoya">
    <div class="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 md:grid-cols-[1fr_auto] md:items-center">
      <div>
        <p class="text-sm font-semibold tracking-wide text-acento uppercase">Apoya este proyecto</p>
        <h2 id="t-apoya" class="mt-1 text-3xl font-semibold">Ayúdanos a seguir creciendo</h2>
        <p class="mt-3 max-w-2xl whitespace-pre-line text-suave">{{ d.mensaje }}</p>
        <dl class="mt-5 grid gap-1 text-sm">
          <div><dt class="inline text-suave">Banco: </dt><dd class="inline font-medium">{{ d.banco }}</dd></div>
          <div><dt class="inline text-suave">A nombre de: </dt><dd class="inline font-medium">{{ d.titular }}</dd></div>
          <div><dt class="inline text-suave">Cuenta: </dt><dd class="inline font-medium">{{ d.numero }}</dd></div>
        </dl>
        <p class="mt-4 max-w-2xl text-sm text-suave">Después de depositar, avísenos con el comprobante y le daremos una constancia. Puede donar sin dar su nombre.</p>
        <PcBoton class="mt-4" icono="volunteer_activism" @click="abrir">Ya doné: enviar el comprobante</PcBoton>
      </div>
      <img :src="QR" alt="QR para donar a Párroco Control" class="mx-auto size-56 rounded-2xl bg-white object-contain p-2 shadow" loading="lazy" />
    </div>
  </section>

  <PcDialog v-model="dialogo" titulo="Enviar el comprobante de mi donación" formulario>
    <form id="form-donacion" class="space-y-4" @submit.prevent="enviar">
      <PcInput v-model="form.monto" etiqueta="Monto que depositó (Bs)" modo-entrada="decimal" patron="^[0-9]{1,7}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido, por ejemplo 50 o 50.50" requerido />
      <PcInput v-model="form.nombre" etiqueta="Su nombre (opcional)" ayuda="Déjelo vacío para donar de forma anónima: la constancia dirá «Donante anónimo»" />
      <PcInput v-model="form.correo" etiqueta="Su correo (opcional)" tipo="email" ayuda="Para enviarle la constancia. Sin correo, la descarga con el enlace que le daremos" />
      <PcArchivo v-model="archivo" etiqueta="Comprobante del depósito: foto o PDF de hasta 5 MB" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-donacion" :cargando="cargando">Enviar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="listo" titulo="¡Gracias por su apoyo!">
    <p class="text-sm">{{ mensaje }}</p>
    <p class="mt-3 text-sm">Con este enlace privado puede ver si ya confirmamos su donación y descargar la constancia. Guárdelo y no lo comparta:</p>
    <p class="mt-2 rounded-xl border border-borde bg-elevada p-3 text-sm break-all">{{ enlaceCompleto }}</p>
    <template #pie>
      <PcBoton variante="secundario" icono="content_copy" @click="copiar">Copiar el enlace</PcBoton>
      <PcBoton icono="open_in_new" @click="router.push(enlace)">Ver mi donación</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Sección "Apoya este proyecto" del portal. Sólo aparece si la empresa activó las donaciones con una cuenta con QR.
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api, subirArchivo } from '@/services/api';
import { urlApi } from '@/services/base';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

// Es una imagen pública de la API: va como valor para que el empaquetador no la busque entre los archivos.
const QR = urlApi('/publico/donaciones/qr');
const router = useRouter();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const d = ref(null);
const dialogo = ref(false);
const listo = ref(false);
const mensaje = ref('');
const enlace = ref('');
const vacio = () => ({ monto: '', nombre: '', correo: '' });
const form = reactive(vacio());
const archivo = ref(null);
const enlaceCompleto = computed(() => `${window.location.origin}${enlace.value}`);

const limpiar = () => { Object.assign(form, vacio()); archivo.value = null; };
const abrir = () => { limpiar(); dialogo.value = true; };
const enviar = () => ejecutar(async () => {
  if (!archivo.value) { toasts.error('Suba el comprobante del depósito'); return; }
  const r = await subirArchivo(`/publico/donaciones?${new URLSearchParams({ ...form })}`, archivo.value, { tipo: 'application/octet-stream' });
  mensaje.value = r.mensaje;
  enlace.value = r.enlace;
  dialogo.value = false;
  listo.value = true;
});
const copiar = async () => {
  try {
    await navigator.clipboard.writeText(enlaceCompleto.value);
    toasts.exito('Enlace copiado');
  } catch {
    toasts.error('No se pudo copiar: selecciónelo y cópielo a mano');
  }
};

// El portal la agrega a su menú sólo si se muestra.
const emit = defineEmits(['visible']);
onMounted(async () => {
  d.value = (await api.get('/publico/donaciones').catch(() => null))?.donaciones ?? null;
  emit('visible', Boolean(d.value));
});
</script>
