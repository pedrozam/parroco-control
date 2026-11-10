import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { api } from '@/services/api';
import { borrarViajes } from '@/services/sinConexion';

const CLAVE_PARROQUIA = 'pc-parroquia';

const leerParroquia = () => {
  try {
    return Number(sessionStorage.getItem(CLAVE_PARROQUIA)) || null;
  } catch {
    return null;
  }
};

const guardarParroquia = (id) => {
  try {
    if (id) sessionStorage.setItem(CLAVE_PARROQUIA, String(id));
    else sessionStorage.removeItem(CLAVE_PARROQUIA);
  } catch {
    // Sin almacenamiento, la parroquia dura lo que dure la página.
  }
};

export const useSesion = defineStore('sesion', () => {
  const usuario = ref(null);
  const parroquias = ref([]);
  const esEmpresa = ref(false);
  const debeCambiarPassword = ref(false);
  const confidencialidadPendiente = ref(false);
  const idParroquia = ref(leerParroquia());
  const cargada = ref(false);
  const sinRed = ref(false);
  const menu = ref([]);
  const accesos = ref([]);
  const avisoSuscripcion = ref(null);
  const entregasRecibidas = ref(0);
  const tareas = ref([]);
  const servicios = ref([]);
  const avisos = ref([]);

  const parroquia = computed(() => parroquias.value.find((p) => p.id_parroquia === idParroquia.value) ?? null);
  // Un movimiento es el lugar de trabajo de su gente, sin parroquia de por medio: cambia cómo se le habla.
  const esMovimiento = computed(() => parroquia.value?.tipo === 'MOVIMIENTO');

  const aplicar = (datos) => {
    usuario.value = datos.usuario;
    parroquias.value = datos.parroquias;
    esEmpresa.value = datos.esEmpresa;
    debeCambiarPassword.value = datos.debeCambiarPassword;
    confidencialidadPendiente.value = Boolean(datos.confidencialidadPendiente);
    if (idParroquia.value && !parroquia.value) elegirParroquia(null);
    if (!idParroquia.value && !esEmpresa.value && parroquias.value.length === 1) elegirParroquia(parroquias.value[0].id_parroquia);
    cargada.value = true;
  };

  const cargar = async () => {
    if (cargada.value) return;
    try {
      aplicar(await api.get('/auth/sesion'));
    } catch (e) {
      // Sin red no se sabe si hay sesión: es distinto de no tenerla.
      sinRed.value = e.estado === 0;
      cargada.value = true;
    }
  };

  // Las parroquias pueden cambiar durante la sesión, por ejemplo cuando a un operador le asignan un trabajo.
  const recargar = async () => aplicar(await api.get('/auth/sesion'));

  // Si la cuenta tiene verificación en dos pasos, todavía no hay sesión: devuelve lo que falta para el segundo paso.
  const resolverIngreso = (datos) => {
    if (datos.requiereCodigo) return datos;
    aplicar(datos);
    return null;
  };
  const ingresar = async (correo, password) => resolverIngreso(await api.post('/auth/login', { correo, password }));
  const ingresarConGoogle = async (codigo, estado) => resolverIngreso(await api.post('/auth/google', { codigo, estado }));
  const confirmarCodigo = async (desafio, codigo) => aplicar(await api.post('/auth/login/codigo', { desafio, codigo }));

  const limpiar = () => {
    usuario.value = null;
    parroquias.value = [];
    esEmpresa.value = false;
    menu.value = [];
    accesos.value = [];
    avisoSuscripcion.value = null;
    entregasRecibidas.value = 0;
    tareas.value = [];
    servicios.value = [];
    avisos.value = [];
    elegirParroquia(null);
  };

  const salir = async () => {
    await api.post('/auth/logout').catch(() => {});
    borrarViajes();
    limpiar();
  };

  const expirar = () => {
    limpiar();
    window.location.assign('/login');
  };

  function elegirParroquia(id) {
    idParroquia.value = id;
    guardarParroquia(id);
  }

  const cargarInicio = async () => {
    const datos = await api.get('/inicio');
    menu.value = datos.menu;
    accesos.value = datos.accesos;
    avisoSuscripcion.value = datos.suscripcion ?? null;
    entregasRecibidas.value = datos.entregas ?? 0;
    tareas.value = datos.tareas ?? [];
    servicios.value = datos.servicios ?? [];
    avisos.value = datos.avisos ?? [];
  };

  return {
    sinRed, usuario, parroquias, esEmpresa, debeCambiarPassword, confidencialidadPendiente, idParroquia, parroquia, esMovimiento, cargada, menu, accesos, avisoSuscripcion, entregasRecibidas, tareas, servicios, avisos,
    cargar, recargar, ingresar, ingresarConGoogle, confirmarCodigo, salir, expirar, elegirParroquia, cargarInicio,
  };
});
