<template>
  <section v-if="c.ayuda || c.actividades.length" class="space-y-3 rounded-2xl border border-borde bg-superficie p-4 text-sm">
    <h3 class="font-titulo text-lg font-semibold">Apoyos para tu viaje</h3>
    <div v-if="c.ayuda && Number(c.cupo_ayuda) > 0" class="rounded-xl bg-hover p-3">
      <p>Quien quiera ayudarte entra a la página del viaje y escribe tu código: <b class="tracking-wider">{{ c.codigo }}</b>.</p>
      <p class="mt-1 break-all text-acento">{{ enlace }}</p>
      <div class="mt-2 flex flex-wrap gap-2"><PcBoton variante="secundario" icono="share" @click="compartir">Compartir</PcBoton></div>
    </div>
    <div v-for="x in c.actividades" :key="x.id" class="rounded-xl border border-borde p-3">
      <div class="flex flex-wrap items-start gap-2">
        <div class="min-w-0 flex-1"><p class="font-semibold">{{ x.titulo }}</p><p class="text-suave">{{ dmy(x.fecha) }}{{ x.responsable ? ' · eres responsable' : '' }}</p></div>
        <PcEstadoBadge :texto="x.estado_descripcion" :tono="x.estado_tono" />
      </div>
      <p class="mt-1">Ingresos {{ dinero(x.ingresos) }} · gastos {{ dinero(x.gastos) }}</p>
      <ul v-if="x.mis_registros.length" class="mt-2 divide-y divide-borde">
        <li v-for="(r, k) in x.mis_registros" :key="k" class="flex flex-wrap gap-2 py-1.5 text-xs"><span class="flex-1">{{ r.tipo === 'INGRESO' ? 'Ingreso' : 'Gasto' }}: {{ r.descripcion }}{{ r.motivo ? ` · ${r.motivo}` : '' }}</span>
          <span class="tabular-nums">{{ dinero(r.monto) }}</span><PcEstadoBadge :texto="r.estado_descripcion" :tono="r.estado_tono" /></li>
      </ul>
      <div v-if="x.puede_declarar" class="mt-2 flex justify-end"><PcBoton variante="secundario" icono="edit_note" @click="abrir(x)">Declarar ingreso o gasto</PcBoton></div>
    </div>
  </section>

  <PcDialog v-model="dialogo" titulo="Declarar" :descripcion="actividad?.titulo" formulario>
    <form :id="`form-declarar-${c.id_inscripcion}`" class="space-y-4" @submit.prevent="enviar">
      <div class="flex rounded-xl border border-borde p-1" role="radiogroup" aria-label="Tipo">
        <button v-for="t in [{ id: 'INGRESO', n: 'Ingreso' }, { id: 'GASTO', n: 'Gasto' }]" :key="t.id" type="button" role="radio" :aria-checked="form.tipo === t.id"
                class="min-h-9 flex-1 rounded-lg px-3 text-sm font-medium" :class="form.tipo === t.id ? 'bg-acento/15 text-acento' : 'text-suave'" @click="form.tipo = t.id">{{ t.n }}</button>
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="form.fecha" etiqueta="Fecha" :maximo="hoy" requerido />
        <PcInput v-model="form.monto" :etiqueta="`Monto (${c.moneda})`" modo-entrada="decimal" patron="^[0-9]{1,9}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
      </div>
      <PcInput v-model="form.descripcion" etiqueta="Detalle" :ayuda="form.tipo === 'INGRESO' ? 'Por ejemplo, Venta del sábado' : 'Por ejemplo, Compra de insumos'" requerido />
      <PcArchivo v-model="archivo" etiqueta="Comprobante (opcional): foto o PDF de hasta 5 MB" />
      <p class="text-xs text-suave">Entrega el dinero al organizador; lo confirmará en una cuenta del viaje.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" :form="`form-declarar-${c.id_inscripcion}`" :cargando="cargando">Declarar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
// Lo que el participante hace para costear su viaje: compartir su código de ayuda y declarar lo de sus actividades.
import { computed, reactive, ref } from 'vue';
import { api, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const props = defineProps({ c: { type: Object, required: true } });
const emit = defineEmits(['cambio']);
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const dialogo = ref(false);
const actividad = ref(null);
const form = reactive({});
const archivo = ref(null);
const hoy = new Date().toLocaleDateString('en-CA');
const dmy = (x) => String(x ?? '').slice(0, 10).split('-').reverse().join('/');
const dinero = (x) => `${props.c.moneda} ${Number(x ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const enlace = computed(() => `${window.location.origin}/peregrinacion/${props.c.codigo_viaje}`);

const compartir = async () => {
  const texto = `Estoy juntando para mi peregrinación. Si quieres ayudarme, entra a ${enlace.value} y usa mi código ${props.c.codigo}.`;
  try {
    if (navigator.share) await navigator.share({ text: texto });
    else { await navigator.clipboard.writeText(texto); toasts.exito('Mensaje copiado para compartir'); }
  } catch { /* el usuario canceló */ }
};
const limpiar = () => { Object.assign(form, { tipo: 'INGRESO', fecha: hoy, monto: '', descripcion: '' }); archivo.value = null; };
const abrir = (x) => { actividad.value = x; limpiar(); dialogo.value = true; };
const enviar = () => ejecutar(async () => {
  const r = await api.post('/peregrinaciones/actividades/registros', { transaccion: 'DECLARAR_REGISTRO', id_actividad: actividad.value.id, ...form });
  if (archivo.value) await subirArchivo(`/peregrinaciones/actividades/registros/${r.id}/comprobante`, archivo.value, { tipo: 'application/octet-stream' }).catch((e) => toasts.error(e.message));
  toasts.exito(r.mensaje);
  dialogo.value = false;
  emit('cambio');
});
</script>
