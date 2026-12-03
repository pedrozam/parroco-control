<template>
  <PcPageHeader titulo="Parámetros" descripcion="Ajustes que el párroco define para esta parroquia" />

  <!-- Datos de contacto: salen en la página web, los certificados y los recibos. -->
  <section v-if="datos" class="mb-8 rounded-2xl border border-borde bg-superficie p-4" aria-labelledby="t-datos">
    <div class="mb-3 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="t-datos" class="text-lg font-semibold">Datos de la parroquia</h2>
        <p class="text-sm text-suave">Aparecen en la página web, los certificados y los recibos.</p>
      </div>
      <PcBoton v-if="datos.puede" variante="secundario" icono="edit" @click="abrirDatos">Editar</PcBoton>
    </div>
    <dl class="grid gap-2 text-sm sm:grid-cols-2">
      <div><dt class="text-suave">Nombre</dt><dd class="font-medium">{{ datos.nombre }}</dd></div>
      <div><dt class="text-suave">Dirección</dt><dd :class="datos.direccion ? 'font-medium' : 'text-alerta'">{{ datos.direccion || 'Falta la dirección' }}</dd></div>
      <div><dt class="text-suave">Teléfono</dt><dd :class="datos.telefono_parroquia ? 'font-medium' : 'text-suave'">{{ datos.telefono_parroquia || '—' }}</dd></div>
      <div><dt class="text-suave">Correo</dt><dd class="break-all" :class="datos.correo_parroquia ? 'font-medium' : 'text-suave'">{{ datos.correo_parroquia || '—' }}</dd></div>
    </dl>
    <!-- Logotipo: sale en los recibos, certificados, la lista de intenciones y el afiche de la página pública. -->
    <div class="mt-4 flex flex-wrap items-center gap-4 border-t border-borde pt-4">
      <div class="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-borde bg-white">
        <img v-if="urlLogo" :src="urlLogo" alt="Logotipo de la parroquia" class="max-h-full max-w-full object-contain" />
        <PcIcono v-else nombre="church" :tamano="32" class="text-gray-400" />
      </div>
      <div class="min-w-0 flex-1">
        <p class="font-medium">Logotipo</p>
        <p class="text-sm text-suave">{{ datos.logo ? 'Sale en los recibos, certificados y otros documentos impresos.' : 'Todavía no subió el logotipo. Use una imagen PNG o JPG, de preferencia con fondo blanco o transparente.' }}</p>
      </div>
      <div v-if="datos.puede" class="flex flex-wrap gap-2">
        <PcBoton variante="secundario" icono="upload" :cargando="subiendoLogo" @click="elegirLogo?.click()">{{ datos.logo ? 'Cambiar' : 'Subir logotipo' }}</PcBoton>
        <PcBoton v-if="datos.logo" variante="secundario" icono="delete" @click="quitarLogo">Quitar</PcBoton>
        <input ref="elegirLogo" type="file" accept="image/png,image/jpeg,image/webp" class="hidden" @change="subirLogo" />
      </div>
    </div>
  </section>

  <PcDialog v-model="dialogoDatos" titulo="Datos de la parroquia" ancho="amplio" formulario>
    <form id="form-datos" class="space-y-4" @submit.prevent="guardarDatos">
      <PcInput v-model="formDatos.nombre" etiqueta="Nombre de la parroquia" requerido />
      <PcSelectCircunscripcion v-model="formDatos.id_circunscripcion" requerido />
      <PcSelectTerritorio v-model="formDatos.id_territorio" :circunscripcion="formDatos.id_circunscripcion" requerido />
      <PcInput v-model="formDatos.direccion" etiqueta="Dirección" ayuda="Calle, número y zona" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="formDatos.telefono_parroquia" etiqueta="Teléfono o celular" tipo="tel" />
        <PcInput v-model="formDatos.correo_parroquia" etiqueta="Correo" tipo="email" />
      </div>
      <p class="text-xs text-suave">Indique al menos un teléfono o un correo para que los fieles puedan comunicarse.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formDatos, { direccion: '', telefono_parroquia: '', correo_parroquia: '' })" />
      <PcBoton variante="secundario" @click="dialogoDatos = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-datos" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcTable :columnas="columnas" :filas="parametros" clave="clave" :cargando="cargando" icono-vacio="tune">
    <template #valor="{ fila }">{{ textoValor(fila) }}</template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="abrir(fila)" /></template>
  </PcTable>

  <h2 class="mt-8 mb-3 text-lg font-semibold">Certificados</h2>
  <PcTable :columnas="columnasTipos" :filas="tipos" :cargando="cargando" icono-vacio="verified">
    <template #arancel="{ fila }">{{ fila.tiene_arancel ? `Bs ${Number(fila.monto).toLocaleString('es-BO')}` : 'Sin arancel' }}</template>
    <template #portal="{ fila }">{{ fila.permite_portal ? 'Sí' : 'No' }}</template>
    <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="abrirTipo(fila)" /></template>
  </PcTable>

  <PcDialog v-model="dialogo" :titulo="editando?.descripcion ?? ''">
    <form id="form-parametro" @submit.prevent="guardar">
      <PcSelect v-if="editando?.tipo === 'BOOLEANO'" v-model="valor" etiqueta="Valor" :opciones="SI_NO" :buscable="false" :limpiable="false" requerido />
      <PcInput v-else v-model="valor" etiqueta="Valor" modo-entrada="numeric" patron="^[1-9][0-9]?$" mensaje-patron="Un número entre 1 y 99" requerido />
    </form>
    <template #pie>
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-parametro" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoTipo" :titulo="tipoEditado.nombre ?? ''">
    <form id="form-tipo" class="space-y-4" @submit.prevent="guardarTipo">
      <label class="flex min-h-11 items-center gap-3"><input v-model="tipoEditado.tiene_arancel" type="checkbox" class="size-5 accent-acento" />Cobrar arancel</label>
      <PcInput v-if="tipoEditado.tiene_arancel" v-model="tipoEditado.monto" etiqueta="Monto (Bs)" modo-entrada="decimal" patron="^[0-9]{1,7}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      <label class="flex min-h-11 items-center gap-3"><input v-model="tipoEditado.permite_portal" type="checkbox" class="size-5 accent-acento" />Se puede solicitar por el portal</label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(tipoEditado, { tiene_arancel: false, monto: '', permite_portal: false })" />
      <PcBoton variante="secundario" @click="dialogoTipo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-tipo" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useAsistente } from '@/stores/asistente';
import { api, subirArchivo, urlArchivo } from '@/services/api';
import { prepararLogo } from '@/utils/imagen';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const SI_NO = [{ id: 'true', nombre: 'Sí' }, { id: 'false', nombre: 'No' }];

const columnas = [
  { campo: 'descripcion', titulo: 'Parámetro' },
  { campo: 'valor', titulo: 'Valor' },
];
const columnasTipos = [
  { campo: 'nombre', titulo: 'Certificado' },
  { campo: 'arancel', titulo: 'Arancel' },
  { campo: 'portal', titulo: 'Por el portal' },
];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const parametros = ref([]);
const tipos = ref([]);
const dialogo = ref(false);
const dialogoTipo = ref(false);
const editando = ref(null);
const valor = ref('');
const tipoEditado = reactive({});

const textoValor = (f) => (f.tipo === 'BOOLEANO' ? (f.valor === 'true' ? 'Sí' : 'No') : f.valor);

// Datos de contacto de la parroquia (primer paso del asistente de configuración).
const route = useRoute();
const asistente = useAsistente();
const datos = ref(null);
const dialogoDatos = ref(false);
const formDatos = reactive({});
const abrirDatos = () => { Object.assign(formDatos, datos.value); dialogoDatos.value = true; };
const guardarDatos = () => ejecutarGuardado(async () => {
  if (!formDatos.telefono_parroquia && !formDatos.correo_parroquia) { toasts.error('Indique un teléfono o un correo'); return; }
  const { mensaje } = await api.post('/parroquia/datos', { ...formDatos });
  toasts.exito(mensaje);
  dialogoDatos.value = false;
  await cargar();
  asistente.cargar();
});

// Logotipo de la parroquia.
const elegirLogo = ref(null);
const urlLogo = ref(null);
const { cargando: subiendoLogo, ejecutar: ejecutarLogo } = useCarga();
const verLogo = async () => {
  if (urlLogo.value) URL.revokeObjectURL(urlLogo.value);
  urlLogo.value = datos.value?.logo ? await urlArchivo('/parroquia/datos/logo').catch(() => null) : null;
};
const subirLogo = (e) => ejecutarLogo(async () => {
  const archivo = e.target.files?.[0];
  e.target.value = '';
  if (!archivo) return;
  const { mensaje } = await subirArchivo('/parroquia/datos/logo', await prepararLogo(archivo), { tipo: 'image/png' });
  toasts.exito(mensaje);
  await cargar();
});
const quitarLogo = () => ejecutarLogo(async () => {
  const { mensaje } = await api.post('/parroquia/datos/logo/quitar', {});
  toasts.exito(mensaje);
  await cargar();
});
onBeforeUnmount(() => { if (urlLogo.value) URL.revokeObjectURL(urlLogo.value); });

const cargar = () => ejecutar(async () => {
  datos.value = await api.get('/parroquia/datos').catch(() => null);
  await verLogo();
  const [p, t] = await Promise.all([api.get('/parroquia/parametros'), api.get('/certificados/tipos')]);
  parametros.value = p.datos;
  tipos.value = t.datos;
});

const abrir = (fila) => {
  editando.value = fila;
  valor.value = fila.valor;
  dialogo.value = true;
};

const abrirTipo = (fila) => {
  Object.assign(tipoEditado, fila, { monto: fila.monto ?? '' });
  dialogoTipo.value = true;
};

const guardar = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/parroquia/parametros', { transaccion: 'EDITAR_PARAMETRO', clave: editando.value.clave, valor: valor.value });
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

const guardarTipo = () => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/certificados/config', { tipo: tipoEditado.id, tiene_arancel: tipoEditado.tiene_arancel, monto: tipoEditado.monto, permite_portal: tipoEditado.permite_portal, transaccion: 'EDITAR_CONFIG_CERTIFICADO' });
  toasts.exito(mensaje);
  dialogoTipo.value = false;
  await cargar();
});

onMounted(async () => {
  await cargar();
  if (route.query.ver === 'datos' && datos.value?.puede) abrirDatos();
});
</script>
