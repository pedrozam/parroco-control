<template>
  <PcBoton v-if="sesion.puedeEliminar" variante="secundario" icono="delete" :aria-label="`Eliminar ${nombre ?? 'la misa'}`" :cargando="consultando" @click="abrir">
    <span :class="compacto && 'sr-only'">Eliminar</span>
  </PcBoton>

  <PcDialog v-model="dialogo" titulo="Eliminar misas del horario" :descripcion="nombre" formulario>
    <form v-if="serie" id="form-eliminar-serie" class="space-y-4" @submit.prevent="eliminar">
      <div class="grid gap-2" role="radiogroup" aria-label="Qué se elimina">
        <label v-for="x in OPCIONES" :key="x.id" class="flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm" :class="alcance === x.id ? 'border-acento bg-acento/10' : 'border-borde'">
          <input v-model="alcance" type="radio" :value="x.id" class="mt-0.5 size-5 accent-acento" />
          <span><b>{{ x.nombre }}</b><span class="block text-suave">{{ x.texto }}</span></span>
        </label>
      </div>

      <template v-if="alcance === 'UNA'">
        <PcSelect v-model="idMisaElegida" etiqueta="Misa" :opciones="fechas" :buscable="false" :limpiable="false" requerido />
        <p v-if="consultandoMisa" class="text-sm text-suave">Revisando la misa…</p>
        <template v-else-if="misa && !misa.puede">
          <p class="flex items-start gap-2 rounded-xl bg-alerta/10 p-3 text-sm text-alerta" role="alert"><PcIcono nombre="block" :tamano="20" class="shrink-0" />{{ misa.motivo }}</p>
        </template>
        <p v-else-if="misa" class="text-sm">Se borra sólo esa misa y el horario no la vuelve a programar. Las demás fechas siguen igual.</p>
      </template>

      <template v-else>
        <p class="text-sm">
          Se eliminan el horario y <b>{{ serie.futuras - serie.usadas.length }}</b> misa(s) programada(s) desde hoy{{ serie.sin_fin ? ' (el horario no tenía fecha de fin)' : '' }}.
          <template v-if="serie.pasadas"> Las {{ serie.pasadas }} misa(s) anteriores a hoy se conservan como historia.</template>
        </p>
        <div v-if="serie.usadas.length" class="rounded-xl bg-alerta/10 p-3 text-sm text-alerta" role="status">
          <p>Estas misas tienen intenciones u otros registros: no se borran y quedan como misas sueltas.</p>
          <ul class="mt-2 list-disc pl-5">
            <li v-for="u in serie.usadas" :key="u.id_misa">{{ fechaLarga(u.fecha) }} — {{ (u.motivo ?? '').replace('Otros registros lo usan: elimínelos o cámbielos antes. ', '') }}</li>
          </ul>
        </div>
      </template>

      <template v-if="puedeEnviar">
        <p class="text-sm">Queda una copia en <b>Configuración › Registros eliminados</b> con usted como responsable y el motivo.</p>
        <PcTextarea v-model="motivo" etiqueta="Motivo" :largo="500" :filas="2" requerido />
        <p class="text-xs text-suave">Por ejemplo: la misa ya no se celebra, se cargó por error.</p>
      </template>
    </form>
    <template #pie>
      <PcBotonLimpiar v-if="puedeEnviar" class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton v-if="puedeEnviar" variante="peligro" tipo="submit" form="form-eliminar-serie" icono="delete" :cargando="eliminando">
        {{ alcance === 'UNA' ? 'Eliminar la misa' : 'Eliminar la serie' }}
      </PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Eliminar misas de un horario (sólo el párroco): una sola misa, que el horario ya no vuelve a programar, o toda la
// serie desde hoy. En la serie, las misas con intenciones u otros registros se conservan como misas sueltas.
import { computed, ref, watch } from 'vue';
import { api } from '@/services/api';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const props = defineProps({
  idHorario: { type: Number, required: true },
  idMisa: { type: Number, default: null }, // si se abre desde una misa, es la que se propone
  fechaMisa: { type: String, default: null },
  nombre: { type: String, default: null },
  compacto: { type: Boolean, default: false },
});
const emit = defineEmits(['eliminado']);

const OPCIONES = [
  { id: 'UNA', nombre: 'Sólo una misa', texto: 'Se quita una fecha; el horario sigue programando las demás' },
  { id: 'SERIE', nombre: 'Toda la serie', texto: 'Se quita el horario y todas sus misas desde hoy' },
];

const sesion = useSesion();
const toasts = useToasts();
const dialogo = ref(false);
const serie = ref(null);
const alcance = ref('UNA');
const idMisaElegida = ref(null);
const misa = ref(null);
const motivo = ref('');
const consultando = ref(false);
const consultandoMisa = ref(false);
const eliminando = ref(false);

const fechaLarga = (f) => new Date(`${String(f).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fechas = computed(() => {
  const lista = (serie.value?.proximas ?? []).map((p) => ({ id: p.id_misa, nombre: fechaLarga(p.fecha) }));
  if (props.idMisa && !lista.some((x) => x.id === props.idMisa)) lista.unshift({ id: props.idMisa, nombre: props.fechaMisa ? fechaLarga(props.fechaMisa) : 'Esta misa' });
  return lista;
});
const puedeEnviar = computed(() => (alcance.value === 'SERIE' ? serie.value?.puede : misa.value?.puede && !consultandoMisa.value));

// Al elegir una misa se pregunta si se puede borrar (intenciones, pedidos, colecta en un mes cerrado).
const revisar = async (id) => {
  misa.value = null;
  if (!id) return;
  consultandoMisa.value = true;
  try {
    misa.value = await api.get(`/parroquia/eliminar/MISAS/${id}`);
  } catch (e) {
    toasts.error(e.message);
  } finally {
    consultandoMisa.value = false;
  }
};
watch(idMisaElegida, revisar);

const abrir = async () => {
  consultando.value = true;
  try {
    serie.value = await api.get(`/parroquia/eliminar-serie/${props.idHorario}`);
    if (!serie.value.puede) { toasts.error(serie.value.motivo); return; }
    alcance.value = 'UNA';
    motivo.value = '';
    const id = props.idMisa ?? fechas.value[0]?.id ?? null;
    if (id === idMisaElegida.value) revisar(id); // sin cambio el watch no se dispara
    idMisaElegida.value = id;
    if (!id) alcance.value = 'SERIE';
    dialogo.value = true;
  } catch (e) {
    toasts.error(e.message);
  } finally {
    consultando.value = false;
  }
};
const eliminar = async () => {
  eliminando.value = true;
  try {
    const { mensaje } = alcance.value === 'UNA'
      ? await api.post('/parroquia/eliminar', { clave: 'MISAS', id: idMisaElegida.value, motivo: motivo.value })
      : await api.post('/parroquia/eliminar-serie', { id_horario: props.idHorario, motivo: motivo.value });
    toasts.exito(mensaje);
    dialogo.value = false;
    emit('eliminado', alcance.value === 'UNA' ? 'MISA' : 'SERIE');
  } catch (e) {
    toasts.error(e.message);
  } finally {
    eliminando.value = false;
  }
};
</script>
