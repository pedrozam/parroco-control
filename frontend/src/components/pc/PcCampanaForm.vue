<template>
  <PcDialog v-model="abierto" :titulo="campana ? 'Editar campaña' : 'Nueva campaña'" ancho="amplio" formulario>
    <form id="form-campana" class="space-y-4" @submit.prevent="guardar">
      <PcInput v-model="form.titulo" etiqueta="Nombre" ayuda="Por ejemplo, Restauración del techo del templo" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcSelectClasificador v-model="form.tipo" grupo="TIPO_CAMPANA" etiqueta="Tipo" requerido />
        <PcInput v-model="form.meta" etiqueta="Meta (Bs)" modo-entrada="decimal" patron="^[0-9]{1,10}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" ayuda="Opcional" />
      </div>
      <PcTextarea v-model="form.descripcion" etiqueta="Descripción" :largo="3000" :filas="4" ayuda="Para qué es y en qué se usará lo recaudado" />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="form.desde" etiqueta="Inicio" :minimo="minimoDesde" :maximo="sumar(365)" ayuda="Hasta un año atrás o un año adelante" requerido />
        <PcFecha v-model="form.hasta" etiqueta="Fin" :minimo="form.desde || null" ayuda="Opcional: sin fin si es permanente" />
      </div>
      <fieldset class="space-y-3 rounded-2xl border border-borde p-4">
        <legend class="px-1 text-sm font-semibold">Responsables</legend>
        <p class="text-sm text-suave">Venden en la parroquia, confirman los pagos y controlan los tickets. El párroco y el administrador ya pueden hacerlo.</p>
        <PcSelect v-model="form.responsables" etiqueta="Usuarios" :opciones="parametros.usuarios ?? []" multiple />
        <PcSelect v-model="form.id_grupo" etiqueta="Grupo a cargo" :opciones="parametros.grupos ?? []" :buscable="false" ayuda="Opcional: sus miembros con usuario también son responsables" />
      </fieldset>
      <fieldset class="space-y-3 rounded-2xl border border-borde p-4">
        <legend class="px-1 text-sm font-semibold">Venta en línea</legend>
        <PcSelect v-model="form.cuentas_pago" etiqueta="Cuentas para pagar por QR" :opciones="cuentas" multiple :buscable="false" ayuda="Cuentas de banco de Contabilidad con QR; hasta 5" />
        <PcInput v-model="form.horas_reserva" etiqueta="Plazo para subir el comprobante (horas)" modo-entrada="numeric" patron="^[0-9]{1,3}$" mensaje-patron="De 1 a 168" ayuda="Pasado el plazo, los tickets reservados se liberan" requerido />
      </fieldset>
      <fieldset class="space-y-3 rounded-2xl border border-borde p-4">
        <legend class="px-1 text-sm font-semibold">Zonas de delivery</legend>
        <p class="text-xs text-suave">Para la comida con delivery. El costo es estimado: se avisa al comprador y se paga al recibir; no entra en el pago del pedido.</p>
        <div v-for="(z, i) in form.zonas" :key="i" class="grid grid-cols-[1fr_8rem_auto] items-start gap-2">
          <PcInput v-model="z.nombre" :etiqueta="`Zona ${i + 1}`" requerido />
          <PcInput v-model="z.costo" etiqueta="Costo (Bs)" modo-entrada="decimal" patron="^[0-9]{1,5}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" requerido />
          <button type="button" class="mt-7 flex size-11 items-center justify-center rounded-xl text-suave hover:bg-hover hover:text-peligro" :aria-label="`Quitar la zona ${i + 1}`" @click="form.zonas.splice(i, 1)"><PcIcono nombre="delete" /></button>
        </div>
        <PcBoton v-if="form.zonas.length < 30" variante="secundario" icono="add_location_alt" @click="form.zonas.push({ nombre: '', costo: '' })">Agregar zona</PcBoton>
      </fieldset>
      <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="form.publica" type="checkbox" class="size-5 accent-acento" />
        Publicar en la página de la parroquia, con la meta, lo recaudado y el uso de los fondos</label>
      <p v-if="!campana" class="text-xs text-suave">Se crea un centro de costo con el nombre de la campaña en Contabilidad: los ingresos y gastos que se registren con ese centro son los de la campaña.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="abierto = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-campana" :cargando="cargando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, reactive, watch } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const abierto = defineModel({ type: Boolean, default: false });
const props = defineProps({ campana: { type: Object, default: null }, parametros: { type: Object, default: () => ({}) } });
const emit = defineEmits(['guardado']);

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const form = reactive({});

const hoy = () => String(props.parametros.hoy ?? new Date().toLocaleDateString('en-CA')).slice(0, 10);
const sumar = (n) => { const d = new Date(`${hoy()}T12:00:00`); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const minimoDesde = computed(() => { const m = sumar(-365); const actual = props.campana?.desde ? String(props.campana.desde).slice(0, 10) : null; return actual && actual < m ? actual : m; });
const cuentas = computed(() => (props.parametros.cuentas ?? []).map((c) => ({ ...c, descripcion: c.tiene_qr ? c.descripcion : `${c.descripcion} · sin QR`, inactivo: !c.tiene_qr })));

const vacio = () => ({ titulo: '', tipo: null, meta: '', descripcion: '', desde: hoy(), hasta: '', responsables: [], id_grupo: null, cuentas_pago: [], horas_reserva: '24', publica: false, zonas: [] });
const limpiar = () => Object.assign(form, vacio());
watch(abierto, (v) => {
  if (!v) return;
  const c = props.campana;
  Object.assign(form, vacio(), c ? {
    titulo: c.titulo, tipo: c.tipo, meta: c.meta ? String(Number(c.meta)) : '', descripcion: c.descripcion ?? '', desde: String(c.desde).slice(0, 10), hasta: c.hasta ? String(c.hasta).slice(0, 10) : '',
    responsables: c.responsables.map((r) => r.id), id_grupo: c.id_grupo, cuentas_pago: c.cuentas_pago.map((x) => x.id), horas_reserva: String(c.horas_reserva), publica: c.publica,
    zonas: (c.zonas ?? []).map((z) => ({ nombre: z.nombre, costo: String(Number(z.costo)) })),
  } : {});
});

const guardar = () => ejecutar(async () => {
  const r = await api.post('/campanas', { ...form, id: props.campana?.id ?? null, transaccion: props.campana ? 'EDITAR_CAMPANA' : 'CREAR_CAMPANA' });
  toasts.exito(r.mensaje);
  emit('guardado', r.id);
  abierto.value = false;
});
</script>
