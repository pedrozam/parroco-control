<template>
  <section v-if="c.coordino.length || c.grupo || c.transportes.length || c.hospedajes.length" class="space-y-3 rounded-2xl border border-borde bg-superficie p-4 text-sm">
    <h3 class="font-titulo text-lg font-semibold">Transporte, hospedaje y grupo</h3>

    <RouterLink v-for="g in c.coordino" :key="g.id" :to="`/grupo-viaje/${g.id}`" class="flex flex-wrap items-center gap-2 rounded-xl border border-acento/50 bg-acento/5 p-3 font-medium">
      <PcIcono nombre="diversity_3" :tamano="20" class="text-acento" /><span class="flex-1">Coordinas {{ g.nombre }}: pasar lista, encargos y fichas</span>
      <span v-if="Number(g.pendientes)" class="rounded-full bg-alerta/20 px-2 text-xs text-alerta">{{ g.pendientes }} por entregar</span>
    </RouterLink>

    <div v-if="c.grupo" class="rounded-xl bg-hover p-3">
      <p class="font-semibold">Tu grupo: {{ c.grupo.nombre }}</p>
      <p v-for="(x, k) in c.grupo.coordinadores" :key="k">Coordina {{ x.nombre }}<a v-if="x.telefono" :href="`tel:${x.telefono}`" class="ml-1 text-acento">{{ x.telefono }}</a></p>
    </div>

    <div v-for="x in c.transportes" :key="x.id" class="rounded-xl border border-borde p-3">
      <p class="font-semibold">{{ x.nombre }}: {{ x.origen }} a {{ x.destino }}</p>
      <p>{{ fechaLarga(x.fecha) }}. Te esperan de {{ x.hora_desde }} a {{ x.hora_hasta }}{{ x.punto_encuentro ? ` en ${x.punto_encuentro}` : '' }}.</p>
      <p v-if="x.contacto || x.telefono" class="text-suave">{{ x.contacto }}<a v-if="x.telefono" :href="`tel:${x.telefono}`" class="ml-1 text-acento">{{ x.telefono }}</a></p>
      <p v-if="x.notas" class="text-suave">{{ x.notas }}</p>
    </div>

    <div v-for="h in c.hospedajes" :key="h.id" class="rounded-xl border border-borde p-3">
      <p class="font-semibold">{{ h.nombre }}<span class="font-normal text-suave"> · {{ h.tipo_nombre }}</span></p>
      <p v-if="h.direccion">{{ h.direccion }}</p>
      <p v-if="h.anfitrion">Te recibe {{ h.anfitrion }}<a v-if="h.telefono" :href="`tel:${h.telefono}`" class="ml-1 text-acento">{{ h.telefono }}</a></p>
      <p>Entrada: {{ fechaLarga(h.entrada_fecha) }}, de {{ h.entrada_desde }} a {{ h.entrada_hasta }}. Salida: {{ fechaLarga(h.salida_fecha) }}{{ h.salida_hora ? `, ${h.salida_hora}` : '' }}.</p>
      <p>Habitación: <b>{{ h.habitacion }}</b>{{ h.comparte.length ? ` · con ${h.comparte.join(', ')}` : '' }}</p>
      <p v-if="h.notas" class="text-suave">{{ h.notas }}</p>
    </div>
  </section>
</template>

<script setup>
// Lo que el participante necesita saber para moverse en el viaje; y, si coordina, el acceso a su grupo.
defineProps({ c: { type: Object, required: true } });
const fechaLarga = (x) => new Date(`${String(x).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' });
</script>
