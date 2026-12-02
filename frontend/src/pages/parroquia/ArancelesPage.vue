<template>
  <PcPageHeader titulo="Aranceles" descripcion="Ofrendas por servicios religiosos de su parroquia">
    <PcBoton v-if="puedeAceptar && hayEscala" icono="task_alt" :cargando="guardando" @click="aceptar">Aceptar escala</PcBoton>
  </PcPageHeader>

  <p v-if="pendientes" class="mb-4 rounded-xl bg-alerta/10 px-3 py-2.5 text-sm text-alerta">
    {{ pendientes }} {{ pendientes === 1 ? 'concepto difiere' : 'conceptos difieren' }} de la escala de su jurisdicción. Acepte la escala para adoptarlos; sus montos propios se conservan.
  </p>

  <h2 class="mb-2 text-sm font-semibold tracking-wide text-suave uppercase">Escala de la jurisdicción</h2>
  <PcTable :columnas="columnas" :filas="arancelesEscala" clave="concepto" :cargando="cargando" icono-vacio="payments" texto-vacio="Todavía no hay conceptos">
    <template #nombre="{ fila }">{{ fila.nombre }}<span v-if="fila.nota" class="block text-xs text-suave">{{ fila.nota }}</span></template>
    <template #monto_escala="{ fila }">{{ dinero(fila.monto_escala) }}</template>
    <template #monto="{ fila }">{{ noCobra(fila) ? 'No se cobra' : dinero(fila.monto) }}</template>
    <template #origen="{ fila }"><PcEstadoBadge :texto="origen(fila).texto" :tono="origen(fila).tono" /></template>
    <template #acciones="{ fila }">
      <div class="flex flex-wrap justify-end gap-2">
        <PcBoton v-if="fila.acciones.length && !noCobra(fila)" variante="secundario" icono="money_off" :cargando="guardando" @click="enviar({ transaccion: 'EDITAR_ARANCEL', concepto: fila.concepto, monto: '0' })">No se cobra</PcBoton>
        <PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => accion(fila, a)" />
      </div>
    </template>
  </PcTable>

  <!-- Conceptos propios: otros servicios que la parroquia cobra (salón, constancias...). -->
  <section class="mt-8" aria-labelledby="t-propios">
    <div class="mb-2 flex flex-wrap items-end gap-2">
      <div class="min-w-0 flex-1">
        <h2 id="t-propios" class="text-sm font-semibold tracking-wide text-suave uppercase">Otros servicios de la parroquia</h2>
        <p class="text-sm text-suave">Conceptos propios que la parroquia cobra, por ejemplo el alquiler del salón. Se cobran en Contabilidad › Cobros › Cobrar otro servicio, con su recibo.</p>
      </div>
      <PcBoton v-if="propios.puede" icono="add" @click="abrirConcepto(null)">Nuevo concepto</PcBoton>
    </div>
    <PcEmptyState v-if="!propios.conceptos?.length" icono="payments" titulo="Todavía no hay conceptos propios" />
    <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie">
      <li v-for="c in propios.conceptos" :key="c.id" class="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
        <span class="min-w-0 flex-1"><span class="block font-medium">{{ c.nombre }}</span><span v-if="c.descripcion" class="block text-xs text-suave">{{ c.descripcion }}</span></span>
        <span class="font-semibold">{{ Number(c.monto) === 0 ? 'No se cobra' : dinero(c.monto) }}</span>
        <span v-if="propios.puede" class="flex gap-1">
          <PcBoton variante="secundario" icono="edit" @click="abrirConcepto(c)">Editar</PcBoton>
          <PcBoton variante="secundario" icono="delete" :cargando="guardando" @click="quitarConcepto(c)">Quitar</PcBoton>
        </span>
      </li>
    </ul>
  </section>

  <PcDialog v-model="dialogoConcepto" :titulo="formConcepto.id ? 'Editar concepto' : 'Nuevo concepto'" formulario>
    <form id="form-concepto" class="space-y-4" @submit.prevent="guardarConcepto">
      <PcInput v-model="formConcepto.nombre" etiqueta="Nombre" ayuda="Por ejemplo: Alquiler del salón parroquial" requerido />
      <PcTextarea v-model="formConcepto.descripcion" etiqueta="Descripción (opcional)" :largo="300" :filas="2" />
      <PcInput v-model="formConcepto.monto" etiqueta="Monto (Bs)" modo-entrada="decimal" patron="^[0-9]{1,7}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido; 0 si no se cobra" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formConcepto, { nombre: '', descripcion: '', monto: '' })" />
      <PcBoton variante="secundario" @click="dialogoConcepto = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-concepto" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogo" :titulo="editando?.nombre ?? ''">
    <form id="form-arancel" @submit.prevent="guardar">
      <PcInput v-model="monto" etiqueta="Monto (Bs)" modo-entrada="decimal" patron="^[0-9]{1,7}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      <p v-if="editando?.monto_escala !== null" class="mt-2 text-sm text-suave">La escala de su jurisdicción indica {{ dinero(editando?.monto_escala) }}.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="monto = ''" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-arancel" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const columnas = [
  { campo: 'nombre', titulo: 'Concepto' },
  { campo: 'monto_escala', titulo: 'Escala' },
  { campo: 'monto', titulo: 'Su parroquia' },
  { campo: 'origen', titulo: 'Origen' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const aranceles = ref([]);
const propios = ref({ puede: false, conceptos: [] });
// Los conceptos propios van en su propia sección, no en la tabla de la escala.
const arancelesEscala = computed(() => aranceles.value.filter((a) => !propios.value.conceptos.some((c) => c.id === a.concepto)));
const puedeAceptar = ref(false);
const dialogo = ref(false);
const editando = ref(null);
const monto = ref('');

const noCobra = (f) => f.monto !== null && Number(f.monto) === 0;
const dinero = (v) => (v === null || v === undefined ? '—' : `Bs ${Number(v).toLocaleString('es-BO')}`);
const hayEscala = computed(() => aranceles.value.some((a) => a.monto_escala !== null));
const pendientes = computed(() => aranceles.value.filter((a) => a.diferente).length);

const origen = (f) => {
  if (f.propio) return { texto: 'Propio', tono: 'info' };
  if (f.monto === null) return { texto: 'Sin definir: no se puede cobrar', tono: 'alerta' };
  return f.diferente ? { texto: 'Desactualizado', tono: 'alerta' } : { texto: 'Escala', tono: 'exito' };
};

const cargar = () => ejecutar(async () => {
  const d = await api.get('/parroquia/aranceles');
  aranceles.value = d.datos;
  puedeAceptar.value = d.puedeAceptar;
  propios.value = d.propios ?? { puede: false, conceptos: [] };
});

const dialogoConcepto = ref(false);
const formConcepto = reactive({ id: null, nombre: '', descripcion: '', monto: '' });
const abrirConcepto = (c) => {
  Object.assign(formConcepto, c ? { id: c.id, nombre: c.nombre, descripcion: c.descripcion ?? '', monto: String(c.monto ?? '') } : { id: null, nombre: '', descripcion: '', monto: '' });
  dialogoConcepto.value = true;
};
const concepto = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/parroquia/aranceles/conceptos', datos);
  toasts.exito(mensaje);
  dialogoConcepto.value = false;
  await cargar();
});
const guardarConcepto = () => concepto({ ...formConcepto, transaccion: formConcepto.id ? 'EDITAR_CONCEPTO' : 'CREAR_CONCEPTO' });
const quitarConcepto = (c) => { if (window.confirm(`¿Quitar «${c.nombre}»? Ya no se podrá cobrar; lo cobrado se conserva.`)) concepto({ id: c.id, transaccion: 'QUITAR_CONCEPTO' }); };

const enviar = (datos) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/parroquia/aranceles', datos);
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

const aceptar = () => enviar({ transaccion: 'ACEPTAR_ESCALA' });
const guardar = () => enviar({ transaccion: 'EDITAR_ARANCEL', concepto: editando.value.concepto, monto: monto.value });

const accion = (fila, a) => {
  if (a.transaccion === 'EDITAR_ARANCEL') {
    editando.value = fila;
    monto.value = fila.monto ?? '';
    dialogo.value = true;
  } else {
    enviar({ transaccion: a.transaccion, concepto: fila.concepto });
  }
};

onMounted(cargar);
</script>
