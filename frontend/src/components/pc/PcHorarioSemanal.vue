<template>
  <!-- Días de trabajo de la semana; cada día marcado lleva uno o dos turnos (por ejemplo, mañana y tarde). -->
  <fieldset class="space-y-2">
    <legend class="mb-1 text-sm font-medium">{{ etiqueta }}<span v-if="requerido" class="text-peligro"> *</span></legend>
    <p v-if="ayuda" class="text-xs text-suave">{{ ayuda }}</p>
    <div class="divide-y divide-borde rounded-2xl border border-borde">
      <div v-for="d in DIAS" :key="d.id" class="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2">
        <label class="flex min-h-11 w-32 shrink-0 items-center gap-3 text-sm font-medium">
          <input type="checkbox" class="size-5 accent-acento" :checked="Boolean(dia(d.id))" @change="alternar(d.id, $event.target.checked)" />
          {{ d.nombre }}
        </label>
        <template v-if="dia(d.id)">
          <div v-for="(t, k) in dia(d.id).turnos" :key="k" class="flex items-center gap-2">
            <span v-if="dia(d.id).turnos.length > 1" class="text-xs text-suave">{{ k === 0 ? 'Mañana' : 'Tarde' }}</span>
            <input v-model="t.desde" type="time" required class="min-h-10 rounded-lg border border-borde bg-elevada px-2 text-sm" :aria-label="`${d.nombre}, entrada del turno ${k + 1}`" />
            <span class="text-suave">a</span>
            <input v-model="t.hasta" type="time" required class="min-h-10 rounded-lg border border-borde bg-elevada px-2 text-sm" :aria-label="`${d.nombre}, salida del turno ${k + 1}`" />
            <button v-if="k === 1" type="button" class="grid size-9 place-items-center rounded-lg text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar el segundo turno del ${d.nombre}`"
              @click="dia(d.id).turnos.splice(1, 1)"><PcIcono nombre="close" :tamano="18" /></button>
          </div>
          <button v-if="dia(d.id).turnos.length < 2" type="button" class="min-h-9 rounded-lg px-2 text-xs font-semibold text-acento hover:bg-hover"
            @click="dia(d.id).turnos.push({ desde: '15:00', hasta: '19:00' })">+ Segundo turno</button>
        </template>
        <span v-else class="text-xs text-suave">No viene</span>
      </div>
    </div>
    <div v-if="modelo.length > 1" class="flex justify-end">
      <PcBoton variante="secundario" icono="content_copy" @click="copiar">Copiar el horario del {{ nombreDia(modelo[0].dia) }} a los demás días marcados</PcBoton>
    </div>
  </fieldset>
</template>

<script setup>
// v-model: [{ dia: 1..7 (lunes a domingo), turnos: [{ desde: 'HH:MM', hasta: 'HH:MM' }, …hasta 2] }], ordenado por día.
const modelo = defineModel({ type: Array, default: () => [] });
defineProps({
  etiqueta: { type: String, default: 'Días y horario de trabajo' },
  ayuda: { type: String, default: '' },
  requerido: { type: Boolean, default: false },
});

const DIAS = [
  { id: 1, nombre: 'Lunes' }, { id: 2, nombre: 'Martes' }, { id: 3, nombre: 'Miércoles' }, { id: 4, nombre: 'Jueves' },
  { id: 5, nombre: 'Viernes' }, { id: 6, nombre: 'Sábado' }, { id: 7, nombre: 'Domingo' },
];
const nombreDia = (id) => DIAS.find((d) => d.id === id)?.nombre.toLowerCase() ?? '';
const dia = (id) => modelo.value.find((d) => d.dia === id);

const alternar = (id, marcar) => {
  if (!marcar) {
    modelo.value = modelo.value.filter((d) => d.dia !== id);
    return;
  }
  // Un día nuevo toma el horario del último marcado, o el de oficina.
  const base = modelo.value.at(-1)?.turnos ?? [{ desde: '08:00', hasta: '12:00' }];
  modelo.value = [...modelo.value, { dia: id, turnos: base.map((t) => ({ ...t })) }].sort((a, b) => a.dia - b.dia);
};

const copiar = () => {
  const turnos = modelo.value[0].turnos;
  modelo.value = modelo.value.map((d) => ({ dia: d.dia, turnos: turnos.map((t) => ({ ...t })) }));
};
</script>
