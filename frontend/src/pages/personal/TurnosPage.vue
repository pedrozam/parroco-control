<template>
  <PcPageHeader titulo="Turnos de limpieza y mantenimiento" descripcion="Quién se ocupa de cada ambiente, qué días y qué cumplió en la semana">
    <PcBoton v-if="parametros.ambientes?.length && puede(parametros.nuevo_turno, 'CREAR_TURNO')" icono="add" @click="abrirForm(null)">Nuevo turno</PcBoton>
  </PcPageHeader>

  <p v-if="parametros.hoy && !parametros.ambientes?.length" class="mb-4 rounded-xl bg-hover p-3 text-sm">
    Los turnos se asignan a los ambientes de los inmuebles. Registre primero los ambientes en Gestión &gt; Inmuebles (módulo Inmuebles y activos).
  </p>

  <div class="mb-4 flex flex-wrap items-center gap-2">
    <PcBoton variante="secundario" icono="chevron_left" aria-label="Semana anterior" @click="mover(-7)" />
    <p class="min-w-48 text-center text-sm font-medium">Semana del {{ dmy(lunes) }} al {{ dmy(sumar(lunes, 6)) }}</p>
    <PcBoton variante="secundario" icono="chevron_right" aria-label="Semana siguiente" @click="mover(7)" />
  </div>

  <PcTable :columnas="columnas" :filas="turnos" clave="id" :cargando="cargando" icono-vacio="cleaning_services" texto-vacio="Todavía no hay turnos">
    <template #ambiente="{ fila }"><span class="font-medium">{{ fila.ambiente }}</span><span class="block text-suave">{{ fila.inmueble }}</span></template>
    <template #tarea="{ fila }">{{ fila.tarea }}<span class="block text-suave">{{ fila.persona }}</span></template>
    <template #semana="{ fila }">
      <span class="flex flex-wrap gap-1">
        <span v-for="d in 7" :key="d" class="flex size-8 items-center justify-center rounded-lg text-xs font-semibold"
              :class="!fila.dias.includes(d) ? 'text-suave/40' : cumplido(fila, d) ? 'bg-exito/15 text-exito' : sumar(lunes, d - 1) < hoy ? 'bg-peligro/10 text-peligro' : 'bg-hover'"
              :title="`${NOMBRES[d - 1]}${fila.dias.includes(d) ? (cumplido(fila, d) ? ': cumplido' : ': pendiente') : ''}`">{{ NOMBRES[d - 1].slice(0, 2) }}</span>
      </span>
    </template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }">
      <div class="flex justify-end gap-2">
        <PcBoton v-if="puede(fila.acciones, 'EDITAR_TURNO')" variante="secundario" icono="edit" @click="abrirForm(fila)">Editar</PcBoton>
        <PcAccionesWorkflow :acciones="fila.acciones.filter((a) => a.transaccion !== 'EDITAR_TURNO')" @accion="(a) => estado(fila, a)" :eliminar="{ clave: 'TURNOS_LIMPIEZA', id: fila.id, nombre: fila.tarea }" @eliminado="cargarTurnos" />
      </div>
    </template>
  </PcTable>
  <p class="mt-2 text-xs text-suave">Verde: cumplido. Rojo: no se marcó. Quien tiene usuario marca sus tareas en su Inicio.</p>

  <PcDialog v-model="dialogo" :titulo="form.id ? 'Editar turno' : 'Nuevo turno'">
    <form id="form-turno" class="space-y-4" @submit.prevent="guardar">
      <PcSelect v-model="form.id_ambiente" etiqueta="Ambiente" :opciones="parametros.ambientes ?? []" requerido />
      <PcSelect v-model="form.id_personal" etiqueta="Quién lo hace" :opciones="parametros.personal ?? []" requerido />
      <PcInput v-model="form.tarea" etiqueta="Tarea" ayuda="Por ejemplo: barrer y trapear" requerido />
      <fieldset>
        <legend class="mb-1.5 text-sm font-medium text-suave">Días <span class="text-peligro">*</span></legend>
        <div class="flex flex-wrap gap-2">
          <label v-for="(d, i) in NOMBRES" :key="d" class="flex min-h-11 items-center gap-2 rounded-xl border border-borde px-3 text-sm">
            <input v-model="form.dias" type="checkbox" :value="i + 1" class="size-5 accent-acento" />{{ d }}
          </label>
        </div>
      </fieldset>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { id_ambiente: null, id_personal: null, tarea: '', dias: [] })" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-turno" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const NOMBRES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const columnas = [
  { campo: 'ambiente', titulo: 'Ambiente' },
  { campo: 'tarea', titulo: 'Tarea' },
  { campo: 'semana', titulo: 'Semana' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const parametros = ref({});
const turnos = ref([]);
const dialogo = ref(false);
const form = reactive({ id: null, id_ambiente: null, id_personal: null, tarea: '', dias: [] });

const sumar = (iso, n) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const dmy = (v) => String(v).slice(0, 10).split('-').reverse().join('/');
const hoy = new Date().toLocaleDateString('en-CA');
const lunesDe = (iso) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toLocaleDateString('en-CA'); };
const lunes = ref(lunesDe(hoy));
const puede = (acciones, t) => (acciones ?? []).some((a) => a.transaccion === t);
const cumplido = (fila, d) => fila.cumplidos.some((f) => String(f).slice(0, 10) === sumar(lunes.value, d - 1));

const cargarTurnos = async () => { turnos.value = (await api.get(`/personal/turnos?desde=${lunes.value}`)).datos; };
const cargar = () => ejecutar(async () => { parametros.value = await api.get('/personal/parametros'); await cargarTurnos(); });
const mover = (n) => ejecutar(async () => { lunes.value = sumar(lunes.value, n); await cargarTurnos(); });

const abrirForm = (t) => {
  Object.assign(form, t ? { id: t.id, id_ambiente: t.id_ambiente, id_personal: t.id_personal, tarea: t.tarea, dias: [...t.dias] } : { id: null, id_ambiente: null, id_personal: null, tarea: '', dias: [] });
  dialogo.value = true;
};
const guardar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/personal/turnos', { ...form, transaccion: form.id ? 'EDITAR_TURNO' : 'CREAR_TURNO' });
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargarTurnos();
});
const estado = (t, a) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/personal/turnos', { id: t.id, transaccion: a.transaccion });
  toasts.exito(mensaje);
  await cargarTurnos();
});

onMounted(cargar);
</script>
