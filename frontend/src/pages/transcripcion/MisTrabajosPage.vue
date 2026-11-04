<template>
  <PcPageHeader titulo="Mis trabajos" descripcion="Transcripciones asignadas, en todas sus parroquias" />

  <PcSkeleton v-if="cargando && !trabajos.length" class="h-40" />
  <PcEmptyState v-else-if="!trabajos.length" icono="work" titulo="No tiene trabajos en curso" />
  <ul v-else class="grid gap-3 md:grid-cols-2">
    <li v-for="t in trabajos" :key="t.id_trabajo" class="space-y-3 rounded-2xl border border-borde bg-superficie p-4">
      <div class="flex items-start justify-between gap-2">
        <div>
          <h2 class="font-semibold">{{ t.parroquia }}</h2>
          <p class="text-sm text-suave">{{ t.tipo_nombre }} · {{ t.libros.map((l) => `Libro ${l.numero}`).join(', ') }}{{ t.descripcion ? ` · ${t.descripcion}` : '' }}</p>
        </div>
        <PcEstadoBadge :texto="t.estado_descripcion" :tono="t.estado_tono" />
      </div>
      <p class="text-sm">{{ t.transcritos }} de {{ t.registros_estimados }} registros</p>
      <PcBoton v-if="t.estado === 'EN_PROCESO'" icono="edit_note" @click="entrar(t)">Transcribir</PcBoton>
      <p v-else class="text-sm text-suave">El párroco suspendió el acceso por ahora.</p>
    </li>
  </ul>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';

const router = useRouter();
const sesion = useSesion();
const { cargando, ejecutar } = useCarga();
const trabajos = ref([]);

// La parroquia del trabajo aparece en la sesión recién cuando el trabajo entra en proceso.
const entrar = (t) => ejecutar(async () => {
  await sesion.recargar();
  sesion.elegirParroquia(t.id_parroquia);
  router.push(`/transcripcion?trabajo=${t.id_trabajo}`);
});

onMounted(() => ejecutar(async () => {
  trabajos.value = (await api.get('/transcripcion')).datos;
}));
</script>
