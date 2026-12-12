<template>
  <PcDialog :model-value="modelValue" titulo="Reservar cupo en la catequesis" :descripcion="eleccion ? `${eleccion.sacramento.nombre} · ${eleccion.curso.nombre}` : null" ancho="amplio" formulario
            @update:model-value="$emit('update:modelValue', $event)">
    <form v-if="eleccion" id="form-reserva" class="space-y-5" @submit.prevent="enviar">
      <fieldset class="space-y-3">
        <legend class="mb-1 text-sm font-semibold">Grupo</legend>
        <PcSelect v-model="form.id_grupo" etiqueta="Grupo" :opciones="opcionesGrupos" :buscable="false" requerido />
        <p v-if="grupo?.cupo" class="text-sm" :class="libres ? 'text-suave' : 'text-peligro'">{{ libres ? (libres === 1 ? 'Queda 1 lugar en este grupo' : `Quedan ${libres} lugares en este grupo`) : 'Este grupo ya no tiene lugares' }}</p>
      </fieldset>

      <fieldset class="space-y-3">
        <legend class="mb-1 text-sm font-semibold">Quiénes pasarán el curso</legend>
        <p class="text-sm text-suave">Anote a cada persona: cada una ocupa un lugar. Por ejemplo, en un bautizo, los padres y los padrinos.</p>
        <div v-for="(pe, k) in personas" :key="pe.clave" class="space-y-3 rounded-2xl border border-borde p-4">
          <div v-if="personas.length > 1" class="flex items-center justify-between gap-2">
            <span class="text-sm font-semibold">Persona {{ k + 1 }}</span>
            <button type="button" class="grid size-11 place-items-center rounded-lg text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar a la persona ${k + 1}`" @click="personas.splice(k, 1)"><PcIcono nombre="delete" :tamano="20" /></button>
          </div>
          <PcInput v-model="pe.nombre" etiqueta="Nombre completo" autocompletar="off" requerido />
          <div class="grid gap-4 sm:grid-cols-2">
            <PcInput v-model="pe.quien" etiqueta="Quién es (opcional)" ayuda="Por ejemplo: madre, padrino, catequizando" />
            <PcInput v-model="pe.ci" etiqueta="Carnet de identidad (opcional)" mayusculas />
          </div>
        </div>
        <PcBoton v-if="personas.length < maximo" variante="secundario" icono="person_add" bloque @click="agregar">Agregar otra persona</PcBoton>
      </fieldset>

      <fieldset class="space-y-4">
        <legend class="mb-1 text-sm font-semibold">Sus datos</legend>
        <PcInput v-model="form.nombre" etiqueta="Nombre completo" autocompletar="name" requerido />
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="form.telefono" etiqueta="Celular" tipo="tel" autocompletar="tel-national" requerido />
          <PcInput v-model="form.correo" etiqueta="Correo (opcional)" tipo="email" autocompletar="email" />
        </div>
        <PcTextarea v-model="form.mensaje" etiqueta="Mensaje (opcional)" :largo="1000" />
      </fieldset>
      <div class="hidden" aria-hidden="true"><input v-model="form.sitio_web" type="text" tabindex="-1" autocomplete="off" /></div>
      <p class="text-xs text-suave">Los lugares quedan apartados hasta que la parroquia confirme la reserva. Usará estos datos sólo para responderle.
        <RouterLink to="/privacidad" class="text-acento">Política de privacidad</RouterLink></p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="$emit('update:modelValue', false)">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-reserva" :cargando="enviando" :deshabilitado="grupo?.cupo != null && !libres">Reservar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Reserva de cupo en un grupo de catequesis desde la página, para una o varias personas. La parroquia la confirma.
import { computed, reactive, ref, watch } from 'vue';
import { api } from '@/services/api';
import { useToasts } from '@/stores/toasts';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  slug: { type: String, required: true },
  eleccion: { type: Object, default: null }, // { sacramento, curso, grupo }
});
const emit = defineEmits(['update:modelValue', 'reservado']);

const toasts = useToasts();
const VACIO = { id_grupo: null, nombre: '', telefono: '', correo: '', mensaje: '', sitio_web: '' };
const form = reactive({ ...VACIO });
let claves = 0;
const persona = () => ({ clave: ++claves, nombre: '', quien: '', ci: '' });
const personas = ref([persona()]);
const enviando = ref(false);

const opcionesGrupos = computed(() => (props.eleccion?.curso.grupos ?? []).map((g) => ({
  id: g.id, nombre: g.nombre, descripcion: [g.dias, g.hora, g.cupo ? `${g.libres} libres` : null].filter(Boolean).join(' · '), inactivo: g.cupo != null && !g.libres,
})));
const grupo = computed(() => props.eleccion?.curso.grupos.find((g) => g.id === form.id_grupo) ?? null);
const libres = computed(() => grupo.value?.libres ?? null);
const maximo = computed(() => Math.min(6, grupo.value?.cupo ? Math.max(libres.value, 1) : 6));

const agregar = () => personas.value.push(persona());
const limpiar = () => { Object.assign(form, VACIO, { id_grupo: props.eleccion?.grupo.id ?? null }); personas.value = [persona()]; };
watch(() => props.eleccion, (e) => { if (e) form.id_grupo = e.grupo.id; }, { immediate: true });

const enviar = async () => {
  enviando.value = true;
  try {
    const r = await api.post(`/publico/p/${encodeURIComponent(props.slug)}/catequesis/reserva`, {
      ...form, personas: personas.value.map((x) => ({ nombre: x.nombre, quien: x.quien, ci: x.ci })),
    });
    toasts.exito(r.mensaje);
    limpiar();
    emit('update:modelValue', false);
    emit('reservado');
  } catch (e) {
    toasts.error(e.message);
    if (e.estado === 409) emit('reservado'); // otro tomó los lugares: se actualizan
  } finally {
    enviando.value = false;
  }
};
</script>
