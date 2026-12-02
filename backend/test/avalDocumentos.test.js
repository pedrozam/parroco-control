// Carta aval institucional y manuales por perfil, por HTTP y con una carpeta de archivos temporal.
// Crea su propia parroquia (con su párroco titular), un administrador y una secretaria, y los borra al terminar.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it, mock } from 'node:test';
import jwt from 'jsonwebtoken';
import pg from 'pg';

const carpeta = await mkdtemp(path.join(tmpdir(), 'pc-aval-'));
Object.assign(process.env, { EMAIL_MODO: 'consola', ARCHIVOS_DIR: carpeta });

const PREFIJO = 'aval.prueba';
let PARROQUIA;
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
let db;
let servidor;
let base;
let admin;
let secretaria;
let parroco;
let susc;
let plantillaAntes;
let ip = 0;

const sesion = (id) => `pc_sesion=${jwt.sign({ correo: 'x', nombre: 'x' }, process.env.JWT_SECRET, { algorithm: 'HS256', subject: String(id), jwtid: randomUUID(), expiresIn: '1h' })}`;
const pedir = async (ruta, { cookie, parroquia, metodo = 'GET', cuerpo, json } = {}) => {
  ip += 1;
  const r = await fetch(`${base}/api${ruta}`, {
    method: metodo,
    headers: {
      'X-Requested-With': 'parroco-control', 'X-Forwarded-For': `10.9.0.${ip}, 127.0.0.1`, Cookie: cookie,
      ...(parroquia ? { 'X-Parroquia': String(parroquia) } : {}),
      ...(json ? { 'Content-Type': 'application/json' } : cuerpo ? { 'Content-Type': 'application/octet-stream' } : {}),
    },
    body: json ? JSON.stringify(json) : cuerpo,
  });
  const bytes = Buffer.from(await r.arrayBuffer());
  return { estado: r.status, bytes, tipo: r.headers.get('content-type'), datos: r.headers.get('content-type')?.includes('json') ? JSON.parse(bytes) : null };
};

const borrar = async () => {
  const u = `(SELECT id_usuario FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%')`;
  await db.query(`DELETE FROM empresa.documentos WHERE titulo LIKE 'Prueba aval %'`);
  const { rows: lugares } = await db.query(`SELECT pa.id_parroquia, pa.id_suscripcion FROM parroquia.parroquias pa JOIN empresa.suscripciones s ON s.id_suscripcion = pa.id_suscripcion
    WHERE s.id_titular IN ${u}`);
  const { rows: fks } = await db.query(`SELECT c.conrelid::regclass t, a.attname col FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.confrelid = 'parroquia.parroquias'::regclass`);
  for (const l of lugares) {
    for (const f of fks) await db.query(`DELETE FROM ${f.t} WHERE ${f.col} = $1`, [l.id_parroquia]);
    await db.query('DELETE FROM parroquia.parroquias WHERE id_parroquia = $1', [l.id_parroquia]);
  }
  for (const s of new Set(lugares.map((l) => l.id_suscripcion))) {
    await db.query('DELETE FROM empresa.contratos WHERE id_suscripcion = $1', [s]);
    await db.query('DELETE FROM empresa.suscripciones WHERE id_suscripcion = $1', [s]);
  }
  for (const t of ['empresa.confidencialidad_aceptaciones', 'workflow.wf_codigos_confirmacion', 'workflow.wf_black_list_jwt', 'workflow.wf_perfiles_usuario']) {
    await db.query(`DELETE FROM ${t} WHERE id_usuario IN ${u}`);
  }
  // Quien recibe un perfil de párroco, vicario o diácono queda en el clero: ese registro y su barra de accesos se van con él.
  for (const t of ['parroquia.clero', 'workflow.wf_barra_usuario']) await db.query(`DELETE FROM ${t} WHERE id_usuario IN (SELECT id_usuario FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%')`);
  await db.query(`DELETE FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%'`);
};

// Parroquia nueva con su párroco titular, creada como la crea la administración.
const crearParroquia = async (idAdmin) => {
  await db.query('BEGIN');
  await db.query(`SELECT workflow.f_establecer_contexto($1, NULL), set_config('pc.clave_maestra', $2, true)`, [idAdmin, process.env.PC_CLAVE_MAESTRA]);
  const r = (await db.query('CALL parroquia.p_gestion_parroquia($1)', [JSON.stringify({
    transaccion: 'CREAR_PARROQUIA', nombre: 'Parroquia Prueba Aval', correo: `${PREFIJO}.parroco@prueba.bo`, nombres: 'Pablo', apellidos: 'Aval', password_hash: 'x',
    id_circunscripcion: 1, id_territorio: 157,
  })])).rows[0];
  await db.query('COMMIT');
  assert.equal(r.correcto, true, r.notificacion);
  return r.datoadicional;
};

const usuario = async (nombre, perfil, parroquia = null) => {
  const { rows } = await db.query(`INSERT INTO workflow.wf_usuario (correo, password_hash, nombres, apellidos, debe_cambiar_password) VALUES ($1, 'x', 'Prueba', $2, false) RETURNING id_usuario`,
    [`${PREFIJO}.${nombre}@prueba.bo`, nombre]);
  await db.query('INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_parroquia) VALUES ($1, $2, $3)', [rows[0].id_usuario, perfil, parroquia]);
  await aceptar(rows[0].id_usuario);
  return rows[0].id_usuario;
};
const aceptar = async (idUsuario) => {
  // Acuerdos de confidencialidad aceptados, para que la sesión no quede pendiente.
  await db.query(`INSERT INTO empresa.confidencialidad_aceptaciones (id_usuario, id_version)
                  SELECT $1, (x ->> 'id')::integer FROM jsonb_array_elements(empresa.f_confidencialidad_pendiente($1)) x`, [idUsuario]);
};

before(async () => {
  db = new pg.Client();
  await db.connect();
  await borrar();
  plantillaAntes = (await db.query('SELECT titulo, texto, aviso FROM empresa.carta_aval_plantilla')).rows[0];
  const { app } = await import('../src/app.js');
  servidor = app.listen(0);
  await new Promise((r) => { servidor.once('listening', r); });
  base = `http://127.0.0.1:${servidor.address().port}`;
  mock.method(console, 'error', () => {});
  const idAdmin = await usuario('admin', 'SUPERADMIN');
  admin = sesion(idAdmin);
  PARROQUIA = await crearParroquia(idAdmin);
  secretaria = sesion(await usuario('secretaria', 'SECRETARIA', PARROQUIA));
  const s = (await db.query('SELECT p.id_suscripcion, s.id_titular FROM parroquia.parroquias p JOIN empresa.suscripciones s USING (id_suscripcion) WHERE p.id_parroquia = $1', [PARROQUIA])).rows[0];
  susc = s.id_suscripcion;
  await aceptar(s.id_titular);
  parroco = sesion(s.id_titular);
});

after(async () => {
  await borrar();
  await db.query('UPDATE empresa.carta_aval_plantilla SET titulo = $1, texto = $2, aviso = $3', [plantillaAntes.titulo, plantillaAntes.texto, plantillaAntes.aviso]);
  await new Promise((r) => { servidor.close(r); });
  await db.end();
  mock.restoreAll();
});

describe('carta aval institucional', () => {
  let carta;

  it('la parroquia no ve nada hasta que la empresa genera la carta', async () => {
    const r = await pedir('/parroquia/suscripcion/cartas-aval', { cookie: parroco, parroquia: PARROQUIA });
    assert.equal(r.estado, 200);
    assert.deepEqual(r.datos.parroquias, []);
  });

  it('la empresa genera la carta con los datos de la parroquia y la fecha del día', async () => {
    let r = await pedir(`/empresa/cobro/cartas-aval?id_suscripcion=${susc}`, { cookie: admin });
    const fila = r.datos.parroquias.find((p) => p.id_parroquia === PARROQUIA);
    assert.ok(fila?.puede_generar, JSON.stringify(r.datos));
    r = await pedir('/empresa/cobro/cartas-aval', { cookie: admin, metodo: 'POST', json: { transaccion: 'GENERAR_CARTA_AVAL', id_parroquia: PARROQUIA } });
    assert.equal(r.estado, 200, JSON.stringify(r.datos));
    carta = r.datos.id;
    const { texto, aviso, parroco: nombre } = (await db.query('SELECT texto, aviso, parroco FROM empresa.cartas_aval WHERE id_carta_aval = $1', [carta])).rows[0];
    assert.doesNotMatch(texto, /\{\{/);
    assert.match(texto, /Parroquia Prueba Aval/);
    assert.match(texto, new RegExp(String(new Date().getFullYear())));
    assert.match(aviso, /Parroquia Prueba Aval/);
    assert.ok(nombre);
    r = await pedir('/empresa/cobro/cartas-aval', { cookie: admin, metodo: 'POST', json: { transaccion: 'GENERAR_CARTA_AVAL', id_parroquia: PARROQUIA } });
    assert.equal(r.estado, 400, 'una sola carta vigente por parroquia');
  });

  it('el PDF se genera y la parroquia ve el aviso, pero no el escaneo todavía', async () => {
    let r = await pedir(`/empresa/cobro/cartas-aval/${carta}/pdf`, { cookie: admin });
    assert.equal(r.estado, 200);
    assert.equal(r.bytes.subarray(0, 5).toString(), '%PDF-');
    r = await pedir('/parroquia/suscripcion/cartas-aval', { cookie: parroco, parroquia: PARROQUIA });
    assert.equal(r.datos.parroquias.length, 1);
    assert.match(r.datos.parroquias[0].carta.aviso, /proyecto de grado/);
    assert.equal(r.datos.parroquias[0].carta.tiene_firmado, false);
    assert.deepEqual(r.datos.parroquias[0].carta.acciones, []);
    r = await pedir(`/parroquia/suscripcion/cartas-aval/${carta}/firmado`, { cookie: parroco, parroquia: PARROQUIA });
    assert.equal(r.estado, 404);
  });

  it('la empresa sube el escaneo, lo reemplaza y la parroquia lo descarga', async () => {
    let r = await pedir(`/empresa/cobro/cartas-aval/${carta}/firmado`, { cookie: admin, metodo: 'POST', cuerpo: PDF });
    assert.equal(r.estado, 200, JSON.stringify(r.datos));
    r = await pedir(`/empresa/cobro/cartas-aval/${carta}/firmado`, { cookie: admin, metodo: 'POST', cuerpo: PDF });
    assert.match(r.datos.mensaje, /reemplazado/);
    assert.equal((await readdir(path.join(carpeta, 'suscripciones', 'cartas-aval'))).length, 1, 'el escaneo anterior se borra');
    r = await pedir(`/parroquia/suscripcion/cartas-aval/${carta}/firmado`, { cookie: parroco, parroquia: PARROQUIA });
    assert.equal(r.estado, 200);
    assert.equal(r.bytes.subarray(0, 5).toString(), '%PDF-');
  });

  it('otros perfiles de la parroquia no ven la carta y no se sube un archivo que no es PDF ni imagen', async () => {
    let r = await pedir(`/parroquia/suscripcion/cartas-aval/${carta}/firmado`, { cookie: secretaria, parroquia: PARROQUIA });
    assert.equal(r.estado, 404);
    r = await pedir(`/empresa/cobro/cartas-aval/${carta}/firmado`, { cookie: admin, metodo: 'POST', cuerpo: Buffer.from('hola') });
    assert.equal(r.estado, 400);
  });

  it('la plantilla rechaza variables que no existen y al anular la parroquia deja de ver el aviso', async () => {
    let r = await pedir('/empresa/cobro/cartas-aval/admin', { cookie: admin });
    assert.ok(r.datos.variables.includes('parroco'));
    r = await pedir('/empresa/cobro/cartas-aval/plantilla', { cookie: admin, metodo: 'POST', json: { ...r.datos.plantilla, texto: `${r.datos.plantilla.texto} {{no_existe}}` } });
    assert.equal(r.estado, 400);
    r = await pedir('/empresa/cobro/cartas-aval', { cookie: admin, metodo: 'POST', json: { transaccion: 'ANULAR_CARTA_AVAL', id: carta, motivo: 'Prueba de anulación' } });
    assert.equal(r.estado, 200);
    r = await pedir('/parroquia/suscripcion/cartas-aval', { cookie: parroco, parroquia: PARROQUIA });
    assert.deepEqual(r.datos.parroquias, []);
  });
});

describe('manuales y documentos por perfil', () => {
  const ids = {};
  const subir = async (titulo, categoria, perfiles) => {
    const qs = new URLSearchParams({ titulo, categoria, perfiles: perfiles.join(','), descripcion: 'Documento de prueba' });
    const r = await pedir(`/empresa/documentos?${qs}`, { cookie: admin, metodo: 'POST', cuerpo: PDF });
    assert.equal(r.estado, 201, JSON.stringify(r.datos));
    return r.datos.id;
  };
  const titulos = async (cookie, parroquia) => (await pedir('/documentos', { cookie, parroquia })).datos.categorias.flatMap((c) => c.documentos.map((d) => d.titulo));

  it('la empresa sube manuales para distintos perfiles', async () => {
    ids.sec = await subir('Prueba aval Secretaría', 'MANUAL_USUARIO', ['SECRETARIA']);
    ids.cont = await subir('Prueba aval Contador', 'MANUAL_USUARIO', ['CONTADOR']);
    ids.mov = await subir('Prueba aval Organizador', 'MANUAL_USUARIO', ['ORGANIZADOR']);
    ids.tec = await subir('Prueba aval Técnico', 'MANUAL_TECNICO', ['SUPERADMIN']);
    const r = await pedir(`/empresa/documentos?${new URLSearchParams({ titulo: 'Prueba aval sin perfil', categoria: 'OTRO' })}`, { cookie: admin, metodo: 'POST', cuerpo: PDF });
    assert.equal(r.estado, 400, 'debe elegir al menos un perfil');
  });

  it('cada usuario ve los de sus perfiles; el párroco, los operativos de la parroquia; la empresa, todos', async () => {
    const sec = await titulos(secretaria, PARROQUIA);
    assert.ok(sec.includes('Prueba aval Secretaría'));
    assert.ok(!sec.includes('Prueba aval Contador') && !sec.includes('Prueba aval Técnico'));
    const par = await titulos(parroco, PARROQUIA);
    assert.ok(par.includes('Prueba aval Secretaría') && par.includes('Prueba aval Contador'));
    assert.ok(!par.includes('Prueba aval Organizador'), 'los del movimiento no son de la parroquia');
    assert.ok(!par.includes('Prueba aval Técnico'));
    const emp = await titulos(admin);
    for (const t of ['Prueba aval Secretaría', 'Prueba aval Contador', 'Prueba aval Organizador', 'Prueba aval Técnico']) assert.ok(emp.includes(t), t);
  });

  it('el PDF se abre sólo si el perfil puede verlo, y oculto sólo lo ve la empresa', async () => {
    let r = await pedir(`/documentos/${ids.sec}/archivo`, { cookie: secretaria, parroquia: PARROQUIA });
    assert.equal(r.estado, 200);
    assert.equal(r.tipo, 'application/pdf');
    r = await pedir(`/documentos/${ids.tec}/archivo`, { cookie: secretaria, parroquia: PARROQUIA });
    assert.equal(r.estado, 404);
    r = await pedir('/empresa/documentos/gestion', { cookie: admin, metodo: 'POST', json: { transaccion: 'OCULTAR_DOCUMENTO', id: ids.sec } });
    assert.equal(r.estado, 200);
    assert.ok(!(await titulos(secretaria, PARROQUIA)).includes('Prueba aval Secretaría'));
    assert.ok((await titulos(admin)).includes('Prueba aval Secretaría') === false, 'oculto no se lista ni para la empresa en su menú');
    r = await pedir('/empresa/documentos', { cookie: admin });
    assert.equal(r.datos.documentos.find((d) => d.id === ids.sec).visible, false);
  });

  it('reemplazar el PDF borra el anterior y eliminar quita el archivo', async () => {
    const antes = (await readdir(path.join(carpeta, 'documentos'))).length;
    let r = await pedir(`/empresa/documentos/${ids.cont}/archivo?version=2`, { cookie: admin, metodo: 'POST', cuerpo: PDF });
    assert.equal(r.estado, 200, JSON.stringify(r.datos));
    assert.equal((await readdir(path.join(carpeta, 'documentos'))).length, antes);
    r = await pedir('/empresa/documentos/gestion', { cookie: admin, metodo: 'POST', json: { transaccion: 'ELIMINAR_DOCUMENTO', id: ids.cont } });
    assert.equal(r.estado, 200);
    assert.equal((await readdir(path.join(carpeta, 'documentos'))).length, antes - 1);
  });

  it('la secretaria no administra documentos', async () => {
    const r = await pedir('/empresa/documentos', { cookie: secretaria });
    assert.equal(r.estado, 403);
  });
});
