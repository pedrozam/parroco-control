<template>
  <section class="rounded-2xl border p-4" :class="peligro ? 'border-peligro/40 bg-peligro/10' : 'border-alerta/40 bg-alerta/10'" role="alert">
    <div class="flex flex-col gap-3 sm:flex-row sm:items-start">
      <PcIcono :nombre="peligro ? 'lock' : 'event_busy'" :tamano="30" class="shrink-0" :class="peligro ? 'text-peligro' : 'text-alerta'" />
      <div class="min-w-0 flex-1">
        <h2 class="text-lg font-semibold">{{ titulo }}</h2>
        <p class="mt-1 text-sm">{{ texto }}</p>
        <p class="mt-1 text-sm text-suave">{{ d.titular ? 'Mientras tanto se puede consultar todo, pero no registrar ni cambiar datos.' : 'Avísele al párroco: él paga la suscripción desde Configuración › Suscripción.' }}</p>
      </div>
      <RouterLink v-if="d.titular" to="/parroquia/suscripcion" class="inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-xl bg-acento px-4 text-sm font-semibold text-sobre-acento hover:bg-acento-fuerte">
        <PcIcono nombre="payments" :tamano="20" />Pagar la suscripción
      </RouterLink>
    </div>
  </section>
</template>

<script setup>
// Aviso de la suscripción por vencer o vencida: dice con fecha desde cuándo la parroquia sólo podrá consultar.
import { computed } from 'vue';

const props = defineProps({ d: { type: Object, required: true } });
const fecha = (v) => new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const diaSiguiente = (v) => {
  const f = new Date(`${String(v).slice(0, 10)}T12:00:00`);
  f.setDate(f.getDate() + 1);
  return f.toLocaleDateString('en-CA');
};
const peligro = computed(() => ['SOLO_CONSULTA', 'SUSPENDIDA'].includes(props.d.estado));
const bloqueo = computed(() => fecha(diaSiguiente(props.d.gracia_hasta)));
const que = computed(() => (props.d.prueba ? 'El uso gratis' : 'La suscripción'));

const titulo = computed(() => ({
  POR_VENCER: `${que.value} vence ${props.d.dias === 0 ? 'hoy' : props.d.dias === 1 ? 'mañana' : `en ${props.d.dias} días`}`,
  EN_GRACIA: `${que.value} venció: quedan días de gracia`,
  SOLO_CONSULTA: 'La parroquia está en sólo consulta',
  SUSPENDIDA: 'La suscripción está suspendida',
}[props.d.estado] ?? 'Revise la suscripción'));

const texto = computed(() => ({
  POR_VENCER: `Vence el ${fecha(props.d.vence)}. Si no se paga, desde el ${bloqueo.value} ya no podrá registrar ni cambiar datos en el sistema.`,
  EN_GRACIA: `Venció el ${fecha(props.d.vence)}. Puede seguir trabajando hasta el ${fecha(props.d.gracia_hasta)}; desde el ${bloqueo.value} ya no podrá registrar ni cambiar datos en el sistema.`,
  SOLO_CONSULTA: `Desde el ${bloqueo.value} el sistema sólo permite consultar: no se puede registrar ni cambiar datos hasta que se pague la suscripción.`,
  SUSPENDIDA: 'No se puede registrar ni cambiar datos hasta que se regularice el pago.',
}[props.d.estado] ?? ''));
</script>
