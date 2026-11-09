// Lo que cada persona guarda en su dispositivo para usar durante el viaje sin internet. Sólo se guarda si lo pide, va
// cifrado con un PIN de 6 dígitos que elige la persona (incluye fichas médicas), se borra al cerrar sesión y deja de
// estar disponible una semana después del regreso. Tras 5 PIN equivocados se borra.
//
// Cifrado: AES-GCM de 256 bits con una clave derivada del PIN (PBKDF2, SHA-256, 310.000 vueltas). Fuera del cifrado sólo
// quedan la fecha de guardado y la de vencimiento. La clave queda en memoria mientras la página esté abierta, para
// actualizar sin volver a pedir el PIN.
const CLAVE = 'pc-viajes-sin-conexion';
const CLAVE_INTENTOS = 'pc-viajes-sin-conexion-intentos';
const DIAS_DESPUES_DEL_REGRESO = 7;
const VUELTAS = 310000;
const INTENTOS = 5;
export const LARGO_PIN = 6;

let claveEnMemoria = null; // { clave: CryptoKey, sal: string }

// Por partes: una lista de emergencia grande pasa el límite de argumentos de una sola llamada.
const b64 = (bytes) => {
  const u = new Uint8Array(bytes);
  let texto = '';
  for (let i = 0; i < u.length; i += 0x8000) texto += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(texto);
};
const deB64 = (texto) => Uint8Array.from(atob(texto), (c) => c.charCodeAt(0));

const leerCrudo = () => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) ?? 'null');
  } catch {
    return null;
  }
};

const limiteDe = (fechaRegreso) => {
  const limite = new Date(`${String(fechaRegreso).slice(0, 10)}T23:59:59`);
  limite.setDate(limite.getDate() + DIAS_DESPUES_DEL_REGRESO);
  return limite;
};
const vigente = (v) => limiteDe(v.fecha_regreso) >= new Date();

const derivar = async (pin, sal) => {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: sal, iterations: VUELTAS, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
};

const descifrar = async (d, clave) => {
  const texto = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(d.iv) }, clave, deB64(d.datos));
  return JSON.parse(new TextDecoder().decode(texto));
};

export const borrarViajes = () => {
  claveEnMemoria = null;
  try {
    localStorage.removeItem(CLAVE);
    localStorage.removeItem(CLAVE_INTENTOS);
  } catch { /* sin almacenamiento no hay nada que borrar */ }
};

// Lo que se ve sin abrir: si hay algo guardado y cuándo. Lo guardado antes sin cifrar se borra.
export const resumenGuardado = () => {
  const d = leerCrudo();
  if (!d) return null;
  if (d.version !== 2 || (d.vence && new Date(d.vence) < new Date())) {
    borrarViajes();
    return null;
  }
  return { guardado: d.guardado, intentosRestantes: INTENTOS - Number(localStorage.getItem(CLAVE_INTENTOS) ?? 0) };
};

export const estaAbierto = () => Boolean(claveEnMemoria && resumenGuardado());

// Abre lo guardado con el PIN. Un PIN equivocado cuenta; al quinto se borra todo.
export const abrirViajes = async (pin) => {
  const d = leerCrudo();
  if (!resumenGuardado()) throw new Error('No hay nada guardado en este dispositivo');
  const clave = await derivar(pin, deB64(d.sal));
  try {
    const datos = await descifrar(d, clave);
    localStorage.removeItem(CLAVE_INTENTOS);
    claveEnMemoria = { clave, sal: d.sal };
    return { guardado: d.guardado, viajes: datos.viajes.filter(vigente) };
  } catch {
    const fallidos = Number(localStorage.getItem(CLAVE_INTENTOS) ?? 0) + 1;
    if (fallidos >= INTENTOS) {
      borrarViajes();
      throw new Error('PIN equivocado demasiadas veces: se borró lo guardado. Con internet, guárdalo de nuevo.');
    }
    localStorage.setItem(CLAVE_INTENTOS, String(fallidos));
    throw new Error(`PIN equivocado. Te quedan ${INTENTOS - fallidos} intento(s).`);
  }
};

const cifrarYGuardar = async ({ clave, sal }, viajes) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const datos = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, clave, new TextEncoder().encode(JSON.stringify({ viajes })));
  const vence = viajes.length ? new Date(Math.max(...viajes.map((v) => limiteDe(v.fecha_regreso).getTime()))).toISOString() : null;
  const d = { version: 2, guardado: new Date().toISOString(), vence, sal, iv: b64(iv), datos: b64(datos) };
  localStorage.setItem(CLAVE, JSON.stringify(d));
  return d;
};

// Guarda los viajes de un lugar y conserva los de otros lugares. Con un PIN nuevo se cifra todo con él; sin PIN, usa el
// que ya está abierto en esta página.
export const guardarViajes = async (idParroquia, organiza, viajes, pin = null) => {
  let actual = claveEnMemoria;
  let otros = [];
  if (pin) {
    const d = leerCrudo();
    // Si lo guardado antes se abre con este PIN, se conservan los viajes de otros lugares; si no, se reemplaza.
    if (d?.version === 2) {
      try {
        const clave = await derivar(pin, deB64(d.sal));
        otros = (await descifrar(d, clave)).viajes;
        actual = { clave, sal: d.sal };
      } catch {
        actual = null;
      }
    }
    if (!actual) {
      const sal = crypto.getRandomValues(new Uint8Array(16));
      actual = { clave: await derivar(pin, sal), sal: b64(sal) };
    }
  } else {
    if (!estaAbierto()) throw new Error('Escribe tu PIN para guardar');
    otros = (await descifrar(leerCrudo(), actual.clave)).viajes;
  }
  const todos = [...otros.filter((v) => v.id_parroquia !== idParroquia && vigente(v)), ...viajes.map((v) => ({ ...v, id_parroquia: idParroquia, organiza }))];
  const d = await cifrarYGuardar(actual, todos);
  claveEnMemoria = actual;
  localStorage.removeItem(CLAVE_INTENTOS);
  return { guardado: d.guardado };
};
