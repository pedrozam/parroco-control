// Aviso de actualización del servidor. Mientras se actualiza, el nginx del servidor responde a la API con estado 503 y
// { mantenimiento: true, version } (ver docker/mantenimiento). La app instalada (PWA o Android) sigue abierta con lo que
// tiene guardado, así que el aviso lo muestra la propia aplicación (PcMantenimiento) hasta que la API vuelve.
import { reactive } from 'vue';

export const mantenimiento = reactive({ activo: false, version: null });

/** Si la respuesta es el aviso de actualización, lo muestra. Devuelve true en ese caso. */
export const revisarMantenimiento = (estado, datos) => {
  if (estado !== 503 || !datos?.mantenimiento) return false;
  mantenimiento.activo = true;
  if (datos.version) mantenimiento.version = datos.version;
  return true;
};
