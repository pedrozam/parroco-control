<template>
  <PcPageHeader :titulo="esNuevo ? 'Generar certificado' : 'Certificado'" :descripcion="subtitulo" />

  <PcSkeleton v-if="!listo" class="h-96" />
  <form v-else class="max-w-3xl space-y-6" @submit.prevent="guardar">
    <p v-if="cert?.motivo_anulacion" class="rounded-xl bg-peligro/10 px-3 py-2.5 text-sm text-peligro">Anulado: {{ cert.motivo_anulacion }}</p>

    <section class="grid gap-4 sm:grid-cols-2">
      <PcInput v-if="formato === 'ARZOBISPADO'" v-model="form.numero" etiqueta="Nº impreso en el formulario" modo-entrada="numeric" patron="^[0-9]{3,12}$" mensaje-patron="Sólo dígitos" :deshabilitado="!editable" />
      <PcInput v-else :model-value="cert?.numero ?? 'Se asigna al concluir'" etiqueta="Número" deshabilitado />
      <PcFecha v-model="form.fecha_emision" etiqueta="Fecha de emisión" :minimo="parametros.fecha_minima?.slice(0, 10)" :maximo="parametros.hoy?.slice(0, 10)" requerido />
      <PcInput v-model="form.solicitante" etiqueta="Solicitado por" :deshabilitado="!editable" />
      <PcInput v-model="form.firmante" etiqueta="Firmante" ayuda="Por ejemplo, P. Rimer Fernández Pinto" :deshabilitado="!editable" />
    </section>

    <section class="space-y-3">
      <h2 class="text-lg font-semibold">Arancel</h2>
      <div class="grid items-center gap-4 sm:grid-cols-3">
        <PcInput v-model="form.monto" etiqueta="Monto (Bs)" modo-entrada="decimal" patron="^[0-9]{1,7}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" :deshabilitado="!editable" />
        <label class="flex min-h-11 items-center gap-3"><input v-model="form.pagado" type="checkbox" class="size-5 accent-acento" :disabled="!editable" />Pagado</label>
        <label class="flex min-h-11 items-center gap-3"><input v-model="form.exonerado" type="checkbox" class="size-5 accent-acento" :disabled="!editable" />Exonerado</label>
      </div>
    </section>

    <section v-if="!esNuevo" class="space-y-3">
      <h2 class="text-lg font-semibold">Datos que se imprimen</h2>
      <p class="text-sm text-suave">Salen de la partida. Puede ajustarlos para este certificado sin cambiar el libro.</p>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-for="c in camposEditables" :key="c.clave" v-model="form.datos[c.clave]" :etiqueta="c.etiqueta" :deshabilitado="!editable" />
      </div>
    </section>

    <div class="sticky bottom-20 flex flex-col-reverse gap-2 rounded-2xl border border-borde bg-superficie/95 p-3 backdrop-blur sm:flex-row sm:flex-wrap sm:items-center lg:bottom-4">
      <PcBotonLimpiar v-if="editable" class="sm:mr-auto" @click="limpiar" />
      <span v-else class="sm:mr-auto" />
      <PcBoton v-if="!esNuevo && cert?.estado !== 'ANULADO'" variante="secundario" icono="picture_as_pdf" @click="verPdf">{{ cert?.estado === 'BORRADOR' ? 'Vista previa' : 'Imprimir' }}</PcBoton>
      <PcBoton v-if="puede('ANULAR_CERTIFICADO')" variante="peligro" icono="block" @click="anulando = true">Anular</PcBoton>
      <PcBoton v-if="puede('CONCLUIR_CERTIFICADO')" variante="secundario" icono="task_alt" :cargando="cargando" @click="concluir">Dar por concluido</PcBoton>
      <PcBoton v-if="editable" tipo="submit" :cargando="cargando">{{ esNuevo ? 'Generar' : 'Guardar cambios' }}</PcBoton>
    </div>
  </form>

  <PcDialog v-model="anulando" titulo="Anular certificado">
    <form id="form-anular" @submit.prevent="anular">
      <PcTextarea v-model="motivo" etiqueta="Motivo" requerido :largo="300" />
      <p v-if="cert?.formato === 'ARZOBISPADO' && cert?.numero" class="mt-2 text-sm text-suave">El Nº {{ cert.numero }} queda registrado como inutilizado y no se podrá volver a usar.</p>
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="anulando = false">Volver</PcBoton>
      <PcBoton tipo="submit" form="form-anular" variante="peligro" :cargando="cargando">Anular</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, abrirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const route = useRoute();
const router = useRouter();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();

const esNuevo = computed(() => route.params.id === 'nuevo');
const listo = ref(false);
const parametros = ref({});
const cert = ref(null);
const camposEditables = ref([]);
const anulando = ref(false);
const motivo = ref('');
const form = reactive({ numero: '', fecha_emision: '', solicitante: '', firmante: '', monto: '', pagado: false, exonerado: false, datos: {} });

const formato = computed(() => cert.value?.formato ?? parametros.value.formato);
const editable = computed(() => esNuevo.value || cert.value?.estado === 'BORRADOR');
const puede = (t) => (cert.value?.acciones ?? []).some((a) => a.transaccion === t);
const subtitulo = computed(() => cert.value?.estado_descripcion ?? (formato.value === 'ARZOBISPADO' ? 'Formulario del Arzobispado' : 'Formato propio de la parroquia'));

const limpiar = () => Object.assign(form, { numero: '', solicitante: '', firmante: '', monto: '', pagado: false, exonerado: false });

const cargar = async (id) => {
  const c = await api.get(`/certificados/${id}`);
  cert.value = c;
  Object.assign(form, {
    numero: c.formato === 'ARZOBISPADO' ? (c.numero ?? '') : '', fecha_emision: String(c.fecha_emision).slice(0, 10), solicitante: c.solicitante ?? '',
    firmante: c.firmante ?? '', monto: c.monto ?? '', pagado: c.pagado, exonerado: c.exonerado, datos: { ...c.datos },
  });
  const { campos } = await api.get(`/certificados/plantilla?tipo=${c.tipo}&formato=${c.formato}`);
  camposEditables.value = campos.filter((x) => x.clave in c.datos);
};

const guardar = () => ejecutar(async () => {
  const { mensaje, id } = await api.post('/certificados', {
    ...form,
    id_certificado: esNuevo.value ? null : cert.value.id_certificado,
    id_sacramento: Number(route.query.sacramento) || cert.value?.id_sacramento,
    transaccion: esNuevo.value ? 'GENERAR_CERTIFICADO' : 'EDITAR_CERTIFICADO',
  });
  toasts.exito(mensaje);
  if (esNuevo.value) {
    await router.replace(`/certificados/${id}`);
  }
  await cargar(id);
});

const concluir = () => ejecutar(async () => {
  await api.post('/certificados', { ...form, id_certificado: cert.value.id_certificado, transaccion: 'EDITAR_CERTIFICADO' });
  const { mensaje } = await api.post('/certificados', { id_certificado: cert.value.id_certificado, transaccion: 'CONCLUIR_CERTIFICADO' });
  toasts.exito(mensaje);
  await cargar(cert.value.id_certificado);
});

const anular = () => ejecutar(async () => {
  const { mensaje } = await api.post('/certificados', { id_certificado: cert.value.id_certificado, transaccion: 'ANULAR_CERTIFICADO', motivo: motivo.value });
  toasts.exito(mensaje);
  anulando.value = false;
  await cargar(cert.value.id_certificado);
});

const verPdf = () => ejecutar(() => abrirArchivo(`/certificados/${cert.value.id_certificado}/pdf`));

onMounted(() => ejecutar(async () => {
  parametros.value = await api.get('/certificados/parametros');
  if (esNuevo.value) form.fecha_emision = String(parametros.value.hoy).slice(0, 10);
  else await cargar(route.params.id);
  listo.value = true;
}));
</script>
