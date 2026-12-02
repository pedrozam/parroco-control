// Registro directo por HTTP: código por correo, contraseña nueva o la de siempre, alta en el acto y correos. Publica el
// contrato sólo durante la prueba y borra todo lo creado al final.
import assert from 'node:assert/strict';
import { after, before, describe, it, mock } from 'node:test';
import pg from 'pg';

Object.assign(process.env, { EMAIL_MODO: 'consola' });

const PREFIJO = 'registro.prueba';
const correoDe = (n) => `${PREFIJO}.${n}@prueba.bo`;
const CLAVE = 'Mi.Clave.Propia.2026';
let db;
let servidor;
let base;
let hashPassword;
let correos = [];
let ip = 0;
let contratosAntes = [];
let registroAntes;
let sedes;

const pedir = async (ruta, cuerpo) => {
  ip += 1;
  const r = await fetch(`${base}/api${ruta}`, {
    method: cuerpo === undefined ? 'GET' : 'POST',
    headers: { 'X-Requested-With': 'parroco-control', 'X-Forwarded-For': `10.4.0.${ip}, 127.0.0.1`, 'Content-Type': 'application/json' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  return { estado: r.status, datos: await r.json().catch(() => ({})) };
};
const ultimoCodigo = (correo) => correos.filter((c) => c.includes(`para ${correo}:`)).at(-1)?.match(/: (\d{6})\. Vence/)?.[1];

const borrar = async () => {
  const usuarios = `(SELECT id_usuario FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%')`;
  const { rows: lugares } = await db.query(`SELECT pa.id_parroquia, pa.id_suscripcion FROM parroquia.parroquias pa JOIN empresa.suscripciones s ON s.id_suscripcion = pa.id_suscripcion WHERE s.id_titular IN ${usuarios}`);
  const { rows: fks } = await db.query(`SELECT c.conrelid::regclass t, a.attname col FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.confrelid = 'parroquia.parroquias'::regclass`);
  const suscripciones = [...new Set(lugares.map((l) => l.id_suscripcion))];
  for (const l of lugares) {
    for (const f of fks) await db.query(`DELETE FROM ${f.t} WHERE ${f.col} = $1`, [l.id_parroquia]);
    await db.query('DELETE FROM parroquia.parroquias WHERE id_parroquia = $1', [l.id_parroquia]);
  }
  for (const s of suscripciones) {
    await db.query('DELETE FROM empresa.contratos WHERE id_suscripcion = $1', [s]);
    await db.query('DELETE FROM empresa.suscripciones WHERE id_suscripcion = $1', [s]);
  }
  await db.query(`DELETE FROM empresa.solicitudes_contacto WHERE correo LIKE '${PREFIJO}%'`);
  await db.query(`DELETE FROM empresa.registro_codigos WHERE correo::text LIKE '${PREFIJO}%'`);
  for (const t of ['wf_codigos_confirmacion', 'wf_black_list_jwt', 'wf_perfiles_usuario']) await db.query(`DELETE FROM workflow.${t} WHERE id_usuario IN ${usuarios}`);
  // Quien recibe un perfil de párroco, vicario o diácono queda en el clero: ese registro y su barra de accesos se van con él.
  for (const t of ['parroquia.clero', 'workflow.wf_barra_usuario']) await db.query(`DELETE FROM ${t} WHERE id_usuario IN (SELECT id_usuario FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%')`);
  await db.query(`DELETE FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%'`);
};

before(async () => {
  db = new pg.Client();
  await db.connect();
  await borrar();
  contratosAntes = (await db.query('SELECT id_version, estado FROM empresa.contrato_versiones')).rows;
  registroAntes = (await db.query(`SELECT valor FROM parametricas.par_configuracion WHERE clave = 'REGISTRO_DIRECTO'`)).rows[0].valor;
  await db.query(`UPDATE empresa.contrato_versiones SET estado = 'RETIRADA' WHERE estado = 'PUBLICADA'`);
  await db.query(`UPDATE empresa.contrato_versiones SET estado = 'PUBLICADA' WHERE version = (SELECT max(version) FROM empresa.contrato_versiones)`);
  await db.query(`UPDATE parametricas.par_configuracion SET valor = 'SI' WHERE clave = 'REGISTRO_DIRECTO'`);
  sedes = (await db.query(`SELECT s.id_sede FROM parametricas.par_sedes s WHERE s.id_circunscripcion = 1 AND NOT EXISTS (SELECT 1 FROM parroquia.parroquias p WHERE p.id_sede = s.id_sede)
    ORDER BY s.id_sede DESC LIMIT 2`)).rows.map((r) => r.id_sede);
  ({ hashPassword } = await import('../src/utils/seguridad.js'));
  const { app } = await import('../src/app.js');
  servidor = app.listen(0);
  await new Promise((r) => { servidor.once('listening', r); });
  base = `http://127.0.0.1:${servidor.address().port}`;
  mock.method(console, 'log', (...a) => { const t = a.join(' '); if (t.startsWith('[correo:consola]')) correos.push(t); });
  mock.method(console, 'error', () => {});
});

after(async () => {
  await borrar();
  for (const v of contratosAntes) await db.query('UPDATE empresa.contrato_versiones SET estado = $2 WHERE id_version = $1', [v.id_version, v.estado]);
  await db.query(`UPDATE parametricas.par_configuracion SET valor = $1 WHERE clave = 'REGISTRO_DIRECTO'`, [registroAntes]);
  await db.end();
  await new Promise((r) => { servidor.close(r); });
  mock.restoreAll();
});

const datosParroquia = (correo, codigo, contrato, extra = {}) => ({
  tipo: 'PARROQUIA', correo, codigo, password: CLAVE, nombres: 'Julio', apellidos: 'Mamani', telefono: '71234567', id_circunscripcion: 1,
  parroquias: [{ id_sede: sedes[0], id_territorio: 157 }], templos: 2, usuarios: 3, modulos: [], acepto_contrato: true, id_contrato_version: contrato, ...extra,
});

describe('registro directo por HTTP', () => {
  it('confirma el correo, registra la parroquia y deja entrar con la contraseña elegida', async () => {
    const d = (await pedir('/publico/registro')).datos;
    assert.equal(d.activo, true);
    assert.ok(d.contrato.texto.length > 50);
    const correo = correoDe('nuevo');
    assert.equal((await pedir('/publico/registro/codigo', { correo })).estado, 200);
    const codigo = ultimoCodigo(correo);
    assert.ok(codigo, 'llega el código');
    assert.equal((await pedir('/publico/registro/verificar', { correo, codigo: '000000' })).estado, 400);
    const v = await pedir('/publico/registro/verificar', { correo, codigo });
    assert.equal(v.datos.cuentaExiste, false);
    assert.equal((await pedir('/publico/registro', { ...datosParroquia(correo, codigo, d.contrato.id), password: 'corta' })).estado, 400, 'pide una contraseña larga');
    assert.equal((await pedir('/publico/registro', { ...datosParroquia(correo, codigo, d.contrato.id), acepto_contrato: false })).estado, 400, 'pide aceptar el contrato');
    correos = [];
    const r = await pedir('/publico/registro', datosParroquia(correo, codigo, d.contrato.id));
    assert.equal(r.estado, 200, r.datos.mensaje);
    assert.match(correos.filter((x) => x.includes(`para ${correo}:`)).join(), /Bienvenido a Párroco Control/);
    assert.ok(!correos.join().includes(CLAVE), 'la contraseña no viaja por correo');
    assert.equal((await pedir('/publico/registro', datosParroquia(correo, codigo, d.contrato.id))).estado, 400, 'el código sirve una sola vez');
    const login = await pedir('/auth/login', { correo, password: CLAVE });
    assert.equal(login.estado, 200, login.datos.mensaje);
    assert.equal(login.datos.debeCambiarPassword, false);
    assert.equal(login.datos.parroquias.length, 1);
  });

  it('con una cuenta existente pide su contraseña de siempre', async () => {
    const correo = correoDe('existente');
    await db.query(`INSERT INTO workflow.wf_usuario (correo, password_hash, nombres, apellidos, debe_cambiar_password) VALUES ($1, $2, 'Ana', 'Rojas', false)`, [correo, await hashPassword(CLAVE)]);
    const d = (await pedir('/publico/registro')).datos;
    await pedir('/publico/registro/codigo', { correo });
    const codigo = ultimoCodigo(correo);
    assert.equal((await pedir('/publico/registro/verificar', { correo, codigo })).datos.cuentaExiste, true);
    const mala = await pedir('/publico/registro', { ...datosParroquia(correo, codigo, d.contrato.id, { parroquias: [{ id_sede: sedes[1], id_territorio: 157 }] }), password: 'otra-cualquiera-123' });
    assert.match(mala.datos.mensaje, /contraseña de su cuenta/);
    const r = await pedir('/publico/registro', datosParroquia(correo, codigo, d.contrato.id, { parroquias: [{ id_sede: sedes[1], id_territorio: 157 }] }));
    assert.equal(r.estado, 200, r.datos.mensaje);
    const { rows } = await db.query('SELECT password_hash FROM workflow.wf_usuario WHERE correo = $1', [correo]);
    assert.ok(rows[0].password_hash.startsWith('$2'), 'conserva su contraseña');
  });

  it('una parroquia ya registrada no se registra dos veces', async () => {
    const correo = correoDe('repetido');
    const d = (await pedir('/publico/registro')).datos;
    await pedir('/publico/registro/codigo', { correo });
    const r = await pedir('/publico/registro', datosParroquia(correo, ultimoCodigo(correo), d.contrato.id));
    assert.equal(r.estado, 400);
    assert.match(r.datos.mensaje, /ya está registrada/);
  });
});
