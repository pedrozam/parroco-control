<template>
  <PcMarcoParroquia :nombre="v?.organiza" :slug="v?.slug ?? ''" :paleta="v?.paleta">
    <PcSkeleton v-if="cargando" class="h-96" />
    <PcEmptyState v-else-if="!v" icono="luggage" titulo="No encontramos este viaje">
      <p class="text-sm text-suave">Revise el enlace que le compartieron.</p>
    </PcEmptyState>
    <template v-else>
      <p class="text-sm font-semibold tracking-wide text-acento uppercase">{{ v.es_movimiento ? 'Peregrinación' : 'Peregrinación de la parroquia' }}<template v-if="v.estado === 'FINALIZADO'"> · finalizada</template></p>
      <h1 class="mt-1 font-titulo text-3xl leading-tight font-semibold sm:text-4xl">{{ v.titulo }}</h1>
      <p class="mt-2 text-lg">Del {{ dmy(v.fecha_salida) }} al {{ dmy(v.fecha_regreso) }}</p>
      <p v-if="v.descripcion" class="mt-3 max-w-2xl whitespace-pre-line text-suave">{{ v.descripcion }}</p>

      <div class="mt-6 flex flex-wrap items-center gap-3">
        <PcBoton v-if="v.abierta" icono="how_to_reg" @click="abrir">Inscribirme</PcBoton>
        <p v-else-if="v.estado === 'ABIERTA' && v.inscripcion_desde && hoy < String(v.inscripcion_desde).slice(0, 10)" class="text-sm text-suave">Inscripciones desde el {{ dmy(v.inscripcion_desde) }}</p>
        <p v-else-if="v.estado !== 'FINALIZADO'" class="text-sm font-medium text-alerta">Las inscripciones están cerradas</p>
        <span v-if="v.quedan !== null && v.abierta" class="text-sm text-suave">Quedan {{ v.quedan }} lugar(es)</span>
      </div>

      <section class="mt-8 rounded-2xl border border-borde bg-superficie p-5" aria-labelledby="t-objetivo">
        <h2 id="t-objetivo" class="font-semibold">Objetivo</h2>
        <p class="mt-1 whitespace-pre-line text-suave">{{ v.objetivo }}</p>
        <template v-if="v.condiciones"><h2 class="mt-4 font-semibold">Condiciones</h2><p class="mt-1 whitespace-pre-line text-suave">{{ v.condiciones }}</p></template>
      </section>

      <section class="mt-8" aria-labelledby="t-destinos">
        <h2 id="t-destinos" class="mb-3 font-titulo text-2xl font-semibold">Destinos</h2>
        <ol class="space-y-2">
          <li v-for="(d, i) in v.destinos" :key="d.id" class="flex gap-3 rounded-2xl border border-borde bg-superficie p-4">
            <span class="flex size-8 shrink-0 items-center justify-center rounded-full bg-acento/15 text-sm font-semibold text-acento">{{ i + 1 }}</span>
            <div class="min-w-0 text-sm"><p class="font-semibold">{{ d.lugar }}</p><p class="text-suave">{{ d.ciudad }}, {{ d.pais }}{{ rango(d.llegada, d.salida) }}</p>
              <p v-if="d.descripcion" class="mt-1 text-suave">{{ d.descripcion }}</p></div>
          </li>
        </ol>
      </section>

      <section v-if="dias.length" class="mt-8" aria-labelledby="t-itinerario">
        <h2 id="t-itinerario" class="mb-3 font-titulo text-2xl font-semibold">Itinerario</h2>
        <div class="space-y-3">
          <section v-for="g in dias" :key="g.fecha" class="rounded-2xl border border-borde bg-superficie p-4">
            <h3 class="mb-2 text-sm font-semibold text-acento">{{ fechaLarga(g.fecha) }}</h3>
            <ul class="space-y-2 text-sm"><li v-for="a in g.actividades" :key="a.id"><p class="font-medium">{{ a.titulo }}<span v-if="a.destino" class="font-normal text-suave"> · {{ a.destino }}</span></p>
              <p v-if="a.descripcion" class="whitespace-pre-line text-suave">{{ a.descripcion }}</p></li></ul>
          </section>
        </div>
      </section>

      <section class="mt-8" aria-labelledby="t-precios">
        <h2 id="t-precios" class="mb-3 font-titulo text-2xl font-semibold">Precios</h2>
        <ul class="grid gap-3 sm:grid-cols-2">
          <li v-for="o in v.opciones" :key="o.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
            <div class="flex items-start gap-2"><p class="min-w-0 flex-1 font-semibold">{{ o.nombre }}</p><p class="text-lg font-semibold tabular-nums">{{ dinero(o.precio) }}</p></div>
            <p v-if="o.descripcion" class="mt-1 text-suave">{{ o.descripcion }}</p>
          </li>
        </ul>
      </section>

      <PcApoyosPublico v-if="v.apoyos" :apoyos="v.apoyos" :codigo="v.codigo" :moneda="v.moneda" />
      <PcVentasPublico v-if="v.ventas" :ventas="v.ventas" :codigo="v.codigo" :moneda="v.moneda" @cambio="cargar" />
    </template>

    <PcDialog v-model="dialogo" titulo="Inscribirme" :descripcion="v?.titulo" ancho="amplio" formulario>
      <form v-if="v" id="form-inscripcion" class="space-y-4" @submit.prevent="enviar">
        <PcDatosViajero v-model="form" :tipos-documento="v.tipos_documento" :buscar-parroquias="buscarParroquias" correo-requerido />
        <div class="grid gap-4 sm:grid-cols-2">
          <PcSelect v-model="form.id_opcion" etiqueta="Opción" :opciones="v.opciones.map((o) => ({ id: o.id, nombre: o.nombre, descripcion: dinero(o.precio) }))" :buscable="false" requerido />
          <PcSelect v-if="v.delegaciones.length" v-model="form.id_delegacion" etiqueta="Viajo con la delegación" :opciones="v.delegaciones" :buscable="false" requerido />
        </div>
        <div class="hidden" aria-hidden="true"><input v-model="form.sitio_web" type="text" tabindex="-1" autocomplete="off" /></div>
        <p class="text-xs text-suave">Quien organiza usará estos datos sólo para el viaje. Al aceptar su inscripción queda registrado en {{ v.organiza }} y, si la eligió, en su parroquia.
          <RouterLink to="/privacidad" class="text-acento">Política de privacidad</RouterLink></p>
      </form>
      <template #pie>
        <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
        <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
        <PcBoton tipo="submit" form="form-inscripcion" :cargando="enviando">Enviar inscripción</PcBoton>
      </template>
    </PcDialog>

    <PcDialog v-model="listo" titulo="Recibimos su inscripción">
      <p class="text-sm">{{ mensaje }}</p>
      <p class="mt-2 text-sm text-suave">Su código: <b class="text-texto">{{ codigo }}</b>. Guárdelo: con él podrán pedir ayuda para su viaje más adelante.</p>
      <template #pie><PcBoton @click="listo = false">Entendido</PcBoton></template>
    </PcDialog>
  </PcMarcoParroquia>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '@/services/api';
import { useToasts } from '@/stores/toasts';

const route = useRoute();
const toasts = useToasts();
const v = ref(null);
const cargando = ref(true);
const dialogo = ref(false);
const enviando = ref(false);
const listo = ref(false);
const mensaje = ref('');
const codigo = ref('');
const form = reactive({});

const hoy = new Date().toLocaleDateString('en-CA');
const f = (x) => (x ? String(x).slice(0, 10) : '');
const dmy = (x) => f(x).split('-').reverse().join('/');
const fechaLarga = (x) => new Date(`${f(x)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' });
const rango = (a, b) => (a && b ? ` · del ${dmy(a)} al ${dmy(b)}` : a ? ` · desde el ${dmy(a)}` : b ? ` · hasta el ${dmy(b)}` : '');
const dinero = (x) => `${v.value?.moneda ?? ''} ${Number(x ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dias = computed(() => {
  const grupos = new Map();
  for (const a of v.value?.itinerario ?? []) {
    const k = f(a.fecha);
    if (!grupos.has(k)) grupos.set(k, { fecha: k, actividades: [] });
    grupos.get(k).actividades.push(a);
  }
  return [...grupos.values()];
});

const buscarParroquias = async (texto) => (await api.get(`/publico/peregrinaciones/parroquias?buscar=${encodeURIComponent(texto)}`)).datos;
const limpiar = () => Object.assign(form, {
  nombres: '', primer_apellido: '', segundo_apellido: '', tipo_documento: v.value?.tipos_documento.find((t) => t.codigo === 'CI_NACIONAL')?.id ?? null, documento: '', complemento: '',
  fecha_nacimiento: '', celular: '', correo: '', id_parroquia_origen: null, id_opcion: v.value?.opciones.length === 1 ? v.value.opciones[0].id : null,
  id_delegacion: v.value?.delegaciones.length === 1 ? v.value.delegaciones[0].id : null, sitio_web: '',
});
const abrir = () => { limpiar(); dialogo.value = true; };
const cargar = async () => { v.value = await api.get(`/publico/peregrinacion/${encodeURIComponent(route.params.codigo)}`); };

const enviar = async () => {
  enviando.value = true;
  try {
    const r = await api.post(`/publico/peregrinacion/${encodeURIComponent(route.params.codigo)}/inscribir`, { ...form });
    mensaje.value = r.mensaje;
    codigo.value = r.codigo ?? '';
    dialogo.value = false;
    listo.value = true;
  } catch (e) {
    toasts.error(e.message);
    await cargar().catch(() => {});
  } finally {
    enviando.value = false;
  }
};

onMounted(async () => {
  try {
    await cargar();
    document.title = v.value.titulo;
  } catch {
    v.value = null;
  } finally {
    cargando.value = false;
  }
});
</script>
