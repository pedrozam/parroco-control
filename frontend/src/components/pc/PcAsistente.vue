<template>
  <!-- ---------------------------------------------------------------- bienvenida y lista de pasos -->
  <PcDialog v-if="a.datos" :model-value="a.bienvenida" :titulo="`Bienvenido, ${a.datos.nombre}`" :descripcion="a.datos.parroquia" ancho="amplio" @update:model-value="cerrarBienvenida">
    <p class="text-sm">
      {{ a.datos.hechos ? 'Sigamos configurando su parroquia.' : 'Para empezar a usar el sistema, configuremos juntos su parroquia.' }}
      Cada paso deja lista una parte para que los módulos funcionen; usted decide cómo queda y puede cambiarlo cuando quiera.
    </p>
    <div class="mt-4">
      <div class="mb-1 flex justify-between text-xs text-suave"><span>{{ a.datos.hechos }} de {{ a.datos.total }} pasos listos</span><span>{{ a.porcentaje }} %</span></div>
      <div class="h-2 overflow-hidden rounded-full bg-hover"><div class="h-full rounded-full bg-acento transition-all" :style="{ width: `${a.porcentaje}%` }" /></div>
    </div>
    <div class="mt-5 space-y-4">
      <section v-for="g in grupos" :key="g.nombre">
        <h3 class="mb-1.5 text-xs font-semibold tracking-wide text-suave uppercase">{{ g.nombre }}</h3>
        <ul class="divide-y divide-borde rounded-xl border border-borde">
          <li v-for="p in g.pasos" :key="p.clave">
            <button type="button" class="flex w-full items-start gap-3 px-3 py-2.5 text-left transition hover:bg-hover" @click="ir(a.comenzar(p.clave))">
              <PcIcono :nombre="p.hecho ? 'check_circle' : 'radio_button_unchecked'" :tamano="22" class="mt-0.5 shrink-0" :class="p.hecho ? 'text-exito' : 'text-suave'" />
              <span class="min-w-0 flex-1">
                <span class="block text-sm font-semibold" :class="p.hecho && 'text-suave line-through decoration-1'">{{ p.titulo }}
                  <span v-if="!p.obligatorio" class="ml-1 text-xs font-normal text-suave no-underline">(opcional)</span></span>
                <span class="block text-xs text-suave">{{ p.descripcion }}</span>
              </span>
              <PcIcono v-if="!p.hecho" nombre="chevron_right" :tamano="20" class="mt-0.5 shrink-0 text-suave" />
            </button>
          </li>
        </ul>
      </section>
    </div>
    <template #pie>
      <PcBoton variante="secundario" class="sm:mr-auto" icono="schedule" :cargando="posponiendo" @click="posponer">Continuaré luego</PcBoton>
      <PcBoton v-if="a.hayPendientes" icono="arrow_forward" @click="ir(a.comenzar())">{{ a.datos.hechos ? 'Continuar' : 'Comencemos' }}</PcBoton>
      <PcBoton v-else icono="check" @click="a.bienvenida = false">Cerrar</PcBoton>
    </template>
  </PcDialog>

  <!-- ---------------------------------------------------------------- barra de la guía mientras configura -->
  <div v-if="a.paso" class="animate-fade-in-up animate-duration-200 fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 px-3 print:hidden" role="region" aria-label="Guía de configuración">
    <div class="mx-auto flex max-w-3xl flex-col gap-3 rounded-2xl border border-acento/50 bg-superficie p-4 shadow-xl sm:flex-row sm:items-center">
      <div class="min-w-0 flex-1">
        <p class="text-xs font-semibold tracking-wide text-acento uppercase">Configuración · paso {{ a.numero }} de {{ a.datos.total }}</p>
        <p class="font-semibold">{{ a.paso.titulo }}</p>
        <p class="text-sm text-suave">{{ a.paso.descripcion }}</p>
        <p v-if="falta" class="mt-1 text-sm text-alerta" role="status">Todavía no está hecho. Complételo aquí o sáltelo y vuelva después.</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <PcBoton :cargando="comprobando" icono="check" @click="comprobar">Ya lo hice</PcBoton>
        <PcBoton variante="secundario" @click="ir(a.saltar())">Saltar</PcBoton>
        <button type="button" class="flex size-11 items-center justify-center rounded-xl text-suave hover:bg-hover" aria-label="Ver todos los pasos" title="Ver todos los pasos" @click="a.continuar()"><PcIcono nombre="checklist" /></button>
        <button type="button" class="flex size-11 items-center justify-center rounded-xl text-suave hover:bg-hover" aria-label="Salir de la guía" title="Salir de la guía" @click="a.detener()"><PcIcono nombre="close" /></button>
      </div>
    </div>
  </div>

  <!-- ---------------------------------------------------------------- todo listo -->
  <PcDialog v-model="a.final" titulo="¡Su parroquia está configurada!">
    <p class="text-sm">Completó los pasos de configuración. Puede cambiar cualquiera de estos datos cuando quiera desde su módulo o desde Configuración.</p>
    <template #pie><PcBoton icono="home" @click="terminar">Ir al inicio</PcBoton></template>
  </PcDialog>
</template>

<script setup>
// Asistente de configuración del párroco: bienvenida con los pasos agrupados por módulo, barra que lo acompaña en cada
// página mientras configura, y aviso final. El avance lo calcula la base mirando los datos.
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useModulos } from '@/composables/useModulos';
import { useAsistente } from '@/stores/asistente';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const a = useAsistente();
const sesion = useSesion();
const router = useRouter();
const toasts = useToasts();
const { moduloDe } = useModulos();
const posponiendo = ref(false);
const comprobando = ref(false);
const falta = ref(false);

// Pasos agrupados por el módulo al que pertenece su página; lo que no es de un módulo va en Configuración.
const grupos = computed(() => {
  const lista = [];
  for (const p of a.pasos) {
    const nombre = moduloDe(p.ruta)?.nombre ?? 'Configuración';
    let g = lista.find((x) => x.nombre === nombre);
    if (!g) { g = { nombre, pasos: [] }; lista.push(g); }
    g.pasos.push(p);
  }
  return lista;
});

const ir = (ruta) => { falta.value = false; if (ruta) router.push(ruta); };
const comprobar = async () => {
  comprobando.value = true;
  try {
    const titulo = a.paso?.titulo;
    const r = await a.comprobar();
    falta.value = !r.hecho;
    if (r.hecho) { toasts.exito(`${titulo}: listo`); ir(r.ruta); }
  } finally {
    comprobando.value = false;
  }
};
const posponer = async () => {
  posponiendo.value = true;
  try { await a.posponer(); toasts.exito('Puede continuar cuando quiera desde el menú: Continuar configuración'); } finally { posponiendo.value = false; }
};
// Cerrar la bienvenida con la X no la pospone: vuelve a abrirse en la próxima sesión.
const cerrarBienvenida = (v) => { a.bienvenida = v; };
const terminar = () => { a.final = false; router.push('/inicio'); };

watch(() => sesion.idParroquia, () => a.cargar(), { immediate: true });
</script>
