// Cambio de la clave maestra contra la base de desarrollo, en una transacción que se deshace.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import pg from 'pg';
import { rotarClaveMaestra } from '../src/utils/rotarClaveMaestra.js';

const VIEJA = process.env.PC_CLAVE_MAESTRA;
const NUEVA = 'clave-maestra-nueva-de-prueba-0123456789abcdef';
let c;
before(async () => { c = new pg.Client(); await c.connect(); });
after(() => c.end());

describe('cambio de la clave maestra', () => {
  it('vuelve a cifrar las claves de parroquia y los permisos de Google sin cambiar las claves', async () => {
    await c.query('BEGIN');
    try {
      const antes = (await c.query('SELECT id_parroquia, version, extensiones.pgp_sym_decrypt(clave_cif, $1) k FROM parroquia.parroquia_claves WHERE clave_cif IS NOT NULL ORDER BY 1, 2', [VIEJA])).rows;
      assert.ok(antes.length, 'hay claves para probar');
      const r = await rotarClaveMaestra(c, VIEJA, NUEVA);
      assert.equal(r.claves, antes.length);
      const despues = (await c.query('SELECT id_parroquia, version, extensiones.pgp_sym_decrypt(clave_cif, $1) k FROM parroquia.parroquia_claves WHERE clave_cif IS NOT NULL ORDER BY 1, 2', [NUEVA])).rows;
      assert.deepEqual(despues, antes, 'la clave de cada parroquia es la misma');
      await c.query('SAVEPOINT s');
      await assert.rejects(c.query('SELECT extensiones.pgp_sym_decrypt(clave_cif, $1) FROM parroquia.parroquia_claves WHERE clave_cif IS NOT NULL', [VIEJA]), /wrong key|corrupt/i);
      await c.query('ROLLBACK TO SAVEPOINT s');
    } finally {
      await c.query('ROLLBACK');
    }
  });

  it('con una clave actual equivocada no cambia nada', async () => {
    await c.query('BEGIN');
    try {
      await assert.rejects(rotarClaveMaestra(c, 'una-clave-equivocada-0123456789abcdef', NUEVA), /wrong key|corrupt/i);
    } finally {
      await c.query('ROLLBACK');
    }
    await assert.rejects(rotarClaveMaestra(c, VIEJA, VIEJA), /igual/);
    await assert.rejects(rotarClaveMaestra(c, VIEJA, 'corta'), /32 caracteres/);
  });
});
