<template>
  <PcDialog v-model="abierto" titulo="Cambiar plan">
    <form id="form-cambio-plan" class="space-y-4" @submit.prevent="guardar">
      <div class="grid gap-4 sm:grid-cols-3">
        <PcInput v-model="form.parroquias" etiqueta="Parroquias" modo-entrada="numeric" patron="^[1-9][0-9]{0,2}$" mensaje-patron="Entre 1 y 999" requerido />
        <PcInput v-model="form.templos" etiqueta="Templos y capillas" modo-entrada="numeric" patron="^[1-9][0-9]{0,2}$" mensaje-patron="Entre 1 y 999" requerido />
        <PcInput v-model="form.usuarios" etiqueta="Usuarios" modo-entrada="numeric" patron="^[1-9][0-9]{0,2}$" mensaje-patron="Entre 1 y 999" requerido />
      </div>
      <p class="text-xs text-suave">
        En uso: {{ uso.parroquias }} {{ uso.parroquias === 1 ? 'parroquia' : 'parroquias' }}, {{ uso.templos }} {{ uso.templos === 1 ? 'templo o capilla' : 'templos o capillas' }} y {{ uso.usuarios }} {{ uso.usuarios === 1 ? 'usuario' : 'usuarios' }}.
        <template v-if="!empresa"> Al sumar parroquias, regístrelas después con «Agregar parroquia» en esta misma página.</template>
      </p>

      <fieldset v-if="suscripcion.opciones.length">
        <legend class="mb-1.5 text-sm font-medium text-suave">Módulos adicionales</legend>
        <label v-for="m in suscripcion.opciones" :key="m.id" class="flex min-h-11 items-center gap-3 text-sm">
          <input v-model="form.modulos" type="checkbox" :value="m.id" class="size-5 accent-acento" />
          <span class="flex-1">{{ m.titulo }}<span v-if="m.estado !== 'DISPONIBLE'" class="text-suave"> (ya no se ofrece)</span></span>
          <span class="text-suave">Bs {{ bs(m.precio_mensual) }} al mes</span>
        </label>
      </fieldset>

      <PcSelect v-model="form.periodicidad" etiqueta="Forma de pago" :opciones="periodicidades" :buscable="false" requerido />

      <div class="rounded-xl bg-hover p-3 text-sm">
        <p class="flex justify-between"><span>Mensual</span><span class="font-semibold">Bs {{ bs(mensual) }}</span></p>
        <p v-if="form.periodicidad === 'ANUAL'" class="flex justify-between"><span>Anual ({{ plan.meses_pagados_anual }} meses)</span><span class="font-semibold">Bs {{ bs(mensual * plan.meses_pagados_anual) }}</span></p>
        <p class="mt-1 text-xs text-suave">Lo que agregue se habilita al guardar. El monto nuevo se cobra desde el próximo período.</p>
      </div>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="cargar" />
      <PcBoton variante="secundario" @click="abierto = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-cambio-plan" :cargando="cargando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Cambio de plan de una suscripción, para el párroco o para la empresa. Ambos cambian la cantidad de parroquias. El total es una vista previa: lo calcula la base al guardar.
import { computed, reactive, watch } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const abierto = defineModel({ type: Boolean, default: false });
const props = defineProps({
  suscripcion: { type: Object, required: true },
  ruta: { type: String, required: true },
  empresa: { type: Boolean, default: false },
});
const emit = defineEmits(['guardado']);

const periodicidades = [{ id: 'MENSUAL', nombre: 'Mensual' }, { id: 'ANUAL', nombre: 'Anual' }];
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const form = reactive({ parroquias: '', templos: '', usuarios: '', modulos: [], periodicidad: 'MENSUAL' });

const plan = computed(() => props.suscripcion.plan);
const uso = computed(() => props.suscripcion.uso);
const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const extra = (valor, incluye) => Math.max((Number(valor) || incluye) - incluye, 0);
const mensual = computed(() => {
  const p = plan.value;
  const modulos = props.suscripcion.opciones.filter((m) => form.modulos.includes(m.id)).reduce((t, m) => t + Number(m.precio_mensual), 0);
  return Number(p.precio_mensual) + extra(form.parroquias, p.incluye_parroquias) * Number(p.extra_parroquia)
    + extra(form.templos, p.incluye_templos) * Number(p.extra_templo) + extra(form.usuarios, p.incluye_usuarios) * Number(p.extra_usuario) + modulos;
});

const cargar = () => {
  const s = props.suscripcion;
  Object.assign(form, {
    parroquias: String(s.cantidades.parroquias), templos: String(s.cantidades.templos), usuarios: String(s.cantidades.usuarios),
    modulos: [...s.modulos], periodicidad: s.periodicidad,
  });
};
watch(abierto, (v) => { if (v) cargar(); });

const guardar = () => ejecutar(async () => {
  const datos = { transaccion: 'CAMBIAR_PLAN', templos: form.templos, usuarios: form.usuarios, modulos: form.modulos, periodicidad: form.periodicidad };
  datos.parroquias = form.parroquias;
  if (props.empresa) datos.id = props.suscripcion.id;
  const { mensaje } = await api.post(props.ruta, datos);
  toasts.exito(mensaje);
  abierto.value = false;
  emit('guardado');
});
</script>
