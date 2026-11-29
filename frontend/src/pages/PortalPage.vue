<template>
  <div class="min-h-dvh overflow-x-clip">
    <header class="sticky top-0 z-30 border-b border-borde bg-fondo/85 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div class="mx-auto flex min-h-16 max-w-6xl items-center gap-2 px-4 sm:px-6">
        <!-- Las secciones van en la barra inferior, en todas las pantallas: arriba sólo el logo, los avisos, el tema y el ingreso.
             El botón Instalar está en la portada, debajo de Ver módulos. -->
        <a href="#inicio" class="mr-auto" aria-label="Párroco Control, inicio"><PcLogo /></a>
        <PcAvisosCampana publico />
        <PcThemeToggle />
        <RouterLink :to="sesion.usuario ? '/inicio' : '/login'" class="inline-flex min-h-11 items-center gap-2 rounded-xl bg-acento px-4 text-sm font-semibold text-sobre-acento transition hover:bg-acento-fuerte">
          {{ sesion.usuario ? 'Ir al sistema' : 'Ingresar' }}
        </RouterLink>
      </div>
    </header>

    <main>
      <section id="inicio" class="relative isolate overflow-hidden">
        <!-- Las fotos se eligen al azar en cada visita entre las de Sistema › Portal › Imágenes. -->
        <img v-if="fotos" :src="fotos.PORTADA.src" :alt="fotos.PORTADA.alt" class="animate-fade-in animate-duration-300 absolute inset-0 -z-20 size-full object-cover" fetchpriority="high" />
        <div class="absolute inset-0 -z-10 bg-linear-to-r from-black/90 via-black/75 to-black/35" />
        <div class="mx-auto flex min-h-[78dvh] max-w-6xl flex-col justify-center px-4 py-20 text-[#e8f0f3] sm:px-6">
          <p class="animate-fade-in-up animate-duration-300 mb-3 text-sm font-semibold tracking-wide text-[#9becfa] uppercase">Hecho en Bolivia para parroquias católicas</p>
          <h1 class="animate-fade-in-up animate-duration-300 max-w-2xl text-4xl leading-tight font-semibold sm:text-6xl">La vida de tu parroquia, en orden y al alcance de la mano</h1>
          <p class="animate-fade-in-up animate-duration-300 mt-5 max-w-xl text-lg text-[#d3dfe4]">Sacramentos, misas, contabilidad y comunidad en un solo lugar, desde el celular o la computadora, con los datos de tus feligreses protegidos.</p>
          <!-- En celular, los tres botones uno debajo del otro; en pantallas anchas, Instalar queda justo debajo de Ver módulos. -->
          <div class="animate-fade-in-up animate-duration-300 mt-8 grid gap-3 sm:grid-cols-2 sm:self-start">
            <button type="button" class="inline-flex min-h-12 items-center justify-center rounded-xl bg-[#5fe0f5] px-6 font-semibold text-[#03232a] transition hover:bg-[#9becfa]" @click="abrirSolicitud()">Solicitar acceso</button>
            <a href="#modulos" class="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/30 px-6 font-semibold transition hover:bg-white/10">Ver módulos</a>
            <PcBotonInstalar clase="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#5fe0f5]/50 px-6 font-semibold text-[#9becfa] transition hover:bg-white/10 sm:col-start-2" />
          </div>
        </div>
      </section>

      <section class="border-b border-borde bg-superficie">
        <div class="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:px-6 md:grid-cols-3 md:gap-8">
          <div v-for="b in beneficios" :key="b.titulo" class="flex items-start gap-3">
            <span class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-acento/15 text-acento"><PcIcono :nombre="b.icono" :tamano="24" /></span>
            <div class="min-w-0">
              <h2 class="text-lg leading-snug font-semibold text-balance">{{ b.titulo }}</h2>
              <p class="mt-1 text-sm text-pretty text-suave">{{ b.texto }}</p>
            </div>
          </div>
        </div>
      </section>

      <section v-if="portal?.quienes?.resumen" id="que-es" class="mx-auto max-w-6xl scroll-mt-20 px-4 pt-16 sm:px-6 sm:pt-20" aria-labelledby="t-que-es">
        <div class="grid gap-6 rounded-3xl border border-borde bg-superficie p-6 sm:p-8 md:grid-cols-[1fr_auto] md:items-center">
          <div>
            <p class="text-sm font-semibold tracking-wide text-acento uppercase">Quiénes somos</p>
            <h2 id="t-que-es" class="mt-1 text-3xl font-semibold">{{ portal.quienes.titulo }}</h2>
            <p class="mt-3 max-w-3xl text-pretty text-suave">{{ portal.quienes.resumen }}</p>
          </div>
          <div class="flex flex-col gap-2 sm:flex-row md:flex-col">
            <button v-if="videosQueEs.length" type="button" class="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-acento px-5 font-semibold text-sobre-acento transition hover:bg-acento-fuerte"
                    @click="verVideos(portal.quienes.titulo, videosQueEs)">
              <PcIcono nombre="play_circle" :tamano="22" />Ver videos de presentación
            </button>
            <RouterLink to="/quienes-somos" class="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 font-semibold transition"
                        :class="videosQueEs.length ? 'border border-borde hover:bg-hover' : 'bg-acento text-sobre-acento hover:bg-acento-fuerte'">
              Conocer más<PcIcono nombre="arrow_forward" :tamano="20" />
            </RouterLink>
          </div>
        </div>
      </section>

      <section id="modulos" class="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6 sm:py-20">
        <PcPageHeader titulo="Todo lo que administra una parroquia" descripcion="Vea las funcionalidades de cada módulo y, si tiene, su video." />
        <div v-if="!portal" class="grid grid-cols-2 gap-3 lg:grid-cols-4"><PcSkeleton v-for="n in 8" :key="n" class="h-56" /></div>
        <template v-else>
          <h3 class="mb-3 flex items-center gap-2 text-sm font-semibold tracking-wide text-acento uppercase"><PcIcono nombre="verified" :tamano="18" />Incluido en el plan</h3>
          <div class="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <article v-for="m in modulosBase" :key="m.id" class="flex flex-col overflow-hidden rounded-2xl border border-borde bg-superficie transition hover:-translate-y-0.5 hover:border-acento/60">
              <img :src="`/img/modulos/${m.imagen}.svg`" alt="" class="aspect-video w-full object-cover" loading="lazy" />
              <div class="flex flex-1 flex-col gap-1 p-3 sm:p-4">
                <h4 class="font-titulo text-base font-semibold sm:text-lg">{{ m.titulo }}</h4>
                <p class="flex-1 text-sm text-suave">{{ m.descripcion }}</p>
                <span class="mt-2"><PcEstadoBadge :texto="estados[m.estado].texto" :tono="estados[m.estado].tono" /></span>
                <div class="mt-2 flex flex-wrap gap-x-3">
                  <button type="button" :class="enlaceCard" @click="moduloAbierto = m">Ver funcionalidades<PcIcono nombre="arrow_forward" :tamano="16" /></button>
                  <button v-if="videosDe(m).length" type="button" :class="enlaceCard" @click="verVideos(m.titulo, videosDe(m))"><PcIcono nombre="play_circle" :tamano="18" />Ver video</button>
                </div>
              </div>
            </article>
          </div>

          <!-- Adicionales: en una sola fila que se desliza sola, con borde dorado, para invitar a conocerlos. Se detiene al
               pasar el mouse o tocarla. Peregrinaciones encabeza la fila con el espacio de dos tarjetas. -->
          <div v-if="modulosAdicionales.length || peregrinacion" class="mt-12">
            <div class="mb-3 flex flex-wrap items-end gap-3">
              <div class="min-w-0 flex-1">
                <h3 class="flex items-center gap-2 text-sm font-semibold tracking-wide text-dorado uppercase"><PcIcono nombre="auto_awesome" :tamano="18" />Adicionales</h3>
                <p class="text-sm text-suave">Súmelos cuando su parroquia los requiera.</p>
              </div>
              <div class="flex gap-2">
                <button type="button" :class="flechaSlide" aria-label="Anteriores" @click="deslizar(-1)"><PcIcono nombre="chevron_left" /></button>
                <button type="button" :class="flechaSlide" aria-label="Siguientes" @click="deslizar(1)"><PcIcono nombre="chevron_right" /></button>
              </div>
            </div>
            <div ref="carrusel" class="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pt-2 pb-5 [scrollbar-width:none] sm:-mx-6 sm:scroll-px-6 sm:px-6 [&::-webkit-scrollbar]:hidden"
                 aria-label="Módulos adicionales" tabindex="0"
                 @mouseenter="pausado = true" @mouseleave="pausado = false" @focusin="pausado = true" @focusout="pausado = false" @pointerdown="detenido = true">
              <!-- Peregrinaciones: sin montos, para qué sirve y a quiénes va dirigido. -->
              <article v-if="peregrinacion" id="peregrinaciones"
                       :class="[dorado, 'flex w-[85%] shrink-0 snap-start scroll-mt-20 flex-col sm:w-full sm:flex-row lg:w-[calc((100%-1rem)/2)]']">
                <img v-if="fotos" :src="fotos.PEREGRINACIONES.src" :alt="fotos.PEREGRINACIONES.alt" class="aspect-video w-full object-cover sm:aspect-auto sm:w-2/5" loading="lazy" />
                <div class="flex flex-1 flex-col gap-2 p-4 sm:p-5">
                  <p class="text-xs font-semibold tracking-wide text-dorado uppercase">Parroquias, movimientos, carismas y grupos</p>
                  <h4 class="font-titulo text-xl font-semibold sm:text-2xl">{{ peregrinacion.titulo }}</h4>
                  <p class="flex-1 text-sm text-pretty text-suave">{{ peregrinacion.descripcion }}</p>
                  <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <button type="button" :class="enlaceCard" @click="moduloAbierto = peregrinacion">Ver funcionalidades<PcIcono nombre="arrow_forward" :tamano="16" /></button>
                    <button v-if="videosDe(peregrinacion).length" type="button" :class="enlaceCard" @click="verVideos(peregrinacion.titulo, videosDe(peregrinacion))"><PcIcono nombre="play_circle" :tamano="18" />Ver video</button>
                    <PcBoton class="sm:ml-auto" icono="edit_note" @click="abrirSolicitud('PEREGRINACIONES')">Solicitar</PcBoton>
                  </div>
                </div>
              </article>
              <article v-for="m in modulosAdicionales" :key="m.id"
                       :class="[dorado, 'flex w-[70%] shrink-0 snap-start flex-col sm:w-[calc((100%-1rem)/2)] lg:w-[calc((100%-3rem)/4)]']">
                <div class="relative">
                  <img :src="`/img/modulos/${m.imagen}.svg`" alt="" class="aspect-video w-full object-cover" loading="lazy" />
                  <span class="absolute top-2 left-2 rounded-full bg-dorado px-2 py-0.5 text-xs font-bold text-[#2b1f00] shadow">Adicional</span>
                </div>
                <div class="flex flex-1 flex-col gap-1 p-3 sm:p-4">
                  <h4 class="font-titulo text-base font-semibold sm:text-lg">{{ m.titulo }}</h4>
                  <p class="flex-1 text-sm text-suave">{{ m.descripcion }}</p>
                  <span v-if="m.estado !== 'DISPONIBLE'" class="mt-2"><PcEstadoBadge :texto="estados[m.estado].texto" :tono="estados[m.estado].tono" /></span>
                  <div class="mt-2 flex flex-wrap gap-x-3">
                    <button type="button" :class="enlaceCard" @click="moduloAbierto = m">Ver funcionalidades<PcIcono nombre="arrow_forward" :tamano="16" /></button>
                    <button v-if="videosDe(m).length" type="button" :class="enlaceCard" @click="verVideos(m.titulo, videosDe(m))"><PcIcono nombre="play_circle" :tamano="18" />Ver video</button>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </template>
      </section>

      <section id="seguridad" class="scroll-mt-20 border-y border-borde bg-superficie">
        <div class="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2">
          <img v-if="fotos" :src="fotos.SEGURIDAD.src" :alt="fotos.SEGURIDAD.alt" class="aspect-4/3 w-full rounded-2xl object-cover" loading="lazy" />
          <div v-else class="aspect-4/3 w-full rounded-2xl bg-hover" />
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

      <!-- La primera foto de la galería va más grande; sin fotos, la sección no se muestra. -->
      <section v-if="fotos?.GALERIA.length" class="mx-auto max-w-6xl px-4 pt-16 sm:px-6 sm:pt-20" aria-labelledby="galeria">
        <h2 id="galeria" class="text-3xl font-semibold">Cada comunidad tiene su historia</h2>
        <p class="mt-2 text-suave">Templos, capillas y altares que guardan generaciones de fe.</p>
        <div class="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-3">
          <img v-for="(f, i) in fotos.GALERIA" :key="f.src" :src="f.src" :alt="f.alt" loading="lazy"
               :class="i === 0 && fotos.GALERIA.length > 2 ? 'row-span-2 size-full rounded-2xl object-cover' : 'aspect-4/3 w-full rounded-2xl object-cover'" />
        </div>
      </section>

      <section id="solicitud" class="scroll-mt-20 border-t border-borde bg-superficie">
        <div class="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 class="text-3xl font-semibold">Solicita tu acceso</h2>
          <p class="mt-3 max-w-2xl text-suave">Elige qué necesitas: primero armas tu plan y después llenas tus datos.</p>
          <div class="mt-6 grid gap-4 md:grid-cols-2">
            <div class="flex flex-col rounded-2xl border border-borde bg-elevada p-5">
              <PcIcono nombre="church" :tamano="28" class="text-acento" />
              <h3 class="mt-2 text-lg font-semibold">Para una parroquia</h3>
              <p class="mt-1 flex-1 text-sm text-suave">El párroco suscribe una o varias parroquias y elige los módulos que necesita.</p>
              <PcBoton class="mt-4 self-start" icono="edit_note" @click="abrirSolicitud('PARROQUIA')">Solicitar acceso para mi parroquia</PcBoton>
            </div>
            <div class="flex flex-col rounded-2xl border border-borde bg-elevada p-5">
              <PcIcono nombre="luggage" :tamano="28" class="text-acento" />
              <h3 class="mt-2 text-lg font-semibold">Para un movimiento, carisma o grupo</h3>
              <p class="mt-1 flex-1 text-sm text-suave">El módulo de peregrinaciones para organizar sus viajes, sin necesidad de ser una parroquia.</p>
              <PcBoton class="mt-4 self-start" icono="edit_note" @click="abrirSolicitud('PEREGRINACIONES')">Solicitar peregrinaciones</PcBoton>
            </div>
          </div>
          <a v-if="config.whatsapp" :href="`https://wa.me/${config.whatsapp}`" target="_blank" rel="noopener"
            class="mt-6 inline-flex min-h-12 items-center gap-3 rounded-xl border border-borde bg-elevada px-4 font-semibold transition hover:bg-hover">
            <img src="/img/marca/whatsapp.png" alt="" class="size-6" />¿Dudas? WhatsApp {{ config.telefono }}
          </a>
        </div>
      </section>

      <section id="trabaja" class="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6 sm:py-20">
        <h2 class="text-3xl font-semibold">Trabaja con nosotros</h2>
        <p class="mt-3 max-w-3xl text-suave">Párroco Control crece con personas de cada ciudad que acompañan a las parroquias y a los movimientos. Si quieres presentar el sistema,
          pasar a digital los libros sacramentales o atender a las parroquias con tu oficio o tu negocio, envíanos tus datos y tu currículum.
          Los revisamos y te avisamos por correo. Quienes forman parte del equipo también pueden atender las líneas de soporte en los horarios que acuerden con nosotros.</p>
        <ul class="mt-6 grid gap-4 md:grid-cols-3">
          <li v-for="c in textosColaborador" :key="c.titulo" class="flex gap-3 rounded-2xl border border-borde bg-superficie p-4">
            <PcIcono :nombre="c.icono" :tamano="24" class="shrink-0 text-acento" />
            <span><b class="block font-semibold">{{ c.titulo }}</b><span class="text-sm text-suave">{{ c.texto }}</span></span>
          </li>
        </ul>
        <PcBoton class="mt-6" icono="work" @click="dialogoColab = true">Quiero ser parte</PcBoton>
      </section>

      <PcApoyaProyecto @visible="(v) => (conDonaciones = v)" />
    </main>

    <!-- En todas las pantallas las secciones van abajo, al alcance del pulgar, como en el sistema. -->
    <nav class="fixed inset-x-0 bottom-0 z-30 border-t border-borde bg-superficie/95 pb-[env(safe-area-inset-bottom)] backdrop-blur" aria-label="Secciones">
      <div class="mx-auto flex max-w-3xl">
        <template v-for="s in rapidas" :key="s.id">
          <button v-if="s.id === 'solicitar'" type="button" :class="botonBarra" @click="abrirSolicitud()">
            <PcIcono :nombre="s.icono" :tamano="22" /><span class="max-w-full truncate">{{ s.nombre }}</span>
          </button>
          <a v-else :href="`#${s.id}`" :class="botonBarra" @click="s.id === 'peregrinaciones' && (detenido = true)">
            <PcIcono :nombre="s.icono" :tamano="22" /><span class="max-w-full truncate">{{ s.nombre }}</span>
          </a>
        </template>
        <button type="button" :class="[botonBarra, 'font-semibold !text-acento']" :aria-expanded="menuAbierto" @click="menuAbierto = true">
          <PcIcono nombre="menu" :tamano="24" /><span>Menú</span>
        </button>
      </div>
    </nav>

    <div v-if="menuAbierto" class="animate-fade-in animate-duration-150 fixed inset-0 z-40 overflow-y-auto bg-fondo pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
         role="dialog" aria-modal="true" aria-label="Menú" @keydown.esc="menuAbierto = false">
      <div class="sticky top-0 z-10 border-b border-borde bg-fondo">
        <div class="mx-auto flex min-h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <PcLogo />
          <button ref="botonCerrar" type="button" class="flex size-11 items-center justify-center rounded-xl hover:bg-hover" aria-label="Cerrar menú" @click="menuAbierto = false">
            <PcIcono nombre="close" />
          </button>
        </div>
      </div>
      <div class="mx-auto grid max-w-6xl grid-cols-2 gap-3 px-4 py-5 sm:grid-cols-3 sm:px-6 lg:grid-cols-4">
        <button v-for="s in secciones" :key="s.id" type="button" :class="mosaico" @click="irA(s.id)">
          <PcIcono :nombre="s.icono" :tamano="28" class="text-acento" />{{ s.nombre }}
        </button>
        <RouterLink to="/quienes-somos" :class="mosaico"><PcIcono nombre="info" :tamano="28" class="text-acento" />Quiénes somos</RouterLink>
        <RouterLink to="/parroquias" :class="mosaico"><PcIcono nombre="search" :tamano="28" class="text-acento" />Buscar parroquia</RouterLink>
        <PcBotonInstalar :clase="mosaico" />
        <RouterLink to="/centro-de-ayuda" :class="mosaico"><PcIcono nombre="help" :tamano="28" class="text-acento" />Centro de ayuda</RouterLink>
        <RouterLink :to="sesion.usuario ? '/inicio' : '/login'" :class="mosaico"><PcIcono nombre="login" :tamano="28" class="text-acento" />{{ sesion.usuario ? 'Ir al sistema' : 'Ingresar' }}</RouterLink>
      </div>
    </div>

    <footer class="border-t border-borde px-4 pt-8 pb-[calc(6rem+env(safe-area-inset-bottom))] text-sm text-suave sm:px-6">
      <div class="mx-auto flex max-w-6xl flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
        <div>
          <PcLogo />
          <p class="mt-2">© {{ anio }} PyM Systems. La Paz, Bolivia.</p>
          <div class="flex flex-wrap gap-x-4">
            <RouterLink to="/quienes-somos" class="mt-1 inline-flex min-h-11 items-center font-medium text-acento underline-offset-2 hover:underline">Qué es Párroco Control</RouterLink>
            <RouterLink to="/parroquias" class="mt-1 inline-flex min-h-11 items-center font-medium text-acento underline-offset-2 hover:underline">Parroquias</RouterLink>
            <RouterLink to="/centro-de-ayuda" class="mt-1 inline-flex min-h-11 items-center font-medium text-acento underline-offset-2 hover:underline">Centro de ayuda</RouterLink>
            <RouterLink to="/privacidad" class="mt-1 inline-flex min-h-11 items-center font-medium text-acento underline-offset-2 hover:underline">Política de privacidad</RouterLink>
          </div>
          <div v-if="portal?.redes?.length" class="mt-3">
            <p class="mb-2 font-medium text-texto">Síguenos</p>
            <PcRedesSociales :redes="portal.redes" titulo="Redes sociales de Párroco Control" />
          </div>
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

    <!-- Solicitud por pasos: qué necesita, el plan y recién después sus datos. Los montos sólo se ven aquí. -->
    <PcDialog v-model="dialogoSolicitud" :titulo="tituloSolicitud" :descripcion="`Paso ${PASOS.indexOf(paso) + 1} de ${PASOS.length}`" ancho="amplio" formulario>
      <div v-if="paso === 'tipo'" class="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Qué necesita">
        <button v-for="t in TIPOS" :key="t.id" type="button" role="radio" :aria-checked="tipoSolicitud === t.id"
                class="flex flex-col items-start gap-2 rounded-2xl border p-4 text-left transition hover:bg-hover" :class="tipoSolicitud === t.id ? 'border-acento bg-acento/10' : 'border-borde'"
                @click="elegirTipo(t.id)">
          <PcIcono :nombre="t.icono" :tamano="28" class="text-acento" />
          <b class="text-lg">{{ t.titulo }}</b>
          <span class="text-sm text-suave">{{ t.texto }}</span>
        </button>
      </div>

      <!-- Plan de la parroquia -->
      <div v-else-if="paso === 'plan' && tipoSolicitud === 'PARROQUIA'" class="space-y-5">
        <div class="grid gap-3 sm:grid-cols-3">
          <div v-for="c in contadores" :key="c.clave" class="rounded-xl border border-borde bg-elevada p-3">
            <p class="text-sm font-medium">{{ c.nombre }}</p>
            <p class="text-xs text-suave">{{ portal.plan[c.incluye] }} incluido{{ portal.plan[c.incluye] === 1 ? '' : 's' }}<template v-if="Number(portal.plan[c.extra])">, Bs {{ monto(portal.plan[c.extra]) }} cada extra</template></p>
            <div class="mt-2 flex items-center justify-between">
              <button type="button" class="grid size-11 place-items-center rounded-xl border border-borde hover:bg-hover disabled:opacity-40" :aria-label="`Quitar ${c.nombre}`" :disabled="eleccion[c.clave] <= 1" @click="cambiar(c.clave, -1)"><PcIcono nombre="remove" /></button>
              <span class="font-titulo text-2xl font-semibold">{{ eleccion[c.clave] }}</span>
              <button type="button" class="grid size-11 place-items-center rounded-xl border border-borde hover:bg-hover" :aria-label="`Agregar ${c.nombre}`" @click="cambiar(c.clave, 1)"><PcIcono nombre="add" /></button>
            </div>
          </div>
        </div>
        <div>
          <h3 class="font-semibold">Incluido en la base</h3>
          <p class="mt-1 text-sm text-suave">{{ portal.modulos.filter((m) => m.incluido_base).map((m) => m.titulo).join(', ') }}.</p>
        </div>
        <div>
          <h3 class="font-semibold">Módulos adicionales</h3>
          <ul class="mt-2 grid gap-2 sm:grid-cols-2">
            <li v-for="m in adicionales" :key="m.id">
              <label class="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-borde bg-elevada px-3 text-sm transition hover:bg-hover">
                <input v-model="eleccion.modulos" type="checkbox" :value="m.id" class="size-5 accent-acento" />
                <span class="flex-1 font-medium">{{ m.titulo }}<span v-if="m.estado !== 'DISPONIBLE'" class="block text-xs font-normal text-suave">{{ estados[m.estado].texto }}</span></span>
                <span class="text-suave">Bs {{ monto(m.precio_mensual) }}</span>
              </label>
            </li>
          </ul>
        </div>
        <div class="rounded-2xl border border-acento/50 p-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="inline-flex rounded-xl border border-borde bg-elevada p-1" role="group" aria-label="Período de pago">
              <button v-for="p in periodos" :key="p.id" type="button" class="min-h-10 rounded-lg px-4 text-sm font-semibold transition" :class="periodo === p.id ? 'bg-acento text-sobre-acento' : 'text-suave'" :aria-pressed="periodo === p.id" @click="periodo = p.id">{{ p.nombre }}</button>
            </div>
            <p><span class="font-titulo text-4xl font-semibold">Bs {{ entero(periodo === 'mes' ? cotizacion?.mensual : cotizacion?.anual) }}</span><span class="text-suave"> / {{ periodo === 'mes' ? 'mes' : 'año' }}</span></p>
          </div>
          <p v-if="periodo === 'anio' && Number(cotizacion?.ahorro_anual)" class="mt-1 text-right text-sm text-exito">Ahorra Bs {{ entero(cotizacion.ahorro_anual) }} al año</p>
          <p v-if="promocion?.cantidad" class="mt-3 rounded-xl bg-acento/10 px-3 py-2 text-sm font-medium text-acento">{{ promocion.nombre }}: {{ promocion.cantidad }} {{ unidad(promocion) }} de uso gratis</p>
          <ul class="mt-3 space-y-1 text-sm text-suave">
            <li class="flex justify-between"><span>Plan base</span><span>Bs {{ monto(cotizacion?.base) }}</span></li>
            <li v-if="Number(cotizacion?.parroquias)" class="flex justify-between"><span>Parroquias extra</span><span>Bs {{ monto(cotizacion.parroquias) }}</span></li>
            <li v-if="Number(cotizacion?.templos)" class="flex justify-between"><span>Templos y capillas extra</span><span>Bs {{ monto(cotizacion.templos) }}</span></li>
            <li v-if="Number(cotizacion?.usuarios)" class="flex justify-between"><span>Usuarios extra</span><span>Bs {{ monto(cotizacion.usuarios) }}</span></li>
            <li v-if="Number(cotizacion?.modulos)" class="flex justify-between"><span>Módulos adicionales</span><span>Bs {{ monto(cotizacion.modulos) }}</span></li>
          </ul>
          <p class="mt-3 text-xs text-suave">La suscripción es del párroco y lo acompaña si cambia de parroquia.</p>
        </div>
        <details v-if="portal?.servicios?.grupos?.length || portal?.servicios?.sueltos?.length" class="rounded-2xl border border-borde p-4">
          <summary class="cursor-pointer font-semibold">Servicios adicionales</summary>
          <div class="mt-3 space-y-2 text-sm">
            <details v-for="g in portal.servicios.grupos ?? []" :key="g.id" class="group rounded-xl border border-borde bg-elevada px-4">
              <summary class="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-2 [&::-webkit-details-marker]:hidden">
                <span class="flex min-w-0 items-center gap-2"><PcIcono nombre="expand_more" :tamano="20" class="shrink-0 text-acento transition group-open:rotate-180" /><span class="font-semibold">{{ g.nombre }}</span></span>
                <span class="shrink-0 text-suave">{{ g.desde !== null ? `Desde Bs ${monto(g.desde)}` : 'A cotizar' }}</span>
              </summary>
              <p v-if="g.descripcion" class="pb-1 text-suave">{{ g.descripcion }}</p>
              <ul v-if="g.servicios.length" class="divide-y divide-borde">
                <li v-for="x in g.servicios" :key="x.id" class="flex items-start justify-between gap-4 py-3">
                  <span class="min-w-0"><b class="block font-medium">{{ x.nombre }}</b><span v-if="x.criterio || x.detalle" class="block text-suave">{{ [x.criterio, x.detalle].filter(Boolean).join('. ') }}</span></span>
                  <span class="shrink-0 font-semibold">{{ x.precio === null ? 'A cotizar' : `Bs ${monto(x.precio)}` }}</span>
                </li>
              </ul>
              <div v-for="sg in g.subgrupos" :key="sg.id" class="border-t border-borde pt-3">
                <p class="font-semibold">{{ sg.nombre }}</p>
                <p v-if="sg.descripcion" class="text-suave">{{ sg.descripcion }}</p>
                <ul class="divide-y divide-borde">
                  <li v-for="x in sg.servicios" :key="x.id" class="flex items-start justify-between gap-4 py-3">
                    <span class="min-w-0"><b class="block font-medium">{{ x.nombre }}</b><span v-if="x.criterio || x.detalle" class="block text-suave">{{ [x.criterio, x.detalle].filter(Boolean).join('. ') }}</span></span>
                    <span class="shrink-0 font-semibold">{{ x.precio === null ? 'A cotizar' : `Bs ${monto(x.precio)}` }}</span>
                  </li>
                </ul>
              </div>
            </details>
            <ul v-if="portal.servicios.sueltos?.length" class="divide-y divide-borde rounded-xl border border-borde bg-elevada px-4">
              <li v-for="x in portal.servicios.sueltos" :key="x.id" class="flex items-start justify-between gap-4 py-3">
                <span class="min-w-0"><b class="block font-medium">{{ x.nombre }}</b><span v-if="x.criterio || x.detalle" class="block text-suave">{{ [x.criterio, x.detalle].filter(Boolean).join('. ') }}</span></span>
                <span class="shrink-0 font-semibold">{{ x.precio === null ? 'A cotizar' : `Bs ${monto(x.precio)}` }}</span>
              </li>
            </ul>
          </div>
        </details>
      </div>

      <!-- Plan de peregrinaciones -->
      <div v-else-if="paso === 'plan'" class="space-y-4">
        <fieldset>
          <legend class="mb-1 text-sm font-semibold">¿Quiénes son?</legend>
          <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="calcViaje.quien" type="radio" value="parroquia" class="size-5 accent-acento" />Somos una parroquia con Párroco Control</label>
          <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="calcViaje.quien" type="radio" value="movimiento" class="size-5 accent-acento" />Somos un movimiento, carisma o grupo de la Iglesia Católica</label>
        </fieldset>
        <p v-if="calcViaje.quien === 'parroquia'" class="rounded-xl border border-acento/40 bg-acento/10 p-3 text-sm">
          Contacta al párroco de tu parroquia e indícale que inicie su solicitud para utilizar el módulo de peregrinaciones.</p>
        <template v-if="viaje">
          <div class="grid gap-4 sm:grid-cols-2">
            <PcInput v-model="calcViaje.participantes" etiqueta="Participantes" modo-entrada="numeric" patron="^[0-9]{1,5}$" mensaje-patron="Un número entero" />
            <PcInput v-model="calcViaje.organizadores" etiqueta="Organizadores" modo-entrada="numeric" patron="^[0-9]{1,4}$" mensaje-patron="Un número entero" />
          </div>
          <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="calcViaje.pagina" type="checkbox" class="size-5 accent-acento" />Con página pública del viaje (inscripción en línea, ayuda y becas)</label>
          <div class="rounded-2xl border border-acento/50 p-4">
            <p class="text-3xl font-semibold">Bs {{ monto(totalViaje) }} <span class="text-base font-normal text-suave">al mes</span></p>
            <p v-if="costoPagina" class="text-sm text-suave">Incluye la página pública: Bs {{ monto(costoPagina) }}</p>
            <p v-if="Number(viaje.cotizacion.descuento)" class="text-sm text-exito">Incluye {{ monto(viaje.cotizacion.descuento_pct) }} % de descuento (Bs {{ monto(viaje.cotizacion.descuento) }})</p>
            <p class="mt-1 text-sm text-suave">Unos Bs {{ monto(porPersona) }} por participante al mes. Se paga sólo mientras dura el viaje.</p>
          </div>
          <details class="rounded-2xl border border-borde p-4 text-sm">
            <summary class="cursor-pointer font-semibold">Cómo se calcula</summary>
            <ul class="mt-2 divide-y divide-borde">
              <li class="flex justify-between gap-4 py-2"><span>Cuota del viaje, con {{ viaje.tarifa.incluye_organizadores }} organizadores y {{ viaje.tarifa.incluye_participantes }} participantes</span><b class="shrink-0">Bs {{ monto(viaje.tarifa.cuota_mensual) }} al mes</b></li>
              <li class="flex justify-between gap-4 py-2"><span>Cada participante adicional</span><b class="shrink-0">Bs {{ monto(viaje.tarifa.extra_participante) }} al mes</b></li>
              <li class="flex justify-between gap-4 py-2"><span>Cada organizador o coordinador adicional</span><b class="shrink-0">Bs {{ monto(viaje.tarifa.extra_organizador) }} al mes</b></li>
              <li class="flex justify-between gap-4 py-2"><span>Página pública del viaje</span><b class="shrink-0">Bs {{ monto(viaje.tarifa.pagina_movimiento) }} al mes</b></li>
              <li class="flex justify-between gap-4 py-2"><span>La misma página para una parroquia sin el módulo de página web</span><b class="shrink-0">Bs {{ monto(viaje.tarifa.pagina_parroquia) }} al mes</b></li>
              <li class="flex justify-between gap-4 py-2"><span>Grupos desde {{ viaje.tarifa.umbral_participantes }} participantes</span><b class="shrink-0">{{ monto(viaje.tarifa.descuento_cantidad) }} % menos</b></li>
              <li class="flex justify-between gap-4 py-2"><span>Parroquias que ya usan Párroco Control</span><b class="shrink-0">{{ monto(viaje.tarifa.descuento_parroquia) }} % menos</b></li>
            </ul>
            <p class="mt-2 text-xs text-suave">Se aplica el mayor de los dos descuentos, que no alcanza a la página pública. Con el módulo de página web, la parroquia no paga nada adicional por ella.
              Quien ya tiene un usuario pagado en una parroquia no se cobra aparte. Las donaciones y los pagos van directo a las cuentas de quien organiza: no cobramos comisión.
              Los participantes son una estimación: se cobra cada mes por los que se activen en la plataforma.</p>
          </details>
        </template>
      </div>

      <form v-else id="form-solicitud" class="space-y-4" @submit.prevent="enviar">
        <p class="text-sm text-suave">{{ tipoSolicitud === 'PEREGRINACIONES'
          ? 'Solicita acceso al módulo de Peregrinaciones para tu movimiento, carisma o grupo de la Iglesia Católica en Bolivia.'
          : 'Solicita acceso a Párroco Control para tu parroquia. Elige tu diócesis y tus parroquias para preparar tu plan.' }}</p>
        <div v-if="registro?.activo" class="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Cómo quieres empezar">
          <label v-for="m in MODOS" :key="m.id" class="flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition" :class="modo === m.id ? 'border-acento bg-acento/10' : 'border-borde'">
            <input v-model="modo" type="radio" :value="m.id" class="mt-0.5 size-5 accent-acento" />
            <span><b>{{ m.titulo }}</b><span class="block text-suave">{{ m.texto }}</span></span>
          </label>
        </div>
        <div v-if="directo" class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="form.nombres" etiqueta="Nombres" autocompletar="given-name" requerido />
          <PcInput v-model="form.apellidos" etiqueta="Apellidos" autocompletar="family-name" requerido />
        </div>
        <PcInput v-else v-model="form.nombre" :etiqueta="tipoSolicitud === 'PEREGRINACIONES' ? 'Nombre completo del responsable' : 'Nombre completo'" autocompletar="name" requerido />
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="form.correo" etiqueta="Correo electrónico" tipo="email" autocompletar="email" :deshabilitado="directo && cuenta.verificado" requerido />
          <PcInput v-model="form.telefono" etiqueta="Celular" tipo="tel" autocompletar="tel-national" :requerido="tipoSolicitud === 'PEREGRINACIONES' || directo" />
        </div>
        <div v-if="directo" class="space-y-3 rounded-2xl border border-borde p-4">
          <template v-if="!cuenta.verificado">
            <p class="text-sm text-suave">Confirma que el correo es tuyo: te enviamos un código.</p>
            <PcBoton variante="secundario" icono="mail" :cargando="cuenta.enviando" @click="enviarCodigo">{{ cuenta.enviado ? 'Enviar otro código' : 'Enviar código' }}</PcBoton>
            <template v-if="cuenta.enviado">
              <PcOtp v-model="cuenta.codigo" etiqueta="Código recibido por correo" @completo="verificarCodigo" />
              <PcBoton icono="check" :cargando="cuenta.verificando" :deshabilitado="cuenta.codigo.length !== 6" @click="verificarCodigo">Confirmar correo</PcBoton>
            </template>
          </template>
          <template v-else>
            <p class="flex items-center gap-2 text-sm"><PcIcono nombre="verified" :tamano="18" class="text-exito" />Correo confirmado.</p>
            <PcInput v-if="cuenta.existe" v-model="cuenta.password" etiqueta="Contraseña de tu cuenta" tipo="password" autocompletar="current-password"
              ayuda="Ya tienes una cuenta con este correo: lo nuevo queda en ella" requerido />
            <div v-else class="grid gap-4 sm:grid-cols-2">
              <PcInput v-model="cuenta.password" etiqueta="Elige una contraseña" tipo="password" autocompletar="new-password" :ayuda="`Al menos ${cuenta.minimo} caracteres`" requerido />
              <PcInput v-model="cuenta.repetida" etiqueta="Repite la contraseña" tipo="password" autocompletar="new-password" requerido
                :error="cuenta.repetida && cuenta.repetida !== cuenta.password ? 'Las contraseñas no coinciden' : null" />
            </div>
          </template>
        </div>
        <template v-if="tipoSolicitud === 'PEREGRINACIONES'">
          <PcSelect v-if="!form.grupo_es_nuevo" v-model="form.id_grupo_iglesia" etiqueta="Movimiento, carisma o grupo" :opciones="portal?.grupos?.grupos ?? []" mostrar-descripcion requerido
            ayuda="Escriba para buscarlo" />
          <div v-else class="grid gap-4 sm:grid-cols-2">
            <PcInput v-model="form.grupo_nuevo" etiqueta="Nombre de su movimiento o grupo" requerido />
            <PcSelect v-model="form.id_tipo_grupo" etiqueta="Qué tipo de grupo es" :opciones="portal?.grupos?.tipos ?? []" :buscable="false" requerido />
          </div>
          <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="form.grupo_es_nuevo" type="checkbox" class="size-5 accent-acento" />Mi grupo no está en la lista: pedir que se cree</label>
          <PcSelect v-model="form.id_departamento" etiqueta="Departamento (opcional)" :opciones="portal?.grupos?.departamentos ?? []" :buscable="false" limpiable />
          <PcSelect v-if="directo" v-model="form.id_territorio" etiqueta="Municipio de la sede del movimiento" :buscar="buscarMunicipio" ayuda="Escriba el municipio" requerido />
          <div class="rounded-xl border border-borde bg-elevada px-3 py-2.5 text-sm">
            Plan elegido: <b>unos Bs {{ monto(totalViaje) }} al mes</b> · {{ calcViaje.participantes || 0 }} participante(s), {{ calcViaje.organizadores || 0 }} organizador(es){{ calcViaje.pagina ? ', con página pública del viaje' : '' }}.
            <button type="button" class="text-acento hover:underline" @click="paso = 'plan'">Cambiar</button>
            <span class="mt-1 block text-suave">La cantidad de participantes es sólo una estimación: Párroco Control cobra cada mes por los participantes que se activen en la plataforma, y esa cantidad puede subir o bajar en cualquier momento.</span>
          </div>
        </template>
        <template v-else>
          <div class="grid gap-4 sm:grid-cols-2">
            <PcSelect v-model="form.id_pais" etiqueta="País" :opciones="portal?.paises ?? []" :buscable="false" requerido @elegir="cargarDiocesis" />
            <PcSelect v-model="form.id_circunscripcion" etiqueta="Diócesis" :opciones="diocesis" mostrar-descripcion ayuda="Elija la diócesis" requerido @elegir="alElegirDiocesis" />
          </div>
          <PcSelect :key="form.id_circunscripcion ?? 0" v-model="form.sedes" etiqueta="Parroquia o parroquias" multiple :buscar="buscarSedeConNombre" :deshabilitar="!form.id_circunscripcion" ayuda="Escriba el nombre de la parroquia" @update:model-value="sincronizarParroquias" />
          <div class="space-y-2">
            <div class="flex gap-2">
              <PcInput v-model="sedeEscrita" class="flex-1" etiqueta="Mi parroquia no está en la lista" ayuda="Escriba su nombre" :deshabilitado="!form.id_circunscripcion" @keydown.enter.prevent="agregarEscrita" />
              <PcBoton variante="secundario" icono="add" class="self-end" :deshabilitado="sedeEscrita.trim().length < 3" @click="agregarEscrita">Agregar</PcBoton>
            </div>
            <ul v-if="form.escritas.length" class="flex flex-wrap gap-2">
              <li v-for="(n, i) in form.escritas" :key="n" class="inline-flex items-center gap-1 rounded-full bg-acento/15 py-1 pr-1 pl-3 text-sm text-acento">
                {{ n }}<button type="button" class="grid size-6 place-items-center" :aria-label="`Quitar ${n}`" @click="quitarEscrita(i)"><PcIcono nombre="close" :tamano="14" /></button>
              </li>
            </ul>
          </div>
          <div v-if="directo && elegidas.length" class="space-y-3 rounded-2xl border border-borde p-4">
            <p class="text-sm text-suave">¿En qué municipio está cada parroquia?</p>
            <PcSelect v-for="p in elegidas" :key="p.clave" v-model="municipios[p.clave]" :etiqueta="`Municipio de ${p.nombre}`" :buscar="buscarMunicipio" ayuda="Escriba el municipio" requerido />
          </div>
          <p class="rounded-xl border border-borde bg-elevada px-3 py-2.5 text-sm">
            Plan elegido: <b>Bs {{ entero(cotizacion?.mensual) }} al mes</b> · {{ eleccion.parroquias }} parroquia(s), {{ eleccion.templos }} templo(s) o capilla(s), {{ eleccion.usuarios }} usuario(s).
            <button type="button" class="text-acento hover:underline" @click="paso = 'plan'">Cambiar</button>
            <span v-if="promocion?.cantidad" class="block font-medium text-acento">{{ promocion.cantidad }} {{ unidad(promocion) }} gratis al suscribirse.</span>
          </p>
        </template>
        <PcTextarea v-if="!directo" v-model="form.mensaje" etiqueta="Mensaje (opcional)" />
        <div v-if="directo && registro?.contrato" class="space-y-2 rounded-2xl border border-borde p-4 text-sm">
          <p class="font-semibold">{{ registro.contrato.titulo }} (versión {{ registro.contrato.version }})</p>
          <button type="button" class="text-acento hover:underline" @click="verContrato = !verContrato">{{ verContrato ? 'Ocultar el contrato' : 'Leer el contrato' }}</button>
          <div v-if="verContrato" class="max-h-72 overflow-y-auto rounded-xl bg-elevada p-3"><PcTextoLegal :texto="registro.contrato.texto" /></div>
          <label class="flex min-h-11 items-start gap-3">
            <input v-model="acepto" type="checkbox" class="mt-0.5 size-5 shrink-0 accent-acento" />
            <span>Leí y acepto el contrato de servicio. Queda registrado que lo acepté, y vale como contrato firmado.</span>
          </label>
        </div>
        <div class="hidden" aria-hidden="true"><input v-model="form.sitio_web" type="text" tabindex="-1" autocomplete="off" /></div>
      </form>
      <template #pie>
        <PcBotonLimpiar v-if="paso === 'datos'" class="sm:mr-auto" @click="limpiar" />
        <PcBoton v-if="paso !== 'tipo'" variante="secundario" icono="arrow_back" @click="paso = PASOS[PASOS.indexOf(paso) - 1]">Atrás</PcBoton>
        <PcBoton v-else variante="secundario" @click="dialogoSolicitud = false">Cancelar</PcBoton>
        <PcBoton v-if="paso === 'plan'" :deshabilitado="!planListo" @click="paso = 'datos'">Siguiente: mis datos</PcBoton>
        <PcBoton v-else-if="paso === 'datos'" tipo="submit" form="form-solicitud" :cargando="cargando" :deshabilitado="directo && (!cuenta.verificado || !acepto)">{{ directo ? 'Registrarme y empezar' : 'Enviar solicitud' }}</PcBoton>
      </template>
    </PcDialog>

    <PcDialog v-model="dialogoColab" titulo="Quiero ser parte" ancho="amplio" formulario>
      <form id="form-colab" class="space-y-4" @submit.prevent="postular">
        <PcSelect v-model="colab.tipo" etiqueta="Ofrecer mis servicios como" :opciones="portal?.colaboradores.tipos ?? []" :buscable="false" requerido />
        <PcSelect v-if="esProfesional" v-model="colab.rubros" etiqueta="Rubros" :opciones="portal?.colaboradores.rubros ?? []" multiple requerido ayuda="Elija uno o varios" />
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="colab.nombres" etiqueta="Nombres" autocompletar="given-name" requerido />
          <PcInput v-model="colab.apellidos" etiqueta="Apellidos" autocompletar="family-name" requerido />
        </div>
        <PcInput v-model="colab.negocio" etiqueta="Negocio o empresa (opcional)" autocompletar="organization" />
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="colab.correo" etiqueta="Correo electrónico" tipo="email" autocompletar="email" requerido />
          <PcInput v-model="colab.celular" etiqueta="Celular" tipo="tel" autocompletar="tel-national" requerido />
        </div>
        <PcSelect v-model="colab.id_territorio" etiqueta="Municipio" :buscar="buscarMunicipio" limpiable ayuda="Escriba su municipio" />
        <PcTextarea v-model="colab.descripcion" etiqueta="Cuéntenos su experiencia" :largo="1000" />
        <label class="flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-borde bg-elevada p-3 text-center text-sm hover:bg-hover">
          <PcIcono nombre="upload_file" :tamano="26" class="text-acento" />
          <span class="font-medium">{{ cv ? cv.name : 'Subir currículum en PDF *' }}</span>
          <span class="text-suave">Hasta 5 MB. Sólo lo verá la empresa.</span>
          <input ref="entradaCv" type="file" accept="application/pdf,.pdf" class="sr-only" @change="(e) => (cv = e.target.files?.[0] ?? null)" />
        </label>
        <div class="hidden" aria-hidden="true"><input v-model="colab.sitio_web" type="text" tabindex="-1" autocomplete="off" /></div>
      </form>
      <template #pie>
        <PcBotonLimpiar class="sm:mr-auto" @click="limpiarColab" />
        <PcBoton variante="secundario" @click="dialogoColab = false">Cancelar</PcBoton>
        <PcBoton tipo="submit" form="form-colab" :cargando="postulando">Enviar mis datos</PcBoton>
      </template>
    </PcDialog>

    <PcSoporte con-barra />

    <PcDialog :model-value="Boolean(moduloAbierto)" :titulo="moduloAbierto?.titulo ?? ''" @update:model-value="moduloAbierto = null">
      <img v-if="moduloAbierto" :src="moduloAbierto === peregrinacion ? fotos?.PEREGRINACIONES.src : `/img/modulos/${moduloAbierto.imagen}.svg`" alt="" class="mb-4 aspect-video w-full rounded-xl object-cover" />
      <p class="text-suave">{{ moduloAbierto?.descripcion }}</p>
      <h3 class="mt-4 font-semibold">Funcionalidades</h3>
      <ul class="mt-2 space-y-2">
        <li v-for="f in moduloAbierto?.funciones ?? []" :key="f" class="flex gap-2 text-sm"><PcIcono nombre="check_circle" :tamano="20" class="shrink-0 text-acento" />{{ f }}</li>
      </ul>
      <p v-if="moduloAbierto && moduloAbierto !== peregrinacion" class="mt-4 text-sm font-medium">{{ moduloAbierto.incluido_base ? 'Incluido en el plan base' : 'Módulo adicional' }} · {{ estados[moduloAbierto.estado].texto }}</p>
      <template #pie>
        <PcBoton v-if="moduloAbierto && videosDe(moduloAbierto).length" variante="secundario" icono="play_circle" @click="verVideos(moduloAbierto.titulo, videosDe(moduloAbierto))">Ver video</PcBoton>
        <PcBoton v-if="moduloAbierto === peregrinacion" icono="edit_note" @click="moduloAbierto = null; abrirSolicitud('PEREGRINACIONES')">Solicitar</PcBoton>
        <PcBoton v-else @click="moduloAbierto = null">Entendido</PcBoton>
      </template>
    </PcDialog>

    <PcDialog :model-value="Boolean(videosAbiertos)" :titulo="videosAbiertos?.titulo ?? ''" ancho="amplio" @update:model-value="videosAbiertos = null">
      <PcVideosReproductor v-if="videosAbiertos" :key="videosAbiertos.titulo" :videos="videosAbiertos.videos" />
    </PcDialog>

    <PcDialog v-model="proyecto" :titulo="config.proyecto_titulo ?? 'Hecho en Bolivia'">
      <p class="leading-relaxed text-suave">{{ config.proyecto_texto }}</p>
      <template #pie><PcBoton @click="proyecto = false">Entendido</PcBoton></template>
    </PcDialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { api, ErrorApi, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';
import { elegirFotos } from '@/utils/imagen';

// Secciones del menú; las principales van además en la barra inferior, en todas las pantallas.
const SECCIONES = [
  { id: 'que-es', nombre: 'Qué es Párroco Control', icono: 'info' },
  { id: 'modulos', nombre: 'Módulos', icono: 'widgets' },
  { id: 'peregrinaciones', nombre: 'Peregrinaciones', icono: 'luggage' },
  { id: 'seguridad', nombre: 'Seguridad', icono: 'shield_lock' },
  { id: 'solicitud', nombre: 'Solicitar', icono: 'edit_note' },
  { id: 'trabaja', nombre: 'Trabaja con nosotros', icono: 'work' },
];
// «Solicitar» abre directamente la solicitud: primero el plan y después los datos.
const rapidas = computed(() => [{ id: 'inicio', nombre: 'Inicio', icono: 'home' }, { id: 'modulos', nombre: 'Módulos', icono: 'widgets' },
  ...(peregrinacion.value ? [{ id: 'peregrinaciones', nombre: 'Peregrinaciones', icono: 'luggage' }] : []), { id: 'solicitar', nombre: 'Solicitar', icono: 'edit_note' }]);
const botonBarra = 'flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[11px] text-suave transition hover:text-texto sm:text-xs';
const conDonaciones = ref(false);
const secciones = computed(() => [...SECCIONES.filter((s) => (s.id !== 'peregrinaciones' || peregrinacion.value) && (s.id !== 'que-es' || portal.value?.quienes?.resumen)),
  ...(conDonaciones.value ? [{ id: 'apoya', nombre: 'Apoya este proyecto', icono: 'volunteer_activism' }] : [])]);
const enlaceCard = 'inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-acento hover:underline';
const mosaico = 'flex min-h-24 flex-col items-start justify-between gap-2 rounded-2xl border border-borde bg-superficie p-3 text-left text-sm font-semibold transition hover:bg-hover';
const menuAbierto = ref(false);
const botonCerrar = ref(null);
// Se cierra primero: con el menú abierto la página no se desplaza.
const irA = async (id) => {
  menuAbierto.value = false;
  if (id === 'peregrinaciones') detenido.value = true;
  await nextTick();
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  history.replaceState(null, '', `#${id}`);
};
watch(menuAbierto, async (abierto) => {
  document.body.style.overflow = abierto ? 'hidden' : '';
  if (abierto) { await nextTick(); botonCerrar.value?.focus(); }
});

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

// Fotos de esta visita, elegidas al azar entre las de cada lugar (las de siempre si el portal no responde).
const fotos = ref(null);

const estados = {
  DISPONIBLE: { texto: 'Disponible', tono: 'exito' },
  EN_DESARROLLO: { texto: 'En desarrollo', tono: 'info' },
  PLANIFICADO: { texto: 'Planificado', tono: 'neutro' },
};

const textosColaborador = [
  { icono: 'storefront', titulo: 'Comercializadores', texto: 'Presente el sistema a las parroquias de su zona.' },
  { icono: 'history_edu', titulo: 'Transcriptores de libros', texto: 'Pase a digital los libros sacramentales de las parroquias.' },
  { icono: 'construction', titulo: 'Profesionales y negocios', texto: 'Catering, flores, limpieza, plomería, diseño gráfico y otros servicios.' },
];

const periodos = [{ id: 'mes', nombre: 'Mensual' }, { id: 'anio', nombre: 'Anual' }];
const contadores = [
  { clave: 'parroquias', nombre: 'Parroquias', incluye: 'incluye_parroquias', extra: 'extra_parroquia' },
  { clave: 'templos', nombre: 'Templos y capillas', incluye: 'incluye_templos', extra: 'extra_templo' },
  { clave: 'usuarios', nombre: 'Usuarios', incluye: 'incluye_usuarios', extra: 'extra_usuario' },
];

const sesion = useSesion();
const viaje = ref(null);
const calcViaje = reactive({ participantes: '40', organizadores: '3', quien: null, pagina: false });
const costoPagina = computed(() => (calcViaje.pagina ? Number((calcViaje.quien === 'parroquia' ? viaje.value?.tarifa.pagina_parroquia : viaje.value?.tarifa.pagina_movimiento) ?? 0) : 0));
const totalViaje = computed(() => Number(viaje.value?.cotizacion.monto ?? 0) + costoPagina.value);
const porPersona = computed(() => (Number(calcViaje.participantes) ? totalViaje.value / Number(calcViaje.participantes) : 0));
let esperaViaje = null;
const cotizarViaje = () => {
  clearTimeout(esperaViaje);
  esperaViaje = setTimeout(async () => {
    const x = new URLSearchParams({ participantes: calcViaje.participantes || '0', organizadores: calcViaje.organizadores || '0', parroquia: String(calcViaje.quien === 'parroquia') });
    viaje.value = await api.get(`/publico/peregrinaciones/tarifa?${x}`).catch(() => viaje.value);
  }, 300);
};
watch(calcViaje, cotizarViaje);
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: postulando, ejecutar: ejecutarPostulacion } = useCarga();

const portal = ref(null);
const periodo = ref('mes');
const anio = new Date().getFullYear();
const proyecto = ref(false);
const moduloAbierto = ref(null);
const cotizacion = ref(null);
const promocion = ref(null);
const diocesis = ref([]);
const sedeEscrita = ref('');
const eleccion = reactive({ parroquias: 1, templos: 1, usuarios: 3, modulos: [] });
const VACIO = { nombre: '', nombres: '', apellidos: '', id_territorio: null, correo: '', telefono: '', id_pais: null, id_circunscripcion: null, sedes: [], escritas: [], mensaje: '', sitio_web: '',
  id_grupo_iglesia: null, grupo_es_nuevo: false, grupo_nuevo: '', id_tipo_grupo: null, id_departamento: null };
const dialogoSolicitud = ref(false);
// Registro directo: con contrato publicado se puede empezar en el acto; si no, sólo se envía la solicitud.
const MODOS = [{ id: 'directo', titulo: 'Empezar ahora', texto: 'Creas tu cuenta y usas el sistema desde hoy.' },
  { id: 'solicitud', titulo: 'Enviar solicitud', texto: 'Te escribimos para habilitar tu acceso.' }];
const router = useRouter();
const registro = ref(null);
const modo = ref('solicitud');
const directo = computed(() => Boolean(registro.value?.activo) && modo.value === 'directo');
const CUENTA_VACIA = { codigo: '', enviado: false, enviando: false, verificando: false, verificado: false, existe: false, minimo: 8, password: '', repetida: '' };
const cuenta = reactive({ ...CUENTA_VACIA });
const municipios = reactive({});
const acepto = ref(false);
const verContrato = ref(false);
const nombresSede = reactive({});
const dialogoColab = ref(false);
const tipoSolicitud = ref('PARROQUIA');
const form = reactive({ ...VACIO, sedes: [], escritas: [] });
const COLAB_VACIO = { tipo: null, rubros: [], nombres: '', apellidos: '', negocio: '', correo: '', celular: '', id_territorio: null, descripcion: '', sitio_web: '' };
const colab = reactive({ ...COLAB_VACIO, rubros: [] });
const cv = ref(null);
const entradaCv = ref(null);

const config = computed(() => portal.value?.configuracion ?? {});
const adicionales = computed(() => (portal.value?.modulos ?? []).filter((m) => !m.incluido_base));
const esProfesional = computed(() => (portal.value?.colaboradores.tipos ?? []).find((x) => x.id === colab.tipo)?.codigo === 'PROFESIONAL');

const entero = (v) => Number(v ?? 0).toLocaleString('es-BO');
const monto = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: Number.isInteger(Number(v)) ? 0 : 2 });
const unidad = (p) => (p.unidad === 'MESES' ? (p.cantidad === 1 ? 'mes' : 'meses') : (p.cantidad === 1 ? 'día' : 'días'));

const cambiar = (clave, n) => {
  eleccion[clave] = Math.max(1, Math.min(500, eleccion[clave] + n));
};

let retardo;
watch(eleccion, () => {
  clearTimeout(retardo);
  retardo = setTimeout(async () => {
    cotizacion.value = await api.post('/publico/cotizar', { ...eleccion }).catch(() => cotizacion.value);
  }, 200);
}, { deep: true });

const cargarPromocion = async (id) => {
  promocion.value = await api.get(`/publico/promocion?circunscripcion=${id}`).catch(() => null);
};

const cargarDiocesis = async () => {
  form.id_circunscripcion = null;
  form.sedes = [];
  diocesis.value = form.id_pais ? (await api.get(`/publico/diocesis?pais=${form.id_pais}`)).datos : [];
  if (form.id_pais) await cargarPromocion(form.id_pais);
};

const alElegirDiocesis = () => {
  form.sedes = [];
  if (form.id_circunscripcion) cargarPromocion(form.id_circunscripcion);
};

const buscarSede = async (texto) => (await api.get(`/publico/sedes?circunscripcion=${form.id_circunscripcion}&buscar=${encodeURIComponent(texto)}`)).datos;
const buscarMunicipio = async (texto) => (await api.get(`/publico/territorios?buscar=${encodeURIComponent(texto)}`)).datos;

// La cantidad del plan sigue a las parroquias que eligió, sin bajar de lo que ya pidió.
const sincronizarParroquias = () => {
  eleccion.parroquias = Math.max(1, form.sedes.length + form.escritas.length);
};
const agregarEscrita = () => {
  const n = sedeEscrita.value.trim();
  if (n.length >= 3 && !form.escritas.includes(n)) form.escritas.push(n);
  sedeEscrita.value = '';
  sincronizarParroquias();
};
const quitarEscrita = (i) => {
  form.escritas.splice(i, 1);
  sincronizarParroquias();
};

// Las parroquias elegidas, del directorio o escritas, con un nombre para pedir su municipio.
const elegidas = computed(() => [...form.sedes.map((id) => ({ clave: `s${id}`, id_sede: id, nombre: nombresSede[id] ?? 'la parroquia elegida' })),
  ...form.escritas.map((nombre) => ({ clave: `e${nombre}`, nombre }))]);
const buscarSedeConNombre = async (texto) => {
  const lista = await buscarSede(texto);
  lista.forEach((s) => { nombresSede[s.id] = s.nombre; });
  return lista;
};
watch(() => form.correo, () => { if (!cuenta.verificado) Object.assign(cuenta, { codigo: '', enviado: false }); });
const enviarCodigo = async () => {
  cuenta.enviando = true;
  try {
    const r = await api.post('/publico/registro/codigo', { correo: form.correo });
    cuenta.enviado = true;
    toasts.exito(r.mensaje);
  } catch (e) {
    toasts.error(e.message);
  } finally {
    cuenta.enviando = false;
  }
};
const verificarCodigo = async () => {
  if (cuenta.codigo.length !== 6 || cuenta.verificando) return;
  cuenta.verificando = true;
  try {
    const r = await api.post('/publico/registro/verificar', { correo: form.correo, codigo: cuenta.codigo });
    Object.assign(cuenta, { verificado: true, existe: r.cuentaExiste, minimo: r.minimo });
  } catch (e) {
    toasts.error(e.message);
  } finally {
    cuenta.verificando = false;
  }
};

const limpiar = () => {
  Object.assign(cuenta, CUENTA_VACIA);
  Object.keys(municipios).forEach((k) => { delete municipios[k]; });
  acepto.value = false;
  const pais = portal.value?.paises[0]?.id ?? null;
  Object.assign(form, VACIO, { sedes: [], escritas: [], id_pais: pais });
  sedeEscrita.value = '';
  if (pais) cargarDiocesis();
};

// ---------------------------------------------------------------- solicitud por pasos
// Sin tipo (desde la barra o el inicio) empieza preguntando qué necesita; con tipo, va directo al plan.
const PASOS = ['tipo', 'plan', 'datos'];
const TIPOS = [
  { id: 'PARROQUIA', icono: 'church', titulo: 'Para una parroquia', texto: 'El párroco suscribe una o varias parroquias y elige los módulos que necesita.' },
  { id: 'PEREGRINACIONES', icono: 'luggage', titulo: 'Para un movimiento, carisma o grupo', texto: 'El módulo de peregrinaciones para organizar sus viajes, sin necesidad de ser una parroquia.' },
];
const paso = ref('tipo');
const tituloSolicitud = computed(() => {
  if (paso.value === 'tipo') return '¿Qué necesitas?';
  const pere = tipoSolicitud.value === 'PEREGRINACIONES';
  if (paso.value === 'plan') return pere ? 'Arma tu plan de peregrinaciones' : 'Arma el plan de tu parroquia';
  return pere ? 'Solicitud del módulo de peregrinaciones' : 'Solicitud de acceso para tu parroquia';
});
// Una parroquia no pide peregrinaciones por aquí: lo hace su párroco.
const planListo = computed(() => tipoSolicitud.value === 'PARROQUIA' ? Boolean(cotizacion.value) : calcViaje.quien === 'movimiento' && Boolean(viaje.value));
const elegirTipo = (tipo) => {
  tipoSolicitud.value = tipo;
  paso.value = 'plan';
};
const abrirSolicitud = (tipo = null) => {
  menuAbierto.value = false;
  if (tipo) elegirTipo(tipo); else paso.value = 'tipo';
  if (tipo === 'PEREGRINACIONES' && !calcViaje.quien) calcViaje.quien = 'movimiento';
  dialogoSolicitud.value = true;
};

// ---------------------------------------------------------------- módulos y videos
const peregrinacion = computed(() => portal.value?.peregrinaciones ?? null);
const modulosPlan = computed(() => (portal.value?.modulos ?? []).filter((m) => m.id !== peregrinacion.value?.id));
const modulosBase = computed(() => modulosPlan.value.filter((m) => m.incluido_base));
const modulosAdicionales = computed(() => modulosPlan.value.filter((m) => !m.incluido_base));

// Fila de adicionales: borde dorado neón y avance automático cada pocos segundos. Se pausa con el mouse encima o el foco
// dentro, se detiene del todo cuando la persona la mueve, y no se mueve sola si pidió menos movimiento.
const dorado = 'overflow-hidden rounded-2xl border-2 border-dorado/70 bg-superficie shadow-[0_0_16px_color-mix(in_oklab,var(--pc-dorado)_40%,transparent)] transition hover:-translate-y-0.5 hover:border-dorado hover:shadow-[0_0_26px_color-mix(in_oklab,var(--pc-dorado)_65%,transparent)]';
const flechaSlide = 'flex size-11 items-center justify-center rounded-full border border-dorado/60 text-dorado transition hover:bg-dorado/10';
const carrusel = ref(null);
const pausado = ref(false);
const detenido = ref(false);
const deslizar = (paso) => {
  const c = carrusel.value;
  if (!c) return;
  const ancho = c.querySelector('article:last-child')?.offsetWidth ?? 300;
  const alFinal = c.scrollLeft + c.clientWidth >= c.scrollWidth - 8;
  if (paso > 0 && alFinal) c.scrollTo({ left: 0, behavior: 'smooth' });
  else c.scrollBy({ left: paso * (ancho + 16), behavior: 'smooth' });
};
let avance = null;
onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  avance = setInterval(() => { if (!pausado.value && !detenido.value && !document.hidden) deslizar(1); }, 4500);
});
onBeforeUnmount(() => clearInterval(avance));
const videos = computed(() => portal.value?.videos ?? []);
const videosQueEs = computed(() => videos.value.filter((v) => v.seccion === 'QUE_ES'));
const videosDe = (m) => videos.value.filter((v) => v.seccion === 'MODULOS' && v.id_modulo === m.id);
const videosAbiertos = ref(null);
const verVideos = (titulo, lista) => { videosAbiertos.value = { titulo, videos: lista }; };

const registrarDirecto = () => ejecutar(async () => {
  if (!cuenta.existe && cuenta.password !== cuenta.repetida) throw new ErrorApi(0, 'Las contraseñas no coinciden');
  const comun = { tipo: tipoSolicitud.value, correo: form.correo, codigo: cuenta.codigo, password: cuenta.password, nombres: form.nombres, apellidos: form.apellidos,
    telefono: form.telefono, acepto_contrato: acepto.value, id_contrato_version: registro.value.contrato.id, sitio_web: form.sitio_web };
  const datos = tipoSolicitud.value === 'PEREGRINACIONES'
    ? { ...comun, id_grupo_iglesia: form.grupo_es_nuevo ? null : form.id_grupo_iglesia, grupo_nuevo: form.grupo_es_nuevo ? form.grupo_nuevo : null,
        id_tipo_grupo: form.grupo_es_nuevo ? form.id_tipo_grupo : null, id_departamento: form.id_departamento, id_territorio: form.id_territorio,
        participantes: calcViaje.participantes, organizadores: calcViaje.organizadores, con_pagina: calcViaje.pagina }
    : { ...comun, id_circunscripcion: form.id_circunscripcion, templos: eleccion.templos, usuarios: eleccion.usuarios, modulos: eleccion.modulos,
        parroquias: elegidas.value.map((p) => ({ ...(p.id_sede ? { id_sede: p.id_sede } : { nombre: p.nombre }), id_territorio: municipios[p.clave] ?? null })) };
  const { mensaje } = await api.post('/publico/registro', datos);
  toasts.exito(mensaje);
  dialogoSolicitud.value = false;
  limpiar();
  router.push('/login');
});

const enviar = () => (directo.value ? registrarDirecto() : enviarSolicitud());
const enviarSolicitud = () => ejecutar(async () => {
  const comun = { tipo: tipoSolicitud.value, nombre: form.nombre, correo: form.correo, telefono: form.telefono, mensaje: form.mensaje, sitio_web: form.sitio_web };
  const grupo = (portal.value?.grupos?.grupos ?? []).find((g) => g.id === form.id_grupo_iglesia);
  const { mensaje } = await api.post('/publico/contacto', tipoSolicitud.value === 'PEREGRINACIONES'
    ? { ...comun, id_grupo_iglesia: form.grupo_es_nuevo ? null : form.id_grupo_iglesia, grupo_nuevo: form.grupo_es_nuevo ? form.grupo_nuevo : null,
        id_tipo_grupo: form.grupo_es_nuevo ? form.id_tipo_grupo : null, grupo_nombre: form.grupo_es_nuevo ? form.grupo_nuevo : grupo?.nombre, id_departamento: form.id_departamento,
        participantes: calcViaje.participantes, organizadores: calcViaje.organizadores, con_pagina: calcViaje.pagina }
    : { ...comun, id_circunscripcion: form.id_circunscripcion, parroquias: [...form.sedes.map((id) => ({ id_sede: id })), ...form.escritas.map((nombre) => ({ nombre }))],
        templos: eleccion.templos, usuarios: eleccion.usuarios, modulos: eleccion.modulos });
  toasts.exito(mensaje);
  limpiar();
  dialogoSolicitud.value = false;
});

const limpiarColab = () => {
  Object.assign(colab, COLAB_VACIO, { rubros: [] });
  cv.value = null;
  if (entradaCv.value) entradaCv.value.value = '';
};

const postular = () => ejecutarPostulacion(async () => {
  if (!cv.value) throw new ErrorApi(0, 'Suba su currículum en PDF');
  if (cv.value.size > 5 * 1024 * 1024) throw new ErrorApi(0, 'El currículum debe pesar hasta 5 MB');
  const { mensaje, id, token } = await api.post('/publico/colaboradores', { ...colab });
  await subirArchivo(`/publico/colaboradores/${id}/cv`, cv.value, { tipo: 'application/pdf', headers: { 'X-Token': token } });
  toasts.exito(mensaje);
  limpiarColab();
  dialogoColab.value = false;
});

onBeforeUnmount(() => { document.body.style.overflow = ''; });

onMounted(async () => {
  try {
    cotizarViaje();
    portal.value = await api.get('/publico/portal');
    fotos.value = elegirFotos(portal.value.imagenes);
    registro.value = await api.get('/publico/registro').catch(() => null);
    if (registro.value?.activo) modo.value = 'directo';
    eleccion.parroquias = portal.value.plan.incluye_parroquias;
    eleccion.templos = portal.value.plan.incluye_templos;
    eleccion.usuarios = portal.value.plan.incluye_usuarios;
    cotizacion.value = await api.post('/publico/cotizar', { ...eleccion });
    form.id_pais = portal.value.paises[0]?.id ?? null;
    if (form.id_pais) await cargarDiocesis();
  } catch (e) {
    fotos.value ??= elegirFotos(null);
    toasts.error(e.message);
  }
});
</script>
