// Respaldos por HTTP con una carpeta temporal: sólo el Superadministrador lista y descarga, se registra cada descarga y no
// se puede pedir un archivo fuera de la carpeta. También el recordatorio por días sin descargar.
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it, mock } from 'node:test';
import pg from 'pg';

const carpeta = await mkdtemp(path.join(tmpdir(), 'pc-respaldos-'));
Object.assign(process.env, { EMAIL_MODO: 'consola', RESPALDOS_DIR: carpeta });

const CLAVE = 'clave-de-prueba-1';
const PREFIJO = 'respaldos.prueba';
let db;
let servidor;
let base;
let hashPassword;
let correos = [];
let ip = 0;

const pedir = async (ruta, cookie) => {
  ip += 1;
  const r = await fetch(`${base}/api${ruta}`, { headers: { 'X-Requested-With': 'parroco-control', 'X-Forwarded-For': `10.6.0.${ip}, 127.0.0.1`, ...(cookie ? { Cookie: cookie } : {}) } });
  return { estado: r.status, cuerpo: Buffer.from(await r.arrayBuffer()), tipo: r.headers.get('content-type') };
};
const entrar = async (correo) => {
  ip += 1;
  const cabeceras = { 'X-Requested-With': 'parroco-control', 'X-Forwarded-For': `10.6.0.${ip}, 127.0.0.1`, 'Content-Type': 'application/json' };
  let r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: cabeceras, body: JSON.stringify({ correo, password: CLAVE }) });
  let d = await r.json();
  if (d.requiereCodigo) {
    const codigo = correos.filter((c) => c.includes(`para ${correo}:`)).at(-1).match(/: (\d{6})\. Vence/)[1];
    r = await fetch(`${base}/api/auth/login/codigo`, { method: 'POST', headers: cabeceras, body: JSON.stringify({ desafio: d.desafio, codigo }) });
    d = await r.json();
  }
  return r.headers.getSetCookie().map((c) => c.split(';')[0]).find((c) => c.startsWith('pc_sesion=') && c !== 'pc_sesion=');
};
const crear = async (nombre, perfil) => {
  const correo = `${PREFIJO}.${nombre}@prueba.bo`;
  const { rows } = await db.query(`INSERT INTO workflow.wf_usuario (correo, password_hash, nombres, apellidos, debe_cambiar_password) VALUES ($1, $2, 'Prueba', 'Respaldo', false) RETURNING id_usuario`,
    [correo, await hashPassword(CLAVE)]);
  await db.query('INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil) VALUES ($1, $2)', [rows[0].id_usuario, perfil]);
  return { id: rows[0].id_usuario, correo };
};
const borrar = async () => {
  const u = `(SELECT id_usuario FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%')`;
  for (const t of ['workflow.wf_codigos_confirmacion', 'workflow.wf_black_list_jwt', 'workflow.wf_perfiles_usuario', 'empresa.respaldo_descargas']) await db.query(`DELETE FROM ${t} WHERE id_usuario IN ${u}`);
  // Quien recibe un perfil de párroco, vicario o diácono queda en el clero: ese registro y su barra de accesos se van con él.
  for (const t of ['parroquia.clero', 'workflow.wf_barra_usuario']) await db.query(`DELETE FROM ${t} WHERE id_usuario IN (SELECT id_usuario FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%')`);
  await db.query(`DELETE FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%'`);
};

let admin;
let soporte;
before(async () => {
  db = new pg.Client();
  await db.connect();
  await borrar();
  await writeFile(path.join(carpeta, 'pc_20261108_030000.tar.gz.enc'), Buffer.from('respaldo viejo'));
  await writeFile(path.join(carpeta, 'pc_20261109_030000.tar.gz.enc'), Buffer.from('respaldo nuevo cifrado'));
  await writeFile(path.join(carpeta, 'otro.txt'), 'no es un respaldo');
  ({ hashPassword } = await import('../src/utils/seguridad.js'));
  const { app } = await import('../src/app.js');
  servidor = app.listen(0);
  await new Promise((r) => { servidor.once('listening', r); });
  base = `http://127.0.0.1:${servidor.address().port}`;
  mock.method(console, 'log', (...a) => { const t = a.join(' '); if (t.startsWith('[correo:consola]')) correos.push(t); });
  mock.method(console, 'error', () => {});
  admin = await crear('admin', 'SUPERADMIN');
  soporte = await crear('soporte', 'SOPORTE');
});

after(async () => {
  await borrar();
  await db.end();
  await new Promise((r) => { servidor.close(r); });
  await rm(carpeta, { recursive: true, force: true });
  mock.restoreAll();
});

describe('respaldos', () => {
  it('el Superadministrador lista y descarga; queda registrado', async () => {
    const s = await entrar(admin.correo);
    const l = await pedir('/empresa/respaldos', s);
    assert.equal(l.estado, 200);
    const d = JSON.parse(l.cuerpo);
    assert.deepEqual(d.archivos.map((a) => a.archivo).sort(), ['pc_20261108_030000.tar.gz.enc', 'pc_20261109_030000.tar.gz.enc'], 'sólo los respaldos');
    const r = await pedir('/empresa/respaldos/pc_20261109_030000.tar.gz.enc', s);
    assert.equal(r.estado, 200);
    assert.equal(r.cuerpo.toString(), 'respaldo nuevo cifrado');
    const { rows } = await db.query('SELECT archivo, tamano FROM empresa.respaldo_descargas WHERE id_usuario = $1', [admin.id]);
    assert.deepEqual(rows.map((x) => [x.archivo, Number(x.tamano)]), [['pc_20261109_030000.tar.gz.enc', 22]]);
    assert.equal(JSON.parse((await pedir('/empresa/respaldos', s)).cuerpo).dias_sin_descargar, 0);
  });

  it('no entrega otros archivos ni deja salir de la carpeta', async () => {
    const s = await entrar(admin.correo);
    assert.equal((await pedir('/empresa/respaldos/otro.txt', s)).estado, 404);
    assert.equal((await pedir('/empresa/respaldos/..%2F..%2Fpackage.json', s)).estado, 404);
    assert.equal((await pedir('/empresa/respaldos/pc_20991231_000000.tar.gz.enc', s)).estado, 404);
  });

  it('Soporte no lista ni descarga', async () => {
    const s = await entrar(soporte.correo);
    assert.equal((await pedir('/empresa/respaldos', s)).estado, 403);
    assert.equal((await pedir('/empresa/respaldos/pc_20261109_030000.tar.gz.enc', s)).estado, 403);
  });

  it('recuerda a los Superadministradores cuando pasan los días sin descargar, una vez por plazo', async () => {
    await db.query('BEGIN');
    try {
      await db.query('DELETE FROM empresa.respaldo_recordatorios');
      await db.query(`UPDATE empresa.respaldo_descargas SET fecha = fecha - interval '30 days'`);
      const { rows: [{ r }] } = await db.query('SELECT empresa.f_recordatorio_respaldo() r');
      assert.ok(r.dias >= 30);
      assert.ok(r.destinos.some((x) => x.correo === admin.correo) && !r.destinos.some((x) => x.correo === soporte.correo));
      assert.ok((await db.query('SELECT empresa.f_contar_dias_sin_respaldo() n')).rows[0].n >= 30, 'el acceso directo muestra los días');
      await db.query('SELECT empresa.f_marcar_recordatorio_respaldo()');
      assert.equal((await db.query('SELECT empresa.f_recordatorio_respaldo() r')).rows[0].r, null, 'no se repite dentro del plazo');
      await db.query(`INSERT INTO empresa.respaldo_descargas (archivo, id_usuario) VALUES ('pc_20261109_030000.tar.gz.enc', $1)`, [admin.id]);
      assert.equal((await db.query('SELECT empresa.f_contar_dias_sin_respaldo() n')).rows[0].n, 0);
    } finally {
      await db.query('ROLLBACK');
    }
  });
});
