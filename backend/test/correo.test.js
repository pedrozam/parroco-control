// Envío por la API de Brevo. No sale nada a internet: fetch se reemplaza.
import assert from 'node:assert/strict';
import { after, afterEach, before, describe, it, mock } from 'node:test';

const CLAVE = 'xkeysib-clave-de-prueba';
const entorno = { ...process.env };
const fetchOriginal = globalThis.fetch;
let correo;
let llamadas;

const responder = (estado, cuerpo = '{}') => {
  llamadas = [];
  globalThis.fetch = async (url, opciones) => {
    llamadas.push({ url, ...opciones, cuerpo: JSON.parse(opciones.body) });
    return new Response(cuerpo, { status: estado });
  };
};

describe('correo por Brevo', () => {
  before(async () => {
    Object.assign(process.env, { EMAIL_MODO: 'smtp', BREVO_API_KEY: CLAVE, BREVO_SENDER_EMAIL: 'avisos@pymsystems.com', BREVO_SENDER_NAME: 'Párroco Control', EMAIL_USER: '', EMAIL_AVISOS: '' });
    correo = await import('../src/utils/correo.js');
  });

  afterEach(() => { mock.restoreAll(); });

  after(() => {
    globalThis.fetch = fetchOriginal;
    process.env = entorno;
  });

  it('envía por la API con su clave, remitente, destino y un límite de espera', async () => {
    responder(201);
    await correo.enviarCodigo('parroco@prueba.bo', '123456', 'reabrir un mes', 10);
    assert.equal(llamadas.length, 1);
    const [l] = llamadas;
    assert.equal(l.url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(l.headers['api-key'], CLAVE);
    assert.deepEqual(l.cuerpo.sender, { email: 'avisos@pymsystems.com', name: 'Párroco Control' });
    assert.deepEqual(l.cuerpo.to, [{ email: 'parroco@prueba.bo' }]);
    assert.match(l.cuerpo.subject, /reabrir un mes/);
    assert.match(l.cuerpo.htmlContent, /123456/);
    assert.match(l.cuerpo.textContent, /123456/);
    assert.ok(l.signal instanceof AbortSignal);
  });

  it('si Brevo rechaza, responde un error claro y registra el motivo sin la clave', async () => {
    responder(401, '{"message":"Key not found"}');
    const registro = mock.method(console, 'error', () => {});
    await assert.rejects(correo.enviarCodigo('parroco@prueba.bo', '123456', 'reabrir', 10), (e) => e.status === 503 || e.estado === 503);
    const texto = registro.mock.calls.map((c) => c.arguments.join(' ')).join(' ');
    assert.match(texto, /Brevo respondió 401: .*Key not found/);
    assert.ok(!texto.includes(CLAVE));
  });

  it('si no se puede conectar, también responde un error claro', async () => {
    globalThis.fetch = async () => { throw new Error('fetch failed'); };
    mock.method(console, 'error', () => {});
    await assert.rejects(correo.enviarCodigo('parroco@prueba.bo', '1', 'x', 1), /No se pudo enviar el correo/);
  });

  it('la bienvenida no devuelve la contraseña si salió bien, y la devuelve si falló', async () => {
    responder(201);
    const base = { mensaje: 'Operador creado', codigo: 201, id: 1 };
    assert.deepEqual(await correo.entregarBienvenida(base, 'op@prueba.bo', 'Op', 'temporal'), base);
    responder(500);
    mock.method(console, 'error', () => {});
    const r = await correo.entregarBienvenida(base, 'op@prueba.bo', 'Op', 'temporal');
    assert.equal(r.clave_temporal, 'temporal');
    assert.match(r.mensaje, /no se pudo enviar/);
  });

  it('las solicitudes del sitio llegan al remitente si no hay otro destino', async () => {
    responder(201);
    await correo.avisarSolicitud({ nombre: 'Ana', correo: 'ana@prueba.bo' });
    assert.deepEqual(llamadas[0].cuerpo.to, [{ email: 'avisos@pymsystems.com' }]);
  });
});
