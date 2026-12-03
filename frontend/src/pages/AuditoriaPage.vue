<template>
  <PcPageHeader titulo="Auditoría" :descripcion="esEmpresa ? 'Quién cambió qué y quién ingresó, en todo el sistema' : `Quién cambió qué y quién ingresó en ${sesion.esMovimiento ? 'este movimiento' : 'esta parroquia'}`">
    <PcBoton v-if="esEmpresa" variante="secundario" icono="verified_user" :cargando="verificando" @click="verificar">Verificar integridad</PcBoton>
  </PcPageHeader>

  <section v-if="integridad" class="mb-4 rounded-2xl border p-4 text-sm" :class="integridad.correcta ? 'border-exito/40 bg-exito/10' : 'border-peligro/40 bg-peligro/10'" role="status">
    <p class="font-semibold">{{ integridad.correcta ? 'La auditoría está íntegra' : 'La auditoría fue alterada' }}</p>
    <p v-for="c in CADENAS" :key="c.id" class="mt-1">
      {{ c.nombre }}: {{ integridad[c.id].revisados.toLocaleString('es-BO') }} registros revisados<template v-if="integridad[c.id].borrados">, {{ integridad[c.id].borrados }} borrados por reinicios de contabilidad</template>.
      <b v-if="integridad[c.id].error">{{ integridad[c.id].error }}<template v-if="integridad[c.id].id"> (n.º {{ integridad[c.id].id }})</template>.</b>
    </p>
    <p class="mt-1 text-xs text-suave">Cada registro lleva el hash del anterior y se compara con {{ integridad.sellos }} sellos diarios guardados en la base del sistema.<template v-if="integridad.pendientes"> {{ integridad.pendientes }} registros esperan su traslado a la base de auditoría.</template></p>
  </section>

  <div class="mb-4 flex overflow-x-auto rounded-xl border border-borde p-1 sm:w-fit" role="tablist" aria-label="Secciones">
    <button v-for="t in PESTANAS" :key="t.id" type="button" role="tab" :aria-selected="ver === t.id" class="min-h-9 shrink-0 flex-1 rounded-lg px-4 text-sm font-medium whitespace-nowrap"
            :class="ver === t.id ? 'bg-acento/15 text-acento' : 'text-suave hover:text-texto'" @click="cambiarVista(t.id)">{{ t.nombre }}</button>
  </div>

  <PcSkeleton v-if="!filtros" class="h-40" />
  <template v-else>
    <form class="mb-5 grid gap-3 rounded-2xl border border-borde bg-superficie p-4 sm:grid-cols-2 lg:grid-cols-4" @submit.prevent="buscar()">
      <PcFecha v-model="f.desde" etiqueta="Desde" :minimo="minimo" :maximo="f.hasta || hoy" :ayuda="`Se guarda desde el ${dmy(minimo)}`" />
      <PcFecha v-model="f.hasta" etiqueta="Hasta" :minimo="f.desde || minimo" :maximo="hoy" />
      <PcSelect v-if="esEmpresa" v-model="f.id_usuario" etiqueta="Persona" :buscar="buscarCuentas" :iniciales="personaElegida" ayuda="Nombre o correo" @elegir="(o) => (personaElegida = [o])" />
      <PcSelect v-else v-model="f.id_usuario" etiqueta="Persona" :opciones="filtros.usuarios ?? []" ayuda="Todas" />
      <template v-if="ver === 'cambios'">
        <PcSelect v-if="esEmpresa" v-model="f.id_parroquia" etiqueta="Parroquia o movimiento" :buscar="buscarLugares" :iniciales="lugarElegido" ayuda="Todos" @elegir="(o) => (lugarElegido = [o])" />
        <PcSelect v-model="f.tabla" etiqueta="Qué se cambió" :opciones="filtros.tablas" ayuda="Todo" />
        <PcSelect v-model="f.operacion" etiqueta="Tipo de cambio" :opciones="OPERACIONES" :buscable="false" ayuda="Todos" />
      </template>
      <template v-else>
        <PcSelect v-model="f.resultado" etiqueta="Resultado" :opciones="filtros.resultados" :buscable="false" ayuda="Todos" />
        <PcInput v-if="esEmpresa" v-model="f.correo" etiqueta="Correo escrito" ayuda="También intentos con correos que no existen" />
      </template>
      <div class="flex flex-wrap items-end justify-end gap-2 sm:col-span-2 lg:col-span-4">
        <PcBotonLimpiar @click="limpiar" />
        <PcBoton tipo="submit" icono="search" :cargando="cargando && !masCargando">Buscar</PcBoton>
      </div>
    </form>

    <PcEmptyState v-if="!cargando && !filas.length" :icono="ver === 'cambios' ? 'history' : 'login'" :titulo="ver === 'cambios' ? 'No hay cambios con esos filtros' : 'No hay ingresos con esos filtros'" />

    <ul v-if="ver === 'cambios'" class="space-y-2">
      <li v-for="a in filas" :key="a.id" class="rounded-2xl border border-borde bg-superficie text-sm">
        <button type="button" class="flex w-full flex-wrap items-start gap-x-3 gap-y-1 p-3 text-left" :aria-expanded="abierto === a.id" @click="abierto = abierto === a.id ? null : a.id">
          <PcEstadoBadge :texto="TIPO[a.operacion]?.texto ?? a.operacion" :tono="TIPO[a.operacion]?.tono ?? 'neutro'" />
          <span class="min-w-0 flex-1">
            <b>{{ a.tabla }}</b><span class="text-suave"> · {{ a.modulo }}{{ a.id_registro ? ` · n.º ${a.id_registro}` : '' }}</span>
            <span class="block text-xs text-suave">{{ fechaHora(a.fecha) }} · {{ a.usuario ?? 'El sistema' }}<template v-if="a.lugar"> · {{ a.lugar }}</template></span>
          </span>
          <PcIcono :nombre="abierto === a.id ? 'expand_less' : 'expand_more'" class="text-suave" />
        </button>
        <div v-if="abierto === a.id" class="border-t border-borde p-3">
          <p v-if="a.correo" class="mb-2 text-xs break-all text-suave">{{ a.correo }}</p>
          <p v-if="!cambiosDe(a).length" class="text-suave">Sin datos visibles: los datos cifrados no se guardan en la auditoría.</p>
          <dl v-else class="space-y-1.5">
            <div v-for="c in cambiosDe(a)" :key="c.campo" class="grid gap-1 sm:grid-cols-[12rem_1fr]">
              <dt class="text-suave">{{ c.campo }}</dt>
              <dd class="min-w-0 break-words">
                <template v-if="a.operacion === 'UPDATE'"><span class="text-suave line-through">{{ c.antes }}</span> <PcIcono nombre="arrow_forward" :tamano="14" class="align-middle text-suave" /> {{ c.despues }}</template>
                <template v-else>{{ a.operacion === 'DELETE' ? c.antes : c.despues }}</template>
              </dd>
            </div>
          </dl>
        </div>
      </li>
    </ul>

    <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm" :class="!filas.length && 'hidden'">
      <li v-for="i in filas" :key="i.id" class="flex flex-wrap items-start gap-x-3 gap-y-1 p-3">
        <PcEstadoBadge :texto="i.resultado" :tono="i.tono" />
        <span class="min-w-0 flex-1">
          <b>{{ i.usuario ?? 'Sin cuenta' }}</b><span class="break-all text-suave"> · {{ i.correo }}</span>
          <span class="block text-xs text-suave">{{ fechaHora(i.fecha) }}<template v-if="i.ip"> · IP {{ i.ip }}</template></span>
          <span v-if="i.agente" class="block truncate text-xs text-suave" :title="i.agente">{{ i.agente }}</span>
        </span>
      </li>
    </ul>

    <div v-if="mas" class="mt-4 flex justify-center">
      <PcBoton variante="secundario" icono="expand_more" :cargando="masCargando" @click="buscar(true)">Ver más</PcBoton>
    </div>
  </template>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useSesion } from '@/stores/sesion';
import { useToasts } from '@/stores/toasts';

const PESTANAS = [{ id: 'cambios', nombre: 'Cambios' }, { id: 'ingresos', nombre: 'Ingresos' }];
const OPERACION = { INSERT: { texto: 'Creó', tono: 'exito' }, UPDATE: { texto: 'Cambió', tono: 'alerta' }, DELETE: { texto: 'Borró', tono: 'peligro' } };
const OPERACIONES = Object.entries(OPERACION).map(([id, o]) => ({ id, nombre: o.texto }));
// La exportación de un libro también queda registrada, aunque no es un tipo de cambio que se filtre.
const TIPO = { ...OPERACION, EXPORTAR: { texto: 'Exportó', tono: 'neutro' } };
const CADENAS = [{ id: 'cambios', nombre: 'Cambios' }, { id: 'ingresos', nombre: 'Ingresos' }];
// Campos que cambian en cada edición y no dicen nada a quien revisa.
const RUIDO = new Set(['fecha_modificado', 'id_modificado_por', 'fecha_creado', 'id_creado_por']);

const sesion = useSesion();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const filtros = ref(null);
const ver = ref('cambios');
const filas = ref([]);
const mas = ref(false);
const masCargando = ref(false);
const abierto = ref(null);
const integridad = ref(null);
const verificando = ref(false);
const personaElegida = ref([]);
const lugarElegido = ref([]);

const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/La_Paz' });
const haceDias = (n) => { const d = new Date(`${hoy}T12:00:00`); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA'); };
const VACIO = () => ({ desde: haceDias(6), hasta: hoy, id_usuario: null, id_parroquia: null, tabla: null, operacion: null, resultado: null, correo: '' });
const f = reactive(VACIO());

const esEmpresa = computed(() => filtros.value?.alcance === 'EMPRESA');
const minimo = computed(() => String(filtros.value?.desde_minimo ?? '').slice(0, 10));
const dmy = (x) => String(x ?? '').slice(0, 10).split('-').reverse().join('/');
const fechaHora = (x) => new Date(x).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' });

const valor = (v) => {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};
const nombreCampo = (k) => k.replace(/^id_/, '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const cambiosDe = (a) => {
  const antes = a.antes ?? {};
  const despues = a.despues ?? {};
  const claves = Object.keys(a.operacion === 'DELETE' ? antes : despues).filter((k) => !RUIDO.has(k));
  return claves
    .filter((k) => (a.operacion === 'UPDATE' ? JSON.stringify(antes[k]) !== JSON.stringify(despues[k]) : (a.operacion === 'DELETE' ? antes[k] : despues[k]) !== null))
    .map((k) => ({ campo: nombreCampo(k), antes: valor(antes[k]), despues: valor(despues[k]) }));
};

const consulta = (desdeId) => {
  const campos = ver.value === 'cambios' ? ['desde', 'hasta', 'id_usuario', 'id_parroquia', 'tabla', 'operacion'] : ['desde', 'hasta', 'id_usuario', 'resultado', 'correo'];
  const p = new URLSearchParams();
  campos.forEach((k) => { if (f[k] !== null && f[k] !== '') p.set(k, f[k]); });
  if (desdeId) p.set('antes_de', desdeId);
  return p.toString();
};

const buscar = async (siguiente = false) => {
  if (siguiente) masCargando.value = true;
  try {
    await ejecutar(async () => {
      const r = await api.get(`/auditoria/${ver.value}?${consulta(siguiente ? filas.value.at(-1)?.id : null)}`);
      filas.value = siguiente ? [...filas.value, ...r.filas] : r.filas;
      mas.value = r.mas;
      if (!siguiente) abierto.value = null;
    });
  } catch (e) {
    toasts.error(e.message);
  } finally {
    masCargando.value = false;
  }
};

const verificar = async () => {
  verificando.value = true;
  try {
    integridad.value = await api.get('/auditoria/integridad');
  } catch (e) {
    toasts.error(e.message);
  } finally {
    verificando.value = false;
  }
};

const limpiar = () => { Object.assign(f, VACIO()); personaElegida.value = []; lugarElegido.value = []; buscar(); };
const cambiarVista = (v) => { ver.value = v; filas.value = []; buscar(); };
const buscarCuentas = async (texto) => (await api.get(`/auditoria/buscar/cuentas?buscar=${encodeURIComponent(texto)}`)).datos;
const buscarLugares = async (texto) => (await api.get(`/auditoria/buscar/lugares?buscar=${encodeURIComponent(texto)}`)).datos;

onMounted(async () => {
  try {
    filtros.value = await api.get('/auditoria/filtros');
    await buscar();
  } catch (e) {
    toasts.error(e.message);
  }
});
</script>
