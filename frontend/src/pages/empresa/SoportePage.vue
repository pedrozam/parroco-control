<template>
  <PcPageHeader titulo="Soporte" descripcion="Quién atiende el botón de soporte del portal, en qué horarios y temas, y las consultas que dejaron por escrito">
    <PcBoton v-if="ver === 'lineas' && d?.acciones?.length" icono="add" @click="abrir(null)">Nueva línea</PcBoton>
  </PcPageHeader>

  <div class="mb-5 flex overflow-x-auto rounded-xl border border-borde p-1 sm:w-fit" role="tablist" aria-label="Secciones">
    <button v-for="t in PESTANAS" :key="t.id" type="button" role="tab" :aria-selected="ver === t.id" class="min-h-9 shrink-0 flex-1 rounded-lg px-4 text-sm font-medium whitespace-nowrap"
            :class="ver === t.id ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" @click="ver = t.id">
      {{ t.nombre }}<span v-if="t.id === 'consultas' && d?.pendientes" class="ml-1 rounded-full bg-acento px-1.5 text-xs text-sobre-acento">{{ d.pendientes }}</span>
    </button>
  </div>
  <PcSkeleton v-if="!d" class="h-48" />

  <template v-else-if="ver === 'lineas'">
    <p class="mb-3 max-w-2xl text-sm text-suave">Cada línea es un colaborador aceptado que atiende por WhatsApp. El botón del portal muestra a quien esté en su horario para el tema elegido.</p>
    <PcEmptyState v-if="!d.lineas.length" icono="support_agent" titulo="Todavía no hay líneas de soporte">
      <p v-if="!d.colaboradores.length" class="text-sm text-suave">Primero acepte a un colaborador en Colaboradores.</p>
    </PcEmptyState>
    <ul v-else class="grid gap-4 md:grid-cols-2">
      <li v-for="l in d.lineas" :key="l.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
        <div class="flex flex-wrap items-start gap-2">
          <h2 class="min-w-0 flex-1 font-semibold">{{ l.nombre_visible }}<span class="block font-normal text-suave">{{ l.colaborador }} · {{ l.celular }}</span></h2>
          <PcEstadoBadge :texto="l.estado_descripcion" :tono="l.estado_tono" />
        </div>
        <p class="mt-2">{{ l.temas_nombres }}</p>
        <ul class="mt-1 text-suave">
          <li v-for="(h, i) in l.horarios" :key="i">{{ DIAS[h.dia] }} de {{ h.desde }} a {{ h.hasta }}</li>
        </ul>
        <div class="mt-3 flex justify-end"><PcAccionesWorkflow :acciones="l.acciones" @accion="(a) => accion(l, a)" /></div>
      </li>
    </ul>
  </template>

  <template v-else>
    <PcEmptyState v-if="!d.consultas.length" icono="mail" titulo="No hay consultas" />
    <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
      <li v-for="k in d.consultas" :key="k.id" class="flex flex-wrap items-start gap-3 p-3">
        <span class="min-w-0 flex-1">
          <b>{{ k.nombre }}</b> · {{ k.tema }} · {{ new Date(k.fecha).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' }) }}
          <span class="block break-all text-suave"><a :href="`mailto:${k.correo}`" class="text-acento">{{ k.correo }}</a>{{ k.telefono ? ` · ${k.telefono}` : '' }}</span>
          <span class="mt-1 block whitespace-pre-line">{{ k.mensaje }}</span>
        </span>
        <PcEstadoBadge :texto="k.estado_descripcion" :tono="k.estado_tono" />
        <RouterLink v-if="k.id_ticket" :to="`/empresa/tickets/${k.id_ticket}`" class="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-acento">
          <PcIcono nombre="confirmation_number" :tamano="18" />Ver el ticket</RouterLink>
        <PcBoton v-else variante="secundario" icono="confirmation_number" :cargando="convirtiendo === k.id" @click="convertir(k)">Responder como ticket</PcBoton>
        <PcAccionesWorkflow :acciones="k.acciones" @accion="(a) => enviar('/empresa/soporte/consultas', { id: k.id, transaccion: a.transaccion })" />
      </li>
    </ul>
  </template>

  <PcDialog v-model="dialogo" :titulo="form.id ? 'Editar línea de soporte' : 'Nueva línea de soporte'" ancho="amplio" formulario>
    <form id="form-linea" class="space-y-4" @submit.prevent="guardar">
      <PcSelect v-model="form.id_colaborador" etiqueta="Colaborador" :opciones="d?.colaboradores ?? []" requerido ayuda="Sólo colaboradores aceptados" @elegir="alElegir" />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="form.nombre_visible" etiqueta="Nombre que verán las personas" ayuda="Por ejemplo, su nombre de pila" requerido />
        <PcInput v-model="form.celular" etiqueta="Celular de WhatsApp" tipo="tel" requerido />
      </div>
      <PcSelect v-model="form.temas" etiqueta="Temas que atiende" :opciones="d?.temas ?? []" multiple :buscable="false" requerido />
      <fieldset class="space-y-3 rounded-2xl border border-borde p-4">
        <legend class="px-1 text-sm font-semibold">Horarios de atención</legend>
        <div v-for="(h, i) in form.horarios" :key="i" class="grid grid-cols-[1fr_auto] gap-3 sm:grid-cols-[1fr_8rem_8rem_auto]">
          <PcSelect v-model="h.dia" class="col-span-2 sm:col-span-1" etiqueta="Día" :opciones="OPCIONES_DIAS" :buscable="false" :limpiable="false" requerido />
          <PcInput v-model="h.desde" etiqueta="Desde" tipo="time" :limpiable="false" requerido />
          <PcInput v-model="h.hasta" etiqueta="Hasta" tipo="time" :limpiable="false" requerido />
          <button type="button" class="col-start-2 row-start-2 flex size-11 items-center justify-center self-end rounded-lg text-peligro hover:bg-hover sm:col-start-auto sm:row-start-auto"
            :aria-label="`Quitar el horario ${i + 1}`" @click="form.horarios.splice(i, 1)"><PcIcono nombre="delete" /></button>
        </div>
        <div class="flex flex-wrap gap-2">
          <PcBoton variante="secundario" icono="add" @click="agregar">Agregar horario</PcBoton>
          <PcBoton v-if="form.horarios.length" variante="secundario" icono="content_copy" @click="copiarSemana">Copiar el primero de lunes a viernes</PcBoton>
        </div>
      </fieldset>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, vacio(), { id: form.id })" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-linea" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const PESTANAS = [{ id: 'lineas', nombre: 'Líneas' }, { id: 'consultas', nombre: 'Consultas' }];
const DIAS = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const OPCIONES_DIAS = DIAS.slice(1).map((nombre, i) => ({ id: i + 1, nombre }));

const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const d = ref(null);
const ver = ref('lineas');
const dialogo = ref(false);
const vacio = () => ({ id: null, id_colaborador: null, nombre_visible: '', celular: '', temas: [], horarios: [{ dia: 1, desde: '08:00', hasta: '12:00' }] });
const form = reactive(vacio());

const cargar = async () => { d.value = await api.get('/empresa/soporte'); };

// La consulta pasa a ser un ticket: se responde desde ahí y la persona sigue la conversación con el enlace del correo.
const router = useRouter();
const convirtiendo = ref(null);
const convertir = async (k) => {
  convirtiendo.value = k.id;
  try {
    const r = await api.post('/soporte/admin/tickets', { transaccion: 'CONVERTIR_CONSULTA', id_consulta: k.id });
    toasts.exito(r.mensaje);
    router.push('/empresa/tickets/' + r.id);
  } catch (e) {
    toasts.error(e.message);
  } finally {
    convirtiendo.value = null;
  }
};
const enviar = (ruta, datos, cerrar) => ejecutarGuardado(async () => {
  const r = await api.post(ruta, datos);
  await cargar();
  toasts.exito(r.mensaje);
  cerrar?.();
});

const abrir = (l) => {
  Object.assign(form, vacio(), l ? { id: l.id, id_colaborador: l.id_colaborador, nombre_visible: l.nombre_visible, celular: l.celular, temas: [...l.temas],
    horarios: l.horarios.map((h) => ({ ...h })) } : {});
  dialogo.value = true;
};
// El colaborador elegido trae su nombre y su celular, que se pueden cambiar.
const alElegir = (c) => {
  const x = (d.value?.colaboradores ?? []).find((y) => y.id === (c?.id ?? c));
  if (!x) return;
  if (!form.nombre_visible) form.nombre_visible = x.nombres;
  if (!form.celular) form.celular = x.celular ?? '';
};
const agregar = () => form.horarios.push({ dia: 1, desde: '08:00', hasta: '12:00' });
const copiarSemana = () => {
  const [h] = form.horarios;
  const resto = form.horarios.filter((x) => x.desde !== h.desde || x.hasta !== h.hasta);
  form.horarios = [...[1, 2, 3, 4, 5].map((dia) => ({ dia, desde: h.desde, hasta: h.hasta })), ...resto];
};
const guardar = () => enviar('/empresa/soporte/lineas', { ...form, transaccion: form.id ? 'EDITAR_LINEA_SOPORTE' : 'CREAR_LINEA_SOPORTE' }, () => (dialogo.value = false));
const accion = (l, a) => {
  if (a.transaccion === 'EDITAR_LINEA_SOPORTE') abrir(l);
  else enviar('/empresa/soporte/lineas', { id: l.id, transaccion: a.transaccion });
};

onMounted(() => ejecutar(cargar));
</script>
