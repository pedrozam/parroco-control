<template>
  <PcPageHeader :titulo="sesion.esMovimiento ? 'Personas' : 'Feligreses'" descripcion="Busque por nombre, apellido o número de documento">
    <RouterLink to="/feligreses/nuevo" class="inline-flex min-h-11 items-center gap-2 rounded-xl bg-acento px-4 text-sm font-semibold text-sobre-acento transition hover:bg-acento-fuerte">
      <PcIcono nombre="person_add" :tamano="18" />Registrar
    </RouterLink>
  </PcPageHeader>

  <div class="mb-4 max-w-xl">
    <PcInput v-model="buscar" etiqueta="Buscar" icono="search" ayuda="Por ejemplo: Quispe María" />
  </div>

  <PcTable :columnas="columnas" :filas="personas" clave="id_persona" :cargando="cargando" icono-vacio="groups" :texto-vacio="buscar ? 'No encontramos personas con esa búsqueda' : sesion.esMovimiento ? 'Todavía no hay personas registradas' : 'Todavía no hay feligreses registrados'">
    <template #nombre="{ fila }">
      <RouterLink :to="`/feligreses/${fila.id_persona}`" class="font-medium text-acento hover:underline">{{ fila.nombre }}</RouterLink>
      <span v-if="fila.fallecido" class="ml-2 text-xs text-suave">Fallecido(a)</span>
    </template>
    <template #parroquia="{ fila }">{{ fila.parroquia }}</template>
    <template #nacimiento="{ fila }">{{ fechaTexto(fila) }}</template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" :eliminar="{ clave: 'PERSONAS', id: fila.id_persona, nombre: fila.nombre }" @eliminado="cargar" /></template>
  </PcTable>

  <div class="mt-4 flex justify-center gap-2">
    <PcBoton v-if="pagina > 0" variante="secundario" icono="chevron_left" @click="irA(pagina - 1)">Anterior</PcBoton>
    <PcBoton v-if="hayMas" variante="secundario" icono="chevron_right" @click="irA(pagina + 1)">Siguiente</PcBoton>
  </div>

  <PcDialog v-model="confirmando" :titulo="pendiente?.accion.descripcion ?? ''">
    <p class="text-suave">¿Confirma esta acción sobre {{ pendiente?.fila.nombre }}?</p>
    <template #pie>
      <PcBoton variante="secundario" @click="confirmando = false">Cancelar</PcBoton>
      <PcBoton variante="peligro" :cargando="guardando" @click="confirmar">Confirmar</PcBoton>
    </template>
  </PcDialog>

  <RouterView />
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const BASE = [
  { campo: 'nombre', titulo: 'Nombre' },
  { campo: 'nacimiento', titulo: 'Nacimiento' },
  { campo: 'celular', titulo: 'Celular' },
  { campo: 'estado', titulo: 'Estado' },
];

const sesion = useSesion();
const route = useRoute();
const router = useRouter();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const buscar = ref('');
const personas = ref([]);

// Con registro compartido se ve la parroquia dueña; con una sola parroquia sobraría la columna.
const columnas = computed(() => {
  const compartido = personas.value.some((p) => p.parroquia !== sesion.parroquia?.nombre);
  return compartido ? [BASE[0], { campo: 'parroquia', titulo: 'Parroquia' }, ...BASE.slice(1)] : BASE;
});
const pagina = ref(0);
const hayMas = ref(false);
const confirmando = ref(false);
const pendiente = ref(null);
let temporizador;

const fechaTexto = (f) => {
  if (!f.fecha_nacimiento) return '—';
  const [a, m, d] = f.fecha_nacimiento.slice(0, 10).split('-');
  return f.precision_nacimiento === 'ANIO' ? a : `${d}/${m}/${a}`;
};

const cargar = () => ejecutar(async () => {
  const { datos, hayMas: mas } = await api.get(`/personas?buscar=${encodeURIComponent(buscar.value)}&pagina=${pagina.value}`);
  personas.value = datos;
  hayMas.value = mas;
});

const irA = (p) => {
  pagina.value = p;
  cargar();
};

const accion = (fila, a) => {
  if (a.transaccion === 'EDITAR_PERSONA') {
    router.push(`/feligreses/${fila.id_persona}`);
    return;
  }
  pendiente.value = { fila, accion: a };
  confirmando.value = true;
};

const confirmar = () => ejecutarGuardado(async () => {
  const ruta = pendiente.value.accion.transaccion === 'SEPARAR_PERSONA' ? '/personas/fusion' : '/personas';
  const { mensaje } = await api.post(ruta, { id_persona: pendiente.value.fila.id_persona, transaccion: pendiente.value.accion.transaccion });
  toasts.exito(mensaje);
  confirmando.value = false;
  await cargar();
});

watch(buscar, () => {
  clearTimeout(temporizador);
  temporizador = setTimeout(() => irA(0), 300);
});

watch(() => route.params.id, (id, anterior) => {
  if (anterior && !id) cargar();
});

onMounted(cargar);
</script>
