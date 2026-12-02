<template>
  <PcPageHeader titulo="Cuentas" :descripcion="esEmpresa ? 'Las cuentas de banco de la empresa, con su saldo inicial. Los QR de cobro se manejan en Cobros › Pagos' : 'Una caja por persona y las cuentas de banco, con su saldo inicial'">
    <PcBoton icono="add" @click="abrir(null)">Nueva cuenta</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="cuentas" :cargando="cargando" icono-vacio="account_balance_wallet" texto-vacio="Todavía no hay cuentas">
    <template #nombre="{ fila }">
      <span class="font-medium">{{ fila.nombre }}</span>
      <span class="block text-sm text-suave">{{ fila.tipo_codigo === 'CAJA' ? fila.responsable : [fila.banco, fila.numero].filter(Boolean).join(' · ') }}</span>
    </template>
    <template #inicial="{ fila }">Bs {{ bs(fila.saldo_inicial) }}<span class="block text-xs text-suave">al {{ dmy(fila.fecha_saldo) }}</span></template>
    <template #saldo="{ fila }"><span class="font-semibold">Bs {{ bs(fila.saldo) }}</span></template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }">
      <div class="flex flex-wrap justify-end gap-2">
        <template v-if="fila.tipo_codigo === 'BANCO'">
          <PcBoton v-if="fila.tiene_qr && !esEmpresa" variante="secundario" icono="qr_code_2" @click="verQr(fila)">Ver QR</PcBoton>
          <PcBoton v-if="!esEmpresa" variante="secundario" icono="upload" @click="elegirQr(fila)">{{ fila.tiene_qr ? 'Cambiar QR' : 'Subir QR' }}</PcBoton>
        </template>
        <PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" :eliminar="{ clave: 'CUENTAS_CONTABLES', id: fila.id, nombre: fila.nombre }" @eliminado="consultar" />
      </div>
    </template>
  </PcTable>
  <input ref="entradaQr" type="file" accept=".png,.jpg,.jpeg" class="sr-only" aria-label="Imagen del QR" @change="subirQr" />

  <PcDialog v-model="dialogo" :titulo="form.id_cuenta ? 'Editar cuenta' : 'Nueva cuenta'" ancho="amplio" formulario>
    <form id="form-cuenta" class="space-y-4" @submit.prevent="guardar">
      <PcSelectClasificador v-model="form.tipo" grupo="TIPO_CUENTA" etiqueta="Tipo" :deshabilitar="Boolean(form.id_cuenta)" requerido @elegir="(o) => (codigo = o.codigo)" />
      <PcSelect v-if="codigo === 'CAJA'" v-model="form.id_responsable" etiqueta="Responsable" :opciones="responsables" ayuda="Cada persona tiene una sola caja" requerido @elegir="proponerNombre" />
      <PcInput v-model="form.nombre" etiqueta="Nombre" :ayuda="codigo === 'CAJA' ? 'Por ejemplo, Caja de secretaría' : (esEmpresa ? 'Por ejemplo, Cuenta corriente de la empresa' : 'Por ejemplo, Cuenta corriente parroquial')" requerido />
      <div v-if="codigo === 'BANCO'" class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="form.banco" etiqueta="Banco" requerido />
        <PcInput v-model="form.numero" etiqueta="Número de cuenta" />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelect v-model="form.fecha_saldo" etiqueta="Saldo inicial al" :opciones="meses" :buscable="false" ayuda="Primer día del mes" requerido />
        <PcInput v-model="form.saldo_inicial" etiqueta="Saldo inicial (Bs)" modo-entrada="decimal" patron="^-?[0-9]{1,10}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      </div>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-cuenta" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { abrirArchivo, api, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';
import { useSesion } from '@/stores/sesion';

const columnas = [
  { campo: 'nombre', titulo: 'Cuenta' },
  { campo: 'tipo_nombre', titulo: 'Tipo' },
  { campo: 'inicial', titulo: 'Saldo inicial' },
  { campo: 'saldo', titulo: 'Saldo actual' },
  { campo: 'estado', titulo: 'Estado' },
];

// El lugar interno de la empresa usa esta misma contabilidad, sin lo propio de una parroquia.
const esEmpresa = computed(() => useSesion().parroquia?.tipo === 'EMPRESA');

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const cuentas = ref([]);
const responsables = ref([]);
const parametros = ref({});
const dialogo = ref(false);
const codigo = ref(null);
const entradaQr = ref(null);
const conQr = ref(null);
const form = reactive({});

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => String(v).slice(0, 10).split('-').reverse().join('/');

// Primer día de cada mes, desde el límite configurado hasta éste.
const meses = computed(() => {
  const lista = [];
  const hasta = String(parametros.value.hoy ?? '').slice(0, 7);
  let [a, m] = String(parametros.value.saldo_minimo ?? '').slice(0, 7).split('-').map(Number);
  while (a && `${a}-${String(m).padStart(2, '0')}` <= hasta) {
    const id = `${a}-${String(m).padStart(2, '0')}-01`;
    lista.unshift({ id, nombre: dmy(id) });
    m += 1;
    if (m > 12) { m = 1; a += 1; }
  }
  return lista;
});

const VACIO = () => ({ id_cuenta: null, tipo: null, id_responsable: null, nombre: '', banco: '', numero: '', fecha_saldo: `${String(parametros.value.hoy ?? '').slice(0, 7)}-01`, saldo_inicial: '0' });

const limpiar = () => { Object.assign(form, VACIO(), { id_cuenta: form.id_cuenta, tipo: form.tipo }); };

const abrir = (f) => {
  codigo.value = f?.tipo_codigo ?? null;
  Object.assign(form, VACIO(), f ? {
    id_cuenta: f.id, tipo: f.tipo, id_responsable: f.id_responsable, nombre: f.nombre, banco: f.banco ?? '', numero: f.numero ?? '', fecha_saldo: String(f.fecha_saldo).slice(0, 10), saldo_inicial: String(f.saldo_inicial),
  } : {});
  dialogo.value = true;
};

const proponerNombre = (o) => {
  if (!form.nombre && o?.nombre) form.nombre = `Caja de ${o.nombre}`;
};

const consultar = async () => { cuentas.value = (await api.get('/contabilidad/cuentas')).datos; };
const enviar = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/contabilidad/cuentas', datos);
  toasts.exito(mensaje);
  dialogo.value = false;
  await consultar();
});

// QR de las cuentas de banco: lo muestra la página web de la parroquia para las donaciones.
const verQr = (f) => ejecutar(() => abrirArchivo(`/contabilidad/cuentas/${f.id}/qr`));
const elegirQr = (f) => { conQr.value = f; entradaQr.value.click(); };
const subirQr = (e) => ejecutarGuardado(async () => {
  const a = e.target.files?.[0];
  e.target.value = '';
  if (!a) return;
  if (a.size > 5 * 1024 * 1024) { toasts.error('La imagen no puede pasar de 5 MB'); return; }
  const { mensaje } = await subirArchivo(`/contabilidad/cuentas/${conQr.value.id}/qr`, a, { tipo: 'application/octet-stream' });
  toasts.exito(mensaje);
  await consultar();
});

const guardar = () => enviar({ ...form, transaccion: form.id_cuenta ? 'EDITAR_CUENTA' : 'CREAR_CUENTA' });
const accion = (f, a) => (a.transaccion === 'EDITAR_CUENTA' ? abrir(f) : enviar({ id_cuenta: f.id, transaccion: a.transaccion }));

onMounted(() => ejecutar(async () => {
  const [p, r] = await Promise.all([api.get('/contabilidad/parametros'), api.get('/contabilidad/responsables')]);
  parametros.value = p;
  responsables.value = r.datos;
  await consultar();
}));
</script>
