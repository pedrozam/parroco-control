<template>
  <!-- Los datos con que se arma el contrato o el certificado. Pide lo que falta y deja corregir lo que hay; al generar,
       lo cambiado se guarda en su registro: feligrés, personal, usuario (sólo el celular) y clero (la cédula de quien firma). -->
  <div v-if="cargando" class="text-sm text-suave">Cargando los datos de la persona…</div>
  <div v-else-if="datos" class="space-y-4">
    <div v-if="fichaFalta.length" class="flex flex-wrap items-center gap-3 rounded-xl border border-alerta/40 bg-alerta/10 p-3 text-sm">
      <PcIcono nombre="warning" :tamano="18" class="shrink-0 text-alerta" />
      <span class="min-w-0 flex-1">Falta en la ficha del personal: {{ fichaFalta.join(', ') }}. Complétela con «Editar» y vuelva a generar.</span>
    </div>

    <fieldset class="space-y-4 rounded-2xl border border-borde p-4">
      <legend class="px-1 text-sm font-semibold">Quien firma por la parroquia</legend>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="m.firmante" etiqueta="Nombre" requerido :ayuda="datos.representante ? 'El párroco registrado' : 'No hay un párroco registrado en el clero'" />
        <PcInput v-if="!certificado" v-model="m.ci_firmante" etiqueta="Cédula de identidad" requerido mayusculas
          :ayuda="datos.id_clero_firmante && esRepresentante ? 'Se guarda en la ficha del clero' : 'Sólo para este documento'" />
        <PcInput v-else v-model="m.cargo_firmante" etiqueta="Cargo" ayuda="Si lo deja vacío: Párroco" />
      </div>
    </fieldset>

    <fieldset class="space-y-4 rounded-2xl border border-borde p-4">
      <legend class="px-1 text-sm font-semibold">{{ datos.nombre }}</legend>
      <p class="text-xs text-suave">Lo que cambie aquí se guarda en su registro de feligrés{{ datos.usuario ? ' y el celular, también en su usuario del sistema' : '' }}.</p>
      <div v-if="datos.documento" class="text-sm"><span class="text-suave">Documento:</span> {{ datos.documento }}</div>
      <div v-else class="grid gap-4 sm:grid-cols-[1fr_1fr_8rem]">
        <PcSelect v-model="m.doc_tipo" etiqueta="Tipo de documento" :opciones="tiposDoc" :buscable="false" requerido />
        <PcInput v-model="m.doc_numero" etiqueta="Número" :patron="tipoDoc?.atributos?.patron" :mensaje-patron="tipoDoc?.atributos?.mensaje" mayusculas requerido />
        <PcInput v-if="tipoDoc?.atributos?.admite_complemento" v-model="m.doc_complemento" etiqueta="Complemento" mayusculas />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelectClasificador v-model="m.id_sexo" grupo="SEXO" etiqueta="Sexo" :requerido="certificado" />
        <template v-if="!certificado">
          <PcFecha v-model="m.fecha_nacimiento" etiqueta="Fecha de nacimiento" :maximo="maxNacimiento" requerido />
          <PcSelectClasificador v-model="m.id_estado_civil" grupo="ESTADO_CIVIL" etiqueta="Estado civil" requerido />
          <PcInput v-model="m.nacionalidad" etiqueta="Nacionalidad" requerido />
        </template>
      </div>
      <template v-if="!certificado">
        <PcInput v-model="m.direccion" etiqueta="Domicilio" requerido />
        <PcInput v-model="m.celular" etiqueta="Celular" tipo="tel" />
      </template>
    </fieldset>

    <fieldset class="space-y-4 rounded-2xl border border-borde p-4">
      <legend class="px-1 text-sm font-semibold">El servicio</legend>
      <p class="text-xs text-suave">El cargo y las funciones se guardan en la ficha del personal.</p>
      <PcInput v-model="m.cargo" etiqueta="Cargo" :requerido="!certificado && datos.tipo === 'CONTRATO_TRABAJO'" />
      <PcTextarea v-model="m.funciones" :etiqueta="datos.tipo === 'VOLUNTARIADO' ? 'En qué colabora' : 'Funciones'" :filas="2" :largo="600"
        :requerido="!certificado && !m.cargo" :ayuda="m.cargo ? 'Si lo deja vacío se usan el cargo y el área' : ''" />
      <PcInput v-if="!certificado && !datos.direccion_parroquia" v-model="m.lugar" etiqueta="Lugar de trabajo"
        ayuda="La parroquia no tiene dirección registrada: indique dónde se presta el servicio" requerido />
    </fieldset>
  </div>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { api } from '@/services/api';

const props = defineProps({
  idPersonal: { type: Number, required: true },
  certificado: { type: Boolean, default: false },
});

const cargando = ref(false);
const datos = ref(null);
const tiposDoc = ref([]);
const m = reactive({});

const tipoDoc = computed(() => tiposDoc.value.find((t) => t.id === m.doc_tipo));
const esRepresentante = computed(() => (m.firmante || '').trim() === (datos.value?.representante || '').trim());
const maxNacimiento = computed(() => {
  const h = new Date();
  return `${h.getFullYear() - 14}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`;
});
// Lo que no se puede completar aquí: está en la ficha del personal.
const fichaFalta = computed(() => {
  const d = datos.value;
  if (!d || props.certificado) return [];
  const f = [];
  if (d.tipo === 'CONTRATO_TRABAJO' && !Number(d.sueldo_mensual)) f.push('el sueldo mensual');
  if (d.tipo === 'CONTRATO_TRABAJO' && !d.horario?.length) f.push('el horario de trabajo');
  if (d.tipo === 'SERVICIOS_EVENTUALES' && !(d.modalidad_pago === 'DIARIO' ? Number(d.pago_diario) : Number(d.sueldo_mensual))) f.push('el pago');
  return f;
});

const iniciar = () => {
  const d = datos.value;
  Object.assign(m, {
    firmante: d.representante ?? '', ci_firmante: d.ci_firmante ?? '', cargo_firmante: '',
    doc_tipo: tiposDoc.value.find((t) => t.codigo === 'CI_NACIONAL')?.id ?? null, doc_numero: '', doc_complemento: '',
    id_sexo: d.id_sexo ?? null, fecha_nacimiento: String(d.fecha_nacimiento ?? '').slice(0, 10), id_estado_civil: d.id_estado_civil ?? null,
    nacionalidad: d.nacionalidad || 'boliviana', direccion: d.direccion ?? '', celular: d.celular ?? '',
    cargo: d.cargo ?? '', funciones: d.funciones ?? '', lugar: '',
  });
};
const cargar = async () => {
  cargando.value = true;
  try {
    const [d, t] = await Promise.all([
      api.get(`/personal/personas/${props.idPersonal}/datos-documento`),
      tiposDoc.value.length ? null : api.get('/parametricas/clasificador/TIPO_DOCUMENTO'),
    ]);
    if (t) tiposDoc.value = t.datos;
    datos.value = d;
    iniciar();
  } finally {
    cargando.value = false;
  }
};
watch(() => props.idPersonal, cargar, { immediate: true });

// Lo que cambió respecto de lo registrado, para guardarlo en su registro. Lo vacío no se manda: no borra nada.
const completar = () => {
  const d = datos.value;
  const c = {};
  const si = (campo, valor, antes) => { if (valor !== '' && valor !== null && valor !== undefined && String(valor) !== String(antes ?? '')) c[campo] = valor; };
  si('id_sexo', m.id_sexo, d.id_sexo);
  si('cargo', m.cargo.trim(), d.cargo);
  si('funciones', m.funciones.trim(), d.funciones);
  if (!props.certificado) {
    si('fecha_nacimiento', m.fecha_nacimiento, String(d.fecha_nacimiento ?? '').slice(0, 10));
    si('id_estado_civil', m.id_estado_civil, d.id_estado_civil);
    si('nacionalidad', m.nacionalidad.trim(), d.nacionalidad);
    si('direccion', m.direccion.trim(), d.direccion);
    si('celular', m.celular, d.celular);
    if (esRepresentante.value) si('ci_firmante', m.ci_firmante.trim(), d.ci_firmante);
  }
  if (!d.documento && m.doc_numero.trim()) c.documento = { tipo: m.doc_tipo, numero: m.doc_numero.trim(), complemento: m.doc_complemento.trim() };
  return Object.keys(c).length ? c : null;
};
// Para el cuerpo del pedido: quien firma y lo que va sólo en este documento.
const opciones = () => ({
  firmante: m.firmante.trim(), ci_firmante: m.ci_firmante.trim(), cargo_firmante: m.cargo_firmante.trim(),
  funciones: m.funciones.trim(), lugar: m.lugar.trim(),
});

defineExpose({ completar, opciones, cargar, datos, fichaFalta });
</script>
