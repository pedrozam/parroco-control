<template>
  <div class="min-h-dvh overflow-x-clip">
    <header class="sticky top-0 z-30 border-b border-borde bg-fondo/85 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div class="mx-auto flex min-h-16 max-w-4xl items-center gap-2 px-4 sm:px-6">
        <RouterLink to="/" class="mr-auto" aria-label="Párroco Control, inicio"><PcLogo /></RouterLink>
        <PcThemeToggle />
      </div>
    </header>

    <main class="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <PcSkeleton v-if="cargando" class="h-96" />
      <PcEmptyState v-else-if="!d" icono="info" titulo="Esta página no está disponible">
        <RouterLink to="/" class="font-semibold text-acento">Volver al inicio</RouterLink>
      </PcEmptyState>
      <article v-else>
        <p class="text-sm font-semibold tracking-wide text-acento uppercase">Quiénes somos</p>
        <h1 class="mt-1 font-titulo text-3xl font-semibold text-balance sm:text-4xl">{{ d.titulo }}</h1>
        <p class="mt-4 text-lg text-pretty text-suave">{{ d.resumen }}</p>

        <nav v-if="d.secciones.length > 2" class="mt-6 rounded-2xl border border-borde bg-superficie p-4 text-sm" aria-label="En esta página">
          <p class="mb-2 font-semibold">En esta página</p>
          <ol class="grid gap-1 sm:grid-cols-2">
            <li v-for="(s, i) in d.secciones" :key="i"><a :href="`#s${i}`" class="inline-flex min-h-9 items-center text-acento hover:underline">{{ s.titulo }}</a></li>
            <li v-if="d.canones?.length"><a href="#canones" class="inline-flex min-h-9 items-center text-acento hover:underline">Del canon al sistema</a></li>
          </ol>
        </nav>

        <section v-for="(s, i) in d.secciones" :id="`s${i}`" :key="i" class="mt-10 scroll-mt-20">
          <h2 class="font-titulo text-2xl font-semibold">{{ s.titulo }}</h2>
          <p v-for="(parrafo, k) in parrafos(s.texto)" :key="k" class="mt-3 leading-relaxed text-pretty">{{ parrafo }}</p>
        </section>

        <section v-if="d.canones?.length" id="canones" class="mt-10 scroll-mt-20">
          <h2 class="font-titulo text-2xl font-semibold">Del canon al sistema</h2>
          <p class="mt-2 text-suave">Cada función responde a una exigencia del Código de Derecho Canónico. Así se refleja en Párroco Control:</p>
          <!-- En el celular, tarjetas; desde tableta, tabla. -->
          <ul class="mt-4 space-y-3 sm:hidden">
            <li v-for="c in d.canones" :key="c.canon" class="rounded-2xl border border-borde bg-superficie p-3 text-sm">
              <p class="font-semibold text-acento">Can. {{ c.canon }}</p>
              <p class="mt-1">{{ c.exigencia }}</p>
              <p class="mt-1 text-suave">{{ c.respuesta }}</p>
            </li>
          </ul>
          <div class="mt-4 hidden overflow-hidden rounded-2xl border border-borde sm:block">
            <table class="w-full text-left text-sm">
              <thead class="bg-elevada"><tr><th scope="col" class="px-3 py-2 font-semibold">Canon</th><th scope="col" class="px-3 py-2 font-semibold">Lo que exige</th><th scope="col" class="px-3 py-2 font-semibold">Cómo lo cumple el sistema</th></tr></thead>
              <tbody>
                <tr v-for="c in d.canones" :key="c.canon" class="border-t border-borde"><td class="px-3 py-2 font-medium whitespace-nowrap text-acento">{{ c.canon }}</td><td class="px-3 py-2">{{ c.exigencia }}</td><td class="px-3 py-2 text-suave">{{ c.respuesta }}</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <p v-if="d.fuentes" class="mt-10 border-t border-borde pt-4 text-sm text-suave"><b class="text-texto">Fuentes.</b> {{ d.fuentes }}</p>

        <div class="mt-10 flex flex-wrap gap-3">
          <RouterLink to="/#solicitud" class="inline-flex min-h-12 items-center gap-2 rounded-xl bg-acento px-5 font-semibold text-sobre-acento hover:bg-acento-fuerte">Solicitar acceso</RouterLink>
          <RouterLink to="/#planes" class="inline-flex min-h-12 items-center gap-2 rounded-xl border border-borde px-5 font-semibold hover:bg-hover">Ver planes</RouterLink>
        </div>
      </article>
    </main>

    <footer class="border-t border-borde px-4 py-6 text-sm text-suave sm:px-6">
      <div class="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3">
        <span>© {{ new Date().getFullYear() }} Párroco Control</span>
        <PcRedesSociales v-if="d?.redes?.length" :redes="d.redes" titulo="Redes sociales de Párroco Control" />
        <RouterLink to="/" class="font-medium text-acento">Volver al inicio</RouterLink>
      </div>
    </footer>
  </div>
</template>

<script setup>
// Qué es Párroco Control: el texto que la empresa edita en Sistema > Portal, con la tabla de cánones.
import { onMounted, ref } from 'vue';
import { api } from '@/services/api';

const d = ref(null);
const cargando = ref(true);
const parrafos = (t) => String(t ?? '').split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);

onMounted(async () => {
  d.value = await api.get('/publico/quienes-somos').catch(() => null);
  cargando.value = false;
  document.title = 'Qué es Párroco Control';
});
</script>
