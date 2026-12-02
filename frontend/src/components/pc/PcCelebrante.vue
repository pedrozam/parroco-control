<template>
  <div class="space-y-3">
    <PcSelect v-model="valor" etiqueta="Celebrante" :buscar="buscar" :iniciales="iniciales" ayuda="Busque en el clero y el directorio" />
    <PcIrModulo ruta="/clero?nuevo=1" texto="Agregar un sacerdote o diácono" modulo="Clero" />
    <PcInput v-if="valor === OTRO" v-model="texto" etiqueta="Nombre del celebrante" ayuda="Si coincide con el clero o el directorio, se vincula al guardar" />
    <p v-if="invitacion" class="text-sm text-alerta">Invitación pendiente: {{ invitacion }} quedará como celebrante cuando acepte.</p>
    <p v-else-if="valor < 0" class="text-sm text-suave">{{ futuro ? 'Está en el directorio: al guardar se le envía la invitación y queda como celebrante cuando acepte.' : 'Está en el directorio: queda como celebrante de esta partida, sin darle acceso a la parroquia.' }}</p>
  </div>
</template>

<script setup>
// Se busca en el clero de la parroquia y en el directorio de sacerdotes; sólo si no aparece se escribe.
// En la lista, un id negativo es un sacerdote del directorio, y el 0 es "no está en la lista".
import { computed, ref } from 'vue';
import { api } from '@/services/api';

const OTRO = 0;

const idClero = defineModel('idClero', { type: Number, default: null });
const idUsuario = defineModel('idUsuario', { type: Number, default: null });
const texto = defineModel('texto', { type: String, default: '' });

const props = defineProps({
  tipo: { type: Number, required: true },
  futuro: { type: Boolean, default: false }, // aún no se celebró: el del directorio debe aceptar
  invitacion: { type: String, default: null },
});

const otro = ref(false);
const OPCION_OTRO = { id: OTRO, nombre: 'No está en la lista: escribir el nombre' };
const iniciales = computed(() => (valor.value === OTRO ? [OPCION_OTRO] : []));

const valor = computed({
  get: () => {
    if (idClero.value) return idClero.value;
    if (idUsuario.value) return -idUsuario.value;
    return otro.value || texto.value ? OTRO : null;
  },
  set: (v) => {
    idClero.value = v > 0 ? v : null;
    idUsuario.value = v < 0 ? -v : null;
    otro.value = v === OTRO;
    if (v !== OTRO) texto.value = '';
  },
});

const buscar = async (t) => [...(await api.get(`/sacramentos/celebrantes?tipo=${props.tipo}&buscar=${encodeURIComponent(t)}`)).datos, OPCION_OTRO];
</script>
