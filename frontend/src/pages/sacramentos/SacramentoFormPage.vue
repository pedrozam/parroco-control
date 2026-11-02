<template>
  <PcPageHeader :titulo="titulo" :descripcion="registro?.estado_descripcion ? `Estado: ${registro.estado_descripcion}` : null" />

  <PcSkeleton v-if="!listo" class="h-96" />
  <form v-else class="max-w-3xl space-y-8" @submit.prevent="ejecutarAccion(accionPrincipal)">
    <section class="space-y-4">
      <PcSelect v-model="form.tipo" etiqueta="Sacramento" :opciones="tipos" :buscable="false" :deshabilitar="!esNuevo" ayuda="Elija el sacramento" requerido @elegir="alCambiarTipo" />
      <template v-if="atributos">
        <div class="grid gap-4" :class="atributos.segundo_sujeto ? 'sm:grid-cols-2' : ''">
          <PcPersonaPicker v-model="form.id_persona" :etiqueta="atributos.etiquetas?.sujeto ?? 'Persona'" :nombre-inicial="registro?.persona" />
          <PcPersonaPicker v-if="atributos.segundo_sujeto" v-model="form.id_persona_2" :etiqueta="atributos.etiquetas?.segundo ?? 'Segunda persona'" :nombre-inicial="registro?.persona_2" />
        </div>
        <RouterLink to="/feligreses/nuevo" target="_blank" class="inline-block text-sm text-acento hover:underline">¿No está registrada? Registrar feligrés</RouterLink>
        <p v-if="soloEmergencia" class="rounded-xl border border-borde bg-elevada px-4 py-3 text-sm text-suave">Su perfil registra sólo sacramentos de emergencia.</p>
        <label v-else-if="atributos.permite_emergencia" class="flex min-h-11 items-center gap-3 font-medium"><input v-model="form.emergencia" type="checkbox" class="size-5 accent-acento" />Es de emergencia</label>
        <label v-if="atributos.a_domicilio" class="flex min-h-11 items-center gap-3 font-medium"><input v-model="form.a_domicilio" type="checkbox" class="size-5 accent-acento" />Fuera del templo</label>
      </template>
    </section>

    <template v-if="atributos">
      <section v-if="verProgramacion" class="space-y-4">
        <h2 class="text-lg font-semibold">Programación</h2>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcFecha v-model="form.fecha_programada" etiqueta="Fecha programada" :minimo="hoy" :maximo="maxima" />
          <PcInput v-model="form.hora" etiqueta="Hora" tipo="time" />
        </div>
      </section>

      <section class="space-y-4">
        <h2 class="text-lg font-semibold">Lugar y celebrante</h2>
        <PcInput v-model="form.lugar" etiqueta="Lugar" ayuda="Templo o lugar de celebración" />
        <template v-if="form.a_domicilio">
          <PcInput v-model="form.direccion" etiqueta="Dirección" />
          <PcInput v-model="form.mapa_url" etiqueta="Enlace de Maps" />
        </template>
        <PcSelect v-model="form.id_clero" etiqueta="Celebrante" :opciones="celebrantes" :buscable="celebrantes.length > 6" ayuda="Elija del clero" />
        <PcInput v-model="form.celebrante_texto" etiqueta="Celebrante, si no está en la lista" ayuda="Por ejemplo, en partidas antiguas" />
      </section>

      <section v-if="verPartida" class="space-y-4">
        <h2 class="text-lg font-semibold">Partida</h2>
        <PcFecha v-model="form.fecha_celebracion" etiqueta="Fecha de celebración" :minimo="minimaCelebracion" :maximo="hoy" requerido />
        <PcSelect v-model="form.id_libro" etiqueta="Libro" :opciones="libros" :buscable="false" ayuda="Elija el libro" @elegir="proponerPartida" />
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="form.folio" etiqueta="Folio o página" />
          <PcInput v-model="form.partida" etiqueta="Número de partida" />
        </div>
      </section>

      <section v-if="atributos.roles?.length" class="space-y-4">
        <h2 class="text-lg font-semibold">Participantes</h2>
        <div v-for="p in form.participantes" :key="p.rol" class="grid gap-3 sm:grid-cols-2">
          <PcInput v-model="p.nombre" :etiqueta="p.etiqueta" />
          <PcPersonaPicker v-model="p.id_persona" :etiqueta="`Vincular ${p.etiqueta.toLowerCase()} a un feligrés`" @elegir="(o) => (p.nombre = o.nombre)" />
        </div>
      </section>

      <section v-if="atributos.campos?.length" class="space-y-4">
        <h2 class="text-lg font-semibold">Datos del certificado</h2>
        <div class="grid gap-4 sm:grid-cols-2">
          <template v-for="c in atributos.campos" :key="c.clave">
            <PcFecha v-if="c.tipo === 'FECHA'" v-model="form.datos[c.clave]" :etiqueta="c.etiqueta" :minimo="parametros.fecha_minima" :maximo="hoy" />
            <PcInput v-else v-model="form.datos[c.clave]" :etiqueta="c.etiqueta" />
          </template>
        </div>
      </section>

      <PcTextarea v-model="form.notas" etiqueta="Notas marginales" />

      <section v-if="!soloEmergencia" class="space-y-4">
        <h2 class="text-lg font-semibold">Estipendio</h2>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="form.estipendio" etiqueta="Monto (Bs)" tipo="number" ayuda="Sugerido según los aranceles de la parroquia" />
          <PcInput v-model="form.estipendio_recibo" etiqueta="Nº de recibo" />
        </div>
        <div class="flex flex-wrap gap-x-6">
          <label class="flex min-h-11 items-center gap-3 font-medium"><input v-model="form.estipendio_pagado" type="checkbox" class="size-5 accent-acento" @change="form.estipendio_pagado && (form.estipendio_exonerado = false)" />Pagado</label>
          <label class="flex min-h-11 items-center gap-3 font-medium"><input v-model="form.estipendio_exonerado" type="checkbox" class="size-5 accent-acento" @change="form.estipendio_exonerado && (form.estipendio_pagado = false)" />Exonerado</label>
        </div>
      </section>

      <section v-if="!esNuevo" class="space-y-3">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-lg font-semibold">Certificados ({{ certificados.length }})</h2>
          <RouterLink v-if="puedeCertificar" :to="`/certificados/nuevo?sacramento=${route.params.id}`" class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-borde bg-elevada px-4 text-sm font-semibold hover:bg-hover">
            <PcIcono nombre="description" :tamano="18" />{{ estado === 'REGISTRADO' ? 'Generar' : 'Generar provisional' }}
          </RouterLink>
        </div>
        <ul v-if="certificados.length" class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
          <li v-for="c in certificados" :key="c.id_certificado" class="flex items-center justify-between gap-3 px-4 py-3 text-sm">
            <RouterLink :to="`/certificados/${c.id_certificado}`" class="text-acento hover:underline">{{ c.numero ?? 'Sin número' }} · {{ String(c.fecha_emision).slice(0, 10).split('-').reverse().join('/') }}</RouterLink>
            <PcEstadoBadge :texto="c.estado_descripcion" :tono="c.estado_tono" />
          </li>
        </ul>
        <p v-else class="text-sm text-suave">Todavía no se emitió ningún certificado.</p>
      </section>

      <div class="sticky bottom-20 flex flex-col-reverse gap-2 rounded-2xl border border-borde bg-superficie/95 p-3 backdrop-blur sm:flex-row sm:flex-wrap sm:items-center lg:bottom-4">
        <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
        <PcBoton v-for="a in accionesSecundarias" :key="a.transaccion" :variante="a.transaccion === 'ANULAR_SACRAMENTO' ? 'peligro' : 'secundario'" :icono="a.icono" :cargando="cargando" @click="ejecutarAccion(a)">{{ a.descripcion }}</PcBoton>
        <PcBoton v-if="accionPrincipal" tipo="submit" :icono="accionPrincipal.icono" :cargando="cargando">{{ accionPrincipal.descripcion }}</PcBoton>
      </div>
    </template>
  </form>

  <PcDialog v-model="repetida" titulo="Partida repetida">
    <p class="text-suave">{{ mensajeRepetida }}. En libros antiguos a veces ocurre. ¿Desea registrarla igual?</p>
    <template #pie>
      <PcBoton variante="secundario" @click="repetida = false">Volver</PcBoton>
      <PcBoton variante="peligro" :cargando="cargando" @click="guardar(accionActual, true)">Registrar igual</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const VACIO = {
  tipo: null, id_persona: null, id_persona_2: null, emergencia: false, a_domicilio: false, lugar: '', direccion: '', mapa_url: '',
  fecha_programada: '', hora: '', fecha_celebracion: '', id_clero: null, celebrante_texto: '', id_libro: null, folio: '', partida: '', notas: '',
  estipendio: '', estipendio_pagado: false, estipendio_exonerado: false, estipendio_recibo: '',
};

const route = useRoute();
const router = useRouter();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();

const esNuevo = computed(() => route.params.id === 'nuevo');
const modoPartida = computed(() => esNuevo.value && route.query.modo === 'partida');

const listo = ref(false);
const parametros = ref({});
const tiposTodos = ref([]);
const rolesTodos = ref([]);
const registro = ref(null);
const celebrantes = ref([]);
const libros = ref([]);
const form = reactive({ ...VACIO, datos: {}, participantes: [] });
const repetida = ref(false);
const mensajeRepetida = ref('');
const accionActual = ref(null);
const certificados = ref([]);
const puedeGenerar = ref(false);

const soloEmergencia = computed(() => Boolean(parametros.value.solo_emergencia));
const tipos = computed(() => tiposTodos.value.filter((t) => !soloEmergencia.value || t.atributos.permite_emergencia).map((t) => ({ id: t.id, nombre: t.nombre })));
const atributos = computed(() => tiposTodos.value.find((t) => t.id === form.tipo)?.atributos ?? null);
const hoy = computed(() => String(parametros.value.hoy ?? '').slice(0, 10));
const maxima = computed(() => String(parametros.value.programacion_maxima ?? '').slice(0, 10));
const minimaCelebracion = computed(() => String(registro.value?.fecha_nacimiento_sujeto ?? parametros.value.fecha_minima ?? '').slice(0, 10));
const estado = computed(() => registro.value?.estado ?? null);
const puedeCertificar = computed(() => puedeGenerar.value && (estado.value === 'REGISTRADO' || (registro.value?.emergencia && estado.value !== 'ANULADO')));

const titulo = computed(() => {
  if (!esNuevo.value) return 'Sacramento';
  return modoPartida.value ? 'Registrar partida' : 'Nueva solicitud';
});
const verProgramacion = computed(() => !modoPartida.value && estado.value !== 'REGISTRADO');
const verPartida = computed(() => modoPartida.value || ['PROGRAMADO', 'CELEBRADO', 'REGISTRADO'].includes(estado.value));

const acciones = computed(() => {
  if (!esNuevo.value) return registro.value?.acciones ?? [];
  const t = modoPartida.value ? 'REGISTRAR_DIRECTO' : 'SOLICITAR_SACRAMENTO';
  return (parametros.value.acciones ?? []).filter((a) => a.transaccion === t);
});
const AVANCE = ['SOLICITAR_SACRAMENTO', 'REGISTRAR_DIRECTO', 'REGISTRAR_PARTIDA', 'MARCAR_CELEBRADO', 'PROGRAMAR_SACRAMENTO', 'EDITAR_SACRAMENTO'];
const accionPrincipal = computed(() => AVANCE.map((t) => acciones.value.find((a) => a.transaccion === t)).find(Boolean) ?? null);
const accionesSecundarias = computed(() => acciones.value.filter((a) => a !== accionPrincipal.value));

const armarParticipantes = (guardados = []) => {
  form.participantes = (atributos.value?.roles ?? []).map((codigo) => {
    const rol = rolesTodos.value.find((r) => r.codigo === codigo);
    const previo = guardados.find((g) => g.rol === rol?.id);
    return { rol: rol?.id, etiqueta: rol?.nombre ?? codigo, nombre: previo?.nombre ?? '', id_persona: previo?.id_persona ?? null };
  });
};

const cargarOpciones = async () => {
  if (!form.tipo) return;
  const q = new URLSearchParams({ ministros: (atributos.value?.ministros ?? []).join(',') });
  const [c, l] = await Promise.all([api.get(`/parroquia/clero?${q}`), api.get(`/sacramentos/libros?tipo=${form.tipo}`)]);
  celebrantes.value = c.datos;
  libros.value = l.datos;
};

const alCambiarTipo = async () => {
  if (!esNuevo.value) return;
  armarParticipantes();
  await cargarOpciones();
};

const proponerPartida = async (libro) => {
  if (form.partida) return;
  const s = await api.get(`/sacramentos/libros/${libro.id}/siguiente`);
  form.folio = form.folio || s.folio;
  form.partida = s.partida;
};

const limpiar = () => {
  const tipo = form.tipo;
  Object.assign(form, VACIO, { tipo: esNuevo.value ? null : tipo, datos: {}, emergencia: soloEmergencia.value || (!esNuevo.value && form.emergencia) });
  armarParticipantes();
};

const guardar = (accion, confirmada = false) => ejecutar(async () => {
  accionActual.value = accion;
  try {
    const { mensaje, id } = await api.post('/sacramentos', {
      ...form,
      id_sacramento: esNuevo.value ? null : Number(route.params.id),
      transaccion: accion.transaccion,
      confirmar_partida: confirmada,
    });
    toasts.exito(mensaje);
    repetida.value = false;
    if (accion.transaccion === 'ANULAR_SACRAMENTO') router.push('/sacramentos');
    else if (String(id) === route.params.id) await cargarRegistro();
    else router.push(`/sacramentos/${id}`);
  } catch (e) {
    if (e.estado !== 409) throw e;
    mensajeRepetida.value = e.message;
    repetida.value = true;
  }
});

const ejecutarAccion = (accion) => (accion ? guardar(accion) : undefined);

const cargarRegistro = async () => {
  const r = await api.get(`/sacramentos/${route.params.id}`);
  registro.value = r;
  const fecha = (v) => (v ? String(v).slice(0, 10) : '');
  Object.assign(form, {
    tipo: r.tipo, id_persona: r.id_persona, id_persona_2: r.id_persona_2, emergencia: r.emergencia, a_domicilio: r.a_domicilio,
    lugar: r.lugar ?? '', direccion: r.direccion ?? '', mapa_url: r.mapa_url ?? '', fecha_programada: fecha(r.fecha_programada),
    hora: r.hora ? r.hora.slice(0, 5) : '', fecha_celebracion: fecha(r.fecha_celebracion), id_clero: r.id_clero, celebrante_texto: r.celebrante_texto ?? '',
    id_libro: r.id_libro, folio: r.folio ?? '', partida: r.partida ?? '', notas: r.notas ?? '', datos: { ...r.datos },
    estipendio: r.estipendio ?? '', estipendio_pagado: r.estipendio_pagado, estipendio_exonerado: r.estipendio_exonerado, estipendio_recibo: r.estipendio_recibo ?? '',
  });
  armarParticipantes(r.participantes);
  await cargarOpciones();
  const [lista, pc] = await Promise.all([api.get(`/certificados?sacramento=${route.params.id}`), api.get('/certificados/parametros')]);
  certificados.value = lista.datos;
  puedeGenerar.value = pc.acciones.some((a) => a.transaccion === 'GENERAR_CERTIFICADO');
};

watch(() => route.params.id, (id, anterior) => {
  if (id && anterior && id !== 'nuevo') ejecutar(cargarRegistro);
});

onMounted(() => ejecutar(async () => {
  const [p, t, r] = await Promise.all([
    api.get('/sacramentos/parametros'),
    api.get('/parametricas/clasificador/TIPO_SACRAMENTO'),
    api.get('/parametricas/clasificador/ROL_PARTICIPANTE'),
  ]);
  parametros.value = p;
  tiposTodos.value = t.datos.filter((d) => d.atributos.registro_por_persona);
  rolesTodos.value = r.datos;
  form.emergencia = soloEmergencia.value;
  if (!esNuevo.value) await cargarRegistro();
  listo.value = true;
}));
</script>
