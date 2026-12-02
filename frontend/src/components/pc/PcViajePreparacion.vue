<template>
  <div class="space-y-5">
    <div class="flex rounded-xl border border-borde p-1 sm:w-fit" role="tablist" aria-label="Preparación">
      <button v-for="t in SECCIONES" :key="t.id" type="button" role="tab" :aria-selected="sec === t.id" class="min-h-9 flex-1 rounded-lg px-4 text-sm font-medium whitespace-nowrap"
              :class="sec === t.id ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" @click="sec = t.id">{{ t.nombre }}<span v-if="t.id === 'documentos' && porRevisar"
              class="ml-1.5 rounded-full bg-alerta/20 px-1.5 text-xs text-alerta">{{ porRevisar }}</span></button>
    </div>

    <!-- ---------------------------------------------------------------- documentos -->
    <template v-if="sec === 'documentos'">
      <div class="flex flex-wrap items-center gap-2"><p class="flex-1 text-sm text-suave">Qué documentos pide el viaje, a quién y hasta cuándo. Al pasar la fecha límite el sistema le manda al equipo la lista de quienes no los entregaron.</p>
        <PcBoton v-if="p.puede_configurar" variante="secundario" icono="checklist" @click="abrirRequisitos">Documentos que se piden</PcBoton></div>
      <PcEmptyState v-if="!p.requisitos.length" icono="description" titulo="El viaje no pide documentos" />
      <ul v-else class="grid gap-3 sm:grid-cols-2">
        <li v-for="r in p.requisitos" :key="r.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
          <p class="font-semibold">{{ r.nombre }}</p>
          <p class="text-xs text-suave">{{ APLICA[r.aplica] }}{{ r.fecha_limite ? ` · hasta el ${dmy(r.fecha_limite)}` : '' }}{{ r.pide_vencimiento ? ' · con vencimiento' : '' }}</p>
          <p v-if="r.explicacion" class="mt-1 whitespace-pre-line text-suave">{{ r.explicacion }}</p>
          <p class="mt-2 text-xs">{{ resumenRequisito(r) }}</p>
        </li>
      </ul>
      <section v-if="p.requisitos.length && p.inscritos.length">
        <div class="mb-3 flex flex-wrap items-center gap-2"><h2 class="flex-1 font-titulo text-xl font-semibold">Por participante</h2>
          <PcInput v-model="buscar" class="w-full sm:w-64" etiqueta="Buscar" icono="search" /></div>
        <ul class="space-y-2">
          <li v-for="i in lista" :key="i.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
            <p class="font-semibold">{{ i.nombre }}<span class="font-normal text-suave">{{ i.delegacion ? ` · ${i.delegacion}` : '' }}{{ i.edad !== null ? ` · ${i.edad} años al salir` : '' }}</span></p>
            <ul class="mt-2 divide-y divide-borde">
              <li v-for="d in i.documentos" :key="d.id_requisito" class="flex flex-wrap items-center gap-2 py-2">
                <span class="min-w-0 flex-1">{{ nombreRequisito(d.id_requisito) }}
                  <span class="block text-xs text-suave">{{ d.vencimiento ? `Vence el ${dmy(d.vencimiento)}` : '' }}{{ d.vence_antes ? ' · antes del regreso' : '' }}{{ d.motivo ? ` · ${d.motivo}` : '' }}</span></span>
                <PcEstadoBadge :texto="d.estado_descripcion" :tono="d.vence_antes ? 'peligro' : d.estado_tono" />
                <button v-if="d.id_entrega" type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover" aria-label="Ver el documento" @click="ver(d)"><PcIcono nombre="visibility" :tamano="18" /></button>
                <button v-if="p.puede_reunir || p.puede_configurar" type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover" aria-label="Subir el documento por esta persona" @click="abrirSubir(i, d)"><PcIcono nombre="upload" :tamano="18" /></button>
                <PcAccionesWorkflow :acciones="d.acciones" @accion="(a) => revisar(d, a)" />
              </li>
            </ul>
          </li>
        </ul>
      </section>
    </template>

    <!-- ---------------------------------------------------------------- fichas -->
    <template v-else-if="sec === 'fichas'">
      <div class="flex flex-wrap items-center gap-2"><p class="flex-1 text-sm text-suave">Ficha médica y contactos de emergencia de cada participante. La llena desde su cuenta y le sirve para otros viajes; quien no tiene cuenta la tiene por este viaje.</p>
        <PcBoton v-if="p.puede_configurar" variante="secundario" icono="quiz" @click="abrirPreguntas">Preguntas del viaje</PcBoton></div>
      <p v-if="p.preguntas.length" class="text-sm">Preguntas propias: {{ p.preguntas.map((x) => x.texto).join(' · ') }}</p>
      <PcEmptyState v-if="!p.inscritos.length" icono="medical_information" titulo="No hay participantes" />
      <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
        <li v-for="i in p.inscritos" :key="i.id" class="flex flex-wrap items-center gap-3 p-3">
          <span class="min-w-0 flex-1"><b>{{ i.nombre }}</b>{{ i.delegacion ? ` · ${i.delegacion}` : '' }}
            <span class="block text-xs text-suave">{{ i.ficha ? `Actualizada el ${dmy(i.ficha)}` : 'Todavía sin ficha' }}</span></span>
          <PcBoton variante="secundario" icono="medical_information" @click="verFicha(i)">{{ i.ficha ? 'Ver ficha' : 'Llenar' }}</PcBoton>
        </li>
      </ul>
    </template>

    <!-- ---------------------------------------------------------------- reuniones -->
    <template v-else>
      <div class="flex flex-wrap items-center gap-2"><p class="flex-1 text-sm text-suave">Para todo el viaje, una delegación o un grupo de viaje. Si controla la asistencia, la marcan el equipo o cada participante desde su cuenta el día de la reunión.</p>
        <PcBoton v-if="p.puede_reunir" icono="groups" @click="abrirReunion(null)">Nueva reunión</PcBoton></div>
      <PcEmptyState v-if="!p.reuniones.length" icono="groups" titulo="Todavía no hay reuniones" />
      <ul v-else class="space-y-3">
        <li v-for="r in p.reuniones" :key="r.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
          <div class="flex flex-wrap items-start gap-2">
            <div class="min-w-0 flex-1"><p class="font-semibold">{{ r.titulo }}</p>
              <p class="text-suave">{{ fechaLarga(r.fecha) }}{{ r.hora_inicio ? `, ${r.hora_inicio}${r.hora_fin ? ` a ${r.hora_fin}` : ''}` : '' }} · {{ r.alcance === 'VIAJE' ? 'Todo el viaje' : (r.delegacion ?? r.grupo) }} · {{ r.modalidad === 'VIRTUAL' ? 'Virtual' : 'Presencial' }}</p>
              <p v-if="r.lugar" class="text-suave">{{ r.lugar }}</p>
              <a v-if="r.enlace" :href="r.enlace" target="_blank" rel="noopener" class="break-all text-acento">{{ r.enlace }}</a></div>
            <PcEstadoBadge :texto="r.estado_descripcion" :tono="r.estado_tono" />
          </div>
          <p v-if="r.descripcion" class="mt-2 whitespace-pre-line text-suave">{{ r.descripcion }}</p>
          <p v-if="r.controla_asistencia" class="mt-2 text-xs">Asistencia: {{ r.presentes }} de {{ r.convocados }}</p>
          <div v-if="r.acuerdos" class="mt-2 rounded-xl bg-hover p-3"><p class="font-semibold">Acuerdos</p><p class="whitespace-pre-line">{{ r.acuerdos }}</p></div>
          <p v-if="r.motivo" class="mt-1 text-peligro">{{ r.motivo }}</p>
          <div v-if="r.maneja" class="mt-3 flex flex-wrap justify-end gap-2">
            <PcBoton v-if="r.controla_asistencia && r.estado !== 'CANCELADA' && d10(r.fecha) <= p.hoy" variante="secundario" icono="how_to_reg" @click="abrirAsistencia(r)">Asistencia</PcBoton>
            <PcAccionesWorkflow :acciones="r.acciones" @accion="(a) => accionReunion(r, a)" :eliminar="{ clave: 'REUNIONES_VIAJE', id: r.id, nombre: r.titulo }" @eliminado="emit('cambio')" />
          </div>
        </li>
      </ul>
    </template>
  </div>

  <!-- documentos que se piden -->
  <PcDialog v-model="dialogoRequisitos" titulo="Documentos que se piden" descripcion="Cada uno con su explicación o los pasos para obtenerlo." ancho="amplio" formulario>
    <form id="form-requisitos" class="space-y-4" @submit.prevent="guardarRequisitos">
      <fieldset v-for="(r, k) in requisitos" :key="r.k" class="space-y-3 rounded-2xl border border-borde p-4">
        <legend class="flex items-center gap-2 px-1 text-sm font-semibold">Documento {{ k + 1 }}
          <button type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar el documento ${k + 1}`" @click="requisitos.splice(k, 1)"><PcIcono nombre="delete" :tamano="18" /></button></legend>
        <PcInput v-model="r.nombre" etiqueta="Documento" ayuda="Por ejemplo, Pasaporte o Permiso de viaje de menores" requerido />
        <PcTextarea v-model="r.explicacion" etiqueta="Explicación o pasos para obtenerlo" :largo="3000" :filas="3" />
        <div class="grid gap-4 sm:grid-cols-2">
          <PcSelect v-model="r.aplica" etiqueta="A quién se le pide" :opciones="Object.entries(APLICA).map(([id, nombre]) => ({ id, nombre }))" :buscable="false" :limpiable="false" requerido />
          <PcFecha v-model="r.fecha_limite" etiqueta="Fecha límite" :minimo="r.fija && r.fecha_limite && r.fecha_limite < p.hoy ? r.fecha_limite : p.hoy" :maximo="d10(p.fecha_salida)" ayuda="Opcional, no bloquea" />
        </div>
        <PcSelect v-if="r.aplica === 'ELEGIDOS'" v-model="r.inscritos" etiqueta="Participantes" multiple :opciones="p.inscritos.map((i) => ({ id: i.id, nombre: i.nombre, descripcion: i.delegacion }))" requerido />
        <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="r.pide_vencimiento" type="checkbox" class="size-5 accent-acento" />Pedir su fecha de vencimiento (avisa si vence antes del regreso)</label>
      </fieldset>
      <PcBoton v-if="requisitos.length < 30" variante="secundario" icono="add" @click="requisitos.push(nuevoRequisito())">Agregar documento</PcBoton>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="requisitos = []" />
      <PcBoton variante="secundario" @click="dialogoRequisitos = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-requisitos" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <!-- preguntas -->
  <PcDialog v-model="dialogoPreguntas" titulo="Preguntas propias del viaje" descripcion="Se agregan a la ficha médica de cada participante de este viaje." ancho="amplio" formulario>
    <form id="form-preguntas" class="space-y-4" @submit.prevent="guardarPreguntas">
      <fieldset v-for="(x, k) in preguntas" :key="x.k" class="space-y-3 rounded-2xl border border-borde p-4">
        <legend class="flex items-center gap-2 px-1 text-sm font-semibold">Pregunta {{ k + 1 }}
          <button type="button" class="inline-flex size-9 items-center justify-center rounded-lg text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar la pregunta ${k + 1}`" @click="preguntas.splice(k, 1)"><PcIcono nombre="delete" :tamano="18" /></button></legend>
        <PcInput v-model="x.texto" etiqueta="Pregunta" ayuda="Por ejemplo, ¿Sufre de mal de altura?" requerido />
        <PcSelect v-model="x.tipo" etiqueta="Respuesta" :opciones="[{ id: 'TEXTO', nombre: 'Texto libre' }, { id: 'SI_NO', nombre: 'Sí o no' }, { id: 'OPCION', nombre: 'Una opción de una lista' }]" :buscable="false" :limpiable="false" requerido />
        <PcInput v-if="x.tipo === 'OPCION'" v-model="x.opciones" etiqueta="Opciones" ayuda="Separadas por comas, por ejemplo S, M, L, XL" requerido />
        <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="x.obligatoria" type="checkbox" class="size-5 accent-acento" />Obligatoria</label>
      </fieldset>
      <PcBoton v-if="preguntas.length < 20" variante="secundario" icono="add" @click="preguntas.push({ k: ++clave, id: null, texto: '', tipo: 'TEXTO', opciones: '', obligatoria: false })">Agregar pregunta</PcBoton>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="preguntas = []" />
      <PcBoton variante="secundario" @click="dialogoPreguntas = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-preguntas" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <!-- subir documento por la persona -->
  <PcDialog v-model="dialogoSubir" titulo="Subir documento" :descripcion="subida.titulo" formulario>
    <form id="form-subir-doc" class="space-y-4" @submit.prevent="subir">
      <PcFecha v-if="subida.pide_vencimiento" v-model="subida.vencimiento" etiqueta="Vence el" :minimo="p.hoy" requerido />
      <PcInput v-model="subida.nota" etiqueta="Nota" ayuda="Opcional" />
      <PcArchivo v-model="archivo" etiqueta="El documento: PDF, JPG o PNG de hasta 5 MB" />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoSubir = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-subir-doc" :cargando="guardando">Subir</PcBoton>
    </template>
  </PcDialog>

  <!-- ver ficha -->
  <PcDialog v-model="dialogoFicha" :titulo="fichaVista ? `Ficha de ${fichaVista.nombre}` : 'Ficha'">
    <template v-if="fichaVista">
      <PcEmptyState v-if="!fichaVista.ficha" icono="medical_information" titulo="Todavía sin ficha" />
      <dl v-else class="grid gap-2 text-sm">
        <div><dt class="text-suave">Grupo sanguíneo</dt><dd>{{ fichaVista.ficha.grupo_sanguineo_nombre || '—' }}</dd></div>
        <div v-for="c in CAMPOS" :key="c.id"><dt class="text-suave">{{ c.nombre }}</dt><dd class="whitespace-pre-line">{{ fichaVista.ficha[c.id] || '—' }}</dd></div>
        <div><dt class="text-suave">Contactos de emergencia</dt>
          <dd v-for="(x, k) in fichaVista.ficha.contactos" :key="k">{{ x.nombre }} ({{ x.parentesco_nombre }}) · <a :href="`tel:${x.celular}`" class="text-acento">{{ x.celular }}</a></dd>
          <dd v-if="!fichaVista.ficha.contactos.length">—</dd></div>
      </dl>
      <dl v-if="fichaVista.preguntas.length" class="mt-4 grid gap-2 border-t border-borde pt-3 text-sm">
        <div v-for="x in fichaVista.preguntas" :key="x.id"><dt class="text-suave">{{ x.texto }}</dt><dd>{{ respuesta(x, fichaVista.respuestas[x.id]) }}</dd></div>
      </dl>
    </template>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoFicha = false">Cerrar</PcBoton>
      <PcBoton v-if="fichaVista?.puede_editar" icono="edit" @click="editarFicha">{{ fichaVista?.ficha ? 'Editar' : 'Llenar' }}</PcBoton>
    </template>
  </PcDialog>
  <PcFichaForm v-model="dialogoEditarFicha" :titulo="fichaVista ? `Ficha de ${fichaVista.nombre}` : 'Ficha'" :ficha="fichaVista?.ficha" :catalogos="p"
               :id-inscripcion="fichaVista?.id_inscripcion ?? null" :preguntas="fichaVista?.preguntas ?? []" :respuestas="fichaVista?.respuestas ?? {}" @guardado="emit('cambio')" />

  <!-- reunión -->
  <PcDialog v-model="dialogoReunion" :titulo="reunion.id ? 'Editar reunión' : 'Nueva reunión'" ancho="amplio" formulario>
    <form id="form-reunion" class="space-y-4" @submit.prevent="guardarReunion">
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="reunion.alcance" etiqueta="Para quién" :opciones="alcances" :buscable="false" :limpiable="false" requerido />
        <PcSelect v-if="reunion.alcance === 'DELEGACION'" v-model="reunion.id_delegacion" etiqueta="Delegación" :opciones="p.delegaciones" :buscable="false" requerido />
        <PcSelect v-if="reunion.alcance === 'GRUPO'" v-model="reunion.id_grupo_viaje" etiqueta="Grupo de viaje" :opciones="p.grupos_viaje ?? []" :buscable="false" requerido />
      </div>
      <PcInput v-model="reunion.titulo" etiqueta="Tema" ayuda="Por ejemplo, Reunión informativa del viaje" requerido />
      <div class="grid gap-4 sm:grid-cols-3">
        <PcFecha v-model="reunion.fecha" etiqueta="Fecha" :minimo="d10(p.creado)" :maximo="d10(p.fecha_regreso)" requerido />
        <PcInput v-model="reunion.hora_inicio" etiqueta="Desde" tipo="time" ayuda="Opcional" />
        <PcInput v-model="reunion.hora_fin" etiqueta="Hasta" tipo="time" ayuda="Opcional" />
      </div>
      <div class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Modalidad">
        <button v-for="m in [{ id: 'PRESENCIAL', n: 'Presencial' }, { id: 'VIRTUAL', n: 'Virtual' }]" :key="m.id" type="button" role="radio" :aria-checked="reunion.modalidad === m.id"
                class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium" :class="reunion.modalidad === m.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="reunion.modalidad = m.id">{{ m.n }}</button>
      </div>
      <PcInput v-if="reunion.modalidad === 'PRESENCIAL'" v-model="reunion.lugar" etiqueta="Lugar" ayuda="Opcional" />
      <PcInput v-model="reunion.enlace" etiqueta="Enlace de la reunión en línea" tipo="url" patron="^https?://\S+$" mensaje-patron="Debe empezar con https://" ayuda="Opcional" />
      <PcTextarea v-model="reunion.descripcion" etiqueta="Detalle" :largo="2000" :filas="3" />
      <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="reunion.controla_asistencia" type="checkbox" class="size-5 accent-acento" />Controlar la asistencia</label>
      <p v-if="!reunion.id" class="text-xs text-suave">Si es de hoy en adelante, se avisa por correo a los participantes. Una reunión pasada se registra para anotar sus acuerdos.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarReunion" />
      <PcBoton variante="secundario" @click="dialogoReunion = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-reunion" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoAcuerdos" titulo="Acuerdos de la reunión" :descripcion="enReunion?.titulo" formulario>
    <form id="form-acuerdos" class="space-y-3" @submit.prevent="enviar('/peregrinaciones/reuniones', { id: enReunion.id, transaccion: 'REGISTRAR_ACUERDOS', acuerdos }, () => (dialogoAcuerdos = false))">
      <p class="text-sm text-suave">Los participantes los ven en su peregrinación. No se manda correo.</p>
      <PcTextarea v-model="acuerdos" etiqueta="Acuerdos" :largo="5000" :filas="8" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="acuerdos = ''" />
      <PcBoton variante="secundario" @click="dialogoAcuerdos = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-acuerdos" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoAsistencia" titulo="Asistencia" :descripcion="enReunion?.titulo" formulario>
    <form id="form-asistencia" class="space-y-1" @submit.prevent="guardarAsistencia">
      <label v-for="x in asistencia" :key="x.id_inscripcion" class="flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm hover:bg-hover">
        <input v-model="x.presente" type="checkbox" class="size-5 accent-acento" /><span class="flex-1">{{ x.nombre }}</span>
        <span v-if="x.origen === 'PARTICIPANTE'" class="text-xs text-suave">la marcó él o ella</span></label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="asistencia.forEach((x) => (x.presente = false))" />
      <PcBoton variante="secundario" @click="dialogoAsistencia = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-asistencia" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoMotivo" :titulo="motivoTitulo" formulario>
    <form id="form-motivo-prep" class="space-y-3" @submit.prevent="pendiente(motivo)">
      <PcTextarea v-model="motivo" etiqueta="Motivo" :largo="300" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoMotivo = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-motivo-prep" :cargando="guardando">{{ motivoTitulo }}</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Preparación de un viaje: documentos que se piden y su revisión, fichas médicas y reuniones con asistencia y acuerdos.
import { computed, reactive, ref } from 'vue';
import { abrirArchivo, api, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const props = defineProps({ p: { type: Object, required: true }, idViaje: { type: Number, required: true } });
const emit = defineEmits(['cambio']);

const SECCIONES = [{ id: 'documentos', nombre: 'Documentos' }, { id: 'fichas', nombre: 'Fichas médicas' }, { id: 'reuniones', nombre: 'Reuniones' }];
const APLICA = { TODOS: 'A todos', MENORES: 'A los menores de edad', EXTERIOR: 'Si hay un destino en el exterior', ELEGIDOS: 'A quienes elija' };
const CAMPOS = [{ id: 'alergias', nombre: 'Alergias' }, { id: 'enfermedades', nombre: 'Enfermedades o condiciones' }, { id: 'medicamentos', nombre: 'Medicamentos' },
  { id: 'seguro', nombre: 'Seguro médico' }, { id: 'observaciones', nombre: 'Observaciones' }];
const toasts = useToasts();
const { cargando: guardando, ejecutar } = useCarga();
const sec = ref('documentos');
const buscar = ref('');
const dialogoRequisitos = ref(false);
const dialogoPreguntas = ref(false);
const dialogoSubir = ref(false);
const dialogoFicha = ref(false);
const dialogoEditarFicha = ref(false);
const dialogoReunion = ref(false);
const dialogoAcuerdos = ref(false);
const dialogoAsistencia = ref(false);
const dialogoMotivo = ref(false);
const requisitos = ref([]);
const preguntas = ref([]);
const subida = reactive({});
const archivo = ref(null);
const fichaVista = ref(null);
const reunion = reactive({});
const enReunion = ref(null);
const acuerdos = ref('');
const asistencia = ref([]);
const motivo = ref('');
const motivoTitulo = ref('');
const pendiente = ref(() => {});
let clave = 0;

const d10 = (x) => (x ? String(x).slice(0, 10) : '');
const dmy = (x) => d10(x).split('-').reverse().join('/');
const fechaLarga = (x) => new Date(`${d10(x)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' });
const sinTilde = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const lista = computed(() => props.p.inscritos.filter((i) => i.documentos.length && (!buscar.value || sinTilde(`${i.nombre} ${i.delegacion ?? ''}`).includes(sinTilde(buscar.value)))));
const porRevisar = computed(() => props.p.inscritos.reduce((n, i) => n + i.documentos.filter((d) => d.estado === 'ENVIADO').length, 0));
const nombreRequisito = (idr) => props.p.requisitos.find((r) => r.id === idr)?.nombre ?? '';
const resumenRequisito = (r) => {
  const ds = props.p.inscritos.flatMap((i) => i.documentos.filter((d) => d.id_requisito === r.id));
  const cuenta = (e) => ds.filter((d) => d.estado === e).length;
  return `${ds.length} lo deben entregar · ${cuenta('APROBADO')} aprobado(s) · ${cuenta('ENVIADO')} por revisar · ${ds.length - cuenta('APROBADO') - cuenta('ENVIADO')} pendiente(s)`;
};
const alcances = computed(() => [...(props.p.puede_configurar ? [{ id: 'VIAJE', nombre: 'Todo el viaje' }] : []), ...(props.p.delegaciones.length ? [{ id: 'DELEGACION', nombre: 'Una delegación' }] : []), ...(props.p.grupos_viaje?.length ? [{ id: 'GRUPO', nombre: 'Un grupo de viaje' }] : [])]);
const respuesta = (x, r) => (r === undefined || r === null || r === '' ? '—' : x.tipo === 'SI_NO' ? (r === 'SI' ? 'Sí' : 'No') : r);

const enviar = (ruta, datos, cerrar) => ejecutar(async () => {
  const r = await api.post(ruta, datos);
  toasts.exito(r.mensaje);
  cerrar?.();
  emit('cambio');
});

// ---------------------------------------------------------------- documentos
const nuevoRequisito = () => ({ k: ++clave, id: null, nombre: '', explicacion: '', aplica: 'TODOS', inscritos: [], pide_vencimiento: false, fecha_limite: '', fija: false });
const abrirRequisitos = () => {
  requisitos.value = props.p.requisitos.map((r) => ({ k: ++clave, id: r.id, nombre: r.nombre, explicacion: r.explicacion ?? '', aplica: r.aplica, inscritos: [...r.inscritos],
    pide_vencimiento: r.pide_vencimiento, fecha_limite: d10(r.fecha_limite), fija: true }));
  dialogoRequisitos.value = true;
};
const guardarRequisitos = () => enviar('/peregrinaciones/preparacion', {
  id: props.idViaje, transaccion: 'CONFIGURAR_PREPARACION', parte: 'DOCUMENTOS',
  requisitos: requisitos.value.map(({ id, nombre, explicacion, aplica, inscritos, pide_vencimiento, fecha_limite }) => ({ id, nombre, explicacion, aplica, inscritos: aplica === 'ELEGIDOS' ? inscritos : [], pide_vencimiento, fecha_limite })),
}, () => (dialogoRequisitos.value = false));
const ver = (d) => abrirArchivo(`/peregrinaciones/documentos/${d.id_entrega}/archivo`).catch((e) => toasts.error(e.message));
const abrirSubir = (i, d) => {
  const r = props.p.requisitos.find((x) => x.id === d.id_requisito);
  Object.assign(subida, { titulo: `${r.nombre} de ${i.nombre}`, id_requisito: r.id, id_inscripcion: i.id, pide_vencimiento: r.pide_vencimiento, vencimiento: '', nota: '' });
  archivo.value = null;
  dialogoSubir.value = true;
};
const subir = () => ejecutar(async () => {
  if (!archivo.value) { toasts.error('Elija el archivo'); return; }
  const q = new URLSearchParams({ requisito: String(subida.id_requisito), inscripcion: String(subida.id_inscripcion), vencimiento: subida.vencimiento ?? '', nota: subida.nota ?? '' });
  const r = await subirArchivo(`/peregrinaciones/documentos?${q}`, archivo.value, { tipo: 'application/octet-stream' });
  toasts.exito(r.mensaje);
  dialogoSubir.value = false;
  emit('cambio');
});
const revisar = (d, a) => {
  if (a.transaccion === 'APROBAR_DOCUMENTO') { enviar('/peregrinaciones/documentos/revisar', { id: d.id_entrega, transaccion: a.transaccion }); return; }
  motivoTitulo.value = 'Rechazar el documento';
  motivo.value = '';
  pendiente.value = (m) => enviar('/peregrinaciones/documentos/revisar', { id: d.id_entrega, transaccion: a.transaccion, motivo: m }, () => (dialogoMotivo.value = false));
  dialogoMotivo.value = true;
};

// ---------------------------------------------------------------- fichas
const abrirPreguntas = () => {
  preguntas.value = props.p.preguntas.map((x) => ({ k: ++clave, id: x.id, texto: x.texto, tipo: x.tipo, opciones: (x.opciones ?? []).join(', '), obligatoria: x.obligatoria }));
  dialogoPreguntas.value = true;
};
const guardarPreguntas = () => enviar('/peregrinaciones/preparacion', {
  id: props.idViaje, transaccion: 'CONFIGURAR_PREPARACION', parte: 'PREGUNTAS',
  preguntas: preguntas.value.map((x) => ({ id: x.id, texto: x.texto, tipo: x.tipo, obligatoria: x.obligatoria,
    opciones: x.tipo === 'OPCION' ? x.opciones.split(',').map((o) => o.trim()).filter(Boolean) : null })),
}, () => (dialogoPreguntas.value = false));
const verFicha = (i) => ejecutar(async () => {
  fichaVista.value = await api.get(`/peregrinaciones/fichas/${i.id}`);
  dialogoFicha.value = true;
});
const editarFicha = () => { dialogoFicha.value = false; dialogoEditarFicha.value = true; };

// ---------------------------------------------------------------- reuniones
const limpiarReunion = () => Object.assign(reunion, {
  alcance: alcances.value[0]?.id ?? 'VIAJE', id_delegacion: props.p.delegaciones.length === 1 && !props.p.puede_configurar ? props.p.delegaciones[0].id : null,
  id_grupo_viaje: null, titulo: '', fecha: props.p.hoy, hora_inicio: '', hora_fin: '', modalidad: 'PRESENCIAL', lugar: '', enlace: '', descripcion: '', controla_asistencia: false,
});
const abrirReunion = (r) => {
  Object.assign(reunion, { id: r?.id ?? null });
  limpiarReunion();
  if (r) Object.assign(reunion, { alcance: r.alcance, id_delegacion: r.id_delegacion, id_grupo_viaje: r.id_grupo_viaje, titulo: r.titulo, fecha: d10(r.fecha), hora_inicio: r.hora_inicio ?? '', hora_fin: r.hora_fin ?? '',
    modalidad: r.modalidad, lugar: r.lugar ?? '', enlace: r.enlace ?? '', descripcion: r.descripcion ?? '', controla_asistencia: r.controla_asistencia });
  dialogoReunion.value = true;
};
const guardarReunion = () => enviar('/peregrinaciones/reuniones', {
  ...reunion, id_viaje: props.idViaje, transaccion: reunion.id ? 'EDITAR_REUNION' : 'CREAR_REUNION',
  id_delegacion: reunion.alcance === 'DELEGACION' ? reunion.id_delegacion : null, id_grupo_viaje: reunion.alcance === 'GRUPO' ? reunion.id_grupo_viaje : null, lugar: reunion.modalidad === 'PRESENCIAL' ? reunion.lugar : '',
}, () => (dialogoReunion.value = false));
const accionReunion = (r, a) => {
  enReunion.value = r;
  if (a.transaccion === 'EDITAR_REUNION') abrirReunion(r);
  else if (a.transaccion === 'REGISTRAR_ACUERDOS') { acuerdos.value = r.acuerdos ?? ''; dialogoAcuerdos.value = true; }
  else {
    motivoTitulo.value = 'Cancelar la reunión';
    motivo.value = '';
    pendiente.value = (m) => enviar('/peregrinaciones/reuniones', { id: r.id, transaccion: a.transaccion, motivo: m }, () => (dialogoMotivo.value = false));
    dialogoMotivo.value = true;
  }
};
const abrirAsistencia = (r) => {
  enReunion.value = r;
  asistencia.value = (r.asistencia ?? []).map((x) => ({ ...x, presente: Boolean(x.presente) }));
  dialogoAsistencia.value = true;
};
const guardarAsistencia = () => enviar('/peregrinaciones/reuniones/asistencia', {
  id: enReunion.value.id, transaccion: 'MARCAR_ASISTENCIA', lista: asistencia.value.map(({ id_inscripcion, presente }) => ({ id_inscripcion, presente })),
}, () => (dialogoAsistencia.value = false));
</script>
