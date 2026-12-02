<template>
  <PcSkeleton v-if="!g && cargando" class="h-64" />
  <PcEmptyState v-else-if="!g" icono="diversity_3" titulo="No coordinas este grupo" />
  <template v-else>
    <PcPageHeader :titulo="g.nombre" :descripcion="`${g.viaje} · del ${dmy(g.fecha_salida)} al ${dmy(g.fecha_regreso)}`">
      <PcBoton v-if="g.puede_lista" icono="checklist" @click="abrirLista">Pasar lista</PcBoton>
    </PcPageHeader>
    <p v-if="!g.puede_lista" class="mb-4 rounded-xl bg-hover p-3 text-sm text-suave">Se puede pasar lista durante las fechas del viaje.</p>

    <div class="space-y-6">
      <section>
        <h2 class="mb-2 font-titulo text-xl font-semibold">Encargos</h2>
        <PcEmptyState v-if="!g.encargos.length" icono="inventory_2" titulo="No hay encargos para este grupo" />
        <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
          <li v-for="e in g.encargos" :key="e.id" class="flex flex-wrap items-center gap-3 p-3">
            <span class="min-w-0 flex-1"><b>{{ e.descripcion }}</b>{{ e.cantidad ? ` · ${e.cantidad}` : '' }}
              <span class="block text-xs text-suave">{{ [e.fecha ? dmy(e.fecha) : null, e.lugar, e.observacion].filter(Boolean).join(' · ') }}</span></span>
            <PcEstadoBadge :texto="e.estado_descripcion" :tono="e.estado_tono" />
            <PcAccionesWorkflow :acciones="e.acciones" @accion="(a) => accionEncargo(e, a)" :eliminar="{ clave: 'ENCARGOS_VIAJE', id: e.id, nombre: 'el encargo' }" @eliminado="cargar" />
          </li>
        </ul>
      </section>

      <section>
        <h2 class="mb-2 font-titulo text-xl font-semibold">Participantes ({{ g.miembros.length }})</h2>
        <PcEmptyState v-if="!g.miembros.length" icono="group" titulo="El grupo no tiene participantes" />
        <ul v-else class="space-y-2">
          <li v-for="m in g.miembros" :key="m.id_inscripcion" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
            <p class="font-semibold">{{ m.nombre }}</p>
            <template v-if="m.ficha">
              <p class="text-suave">{{ [m.ficha.grupo_sanguineo_nombre ? `Sangre ${m.ficha.grupo_sanguineo_nombre}` : null, m.ficha.seguro ? `Seguro: ${m.ficha.seguro}` : null].filter(Boolean).join(' · ') }}</p>
              <p v-if="m.ficha.alergias"><b>Alergias:</b> {{ m.ficha.alergias }}</p>
              <p v-if="m.ficha.enfermedades"><b>Enfermedades:</b> {{ m.ficha.enfermedades }}</p>
              <p v-if="m.ficha.medicamentos"><b>Medicamentos:</b> {{ m.ficha.medicamentos }}</p>
              <p v-if="m.ficha.observaciones"><b>Observaciones:</b> {{ m.ficha.observaciones }}</p>
              <p v-for="(c, k) in m.ficha.contactos" :key="k">{{ c.nombre }} ({{ c.parentesco_nombre }}): <a :href="`tel:${c.celular}`" class="text-acento">{{ c.celular }}</a></p>
            </template>
            <p v-else class="text-alerta">Todavía no llenó su ficha médica.</p>
          </li>
        </ul>
      </section>

      <section v-if="g.listas.length">
        <h2 class="mb-2 font-titulo text-xl font-semibold">Listas pasadas</h2>
        <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
          <li v-for="x in g.listas" :key="x.id" class="p-3"><b>{{ x.titulo }}</b> · {{ fechaHora(x.fecha) }} · {{ x.presentes }} de {{ x.total }}
            <span v-if="x.ausentes.length" class="block text-xs text-peligro">Faltaron: {{ x.ausentes.join(', ') }}</span></li>
        </ul>
      </section>

      <section>
        <div class="mb-2 flex flex-wrap items-center gap-2"><h2 class="flex-1 font-titulo text-xl font-semibold">Reuniones del grupo</h2>
          <PcBoton v-if="g.puede_reunir" variante="secundario" icono="groups" @click="abrirReunion">Convocar</PcBoton></div>
        <PcEmptyState v-if="!g.reuniones.length" icono="groups" titulo="Todavía no hay reuniones" />
        <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
          <li v-for="r in g.reuniones" :key="r.id" class="flex flex-wrap items-center gap-3 p-3">
            <span class="min-w-0 flex-1"><b>{{ r.titulo }}</b><span class="block text-xs text-suave">{{ dmy(r.fecha) }}{{ r.hora_inicio ? `, ${r.hora_inicio}` : '' }}{{ r.lugar ? ` · ${r.lugar}` : '' }}</span></span>
            <PcEstadoBadge :texto="r.estado_descripcion" :tono="r.estado_tono" />
          </li>
        </ul>
      </section>
    </div>
  </template>

  <PcDialog v-model="dialogoLista" titulo="Pasar lista" :descripcion="g?.nombre" formulario>
    <form id="form-lista" class="space-y-3" @submit.prevent="guardarLista">
      <PcInput v-model="titulo" etiqueta="Para qué" ayuda="Por ejemplo, Salida a Puno" requerido />
      <p class="text-sm text-suave">{{ marcas.filter((m) => m.presente).length }} de {{ marcas.length }} presentes</p>
      <label v-for="m in marcas" :key="m.id_inscripcion" class="flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm hover:bg-hover">
        <input v-model="m.presente" type="checkbox" class="size-5 accent-acento" /><span class="flex-1">{{ m.nombre }}</span></label>
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoLista = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-lista" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoMotivo" :titulo="motivoTitulo" formulario>
    <form id="form-motivo-grupo" class="space-y-3" @submit.prevent="pendiente(motivo)">
      <PcTextarea v-model="motivo" etiqueta="Motivo" :largo="300" requerido />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoMotivo = false">Volver</PcBoton>
      <PcBoton tipo="submit" form="form-motivo-grupo" :cargando="guardando">{{ motivoTitulo }}</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoReunion" titulo="Convocar al grupo" formulario>
    <form id="form-reunion-grupo" class="space-y-4" @submit.prevent="guardarReunion">
      <PcInput v-model="reunion.titulo" etiqueta="Tema" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="reunion.fecha" etiqueta="Fecha" :minimo="d10(g?.creado)" :maximo="d10(g?.fecha_regreso)" requerido />
        <PcInput v-model="reunion.hora_inicio" etiqueta="Hora" tipo="time" ayuda="Opcional" />
      </div>
      <PcInput v-model="reunion.lugar" etiqueta="Lugar" ayuda="Opcional" />
      <PcInput v-model="reunion.enlace" etiqueta="Enlace en línea" tipo="url" patron="^https?://\S+$" mensaje-patron="Debe empezar con https://" ayuda="Opcional" />
      <p class="text-xs text-suave">Si es de hoy en adelante, se avisa por correo a los participantes del grupo.</p>
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoReunion = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-reunion-grupo" :cargando="guardando">Convocar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Lo que usa el coordinador de un grupo de viaje: encargos, lista con ficha y contactos, pasar lista y reuniones.
import { onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const route = useRoute();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: guardar } = useCarga();
const g = ref(null);
const dialogoLista = ref(false);
const dialogoMotivo = ref(false);
const dialogoReunion = ref(false);
const titulo = ref('');
const marcas = ref([]);
const motivo = ref('');
const motivoTitulo = ref('');
const pendiente = ref(() => {});
const reunion = reactive({});

const d10 = (x) => (x ? String(x).slice(0, 10) : '');
const dmy = (x) => d10(x).split('-').reverse().join('/');
const fechaHora = (x) => new Date(x).toLocaleString('es-BO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const cargar = async () => { g.value = await api.get(`/peregrinaciones/grupos/${route.params.id}`).catch(() => null); };
const enviar = (ruta, datos, cerrar) => guardar(async () => {
  const r = await api.post(ruta, datos);
  toasts.exito(r.mensaje);
  cerrar?.();
  await cargar();
});

const abrirLista = () => {
  titulo.value = '';
  marcas.value = g.value.miembros.map((m) => ({ id_inscripcion: m.id_inscripcion, nombre: m.nombre, presente: false }));
  dialogoLista.value = true;
};
const guardarLista = () => enviar('/peregrinaciones/grupos/lista', { transaccion: 'PASAR_LISTA', id_grupo_viaje: g.value.id, titulo: titulo.value,
  marcas: marcas.value.map(({ id_inscripcion, presente }) => ({ id_inscripcion, presente })) }, () => (dialogoLista.value = false));
const accionEncargo = (e, a) => {
  if (a.transaccion === 'CONFIRMAR_ENCARGO' || a.transaccion === 'REABRIR_ENCARGO') { enviar('/peregrinaciones/encargos', { id: e.id, transaccion: a.transaccion }); return; }
  motivoTitulo.value = a.transaccion === 'ANULAR_ENCARGO' ? 'Anular el encargo' : 'No se pudo entregar';
  motivo.value = '';
  pendiente.value = (m) => enviar('/peregrinaciones/encargos', { id: e.id, transaccion: a.transaccion, observacion: m }, () => (dialogoMotivo.value = false));
  dialogoMotivo.value = true;
};
const abrirReunion = () => { Object.assign(reunion, { titulo: '', fecha: g.value.hoy ? d10(g.value.hoy) : '', hora_inicio: '', lugar: '', enlace: '' }); dialogoReunion.value = true; };
const guardarReunion = () => enviar('/peregrinaciones/reuniones', { ...reunion, transaccion: 'CREAR_REUNION', id_viaje: g.value.id_viaje, alcance: 'GRUPO', id_grupo_viaje: g.value.id,
  modalidad: reunion.enlace ? 'VIRTUAL' : 'PRESENCIAL' }, () => (dialogoReunion.value = false));

onMounted(() => ejecutar(cargar));
</script>
