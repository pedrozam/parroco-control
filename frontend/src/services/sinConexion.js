// Lo que cada persona guarda en su dispositivo para usar durante el viaje sin internet. Sólo se guarda si lo pide, se
// borra al cerrar sesión y deja de estar disponible una semana después del regreso.
const CLAVE = 'pc-viajes-sin-conexion';
const DIAS_DESPUES_DEL_REGRESO = 7;

const vigente = (v) => {
  const limite = new Date(`${String(v.fecha_regreso).slice(0, 10)}T23:59:59`);
  limite.setDate(limite.getDate() + DIAS_DESPUES_DEL_REGRESO);
  return limite >= new Date();
};

export const leerViajes = () => {
  try {
    const d = JSON.parse(localStorage.getItem(CLAVE) ?? 'null');
    return d ? { ...d, viajes: d.viajes.filter(vigente) } : null;
  } catch {
    return null;
  }
};

// Los viajes de otra parroquia o movimiento que ya estaban guardados se conservan.
export const guardarViajes = (idParroquia, organiza, viajes) => {
  const antes = leerViajes();
  const otros = (antes?.viajes ?? []).filter((v) => v.id_parroquia !== idParroquia);
  const d = { guardado: new Date().toISOString(), viajes: [...otros, ...viajes.map((v) => ({ ...v, id_parroquia: idParroquia, organiza }))] };
  localStorage.setItem(CLAVE, JSON.stringify(d));
  return d;
};

export const borrarViajes = () => {
  try { localStorage.removeItem(CLAVE); } catch { /* sin almacenamiento no hay nada que borrar */ }
};
