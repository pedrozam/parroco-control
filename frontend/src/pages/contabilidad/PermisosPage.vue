<template>
  <PcPageHeader titulo="Permisos de contabilidad" descripcion="El párroco siempre tiene acceso. Decida qué otros perfiles de esta parroquia usan el módulo" />

  <PcSkeleton v-if="cargando && !permisos.length" class="h-48" />
  <ul v-else class="max-w-2xl divide-y divide-borde rounded-2xl border border-borde bg-superficie">
    <li v-for="p in permisos" :key="p.perfil" class="flex items-center gap-3 px-4 py-3">
      <label class="flex min-h-11 flex-1 cursor-pointer items-center gap-3">
        <input type="checkbox" class="size-5 accent-acento" :checked="p.habilitado" :disabled="guardando" @change="(e) => cambiar(p, e.target.checked)" />
        <span>
          <span class="block font-medium">{{ p.nombre }}</span>
          <span class="block text-sm text-suave">{{ p.administra ? 'Administra cuentas y catálogos, ve toda la contabilidad y cierra meses' : 'Registra movimientos sólo en su propia caja' }}</span>
        </span>
      </label>
    </li>
  </ul>
  <p class="mt-3 max-w-2xl text-sm text-suave">Sin permiso, la persona no ve el módulo, pero sus cobros y colectas se siguen registrando en su caja.</p>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const { cargando: guardando, ejecutar: ejecutarGuardado } = useCarga();
const permisos = ref([]);

const consultar = async () => { permisos.value = (await api.get('/contabilidad/permisos')).datos; };

const cambiar = (p, habilitado) => ejecutarGuardado(async () => {
  const { mensaje } = await api.post('/contabilidad/permisos', { transaccion: 'EDITAR_PERMISO_CONTABILIDAD', perfil: p.perfil, habilitado });
  toasts.exito(mensaje);
  await consultar();
});

onMounted(() => ejecutar(consultar));
</script>
