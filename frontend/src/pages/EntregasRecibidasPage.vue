<template>
  <PcPageHeader titulo="Parroquias que le entregan" descripcion="Revise el acta y acepte para empezar a administrar la parroquia" />

  <PcSkeleton v-if="!entregas" class="h-40" />
  <PcEmptyState v-else-if="!entregas.length" icono="move_down" titulo="No tiene entregas de parroquia" />
  <ul v-else class="space-y-3">
    <li v-for="e in entregas" :key="e.id" class="rounded-2xl border border-borde bg-superficie p-4">
      <div class="flex flex-wrap items-start gap-3">
        <div class="min-w-0 flex-1">
          <p class="font-titulo text-lg font-semibold">{{ e.parroquia }}</p>
          <p class="text-sm text-suave">{{ e.iniciada_por_empresa ? 'Por disposición del arzobispado' : `La entrega el P. ${e.saliente}` }} · {{ dmy(e.fecha) }}</p>
          <p v-if="e.observaciones" class="mt-2 text-sm">{{ e.observaciones }}</p>
          <p v-if="e.motivo" class="mt-2 text-sm text-suave">{{ e.motivo }}</p>
        </div>
        <PcEstadoBadge :texto="e.estado_descripcion" :tono="e.estado_tono" />
      </div>
      <div class="mt-3 flex flex-wrap gap-2">
        <PcBoton variante="secundario" icono="description" @click="ver(e)">{{ e.estado === 'ACEPTADA' ? 'Acta' : 'Ver acta' }}</PcBoton>
        <template v-if="e.estado === 'PENDIENTE'">
          <PcBoton icono="task_alt" @click="pedir(e, 'aceptar')">Aceptar</PcBoton>
          <PcBoton variante="secundario" icono="cancel" @click="pedir(e, 'rechazar')">Rechazar</PcBoton>
        </template>
      </div>
    </li>
  </ul>

  <PcDialog v-model="dialogo" :titulo="accion === 'aceptar' ? 'Aceptar la entrega' : 'Rechazar la entrega'">
    <form id="form-respuesta-entrega" class="space-y-3" @submit.prevent="responder">
      <template v-if="accion === 'aceptar'">
        <p class="text-sm">Al aceptar, la <b>{{ actual?.parroquia }}</b> pasa a su suscripción con todos sus libros, partidas y registros, y usted queda como párroco.</p>
        <p class="text-sm text-suave">Si todavía no tiene suscripción, se crea una con el uso gratis vigente. Lo que traiga la parroquia (templos, usuarios y módulos) se suma a su plan desde el próximo período.</p>
        <p class="text-sm text-suave">Imprima el acta para firmarla con el párroco que entrega.</p>
      </template>
      <PcTextarea v-else v-model="motivo" etiqueta="Motivo" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar v-if="accion === 'rechazar'" class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogo = false">Volver</PcBoton>
      <PcBoton tipo="submit" form="form-respuesta-entrega" :variante="accion === 'aceptar' ? 'primario' : 'peligro'" :cargando="guardando">{{ accion === 'aceptar' ? 'Aceptar la parroquia' : 'Rechazar' }}</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { abrirArchivo, api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const sesion = useSesion();
const toasts = useToasts();
const router = useRouter();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const entregas = ref(null);
const dialogo = ref(false);
const actual = ref(null);
const accion = ref('aceptar');
const motivo = ref('');

const dmy = (v) => String(v).slice(0, 10).split('-').reverse().join('/');
const cargar = () => ejecutar(async () => { entregas.value = (await api.get('/entregas')).datos; });
const ver = (e) => ejecutar(() => abrirArchivo(`/entregas/${e.id}/acta`));
const pedir = (e, a) => { actual.value = e; accion.value = a; motivo.value = ''; dialogo.value = true; };

const responder = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post(`/entregas/${actual.value.id}/${accion.value}`, { motivo: motivo.value });
  toasts.exito(mensaje);
  dialogo.value = false;
  if (accion.value === 'aceptar') {
    await sesion.recargar();
    sesion.elegirParroquia(actual.value.id_parroquia);
    router.push('/inicio');
    return;
  }
  await cargar();
});

onMounted(cargar);
</script>
