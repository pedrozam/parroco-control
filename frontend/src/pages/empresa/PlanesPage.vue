<template>
  <PcPageHeader titulo="Planes y módulos" descripcion="Precios, promociones y lo que muestra el sitio público">
    <PcBoton v-if="vista === 'modulos'" icono="add" @click="abrirModulo(null)">Nuevo módulo</PcBoton>
    <PcBoton v-if="vista === 'promociones'" icono="add" @click="abrirPromocion">Nueva promoción</PcBoton>
  </PcPageHeader>

  <div class="mb-4 flex max-w-full overflow-x-auto rounded-xl border border-borde bg-superficie p-1 sm:inline-flex">
    <button v-for="v in VISTAS" :key="v.id" type="button" class="min-h-10 flex-1 rounded-lg px-4 text-sm font-semibold whitespace-nowrap" :class="vista === v.id ? 'bg-acento text-sobre-acento' : 'text-suave hover:bg-hover'" @click="vista = v.id">{{ v.nombre }}</button>
  </div>

  <PcSkeleton v-if="!datos" class="h-96" />
  <template v-else>
    <section v-if="vista === 'plan'" class="max-w-3xl space-y-4 rounded-2xl border border-borde bg-superficie p-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-lg font-semibold">Plan base</h2>
        <PcBoton variante="secundario" icono="edit" @click="abrirPlan">Editar plan</PcBoton>
      </div>
      <dl class="grid gap-3 text-sm sm:grid-cols-3">
        <div v-for="d in resumenPlan" :key="d.titulo"><dt class="text-suave">{{ d.titulo }}</dt><dd class="font-semibold">{{ d.valor }}</dd></div>
      </dl>
    </section>

    <div v-else-if="vista === 'modulos'" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <article v-for="m in datos.modulos" :key="m.id" class="flex flex-col overflow-hidden rounded-2xl border border-borde bg-superficie">
        <img :src="`/img/modulos/${m.imagen}.svg`" alt="" class="aspect-video w-full object-cover" :class="m.visible ? '' : 'opacity-40'" />
        <div class="flex flex-1 flex-col gap-1 p-4">
          <h3 class="font-semibold">{{ m.titulo }}</h3>
          <p class="flex-1 text-sm text-suave">{{ m.funciones.length }} funciones · {{ m.incluido_base ? 'en el plan base' : `Bs ${m.precio_mensual} al mes` }}{{ m.visible ? '' : ' · oculto' }}</p>
          <PcBoton variante="secundario" icono="edit" class="mt-2" @click="abrirModulo(m)">Editar</PcBoton>
        </div>
      </article>
    </div>

    <PcTable v-else-if="vista === 'promociones'" :columnas="columnasPromo" :filas="datos.promociones" :cargando="false" icono-vacio="sell" texto-vacio="Todavía no hay promociones">
      <template #gratis="{ fila }">{{ fila.cantidad }} {{ fila.unidad === 'MESES' ? 'meses' : 'días' }}</template>
      <template #vigencia="{ fila }">{{ dmy(fila.vigente_desde) }}{{ fila.vigente_hasta ? ` al ${dmy(fila.vigente_hasta)}` : ' en adelante' }}</template>
      <template #estado="{ fila }"><PcEstadoBadge :texto="fila.estado_descripcion" :tono="fila.estado_tono" /></template>
      <template #acciones="{ fila }"><PcAccionesWorkflow :acciones="fila.acciones" @accion="(a) => enviar('/empresa/promociones', { id: fila.id, transaccion: a.transaccion })" /></template>
    </PcTable>

    <section v-else class="max-w-xl space-y-4">
      <form class="flex gap-2" @submit.prevent="agregarRubro">
        <PcInput v-model="rubro" class="flex-1" etiqueta="Nuevo rubro" ayuda="Por ejemplo, Carpintería" requerido />
        <PcBoton tipo="submit" icono="add" class="self-end" :cargando="guardando">Agregar</PcBoton>
      </form>
      <ul class="flex flex-wrap gap-2">
        <li v-for="r in datos.rubros" :key="r.id" class="rounded-full border border-borde bg-superficie px-3 py-1.5 text-sm">{{ r.nombre }}</li>
      </ul>
    </section>
  </template>

  <PcDialog v-model="dialogoPlan" titulo="Editar plan base" ancho="amplio" formulario>
    <form id="form-plan" class="space-y-6" @submit.prevent="guardarPlan">
      <section class="space-y-4">
        <div class="grid gap-4 sm:grid-cols-2">
          <PcInput v-model="plan.precio_mensual" etiqueta="Precio mensual (Bs)" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
          <PcInput v-model="plan.meses_pagados_anual" etiqueta="Meses que se pagan en el plan anual" modo-entrada="numeric" patron="^([1-9]|1[0-2])$" mensaje-patron="Entre 1 y 12" requerido />
        </div>
        <div class="grid gap-4 sm:grid-cols-3">
          <PcInput v-model="plan.incluye_parroquias" etiqueta="Parroquias incluidas" modo-entrada="numeric" :patron="CANTIDAD" mensaje-patron="Al menos 1" requerido />
          <PcInput v-model="plan.incluye_templos" etiqueta="Templos o capillas incluidos" modo-entrada="numeric" :patron="CANTIDAD" mensaje-patron="Al menos 1" requerido />
          <PcInput v-model="plan.incluye_usuarios" etiqueta="Usuarios incluidos" modo-entrada="numeric" :patron="CANTIDAD" mensaje-patron="Al menos 1" requerido />
        </div>
      </section>
      <section class="space-y-4">
        <h2 class="text-lg font-semibold">Cuánto suma cada extra al mes</h2>
        <div class="grid gap-4 sm:grid-cols-3">
          <PcInput v-model="plan.extra_parroquia" etiqueta="Parroquia extra (Bs)" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
          <PcInput v-model="plan.extra_templo" etiqueta="Templo o capilla extra (Bs)" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
          <PcInput v-model="plan.extra_usuario" etiqueta="Usuario extra (Bs)" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
        </div>
      </section>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="llenarPlan" />
      <PcBoton variante="secundario" @click="dialogoPlan = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-plan" icono="save" :cargando="guardando">Guardar plan</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoModulo" :titulo="formModulo.id ? 'Editar módulo' : 'Nuevo módulo'">
    <form id="form-modulo" class="space-y-4" @submit.prevent="guardarModulo">
      <PcInput v-model="formModulo.titulo" etiqueta="Título" requerido />
      <PcTextarea v-model="formModulo.descripcion" etiqueta="Descripción corta" :filas="2" requerido />
      <PcTextarea v-model="formModulo.funciones" etiqueta="Qué permite hacer (una por línea)" :filas="6" />
      <div>
        <span class="mb-1.5 block text-sm font-medium text-suave">Ilustración</span>
        <div class="grid grid-cols-3 gap-2 sm:grid-cols-4">
          <button v-for="i in IMAGENES" :key="i" type="button" class="overflow-hidden rounded-lg border-2" :class="formModulo.imagen === i ? 'border-acento' : 'border-transparent'" :aria-label="i" :aria-pressed="formModulo.imagen === i" @click="formModulo.imagen = i">
            <img :src="`/img/modulos/${i}.svg`" alt="" class="aspect-video w-full object-cover" />
          </button>
        </div>
      </div>
      <PcSelect v-model="formModulo.estado" etiqueta="Estado" :opciones="ESTADOS" :buscable="false" requerido />
      <label class="flex min-h-11 items-center gap-3 font-medium"><input v-model="formModulo.incluido_base" type="checkbox" class="size-5 accent-acento" />Incluido en el plan base</label>
      <PcInput v-if="!formModulo.incluido_base" v-model="formModulo.precio_mensual" etiqueta="Precio mensual adicional (Bs)" modo-entrada="decimal" :patron="MONTO" mensaje-patron="Un monto válido" requerido />
      <label class="flex min-h-11 items-center gap-3 font-medium"><input v-model="formModulo.visible" type="checkbox" class="size-5 accent-acento" />Visible en el sitio</label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="abrirModulo(actual)" />
      <PcBoton variante="secundario" @click="dialogoModulo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-modulo" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoPromo" titulo="Nueva promoción">
    <form id="form-promo" class="space-y-4" @submit.prevent="guardarPromo">
      <PcInput v-model="formPromo.nombre" etiqueta="Nombre" ayuda="Por ejemplo, Lanzamiento" requerido />
      <PcSelect v-model="formPromo.id_circunscripcion" etiqueta="País o diócesis" :opciones="datos?.alcances ?? []" mostrar-descripcion requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="formPromo.cantidad" etiqueta="Uso gratis" modo-entrada="numeric" patron="^[1-9][0-9]{0,2}$" mensaje-patron="Entre 1 y 999" requerido />
        <PcSelect v-model="formPromo.unidad" etiqueta="En" :opciones="UNIDADES" :buscable="false" requerido />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <PcFecha v-model="formPromo.vigente_desde" etiqueta="Desde" :minimo="fecha(datos?.hoy)" requerido />
        <PcFecha v-model="formPromo.vigente_hasta" etiqueta="Hasta (opcional)" :minimo="formPromo.vigente_desde" />
      </div>
      <p class="text-sm text-suave">Si un país y una de sus diócesis tienen promoción, gana la de la diócesis. El tiempo corre desde que se activa la suscripción.</p>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="abrirPromocion" />
      <PcBoton variante="secundario" @click="dialogoPromo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-promo" :cargando="guardando">Crear</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const MONTO = '^[0-9]{1,7}([.][0-9]{1,2})?$';
const CANTIDAD = '^[1-9][0-9]{0,2}$';
const VISTAS = [{ id: 'plan', nombre: 'Plan' }, { id: 'modulos', nombre: 'Módulos' }, { id: 'promociones', nombre: 'Uso gratis' }, { id: 'rubros', nombre: 'Rubros' }];
const ESTADOS = [{ id: 'DISPONIBLE', nombre: 'Disponible' }, { id: 'EN_DESARROLLO', nombre: 'En desarrollo' }, { id: 'PLANIFICADO', nombre: 'Planificado' }];
const UNIDADES = [{ id: 'DIAS', nombre: 'Días' }, { id: 'MESES', nombre: 'Meses' }];
const IMAGENES = ['seguridad', 'feligreses', 'sacramentos', 'misas', 'clero', 'contabilidad', 'catequesis', 'comunion', 'grupos', 'campanas', 'inmuebles', 'web'];
const columnasPromo = [
  { campo: 'nombre', titulo: 'Promoción' },
  { campo: 'alcance', titulo: 'Para' },
  { campo: 'gratis', titulo: 'Uso gratis' },
  { campo: 'vigencia', titulo: 'Vigencia' },
  { campo: 'estado', titulo: 'Estado' },
];

const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();

const vista = ref('plan');
const datos = ref(null);
const plan = reactive({});
const rubro = ref('');
const dialogoModulo = ref(false);
const dialogoPromo = ref(false);
const actual = ref(null);
const formModulo = reactive({});
const formPromo = reactive({});
const dialogoPlan = ref(false);

const fecha = (v) => (v ? String(v).slice(0, 10) : '');
const dmy = (v) => fecha(v).split('-').reverse().join('/');

const llenarPlan = () => {
  for (const [k, v] of Object.entries(datos.value.plan)) plan[k] = String(v);
};

const cargar = async () => {
  datos.value = await api.get('/empresa/planes');
  llenarPlan();
};

const enviar = (ruta, cuerpo) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post(ruta, cuerpo);
  toasts.exito(mensaje);
  dialogoModulo.value = dialogoPromo.value = dialogoPlan.value = false;
  await cargar();
});

const abrirPlan = () => { llenarPlan(); dialogoPlan.value = true; };
const resumenPlan = computed(() => {
  const p = datos.value?.plan ?? {};
  return [
    { titulo: 'Precio mensual', valor: `Bs ${p.precio_mensual}` },
    { titulo: 'Plan anual', valor: `Paga ${p.meses_pagados_anual} meses` },
    { titulo: 'Incluye', valor: `${p.incluye_parroquias} parroquia, ${p.incluye_templos} templo, ${p.incluye_usuarios} usuarios` },
    { titulo: 'Parroquia extra', valor: `Bs ${p.extra_parroquia} al mes` },
    { titulo: 'Templo o capilla extra', valor: `Bs ${p.extra_templo} al mes` },
    { titulo: 'Usuario extra', valor: `Bs ${p.extra_usuario} al mes` },
  ];
});
const guardarPlan = () => enviar('/empresa/planes', { ...plan, transaccion: 'EDITAR_PLAN' });
const agregarRubro = async () => {
  await enviar('/empresa/planes', { transaccion: 'GESTIONAR_RUBRO', nombre: rubro.value });
  rubro.value = '';
};

const abrirModulo = (m) => {
  actual.value = m;
  Object.assign(formModulo, m ? {
    id: m.id, titulo: m.titulo, descripcion: m.descripcion, funciones: m.funciones.join('\n'), imagen: m.imagen, estado: m.estado,
    incluido_base: m.incluido_base, precio_mensual: String(m.precio_mensual), visible: m.visible,
  } : { id: null, titulo: '', descripcion: '', funciones: '', imagen: 'web', estado: 'PLANIFICADO', incluido_base: false, precio_mensual: '0', visible: true });
  dialogoModulo.value = true;
};

const guardarModulo = () => enviar('/empresa/planes', { ...formModulo, funciones: formModulo.funciones.split('\n'), transaccion: 'GESTIONAR_MODULO' });

const abrirPromocion = () => {
  Object.assign(formPromo, { nombre: '', id_circunscripcion: null, cantidad: '', unidad: 'MESES', vigente_desde: fecha(datos.value.hoy), vigente_hasta: '' });
  dialogoPromo.value = true;
};

const guardarPromo = () => enviar('/empresa/promociones', { ...formPromo, transaccion: 'CREAR_PROMOCION' });

onMounted(() => ejecutar(cargar));
</script>
