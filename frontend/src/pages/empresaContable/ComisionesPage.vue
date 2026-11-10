<template>
  <PcPageHeader titulo="Comisiones" descripcion="Lo que se debe a operadores de transcripción y comercializadores, y su pago como gasto">
    <PcBoton v-if="d && ver === 'tarifas'" icono="add" @click="abrirTarifa(null)">Comisión propia</PcBoton>
  </PcPageHeader>

  <div class="mb-5 flex overflow-x-auto rounded-xl border border-borde p-1 sm:w-fit" role="tablist" aria-label="Secciones">
    <button v-for="t in PESTANAS" :key="t.id" type="button" role="tab" :aria-selected="ver === t.id" class="min-h-9 shrink-0 flex-1 rounded-lg px-4 text-sm font-medium whitespace-nowrap"
            :class="ver === t.id ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" @click="ver = t.id">{{ t.nombre }}</button>
  </div>
  <PcSkeleton v-if="!d" class="h-48" />

  <template v-else-if="ver === 'pendientes'">
    <PcEmptyState v-if="!d.por_pagar.length" icono="paid" titulo="No hay comisiones por pagar" />
    <ul v-else class="grid gap-4 lg:grid-cols-2">
      <li v-for="g in d.por_pagar" :key="`${g.tipo}-${g.id_usuario}-${g.id_colaborador}`" class="rounded-2xl border border-borde bg-superficie p-4">
        <div class="mb-3 flex flex-wrap items-start gap-3">
          <div class="min-w-0 flex-1">
            <p class="font-semibold">{{ g.nombre }}</p>
            <p class="text-sm text-suave">{{ TIPOS[g.tipo] }} · {{ g.comisiones.length }} pendiente{{ g.comisiones.length === 1 ? '' : 's' }}</p>
          </div>
          <p class="font-titulo text-xl font-semibold tabular-nums">{{ bs(g.total) }}</p>
        </div>
        <ul class="mb-3 divide-y divide-borde text-sm">
          <li v-for="k in g.comisiones" :key="k.id" class="flex items-center gap-2 py-1.5">
            <span class="min-w-0 flex-1">{{ k.concepto }}<span class="block text-xs text-suave">{{ dmy(k.fecha) }} · {{ detalle(g.tipo, k) }}</span></span>
            <span class="tabular-nums">{{ bs(k.monto) }}</span>
            <button type="button" class="rounded-lg p-1 text-suave hover:bg-hover hover:text-peligro" :aria-label="`Anular ${k.concepto}`" title="Anular" @click="abrirAnular(k)">
              <PcIcono nombre="block" class="text-lg" />
            </button>
          </li>
        </ul>
        <PcBoton bloque icono="payments" @click="abrirPago(g)">Pagar {{ bs(g.total) }}</PcBoton>
      </li>
    </ul>
  </template>

  <template v-else-if="ver === 'pagos'">
    <PcTable :columnas="columnasPagos" :filas="d.pagos" icono-vacio="receipt_long" texto-vacio="Todavía no se pagaron comisiones">
      <template #fecha="{ fila }">{{ dmy(fila.fecha) }}</template>
      <template #nombre="{ fila }">{{ fila.nombre }}<span class="block text-xs text-suave">{{ TIPOS[fila.tipo] }}</span></template>
      <template #monto="{ fila }"><span class="tabular-nums">{{ bs(fila.monto) }}</span></template>
      <template #cuenta="{ fila }">{{ fila.cuenta }}<span v-if="fila.referencia" class="block text-xs text-suave">{{ fila.referencia }}</span></template>
    </PcTable>
  </template>

  <template v-else-if="ver === 'tarifas'">
    <div class="mb-4 rounded-2xl border border-borde bg-superficie p-4 text-sm">
      <p class="font-semibold">Comisión general</p>
      <p class="mt-1 text-suave">Transcripción: {{ bs(d.general.partida) }} por partida transcrita. Comercial: {{ d.general.porcentaje }} % de cada pago durante {{ d.general.meses }} meses desde el primer pago confirmado.</p>
      <p class="mt-1 text-xs text-suave">Se cambia en Configuración de la empresa. Una comisión propia reemplaza a la general sólo para esa persona.</p>
    </div>
    <PcTable :columnas="columnasTarifas" :filas="d.tarifas" icono-vacio="tune" texto-vacio="Todos usan la comisión general">
      <template #tipo="{ fila }">{{ TIPOS[fila.tipo] }}</template>
      <template #valor="{ fila }"><span class="tabular-nums">{{ fila.tipo === 'COMERCIAL' ? `${fila.valor} %` : `${bs(fila.valor)} por partida` }}</span></template>
      <template #acciones="{ fila }">
        <div class="flex flex-wrap justify-end gap-2">
          <PcBoton variante="fantasma" icono="edit" @click="abrirTarifa(fila)">Editar</PcBoton>
          <PcBoton variante="fantasma" icono="undo" @click="quitarTarifa(fila)">Volver a la general</PcBoton>
        </div>
      </template>
    </PcTable>
  </template>

  <template v-else>
    <p class="mb-4 text-sm text-suave">Quien trajo a la parroquia o al movimiento gana su comisión por los pagos que se confirmen después de asignarlo.</p>
    <PcTable :columnas="columnasClientes" :filas="d.clientes" icono-vacio="storefront" texto-vacio="Todavía no hay parroquias suscritas">
      <template #comercializador="{ fila }"><span :class="fila.comercializador ? '' : 'text-suave'">{{ fila.comercializador ?? 'Sin comercializador' }}</span></template>
      <template #acciones="{ fila }">
        <PcBoton variante="fantasma" icono="person_add" @click="abrirAsignar(fila)">{{ fila.id_comercializador ? 'Cambiar' : 'Asignar' }}</PcBoton>
      </template>
    </PcTable>
  </template>

  <PcDialog v-model="dialogoPago" :titulo="`Pagar a ${actual?.nombre ?? ''}`">
    <form id="form-pago-comision" class="space-y-4" @submit.prevent="pagar">
      <fieldset class="space-y-1">
        <legend class="mb-1 text-sm font-medium">Comisiones que se pagan</legend>
        <label v-for="k in actual?.comisiones ?? []" :key="k.id" class="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-hover">
          <input v-model="pago.ids" type="checkbox" :value="k.id" class="size-4 accent-[var(--pc-acento)]" />
          <span class="min-w-0 flex-1">{{ k.concepto }}</span><span class="tabular-nums">{{ bs(k.monto) }}</span>
        </label>
        <p class="pt-1 text-right text-sm font-semibold tabular-nums">Total: {{ bs(totalElegido) }}</p>
      </fieldset>
      <PcFecha v-model="pago.fecha" etiqueta="Fecha del pago" :maximo="hoy" ayuda="Hasta hoy, en un mes que no esté cerrado" requerido />
      <PcSelect v-model="pago.id_cuenta" etiqueta="Cuenta de la que sale" :opciones="d?.cuentas ?? []" :buscable="false" requerido />
      <PcInput v-model="pago.referencia" etiqueta="Referencia" ayuda="Número de transferencia" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(pago, { ids: [], fecha: hoy, id_cuenta: null, referencia: '' })" />
      <PcBoton variante="secundario" @click="dialogoPago = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-pago-comision" :cargando="guardando" :deshabilitado="!pago.ids.length">Registrar pago</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoAnular" titulo="Anular comisión">
    <form id="form-anular-comision" class="space-y-4" @submit.prevent="anular">
      <p class="text-sm text-suave">{{ comision?.concepto }} · {{ bs(comision?.monto) }}</p>
      <PcTextarea v-model="motivo" etiqueta="Motivo" :largo="300" :filas="3" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoAnular = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-anular-comision" variante="peligro" :cargando="guardando">Anular</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoTarifa" titulo="Comisión propia">
    <form id="form-tarifa" class="space-y-4" @submit.prevent="guardarTarifa">
      <PcSelect v-model="tarifa.tipo" etiqueta="Tipo de comisión" :opciones="OPCIONES_TIPO" :buscable="false" :limpiable="false" requerido
                @update:model-value="tarifa.id_persona = null" />
      <PcSelect v-model="tarifa.id_persona" :etiqueta="tarifa.tipo === 'COMERCIAL' ? 'Comercializador' : 'Operador de transcripción'"
                :opciones="tarifa.tipo === 'COMERCIAL' ? d?.comercializadores ?? [] : d?.operadores ?? []" requerido />
      <PcInput v-model="tarifa.valor" :etiqueta="tarifa.tipo === 'COMERCIAL' ? 'Porcentaje de cada pago' : 'Monto por partida (Bs)'" modo-entrada="decimal"
               patron="^[0-9]{1,7}([.][0-9]{1,2})?$" mensaje-patron="Un número válido" :ayuda="tarifa.tipo === 'COMERCIAL' ? 'De 0 a 100' : null" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(tarifa, { tipo: 'TRANSCRIPCION', id_persona: null, valor: '' })" />
      <PcBoton variante="secundario" @click="dialogoTarifa = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-tarifa" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoAsignar" titulo="Comercializador">
    <form id="form-asignar" class="space-y-4" @submit.prevent="asignar">
      <PcSelect v-model="asignacion.id_suscripcion" etiqueta="Parroquia o movimiento" :opciones="d?.clientes ?? []" :mostrar-descripcion="false" requerido />
      <PcSelect v-model="asignacion.id_comercializador" etiqueta="Comercializador" :opciones="d?.comercializadores ?? []"
                ayuda="Sólo comercializadores aceptados en Colaboradores. Vacío quita la asignación" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="asignacion.id_comercializador = null" />
      <PcBoton variante="secundario" @click="dialogoAsignar = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-asignar" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const PESTANAS = [
  { id: 'pendientes', nombre: 'Por pagar' },
  { id: 'pagos', nombre: 'Pagos hechos' },
  { id: 'tarifas', nombre: 'Comisiones propias' },
  { id: 'clientes', nombre: 'Comercializadores' },
];
const TIPOS = { TRANSCRIPCION: 'Transcripción', COMERCIAL: 'Comercial' };
const OPCIONES_TIPO = Object.entries(TIPOS).map(([id, nombre]) => ({ id, nombre }));
const columnasPagos = [
  { campo: 'fecha', titulo: 'Fecha' },
  { campo: 'nombre', titulo: 'Colaborador' },
  { campo: 'monto', titulo: 'Monto' },
  { campo: 'cuenta', titulo: 'Cuenta' },
];
const columnasTarifas = [
  { campo: 'nombre', titulo: 'Colaborador' },
  { campo: 'tipo', titulo: 'Tipo' },
  { campo: 'valor', titulo: 'Comisión' },
];
const columnasClientes = [
  { campo: 'nombre', titulo: 'Parroquia o movimiento' },
  { campo: 'comercializador', titulo: 'Comercializador' },
];

const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const d = ref(null);
const ver = ref('pendientes');
const actual = ref(null);
const comision = ref(null);
const motivo = ref('');
const dialogoPago = ref(false);
const dialogoAnular = ref(false);
const dialogoTarifa = ref(false);
const dialogoAsignar = ref(false);
const pago = reactive({ ids: [], fecha: '', id_cuenta: null, referencia: '' });
const tarifa = reactive({ tipo: 'TRANSCRIPCION', id_persona: null, valor: '' });
const asignacion = reactive({ id_suscripcion: null, id_comercializador: null });

const hoy = computed(() => String(d.value?.hoy ?? '').slice(0, 10));
const bs = (v) => `Bs ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dmy = (v) => String(v ?? '').slice(0, 10).split('-').reverse().join('/');
const detalle = (tipo, k) => (tipo === 'COMERCIAL' ? `${Number(k.tasa)} % de ${bs(k.base)}` : `${Number(k.base)} partida${Number(k.base) === 1 ? '' : 's'} × ${bs(k.tasa)}`);
const totalElegido = computed(() => (actual.value?.comisiones ?? []).filter((k) => pago.ids.includes(k.id)).reduce((s, k) => s + Number(k.monto), 0));

const consultar = async () => { d.value = await api.get('/empresa-contable/comisiones'); };
const enviar = (datos, cerrar) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/empresa-contable/comisiones', datos);
  toasts.exito(mensaje);
  cerrar.value = false;
  await consultar();
});

const abrirPago = (g) => {
  actual.value = g;
  Object.assign(pago, { ids: g.comisiones.map((k) => k.id), fecha: hoy.value, id_cuenta: d.value.cuentas.length === 1 ? d.value.cuentas[0].id : null, referencia: '' });
  dialogoPago.value = true;
};
const pagar = () => enviar({ ...pago, transaccion: 'PAGAR_COMISIONES' }, dialogoPago);

const abrirAnular = (k) => { comision.value = k; motivo.value = ''; dialogoAnular.value = true; };
const anular = () => enviar({ id: comision.value.id, motivo: motivo.value, transaccion: 'ANULAR_COMISION' }, dialogoAnular);

const abrirTarifa = (t) => {
  Object.assign(tarifa, t ? { tipo: t.tipo, id_persona: t.id_usuario ?? t.id_colaborador, valor: String(t.valor) } : { tipo: 'TRANSCRIPCION', id_persona: null, valor: '' });
  dialogoTarifa.value = true;
};
const persona = (t) => (t.tipo === 'COMERCIAL' ? { id_colaborador: t.id_persona } : { id_usuario: t.id_persona });
const guardarTarifa = () => enviar({ tipo: tarifa.tipo, valor: tarifa.valor, ...persona(tarifa), transaccion: 'GUARDAR_TARIFA' }, dialogoTarifa);
const quitarTarifa = (t) => enviar({ tipo: t.tipo, id_usuario: t.id_usuario, id_colaborador: t.id_colaborador, transaccion: 'QUITAR_TARIFA' }, ref(false));

const abrirAsignar = (c) => {
  Object.assign(asignacion, { id_suscripcion: c.id, id_comercializador: c.id_comercializador });
  dialogoAsignar.value = true;
};
const asignar = () => enviar({ ...asignacion, transaccion: 'ASIGNAR_COMERCIALIZADOR' }, dialogoAsignar);

onMounted(() => ejecutar(consultar));
</script>
