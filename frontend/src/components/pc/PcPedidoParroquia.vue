<template>
  <PcDialog :model-value="modelValue" :titulo="clase === 'INTENCION' ? 'Anotar una intención de misa' : 'Pedir un sacramento'" :descripcion="parroquia" ancho="amplio" formulario
            @update:model-value="$emit('update:modelValue', $event)">
    <form id="form-pedido" class="space-y-5" @submit.prevent="enviar">
      <div v-if="hayAmbos" class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Qué desea pedir">
        <button v-for="t in [{ id: 'SACRAMENTO', n: 'Un sacramento' }, { id: 'INTENCION', n: 'Una intención de misa' }]" :key="t.id" type="button" role="radio" :aria-checked="clase === t.id"
                class="min-h-11 flex-1 rounded-lg px-3 text-sm font-medium" :class="clase === t.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="cambiarClase(t.id)">{{ t.n }}</button>
      </div>

      <!-- ---------------------------------------------------------------- qué, dónde y cuándo -->
      <fieldset class="space-y-4">
        <legend class="mb-1 text-sm font-semibold">{{ clase === 'INTENCION' ? 'Misa' : 'Sacramento' }}</legend>
        <template v-if="clase === 'SACRAMENTO'">
          <PcSelect v-model="form.sacramento" etiqueta="Sacramento" :opciones="pedidos.sacramentos" :buscable="false" :mostrar-descripcion="false" requerido />
          <label v-if="sacramento?.a_domicilio" class="flex min-h-11 items-center gap-3 text-sm"><input v-model="form.a_domicilio" type="checkbox" class="size-5 accent-acento" />Es a domicilio</label>
        </template>
        <PcInput v-if="form.a_domicilio && clase === 'SACRAMENTO'" v-model="form.direccion" etiqueta="Dirección del domicilio" autocompletar="street-address" requerido />
        <div class="grid gap-4 sm:grid-cols-2">
          <PcSelect v-if="!(form.a_domicilio && clase === 'SACRAMENTO')" v-model="form.id_templo" etiqueta="Templo o capilla" :opciones="pedidos.templos" :buscable="pedidos.templos.length > 6" requerido />
          <PcFecha v-model="form.fecha_deseada" :etiqueta="clase === 'INTENCION' ? 'Fecha de la misa' : 'Fecha que desea'" :minimo="rango?.desde" :maximo="rango?.hasta" requerido
                   :ayuda="rango ? `Del ${dmy(rango.desde)} al ${dmy(rango.hasta)}` : 'Elija primero el sacramento'" />
        </div>

        <!-- Misas de ese día (intención) -->
        <div v-if="clase === 'INTENCION' && dia" class="space-y-2">
          <p class="text-sm font-medium text-suave">Elija la misa</p>
          <p v-if="!dia.misas.length && !pedidos.intenciones.no_programadas" class="text-sm text-suave">Ese día no hay misas programadas en este templo. Elija otra fecha.</p>
          <div class="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Misa">
            <button v-for="m in dia.misas" :key="m.id" type="button" role="radio" :aria-checked="form.id_misa === m.id" :disabled="Boolean(m.motivo)"
                    class="flex min-h-14 items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-50"
                    :class="form.id_misa === m.id ? 'border-acento bg-acento/10' : 'border-borde hover:bg-hover'" @click="elegirMisa(m)">
              <span class="text-base font-semibold tabular-nums">{{ m.hora }}</span>
              <span class="min-w-0"><span class="block">{{ m.tipo }}{{ m.descripcion ? ` · ${m.descripcion}` : '' }}</span>
                <span class="block text-xs" :class="m.motivo ? 'text-peligro' : 'text-exito'">{{ m.motivo ?? (m.comunitaria ? 'Recibe varias intenciones' : 'Libre') }}</span></span>
            </button>
            <button v-if="pedidos.intenciones.no_programadas" type="button" role="radio" :aria-checked="form.id_misa === 0"
                    class="flex min-h-14 items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm transition"
                    :class="form.id_misa === 0 ? 'border-acento bg-acento/10' : 'border-borde hover:bg-hover'" @click="elegirMisa(null)">
              <PcIcono nombre="more_time" :tamano="22" class="text-acento" />
              <span><span class="block">Otra hora</span><span class="block text-xs text-suave">Pedir una misa particular</span></span>
            </button>
          </div>
        </div>

        <!-- Hora (sacramento o misa particular) -->
        <div v-if="pideHora" class="grid items-start gap-4 sm:grid-cols-2">
          <PcInput v-model="form.hora" etiqueta="Hora que desea" tipo="time" requerido />
          <p v-if="verificando" class="mt-8 text-sm text-suave">Revisando si está libre…</p>
          <p v-else-if="verificacion" class="mt-7 flex items-start gap-2 rounded-xl p-2 text-sm" :class="verificacion.libre ? 'bg-exito/10 text-exito' : 'bg-peligro/10 text-peligro'" role="status">
            <PcIcono :nombre="verificacion.libre ? 'check_circle' : 'event_busy'" :tamano="20" class="shrink-0" />{{ verificacion.libre ? 'Libre: puede pedir esta hora' : verificacion.motivo }}</p>
        </div>
        <div v-if="dia?.ocupado.length && !(form.a_domicilio && clase === 'SACRAMENTO')" class="rounded-xl bg-hover/60 p-3 text-sm">
          <p class="mb-1 font-medium">Horas ocupadas ese día en este templo</p>
          <ul class="flex flex-wrap gap-2">
            <li v-for="(o, i) in dia.ocupado" :key="i" class="rounded-lg border border-borde bg-superficie px-2 py-1 text-xs"><span class="tabular-nums">{{ o.desde }}–{{ o.hasta }}</span> · {{ o.que }}</li>
          </ul>
        </div>
      </fieldset>

      <!-- ---------------------------------------------------------------- lo que debe llevar -->
      <section v-if="clase === 'SACRAMENTO' && preparado" class="space-y-3 rounded-2xl border border-acento/40 bg-acento/5 p-4" aria-label="Qué debe llevar">
        <h3 class="flex items-center gap-2 font-semibold"><PcIcono nombre="checklist" :tamano="20" class="text-acento" />Para confirmar el pedido</h3>
        <template v-if="preparado.requisitos.length">
          <p class="text-sm text-suave">La parroquia confirma y anota el sacramento cuando presente estos requisitos en la oficina:</p>
          <PcRequisitosLista :requisitos="preparado.requisitos" />
        </template>
        <p v-if="preparado.curso" class="flex gap-2 text-sm"><PcIcono nombre="school" :tamano="18" class="mt-0.5 shrink-0 text-acento" />
          <span>Pide pasar un curso o catequesis: {{ preparado.curso.texto }}<template v-if="preparado.curso.cursos?.length"> Puede reservar su cupo en «Requisitos para los sacramentos».</template></span></p>
        <p v-if="preparado.indicaciones" class="text-sm whitespace-pre-line text-suave">{{ preparado.indicaciones }}</p>
      </section>

      <!-- ---------------------------------------------------------------- detalles de la intención -->
      <fieldset v-if="clase === 'INTENCION'" class="space-y-4">
        <legend class="mb-1 text-sm font-semibold">{{ grupos.length > 1 ? 'Intenciones' : 'Intención' }}</legend>
        <div v-for="(g, k) in grupos" :key="g.clave" class="space-y-4 rounded-2xl border border-borde p-4">
          <div v-if="grupos.length > 1" class="flex items-center justify-between gap-2">
            <span class="text-sm font-semibold">Intención {{ k + 1 }}</span>
            <button type="button" class="grid size-11 place-items-center rounded-lg text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar la intención ${k + 1}`"
                    @click="grupos.splice(k, 1)"><PcIcono nombre="delete" :tamano="20" /></button>
          </div>
          <PcSelect v-model="g.tipo" etiqueta="Tipo de intención" :opciones="tiposIntencion" :buscable="false" :mostrar-descripcion="false" requerido
                    ayuda="Por ejemplo, misa de difuntos (de alma)" />
          <PcTextarea v-model="g.nombres" etiqueta="Por quién se ofrece (nombre completo)" :largo="2000" :filas="Math.max(2, Math.min(6, lineasDe(g.nombres).length + 1))" requerido
                      :ayuda="comunitaria ? 'Un nombre por renglón: la ofrenda es por cada nombre' : 'Un nombre por renglón'" />
          <PcInput v-model="g.detalle" etiqueta="Tiempo u ocasión que se menciona (opcional)" ayuda="Por ejemplo: 1 año de su fallecimiento, 50 años de matrimonio" />
          <p v-if="g.tipo" class="text-sm text-suave">
            <template v-if="comunitaria">{{ cantidadDe(g) }} {{ cantidadDe(g) === 1 ? 'nombre' : 'nombres' }} · </template>Ofrenda: {{ ofrendaDe(g) != null ? bs(ofrendaDe(g)) : 'la que indique la parroquia' }}</p>
        </div>
        <PcBoton v-if="comunitaria && grupos.length < 30" variante="secundario" icono="add" bloque @click="agregarGrupo">Agregar otro tipo de intención</PcBoton>
        <p v-if="grupos.some((g) => g.tipo)" class="text-sm">{{ grupos.length > 1 ? 'Ofrenda total' : 'Ofrenda' }}: <b>{{ ofrenda != null ? bs(ofrenda) : 'la que indique la parroquia' }}</b></p>
        <div class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Cómo pagará la ofrenda">
          <button v-for="t in formasPago" :key="t.id" type="button" role="radio" :aria-checked="form.pago === t.id"
                  class="min-h-11 flex-1 rounded-lg px-3 text-sm font-medium" :class="form.pago === t.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="form.pago = t.id">{{ t.n }}</button>
        </div>
        <div v-if="form.pago === 'QR'" class="grid gap-4 rounded-xl border border-borde p-3 sm:grid-cols-[12rem_1fr]">
          <img :src="urlApi(`/publico/p/${encodeURIComponent(slug)}/qr-ofrenda`)" alt="QR para pagar la ofrenda" class="mx-auto aspect-square w-full max-w-48 rounded-xl bg-white object-contain p-2" />
          <div class="space-y-3 text-sm">
            <p>Escanee el QR desde la aplicación de su banco{{ ofrenda != null ? ` y pague ${bs(ofrenda)}` : '' }}.</p>
            <p v-if="pedidos.intenciones.cuenta" class="text-suave">{{ pedidos.intenciones.cuenta.nombre }} · {{ pedidos.intenciones.cuenta.banco }}<template v-if="pedidos.intenciones.cuenta.numero"> · {{ pedidos.intenciones.cuenta.numero }}</template></p>
            <PcInput v-model="form.referencia" etiqueta="Número de operación" ayuda="Aparece en el comprobante del banco" requerido />
            <label class="block">
              <span class="mb-1.5 block text-sm font-medium text-suave">Foto del comprobante (opcional)</span>
              <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" class="block w-full text-sm file:mr-3 file:min-h-11 file:rounded-xl file:border-0 file:bg-acento/15 file:px-4 file:font-semibold file:text-acento"
                     @change="elegirComprobante" />
            </label>
          </div>
        </div>
        <p v-else-if="form.pago === 'OFICINA'" class="text-sm text-suave">La hora queda reservada y la intención se anota cuando pague la ofrenda en la oficina parroquial.</p>
      </fieldset>

      <!-- ---------------------------------------------------------------- contacto -->
      <fieldset class="space-y-4">
        <legend class="mb-1 text-sm font-semibold">Sus datos</legend>
        <PcInput v-model="form.nombre" etiqueta="Nombre completo" autocompletar="name" requerido />
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="form.telefono" etiqueta="Celular" tipo="tel" autocompletar="tel-national" requerido />
          <PcInput v-model="form.correo" etiqueta="Correo (opcional)" tipo="email" autocompletar="email" />
        </div>
        <PcTextarea v-model="form.mensaje" etiqueta="Mensaje (opcional)" :largo="1000" />
      </fieldset>
      <div class="hidden" aria-hidden="true"><input v-model="form.sitio_web" type="text" tabindex="-1" autocomplete="off" /></div>
      <p class="text-xs text-suave">La parroquia usará estos datos sólo para responder su pedido. <RouterLink to="/privacidad" class="text-acento">Política de privacidad</RouterLink></p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="$emit('update:modelValue', false)">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-pedido" :cargando="enviando">Enviar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Pedido de sacramento o de intención desde la página de la parroquia. Al elegir templo y fecha se consultan las misas y
// las horas ocupadas; la página no deja enviar una hora ocupada (la base lo vuelve a revisar al recibir el pedido).
import { computed, reactive, ref, watch } from 'vue';
import { api, subirArchivo } from '@/services/api';
import { urlApi } from '@/services/base';
import { achicarImagen } from '@/utils/imagen';
import { useToasts } from '@/stores/toasts';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  slug: { type: String, required: true },
  parroquia: { type: String, default: null },
  pedidos: { type: Object, required: true },
  inicial: { type: String, default: 'SACRAMENTO' },
  preparacion: { type: Array, default: () => [] }, // requisitos y curso de cada sacramento (web.f_preparacion_publica)
});
const emit = defineEmits(['update:modelValue']);

const toasts = useToasts();
const VACIO = {
  sacramento: null, a_domicilio: false, direccion: '', id_templo: null, fecha_deseada: '', hora: '', id_misa: null,
  pago: null, referencia: '', nombre: '', telefono: '', correo: '', mensaje: '', sitio_web: '',
};
const form = reactive({ ...VACIO });
const clase = ref(props.inicial);
const dia = ref(null);
const verificacion = ref(null);
const verificando = ref(false);
const enviando = ref(false);
const comprobante = ref(null);

const dmy = (v) => String(v ?? '').slice(0, 10).split('-').reverse().join('/');
const bs = (v) => `Bs ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const hayAmbos = computed(() => props.pedidos.sacramentos?.length && props.pedidos.intenciones);
const sacramento = computed(() => props.pedidos.sacramentos?.find((s) => s.id === form.sacramento) ?? null);
// Requisitos y curso del sacramento elegido, para que el fiel sepa qué llevar.
const preparado = computed(() => props.preparacion.find((x) => x.id === form.sacramento) ?? null);
const rango = computed(() => (clase.value === 'INTENCION' ? props.pedidos.intenciones : sacramento.value));
const domicilio = computed(() => clase.value === 'SACRAMENTO' && form.a_domicilio);
const misa = computed(() => dia.value?.misas.find((m) => m.id === form.id_misa) ?? null);
// Hora escrita: el sacramento y la misa particular la piden; la intención en una misa usa la de la misa.
const pideHora = computed(() => (clase.value === 'SACRAMENTO' ? Boolean(form.sacramento) : form.id_misa === 0));
const comunitaria = computed(() => Boolean(misa.value?.comunitaria));
const tiposIntencion = computed(() => (props.pedidos.intenciones?.tipos ?? []).filter((t) => (comunitaria.value ? t.comunitaria : t.particular)));
// Grupos de la intención: en una misa que recibe varias, uno por tipo; en una particular, uno solo. Cada renglón es un
// nombre y, en la misa comunitaria, una ofrenda; la cantidad no se escribe.
let claves = 0;
const grupoVacio = () => ({ clave: ++claves, tipo: null, nombres: '', detalle: '' });
const grupos = ref([grupoVacio()]);
const agregarGrupo = () => grupos.value.push(grupoVacio());
const lineasDe = (t) => String(t ?? '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
const cantidadDe = (g) => (comunitaria.value ? Math.max(1, lineasDe(g.nombres).length) : 1);
const ofrendaDe = (g) => {
  const monto = tiposIntencion.value.find((t) => t.id === g.tipo)?.[comunitaria.value ? 'monto_comunitaria' : 'monto_particular'];
  return monto != null ? Number(monto) * cantidadDe(g) : null;
};
const ofrenda = computed(() => {
  const montos = grupos.value.filter((g) => g.tipo).map(ofrendaDe);
  return montos.length && montos.every((x) => x != null) ? montos.reduce((s, x) => s + x, 0) : null;
});
const formasPago = computed(() => [...(props.pedidos.intenciones?.qr ? [{ id: 'QR', n: 'Pagar ahora por QR' }] : []), { id: 'OFICINA', n: 'Pagar en la oficina' }]);
const bloqueado = computed(() => {
  if (clase.value === 'INTENCION' && form.id_misa === null) return true;
  if (pideHora.value && !domicilio.value) return !verificacion.value?.libre;
  return false;
});

const cambiarClase = (c) => { clase.value = c; form.id_misa = null; form.hora = ''; verificacion.value = null; };
const elegirMisa = (m) => {
  form.id_misa = m ? m.id : 0; form.hora = m ? m.hora : ''; verificacion.value = null;
  // Una misa particular lleva una sola intención; los tipos que no corresponden a la misa se vacían.
  if (!comunitaria.value && grupos.value.length > 1) grupos.value.splice(1);
  grupos.value.forEach((g) => { if (!tiposIntencion.value.some((t) => t.id === g.tipo)) g.tipo = null; });
};

// Misas y horas ocupadas del día elegido.
const consultar = async (extra = {}) => {
  const q = new URLSearchParams({ templo: String(form.id_templo), fecha: form.fecha_deseada, ...(clase.value === 'SACRAMENTO' && form.sacramento ? { sacramento: String(form.sacramento) } : {}), ...extra });
  return api.get(`/publico/p/${encodeURIComponent(props.slug)}/disponibilidad?${q}`);
};
watch(() => [form.id_templo, form.fecha_deseada, clase.value, form.a_domicilio], async () => {
  dia.value = null; verificacion.value = null;
  if (form.id_misa !== null) form.id_misa = null;
  if (domicilio.value || !form.id_templo || !form.fecha_deseada) return;
  try { dia.value = await consultar(); } catch (e) { toasts.error(e.message); }
});

// La hora se revisa medio segundo después de dejar de escribir.
let espera = null;
watch(() => [form.hora, form.sacramento, form.id_misa, dia.value], () => {
  clearTimeout(espera);
  verificacion.value = null;
  if (!pideHora.value || domicilio.value || !form.hora || !dia.value) return;
  verificando.value = true;
  espera = setTimeout(async () => {
    try { verificacion.value = (await consultar({ hora: form.hora })).verificacion; } catch (e) { toasts.error(e.message); } finally { verificando.value = false; }
  }, 500);
});
watch(formasPago, (f) => { if (f.length === 1) form.pago = f[0].id; }, { immediate: true });
watch(() => props.inicial, (c) => { clase.value = c; });

const elegirComprobante = async (e) => {
  const archivo = e.target.files?.[0];
  comprobante.value = null;
  if (!archivo) return;
  try {
    comprobante.value = archivo.type === 'application/pdf' ? archivo : (await achicarImagen(archivo, { lado: 1600 })).blob;
    if (comprobante.value.size > 2 * 1048576) { comprobante.value = null; toasts.error('El comprobante pesa más de 2 MB'); }
  } catch {
    toasts.error('No se pudo leer el comprobante. Pruebe con otra foto');
  }
};

const limpiar = () => { Object.assign(form, VACIO); comprobante.value = null; dia.value = null; verificacion.value = null; grupos.value = [grupoVacio()]; };

const enviar = async () => {
  if (bloqueado.value) { toasts.error(clase.value === 'INTENCION' && form.id_misa === null ? 'Elija la misa' : 'Elija una hora libre'); return; }
  enviando.value = true;
  try {
    const datos = { ...form, clase: clase.value, id_misa: form.id_misa || null, hora: pideHora.value ? form.hora : null,
      ...(clase.value === 'INTENCION' ? { intenciones: grupos.value.map((g) => ({ tipo: g.tipo, nombres: lineasDe(g.nombres).join('\n'), detalle: g.detalle })) } : {}) };
    const r = await api.post(`/publico/p/${encodeURIComponent(props.slug)}/pedido`, datos);
    if (comprobante.value && r.codigo && form.pago === 'QR') {
      await subirArchivo(`/publico/p/${encodeURIComponent(props.slug)}/pedido/${r.codigo}/comprobante`, comprobante.value)
        .catch(() => toasts.error('El pedido llegó, pero no se pudo subir el comprobante. Guárdelo por si la parroquia se lo pide'));
    }
    toasts.exito(r.mensaje);
    limpiar();
    emit('update:modelValue', false);
  } catch (e) {
    toasts.error(e.message);
    // Si alguien ganó la hora mientras se llenaba el formulario, se actualiza lo ocupado.
    if (e.estado === 409 && form.id_templo && form.fecha_deseada) dia.value = await consultar().catch(() => dia.value);
  } finally {
    enviando.value = false;
  }
};
</script>
