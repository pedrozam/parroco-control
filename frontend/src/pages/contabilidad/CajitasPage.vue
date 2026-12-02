<template>
  <PcPageHeader titulo="Cajitas de diezmo" descripcion="Cajitas de diezmo y donativos por ubicación. Cada apertura registra el ingreso">
    <PcBoton v-if="parametros.es_admin" icono="add" @click="abrir(null)">Nueva cajita</PcBoton>
  </PcPageHeader>

  <PcTable :columnas="columnas" :filas="cajitas" :cargando="cargando" icono-vacio="savings" texto-vacio="Todavía no hay cajitas">
    <template #lugar="{ fila }">{{ [fila.templo, fila.ubicacion].filter(Boolean).join(' · ') }}</template>
    <template #total="{ fila }">Bs {{ bs(fila.total_gestion) }}<span v-if="fila.ultima_apertura" class="block text-xs text-suave">Última apertura: {{ dmy(fila.ultima_apertura) }}</span></template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }">
      <div class="flex flex-wrap justify-end gap-2">
        <PcBoton v-if="fila.estado === 'ACTIVA' && parametros.puede_registrar" variante="secundario" icono="savings" @click="abrirApertura(fila)">Registrar apertura</PcBoton>
        <PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" :eliminar="{ clave: 'CAJITAS', id: fila.id, nombre: fila.nombre }" @eliminado="consultar" />
      </div>
    </template>
  </PcTable>

  <PcDialog v-model="dialogo" :titulo="form.id ? 'Editar cajita' : 'Nueva cajita'">
    <form id="form-cajita" class="space-y-4" @submit.prevent="guardar">
      <PcInput v-model="form.nombre" etiqueta="Nombre" ayuda="Por ejemplo, Cajita del atrio" requerido />
      <PcSelect v-model="form.id_templo" etiqueta="Templo o capilla" :opciones="templos" :buscable="false" />
      <PcInput v-model="form.ubicacion" etiqueta="Ubicación" ayuda="Si no está en un templo, o para precisar dónde" />
      <PcSelect v-model="form.id_categoria" etiqueta="Categoría" :opciones="categorias" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { nombre: '', id_templo: null, ubicacion: '', id_categoria: null })" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-cajita" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoApertura" :titulo="`Apertura: ${actual?.nombre ?? ''}`">
    <form id="form-apertura" class="space-y-4" @submit.prevent="registrar">
      <PcFecha v-model="apertura.fecha" etiqueta="Fecha" :minimo="fechaMinima" :maximo="hoy" requerido />
      <PcSelect v-model="apertura.id_cuenta" etiqueta="Cuenta" :opciones="parametros.cuentas ?? []" :buscable="false" requerido />
      <PcInput v-model="apertura.monto" etiqueta="Monto (Bs)" modo-entrada="decimal" patron="^[0-9]{1,10}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      <p v-if="!(parametros.cuentas ?? []).length" class="text-sm text-alerta">Usted todavía no tiene una caja: pídala a quien administra la contabilidad.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(apertura, { monto: '' })" />
      <PcBoton variante="secundario" @click="dialogoApertura = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-apertura" :cargando="guardando">Registrar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'nombre', titulo: 'Cajita' },
  { campo: 'lugar', titulo: 'Ubicación' },
  { campo: 'categoria', titulo: 'Categoría' },
  { campo: 'total', titulo: 'En la gestión' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const parametros = ref({});
const cajitas = ref([]);
const templos = ref([]);
const dialogo = ref(false);
const dialogoApertura = ref(false);
const actual = ref(null);
const form = reactive({ id: null, nombre: '', id_templo: null, ubicacion: '', id_categoria: null });
const apertura = reactive({ fecha: '', id_cuenta: null, monto: '' });

const hoy = computed(() => String(parametros.value.hoy ?? '').slice(0, 10));
const categorias = computed(() => (parametros.value.categorias ?? []).filter((c) => c.tipo === 'INGRESO'));
const fechaMinima = computed(() => {
  const c = (parametros.value.cuentas ?? []).find((x) => x.id === apertura.id_cuenta);
  return [c?.fecha_saldo, parametros.value.abierto_desde].filter(Boolean).map((f) => String(f).slice(0, 10)).sort().pop() ?? null;
});
const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => String(v).slice(0, 10).split('-').reverse().join('/');

const consultar = async () => { cajitas.value = (await api.get('/contabilidad/cajitas')).datos; };

const abrir = (f) => {
  Object.assign(form, { id: f?.id ?? null, nombre: f?.nombre ?? '', id_templo: f?.id_templo ?? null, ubicacion: f?.ubicacion ?? '', id_categoria: f?.id_categoria ?? null });
  dialogo.value = true;
};

const enviar = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/contabilidad/catalogos', datos);
  toasts.exito(mensaje);
  dialogo.value = false;
  await consultar();
});
const guardar = () => enviar({ ...form, transaccion: form.id ? 'EDITAR_CAJITA' : 'CREAR_CAJITA' });
const accion = (f, a) => (a.transaccion === 'EDITAR_CAJITA' ? abrir(f) : enviar({ id: f.id, transaccion: a.transaccion }));

const abrirApertura = (f) => {
  actual.value = f;
  const lista = parametros.value.cuentas ?? [];
  Object.assign(apertura, { fecha: hoy.value, id_cuenta: parametros.value.mi_caja ?? (lista.length === 1 ? lista[0].id : null), monto: '' });
  dialogoApertura.value = true;
};

const registrar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/contabilidad/movimientos', { ...apertura, id_cajita: actual.value.id, descripcion: `Apertura de ${actual.value.nombre}`, transaccion: 'REGISTRAR_MOVIMIENTO' });
  toasts.exito(mensaje);
  dialogoApertura.value = false;
  await consultar();
});

onMounted(() => ejecutar(async () => {
  parametros.value = await api.get('/contabilidad/parametros');
  templos.value = (await api.get('/misas/parametros').catch(() => ({}))).templos ?? [];
  await consultar();
}));
</script>
