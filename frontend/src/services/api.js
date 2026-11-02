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

export const api = {
  get: (ruta) => pedir('GET', ruta),
  post: (ruta, cuerpo = {}) => pedir('POST', ruta, cuerpo),
};
