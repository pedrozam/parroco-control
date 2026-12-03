<template>
  <div class="flex items-end gap-2">
    <PcSelect :key="refresco" v-model="modelo" class="min-w-0 flex-1" :etiqueta="etiqueta" :buscar="buscar" :iniciales="elegidos" :requerido="requerido" :deshabilitar="deshabilitar" ayuda="Escriba nombre o documento" @elegir="alElegir" @escribir="(t) => (escrito = t)" />
    <button
      v-if="puedeAgregar && !deshabilitar"
      type="button"
      class="flex size-11 shrink-0 items-center justify-center rounded-xl border border-borde bg-elevada text-acento transition hover:bg-hover"
      :aria-label="`Agregar como nuevo feligrés: ${etiqueta}`"
      :title="`Agregar como nuevo feligrés: ${etiqueta}`"
      @click="agregando = true"
    >
      <PcIcono nombre="person_add" :tamano="20" />
    </button>
    <PcFeligresDialog v-if="agregando" :inicial="separar(escrito)" @update:model-value="agregando = false" @guardado="alGuardar" />
  </div>
</template>

<script>
// Se pregunta una sola vez por parroquia: un formulario puede tener muchos buscadores.
const permisos = new Map();
</script>

<script setup>
// Primero se busca entre los feligreses; si no está, el botón lo registra sin salir del formulario.
import { computed, onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { fichaFeligres } from '@/services/feligres';
import { useSesion } from '@/stores/sesion';

const modelo = defineModel({ type: Number, default: null });

const props = defineProps({
  etiqueta: { type: String, required: true },
  nombreInicial: { type: String, default: null }, // para mostrar la persona ya guardada sin buscarla
  requerido: { type: Boolean, default: false },
  deshabilitar: { type: Boolean, default: false },
});
// «elegir» trae lo del buscador (id y nombre); «persona», la ficha completa (celular, correo, dirección…) para llenar el formulario.
const emit = defineEmits(['elegir', 'persona']);

const sesion = useSesion();
const puedeAgregar = ref(false);
const agregando = ref(false);
const escrito = ref('');
const nuevo = ref(null);
const refresco = ref(0);

const elegidos = computed(() => {
  if (nuevo.value?.id === modelo.value && modelo.value) return [nuevo.value];
  return modelo.value && props.nombreInicial ? [{ id: modelo.value, nombre: props.nombreInicial }] : [];
});

const buscar = async (texto) => (await api.get(`/personas/buscar?buscar=${encodeURIComponent(texto)}`)).datos;

// Lo escrito en el buscador llena el formulario: los dos últimos términos, como apellidos.
const separar = (texto) => {
  const p = String(texto ?? '').trim().split(/\s+/).filter(Boolean);
  if (p.length < 2 || /\d/.test(texto)) return {};
  const corte = Math.max(1, p.length - 2);
  return { nombres: p.slice(0, corte).join(' '), primer_apellido: p[corte] ?? '', segundo_apellido: p[corte + 1] ?? '' };
};

const enviarFicha = async (id) => {
  const ficha = await fichaFeligres(id);
  if (ficha && modelo.value === id) emit('persona', ficha);
};

const alElegir = (o) => {
  emit('elegir', o);
  if (o?.id) enviarFicha(o.id);
};

const alGuardar = (p) => {
  nuevo.value = { id: p.id, nombre: p.nombre };
  modelo.value = p.id;
  refresco.value += 1;
  emit('elegir', p);
  enviarFicha(p.id);
};

const consultarPermiso = async () => {
  const clave = sesion.idParroquia;
  if (!permisos.has(clave)) permisos.set(clave, api.get('/personas/parametros').then((p) => p.acciones.some((a) => a.transaccion === 'CREAR_PERSONA')).catch(() => false));
  puedeAgregar.value = await permisos.get(clave);
};
onMounted(consultarPermiso);
</script>
