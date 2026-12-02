// Donaciones al proyecto por HTTP, con una carpeta de archivos temporal: el portal muestra el QR, quien apoya sube el
// comprobante y recibe su enlace privado; la empresa confirma y la constancia se descarga en PDF con ese enlace.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it, mock } from 'node:test';
import pg from 'pg';

const carpeta = await mkdtemp(path.join(tmpdir(), 'pc-donaciones-'));
Object.assign(process.env, { EMAIL_MODO: 'consola', ARCHIVOS_DIR: carpeta });

const CLAVE = 'clave-de-prueba-1';
const PREFIJO = 'donaciones.prueba';
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
let db;
let servidor;
let base;
let admin;
let cuenta;
let antes;
const correos = [];
let ip = 0;

const cabeceras = (cookie, extra = {}) => {
  ip += 1;
  return { 'X-Requested-With': 'parroco-control', 'X-Forwarded-For': `10.7.0.${ip}, 127.0.0.1`, ...(cookie ? { Cookie: cookie } : {}), ...extra };
};
const pedir = async (ruta, { cookie, metodo = 'GET', cuerpo, json } = {}) => {
  const r = await fetch(`${base}/api${ruta}`, {
    method: metodo,
    headers: cabeceras(cookie, json ? { 'Content-Type': 'application/json' } : cuerpo ? { 'Content-Type': 'application/octet-stream' } : {}),
    body: json ? JSON.stringify(json) : cuerpo,
  });
  const bytes = Buffer.from(await r.arrayBuffer());
  return { estado: r.status, bytes, datos: r.headers.get('content-type')?.includes('json') ? JSON.parse(bytes) : null };
};
const entrar = async (correo) => {
  let r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: cabeceras(null, { 'Content-Type': 'application/json' }), body: JSON.stringify({ correo, password: CLAVE }) });
  const d = await r.json();
  if (d.requiereCodigo) {
    const codigo = correos.filter((c) => c.includes(`para ${correo}:`)).at(-1).match(/: (\d{6})\. Vence/)[1];
    r = await fetch(`${base}/api/auth/login/codigo`, { method: 'POST', headers: cabeceras(null, { 'Content-Type': 'application/json' }), body: JSON.stringify({ desafio: d.desafio, codigo }) });
  }
  return r.headers.getSetCookie().map((c) => c.split(';')[0]).find((c) => c.startsWith('pc_sesion=') && c !== 'pc_sesion=');
};

const borrar = async () => {
  const u = `(SELECT id_usuario FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%')`;
  for (const { id_cuenta_cobro: k, id_cuenta_contable: contable } of (await db.query(`SELECT id_cuenta_cobro, id_cuenta_contable FROM empresa.cuentas_cobro WHERE numero = '9-000111'`)).rows) {
    await db.query(`DELETE FROM contabilidad.movimientos WHERE origen = 'DONACION' AND id_origen IN (SELECT id_donacion FROM empresa.donaciones WHERE id_cuenta_cobro = $1)`, [k]);
    await db.query('DELETE FROM empresa.donaciones WHERE id_cuenta_cobro = $1', [k]);
    await db.query('DELETE FROM empresa.cuentas_cobro WHERE id_cuenta_cobro = $1', [k]);
    if (contable) await db.query('DELETE FROM contabilidad.cuentas WHERE id_cuenta = $1', [contable]);
  }
  for (const t of ['workflow.wf_codigos_confirmacion', 'workflow.wf_black_list_jwt', 'workflow.wf_perfiles_usuario']) await db.query(`DELETE FROM ${t} WHERE id_usuario IN ${u}`);
  // Quien recibe un perfil de párroco, vicario o diácono queda en el clero: ese registro y su barra de accesos se van con él.
  for (const t of ['parroquia.clero', 'workflow.wf_barra_usuario']) await db.query(`DELETE FROM ${t} WHERE id_usuario IN (SELECT id_usuario FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%')`);
  await db.query(`DELETE FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%'`);
};

before(async () => {
  db = new pg.Client();
  await db.connect();
  await borrar();
  antes = (await db.query(`SELECT clave, valor FROM parametricas.par_configuracion WHERE clave LIKE 'DONACIONES\\_%'`)).rows;
  await mkdir(path.join(carpeta, 'suscripciones', 'qr'), { recursive: true });
  await writeFile(path.join(carpeta, 'suscripciones', 'qr', 'qr-donar.png'), PNG);
  const { hashPassword } = await import('../src/utils/seguridad.js');
  const { app } = await import('../src/app.js');
  servidor = app.listen(0);
  await new Promise((r) => { servidor.once('listening', r); });
  base = `http://127.0.0.1:${servidor.address().port}`;
  mock.method(console, 'log', (...a) => { const t = a.join(' '); if (t.startsWith('[correo:consola]')) correos.push(t); });
  mock.method(console, 'error', () => {});

  const { rows } = await db.query(`INSERT INTO workflow.wf_usuario (correo, password_hash, nombres, apellidos, debe_cambiar_password) VALUES ($1, $2, 'Prueba', 'Donación', false) RETURNING id_usuario`,
    [`${PREFIJO}.admin@prueba.bo`, await hashPassword(CLAVE)]);
  await db.query(`INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil) VALUES ($1, 'SUPERADMIN')`, [rows[0].id_usuario]);
  admin = `${PREFIJO}.admin@prueba.bo`;
  cuenta = (await db.query(`INSERT INTO empresa.cuentas_cobro (banco, titular, numero, qr_archivo, qr_tipo, estado, transaccion)
    VALUES ('Banco Prueba', 'Párroco Control', '9-000111', 'qr-donar.png', 'image/png', 'ACTIVA', 'CREAR_CUENTA_COBRO') RETURNING id_cuenta_cobro`)).rows[0].id_cuenta_cobro;
});

after(async () => {
  await borrar();
  for (const r of antes) await db.query('UPDATE parametricas.par_configuracion SET valor = $2 WHERE clave = $1', [r.clave, r.valor]);
  await db.end();
  await new Promise((r) => { servidor.close(r); });
  await rm(carpeta, { recursive: true, force: true });
  mock.restoreAll();
});

describe('donaciones al proyecto por HTTP', () => {
  it('del portal a la constancia: QR, comprobante, enlace privado, confirmación y PDF', async () => {
    const s = await entrar(admin);
    const conf = await pedir('/empresa/donaciones', { cookie: s, metodo: 'POST', json: { transaccion: 'CONFIGURAR_DONACIONES', activas: true, id_cuenta: cuenta, mensaje: 'Apoye este proyecto boliviano' } });
    assert.equal(conf.estado, 200, JSON.stringify(conf.datos));

    const portal = await pedir('/publico/donaciones');
    assert.equal(portal.datos.donaciones.numero, '9-000111');
    const qr = await pedir('/publico/donaciones/qr');
    assert.equal(qr.estado, 200);
    assert.ok(qr.bytes.equals(PNG));

    assert.equal((await pedir('/publico/donaciones?monto=25', { metodo: 'POST', cuerpo: Buffer.from('no es imagen') })).estado, 400, 'sólo foto o PDF');
    const d = await pedir(`/publico/donaciones?monto=75.5&nombre=${encodeURIComponent('Luis Mamani')}&correo=luis@prueba.bo`, { metodo: 'POST', cuerpo: PNG });
    assert.equal(d.estado, 200, JSON.stringify(d.datos));
    assert.match(d.datos.enlace, /^\/donacion\/[A-Za-z0-9_-]{32}$/);
    assert.ok(correos.some((c) => c.includes('para luis@prueba.bo') && c.includes(d.datos.enlace)), 'quien dona recibe su enlace');
    const token = d.datos.enlace.split('/').pop();

    const seg = await pedir(`/publico/donaciones/seguimiento/${token}`);
    assert.equal(seg.datos.estado, 'ENVIADA');
    assert.equal((await pedir(`/publico/donaciones/seguimiento/${token}/constancia`)).estado, 404);
    assert.equal((await pedir('/publico/donaciones/seguimiento/otro-enlace')).estado, 404);

    const lista = await pedir('/empresa/donaciones', { cookie: s });
    const mia = lista.datos.donaciones.find((x) => x.nombre === 'Luis Mamani');
    assert.ok((await pedir(`/empresa/donaciones/${mia.id}/comprobante`, { cookie: s })).bytes.equals(PNG));
    const ok = await pedir('/empresa/donaciones', { cookie: s, metodo: 'POST', json: { transaccion: 'CONFIRMAR_DONACION', id: mia.id } });
    assert.equal(ok.estado, 200, JSON.stringify(ok.datos));
    await new Promise((r) => { setTimeout(r, 300); });
    assert.ok(correos.some((c) => c.includes('para luis@prueba.bo') && c.includes('Adjuntos: constancia-DON-')), 'la constancia va adjunta');

    const pdf = await pedir(`/publico/donaciones/seguimiento/${token}/constancia`);
    assert.equal(pdf.estado, 200);
    assert.equal(pdf.bytes.subarray(0, 5).toString(), '%PDF-');
    assert.equal((await pedir('/publico/donaciones/seguimiento/' + token)).datos.estado, 'CONFIRMADA');
    assert.equal((await pedir(`/empresa/donaciones/${mia.id}/constancia`)).estado, 401, 'la de la empresa pide sesión');
  });

  it('el Inicio de la empresa, sus estadísticas y la descarga en Excel', async () => {
    const s = await entrar(admin);
    const t = await pedir('/inicio/tablero', { cookie: s });
    assert.equal(t.estado, 200);
    assert.equal(t.datos.principal, 'SUPERADMIN');
    assert.ok(t.datos.bloques.empresa.kpi);
    const { datos: { reportes } } = await pedir('/estadisticas', { cookie: s });
    assert.ok(reportes.includes('ingresos'));
    const ing = await pedir('/estadisticas/ingresos?desde=2020-01-01&hasta=2030-12-31', { cookie: s });
    assert.ok(ing.datos.datos.some((x) => x.concepto === 'Donación'), 'la donación confirmada es un ingreso');
    assert.equal((await pedir('/estadisticas/sacramentos', { cookie: s })).estado, 403);
    // Más de 1 MB: esta ruta tiene su propio límite.
    const filas = Array.from({ length: 12000 }, (_, i) => ({ etiqueta: `Valor número ${i} con un texto largo para pasar el límite`, cantidad: i, porcentaje: 0.1 }));
    const x = await pedir('/estadisticas/excel', { cookie: s, metodo: 'POST', json: { titulo: 'Prueba', hojas: [{ nombre: 'Datos', columnas: [{ campo: 'etiqueta', etiqueta: 'Valor' }, { campo: 'cantidad', etiqueta: 'Cantidad' }], filas }] } });
    assert.equal(x.estado, 200);
    assert.equal(x.bytes.subarray(0, 2).toString(), 'PK', 'es un .xlsx');
    assert.equal((await pedir('/estadisticas/excel', { cookie: s, metodo: 'POST', json: { hojas: [] } })).estado, 400);
  });

  it('el portal trae el resumen de Qué es Párroco Control y sus redes; la página completa, las secciones', async () => {
    const portal = await pedir('/publico/portal');
    assert.equal(portal.estado, 200);
    assert.ok(portal.datos.quienes.resumen.length > 20);
    assert.ok(Array.isArray(portal.datos.redes));
    const q = await pedir('/publico/quienes-somos');
    assert.ok(q.datos.secciones.length >= 1 && q.datos.canones.length >= 1);
  });
});
