<template>
  <!-- Afiche para imprimir de la página pública de una parroquia (hoja carta). La barra de arriba no se imprime. -->
  <div class="min-h-dvh bg-gray-200 py-6 print:bg-white print:p-0">
    <div class="mx-auto mb-4 flex max-w-[215.9mm] flex-wrap items-center gap-2 px-4 print:hidden">
      <PcBoton variante="secundario" icono="arrow_back" @click="volver">Volver</PcBoton>
      <p class="min-w-0 flex-1 text-sm text-gray-700">Hoja carta vertical. Al imprimir, elija «Sin márgenes» o márgenes mínimos y active «Gráficos de fondo».</p>
      <PcBoton icono="print" :deshabilitado="!d" @click="imprimir">Imprimir</PcBoton>
    </div>

    <p v-if="error" class="mx-auto max-w-md rounded-xl bg-white p-6 text-center text-gray-800 print:hidden">{{ error }}</p>
    <PcSkeleton v-else-if="!d" class="mx-auto h-[279.4mm] w-[215.9mm] max-w-full" />

    <article v-else class="afiche mx-auto flex h-[279.4mm] w-[215.9mm] flex-col overflow-hidden bg-white text-gray-900 shadow-xl print:shadow-none">
      <!-- Portada: foto de la parroquia, logotipo y nombre. -->
      <header class="relative flex h-[92mm] shrink-0 flex-col justify-end p-[12mm] text-white">
        <img :src="d.foto ?? '/img/portal/parroquia-fachada.webp'" alt="" class="absolute inset-0 size-full object-cover" />
        <div class="absolute inset-0 bg-linear-to-t from-black/85 via-black/45 to-black/10" />
        <div class="relative flex items-end gap-[6mm]">
          <div v-if="d.logo" class="flex size-[26mm] shrink-0 items-center justify-center rounded-2xl bg-white p-[2.5mm] shadow-lg">
            <img :src="d.logo" alt="" class="max-h-full max-w-full object-contain" />
          </div>
          <div class="min-w-0">
            <p class="text-[11pt] font-medium tracking-[0.2em] text-white/80 uppercase">Visite nuestra página</p>
            <h1 class="font-titulo text-[30pt] leading-tight font-semibold">{{ d.nombre }}</h1>
          </div>
        </div>
      </header>

      <div class="grid min-h-0 flex-1 grid-cols-[1fr_68mm] gap-[9mm] px-[12mm] pt-[9mm]">
        <!-- Horarios y lo que se puede hacer en la página. -->
        <div class="min-w-0">
          <h2 class="flex items-center gap-2 text-[15pt] font-semibold"><PcIcono nombre="schedule" :tamano="22" class="text-teal-700" />Horarios de misa</h2>
          <p v-if="!dias.length" class="mt-2 text-[11pt] text-gray-600">Consulte los horarios en nuestra página.</p>
          <dl v-else class="mt-3 grid grid-cols-2 gap-x-[6mm] gap-y-[3mm]">
            <div v-for="dia in dias" :key="dia.nombre" class="border-l-[1.2mm] border-teal-600 pl-[3mm]">
              <dt class="text-[10.5pt] font-semibold">{{ dia.nombre }}</dt>
              <dd class="text-[10pt] leading-snug text-gray-700">
                <span v-for="(m, i) in dia.misas" :key="i" class="block">{{ m.hora }}<template v-if="variosTemplos"> · {{ m.templo }}</template></span>
              </dd>
            </div>
          </dl>

          <h2 class="mt-[8mm] flex items-center gap-2 text-[15pt] font-semibold"><PcIcono nombre="smartphone" :tamano="22" class="text-teal-700" />En nuestra página puede</h2>
          <ul class="mt-3 space-y-[2.6mm]">
            <li v-for="x in servicios" :key="x.texto" class="flex items-start gap-[3mm] text-[10.5pt] leading-snug">
              <span class="flex size-[7mm] shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-700"><PcIcono :nombre="x.icono" :tamano="16" /></span>
              <span class="pt-[0.8mm]">{{ x.texto }}</span>
            </li>
          </ul>
        </div>

        <!-- QR a la página pública. -->
        <aside class="flex flex-col items-center self-start rounded-3xl border border-gray-200 bg-gray-50 p-[5mm] text-center">
          <img :src="d.qr" alt="Código QR de la página de la parroquia" class="size-[56mm] rounded-xl bg-white p-[2mm]" />
          <p class="mt-[3mm] text-[12pt] font-semibold">Escanee con la cámara de su celular</p>
          <p class="mt-1 text-[9pt] break-all text-gray-600">{{ d.url.replace(/^https?:\/\//, '') }}</p>
        </aside>
      </div>

      <!-- Contacto. -->
      <footer class="mt-auto flex shrink-0 flex-wrap items-center gap-x-[6mm] gap-y-1 bg-teal-800 px-[12mm] py-[5mm] text-[9.5pt] text-white">
        <span v-if="d.direccion" class="flex items-center gap-1.5"><PcIcono nombre="location_on" :tamano="16" />{{ d.direccion }}</span>
        <span v-if="d.telefono" class="flex items-center gap-1.5"><PcIcono nombre="call" :tamano="16" />{{ d.telefono }}</span>
        <span v-if="d.correo" class="flex items-center gap-1.5"><PcIcono nombre="mail" :tamano="16" />{{ d.correo }}</span>
        <span class="ml-auto text-[8pt] text-white/70">Página parroquial · Párroco Control</span>
      </footer>
    </article>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/services/api';

const route = useRoute();
const router = useRouter();
const d = ref(null);
const error = ref('');

// Horarios agrupados por día, en el orden en que llegan (lunes a domingo).
const dias = computed(() => {
  const mapa = new Map();
  for (const m of d.value?.misas ?? []) mapa.set(m.dia, [...(mapa.get(m.dia) ?? []), m]);
  return [...mapa].map(([nombre, misas]) => ({ nombre, misas }));
});
const variosTemplos = computed(() => new Set((d.value?.misas ?? []).map((m) => m.templo)).size > 1);

// Sólo lo que la parroquia tiene habilitado en su página.
const servicios = computed(() => {
  const p = d.value?.puede ?? {};
  return [
    { icono: 'event', texto: 'Ver los horarios de misa y los avisos de la parroquia' },
    p.intenciones && { icono: 'local_florist', texto: 'Pedir intenciones de misa en línea, sin hacer fila' },
    p.sacramentos?.length && { icono: 'water_drop', texto: `Solicitar ${p.sacramentos.length > 2 ? 'sacramentos' : p.sacramentos.join(' y ').toLowerCase()} y seguir su trámite` },
    p.donaciones && { icono: 'volunteer_activism', texto: 'Colaborar con su ofrenda por QR desde su banco' },
    p.galerias && { icono: 'photo_library', texto: 'Ver las fotos de las actividades parroquiales' },
    { icono: 'location_on', texto: 'Encontrar cómo llegar y cómo comunicarse con nosotros' },
  ].filter(Boolean);
});

const volver = () => (window.history.length > 1 ? router.back() : router.push('/empresa/parroquias'));
const imprimir = () => window.print();

// La hoja carta sin márgenes rige sólo mientras se ve el afiche: no cambia la impresión de otras pantallas.
const pagina = document.createElement('style');
pagina.textContent = '@page { size: letter portrait; margin: 0; }';

onMounted(async () => {
  document.head.appendChild(pagina);
  try {
    d.value = await api.get(`/empresa/parroquias/${route.params.id}/afiche`);
    document.title = `Afiche · ${d.value.nombre}`;
  } catch (e) {
    error.value = e.message;
  }
});
onBeforeUnmount(() => pagina.remove());
</script>

<style>
@media print {
  .afiche {
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }
}
</style>
