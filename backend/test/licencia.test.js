// Licencias de las instalaciones locales: firma, verificación y evaluación, sin base de datos.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { CODIGO_INSTALACION, evaluarLicencia, firmarLicencia, nuevoCodigoInstalacion, verificarLicencia } from '../src/utils/licencia.js';

const par = () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return { publica: publicKey.export({ type: 'spki', format: 'pem' }), privada: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
};
const contenido = (extra = {}) => ({ v: 1, id: 7, vigente_hasta: '2027-03-31', codigo_instalacion: 'ABCD-EFGH-JKLM', parroquias: [{ nombre: 'San José' }], ...extra });

describe('licencias de instalaciones locales', () => {
  it('una licencia firmada se verifica con la clave pública', () => {
    const k = par();
    const texto = firmarLicencia(contenido(), k.privada);
    const { contenido: c } = verificarLicencia(`  ${texto.slice(0, 20)}\n${texto.slice(20)}  `, k.publica);
    assert.equal(c.vigente_hasta, '2027-03-31', 'acepta saltos de línea y espacios al copiar');
  });

  it('cambiar la fecha o firmar con otra clave la invalida', () => {
    const k = par();
    const texto = firmarLicencia(contenido(), k.privada);
    const [datos, firma] = texto.split('.');
    const alterado = Buffer.from(JSON.stringify(contenido({ vigente_hasta: '2099-12-31' }))).toString('base64url');
    assert.throws(() => verificarLicencia(`${alterado}.${firma}`, k.publica), /no es válida/);
    assert.throws(() => verificarLicencia(firmarLicencia(contenido(), par().privada), k.publica), /no es válida/);
    assert.throws(() => verificarLicencia('cualquier cosa', k.publica), /no es una licencia/);
    assert.ok(datos);
  });

  it('sin la clave privada el servidor no firma', () => {
    assert.throws(() => firmarLicencia(contenido(), ''), /LICENCIA_CLAVE_PRIVADA/);
  });

  it('evalúa vigencia, instalación y reloj atrasado', () => {
    const lic = { contenido: contenido() };
    const base = { codigo: 'ABCD-EFGH-JKLM', hoy: '2027-03-31', ultimaHora: null };
    assert.equal(evaluarLicencia(lic, base).vigente, true, 'el último día todavía vale');
    assert.match(evaluarLicencia(lic, { ...base, hoy: '2027-04-01' }).motivo, /venció el 31\/03\/2027/);
    assert.match(evaluarLicencia(lic, { ...base, codigo: 'ZZZZ-ZZZZ-ZZZZ' }).motivo, /otra instalación/);
    const ahora = new Date('2027-01-01T10:00:00Z');
    assert.match(evaluarLicencia(lic, { ...base, hoy: '2027-01-01', ahora, ultimaHora: '2027-02-01T10:00:00Z' }).motivo, /atrasada/);
  });

  it('el código de instalación tiene una forma fácil de dictar', () => {
    for (let i = 0; i < 20; i += 1) assert.match(nuevoCodigoInstalacion(), CODIGO_INSTALACION);
  });
});
