// Firma y verificación de las licencias de las instalaciones locales (Ed25519).
// Formato: base64url(JSON del contenido) + "." + base64url(firma). Cambiar un solo carácter invalida la firma.
import { createPrivateKey, createPublicKey, randomBytes, sign, verify } from 'node:crypto';
import { LICENCIA_CLAVE_PUBLICA } from '../config/licencia.js';

const b64 = (b) => Buffer.from(b).toString('base64url');

export const firmarLicencia = (contenido, clavePrivada) => {
  if (!clavePrivada) throw new Error('Este servidor no tiene la clave para firmar licencias (LICENCIA_CLAVE_PRIVADA)');
  const datos = b64(JSON.stringify(contenido));
  const firma = sign(null, Buffer.from(datos), createPrivateKey(clavePrivada));
  return `${datos}.${b64(firma)}`;
};

// Devuelve el contenido si la firma es válida; si no, lanza un error con un mensaje para la persona.
export const verificarLicencia = (texto, clavePublica = LICENCIA_CLAVE_PUBLICA) => {
  const limpio = String(texto ?? '').replace(/\s+/g, '');
  const [datos, firma, sobra] = limpio.split('.');
  if (!datos || !firma || sobra !== undefined) throw new Error('El texto no es una licencia de Párroco Control');
  let valida = false;
  try {
    valida = verify(null, Buffer.from(datos), createPublicKey(clavePublica), Buffer.from(firma, 'base64url'));
  } catch {
    valida = false;
  }
  if (!valida) throw new Error('La licencia no es válida: no la emitió Párroco Control o fue modificada');
  const contenido = JSON.parse(Buffer.from(datos, 'base64url').toString('utf8'));
  if (contenido.v !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(contenido.vigente_hasta ?? '')) throw new Error('La licencia no tiene el formato esperado');
  return { contenido, texto: limpio };
};

// Código que identifica una instalación: lo da la parroquia para que la licencia sirva sólo ahí.
export const nuevoCodigoInstalacion = () => {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = randomBytes(12);
  const c = [...b].map((x) => letras[x % letras.length]).join('');
  return `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8, 12)}`;
};

export const CODIGO_INSTALACION = /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/;

// Estado de una licencia en una fecha: vigente, vencida o de otra instalación. La hora se compara con la última vista
// para notar un reloj atrasado a propósito.
export const evaluarLicencia = ({ contenido }, { codigo, hoy, ultimaHora, ahora = new Date() }) => {
  if (contenido.codigo_instalacion !== codigo) return { vigente: false, motivo: 'La licencia es de otra instalación' };
  if (ultimaHora && ahora.getTime() < new Date(ultimaHora).getTime() - 60 * 60 * 1000) {
    return { vigente: false, motivo: 'La fecha del servidor está atrasada: corríjala para seguir registrando' };
  }
  if (hoy > contenido.vigente_hasta) return { vigente: false, motivo: `La licencia venció el ${contenido.vigente_hasta.split('-').reverse().join('/')}` };
  return { vigente: true, motivo: null };
};
