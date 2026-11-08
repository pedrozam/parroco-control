<template>
  <PcDialog v-model="abierto" :titulo="titulo" descripcion="Sólo la ven la organización del viaje y el coordinador de tu delegación. Se guarda cifrada." ancho="amplio" formulario>
    <form :id="idForm" class="space-y-5" @submit.prevent="guardar">
      <fieldset class="space-y-4">
        <legend class="text-sm font-semibold">Salud</legend>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcSelect v-model="form.grupo_sanguineo" etiqueta="Grupo sanguíneo" :opciones="catalogos.grupos_sanguineos ?? []" :buscable="false" ayuda="Opcional" />
          <PcInput v-model="form.seguro" etiqueta="Seguro médico" ayuda="Opcional: nombre y número" />
        </div>
        <PcTextarea v-model="form.alergias" etiqueta="Alergias" :largo="1000" :filas="2" />
        <PcTextarea v-model="form.enfermedades" etiqueta="Enfermedades o condiciones" :largo="1000" :filas="2" />
        <PcTextarea v-model="form.medicamentos" etiqueta="Medicamentos que toma" :largo="1000" :filas="2" />
        <PcTextarea v-model="form.observaciones" etiqueta="Observaciones" :largo="1000" :filas="2" />
      </fieldset>
      <fieldset class="space-y-3">
        <legend class="text-sm font-semibold">Contactos de emergencia (hasta 3)</legend>
        <div v-for="(c, k) in form.contactos" :key="c.k" class="grid gap-3 rounded-2xl border border-borde p-3 sm:grid-cols-[2fr_1.5fr_1fr_auto]">
          <PcInput v-model="c.nombre" etiqueta="Nombre" requerido />
          <PcSelect v-model="c.parentesco" etiqueta="Parentesco" :opciones="catalogos.parentescos ?? []" :buscable="false" requerido />
          <PcInput v-model="c.celular" etiqueta="Celular" tipo="tel" modo-entrada="numeric" patron="^[1-9][0-9]{7}$" mensaje-patron="8 dígitos, sin 0 al inicio" requerido />
          <button type="button" class="inline-flex size-11 items-center justify-center self-end rounded-lg text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar el contacto ${k + 1}`" @click="form.contactos.splice(k, 1)"><PcIcono nombre="delete" :tamano="18" /></button>
        </div>
        <PcBoton v-if="form.contactos.length < 3" variante="secundario" icono="add" @click="form.contactos.push(nuevoContacto())">Agregar contacto</PcBoton>
      </fieldset>
      <fieldset v-if="idInscripcion && preguntas.length" class="space-y-4">
        <legend class="text-sm font-semibold">Preguntas del viaje</legend>
        <template v-for="p in preguntas" :key="p.id">
          <PcSelect v-if="p.tipo !== 'TEXTO'" v-model="form.respuestas[p.id]" :etiqueta="p.texto" :requerido="p.obligatoria" :buscable="false"
                    :opciones="(p.tipo === 'SI_NO' ? [{ id: 'SI', nombre: 'Sí' }, { id: 'NO', nombre: 'No' }] : p.opciones.map((o) => ({ id: o, nombre: o })))" />
          <PcInput v-else v-model="form.respuestas[p.id]" :etiqueta="p.texto" :requerido="p.obligatoria" />
        </template>
      </fieldset>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar(null)" />
      <PcBoton variante="secundario" @click="abierto = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" :form="idForm" :cargando="cargando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Ficha médica con contactos de emergencia y, si hay inscripción, las preguntas propias del viaje.
import { reactive, watch } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const abierto = defineModel({ type: Boolean, default: false });
const props = defineProps({
  titulo: { type: String, default: 'Ficha médica' },
  ficha: { type: Object, default: null },
  catalogos: { type: Object, default: () => ({}) },
  idInscripcion: { type: Number, default: null },
  preguntas: { type: Array, default: () => [] },
  respuestas: { type: Object, default: () => ({}) },
});
const emit = defineEmits(['guardado']);

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const idForm = `form-ficha-${Math.random().toString(36).slice(2, 8)}`;
let clave = 0;
const nuevoContacto = () => ({ k: ++clave, nombre: '', parentesco: null, celular: '' });
const form = reactive({ contactos: [], respuestas: {} });

const limpiar = (f) => Object.assign(form, {
  grupo_sanguineo: f?.grupo_sanguineo ?? null, seguro: f?.seguro ?? '', alergias: f?.alergias ?? '', enfermedades: f?.enfermedades ?? '', medicamentos: f?.medicamentos ?? '',
  observaciones: f?.observaciones ?? '', contactos: (f?.contactos ?? []).map((c) => ({ k: ++clave, nombre: c.nombre, parentesco: c.parentesco, celular: c.celular })),
  respuestas: f ? { ...props.respuestas } : {},
});
watch(abierto, (x) => { if (x) limpiar(props.ficha ?? {}); });

const guardar = () => ejecutar(async () => {
  const r = await api.post('/peregrinaciones/fichas', {
    transaccion: 'GUARDAR_FICHA', id_inscripcion: props.idInscripcion, grupo_sanguineo: form.grupo_sanguineo, seguro: form.seguro, alergias: form.alergias,
    enfermedades: form.enfermedades, medicamentos: form.medicamentos, observaciones: form.observaciones,
    contactos: form.contactos.map(({ nombre, parentesco, celular }) => ({ nombre, parentesco, celular })),
  });
  if (props.idInscripcion && props.preguntas.length) {
    await api.post('/peregrinaciones/fichas', { transaccion: 'GUARDAR_RESPUESTAS', id_inscripcion: props.idInscripcion, respuestas: form.respuestas });
  }
  toasts.exito(r.mensaje);
  abierto.value = false;
  emit('guardado');
});
</script>
