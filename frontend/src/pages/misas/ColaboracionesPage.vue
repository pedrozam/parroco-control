<template>
  <PcPageHeader titulo="Colaboraciones" descripcion="Su ficha en el directorio y las invitaciones de otras parroquias" />

  <PcSkeleton v-if="!listo" class="h-64" />
  <div v-else class="max-w-3xl space-y-8">
    <section class="space-y-3">
      <h2 class="text-lg font-semibold">Invitaciones</h2>
      <p v-if="!invitaciones.length" class="text-sm text-suave">No tiene invitaciones.</p>
      <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
        <li v-for="i in invitaciones" :key="i.id_solicitud" class="space-y-2 px-4 py-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-semibold">{{ i.parroquia }}</span>
            <PcEstadoBadge :texto="i.estado_descripcion" :tono="i.estado_tono" />
          </div>
          <p v-if="i.fecha" class="text-sm">Misa del {{ dmy(i.fecha) }} a las {{ i.hora.slice(0, 5) }}, {{ i.lugar }}</p>
          <p v-else class="text-sm">Invitación a colaborar con la parroquia</p>
          <p v-if="i.mensaje" class="text-sm text-suave">{{ i.mensaje }}</p>
          <div v-if="i.estado === 'PENDIENTE'" class="flex gap-2">
            <PcBoton icono="task_alt" :cargando="guardando" @click="responder(i, true)">Aceptar</PcBoton>
            <PcBoton variante="secundario" icono="cancel" :cargando="guardando" @click="responder(i, false)">No puedo</PcBoton>
          </div>
        </li>
      </ul>
    </section>

    <section v-if="ficha" class="space-y-4 rounded-2xl border border-borde bg-superficie p-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-lg font-semibold">Mi ficha en el directorio</h2>
        <PcEstadoBadge :texto="fichaGuardada?.visible ? 'Visible' : 'Oculta'" :tono="fichaGuardada?.visible ? 'exito' : 'neutro'" />
      </div>
      <p class="text-sm text-suave">Si la hace visible, otras parroquias que usan el sistema podrán invitarlo a colaborar. Usted decide cada invitación; colaborar no da acceso a los datos de su parroquia.</p>
      <PcBoton variante="secundario" icono="edit" @click="abrirFicha">Editar mi ficha</PcBoton>
    </section>
    <p v-else class="text-sm text-suave">Para tener ficha en el directorio, el párroco debe vincular su usuario con su registro en Clero.</p>

    <section class="space-y-3">
      <h2 class="text-lg font-semibold">Parroquias donde celebra</h2>
      <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
        <li v-for="p in parroquias" :key="p.id_parroquia" class="flex items-center justify-between gap-2 px-4 py-2 text-sm">
          <span>{{ p.parroquia }}</span>
          <span class="text-suave">{{ p.origen === 'EXTERNO' ? 'Colaborador' : p.tipo_nombre }}</span>
        </li>
        <li v-if="!parroquias.length" class="px-4 py-2 text-sm text-suave">Ninguna todavía.</li>
      </ul>
      <RouterLink to="/agenda" class="inline-block text-sm text-acento hover:underline">Ver mi agenda en todas las parroquias</RouterLink>
    </section>
  </div>

  <PcDialog v-if="ficha" v-model="dialogoFicha" titulo="Mi ficha en el directorio" ancho="amplio" formulario>
    <form id="form-ficha" class="space-y-4" @submit.prevent="guardarFicha">
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="ficha.nombres" etiqueta="Nombres" requerido />
        <PcInput v-model="ficha.apellidos" etiqueta="Apellidos" requerido />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelectClasificador v-model="ficha.tipo" grupo="TIPO_CLERO" etiqueta="Es" requerido />
        <PcInput v-model="ficha.celular" etiqueta="Celular" tipo="tel" />
      </div>
      <PcSelectCircunscripcion v-model="ficha.id_circunscripcion" etiqueta="Jurisdicción" />
      <PcSelectSede v-model="ficha.parroquia_texto" etiqueta="Parroquia donde trabaja" />
      <label class="flex min-h-11 items-center gap-3 font-medium"><input v-model="ficha.visible" type="checkbox" class="size-5 accent-acento" />Aparecer en el directorio</label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="ficha = { ...fichaGuardada }" />
      <PcBoton variante="secundario" @click="dialogoFicha = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-ficha" icono="save" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const listo = ref(false);
const ficha = ref(null);
const fichaGuardada = ref(null);
const dialogoFicha = ref(false);
const abrirFicha = () => { ficha.value = { ...fichaGuardada.value }; dialogoFicha.value = true; };
const invitaciones = ref([]);
const parroquias = ref([]);

const dmy = (v) => String(v).slice(0, 10).split('-').reverse().join('/');

const cargar = async () => {
  const d = await api.get('/colaboraciones');
  fichaGuardada.value = d.ficha;
  ficha.value = d.ficha ? { ...d.ficha, celular: d.ficha.celular ?? '', parroquia_texto: d.ficha.parroquia_texto ?? '' } : null;
  invitaciones.value = d.invitaciones;
  parroquias.value = d.parroquias;
  listo.value = true;
};

const guardarFicha = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/colaboraciones/ficha', ficha.value);
  toasts.exito(mensaje);
  dialogoFicha.value = false;
  await cargar();
});

const responder = (i, aceptar) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/colaboraciones/invitaciones', { id_solicitud: i.id_solicitud, aceptar });
  toasts.exito(mensaje);
  await cargar();
});

onMounted(() => ejecutar(cargar));
</script>
