<template>
  <section class="rounded-2xl border border-borde bg-superficie p-4">
    <h2 class="mb-3 flex items-center gap-2 text-lg font-semibold"><PcIcono nombre="support_agent" class="text-acento" />Atención a los feligreses</h2>
    <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <button v-for="a in acciones" :key="a.clave" type="button" class="flex min-h-24 flex-col items-start justify-between gap-2 rounded-2xl border border-borde bg-elevada p-3 text-left text-sm font-semibold transition hover:border-acento hover:bg-hover"
              @click="abrir(a.clave)">
        <PcIcono :nombre="a.icono" :tamano="28" class="text-acento" />{{ a.nombre }}
      </button>
    </div>
    <div v-if="chips.length" class="mt-3 flex flex-wrap gap-2">
      <RouterLink v-for="c in chips" :key="c.t" :to="c.ruta" class="inline-flex min-h-9 items-center gap-1 rounded-full border border-borde px-3 text-sm hover:bg-hover">
        <b>{{ c.n }}</b> {{ c.t }}</RouterLink>
    </div>
  </section>

  <!-- Intención: se elige la misa y se abre su ficha con el formulario de la intención. -->
  <PcDialog v-model="dialogoMisa" titulo="Intención de misa" descripcion="Elija la misa de las próximas dos semanas">
    <PcSkeleton v-if="!misas" class="h-40" />
    <p v-else-if="!misas.length" class="text-sm text-suave">No hay misas programadas en las próximas dos semanas. Prográmelas en Misas.</p>
    <ul v-else class="max-h-[55dvh] divide-y divide-borde overflow-y-auto">
      <li v-for="m in misas" :key="m.id_misa">
        <button type="button" class="flex min-h-14 w-full items-center gap-3 rounded-lg px-2 text-left text-sm hover:bg-hover" @click="irA(`/inicio/misa/${m.id_misa}?intencion=1`, () => (dialogoMisa = false))">
          <span class="w-24 shrink-0"><span class="block font-semibold">{{ fechaCorta(m.fecha) }}</span><span class="text-suave">{{ m.hora.slice(0, 5) }}</span></span>
          <span class="min-w-0 flex-1"><span class="block font-medium">{{ m.tipo_misa_nombre }}{{ m.descripcion ? ` · ${m.descripcion}` : '' }}</span>
            <span class="block text-xs text-suave">{{ m.lugar }} · {{ m.intenciones }} intención(es)</span></span>
          <PcIcono nombre="chevron_right" class="text-suave" />
        </button>
      </li>
    </ul>
    <template #pie><PcBoton variante="secundario" @click="dialogoMisa = false">Cerrar</PcBoton></template>
  </PcDialog>

  <PcDialog v-model="dialogoCatequesis" titulo="Inscribir en catequesis" formulario>
    <form id="form-catequesis-rapida" class="space-y-4" @submit.prevent="inscribir">
      <PcSelect v-model="cat.id_curso" etiqueta="Curso" :opciones="cursos" :buscable="cursos.length > 8" requerido @update:model-value="cargarGrupos" />
      <PcSelect v-model="cat.id_grupo" etiqueta="Grupo" :opciones="grupos" :buscable="false" :deshabilitar="!cat.id_curso" requerido />
      <PcPersonaPicker v-model="cat.id_persona" etiqueta="Persona" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(cat, { id_curso: null, id_grupo: null, id_persona: null }); grupos = []" />
      <PcBoton variante="secundario" @click="dialogoCatequesis = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-catequesis-rapida" :cargando="cargando">Inscribir</PcBoton>
    </template>
  </PcDialog>

  <!-- Certificado: se busca el sacramento registrado y se abre el certificado. -->
  <PcDialog v-model="dialogoCertificado" titulo="Certificado" descripcion="Busque el sacramento por el nombre de la persona" formulario>
    <form id="form-buscar-sacramento" class="flex items-end gap-2" @submit.prevent="buscar">
      <PcInput v-model="texto" class="flex-1" etiqueta="Nombre" requerido />
      <PcBoton tipo="submit" form="form-buscar-sacramento" icono="search" :cargando="cargando">Buscar</PcBoton>
    </form>
    <p v-if="encontrados && !encontrados.length" class="mt-3 text-sm text-suave">No encontramos sacramentos registrados con ese nombre.</p>
    <ul v-else-if="encontrados" class="mt-3 max-h-[45dvh] divide-y divide-borde overflow-y-auto">
      <li v-for="s in encontrados" :key="s.id_sacramento">
        <button type="button" class="flex min-h-14 w-full items-center gap-3 rounded-lg px-2 text-left text-sm hover:bg-hover"
                @click="irA(`/inicio/certificado/nuevo?sacramento=${s.id_sacramento}`, () => (dialogoCertificado = false))">
          <span class="min-w-0 flex-1"><span class="block font-medium">{{ s.sujeto }}{{ s.segundo ? ` y ${s.segundo}` : '' }}</span>
            <span class="block text-xs text-suave">{{ s.tipo_nombre }} · {{ s.fecha ? fechaCorta(s.fecha) : 'sin fecha' }}{{ s.libro ? ` · Libro ${s.libro}, partida ${s.partida}` : '' }}</span></span>
          <PcIcono nombre="chevron_right" class="text-suave" />
        </button>
      </li>
    </ul>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="texto = ''; encontrados = null" />
      <PcBoton variante="secundario" @click="dialogoCertificado = false">Cerrar</PcBoton>
    </template>
  </PcDialog>

  <PcFeligresDialog v-if="dialogoFeligres" @update:model-value="dialogoFeligres = false" @guardado="dialogoFeligres = false" />
</template>

<script setup>
// Registros rápidos de la secretaría, cada uno en un dialog sobre el Inicio, y lo que está pendiente.
import { computed, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

// solo: claves de las acciones del módulo en que se trabaja (sin él, todas las que permite el perfil).
const props = defineProps({ d: { type: Object, required: true }, solo: { type: Array, default: null } });
const router = useRouter();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();

const TODAS = [
  { clave: 'INTENCION', nombre: 'Intención de misa', icono: 'church' },
  { clave: 'SACRAMENTO', nombre: 'Sacramento', icono: 'water_drop' },
  { clave: 'CATEQUESIS', nombre: 'Inscribir en catequesis', icono: 'school' },
  { clave: 'CERTIFICADO', nombre: 'Certificado', icono: 'workspace_premium' },
  { clave: 'FELIGRES', nombre: 'Nuevo feligrés', icono: 'person_add' },
];
const acciones = computed(() => TODAS.filter((a) => props.d.acciones.includes(a.clave) && (!props.solo || props.solo.includes(a.clave))));
const chips = computed(() => {
  const p = props.d.pendientes;
  return [
    { n: p.intenciones_hoy, t: 'intenciones para las misas de hoy', ruta: '/misas', de: 'INTENCION' },
    { n: p.intenciones_sin_pagar, t: 'intenciones sin pagar', ruta: '/misas', de: 'INTENCION' },
    { n: p.sacramentos, t: 'sacramentos pendientes', ruta: '/sacramentos', de: 'SACRAMENTO' },
    { n: p.borradores, t: 'partidas en borrador', ruta: '/sacramentos', de: 'SACRAMENTO' },
  ].filter((c) => Number(c.n) > 0 && (!props.solo || props.solo.includes(c.de)));
});

const dialogoMisa = ref(false);
const dialogoCatequesis = ref(false);
const dialogoCertificado = ref(false);
const dialogoFeligres = ref(false);
const misas = ref(null);
const cursos = ref([]);
const grupos = ref([]);
const cat = reactive({ id_curso: null, id_grupo: null, id_persona: null });
const texto = ref('');
const encontrados = ref(null);

const hoy = () => new Date().toLocaleDateString('en-CA');
const sumar = (dias) => { const f = new Date(); f.setDate(f.getDate() + dias); return f.toLocaleDateString('en-CA'); };
const fechaCorta = (v) => new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'short', day: 'numeric', month: 'short' });
const irA = (ruta, cerrar) => { cerrar(); router.push(ruta); };

const abrir = (clave) => {
  if (clave === 'SACRAMENTO') { router.push('/inicio/sacramento/nuevo'); return; }
  if (clave === 'FELIGRES') { dialogoFeligres.value = true; return; }
  if (clave === 'INTENCION') {
    misas.value = null;
    dialogoMisa.value = true;
    ejecutar(async () => {
      const { datos } = await api.get(`/misas?${new URLSearchParams({ desde: hoy(), hasta: sumar(14) })}`);
      misas.value = datos.filter((m) => m.estado === 'PROGRAMADA');
    });
    return;
  }
  if (clave === 'CATEQUESIS') {
    Object.assign(cat, { id_curso: null, id_grupo: null, id_persona: null });
    grupos.value = [];
    dialogoCatequesis.value = true;
    ejecutar(async () => {
      cursos.value = (await api.get('/catequesis')).datos.map((c) => ({ id: c.id_curso, nombre: c.nombre, descripcion: `${c.tipo_nombre ?? ''} · ${c.estado_descripcion ?? ''}` }));
    });
    return;
  }
  if (clave === 'CERTIFICADO') { texto.value = ''; encontrados.value = null; dialogoCertificado.value = true; }
};

const cargarGrupos = (id) => {
  cat.id_grupo = null;
  grupos.value = [];
  if (!id) return;
  ejecutar(async () => {
    const c = await api.get(`/catequesis/${id}`);
    grupos.value = (c.grupos ?? []).map((g) => ({ id: g.id_grupo, nombre: g.nombre, descripcion: g.dia }));
    if (grupos.value.length === 1) cat.id_grupo = grupos.value[0].id;
  });
};
const inscribir = () => ejecutar(async () => {
  if (!cat.id_persona) { toasts.error('Elija a la persona'); return; }
  const { mensaje } = await api.post('/catequesis/inscripciones', { transaccion: 'INSCRIBIR', ...cat });
  toasts.exito(mensaje);
  dialogoCatequesis.value = false;
});
const buscar = () => ejecutar(async () => {
  const { datos } = await api.get(`/sacramentos?${new URLSearchParams({ buscar: texto.value, estado: 'REGISTRADO', pagina: 0 })}`);
  encontrados.value = datos;
});
</script>
