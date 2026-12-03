// Base de auditoría: la cadena de hashes, lo que detecta la verificación y lo que puede hacer cada rol. Corre como
// dueño en una transacción que se revierte, sobre una cadena vacía, y cambia de rol con SET LOCAL ROLE.
import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import pg from 'pg';

let aud;
const q = async (sql, v) => (await aud.query(sql, v)).rows;
const como = async (rol, alcance = '', parroquia = '', usuarios = '') => {
  await q('RESET ROLE');
  if (rol) await q(`SET LOCAL ROLE ${rol}`);
  await q(`SELECT set_config('aud.alcance', $1, true), set_config('aud.id_parroquia', $2, true), set_config('aud.usuarios', $3, true)`,
    [alcance, String(parroquia), String(usuarios)]);
};
const fallaCon = async (sql, re, v) => {
  await q('SAVEPOINT f');
  await assert.rejects(q(sql, v), re, sql);
  await q('ROLLBACK TO SAVEPOINT f');
};
const cambio = (id, extra = {}) => ({ id_auditoria: id, fecha: new Date().toISOString(), id_usuario: 7, usuario: 'Ana Pérez', id_parroquia: 1,
  lugar: 'San José', esquema: 'contabilidad', tabla: 'movimientos', operacion: 'INSERT', id_registro: String(id), despues: { monto: id * 10 }, ...extra });
const registrar = (filas) => q('SELECT auditoria.f_registrar_cambios($1) n', [JSON.stringify(filas)]);
const verificar = async (sellos = null) => {
  await como(null, 'EMPRESA');
  return (await q('SELECT auditoria.f_verificar($1) r', [sellos === null ? null : JSON.stringify(sellos)]))[0].r;
};

before(async () => {
  aud = new pg.Client({ database: process.env.AUD_PGDATABASE });
  await aud.connect();
});
after(() => aud.end());
beforeEach(async () => {
  await q('BEGIN');
  await q('TRUNCATE auditoria.cambios, auditoria.ingresos, auditoria.borrados');
  await q(`UPDATE auditoria.cadenas SET primer_orden = 1, ultimo_orden = 0, ancla = sha256(convert_to(cadena, 'UTF8')), ultimo_hash = sha256(convert_to(cadena, 'UTF8'))`);
});
afterEach(() => q('ROLLBACK'));

describe('base de auditoría', () => {
  it('encadena cada registro con el anterior y omite lo que ya tenía', async () => {
    assert.equal((await registrar([cambio(2), cambio(1)]))[0].n, 2);
    assert.equal((await registrar([cambio(2), cambio(3)]))[0].n, 1, 'un traslado repetido no duplica');
    const filas = await q('SELECT orden, id_auditoria, hash_anterior, hash FROM auditoria.cambios ORDER BY orden');
    assert.deepEqual(filas.map((f) => Number(f.id_auditoria)), [1, 2, 3], 'en orden de origen');
    assert.ok(filas[1].hash_anterior.equals(filas[0].hash) && filas[2].hash_anterior.equals(filas[1].hash));
    const v = await verificar();
    assert.equal(v.correcta, true, JSON.stringify(v));
    assert.equal(v.cambios.revisados, 3);
  });

  it('detecta un registro modificado, uno borrado y una cadena rehecha', async () => {
    await registrar([cambio(1), cambio(2), cambio(3)]);
    await q('SAVEPOINT x');
    await q(`UPDATE auditoria.cambios SET despues = '{"monto": 1}' WHERE id_auditoria = 2`);
    let v = await verificar();
    assert.equal(v.correcta, false);
    assert.match(v.cambios.error, /registro 2 fue modificado/);
    assert.equal(Number(v.cambios.id), 2, 'señala el registro de origen');
    await q('RESET ROLE');
    await q('ROLLBACK TO SAVEPOINT x');

    await q('DELETE FROM auditoria.cambios WHERE id_auditoria = 2');
    v = await verificar();
    assert.match(v.cambios.error, /Falta el registro 2/);
    await q('RESET ROLE');
    await q('ROLLBACK TO SAVEPOINT x');

    // Quien rehiciera toda la cadena con datos cambiados no coincidiría con el sello de la base oficial.
    const [{ s }] = await q('SELECT auditoria.f_sello() s');
    await q('TRUNCATE auditoria.cambios');
    await q(`UPDATE auditoria.cadenas SET ultimo_orden = 0, ultimo_hash = ancla WHERE cadena = 'cambios'`);
    await registrar([cambio(1), cambio(2, { despues: { monto: 1 } }), cambio(3)]);
    assert.equal((await verificar()).correcta, true, 'sin sellos parece correcta');
    v = await verificar(s);
    assert.equal(v.correcta, false);
    assert.match(v.cambios.error, /sellos diarios/);
  });

  it('el reinicio de contabilidad borra el contenido y deja el eslabón', async () => {
    await registrar([cambio(1), cambio(2, { tabla: 'cuentas' }), cambio(3, { id_parroquia: 2 }), cambio(4)]);
    const orden = { id_parroquia: 1, esquema: 'contabilidad', tablas: ['movimientos'], hasta_id: 3, motivo: 'Reinicio de contabilidad N.º 1' };
    assert.equal((await q('SELECT auditoria.f_borrar_cambios($1) n', [orden]))[0].n, 1, 'sólo lo de esa parroquia, esas tablas y hasta ese id');
    assert.deepEqual((await q('SELECT id_auditoria FROM auditoria.cambios ORDER BY orden')).map((f) => Number(f.id_auditoria)), [2, 3, 4]);
    const v = await verificar();
    assert.equal(v.correcta, true, JSON.stringify(v));
    assert.equal(v.cambios.borrados, 1);
    await q('RESET ROLE');
    assert.equal((await registrar([cambio(1)]))[0].n, 0, 'lo borrado no vuelve con un traslado repetido');
  });

  it('cada rol hace sólo lo suyo', async () => {
    await registrar([cambio(1), cambio(2, { id_parroquia: 2 })]);
    await q(`SELECT auditoria.f_registrar_ingresos($1)`, [JSON.stringify([
      { id_acceso_log: 1, fecha: new Date().toISOString(), id_usuario: 7, correo: 'ana@prueba.bo', resultado: 'EXITOSO', ip: '10.0.0.1' },
      { id_acceso_log: 2, fecha: new Date().toISOString(), id_usuario: 8, correo: 'otro@prueba.bo', resultado: 'EXITOSO' }])]);

    await como('pc_aud_escritor');
    await fallaCon(`UPDATE auditoria.cambios SET operacion = 'X'`, /permiso denegado|permission denied/);
    await fallaCon('DELETE FROM auditoria.cambios', /permiso denegado|permission denied/);
    await fallaCon('SELECT * FROM auditoria.cambios', /permiso denegado|permission denied/);
    await fallaCon(`INSERT INTO auditoria.cambios (orden, id_auditoria, fecha, esquema, tabla, operacion, hash_anterior, hash) VALUES (9, 9, now(), 'x', 'x', 'x', '', '')`, /permiso denegado|permission denied/);
    assert.equal((await registrar([cambio(3)]))[0].n, 1, 'agrega sólo por la función, que encadena');

    await como('pc_aud_lector', 'PARROQUIA', 1, '7');
    await fallaCon('SELECT auditoria.f_registrar_cambios($1)', /permiso denegado|permission denied/, ['[]']);
    await fallaCon(`UPDATE auditoria.cambios SET operacion = 'X'`, /permiso denegado|permission denied/);
    await fallaCon('SELECT auditoria.f_verificar(NULL)', /denegada/);
    assert.deepEqual((await q('SELECT id_auditoria FROM auditoria.cambios ORDER BY 1')).map((f) => Number(f.id_auditoria)), [1, 3], 'sólo su parroquia');
    assert.deepEqual((await q('SELECT id_acceso_log FROM auditoria.ingresos')).map((f) => Number(f.id_acceso_log)), [1], 'sólo sus usuarios');
    const desde = new Date(Date.now() - 864e5).toISOString();
    const hasta = new Date(Date.now() + 864e5).toISOString();
    const ing = (await q('SELECT auditoria.f_ingresos($1) r', [{ ini: desde, fin: hasta, resultados: { EXITOSO: { descripcion: 'Ingresó', tono: 'exito' } } }]))[0].r;
    assert.deepEqual(ing.filas.map((f) => [f.resultado, f.ip]), [['Ingresó', null]], 'sin IP para la parroquia');
    const cam = (await q('SELECT auditoria.f_cambios($1) r', [{ ini: desde, fin: hasta }]))[0].r;
    assert.ok(cam.filas.every((f) => f.lugar === null && f.usuario === 'Ana Pérez'), 'sin el nombre del lugar; con quién lo hizo');

    await como('pc_aud_lector', 'EMPRESA');
    assert.equal((await q('SELECT count(*)::int n FROM auditoria.cambios'))[0].n, 3);
    await como('pc_aud_lector');
    assert.equal((await q('SELECT count(*)::int n FROM auditoria.cambios'))[0].n, 0, 'sin alcance no ve nada');
  });
});
