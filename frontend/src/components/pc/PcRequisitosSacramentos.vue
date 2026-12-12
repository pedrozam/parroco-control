<template>
  <div class="space-y-3">
    <details v-for="(s, i) in sacramentos" :key="s.id" class="group rounded-2xl border border-borde bg-superficie" :open="i === 0">
      <summary class="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 py-3">
        <span class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-acento/15 text-acento"><PcIcono :nombre="s.curso_publico && !s.requisitos_publicos ? 'school' : 'checklist'" :tamano="22" /></span>
        <span class="flex-1">
          <span class="block font-titulo text-xl font-semibold">{{ s.nombre }}</span>
          <span class="block text-sm text-suave">{{ resumen(s) }}</span>
        </span>
        <PcIcono nombre="expand_more" :tamano="24" class="shrink-0 text-suave transition group-open:rotate-180" />
      </summary>
      <div class="space-y-5 border-t border-borde px-5 py-5">
        <PcRequisitosLista v-if="s.requisitos_publicos" :requisitos="s.requisitos" />
        <div v-if="s.curso_publico && s.curso" class="space-y-3">
          <h3 class="flex items-center gap-2 font-semibold"><PcIcono nombre="school" :tamano="20" class="text-acento" />Curso o catequesis</h3>
          <p class="whitespace-pre-line text-sm">{{ s.curso.texto }}</p>
          <div v-for="c in s.curso.cursos" :key="c.id" class="rounded-xl border border-borde bg-fondo p-4">
            <p class="font-medium">{{ c.nombre }}</p>
            <p class="text-sm text-suave">Del {{ fecha(c.fecha_inicio) }} al {{ fecha(c.fecha_fin) }} · se reserva hasta el {{ fecha(c.fecha_inicio) }}</p>
            <ul class="mt-3 grid gap-2 sm:grid-cols-2">
              <li v-for="g in c.grupos" :key="g.id" class="flex flex-col gap-2 rounded-xl border border-borde bg-superficie p-3 text-sm">
                <span class="font-medium">{{ g.nombre }}</span>
                <span class="text-suave">{{ [g.dias, g.hora, g.lugar].filter(Boolean).join(' · ') || 'Horario por confirmar' }}</span>
                <span v-if="g.cupo" :class="g.libres ? 'text-exito' : 'text-peligro'">{{ g.libres ? (g.libres === 1 ? 'Queda 1 lugar' : `Quedan ${g.libres} lugares`) : 'Sin lugares' }}</span>
                <PcBoton variante="secundario" icono="event_seat" class="self-start" :deshabilitado="g.cupo != null && !g.libres" @click="$emit('reservar', { sacramento: s, curso: c, grupo: g })">Reservar cupo</PcBoton>
              </li>
            </ul>
          </div>
        </div>
        <p v-if="s.indicaciones" class="flex gap-2 rounded-xl bg-hover/60 p-3 text-sm whitespace-pre-line"><PcIcono nombre="info" :tamano="20" class="shrink-0 text-acento" />{{ s.indicaciones }}</p>
      </div>
    </details>
  </div>
</template>

<script setup>
// Requisitos y cursos que la parroquia publicó para cada sacramento, con la reserva de cupo en los grupos abiertos.
defineProps({ sacramentos: { type: Array, required: true } });
defineEmits(['reservar']);

const fecha = (v) => new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { day: 'numeric', month: 'long' });
const resumen = (s) => [
  s.requisitos_publicos ? `${s.requisitos.length} ${s.requisitos.length === 1 ? 'requisito' : 'requisitos'}` : null,
  s.curso_publico ? (s.curso?.cursos?.length ? 'curso con inscripción abierta' : 'pide curso') : null,
].filter(Boolean).join(' · ');
</script>
