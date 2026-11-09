<template>
  <section class="flex flex-wrap items-center gap-3 rounded-2xl border border-borde bg-superficie p-4 text-sm">
    <div class="min-w-0 flex-1">
      <h3 class="font-semibold">Usar sin internet</h3>
      <p class="text-suave">{{ guardado ? `Guardado en este dispositivo: ${fecha(guardado)}` : 'Se guarda en este dispositivo lo necesario para el viaje, por si no hay señal.' }}</p>
      <p class="text-xs text-suave">Va protegido con un PIN que eliges tú. Incluye datos personales: sólo en un celular propio. Se borra al cerrar sesión.</p>
    </div>
    <div class="flex flex-wrap gap-2">
      <RouterLink v-if="guardado" to="/sin-conexion" class="inline-flex min-h-11 items-center rounded-xl border border-borde px-4 text-sm font-semibold transition hover:bg-hover">Ver</RouterLink>
      <PcBoton variante="secundario" icono="download" :cargando="cargando" @click="descargar">{{ guardado ? 'Actualizar' : 'Guardar' }}</PcBoton>
    </div>
  </section>

  <PcDialog v-model="dialogo" :titulo="guardado ? 'Escribe tu PIN' : 'Elige un PIN'" formulario>
    <form id="form-pin" class="space-y-4" @submit.prevent="confirmarPin">
      <p class="text-sm text-suave">{{ guardado
        ? 'Escribe el PIN con el que guardaste. Si lo olvidaste, elige uno nuevo: se reemplaza lo guardado.'
        : 'Lo pedirás para ver tus viajes sin internet. No lo compartas: protege fichas médicas. Tras 5 intentos equivocados se borra lo guardado.' }}</p>
      <PcOtp v-model="pin" etiqueta="PIN de 6 dígitos" :largo="LARGO_PIN" oculto />
      <PcOtp v-if="!guardado || nuevo" v-model="repetido" etiqueta="Repite el PIN" :largo="LARGO_PIN" oculto />
      <label v-if="guardado" class="flex min-h-11 items-center gap-3 text-sm"><input v-model="nuevo" type="checkbox" class="size-5 accent-acento" />Olvidé mi PIN: elegir uno nuevo</label>
      <p v-if="error" class="text-sm text-peligro" role="alert">{{ error }}</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-pin" :cargando="cargando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Guarda en el dispositivo lo que la persona puede ver de sus viajes, cifrado con su PIN; si ya lo había guardado y el
// PIN está abierto en esta página, lo mantiene al día sin volver a pedirlo.
import { onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { abrirViajes, estaAbierto, guardarViajes, LARGO_PIN, resumenGuardado } from '@/services/sinConexion';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const sesion = useSesion();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const guardado = ref(resumenGuardado()?.guardado ?? null);
const dialogo = ref(false);
const pin = ref('');
const repetido = ref('');
const nuevo = ref(false);
const error = ref('');
const fecha = (x) => new Date(x).toLocaleString('es-BO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const limpiar = () => { pin.value = ''; repetido.value = ''; error.value = ''; };
const traer = async (conPin = null) => {
  const { datos } = await api.get('/peregrinaciones/sin-conexion');
  guardado.value = (await guardarViajes(sesion.idParroquia, sesion.parroquia?.nombre ?? '', datos, conPin)).guardado;
  return datos;
};
const avisar = (datos) => toasts.exito(datos.length ? 'Guardado: ya se puede ver sin internet' : 'No hay viajes en curso para guardar');

const descargar = () => {
  if (estaAbierto()) return ejecutar(async () => avisar(await traer()));
  limpiar();
  nuevo.value = false;
  dialogo.value = true;
  return null;
};

const confirmarPin = () => {
  error.value = '';
  if (!new RegExp(`^[0-9]{${LARGO_PIN}}$`).test(pin.value)) { error.value = `El PIN tiene ${LARGO_PIN} dígitos`; return null; }
  const eligeNuevo = !guardado.value || nuevo.value;
  if (eligeNuevo && repetido.value !== pin.value) { error.value = 'Los dos PIN no coinciden'; return null; }
  return ejecutar(async () => {
    // Con un PIN que no abre lo guardado, sólo se reemplaza si la persona eligió uno nuevo.
    if (!eligeNuevo) {
      try {
        await abrirViajes(pin.value);
      } catch (e) {
        error.value = e.message;
        guardado.value = resumenGuardado()?.guardado ?? null;
        return;
      }
    }
    const datos = await traer(eligeNuevo ? pin.value : null);
    dialogo.value = false;
    avisar(datos);
  });
};

onMounted(() => { if (guardado.value && navigator.onLine && estaAbierto()) traer().catch(() => {}); });
</script>
