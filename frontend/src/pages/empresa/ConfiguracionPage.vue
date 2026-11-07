<template>
  <PcPageHeader titulo="Configuración" descripcion="Parámetros generales del sistema" />

  <PcTable :columnas="columnas" :filas="parametros" clave="clave" :cargando="cargando" icono-vacio="tune">
    <template #valor="{ fila }">{{ fila.tipo === 'FECHA' ? fechaTexto(fila.valor) : fila.tipo === 'BOOLEANO' ? (fila.valor === 'true' ? 'Sí' : 'No') : fila.valor }}</template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="abrir(fila)" /></template>
  </PcTable>

  <PcDialog v-model="dialogo" :titulo="editando?.descripcion ?? ''">
    <form id="form-parametro" @submit.prevent="guardar">
      <PcFecha v-if="editando?.tipo === 'FECHA'" v-model="valor" etiqueta="Fecha" :maximo="hoy" ayuda="No puede ser una fecha futura" requerido />
      <PcSelect v-else-if="editando?.tipo === 'BOOLEANO'" v-model="valor" etiqueta="Valor" :opciones="SI_NO" :buscable="false" requerido />
      <PcInput v-else-if="editando?.tipo === 'ENTERO'" v-model="valor" etiqueta="Valor" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="Un número entero de hasta 3 cifras" requerido />
      <PcInput v-else-if="editando?.tipo === 'CORREO'" v-model="valor" etiqueta="Correo" tipo="email" autocompletar="email" :patron="PATRON_CORREO" :mensaje-patron="MENSAJE_CORREO" requerido />
      <PcInput v-else v-model="valor" etiqueta="Valor" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="valor = ''" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-parametro" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';
import { MENSAJE_CORREO, PATRON_CORREO } from '@/utils/validaciones';

const SI_NO = [{ id: 'true', nombre: 'Sí' }, { id: 'false', nombre: 'No' }];
const columnas = [
  { campo: 'descripcion', titulo: 'Parámetro' },
  { campo: 'valor', titulo: 'Valor' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const parametros = ref([]);
const dialogo = ref(false);
const editando = ref(null);
const valor = ref('');
const hoy = new Date().toLocaleDateString('en-CA');

const fechaTexto = (f) => f.split('-').reverse().join('/');

const cargar = () => ejecutar(async () => {
  parametros.value = (await api.get('/empresa/configuracion')).datos;
});

const abrir = (fila) => {
  editando.value = fila;
  valor.value = fila.valor;
  dialogo.value = true;
};

const guardar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/empresa/configuracion', { transaccion: 'EDITAR_CONFIGURACION', clave: editando.value.clave, valor: valor.value });
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

onMounted(cargar);
</script>
