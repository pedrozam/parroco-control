// Ingreso, verificación en dos pasos, recuperar la contraseña e ingreso con Google, por HTTP contra la app real. Los
// correos se leen de la consola y Google se simula: no sale nada a internet. Los usuarios de prueba se borran al final.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it, mock } from 'node:test';
import pg from 'pg';

Object.assign(process.env, { EMAIL_MODO: 'consola', GOOGLE_CLIENT_ID: 'cliente-prueba', GOOGLE_CLIENT_SECRET: 'secreto-prueba' });

const CLAVE = 'clave-de-prueba-1';
const PREFIJO = 'cuentas.prueba';
const fetchReal = globalThis.fetch;
let db;
let servidor;
let base;
let hashPassword;
let correos = [];
let respuestaGoogle = null;
// Cada prueba viene de otra dirección para no gastar los límites de intentos de las demás.
let ipPrueba = 0;

const correoDe = (nombre) => `${PREFIJO}.${nombre}@prueba.bo`;
const pausa = (ms) => new Promise((r) => { setTimeout(r, ms); });

const pedir = async (ruta, { cuerpo, cookie } = {}) => {
  const r = await fetchReal(`${base}/api/auth${ruta}`, {
    method: cuerpo === undefined ? 'GET' : 'POST',
    headers: { 'X-Requested-With': 'parroco-control', 'X-Forwarded-For': `10.9.0.${ipPrueba}, 127.0.0.1`, ...(cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const cookies = r.headers.getSetCookie().map((c) => c.split(';')[0]);
  return { estado: r.status, datos: await r.json().catch(() => ({})), sesion: cookies.find((c) => c.startsWith('pc_sesion=') && c !== 'pc_sesion='), cookies };
};

const crear = async (nombre, perfil = null) => {
  const correo = correoDe(nombre);
  const { rows } = await db.query(
    `INSERT INTO workflow.wf_usuario (correo, password_hash, nombres, apellidos, debe_cambiar_password)
     VALUES ($1, $2, 'Prueba', 'Cuentas', false) RETURNING id_usuario`, [correo, await hashPassword(CLAVE)]);
  if (perfil) await db.query('INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil) VALUES ($1, $2)', [rows[0].id_usuario, perfil]);
  return { id: rows[0].id_usuario, correo };
};

const ultimoCodigo = (correo) => {
  const texto = correos.filter((c) => c.includes(`para ${correo}:`)).at(-1) ?? '';
  return texto.match(/: (\d{6})\. Vence/)?.[1];
};
const ultimoToken = (correo) => {
  const texto = correos.filter((c) => c.includes(`para ${correo}:`) && c.includes('Recuperar')).at(-1) ?? '';
  return texto.match(/token=([\w-]+)/)?.[1];
};
const login = (correo, password = CLAVE) => pedir('/login', { cuerpo: { correo, password } });
// Espera a que termine lo que la ruta hace después de responder.
const esperarCorreo = async (leer) => {
  for (let i = 0; i < 50; i += 1) {
    if (leer()) return leer();
    await pausa(40);
  }
  return leer();
};
const borrarUsuarios = async () => {
  const filtro = `(SELECT id_usuario FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%')`;
  await db.query(`DELETE FROM workflow.wf_codigos_confirmacion WHERE id_usuario IN ${filtro}`);
  await db.query(`DELETE FROM workflow.wf_black_list_jwt WHERE id_usuario IN ${filtro}`);
  await db.query(`DELETE FROM workflow.wf_perfiles_usuario WHERE id_usuario IN ${filtro}`);
  // Quien recibe un perfil de párroco, vicario o diácono queda en el clero: ese registro y su barra de accesos se van con él.
  for (const t of ['parroquia.clero', 'workflow.wf_barra_usuario']) await db.query(`DELETE FROM ${t} WHERE id_usuario IN (SELECT id_usuario FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%')`);
  await db.query(`DELETE FROM workflow.wf_usuario WHERE correo::text LIKE '${PREFIJO}%'`);
};

before(async () => {
  db = new pg.Client();
  await db.connect();
  await borrarUsuarios();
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
  // Google se simula; lo demás, incluidas las llamadas de la prueba, va de verdad.
  globalThis.fetch = async (url, opciones) => {
    if (String(url).startsWith('https://oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify(respuestaGoogle), { status: 200 });
    }
    return fetchReal(url, opciones);
  };
});

after(async () => {
  globalThis.fetch = fetchReal;
  await borrarUsuarios();
  await db.end();
  await new Promise((r) => { servidor.close(r); });
  mock.restoreAll();
  const { pool } = await import('../src/db/pool.js');
  await pool.end();
});

beforeEach(async () => {
  ipPrueba += 1;
  correos = [];
  await borrarUsuarios();
});

describe('ingreso con contraseña y segundo paso', () => {
  it('sin verificación en dos pasos entra directo', async () => {
    const u = await crear('directo');
    const r = await login(u.correo);
    assert.equal(r.estado, 200);
    assert.ok(r.sesion);
    assert.equal(r.datos.requiereCodigo, undefined);
    assert.equal((await pedir('/sesion', { cookie: r.sesion })).estado, 200);
  });

  it('el perfil de empresa exige el código y no da sesión hasta confirmarlo', async () => {
    const u = await crear('empresa', 'SUPERADMIN');
    const r = await login(u.correo);
    assert.equal(r.estado, 200);
    assert.equal(r.datos.requiereCodigo, true);
    assert.equal(r.sesion, undefined);
    assert.ok(!r.datos.correoOculto.includes('cuentas.prueba'));

    const malo = await pedir('/login/codigo', { cuerpo: { desafio: r.datos.desafio, codigo: '000000' === ultimoCodigo(u.correo) ? '111111' : '000000' } });
    assert.equal(malo.estado, 400);
    assert.equal(malo.sesion, undefined);

    const bien = await pedir('/login/codigo', { cuerpo: { desafio: r.datos.desafio, codigo: ultimoCodigo(u.correo) } });
    assert.equal(bien.estado, 200);
    assert.ok(bien.sesion);
    assert.equal(bien.datos.esEmpresa, true);
    assert.equal((await pedir('/sesion', { cookie: bien.sesion })).estado, 200);

    // El código sirve una sola vez.
    assert.equal((await pedir('/login/codigo', { cuerpo: { desafio: r.datos.desafio, codigo: ultimoCodigo(u.correo) } })).estado, 400);
  });

  it('el desafío no sirve como sesión ni se puede inventar', async () => {
    const u = await crear('desafio', 'SOPORTE');
    const r = await login(u.correo);
    assert.equal((await pedir('/sesion', { cookie: `pc_sesion=${r.datos.desafio}` })).estado, 401);
    assert.equal((await pedir('/login/codigo', { cuerpo: { desafio: 'inventado', codigo: '123456' } })).estado, 401);
  });

  it('una contraseña equivocada no envía código', async () => {
    const u = await crear('malaclave', 'SUPERADMIN');
    assert.equal((await login(u.correo, 'otra-clave-cualquiera')).estado, 401);
    assert.equal(correos.length, 0);
  });

  it('los códigos equivocados bloquean la cuenta', async () => {
    const u = await crear('bloqueo', 'SUPERADMIN');
    const r = await login(u.correo);
    const malo = ultimoCodigo(u.correo) === '000000' ? '111111' : '000000';
    const { rows } = await db.query(`SELECT valor::integer AS n FROM parametricas.par_configuracion WHERE clave = 'LOGIN_INTENTOS_MAXIMOS'`);
    for (let i = 0; i < rows[0].n; i += 1) {
      assert.equal((await pedir('/login/codigo', { cuerpo: { desafio: r.datos.desafio, codigo: malo } })).estado, 400);
    }
    assert.equal((await pedir('/login/codigo', { cuerpo: { desafio: r.datos.desafio, codigo: ultimoCodigo(u.correo) } })).estado, 423);
    assert.equal((await login(u.correo)).estado, 423);
  });

  it('otro intento seguido no manda otro correo y el código anterior sigue valiendo', async () => {
    const u = await crear('reenvio', 'SUPERADMIN');
    await login(u.correo);
    const r = await login(u.correo);
    assert.equal(correos.length, 1);
    const reenvio = await pedir('/login/codigo/reenviar', { cuerpo: { desafio: r.datos.desafio } });
    assert.equal(reenvio.estado, 200);
    assert.equal(correos.length, 1);
    const bien = await pedir('/login/codigo', { cuerpo: { desafio: reenvio.datos.desafio, codigo: ultimoCodigo(u.correo) } });
    assert.ok(bien.sesion);
  });
});

describe('mi cuenta', () => {
  it('activa el segundo paso con contraseña y código, y lo desactiva', async () => {
    const u = await crear('opcional');
    const { sesion } = await login(u.correo);
    assert.equal((await pedir('/cuenta', { cookie: sesion })).datos.mfaActivo, false);

    assert.equal((await pedir('/mfa/codigo', { cookie: sesion, cuerpo: { password: 'equivocada-123' } })).estado, 400);
    assert.equal(correos.length, 0);
    assert.equal((await pedir('/mfa', { cookie: sesion, cuerpo: { activo: true, codigo: '123456' } })).estado, 400);

    assert.equal((await pedir('/mfa/codigo', { cookie: sesion, cuerpo: { password: CLAVE } })).estado, 200);
    assert.equal((await pedir('/mfa', { cookie: sesion, cuerpo: { activo: true, codigo: ultimoCodigo(u.correo) } })).estado, 200);
    assert.equal((await pedir('/cuenta', { cookie: sesion })).datos.mfaActivo, true);
    assert.equal((await login(u.correo)).datos.requiereCodigo, true);

    await db.query(`UPDATE workflow.wf_codigos_confirmacion SET creado_en = now() - interval '1 hour' WHERE id_usuario = $1`, [u.id]);
    await pedir('/mfa/codigo', { cookie: sesion, cuerpo: { password: CLAVE } });
    assert.equal((await pedir('/mfa', { cookie: sesion, cuerpo: { activo: false, codigo: ultimoCodigo(u.correo) } })).estado, 200);
    assert.ok((await login(u.correo)).sesion);
  });

  it('un perfil obligado no la puede apagar', async () => {
    const u = await crear('obligado', 'SOPORTE');
    await login(u.correo);
    const codigo = ultimoCodigo(u.correo);
    const { sesion } = await pedir('/login/codigo', { cuerpo: { desafio: (await login(u.correo)).datos.desafio, codigo } });
    const c = await pedir('/cuenta', { cookie: sesion });
    assert.equal(c.datos.mfaObligatorio, true);
    assert.equal(c.datos.mfaActivo, true);
    assert.equal((await pedir('/mfa', { cookie: sesion, cuerpo: { activo: false, codigo: '123456' } })).estado, 400);
    const { rows } = await db.query('SELECT workflow.f_cambiar_mfa($1, false) AS ok', [u.id]);
    assert.equal(rows[0].ok, false);
  });

  it('cambiar la contraseña cierra las otras sesiones y deja abierta la actual', async () => {
    const u = await crear('cambio');
    const otra = (await login(u.correo)).sesion;
    const esta = (await login(u.correo)).sesion;
    await pausa(1100);
    const r = await pedir('/cambiar-password', { cookie: esta, cuerpo: { actual: CLAVE, nueva: 'clave-nueva-2026' } });
    assert.equal(r.estado, 200);
    assert.ok(r.sesion);
    assert.equal((await pedir('/sesion', { cookie: otra })).estado, 401);
    assert.equal((await pedir('/sesion', { cookie: esta })).estado, 401);
    assert.equal((await pedir('/sesion', { cookie: r.sesion })).estado, 200);
  });
});

describe('recuperar la contraseña', () => {
  it('responde igual exista o no la cuenta, y sólo envía si existe', async () => {
    const u = await crear('existe');
    const a = await pedir('/recuperar', { cuerpo: { correo: u.correo } });
    const b = await pedir('/recuperar', { cuerpo: { correo: correoDe('no-existe') } });
    assert.equal(a.estado, 200);
    assert.deepEqual(a.datos, b.datos);
    assert.ok(await esperarCorreo(() => ultimoToken(u.correo)));
    assert.equal(correos.filter((c) => c.includes('no-existe')).length, 0);
  });

  it('una cuenta inactiva no recibe el enlace', async () => {
    const u = await crear('inactiva');
    await db.query(`UPDATE workflow.wf_usuario SET estado_wf = 'INACTIVO' WHERE id_usuario = $1`, [u.id]);
    await pedir('/recuperar', { cuerpo: { correo: u.correo } });
    await pausa(300);
    assert.equal(correos.length, 0);
  });

  it('cambia la contraseña una sola vez, cierra las sesiones y desbloquea', async () => {
    const u = await crear('recupera');
    const abierta = (await login(u.correo)).sesion;
    await db.query(`UPDATE workflow.wf_usuario SET bloqueado_hasta = now() + interval '1 hour', intentos_fallidos = 5 WHERE id_usuario = $1`, [u.id]);
    await pedir('/recuperar', { cuerpo: { correo: u.correo } });
    const token = await esperarCorreo(() => ultimoToken(u.correo));
    await pausa(1100);

    assert.equal((await pedir('/restablecer', { cuerpo: { token, nueva: 'corta' } })).estado, 400);
    assert.equal((await pedir('/restablecer', { cuerpo: { token: 'inventado', nueva: 'clave-recuperada-1' } })).estado, 400);
    assert.equal((await pedir('/restablecer', { cuerpo: { token, nueva: 'clave-recuperada-1' } })).estado, 200);
    assert.equal((await pedir('/restablecer', { cuerpo: { token, nueva: 'clave-recuperada-2' } })).estado, 400);

    assert.equal((await pedir('/sesion', { cookie: abierta })).estado, 401);
    assert.equal((await login(u.correo)).estado, 401);
    assert.ok((await login(u.correo, 'clave-recuperada-1')).sesion);
    await esperarCorreo(() => correos.some((c) => c.includes('cambió')));
    assert.ok(correos.some((c) => c.includes('cambió')));
  });

  it('el enlace vencido no sirve y el token no se guarda en claro', async () => {
    const u = await crear('vencido');
    await pedir('/recuperar', { cuerpo: { correo: u.correo } });
    const token = await esperarCorreo(() => ultimoToken(u.correo));
    const { rows } = await db.query('SELECT codigo_hash FROM workflow.wf_codigos_confirmacion WHERE id_usuario = $1', [u.id]);
    assert.notEqual(rows[0].codigo_hash, token);
    await db.query(`UPDATE workflow.wf_codigos_confirmacion SET expira_en = now() - interval '1 minute' WHERE id_usuario = $1`, [u.id]);
    assert.equal((await pedir('/restablecer', { cuerpo: { token, nueva: 'clave-recuperada-1' } })).estado, 400);
  });

  it('recuperar la contraseña no se salta el segundo paso y anula el que estaba en curso', async () => {
    const u = await crear('conmfa', 'SUPERADMIN');
    const previo = await login(u.correo);
    await pedir('/recuperar', { cuerpo: { correo: u.correo } });
    const token = await esperarCorreo(() => ultimoToken(u.correo));
    await pausa(1100);
    const r = await pedir('/restablecer', { cuerpo: { token, nueva: 'clave-recuperada-1' } });
    assert.equal(r.estado, 200);
    assert.equal(r.sesion, undefined);
    assert.equal((await pedir('/login/codigo', { cuerpo: { desafio: previo.datos.desafio, codigo: ultimoCodigo(u.correo) } })).estado, 401);
    const nuevo = await login(u.correo, 'clave-recuperada-1');
    assert.equal(nuevo.datos.requiereCodigo, true);
    assert.equal(nuevo.sesion, undefined);
  });
});

describe('ingreso con Google', () => {
  const idToken = (d) => `x.${Buffer.from(JSON.stringify(d)).toString('base64url')}.y`;
  // Hace el viaje a Google: pide la dirección, toma el estado y su nonce, y arma lo que Google devolvería.
  const viaje = async (datos) => {
    const r = await pedir('/google/url');
    const url = new URL(r.datos.url);
    assert.equal(url.searchParams.get('scope'), 'openid email');
    const estado = url.searchParams.get('state');
    const cookie = r.cookies.find((c) => c.startsWith('pc_google_estado='));
    respuestaGoogle = {
      id_token: idToken({ iss: 'https://accounts.google.com', aud: 'cliente-prueba', exp: Math.floor(Date.now() / 1000) + 300,
        nonce: url.searchParams.get('nonce'), email_verified: true, ...datos }),
    };
    return { estado, cookie };
  };
  const volver = ({ estado, cookie }) => pedir('/google', { cookie, cuerpo: { codigo: 'codigo-google', estado } });

  it('dice si está disponible', async () => {
    assert.equal((await pedir('/opciones')).datos.google, true);
  });

  it('entra con una cuenta ya creada y queda ligada a esa cuenta de Google', async () => {
    const u = await crear('google');
    const r = await volver(await viaje({ sub: 'sub-prueba-1', email: u.correo.toUpperCase() }));
    assert.equal(r.estado, 200);
    assert.ok(r.sesion);
    assert.equal((await pedir('/cuenta', { cookie: r.sesion })).datos.googleVinculado, true);

    const otra = await volver(await viaje({ sub: 'sub-prueba-2', email: u.correo }));
    assert.equal(otra.estado, 401);
    assert.equal(otra.sesion, undefined);
    assert.ok((await volver(await viaje({ sub: 'sub-prueba-1', email: u.correo }))).sesion);
  });

  it('no crea cuentas', async () => {
    const correo = correoDe('sin-cuenta');
    const r = await volver(await viaje({ sub: 'sub-prueba-3', email: correo }));
    assert.equal(r.estado, 401);
    const { rows } = await db.query('SELECT 1 FROM workflow.wf_usuario WHERE correo = $1', [correo]);
    assert.equal(rows.length, 0);
  });

  it('pide igual el segundo paso a quien lo tiene', async () => {
    const u = await crear('googlemfa', 'SUPERADMIN');
    const r = await volver(await viaje({ sub: 'sub-prueba-4', email: u.correo }));
    assert.equal(r.datos.requiereCodigo, true);
    assert.equal(r.sesion, undefined);
    const bien = await pedir('/login/codigo', { cuerpo: { desafio: r.datos.desafio, codigo: ultimoCodigo(u.correo) } });
    assert.ok(bien.sesion);
  });

  it('rechaza un correo sin confirmar, otro cliente, otro intento y una cuenta bloqueada', async () => {
    const u = await crear('googlerechazo');
    const base2 = { sub: 'sub-prueba-5', email: u.correo };
    assert.equal((await volver(await viaje({ ...base2, email_verified: false }))).estado, 400);
    assert.equal((await volver(await viaje({ ...base2, aud: 'otro-cliente' }))).estado, 400);
    assert.equal((await volver(await viaje({ ...base2, nonce: 'otro' }))).estado, 400);
    assert.equal((await volver(await viaje({ ...base2, iss: 'https://otro.example' }))).estado, 400);
    assert.equal((await volver(await viaje({ ...base2, exp: 1 }))).estado, 400);

    const v = await viaje(base2);
    assert.equal((await pedir('/google', { cuerpo: { codigo: 'c', estado: v.estado } })).estado, 400);
    assert.equal((await pedir('/google', { cookie: v.cookie, cuerpo: { codigo: 'c', estado: 'otro-estado' } })).estado, 400);

    await db.query(`UPDATE workflow.wf_usuario SET bloqueado_hasta = now() + interval '1 hour' WHERE id_usuario = $1`, [u.id]);
    assert.equal((await volver(await viaje(base2))).estado, 423);
  });

  it('al cambiar de correo deja de reconocer la cuenta de Google anterior', async () => {
    const u = await crear('googlecambia');
    await volver(await viaje({ sub: 'sub-prueba-6', email: u.correo }));
    const nuevo = correoDe('googlecambia2');
    await db.query('UPDATE workflow.wf_usuario SET correo = $2 WHERE id_usuario = $1', [u.id, nuevo]);
    const { rows } = await db.query('SELECT google_sub FROM workflow.wf_usuario WHERE id_usuario = $1', [u.id]);
    assert.equal(rows[0].google_sub, null);
  });
});
