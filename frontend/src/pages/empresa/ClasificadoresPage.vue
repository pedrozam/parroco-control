<template>
  <PcPageHeader titulo="Clasificadores" descripcion="Listas comunes a todas las parroquias y movimientos">
    <PcBoton v-if="lista?.edicion === 'LIBRE'" icono="add" @click="abrir(null)">Agregar valor</PcBoton>
  </PcPageHeader>

  <div class="mb-4 max-w-md">
    <PcSelect v-model="grupo" etiqueta="Lista" :opciones="listas" mostrar-descripcion ayuda="Elija una lista" />
  </div>

  <PcSkeleton v-if="grupo && !lista" class="h-40" />
  <template v-else-if="lista">
    <div class="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-borde bg-superficie p-4 text-sm">
      <span class="min-w-0 flex-1">
        <span v-if="lista.edicion === 'SOLO_VER'" class="block font-semibold">Esta lista sólo se puede ver</span>
        <span class="block text-suave">{{ lista.edicion === 'SOLO_VER'
          ? 'Tiene una cantidad fija de valores o datos que el sistema necesita en cada uno.'
          : 'Los valores con la marca «Usado por el sistema» sólo se pueden ver.' }}</span>
      </span>
      <label v-if="lista.codigo !== 'GRUPO_IGLESIA'" class="flex min-h-11 items-center gap-3">
        <input type="checkbox" class="size-5 accent-acento" :checked="lista.parroquias" :disabled="guardando" @change="permitir($event.target.checked)" />
        <span>Las parroquias pueden agregar valores propios<span v-if="lista.propios" class="block text-xs text-suave">Hoy tienen {{ lista.propios }} valor(es) propio(s)</span></span>
      </label>
      <RouterLink v-else to="/empresa/movimientos" class="text-acento hover:underline">Se administran en Movimientos y peregrinaciones</RouterLink>
    </div>

    <ul class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
      <li v-for="v in lista.valores" :key="v.id" class="flex flex-wrap items-center gap-3 p-3">
        <span class="min-w-0 flex-1"><b :class="v.estado !== 'ACTIVO' && 'text-suave line-through'">{{ v.nombre }}</b>
          <span class="block text-xs text-suave">{{ v.codigo }}{{ v.descripcion ? ` · ${v.descripcion}` : '' }}{{ resumenAtributos(v) ? ` · ${resumenAtributos(v)}` : '' }}</span></span>
        <PcEstadoBadge v-if="v.de_sistema" texto="Usado por el sistema" tono="info" />
        <PcEstadoBadge v-if="v.estado !== 'ACTIVO'" texto="Inactivo" tono="neutro" />
        <template v-if="v.editable">
          <PcBoton variante="secundario" icono="edit" @click="abrir(v)">Editar</PcBoton>
          <PcBoton variante="secundario" :icono="v.estado === 'ACTIVO' ? 'block' : 'check_circle'" :cargando="guardando"
            @click="cambiarEstado(v)">{{ v.estado === 'ACTIVO' ? 'Desactivar' : 'Activar' }}</PcBoton>
        </template>
      </li>
    </ul>
  </template>

  <PcDialog v-model="dialogo" :titulo="form.id ? 'Editar valor' : `Nuevo valor en ${lista?.nombre ?? ''}`" formulario>
    <form id="form-clasificador" class="space-y-4" @submit.prevent="guardar">
      <PcInput v-model="form.nombre" etiqueta="Nombre" requerido />
      <PcInput v-model="form.descripcion" etiqueta="Descripción" ayuda="Opcional" />
      <PcInput v-model="form.orden" etiqueta="Orden" modo-entrada="numeric" patron="^[0-9]{1,4}$" mensaje-patron="Un número entero" ayuda="Los menores van primero" />
      <template v-for="c in lista?.campos ?? []" :key="c.clave">
        <label v-if="c.tipo === 'SI_NO'" class="flex min-h-11 items-start gap-3 text-sm">
          <input v-model="form.atributos[c.clave]" type="checkbox" class="mt-0.5 size-5 accent-acento" />
          <span>{{ c.etiqueta }}<span v-if="c.ayuda" class="block text-xs text-suave">{{ c.ayuda }}</span></span>
        </label>
        <PcSelect v-else-if="c.tipo === 'LISTA'" v-model="form.atributos[c.clave]" :etiqueta="c.etiqueta" :opciones="c.opciones" :buscable="false" :requerido="c.requerido" />
        <PcInput v-else v-model="form.atributos[c.clave]" :etiqueta="c.etiqueta" :ayuda="c.ayuda" :requerido="c.requerido"
          :modo-entrada="c.tipo === 'ENTERO' ? 'numeric' : c.tipo === 'DECIMAL' ? 'decimal' : null"
          :patron="c.tipo === 'ENTERO' ? '^[0-9]{1,9}$' : c.tipo === 'DECIMAL' ? '^[0-9]{1,9}([.][0-9]{1,2})?$' : null"
          :mensaje-patron="c.tipo === 'ENTERO' ? 'Un número entero' : c.tipo === 'DECIMAL' ? 'Un número' : null"
          :error="c.tipo === 'PATRON' && !patronValido(form.atributos[c.clave]) ? 'No es una expresión regular válida' : null" />
      </template>
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiar" />
      <PcBoton variante="secundario" @click="dialogo = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-clasificador" :cargando="guardando">Guardar</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { onMounted, reactive, ref, watch } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const toasts = useToasts();
const { ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const listas = ref([]);
const grupo = ref(null);
const lista = ref(null);
const dialogo = ref(false);
const form = reactive({ id: null, nombre: '', descripcion: '', orden: '', atributos: {} });

const patronValido = (p) => {
  if (!p) return true;
  try { new RegExp(p); return true; } catch { return false; }
};
const resumenAtributos = (v) => (lista.value?.campos ?? []).filter((c) => v.atributos?.[c.clave] !== undefined && v.atributos[c.clave] !== '')
  .map((c) => (c.tipo === 'SI_NO' ? (v.atributos[c.clave] ? c.etiqueta.toLowerCase() : null) : `${c.etiqueta.toLowerCase()} ${v.atributos[c.clave]}`)).filter(Boolean).join(', ');

const cargarLista = () => ejecutar(async () => {
  lista.value = null;
  if (grupo.value) lista.value = await api.get(`/empresa/clasificadores/${grupo.value}`);
});
watch(grupo, cargarLista);

const atributosDe = (v) => Object.fromEntries((lista.value?.campos ?? []).map((c) => [c.clave, c.tipo === 'SI_NO' ? Boolean(v?.atributos?.[c.clave]) : (v?.atributos?.[c.clave] ?? '')]).map(([k, x]) => [k, typeof x === 'number' ? String(x) : x]));
const limpiar = () => Object.assign(form, { nombre: '', descripcion: '', orden: '', atributos: atributosDe(null) });
const abrir = (v) => {
  Object.assign(form, { id: v?.id ?? null, nombre: v?.nombre ?? '', descripcion: v?.descripcion ?? '', orden: v ? String(v.orden ?? '') : '', atributos: atributosDe(v) });
  dialogo.value = true;
};
const enviar = (datos, cerrar) => ejecutarGuardado(async () => {
  const r = await api.post('/empresa/clasificadores', datos);
  toasts.exito(r.mensaje);
  cerrar?.();
  await cargarLista();
});
const guardar = () => {
  if ((lista.value?.campos ?? []).some((c) => c.tipo === 'PATRON' && !patronValido(form.atributos[c.clave]))) { toasts.error('Revise el formato'); return null; }
  return enviar({ transaccion: form.id ? 'EDITAR_CLASIFICADOR' : 'CREAR_CLASIFICADOR', id: form.id, grupo: grupo.value, nombre: form.nombre,
    descripcion: form.descripcion, orden: form.orden, atributos: form.atributos }, () => (dialogo.value = false));
};
const cambiarEstado = (v) => enviar({ transaccion: v.estado === 'ACTIVO' ? 'INHABILITAR_CLASIFICADOR' : 'HABILITAR_CLASIFICADOR', id: v.id });
const permitir = (si) => ejecutarGuardado(async () => {
  const r = await api.post('/empresa/clasificadores/propios', { grupo: grupo.value, permitir: si });
  toasts.exito(r.mensaje);
  await cargarLista();
});

onMounted(() => ejecutar(async () => { listas.value = (await api.get('/empresa/clasificadores')).datos; }));
</script>
