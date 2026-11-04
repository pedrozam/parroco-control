import { useSesion } from '@/stores/sesion';

export class ErrorApi extends Error {
  constructor(estado, mensaje) {
    super(mensaje);
    this.estado = estado;
  }
}

const pedir = async (metodo, ruta, cuerpo) => {
  const sesion = useSesion();
  const headers = { 'X-Requested-With': 'parroco-control' };
  if (sesion.idParroquia) headers['X-Parroquia'] = String(sesion.idParroquia);
  if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';

  let respuesta;
  try {
    respuesta = await fetch(`/api${ruta}`, {
      method: metodo,
      headers,
      credentials: 'same-origin',
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  } catch {
    throw new ErrorApi(0, 'No hay conexión con el servidor');
  }
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) {
    if (respuesta.status === 401 && !ruta.startsWith('/auth/')) sesion.expirar();
    throw new ErrorApi(respuesta.status, datos.mensaje ?? 'Ocurrió un error inesperado');
  }
  return datos;
};

const encabezados = () => {
  const sesion = useSesion();
  return { 'X-Requested-With': 'parroco-control', ...(sesion.idParroquia ? { 'X-Parroquia': String(sesion.idParroquia) } : {}) };
};

const blob = async (respuesta) => {
  if (respuesta.ok) return respuesta.blob();
  const datos = await respuesta.json().catch(() => ({}));
  throw new ErrorApi(respuesta.status, datos.mensaje ?? 'Ocurrió un error inesperado');
};

const abrir = (b) => window.open(URL.createObjectURL(b), '_blank');

// Los archivos requieren los encabezados de sesión, por eso no se abren con un enlace directo.
export const urlArchivo = async (ruta) => URL.createObjectURL(await blob(await fetch(`/api${ruta}`, { headers: encabezados() })));

export const abrirArchivo = async (ruta) => abrir(await blob(await fetch(`/api${ruta}`, { headers: encabezados() })));

export const abrirArchivoPost = async (ruta, cuerpo) => abrir(await blob(await fetch(`/api${ruta}`, {
  method: 'POST', headers: { ...encabezados(), 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
})));

export const guardarBlob = (b, nombre) => {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(b), download: nombre });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

export const descargarArchivo = async (ruta, nombre) => guardarBlob(await blob(await fetch(`/api${ruta}`, { headers: encabezados() })), nombre);

// Guarda el archivo y devuelve el valor de un encabezado de la respuesta.
export const descargarConEncabezado = async (ruta, nombre, encabezado) => {
  const respuesta = await fetch(`/api${ruta}`, { headers: encabezados() });
  guardarBlob(await blob(respuesta), nombre);
  return respuesta.headers.get(encabezado);
};

export const subirArchivo = async (ruta, archivo, { tipo = archivo.type, headers = {} } = {}) => {
  const respuesta = await fetch(`/api${ruta}`, { method: 'POST', headers: { ...encabezados(), ...headers, 'Content-Type': tipo }, body: archivo });
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw new ErrorApi(respuesta.status, datos.mensaje ?? 'No se pudo subir el archivo');
  return datos;
};

export const api = {
  get: (ruta) => pedir('GET', ruta),
  post: (ruta, cuerpo = {}) => pedir('POST', ruta, cuerpo),
};
