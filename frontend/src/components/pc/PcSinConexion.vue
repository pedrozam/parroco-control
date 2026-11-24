<template>
  <div
    v-if="sinRed"
    class="fixed inset-x-0 top-0 z-60 flex items-center justify-center gap-2 border-b-2 border-alerta bg-elevada px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 text-center text-sm font-medium text-texto shadow print:hidden"
    role="status"
  >
    <PcIcono nombre="wifi_off" :tamano="18" class="shrink-0 text-alerta" />
    <span>Sin conexión a internet: para consultar o registrar hace falta conexión.</span>
    <RouterLink v-if="route.path !== '/sin-conexion'" to="/sin-conexion" class="shrink-0 text-acento underline">Mis viajes</RouterLink>
  </div>
</template>

<script setup>
// Párroco Control trabaja en línea: los libros, la caja y la numeración son compartidos. Sin internet se avisa claro en
// lugar de fallar en silencio; lo único que se usa sin conexión son los viajes que la persona guardó (Peregrinaciones).
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';

const route = useRoute();
const sinRed = ref(!navigator.onLine);
const actualizar = () => { sinRed.value = !navigator.onLine; };

onMounted(() => {
  window.addEventListener('online', actualizar);
  window.addEventListener('offline', actualizar);
});
onBeforeUnmount(() => {
  window.removeEventListener('online', actualizar);
  window.removeEventListener('offline', actualizar);
});
</script>
