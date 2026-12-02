import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useSesion } from '@/stores/sesion';

// Módulos del menú: cada grupo de nivel superior es un módulo de los que ofrece el sistema (Sacramentos, Misas e
// intenciones, Clero, Contabilidad...). Un módulo puede tener secciones (Contabilidad: caja y cobros, movimientos...).
// Quien tiene varios elige en cuál trabaja y el menú, la barra y el Inicio muestran sólo lo de ese módulo, más lo
// general (Inicio, Configuración, Ayuda), que va en todos. El módulo elegido se recuerda en este equipo por usuario y
// lugar; al abrir una página de otro módulo (por ejemplo, el enlace «agregar» hacia otro módulo), el sistema pasa a ese
// módulo para que el logotipo siempre diga dónde está.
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
export const rutaBase = (ruta) => String(ruta ?? '').split('?')[0];

// Compartido entre el menú y el Inicio.
const elegido = ref(null);
let claveCargada = null;

export const useModulos = () => {
  const sesion = useSesion();
  const route = useRoute();

  // En la administración del sistema, la contabilidad de la empresa va como enlace directo antes de Ayuda.
  const menu = computed(() => {
    if (sesion.idParroquia || !sesion.parroquias.some((p) => p.tipo === 'EMPRESA')) return sesion.menu;
    const contabilidad = { nro_menu: -1, nro_menu_padre: null, nombre: 'Contabilidad', ruta: '/contabilidad-empresa', icono: 'account_balance' };
    return [...sesion.menu, contabilidad];
  });

  // Grupo con sus opciones directas y sus secciones; hijos son todas las opciones con ruta.
  const armar = (g) => {
    const directos = menu.value.filter((h) => h.nro_menu_padre === g.nro_menu);
    const opciones = directos.filter((h) => h.ruta);
    const secciones = directos.filter((h) => !h.ruta)
      .map((s) => ({ ...s, hijos: menu.value.filter((h) => h.nro_menu_padre === s.nro_menu && h.ruta) }))
      .filter((s) => s.hijos.length);
    return { ...g, opciones, secciones, hijos: [...opciones, ...secciones.flatMap((s) => s.hijos)] };
  };
  const generales = computed(() => new Set(sesion.generales ?? []));
  const raices = computed(() => menu.value.filter((m) => !m.nro_menu_padre && !m.ruta).map(armar).filter((m) => m.hijos.length));
  const modulos = computed(() => raices.value.filter((m) => !generales.value.has(m.nro_menu)));
  // Lo general: enlaces sueltos de nivel superior y los grupos generales (Configuración, Ayuda).
  const sueltos = computed(() => menu.value.filter((m) => !m.nro_menu_padre && m.ruta));
  const ayuda = computed(() => raices.value.filter((m) => generales.value.has(m.nro_menu)));
  const opcionesGenerales = computed(() => [...sueltos.value, ...ayuda.value.flatMap((g) => g.hijos)]);

  const clave = computed(() => `pc-modulo-${sesion.usuario?.id ?? 'x'}-${sesion.idParroquia ?? 'empresa'}`);
  if (claveCargada !== clave.value) { claveCargada = clave.value; elegido.value = leer(clave.value); }
  watch(clave, (k) => { if (claveCargada !== k) { claveCargada = k; elegido.value = leer(k); } });

  const actual = computed(() => modulos.value.find((m) => m.nro_menu === elegido.value) ?? (modulos.value.length === 1 ? modulos.value[0] : null));
  const varios = computed(() => modulos.value.length > 1);
  const debeElegir = computed(() => varios.value && !actual.value);

  const elegir = (nro) => {
    elegido.value = nro;
    guardar(clave.value, nro);
  };

  // Módulo al que pertenece una ruta (o null si es general o de ninguno).
  const moduloDe = (ruta) => {
    const r = rutaBase(ruta);
    const es = (m) => rutaBase(m.ruta) === r;
    if (opcionesGenerales.value.some(es)) return null;
    return modulos.value.find((m) => m.hijos.some(es)) ?? null;
  };

  // Una página de otro módulo cambia el módulo; una general o del mismo, no.
  watch([() => route.path, modulos], ([ruta]) => {
    if (!modulos.value.length || actual.value?.hijos.some((m) => rutaBase(m.ruta) === ruta)) return;
    const otro = moduloDe(ruta);
    if (otro) elegir(otro.nro_menu);
  }, { immediate: true });

  const area = computed(() => actual.value?.nro_menu ?? 0);
  // Lo que se puede poner en la barra de este módulo.
  const disponibles = computed(() => [...(actual.value?.hijos ?? []), ...opcionesGenerales.value]);
  const rapidos = computed(() => {
    const propios = (sesion.barra?.[area.value] ?? []).map((n) => disponibles.value.find((m) => m.nro_menu === n)).filter(Boolean);
    if (propios.length) return propios.slice(0, MAXIMO_RAPIDOS);
    const inicio = sueltos.value.find((m) => m.ruta === '/inicio');
    const delModulo = actual.value ? actual.value.hijos : menu.value.filter((m) => m.ruta && m.ruta !== '/inicio');
    return [...(inicio ? [inicio] : []), ...delModulo].slice(0, MAXIMO_RAPIDOS);
  });

  return { menu, modulos, actual, varios, debeElegir, elegir, moduloDe, sueltos, ayuda, area, disponibles, rapidos, MAXIMO_RAPIDOS };
};
