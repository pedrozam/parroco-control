<template>
  <PcPageHeader titulo="Posibles duplicados" descripcion="Personas con un número de documento o un nombre que ya existía" />

  <PcTable :columnas="columnas" :filas="alertas" clave="id_alerta" :cargando="cargando" icono-vacio="task_alt" texto-vacio="No hay duplicados por revisar">
    <template #persona="{ fila }">
      <RouterLink :to="`/feligreses/${fila.id_persona}`" class="font-medium text-acento hover:underline">{{ fila.persona }}</RouterLink>
      <span class="block text-xs text-suave">{{ fila.parroquia }}</span>
    </template>
    <template #coincidente="{ fila }">
      <RouterLink :to="`/feligreses/${fila.id_coincidente}`" class="font-medium text-acento hover:underline">{{ fila.coincidente }}</RouterLink>
      <span class="block text-xs text-suave">{{ fila.parroquia_coincidente }}</span>
    </template>
    <template #motivo="{ fila }">{{ fila.motivo === 'NOMBRE' ? 'Mismo nombre' : 'Mismo documento' }}</template>
    <template #fecha="{ fila }">{{ new Date(fila.fecha_creado).toLocaleDateString('es-BO') }}</template>
    <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
    <template #acciones="{ fila }">
      <div class="flex flex-wrap justify-end gap-2">
        <PcBoton v-if="fila.puede_fusionar" icono="merge" @click="abrir(fila)">Fusionar</PcBoton>
        <PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => revisar(fila, a)" />
      </div>
    </template>
  </PcTable>

  <PcDialog v-model="dialogo" titulo="Fusionar personas">
    <p class="text-sm text-suave">Elija el registro que queda. Conserva sus datos y completa los que le falten con los del otro. Los documentos de ambos quedan juntos.</p>
    <PcSkeleton v-if="!comparando.length" class="mt-4 h-40" />
    <div class="mt-4 space-y-3" role="radiogroup" aria-label="Registro que queda">
      <label v-for="p in comparando" :key="p.id_persona" class="block cursor-pointer rounded-2xl border p-4 transition" :class="principal === p.id_persona ? 'border-acento bg-acento/10' : 'border-borde bg-elevada'">
        <span class="flex items-center gap-3">
          <input v-model="principal" type="radio" :value="p.id_persona" class="size-5 accent-acento" />
          <span class="min-w-0 font-semibold">{{ nombreDe(p) }}</span>
        </span>
        <dl class="mt-2 space-y-1 text-sm">
          <div v-for="d in datosDe(p)" :key="d.titulo" class="flex justify-between gap-4">
            <dt class="text-suave">{{ d.titulo }}</dt>
            <dd class="text-right break-words">{{ d.valor }}</dd>
          </div>
        </dl>
      </label>
    </div>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton :cargando="guardando" :deshabilitado="!principal" @click="fusionar">Fusionar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const sesion = useSesion();
const columnas = [
  { campo: 'persona', titulo: 'Persona' },
  { campo: 'coincidente', titulo: 'Coincide con' },
  { campo: 'motivo', titulo: 'Por' },
  { campo: 'fecha', titulo: 'Fecha' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const alertas = ref([]);
const dialogo = ref(false);
const comparando = ref([]);
const principal = ref(null);

const nombreDe = (p) => [p.nombres, p.primer_apellido, p.segundo_apellido].filter(Boolean).join(' ');

const fechaDe = (p) => {
  if (!p.fecha_nacimiento) return '—';
  const [a, m, d] = String(p.fecha_nacimiento).slice(0, 10).split('-');
  return p.precision_nacimiento === 'ANIO' ? a : `${d}/${m}/${a}`;
};

const datosDe = (p) => [
  { titulo: sesion.esMovimiento ? 'Registrado en' : 'Parroquia', valor: p.parroquia },
  { titulo: 'Nacimiento', valor: fechaDe(p) },
  { titulo: 'Documentos', valor: p.documentos.map((d) => d.numero).join(', ') || '—' },
  { titulo: 'Celular', valor: p.celular ?? '—' },
  { titulo: 'Dirección', valor: p.direccion ?? '—' },
];

const cargar = () => ejecutar(async () => {
  alertas.value = (await api.get('/personas/alertas')).datos;
});

const abrir = (fila) => {
  comparando.value = [];
  principal.value = null;
  dialogo.value = true;
  return ejecutar(async () => {
    comparando.value = await Promise.all([api.get(`/personas/${fila.id_coincidente}`), api.get(`/personas/${fila.id_persona}`)]);
    principal.value = fila.id_coincidente;
  });
};

const fusionar = () => ejecutarGuardado(async () => {
  const secundaria = comparando.value.find((p) => p.id_persona !== principal.value);
  const { mensaje } = await api.post('/personas/fusion', { transaccion: 'FUSIONAR_PERSONA', id_principal: principal.value, id_secundaria: secundaria.id_persona });
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

const revisar = (fila, accion) => ejecutar(async () => {
  const { mensaje } = await api.post('/personas/alertas', { id_alerta: fila.id_alerta, transaccion: accion.transaccion });
  toasts.exito(mensaje);
  await cargar();
});

onMounted(cargar);
</script>
