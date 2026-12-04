// /api/salud: 200 si la base contesta; 503 si falla o tarda más del límite.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { revisarBase, salud } from '../src/db/salud.js';

const respuesta = () => {
  const r = { codigo: 200, cuerpo: null, cabeceras: {} };
  r.set = (k, v) => { r.cabeceras[k] = v; return r; };
  r.status = (c) => { r.codigo = c; return r; };
  r.json = (b) => { r.cuerpo = b; return r; };
  return r;
};

describe('salud del servicio', () => {
  it('responde ok cuando la base contesta', async () => {
    const r = respuesta();
    await salud({ query: async () => ({ rows: [{ '?column?': 1 }] }) })({}, r);
    assert.equal(r.codigo, 200);
    assert.deepEqual(r.cuerpo, { estado: 'ok' });
    assert.equal(r.cabeceras['Cache-Control'], 'no-store');
  });

  it('responde 503 cuando la base falla', async () => {
    const r = respuesta();
    await salud({ query: async () => { throw new Error('sin conexión'); } })({}, r);
    assert.equal(r.codigo, 503);
    assert.deepEqual(r.cuerpo, { estado: 'sin_base' });
  });

  it('no espera más del límite si la base no responde', async () => {
    const inicio = Date.now();
    const ok = await revisarBase({ query: () => new Promise(() => {}) }, 100);
    assert.equal(ok, false);
    assert.ok(Date.now() - inicio < 1000);
  });
});
