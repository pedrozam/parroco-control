import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { api } from '@/services/api';
import { useSesion } from '@/stores/sesion';

// Asistente de configuración del párroco. La base dice qué pasos hay y cuáles están hechos (mirando los datos); aquí se
// lleva la guía: la bienvenida, el paso que se está haciendo y la barra que acompaña mientras configura.
// - Al entrar con la configuración incompleta se abre la bienvenida, salvo que haya elegido «Continuaré luego».
// - «Continuaré luego» se guarda en la base: desde entonces sólo se le recuerda, hasta que toque «Continuar configuración».
const CLAVE_GUIA = 'pc-asistente-guia';

const leerGuia = () => {
  try { return JSON.parse(sessionStorage.getItem(CLAVE_GUIA) ?? 'null'); } catch { return null; }
};
const guardarGuia = (v) => {
  try {
    if (v) sessionStorage.setItem(CLAVE_GUIA, JSON.stringify(v));
    else sessionStorage.removeItem(CLAVE_GUIA);
  } catch { /* sin almacenamiento, la guía dura lo que dure la página */ }
};

export const useAsistente = defineStore('asistente', () => {
  const datos = ref(null);
  const bienvenida = ref(false);
  const final = ref(false);
  const guia = ref(leerGuia()); // { parroquia, clave } del paso que se está haciendo
  let mostradoEn = null;

  const pasos = computed(() => datos.value?.pasos ?? []);
  const pendientes = computed(() => pasos.value.filter((p) => !p.hecho));
  const hayPendientes = computed(() => Boolean(datos.value) && pendientes.value.length > 0);
  const paso = computed(() => (guia.value ? pasos.value.find((p) => p.clave === guia.value.clave) ?? null : null));
  const numero = computed(() => (paso.value ? pasos.value.indexOf(paso.value) + 1 : 0));
  const porcentaje = computed(() => (datos.value?.total ? Math.round((datos.value.hechos / datos.value.total) * 100) : 0));

  const cargar = async () => {
    const sesion = useSesion();
    if (!sesion.idParroquia) { datos.value = null; return; }
    datos.value = await api.get('/inicio/asistente').catch(() => null);
    if (guia.value && guia.value.parroquia !== sesion.idParroquia) detener();
    // La bienvenida se abre sola una vez por parroquia y sesión, si falta algo obligatorio y no la pospuso.
    if (datos.value && !datos.value.completo && !datos.value.pospuesto && !guia.value && mostradoEn !== sesion.idParroquia) {
      mostradoEn = sesion.idParroquia;
      bienvenida.value = true;
    }
  };

  const fijarGuia = (clave) => {
    guia.value = clave ? { parroquia: useSesion().idParroquia, clave } : null;
    guardarGuia(guia.value);
  };
  const detener = () => fijarGuia(null);

  // El siguiente paso pendiente después de «desde» (o el primero).
  const siguientePendiente = (desde = null) => {
    const i = desde ? pasos.value.findIndex((p) => p.clave === desde) : -1;
    return pendientes.value.find((p) => pasos.value.indexOf(p) > i) ?? pendientes.value[0] ?? null;
  };

  // Devuelve la ruta a la que hay que ir, o null si ya no queda nada.
  const ir = (p) => {
    if (!p) { detener(); final.value = true; return null; }
    fijarGuia(p.clave);
    bienvenida.value = false;
    return p.ruta;
  };
  const comenzar = (clave = null) => ir(clave ? pasos.value.find((p) => p.clave === clave) : siguientePendiente());
  const saltar = () => ir(siguientePendiente(guia.value?.clave));

  // «Ya lo hice»: se vuelve a mirar en la base. Devuelve { hecho, ruta }.
  const comprobar = async () => {
    await cargar();
    if (!paso.value) return { hecho: true, ruta: ir(siguientePendiente()) };
    if (!paso.value.hecho) return { hecho: false, ruta: null };
    return { hecho: true, ruta: ir(siguientePendiente(paso.value.clave)) };
  };

  const posponer = async () => {
    detener();
    bienvenida.value = false;
    await api.post('/inicio/asistente', { pospuesto: true });
    await cargar();
  };
  const continuar = () => { bienvenida.value = true; };

  return { datos, bienvenida, final, guia, pasos, pendientes, hayPendientes, paso, numero, porcentaje, cargar, comenzar, saltar, comprobar, posponer, continuar, detener };
});
