<template>
  <PcPageHeader titulo="Talonarios" descripcion="Numeración de los recibos de la parroquia">
    <PcBoton v-if="parametros.puede_talonarios" icono="add" @click="abrir">Nuevo talonario</PcBoton>
  </PcPageHeader>

  <section v-if="parametros.puede_talonarios" class="mb-6 max-w-xl space-y-3 rounded-2xl border border-borde bg-superficie p-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <p class="font-semibold">Sigla de la parroquia: {{ parametros.sigla ?? 'sin definir' }}</p>
      <PcBoton variante="secundario" icono="edit" @click="dialogoSigla = true">Cambiar sigla</PcBoton>
    </div>
    <p class="text-sm text-suave">Identifica los recibos automáticos y no se repite entre parroquias: {{ ejemplo }}. Si no hay ningún talonario, el sistema crea uno automático al primer cobro.</p>
  </section>

  <PcDialog v-model="dialogoSigla" titulo="Sigla de la parroquia">
    <form id="form-sigla" @submit.prevent="guardarSigla">
      <PcInput v-model="sigla" etiqueta="Sigla" mayusculas patron="^[A-Za-z0-9]{2,8}$" mensaje-patron="De 2 a 8 letras o números" ayuda="Por ejemplo, SAG" requerido />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoSigla = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-sigla" icono="save" :cargando="guardando">Guardar sigla</PcBoton>
    </template>
  </PcDialog>

  <PcTable :columnas="columnas" :filas="talonarios" :cargando="cargando" icono-vacio="book_2" texto-vacio="Todavía no hay talonarios">
    <template #tipo="{ fila }">{{ fila.tipo === 'PREIMPRESO' ? 'Preimpreso' : 'Automático' }}</template>
    <template #numeracion="{ fila }">
      <template v-if="fila.tipo === 'PREIMPRESO'">Del {{ num(fila, fila.desde) }} al {{ num(fila, fila.hasta) }}<span v-if="fila.estado === 'ACTIVO'" class="block text-xs text-suave">Sigue el {{ num(fila, fila.siguiente) }}</span></template>
      <template v-else>{{ parametros.sigla ?? 'Sigla' }}-{{ fila.codigo }}-gestión-correlativo</template>
    </template>
    <template #uso="{ fila }">{{ fila.usados }} usados · {{ fila.anulados }} anulados</template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }">
      <div class="flex flex-wrap justify-end gap-2">
        <PcBoton v-if="fila.tipo === 'PREIMPRESO' && parametros.puede_anular_recibo" variante="secundario" icono="receipt_long" @click="abrirAnular(fila)">Anular recibo</PcBoton>
        <PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => enviar({ id_talonario: fila.id, transaccion: a.transaccion })" :eliminar="{ clave: 'TALONARIOS', id: fila.id, nombre: fila.nombre }" @eliminado="cargar" />
      </div>
    </template>
  </PcTable>

  <section class="mt-8 space-y-3">
    <h2 class="text-lg font-semibold">Recibos anulados ({{ anulados.length }})</h2>
    <p v-if="!anulados.length" class="text-sm text-suave">Ninguno.</p>
    <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
      <li v-for="a in anulados" :key="a.numero" class="flex flex-wrap justify-between gap-2 px-4 py-2">
        <span><span class="font-medium">{{ a.numero }}</span> · {{ a.motivo }}<template v-if="a.reemplazo"> · {{ a.concepto }}, reemplazado por {{ a.reemplazo }}</template></span>
        <span class="text-suave">{{ a.usuario }} · {{ new Date(a.fecha_anulacion).toLocaleDateString('es-BO') }}</span>
      </li>
    </ul>
  </section>

  <PcDialog v-model="dialogo" titulo="Nuevo talonario">
    <form id="form-talonario" class="space-y-4" @submit.prevent="crear">
      <PcSelect v-model="form.tipo" etiqueta="Tipo" :opciones="TIPOS" mostrar-descripcion :buscable="false" requerido />
      <PcInput v-model="form.nombre" etiqueta="Nombre" ayuda="Por ejemplo, Talonario de secretaría" requerido />
      <div v-if="form.tipo === 'PREIMPRESO'" class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="form.desde" etiqueta="Desde el número" modo-entrada="numeric" patron="^[0-9]{1,15}$" mensaje-patron="Sólo dígitos" ayuda="0001001" requerido />
        <PcInput v-model="form.hasta" etiqueta="Hasta el número" modo-entrada="numeric" patron="^[0-9]{1,15}$" mensaje-patron="Sólo dígitos" ayuda="0001100" requerido />
      </div>
      <PcInput v-if="form.tipo === 'AUTOMATICO'" v-model="form.codigo" etiqueta="Código" mayusculas patron="^[A-Za-z0-9]{2,8}$" mensaje-patron="De 2 a 8 letras o números" ayuda="Por ejemplo, SEC" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="abrir" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-talonario" :cargando="guardando">Crear</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoAnular" titulo="Anular un recibo">
    <form id="form-anular-recibo" class="space-y-4" @submit.prevent="anularRecibo">
      <p class="text-sm text-suave">Para una hoja dañada o perdida del {{ actual?.nombre }}. El número queda registrado como anulado y no se vuelve a usar.</p>
      <PcInput v-model="formAnular.numero" etiqueta="Nº de recibo" modo-entrada="numeric" patron="^[0-9]{1,15}$" mensaje-patron="Sólo dígitos" requerido />
      <PcTextarea v-model="formAnular.motivo" etiqueta="Motivo" :filas="2" :largo="300" requerido />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogoAnular = false">Volver</PcBoton>
      <PcBoton tipo="submit" form="form-anular-recibo" variante="peligro" :cargando="guardando">Anular</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const TIPOS = [
  { id: 'PREIMPRESO', nombre: 'Preimpreso', descripcion: 'Recibos impresos con numeración propia' },
  { id: 'AUTOMATICO', nombre: 'Automático', descripcion: 'El sistema numera e imprime el comprobante' },
];
const columnas = [
  { campo: 'nombre', titulo: 'Talonario' },
  { campo: 'tipo', titulo: 'Tipo' },
  { campo: 'numeracion', titulo: 'Numeración' },
  { campo: 'uso', titulo: 'Uso' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const parametros = ref({});
const talonarios = ref([]);
const anulados = ref([]);
const sigla = ref('');
const dialogoSigla = ref(false);
const dialogo = ref(false);
const dialogoAnular = ref(false);
const actual = ref(null);
const form = reactive({ tipo: 'PREIMPRESO', nombre: '', desde: '', hasta: '', codigo: '' });
const formAnular = reactive({ numero: '', motivo: '' });

const num = (f, v) => String(v).padStart(f.digitos, '0');
const ejemplo = computed(() => `${sigla.value || 'SIGLA'}-REC-${new Date().getFullYear()}-000001`);

const cargar = () => ejecutar(async () => {
  const [p, t] = await Promise.all([api.get('/cobros/parametros'), api.get('/cobros/talonarios')]);
  parametros.value = p;
  sigla.value = p.sigla ?? '';
  talonarios.value = t.datos;
  anulados.value = t.anulados;
});

const enviar = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/cobros/talonarios', datos);
  toasts.exito(mensaje);
  dialogoSigla.value = false;
  dialogo.value = dialogoAnular.value = false;
  await cargar();
});

const abrir = () => {
  Object.assign(form, { tipo: 'PREIMPRESO', nombre: '', desde: '', hasta: '', codigo: '' });
  dialogo.value = true;
};
const crear = () => enviar({ ...form, transaccion: 'CREAR_TALONARIO' });
const guardarSigla = () => enviar({ transaccion: 'EDITAR_SIGLA', sigla: sigla.value });
const abrirAnular = (f) => {
  actual.value = f;
  Object.assign(formAnular, { numero: '', motivo: '' });
  dialogoAnular.value = true;
};
const anularRecibo = () => enviar({ ...formAnular, id_talonario: actual.value.id, transaccion: 'ANULAR_RECIBO' });

onMounted(cargar);
</script>
