<template>
  <!-- Pantalla completa (se abre desde la barra inferior): mosaicos grandes, fáciles de tocar. -->
  <nav class="space-y-6" aria-label="Menú principal">
    <!-- ---------------------------------------------------------------- buscador -->
    <div role="search">
      <PcInput v-model="texto" etiqueta="¿Qué quiere hacer?" icono="search" ayuda="Por ejemplo: bautizo, cobrar, intención, colecta" />
    </div>
    <template v-if="buscando">
      <p v-if="!resultados.length" class="text-sm text-suave">No encontramos opciones con «{{ texto }}» entre las que tiene habilitadas.</p>
      <section v-for="g in resultados" :key="g.clave">
        <h2 class="mb-2 flex items-center gap-2 text-xs font-semibold tracking-wide text-suave uppercase"><PcIcono :nombre="g.icono" :tamano="16" />{{ g.titulo }}</h2>
        <ul class="grid gap-2 sm:grid-cols-2">
          <li v-for="o in g.opciones" :key="o.nro_menu">
            <RouterLink :to="o.ruta" class="flex min-h-14 items-center gap-3 rounded-2xl border border-borde bg-superficie p-3 text-sm transition hover:border-acento hover:bg-hover"
                        @click="irA(g, o)">
              <PcIcono :nombre="o.icono" :tamano="24" class="shrink-0 text-acento" />
              <span class="min-w-0 flex-1"><span class="block font-semibold">{{ o.nombre }}</span>
                <span v-if="o.seccion || g.otro" class="block text-xs text-suave">{{ [g.otro ? `Cambia a ${g.titulo}` : null, o.seccion].filter(Boolean).join(' · ') }}</span></span>
              <PcIcono v-if="g.otro" nombre="swap_horiz" :tamano="18" class="shrink-0 text-suave" />
            </RouterLink>
          </li>
        </ul>
      </section>
    </template>

    <!-- ---------------------------------------------------------------- elegir módulo -->
    <template v-else-if="eligiendo">
      <div>
        <h2 class="font-titulo text-xl font-semibold">¿En qué módulo va a trabajar?</h2>
        <p class="text-sm text-suave">El menú y la barra de abajo muestran sólo las opciones del módulo elegido. Puede cambiarlo cuando quiera desde el menú.</p>
      </div>
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" role="radiogroup" aria-label="Módulos">
        <button v-for="m in modulos" :key="m.nro_menu" type="button" role="radio" :aria-checked="actual?.nro_menu === m.nro_menu"
                class="flex min-h-28 flex-col items-start justify-between gap-2 rounded-2xl border p-3 text-left transition hover:bg-hover"
                :class="actual?.nro_menu === m.nro_menu ? 'border-acento bg-acento/10' : 'border-borde bg-superficie'" @click="$emit('elegir-modulo', m.nro_menu, true)">
          <span class="flex size-12 items-center justify-center rounded-xl bg-acento/15 text-acento"><PcIcono :nombre="m.icono" :tamano="28" /></span>
          <span><span class="block font-semibold">{{ m.nombre }}</span><span class="block text-xs text-suave">{{ m.hijos.length === 1 ? '1 opción' : `${m.hijos.length} opciones` }}</span></span>
        </button>
      </div>
      <div v-if="actual" class="flex justify-end"><PcBoton variante="secundario" icono="arrow_back" @click="$emit('ver-opciones')">Volver a {{ actual.nombre }}</PcBoton></div>
    </template>

    <!-- ---------------------------------------------------------------- opciones del módulo -->
    <template v-else>
      <div v-if="actual" class="flex flex-wrap items-center gap-3 rounded-2xl border border-acento/40 bg-acento/5 p-3">
        <span class="flex size-12 shrink-0 items-center justify-center rounded-xl bg-acento text-sobre-acento"><PcIcono :nombre="actual.icono" :tamano="28" /></span>
        <span class="min-w-0 flex-1"><span class="block text-xs text-suave">Módulo</span><span class="block truncate font-titulo text-lg font-semibold">{{ actual.nombre }}</span></span>
        <PcBoton v-if="varios" variante="secundario" icono="swap_horiz" @click="$emit('cambiar-modulo')">Cambiar de módulo</PcBoton>
      </div>
      <div v-if="actual?.opciones.length" class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <RouterLink v-for="h in actual.opciones" :key="h.nro_menu" :to="h.ruta" :class="mosaico" active-class="!border-acento !text-acento" @click="$emit('elegir')">
          <PcIcono :nombre="h.icono" :tamano="28" class="text-acento" />{{ h.nombre }}
        </RouterLink>
      </div>
      <section v-for="s in actual?.secciones ?? []" :key="s.nro_menu">
        <h2 class="mb-2 flex items-center gap-2 text-xs font-semibold tracking-wide text-suave uppercase"><PcIcono :nombre="s.icono" :tamano="16" />{{ s.nombre }}</h2>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <RouterLink v-for="h in s.hijos" :key="h.nro_menu" :to="h.ruta" :class="mosaico" active-class="!border-acento !text-acento" @click="$emit('elegir')">
            <PcIcono :nombre="h.icono" :tamano="28" class="text-acento" />{{ h.nombre }}
          </RouterLink>
        </div>
      </section>

      <!-- Asistente de configuración del párroco, mientras le falte algo. -->
      <button v-if="asistente.hayPendientes" type="button" class="flex w-full items-center gap-3 rounded-2xl border border-acento/40 bg-acento/5 p-4 text-left transition hover:bg-acento/10"
              @click="asistente.continuar(); $emit('elegir')">
        <PcIcono nombre="checklist" :tamano="28" class="shrink-0 text-acento" />
        <span class="min-w-0 flex-1"><span class="block font-semibold">Continuar configuración</span>
          <span class="block text-sm text-suave">{{ asistente.datos.hechos }} de {{ asistente.datos.total }} pasos listos</span></span>
        <PcIcono nombre="chevron_right" class="text-suave" />
      </button>

      <section v-if="sueltos.length" class="border-t border-borde pt-4">
        <h2 class="mb-2 text-xs font-semibold tracking-wide text-suave uppercase">General</h2>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <RouterLink v-for="m in sueltos" :key="m.nro_menu" :to="m.ruta" :class="mosaico" active-class="!border-acento !text-acento" @click="$emit('elegir')">
            <PcIcono :nombre="m.icono" :tamano="28" class="text-acento" />{{ m.nombre }}
          </RouterLink>
        </div>
      </section>
      <section v-for="g in ayuda" :key="g.nro_menu">
        <h2 class="mb-2 text-xs font-semibold tracking-wide text-suave uppercase">{{ g.nombre }}</h2>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <RouterLink v-for="h in g.hijos" :key="h.nro_menu" :to="h.ruta" :class="mosaico" active-class="!border-acento !text-acento" @click="$emit('elegir')">
            <PcIcono :nombre="h.icono" :tamano="28" class="text-acento" />{{ h.nombre }}
          </RouterLink>
        </div>
      </section>
      <div class="flex justify-end border-t border-borde pt-4">
        <PcBoton variante="secundario" icono="tune" @click="$emit('personalizar')">Personalizar la barra de accesos</PcBoton>
      </div>
    </template>
  </nav>
</template>

<script setup>
// El árbol del menú llega armado por módulos desde useModulos (los datos vienen de workflow.f_menu_usuario, que ya trae
// sólo lo que el perfil tiene habilitado).
import { computed, ref } from 'vue';
import { useAsistente } from '@/stores/asistente';

const asistente = useAsistente();

const props = defineProps({
  modulos: { type: Array, default: () => [] },
  actual: { type: Object, default: null },
  varios: { type: Boolean, default: false },
  sueltos: { type: Array, default: () => [] },
  ayuda: { type: Array, default: () => [] },
  eligiendo: { type: Boolean, default: false },
});
const emit = defineEmits(['elegir', 'elegir-modulo', 'cambiar-modulo', 'ver-opciones', 'personalizar']);

// Buscador: primero lo del módulo en que se trabaja, después lo general y al final lo de los otros módulos. Busca en el
// nombre de la opción, su sección, el módulo y sus palabras clave, sin importar tildes ni mayúsculas.
const texto = ref('');
const normal = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const palabras = computed(() => normal(texto.value).split(/\s+/).filter((p) => p.length > 1));
const buscando = computed(() => palabras.value.length > 0);
const coincide = (o, m) => {
  const donde = normal([o.nombre, o.descripcion, o.seccion, m?.nombre].join(' '));
  return palabras.value.every((p) => donde.includes(p));
};
const opcionesDe = (m) => [...(m.opciones ?? []), ...(m.secciones ?? []).flatMap((s) => s.hijos.map((h) => ({ ...h, seccion: s.nombre })))];
const resultados = computed(() => {
  if (!buscando.value) return [];
  const grupo = (m, extra) => ({ clave: m.nro_menu, titulo: m.nombre, icono: m.icono, modulo: m.nro_menu, opciones: opcionesDe(m).filter((o) => coincide(o, m)), ...extra });
  const lista = [];
  if (props.actual) lista.push(grupo(props.actual, { titulo: `En ${props.actual.nombre}` }));
  lista.push({ clave: 'general', titulo: 'General', icono: 'apps', opciones: props.sueltos.filter((o) => coincide(o)) });
  props.ayuda.forEach((g) => lista.push(grupo(g, { modulo: null })));
  props.modulos.filter((m) => m.nro_menu !== props.actual?.nro_menu).forEach((m) => lista.push(grupo(m, { otro: true })));
  return lista.filter((g) => g.opciones.length);
});
// Una opción de otro módulo pasa a ese módulo antes de abrirse.
const irA = (g, o) => {
  if (g.otro) emit('elegir-modulo', g.modulo);
  texto.value = '';
  emit('elegir', o);
};

const mosaico = 'flex min-h-24 flex-col items-start justify-between gap-2 rounded-2xl border border-borde bg-superficie p-3 text-sm font-semibold transition hover:bg-hover';
</script>
