<template>
  <PcPageHeader titulo="Planes y módulos" descripcion="Precios, promociones y lo que muestra el sitio público">
    <PcBoton v-if="vista === 'modulos'" icono="add" @click="abrirModulo(null)">Nuevo módulo</PcBoton>
    <PcBoton v-if="vista === 'promociones'" icono="add" @click="abrirPromocion">Nueva promoción</PcBoton>
    <template v-if="vista === 'servicios'">
      <PcBoton variante="secundario" icono="create_new_folder" @click="abrirGrupo(null)">Nuevo grupo</PcBoton>
      <PcBoton icono="add" @click="abrirServicio(null)">Nuevo servicio</PcBoton>
    </template>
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

    <div v-else-if="vista === 'servicios'" class="max-w-4xl space-y-3">
      <article v-for="g in arbolServicios" :key="g.id" class="rounded-2xl border border-borde bg-superficie p-4" :class="g.visible ? '' : 'opacity-60'">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div class="min-w-0">
            <h3 class="font-semibold">{{ g.nombre }}<span v-if="!g.visible" class="ml-2 text-xs font-normal text-suave">oculto</span></h3>
            <p v-if="g.descripcion" class="text-sm text-suave">{{ g.descripcion }}</p>
          </div>
          <PcBoton variante="secundario" icono="edit" @click="abrirGrupo(g)">Editar grupo</PcBoton>
        </div>
        <ul v-if="g.servicios.length" class="mt-2 divide-y divide-borde">
          <li v-for="s in g.servicios" :key="s.id" class="flex flex-wrap items-center gap-3 py-2 text-sm" :class="s.visible ? '' : 'opacity-60'">
            <span class="min-w-0 flex-1"><span class="font-medium">{{ s.nombre }}</span><span v-if="!s.visible" class="ml-2 text-xs text-suave">oculto</span><span v-if="s.criterio || s.detalle" class="block text-suave">{{ [s.criterio, s.detalle].filter(Boolean).join('. ') }}</span></span>
            <span class="font-semibold">{{ precioServicio(s) }}</span>
            <PcBoton variante="secundario" icono="edit" @click="abrirServicio(s)">Editar</PcBoton>
          </li>
        </ul>
        <div v-for="x in g.subgrupos" :key="x.id" class="mt-3 rounded-xl bg-elevada p-3" :class="x.visible ? '' : 'opacity-60'">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="font-semibold">{{ x.nombre }}<span v-if="!x.visible" class="ml-2 text-xs font-normal text-suave">oculto</span></p>
            <PcBoton variante="secundario" icono="edit" @click="abrirGrupo(x)">Editar subgrupo</PcBoton>
          </div>
          <ul v-if="x.servicios.length" class="mt-1 divide-y divide-borde">
            <li v-for="s in x.servicios" :key="s.id" class="flex flex-wrap items-center gap-3 py-2 text-sm" :class="s.visible ? '' : 'opacity-60'">
              <span class="min-w-0 flex-1"><span class="font-medium">{{ s.nombre }}</span><span v-if="s.criterio || s.detalle" class="block text-suave">{{ [s.criterio, s.detalle].filter(Boolean).join('. ') }}</span></span>
              <span class="font-semibold">{{ precioServicio(s) }}</span>
              <PcBoton variante="secundario" icono="edit" @click="abrirServicio(s)">Editar</PcBoton>
            </li>
          </ul>
          <p v-else class="mt-1 text-sm text-suave">Sin servicios: no se muestra en el sitio.</p>
        </div>
        <p v-if="!g.servicios.length && !g.subgrupos.length" class="mt-2 text-sm text-suave">Sin servicios: no se muestra en el sitio.</p>
      </article>
      <article v-if="sueltos.length" class="rounded-2xl border border-borde bg-superficie p-4">
        <h3 class="font-semibold">Sin grupo</h3>
        <ul class="mt-2 divide-y divide-borde">
          <li v-for="s in sueltos" :key="s.id" class="flex flex-wrap items-center gap-3 py-2 text-sm" :class="s.visible ? '' : 'opacity-60'">
            <span class="min-w-0 flex-1"><span class="font-medium">{{ s.nombre }}</span><span v-if="!s.visible" class="ml-2 text-xs text-suave">oculto</span><span v-if="s.criterio || s.detalle" class="block text-suave">{{ [s.criterio, s.detalle].filter(Boolean).join('. ') }}</span></span>
            <span class="font-semibold">{{ precioServicio(s) }}</span>
            <PcBoton variante="secundario" icono="edit" @click="abrirServicio(s)">Editar</PcBoton>
          </li>
        </ul>
      </article>
    </div>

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

  <PcDialog v-model="dialogoGrupo" :titulo="formGrupo.id ? 'Editar grupo' : 'Nuevo grupo'">
    <form id="form-grupo-servicio" class="space-y-4" @submit.prevent="guardarGrupo">
      <PcInput v-model="formGrupo.nombre" etiqueta="Nombre" requerido />
      <PcSelect v-model="formGrupo.id_padre" etiqueta="Dentro del grupo (opcional)" :opciones="gruposPadre" :buscable="false" ayuda="Déjelo vacío para un grupo principal" />
      <PcTextarea v-model="formGrupo.descripcion" etiqueta="Descripción (opcional)" :filas="2" :largo="300" />
      <PcInput v-model="formGrupo.orden" etiqueta="Orden" modo-entrada="numeric" patron="^[0-9]{1,4}$" mensaje-patron="Un número" requerido />
      <label class="flex min-h-11 items-center gap-3 font-medium"><input v-model="formGrupo.visible" type="checkbox" class="size-5 accent-acento" />Mostrar en el sitio público</label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formGrupo, { nombre: '', id_padre: null, descripcion: '', orden: '0', visible: true })" />
      <PcBoton variante="secundario" @click="dialogoGrupo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-grupo-servicio" icono="save" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoServicio" :titulo="formServicio.id ? 'Editar servicio' : 'Nuevo servicio'" ancho="amplio" formulario>
    <form id="form-servicio" class="space-y-4" @submit.prevent="guardarServicio">
      <PcSelect v-model="formServicio.id_grupo" etiqueta="Grupo o subgrupo (opcional)" :opciones="gruposTodos" ayuda="Déjelo vacío si va suelto" />
      <PcInput v-model="formServicio.nombre" etiqueta="Nombre" requerido />
      <div class="grid gap-4 sm:grid-cols-2">
        <PcInput v-model="formServicio.criterio" etiqueta="Cómo se cobra (opcional)" ayuda="Por ejemplo, por día" />
        <PcInput v-model="formServicio.precio" etiqueta="Precio (Bs)" modo-entrada="decimal" patron="^[0-9]{1,8}([.][0-9]{1,2})?$" mensaje-patron="Un monto válido" :ayuda="formServicio.id_tarifa ? 'Es la tarifa con que se cotiza' : 'Vacío: a cotizar'" :requerido="Boolean(formServicio.id_tarifa)" />
      </div>
      <p v-if="formServicio.id_tarifa" class="text-sm text-suave">Este precio es el que se usa para cotizar y cobrar la transcripción.</p>
      <PcTextarea v-model="formServicio.detalle" etiqueta="Detalle (opcional)" :filas="2" :largo="300" />
      <PcInput v-model="formServicio.orden" etiqueta="Orden" modo-entrada="numeric" patron="^[0-9]{1,4}$" mensaje-patron="Un número" requerido />
      <label class="flex min-h-11 items-center gap-3 font-medium"><input v-model="formServicio.visible" type="checkbox" class="size-5 accent-acento" />Mostrar en el sitio público</label>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="Object.assign(formServicio, { id_grupo: null, nombre: '', criterio: '', precio: '', detalle: '', orden: '0', visible: true })" />
      <PcBoton variante="secundario" @click="dialogoServicio = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-servicio" icono="save" :cargando="guardando">Guardar</PcBoton>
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
const VISTAS = [{ id: 'plan', nombre: 'Plan' }, { id: 'modulos', nombre: 'Módulos' }, { id: 'servicios', nombre: 'Servicios' }, { id: 'promociones', nombre: 'Uso gratis' }, { id: 'rubros', nombre: 'Rubros' }];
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
const dialogoGrupo = ref(false);
const dialogoServicio = ref(false);
const formGrupo = reactive({});
const formServicio = reactive({});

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
  dialogoModulo.value = dialogoPromo.value = dialogoPlan.value = dialogoGrupo.value = dialogoServicio.value = false;
  await cargar();
});

const serviciosDe = (id) => (datos.value?.servicios ?? []).filter((s) => s.id_grupo === id);
const sueltos = computed(() => serviciosDe(null));
const arbolServicios = computed(() => (datos.value?.grupos_servicio ?? []).filter((g) => !g.id_padre).map((g) => ({
  ...g, servicios: serviciosDe(g.id), subgrupos: datos.value.grupos_servicio.filter((x) => x.id_padre === g.id).map((x) => ({ ...x, servicios: serviciosDe(x.id) })),
})));
const gruposPadre = computed(() => (datos.value?.grupos_servicio ?? []).filter((g) => !g.id_padre && g.id !== formGrupo.id).map((g) => ({ id: g.id, nombre: g.nombre })));
const gruposTodos = computed(() => arbolServicios.value.flatMap((g) => [{ id: g.id, nombre: g.nombre }, ...g.subgrupos.map((x) => ({ id: x.id, nombre: `${g.nombre} › ${x.nombre}` }))]));
const precioServicio = (s) => (s.precio === null ? 'A cotizar' : `Bs ${Number(s.precio).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const abrirGrupo = (g) => {
  Object.assign(formGrupo, { id: g?.id ?? null, nombre: g?.nombre ?? '', id_padre: g?.id_padre ?? null, descripcion: g?.descripcion ?? '', orden: String(g?.orden ?? 0), visible: g?.visible ?? true });
  dialogoGrupo.value = true;
};
const guardarGrupo = () => enviar('/empresa/servicios', { ...formGrupo, transaccion: 'GESTIONAR_GRUPO_SERVICIO' });
const abrirServicio = (s) => {
  Object.assign(formServicio, { id: s?.id ?? null, id_tarifa: s?.id_tarifa ?? null, id_grupo: s?.id_grupo ?? null, nombre: s?.nombre ?? '', criterio: s?.criterio ?? '', precio: s?.precio === null || s?.precio === undefined ? '' : String(s.precio), detalle: s?.detalle ?? '', orden: String(s?.orden ?? 0), visible: s?.visible ?? true });
  dialogoServicio.value = true;
};
const guardarServicio = () => enviar('/empresa/servicios', { ...formServicio, transaccion: 'GESTIONAR_SERVICIO' });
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
