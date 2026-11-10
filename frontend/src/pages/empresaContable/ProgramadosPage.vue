<template>
  <PcPageHeader titulo="Gastos programados" descripcion="Hosting, dominio, correo y otros gastos que se repiten. Se avisa por correo antes de cada vencimiento">
    <PcBoton v-if="d" icono="add" @click="abrir(null)">Nuevo gasto</PcBoton>
  </PcPageHeader>

  <PcSkeleton v-if="!d" class="h-48" />
  <template v-else>
    <p class="mb-4 text-sm text-suave">Costo fijo llevado a un mes: <b class="text-texto tabular-nums">{{ bs(d.costo_mensual) }}</b> · Aviso {{ d.dias_aviso }} días antes del vencimiento</p>
    <PcTable :columnas="columnas" :filas="d.gastos" icono-vacio="event_repeat" texto-vacio="Todavía no hay gastos programados">
      <template #nombre="{ fila }">{{ fila.nombre }}<span class="block text-xs text-suave">{{ fila.categoria }}</span></template>
      <template #monto="{ fila }"><span class="tabular-nums">{{ bs(fila.monto) }}</span><span class="block text-xs text-suave">{{ nombreFrecuencia(fila.frecuencia) }}</span></template>
      <template #proximo="{ fila }">
        {{ dmy(fila.proximo) }}
        <span v-if="fila.estado === 'ACTIVO'" class="block text-xs" :class="fila.dias < 0 ? 'text-peligro' : fila.dias <= d.dias_aviso ? 'text-alerta' : 'text-suave'">{{ plazo(fila.dias) }}</span>
      </template>
      <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado === 'ACTIVO' ? 'Activo' : 'Inactivo'" :tono="fila.estado === 'ACTIVO' ? 'exito' : 'neutro'" /></template>
      <template #acciones="{ fila }">
        <div class="flex flex-wrap justify-end gap-2">
          <PcBoton v-if="fila.estado === 'ACTIVO'" variante="secundario" icono="payments" @click="abrirPago(fila)">Registrar pago</PcBoton>
          <PcBoton variante="fantasma" icono="edit" @click="abrir(fila)">Editar</PcBoton>
          <PcBoton variante="fantasma" :icono="fila.estado === 'ACTIVO' ? 'notifications_off' : 'notifications_active'"
                   @click="enviar({ id: fila.id, transaccion: fila.estado === 'ACTIVO' ? 'INACTIVAR_GASTO_PROGRAMADO' : 'ACTIVAR_GASTO_PROGRAMADO' })">
            {{ fila.estado === 'ACTIVO' ? 'Inactivar' : 'Activar' }}
          </PcBoton>
        </div>
      </template>
    </PcTable>
  </template>

  <PcDialog v-model="dialogo" :titulo="form.id ? 'Editar gasto programado' : 'Nuevo gasto programado'">
    <form id="form-programado" class="space-y-4" @submit.prevent="guardar">
      <PcInput v-model="form.nombre" etiqueta="Nombre" ayuda="Por ejemplo, Hosting del servidor" requerido />
      <PcSelect v-model="form.id_categoria" etiqueta="Categoría" :opciones="d?.categorias ?? []" :buscable="false" requerido />
      <PcInput v-model="form.monto" etiqueta="Monto (Bs)" modo-entrada="decimal" patron="^[0-9]{1,9}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      <PcSelect v-model="form.frecuencia" etiqueta="Cada cuánto se paga" :opciones="d?.frecuencias ?? []" :buscable="false" :limpiable="false" requerido />
      <PcFecha v-model="form.proximo" etiqueta="Próximo vencimiento" :minimo="hoy" :maximo="hasta" ayuda="De hoy a dos años" requerido />
      <PcSelect v-model="form.id_cuenta" etiqueta="Cuenta de la que sale" :opciones="d?.cuentas ?? []" :buscable="false" ayuda="Se propone al registrar el pago" />
      <PcTextarea v-model="form.notas" etiqueta="Notas" :largo="300" :filas="2" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-programado" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoPago" :titulo="`Pago: ${actual?.nombre ?? ''}`">
    <form id="form-pago-programado" class="space-y-4" @submit.prevent="pagar">
      <p class="text-sm text-suave">Vencimiento del {{ actual ? dmy(actual.proximo) : '' }}. Se registra como gasto y pasa al siguiente vencimiento.</p>
      <PcFecha v-model="pago.fecha" etiqueta="Fecha del pago" :maximo="hoy" ayuda="Hasta hoy, en un mes que no esté cerrado" requerido />
      <PcSelect v-model="pago.id_cuenta" etiqueta="Cuenta de la que sale" :opciones="d?.cuentas ?? []" :buscable="false" requerido />
      <PcInput v-model="pago.monto" etiqueta="Monto pagado (Bs)" modo-entrada="decimal" patron="^[0-9]{1,9}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      <PcInput v-model="pago.referencia" etiqueta="Referencia" ayuda="Número de transferencia o factura" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(pago, { fecha: hoy, id_cuenta: null, monto: '', referencia: '' })" />
      <PcBoton variante="secundario" @click="dialogoPago = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-pago-programado" :cargando="guardando">Registrar pago</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'nombre', titulo: 'Gasto' },
  { campo: 'monto', titulo: 'Monto' },
  { campo: 'proximo', titulo: 'Próximo vencimiento' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const d = ref(null);
const dialogo = ref(false);
const dialogoPago = ref(false);
const actual = ref(null);
const VACIO = { id: null, nombre: '', id_categoria: null, monto: '', frecuencia: 'MENSUAL', proximo: '', id_cuenta: null, notas: '' };
const form = reactive({ ...VACIO });
const pago = reactive({ fecha: '', id_cuenta: null, monto: '', referencia: '' });

const hoy = computed(() => String(d.value?.hoy ?? '').slice(0, 10));
const hasta = computed(() => String(d.value?.hasta ?? '').slice(0, 10));
const bs = (v) => `Bs ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dmy = (v) => String(v ?? '').slice(0, 10).split('-').reverse().join('/');
const dmyIso = (v) => String(v ?? '').slice(0, 10);
const nombreFrecuencia = (f) => d.value?.frecuencias.find((x) => x.id === f)?.nombre ?? f;
const plazo = (n) => (n < 0 ? `Venció hace ${-n} día${n === -1 ? '' : 's'}` : n === 0 ? 'Vence hoy' : `Faltan ${n} día${n === 1 ? '' : 's'}`);

const consultar = async () => { d.value = await api.get('/empresa-contable/programados'); };
const limpiar = () => Object.assign(form, { ...VACIO, id: form.id });

const abrir = (g) => {
  Object.assign(form, g
    ? { id: g.id, nombre: g.nombre, id_categoria: g.id_categoria, monto: String(g.monto), frecuencia: g.frecuencia, proximo: dmyIso(g.proximo), id_cuenta: g.id_cuenta, notas: g.notas ?? '' }
    : { ...VACIO });
  dialogo.value = true;
};

const enviar = (datos, despues) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/empresa-contable/programados', datos);
  toasts.exito(mensaje);
  despues?.();
  await consultar();
});
const guardar = () => enviar({ ...form, transaccion: form.id ? 'EDITAR_GASTO_PROGRAMADO' : 'CREAR_GASTO_PROGRAMADO' }, () => { dialogo.value = false; });

const abrirPago = (g) => {
  actual.value = g;
  const cuentas = d.value.cuentas;
  Object.assign(pago, { fecha: hoy.value, id_cuenta: g.id_cuenta ?? (cuentas.length === 1 ? cuentas[0].id : null), monto: String(g.monto), referencia: '' });
  dialogoPago.value = true;
};
const pagar = () => enviar({ ...pago, id: actual.value.id, transaccion: 'PAGAR_GASTO_PROGRAMADO' }, () => { dialogoPago.value = false; });

onMounted(() => ejecutar(consultar));
</script>
