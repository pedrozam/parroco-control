<template>
  <div class="min-h-dvh overflow-x-clip" :style="colores">
    <header class="sticky top-0 z-30 border-b border-borde bg-fondo/85 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div class="mx-auto flex min-h-16 max-w-5xl items-center gap-2 px-4 sm:px-6">
        <a href="#inicio" class="mr-auto min-w-0 truncate font-titulo text-lg font-semibold">{{ p?.nombre ?? 'Parroquia' }}</a>
        <PcBotonInstalar compacto clase="inline-flex min-h-11 items-center gap-2 rounded-xl border border-borde px-3 text-sm font-semibold transition hover:bg-hover" />
        <PcThemeToggle />
        <RouterLink :to="sesion.usuario ? '/inicio' : '/login'" class="inline-flex min-h-11 items-center rounded-xl border border-borde px-3 text-sm font-semibold transition hover:bg-hover">
          {{ sesion.usuario ? 'Ir al sistema' : 'Ingresar' }}
        </RouterLink>
      </div>
    </header>

    <main class="mx-auto max-w-5xl px-4 pb-16 sm:px-6">
      <PcSkeleton v-if="cargando" class="mt-8 h-96" />
      <PcEmptyState v-else-if="!p" icono="church" titulo="No encontramos esta parroquia" class="mt-16">
        <RouterLink to="/" class="font-semibold text-acento">Ir a Párroco Control</RouterLink>
      </PcEmptyState>

      <template v-else>
        <section id="inicio" class="grid items-center gap-8 py-10 sm:py-14" :class="portada && 'lg:grid-cols-[1fr_minmax(0,28rem)]'">
          <div>
            <p v-if="p.diocesis" class="text-sm font-semibold tracking-wide text-acento uppercase">{{ p.diocesis }}</p>
            <h1 class="mt-2 font-titulo text-4xl leading-tight font-semibold sm:text-5xl">{{ p.nombre }}</h1>
            <p v-if="p.presentacion" class="mt-4 max-w-2xl text-lg whitespace-pre-line text-suave">{{ p.presentacion }}</p>
            <div class="mt-6 flex flex-wrap gap-2">
              <a v-if="p.misas.length" href="#misas" class="inline-flex min-h-11 items-center gap-2 rounded-xl bg-acento px-4 text-sm font-semibold text-sobre-acento transition hover:bg-acento-fuerte">
                <PcIcono nombre="schedule" :tamano="18" />Horarios de misa</a>
              <PcBoton v-if="p.pedidos?.sacramentos?.length" variante="secundario" icono="edit_calendar" @click="abrirPedido('SACRAMENTO')">Pedir un sacramento</PcBoton>
              <PcBoton v-if="p.pedidos?.intenciones" variante="secundario" icono="volunteer_activism" @click="abrirPedido('INTENCION')">Anotar una intención</PcBoton>
              <a v-if="p.donaciones.length" href="#donar" class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-borde px-4 text-sm font-semibold transition hover:bg-hover">
                <PcIcono nombre="savings" :tamano="18" />Donar</a>
            </div>
            <PcRedesSociales v-if="p.redes.length" class="mt-5" :redes="p.redes" :titulo="`Redes sociales de ${p.nombre}`" />
          </div>
          <img v-if="portada" :src="urlFoto(portada.id)" :alt="portada.descripcion || `Foto de ${p.nombre}`" class="aspect-4/3 w-full rounded-3xl border border-borde object-cover shadow-lg" />
        </section>

        <section v-if="otrasFotos.length" class="mb-10" aria-labelledby="t-parroquia">
          <h2 id="t-parroquia" class="mb-4 font-titulo text-2xl font-semibold">Nuestra parroquia</h2>
          <ul class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <li v-for="(f, i) in otrasFotos" :key="f.id">
              <button type="button" class="block w-full overflow-hidden rounded-2xl border border-borde transition hover:border-acento" :aria-label="`Ver ${f.descripcion || 'foto'} en grande`" @click="verFotos(otrasFotos, i)">
                <img :src="urlFoto(f.id)" :alt="f.descripcion || ''" loading="lazy" class="aspect-4/3 w-full object-cover" />
              </button>
            </li>
          </ul>
        </section>

        <section v-if="p.publicaciones?.length" class="mb-10" aria-labelledby="t-publicaciones">
          <h2 id="t-publicaciones" class="mb-4 font-titulo text-2xl font-semibold">En nuestras redes</h2>
          <ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <li v-for="u in p.publicaciones" :key="u.id">
              <a :href="u.url" target="_blank" rel="noopener noreferrer" :aria-label="`${u.titulo}, en ${u.red} (se abre en otra pestaña)`"
                 class="group flex h-full flex-col overflow-hidden rounded-2xl border border-borde bg-superficie transition hover:border-acento">
                <img v-if="u.foto" :src="urlApi(`/publico/p/${encodeURIComponent(route.params.slug)}/publicaciones/${u.id}/foto`)" alt="" loading="lazy" class="aspect-video w-full object-cover" />
                <span class="flex flex-1 flex-col p-4">
                  <span class="flex items-center gap-2 text-sm font-medium text-suave"><PcRedIcono :codigo="u.codigo" :tamano="22" color />{{ u.red }}</span>
                  <span class="mt-2 font-semibold group-hover:text-acento">{{ u.titulo }}</span>
                  <span v-if="u.texto" class="mt-1 text-sm whitespace-pre-line text-suave">{{ u.texto }}</span>
                  <span class="mt-auto inline-flex items-center gap-1 pt-3 text-sm font-semibold text-acento">Ver en {{ u.red }}<PcIcono nombre="open_in_new" :tamano="16" /></span>
                </span>
              </a>
            </li>
          </ul>
        </section>

        <a v-if="p.peregrinaciones?.length" href="#peregrinaciones" class="mb-10 flex items-center gap-3 rounded-2xl border border-acento/40 bg-acento/5 p-4 text-sm transition hover:border-acento">
          <PcIcono nombre="luggage" :tamano="24" class="text-acento" />
          <span class="min-w-0 flex-1"><b>{{ p.peregrinaciones.length === 1 ? 'Estamos organizando una peregrinación' : `Estamos organizando ${p.peregrinaciones.length} peregrinaciones` }}</b>
            <span class="block text-suave">{{ p.peregrinaciones.map((x) => x.titulo).join(' · ') }}</span></span>
          <PcIcono nombre="arrow_forward" :tamano="20" class="text-acento" />
        </a>

        <section v-if="p.avisos.length" class="mb-10" aria-labelledby="t-avisos">
          <h2 id="t-avisos" class="mb-4 font-titulo text-2xl font-semibold">Avisos parroquiales</h2>
          <div class="grid gap-3 sm:grid-cols-2">
            <article v-for="a in p.avisos" :key="a.id" class="rounded-2xl border border-borde bg-superficie p-4">
              <h3 class="font-semibold">{{ a.titulo }}</h3>
              <p class="mt-2 text-sm whitespace-pre-line text-suave">{{ a.texto }}</p>
            </article>
          </div>
        </section>

        <div class="grid gap-10 lg:grid-cols-2">
          <section id="misas" aria-labelledby="t-misas">
            <h2 id="t-misas" class="mb-4 font-titulo text-2xl font-semibold">Horarios de misa</h2>
            <p v-if="!p.misas.length" class="text-suave">La parroquia todavía no publicó sus horarios.</p>
            <dl v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
              <div v-for="d in misasPorDia" :key="d.dia" class="grid grid-cols-[6.5rem_1fr] gap-3 px-4 py-3 text-sm">
                <dt class="font-semibold">{{ d.dia }}</dt>
                <dd class="space-y-1">
                  <p v-for="(m, i) in d.misas" :key="i"><span class="font-medium tabular-nums">{{ m.hora }}</span>
                    <span class="text-suave"> · {{ m.templo }}{{ m.descripcion ? ` · ${m.descripcion}` : '' }}</span></p>
                </dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="t-contacto">
            <h2 id="t-contacto" class="mb-4 font-titulo text-2xl font-semibold">Dónde estamos</h2>
            <p v-if="!p.templos.length && !p.direccion && !p.telefono && !p.correo" class="text-suave">La parroquia todavía no publicó su dirección.</p>
            <ul class="space-y-3">
              <li v-for="t in p.templos" :key="t.id" class="rounded-2xl border border-borde bg-superficie p-4 text-sm">
                <p class="font-semibold">{{ t.nombre }}</p>
                <p v-if="t.direccion" class="text-suave">{{ t.direccion }}</p>
                <a v-if="t.mapa_url" :href="t.mapa_url" target="_blank" rel="noopener noreferrer" class="mt-1 inline-flex min-h-11 items-center gap-1 text-acento">
                  <PcIcono nombre="map" :tamano="18" />Ver en el mapa</a>
              </li>
            </ul>
            <div class="mt-4 space-y-2 text-sm">
              <p v-if="p.direccion" class="flex gap-2"><PcIcono nombre="location_on" :tamano="20" class="text-suave" />{{ p.direccion }}</p>
              <p v-if="p.telefono" class="flex gap-2"><PcIcono nombre="call" :tamano="20" class="text-suave" /><a :href="`tel:${p.telefono}`" class="text-acento">{{ p.telefono }}</a></p>
              <p v-if="p.correo" class="flex gap-2"><PcIcono nombre="mail" :tamano="20" class="text-suave" /><a :href="`mailto:${p.correo}`" class="break-all text-acento">{{ p.correo }}</a></p>
            </div>
            <template v-if="p.oficina.length">
              <h3 class="mt-5 mb-2 font-semibold">Horario de oficina</h3>
              <ul class="space-y-1 text-sm text-suave">
                <li v-for="(o, i) in p.oficina" :key="i"><span class="text-texto">{{ o.dia }}</span> · {{ o.desde }} a {{ o.hasta }}</li>
              </ul>
            </template>
            <div v-if="p.redes.length" class="mt-5 flex flex-wrap gap-2">
              <a v-for="r in p.redes" :key="r.codigo" :href="r.url" target="_blank" rel="noopener noreferrer"
                 class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-borde px-3 text-sm font-medium transition hover:bg-hover">
                <PcRedIcono :codigo="r.codigo" :tamano="18" color />{{ r.cuenta || r.nombre }}</a>
            </div>
          </section>
        </div>

        <section v-if="p.actividades.length" class="mt-12" aria-labelledby="t-actividades">
          <h2 id="t-actividades" class="mb-4 font-titulo text-2xl font-semibold">Próximas actividades</h2>
          <ul class="grid gap-3 sm:grid-cols-2">
            <li v-for="a in p.actividades" :key="a.id" class="flex gap-4 rounded-2xl border border-borde bg-superficie p-4">
              <span class="flex size-14 shrink-0 flex-col items-center justify-center rounded-xl bg-acento/15 text-acento">
                <span class="text-xl leading-none font-semibold">{{ Number(String(a.fecha).slice(8, 10)) }}</span>
                <span class="text-xs uppercase">{{ mes(a.fecha) }}</span>
              </span>
              <div class="min-w-0 text-sm">
                <p class="font-semibold">{{ a.titulo }}</p>
                <p class="text-suave">{{ a.hora }} · {{ a.donde }}{{ a.grupo ? ` · ${a.grupo}` : '' }}</p>
                <p v-if="a.descripcion" class="mt-1 text-suave">{{ a.descripcion }}</p>
              </div>
            </li>
          </ul>
        </section>

        <section v-if="p.galerias?.length" id="galerias" class="mt-12" aria-labelledby="t-galerias">
          <h2 id="t-galerias" class="mb-4 font-titulo text-2xl font-semibold">Galerías</h2>
          <div class="space-y-8">
            <article v-for="g in p.galerias" :key="g.id">
              <h3 class="font-semibold">{{ g.titulo }}<span v-if="g.fecha_evento" class="font-normal text-suave"> · {{ dmy(g.fecha_evento) }}</span></h3>
              <p v-if="g.descripcion" class="mt-1 text-sm whitespace-pre-line text-suave">{{ g.descripcion }}</p>
              <ul class="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                <li v-for="(f, i) in g.fotos.slice(0, 12)" :key="f.id" class="relative">
                  <button type="button" class="block w-full overflow-hidden rounded-xl border border-borde transition hover:border-acento" :aria-label="`Ver foto ${i + 1} de ${g.titulo}`" @click="verFotos(g.fotos, i)">
                    <img :src="urlFoto(f.id)" :alt="f.descripcion || ''" loading="lazy" class="aspect-square w-full object-cover" />
                  </button>
                  <span v-if="i === 11 && g.fotos.length > 12" class="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-black/55 text-lg font-semibold text-white">+{{ g.fotos.length - 12 }}</span>
                </li>
              </ul>
            </article>
          </div>
        </section>

        <section v-if="p.campanas?.length" id="campanas" class="mt-12" aria-labelledby="t-campanas">
          <h2 id="t-campanas" class="mb-4 font-titulo text-2xl font-semibold">Campañas</h2>
          <ul class="grid gap-4 sm:grid-cols-2">
            <li v-for="c in p.campanas" :key="c.id">
              <RouterLink :to="`/p/${p.slug}/campana/${c.id}`" class="flex h-full flex-col rounded-2xl border border-borde bg-superficie p-4 transition hover:border-acento/60">
                <p class="text-xs font-semibold tracking-wide text-acento uppercase">{{ c.tipo }}</p>
                <h3 class="mt-1 font-semibold">{{ c.titulo }}</h3>
                <p v-if="c.descripcion" class="mt-1 line-clamp-3 text-sm text-suave">{{ c.descripcion }}</p>
                <div class="mt-auto pt-3">
                  <p class="text-sm"><b>{{ bs(c.recaudado) }}</b><span v-if="c.meta" class="text-suave"> de {{ bs(c.meta) }}</span></p>
                  <PcProgreso v-if="c.meta" class="mt-1" etiqueta="Avance" :valor="Number(c.recaudado)" :total="Number(c.meta)" />
                  <p v-if="c.a_la_venta" class="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-acento"><PcIcono nombre="confirmation_number" :tamano="18" />Entradas y rifas a la venta</p>
                </div>
              </RouterLink>
            </li>
          </ul>
        </section>

        <section v-if="p.peregrinaciones?.length" id="peregrinaciones" class="mt-12" aria-labelledby="t-peregrinaciones">
          <h2 id="t-peregrinaciones" class="mb-4 font-titulo text-2xl font-semibold">Peregrinaciones</h2>
          <ul class="grid gap-4 sm:grid-cols-2">
            <li v-for="x in p.peregrinaciones" :key="x.codigo">
              <RouterLink :to="`/peregrinacion/${x.codigo}`" class="flex h-full flex-col rounded-2xl border border-borde bg-superficie p-4 transition hover:border-acento/60">
                <h3 class="font-semibold">{{ x.titulo }}</h3>
                <p class="mt-1 text-sm text-suave">Del {{ String(x.fecha_salida).slice(0, 10).split('-').reverse().join('/') }} al {{ String(x.fecha_regreso).slice(0, 10).split('-').reverse().join('/') }}</p>
                <p v-if="x.destinos" class="mt-1 text-sm text-suave">{{ x.destinos }}</p>
                <p class="mt-auto pt-3 text-sm font-semibold" :class="x.abierta ? 'text-acento' : 'text-suave'">{{ x.abierta ? 'Inscripciones abiertas' : 'Inscripciones cerradas' }}</p>
              </RouterLink>
            </li>
          </ul>
        </section>

        <section v-if="p.donaciones.length" id="donar" class="mt-12" aria-labelledby="t-donar">
          <h2 id="t-donar" class="mb-1 font-titulo text-2xl font-semibold">Donaciones</h2>
          <p class="mb-4 text-suave">Su aporte voluntario sostiene la vida de la parroquia. Escanee el QR desde la aplicación de su banco.</p>
          <ul class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <li v-for="c in p.donaciones" :key="c.id" class="rounded-2xl border border-borde bg-superficie p-4 text-center">
              <img :src="urlApi(`/publico/p/${p.slug}/qr/${c.id}`)" :alt="`QR de la cuenta ${c.nombre}`" loading="lazy" class="mx-auto aspect-square w-full max-w-60 rounded-xl bg-white object-contain p-2" />
              <p class="mt-3 font-semibold">{{ c.nombre }}</p>
              <p class="text-sm text-suave">{{ c.banco }}<template v-if="c.numero"> · {{ c.numero }}</template></p>
            </li>
          </ul>
        </section>

        <section v-if="p.pedidos?.sacramentos?.length || p.pedidos?.intenciones" class="mt-12 grid gap-4 sm:grid-cols-2" aria-label="Pedidos en línea">
          <div v-if="p.pedidos.sacramentos.length" class="rounded-2xl border border-borde bg-superficie p-5">
            <h2 class="font-titulo text-2xl font-semibold">¿Quiere pedir un sacramento?</h2>
            <p class="mt-1 text-suave">Elija el templo, la fecha y la hora. La página le avisa si ya está ocupado y la parroquia se comunica con usted para los requisitos.</p>
            <PcBoton class="mt-4" icono="edit_calendar" @click="abrirPedido('SACRAMENTO')">Pedir un sacramento</PcBoton>
          </div>
          <div v-if="p.pedidos.intenciones" class="rounded-2xl border border-borde bg-superficie p-5">
            <h2 class="font-titulo text-2xl font-semibold">¿Quiere anotar una intención?</h2>
            <p class="mt-1 text-suave">Elija la misa, indique por quién se ofrece y pague la ofrenda {{ p.pedidos.intenciones.qr ? 'por QR o en la oficina' : 'en la oficina' }}.</p>
            <PcBoton class="mt-4" icono="volunteer_activism" @click="abrirPedido('INTENCION')">Anotar una intención</PcBoton>
          </div>
        </section>

        <section v-if="p.bolsa" class="mt-6 rounded-2xl border border-borde bg-superficie p-5" aria-labelledby="t-bolsa">
          <h2 id="t-bolsa" class="font-titulo text-2xl font-semibold">¿Puede ayudar con su oficio?</h2>
          <p class="mt-1 text-suave">Si usted o su empresa pueden colaborar en obras y actividades de la parroquia, déjenos sus datos.</p>
          <PcBoton class="mt-4" variante="secundario" icono="engineering" @click="abrirBolsa">Ofrecer mi ayuda</PcBoton>
        </section>
      </template>
    </main>

    <footer class="border-t border-borde py-6 text-sm text-suave">
      <div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
        <span>Página hecha con <RouterLink to="/" class="font-medium text-acento">Párroco Control</RouterLink></span>
        <RouterLink to="/privacidad" class="inline-flex min-h-11 items-center text-acento">Política de privacidad</RouterLink>
      </div>
    </footer>

    <PcPedidoParroquia v-if="p?.pedidos" v-model="dialogo" :slug="String(route.params.slug)" :parroquia="p.nombre" :pedidos="p.pedidos" :inicial="clasePedido" />

    <!-- Visor de fotos -->
    <div v-if="visor" class="animate-fade-in animate-duration-150 fixed inset-0 z-50 flex flex-col bg-black/90 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]" role="dialog" aria-modal="true"
         aria-label="Fotos" tabindex="-1" @keydown.esc="visor = null" @keydown.left="moverVisor(-1)" @keydown.right="moverVisor(1)">
      <div class="flex items-center justify-between p-2 text-white">
        <span class="px-2 text-sm">{{ visor.i + 1 }} de {{ visor.fotos.length }}</span>
        <button ref="cerrarVisor" type="button" class="flex size-11 items-center justify-center rounded-xl hover:bg-white/10" aria-label="Cerrar" @click="visor = null"><PcIcono nombre="close" /></button>
      </div>
      <div class="relative flex min-h-0 flex-1 items-center justify-center px-2">
        <img :src="urlFoto(visor.fotos[visor.i].id)" :alt="visor.fotos[visor.i].descripcion || ''" class="max-h-full max-w-full rounded-lg object-contain" />
        <button v-if="visor.fotos.length > 1" type="button" class="absolute left-2 flex size-12 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70" aria-label="Anterior" @click="moverVisor(-1)"><PcIcono nombre="chevron_left" /></button>
        <button v-if="visor.fotos.length > 1" type="button" class="absolute right-2 flex size-12 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70" aria-label="Siguiente" @click="moverVisor(1)"><PcIcono nombre="chevron_right" /></button>
      </div>
      <p class="min-h-12 p-3 text-center text-sm text-white/80">{{ visor.fotos[visor.i].descripcion }}</p>
    </div>

    <PcDialog v-model="dialogoBolsa" titulo="Ofrecer mi ayuda" :descripcion="p?.nombre" formulario>
      <form id="form-bolsa" class="space-y-4" @submit.prevent="ofrecerse">
        <div class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Soy">
          <button v-for="t in [{ id: 'PERSONA', n: 'Una persona' }, { id: 'EMPRESA', n: 'Una empresa' }]" :key="t.id" type="button" role="radio" :aria-checked="bolsa.tipo === t.id"
                  class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium" :class="bolsa.tipo === t.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="bolsa.tipo = t.id">{{ t.n }}</button>
        </div>
        <PcInput v-model="bolsa.nombre" :etiqueta="bolsa.tipo === 'EMPRESA' ? 'Nombre de la empresa' : 'Nombre completo'" requerido />
        <PcSelect v-model="bolsa.oficios" etiqueta="Oficios o profesión" :opciones="oficios" multiple requerido ayuda="De 1 a 10" />
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="bolsa.telefono" etiqueta="Celular" tipo="tel" autocompletar="tel-national" requerido />
          <PcInput v-model="bolsa.correo" etiqueta="Correo (opcional)" tipo="email" autocompletar="email" />
        </div>
        <PcTextarea v-model="bolsa.descripcion" etiqueta="Cuéntenos más (opcional)" :largo="1000" ayuda="Experiencia, horarios en que puede ayudar" />
        <div class="hidden" aria-hidden="true"><input v-model="bolsa.sitio_web" type="text" tabindex="-1" autocomplete="off" /></div>
        <p class="text-xs text-suave">Sus datos sólo los ve la parroquia. <RouterLink to="/privacidad" class="text-acento">Política de privacidad</RouterLink></p>
      </form>
      <template #pie>
        <PcBotonLimpiar class="sm:mr-auto" @click="limpiarBolsa" />
        <PcBoton variante="secundario" @click="dialogoBolsa = false">Cancelar</PcBoton>
        <PcBoton tipo="submit" form="form-bolsa" :cargando="enviando">Enviar</PcBoton>
      </template>
    </PcDialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '@/services/api';
import { urlApi } from '@/services/base';
import { useTema } from '@/composables/useTema';
import { useToasts } from '@/stores/toasts';
import { useSesion } from '@/stores/sesion';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const route = useRoute();
const toasts = useToasts();
const sesion = useSesion();
const { tema } = useTema();
const p = ref(null);
const cargando = ref(true);
const dialogo = ref(false);
const clasePedido = ref('SACRAMENTO');
const enviando = ref(false);

// Fotos de la parroquia: la portada sale al azar en cada visita y las demás van en «Nuestra parroquia».
const urlFoto = (id) => urlApi(`/publico/p/${encodeURIComponent(route.params.slug)}/fotos/${id}`);
const fotosBarajadas = ref([]);
const portada = computed(() => fotosBarajadas.value[0] ?? null);
const otrasFotos = computed(() => fotosBarajadas.value.slice(1));
const barajar = (lista) => {
  const x = [...lista];
  for (let i = x.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
};
const visor = ref(null);
const cerrarVisor = ref(null);
const verFotos = (fotos, i) => { visor.value = { fotos, i }; };
const moverVisor = (d) => { if (visor.value) visor.value.i = (visor.value.i + d + visor.value.fotos.length) % visor.value.fotos.length; };
watch(visor, async (v, antes) => {
  document.body.style.overflow = v ? 'hidden' : '';
  if (v && !antes) { await nextTick(); cerrarVisor.value?.focus(); }
});

const dmy = (v) => String(v ?? '').slice(0, 10).split('-').reverse().join('/');
const mes = (v) => MESES[Number(String(v).slice(5, 7)) - 1];

// La paleta elegida por la parroquia reemplaza los colores de acento del sistema.
const colores = computed(() => {
  const c = p.value?.paleta?.[tema.value === 'claro' ? 'claro' : 'oscuro'];
  return c ? { '--pc-acento': c.acento, '--pc-acento-fuerte': c.acento_fuerte, '--pc-sobre-acento': c.sobre_acento } : {};
});
const misasPorDia = computed(() => (p.value?.misas ?? []).reduce((lista, m) => {
  const ultimo = lista.at(-1);
  if (ultimo?.dia === m.dia) ultimo.misas.push(m);
  else lista.push({ dia: m.dia, misas: [m] });
  return lista;
}, []));

const abrirPedido = (clase) => { clasePedido.value = clase; dialogo.value = true; };

// Bolsa de profesionales: quien se ofrece queda por aprobar.
const dialogoBolsa = ref(false);
const oficios = ref([]);
const VACIO_BOLSA = { tipo: 'PERSONA', nombre: '', oficios: [], telefono: '', correo: '', descripcion: '', sitio_web: '' };
const bolsa = reactive({ ...VACIO_BOLSA, oficios: [] });
const limpiarBolsa = () => Object.assign(bolsa, VACIO_BOLSA, { oficios: [] });
const abrirBolsa = async () => {
  if (!oficios.value.length) oficios.value = (await api.get(`/publico/p/${encodeURIComponent(route.params.slug)}/oficios`).catch(() => ({ datos: [] }))).datos;
  dialogoBolsa.value = true;
};
const ofrecerse = async () => {
  enviando.value = true;
  try {
    const { mensaje } = await api.post(`/publico/p/${encodeURIComponent(route.params.slug)}/ofrecerse`, { ...bolsa });
    toasts.exito(mensaje);
    limpiarBolsa();
    dialogoBolsa.value = false;
  } catch (e) {
    toasts.error(e.message);
  } finally {
    enviando.value = false;
  }
};
const bs = (v) => `Bs ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

onMounted(async () => {
  try {
    p.value = await api.get(`/publico/p/${encodeURIComponent(route.params.slug)}`);
    document.title = p.value.nombre;
    fotosBarajadas.value = barajar(p.value.fotos ?? []);
  } catch {
    p.value = null;
  } finally {
    cargando.value = false;
  }
});
</script>
