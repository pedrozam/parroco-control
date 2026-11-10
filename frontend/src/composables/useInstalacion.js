// ¿Es una instalación local, y cómo está su licencia? Se consulta una vez y se refresca al cargar o renovar.
import { computed, ref } from 'vue';
import { api } from '@/services/api';

const estado = ref(null);
let pedido = null;

export const cargarInstalacion = (forzar = false) => {
  if (!pedido || forzar) {
    pedido = api.get('/licencia-local/estado').then((e) => { estado.value = e; return e; }).catch(() => { estado.value = { local: false, vigente: true }; return estado.value; });
  }
  return pedido;
};

export const useInstalacion = () => {
  cargarInstalacion();
  const dias = computed(() => (estado.value?.vigente_hasta ? Math.ceil((new Date(`${estado.value.vigente_hasta}T23:59:59`) - new Date()) / 86400000) : null));
  // Se avisa si está vencida o si faltan 30 días o menos.
  const aviso = computed(() => {
    const e = estado.value;
    if (!e?.local) return null;
    const fecha = e.vigente_hasta?.split('-').reverse().join('/');
    if (!e.vigente) return { tono: 'peligro', texto: `${e.motivo}: puede consultar, pero no registrar ni cambiar datos.` };
    if (dias.value !== null && dias.value <= 30) return { tono: 'alerta', texto: `La licencia de esta instalación vence el ${fecha}. Renuévela por internet o cargue la nueva.` };
    return null;
  });
  return { estado, dias, aviso, recargar: () => cargarInstalacion(true) };
};
