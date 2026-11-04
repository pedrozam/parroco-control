<template>
  <PcPageHeader titulo="Certificados" descripcion="Historial de certificados emitidos por la parroquia" />

  <div class="mb-4 max-w-xs">
    <PcSelect v-model="estado" etiqueta="Estado" :opciones="ESTADOS" :buscable="false" ayuda="Todos" />
  </div>

  <PcTable :columnas="columnas" :filas="certificados" clave="id_certificado" :cargando="cargando" icono-vacio="verified" texto-vacio="Todavía no hay certificados">
    <template #persona="{ fila }"><RouterLink :to="`/certificados/${fila.id_certificado}`" class="font-medium text-acento hover:underline">{{ fila.persona }}</RouterLink></template>
    <template #fecha="{ fila }">{{ String(fila.fecha_emision).slice(0, 10).split('-').reverse().join('/') }}</template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
  </PcTable>

  <RouterView />
</template>

<script setup>
import { onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';

const ESTADOS = [{ id: 'BORRADOR', nombre: 'Borrador' }, { id: 'CONCLUIDO', nombre: 'Concluido' }, { id: 'ANULADO', nombre: 'Anulado' }];

const columnas = [
  { campo: 'tipo_nombre', titulo: 'Sacramento' },
  { campo: 'persona', titulo: 'Persona' },
  { campo: 'numero', titulo: 'Número' },
  { campo: 'fecha', titulo: 'Emisión' },
  { campo: 'solicitante', titulo: 'Solicitante' },
  { campo: 'estado', titulo: 'Estado' },
];

const route = useRoute();
const { cargando, ejecutar } = useCarga();
const certificados = ref([]);
const estado = ref(null);

const cargar = () => ejecutar(async () => {
  certificados.value = (await api.get(`/certificados?estado=${estado.value ?? ''}`)).datos;
});

watch(estado, cargar);
watch(() => route.params.id, (id, anterior) => {
  if (anterior && !id) cargar();
});
onMounted(cargar);
</script>
