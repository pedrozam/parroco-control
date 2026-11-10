<template>
  <PcPageHeader titulo="Ayuda y soporte" descripcion="Sus tickets: le respondemos aquí y por correo">
    <PcBoton v-if="d?.puede_abrir" icono="add" @click="nuevo = true">Nuevo ticket</PcBoton>
  </PcPageHeader>
  <PcAyudaPestanas />

  <PcSkeleton v-if="!d" class="h-48" />
  <template v-else>
    <p v-if="d.titular" class="mb-3 text-sm text-suave">Como titular, ve también los tickets que abrió su personal.</p>
    <p v-if="!d.puede_abrir" class="mb-3 text-sm text-suave">Para pedir ayuda, use el botón de soporte del portal o pida a su párroco o responsable que abra un ticket.</p>
    <PcListaTickets :tickets="d.tickets" base="/ayuda/tickets" vacio="Todavía no abrió tickets" />
  </template>

  <PcTicketRespuesta v-model="nuevo" titulo="Nuevo ticket" etiqueta="Cuéntenos qué pasa" boton="Enviar ticket" :subir="subir" :cargando="cargando"
                     @enviar="crear" @limpiar="Object.assign(form, { id_tema: null, asunto: '' })">
    <PcSelect v-model="form.id_tema" etiqueta="Tema" :opciones="d?.temas ?? []" :buscable="false" requerido />
    <PcInput v-model="form.asunto" etiqueta="Asunto" ayuda="En pocas palabras, por ejemplo: no puedo imprimir un certificado" requerido />
    <div v-if="sugeridos.length" class="rounded-xl border border-acento/40 bg-acento/5 p-3 text-sm">
      <p class="mb-2 font-medium">Quizá esto le ayude:</p>
      <ul class="space-y-1">
        <li v-for="x in sugeridos" :key="x.id">
          <button type="button" class="inline-flex min-h-9 items-center gap-2 text-left text-acento hover:underline" @click="articulo = x.id">
            <PcIcono nombre="menu_book" :tamano="18" />{{ x.titulo }}</button>
        </li>
      </ul>
    </div>
  </PcTicketRespuesta>
  <PcAyudaArticulo v-model="articulo" />
</template>

<script setup>
import { onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, subirArchivo } from '@/services/api';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';

const route = useRoute();
const router = useRouter();
const toasts = useToasts();
const { cargando, ejecutar } = useCarga();
const d = ref(null);
const nuevo = ref(false);
const form = reactive({ id_tema: null, asunto: '' });
const sugeridos = ref([]);
const articulo = ref(null);

const subir = (a) => subirArchivo(`/soporte/adjuntos?nombre=${encodeURIComponent(a.name)}`, a, { tipo: 'application/octet-stream' });

// Antes de enviar, se ofrecen los artículos que se parecen al asunto.
let espera;
watch(() => form.asunto, (v) => {
  clearTimeout(espera);
  if (v.trim().length < 5) { sugeridos.value = []; return; }
  espera = setTimeout(async () => { sugeridos.value = (await api.get(`/ayuda/articulos?texto=${encodeURIComponent(v)}`).catch(() => [])).slice(0, 3); }, 500);
});

const crear = (datos) => ejecutar(async () => {
  const r = await api.post('/soporte/tickets', { ...datos, ...form, transaccion: 'CREAR_TICKET' });
  toasts.exito(r.mensaje);
  nuevo.value = false;
  router.push(`/ayuda/tickets/${r.id}`);
});

onMounted(async () => {
  d.value = await api.get('/soporte/tickets');
  if (route.query.nuevo && d.value.puede_abrir) nuevo.value = true;
});
</script>
