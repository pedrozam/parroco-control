// Usuarios de un movimiento por HTTP, contra la app real: quién recibe qué correo al habilitarlo, al agregar gente y al
// cambiar de responsable. Los correos se leen de la consola. Lo creado aquí se borra al final.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it, mock } from 'node:test';
import pg from 'pg';

Object.assign(process.env, { EMAIL_MODO: 'consola' });

const CLAVE = 'clave-de-prueba-1';
const PREFIJO = 'movimientos.prueba';
const correoDe = (n) => `${PREFIJO}.${n}@prueba.bo`;
let db;
let servidor;
let base;
let hashPassword;
let correos = [];
let ip = 0;
let sesionEmpresa;

const pedir = async (ruta, { cuerpo, cookie, parroquia } = {}) => {
  const r = await fetch(`${base}/api${ruta}`, {
    method: cuerpo === undefined ? 'GET' : 'POST',
    headers: { 'X-Requested-With': 'parroco-control', 'X-Forwarded-For': `10.8.0.${ip}, 127.0.0.1`,
      ...(cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...(parroquia ? { 'X-Parroquia': String(parroquia) } : {}) },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const sesion = r.headers.getSetCookie().map((c) => c.split(';')[0]).find((c) => c.startsWith('pc_sesion=') && c !== 'pc_sesion=');
  return { estado: r.status, datos: await r.json().catch(() => ({})), sesion };
};

const crearUsuario = async (nombre, perfil = null) => {
  const correo = correoDe(nombre);
  const { rows } = await db.query(`INSERT INTO workflow.wf_usuario (correo, password_hash, nombres, apellidos, debe_cambiar_password) VALUES ($1, $2, 'Prueba', 'Movimiento', false) RETURNING id_usuario`,
    [correo, await hashPassword(CLAVE)]);
  if (perfil) await db.query('INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil) VALUES ($1, $2)', [rows[0].id_usuario, perfil]);
  return { id: rows[0].id_usuario, correo };
};

const entrar = async (correo) => {
  const r = await pedir('/auth/login', { cuerpo: { correo, password: CLAVE } });
  if (!r.datos.requiereCodigo) return r.sesion;
  const codigo = correos.filter((c) => c.includes(`para ${correo}:`)).at(-1).match(/: (\d{6})\. Vence/)[1];
  return (await pedir('/auth/login/codigo', { cuerpo: { desafio: r.datos.desafio, codigo } })).sesion;
};

const paraCorreo = (correo) => correos.filter((c) => c.includes(`para ${correo}:`));
const crearMovimiento = (nombre, correo, extra = {}) => pedir('/empresa/movimientos', { cookie: sesionEmpresa, cuerpo: {
  transaccion: 'CREAR_MOVIMIENTO', nombre, id_territorio: 157, correo, nombres: 'Rosa', apellidos: 'Mamani', ...extra } });

const borrar = async () => {
  const usuarios = `(SELECT id_usuario FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%')`;
  const { rows: lugares } = await db.query(`SELECT pa.id_parroquia, pa.id_suscripcion FROM parroquia.parroquias pa JOIN empresa.suscripciones s ON s.id_suscripcion = pa.id_suscripcion WHERE s.id_titular IN ${usuarios}`);
  const { rows: fks } = await db.query(`SELECT c.conrelid::regclass t, a.attname col FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.confrelid = 'parroquia.parroquias'::regclass`);
  for (const l of lugares) {
    for (const f of fks) await db.query(`DELETE FROM ${f.t} WHERE ${f.col} = $1`, [l.id_parroquia]);
    await db.query('DELETE FROM parroquia.parroquias WHERE id_parroquia = $1', [l.id_parroquia]);
    await db.query('DELETE FROM empresa.suscripciones WHERE id_suscripcion = $1', [l.id_suscripcion]);
  }
  await db.query(`DELETE FROM workflow.wf_codigos_confirmacion WHERE id_usuario IN ${usuarios}`);
  await db.query(`DELETE FROM workflow.wf_black_list_jwt WHERE id_usuario IN ${usuarios}`);
  await db.query(`DELETE FROM workflow.wf_perfiles_usuario WHERE id_usuario IN ${usuarios}`);
  // Quien recibe un perfil de párroco, vicario o diácono queda en el clero: ese registro y su barra de accesos se van con él.
  for (const t of ['parroquia.clero', 'workflow.wf_barra_usuario']) await db.query(`DELETE FROM ${t} WHERE id_usuario IN (SELECT id_usuario FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%')`);
  await db.query(`DELETE FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%'`);
};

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
  const admin = await crearUsuario('admin', 'SUPERADMIN');
  sesionEmpresa = await entrar(admin.correo);
  assert.ok(sesionEmpresa, 'la empresa entra');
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

describe('usuarios de un movimiento', () => {
  it('un responsable nuevo recibe su contraseña y queda sin parroquia, sólo con su movimiento', async () => {
    const correo = correoDe('nueva');
    const r = await crearMovimiento('Movimiento Prueba Uno', correo);
    assert.equal(r.estado, 200, r.datos.error);
    assert.equal(r.datos.codigo, 201);
    assert.match(paraCorreo(correo).join(), /Contraseña temporal/);

    const { rows: [{ password_hash: hash }] } = await db.query('SELECT password_hash FROM workflow.wf_usuario WHERE correo = $1', [correo]);
    await db.query('UPDATE workflow.wf_usuario SET password_hash = $1, debe_cambiar_password = false WHERE correo = $2', [await hashPassword(CLAVE), correo]);
    assert.ok(hash);
    const sesion = await entrar(correo);
    const { datos } = await pedir('/auth/sesion', { cookie: sesion });
    assert.deepEqual(datos.parroquias.map((p) => p.tipo), ['MOVIMIENTO']);
    const inicio = await pedir('/inicio', { cookie: sesion, parroquia: datos.parroquias[0].id_parroquia });
    assert.ok(inicio.datos.menu.some((m) => m.nombre === 'Peregrinaciones'));
    assert.ok(!inicio.datos.menu.some((m) => m.nombre === 'Sacramentos'));
  });

  it('un responsable que ya tiene cuenta recibe un aviso y conserva su contraseña', async () => {
    const u = await crearUsuario('existente');
    const r = await crearMovimiento('Movimiento Prueba Dos', u.correo);
    assert.equal(r.datos.codigo, 200);
    const recibidos = paraCorreo(u.correo).join();
    assert.match(recibidos, /Tiene acceso a Movimiento Prueba Dos/);
    assert.match(recibidos, /responsable del movimiento/);
    assert.doesNotMatch(recibidos, /Contraseña temporal/);
    assert.ok(await entrar(u.correo), 'sigue entrando con su contraseña');
  });

  it('a quien se agrega con cuenta existente se le avisa', async () => {
    const dueno = await crearUsuario('dueno');
    const mov = (await crearMovimiento('Movimiento Prueba Tres', dueno.correo)).datos.id;
    const org = await crearUsuario('organizador');
    const sesion = await entrar(dueno.correo);
    correos = [];
    const r = await pedir('/parroquia/usuarios', { cookie: sesion, parroquia: mov, cuerpo: { transaccion: 'ASIGNAR_USUARIO', correo: org.correo, nombres: 'Prueba', apellidos: 'Movimiento', perfil: 'ORGANIZADOR' } });
    assert.equal(r.estado, 200, r.datos.error);
    assert.equal(r.datos.codigo, 200);
    const recibidos = paraCorreo(org.correo).join();
    assert.match(recibidos, /Tiene acceso a Movimiento Prueba Tres/);
    assert.match(recibidos, /Organizador de peregrinaciones/);
    assert.doesNotMatch(recibidos, /Contraseña temporal/);
  });

  it('al cambiar de responsable avisa a los dos; uno nuevo recibe su contraseña', async () => {
    const dueno = await crearUsuario('anterior');
    const mov = (await crearMovimiento('Movimiento Prueba Cuatro', dueno.correo)).datos.id;
    const correo = correoDe('sucesora');
    correos = [];
    const r = await pedir('/empresa/movimientos', { cookie: sesionEmpresa, cuerpo: { transaccion: 'CAMBIAR_RESPONSABLE', id: mov, motivo: 'Terminó su servicio', correo, nombres: 'Sara', apellidos: 'Flores' } });
    assert.equal(r.estado, 200, r.datos.error);
    assert.equal(r.datos.codigo, 201);
    assert.match(paraCorreo(correo).join(), /Contraseña temporal/);
    assert.match(paraCorreo(dueno.correo).join(), /Cambio de responsable en Movimiento Prueba Cuatro/);

    assert.match(paraCorreo(dueno.correo).join(), /ya no tiene acceso al movimiento/);

    // El anterior sigue entrando con su cuenta, pero el movimiento ya no está entre sus lugares ni lo puede abrir.
    const sesion = await entrar(dueno.correo);
    assert.ok(sesion);
    assert.deepEqual((await pedir('/auth/sesion', { cookie: sesion })).datos.parroquias, []);
    assert.notEqual((await pedir('/peregrinaciones', { cookie: sesion, parroquia: mov })).estado, 200, 'no abre el movimiento');

    // Ya no se lo puede elegir de la lista: está retirado.
    const otra = await pedir('/empresa/movimientos', { cookie: sesionEmpresa, cuerpo: { transaccion: 'CAMBIAR_RESPONSABLE', id: mov, motivo: 'Regresó al servicio', id_usuario: dueno.id } });
    assert.equal(otra.estado, 400);
    assert.match(otra.datos.mensaje, /persona del movimiento/);
  });

  it('un usuario sin ningún lugar conserva su sesión y su cuenta', async () => {
    const u = await crearUsuario('sinlugar');
    const sesion = await entrar(u.correo);
    assert.ok(sesion);
    const { datos } = await pedir('/auth/sesion', { cookie: sesion });
    assert.deepEqual(datos.parroquias, []);
    assert.equal((await pedir('/auth/cuenta', { cookie: sesion })).estado, 200);
    assert.equal((await pedir('/inicio', { cookie: sesion })).estado, 200);
  });
});
