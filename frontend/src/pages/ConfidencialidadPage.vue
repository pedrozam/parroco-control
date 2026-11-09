<template>
  <main class="mx-auto min-h-dvh max-w-3xl px-5 py-10">
    <PcSkeleton v-if="!pendientes" class="h-64" />
    <template v-else-if="actual">
      <p class="text-sm font-semibold tracking-wide text-acento uppercase">Antes de continuar{{ pendientes.length > 1 ? ` · ${indice} de ${total}` : '' }}</p>
      <h1 class="mt-1 font-titulo text-3xl font-semibold">{{ actual.titulo }}</h1>
      <p class="mt-1 text-sm text-suave">Versión {{ actual.version }}. Léalo completo: para usar Párroco Control debe aceptarlo.</p>
      <div class="mt-5 max-h-[55dvh] overflow-y-auto rounded-2xl border border-borde bg-superficie p-5">
        <PcTextoLegal :texto="actual.texto" />
      </div>
      <form class="mt-5 space-y-4" @submit.prevent="aceptar">
        <label class="flex min-h-11 items-start gap-3 text-sm">
          <input v-model="acepto" type="checkbox" class="mt-0.5 size-5 shrink-0 accent-acento" />
          <span>Leí el acuerdo y me comprometo a cumplirlo. Entiendo que queda registrado que lo acepté.</span>
        </label>
        <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <PcBoton variante="fantasma" icono="logout" @click="salir">No acepto, cerrar sesión</PcBoton>
          <PcBoton tipo="submit" icono="check" :cargando="cargando" :deshabilitado="!acepto">Aceptar</PcBoton>
        </div>
      </form>
    </template>
  </main>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const sesion = useSesion();
const router = useRouter();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const pendientes = ref(null);
const total = ref(0);
const acepto = ref(false);
const actual = computed(() => pendientes.value?.[0] ?? null);
const indice = computed(() => total.value - pendientes.value.length + 1);

const continuar = async () => {
  await sesion.recargar();
  router.replace('/inicio');
};

const aceptar = () => ejecutar(async () => {
  const r = await api.post('/confidencialidad', { id: actual.value.id, acepto: acepto.value });
  toasts.exito(r.mensaje);
  acepto.value = false;
  pendientes.value = r.pendientes;
  if (!r.pendientes.length) await continuar();
});

const salir = async () => {
  await sesion.salir();
  router.push('/login');
};

onMounted(() => ejecutar(async () => {
  pendientes.value = (await api.get('/confidencialidad')).pendientes;
  total.value = pendientes.value.length;
  if (!total.value) await continuar();
}));
</script>
