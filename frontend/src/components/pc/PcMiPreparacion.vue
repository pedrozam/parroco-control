<template>
  <section v-if="c.documentos.length" class="space-y-3 rounded-2xl border border-borde bg-superficie p-4 text-sm">
    <h3 class="font-titulo text-lg font-semibold">Mis documentos</h3>
    <ul class="space-y-3">
      <li v-for="d in c.documentos" :key="d.id_requisito" class="rounded-xl border border-borde p-3">
        <div class="flex flex-wrap items-start gap-2">
          <div class="min-w-0 flex-1"><p class="font-semibold">{{ d.nombre }}</p>
            <p v-if="d.fecha_limite" class="text-xs text-suave">Entrégalo hasta el {{ dmy(d.fecha_limite) }}</p></div>
          <PcEstadoBadge :texto="d.estado_descripcion" :tono="d.vence_antes ? 'peligro' : d.estado_tono" />
        </div>
        <p v-if="d.explicacion" class="mt-1 whitespace-pre-line text-suave">{{ d.explicacion }}</p>
        <p v-if="d.vencimiento" class="mt-1 text-xs" :class="d.vence_antes ? 'text-peligro' : 'text-suave'">Vence el {{ dmy(d.vencimiento) }}{{ d.vence_antes ? ': antes del regreso del viaje, renuévalo' : '' }}</p>
        <p v-if="d.motivo" class="mt-1 text-peligro">No se aceptó: {{ d.motivo }}</p>
        <div v-if="c.activo" class="mt-2 flex flex-wrap justify-end gap-2">
          <PcBoton v-if="d.id_entrega" variante="secundario" icono="visibility" @click="ver(d)">Ver</PcBoton>
          <PcBoton :variante="d.estado === 'FALTA' || d.estado === 'RECHAZADO' ? 'primario' : 'secundario'" icono="upload" @click="abrirSubir(d)">{{ d.id_entrega ? 'Subir otro' : 'Subir' }}</PcBoton>
        </div>
      </li>
    </ul>
  </section>

  <section class="space-y-2 rounded-2xl border border-borde bg-superficie p-4 text-sm">
    <div class="flex flex-wrap items-center gap-2"><h3 class="flex-1 font-titulo text-lg font-semibold">Mi ficha médica</h3>
      <PcBoton v-if="c.activo" :variante="ficha?.ficha ? 'secundario' : 'primario'" icono="medical_information" @click="dialogoFicha = true">{{ ficha?.ficha ? 'Actualizar' : 'Llenar' }}</PcBoton></div>
    <p v-if="ficha?.ficha" class="text-suave">Actualizada el {{ dmy(ficha.ficha.actualizada) }} · {{ (ficha.ficha.contactos ?? []).length }} contacto(s) de emergencia{{ faltanRespuestas ? ' · faltan las preguntas del viaje' : '' }}</p>
    <p v-else class="text-suave">Todavía no la llenaste. La organización la necesita por tu seguridad; te sirve también para otros viajes.</p>
  </section>

  <section v-if="c.reuniones.length" class="space-y-3 rounded-2xl border border-borde bg-superficie p-4 text-sm">
    <h3 class="font-titulo text-lg font-semibold">Reuniones</h3>
    <ul class="space-y-3">
      <li v-for="r in c.reuniones" :key="r.id" class="rounded-xl border border-borde p-3">
        <div class="flex flex-wrap items-start gap-2">
          <div class="min-w-0 flex-1"><p class="font-semibold">{{ r.titulo }}</p>
            <p class="text-suave">{{ fechaLarga(r.fecha) }}{{ r.hora_inicio ? `, ${r.hora_inicio}${r.hora_fin ? ` a ${r.hora_fin}` : ''}` : '' }}{{ r.delegacion ? ` · ${r.delegacion}` : '' }}</p>
            <p v-if="r.lugar" class="text-suave">{{ r.lugar }}</p>
            <a v-if="r.enlace && r.estado === 'PROGRAMADA'" :href="r.enlace" target="_blank" rel="noopener" class="break-all text-acento">{{ r.enlace }}</a></div>
          <PcEstadoBadge :texto="r.estado_descripcion" :tono="r.estado_tono" />
        </div>
        <p v-if="r.descripcion" class="mt-1 whitespace-pre-line text-suave">{{ r.descripcion }}</p>
        <p v-if="r.presente" class="mt-1 text-exito">Marcaste tu asistencia</p>
        <div v-if="r.acuerdos" class="mt-2 rounded-xl bg-hover p-3"><p class="font-semibold">Acuerdos</p><p class="whitespace-pre-line">{{ r.acuerdos }}</p></div>
        <p v-if="r.motivo" class="mt-1 text-peligro">{{ r.motivo }}</p>
        <div v-if="r.puede_marcar" class="mt-2 flex justify-end"><PcBoton icono="how_to_reg" :cargando="cargando" @click="marcar(r)">Estoy presente</PcBoton></div>
      </li>
    </ul>
  </section>

  <PcDialog v-model="dialogoSubir" titulo="Subir documento" :descripcion="doc?.nombre" formulario>
    <form :id="`form-doc-${c.id_inscripcion}`" class="space-y-4" @submit.prevent="subir">
      <PcFecha v-if="doc?.pide_vencimiento" v-model="vencimiento" etiqueta="Vence el" :minimo="hoy" requerido />
      <PcInput v-model="nota" etiqueta="Nota" ayuda="Opcional" />
      <PcArchivo v-model="archivo" etiqueta="El documento: foto o PDF de hasta 5 MB" />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoSubir = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" :form="`form-doc-${c.id_inscripcion}`" :cargando="cargando">Subir</PcBoton>
    </template>
  </PcDialog>
  <PcFichaForm v-model="dialogoFicha" titulo="Mi ficha médica" :ficha="ficha?.ficha" :catalogos="ficha ?? {}" :id-inscripcion="c.id_inscripcion"
               :preguntas="c.preguntas" :respuestas="c.respuestas" @guardado="emit('cambio')" />
</template>

<script setup>
// Lo que el participante prepara para su viaje: documentos, ficha médica y reuniones.
import { computed, ref } from 'vue';
import { abrirArchivo, api, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const props = defineProps({ c: { type: Object, required: true }, ficha: { type: Object, default: null } });
const emit = defineEmits(['cambio']);

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const dialogoSubir = ref(false);
const dialogoFicha = ref(false);
const doc = ref(null);
const vencimiento = ref('');
const nota = ref('');
const archivo = ref(null);
const hoy = new Date().toLocaleDateString('en-CA');

const dmy = (x) => String(x ?? '').slice(0, 10).split('-').reverse().join('/');
const fechaLarga = (x) => new Date(`${String(x).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' });
const faltanRespuestas = computed(() => props.c.preguntas.some((p) => p.obligatoria && !props.c.respuestas[p.id]));

const ver = (d) => abrirArchivo(`/peregrinaciones/documentos/${d.id_entrega}/archivo`).catch((e) => toasts.error(e.message));
const abrirSubir = (d) => { doc.value = d; vencimiento.value = ''; nota.value = ''; archivo.value = null; dialogoSubir.value = true; };
const subir = () => ejecutar(async () => {
  if (!archivo.value) { toasts.error('Elige el archivo'); return; }
  const q = new URLSearchParams({ requisito: String(doc.value.id_requisito), inscripcion: String(props.c.id_inscripcion), vencimiento: vencimiento.value, nota: nota.value });
  const r = await subirArchivo(`/peregrinaciones/documentos?${q}`, archivo.value, { tipo: 'application/octet-stream' });
  toasts.exito(r.mensaje);
  dialogoSubir.value = false;
  emit('cambio');
});
const marcar = (r) => ejecutar(async () => {
  const x = await api.post('/peregrinaciones/reuniones/asistencia', { id: r.id, transaccion: 'MARCAR_ASISTENCIA', propia: true });
  toasts.exito(x.mensaje);
  emit('cambio');
});
</script>
