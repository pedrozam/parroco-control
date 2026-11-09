<template>
  <main class="mx-auto min-h-dvh max-w-3xl space-y-5 px-4 py-6 sm:px-6">
    <header>
      <h1 class="font-titulo text-3xl font-semibold">Mis viajes sin internet</h1>
      <p v-if="d" class="text-sm text-suave">Guardado el {{ fechaHora(d.guardado) }}: puede haber cambios que todavía no ves.</p>
      <RouterLink v-if="enLinea" to="/inicio" class="mt-1 inline-block text-sm text-acento">Volver a Párroco Control</RouterLink>
    </header>

    <form v-if="resumen && !d" class="max-w-sm space-y-4 rounded-2xl border border-borde bg-superficie p-4" @submit.prevent="abrir">
      <p class="text-sm">Escribe el PIN con el que guardaste tus viajes en este dispositivo.</p>
      <PcOtp v-model="pin" etiqueta="PIN" :largo="LARGO_PIN" oculto @completo="abrir" />
      <p v-if="error" class="text-sm text-peligro" role="alert">{{ error }}</p>
      <PcBoton tipo="submit" bloque :cargando="abriendo">Abrir</PcBoton>
      <p class="text-xs text-suave">¿Lo olvidaste? Con internet, entra a tu peregrinación y vuelve a guardar con un PIN nuevo.</p>
    </form>

    <div v-else-if="!viajes.length" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
      <p class="font-semibold">No hay nada guardado en este dispositivo.</p>
      <p class="text-suave">Con internet, entra a tu peregrinación y elige «Guardar» en «Usar sin internet».</p>
    </div>

    <article v-for="v in viajes" :key="v.id_viaje" class="space-y-4">
      <div><h2 class="font-titulo text-2xl font-semibold">{{ v.titulo }}</h2>
        <p class="text-sm text-suave">{{ v.organiza }} · del {{ dmy(v.fecha_salida) }} al {{ dmy(v.fecha_regreso) }}</p></div>

      <section v-if="v.mi_transporte?.length" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
        <h3 class="mb-1 font-semibold">Mi transporte</h3>
        <div v-for="x in v.mi_transporte" :key="x.id" class="border-t border-borde py-2 first:border-0">
          <p class="font-medium">{{ x.nombre }}: {{ x.origen }} a {{ x.destino }}</p>
          <p>{{ dmy(x.fecha) }}, te esperan de {{ x.hora_desde }} a {{ x.hora_hasta }}{{ x.punto_encuentro ? ` en ${x.punto_encuentro}` : '' }}</p>
          <p v-if="x.telefono">{{ x.contacto }} <a :href="`tel:${x.telefono}`" class="text-acento">{{ x.telefono }}</a></p>
        </div>
      </section>

      <section v-if="v.mi_hospedaje?.length" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
        <h3 class="mb-1 font-semibold">Mi hospedaje</h3>
        <div v-for="h in v.mi_hospedaje" :key="h.id" class="border-t border-borde py-2 first:border-0">
          <p class="font-medium">{{ h.nombre }}{{ h.habitacion ? ` · ${h.habitacion}` : '' }}</p>
          <p v-if="h.direccion">{{ h.direccion }}</p>
          <p v-if="h.anfitrion">Te recibe {{ h.anfitrion }} <a v-if="h.telefono" :href="`tel:${h.telefono}`" class="text-acento">{{ h.telefono }}</a></p>
          <p>Entrada {{ dmy(h.entrada_fecha) }}, de {{ h.entrada_desde }} a {{ h.entrada_hasta }} · salida {{ dmy(h.salida_fecha) }}</p>
        </div>
      </section>

      <section v-if="v.itinerario?.length" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
        <h3 class="mb-1 font-semibold">Itinerario</h3>
        <p v-for="a in v.itinerario" :key="a.id" class="border-t border-borde py-1.5 first:border-0"><span class="text-acento">{{ dmy(a.fecha) }}</span> · {{ a.titulo }}<span v-if="a.destino" class="text-suave"> · {{ a.destino }}</span></p>
      </section>

      <section v-if="v.contactos?.length" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
        <h3 class="mb-1 font-semibold">A quién llamar</h3>
        <p v-for="(c, k) in v.contactos" :key="k">{{ c.nombre }} <a v-if="c.telefono" :href="`tel:${c.telefono}`" class="text-acento">{{ c.telefono }}</a></p>
      </section>

      <section v-if="v.mi_ficha" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
        <h3 class="mb-1 font-semibold">Mi ficha médica</h3>
        <PcFichaResumen :f="v.mi_ficha" />
      </section>

      <section v-if="v.emergencia?.length">
        <h3 class="mb-2 font-semibold">Lista de emergencia ({{ v.emergencia.length }})</h3>
        <ul class="space-y-2">
          <li v-for="p in v.emergencia" :key="p.id_inscripcion" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
            <p class="font-semibold">{{ p.nombre }}<span v-if="p.grupo_viaje" class="font-normal text-suave"> · {{ p.grupo_viaje }}</span></p>
            <PcFichaResumen v-if="p.ficha" :f="p.ficha" />
            <p v-else class="text-alerta">Sin ficha médica.</p>
          </li>
        </ul>
      </section>
    </article>
  </main>
</template>

<script setup>
// Abre sin sesión y sin internet: muestra sólo lo que la persona guardó en este dispositivo, después de su PIN.
import { computed, ref } from 'vue';
import { abrirViajes, LARGO_PIN, resumenGuardado } from '@/services/sinConexion';
import { useSesion } from '@/stores/sesion';

const resumen = ref(resumenGuardado());
const d = ref(null);
const pin = ref('');
const error = ref('');
const abriendo = ref(false);
const abrir = async () => {
  if (pin.value.length !== LARGO_PIN || abriendo.value) return;
  abriendo.value = true;
  error.value = '';
  try {
    d.value = await abrirViajes(pin.value);
  } catch (e) {
    error.value = e.message;
    pin.value = '';
    resumen.value = resumenGuardado();
  } finally {
    abriendo.value = false;
  }
};
const viajes = computed(() => d.value?.viajes ?? []);
const sesion = useSesion();
const enLinea = !sesion.sinRed;
const dmy = (x) => String(x ?? '').slice(0, 10).split('-').reverse().join('/');
const fechaHora = (x) => new Date(x).toLocaleString('es-BO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
</script>
