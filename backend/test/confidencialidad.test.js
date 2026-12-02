// Acuerdos de confidencialidad por HTTP. Publica versiones de prueba y al final deja todo como estaba: las versiones
// publicadas antes vuelven a su estado y se borran las de prueba con sus aceptaciones.
import assert from 'node:assert/strict';
import { after, before, describe, it, mock } from 'node:test';
import pg from 'pg';

Object.assign(process.env, { EMAIL_MODO: 'consola' });

const CLAVE = 'clave-de-prueba-1';
const PREFIJO = 'confidencial.prueba';
let db;
let servidor;
let base;
let hashPassword;
let correos = [];
let ip = 0;
let lugar;
let antes = [];
const dePrueBa = [];

const cabeceras = (cookie) => ({ 'X-Requested-With': 'parroco-control', 'X-Forwarded-For': `10.5.0.${(ip += 1)}, 127.0.0.1`, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) });
const pedir = async (ruta, { cuerpo, cookie, parroquia } = {}) => {
  const r = await fetch(`${base}/api${ruta}`, { method: cuerpo === undefined ? 'GET' : 'POST', headers: { ...cabeceras(cookie), ...(parroquia ? { 'X-Parroquia': String(parroquia) } : {}) },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
  return { estado: r.status, datos: await r.json().catch(() => ({})) };
};
const entrar = async (correo) => {
  let r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: cabeceras(), body: JSON.stringify({ correo, password: CLAVE }) });
  const d = await r.json();
  if (d.requiereCodigo) {
    const codigo = correos.filter((c) => c.includes(`para ${correo}:`)).at(-1).match(/: (\d{6})\. Vence/)[1];
    r = await fetch(`${base}/api/auth/login/codigo`, { method: 'POST', headers: cabeceras(), body: JSON.stringify({ desafio: d.desafio, codigo }) });
  }
  return r.headers.getSetCookie().map((c) => c.split(';')[0]).find((c) => c.startsWith('pc_sesion=') && c !== 'pc_sesion=');
};
const crear = async (nombre, perfil, parroquia = null) => {
  const correo = `${PREFIJO}.${nombre}@prueba.bo`;
  const { rows } = await db.query(`INSERT INTO workflow.wf_usuario (correo, password_hash, nombres, apellidos, debe_cambiar_password) VALUES ($1, $2, 'Prueba', 'Confidencial', false) RETURNING id_usuario`,
    [correo, await hashPassword(CLAVE)]);
  await db.query('INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_parroquia) VALUES ($1, $2, $3)', [rows[0].id_usuario, perfil, parroquia]);
  return { id: rows[0].id_usuario, correo };
};
const publicar = async (grupo) => {
  await db.query(`UPDATE empresa.confidencialidad_versiones SET estado = 'RETIRADA' WHERE grupo = $1::varchar AND estado = 'PUBLICADA'`, [grupo]);
  const { rows } = await db.query(`INSERT INTO empresa.confidencialidad_versiones (grupo, version, titulo, texto, estado, publicada_en)
    VALUES ($1::varchar, (SELECT COALESCE(max(version), 0) + 1 FROM empresa.confidencialidad_versiones WHERE grupo = $1::varchar), 'Acuerdo de prueba',
            'Texto de prueba del acuerdo de confidencialidad, publicado por {{empresa}} el {{fecha}}. Debe tener más de cincuenta caracteres.', 'PUBLICADA', now())
    RETURNING id_version`, [grupo]);
  dePrueBa.push(rows[0].id_version);
  return rows[0].id_version;
};
const borrar = async () => {
  const u = `(SELECT id_usuario FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%')`;
  for (const t of ['workflow.wf_codigos_confirmacion', 'workflow.wf_black_list_jwt', 'workflow.wf_perfiles_usuario', 'empresa.confidencialidad_aceptaciones']) await db.query(`DELETE FROM ${t} WHERE id_usuario IN ${u}`);
  // Quien recibe un perfil de párroco, vicario o diácono queda en el clero: ese registro y su barra de accesos se van con él.
  for (const t of ['parroquia.clero', 'workflow.wf_barra_usuario']) await db.query(`DELETE FROM ${t} WHERE id_usuario IN (SELECT id_usuario FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%')`);
  await db.query(`DELETE FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%'`);
};

let soporte;
let secretaria;
let parroco;
before(async () => {
  db = new pg.Client();
  await db.connect();
  await borrar();
  antes = (await db.query(`SELECT id_version, estado FROM empresa.confidencialidad_versiones WHERE estado = 'PUBLICADA'`)).rows;
  ({ hashPassword } = await import('../src/utils/seguridad.js'));
  const { app } = await import('../src/app.js');
  servidor = app.listen(0);
  await new Promise((r) => { servidor.once('listening', r); });
  base = `http://127.0.0.1:${servidor.address().port}`;
  mock.method(console, 'log', (...a) => { const t = a.join(' '); if (t.startsWith('[correo:consola]')) correos.push(t); });
  mock.method(console, 'error', () => {});
  lugar = (await db.query(`SELECT id_parroquia FROM parroquia.parroquias WHERE estado = 'ACTIVA' AND tipo = 'PARROQUIA' ORDER BY id_parroquia LIMIT 1`)).rows[0].id_parroquia;
  soporte = await crear('soporte', 'SOPORTE');
  secretaria = await crear('secretaria', 'SECRETARIA', lugar);
  parroco = await crear('parroco', 'PARROCO', lugar);
});

after(async () => {
  if (dePrueBa.length) {
    await db.query('DELETE FROM empresa.confidencialidad_aceptaciones WHERE id_version = ANY ($1)', [dePrueBa]);
    await db.query('DELETE FROM empresa.confidencialidad_versiones WHERE id_version = ANY ($1)', [dePrueBa]);
  }
  for (const v of antes) await db.query('UPDATE empresa.confidencialidad_versiones SET estado = $2 WHERE id_version = $1', [v.id_version, v.estado]);
  await borrar();
  await db.end();
  await new Promise((r) => { servidor.close(r); });
  mock.restoreAll();
});

describe('acuerdos de confidencialidad', () => {
  it('sin versión publicada no se pide nada', async () => {
    const s = await entrar(secretaria.correo);
    const { datos } = await pedir('/auth/sesion', { cookie: s });
    if (!antes.length) assert.equal(datos.confidencialidadPendiente, false);
  });

  it('con una versión publicada, Soporte no usa el sistema hasta aceptarla', async () => {
    const v = await publicar('EMPRESA');
    const s = await entrar(soporte.correo);
    assert.equal((await pedir('/auth/sesion', { cookie: s })).datos.confidencialidadPendiente, true);
    const bloqueado = await pedir('/auditoria/filtros', { cookie: s });
    assert.equal(bloqueado.estado, 428);
    const { datos } = await pedir('/confidencialidad', { cookie: s });
    assert.deepEqual(datos.pendientes.map((x) => x.id), [v]);
    assert.ok(!/\{\{/.test(datos.pendientes[0].texto), 'las variables se reemplazan');
    assert.equal((await pedir('/confidencialidad', { cookie: s, cuerpo: { id: v } })).estado, 400, 'hay que marcar que acepta');
    const ok = await pedir('/confidencialidad', { cookie: s, cuerpo: { id: v, acepto: true } });
    assert.equal(ok.estado, 200);
    assert.deepEqual(ok.datos.pendientes, []);
    assert.equal((await pedir('/auditoria/filtros', { cookie: s })).estado, 200, 'ya puede seguir con la misma sesión');
    const { rows } = await db.query('SELECT ip FROM empresa.confidencialidad_aceptaciones WHERE id_usuario = $1 AND id_version = $2', [soporte.id, v]);
    assert.ok(rows[0].ip, 'queda la IP de la aceptación');
    assert.equal((await pedir('/confidencialidad', { cookie: s, cuerpo: { id: v, acepto: true } })).estado, 400, 'no se acepta dos veces');
  });

  it('el personal acepta el de su grupo; el párroco titular no', async () => {
    const v = await publicar('PARROQUIA');
    const se = await entrar(secretaria.correo);
    assert.equal((await pedir('/auth/sesion', { cookie: se })).datos.confidencialidadPendiente, true);
    assert.equal((await pedir('/parroquia/usuarios', { cookie: se, parroquia: lugar })).estado, 428);
    const pa = await entrar(parroco.correo);
    assert.equal((await pedir('/auth/sesion', { cookie: pa })).datos.confidencialidadPendiente, false, 'el titular es dueño de los datos');
    assert.equal((await pedir('/confidencialidad', { cookie: pa, cuerpo: { id: v, acepto: true } })).estado, 400, 'no acepta uno que no es de su grupo');
    const s = await entrar(soporte.correo);
    assert.equal((await pedir('/auth/sesion', { cookie: s })).datos.confidencialidadPendiente, false, 'Soporte ya aceptó el suyo');
  });
});
