import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

// Cambia la clave maestra: vuelve a cifrar con la nueva todo lo que la usa, en una sola transacción.
// - Las claves de cada parroquia (parroquia.parroquia_claves): se descifran con la vieja y se cifran con la nueva dentro de
//   la base, así nunca salen de PostgreSQL. Los datos de las personas no cambian: siguen cifrados con la clave de su
//   parroquia, que es la misma.
// - Los permisos de Google Calendar (pastoral.google_conexiones), cifrados en Node con una clave derivada de la maestra.
// Si algo no se puede descifrar con la vieja, no cambia nada.
const OPCIONES_PGP = 'cipher-algo=aes256, s2k-mode=1';

const claveGoogle = (maestra) => createHash('sha256').update(`${maestra}:google-calendar`).digest();
const descifrarGoogle = (valor, maestra) => {
  const [v, iv, tag, datos] = String(valor).split('.');
  if (v !== 'v1') throw new Error('Formato de permiso de Google desconocido');
  const d = createDecipheriv('aes-256-gcm', claveGoogle(maestra), Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(datos, 'base64url')), d.final()]).toString('utf8');
};
const cifrarGoogle = (texto, maestra) => {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', claveGoogle(maestra), iv);
  const datos = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return ['v1', iv, c.getAuthTag(), datos].map((x) => (typeof x === 'string' ? x : x.toString('base64url'))).join('.');
};

// Trabaja dentro de la transacción que abra quien llama. Devuelve cuántas claves y permisos se cambiaron.
export const rotarClaveMaestra = async (cliente, vieja, nueva) => {
  if (!vieja || vieja.length < 32 || !nueva || nueva.length < 32) throw new Error('Las dos claves deben tener al menos 32 caracteres');
  if (vieja === nueva) throw new Error('La clave nueva es igual a la actual');

  const claves = await cliente.query(`
    UPDATE parroquia.parroquia_claves
       SET clave_cif = extensiones.pgp_sym_encrypt(extensiones.pgp_sym_decrypt(clave_cif, $1), $2, $3)
     WHERE clave_cif IS NOT NULL`, [vieja, nueva, OPCIONES_PGP]);

  const { rows } = await cliente.query('SELECT id_conexion, token FROM pastoral.google_conexiones WHERE token IS NOT NULL FOR UPDATE');
  for (const r of rows) {
    await cliente.query('UPDATE pastoral.google_conexiones SET token = $2 WHERE id_conexion = $1', [r.id_conexion, cifrarGoogle(descifrarGoogle(r.token, vieja), nueva)]);
  }

  // Comprobación: todo se lee con la nueva.
  const { rows: [{ n }] } = await cliente.query(`
    SELECT count(*)::int n FROM parroquia.parroquia_claves
     WHERE clave_cif IS NOT NULL AND length(extensiones.pgp_sym_decrypt(clave_cif, $1)) = 0`, [nueva]);
  if (n) throw new Error('La comprobación de las claves falló');
  const { rows: tokens } = await cliente.query('SELECT token FROM pastoral.google_conexiones WHERE token IS NOT NULL');
  tokens.forEach((t) => descifrarGoogle(t.token, nueva));

  return { claves: claves.rowCount, google: rows.length };
};
