<template>
  <PcPageHeader titulo="Instalaciones locales" descripcion="Licencias firmadas para las parroquias que instalan el sistema en su propio servidor">
    <PcBoton v-if="d" icono="add" @click="abrir">Emitir licencia</PcBoton>
  </PcPageHeader>

  <PcSkeleton v-if="!d" class="h-48" />
  <PcTable v-else :columnas="COLUMNAS" :filas="d.licencias" icono-vacio="dns" texto-vacio="Todavía no se emitieron licencias">
    <template #parroquias="{ fila }">{{ fila.parroquias ?? '—' }}<span class="block text-xs text-suave">{{ fila.titular }}</span></template>
    <template #codigo="{ fila }"><span class="font-mono">{{ fila.codigo }}</span></template>
    <template #vigente_hasta="{ fila }">{{ dmy(fila.vigente_hasta) }}<span class="block text-xs text-suave">{{ fila.origen === 'RENOVACION' ? 'Renovada por internet' : 'Emitida por la empresa' }}</span></template>
    <template #estado="{ fila }">
      <PcEstadoBadge :texto="ESTADOS[fila.estado].nombre" :tono="ESTADOS[fila.estado].tono" />
      <span v-if="fila.motivo" class="block text-xs text-suave">{{ fila.motivo }}</span>
    </template>
    <template #acciones="{ fila }">
      <div class="flex flex-wrap justify-end gap-2">
        <PcBoton v-if="fila.firmada" variante="fantasma" icono="download" @click="descargar(fila)">Descargar</PcBoton>
        <PcBoton v-if="fila.estado === 'VIGENTE'" variante="fantasma" icono="block" @click="abrirRevocar(fila)">Revocar</PcBoton>
      </div>
    </template>
  </PcTable>

  <PcDialog v-model="dialogo" titulo="Emitir licencia" descripcion="La vigencia es lo pagado en la suscripción. Para extenderla, registre el pago: la instalación la renueva por internet o se emite otra">
    <form id="form-emitir" class="space-y-4" @submit.prevent="emitir">
      <PcSelect v-model="form.id_suscripcion" etiqueta="Suscripción" :opciones="d?.suscripciones ?? []" ayuda="Sólo las que tienen tiempo pagado" requerido />
      <p v-if="elegida" class="text-sm">Vigente hasta el <b>{{ dmy(elegida.vigente_hasta) }}</b></p>
      <PcInput v-model="form.codigo_instalacion" etiqueta="Código de instalación" mayusculas patron="^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$"
               mensaje-patron="Tiene la forma XXXX-XXXX-XXXX" ayuda="Lo muestra el instalador en el servidor de la parroquia" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(form, { id_suscripcion: null, codigo_instalacion: '' })" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-emitir" :cargando="cargando">Emitir</PcBoton>
    </template>
  </PcDialog>

  <PcDialog :model-value="!!emitida" titulo="Licencia emitida" descripcion="Envíela a la parroquia: la carga con el instalador o en Licencia" @update:model-value="emitida = null">
    <textarea readonly class="h-40 w-full rounded-xl border border-borde bg-elevada p-3 font-mono text-xs break-all" :value="emitida?.licencia" aria-label="Texto de la licencia" />
    <template #pie>
      <PcBoton variante="secundario" icono="content_copy" @click="copiar">Copiar</PcBoton>
      <PcBoton icono="download" @click="guardarBlob(new Blob([emitida.licencia], { type: 'text/plain' }), `parroco-control-${emitida.id}.licencia`)">Descargar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoRevocar" titulo="Revocar licencia" descripcion="No se renovará por internet; la instalación la usa hasta que venza">
    <form id="form-revocar" @submit.prevent="revocar">
      <PcTextarea v-model="motivo" etiqueta="Motivo" :largo="300" :filas="3" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="motivo = ''" />
      <PcBoton variante="secundario" @click="dialogoRevocar = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-revocar" variante="peligro" :cargando="cargando">Revocar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api, descargarArchivo, guardarBlob } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const COLUMNAS = [{ campo: 'parroquias', titulo: 'Parroquias' }, { campo: 'codigo', titulo: 'Instalación' }, { campo: 'vigente_hasta', titulo: 'Vigente hasta' }, { campo: 'estado', titulo: 'Estado' }];
const ESTADOS = { VIGENTE: { nombre: 'Vigente', tono: 'exito' }, REEMPLAZADA: { nombre: 'Reemplazada', tono: 'neutro' }, REVOCADA: { nombre: 'Revocada', tono: 'peligro' } };

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const d = ref(null);
const dialogo = ref(false);
const dialogoRevocar = ref(false);
const emitida = ref(null);
const actual = ref(null);
const motivo = ref('');
const form = reactive({ id_suscripcion: null, codigo_instalacion: '' });

const dmy = (v) => String(v ?? '').slice(0, 10).split('-').reverse().join('/');
const elegida = computed(() => d.value?.suscripciones.find((s) => s.id === form.id_suscripcion));
const consultar = async () => { d.value = await api.get('/empresa/licencias'); };
const abrir = () => { Object.assign(form, { id_suscripcion: null, codigo_instalacion: '' }); dialogo.value = true; };

const emitir = () => ejecutar(async () => {
  const r = await api.post('/empresa/licencias', { ...form, transaccion: 'EMITIR_LICENCIA' });
  toasts.exito(r.mensaje);
  dialogo.value = false;
  emitida.value = r;
  await consultar();
});
const copiar = async () => {
  await navigator.clipboard.writeText(emitida.value.licencia).catch(() => {});
  toasts.exito('Licencia copiada');
};
const descargar = (f) => descargarArchivo(`/empresa/licencias/${f.id}/archivo`, `parroco-control-${f.id}.licencia`);
const abrirRevocar = (f) => { actual.value = f; motivo.value = ''; dialogoRevocar.value = true; };
const revocar = () => ejecutar(async () => {
  const { mensaje } = await api.post('/empresa/licencias', { id: actual.value.id, motivo: motivo.value, transaccion: 'REVOCAR_LICENCIA' });
  toasts.exito(mensaje);
  dialogoRevocar.value = false;
  await consultar();
});

onMounted(consultar);
</script>
