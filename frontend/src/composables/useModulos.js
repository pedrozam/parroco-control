import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useSesion } from '@/stores/sesion';

// Módulos del menú: cada grupo de nivel superior (Sacramentos, Misas, Cobros...) es un módulo de trabajo. Quien tiene
// varios elige en cuál trabaja y el menú muestra sólo sus opciones, más lo general (Inicio, Feligreses, Ayuda), que va
// en todos. El módulo elegido se recuerda en este equipo por usuario y lugar; al abrir una página de otro módulo (por
// ejemplo desde el Inicio), el sistema pasa a ese módulo para que el logotipo siempre diga dónde está.
const MAXIMO_RAPIDOS = 5;

const leer = (clave) => {
  try { return Number(localStorage.getItem(clave)) || null; } catch { return null; }
};
const guardar = (clave, valor) => {
  try {
    if (valor) localStorage.setItem(clave, String(valor));
    else localStorage.removeItem(clave);
  } catch { /* sin almacenamiento, dura lo que dure la página */ }
};

// Ruta sin consulta, para comparar opciones como /parroquia/pagina?ver=solicitudes.
const base = (ruta) => String(ruta ?? '').split('?')[0];

export const useModulos = (menu) => {
  const sesion = useSesion();
  const route = useRoute();

  const generales = computed(() => new Set(sesion.generales ?? []));
  const modulos = computed(() => menu.value
    .filter((m) => !m.nro_menu_padre && !m.ruta && !generales.value.has(m.nro_menu))
    .map((m) => ({ ...m, hijos: menu.value.filter((h) => h.nro_menu_padre === m.nro_menu && h.ruta) }))
    .filter((m) => m.hijos.length));
  // Lo general: enlaces sueltos de nivel superior y las opciones de los grupos generales.
  const sueltos = computed(() => menu.value.filter((m) => !m.nro_menu_padre && m.ruta));
  const ayuda = computed(() => menu.value
    .filter((m) => !m.nro_menu_padre && !m.ruta && generales.value.has(m.nro_menu))
    .map((m) => ({ ...m, hijos: menu.value.filter((h) => h.nro_menu_padre === m.nro_menu && h.ruta) }))
    .filter((m) => m.hijos.length));
  const opcionesGenerales = computed(() => [...sueltos.value, ...ayuda.value.flatMap((g) => g.hijos)]);

  const clave = computed(() => `pc-modulo-${sesion.usuario?.id ?? 'x'}-${sesion.idParroquia ?? 'empresa'}`);
  const elegido = ref(leer(clave.value));
  watch(clave, (k) => { elegido.value = leer(k); });

  const actual = computed(() => modulos.value.find((m) => m.nro_menu === elegido.value) ?? (modulos.value.length === 1 ? modulos.value[0] : null));
  const varios = computed(() => modulos.value.length > 1);
  const debeElegir = computed(() => varios.value && !actual.value);

  const elegir = (nro) => {
    elegido.value = nro;
    guardar(clave.value, nro);
  };

  // Una página de otro módulo cambia el módulo; una general o del mismo, no.
  watch([() => route.path, modulos], ([ruta]) => {
    if (!modulos.value.length) return;
    const es = (m) => base(m.ruta) === ruta;
    if (actual.value?.hijos.some(es) || opcionesGenerales.value.some(es)) return;
    const otro = modulos.value.find((m) => m.hijos.some(es));
    if (otro) elegir(otro.nro_menu);
  }, { immediate: true });

  const area = computed(() => actual.value?.nro_menu ?? 0);
  // Lo que se puede poner en la barra de este módulo.
  const disponibles = computed(() => [...(actual.value?.hijos ?? []), ...opcionesGenerales.value]);
  const rapidos = computed(() => {
    const propios = (sesion.barra?.[area.value] ?? []).map((n) => disponibles.value.find((m) => m.nro_menu === n)).filter(Boolean);
    if (propios.length) return propios.slice(0, MAXIMO_RAPIDOS);
    const inicio = sueltos.value.find((m) => m.ruta === '/inicio');
    const propiosDelModulo = actual.value ? actual.value.hijos : menu.value.filter((m) => m.ruta && m.ruta !== '/inicio');
    return [...(inicio ? [inicio] : []), ...propiosDelModulo].slice(0, MAXIMO_RAPIDOS);
  });
  const personalizada = computed(() => Boolean(sesion.barra?.[area.value]?.length));

  return { modulos, actual, varios, debeElegir, elegir, sueltos, ayuda, area, disponibles, rapidos, personalizada, MAXIMO_RAPIDOS };
};
