<template>
  <div class="min-h-dvh overflow-x-clip" :style="colores">
    <header class="sticky top-0 z-30 border-b border-borde bg-fondo/85 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div class="mx-auto flex min-h-16 max-w-6xl items-center gap-2 px-4 sm:px-6">
        <a href="#inicio" class="mr-auto flex min-w-0 items-center gap-2">
          <span class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-acento text-sobre-acento"><PcIcono nombre="church" :tamano="20" /></span>
          <span class="truncate font-titulo text-lg font-semibold">{{ p?.nombre ?? 'Parroquia' }}</span>
        </a>
        <nav v-if="p" class="hidden items-center gap-1 lg:flex" aria-label="Secciones">
          <a v-for="s in secciones" :key="s.id" :href="`#${s.id}`" class="rounded-lg px-3 py-2 text-sm font-medium text-suave transition hover:bg-hover hover:text-texto">{{ s.nombre }}</a>
        </nav>
        <PcBotonInstalar compacto clase="inline-flex min-h-11 items-center gap-2 rounded-xl border border-borde px-3 text-sm font-semibold transition hover:bg-hover" />
        <PcThemeToggle />
        <RouterLink :to="sesion.usuario ? '/inicio' : '/login'" class="inline-flex min-h-11 items-center rounded-xl bg-acento px-4 text-sm font-semibold text-sobre-acento transition hover:bg-acento-fuerte">
          {{ sesion.usuario ? 'Ir al sistema' : 'Ingresar' }}
        </RouterLink>
      </div>
    </header>

    <main>
      <PcSkeleton v-if="cargando" class="mx-auto mt-8 h-96 max-w-6xl" />
      <PcEmptyState v-else-if="suspendida" icono="lock" titulo="Esta parroquia tiene la cuenta suspendida" class="mx-auto mt-16 max-w-xl">
        <p class="text-suave">{{ suspendida }}</p>
        <RouterLink class="mt-4 inline-block font-semibold text-acento" to="/parroquias">Ver otras parroquias</RouterLink>
      </PcEmptyState>
      <PcEmptyState v-else-if="!p" icono="church" titulo="No encontramos esta parroquia" class="mt-16">
        <RouterLink to="/" class="font-semibold text-acento">Ir a Párroco Control</RouterLink>
      </PcEmptyState>

      <template v-else>
        <!-- ---------------------------------------------------------------- portada a todo el ancho -->
        <section id="inicio" class="relative isolate overflow-hidden">
          <!-- La foto se elige al azar en cada visita entre las fotos de la parroquia. -->
          <img v-if="portada" :src="urlFoto(portada.id)" :alt="portada.descripcion || `Foto de ${p.nombre}`" class="animate-fade-in animate-duration-300 absolute inset-0 -z-20 size-full object-cover" fetchpriority="high" />
          <div v-if="portada" class="absolute inset-0 -z-10 bg-linear-to-r from-black/90 via-black/70 to-black/30" />
          <div v-else class="absolute inset-0 -z-10 bg-linear-to-br from-[#0b1418] via-[#0f2a31] to-[#123c44]" />
          <div class="mx-auto flex min-h-[70dvh] max-w-6xl flex-col justify-center px-4 py-20 text-[#e8f0f3] sm:px-6">
            <p v-if="p.diocesis" class="animate-fade-in-up animate-duration-300 mb-3 text-sm font-semibold tracking-wide text-acento uppercase">{{ p.diocesis }}</p>
            <h1 class="animate-fade-in-up animate-duration-300 max-w-3xl font-titulo text-4xl leading-tight font-semibold text-balance sm:text-6xl">{{ p.nombre }}</h1>
            <p v-if="p.presentacion" class="animate-fade-in-up animate-duration-300 mt-5 max-w-2xl text-lg whitespace-pre-line text-[#d3dfe4]">{{ p.presentacion }}</p>
            <div class="animate-fade-in-up animate-duration-300 mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <a v-if="p.misas.length" href="#misas" class="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-acento px-6 font-semibold text-sobre-acento transition hover:bg-acento-fuerte">
                <PcIcono nombre="schedule" :tamano="20" />Horarios de misa</a>
              <button v-if="p.pedidos?.sacramentos?.length" type="button" :class="botonClaro" @click="abrirPedido('SACRAMENTO')"><PcIcono nombre="edit_calendar" :tamano="20" />Pedir un sacramento</button>
              <button v-if="p.pedidos?.intenciones" type="button" :class="botonClaro" @click="abrirPedido('INTENCION')"><PcIcono nombre="volunteer_activism" :tamano="20" />Anotar una intención</button>
              <a v-if="p.donaciones.length" href="#donar" :class="botonClaro"><PcIcono nombre="savings" :tamano="20" />Donar</a>
            </div>
            <div v-if="p.redes.length" class="animate-fade-in-up animate-duration-300 mt-8 flex flex-wrap gap-2">
              <a v-for="r in p.redes" :key="r.codigo" :href="r.url" target="_blank" rel="noopener noreferrer" :aria-label="`${r.cuenta || r.nombre} (se abre en otra pestaña)`"
                 class="flex size-11 items-center justify-center rounded-full border border-white/25 bg-white/10 transition hover:bg-white/20"><PcRedIcono :codigo="r.codigo" :tamano="20" color /></a>
            </div>
          </div>
        </section>

        <!-- ---------------------------------------------------------------- lo que más se busca -->
        <section class="border-b border-borde bg-superficie">
          <div class="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 md:grid-cols-3 md:gap-8">
            <a href="#misas" class="flex items-start gap-3">
              <span :class="icono"><PcIcono nombre="church" :tamano="24" /></span>
              <span class="min-w-0"><span class="block text-xs font-semibold tracking-wide text-suave uppercase">Misas de hoy</span>
                <span class="mt-0.5 block font-semibold">{{ misasHoy.length ? misasHoy.map((m) => m.hora).join(' · ') : 'Hoy no hay misas en el horario' }}</span></span>
            </a>
            <a href="#contacto" class="flex items-start gap-3">
              <span :class="icono"><PcIcono nombre="location_on" :tamano="24" /></span>
              <span class="min-w-0"><span class="block text-xs font-semibold tracking-wide text-suave uppercase">Dónde estamos</span>
                <span class="mt-0.5 block font-semibold">{{ p.direccion || p.templos[0]?.direccion || p.templos[0]?.nombre || 'Ver los templos' }}</span></span>
            </a>
            <a :href="p.telefono ? `tel:${p.telefono}` : '#contacto'" class="flex items-start gap-3">
              <span :class="icono"><PcIcono nombre="call" :tamano="24" /></span>
              <span class="min-w-0"><span class="block text-xs font-semibold tracking-wide text-suave uppercase">{{ oficinaHoy ? 'Oficina hoy' : 'Contacto' }}</span>
                <span class="mt-0.5 block font-semibold">{{ oficinaHoy || p.telefono || p.correo || 'Escríbanos por nuestras redes' }}</span></span>
            </a>
          </div>
        </section>

        <!-- ---------------------------------------------------------------- avisos -->
        <section v-if="p.avisos.length || p.peregrinaciones?.length" class="mx-auto max-w-6xl px-4 pt-14 sm:px-6" aria-labelledby="t-avisos">
          <p :class="ceja">Novedades</p>
          <h2 id="t-avisos" :class="titulo">Avisos parroquiales</h2>
          <div class="mt-6 grid gap-4 md:grid-cols-2">
            <a v-if="p.peregrinaciones?.length" href="#peregrinaciones" class="flex items-center gap-4 rounded-2xl border border-acento/40 bg-acento/5 p-5 transition hover:border-acento md:col-span-2">
              <PcIcono nombre="luggage" :tamano="28" class="text-acento" />
              <span class="min-w-0 flex-1"><span class="block font-semibold">{{ p.peregrinaciones.length === 1 ? 'Estamos organizando una peregrinación' : `Estamos organizando ${p.peregrinaciones.length} peregrinaciones` }}</span>
                <span class="block text-sm text-suave">{{ p.peregrinaciones.map((x) => x.titulo).join(' · ') }}</span></span>
              <PcIcono nombre="arrow_forward" :tamano="20" class="text-acento" />
            </a>
            <article v-for="a in p.avisos" :key="a.id" class="flex flex-col overflow-hidden rounded-2xl border border-borde bg-superficie">
              <!-- La imagen del aviso (un afiche, por ejemplo) se amplía al tocarla. -->
              <button v-if="a.foto" type="button" class="group relative block bg-black/5" :aria-label="`Ampliar la imagen del aviso ${a.titulo}`"
                      @click="verFotos([{ src: urlFotoAviso(a.id), descripcion: a.titulo }], 0)">
                <img :src="urlFotoAviso(a.id)" :alt="a.titulo" loading="lazy" class="max-h-96 w-full object-contain transition group-hover:opacity-90" />
                <span class="absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white"><PcIcono nombre="zoom_in" :tamano="16" />Ampliar</span>
              </button>
              <div class="p-5">
                <h3 class="text-lg font-semibold">{{ a.titulo }}</h3>
                <p class="mt-2 text-sm leading-relaxed whitespace-pre-line text-suave">{{ a.texto }}</p>
              </div>
            </article>
          </div>
        </section>

        <!-- ---------------------------------------------------------------- horarios de misa -->
        <section id="misas" class="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6" aria-labelledby="t-misas">
          <p :class="ceja">Celebraciones</p>
          <h2 id="t-misas" :class="titulo">Horarios de misa</h2>
          <p v-if="!p.misas.length" class="mt-4 text-suave">La parroquia todavía no publicó sus horarios.</p>
          <ul v-else class="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <li v-for="d in misasPorDia" :key="d.dia" class="rounded-2xl border bg-superficie p-4" :class="esHoy(d.dia) ? 'border-acento' : 'border-borde'">
              <p class="flex items-center justify-between font-semibold">{{ d.dia }}<span v-if="esHoy(d.dia)" class="rounded-full bg-acento/15 px-2 py-0.5 text-xs text-acento">Hoy</span></p>
              <ul class="mt-2 space-y-2">
                <li v-for="(m, i) in d.misas" :key="i" class="text-sm">
                  <span class="font-titulo text-xl font-semibold tabular-nums">{{ m.hora }}</span>
                  <span class="block text-suave">{{ m.templo }}{{ m.descripcion ? ` · ${m.descripcion}` : '' }}</span>
                </li>
              </ul>
            </li>
          </ul>
        </section>

        <!-- ---------------------------------------------------------------- requisitos para los sacramentos -->
        <section v-if="preparacionPublica.length" id="requisitos" class="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6" aria-labelledby="t-requisitos">
          <p :class="ceja">Sacramentos</p>
          <h2 id="t-requisitos" :class="titulo">Requisitos para los sacramentos</h2>
          <p class="mt-2 max-w-3xl text-suave">Lo que la parroquia pide para cada sacramento{{ hayCursosAbiertos ? ', y los cursos en los que puede reservar su cupo' : '' }}.</p>
          <PcRequisitosSacramentos class="mt-6" :sacramentos="preparacionPublica" @reservar="abrirReserva" />
        </section>

        <!-- ---------------------------------------------------------------- pedidos en línea -->
        <section v-if="p.pedidos?.sacramentos?.length || p.pedidos?.intenciones" class="border-y border-borde bg-superficie" aria-label="Pedidos en línea">
          <div class="mx-auto grid max-w-6xl gap-4 px-4 py-14 sm:px-6 md:grid-cols-2">
            <div v-if="p.pedidos.sacramentos.length" class="flex flex-col rounded-2xl border border-borde bg-fondo p-6">
              <span :class="icono"><PcIcono nombre="edit_calendar" :tamano="24" /></span>
              <h2 class="mt-4 font-titulo text-2xl font-semibold">Pedir un sacramento</h2>
              <p class="mt-2 flex-1 text-suave">Elija el templo, la fecha y la hora. La página le avisa si ya está ocupado y le muestra qué debe llevar para confirmar el pedido.</p>
              <PcBoton class="mt-5 self-start" icono="arrow_forward" @click="abrirPedido('SACRAMENTO')">Empezar</PcBoton>
            </div>
            <div v-if="p.pedidos.intenciones" class="flex flex-col rounded-2xl border border-borde bg-fondo p-6">
              <span :class="icono"><PcIcono nombre="volunteer_activism" :tamano="24" /></span>
              <h2 class="mt-4 font-titulo text-2xl font-semibold">Anotar una intención</h2>
              <p class="mt-2 flex-1 text-suave">Elija la misa, indique por quién se ofrece y pague la ofrenda {{ p.pedidos.intenciones.qr ? 'por QR o en la oficina' : 'en la oficina' }}.</p>
              <PcBoton class="mt-5 self-start" icono="arrow_forward" @click="abrirPedido('INTENCION')">Empezar</PcBoton>
            </div>
          </div>
        </section>

        <!-- ---------------------------------------------------------------- nuestra parroquia -->
        <section v-if="otrasFotos.length" id="parroquia" class="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6" aria-labelledby="t-parroquia">
          <p :class="ceja">Conózcanos</p>
          <h2 id="t-parroquia" :class="titulo">Nuestra parroquia</h2>
          <ul class="mt-6 grid auto-rows-[10rem] grid-cols-2 gap-3 sm:auto-rows-[12rem] md:grid-cols-4">
            <li v-for="(f, i) in otrasFotos" :key="f.id" :class="i === 0 ? 'col-span-2 row-span-2' : ''">
              <button type="button" class="group block size-full overflow-hidden rounded-2xl" :aria-label="`Ver ${f.descripcion || 'foto'} en grande`" @click="verFotos(otrasFotos, i)">
                <img :src="urlFoto(f.id)" :alt="f.descripcion || ''" loading="lazy" class="size-full object-cover transition duration-300 group-hover:scale-105" />
              </button>
            </li>
          </ul>
        </section>

        <!-- ---------------------------------------------------------------- actividades -->
        <section v-if="p.actividades.length" id="actividades" class="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6" aria-labelledby="t-actividades">
          <p :class="ceja">Agenda</p>
          <h2 id="t-actividades" :class="titulo">Próximas actividades</h2>
          <ul class="mt-6 grid gap-3 md:grid-cols-2">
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

        <!-- ---------------------------------------------------------------- galerías -->
        <section v-if="p.galerias?.length" id="galerias" class="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6" aria-labelledby="t-galerias">
          <p :class="ceja">Momentos</p>
          <h2 id="t-galerias" :class="titulo">Galerías</h2>
          <div class="mt-6 space-y-10">
            <article v-for="g in p.galerias" :key="g.id">
              <div class="flex flex-wrap items-baseline justify-between gap-2">
                <h3 class="text-lg font-semibold">{{ g.titulo }}</h3>
                <span v-if="g.fecha_evento" class="text-sm text-suave">{{ fechaLarga(g.fecha_evento) }}</span>
              </div>
              <p v-if="g.descripcion" class="mt-1 text-sm whitespace-pre-line text-suave">{{ g.descripcion }}</p>
              <ul class="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                <li v-for="(f, i) in g.fotos.slice(0, 12)" :key="f.id" class="relative">
                  <button type="button" class="group block w-full overflow-hidden rounded-xl" :aria-label="`Ver foto ${i + 1} de ${g.titulo}`" @click="verFotos(g.fotos, i)">
                    <img :src="urlFoto(f.id)" :alt="f.descripcion || ''" loading="lazy" class="aspect-square w-full object-cover transition duration-300 group-hover:scale-105" />
                  </button>
                  <span v-if="i === 11 && g.fotos.length > 12" class="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-black/55 text-lg font-semibold text-white">+{{ g.fotos.length - 12 }}</span>
                </li>
              </ul>
            </article>
          </div>
        </section>

        <!-- ---------------------------------------------------------------- redes -->
        <section v-if="p.publicaciones?.length" class="mx-auto max-w-6xl px-4 py-14 sm:px-6" aria-labelledby="t-publicaciones">
          <p :class="ceja">Síganos</p>
          <h2 id="t-publicaciones" :class="titulo">En nuestras redes</h2>
          <ul class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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

        <!-- ---------------------------------------------------------------- campañas y peregrinaciones -->
        <section v-if="p.campanas?.length || p.peregrinaciones?.length" class="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <template v-if="p.campanas?.length">
            <p id="campanas" :class="ceja">Comunidad</p>
            <h2 :class="titulo">Campañas</h2>
            <ul class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <li v-for="c in p.campanas" :key="c.id">
                <RouterLink :to="`/p/${p.slug}/campana/${c.id}`" class="flex h-full flex-col rounded-2xl border border-borde bg-superficie p-5 transition hover:border-acento/60">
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
          </template>
          <template v-if="p.peregrinaciones?.length">
            <p id="peregrinaciones" class="scroll-mt-20" :class="[ceja, p.campanas?.length ? 'mt-12' : '']">Viajes</p>
            <h2 :class="titulo">Peregrinaciones</h2>
            <ul class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <li v-for="x in p.peregrinaciones" :key="x.codigo">
                <RouterLink :to="`/peregrinacion/${x.codigo}`" class="flex h-full flex-col rounded-2xl border border-borde bg-superficie p-5 transition hover:border-acento/60">
                  <h3 class="font-semibold">{{ x.titulo }}</h3>
                  <p class="mt-1 text-sm text-suave">Del {{ dmy(x.fecha_salida) }} al {{ dmy(x.fecha_regreso) }}</p>
                  <p v-if="x.destinos" class="mt-1 text-sm text-suave">{{ x.destinos }}</p>
                  <p class="mt-auto pt-3 text-sm font-semibold" :class="x.abierta ? 'text-acento' : 'text-suave'">{{ x.abierta ? 'Inscripciones abiertas' : 'Inscripciones cerradas' }}</p>
                </RouterLink>
              </li>
            </ul>
          </template>
        </section>

        <!-- ---------------------------------------------------------------- donaciones -->
        <section v-if="p.donaciones.length" id="donar" class="scroll-mt-20 border-y border-borde bg-superficie" aria-labelledby="t-donar">
          <div class="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <p :class="ceja">Colabore</p>
            <h2 id="t-donar" :class="titulo">Donaciones</h2>
            <p class="mt-2 max-w-2xl text-suave">Su aporte voluntario sostiene la vida de la parroquia. Escanee el QR desde la aplicación de su banco o descárguelo para pagar desde su celular.</p>
            <ol class="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-suave">
              <li><span class="font-semibold text-acento">1.</span> Abra la aplicación de su banco</li>
              <li><span class="font-semibold text-acento">2.</span> Elija pagar con QR</li>
              <li><span class="font-semibold text-acento">3.</span> Escanee o suba el código</li>
            </ol>
            <ul class="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <li v-for="c in p.donaciones" :key="c.id" class="flex flex-col overflow-hidden rounded-3xl border border-borde bg-fondo shadow-sm">
                <div class="flex items-center gap-3 border-b border-borde px-5 py-4">
                  <span :class="icono"><PcIcono nombre="volunteer_activism" :tamano="22" /></span>
                  <span class="min-w-0"><span class="block font-semibold">{{ c.nombre }}</span><span v-if="c.banco" class="block text-sm text-suave">{{ c.banco }}</span></span>
                </div>
                <button type="button" class="group relative mx-5 mt-5 rounded-2xl bg-white p-4 ring-1 ring-black/5 transition hover:ring-acento" :aria-label="`Ampliar el QR de ${c.nombre}`"
                        @click="verFotos([{ src: urlQr(c.id), descripcion: [c.nombre, c.banco, c.numero].filter(Boolean).join(' · ') }], 0)">
                  <img :src="urlQr(c.id)" :alt="`QR de la cuenta ${c.nombre}`" loading="lazy" class="mx-auto aspect-square w-full max-w-60 object-contain" />
                  <span class="absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white opacity-90 group-hover:opacity-100"><PcIcono nombre="zoom_in" :tamano="16" />Ampliar</span>
                </button>
                <div class="mt-auto flex flex-wrap gap-2 p-5">
                  <button v-if="c.numero" type="button" class="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-borde px-3 text-sm font-medium hover:bg-hover" @click="copiarCuenta(c.numero)">
                    <PcIcono nombre="content_copy" :tamano="18" /><span class="truncate">{{ c.numero }}</span>
                  </button>
                  <a :href="urlQr(c.id)" :download="`qr-${c.nombre}.png`" class="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-acento px-3 text-sm font-semibold text-sobre-acento hover:opacity-90">
                    <PcIcono nombre="download" :tamano="18" />Descargar QR
                  </a>
                </div>
              </li>
            </ul>
          </div>
        </section>

        <!-- ---------------------------------------------------------------- dónde estamos -->
        <section id="contacto" class="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6" aria-labelledby="t-contacto">
          <p :class="ceja">Visítenos</p>
          <h2 id="t-contacto" :class="titulo">Dónde estamos</h2>
          <p v-if="!p.templos.length && !p.direccion && !p.telefono && !p.correo" class="mt-4 text-suave">La parroquia todavía no publicó su dirección.</p>
          <div class="mt-6 grid gap-8 lg:grid-cols-[1fr_20rem]">
            <ul class="grid gap-3 sm:grid-cols-2">
              <li v-for="t in p.templos" :key="t.id" class="flex flex-col overflow-hidden rounded-2xl border border-borde bg-superficie">
                <!-- Fotos del templo (las de Templos y capillas): la primera grande y las demás en miniatura; se amplían. -->
                <template v-if="t.fotos?.length">
                  <button type="button" class="group relative block aspect-[4/3] w-full overflow-hidden" :aria-label="`Ver las fotos de ${t.nombre}`" @click="verFotosTemplo(t, 0)">
                    <img :src="urlFotoTemplo(t.fotos[0])" :alt="`Foto de ${t.nombre}`" loading="lazy" class="size-full object-cover transition duration-300 group-hover:scale-105" />
                    <span v-if="t.fotos.length > 1" class="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white"><PcIcono nombre="photo_library" :tamano="16" />{{ t.fotos.length }}</span>
                  </button>
                  <div v-if="t.fotos.length > 1" class="grid grid-cols-4 gap-1 p-1">
                    <button v-for="(f, k) in t.fotos.slice(1, 5)" :key="f" type="button" class="relative aspect-square overflow-hidden rounded-md" :aria-label="`Foto ${k + 2} de ${t.nombre}`" @click="verFotosTemplo(t, k + 1)">
                      <img :src="urlFotoTemplo(f)" alt="" loading="lazy" class="size-full object-cover transition hover:opacity-90" />
                      <span v-if="k === 3 && t.fotos.length > 5" class="absolute inset-0 flex items-center justify-center bg-black/55 text-sm font-semibold text-white">+{{ t.fotos.length - 5 }}</span>
                    </button>
                  </div>
                </template>
                <div class="flex flex-1 flex-col p-5">
                  <p class="flex items-center gap-2 font-semibold"><PcIcono nombre="church" :tamano="20" class="text-acento" />{{ t.nombre }}</p>
                  <p v-if="t.direccion" class="mt-1 text-sm text-suave">{{ t.direccion }}</p>
                  <a v-if="t.mapa_url" :href="t.mapa_url" target="_blank" rel="noopener noreferrer" class="mt-auto inline-flex min-h-11 items-center gap-1 pt-2 text-sm font-semibold text-acento">
                    <PcIcono nombre="map" :tamano="18" />Cómo llegar</a>
                </div>
              </li>
            </ul>
            <div class="space-y-5 text-sm">
              <div v-if="p.direccion || p.telefono || p.correo" class="space-y-2">
                <p v-if="p.direccion" class="flex gap-2"><PcIcono nombre="location_on" :tamano="20" class="text-suave" />{{ p.direccion }}</p>
                <p v-if="p.telefono" class="flex gap-2"><PcIcono nombre="call" :tamano="20" class="text-suave" /><a :href="`tel:${p.telefono}`" class="text-acento">{{ p.telefono }}</a></p>
                <p v-if="p.correo" class="flex gap-2"><PcIcono nombre="mail" :tamano="20" class="text-suave" /><a :href="`mailto:${p.correo}`" class="break-all text-acento">{{ p.correo }}</a></p>
              </div>
              <div v-if="p.oficina.length">
                <h3 class="mb-2 font-semibold">Horario de oficina</h3>
                <ul class="divide-y divide-borde rounded-xl border border-borde">
                  <li v-for="(o, i) in p.oficina" :key="i" class="flex justify-between gap-3 px-3 py-2" :class="esHoy(o.dia) && 'font-semibold text-acento'"><span>{{ o.dia }}</span><span class="tabular-nums">{{ o.desde }} a {{ o.hasta }}</span></li>
                </ul>
              </div>
              <div v-if="p.sin_atencion?.length">
                <h3 class="mb-2 font-semibold">Sin atención del clero</h3>
                <ul class="divide-y divide-borde rounded-xl border border-borde">
                  <li v-for="(s, i) in p.sin_atencion" :key="i" class="px-3 py-2">
                    <span class="block font-medium">{{ s.clero }}</span>
                    <span class="block text-suave first-letter:uppercase">{{ s.cuando }}{{ s.motivo ? ` · ${s.motivo}` : '' }}</span>
                  </li>
                </ul>
              </div>
              <div v-if="p.redes.length" class="flex flex-wrap gap-2">
                <a v-for="r in p.redes" :key="r.codigo" :href="r.url" target="_blank" rel="noopener noreferrer"
                   class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-borde px-3 text-sm font-medium transition hover:bg-hover">
                  <PcRedIcono :codigo="r.codigo" :tamano="18" color />{{ r.cuenta || r.nombre }}</a>
              </div>
            </div>
          </div>
        </section>

        <section v-if="p.bolsa" class="mx-auto max-w-6xl px-4 pb-14 sm:px-6" aria-labelledby="t-bolsa">
          <div class="flex flex-col gap-4 rounded-2xl border border-borde bg-superficie p-6 sm:flex-row sm:items-center">
            <span :class="icono"><PcIcono nombre="engineering" :tamano="24" /></span>
            <div class="min-w-0 flex-1">
              <h2 id="t-bolsa" class="text-lg font-semibold">¿Puede ayudar con su oficio?</h2>
              <p class="text-sm text-suave">Si usted o su empresa pueden colaborar en obras y actividades de la parroquia, déjenos sus datos.</p>
            </div>
            <PcBoton variante="secundario" icono="arrow_forward" @click="abrirBolsa">Ofrecer mi ayuda</PcBoton>
          </div>
        </section>
      </template>
    </main>

    <footer class="border-t border-borde py-6 text-sm text-suave">
      <div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
        <span>Página hecha con <RouterLink to="/" class="font-medium text-acento">Párroco Control</RouterLink></span>
        <RouterLink to="/privacidad" class="inline-flex min-h-11 items-center text-acento">Política de privacidad</RouterLink>
      </div>
    </footer>

    <PcPedidoParroquia v-if="p?.pedidos" v-model="dialogo" :slug="String(route.params.slug)" :parroquia="p.nombre" :pedidos="p.pedidos" :inicial="clasePedido" :preparacion="p.preparacion ?? []" />
    <PcReservaCatequesis v-if="p" v-model="dialogoReserva" :slug="String(route.params.slug)" :eleccion="eleccionReserva" @reservado="recargarPreparacion" />

    <!-- Visor de fotos -->
    <div v-if="visor" class="animate-fade-in animate-duration-150 fixed inset-0 z-50 flex flex-col bg-black/90 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]" role="dialog" aria-modal="true"
         aria-label="Fotos" tabindex="-1" @keydown.esc="visor = null" @keydown.left="moverVisor(-1)" @keydown.right="moverVisor(1)">
      <div class="flex items-center justify-between p-2 text-white">
        <span class="px-2 text-sm">{{ visor.i + 1 }} de {{ visor.fotos.length }}</span>
        <button ref="cerrarVisor" type="button" class="flex size-11 items-center justify-center rounded-xl hover:bg-white/10" aria-label="Cerrar" @click="visor = null"><PcIcono nombre="close" /></button>
      </div>
      <div class="relative flex min-h-0 flex-1 items-center justify-center px-2">
        <img :src="visor.fotos[visor.i].src ?? urlFoto(visor.fotos[visor.i].id)" :alt="visor.fotos[visor.i].descripcion || ''" class="max-h-full max-w-full rounded-lg object-contain" />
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
const suspendida = ref('');
const cargando = ref(true);
const dialogo = ref(false);
const clasePedido = ref('SACRAMENTO');
const enviando = ref(false);

// Fotos de la parroquia: la portada sale al azar en cada visita y las demás van en «Nuestra parroquia».
const urlFoto = (id) => urlApi(`/publico/p/${encodeURIComponent(route.params.slug)}/fotos/${id}`);
const urlFotoTemplo = (id) => urlApi(`/publico/p/${encodeURIComponent(route.params.slug)}/templos/fotos/${id}`);
const verFotosTemplo = (t, i) => verFotos(t.fotos.map((id) => ({ src: urlFotoTemplo(id), descripcion: t.nombre })), i);
const urlFotoAviso = (id) => urlApi(`/publico/p/${encodeURIComponent(route.params.slug)}/avisos/${id}/foto`);
const urlQr = (id) => urlApi(`/publico/p/${encodeURIComponent(route.params.slug)}/qr/${id}`);
const copiarCuenta = async (numero) => {
  try {
    await navigator.clipboard.writeText(numero);
    toasts.exito('Número de cuenta copiado');
  } catch {
    toasts.error('No se pudo copiar; anótelo a mano');
  }
};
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
const fechaLarga = (v) => new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { day: 'numeric', month: 'long', year: 'numeric' });

// Estilos que se repiten en las secciones: así toda la página guarda el mismo orden visual.
const ceja = 'text-sm font-semibold tracking-wide text-acento uppercase';
const titulo = 'mt-1 font-titulo text-3xl font-semibold sm:text-4xl';
const icono = 'flex size-11 shrink-0 items-center justify-center rounded-xl bg-acento/15 text-acento';
const botonClaro = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/30 px-6 font-semibold text-white transition hover:bg-white/10';

// Hoy, comparado sin tildes ni mayúsculas con los días que manda la página («Miércoles»).
const sinTildes = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const hoyNombre = sinTildes(new Date().toLocaleDateString('es-BO', { weekday: 'long' }));
const esHoy = (dia) => sinTildes(dia) === hoyNombre;
const misasHoy = computed(() => (p.value?.misas ?? []).filter((m) => esHoy(m.dia)));
const oficinaHoy = computed(() => (p.value?.oficina ?? []).filter((o) => esHoy(o.dia)).map((o) => `${o.desde} a ${o.hasta}`).join(' · '));
// Enlaces de la cabecera a las secciones que tiene esta página.
const secciones = computed(() => {
  const x = p.value;
  if (!x) return [];
  return [
    { id: 'misas', nombre: 'Misas', si: true },
    { id: 'requisitos', nombre: 'Requisitos', si: preparacionPublica.value.length },
    { id: 'parroquia', nombre: 'Parroquia', si: otrasFotos.value.length },
    { id: 'actividades', nombre: 'Actividades', si: x.actividades.length },
    { id: 'galerias', nombre: 'Galerías', si: x.galerias?.length },
    { id: 'donar', nombre: 'Donar', si: x.donaciones.length },
    { id: 'contacto', nombre: 'Contacto', si: true },
  ].filter((s) => s.si);
});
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

// Requisitos y cursos publicados por sacramento; desde un grupo abierto se reserva cupo.
const preparacionPublica = computed(() => (p.value?.preparacion ?? []).filter((s) => s.requisitos_publicos || s.curso_publico));
const hayCursosAbiertos = computed(() => preparacionPublica.value.some((s) => s.curso_publico && s.curso?.cursos?.length));
const dialogoReserva = ref(false);
const eleccionReserva = ref(null);
const abrirReserva = (e) => { eleccionReserva.value = e; dialogoReserva.value = true; };
const recargarPreparacion = async () => {
  try {
    const d = await api.get(`/publico/p/${encodeURIComponent(route.params.slug)}?r=${Date.now()}`);
    p.value.preparacion = d.preparacion;
  } catch { /* se queda con lo que tenía */ }
};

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
  } catch (e) {
    p.value = null;
    // 423: la parroquia tiene la suscripción suspendida; se muestra el aviso en lugar de sus datos.
    if (e.estado === 423) suspendida.value = e.message;
  } finally {
    cargando.value = false;
  }
});
</script>
