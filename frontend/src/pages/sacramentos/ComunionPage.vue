<template>
  <PcPageHeader titulo="Comunión a domicilio" descripcion="Visitas a enfermos y listado semanal para los ministros">
    <PcBoton v-if="puedeRegistrar" icono="add" @click="abrir(null)">Nueva solicitud</PcBoton>
  </PcPageHeader>

  <div class="mb-4 flex flex-wrap items-center gap-2">
    <div class="inline-flex rounded-xl border border-borde bg-superficie p-1">
      <button v-for="v in VISTAS" :key="v.id" type="button" class="min-h-10 rounded-lg px-4 text-sm font-semibold"
        :class="vista === v.id ? 'bg-acento text-sobre-acento' : 'text-suave hover:bg-hover'" @click="cambiarVista(v.id)">{{ v.nombre }}</button>
    </div>
    <div v-if="vista === 'semana'" class="flex items-center gap-1">
      <button type="button" class="grid size-10 place-items-center rounded-lg hover:bg-hover" aria-label="Semana anterior" @click="moverSemana(-7)"><PcIcono nombre="chevron_left" /></button>
      <span class="text-sm font-medium">{{ dmy(lunes) }} al {{ dmy(sumar(lunes, 6)) }}</span>
      <button type="button" class="grid size-10 place-items-center rounded-lg hover:bg-hover" aria-label="Semana siguiente" @click="moverSemana(7)"><PcIcono nombre="chevron_right" /></button>
    </div>
  </div>

  <template v-if="vista === 'semana'">
    <PcSkeleton v-if="cargando" class="h-48" />
    <PcEmptyState v-else-if="!filas.length" icono="home_health" titulo="No hay visitas para esta semana" />
    <section v-for="m in porMinistro" v-else :key="m.clave" class="mb-6 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-lg font-semibold">{{ m.nombre }} <span class="text-sm font-normal text-suave">· {{ m.visitas.length }} {{ m.visitas.length === 1 ? 'visita' : 'visitas' }}</span></h2>
        <a :href="enlaceWhatsapp(m)" target="_blank" rel="noopener" class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-borde bg-elevada px-4 text-sm font-semibold hover:bg-hover">
          <PcIcono nombre="share" :tamano="18" />Enviar por WhatsApp
        </a>
      </div>
      <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
        <li v-for="v in m.visitas" :key="v.id_comunion" class="space-y-1 px-4 py-3 text-sm">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-semibold">{{ v.nombre }}</span>
            <span class="text-suave">{{ cuando(v) }}</span>
          </div>
          <p>{{ v.direccion }} <a v-if="v.mapa_url" :href="v.mapa_url" target="_blank" rel="noopener" class="text-acento hover:underline">Ver mapa</a></p>
          <p v-if="v.celular" class="text-suave">Celular: <a :href="`tel:${v.celular}`" class="hover:underline">{{ v.celular }}</a></p>
          <p v-if="v.observaciones" class="text-suave">{{ v.observaciones }}</p>
        </li>
      </ul>
    </section>
  </template>

  <PcTable v-else :columnas="columnas" :filas="filas" clave="id_comunion" :cargando="cargando" icono-vacio="home_health" texto-vacio="Todavía no hay solicitudes">
    <template #frecuencia="{ fila }">{{ cuando(fila) }}</template>
    <template #vigencia="{ fila }">{{ dmy(fila.fecha_inicio) }}{{ fila.fecha_fin ? ` – ${dmy(fila.fecha_fin)}` : fila.semanal ? ' en adelante' : '' }}</template>
    <template #ministro="{ fila }">{{ fila.ministro ?? 'Sin asignar' }}</template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" :eliminar="{ clave: 'COMUNION_DOMICILIO', id: fila.id_comunion, nombre: fila.nombre }" @eliminado="cargar" /></template>
  </PcTable>

  <PcDialog v-model="dialogo" :titulo="form.id_comunion ? 'Editar solicitud' : 'Nueva solicitud'">
    <form id="form-comunion" class="space-y-4" @submit.prevent="guardar">
      <PcPersonaPicker v-model="form.id_persona" etiqueta="Vincular a un feligrés (opcional)" :nombre-inicial="form.nombre || null" @elegir="(o) => (form.nombre = o.nombre)" />
      <PcInput v-model="form.nombre" etiqueta="Nombre de la persona" requerido />
      <PcInput v-model="form.celular" etiqueta="Celular" tipo="tel" />
      <PcInput v-model="form.direccion" etiqueta="Dirección" requerido />
      <PcInput v-model="form.mapa_url" etiqueta="Enlace de Maps" />
      <PcTextarea v-model="form.observaciones" etiqueta="Observaciones" :filas="2" />
      <label class="flex min-h-11 items-center gap-3 font-medium"><input v-model="form.semanal" type="checkbox" class="size-5 accent-acento" />Cada semana</label>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelectClasificador v-if="form.semanal" v-model="form.dia_semana" grupo="DIA_SEMANA" etiqueta="Día" requerido />
        <PcInput v-model="form.hora" etiqueta="Hora" tipo="time" />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="form.fecha_inicio" :etiqueta="form.semanal ? 'Desde' : 'Fecha'" :minimo="minimoInicio" :maximo="fecha(parametros.inicio_maximo)" requerido />
        <PcFecha v-if="form.semanal" v-model="form.fecha_fin" etiqueta="Hasta (opcional)" :minimo="form.fecha_inicio || hoy" :maximo="fecha(parametros.fin_maximo)" />
      </div>
      <PcSelect v-model="form.id_clero" etiqueta="Sacerdote o ministro" :opciones="parametros.ministros ?? []" mostrar-descripcion :buscable="(parametros.ministros ?? []).length > 6" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-comunion" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const VISTAS = [{ id: 'semana', nombre: 'Semana' }, { id: 'todas', nombre: 'Todas' }];
const columnas = [
  { campo: 'nombre', titulo: 'Persona' },
  { campo: 'direccion', titulo: 'Dirección' },
  { campo: 'frecuencia', titulo: 'Cuándo' },
  { campo: 'vigencia', titulo: 'Vigencia' },
  { campo: 'ministro', titulo: 'Ministro' },
  { campo: 'estado', titulo: 'Estado' },
];
const VACIO = {
  id_comunion: null, id_persona: null, nombre: '', celular: '', direccion: '', mapa_url: '', observaciones: '',
  semanal: false, dia_semana: null, hora: '', fecha_inicio: '', fecha_fin: '', id_clero: null,
};

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const parametros = ref({});
const filas = ref([]);
const vista = ref('semana');
const lunes = ref('');
const dialogo = ref(false);
const form = reactive({ ...VACIO });
const inicioOriginal = ref('');

const fecha = (v) => (v ? String(v).slice(0, 10) : '');
const dmy = (v) => fecha(v).split('-').reverse().join('/');
const sumar = (v, dias) => {
  const d = new Date(`${v}T12:00:00`);
  d.setDate(d.getDate() + dias);
  return d.toLocaleDateString('en-CA');
};
const hoy = computed(() => fecha(parametros.value.hoy));
// Al editar se respeta un inicio que ya pasó.
const minimoInicio = computed(() => (inicioOriginal.value && inicioOriginal.value < hoy.value ? inicioOriginal.value : hoy.value));
const puedeRegistrar = computed(() => (parametros.value.acciones ?? []).some((a) => a.transaccion === 'REGISTRAR_COMUNION'));
const cuando = (v) => {
  const hora = v.hora ? ` ${v.hora.slice(0, 5)}` : '';
  return v.semanal ? `${v.dia}${hora}` : `${dmy(v.fecha_inicio)}${hora}`;
};

const porMinistro = computed(() => {
  const grupos = new Map();
  for (const v of filas.value) {
    const clave = v.id_clero ?? 0;
    if (!grupos.has(clave)) grupos.set(clave, { clave, nombre: v.ministro ?? 'Sin ministro asignado', celular: v.celular_ministro, visitas: [] });
    grupos.get(clave).visitas.push(v);
  }
  return [...grupos.values()];
});

const enlaceWhatsapp = (m) => {
  const lineas = [`*Comunión a domicilio*`, `Semana del ${dmy(lunes.value)} al ${dmy(sumar(lunes.value, 6))}`, ''];
  m.visitas.forEach((v, i) => {
    lineas.push(`${i + 1}. *${v.nombre}* — ${cuando(v)}`, `   Dirección: ${v.direccion}`);
    if (v.celular) lineas.push(`   Celular: ${v.celular}`);
    if (v.mapa_url) lineas.push(`   Mapa: ${v.mapa_url}`);
    if (v.observaciones) lineas.push(`   Obs.: ${v.observaciones}`);
    lineas.push('');
  });
  const destino = m.celular ? `591${m.celular}` : '';
  return `https://wa.me/${destino}?text=${encodeURIComponent(lineas.join('\n').trim())}`;
};

const cargar = () => ejecutar(async () => {
  filas.value = (await api.get(vista.value === 'semana' ? `/comunion-domicilio?semana=${lunes.value}` : '/comunion-domicilio')).datos;
});

const cambiarVista = (v) => { vista.value = v; cargar(); };
const moverSemana = (dias) => { lunes.value = sumar(lunes.value, dias); cargar(); };

const limpiar = () => Object.assign(form, VACIO, { id_comunion: form.id_comunion });

const abrir = (fila) => {
  inicioOriginal.value = fila ? fecha(fila.fecha_inicio) : '';
  Object.assign(form, VACIO, fila ? {
    id_comunion: fila.id_comunion, nombre: fila.nombre ?? '', celular: fila.celular ?? '', direccion: fila.direccion, mapa_url: fila.mapa_url ?? '',
    observaciones: fila.observaciones ?? '', semanal: fila.semanal, dia_semana: fila.dia_semana, hora: fila.hora?.slice(0, 5) ?? '',
    fecha_inicio: fecha(fila.fecha_inicio), fecha_fin: fecha(fila.fecha_fin), id_clero: fila.id_clero,
  } : { fecha_inicio: hoy.value });
  dialogo.value = true;
};

const enviar = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/comunion-domicilio', datos);
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

const guardar = () => enviar({ ...form, fecha_fin: form.semanal ? form.fecha_fin : '', transaccion: form.id_comunion ? 'EDITAR_COMUNION' : 'REGISTRAR_COMUNION' });

const accion = (fila, a) => {
  if (a.transaccion === 'EDITAR_COMUNION') abrir(fila);
  else enviar({ id_comunion: fila.id_comunion, transaccion: a.transaccion });
};

onMounted(() => ejecutar(async () => {
  parametros.value = await api.get('/comunion-domicilio/parametros');
  lunes.value = fecha(parametros.value.lunes);
  await cargar();
}));
</script>
