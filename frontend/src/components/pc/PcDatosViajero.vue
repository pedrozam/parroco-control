<template>
  <!-- Datos de quien se inscribe a un viaje: los mismos en la página pública y para el organizador. -->
  <div class="space-y-4">
    <PcInput v-model="modelo.nombres" etiqueta="Nombres" autocompletar="given-name" requerido />
    <div class="grid gap-4 sm:grid-cols-2">
      <PcInput v-model="modelo.primer_apellido" etiqueta="Primer apellido" autocompletar="family-name" />
      <PcInput v-model="modelo.segundo_apellido" etiqueta="Segundo apellido" ayuda="Al menos un apellido" />
    </div>
    <div class="grid gap-4 sm:grid-cols-3">
      <PcSelect v-model="modelo.tipo_documento" etiqueta="Documento" :opciones="tiposDocumento" :buscable="false" :limpiable="false" requerido />
      <PcInput v-model="modelo.documento" etiqueta="Número" mayusculas requerido />
      <PcInput v-if="admiteComplemento" v-model="modelo.complemento" etiqueta="Complemento" mayusculas patron="^[0-9A-Za-z]{2}$" mensaje-patron="Dos letras o dígitos" ayuda="Opcional" />
    </div>
    <PcFecha v-model="modelo.fecha_nacimiento" etiqueta="Fecha de nacimiento" minimo="1900-01-01" :maximo="hoy" requerido />
    <div class="grid gap-4 sm:grid-cols-2">
      <PcInput v-model="modelo.celular" etiqueta="Celular" tipo="tel" autocompletar="tel-national" :requerido="correoRequerido" />
      <PcInput v-model="modelo.correo" etiqueta="Correo" tipo="email" autocompletar="email" :requerido="correoRequerido"
               :ayuda="correoRequerido ? 'Ahí recibe su cuenta para seguir su inscripción' : 'Sin correo no recibe cuenta'" />
    </div>
    <PcSelect v-model="modelo.id_parroquia_origen" etiqueta="Su parroquia" :buscar="buscarParroquias" :iniciales="parroquiaInicial"
              ayuda="Opcional: si su parroquia usa el sistema, también queda registrado allí" />
  </div>
</template>

<script setup>
import { computed } from 'vue';

const modelo = defineModel({ type: Object, required: true });
const props = defineProps({
  tiposDocumento: { type: Array, default: () => [] },
  buscarParroquias: { type: Function, required: true },
  correoRequerido: { type: Boolean, default: false },
  parroquiaInicial: { type: Array, default: () => [] },
});

const hoy = new Date().toLocaleDateString('en-CA');
const admiteComplemento = computed(() => props.tiposDocumento.find((t) => t.id === modelo.value.tipo_documento)?.atributos?.admite_complemento === true);
</script>
