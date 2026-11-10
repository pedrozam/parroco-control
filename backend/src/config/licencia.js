// Licencias de las instalaciones locales.
// La clave pública viaja dentro del código, no en la base ni en el .env: así nadie extiende la vigencia editando datos o
// configuración de su servidor. Se genera con scripts/generar-claves-licencia.mjs; cambiarla invalida las licencias emitidas.
export const LICENCIA_CLAVE_PUBLICA = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEA6mC1j0vjhS4srWWn8bWXBzP4XcXGP3ef7hkswqmcY/A=
-----END PUBLIC KEY-----
`;

export const licencia = {
  // Instalación en el servidor de la parroquia: la vigencia la da la licencia firmada.
  modoLocal: process.env.MODO_LOCAL === 'true',
  // Sólo en el servidor central: firma las licencias (base64 del PEM).
  clavePrivada: process.env.LICENCIA_CLAVE_PRIVADA ? Buffer.from(process.env.LICENCIA_CLAVE_PRIVADA, 'base64').toString('utf8') : '',
  // A dónde pregunta una instalación local para renovar por internet.
  servidor: process.env.LICENCIA_SERVIDOR || 'https://parrocontrol.pymsystems.com',
};
