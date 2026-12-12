<template>
  <PcPageHeader titulo="Requisitos y preparación" descripcion="Qué pide cada sacramento para solicitarlo, si pide curso o catequesis y qué se muestra en la página de la parroquia" />

  <p v-if="datos && !datos.web" class="mb-4 rounded-xl bg-hover/60 p-3 text-sm text-suave">
    Para mostrar los requisitos y los cursos en la página de la parroquia hace falta el módulo Página web parroquial. Mientras tanto, la configuración sirve para la oficina.
  </p>

  <div v-if="cargando && !datos" class="grid gap-4 md:grid-cols-2"><PcSkeleton v-for="i in 4" :key="i" class="h-44" /></div>
  <div v-else-if="datos" class="grid gap-4 md:grid-cols-2">
    <article v-for="s in datos.sacramentos" :key="s.id" class="flex flex-col gap-3 rounded-2xl border border-borde bg-superficie p-5">
      <div class="flex items-start justify-between gap-3">
        <h2 class="font-titulo text-xl font-semibold">{{ s.nombre }}</h2>
        <PcBoton v-if="datos.puede_editar" variante="secundario" icono="edit" @click="abrir(s)">Configurar</PcBoton>
      </div>
      <ul class="space-y-2 text-sm">
        <li class="flex items-start gap-2">
          <PcIcono :nombre="s.pide_requisitos ? 'checklist' : 'remove'" :tamano="20" :class="s.pide_requisitos ? 'text-acento' : 'text-suave'" class="shrink-0" />
          <span v-if="s.pide_requisitos">Pide {{ s.requisitos.length }} {{ s.requisitos.length === 1 ? 'requisito' : 'requisitos' }}<span class="text-suave">{{ secciones(s) }}</span></span>
          <span v-else class="text-suave">No pide requisitos</span>
          <span v-if="s.publicar_requisitos" class="ml-auto inline-flex shrink-0 items-center gap-1 text-xs text-exito"><PcIcono nombre="public" :tamano="16" />En la página</span>
        </li>
        <li class="flex items-start gap-2">
          <PcIcono :nombre="s.pide_curso ? 'school' : 'remove'" :tamano="20" :class="s.pide_curso ? 'text-acento' : 'text-suave'" class="shrink-0" />
          <span v-if="s.pide_curso">Pide curso o catequesis<span v-if="datos.catequesis && s.con_catequesis" class="text-suave"> · {{ s.cursos_abiertos === 1 ? '1 curso abierto' : `${s.cursos_abiertos} cursos abiertos` }}</span></span>
          <span v-else class="text-suave">No pide curso</span>
          <span v-if="s.publicar_curso" class="ml-auto inline-flex shrink-0 items-center gap-1 text-xs text-exito"><PcIcono nombre="public" :tamano="16" />En la página</span>
        </li>
        <li v-if="s.pedido_web" class="flex items-start gap-2 text-suave">
          <PcIcono nombre="edit_calendar" :tamano="20" class="shrink-0" />Se pide por la página: el pedido muestra lo que debe llevar
        </li>
      </ul>
    </article>
  </div>

  <PcDialog v-model="dialogo" :titulo="actual ? `${actual.nombre}: requisitos y preparación` : ''" descripcion="Lo que la parroquia pide para solicitar el sacramento" ancho="amplio" formulario>
    <form v-if="actual" id="form-preparacion" class="space-y-6" @submit.prevent="guardar">
      <!-- ---------------------------------------------------------------- requisitos -->
      <fieldset class="space-y-3">
        <legend class="text-sm font-semibold">Requisitos</legend>
        <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="form.pide_requisitos" type="checkbox" class="size-5 accent-acento" @change="alMarcarRequisitos" />Pide presentar requisitos para solicitarlo</label>
        <template v-if="form.pide_requisitos">
          <p class="text-xs text-suave">La sección agrupa los requisitos (por ejemplo «Padrinos casados»). El detalle es opcional: una aclaración o cuándo se pide.</p>
          <ol class="space-y-3">
            <li v-for="(r, i) in form.requisitos" :key="r.clave" class="rounded-xl border border-borde p-3">
              <div class="grid gap-3 sm:grid-cols-[12rem_1fr]">
                <PcInput v-model="r.seccion" :etiqueta="`Sección ${i + 1}`" ayuda="Opcional" />
                <PcInput v-model="r.nombre" :etiqueta="`Requisito ${i + 1}`" requerido />
              </div>
              <div class="mt-3 flex items-end gap-2">
                <PcInput v-model="r.detalle" class="flex-1" etiqueta="Detalle" ayuda="Opcional, por ejemplo «Anotar el número de celular»" />
                <div class="mb-6 flex shrink-0">
                  <button type="button" class="grid size-11 place-items-center rounded-lg text-suave hover:bg-hover disabled:opacity-30" :disabled="i === 0" :aria-label="`Subir el requisito ${i + 1}`" @click="mover(i, -1)"><PcIcono nombre="arrow_upward" :tamano="20" /></button>
                  <button type="button" class="grid size-11 place-items-center rounded-lg text-suave hover:bg-hover disabled:opacity-30" :disabled="i === form.requisitos.length - 1" :aria-label="`Bajar el requisito ${i + 1}`" @click="mover(i, 1)"><PcIcono nombre="arrow_downward" :tamano="20" /></button>
                  <button type="button" class="grid size-11 place-items-center rounded-lg text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar el requisito ${i + 1}`" @click="form.requisitos.splice(i, 1)"><PcIcono nombre="delete" :tamano="20" /></button>
                </div>
              </div>
            </li>
          </ol>
          <div class="flex flex-wrap gap-2">
            <PcBoton v-if="form.requisitos.length < 60" variante="secundario" icono="add" @click="agregar">Agregar requisito</PcBoton>
            <PcBoton v-if="actual.sugerido?.requisitos?.length" variante="secundario" icono="auto_awesome" @click="cargarSugeridos">Cargar los sugeridos</PcBoton>
          </div>
          <label class="flex min-h-11 items-start gap-3 text-sm"><input v-model="form.publicar_requisitos" type="checkbox" class="mt-0.5 size-5 shrink-0 accent-acento" :disabled="!datos.web" />
            <span>Mostrar los requisitos en la página web<span class="block text-suave">Aparecen en «Requisitos para los sacramentos». Si el sacramento se pide por la página, el pedido muestra estos requisitos aunque no estén publicados.</span></span></label>
        </template>
      </fieldset>

      <!-- ---------------------------------------------------------------- curso o catequesis -->
      <fieldset class="space-y-3">
        <legend class="text-sm font-semibold">Curso o catequesis</legend>
        <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="form.pide_curso" type="checkbox" class="size-5 accent-acento" @change="alMarcarCurso" />Pide pasar un curso o catequesis antes del sacramento</label>
        <template v-if="form.pide_curso">
          <PcTextarea v-model="form.curso_texto" etiqueta="Descripción del curso" :largo="500" :filas="2" requerido />
          <p class="-mt-2 text-xs text-suave">Por ejemplo: «Cursillos presenciales para padres y padrinos, según las fechas programadas».</p>
          <div v-if="datos.catequesis && actual.con_catequesis" class="space-y-1 rounded-xl bg-hover/60 p-3 text-sm">
            <p>Se liga con los cursos de Catequesis de {{ actual.nombre }}: al programar el sacramento, el sistema avisa si la persona no aprobó la catequesis.</p>
            <p class="text-suave">Con un curso abierto y el curso publicado, el fiel reserva su cupo en un grupo desde la página hasta el día en que empieza el curso.</p>
            <PcIrModulo ruta="/catequesis" texto="Crear o ver los cursos" modulo="Catequesis" />
          </div>
          <p v-else-if="actual.con_catequesis" class="rounded-xl bg-hover/60 p-3 text-sm text-suave">Sin el módulo Catequesis, el sistema recuerda al programar que el sacramento pide curso, pero no lleva los cursos ni la asistencia.</p>
          <label class="flex min-h-11 items-start gap-3 text-sm"><input v-model="form.publicar_curso" type="checkbox" class="mt-0.5 size-5 shrink-0 accent-acento" :disabled="!datos.web" />
            <span>Mostrar el curso en la página web<span v-if="datos.catequesis && actual.con_catequesis" class="block text-suave">Con los grupos de los cursos abiertos, sus días, horas y lugares libres.</span></span></label>
        </template>
      </fieldset>

      <!-- ---------------------------------------------------------------- indicaciones -->
      <fieldset class="space-y-2">
        <legend class="text-sm font-semibold">Indicaciones (opcional)</legend>
        <PcTextarea v-model="form.indicaciones" etiqueta="Otras indicaciones" :largo="1500" :filas="3" />
        <p class="text-xs text-suave">Por ejemplo, cuándo inscribirse, cuándo se celebra o «Presente todo en un folder». Se muestran junto a los requisitos o el curso.</p>
      </fieldset>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-preparacion" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Requisitos y preparación de cada sacramento en la parroquia: lo que se pide, si pide curso o catequesis (ligado al
// módulo Catequesis si la parroquia lo tiene) y qué se muestra en la página web.
import { onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const datos = ref(null);
const dialogo = ref(false);
const actual = ref(null);
let claves = 0;
const fila = (r = {}) => ({ clave: ++claves, seccion: r.seccion ?? '', nombre: r.nombre ?? '', detalle: r.detalle ?? '' });
const VACIO = { pide_requisitos: false, publicar_requisitos: false, requisitos: [], pide_curso: false, curso_texto: '', publicar_curso: false, indicaciones: '' };
const form = reactive({ ...VACIO });

const secciones = (s) => {
  const l = [...new Set(s.requisitos.map((r) => r.seccion).filter(Boolean))];
  return l.length ? `: ${l.join(', ')}` : '';
};

const cargar = () => ejecutar(async () => { datos.value = await api.get('/sacramentos/preparacion'); });

const abrir = (s) => {
  actual.value = s;
  Object.assign(form, {
    pide_requisitos: s.pide_requisitos, publicar_requisitos: s.publicar_requisitos, requisitos: s.requisitos.map(fila),
    pide_curso: s.pide_curso, curso_texto: s.curso_texto ?? '', publicar_curso: s.publicar_curso, indicaciones: s.indicaciones ?? '',
  });
  // Lo que la parroquia aún no configuró parte de lo sugerido, para editarlo.
  if (!s.indicaciones && !s.pide_requisitos && !s.pide_curso) form.indicaciones = s.sugerido?.indicaciones ?? '';
  dialogo.value = true;
};

const cargarSugeridos = () => {
  form.requisitos = (actual.value.sugerido?.requisitos ?? []).map(fila);
  toasts.exito('Se cargaron los requisitos sugeridos: revíselos y ajústelos a su parroquia');
};
const alMarcarRequisitos = () => { if (form.pide_requisitos && !form.requisitos.length) form.requisitos = (actual.value.sugerido?.requisitos ?? []).map(fila); };
const alMarcarCurso = () => { if (form.pide_curso && !form.curso_texto) form.curso_texto = actual.value.sugerido?.curso_texto ?? ''; };
const agregar = () => { form.requisitos.push(fila({ seccion: form.requisitos.at(-1)?.seccion ?? '' })); };
const mover = (i, d) => { const [x] = form.requisitos.splice(i, 1); form.requisitos.splice(i + d, 0, x); };
const limpiar = () => Object.assign(form, { ...VACIO, requisitos: [] });

const guardar = () => ejecutarGuardado(async () => {
  const requisitos = form.requisitos.filter((r) => r.nombre.trim() || r.seccion.trim() || r.detalle.trim())
    .map((r) => ({ seccion: r.seccion, nombre: r.nombre, detalle: r.detalle }));
  const { mensaje } = await api.post('/sacramentos/preparacion', { transaccion: 'EDITAR_PREPARACION', tipo: actual.value.id, ...form, requisitos });
  toasts.exito(mensaje);
  dialogo.value = false;
  await cargar();
});

onMounted(cargar);
</script>
