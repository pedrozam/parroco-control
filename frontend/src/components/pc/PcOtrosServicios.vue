<template>
  <PcBoton icono="add_card" @click="abrir">Cobrar otro servicio</PcBoton>

  <PcDialog v-model="dialogo" titulo="Cobrar otro servicio" descripcion="Conceptos propios de la parroquia y de la escala que no van con un sacramento, intención o certificado" ancho="amplio" formulario>
    <PcSkeleton v-if="!datos" class="h-40" />
    <template v-else>
      <!-- Paso 2: el servicio ya está registrado, falta cobrarlo. -->
      <div v-if="registrado" class="space-y-3">
        <p class="rounded-xl bg-exito/10 p-3 text-sm text-exito" role="status">Servicio registrado. Cóbrelo para emitir el recibo.</p>
        <PcCobro origen="SERVICIO" :id-origen="registrado" @cambio="emit('cambio')" />
      </div>
      <form v-else id="form-otro-servicio" class="space-y-4" @submit.prevent="registrar">
        <PcSelect v-model="form.concepto" etiqueta="Concepto" :opciones="datos.conceptos" :buscable="datos.conceptos.length > 8" requerido
                  ayuda="Los conceptos sin monto se definen en Configuración › Aranceles" />
        <PcIrModulo ruta="/parroquia/aranceles" texto="Crear un concepto propio" modulo="Configuración" />
        <div class="grid gap-4 sm:grid-cols-[8rem_1fr]">
          <PcInput v-model="form.cantidad" etiqueta="Cantidad" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="De 1 a 100" requerido />
          <p class="self-end pb-3 text-sm">Total: <b>{{ total != null ? `Bs ${bs(total)}` : '—' }}</b></p>
        </div>
        <PcPersonaPicker v-model="form.id_persona" etiqueta="Para quién (opcional)" />
        <PcInput v-model="form.detalle" etiqueta="Detalle" ayuda="Por ejemplo: cumpleaños del sábado 14, de 15:00 a 19:00" :requerido="!form.id_persona" />
      </form>

      <section v-if="pendientes.length && !registrado" class="mt-6">
        <h3 class="mb-2 text-sm font-semibold">Registrados y sin cobrar</h3>
        <ul class="divide-y divide-borde rounded-xl border border-borde">
          <li v-for="s in pendientes" :key="s.id" class="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
            <span class="min-w-0 flex-1"><span class="block font-medium">{{ s.concepto }}</span><span class="block text-xs text-suave">{{ s.detalle }} · Bs {{ bs(s.monto) }}</span></span>
            <PcBoton variante="secundario" icono="point_of_sale" @click="registrado = s.id">Cobrar</PcBoton>
            <PcBoton v-if="s.acciones.some((a) => a.transaccion === 'ANULAR_SERVICIO')" variante="secundario" icono="block" :cargando="cargando" @click="anular(s)">Anular</PcBoton>
          </li>
        </ul>
      </section>
    </template>
    <template #pie>
      <template v-if="registrado">
        <PcBoton variante="secundario" class="sm:mr-auto" icono="add" @click="nuevo">Otro servicio</PcBoton>
        <PcBoton @click="dialogo = false">Listo</PcBoton>
      </template>
      <template v-else>
        <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
        <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
        <PcBoton tipo="submit" form="form-otro-servicio" :cargando="cargando">Registrar y cobrar</PcBoton>
      </template>
    </template>
  </PcDialog>
</template>

<script setup>
// Cobro de otros servicios: se registra el servicio (concepto, cantidad, para quién) y se cobra con el cobro de siempre,
// que emite el recibo y lo lleva a la caja de quien cobra.
import { computed, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const emit = defineEmits(['cambio']);
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const dialogo = ref(false);
const datos = ref(null);
const registrado = ref(null);
const VACIO = { concepto: null, cantidad: '1', id_persona: null, detalle: '' };
const form = reactive({ ...VACIO });

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const total = computed(() => {
  const c = datos.value?.conceptos.find((x) => x.id === form.concepto);
  return c?.monto != null && /^\d{1,3}$/.test(String(form.cantidad)) ? Number(c.monto) * Number(form.cantidad) : null;
});
const pendientes = computed(() => (datos.value?.servicios ?? []).filter((s) => s.estado === 'REGISTRADO' && !s.pagado));

const cargar = async () => { datos.value = await api.get('/cobros/otros'); };
const limpiar = () => Object.assign(form, VACIO);
const abrir = async () => {
  limpiar();
  registrado.value = null;
  datos.value = null;
  dialogo.value = true;
  try { await cargar(); } catch (e) { toasts.error(e.message); dialogo.value = false; }
};
const nuevo = async () => { limpiar(); registrado.value = null; await cargar(); };
const registrar = () => ejecutar(async () => {
  const r = await api.post('/cobros/otros', { ...form, transaccion: 'REGISTRAR_SERVICIO' });
  toasts.exito(r.mensaje);
  registrado.value = r.id;
});
const anular = (s) => ejecutar(async () => {
  const { mensaje } = await api.post('/cobros/otros', { id: s.id, transaccion: 'ANULAR_SERVICIO' });
  toasts.exito(mensaje);
  await cargar();
});
</script>
