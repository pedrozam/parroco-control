<template>
  <PcDialog :model-value="true" :titulo="titulo" :descripcion="registro?.estado_descripcion ? `Estado: ${registro.estado_descripcion}` : null" ancho="amplio" formulario @update:model-value="cerrar">
  <PcSkeleton v-if="!listo" class="h-96" />
  <form v-else id="form-sacramento" class="space-y-8" @submit.prevent="ejecutarAccion(accionPrincipal)">
    <section class="space-y-4">
      <PcSelect v-model="form.tipo" etiqueta="Sacramento" :opciones="tipos" :buscable="false" :deshabilitar="!esNuevo" ayuda="Elija el sacramento" requerido @elegir="alCambiarTipo" />
      <template v-if="atributos">
        <div class="grid gap-4" :class="atributos.segundo_sujeto ? 'sm:grid-cols-2' : ''">
          <PcPersonaPicker v-model="form.id_persona" :etiqueta="atributos.etiquetas?.sujeto ?? 'Persona'" :nombre-inicial="registro?.persona"
            @persona="(p) => { if (!form.direccion) llenarDesdeFeligres(form, p, { direccion: 'direccion' }); }" />
          <PcPersonaPicker v-if="atributos.segundo_sujeto" v-model="form.id_persona_2" :etiqueta="atributos.etiquetas?.segundo ?? 'Segunda persona'" :nombre-inicial="registro?.persona_2" />
        </div>
        <p v-if="soloEmergencia" class="rounded-xl border border-borde bg-elevada px-4 py-3 text-sm text-suave">Su perfil registra sólo sacramentos de emergencia.</p>
        <label v-else-if="atributos.permite_emergencia" class="flex min-h-11 items-center gap-3 font-medium"><input v-model="form.emergencia" type="checkbox" class="size-5 accent-acento" />Es de emergencia</label>
        <label v-if="atributos.a_domicilio" class="flex min-h-11 items-center gap-3 font-medium"><input v-model="form.a_domicilio" type="checkbox" class="size-5 accent-acento" />Fuera del templo</label>
      </template>
    </section>

    <template v-if="atributos">
      <section v-if="verProgramacion" class="space-y-4">
        <h2 class="text-lg font-semibold">Programación</h2>
        <label v-if="!form.a_domicilio" class="flex min-h-11 items-center gap-3 font-medium"><input v-model="dentroMisa" type="checkbox" class="size-5 accent-acento" />Dentro de una misa</label>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcFecha v-model="form.fecha_programada" etiqueta="Fecha programada" :minimo="hoy" :maximo="maxima" :requerido="dentroMisa" />
          <PcSelect v-if="dentroMisa" v-model="form.id_misa" etiqueta="Misa" :opciones="misasDia" :buscable="false" :limpiable="false" requerido
                    :ayuda="form.fecha_programada ? 'Elija la misa' : 'Primero elija la fecha'" @elegir="alElegirMisa" />
          <template v-else>
            <PcInput v-model="form.hora" etiqueta="Hora" tipo="time" />
            <PcInput v-if="form.hora" v-model="form.duracion_min" etiqueta="Duración (min)" tipo="number" ayuda="Para revisar los choques de horario" />
          </template>
        </div>
        <p v-if="dentroMisa && misaElegida" class="text-sm text-suave">
          A las {{ misaElegida.hora.slice(0, 5) }}, {{ misaElegida.duracion_min }} min{{ misaElegida.lugar ? `, en ${misaElegida.lugar}` : '' }}.
          {{ misaElegida.celebrante ? `Celebra la misa ${misaElegida.celebrante}.` : 'La misa aún no tiene celebrante.' }}
        </p>
        <p v-else-if="dentroMisa && form.fecha_programada && !misasDia.length" class="text-sm text-suave">No hay misas programadas ese día.</p>
      </section>

      <section class="space-y-4">
        <h2 class="text-lg font-semibold">Lugar y celebrante</h2>
        <PcSelectTemplo v-model:id-templo="form.id_templo" v-model:lugar="form.lugar" :deshabilitar="dentroMisa && verProgramacion" />
        <template v-if="form.a_domicilio">
          <PcInput v-model="form.direccion" etiqueta="Dirección" />
          <PcInput v-model="form.mapa_url" etiqueta="Enlace de Maps" />
        </template>
        <PcCelebrante :key="`celebrante-${llave}`" v-model:id-clero="form.id_clero" v-model:id-usuario="form.id_usuario_directorio" v-model:texto="form.celebrante_texto" :tipo="form.tipo" :futuro="!verPartida" :invitacion="registro?.invitacion" />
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
        <p v-if="verPartida" class="text-sm text-suave">Busque a cada persona entre los feligreses. Si no aparece, agréguela con el botón o escriba su nombre: al guardar se registra como feligrés.</p>
        <div class="grid gap-4 sm:grid-cols-2">
          <PcSolicitante v-for="p in form.participantes" :key="`${p.rol}-${llave}`" v-model:id-persona="p.id_persona" v-model:nombre="p.nombre" :etiqueta="p.etiqueta" :con-texto="verPartida || Boolean(p.nombre)" texto-ayuda="si no lo encuentra" />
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

      <section v-if="!esNuevo && !soloEmergencia" class="space-y-3">
        <h2 class="text-lg font-semibold">Estipendio</h2>
        <PcCobro origen="SACRAMENTO" :id-origen="Number(route.params.id)" />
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

    </template>
  </form>

  <PcDialog v-model="repetida" titulo="Partida repetida">
    <p class="text-suave">{{ mensajeRepetida }}. En libros antiguos a veces ocurre. ¿Desea registrarla igual?</p>
    <template #pie>
      <PcBoton variante="secundario" @click="repetida = false">Volver</PcBoton>
      <PcBoton variante="peligro" :cargando="cargando" @click="guardar(accionActual, true)">Registrar igual</PcBoton>
    </template>
  </PcDialog>

  <template #pie>
    <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
    <PcBoton variante="secundario" @click="cerrar">Cerrar</PcBoton>
    <PcEliminar v-if="!esNuevo" clave="SACRAMENTOS" :id="Number(route.params.id)" nombre="esta partida" @eliminado="cerrar" />
    <template v-if="atributos">
      <PcBoton v-for="a in accionesSecundarias" :key="a.transaccion" :variante="a.transaccion === 'ANULAR_SACRAMENTO' ? 'peligro' : 'secundario'" :icono="a.icono" :cargando="cargando" @click="ejecutarAccion(a)">{{ a.descripcion }}</PcBoton>
      <PcBoton v-if="accionPrincipal" tipo="submit" form="form-sacramento" :icono="accionPrincipal.icono" :cargando="cargando">{{ accionPrincipal.descripcion }}</PcBoton>
    </template>
  </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/services/api';
import { actualizarFeligres, llenarDesdeFeligres } from '@/services/feligres';
import { useCarga } from '@/composables/useCarga';
import { useCerrarDialogo } from '@/composables/useCerrarDialogo';
import { useToasts } from '@/stores/toasts';

const VACIO = {
  tipo: null, id_persona: null, id_persona_2: null, emergencia: false, a_domicilio: false, lugar: '', direccion: '', mapa_url: '',
  fecha_programada: '', hora: '', fecha_celebracion: '', id_clero: null, celebrante_texto: '', id_libro: null, folio: '', partida: '', notas: '',
  id_templo: null, id_usuario_directorio: null, duracion_min: '', id_misa: null,
};

const route = useRoute();
const router = useRouter();
const cerrar = useCerrarDialogo('/sacramentos');
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();

const esNuevo = computed(() => route.params.id === 'nuevo');
const modoPartida = computed(() => esNuevo.value && route.query.modo === 'partida');

const listo = ref(false);
const parametros = ref({});
const tiposTodos = ref([]);
const rolesTodos = ref([]);
const registro = ref(null);
const llave = ref(0);
const libros = ref([]);
const form = reactive({ ...VACIO, datos: {}, participantes: [] });
const repetida = ref(false);
const mensajeRepetida = ref('');
const accionActual = ref(null);
const certificados = ref([]);
const puedeGenerar = ref(false);
const dentroMisa = ref(false);
const misasDia = ref([]);
const misaElegida = computed(() => misasDia.value.find((m) => m.id === form.id_misa) ?? null);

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
    return { rol: rol?.id, codigo, etiqueta: rol?.nombre ?? codigo, nombre: previo?.nombre ?? '', id_persona: previo?.id_persona ?? null };
  });
};

const cargarOpciones = async () => {
  if (!form.tipo) return;
  libros.value = (await api.get(`/sacramentos/libros?tipo=${form.tipo}`)).datos;
};

const alCambiarTipo = async () => {
  if (!esNuevo.value) return;
  armarParticipantes();
  await cargarOpciones();
};

// Padre y madre que ya están en la ficha de la persona no se vuelven a pedir.
const ROL_DE_SUJETO = { id_persona: { id_madre: ['MADRE', 'MADRE_ESPOSO'], id_padre: ['PADRE', 'PADRE_ESPOSO'] }, id_persona_2: { id_madre: ['MADRE_ESPOSA'], id_padre: ['PADRE_ESPOSA'] } };
const proponerPadres = async (sujeto) => {
  if (!esNuevo.value || !form[sujeto]) return;
  const p = await api.get(`/personas/${form[sujeto]}`);
  for (const [campo, roles] of Object.entries(ROL_DE_SUJETO[sujeto])) {
    const part = form.participantes.find((x) => roles.includes(x.codigo));
    if (part && !part.id_persona && !part.nombre && p[campo]) {
      Object.assign(part, { id_persona: p[campo], nombre: campo === 'id_madre' ? p.madre : p.padre });
    }
  }
  llave.value += 1;
};
watch(() => form.id_persona, () => proponerPadres('id_persona'));
watch(() => form.id_persona_2, () => proponerPadres('id_persona_2'));

const proponerPartida = async (libro) => {
  if (form.partida) return;
  const s = await api.get(`/sacramentos/libros/${libro.id}/siguiente`);
  form.folio = form.folio || s.folio;
  form.partida = s.partida;
};

// Dentro de una misa, el sacramento toma su hora, duración y lugar.
const cargarMisas = async () => {
  misasDia.value = dentroMisa.value && form.fecha_programada
    ? (await api.get(`/sacramentos/misas?fecha=${form.fecha_programada}`)).datos : [];
  if (form.id_misa && !misasDia.value.some((m) => m.id === form.id_misa) && !registro.value?.id_misa) form.id_misa = null;
};
const alElegirMisa = (m) => {
  Object.assign(form, { hora: m.hora.slice(0, 5), duracion_min: String(m.duracion_min), id_templo: m.id_templo, lugar: m.lugar ?? '' });
};
watch(dentroMisa, (si) => {
  if (!si) form.id_misa = null;
  cargarMisas();
});
watch(() => form.fecha_programada, () => { if (dentroMisa.value) cargarMisas(); });
watch(() => form.a_domicilio, (si) => { if (si) dentroMisa.value = false; });
watch(() => form.hora, (h) => { if (h && !form.duracion_min) form.duracion_min = String(parametros.value.duracion_defecto ?? 60); });

const limpiar = () => {
  const tipo = form.tipo;
  dentroMisa.value = false;
  Object.assign(form, VACIO, { tipo: esNuevo.value ? null : tipo, datos: {}, emergencia: soloEmergencia.value || (!esNuevo.value && form.emergencia) });
  armarParticipantes();
  llave.value += 1;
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
    // A domicilio: la dirección escrita pasa al registro de la persona.
    if (form.a_domicilio && accion.transaccion !== 'ANULAR_SACRAMENTO') {
      const aviso = await actualizarFeligres(form.id_persona, { direccion: form.direccion });
      if (aviso) toasts.exito(aviso);
    }
    if (accion.transaccion === 'ANULAR_SACRAMENTO') cerrar();
    else if (String(id) === route.params.id) await cargarRegistro();
    // Se queda donde se abrió: en Sacramentos o sobre el Inicio.
    else router.replace(route.path.replace(/nuevo$/, String(id)));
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
    id_templo: r.id_templo, id_usuario_directorio: null, duracion_min: r.duracion_min ? String(r.duracion_min) : '', id_misa: r.id_misa,
  });
  dentroMisa.value = Boolean(r.id_misa);
  armarParticipantes(r.participantes);
  llave.value += 1;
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
