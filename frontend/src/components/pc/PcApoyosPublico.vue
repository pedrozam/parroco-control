<template>
  <section v-if="apoyos.ayuda || apoyos.becas" class="mt-8 grid gap-3 sm:grid-cols-2" aria-labelledby="t-apoyar">
    <h2 id="t-apoyar" class="font-titulo text-2xl font-semibold sm:col-span-2">Apoye a los peregrinos</h2>
    <div v-if="apoyos.ayuda" class="rounded-2xl border border-borde bg-superficie p-5 text-sm">
      <h3 class="font-semibold">Ayudar a una persona</h3>
      <p class="mt-1 text-suave">Si conoce a alguien que viaja, pídale su código de participante. Le enviaremos por correo su nombre y las cuentas para depositar.</p>
      <div class="mt-3"><PcBoton icono="volunteer_activism" @click="abrirAyuda">Ayudar con un código</PcBoton></div>
    </div>
    <div v-if="apoyos.becas" class="rounded-2xl border border-borde bg-superficie p-5 text-sm">
      <h3 class="font-semibold">Donar para becas</h3>
      <p class="mt-1 text-suave">Su donación va a un fondo con el que la organización ayuda a quienes más lo necesitan.</p>
      <p class="mt-2">Reunido: <b>{{ dinero(apoyos.becas_reunido) }}</b>{{ apoyos.becas_otorgadas ? ` · ${apoyos.becas_otorgadas} beca(s) otorgada(s)` : '' }}</p>
      <div class="mt-3"><PcBoton icono="school" @click="abrirBeca">Donar para becas</PcBoton></div>
    </div>
  </section>

  <PcDialog v-model="dialogoAyuda" titulo="Ayudar a una persona" formulario>
    <form id="form-ayuda" class="space-y-4" @submit.prevent="pedirEnlace">
      <PcInput v-model="ayuda.participante" etiqueta="Código de participante" ayuda="Son 8 letras y números; se lo da la persona que viaja" requerido />
      <PcInput v-model="ayuda.correo" etiqueta="Su correo" tipo="email" ayuda="Ahí le enviamos el nombre de la persona y cómo depositar" requerido />
      <div class="hidden" aria-hidden="true"><input v-model="ayuda.sitio_web" type="text" tabindex="-1" autocomplete="off" /></div>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(ayuda, { participante: '', correo: '' })" />
      <PcBoton variante="secundario" @click="dialogoAyuda = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-ayuda" :cargando="enviando">Continuar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoBeca" titulo="Donar para becas" :descripcion="`Montos en ${moneda}`" formulario>
    <PcAporteForm id-form="form-beca" :cuentas="apoyos.cuentas ?? []" :url-qr="(c) => `/publico/peregrinacion/${codigo}/becas/qr/${c}`" con-correo
                  :ruta="`/publico/peregrinacion/${codigo}/becas`" @enviado="enviado" />
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoBeca = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-beca">Enviar comprobante</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoListo" titulo="¡Gracias!">
    <p class="text-sm">{{ mensaje }}</p>
    <template #pie><PcBoton @click="dialogoListo = false">Entendido</PcBoton></template>
  </PcDialog>
</template>

<script setup>
// En la página pública del viaje: ayudar a una persona con su código y donar al fondo de becas.
import { reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useToasts } from '@/stores/toasts';

const props = defineProps({
  apoyos: { type: Object, required: true },
  codigo: { type: String, required: true },
  moneda: { type: String, default: '' },
});
const toasts = useToasts();
const dialogoAyuda = ref(false);
const dialogoBeca = ref(false);
const dialogoListo = ref(false);
const enviando = ref(false);
const mensaje = ref('');
const ayuda = reactive({ participante: '', correo: '', sitio_web: '' });
const dinero = (x) => `${props.moneda} ${Number(x ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const abrirAyuda = () => { Object.assign(ayuda, { participante: '', correo: '', sitio_web: '' }); dialogoAyuda.value = true; };
const abrirBeca = () => { dialogoBeca.value = true; };
const pedirEnlace = async () => {
  enviando.value = true;
  try {
    const r = await api.post(`/publico/peregrinacion/${props.codigo}/ayuda`, { ...ayuda });
    dialogoAyuda.value = false;
    mensaje.value = r.mensaje;
    dialogoListo.value = true;
  } catch (e) {
    toasts.error(e.message);
  } finally {
    enviando.value = false;
  }
};
const enviado = (m) => { dialogoBeca.value = false; mensaje.value = m; dialogoListo.value = true; };
</script>
