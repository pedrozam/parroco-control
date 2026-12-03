<template>
  <PcDialog :model-value="true" :titulo="esNuevo ? 'Generar certificado' : 'Certificado'" :descripcion="subtitulo" ancho="amplio" formulario @update:model-value="cerrar">
  <PcSkeleton v-if="!listo" class="h-96" />
  <form v-else id="form-certificado" class="space-y-6" @submit.prevent="guardar">
    <p v-if="cert?.motivo_anulacion" class="rounded-xl bg-peligro/10 px-3 py-2.5 text-sm text-peligro">Anulado: {{ cert.motivo_anulacion }}</p>

    <section class="grid gap-4 sm:grid-cols-2">
      <PcInput v-if="formato === 'ARZOBISPADO'" v-model="form.numero" etiqueta="Nº impreso en el formulario" modo-entrada="numeric" patron="^[0-9]{3,12}$" mensaje-patron="Sólo dígitos" :deshabilitado="!editable" />
      <PcInput v-else :model-value="cert?.numero ?? 'Se asigna al concluir'" etiqueta="Número" deshabilitado />
      <PcFecha v-model="form.fecha_emision" etiqueta="Fecha de emisión" :minimo="parametros.fecha_minima?.slice(0, 10)" :maximo="parametros.hoy?.slice(0, 10)" requerido />
      <PcSolicitante v-model:id-persona="form.id_solicitante" v-model:nombre="form.solicitante" etiqueta="Solicitado por" :deshabilitar="!editable" />
      <div class="space-y-3">
        <PcSelect v-model="idFirmante" etiqueta="Firmante" :opciones="firmantes" limpiable :buscable="false" ayuda="Elija del clero" :deshabilitar="!editable" />
        <PcInput v-if="idFirmante === OTRO" v-model="form.firmante" etiqueta="Otro firmante" :deshabilitado="!editable" />
      </div>
    </section>

    <section v-if="cert" class="space-y-3">
      <h2 class="text-lg font-semibold">Arancel</h2>
      <PcCobro origen="CERTIFICADO" :id-origen="cert.id_certificado" />
    </section>

    <section v-if="!esNuevo" class="space-y-3">
      <h2 class="text-lg font-semibold">Datos que se imprimen</h2>
      <p class="text-sm text-suave">Salen de la partida. Puede ajustarlos para este certificado sin cambiar el libro.</p>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-for="c in camposEditables" :key="c.clave" v-model="form.datos[c.clave]" :etiqueta="c.etiqueta" :deshabilitado="!editable" />
      </div>
    </section>

  </form>

  <PcDialog v-model="eligiendoFormato" titulo="Imprimir certificado">
    <form id="form-imprimir" @submit.prevent="imprimir">
      <PcSelect v-model="formatoImpresion" etiqueta="Formato" :opciones="cert?.formatos ?? []" :buscable="false" :limpiable="false" requerido
        ayuda="Elija el formato" />
      <p class="mt-2 text-xs text-suave">Se usa la plantilla de ese formato configurada para el sacramento.</p>
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="eligiendoFormato = false">Volver</PcBoton>
      <PcBoton tipo="submit" form="form-imprimir" icono="picture_as_pdf" :cargando="cargando">{{ cert?.estado === 'BORRADOR' ? 'Vista previa' : 'Imprimir' }}</PcBoton>
    </template>
  </PcDialog>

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

  <template #pie>
    <PcBotonLimpiar v-if="editable" class="sm:mr-auto" @click="limpiar" />
    <PcBoton variante="secundario" @click="cerrar">Cerrar</PcBoton>
    <PcEliminar v-if="!esNuevo" clave="CERTIFICADOS" :id="Number(route.params.id)" nombre="este certificado" @eliminado="cerrar" />
    <PcBoton v-if="!esNuevo && cert?.estado !== 'ANULADO'" variante="secundario" icono="picture_as_pdf" @click="verPdf">{{ cert?.estado === 'BORRADOR' ? 'Vista previa' : 'Imprimir' }}</PcBoton>
    <PcBoton v-if="puede('ANULAR_CERTIFICADO')" variante="peligro" icono="block" @click="anulando = true">Anular</PcBoton>
    <PcBoton v-if="puede('CONCLUIR_CERTIFICADO')" variante="secundario" icono="task_alt" :cargando="cargando" @click="concluir">Dar por concluido</PcBoton>
    <PcBoton v-if="editable" tipo="submit" form="form-certificado" :cargando="cargando">{{ esNuevo ? 'Generar' : 'Guardar cambios' }}</PcBoton>
  </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, abrirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useCerrarDialogo } from '@/composables/useCerrarDialogo';
import { useToasts } from '@/stores/toasts';

const route = useRoute();
const router = useRouter();
const cerrar = useCerrarDialogo('/certificados');
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();

const esNuevo = computed(() => route.params.id === 'nuevo');
const listo = ref(false);
const parametros = ref({});
const cert = ref(null);
const camposEditables = ref([]);
const anulando = ref(false);
const motivo = ref('');
const form = reactive({ numero: '', fecha_emision: '', solicitante: '', id_solicitante: null, firmante: '', datos: {} });

// El firmante se elige del clero; "Otro" queda para quien no está registrado.
const OTRO = 0;
const clero = ref([]);
const idFirmante = ref(null);
const firmantes = computed(() => [...clero.value.map((c) => ({ id: c.id, nombre: c.nombre })), { id: OTRO, nombre: 'Otro firmante' }]);
const elegirFirmante = (nombre) => {
  idFirmante.value = nombre ? (clero.value.find((c) => c.nombre === nombre)?.id ?? OTRO) : null;
};
watch(idFirmante, (id) => {
  if (id !== OTRO) form.firmante = clero.value.find((c) => c.id === id)?.nombre ?? '';
});

const formato = computed(() => cert.value?.formato ?? parametros.value.formato);
const editable = computed(() => esNuevo.value || cert.value?.estado === 'BORRADOR');
const puede = (t) => (cert.value?.acciones ?? []).some((a) => a.transaccion === t);
const subtitulo = computed(() => cert.value?.estado_descripcion ?? (formato.value === 'ARZOBISPADO' ? 'Formulario del Arzobispado' : 'Formato propio de la parroquia'));

const limpiar = () => {
  Object.assign(form, { numero: '', solicitante: '', id_solicitante: null, firmante: '' });
  idFirmante.value = null;
};

const cargar = async (id) => {
  const c = await api.get(`/certificados/${id}`);
  cert.value = c;
  Object.assign(form, {
    numero: c.formato === 'ARZOBISPADO' ? (c.numero ?? '') : '', fecha_emision: String(c.fecha_emision).slice(0, 10), solicitante: c.solicitante ?? '', id_solicitante: c.id_solicitante,
    firmante: c.firmante ?? '', datos: { ...c.datos },
  });
  elegirFirmante(c.firmante);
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
    await router.replace(route.path.replace(/nuevo$/, String(id)));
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

// Con más de un formato configurado para el sacramento se elige en cuál imprimir; si hay uno solo, se imprime directo.
const eligiendoFormato = ref(false);
const formatoImpresion = ref(null);
const imprimir = () => ejecutar(async () => {
  await abrirArchivo(`/certificados/${cert.value.id_certificado}/pdf?formato=${formatoImpresion.value ?? cert.value.formato}`);
  eligiendoFormato.value = false;
});
const verPdf = () => {
  formatoImpresion.value = cert.value.formato;
  if ((cert.value.formatos ?? []).length > 1) eligiendoFormato.value = true;
  else imprimir();
};

onMounted(() => ejecutar(async () => {
  const [p, c] = await Promise.all([api.get('/certificados/parametros'), api.get('/parroquia/clero?ministros=OBISPO,SACERDOTE,DIACONO')]);
  parametros.value = p;
  clero.value = c.datos.filter((x) => !x.inactivo);
  if (esNuevo.value) {
    form.fecha_emision = String(p.hoy).slice(0, 10);
    form.firmante = p.firmante_sugerido ?? '';
    elegirFirmante(form.firmante);
  } else {
    await cargar(route.params.id);
  }
  listo.value = true;
}));
</script>
