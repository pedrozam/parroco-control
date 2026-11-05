<template>
  <PcPageHeader titulo="Entrega de parroquia" descripcion="Entregue la parroquia a su sucesor con todos sus registros">
    <PcBoton v-if="datos?.puede_iniciar" icono="move_down" @click="abrir">Entregar la parroquia</PcBoton>
  </PcPageHeader>

  <PcSkeleton v-if="!datos" class="h-48" />
  <div v-else class="space-y-6">
    <section v-if="pendiente" class="rounded-2xl border border-alerta/40 bg-alerta/10 p-4">
      <div class="flex flex-wrap items-start gap-3">
        <div class="min-w-0 flex-1">
          <p class="font-semibold">Entrega al P. {{ pendiente.entrante }} ({{ pendiente.correo_entrante }})</p>
          <p class="text-sm text-suave">Iniciada el {{ dmy(pendiente.fecha) }}. Espera que el nuevo párroco la acepte desde su cuenta.</p>
        </div>
        <PcEstadoBadge :texto="pendiente.estado_descripcion" :tono="pendiente.estado_tono" />
      </div>
      <div class="mt-3 flex flex-wrap gap-2">
        <PcBoton variante="secundario" icono="description" @click="ver(pendiente)">Borrador del acta</PcBoton>
        <PcBoton v-if="pendiente.acciones.length" variante="secundario" icono="block" @click="dialogoCancelar = true">Cancelar entrega</PcBoton>
      </div>
    </section>

    <section class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
      <h2 class="mb-2 font-titulo text-lg font-semibold">Antes de entregar</h2>
      <ul class="list-disc space-y-1 pl-5">
        <li>Descargue lo que quiera conservar: <RouterLink to="/sacramentos/importar" class="text-acento hover:underline">libros en Excel</RouterLink>,
          <RouterLink to="/contabilidad/reportes" class="text-acento hover:underline">reportes contables</RouterLink> y
          <RouterLink to="/arquidiocesis/reportes" class="text-acento hover:underline">reportes a la arquidiócesis</RouterLink>.</li>
        <li>Cuando el nuevo párroco acepte, la parroquia pasa a su suscripción con todos sus datos y usted deja de tener acceso a ella.</li>
        <li>Secretaría, contador y demás usuarios siguen con su acceso; el nuevo párroco decide.</li>
        <li>Los feligreses que comparte con sus otras parroquias quedan copiados en cada una.</li>
        <li>El tiempo pagado de su suscripción sigue a su favor para otra parroquia, o se le devuelve si lo pide.</li>
      </ul>
    </section>

    <section v-if="anteriores.length">
      <h2 class="mb-3 font-titulo text-lg font-semibold">Entregas anteriores</h2>
      <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
        <li v-for="e in anteriores" :key="e.id" class="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
          <span class="min-w-0 flex-1">Al P. {{ e.entrante }} · {{ dmy(e.fecha) }}<span v-if="e.motivo" class="block text-xs text-suave">{{ e.motivo }}</span></span>
          <PcEstadoBadge :texto="e.estado_descripcion" :tono="e.estado_tono" />
        </li>
      </ul>
    </section>
  </div>

  <PcDialog v-model="dialogo" titulo="Entregar la parroquia">
    <form id="form-entrega" class="space-y-4" @submit.prevent="iniciar">
      <p class="text-sm text-suave">El nuevo párroco recibirá un correo para revisar el acta y aceptar. Si no tiene cuenta, se le crea una.</p>
      <PcInput v-model="form.correo" etiqueta="Correo del nuevo párroco" tipo="email" requerido />
      <PcInput v-model="form.nombres" etiqueta="Nombres" requerido />
      <PcInput v-model="form.apellidos" etiqueta="Apellidos" requerido />
      <PcTextarea v-model="form.observaciones" etiqueta="Observaciones para el acta" :largo="1000" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-entrega" :cargando="guardando">Iniciar entrega</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoCancelar" titulo="Cancelar la entrega">
    <form id="form-cancelar-entrega" @submit.prevent="cancelar">
      <PcTextarea v-model="motivo" etiqueta="Motivo" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoCancelar = false">Volver</PcBoton>
      <PcBoton variante="peligro" tipo="submit" form="form-cancelar-entrega" :cargando="guardando">Cancelar entrega</PcBoton>
    </template>
  </PcDialog>
  <PcClaveTemporal v-model="claveTemporal" />
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { abrirArchivo, api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const datos = ref(null);
const dialogo = ref(false);
const dialogoCancelar = ref(false);
const motivo = ref('');
const claveTemporal = ref(null);
const form = reactive({ correo: '', nombres: '', apellidos: '', observaciones: '' });

const dmy = (v) => String(v).slice(0, 10).split('-').reverse().join('/');
const pendiente = computed(() => datos.value?.entregas.find((e) => e.estado === 'PENDIENTE') ?? null);
const anteriores = computed(() => (datos.value?.entregas ?? []).filter((e) => e.estado !== 'PENDIENTE'));

const cargar = () => ejecutar(async () => { datos.value = await api.get('/parroquia/entrega'); });
const ver = (e) => ejecutar(() => abrirArchivo(`/parroquia/entrega/${e.id}/acta`));
const limpiar = () => Object.assign(form, { correo: '', nombres: '', apellidos: '', observaciones: '' });
const abrir = () => { limpiar(); dialogo.value = true; };

const iniciar = () => ejecutarGuardado(async () => {
  const { mensaje, clave_temporal: clave } = await api.post('/parroquia/entrega', { ...form });
  toasts.exito(mensaje);
  claveTemporal.value = clave ?? null;
  dialogo.value = false;
  await cargar();
});

const cancelar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/parroquia/entrega/cancelar', { id_entrega: pendiente.value.id, motivo: motivo.value });
  toasts.exito(mensaje);
  dialogoCancelar.value = false;
  motivo.value = '';
  await cargar();
});

onMounted(cargar);
</script>
