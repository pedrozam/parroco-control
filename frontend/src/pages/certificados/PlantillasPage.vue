<template>
  <PcPageHeader titulo="Plantillas de certificados" descripcion="Suba la foto de su formulario y arrastre cada campo hasta su lugar" />

  <div class="mb-4 grid gap-3 sm:grid-cols-2">
    <PcSelect v-model="tipo" etiqueta="Sacramento" :opciones="tipos" :buscable="false" :limpiable="false" ayuda="Elija el sacramento" />
    <PcSelect v-model="formato" etiqueta="Formato" :opciones="FORMATOS" :buscable="false" :limpiable="false" ayuda="Elija el formato" />
  </div>

  <div v-if="plantilla" class="grid gap-4 lg:grid-cols-[1fr_20rem]">
    <section class="min-w-0">
      <div class="overflow-auto rounded-2xl border border-borde bg-hover p-2">
        <div ref="hoja" class="relative mx-auto touch-none bg-white select-none" :style="{ aspectRatio: `${plantilla.ancho_mm} / ${plantilla.alto_mm}`, maxWidth: '100%', backgroundImage: fondo, backgroundSize: '100% 100%' }" @pointerdown.self="elegido = null">
          <div
            v-for="(c, i) in plantilla.campos"
            :key="i"
            class="absolute cursor-move truncate border border-dashed leading-tight text-black"
            :class="elegido === i ? 'border-blue-600 bg-blue-200/60' : 'border-blue-400/60 bg-blue-100/40'"
            :style="c.campo === 'LOGO' ? { ...estiloCampo(c), aspectRatio: '1 / 1' } : estiloCampo(c)"
            @pointerdown.prevent="iniciar($event, i)"
          ><span v-if="c.campo === 'LOGO'" class="flex h-full items-center justify-center text-center text-xs">Logotipo</span><template v-else>{{ textoCampo(c) }}</template></div>
        </div>
      </div>
      <p class="mt-2 text-sm text-suave">{{ plantilla.propia ? 'Plantilla propia de la parroquia.' : 'Plantilla base del sistema: al guardar se crea su copia.' }}</p>
    </section>

    <aside class="space-y-4">
      <div class="rounded-2xl border border-borde bg-superficie p-4">
        <h2 class="font-semibold">Hoja</h2>
        <div class="mt-3 grid grid-cols-2 gap-3">
          <PcInput v-model="plantilla.ancho_mm" etiqueta="Ancho (mm)" modo-entrada="decimal" :limpiable="false" />
          <PcInput v-model="plantilla.alto_mm" etiqueta="Alto (mm)" modo-entrada="decimal" :limpiable="false" />
          <PcInput v-model="plantilla.desfase_x" etiqueta="Ajuste X (mm)" modo-entrada="decimal" :limpiable="false" />
          <PcInput v-model="plantilla.desfase_y" etiqueta="Ajuste Y (mm)" modo-entrada="decimal" :limpiable="false" />
        </div>
        <p class="mt-2 text-xs text-suave">Si todo sale corrido al imprimir, use el ajuste: mueve todos los campos a la vez.</p>
        <label class="mt-3 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-borde bg-elevada px-3 text-sm font-semibold hover:bg-hover">
          <PcIcono nombre="upload" :tamano="18" />Subir foto o membrete
          <input type="file" accept="image/png,image/jpeg" class="hidden" @change="subir" />
        </label>
        <label v-if="plantilla.imagen && formato !== 'ARZOBISPADO'" class="mt-2 flex min-h-11 items-center gap-3 text-sm"><input v-model="plantilla.imprimir_imagen" type="checkbox" class="size-5 accent-acento" />Imprimir la imagen como fondo</label>
        <p v-if="plantilla.imagen && formato === 'ARZOBISPADO'" class="mt-2 text-xs text-suave">La foto sólo sirve de guía: en el formulario impreso se imprimen únicamente los datos.</p>
      </div>

      <div class="rounded-2xl border border-borde bg-superficie p-4">
        <h2 class="font-semibold">Campos</h2>
        <div class="mt-3"><PcSelect v-model="nuevo" etiqueta="Agregar campo" :opciones="opcionesCampo" ayuda="Elija un dato" @elegir="agregar" /></div>
        <PcBoton class="mt-2" bloque variante="secundario" icono="title" @click="agregarTexto">Agregar texto fijo</PcBoton>
        <PcBoton class="mt-2" bloque variante="secundario" icono="image" @click="agregarLogo">Agregar logotipo de la parroquia</PcBoton>
        <p class="mt-1 text-xs text-suave">El logotipo se sube en Configuración &gt; Parámetros.</p>
        <div v-if="campoElegido" class="mt-4 space-y-3 border-t border-borde pt-4">
          <p class="text-sm font-semibold">{{ textoCampo(campoElegido) }}</p>
          <PcInput v-if="campoElegido.campo === 'TEXTO'" v-model="campoElegido.texto" etiqueta="Texto" />
          <PcInput v-if="campoElegido.campo === 'LOGO'" v-model="campoElegido.ancho" etiqueta="Tamaño del recuadro (mm)" modo-entrada="numeric" :limpiable="false" />
          <template v-else>
            <div class="grid grid-cols-2 gap-3">
              <PcInput v-model="campoElegido.tam" etiqueta="Tamaño" modo-entrada="numeric" :limpiable="false" />
              <PcInput v-model="campoElegido.ancho" etiqueta="Ancho (mm)" modo-entrada="numeric" :limpiable="false" />
            </div>
            <PcSelect v-model="campoElegido.alinear" etiqueta="Alineación" :opciones="ALINEAR" :buscable="false" ayuda="Izquierda" />
            <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="campoElegido.negrita" type="checkbox" class="size-5 accent-acento" />Negrita</label>
          </template>
          <PcBoton bloque variante="peligro" icono="delete" @click="quitar">Quitar campo</PcBoton>
        </div>
      </div>

      <div class="flex flex-col gap-2">
        <PcBoton icono="save" :cargando="cargando" @click="guardar">Guardar plantilla</PcBoton>
        <PcBoton variante="secundario" icono="picture_as_pdf" @click="previa">Vista previa</PcBoton>
      </div>
    </aside>
  </div>
  <PcEmptyState v-else icono="design_services" titulo="Elija un sacramento y un formato" />
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { abrirArchivoPost, api, subirArchivo, urlArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const FORMATOS = [{ id: 'ARZOBISPADO', nombre: 'Formulario del Arzobispado' }, { id: 'PROPIO', nombre: 'Formato propio' }, { id: 'EMERGENCIA', nombre: 'Provisional de emergencia' }];
const ALINEAR = [{ id: 'izquierda', nombre: 'Izquierda' }, { id: 'centro', nombre: 'Centro' }, { id: 'derecha', nombre: 'Derecha' }];

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();

const tipos = ref([]);
const tipo = ref(null);
const formato = ref('ARZOBISPADO');
const plantilla = ref(null);
const campos = ref([]);
const hoja = ref(null);
const elegido = ref(null);
const nuevo = ref(null);
const fondo = ref('none');
let arrastre = null;

const campoElegido = computed(() => (elegido.value === null ? null : plantilla.value?.campos[elegido.value]));
const opcionesCampo = computed(() => campos.value.map((c) => ({ id: c.clave, nombre: c.etiqueta })));

const textoCampo = (c) => (c.campo === 'LOGO' ? 'Logotipo de la parroquia' : c.campo === 'TEXTO' ? c.texto : (campos.value.find((x) => x.clave === c.campo)?.etiqueta ?? c.campo));

// Todo está en milímetros: se expresa en porcentajes para escalar con la pantalla.
const estiloCampo = (c) => ({
  left: `${(c.x / plantilla.value.ancho_mm) * 100}%`,
  top: `${(c.y / plantilla.value.alto_mm) * 100}%`,
  width: `${(c.ancho / plantilla.value.ancho_mm) * 100}%`,
  fontSize: `${((c.tam * 0.3528) / plantilla.value.ancho_mm) * 100}cqw`,
  fontWeight: c.negrita ? 700 : 400,
  textAlign: { centro: 'center', derecha: 'right' }[c.alinear] ?? 'left',
});

const iniciar = (e, i) => {
  elegido.value = i;
  const c = plantilla.value.campos[i];
  arrastre = { c, x: e.clientX, y: e.clientY, cx: c.x, cy: c.y };
  window.addEventListener('pointermove', mover);
  window.addEventListener('pointerup', soltar);
};

const mover = (e) => {
  const r = hoja.value.getBoundingClientRect();
  const { c } = arrastre;
  c.x = Math.max(0, Math.round((arrastre.cx + ((e.clientX - arrastre.x) / r.width) * plantilla.value.ancho_mm) * 2) / 2);
  c.y = Math.max(0, Math.round((arrastre.cy + ((e.clientY - arrastre.y) / r.height) * plantilla.value.alto_mm) * 2) / 2);
};

const soltar = () => {
  window.removeEventListener('pointermove', mover);
  window.removeEventListener('pointerup', soltar);
};

const agregar = (o) => {
  plantilla.value.campos.push({ campo: o.id, x: 20, y: 20, ancho: 90, tam: 11, negrita: false });
  elegido.value = plantilla.value.campos.length - 1;
  nuevo.value = null;
};

const agregarTexto = () => {
  plantilla.value.campos.push({ campo: 'TEXTO', texto: 'Texto', x: 20, y: 20, ancho: 90, tam: 11, negrita: false });
  elegido.value = plantilla.value.campos.length - 1;
};

// Logotipo de la parroquia: un recuadro cuadrado de «ancho» milímetros.
const agregarLogo = () => {
  plantilla.value.campos.push({ campo: 'LOGO', x: 10, y: 10, ancho: 25, tam: 11, negrita: false });
  elegido.value = plantilla.value.campos.length - 1;
};

const quitar = () => {
  plantilla.value.campos.splice(elegido.value, 1);
  elegido.value = null;
};

const mostrarFondo = async () => {
  if (fondo.value !== 'none') URL.revokeObjectURL(fondo.value.slice(5, -2));
  const img = plantilla.value?.imagen;
  fondo.value = img ? `url("${await urlArchivo(`/certificados/imagen/${img}`)}")` : 'none';
};

const cargar = () => ejecutar(async () => {
  elegido.value = null;
  plantilla.value = null;
  if (!tipo.value || !formato.value) return;
  const d = await api.get(`/certificados/plantilla?tipo=${tipo.value}&formato=${formato.value}`);
  plantilla.value = d.plantilla;
  campos.value = d.campos;
  await mostrarFondo();
});

const subir = (e) => ejecutar(async () => {
  const archivo = e.target.files[0];
  if (!archivo) return;
  const { archivo: nombre } = await subirArchivo('/certificados/imagen', archivo);
  plantilla.value.imagen = nombre;
  await mostrarFondo();
});

const guardar = () => ejecutar(async () => {
  const { mensaje } = await api.post('/certificados/plantilla', { ...plantilla.value, tipo: tipo.value, formato: formato.value, transaccion: 'EDITAR_PLANTILLA' });
  toasts.exito(mensaje);
  plantilla.value.propia = true;
});

const previa = () => ejecutar(() => abrirArchivoPost('/certificados/plantilla/previa', { plantilla: plantilla.value, campos: campos.value }));

watch([tipo, formato], cargar);

onMounted(() => ejecutar(async () => {
  tipos.value = (await api.get('/certificados/tipos')).datos.map((t) => ({ id: t.id, nombre: t.nombre }));
}));

onBeforeUnmount(soltar);
</script>

<style scoped>
.touch-none {
  container-type: inline-size;
}
</style>
