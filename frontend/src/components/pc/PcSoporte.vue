<template>
  <button type="button" :class="conBarra ? 'bottom-[calc(5rem+env(safe-area-inset-bottom))] md:bottom-4' : 'bottom-[max(1rem,env(safe-area-inset-bottom))]'" class="fixed right-4 z-30 flex size-14 items-center justify-center rounded-full bg-acento text-sobre-acento shadow-lg shadow-black/30 transition hover:bg-acento-fuerte"
    aria-label="Soporte: contáctenos" @click="abrir">
    <PcIcono nombre="support_agent" :tamano="28" />
  </button>

  <PcDialog v-model="abierto" titulo="¿En qué le ayudamos?" descripcion="Elija el tema de su consulta">
    <PcSkeleton v-if="!temas" class="h-40" />
    <template v-else-if="!consulta.tema">
      <div class="mb-4 rounded-2xl border border-borde p-4">
        <PcInput v-model="busqueda" etiqueta="Busque primero en la ayuda" icono="search" ayuda="Por ejemplo: precios, registrar mi parroquia, certificados" />
        <ul v-if="resultados.length" class="mt-2 space-y-1">
          <li v-for="x in resultados" :key="x.id">
            <button type="button" class="inline-flex min-h-9 items-center gap-2 text-left text-sm text-acento hover:underline" @click="articulo = x.id">
              <PcIcono nombre="menu_book" :tamano="18" />{{ x.titulo }}</button>
          </li>
        </ul>
        <p v-else-if="busqueda.trim().length >= 3 && !buscando" class="mt-2 text-sm text-suave">No encontramos artículos: escríbanos por uno de estos temas.</p>
        <RouterLink to="/centro-de-ayuda" class="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-acento" @click="abierto = false">
          <PcIcono nombre="help" :tamano="18" />Ver el centro de ayuda</RouterLink>
      </div>
      <PcEmptyState v-if="!temas.length" icono="support_agent" titulo="Por ahora no hay líneas de soporte" />
      <ul class="space-y-3">
        <li v-for="t in temas" :key="t.id" class="rounded-2xl border border-borde bg-elevada p-4">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="min-w-0 flex-1 font-semibold">{{ t.nombre }}</h3>
            <PcEstadoBadge :texto="t.disponibles.length ? 'Atendiendo ahora' : 'Fuera de horario'" :tono="t.disponibles.length ? 'exito' : 'neutro'" />
          </div>
          <div v-if="t.disponibles.length" class="mt-3 flex flex-wrap gap-2">
            <a v-for="p in t.disponibles" :key="p.celular" :href="whatsapp(p, t)" target="_blank" rel="noopener"
              class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-borde bg-superficie px-3 text-sm font-semibold hover:bg-hover">
              <img src="/img/marca/whatsapp.png" alt="" class="size-5" />{{ p.nombre }}
            </a>
          </div>
          <template v-else>
            <p v-if="t.horarios.length" class="mt-2 text-sm text-suave">Atendemos: {{ horarios(t.horarios) }}.</p>
            <p v-else class="mt-2 text-sm text-suave">Todavía no hay horarios para este tema.</p>
          </template>
          <button type="button" class="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-acento" @click="dejar(t)">
            <PcIcono nombre="mail" :tamano="18" />Dejar mi consulta por escrito</button>
        </li>
      </ul>
    </template>
    <form v-else id="form-consulta" class="space-y-4" @submit.prevent="enviar">
      <p class="text-sm text-suave">Tema: <b>{{ consulta.tema.nombre }}</b>. Le responderemos en el próximo horario de atención.</p>
      <PcInput v-model="consulta.nombre" etiqueta="Nombre completo" autocompletar="name" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="consulta.correo" etiqueta="Correo electrónico" tipo="email" autocompletar="email" requerido />
        <PcInput v-model="consulta.telefono" etiqueta="Celular (opcional)" tipo="tel" autocompletar="tel-national" />
      </div>
      <PcTextarea v-model="consulta.mensaje" etiqueta="Su consulta" :largo="2000" requerido />
      <div class="hidden" aria-hidden="true"><input v-model="consulta.sitio_web" type="text" tabindex="-1" autocomplete="off" /></div>
    </form>
    <template v-if="consulta.tema" #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="consulta.tema = null">Volver</PcBoton>
      <PcBoton tipo="submit" form="form-consulta" :cargando="cargando">Enviar</PcBoton>
    </template>
  </PcDialog>
  <PcAyudaArticulo v-model="articulo" base="/publico/ayuda">Si necesita más ayuda, deje su consulta por escrito o escríbanos por WhatsApp.</PcAyudaArticulo>
</template>

<script setup>
// Botón de soporte del portal: por tema, quién atiende ahora por WhatsApp; fuera de horario, los horarios y la consulta escrita.
import { reactive, ref, watch } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

// Con la barra inferior del portal en el celular, el botón sube para no taparla.
defineProps({ conBarra: { type: Boolean, default: false } });

const DIAS = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const VACIA = { nombre: '', correo: '', telefono: '', mensaje: '', sitio_web: '' };

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const abierto = ref(false);
const temas = ref(null);
const consulta = reactive({ tema: null, ...VACIA });
const busqueda = ref('');
const resultados = ref([]);
const buscando = ref(false);
const articulo = ref(null);

// Antes de escribir, se busca en los artículos públicos; lo que no se encuentra queda para que soporte lo vea.
let espera;
watch(busqueda, (v) => {
  clearTimeout(espera);
  if (v.trim().length < 3) { resultados.value = []; return; }
  buscando.value = true;
  espera = setTimeout(async () => {
    resultados.value = (await api.get(`/publico/ayuda?texto=${encodeURIComponent(v)}&registrar=1`).catch(() => [])).slice(0, 5);
    buscando.value = false;
  }, 800);
});

const abrir = async () => {
  abierto.value = true;
  consulta.tema = null;
  busqueda.value = '';
  temas.value = null;
  temas.value = (await api.get('/publico/soporte').catch((e) => { toasts.error(e.message); return { temas: [] }; })).temas;
};

const whatsapp = (p, t) => `https://wa.me/591${p.celular}?text=${encodeURIComponent(`Hola, ${p.nombre}. Le escribo desde Párroco Control por: ${t.nombre}.`)}`;

// Agrupa los días que comparten el mismo horario: "lunes, martes de 08:00 a 12:00".
const horarios = (lista) => {
  const porHora = new Map();
  lista.forEach((h) => {
    const k = `de ${h.desde} a ${h.hasta}`;
    porHora.set(k, [...(porHora.get(k) ?? []), DIAS[h.dia]]);
  });
  return [...porHora].map(([k, dias]) => `${[...new Set(dias)].join(', ')} ${k}`).join('; ');
};

const limpiar = () => Object.assign(consulta, VACIA);
const dejar = (t) => { limpiar(); consulta.tema = t; };
const enviar = () => ejecutar(async () => {
  const { mensaje } = await api.post('/publico/soporte/consulta', { ...consulta, id_tema: consulta.tema.id, tema: undefined });
  toasts.exito(mensaje);
  abierto.value = false;
});
</script>
