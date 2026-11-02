<template>
  <div class="min-h-dvh overflow-x-clip">
    <header class="sticky top-0 z-30 border-b border-borde bg-fondo/85 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div class="mx-auto flex min-h-16 max-w-6xl items-center gap-2 px-4 sm:px-6">
        <a href="#inicio" class="mr-auto" aria-label="Párroco Control, inicio"><PcLogo /></a>
        <nav class="hidden items-center gap-1 md:flex" aria-label="Secciones">
          <a v-for="s in secciones" :key="s.id" :href="`#${s.id}`" class="rounded-lg px-3 py-2 text-sm font-medium text-suave transition hover:text-texto">{{ s.nombre }}</a>
        </nav>
        <PcThemeToggle />
        <RouterLink :to="sesion.usuario ? '/inicio' : '/login'" class="inline-flex min-h-11 items-center gap-2 rounded-xl bg-acento px-4 text-sm font-semibold text-sobre-acento transition hover:bg-acento-fuerte">
          {{ sesion.usuario ? 'Ir al sistema' : 'Ingresar' }}
        </RouterLink>
      </div>
    </header>

    <main>
      <section id="inicio" class="relative isolate overflow-hidden">
        <img src="/img/portal/parroquia-plaza.webp" alt="Patio y templo de una parroquia en La Paz" class="absolute inset-0 -z-20 size-full object-cover" fetchpriority="high" />
        <div class="absolute inset-0 -z-10 bg-linear-to-r from-black/90 via-black/75 to-black/35" />
        <div class="mx-auto flex min-h-[78dvh] max-w-6xl flex-col justify-center px-4 py-20 text-[#eeeae4] sm:px-6">
          <p class="animate-fade-in-up animate-duration-300 mb-3 text-sm font-semibold tracking-wide text-[#e8c98c] uppercase">Hecho en Bolivia para parroquias católicas</p>
          <h1 class="animate-fade-in-up animate-duration-300 max-w-2xl text-4xl leading-tight font-semibold sm:text-6xl">La vida de tu parroquia, en orden y al alcance de la mano</h1>
          <p class="animate-fade-in-up animate-duration-300 mt-5 max-w-xl text-lg text-[#d7d1c8]">Sacramentos, misas, contabilidad y comunidad en un solo lugar, desde el celular o la computadora, con los datos de tus feligreses protegidos.</p>
          <div class="animate-fade-in-up animate-duration-300 mt-8 flex flex-col gap-3 sm:flex-row">
            <a href="#contacto" class="inline-flex min-h-12 items-center justify-center rounded-xl bg-[#d9b36c] px-6 font-semibold text-[#1a1408] transition hover:bg-[#e8c98c]">Quiero conocerlo</a>
            <a href="#planes" class="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/30 px-6 font-semibold transition hover:bg-white/10">Ver planes</a>
          </div>
        </div>
      </section>

      <section class="border-b border-borde bg-superficie">
        <div class="mx-auto grid max-w-6xl gap-px px-4 py-10 sm:grid-cols-3 sm:px-6">
          <div v-for="b in beneficios" :key="b.titulo" class="p-4">
            <PcIcono :nombre="b.icono" :tamano="28" class="text-acento" />
            <h2 class="mt-3 text-lg font-semibold">{{ b.titulo }}</h2>
            <p class="mt-1 text-sm text-suave">{{ b.texto }}</p>
          </div>
        </div>
      </section>

      <section id="modulos" class="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6 sm:py-20">
        <PcPageHeader titulo="Todo lo que administra una parroquia" descripcion="Estamos construyendo Párroco Control por etapas. Así va cada parte." />
        <div v-if="!portal" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><PcSkeleton v-for="n in 6" :key="n" class="h-72" /></div>
        <div v-else class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <article v-for="m in portal.modulos" :key="m.titulo" class="flex flex-col overflow-hidden rounded-2xl border border-borde bg-superficie">
            <img v-if="m.imagen" :src="`/img/portal/${m.imagen}.webp`" alt="" class="aspect-video w-full object-cover" loading="lazy" />
            <div v-else class="flex aspect-video items-center justify-center bg-acento/10 text-acento"><PcIcono :nombre="m.icono" :tamano="56" /></div>
            <div class="flex flex-1 flex-col p-5">
              <PcEstadoBadge class="self-start" :texto="estados[m.estado].texto" :tono="estados[m.estado].tono" />
              <h3 class="mt-3 text-xl font-semibold">{{ m.titulo }}</h3>
              <p class="mt-1 text-sm text-suave">{{ m.descripcion }}</p>
            </div>
          </article>
        </div>
      </section>

      <section id="seguridad" class="scroll-mt-20 border-y border-borde bg-superficie">
        <div class="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2">
          <img src="/img/portal/parroquia-fachada.webp" alt="Fachada de un templo con una gran cruz blanca" class="aspect-4/3 w-full rounded-2xl object-cover" loading="lazy" />
          <div>
            <h2 class="text-3xl font-semibold">Los datos de tus fieles, bien cuidados</h2>
            <p class="mt-3 text-suave">Una partida sacramental guarda información sensible que la parroquia custodia por generaciones.</p>
            <ul class="mt-6 space-y-4">
              <li v-for="s in seguridad" :key="s.titulo" class="flex gap-3">
                <PcIcono :nombre="s.icono" :tamano="24" class="shrink-0 text-acento" />
                <span><b class="block font-semibold">{{ s.titulo }}</b><span class="text-sm text-suave">{{ s.texto }}</span></span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section class="mx-auto max-w-6xl px-4 pt-16 sm:px-6 sm:pt-20" aria-labelledby="galeria">
        <h2 id="galeria" class="text-3xl font-semibold">Cada comunidad tiene su historia</h2>
        <p class="mt-2 text-suave">Templos, capillas y altares que guardan generaciones de fe.</p>
        <div class="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-3">
          <img src="/img/portal/galeria-1.webp" alt="Iglesia celeste con torre entre montañas verdes" class="row-span-2 size-full rounded-2xl object-cover" loading="lazy" />
          <img v-for="f in galeria" :key="f.src" :src="`/img/portal/${f.src}.webp`" :alt="f.alt" class="aspect-4/3 w-full rounded-2xl object-cover" loading="lazy" />
        </div>
      </section>

      <section id="planes" class="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6 sm:py-20">
        <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <PcPageHeader class="mb-0!" titulo="Planes" descripcion="La suscripción es del párroco y lo acompaña si cambia de parroquia." />
          <div class="inline-flex self-start rounded-xl border border-borde bg-superficie p-1" role="group" aria-label="Período de pago">
            <button v-for="p in periodos" :key="p.id" type="button" class="min-h-10 rounded-lg px-4 text-sm font-semibold transition" :class="periodo === p.id ? 'bg-acento text-sobre-acento' : 'text-suave'" :aria-pressed="periodo === p.id" @click="periodo = p.id">{{ p.nombre }}</button>
          </div>
        </div>
        <div class="mt-8 grid gap-4 lg:grid-cols-3">
          <template v-if="portal">
            <article v-for="(p, i) in portal.planes" :key="p.id" class="flex flex-col rounded-2xl border bg-superficie p-6" :class="i === 1 ? 'border-acento' : 'border-borde'">
              <h3 class="text-xl font-semibold">{{ p.nombre }}</h3>
              <p class="mt-4">
                <span class="font-titulo text-4xl font-semibold">Bs {{ entero(periodo === 'mes' ? p.precio_mensual : p.precio_anual) }}</span>
                <span class="text-suave"> / {{ periodo === 'mes' ? 'mes' : 'año' }}</span>
              </p>
              <p class="mt-1 min-h-5 text-sm text-exito">{{ periodo === 'anio' ? `Ahorras Bs ${entero(p.ahorro)} al año` : '' }}</p>
              <ul class="mt-5 flex-1 space-y-2.5 text-sm">
                <li v-for="d in detalle(p)" :key="d" class="flex gap-2"><PcIcono nombre="check" :tamano="18" class="text-acento" />{{ d }}</li>
              </ul>
              <a href="#contacto" class="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl border border-borde bg-elevada text-sm font-semibold transition hover:bg-hover" @click="elegirPlan(p.id)">Me interesa</a>
            </article>
          </template>
          <template v-else><PcSkeleton v-for="n in 3" :key="n" class="h-80" /></template>
        </div>

        <details class="mt-8 rounded-2xl border border-borde bg-superficie p-5">
          <summary class="cursor-pointer font-semibold">Servicios adicionales</summary>
          <ul class="mt-4 divide-y divide-borde text-sm">
            <li v-for="s in portal?.servicios ?? []" :key="s.nombre + s.criterio" class="flex items-start justify-between gap-4 py-3">
              <span><b class="block font-medium">{{ s.nombre }}</b><span class="text-suave">{{ [s.criterio, s.detalle].filter(Boolean).join('. ') }}</span></span>
              <span class="shrink-0 font-semibold">{{ s.precio === null ? 'A cotizar' : `Bs ${monto(s.precio)}` }}</span>
            </li>
          </ul>
        </details>
      </section>

      <section id="contacto" class="scroll-mt-20 border-t border-borde bg-superficie">
        <div class="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2">
          <div>
            <h2 class="text-3xl font-semibold">Conversemos sobre tu parroquia</h2>
            <p class="mt-3 text-suave">Déjanos tus datos y te mostramos el sistema. Buscamos a las primeras parroquias de La Paz para acompañarlas desde el inicio.</p>
            <a
              v-if="config.whatsapp"
              :href="`https://wa.me/${config.whatsapp}`"
              target="_blank"
              rel="noopener"
              class="mt-6 inline-flex min-h-12 items-center gap-3 rounded-xl border border-borde bg-elevada px-4 font-semibold transition hover:bg-hover"
            >
              <img src="/img/marca/whatsapp.png" alt="" class="size-6" />
              WhatsApp {{ config.telefono }}
            </a>
          </div>
          <form class="space-y-4" @submit.prevent="enviar">
            <PcInput v-model="form.nombre" etiqueta="Nombre completo" autocompletar="name" requerido />
            <PcInput v-model="form.parroquia" etiqueta="Parroquia" />
            <div class="grid gap-4 sm:grid-cols-2">
              <PcInput v-model="form.correo" etiqueta="Correo electrónico" tipo="email" modo-entrada="email" autocompletar="email" requerido />
              <PcInput v-model="form.telefono" etiqueta="Celular" tipo="tel" modo-entrada="tel" autocompletar="tel" />
            </div>
            <PcSelect v-model="form.id_plan" etiqueta="Plan de interés" :opciones="opcionesPlan" ayuda="Elija un plan (opcional)" />
            <label class="block">
              <span class="mb-1.5 block text-sm font-medium text-suave">Mensaje</span>
              <textarea v-model="form.mensaje" rows="3" maxlength="2000" class="w-full rounded-xl border border-borde bg-elevada px-3 py-2.5 text-base text-texto outline-none focus:border-acento sm:text-sm" />
            </label>
            <div class="hidden" aria-hidden="true"><input v-model="form.sitio_web" type="text" tabindex="-1" autocomplete="off" /></div>
            <PcBoton tipo="submit" bloque :cargando="cargando">Enviar</PcBoton>
          </form>
        </div>
      </section>
    </main>

    <footer class="border-t border-borde px-4 py-8 text-sm text-suave sm:px-6">
      <div class="mx-auto flex max-w-6xl flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
        <div>
          <PcLogo />
          <p class="mt-2">© {{ anio }} PyM Systems. La Paz, Bolivia.</p>
        </div>
        <button type="button" class="flex items-center gap-3 rounded-xl p-2 text-left transition hover:bg-hover" @click="proyecto = true">
          <span class="flex h-8 w-12 shrink-0 flex-col overflow-hidden rounded shadow" aria-hidden="true">
            <span class="flex-1 bg-[#d52b1e]" /><span class="flex-1 bg-[#f9e300]" /><span class="flex-1 bg-[#007934]" />
          </span>
          <span>
            <span class="block text-lg text-texto">Hecho en Bolivia <small class="text-xs font-semibold">BO</small></span>
            <span class="flex items-center gap-1">De Bolivia para el mundo con <PcIcono nombre="favorite" :tamano="16" class="text-[#ff5c8a]" style="font-variation-settings: 'FILL' 1" /></span>
          </span>
        </button>
      </div>
    </footer>

    <PcDialog v-model="proyecto" :titulo="config.proyecto_titulo ?? 'Hecho en Bolivia'">
      <p class="leading-relaxed text-suave">{{ config.proyecto_texto }}</p>
      <template #pie><PcBoton @click="proyecto = false">Entendido</PcBoton></template>
    </PcDialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const secciones = [
  { id: 'modulos', nombre: 'Módulos' },
  { id: 'seguridad', nombre: 'Seguridad' },
  { id: 'planes', nombre: 'Planes' },
  { id: 'contacto', nombre: 'Contacto' },
];

const beneficios = [
  { icono: 'schedule', titulo: 'Menos tiempo en papeleo', texto: 'Cada persona entra y encuentra directo lo que le toca hacer.' },
  { icono: 'search', titulo: 'Encuentra cualquier registro', texto: 'Pensado para ubicar una partida aunque el fiel no recuerde la fecha exacta.' },
  { icono: 'smartphone', titulo: 'Desde el celular', texto: 'Diseñado primero para el teléfono y también para la computadora.' },
];

const seguridad = [
  { icono: 'lock', titulo: 'Cifrado por parroquia', texto: 'Nombres, apellidos y documentos se guardan cifrados, con una clave propia de cada parroquia.' },
  { icono: 'key', titulo: 'Clave bajo control del párroco', texto: 'Puede renovarla cuando lo necesite y el sistema recifra todo automáticamente.' },
  { icono: 'admin_panel_settings', titulo: 'Cada quien ve lo suyo', texto: 'Permisos por perfil, aislamiento entre parroquias y registro de las acciones.' },
];

const galeria = [
  { src: 'galeria-2', alt: 'Templo colonial de piedra bajo un cielo azul' },
  { src: 'galeria-3', alt: 'Fachada de un templo iluminada de noche' },
  { src: 'galeria-4', alt: 'Iglesia blanca de campanario alto entre árboles de otoño' },
  { src: 'galeria-5', alt: 'Retablo dorado en el interior de un templo' },
];

const estados = {
  DISPONIBLE: { texto: 'Disponible', tono: 'exito' },
  EN_DESARROLLO: { texto: 'En desarrollo', tono: 'info' },
  PLANIFICADO: { texto: 'Planificado', tono: 'neutro' },
};

const periodos = [{ id: 'mes', nombre: 'Mensual' }, { id: 'anio', nombre: 'Anual' }];

const sesion = useSesion();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();

const portal = ref(null);
const periodo = ref('mes');
const anio = new Date().getFullYear();
const VACIO = { nombre: '', parroquia: '', correo: '', telefono: '', id_plan: null, mensaje: '', sitio_web: '' };
const form = reactive({ ...VACIO });

const proyecto = ref(false);

const config = computed(() => portal.value?.configuracion ?? {});
const opcionesPlan = computed(() => portal.value?.planes ?? []);

const entero = (v) => Number(v).toLocaleString('es-BO');
const monto = (v) => Number(v).toLocaleString('es-BO', { minimumFractionDigits: Number.isInteger(Number(v)) ? 0 : 2 });

const limite = (n, uno, varios) => (n === null ? `${varios} ilimitados` : `${n} ${n === 1 ? uno : varios}`);

const detalle = (p) => [
  limite(p.limite_templos, 'templo', 'templos'),
  limite(p.limite_capillas, 'capilla', 'capillas'),
  limite(p.limite_usuarios, 'usuario', 'usuarios'),
  p.incluye,
];

const elegirPlan = (id) => {
  form.id_plan = id;
};

const enviar = () => ejecutar(async () => {
  const { mensaje } = await api.post('/publico/contacto', { ...form });
  toasts.exito(mensaje);
  Object.assign(form, VACIO);
});

onMounted(async () => {
  try {
    portal.value = await api.get('/publico/portal');
  } catch (e) {
    toasts.error(e.message);
  }
});
</script>
