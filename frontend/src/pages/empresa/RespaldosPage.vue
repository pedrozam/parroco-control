<template>
  <PcPageHeader titulo="Respaldos" descripcion="Copias de seguridad de la base y de los archivos subidos. Descárguelas y guárdelas fuera del servidor." />
  <PcSkeleton v-if="!d" class="h-40" />
  <div v-else class="max-w-3xl space-y-5">
    <div class="rounded-2xl border p-4 text-sm" :class="atrasado ? 'border-alerta/40 bg-alerta/10' : 'border-borde bg-superficie'" role="status">
      <p class="font-semibold">{{ d.descargas.length ? (d.dias_sin_descargar === 0 ? 'Última descarga: hoy' : `Última descarga hace ${d.dias_sin_descargar} día(s)`) : 'Todavía nadie descargó un respaldo' }}</p>
      <p class="mt-1 text-suave">
        Las copias se crean cada noche y el servidor guarda sólo las de los últimos 14 días. Si pasan {{ d.dias_recordatorio }} días sin descargar,
        se avisa por correo a los Superadministradores. Cada archivo va cifrado: para abrirlo hace falta RESPALDO_CLAVE, que se guarda aparte.
      </p>
    </div>

    <section>
      <h2 class="mb-2 font-semibold">En el servidor</h2>
      <PcEmptyState v-if="!d.archivos.length" icono="cloud_off" titulo="No hay respaldos en el servidor">
        <p class="text-sm text-suave">Revise que la tarea programada de docker/respaldo.sh esté activa (ver docs/despliegue.md).</p>
      </PcEmptyState>
      <ul v-else class="divide-y divide-borde rounded-2xl border border-borde bg-superficie text-sm">
        <li v-for="(a, i) in d.archivos" :key="a.archivo" class="flex flex-wrap items-center gap-3 p-3">
          <PcIcono nombre="inventory_2" class="text-acento" />
          <span class="min-w-0 flex-1"><b>{{ fechaHora(a.fecha) }}</b><span v-if="i === 0" class="text-suave"> · el más reciente</span>
            <span class="block text-xs break-all text-suave">{{ a.archivo }} · {{ tamano(a.tamano) }}</span></span>
          <span v-if="enApp" class="text-xs text-suave">Descárgalo desde una computadora</span>
          <a v-else :href="`/api/empresa/respaldos/${a.archivo}`" download class="inline-flex min-h-11 items-center gap-2 rounded-xl px-4 font-semibold"
             :class="i === 0 ? 'bg-acento text-sobre-acento hover:bg-acento-fuerte' : 'border border-borde hover:bg-hover'" @click="alDescargar">
            <PcIcono nombre="download" :tamano="18" />Descargar
          </a>
        </li>
      </ul>
    </section>

    <section>
      <h2 class="mb-2 font-semibold">Descargas</h2>
      <p v-if="!d.descargas.length" class="text-sm text-suave">Ninguna todavía.</p>
      <ul v-else class="space-y-1 text-sm">
        <li v-for="(x, i) in d.descargas" :key="i">{{ fechaHora(x.fecha) }} · {{ x.por }}<span class="text-suave"> · {{ x.archivo }}</span></li>
      </ul>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { api } from '@/services/api';
import { esApp } from '@/services/base';
import { useCarga } from '@/composables/useCarga';

const { ejecutar } = useCarga();
// Un respaldo pesa demasiado para bajarlo al teléfono por la app: se descarga desde una computadora.
const enApp = esApp();
const d = ref(null);
const atrasado = computed(() => d.value && d.value.dias_sin_descargar >= d.value.dias_recordatorio);
const fechaHora = (x) => new Date(x).toLocaleString('es-BO', { dateStyle: 'medium', timeStyle: 'short' });
const tamano = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

const cargar = () => ejecutar(async () => { d.value = await api.get('/empresa/respaldos'); });
// La descarga la hace el navegador directamente; al rato se actualiza la lista con la descarga registrada.
const alDescargar = () => setTimeout(cargar, 2500);

onMounted(cargar);
</script>
