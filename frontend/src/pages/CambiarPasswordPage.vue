<template>
  <main class="flex min-h-dvh items-center justify-center px-5 py-10">
    <form class="animate-fade-in-up animate-duration-300 w-full max-w-sm space-y-5" @submit.prevent="enviar">
      <div>
        <h1 class="text-3xl font-semibold">Cambie su contraseña</h1>
        <p class="mt-1 text-sm text-suave">Por seguridad, reemplace la contraseña temporal por una propia.</p>
      </div>
      <PcInput v-model="actual" etiqueta="Contraseña actual" tipo="password" autocompletar="current-password" requerido />
      <PcInput v-model="nueva" etiqueta="Nueva contraseña" tipo="password" autocompletar="new-password" requerido />
      <PcInput v-model="confirmacion" etiqueta="Repita la nueva contraseña" tipo="password" autocompletar="new-password" requerido :error="distintas ? 'Las contraseñas no coinciden' : null" />
      <PcBoton tipo="submit" bloque :cargando="cargando" :deshabilitado="distintas">Guardar</PcBoton>
      <PcBotonLimpiar bloque @click="limpiar" />
    </form>
  </main>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const sesion = useSesion();
const toasts = useToasts();
const router = useRouter();
const { cargando, ejecutar } = useCarga();

const actual = ref('');
const nueva = ref('');
const confirmacion = ref('');
const distintas = computed(() => Boolean(confirmacion.value) && nueva.value !== confirmacion.value);

const limpiar = () => {
  actual.value = '';
  nueva.value = '';
  confirmacion.value = '';
};

const enviar = () => ejecutar(async () => {
  const { mensaje } = await api.post('/auth/cambiar-password', { actual: actual.value, nueva: nueva.value });
  sesion.debeCambiarPassword = false;
  toasts.exito(mensaje);
  router.push('/inicio');
});
</script>
