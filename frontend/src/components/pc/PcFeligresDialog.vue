<template>
  <PcDialog v-model="abierto" :titulo="idPersona ? `Datos de${sesion.esMovimiento ? ' la persona' : 'l feligrés'}` : `Registrar ${sesion.esMovimiento ? 'persona' : 'feligrés'}`" :descripcion="idPersona ? null : 'Sólo los nombres y un apellido son obligatorios'" ancho="amplio" formulario>
    <PcSkeleton v-if="!listo" class="h-96" />
    <form v-else :id="idFormulario" class="space-y-8" @submit.prevent="guardar()">
      <section class="space-y-4">
        <h2 class="text-lg font-semibold">Identidad</h2>
        <PcInput v-model="form.nombres" etiqueta="Nombres" requerido />
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="form.primer_apellido" etiqueta="Primer apellido" />
          <PcInput v-model="form.segundo_apellido" etiqueta="Segundo apellido" />
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcSelectClasificador v-model="form.id_sexo" grupo="SEXO" etiqueta="Sexo" />
          <PcSelectClasificador v-model="form.id_estado_civil" grupo="ESTADO_CIVIL" etiqueta="Estado civil" />
          <PcInput v-model="form.nacionalidad" etiqueta="Nacionalidad" ayuda="Por ejemplo: boliviana" />
        </div>
        <PcFechaPrecision v-model:fecha="form.fecha_nacimiento" v-model:precision="form.precision_nacimiento" etiqueta="Fecha de nacimiento" :minimo="parametros.fecha_minima" :maximo="hoy" />
      </section>

      <section class="space-y-4">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-lg font-semibold">Documentos</h2>
          <PcBoton variante="secundario" icono="add" @click="agregarDocumento">Agregar</PcBoton>
        </div>
        <p v-if="!form.documentos.length" class="text-sm text-suave">Sin documentos. Puede agregar el certificado de nacimiento y, más adelante, la cédula.</p>
        <div v-for="(d, i) in form.documentos" :key="d.clave" class="space-y-3 rounded-2xl border border-borde bg-superficie p-4">
          <PcSelect v-model="d.tipo" etiqueta="Tipo de documento" :opciones="tipos" :buscable="false" ayuda="Elija un tipo" requerido />
          <div class="grid gap-3 sm:grid-cols-[2fr_1fr]">
            <PcInput v-model="d.numero" etiqueta="Número" :patron="tipoDe(d)?.atributos.patron" :mensaje-patron="tipoDe(d)?.atributos.mensaje" mayusculas requerido />
            <PcInput v-if="tipoDe(d)?.atributos.admite_complemento" v-model="d.complemento" etiqueta="Complemento" :patron="tipoDe(d)?.atributos.patron_complemento" mensaje-patron="Dos letras o dígitos" mayusculas />
          </div>
          <PcBoton variante="fantasma" icono="delete" @click="form.documentos.splice(i, 1)">Quitar documento</PcBoton>
        </div>
      </section>

      <section class="space-y-4">
        <h2 class="text-lg font-semibold">Contacto</h2>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="form.celular" etiqueta="Celular" tipo="tel" />
          <PcInput v-model="form.correo" etiqueta="Correo electrónico" tipo="email" />
        </div>
        <PcInput v-model="form.direccion" etiqueta="Dirección" />
        <PcSelectTerritorio v-model="form.id_territorio_residencia" etiqueta="Municipio de residencia" />
      </section>

      <section class="space-y-4">
        <h2 class="text-lg font-semibold">Padres</h2>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcPersonaPicker v-model="form.id_madre" etiqueta="Madre" :nombre-inicial="nombres.madre" />
          <PcPersonaPicker v-model="form.id_padre" etiqueta="Padre" :nombre-inicial="nombres.padre" />
        </div>
      </section>

      <section class="space-y-4">
        <label class="flex min-h-11 items-center gap-3 font-medium">
          <input v-model="form.fallecido" type="checkbox" class="size-5 accent-acento" />
          La persona falleció
        </label>
        <PcFechaPrecision
          v-if="form.fallecido"
          v-model:fecha="form.fecha_fallecimiento"
          v-model:precision="form.precision_fallecimiento"
          etiqueta="Fecha de fallecimiento"
          :minimo="form.fecha_nacimiento || parametros.fecha_minima"
          :maximo="hoy"
        />
      </section>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="abierto = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" :form="idFormulario" :cargando="cargando">Guardar</PcBoton>
    </template>

    <PcDialog v-model="alerta" titulo="Posible duplicado">
      <p class="text-suave">Ya existe una persona con ese número de documento:</p>
      <ul class="mt-3 space-y-2">
        <li v-for="c in coincidencias" :key="c.id_persona" class="rounded-xl bg-elevada px-3 py-2.5">
          <RouterLink :to="`/feligreses/${c.id_persona}`" target="_blank" class="font-medium text-acento hover:underline">{{ c.nombre }}</RouterLink>
          <span class="block text-sm text-suave">{{ c.parroquia }}</span>
        </li>
      </ul>
      <p class="mt-3 text-sm text-suave">Si es otra persona, puede registrarla igual: quedará una alerta para revisar.</p>
      <template #pie>
        <PcBoton variante="secundario" @click="alerta = false">Volver</PcBoton>
        <PcBoton variante="peligro" :cargando="cargando" @click="guardar(true)">Registrar de todos modos</PcBoton>
      </template>
    </PcDialog>
  </PcDialog>
</template>

<script setup>
// El formulario de feligrés, en un dialog: se abre desde el listado o, sin salir del formulario en curso,
// desde el botón junto a cualquier buscador de personas.
import { computed, onMounted, reactive, ref, useId } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const sesion = useSesion();
const VACIO = {
  nombres: '', primer_apellido: '', segundo_apellido: '', id_sexo: null, id_estado_civil: null,
  fecha_nacimiento: '', precision_nacimiento: 'EXACTA', celular: '', correo: '', direccion: '', nacionalidad: '', id_territorio_residencia: null,
  id_madre: null, id_padre: null, fallecido: false, fecha_fallecimiento: '', precision_fallecimiento: 'EXACTA',
};

const abierto = defineModel({ type: Boolean, default: true });

const props = defineProps({
  idPersona: { type: Number, default: null },
  inicial: { type: Object, default: () => ({}) }, // lo ya escrito en el buscador
});
const emit = defineEmits(['guardado']);

const idFormulario = `form-feligres-${useId()}`;
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();

const listo = ref(false);
const parametros = ref({});
const tipos = ref([]);
const nombres = reactive({ madre: null, padre: null });
const form = reactive({ ...VACIO, ...props.inicial, documentos: [] });
const alerta = ref(false);
const coincidencias = ref([]);
let siguienteClave = 1;

const hoy = computed(() => String(parametros.value.hoy ?? '').slice(0, 10));
const tipoDe = (d) => tipos.value.find((t) => t.id === d.tipo);

const agregarDocumento = () => form.documentos.push({ clave: siguienteClave++, id_documento: null, tipo: null, numero: '', complemento: '' });

const limpiar = () => Object.assign(form, VACIO, { documentos: [] });

const cargarPersona = async () => {
  const p = await api.get(`/personas/${props.idPersona}`);
  const fecha = (v) => (v ? String(v).slice(0, 10) : '');
  Object.assign(form, {
    ...p,
    primer_apellido: p.primer_apellido ?? '', segundo_apellido: p.segundo_apellido ?? '',
    fecha_nacimiento: fecha(p.fecha_nacimiento), precision_nacimiento: p.precision_nacimiento ?? 'EXACTA',
    fecha_fallecimiento: fecha(p.fecha_fallecimiento), precision_fallecimiento: p.precision_fallecimiento ?? 'EXACTA',
    celular: p.celular ?? '', correo: p.correo ?? '', direccion: p.direccion ?? '', nacionalidad: p.nacionalidad ?? '',
    documentos: p.documentos.map((d) => ({ ...d, clave: siguienteClave++, complemento: d.complemento ?? '' })),
  });
  nombres.madre = p.madre;
  nombres.padre = p.padre;
};

const guardar = (confirmado = false) => ejecutar(async () => {
  const datos = {
    ...form,
    id_persona: props.idPersona,
    transaccion: props.idPersona ? 'EDITAR_PERSONA' : 'CREAR_PERSONA',
    confirmar_duplicado: confirmado,
  };
  if (!confirmado) {
    const { datos: hallados } = await api.post('/personas/coincidencias', { numeros: form.documentos.map((d) => d.numero), id_persona: datos.id_persona });
    if (hallados.length) {
      coincidencias.value = hallados;
      alerta.value = true;
      return;
    }
  }
  const { mensaje, id } = await api.post('/personas', datos);
  toasts.exito(mensaje);
  alerta.value = false;
  emit('guardado', { id, nombre: [form.nombres, form.primer_apellido, form.segundo_apellido].filter(Boolean).join(' ') });
  abierto.value = false;
});

onMounted(() => ejecutar(async () => {
  const [p, t] = await Promise.all([api.get('/personas/parametros'), api.get('/parametricas/clasificador/TIPO_DOCUMENTO')]);
  parametros.value = p;
  tipos.value = t.datos;
  if (props.idPersona) await cargarPersona();
  listo.value = true;
}));
</script>
