// Auditoría y cuentas por HTTP, contra la app real: permisos por perfil y los correos de cada acción. Los correos se
// leen de la consola. Lo creado aquí se borra al final.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it, mock } from 'node:test';
import pg from 'pg';

Object.assign(process.env, { EMAIL_MODO: 'consola' });

const CLAVE = 'clave-de-prueba-1';
const PREFIJO = 'auditoria.prueba';
const correoDe = (n) => `${PREFIJO}.${n}@prueba.bo`;
let db;
let servidor;
let base;
let hashPassword;
let correos = [];
let ip = 0;

const pedir = async (ruta, { cuerpo, cookie, parroquia } = {}) => {
  const r = await fetch(`${base}/api${ruta}`, {
    method: cuerpo === undefined ? 'GET' : 'POST',
    headers: { 'X-Requested-With': 'parroco-control', 'X-Forwarded-For': `10.7.0.${ip}, 127.0.0.1`,
      ...(cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...(parroquia ? { 'X-Parroquia': String(parroquia) } : {}) },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const sesion = r.headers.getSetCookie().map((c) => c.split(';')[0]).find((c) => c.startsWith('pc_sesion=') && c !== 'pc_sesion=');
  return { estado: r.status, datos: await r.json().catch(() => ({})), sesion };
};

const crearUsuario = async (nombre, perfil = null, parroquia = null) => {
  const correo = correoDe(nombre);
  const { rows } = await db.query(`INSERT INTO workflow.wf_usuario (correo, password_hash, nombres, apellidos, debe_cambiar_password) VALUES ($1, $2, 'Prueba', 'Auditoría', false) RETURNING id_usuario`,
    [correo, await hashPassword(CLAVE)]);
  if (perfil) await db.query('INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_parroquia) VALUES ($1, $2, $3)', [rows[0].id_usuario, perfil, parroquia]);
  return { id: rows[0].id_usuario, correo };
};

const entrar = async (correo) => {
  const r = await pedir('/auth/login', { cuerpo: { correo, password: CLAVE } });
  if (!r.datos.requiereCodigo) return r.sesion;
  const codigo = correos.filter((c) => c.includes(`para ${correo}:`)).at(-1).match(/: (\d{6})\. Vence/)[1];
  return (await pedir('/auth/login/codigo', { cuerpo: { desafio: r.datos.desafio, codigo } })).sesion;
};
const paraCorreo = (correo) => correos.filter((c) => c.includes(`para ${correo}:`)).join('\n');

const borrar = async () => {
  const usuarios = `(SELECT id_usuario FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%')`;
  for (const t of ['wf_codigos_confirmacion', 'wf_black_list_jwt', 'wf_acciones_cuenta', 'wf_perfiles_usuario']) await db.query(`DELETE FROM workflow.${t} WHERE id_usuario IN ${usuarios}`);
  await db.query(`DELETE FROM workflow.wf_acciones_cuenta WHERE id_creado_por IN ${usuarios}`);
  // Quien recibe un perfil de párroco, vicario o diácono queda en el clero: ese registro y su barra de accesos se van con él.
  for (const t of ['parroquia.clero', 'workflow.wf_barra_usuario']) await db.query(`DELETE FROM ${t} WHERE id_usuario IN (SELECT id_usuario FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%')`);
  await db.query(`DELETE FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%'`);
};

let admin;
let soporte;
let parroco;
let secretaria;
let lugar;

before(async () => {
  db = new pg.Client();
  await db.connect();
  await borrar();
  ({ hashPassword } = await import('../src/utils/seguridad.js'));
  const { app } = await import('../src/app.js');
  servidor = app.listen(0);
  await new Promise((r) => { servidor.once('listening', r); });
  base = `http://127.0.0.1:${servidor.address().port}`;
  const logReal = console.log;
  mock.method(console, 'log', (...a) => {
    const t = a.join(' ');
    if (t.startsWith('[correo:consola]')) correos.push(t);
    else logReal(...a);
  });
  mock.method(console, 'error', () => {});
  // Un lugar existente para el párroco de prueba: no se crea ni se modifica nada en él.
  lugar = (await db.query(`SELECT id_parroquia FROM parroquia.parroquias WHERE estado = 'ACTIVA' AND tipo = 'PARROQUIA' ORDER BY id_parroquia LIMIT 1`)).rows[0].id_parroquia;
  admin = await crearUsuario('admin', 'SUPERADMIN');
  soporte = await crearUsuario('soporte', 'SOPORTE');
  parroco = await crearUsuario('parroco', 'PARROCO', lugar);
  secretaria = await crearUsuario('secretaria', 'SECRETARIA', lugar);
});

after(async () => {
  await borrar();
  await db.end();
  await new Promise((r) => { servidor.close(r); });
  mock.restoreAll();
});

beforeEach(() => {
  ip += 1;
  correos = [];
});

describe('auditoría y cuentas por HTTP', () => {
  it('cada uno ve lo suyo', async () => {
    const e = await entrar(admin.correo);
    assert.equal((await pedir('/auditoria/cambios', { cookie: e })).datos.alcance, 'EMPRESA');
    const pa = await entrar(parroco.correo);
    const r = await pedir('/auditoria/cambios?desde=2000-01-01', { cookie: pa, parroquia: lugar });
    assert.equal(r.estado, 400);
    assert.match(r.datos.mensaje, /Sólo se guarda desde/);
    assert.equal((await pedir('/auditoria/ingresos', { cookie: pa, parroquia: lugar })).datos.alcance, 'PARROQUIA');
    const se = await entrar(secretaria.correo);
    assert.equal((await pedir('/auditoria/cambios', { cookie: se, parroquia: lugar })).estado, 400);
    assert.equal((await pedir('/auditoria/cuentas', { cookie: pa, parroquia: lugar })).estado, 400, 'el párroco no lista todas las cuentas');
    assert.equal((await pedir('/auditoria/integridad', { cookie: pa, parroquia: lugar })).estado, 400, 'ni verifica la integridad');
    const v = await pedir('/auditoria/integridad', { cookie: e });
    assert.equal(v.estado, 200, v.datos.mensaje);
    assert.equal(typeof v.datos.cambios.revisados, 'number');
    const ficha = await pedir(`/auditoria/cuentas/${secretaria.id}`, { cookie: e });
    assert.ok(Array.isArray(ficha.datos.ingresos), 'la ficha trae sus ingresos desde la base de auditoría');
  });

  it('Soporte envía el enlace de recuperación y sirve una sola vez', async () => {
    const s = await entrar(soporte.correo);
    const r = await pedir('/auditoria/cuentas', { cookie: s, cuerpo: { transaccion: 'ENVIAR_RECUPERACION', id_usuario: secretaria.id } });
    assert.equal(r.estado, 200, r.datos.mensaje);
    const token = paraCorreo(secretaria.correo).match(/token=([\w-]+)/)?.[1];
    assert.ok(token, 'llega el enlace');
    const nueva = 'Clave.Nueva.Prueba.2026';
    assert.equal((await pedir('/auth/restablecer', { cuerpo: { token, nueva } })).estado, 200);
    assert.equal((await pedir('/auth/restablecer', { cuerpo: { token, nueva } })).estado, 400);
    await db.query('UPDATE workflow.wf_usuario SET password_hash = $1 WHERE id_usuario = $2', [await hashPassword(CLAVE), secretaria.id]);
    assert.equal((await pedir('/auditoria/cuentas', { cookie: s, cuerpo: { transaccion: 'SUSPENDER_CUENTA', id_usuario: secretaria.id, motivo: 'Prueba de permisos' } })).estado, 400);
  });

  it('suspender corta la sesión abierta; corregir el correo avisa a los dos', async () => {
    const se = await entrar(secretaria.correo);
    assert.equal((await pedir('/auth/sesion', { cookie: se })).estado, 200);
    const e = await entrar(admin.correo);
    assert.equal((await pedir('/auditoria/cuentas', { cookie: e, cuerpo: { transaccion: 'SUSPENDER_CUENTA', id_usuario: secretaria.id, motivo: 'Prueba de suspensión' } })).estado, 200);
    assert.equal((await pedir('/auth/sesion', { cookie: se })).estado, 401, 'su sesión deja de valer');
    assert.equal((await pedir('/auth/login', { cuerpo: { correo: secretaria.correo, password: CLAVE } })).estado, 401, 'y no puede volver a entrar');
    assert.equal((await pedir('/auditoria/cuentas', { cookie: e, cuerpo: { transaccion: 'REACTIVAR_CUENTA', id_usuario: secretaria.id } })).estado, 200);

    const nuevo = correoDe('secretaria.nueva');
    correos = [];
    const r = await pedir('/auditoria/cuentas', { cookie: e, cuerpo: { transaccion: 'CORREGIR_CORREO', id_usuario: secretaria.id, correo: nuevo, motivo: 'Perdió su correo' } });
    assert.equal(r.estado, 200, r.datos.mensaje);
    assert.match(paraCorreo(nuevo), /Cambió el correo de su cuenta/);
    assert.match(paraCorreo(secretaria.correo), /Cambió el correo de su cuenta/);
    const d = await pedir(`/auditoria/cuentas/${secretaria.id}`, { cookie: e });
    assert.equal(d.datos.correo, nuevo);
    assert.equal(d.datos.acciones[0].motivo, 'Perdió su correo');
  });

  it('el Superadministrador agrega a alguien de Soporte, que recibe su acceso', async () => {
    const e = await entrar(admin.correo);
    const correo = correoDe('soporte.nuevo');
    const r = await pedir('/auditoria/empresa', { cookie: e, cuerpo: { transaccion: 'AGREGAR_USUARIO_EMPRESA', perfil: 'SOPORTE', correo, nombres: 'Nuevo', apellidos: 'Soporte' } });
    assert.equal(r.datos.codigo, 201, r.datos.mensaje);
    assert.match(paraCorreo(correo), /Contraseña temporal/);
    const s = await entrar(soporte.correo);
    assert.equal((await pedir('/auditoria/empresa', { cookie: s })).estado, 400, 'Soporte no administra a la empresa');
  });
});
