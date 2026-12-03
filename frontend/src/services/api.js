import { useSesion } from '@/stores/sesion';
import { useVisor } from '@/stores/visor';
import { esApp, urlApi } from '@/services/base';
import { revisarMantenimiento } from '@/services/mantenimiento';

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
    respuesta = await fetch(urlApi(ruta), {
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
    revisarMantenimiento(respuesta.status, datos);
    if (respuesta.status === 401 && !ruta.startsWith('/auth/')) sesion.expirar();
    // Se publicó un acuerdo de confidencialidad mientras trabajaba: lo acepta antes de seguir.
    if (respuesta.status === 428) {
      sesion.confidencialidadPendiente = true;
      window.location.assign('/confidencialidad');
    }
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
  revisarMantenimiento(respuesta.status, datos);
  throw new ErrorApi(respuesta.status, datos.mensaje ?? 'Ocurrió un error inesperado');
};

// Nombre que el servidor le dio al archivo, si lo indicó.
const nombreDe = (respuesta) => {
  const d = respuesta.headers.get('Content-Disposition') ?? '';
  const m = d.match(/filename\*=UTF-8''([^;]+)/i) ?? d.match(/filename="?([^";]+)"?/i);
  try { return m ? decodeURIComponent(m[1]) : undefined; } catch { return m?.[1]; }
};

// Los archivos se ven dentro del sistema, en el visor, y no en otra pestaña.
const abrir = async (respuesta) => useVisor().mostrarBlob(await blob(respuesta), nombreDe(respuesta));

export const verBlob = (b, nombre) => useVisor().mostrarBlob(b, nombre);
export const verUrl = (url, tipo, nombre) => useVisor().mostrar({ url, tipo, nombre });

// Los archivos requieren los encabezados de sesión, por eso no se abren con un enlace directo.
export const urlArchivo = async (ruta) => URL.createObjectURL(await blob(await fetch(urlApi(ruta), { headers: encabezados() })));

export const abrirArchivo = async (ruta) => abrir(await fetch(urlApi(ruta), { headers: encabezados() }));

export const abrirArchivoPost = async (ruta, cuerpo) => abrir(await fetch(urlApi(ruta), {
  method: 'POST', headers: { ...encabezados(), 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
}));

// En la app de Android la descarga del navegador no funciona: se guarda en Documentos/Parroco Control y se ofrece abrirlo
// o enviarlo (WhatsApp, Drive, correo).
export const guardarBlob = async (b, nombre) => {
  if (esApp()) {
    const { guardarYCompartir } = await import('@/services/archivosApp');
    return guardarYCompartir(b, nombre);
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(b), download: nombre });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

// Descarga lo que la API genera con lo que se le manda (por ejemplo, el Excel de las estadísticas).
export const descargarPost = async (ruta, cuerpo, nombre) => guardarBlob(await blob(await fetch(urlApi(ruta), {
  method: 'POST', headers: { ...encabezados(), 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
})), nombre);

export const descargarArchivo = async (ruta, nombre) => guardarBlob(await blob(await fetch(urlApi(ruta), { headers: encabezados() })), nombre);

// Guarda el archivo y devuelve el valor de un encabezado de la respuesta.
export const descargarConEncabezado = async (ruta, nombre, encabezado) => {
  const respuesta = await fetch(urlApi(ruta), { headers: encabezados() });
  await guardarBlob(await blob(respuesta), nombre);
  return respuesta.headers.get(encabezado);
};

export const subirArchivo = async (ruta, archivo, { tipo = archivo.type, headers = {} } = {}) => {
  const respuesta = await fetch(urlApi(ruta), { method: 'POST', headers: { ...encabezados(), ...headers, 'Content-Type': tipo }, body: archivo });
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) {
    revisarMantenimiento(respuesta.status, datos);
    throw new ErrorApi(respuesta.status, datos.mensaje ?? 'No se pudo subir el archivo');
  }
  return datos;
};

// Subida de un archivo grande (un video) con el avance en porcentaje. fetch no informa el avance de lo que envía.
export const subirConAvance = (ruta, archivo, { parametros = {}, alAvanzar = () => {} } = {}) => new Promise((resolver, rechazar) => {
  const consulta = new URLSearchParams(Object.entries(parametros).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => [k, String(v)]));
  const xhr = new XMLHttpRequest();
  xhr.open('POST', `${urlApi(ruta)}${consulta.size ? `?${consulta}` : ''}`);
  for (const [k, v] of Object.entries(encabezados())) xhr.setRequestHeader(k, v);
  xhr.setRequestHeader('Content-Type', archivo.type || 'application/octet-stream');
  xhr.upload.onprogress = (e) => { if (e.lengthComputable) alAvanzar(Math.min(100, Math.round((e.loaded / e.total) * 100))); };
  xhr.onload = () => {
    let datos = {};
    try { datos = JSON.parse(xhr.responseText); } catch { /* respuesta sin JSON, por ejemplo del nginx */ }
    if (xhr.status >= 200 && xhr.status < 300) return resolver(datos);
    revisarMantenimiento(xhr.status, datos);
    rechazar(new ErrorApi(xhr.status, datos.mensaje ?? (xhr.status === 413 ? 'El archivo es demasiado grande para el servidor' : 'No se pudo subir el archivo')));
  };
  xhr.onerror = () => rechazar(new ErrorApi(0, 'No hay conexión con el servidor'));
  xhr.send(archivo);
});

export const api = {
  get: (ruta) => pedir('GET', ruta),
  post: (ruta, cuerpo = {}) => pedir('POST', ruta, cuerpo),
};
