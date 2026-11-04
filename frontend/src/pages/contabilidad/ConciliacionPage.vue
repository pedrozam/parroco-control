<template>
  <PcPageHeader titulo="Conciliación de bancos" descripcion="Compare el extracto con lo registrado y marque lo que ya aparece en el banco" />

  <div class="mb-4 max-w-md">
    <PcSelect v-model="idCuenta" etiqueta="Cuenta de banco" :opciones="bancos" mostrar-descripcion :buscable="false" ayuda="Elija una cuenta" />
  </div>

  <PcEmptyState v-if="listo && !bancos.length" icono="account_balance" titulo="Todavía no hay cuentas de banco" />
  <template v-if="datos">
    <dl class="mb-4 grid gap-3 sm:grid-cols-3">
      <div class="rounded-2xl border border-borde bg-superficie p-4"><dt class="text-sm text-suave">Saldo en el sistema</dt><dd class="font-titulo text-2xl font-semibold">Bs {{ bs(datos.saldo) }}</dd></div>
      <div class="rounded-2xl border border-borde bg-superficie p-4"><dt class="text-sm text-suave">Ya conciliado</dt><dd class="font-titulo text-2xl font-semibold">Bs {{ bs(datos.saldo_conciliado) }}</dd></div>
      <div class="rounded-2xl border border-borde bg-superficie p-4"><dt class="text-sm text-suave">Por conciliar</dt><dd class="font-titulo text-2xl font-semibold">{{ datos.pendientes.length }}</dd></div>
    </dl>
    <PcBoton class="mb-6" icono="rule" @click="abrir">Conciliar con un extracto</PcBoton>

    <h2 class="mb-3 text-lg font-semibold">Conciliaciones</h2>
    <PcTable :columnas="columnas" :filas="datos.historial" clave="id_conciliacion" :cargando="cargando" icono-vacio="rule" texto-vacio="Todavía no hay conciliaciones">
      <template #fecha_corte="{ fila }">{{ dmy(fila.fecha_corte) }}<span class="block text-xs text-suave">{{ fila.usuario }}</span></template>
      <template #saldo_extracto="{ fila }">Bs {{ bs(fila.saldo_extracto) }}</template>
      <template #saldo_conciliado="{ fila }">Bs {{ bs(fila.saldo_conciliado) }}</template>
      <template #diferencia="{ fila }"><span :class="Number(fila.diferencia) ? 'text-alerta' : ''">Bs {{ bs(fila.diferencia) }}</span><span v-if="fila.observacion" class="block text-xs text-suave">{{ fila.observacion }}</span></template>
      <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
      <template #acciones="{ fila }"><PcBoton v-if="fila.puede_deshacer" variante="secundario" icono="undo" :cargando="guardando" @click="deshacer(fila)">Deshacer</PcBoton></template>
    </PcTable>
  </template>

  <PcDialog v-model="dialogo" titulo="Conciliar con un extracto" ancho="completo" formulario>
    <form id="form-conciliacion" class="space-y-4" @submit.prevent="guardar">
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="form.fecha_corte" etiqueta="Fecha de corte del extracto" :minimo="String(datos?.fecha_minima ?? '').slice(0, 10)" :maximo="String(datos?.hoy ?? '').slice(0, 10)" requerido />
        <PcInput v-model="form.saldo_extracto" etiqueta="Saldo del extracto (Bs)" modo-entrada="decimal" patron="^-?[0-9]{1,10}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      </div>
      <p class="text-sm text-suave">Marque lo que aparece en el extracto. Si falta algo, como una comisión del banco, regístrelo primero en Movimientos.</p>
      <ul class="max-h-80 divide-y divide-borde overflow-y-auto rounded-xl border border-borde">
        <li v-for="m in pendientesVisibles" :key="m.id_movimiento">
          <label class="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-hover">
            <input v-model="form.movimientos" type="checkbox" :value="m.id_movimiento" class="size-5 accent-acento" />
            <span class="min-w-0 flex-1">{{ dmy(m.fecha) }} · {{ m.descripcion }}<span class="block text-xs text-suave">{{ m.numero }}{{ m.referencia ? ` · ${m.referencia}` : '' }}</span></span>
            <span class="font-semibold" :class="Number(m.monto) < 0 ? 'text-peligro' : ''">Bs {{ bs(m.monto) }}</span>
          </label>
        </li>
        <li v-if="!pendientesVisibles.length" class="px-3 py-3 text-sm text-suave">No hay movimientos por conciliar hasta esa fecha.</li>
      </ul>
      <div class="rounded-xl bg-elevada p-3 text-sm">
        <p>Conciliado con lo marcado: <span class="font-semibold">Bs {{ bs(conciliado) }}</span></p>
        <p :class="diferencia ? 'text-alerta' : 'text-suave'">{{ diferencia ? `No cuadra con el extracto por Bs ${bs(diferencia)}: explíquelo abajo.` : 'Cuadra con el extracto.' }}</p>
      </div>
      <PcTextarea v-if="diferencia" v-model="form.observacion" etiqueta="Explique la diferencia" :filas="2" :largo="300" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="abrir" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-conciliacion" :cargando="guardando">Registrar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'fecha_corte', titulo: 'Corte' },
  { campo: 'saldo_extracto', titulo: 'Extracto' },
  { campo: 'saldo_conciliado', titulo: 'Conciliado' },
  { campo: 'diferencia', titulo: 'Diferencia' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const listo = ref(false);
const bancos = ref([]);
const idCuenta = ref(null);
const datos = ref(null);
const dialogo = ref(false);
const form = reactive({ fecha_corte: '', saldo_extracto: '', movimientos: [], observacion: '' });

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => String(v).slice(0, 10).split('-').reverse().join('/');

const pendientesVisibles = computed(() => (datos.value?.pendientes ?? []).filter((m) => !form.fecha_corte || String(m.fecha).slice(0, 10) <= form.fecha_corte));
const conciliado = computed(() => Number(datos.value?.saldo_conciliado ?? 0) + pendientesVisibles.value.filter((m) => form.movimientos.includes(m.id_movimiento)).reduce((s, m) => s + Number(m.monto), 0));
const diferencia = computed(() => (form.saldo_extracto === '' ? 0 : Math.round((Number(form.saldo_extracto) - conciliado.value) * 100) / 100));

const consultar = async () => {
  datos.value = idCuenta.value ? await api.get(`/contabilidad/conciliacion/${idCuenta.value}`) : null;
};

watch(idCuenta, () => ejecutar(consultar));

// Lo posterior a la fecha de corte no se concilia.
watch(() => form.fecha_corte, () => {
  const validos = new Set(pendientesVisibles.value.map((m) => m.id_movimiento));
  form.movimientos = form.movimientos.filter((id) => validos.has(id));
});

const abrir = () => {
  Object.assign(form, { fecha_corte: String(datos.value.hoy).slice(0, 10), saldo_extracto: '', movimientos: [], observacion: '' });
  dialogo.value = true;
};

const guardar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/contabilidad/conciliacion', { ...form, id_cuenta: idCuenta.value, transaccion: 'REGISTRAR_CONCILIACION' });
  toasts.exito(mensaje);
  dialogo.value = false;
  await consultar();
});

const deshacer = (f) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/contabilidad/conciliacion', { id_conciliacion: f.id_conciliacion, transaccion: 'ANULAR_CONCILIACION' });
  toasts.exito(mensaje);
  await consultar();
});

onMounted(() => ejecutar(async () => {
  bancos.value = (await api.get('/contabilidad/bancos')).datos;
  if (bancos.value.length === 1) idCuenta.value = bancos.value[0].id;
  listo.value = true;
}));
</script>
