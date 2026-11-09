<template>
  <section class="flex flex-wrap items-center gap-3 rounded-2xl border border-borde bg-superficie p-4 text-sm">
    <div class="min-w-0 flex-1">
      <h3 class="font-semibold">Usar sin internet</h3>
      <p class="text-suave">{{ guardado ? `Guardado en este dispositivo: ${fecha(guardado)}` : 'Se guarda en este dispositivo lo necesario para el viaje, por si no hay señal.' }}</p>
      <p class="text-xs text-suave">Incluye datos personales: sólo en un celular propio. Se borra al cerrar sesión.</p>
    </div>
    <div class="flex flex-wrap gap-2">
      <RouterLink v-if="guardado" to="/sin-conexion" class="inline-flex min-h-11 items-center rounded-xl border border-borde px-4 text-sm font-semibold transition hover:bg-hover">Ver</RouterLink>
      <PcBoton variante="secundario" icono="download" :cargando="cargando" @click="descargar">{{ guardado ? 'Actualizar' : 'Guardar' }}</PcBoton>
    </div>
  </section>
</template>

<script setup>
// Guarda en el dispositivo lo que la persona puede ver de sus viajes; si ya lo había guardado, lo mantiene al día.
import { onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { guardarViajes, leerViajes } from '@/services/sinConexion';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const sesion = useSesion();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const guardado = ref(leerViajes()?.guardado ?? null);
const fecha = (x) => new Date(x).toLocaleString('es-BO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const traer = async () => {
  const { datos } = await api.get('/peregrinaciones/sin-conexion');
  guardado.value = guardarViajes(sesion.idParroquia, sesion.parroquia?.nombre ?? '', datos).guardado;
  return datos;
};
const descargar = () => ejecutar(async () => {
  const datos = await traer();
  toasts.exito(datos.length ? 'Guardado: ya se puede ver sin internet' : 'No hay viajes en curso para guardar');
});
onMounted(() => { if (guardado.value && navigator.onLine) traer().catch(() => {}); });
</script>
