// Pruebas del núcleo contra la base de desarrollo. Cada prueba corre como dueño en una transacción
// que se revierte y usa SET LOCAL ROLE pc_app para comportarse igual que la aplicación: RLS activo y
// sin privilegios de dueño. No dejan datos en la base.
import { after, before, beforeEach, afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

const MAESTRA = process.env.PC_CLAVE_MAESTRA;
const TOTAL_SEDES = 112;
let c;

const q = async (sql, v) => (await c.query(sql, v)).rows;

const comoApp = async (idUsuario, idParroquia) => {
  await c.query('RESET ROLE');
  await c.query('SET LOCAL ROLE pc_app');
  const [{ ok }] = await q(`SELECT workflow.f_establecer_contexto($1, $2) AS ok, set_config('pc.clave_maestra', $3, true)`, [idUsuario, idParroquia, MAESTRA]);
  return ok;
};

const comoDueno = () => c.query('RESET ROLE');

const llamar = async (proc, datos) => (await q(`CALL ${proc}($1)`, [JSON.stringify(datos)]))[0];

const usuario = async (correo, perfil = null) => {
  await comoDueno();
  const [{ id_usuario: id }] = await q(
    `INSERT INTO workflow.wf_usuario (correo, password_hash, nombres, apellidos) VALUES ($1, 'x', 'N', 'A') RETURNING id_usuario`, [correo]);
  if (perfil) await q(`INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil) VALUES ($1, $2)`, [id, perfil]);
  return id;
};

const asignar = async (idUsuario, perfil, idParroquia) => {
  await comoDueno();
  await q(`INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_parroquia) VALUES ($1, $2, $3)`, [idUsuario, perfil, idParroquia]);
};

const crearParroquia = async (admin, nombre, correo) => {
  await comoApp(admin, null);
  const r = await llamar('parroquia.p_gestion_parroquia', {
    transaccion: 'CREAR_PARROQUIA', nombre, correo, nombres: 'Juan', apellidos: 'Pérez', password_hash: 'x', id_circunscripcion: 1, id_territorio: 157,
  });
  assert.equal(r.correcto, true, r.notificacion);
  return r.datoadicional;
};

const idPorCorreo = async (correo) => {
  await comoDueno();
  return (await q('SELECT id_usuario FROM workflow.wf_usuario WHERE correo = $1', [correo]))[0].id_usuario;
};

before(async () => {
  c = new pg.Client();
  await c.connect();
});
after(() => c.end());
beforeEach(() => c.query('BEGIN'));
afterEach(() => c.query('ROLLBACK'));

describe('datos iniciales', () => {
  it('replica el territorio y el combo único encuentra el municipio', async () => {
    const [{ n }] = await q('SELECT count(*)::int n FROM parametricas.par_territorial');
    assert.equal(n, 464);
    const [fila] = await q(`SELECT * FROM parametricas.f_buscar_territorio('achacachi')`);
    assert.equal(fila.etiqueta, 'Achacachi — La Paz');
    const conTilde = await q(`SELECT * FROM parametricas.f_buscar_territorio('COPACABANA')`);
    assert.ok(conTilde.length > 0);
  });

  it('el árbol eclesiástico cuelga de las arquidiócesis', async () => {
    const [f] = await q(`SELECT p.codigo FROM parametricas.par_eclesiastico h JOIN parametricas.par_eclesiastico p ON p.id_circunscripcion = h.id_padre WHERE h.codigo = 'DIO_EL_ALTO'`);
    assert.equal(f.codigo, 'ARQ_LA_PAZ');
  });

  it('carga las 18 jurisdicciones de Bolivia y el combo no mezcla las vicarías', async () => {
    const lista = await q(`SELECT * FROM parametricas.f_buscar_circunscripcion('', 50)`);
    assert.equal(lista.length, 18);
    assert.ok(lista.some((j) => j.nombre === 'Obispado Castrense de Bolivia'));
    assert.ok(lista.some((j) => j.nombre === 'Vicariato Apostólico de Camiri'));
  });

  it('el directorio trae todas las sedes de La Paz y sólo ofrece las que pueden suscribirse', async () => {
    const [{ n }] = await q('SELECT count(*)::int n FROM parametricas.par_sedes');
    assert.equal(n, TOTAL_SEDES);
    const [cat] = await q(`SELECT * FROM parametricas.f_buscar_sede('catedral metropolitana')`);
    assert.match(cat.direccion, /^Plaza Murillo/);
    assert.match(cat.etiqueta, / — Vicaría Central$/);
    assert.equal((await q(`SELECT * FROM parametricas.f_buscar_sede('capilla azul')`)).length, 0);
    assert.ok((await q(`SELECT * FROM parametricas.f_buscar_sede('vicaria munaypata', 50)`)).length > 1);
  });

  it('la comunión a domicilio y la reconciliación quedan configuradas', async () => {
    const tipos = await q(`SELECT codigo, atributos FROM parametricas.f_clasificador('TIPO_SACRAMENTO')`);
    assert.equal(tipos.length, 7);
    const comunion = tipos.find((t) => t.codigo === 'COMUNION_DOMICILIO');
    assert.deepEqual(comunion.atributos.ministros, ['SACERDOTE', 'PERSONA_AUTORIZADA']);
    assert.equal(comunion.atributos.a_domicilio, true);
    assert.equal(tipos.find((t) => t.codigo === 'RECONCILIACION').atributos.registro_por_persona, false);
  });
});

describe('aislamiento entre parroquias', () => {
  let admin, a, b, otra, parrocoA, parrocoOtra;

  beforeEach(async () => {
    admin = await usuario('admin@prueba.bo', 'SUPERADMIN');
    a = await crearParroquia(admin, 'Parroquia A', 'parroco.a@prueba.bo');
    b = await crearParroquia(admin, 'Parroquia B', 'parroco.a@prueba.bo');
    otra = await crearParroquia(admin, 'Parroquia C', 'parroco.c@prueba.bo');
    parrocoA = await idPorCorreo('parroco.a@prueba.bo');
    parrocoOtra = await idPorCorreo('parroco.c@prueba.bo');
  });

  it('un párroco con dos parroquias comparte suscripción; otro párroco no', async () => {
    await comoDueno();
    const filas = await q('SELECT id_parroquia, id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = ANY($1)', [[a, b, otra]]);
    const s = Object.fromEntries(filas.map((f) => [f.id_parroquia, f.id_suscripcion]));
    assert.equal(s[a], s[b]);
    assert.notEqual(s[a], s[otra]);
  });

  it('una sede del directorio sólo se registra una vez', async () => {
    const [{ id }] = await q(`SELECT id FROM parametricas.f_buscar_sede('catedral metropolitana')`);
    const datos = { transaccion: 'CREAR_PARROQUIA', id_sede: id, nombre: 'Catedral', correo: 'parroco.a@prueba.bo', nombres: 'Juan', apellidos: 'Pérez', id_circunscripcion: 1, id_territorio: 157 };
    await comoApp(admin, null);
    assert.equal((await llamar('parroquia.p_gestion_parroquia', datos)).correcto, true);
    const repetida = await llamar('parroquia.p_gestion_parroquia', datos);
    assert.equal(repetida.correcto, false);
    assert.match(repetida.notificacion, /ya está registrada/);
    assert.equal((await q(`SELECT * FROM parametricas.f_buscar_sede('catedral metropolitana')`)).length, 0);
  });

  it('no se puede entrar a una parroquia ajena y RLS oculta sus filas', async () => {
    assert.equal(await comoApp(parrocoOtra, a), false);
    assert.equal((await q('SELECT * FROM parroquia.parroquias')).length, 0);

    assert.equal(await comoApp(parrocoA, a), true);
    const visibles = await q('SELECT id_parroquia FROM parroquia.parroquias');
    assert.deepEqual(visibles.map((v) => v.id_parroquia), [a]);
  });

  it('el valor propio de un clasificador sólo lo ve su parroquia', async () => {
    await comoApp(parrocoA, a);
    const r = await llamar('parametricas.p_gestion_clasificador', { transaccion: 'CREAR_CLASIFICADOR', grupo: 'TIPO_INTENCION_MISA', nombre: 'Por las vocaciones' });
    assert.equal(r.correcto, true, r.notificacion);
    assert.equal((await q(`SELECT * FROM parametricas.f_clasificador('TIPO_INTENCION_MISA')`)).length, 6);
    await comoApp(parrocoOtra, otra);
    assert.equal((await q(`SELECT * FROM parametricas.f_clasificador('TIPO_INTENCION_MISA')`)).length, 5);
  });

  it('una parroquia no modifica clasificadores globales ni agrega a grupos cerrados', async () => {
    await comoApp(parrocoA, a);
    const [{ id }] = await q(`SELECT id FROM parametricas.f_clasificador('TIPO_INTENCION_MISA') LIMIT 1`);
    const editar = await llamar('parametricas.p_gestion_clasificador', { transaccion: 'EDITAR_CLASIFICADOR', id, nombre: 'Otro' });
    assert.equal(editar.correcto, false);
    const crear = await llamar('parametricas.p_gestion_clasificador', { transaccion: 'CREAR_CLASIFICADOR', grupo: 'TIPO_SACRAMENTO', nombre: 'Otro' });
    assert.equal(crear.correcto, false);
  });

  it('el rol de la aplicación no accede a claves, bitácora ni contraseñas', async () => {
    await comoApp(parrocoA, a);
    for (const sql of [
      'SELECT * FROM parroquia.parroquia_claves',
      'SELECT * FROM workflow.wf_auditoria',
      'SELECT password_hash FROM workflow.wf_usuario',
      `SELECT parroquia.f_clave_interna(${a}, 1)`,
      'SELECT parroquia.f_clave_maestra()',
    ]) {
      await c.query('SAVEPOINT s');
      await assert.rejects(c.query(sql), /permiso denegado|permission denied/, sql);
      await c.query('ROLLBACK TO SAVEPOINT s');
    }
  });

  it('el cifrado sólo alcanza a la parroquia activa y a sus hermanas', async () => {
    await comoApp(parrocoA, a);
    const [{ cif }] = await q(`SELECT parroquia.f_cifrar('María Quispe') AS cif`);
    assert.ok(!cif.toString('latin1').includes('Quispe'));
    const [{ t }] = await q(`SELECT parroquia.f_descifrar($1, 1) AS t`, [cif]);
    assert.equal(t, 'María Quispe');

    await comoApp(parrocoA, b);
    const [{ t: desdeHermana }] = await q('SELECT parroquia.f_descifrar($1, 1, $2) AS t', [cif, a]);
    assert.equal(desdeHermana, 'María Quispe');

    await comoApp(parrocoOtra, otra);
    await c.query('SAVEPOINT s');
    await assert.rejects(q('SELECT parroquia.f_descifrar($1, 1, $2)', [cif, a]), /Sin acceso/);
    await c.query('ROLLBACK TO SAVEPOINT s');
  });

  it('cada parroquia produce un índice ciego distinto para el mismo documento', async () => {
    await comoApp(parrocoA, a);
    const [{ h: h1 }] = await q(`SELECT parroquia.f_indice_ciego('1234567') h`);
    const [{ h: h2 }] = await q(`SELECT parroquia.f_indice_ciego('1234567') h`);
    await comoApp(parrocoOtra, otra);
    const [{ h: h3 }] = await q(`SELECT parroquia.f_indice_ciego('1234567') h`);
    assert.ok(h1.equals(h2));
    assert.ok(!h1.equals(h3));
  });

  it('la auditoría registra los cambios sin datos cifrados', async () => {
    await comoDueno();
    const filas = await q(`SELECT * FROM workflow.wf_auditoria WHERE tabla = 'wf_usuario' AND id_registro = $1`, [String(parrocoA)]);
    assert.ok(filas.length > 0);
    assert.equal(filas[0].despues.password_hash, undefined);
  });

  describe('rotación de la clave', () => {
    const HASH_OK = 'hash-correcto';
    let secretaria;

    const codigo = (id, transaccion) => q('SELECT workflow.f_crear_codigo($1, $2)', [transaccion, HASH_OK]).then(() => id);

    // Un módulo de ejemplo con el contrato de parroquia.registro_cifrado.
    beforeEach(async () => {
      await comoDueno();
      await c.query(`
        CREATE TABLE parroquia.prueba_cifrada (id serial PRIMARY KEY, id_parroquia int NOT NULL, version_clave int NOT NULL, dato_cif bytea, indice bytea);
        CREATE FUNCTION parroquia.f_prueba_pendientes(p integer, o integer) RETURNS bigint LANGUAGE sql AS
          $$ SELECT count(*) FROM parroquia.prueba_cifrada WHERE id_parroquia = p AND version_clave = o $$;
        CREATE FUNCTION parroquia.f_prueba_recifrar(p integer, o integer, d integer, l integer) RETURNS integer LANGUAGE plpgsql AS $$
        DECLARE n integer;
        BEGIN
          WITH lote AS (SELECT id FROM parroquia.prueba_cifrada WHERE id_parroquia = p AND version_clave = o LIMIT l FOR UPDATE)
          UPDATE parroquia.prueba_cifrada t SET dato_cif = parroquia.f_recifrar_valor(p, dato_cif, o, d), version_clave = d
            FROM lote WHERE t.id = lote.id;
          GET DIAGNOSTICS n = ROW_COUNT;
          RETURN n;
        END $$;
        INSERT INTO parroquia.registro_cifrado VALUES ('PRUEBA', 'Prueba', 'parroquia.f_prueba_pendientes', 'parroquia.f_prueba_recifrar', 1);
        GRANT SELECT, INSERT ON parroquia.prueba_cifrada TO pc_app;
        GRANT USAGE ON SEQUENCE parroquia.prueba_cifrada_id_seq TO pc_app;
      `);
      secretaria = await usuario('secretaria@prueba.bo');
      await asignar(secretaria, 'SECRETARIA', a);
      await comoApp(parrocoA, a);
      await q(`INSERT INTO parroquia.prueba_cifrada (id_parroquia, version_clave, dato_cif)
               SELECT $1, 1, parroquia.f_cifrar('persona ' || g) FROM generate_series(1, 1200) g`, [a]);
    });

    const rotar = async () => {
      await comoApp(parrocoA, a);
      await codigo(parrocoA, 'ROTAR_CLAVE');
      return llamar('parroquia.p_gestion_clave', { transaccion: 'ROTAR_CLAVE', codigo_hash: HASH_OK });
    };

    it('sólo el párroco la inicia, y con el código correcto', async () => {
      await comoApp(secretaria, a);
      const denegada = await llamar('parroquia.p_gestion_clave', { transaccion: 'ROTAR_CLAVE', codigo_hash: HASH_OK });
      assert.equal(denegada.correcto, false);

      await comoApp(parrocoA, a);
      await codigo(parrocoA, 'ROTAR_CLAVE');
      const mala = await llamar('parroquia.p_gestion_clave', { transaccion: 'ROTAR_CLAVE', codigo_hash: 'otro' });
      assert.equal(mala.correcto, false);
      assert.equal(mala.codigoresultado, -2);

      const buena = await llamar('parroquia.p_gestion_clave', { transaccion: 'ROTAR_CLAVE', codigo_hash: HASH_OK });
      assert.equal(buena.correcto, true, buena.notificacion);
    });

    it('recifra por lotes, mantiene todo legible y destruye la clave anterior', async () => {
      const r = await rotar();
      assert.equal(r.correcto, true, r.notificacion);
      const id = r.datoadicional;

      const primero = await q('CALL parroquia.p_rotacion_lote($1)', [id]);
      assert.equal(primero[0].procesados, 500);
      assert.equal(primero[0].terminado, false);

      // Mitad de la rotación: conviven dos versiones y ambas se leen; lo nuevo usa la versión 2.
      await comoApp(parrocoA, a);
      const mezcla = await q(`SELECT version_clave, count(*)::int n, min(parroquia.f_descifrar(dato_cif, version_clave)) m FROM parroquia.prueba_cifrada GROUP BY 1 ORDER BY 1`);
      assert.deepEqual(mezcla.map((f) => [f.version_clave, f.n]), [[1, 700], [2, 500]]);
      assert.ok(mezcla.every((f) => f.m.startsWith('persona ')));
      const [{ v }] = await q('SELECT parroquia.f_version_clave() v');
      assert.equal(v, 2);

      const [estado] = await q('SELECT * FROM parroquia.f_estado_clave()');
      assert.equal(estado.estado_rotacion, 'EN_PROCESO');
      assert.equal(Number(estado.procesados), 500);

      let terminado = false;
      for (let i = 0; i < 6 && !terminado; i += 1) [{ terminado }] = await q('CALL parroquia.p_rotacion_lote($1)', [id]);
      assert.equal(terminado, true);

      await comoDueno();
      const claves = await q('SELECT version, estado, clave_cif IS NULL AS vacia FROM parroquia.parroquia_claves WHERE id_parroquia = $1 ORDER BY version', [a]);
      assert.deepEqual(claves, [{ version: 1, estado: 'DESTRUIDA', vacia: true }, { version: 2, estado: 'ACTIVA', vacia: false }]);

      await comoApp(parrocoA, a);
      const [{ ok }] = await q(`SELECT bool_and(parroquia.f_descifrar(dato_cif, version_clave) LIKE 'persona %') ok, count(*) FROM parroquia.prueba_cifrada`);
      assert.equal(ok, true);
    });

    it('no permite una segunda rotación mientras hay otra abierta', async () => {
      await rotar();
      await codigo(parrocoA, 'ROTAR_CLAVE');
      const segunda = await llamar('parroquia.p_gestion_clave', { transaccion: 'ROTAR_CLAVE', codigo_hash: HASH_OK });
      assert.equal(segunda.correcto, false);
      assert.match(segunda.notificacion, /en curso/);
    });

    it('tras tres fallos se detiene y el párroco puede reintentar', async () => {
      const { datoadicional: id } = await rotar();
      for (let i = 0; i < 3; i += 1) await q(`SELECT parroquia.f_registrar_fallo_rotacion($1, 'fallo simulado')`, [id]);
      const [estado] = await q('SELECT estado_rotacion FROM parroquia.f_estado_clave()');
      assert.equal(estado.estado_rotacion, 'FALLIDA');

      await codigo(parrocoA, 'REINTENTAR_ROTACION');
      const r = await llamar('parroquia.p_gestion_clave', { transaccion: 'REINTENTAR_ROTACION', codigo_hash: HASH_OK });
      assert.equal(r.correcto, true, r.notificacion);
    });

    it('los datos de la parroquia siguen legibles aunque la rotación esté detenida', async () => {
      const { datoadicional: id } = await rotar();
      await q('CALL parroquia.p_rotacion_lote($1)', [id]);
      for (let i = 0; i < 3; i += 1) await q(`SELECT parroquia.f_registrar_fallo_rotacion($1, 'fallo simulado')`, [id]);
      const [{ n }] = await q(`SELECT count(parroquia.f_descifrar(dato_cif, version_clave))::int n FROM parroquia.prueba_cifrada`);
      assert.equal(n, 1200);
    });
  });
});

describe('portal público', () => {
  it('publica los tres planes con el ahorro anual del Excel', async () => {
    const planes = await q('SELECT * FROM empresa.f_portal_planes()');
    assert.deepEqual(planes.map((p) => [Number(p.precio_mensual), Number(p.ahorro), p.limite_templos]), [[100, 200, 1], [200, 400, 1], [450, 900, null]]);
  });

  it('una visita registra su solicitud pero no puede leer las de otros', async () => {
    await c.query('SET LOCAL ROLE pc_app');
    const ok = await llamar('empresa.p_registrar_solicitud', { nombre: 'Rosa Quispe', correo: 'rosa@prueba.bo', mensaje: 'Hola', ip: '10.0.0.1' });
    assert.equal(ok.correcto, true, ok.notificacion);
    assert.equal((await q('SELECT * FROM empresa.solicitudes_contacto')).length, 0);
    const mala = await llamar('empresa.p_registrar_solicitud', { nombre: 'Rosa', correo: 'sin-arroba' });
    assert.equal(mala.correcto, false);
    await c.query('SAVEPOINT s');
    await assert.rejects(q(`INSERT INTO empresa.solicitudes_contacto (nombre, correo, estado) VALUES ('x', 'x', 'NUEVA')`), /permiso denegado|permission denied/);
    await c.query('ROLLBACK TO SAVEPOINT s');
  });

  it('sólo la empresa ve las solicitudes y las atiende', async () => {
    const admin = await usuario('admin2@prueba.bo', 'SUPERADMIN');
    await c.query('SET LOCAL ROLE pc_app');
    const { datoadicional: id } = await llamar('empresa.p_registrar_solicitud', { nombre: 'Rosa Quispe', correo: 'rosa@prueba.bo' });
    await comoApp(admin, null);
    assert.ok((await q('SELECT * FROM empresa.f_listar_solicitudes()')).some((s) => s.id_solicitud === id));
    const r = await llamar('empresa.p_gestion_solicitud', { id_solicitud: id, transaccion: 'ATENDER_SOLICITUD' });
    assert.equal(r.correcto, true, r.notificacion);
    const [s] = (await q('SELECT * FROM empresa.f_listar_solicitudes()')).filter((f) => f.id_solicitud === id);
    assert.equal(s.estado, 'ATENDIDA');
  });
});

describe('datos públicos del sitio', () => {
  it('expone el contacto y el proyecto de grado, y ningún parámetro interno', async () => {
    const [{ c: datos }] = await q('SELECT parametricas.f_portal_configuracion() AS c');
    assert.equal(datos.whatsapp, '59160140028');
    assert.equal(datos.telefono, '60140028');
    assert.match(datos.proyecto_texto, /Pedro Zambrana Rivera/);
    assert.match(datos.proyecto_texto, /Universidad Salesiana de Bolivia/);
    assert.equal(Object.keys(datos).length, 4);
  });
});

describe('jerarquía eclesiástica', () => {
  const sede = async (codigo) => (await q('SELECT id_territorio_sede s FROM parametricas.par_eclesiastico WHERE codigo = $1', [codigo]))[0].s;

  it('todo cuelga de la raíz de Bolivia y tiene sede', async () => {
    const raices = await q('SELECT codigo FROM parametricas.par_eclesiastico WHERE id_padre IS NULL');
    assert.deepEqual(raices.map((r) => r.codigo), ['JURISDICCION_BOLIVIA']);
    const [{ n }] = await q('SELECT count(*)::int n FROM parametricas.par_eclesiastico WHERE id_territorio_sede IS NULL');
    assert.equal(n, 0);
    const [{ p }] = await q(`SELECT p.codigo p FROM parametricas.par_eclesiastico h JOIN parametricas.par_eclesiastico p ON p.id_circunscripcion = h.id_padre WHERE h.codigo = 'VIC_PANDO'`);
    assert.equal(p, 'JURISDICCION_BOLIVIA');
  });

  it('corrige Potosí y la sede de Pando, y las vicarías toman la sede de su diócesis', async () => {
    assert.equal(await sede('DIO_POTOSI'), 6);
    assert.equal(await sede('VIC_PANDO'), 9);
    const filas = await q(`SELECT v.id_territorio_sede s, d.codigo p FROM parametricas.par_eclesiastico v
      JOIN parametricas.par_clasificador c ON c.id_clasificador = v.tipo AND c.codigo = 'VICARIA'
      JOIN parametricas.par_eclesiastico d ON d.id_circunscripcion = v.id_padre`);
    assert.equal(filas.length, 10);
    assert.ok(filas.every((f) => f.s === 3 && f.p === 'ARQ_LA_PAZ'));
  });

  it('la base rechaza filas sin sede y una segunda raíz sin marcar', async () => {
    const [{ t }] = await q(`SELECT tipo t FROM parametricas.par_eclesiastico WHERE codigo = 'ARQ_LA_PAZ'`);
    await c.query('SAVEPOINT s');
    await assert.rejects(q(`INSERT INTO parametricas.par_eclesiastico (id_padre, tipo, codigo, nombre) VALUES (1, $1, 'X1', 'X')`, [t]), /nulo|null/i);
    await c.query('ROLLBACK TO SAVEPOINT s');
    await assert.rejects(q(`INSERT INTO parametricas.par_eclesiastico (tipo, codigo, nombre, id_territorio_sede) VALUES ($1, 'X2', 'X', 3)`, [t]), /ck_eclesiastico_raiz/);
    await c.query('ROLLBACK TO SAVEPOINT s');
  });

  it('el combo prioriza la sede de la diócesis sin esconder otros departamentos', async () => {
    const [{ id }] = await q(`SELECT id_circunscripcion id FROM parametricas.par_eclesiastico WHERE codigo = 'ARQ_LA_PAZ'`);
    const [primero] = await q('SELECT * FROM parametricas.f_buscar_territorio($1, 20, $2)', ['', id]);
    assert.equal(primero.departamento, 'La Paz');
    assert.equal((await q('SELECT * FROM parametricas.f_buscar_territorio($1)', ['']))[0].departamento, 'Chuquisaca');
    assert.ok((await q('SELECT * FROM parametricas.f_buscar_territorio($1, 20, $2)', ['azurduy', id])).length > 0);
  });

  it('la raíz no aparece en el combo de diócesis', async () => {
    assert.equal((await q(`SELECT * FROM parametricas.f_buscar_circunscripcion('jurisdiccion')`)).length, 0);
  });

  it('la parroquia hereda la vicaría del directorio y rechaza una ajena', async () => {
    const admin = await usuario('admin3@prueba.bo', 'SUPERADMIN');
    await comoApp(admin, null);
    const [s] = await q(`SELECT * FROM parametricas.f_buscar_sede('catedral metropolitana')`);
    const r = await llamar('parroquia.p_gestion_parroquia', { transaccion: 'CREAR_PARROQUIA', id_sede: s.id, nombre: 'Catedral', correo: 'p3@prueba.bo', nombres: 'Juan', apellidos: 'Pérez', id_circunscripcion: s.id_circunscripcion, id_territorio: 157 });
    assert.equal(r.correcto, true, r.notificacion);
    await comoDueno();
    const [{ v }] = await q(`SELECT e.codigo v FROM parroquia.parroquias p JOIN parametricas.par_eclesiastico e ON e.id_circunscripcion = p.id_vicaria WHERE p.id_parroquia = $1`, [r.datoadicional]);
    assert.equal(v, 'VIC_LP_VICARIA_CENTRAL');
    await c.query('SAVEPOINT s');
    await assert.rejects(q(`UPDATE parroquia.parroquias SET id_vicaria = (SELECT id_circunscripcion FROM parametricas.par_eclesiastico WHERE codigo = 'DIO_ORURO') WHERE id_parroquia = $1`, [r.datoadicional]), /no pertenece/);
    await c.query('ROLLBACK TO SAVEPOINT s');
  });
});

describe('jurisdicción de alcance nacional', () => {
  const idDe = async (codigo) => (await q('SELECT id_circunscripcion id FROM parametricas.par_eclesiastico WHERE codigo = $1', [codigo]))[0].id;

  it('el Obispado Castrense no prioriza ningún departamento y admite cualquier municipio', async () => {
    const castrense = await idDe('OBI_CASTRENSE');
    const [{ a }] = await q('SELECT alcance_nacional a FROM parametricas.par_eclesiastico WHERE id_circunscripcion = $1', [castrense]);
    assert.equal(a, true);
    const conJurisdiccion = await q('SELECT id FROM parametricas.f_buscar_territorio($1, 400, $2)', ['', castrense]);
    const sinJurisdiccion = await q('SELECT id FROM parametricas.f_buscar_territorio($1, 400)', ['']);
    assert.deepEqual(conJurisdiccion, sinJurisdiccion);
    assert.equal(conJurisdiccion.length, 342);

    const admin = await usuario('admin4@prueba.bo', 'SUPERADMIN');
    await comoApp(admin, null);
    for (const id_territorio of [157, 464]) {
      const r = await llamar('parroquia.p_gestion_parroquia', { transaccion: 'CREAR_PARROQUIA', nombre: `Capellanía ${id_territorio}`, correo: 'cap@prueba.bo', nombres: 'Juan', apellidos: 'Pérez', id_circunscripcion: castrense, id_territorio });
      assert.equal(r.correcto, true, r.notificacion);
    }
  });

  it('una diócesis territorial conserva su prioridad', async () => {
    const [primero] = await q('SELECT * FROM parametricas.f_buscar_territorio($1, 20, $2)', ['', await idDe('DIO_POTOSI')]);
    assert.equal(primero.departamento, 'Potosi');
  });
});

describe('validación de correo y teléfono', () => {
  it('acepta sólo 8 dígitos que no inician en 0', async () => {
    const casos = [['60140028', true], ['22408363', true], ['06014002', false], ['6014002', false], ['601400288', false], ['6014002a', false], ['2-240836', false]];
    for (const [t, esperado] of casos) {
      const [{ v }] = await q('SELECT parametricas.f_telefono_valido($1) v', [t]);
      assert.equal(v, esperado, t);
    }
  });

  it('la base rechaza teléfono y correo inválidos', async () => {
    await q(`INSERT INTO workflow.wf_usuario (correo, nombres, apellidos, telefono) VALUES ('t@prueba.bo', 'N', 'A', '60140028')`);
    await c.query('SAVEPOINT s');
    await assert.rejects(q(`UPDATE workflow.wf_usuario SET telefono = '012' WHERE correo = 't@prueba.bo'`), /ck_wf_usuario_telefono/);
    await c.query('ROLLBACK TO SAVEPOINT s');
    await assert.rejects(q(`UPDATE workflow.wf_usuario SET correo = 'sin-arroba' WHERE correo = 't@prueba.bo'`), /ck_wf_usuario_correo/);
    await c.query('ROLLBACK TO SAVEPOINT s');
  });

  it('una visita no puede dejar un celular inválido', async () => {
    await c.query('SAVEPOINT s');
    await assert.rejects(llamar('empresa.p_registrar_solicitud', { nombre: 'Rosa Quispe', correo: 'rosa@prueba.bo', telefono: '0123' }), /ck_solicitudes_telefono/);
    await c.query('ROLLBACK TO SAVEPOINT s');
  });
});

describe('combos de catálogo', () => {
  it('sin límite devuelven todas las opciones, con la sede primero', async () => {
    const [{ id }] = await q(`SELECT id_circunscripcion id FROM parametricas.par_eclesiastico WHERE codigo = 'ARQ_LA_PAZ'`);
    const todos = await q('SELECT departamento FROM parametricas.f_buscar_territorio($1, NULL, $2)', ['', id]);
    assert.equal(todos.length, 342);
    const [{ n }] = await q(`SELECT count(*)::int n FROM parametricas.par_territorial m JOIN parametricas.par_territorial p ON p.id_parametro = m.id_parametro_padre
      JOIN parametricas.par_territorial d ON d.id_parametro = p.id_parametro_padre WHERE m.id_nivel = 3 AND d.nombre = 'La Paz'`);
    assert.ok(n > 21);
    assert.ok(todos.slice(0, n).every((t) => t.departamento === 'La Paz'));
    assert.ok((await q('SELECT * FROM parametricas.f_buscar_sede($1, NULL)', [''])).length > 20);
  });
});

describe('registro de feligreses', () => {
  let admin, a, b, otra, parroco, parrocoOtra, secretaria, sacristan, ci, cert, extranjero;

  const alta = (datos) => llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'María', primer_apellido: 'Quispe', segundo_apellido: 'Mamani', ...datos });
  const doc = (tipo, numero, complemento) => ({ tipo, numero, complemento });
  const ids = async (texto) => (await q('SELECT id_persona FROM comun.f_listar_personas($1)', [texto])).map((f) => f.id_persona);

  beforeEach(async () => {
    admin = await usuario('admin5@prueba.bo', 'SUPERADMIN');
    a = await crearParroquia(admin, 'Parroquia A', 'parroco.a@prueba.bo');
    b = await crearParroquia(admin, 'Parroquia B', 'parroco.a@prueba.bo');
    otra = await crearParroquia(admin, 'Parroquia C', 'parroco.c@prueba.bo');
    parroco = await idPorCorreo('parroco.a@prueba.bo');
    parrocoOtra = await idPorCorreo('parroco.c@prueba.bo');
    secretaria = await usuario('sec@prueba.bo');
    sacristan = await usuario('sac@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', a);
    await asignar(sacristan, 'SACRISTAN', a);
    const tipos = await q(`SELECT id, codigo FROM parametricas.f_clasificador('TIPO_DOCUMENTO')`);
    const t = Object.fromEntries(tipos.map((x) => [x.codigo, x.id]));
    ci = t.CI_NACIONAL; cert = t.CERT_NACIMIENTO; extranjero = t.CI_EXTRANJERO;
    await comoApp(secretaria, a);
  });

  it('guarda cifrado y sólo muestra el texto por función', async () => {
    const r = await alta({ documentos: [doc(ci, '1234567', '1A')], celular: '60140028', direccion: 'Zona Sur' });
    assert.equal(r.correcto, true, r.notificacion);
    await comoDueno();
    const [fila] = await q('SELECT * FROM comun.personas WHERE id_persona = $1', [r.datoadicional]);
    assert.ok(!fila.nombres_cif.toString('latin1').includes('María'));
    assert.equal(fila.direccion, 'Zona Sur');
    await comoApp(secretaria, a);
    const [{ d }] = await q('SELECT comun.f_detalle_persona($1) d', [r.datoadicional]);
    assert.equal(d.nombres, 'María');
    assert.equal(d.documentos[0].numero, '1234567');
    assert.equal(d.documentos[0].complemento, '1A');
  });

  it('el rol de la aplicación no escribe directo ni lee el índice', async () => {
    await c.query('SAVEPOINT s');
    await assert.rejects(q('SELECT * FROM comun.persona_indice'), /permiso denegado|permission denied/);
    await c.query('ROLLBACK TO SAVEPOINT s');
    await assert.rejects(q(`UPDATE comun.personas SET celular = '60140028'`), /permiso denegado|permission denied/);
    await c.query('ROLLBACK TO SAVEPOINT s');
  });

  it('encuentra por nombre con errores de escritura, tildes y en cualquier orden', async () => {
    const { datoadicional: id } = await alta({ nombres: 'José Luis', primer_apellido: 'Quispe', segundo_apellido: 'Huanca' });
    for (const texto of ['Quizpe', 'kispe jose', 'huanca quispe', 'JOSE', 'Wanca', 'quis']) {
      assert.ok((await ids(texto)).includes(id), texto);
    }
    assert.equal((await ids('Mamani')).includes(id), false);
  });

  it('encuentra por número de documento exacto', async () => {
    const { datoadicional: id } = await alta({ documentos: [doc(ci, '7654321')] });
    assert.ok((await ids('7654321')).includes(id));
  });

  it('avisa del duplicado, y al confirmar lo registra con una alerta', async () => {
    const primera = await alta({ documentos: [doc(ci, '5555555')] });
    const aviso = await alta({ nombres: 'Otra', documentos: [doc(extranjero, '5555555')] });
    assert.equal(aviso.correcto, false);
    assert.equal(aviso.codigoresultado, -3);
    const r = await alta({ nombres: 'Otra', documentos: [doc(extranjero, '5555555')], confirmar_duplicado: true });
    assert.equal(r.correcto, true, r.notificacion);
    const [al] = await q('SELECT * FROM comun.f_listar_alertas()');
    assert.equal(al.id_coincidente, primera.datoadicional);
    assert.equal(al.estado, 'PENDIENTE');
    assert.equal((await llamar('comun.p_gestion_alerta', { id_alerta: al.id_alerta, transaccion: 'REVISAR_ALERTA' })).correcto, true);
  });

  it('una persona con certificado puede llegar a tener CI y conserva el historial', async () => {
    const { datoadicional: id } = await alta({ documentos: [doc(cert, 'ABC-123')] });
    const [{ d }] = await q('SELECT comun.f_detalle_persona($1) d', [id]);
    const base = { id_persona: id, transaccion: 'EDITAR_PERSONA', nombres: 'María', primer_apellido: 'Quispe' };
    assert.equal((await llamar('comun.p_gestion_persona', { ...base, documentos: [{ ...d.documentos[0] }, doc(ci, '1112223')] })).correcto, true);
    assert.equal((await q('SELECT comun.f_detalle_persona($1) d', [id]))[0].d.documentos.length, 2);
    assert.equal((await llamar('comun.p_gestion_persona', { ...base, documentos: [doc(ci, '1112223')] })).correcto, true);
    await comoDueno();
    const estados = await q('SELECT estado, count(*)::int n FROM comun.persona_documentos WHERE id_persona = $1 GROUP BY 1 ORDER BY 1', [id]);
    assert.ok(estados.some((e) => e.estado === 'RETIRADO'));
  });

  it('valida el formato según el tipo de documento', async () => {
    assert.equal((await alta({ documentos: [doc(ci, '12A4567')] })).correcto, false);
    assert.equal((await alta({ documentos: [doc(cert, 'ABC-123', '1A')] })).correcto, false);
    assert.equal((await alta({ documentos: [doc(extranjero, 'E1234')] })).correcto, true);
  });

  it('respeta los límites de fechas', async () => {
    assert.equal((await alta({ fecha_nacimiento: '1799-12-31', precision_nacimiento: 'EXACTA' })).correcto, false);
    assert.equal((await alta({ fecha_nacimiento: '2999-01-01', precision_nacimiento: 'EXACTA' })).correcto, false);
    assert.equal((await alta({ fecha_nacimiento: '1850-01-01', precision_nacimiento: 'ANIO' })).correcto, true);
    assert.equal((await alta({ fallecido: true, fecha_nacimiento: '1950-05-05', precision_nacimiento: 'EXACTA', fecha_fallecimiento: '1950-05-04', precision_fallecimiento: 'EXACTA' })).correcto, false);
    assert.equal((await alta({ fallecido: true, fecha_nacimiento: '1950-05-05', precision_nacimiento: 'EXACTA', fecha_fallecimiento: '1950-01-01', precision_fallecimiento: 'ANIO' })).correcto, true);
    assert.equal((await alta({ fallecido: true })).correcto, true);
  });

  it('el administrador cambia la fecha mínima y no puede ser futura', async () => {
    await comoApp(admin, null);
    const clave = 'PERSONA_NACIMIENTO_FECHA_MINIMA';
    assert.equal((await llamar('parametricas.p_gestion_configuracion', { transaccion: 'EDITAR_CONFIGURACION', clave, valor: '2999-01-01' })).correcto, false);
    assert.equal((await llamar('parametricas.p_gestion_configuracion', { transaccion: 'EDITAR_CONFIGURACION', clave, valor: '1700-01-01' })).correcto, true);
    await comoApp(secretaria, a);
    assert.equal((await alta({ fecha_nacimiento: '1750-01-01', precision_nacimiento: 'EXACTA' })).correcto, true);
    assert.equal((await llamar('parametricas.p_gestion_configuracion', { transaccion: 'EDITAR_CONFIGURACION', clave, valor: '1800-01-01' })).correcto, false);
  });

  it('sólo los perfiles autorizados gestionan, y sólo el párroco elimina', async () => {
    const { datoadicional: id } = await alta({});
    await comoApp(sacristan, a);
    assert.equal((await alta({})).correcto, false);
    await comoApp(secretaria, a);
    assert.equal((await llamar('comun.p_gestion_persona', { id_persona: id, transaccion: 'ELIMINAR_PERSONA' })).correcto, false);
    await comoApp(parroco, a);
    assert.equal((await llamar('comun.p_gestion_persona', { id_persona: id, transaccion: 'ELIMINAR_PERSONA' })).correcto, true);
    assert.equal((await llamar('comun.p_gestion_persona', { id_persona: id, transaccion: 'RESTAURAR_PERSONA' })).correcto, true);
  });

  it('las parroquias del mismo párroco comparten el registro, las demás no', async () => {
    const { datoadicional: id } = await alta({ documentos: [doc(ci, '9999111')] });
    await comoApp(parroco, b);
    assert.ok((await ids('quispe')).includes(id));
    assert.equal((await alta({ nombres: 'Otra', documentos: [doc(ci, '9999111')] })).codigoresultado, -3);
    await comoApp(parrocoOtra, otra);
    assert.equal((await ids('quispe')).includes(id), false);
    assert.equal((await q('SELECT comun.f_detalle_persona($1) d', [id]))[0].d, null);
    assert.equal((await alta({ documentos: [doc(ci, '9999111')] })).correcto, true);
    assert.equal((await llamar('comun.p_gestion_persona', { id_persona: id, transaccion: 'EDITAR_PERSONA', nombres: 'Robo', primer_apellido: 'X' })).correcto, false);
  });

  it('vincula padres y rechaza incoherencias', async () => {
    const { datoadicional: madre } = await alta({ nombres: 'Madre' });
    const { datoadicional: hijo } = await alta({ nombres: 'Hijo', id_madre: madre });
    assert.equal((await q('SELECT comun.f_detalle_persona($1) d', [hijo]))[0].d.madre, 'Madre Quispe Mamani');
    assert.equal((await alta({ id_madre: madre, id_padre: madre })).correcto, false);
    assert.equal((await llamar('comun.p_gestion_persona', { id_persona: hijo, transaccion: 'EDITAR_PERSONA', nombres: 'Hijo', primer_apellido: 'Q', id_padre: hijo })).correcto, false);
  });

  it('la rotación de clave recifra personas, documentos e índices sin dejar de buscar', async () => {
    await comoApp(parroco, a);
    const creados = [];
    for (let i = 0; i < 3; i += 1) creados.push((await alta({ nombres: `Persona${i}`, documentos: [doc(ci, `800000${i}`)] })).datoadicional);
    await q(`SELECT workflow.f_crear_codigo('ROTAR_CLAVE', 'h')`);
    const { datoadicional: idRot, correcto } = await llamar('parroquia.p_gestion_clave', { transaccion: 'ROTAR_CLAVE', codigo_hash: 'h' });
    assert.equal(correcto, true);
    await comoDueno();
    await c.query(`UPDATE parametricas.par_configuracion SET valor = '2' WHERE clave = 'ROTACION_TAMANO_LOTE'`);
    await c.query('SET LOCAL ROLE pc_app');
    const [lote] = await q('CALL parroquia.p_rotacion_lote($1)', [idRot]);
    assert.equal(lote.procesados, 2);

    await comoApp(parroco, a);
    for (let i = 0; i < 3; i += 1) assert.ok((await ids(`Persona${i}`)).includes(creados[i]), `búsqueda ${i} a mitad de rotación`);
    assert.ok((await ids('8000002')).includes(creados[2]));
    const nuevo = await alta({ nombres: 'Durante', documentos: [doc(ci, '8000009')] });
    assert.equal(nuevo.correcto, true, nuevo.notificacion);

    let terminado = false;
    for (let i = 0; i < 6 && !terminado; i += 1) [{ terminado }] = await q('CALL parroquia.p_rotacion_lote($1)', [idRot]);
    assert.equal(terminado, true);

    await comoApp(parroco, a);
    assert.ok((await ids('Persona1')).includes(creados[1]));
    assert.ok((await ids('8000002')).includes(creados[2]));
    assert.equal((await q('SELECT comun.f_detalle_persona($1) d', [creados[0]]))[0].d.documentos[0].numero, '8000000');
    assert.equal((await alta({ documentos: [doc(ci, '8000000')] })).codigoresultado, -3);
    await comoDueno();
    const [{ n }] = await q('SELECT count(*)::int n FROM comun.personas WHERE id_parroquia = $1 AND version_clave <> 2', [a]);
    assert.equal(n, 0);
  });
});

describe('fusión de personas', () => {
  let admin, a, b, parroco, secretaria, ci;

  const alta = (datos) => llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Rosa', primer_apellido: 'Quispe', ...datos });
  const doc = (numero) => ({ tipo: ci, numero });
  const detalle = async (id) => (await q('SELECT comun.f_detalle_persona($1) d', [id]))[0].d;
  const fusionar = (id_principal, id_secundaria) => llamar('comun.p_gestion_fusion', { transaccion: 'FUSIONAR_PERSONA', id_principal, id_secundaria });
  const separar = (id_persona) => llamar('comun.p_gestion_fusion', { transaccion: 'SEPARAR_PERSONA', id_persona });

  beforeEach(async () => {
    admin = await usuario('admin6@prueba.bo', 'SUPERADMIN');
    a = await crearParroquia(admin, 'Parroquia A', 'parroco.a@prueba.bo');
    b = await crearParroquia(admin, 'Parroquia B', 'parroco.a@prueba.bo');
    parroco = await idPorCorreo('parroco.a@prueba.bo');
    secretaria = await usuario('sec2@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', a);
    ci = (await q(`SELECT id FROM parametricas.f_clasificador('TIPO_DOCUMENTO') WHERE codigo = 'CI_NACIONAL'`))[0].id;
    await comoApp(parroco, a);
  });

  it('sólo el párroco fusiona, y la principal conserva lo suyo y completa lo que falta', async () => {
    const { datoadicional: x } = await alta({ celular: '60140028', documentos: [doc('4001001')] });
    const { datoadicional: y } = await alta({ celular: '70140028', direccion: 'Calle 1', fecha_nacimiento: '1980-01-02', precision_nacimiento: 'EXACTA', documentos: [doc('4001002')] });
    await comoApp(secretaria, a);
    assert.equal((await fusionar(x, y)).correcto, false);
    await comoApp(parroco, a);
    const r = await fusionar(x, y);
    assert.equal(r.correcto, true, r.notificacion);
    const d = await detalle(x);
    assert.equal(d.celular, '60140028');
    assert.equal(d.direccion, 'Calle 1');
    assert.equal(d.fecha_nacimiento, '1980-01-02');
    assert.deepEqual(d.documentos.map((f) => f.numero).sort(), ['4001001', '4001002']);
    assert.equal((await detalle(y)).estado, 'FUSIONADA');
    assert.equal((await q(`SELECT 1 FROM comun.f_listar_personas('')  WHERE id_persona = $1`, [y])).length, 0);
    const [hallada] = await q(`SELECT * FROM comun.f_coincidencias(ARRAY['4001002'])`);
    assert.equal(hallada.id_persona, x);
  });

  it('actualiza a los hijos y al deshacer deja todo como estaba', async () => {
    const { datoadicional: x } = await alta({ celular: '60140028', documentos: [doc('4002001')] });
    const { datoadicional: y } = await alta({ direccion: 'Calle 2', documentos: [doc('4002002')] });
    const { datoadicional: hijo } = await alta({ nombres: 'Hijo', id_madre: y });
    assert.equal((await fusionar(x, y)).correcto, true);
    assert.equal((await detalle(hijo)).id_madre, x);
    const r = await separar(y);
    assert.equal(r.correcto, true, r.notificacion);
    assert.equal((await detalle(hijo)).id_madre, y);
    const dx = await detalle(x);
    const dy = await detalle(y);
    assert.equal(dx.direccion, null);
    assert.equal(dx.celular, '60140028');
    assert.equal(dy.estado, 'ACTIVA');
    assert.deepEqual(dx.documentos.map((f) => f.numero), ['4002001']);
    assert.deepEqual(dy.documentos.map((f) => f.numero), ['4002002']);
  });

  it('respeta lo editado después de fusionar al deshacer', async () => {
    const { datoadicional: x } = await alta({});
    const { datoadicional: y } = await alta({ direccion: 'Calle 3' });
    await fusionar(x, y);
    const d = await detalle(x);
    await llamar('comun.p_gestion_persona', { ...d, transaccion: 'EDITAR_PERSONA', direccion: 'Calle nueva', documentos: [] });
    assert.equal((await separar(y)).correcto, true);
    assert.equal((await detalle(x)).direccion, 'Calle nueva');
  });

  it('entre parroquias del mismo párroco recifra los documentos con la clave de la principal', async () => {
    const { datoadicional: x } = await alta({ documentos: [doc('4003001')] });
    await comoApp(parroco, b);
    const { datoadicional: y } = await alta({ documentos: [doc('4003002')] });
    const r = await fusionar(x, y);
    assert.equal(r.correcto, true, r.notificacion);
    assert.deepEqual((await detalle(x)).documentos.map((f) => f.numero).sort(), ['4003001', '4003002']);
    await comoDueno();
    const parroquias = await q('SELECT DISTINCT id_parroquia FROM comun.persona_documentos WHERE id_persona = $1', [x]);
    assert.deepEqual(parroquias.map((f) => f.id_parroquia), [a]);
    await comoApp(parroco, b);
    assert.equal((await separar(y)).correcto, true);
    assert.deepEqual((await detalle(y)).documentos.map((f) => f.numero), ['4003002']);
    await comoDueno();
    const [dev] = await q('SELECT id_parroquia FROM comun.persona_documentos WHERE id_persona = $1', [y]);
    assert.equal(dev.id_parroquia, b);
  });

  it('el duplicado revisado se resuelve, y el listado indica la parroquia de cada uno', async () => {
    const { datoadicional: x } = await alta({ documentos: [doc('4004001')] });
    await comoApp(parroco, b);
    const { datoadicional: y } = await alta({ nombres: 'Otra', documentos: [doc('4004001')], confirmar_duplicado: true });
    const [al] = await q('SELECT * FROM comun.f_listar_alertas()');
    assert.equal(al.parroquia, 'Parroquia B');
    assert.equal(al.parroquia_coincidente, 'Parroquia A');
    assert.equal(al.puede_fusionar, true);
    const fila = (await q(`SELECT * FROM comun.f_listar_personas('quispe')`)).find((f) => f.id_persona === x);
    assert.equal(fila.parroquia, 'Parroquia A');
    assert.equal((await fusionar(x, y)).correcto, true);
    assert.equal((await q('SELECT * FROM comun.f_listar_alertas()'))[0].estado, 'REVISADA');
  });

  it('una secretaria de una parroquia ve el nombre de la hermana', async () => {
    await comoApp(parroco, b);
    await alta({ nombres: 'Hermana', documentos: [] });
    await comoApp(secretaria, a);
    const [f] = await q(`SELECT * FROM comun.f_listar_personas('hermana')`);
    assert.equal(f.parroquia, 'Parroquia B');
  });

  it('rechaza fusiones incoherentes y transacciones por la vía equivocada', async () => {
    const { datoadicional: madre } = await alta({ nombres: 'Madre' });
    const { datoadicional: hijo } = await alta({ nombres: 'Hijo', id_madre: madre });
    assert.equal((await fusionar(madre, hijo)).correcto, false);
    assert.equal((await fusionar(madre, madre)).correcto, false);
    const { datoadicional: padre } = await alta({ nombres: 'Padre' });
    await alta({ nombres: 'Otro', id_madre: madre, id_padre: padre });
    assert.equal((await fusionar(madre, padre)).correcto, false);
    assert.equal((await llamar('comun.p_gestion_persona', { id_persona: hijo, transaccion: 'FUSIONAR_PERSONA', nombres: 'X', primer_apellido: 'Y' })).correcto, false);
  });

  it('una cadena de fusiones se deshace en orden', async () => {
    const { datoadicional: x } = await alta({});
    const { datoadicional: y } = await alta({});
    const { datoadicional: z } = await alta({});
    await fusionar(y, z);
    await fusionar(x, y);
    assert.equal((await separar(z)).correcto, false);
    assert.equal((await separar(y)).correcto, true);
    assert.equal((await separar(z)).correcto, true);
  });

  it('otra parroquia no puede fusionar registros ajenos', async () => {
    const { datoadicional: x } = await alta({});
    const { datoadicional: y } = await alta({});
    const otra = await crearParroquia(admin, 'Parroquia C', 'parroco.d@prueba.bo');
    await comoApp(await idPorCorreo('parroco.d@prueba.bo'), otra);
    assert.equal((await fusionar(x, y)).correcto, false);
  });

  it('la rotación alcanza a las personas fusionadas y a sus documentos', async () => {
    const { datoadicional: x } = await alta({ documentos: [doc('4005001')] });
    const { datoadicional: y } = await alta({ documentos: [doc('4005002')] });
    await fusionar(x, y);
    await q(`SELECT workflow.f_crear_codigo('ROTAR_CLAVE', 'h')`);
    const { datoadicional: rot } = await llamar('parroquia.p_gestion_clave', { transaccion: 'ROTAR_CLAVE', codigo_hash: 'h' });
    let terminado = false;
    for (let i = 0; i < 5 && !terminado; i += 1) [{ terminado }] = await q('CALL parroquia.p_rotacion_lote($1)', [rot]);
    assert.equal(terminado, true);
    await comoApp(parroco, a);
    assert.equal((await separar(y)).correcto, true);
    assert.deepEqual((await detalle(y)).documentos.map((f) => f.numero), ['4005002']);
  });
});

describe('sacramentos', () => {
  let admin, a, otra, parroco, secretaria, sacristan, bautismo, matrimonio, roles, sacerdote, ministro, libro, persona;

  const idTipo = async (g, c2) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, c2]))[0].id;
  const sac = (datos) => llamar('sacramentos.p_gestion_sacramento', datos);
  const alta = async (nombres, extra = {}) => (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres, primer_apellido: 'Quispe', ...extra })).datoadicional;
  const hoy = new Date().toLocaleDateString('en-CA');
  const fechaAnios = (n) => { const d = new Date(); d.setFullYear(d.getFullYear() + n); return d.toLocaleDateString('en-CA'); };
  const partida = (extra) => sac({ transaccion: 'REGISTRAR_DIRECTO', tipo: bautismo, id_persona: persona, fecha_celebracion: '1950-04-02', id_libro: libro, folio: '12', partida: '45', ...extra });
  const buscar = (texto, tipo = null, desde = null, hasta = null) => q('SELECT * FROM sacramentos.f_buscar($1, $2, $3, $4, NULL, 50, 0)', [texto, tipo, desde, hasta]);
  const detalle = async (id) => (await q('SELECT sacramentos.f_detalle($1) d', [id]))[0].d;

  beforeEach(async () => {
    admin = await usuario('admin7@prueba.bo', 'SUPERADMIN');
    a = await crearParroquia(admin, 'Parroquia A', 'parroco.a@prueba.bo');
    otra = await crearParroquia(admin, 'Parroquia C', 'parroco.c@prueba.bo');
    parroco = await idPorCorreo('parroco.a@prueba.bo');
    secretaria = await usuario('sec3@prueba.bo');
    sacristan = await usuario('sac3@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', a);
    await asignar(sacristan, 'SACRISTAN', a);
    await comoApp(secretaria, a);
    bautismo = await idTipo('TIPO_SACRAMENTO', 'BAUTISMO');
    matrimonio = await idTipo('TIPO_SACRAMENTO', 'MATRIMONIO');
    roles = Object.fromEntries((await q(`SELECT id, codigo FROM parametricas.f_clasificador('ROL_PARTICIPANTE')`)).map((r) => [r.codigo, r.id]));
    sacerdote = (await llamar('parroquia.p_gestion_clero', { transaccion: 'CREAR_CLERO', tipo: await idTipo('TIPO_CLERO', 'SACERDOTE'), nombres: 'Rimer', apellidos: 'Fernández' })).datoadicional;
    ministro = (await llamar('parroquia.p_gestion_clero', { transaccion: 'CREAR_CLERO', tipo: await idTipo('TIPO_CLERO', 'PERSONA_AUTORIZADA'), nombres: 'Ana', apellidos: 'Poma' })).datoadicional;
    libro = (await llamar('sacramentos.p_gestion_libro', { transaccion: 'CREAR_LIBRO', tipo: bautismo, numero: '3' })).datoadicional;
    persona = await alta('Teresa', { fecha_nacimiento: '1950-01-10', precision_nacimiento: 'EXACTA' });
  });

  it('recorre el flujo hasta registrado, que es el último estado', async () => {
    const s = await sac({ transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona });
    assert.equal(s.correcto, true, s.notificacion);
    const id = s.datoadicional;
    assert.equal((await sac({ id_sacramento: id, transaccion: 'MARCAR_CELEBRADO', id_persona: persona })).correcto, false);
    assert.equal((await sac({ id_sacramento: id, transaccion: 'PROGRAMAR_SACRAMENTO', id_persona: persona, fecha_programada: hoy, hora: '10:30', id_clero: sacerdote })).correcto, true);
    assert.equal((await sac({ id_sacramento: id, transaccion: 'MARCAR_CELEBRADO', id_persona: persona, fecha_programada: hoy, fecha_celebracion: hoy, id_clero: sacerdote })).correcto, true);
    const sinLibro = await sac({ id_sacramento: id, transaccion: 'REGISTRAR_PARTIDA', id_persona: persona, fecha_celebracion: hoy });
    assert.equal(sinLibro.correcto, false);
    const r = await sac({ id_sacramento: id, transaccion: 'REGISTRAR_PARTIDA', id_persona: persona, fecha_celebracion: hoy, id_libro: libro, folio: '1', partida: '1' });
    assert.equal(r.correcto, true, r.notificacion);
    const d = await detalle(id);
    assert.equal(d.estado, 'REGISTRADO');
    assert.deepEqual(d.acciones.map((x) => x.transaccion), ['EDITAR_SACRAMENTO']);
  });

  it('una partida antigua entra directo, con sus participantes y datos', async () => {
    const r = await partida({ participantes: [{ rol: roles.PADRINO, nombre: 'Mario Averanga' }, { rol: roles.MADRE, nombre: 'Eulogia Sarmiento' }],
      datos: { lugar_nacimiento: 'La Paz', oficialia: '2345', inventado: 'x' }, notas: 'Casada en 1975', celebrante_texto: 'P. Antiguo' });
    assert.equal(r.correcto, true, r.notificacion);
    const d = await detalle(r.datoadicional);
    assert.equal(d.estado, 'REGISTRADO');
    assert.equal(d.notas, 'Casada en 1975');
    assert.deepEqual(d.datos, { lugar_nacimiento: 'La Paz', oficialia: '2345' });
    assert.ok(d.participantes.some((p) => p.nombre === 'Mario Averanga'));
    await comoDueno();
    const [fila] = await q('SELECT nombre_cif FROM sacramentos.participantes WHERE id_sacramento = $1 LIMIT 1', [r.datoadicional]);
    assert.ok(!fila.nombre_cif.toString('latin1').includes('Mario'));
  });

  it('valida los límites de fechas', async () => {
    const id = (await sac({ transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona })).datoadicional;
    const programar = (fecha_programada) => sac({ id_sacramento: id, transaccion: 'PROGRAMAR_SACRAMENTO', id_persona: persona, fecha_programada });
    assert.equal((await programar('2020-01-01')).correcto, false);
    assert.equal((await programar(fechaAnios(3))).correcto, false);
    await comoApp(parroco, a);
    assert.equal((await llamar('parroquia.p_gestion_parametro', { transaccion: 'EDITAR_PARAMETRO', clave: 'SACRAMENTO_PROGRAMACION_ANIOS', valor: '5' })).correcto, true);
    await comoApp(secretaria, a);
    assert.equal((await llamar('parroquia.p_gestion_parametro', { transaccion: 'EDITAR_PARAMETRO', clave: 'SACRAMENTO_PROGRAMACION_ANIOS', valor: '9' })).correcto, false);
    assert.equal((await programar(fechaAnios(3))).correcto, true);
    assert.equal((await partida({ fecha_celebracion: '1949-12-31' })).correcto, false);
    assert.equal((await partida({ fecha_celebracion: '1799-01-01' })).correcto, false);
    assert.equal((await partida({ fecha_celebracion: '2999-01-01' })).correcto, false);
    assert.equal((await partida({ datos: { oficialia: 'x' }, participantes: [] })).correcto, true);
  });

  it('propone la siguiente partida y avisa si se repite', async () => {
    await partida({});
    const [s] = await q('SELECT * FROM sacramentos.f_siguiente_partida($1)', [libro]);
    assert.deepEqual(s, { folio: '12', partida: '46' });
    const otraP = await alta('Otra');
    const repetida = await partida({ id_persona: otraP });
    assert.equal(repetida.correcto, false);
    assert.equal(repetida.codigoresultado, -3);
    assert.equal((await partida({ id_persona: otraP, confirmar_partida: true })).correcto, true);
  });

  it('el matrimonio exige dos personas y sus roles propios', async () => {
    const esposa = await alta('Nelly');
    assert.equal((await sac({ transaccion: 'SOLICITAR_SACRAMENTO', tipo: matrimonio, id_persona: persona })).correcto, false);
    assert.equal((await sac({ transaccion: 'SOLICITAR_SACRAMENTO', tipo: matrimonio, id_persona: persona, id_persona_2: persona })).correcto, false);
    const r = await sac({ transaccion: 'SOLICITAR_SACRAMENTO', tipo: matrimonio, id_persona: persona, id_persona_2: esposa, a_domicilio: true, lugar: 'Hacienda', participantes: [{ rol: roles.TESTIGO, nombre: 'Jenny' }] });
    assert.equal(r.correcto, true, r.notificacion);
  });

  it('sólo admite emergencia y domicilio donde corresponde, y a los ministros válidos', async () => {
    const pc = await idTipo('TIPO_SACRAMENTO', 'PRIMERA_COMUNION');
    assert.equal((await sac({ transaccion: 'SOLICITAR_SACRAMENTO', tipo: pc, id_persona: persona, emergencia: true })).correcto, false);
    assert.equal((await sac({ transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona, emergencia: true })).correcto, true);
    assert.equal((await sac({ transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona, id_clero: ministro })).correcto, false);
    const lista = await q(`SELECT id FROM parroquia.f_listar_clero(ARRAY['SACERDOTE', 'DIACONO'])`);
    assert.deepEqual(lista.map((l) => l.id), [sacerdote]);
    const rc = await idTipo('TIPO_SACRAMENTO', 'RECONCILIACION');
    assert.equal((await sac({ transaccion: 'SOLICITAR_SACRAMENTO', tipo: rc, id_persona: persona })).correcto, false);
  });

  it('secretaría encuentra por nombre aproximado y rango de fechas, también por padrinos', async () => {
    const { datoadicional: id } = await partida({ participantes: [{ rol: roles.PADRINO, nombre: 'Mario Averanga' }] });
    assert.ok((await buscar('Tereza Quizpe')).some((f) => f.id_sacramento === id));
    assert.ok((await buscar('averanga')).some((f) => f.id_sacramento === id));
    assert.ok((await buscar('quispe', bautismo, '1949-01-01', '1951-12-31')).some((f) => f.id_sacramento === id));
    assert.equal((await buscar('quispe', bautismo, '1960-01-01', '1970-12-31')).length, 0);
    assert.equal((await buscar('quispe', matrimonio)).length, 0);
    assert.ok((await buscar('', null, '1950-01-01', '1950-12-31')).some((f) => f.id_sacramento === id));
  });

  it('cada parroquia ve sólo sus sacramentos y libros', async () => {
    const { datoadicional: id } = await partida({});
    await comoApp(await idPorCorreo('parroco.c@prueba.bo'), otra);
    assert.equal((await q('SELECT * FROM sacramentos.f_buscar($1, NULL, NULL, NULL, NULL, 50, 0)', [''])).length, 0);
    assert.equal(await detalle(id), null);
    assert.equal((await q('SELECT * FROM sacramentos.f_listar_libros()')).length, 0);
    assert.equal((await sac({ id_sacramento: id, transaccion: 'EDITAR_SACRAMENTO', id_persona: persona })).correcto, false);
  });

  it('un perfil sin permiso no gestiona, y el vicario sólo atiende emergencias', async () => {
    await comoApp(sacristan, a);
    assert.equal((await sac({ transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona })).correcto, false);
    const normal = (await sac({ transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona })).datoadicional;
    const vicario = await usuario('vic@prueba.bo');
    await asignar(vicario, 'VICARIO', a);
    await comoApp(vicario, a);
    assert.equal((await sac({ transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona })).correcto, false);
    const r = await sac({ transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona, emergencia: true });
    assert.equal(r.correcto, true, r.notificacion);
    assert.equal((await sac({ id_sacramento: r.datoadicional, transaccion: 'EDITAR_SACRAMENTO', id_persona: persona, emergencia: false })).correcto, false);
    assert.equal((await sac({ id_sacramento: normal, transaccion: 'ANULAR_SACRAMENTO', id_persona: persona })).correcto, false);
    const admin2 = await usuario('adm@prueba.bo');
    await asignar(admin2, 'ADMINISTRADOR', a);
    await comoApp(admin2, a);
    assert.equal((await sac({ transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona })).correcto, false);
  });

  it('la fusión de personas alcanza a los sacramentos, y se deshace', async () => {
    const { datoadicional: id } = await partida({});
    const principal = await alta('Principal');
    await comoApp(parroco, a);
    assert.equal((await llamar('comun.p_gestion_fusion', { transaccion: 'FUSIONAR_PERSONA', id_principal: principal, id_secundaria: persona })).correcto, true);
    assert.equal((await detalle(id)).id_persona, principal);
    assert.equal((await llamar('comun.p_gestion_fusion', { transaccion: 'SEPARAR_PERSONA', id_persona: persona })).correcto, true);
    assert.equal((await detalle(id)).id_persona, persona);
  });

  it('la rotación de clave recifra notas y participantes sin perder la búsqueda', async () => {
    const { datoadicional: id } = await partida({ notas: 'Nota secreta', participantes: [{ rol: roles.PADRINO, nombre: 'Mario Averanga' }] });
    await comoApp(parroco, a);
    await q(`SELECT workflow.f_crear_codigo('ROTAR_CLAVE', 'h')`);
    const { datoadicional: rot } = await llamar('parroquia.p_gestion_clave', { transaccion: 'ROTAR_CLAVE', codigo_hash: 'h' });
    let terminado = false;
    for (let i = 0; i < 5 && !terminado; i += 1) [{ terminado }] = await q('CALL parroquia.p_rotacion_lote($1)', [rot]);
    assert.equal(terminado, true);
    await comoApp(parroco, a);
    const d = await detalle(id);
    assert.equal(d.notas, 'Nota secreta');
    assert.equal(d.participantes[0].nombre, 'Mario Averanga');
    assert.ok((await buscar('averanga')).some((f) => f.id_sacramento === id));
  });
});

describe('certificados', () => {
  let admin, a, otra, parroco, secretaria, vicario, bautismo, libro, persona, partidaId, roles;

  const id = async (g, x) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, x]))[0].id;
  const cert = (d) => llamar('sacramentos.p_gestion_certificado', d);
  const hoy = new Date().toLocaleDateString('en-CA');
  const haceDias = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA'); };
  const generar = (extra) => cert({ transaccion: 'GENERAR_CERTIFICADO', id_sacramento: partidaId, fecha_emision: hoy, ...extra });
  const det = async (x) => (await q('SELECT sacramentos.f_detalle_certificado($1) d', [x]))[0].d;
  const parametro = (clave, valor) => llamar('parroquia.p_gestion_parametro', { transaccion: 'EDITAR_PARAMETRO', clave, valor });

  beforeEach(async () => {
    admin = await usuario('admin8@prueba.bo', 'SUPERADMIN');
    a = await crearParroquia(admin, 'Parroquia A', 'parroco.a@prueba.bo');
    otra = await crearParroquia(admin, 'Parroquia C', 'parroco.c@prueba.bo');
    parroco = await idPorCorreo('parroco.a@prueba.bo');
    secretaria = await usuario('sec4@prueba.bo');
    vicario = await usuario('vic4@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', a);
    await asignar(vicario, 'VICARIO', a);
    await comoApp(secretaria, a);
    bautismo = await id('TIPO_SACRAMENTO', 'BAUTISMO');
    roles = Object.fromEntries((await q(`SELECT id, codigo FROM parametricas.f_clasificador('ROL_PARTICIPANTE')`)).map((r) => [r.codigo, r.id]));
    libro = (await llamar('sacramentos.p_gestion_libro', { transaccion: 'CREAR_LIBRO', tipo: bautismo, numero: '7' })).datoadicional;
    persona = (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Teresa', primer_apellido: 'Quispe', segundo_apellido: 'Mamani', fecha_nacimiento: '1950-01-10', precision_nacimiento: 'EXACTA' })).datoadicional;
    partidaId = (await llamar('sacramentos.p_gestion_sacramento', { transaccion: 'REGISTRAR_DIRECTO', tipo: bautismo, id_persona: persona, lugar: 'Parroquia A', fecha_celebracion: '1950-04-02', id_libro: libro, folio: '12', partida: '45',
      datos: { lugar_nacimiento: 'La Paz', oficialia: '2345' }, notas: 'Casada en 1975', participantes: [{ rol: roles.PADRINO, nombre: 'Mario Averanga' }] })).datoadicional;
  });

  it('arma los datos de la partida para imprimir', async () => {
    const [{ d }] = await q('SELECT sacramentos.f_datos_certificado($1) d', [partidaId]);
    assert.equal(d.nombre_completo, 'Teresa Quispe Mamani');
    assert.equal(d.apellido_paterno, 'Quispe');
    assert.equal(d.padrino, 'Mario Averanga');
    assert.equal(d.lugar_fecha_celebracion, 'Parroquia A, 2 de abril de 1950');
    assert.equal(d.lugar_fecha_nacimiento, 'La Paz, 10 de enero de 1950');
    assert.equal(d.oficialia, '2345');
    assert.equal(d.notas, 'Casada en 1975');
  });

  it('con formulario del Arzobispado registra el Nº impreso y no lo deja repetir', async () => {
    const r = await generar({ numero: '476316', solicitante: 'Rosa Quispe' });
    assert.equal(r.correcto, true, r.notificacion);
    assert.equal((await det(r.datoadicional)).formato, 'ARZOBISPADO');
    assert.equal((await generar({ numero: '476316' })).correcto, false);
    assert.equal((await cert({ id_certificado: r.datoadicional, transaccion: 'CONCLUIR_CERTIFICADO' })).correcto, true);
    assert.equal((await generar({ numero: 'ABC' })).correcto, false);
    const sinNumero = await generar({});
    assert.equal((await cert({ id_certificado: sinNumero.datoadicional, transaccion: 'CONCLUIR_CERTIFICADO' })).correcto, false);
  });

  it('sin formulario el sistema numera con parroquia, sacramento y gestión, y no se repite', async () => {
    await comoApp(parroco, a);
    assert.equal((await parametro('CERTIFICADO_USA_FORMULARIO', 'false')).correcto, true);
    await comoApp(secretaria, a);
    const uno = (await generar({})).datoadicional;
    const dos = (await generar({})).datoadicional;
    await cert({ id_certificado: uno, transaccion: 'CONCLUIR_CERTIFICADO' });
    await cert({ id_certificado: dos, transaccion: 'CONCLUIR_CERTIFICADO' });
    const n1 = (await det(uno)).numero;
    const n2 = (await det(dos)).numero;
    assert.match(n1, new RegExp(`^PAR-\\d{5}-BAU-${hoy.slice(0, 4)}-000001$`));
    assert.match(n2, /-000002$/);
    assert.equal((await det(uno)).formato, 'PROPIO');
    await comoDueno();
    const [{ cod }] = await q('SELECT codigo cod FROM parroquia.parroquias WHERE id_parroquia = $1', [a]);
    assert.ok(n1.startsWith(cod));
  });

  it('sólo secretaría emite; un borrador se edita y un concluido no', async () => {
    await comoApp(vicario, a);
    assert.equal((await generar({})).correcto, false);
    assert.ok((await q('SELECT * FROM sacramentos.f_listar_certificados()')).length >= 0);
    await comoApp(parroco, a);
    assert.equal((await generar({})).correcto, false);
    await comoApp(secretaria, a);
    const { datoadicional: c } = await generar({ numero: '111222' });
    const editado = await cert({ id_certificado: c, transaccion: 'EDITAR_CERTIFICADO', fecha_emision: hoy, numero: '111223', solicitante: 'Otra', datos: { padrino: 'Corregido' } });
    assert.equal(editado.correcto, true, editado.notificacion);
    const d = await det(c);
    assert.equal(d.datos.padrino, 'Corregido');
    assert.equal(d.solicitante, 'Otra');
    await cert({ id_certificado: c, transaccion: 'CONCLUIR_CERTIFICADO' });
    assert.equal((await cert({ id_certificado: c, transaccion: 'EDITAR_CERTIFICADO', fecha_emision: hoy })).correcto, false);
  });

  it('el historial cuenta cada emisión y lo emitido no cambia si se corrige el libro', async () => {
    const { datoadicional: c } = await generar({ numero: '222333' });
    await generar({ numero: '222334' });
    assert.equal((await q('SELECT * FROM sacramentos.f_listar_certificados($1)', [partidaId])).length, 2);
    await llamar('sacramentos.p_gestion_sacramento', { id_sacramento: partidaId, transaccion: 'EDITAR_SACRAMENTO', id_persona: persona, fecha_celebracion: '1950-04-02', id_libro: libro, folio: '99', partida: '45' });
    assert.equal((await det(c)).datos.folio, '12');
  });

  it('valida la fecha de emisión con el parámetro del párroco', async () => {
    assert.equal((await generar({ fecha_emision: haceDias(30) })).correcto, true);
    assert.equal((await generar({ fecha_emision: haceDias(31) })).correcto, false);
    assert.equal((await generar({ fecha_emision: '2999-01-01' })).correcto, false);
    await comoApp(parroco, a);
    assert.equal((await parametro('CERTIFICADO_DIAS_ATRAS', '60')).correcto, true);
    await comoApp(secretaria, a);
    assert.equal((await generar({ fecha_emision: haceDias(45) })).correcto, true);
    assert.equal((await parametro('CERTIFICADO_DIAS_ATRAS', '5')).correcto, false);
  });

  it('anular exige motivo y el Nº queda inutilizado', async () => {
    const { datoadicional: c } = await generar({ numero: '333444' });
    await cert({ id_certificado: c, transaccion: 'CONCLUIR_CERTIFICADO' });
    assert.equal((await cert({ id_certificado: c, transaccion: 'ANULAR_CERTIFICADO', motivo: '' })).correcto, false);
    assert.equal((await cert({ id_certificado: c, transaccion: 'ANULAR_CERTIFICADO', motivo: 'Mal impreso' })).correcto, true);
    assert.equal((await det(c)).motivo_anulacion, 'Mal impreso');
    assert.equal((await generar({ numero: '333444' })).correcto, false);
  });

  it('el arancel lo define el párroco y se anota sin bloquear', async () => {
    assert.equal((await llamar('sacramentos.p_gestion_config_certificado', { transaccion: 'EDITAR_CONFIG_CERTIFICADO', tipo: bautismo, tiene_arancel: true, monto: '50' })).correcto, false);
    await comoApp(parroco, a);
    assert.equal((await llamar('sacramentos.p_gestion_config_certificado', { transaccion: 'EDITAR_CONFIG_CERTIFICADO', tipo: bautismo, tiene_arancel: true })).correcto, false);
    assert.equal((await llamar('sacramentos.p_gestion_config_certificado', { transaccion: 'EDITAR_CONFIG_CERTIFICADO', tipo: bautismo, tiene_arancel: true, monto: '50', permite_portal: true })).correcto, true);
    await comoApp(secretaria, a);
    const { datoadicional: c } = await generar({ numero: '444555' });
    assert.equal(Number((await det(c)).monto), 50);
    assert.equal((await cert({ id_certificado: c, transaccion: 'CONCLUIR_CERTIFICADO' })).correcto, true);
  });

  it('sólo se certifica lo registrado, salvo una emergencia con certificado provisional', async () => {
    const pendiente = (await llamar('sacramentos.p_gestion_sacramento', { transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona })).datoadicional;
    assert.equal((await generar({ id_sacramento: pendiente })).correcto, false);
    const emergencia = (await llamar('sacramentos.p_gestion_sacramento', { transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona, emergencia: true })).datoadicional;
    const r = await generar({ id_sacramento: emergencia });
    assert.equal(r.correcto, true, r.notificacion);
    assert.equal((await det(r.datoadicional)).formato, 'EMERGENCIA');
  });

  it('cada parroquia ve sus certificados y guarda su propia plantilla', async () => {
    const { datoadicional: c } = await generar({ numero: '555666' });
    const [{ p }] = await q('SELECT sacramentos.f_plantilla($1, $2) p', [bautismo, 'ARZOBISPADO']);
    assert.equal(p.propia, false);
    assert.ok(p.campos.length > 10);
    const r = await llamar('sacramentos.p_gestion_plantilla', { ...p, transaccion: 'EDITAR_PLANTILLA', tipo: bautismo, formato: 'ARZOBISPADO', desfase_x: 2 });
    assert.equal(r.correcto, true, r.notificacion);
    assert.equal((await q('SELECT sacramentos.f_plantilla($1, $2) p', [bautismo, 'ARZOBISPADO']))[0].p.propia, true);
    await comoApp(await idPorCorreo('parroco.c@prueba.bo'), otra);
    assert.equal((await q('SELECT sacramentos.f_plantilla($1, $2) p', [bautismo, 'ARZOBISPADO']))[0].p.propia, false);
    assert.equal(await det(c), null);
    assert.equal((await q('SELECT * FROM sacramentos.f_listar_certificados()')).length, 0);
  });

  it('rechaza una imagen de plantilla con nombre sospechoso', async () => {
    const [{ p }] = await q('SELECT sacramentos.f_plantilla($1, $2) p', [bautismo, 'PROPIO']);
    assert.equal((await llamar('sacramentos.p_gestion_plantilla', { ...p, transaccion: 'EDITAR_PLANTILLA', tipo: bautismo, formato: 'PROPIO', imagen: '../../etc/passwd' })).correcto, false);
  });

  it('la rotación de clave recifra los certificados', async () => {
    const { datoadicional: c } = await generar({ numero: '666777', solicitante: 'Rosa' });
    await comoApp(parroco, a);
    await q(`SELECT workflow.f_crear_codigo('ROTAR_CLAVE', 'h')`);
    const { datoadicional: rot } = await llamar('parroquia.p_gestion_clave', { transaccion: 'ROTAR_CLAVE', codigo_hash: 'h' });
    let terminado = false;
    for (let i = 0; i < 6 && !terminado; i += 1) [{ terminado }] = await q('CALL parroquia.p_rotacion_lote($1)', [rot]);
    assert.equal(terminado, true);
    await comoApp(parroco, a);
    const d = await det(c);
    assert.equal(d.solicitante, 'Rosa');
    assert.equal(d.datos.padrino, 'Mario Averanga');
  });
});

describe('parámetros booleanos', () => {
  it('rechaza un valor que no sea sí o no', async () => {
    const admin = await usuario('admin9@prueba.bo', 'SUPERADMIN');
    const a = await crearParroquia(admin, 'Parroquia A', 'parroco.a@prueba.bo');
    await comoApp(await idPorCorreo('parroco.a@prueba.bo'), a);
    const r = await llamar('parroquia.p_gestion_parametro', { transaccion: 'EDITAR_PARAMETRO', clave: 'CERTIFICADO_USA_FORMULARIO', valor: 'quizas' });
    assert.equal(r.correcto, false);
  });
});

describe('aranceles', () => {
  let admin, a, oruro, parroco, parrocoOruro, secretaria, lapaz, orJ;

  const fila = async (codigo) => (await q('SELECT * FROM parroquia.f_listar_aranceles()')).find((f) => f.codigo === codigo);
  const ar = (d) => llamar('parroquia.p_gestion_arancel', d);
  const escala = (d) => llamar('empresa.p_gestion_escala', { transaccion: 'EDITAR_ESCALA', id_circunscripcion: lapaz, ...d });

  beforeEach(async () => {
    admin = await usuario('admin10@prueba.bo', 'SUPERADMIN');
    lapaz = (await q(`SELECT id_circunscripcion id FROM parametricas.par_eclesiastico WHERE codigo = 'ARQ_LA_PAZ'`))[0].id;
    orJ = (await q(`SELECT id_circunscripcion id FROM parametricas.par_eclesiastico WHERE codigo = 'DIO_ORURO'`))[0].id;
    await comoApp(admin, null);
    a = (await llamar('parroquia.p_gestion_parroquia', { transaccion: 'CREAR_PARROQUIA', nombre: 'Parroquia A', correo: 'parroco.a@prueba.bo', nombres: 'Juan', apellidos: 'Pérez', id_circunscripcion: lapaz, id_territorio: 157 })).datoadicional;
    oruro = (await llamar('parroquia.p_gestion_parroquia', { transaccion: 'CREAR_PARROQUIA', nombre: 'Parroquia O', correo: 'parroco.o@prueba.bo', nombres: 'Luis', apellidos: 'Rojas', id_circunscripcion: orJ, id_territorio: 157 })).datoadicional;
    parroco = await idPorCorreo('parroco.a@prueba.bo');
    parrocoOruro = await idPorCorreo('parroco.o@prueba.bo');
    secretaria = await usuario('sec5@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', a);
    await comoApp(parroco, a);
  });

  it('carga la escala de La Paz con sus 13 conceptos', async () => {
    const filas = await q('SELECT * FROM parroquia.f_listar_aranceles()');
    assert.equal(filas.length, 13);
    assert.equal(Number((await fila('MATRIMONIO')).monto_escala), 500);
    assert.equal((await fila('MISA_DIFUNTOS_COMUNITARIA')).nota, 'Si supera 5 difuntos sólo se cobra Bs 100');
  });

  it('una parroquia no tiene precios hasta aceptar la escala, y sólo el párroco la acepta', async () => {
    assert.equal((await fila('BAUTIZO')).monto, null);
    await comoApp(secretaria, a);
    assert.equal((await ar({ transaccion: 'ACEPTAR_ESCALA' })).correcto, false);
    await comoApp(parroco, a);
    assert.equal((await ar({ transaccion: 'ACEPTAR_ESCALA' })).correcto, true);
    assert.equal(Number((await fila('BAUTIZO')).monto), 100);
    assert.equal(Number((await q(`SELECT parroquia.f_arancel('CERT_NO_EXISTENCIA') m`))[0].m), 20);
  });

  it('otra jurisdicción no ve la escala de La Paz', async () => {
    await comoApp(parrocoOruro, oruro);
    assert.equal((await fila('BAUTIZO')).monto_escala, null);
    const r = await ar({ transaccion: 'ACEPTAR_ESCALA' });
    assert.equal(r.correcto, false);
    assert.match(r.notificacion, /aún no tiene una escala/);
  });

  it('la parroquia edita su propia escala, y aceptar de nuevo la respeta', async () => {
    await ar({ transaccion: 'ACEPTAR_ESCALA' });
    const { concepto } = await fila('BAUTIZO');
    assert.equal((await ar({ transaccion: 'EDITAR_ARANCEL', concepto, monto: '80' })).correcto, true);
    await ar({ transaccion: 'ACEPTAR_ESCALA' });
    const f = await fila('BAUTIZO');
    assert.equal(Number(f.monto), 80);
    assert.equal(f.propio, true);
    assert.equal((await ar({ transaccion: 'RESTAURAR_ARANCEL', concepto })).correcto, true);
    assert.equal(Number((await fila('BAUTIZO')).monto), 100);
  });

  it('un cambio de la escala no altera a la parroquia hasta que vuelva a aceptar', async () => {
    await ar({ transaccion: 'ACEPTAR_ESCALA' });
    const { concepto } = await fila('BAUTIZO');
    await comoApp(admin, null);
    assert.equal((await escala({ concepto, monto: '150' })).correcto, true);
    await comoApp(parroco, a);
    const f = await fila('BAUTIZO');
    assert.equal(Number(f.monto), 100);
    assert.equal(f.diferente, true);
    await ar({ transaccion: 'ACEPTAR_ESCALA' });
    assert.equal(Number((await fila('BAUTIZO')).monto), 150);
  });

  it('sólo la empresa edita las escalas y puede agregar conceptos', async () => {
    assert.equal((await escala({ nombre: 'Nuevo', monto: '10' })).correcto, false);
    await comoApp(admin, null);
    const r = await escala({ nombre: 'Bendición de casas', monto: '60', vigencia: 'Enero de 2026' });
    assert.equal(r.correcto, true, r.notificacion);
    assert.equal((await escala({ nombre: 'Bendición de casas', monto: '60' })).correcto, false);
    assert.equal((await escala({ concepto: r.datoadicional, monto: '-1' })).correcto, false);
    assert.equal((await q('SELECT * FROM empresa.f_listar_escala($1)', [lapaz])).length, 14);
    assert.equal((await llamar('empresa.p_gestion_escala', { transaccion: 'QUITAR_ESCALA', id_circunscripcion: lapaz, concepto: r.datoadicional })).correcto, true);
  });

  it('el certificado toma el monto de la escala aceptada, salvo configuración específica', async () => {
    await ar({ transaccion: 'ACEPTAR_ESCALA' });
    await comoApp(secretaria, a);
    const bautismo = (await q(`SELECT id FROM parametricas.f_clasificador('TIPO_SACRAMENTO') WHERE codigo = 'BAUTISMO'`))[0].id;
    const persona = (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Teresa', primer_apellido: 'Quispe' })).datoadicional;
    const libro = (await llamar('sacramentos.p_gestion_libro', { transaccion: 'CREAR_LIBRO', tipo: bautismo, numero: '1' })).datoadicional;
    const sac = (await llamar('sacramentos.p_gestion_sacramento', { transaccion: 'REGISTRAR_DIRECTO', tipo: bautismo, id_persona: persona, fecha_celebracion: '1990-01-01', id_libro: libro, folio: '1', partida: '1' })).datoadicional;
    const hoy = new Date().toLocaleDateString('en-CA');
    const gen = async (numero) => (await q('SELECT sacramentos.f_detalle_certificado($1) d', [(await llamar('sacramentos.p_gestion_certificado', { transaccion: 'GENERAR_CERTIFICADO', id_sacramento: sac, fecha_emision: hoy, numero })).datoadicional]))[0].d.monto;
    assert.equal(Number(await gen('900001')), 50);
    await comoApp(parroco, a);
    await llamar('sacramentos.p_gestion_config_certificado', { transaccion: 'EDITAR_CONFIG_CERTIFICADO', tipo: bautismo, tiene_arancel: true, monto: '70' });
    await comoApp(secretaria, a);
    assert.equal(Number(await gen('900002')), 70);
  });
});

describe('catequesis', () => {
  let admin, a, parroco, secretaria, catequista, otro, bautismo, primera, domingo, persona, persona2;

  const id = async (g, x) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, x]))[0].id;
  const curso = (d) => llamar('catequesis.p_gestion_curso', d);
  const ins = (d) => llamar('catequesis.p_gestion_inscripcion', d);
  const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
  const fecha = (f) => (f instanceof Date ? f.toISOString().slice(0, 10) : String(f).slice(0, 10));
  const det = async (x) => (await q('SELECT catequesis.f_detalle_curso($1) d', [x]))[0].d;
  const nuevo = async (extra = {}) => {
    const r = await curso({ transaccion: 'CREAR_CURSO', tipo: primera, nombre: 'Primera Comunión niños', fecha_inicio: dia(-42), fecha_fin: dia(42), porcentaje_minimo: 75, ...extra });
    assert.equal(r.correcto, true, r.notificacion);
    return r.datoadicional;
  };
  const grupo = async (idCurso, extra = {}) => {
    const r = await curso({ transaccion: 'GESTIONAR_GRUPO', id_curso: idCurso, nombre: 'Grupo 1', dia_semana: domingo, hora: '09:00', responsables: [catequista], ...extra });
    assert.equal(r.correcto, true, r.notificacion);
    return r.datoadicional;
  };

  beforeEach(async () => {
    admin = await usuario('admin11@prueba.bo', 'SUPERADMIN');
    a = await crearParroquia(admin, 'Parroquia A', 'parroco.a@prueba.bo');
    parroco = await idPorCorreo('parroco.a@prueba.bo');
    secretaria = await usuario('sec6@prueba.bo');
    catequista = await usuario('cat@prueba.bo');
    otro = await usuario('cat2@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', a);
    await asignar(catequista, 'SACRISTAN', a);
    await asignar(otro, 'SACRISTAN', a);
    await comoApp(secretaria, a);
    bautismo = await id('TIPO_SACRAMENTO', 'BAUTISMO');
    primera = await id('TIPO_SACRAMENTO', 'PRIMERA_COMUNION');
    domingo = await id('DIA_SEMANA', 'DOMINGO');
    persona = (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Lucía', primer_apellido: 'Mamani' })).datoadicional;
    persona2 = (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Pablo', primer_apellido: 'Choque' })).datoadicional;
  });

  it('sólo párroco y secretaría crean cursos, con los límites de fechas', async () => {
    const base = { transaccion: 'CREAR_CURSO', tipo: primera, nombre: 'Curso', porcentaje_minimo: 75 };
    assert.equal((await curso({ ...base, fecha_inicio: dia(-400), fecha_fin: dia(10) })).correcto, false);
    assert.equal((await curso({ ...base, fecha_inicio: dia(0), fecha_fin: dia(800) })).correcto, false);
    assert.equal((await curso({ ...base, fecha_inicio: dia(0), fecha_fin: dia(-1) })).correcto, false);
    assert.equal((await curso({ ...base, tipo: await id('TIPO_SACRAMENTO', 'RECONCILIACION'), fecha_inicio: dia(0), fecha_fin: dia(30) })).correcto, false);
    assert.equal((await curso({ ...base, fecha_inicio: dia(0), fecha_fin: dia(30) })).correcto, true);
    await comoApp(catequista, a);
    assert.equal((await curso({ ...base, fecha_inicio: dia(0), fecha_fin: dia(30) })).correcto, false);
  });

  it('el grupo genera sus sesiones semanales hasta el cierre', async () => {
    const c1 = await nuevo();
    await grupo(c1);
    await grupo(c1, { nombre: 'Grupo 2', responsables: [catequista, otro] });
    const d = await det(c1);
    assert.equal(d.grupos.length, 2);
    for (const g of d.grupos) {
      assert.ok(g.sesiones.length >= 12 && g.sesiones.length <= 13, String(g.sesiones.length));
      assert.ok(g.sesiones.every((s) => new Date(`${fecha(s.fecha)}T12:00:00`).getDay() === 0));
    }
    assert.equal(d.grupos.find((g) => g.nombre === 'Grupo 2').responsables.length, 2);
  });

  it('el responsable sólo ve sus cursos y pasa lista en sesiones ya ocurridas', async () => {
    const c1 = await nuevo();
    const g1 = await grupo(c1);
    await nuevo({ nombre: 'Confirmación jóvenes', tipo: await id('TIPO_SACRAMENTO', 'CONFIRMACION') });
    const i1 = (await ins({ transaccion: 'INSCRIBIR', id_curso: c1, id_grupo: g1, id_persona: persona })).datoadicional;
    assert.equal((await ins({ transaccion: 'INSCRIBIR', id_curso: c1, id_grupo: g1, id_persona: persona })).correcto, false);
    await comoApp(catequista, a);
    assert.equal((await q('SELECT * FROM catequesis.f_listar_cursos()')).length, 1);
    const { sesiones } = (await det(c1)).grupos[0];
    const pasada = sesiones.find((s) => fecha(s.fecha) < dia(0));
    const futura = sesiones.find((s) => fecha(s.fecha) > dia(0));
    const lista = [{ id_inscripcion: i1, presente: true }];
    assert.equal((await curso({ transaccion: 'TOMAR_ASISTENCIA', id_curso: c1, id_sesion: futura.id_sesion, lista })).correcto, false);
    assert.equal((await curso({ transaccion: 'TOMAR_ASISTENCIA', id_curso: c1, id_sesion: pasada.id_sesion, lista })).correcto, true);
    assert.equal((await q('SELECT * FROM catequesis.f_lista_sesion($1)', [pasada.id_sesion]))[0].presente, true);
    assert.equal((await curso({ transaccion: 'GESTIONAR_GRUPO', id_curso: c1, nombre: 'X' })).correcto, false);
    await comoApp(otro, a);
    assert.equal((await q('SELECT * FROM catequesis.f_listar_cursos()')).length, 0);
    assert.equal((await curso({ transaccion: 'TOMAR_ASISTENCIA', id_curso: c1, id_sesion: pasada.id_sesion, lista })).correcto, false);
  });

  it('el responsable marca cumplió sólo con el porcentaje, y el párroco aprueba igual', async () => {
    const c1 = await nuevo({ porcentaje_minimo: 60 });
    const g1 = await grupo(c1);
    const i1 = (await ins({ transaccion: 'INSCRIBIR', id_curso: c1, id_grupo: g1, id_persona: persona })).datoadicional;
    const i2 = (await ins({ transaccion: 'INSCRIBIR', id_curso: c1, id_grupo: g1, id_persona: persona2 })).datoadicional;
    await comoApp(catequista, a);
    const pasadas = (await det(c1)).grupos[0].sesiones.filter((s) => fecha(s.fecha) <= dia(0)).slice(0, 4);
    for (const [n, s] of pasadas.entries()) {
      const r = await curso({ transaccion: 'TOMAR_ASISTENCIA', id_curso: c1, id_sesion: s.id_sesion, lista: [{ id_inscripcion: i1, presente: true }, { id_inscripcion: i2, presente: n === 0 }] });
      assert.equal(r.correcto, true, r.notificacion);
    }
    const d = await det(c1);
    assert.equal(d.inscritos.find((x) => x.id_inscripcion === i1).asistencia, 100);
    assert.equal(d.inscritos.find((x) => x.id_inscripcion === i2).asistencia, 25);
    assert.ok(!d.inscritos.find((x) => x.id_inscripcion === i2).acciones.some((x) => x.transaccion === 'APROBAR_CATEQUESIS'));
    assert.equal((await ins({ transaccion: 'APROBAR_CATEQUESIS', id_inscripcion: i2 })).correcto, false);
    assert.equal((await ins({ transaccion: 'APROBAR_CATEQUESIS', id_inscripcion: i1 })).correcto, true);
    assert.equal((await ins({ transaccion: 'APROBAR_EXCEPCION', id_inscripcion: i2 })).correcto, false);
    assert.equal((await ins({ transaccion: 'NO_APROBAR', id_inscripcion: i2 })).correcto, true);
    await comoApp(secretaria, a);
    assert.equal((await ins({ transaccion: 'APROBAR_EXCEPCION', id_inscripcion: i2 })).correcto, false);
    await comoApp(parroco, a);
    const r = await ins({ transaccion: 'APROBAR_EXCEPCION', id_inscripcion: i2 });
    assert.equal(r.correcto, true, r.notificacion);
    assert.equal((await det(c1)).inscritos.find((x) => x.id_inscripcion === i2).excepcion, true);
  });

  it('una sesión con lista no se quita y se pueden agregar sesiones a mano', async () => {
    const c1 = await nuevo();
    const g1 = await grupo(c1);
    const extra = await curso({ transaccion: 'GESTIONAR_SESION', id_curso: c1, id_grupo: g1, fecha: dia(1), tema: 'Retiro' });
    assert.equal(extra.correcto, true, extra.notificacion);
    assert.equal((await curso({ transaccion: 'GESTIONAR_SESION', id_curso: c1, id_grupo: g1, fecha: dia(60) })).correcto, false);
    const pasada = (await det(c1)).grupos[0].sesiones.find((s) => fecha(s.fecha) < dia(0));
    await curso({ transaccion: 'TOMAR_ASISTENCIA', id_curso: c1, id_sesion: pasada.id_sesion, lista: [] });
    assert.equal((await curso({ transaccion: 'GESTIONAR_SESION', id_curso: c1, id_grupo: g1, id_sesion: pasada.id_sesion, eliminar: true })).correcto, false);
    assert.equal((await curso({ transaccion: 'GESTIONAR_SESION', id_curso: c1, id_grupo: g1, id_sesion: extra.datoadicional, eliminar: true })).correcto, true);
  });

  it('el sacramento que exige catequesis avisa al programar sin bloquear', async () => {
    assert.equal((await llamar('catequesis.p_gestion_requisito', { transaccion: 'EDITAR_REQUISITO', tipo: bautismo, exige: true })).correcto, true);
    const s = (await llamar('sacramentos.p_gestion_sacramento', { transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona })).datoadicional;
    const r = await llamar('sacramentos.p_gestion_sacramento', { id_sacramento: s, transaccion: 'PROGRAMAR_SACRAMENTO', id_persona: persona, fecha_programada: dia(3) });
    assert.equal(r.correcto, true, r.notificacion);
    assert.match(r.notificacion, /no tiene catequesis aprobada/);
  });
});

describe('comunión a domicilio y estipendios', () => {
  let admin, a, parroco, secretaria, sacristan, diacono, ministro, lunes;

  const com = (d) => llamar('sacramentos.p_gestion_comunion', d);
  const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
  const base = (extra) => ({ transaccion: 'REGISTRAR_COMUNION', nombre: 'Eulogia Sarmiento', direccion: 'Calle 5 Nº 120, Obrajes', celular: '71234567', observaciones: 'Tocar el timbre dos veces', fecha_inicio: dia(0), ...extra });

  beforeEach(async () => {
    admin = await usuario('admin12@prueba.bo', 'SUPERADMIN');
    a = await crearParroquia(admin, 'Parroquia A', 'parroco.a@prueba.bo');
    parroco = await idPorCorreo('parroco.a@prueba.bo');
    secretaria = await usuario('sec7@prueba.bo');
    sacristan = await usuario('sac7@prueba.bo');
    diacono = await usuario('dia7@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', a);
    await asignar(sacristan, 'SACRISTAN', a);
    await asignar(diacono, 'DIACONO', a);
    await comoApp(secretaria, a);
    const tipo = (await q(`SELECT id FROM parametricas.f_clasificador('TIPO_CLERO') WHERE codigo = 'PERSONA_AUTORIZADA'`))[0].id;
    const r = await llamar('parroquia.p_gestion_clero', { transaccion: 'CREAR_CLERO', tipo, nombres: 'Ana', apellidos: 'Poma', celular: '70000001' });
    assert.equal(r.correcto, true, r.notificacion);
    ministro = r.datoadicional;
    lunes = (await q('SELECT sacramentos.f_parametros_comunion() p'))[0].p.lunes;
  });

  it('registra cifrado, valida datos y la lista semanal trae las observaciones', async () => {
    assert.equal((await com(base({ celular: '0123' }))).correcto, false);
    assert.equal((await com(base({ fecha_inicio: dia(-1) }))).correcto, false);
    assert.equal((await com(base({ semanal: true }))).correcto, false);
    const jueves = (await q(`SELECT id FROM parametricas.f_clasificador('DIA_SEMANA') WHERE codigo = 'JUEVES'`))[0].id;
    const r = await com(base({ semanal: true, dia_semana: jueves, id_clero: ministro }));
    assert.equal(r.correcto, true, r.notificacion);
    await com(base({ nombre: 'Visita futura', fecha_inicio: dia(60) }));
    const lista = await q('SELECT * FROM sacramentos.f_listar_comunion($1)', [lunes]);
    assert.equal(lista.length, 1);
    assert.equal(lista[0].observaciones, 'Tocar el timbre dos veces');
    assert.equal(lista[0].ministro, 'Ana Poma');
    await comoDueno();
    const [f] = await q('SELECT nombre_cif FROM sacramentos.comunion_domicilio WHERE id_comunion = $1', [r.datoadicional]);
    assert.ok(!f.nombre_cif.toString('latin1').includes('Eulogia'));
  });

  it('el diácono registra, el sacristán no, y el ministro debe estar autorizado', async () => {
    await comoApp(sacristan, a);
    assert.equal((await com(base())).correcto, false);
    await comoApp(diacono, a);
    assert.equal((await com(base())).correcto, true);
    assert.equal((await com(base({ id_clero: 999999 }))).correcto, false);
  });

  it('el estipendio del sacramento sale del arancel aceptado y no bloquea', async () => {
    await comoApp(parroco, a);
    await llamar('parroquia.p_gestion_arancel', { transaccion: 'ACEPTAR_ESCALA' });
    await comoApp(secretaria, a);
    const bautismo = (await q(`SELECT id FROM parametricas.f_clasificador('TIPO_SACRAMENTO') WHERE codigo = 'BAUTISMO'`))[0].id;
    const persona = (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Teresa', primer_apellido: 'Quispe' })).datoadicional;
    const s = (await llamar('sacramentos.p_gestion_sacramento', { transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona })).datoadicional;
    let d = (await q('SELECT sacramentos.f_detalle($1) d', [s]))[0].d;
    assert.equal(Number(d.estipendio), 100);
    assert.equal(d.estipendio_pagado, false);
    const r = await llamar('sacramentos.p_gestion_sacramento', { id_sacramento: s, transaccion: 'EDITAR_SACRAMENTO', id_persona: persona, estipendio: '100', estipendio_pagado: true, estipendio_recibo: 'R-15' });
    assert.equal(r.correcto, true, r.notificacion);
    d = (await q('SELECT sacramentos.f_detalle($1) d', [s]))[0].d;
    assert.equal(d.estipendio_recibo, 'R-15');
    assert.equal(d.estipendio_pagado, true);
  });
});

describe('importación y exportación de libros', () => {
  let admin, a, parroco, secretaria, sacristan, bautismo, matrimonio;

  const tipoId = async (x) => (await q(`SELECT id FROM parametricas.f_clasificador('TIPO_SACRAMENTO') WHERE codigo = $1`, [x]))[0].id;
  const imp = (d) => llamar('sacramentos.p_gestion_importacion', d);
  const iniciar = async (tipo, filas = 3) => {
    const r = await imp({ transaccion: 'INICIAR_IMPORTACION', tipo, filas, archivo: 'libro.xlsx' });
    assert.equal(r.correcto, true, r.notificacion);
    return r.datoadicional;
  };
  // Igual que el servidor: un SAVEPOINT por fila.
  const fila = async (id, f, extra = {}) => {
    await q('SAVEPOINT fila');
    const r = await llamar('sacramentos.p_importar_partida', { id_importacion: id, fila: f, ...extra });
    await q(r.correcto ? 'RELEASE SAVEPOINT fila' : 'ROLLBACK TO SAVEPOINT fila');
    return r;
  };
  const base = (extra = {}) => ({ libro: '7', folio: '12', partida: '45', fecha_celebracion: '02/04/1950', s1_nombres: 'Teresa', s1_primer_apellido: 'Quispe',
    s1_fecha_nacimiento: '1950', rol_padrino: 'Mario Averanga', dato_lugar_nacimiento: 'La Paz', notas: 'Casada en 1975', ...extra });

  beforeEach(async () => {
    admin = await usuario('admin13@prueba.bo', 'SUPERADMIN');
    a = await crearParroquia(admin, 'Parroquia A', 'parroco.a@prueba.bo');
    parroco = await idPorCorreo('parroco.a@prueba.bo');
    secretaria = await usuario('sec8@prueba.bo');
    sacristan = await usuario('sac8@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', a);
    await asignar(sacristan, 'SACRISTAN', a);
    await comoApp(secretaria, a);
    bautismo = await tipoId('BAUTISMO');
    matrimonio = await tipoId('MATRIMONIO');
  });

  it('interpreta fechas de Excel escritas a mano', async () => {
    const f = async (t) => (await q('SELECT * FROM comun.f_fecha_texto($1)', [t]))[0];
    assert.equal((await f('02/04/1950')).precision_fecha, 'EXACTA');
    assert.equal((await f('1950-04-02')).fecha.getFullYear(), 1950);
    assert.equal((await f('1950')).precision_fecha, 'ANIO');
    assert.equal((await f('31/02/1950')).valida, false);
    assert.equal((await f('ayer')).valida, false);
  });

  it('las columnas salen de los atributos del sacramento', async () => {
    const cols = await q('SELECT * FROM sacramentos.f_columnas_importacion($1)', [matrimonio]);
    const claves = cols.map((c) => c.clave);
    assert.ok(claves.includes('s2_nombres') && claves.includes('rol_testigo') && claves.includes('dato_fecha_civil'));
    assert.equal(cols.find((c) => c.clave === 's1_nombres').titulo, 'Esposo: Nombres');
    assert.ok(cols.find((c) => c.clave === 's1_tipo_documento').opciones.includes('Cédula de identidad'));
    assert.equal((await q('SELECT * FROM sacramentos.f_columnas_importacion($1)', [await tipoId('RECONCILIACION')])).length, 0);
  });

  it('importa las filas válidas, crea el libro y rechaza las demás sin dejar personas sueltas', async () => {
    const id = await iniciar(bautismo);
    const r1 = await fila(id, base());
    assert.equal(r1.correcto, true, r1.notificacion);
    const antes = Number((await q('SELECT count(*) n FROM comun.personas'))[0].n);
    const r2 = await fila(id, base({ partida: '46', s1_nombres: 'Juan', fecha_celebracion: '02/04/2999' }));
    assert.equal(r2.correcto, false);
    assert.equal(Number((await q('SELECT count(*) n FROM comun.personas'))[0].n), antes);
    assert.match((await fila(id, base({ partida: '' }))).notificacion, /Falta Partida/);
    assert.match((await fila(id, base({ partida: '47', s1_fecha_nacimiento: 'abc' }))).notificacion, /Fecha de nacimiento no es una fecha válida/);
    assert.equal((await imp({ transaccion: 'CONCLUIR_IMPORTACION', id_importacion: id })).correcto, true);
    const [h] = await q('SELECT * FROM sacramentos.f_listar_importaciones()');
    assert.deepEqual([h.importadas, h.rechazadas, h.estado], [1, 2, 'CONCLUIDA']);
    const d = (await q('SELECT sacramentos.f_detalle($1) d', [r1.datoadicional]))[0].d;
    assert.equal(d.estado, 'REGISTRADO');
    assert.equal(d.datos.lugar_nacimiento, 'La Paz');
    assert.ok(d.participantes.some((p) => p.nombre === 'Mario Averanga'));
    assert.equal((await q(`SELECT count(*)::int n FROM sacramentos.f_listar_libros($1) WHERE numero = '7'`, [bautismo]))[0].n, 1);
  });

  it('vincula por documento a una persona existente y, si no, la crea', async () => {
    const ci = (await q(`SELECT id FROM parametricas.f_clasificador('TIPO_DOCUMENTO') WHERE codigo = 'CI_NACIONAL'`))[0].id;
    const existente = (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Teresa', primer_apellido: 'Quispe', documentos: [{ tipo: ci, numero: '4567890' }] })).datoadicional;
    const id = await iniciar(bautismo);
    const r = await fila(id, base({ s1_tipo_documento: 'Cédula de identidad', s1_numero_documento: '4567890' }));
    assert.equal(r.correcto, true, r.notificacion);
    assert.equal((await q('SELECT id_persona FROM sacramentos.sacramentos WHERE id_sacramento = $1', [r.datoadicional]))[0].id_persona, existente);
    assert.match((await fila(id, base({ partida: '50', s1_numero_documento: '123' }))).notificacion, /tipo de documento/);
  });

  it('una partida repetida se rechaza salvo que se admita', async () => {
    const id = await iniciar(bautismo);
    await fila(id, base());
    assert.match((await fila(id, base({ s1_nombres: 'Rosa' }))).notificacion, /ya existe/);
    assert.equal((await fila(id, base({ s1_nombres: 'Rosa' }), { confirmar_partida: true })).correcto, true);
  });

  it('el matrimonio importa a los dos esposos', async () => {
    const id = await iniciar(matrimonio);
    const r = await fila(id, { libro: '2', folio: '3', partida: '9', fecha_celebracion: '10/10/1980', s1_nombres: 'Luis', s1_primer_apellido: 'Rojas',
      s2_nombres: 'Ana', s2_primer_apellido: 'Poma', rol_testigo: 'Carlos Pinto', dato_fecha_civil: '01/10/1980' });
    assert.equal(r.correcto, true, r.notificacion);
    assert.match((await fila(id, { libro: '2', folio: '3', partida: '10', fecha_celebracion: '10/10/1980', s1_nombres: 'Luis', s1_primer_apellido: 'Rojas' })).notificacion, /Esposa: Nombres/);
  });

  it('sólo párroco y secretaría importan y exportan, y la exportación queda auditada', async () => {
    const id = await iniciar(bautismo);
    await fila(id, base({ s1_tipo_documento: 'Cédula de identidad', s1_numero_documento: '7654321', s1_sexo: 'F' }));
    const filas = (await q('SELECT f FROM sacramentos.f_exportar($1) f', [bautismo])).map((x) => x.f);
    assert.equal(filas.length, 1);
    assert.equal(filas[0].s1_nombres, 'Teresa');
    assert.equal(filas[0].s1_numero_documento, '7654321');
    assert.equal(filas[0].s1_fecha_nacimiento, '1950');
    assert.equal(filas[0].fecha_celebracion, '02/04/1950');
    assert.equal(filas[0].s1_sexo, 'Femenino');
    assert.equal((await imp({ transaccion: 'EXPORTAR_LIBRO', tipo: bautismo })).correcto, true);
    await comoDueno();
    assert.equal((await q(`SELECT count(*)::int n FROM workflow.wf_auditoria WHERE operacion = 'EXPORTAR' AND id_parroquia = $1`, [a]))[0].n, 1);
    await comoApp(parroco, a);
    assert.equal((await q('SELECT f FROM sacramentos.f_exportar($1) f', [bautismo])).length, 1);
    await comoApp(sacristan, a);
    assert.equal((await q('SELECT f FROM sacramentos.f_exportar($1) f', [bautismo])).length, 0);
    assert.equal((await imp({ transaccion: 'INICIAR_IMPORTACION', tipo: bautismo, filas: 1 })).correcto, false);
    assert.equal((await llamar('sacramentos.p_importar_partida', { id_importacion: id, fila: base({ partida: '99' }) })).correcto, false);
  });
});

describe('servicio de transcripción', () => {
  let admin, a, b, parroco, parrocoB, secretaria, operador, bautismo;

  const trab = (d) => llamar('empresa.p_gestion_transcripcion', d);
  const transcribir = (d) => llamar('empresa.p_transcribir', d);
  const fila = (id, partida, extra = {}) => ({ id_importacion: id, fila: { libro: '1', folio: '1', partida, fecha_celebracion: '02/04/1950', s1_nombres: 'Teresa', s1_primer_apellido: 'Quispe', ...extra } });
  const cotizar = async (n) => (await q('SELECT * FROM empresa.f_cotizar($1)', [n]))[0];
  const solicitar = async (parroquia = a, titular = parroco) => {
    await comoApp(titular, parroquia);
    const r = await trab({ transaccion: 'SOLICITAR_TRANSCRIPCION', tipo: bautismo, descripcion: 'Libros 1 a 3 de bautismos', registros_estimados: 1000 });
    assert.equal(r.correcto, true, r.notificacion);
    return r.datoadicional;
  };
  const asignar2 = async (id, operadores = [operador]) => {
    await comoApp(admin, null);
    const r = await trab({ transaccion: 'ASIGNAR_OPERADORES', id_trabajo: id, operadores });
    assert.equal(r.correcto, true, r.notificacion);
  };

  beforeEach(async () => {
    admin = await usuario('admin14@prueba.bo', 'SUPERADMIN');
    a = await crearParroquia(admin, 'Parroquia A', 'parroco.a@prueba.bo');
    b = await crearParroquia(admin, 'Parroquia B', 'parroco.b@prueba.bo');
    parroco = await idPorCorreo('parroco.a@prueba.bo');
    parrocoB = await idPorCorreo('parroco.b@prueba.bo');
    secretaria = await usuario('sec9@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', a);
    await comoApp(admin, null);
    const r = await llamar('empresa.p_gestion_operador', { transaccion: 'CREAR_OPERADOR', correo: 'op@prueba.bo', nombres: 'Olga', apellidos: 'Ticona', password_hash: 'x' });
    assert.equal(r.correcto, true, r.notificacion);
    operador = r.datoadicional;
    bautismo = (await q(`SELECT id FROM parametricas.f_clasificador('TIPO_SACRAMENTO') WHERE codigo = 'BAUTISMO'`))[0].id;
  });

  it('cotiza todo el volumen al precio de su tramo', async () => {
    assert.deepEqual([Number((await cotizar(500)).monto), Number((await cotizar(1000)).monto), Number((await cotizar(2001)).monto)], [600, 900, 1600.8]);
    const id = await solicitar();
    const [t] = await q('SELECT * FROM empresa.f_listar_transcripciones() WHERE id_trabajo = $1', [id]);
    assert.equal(Number(t.monto_cotizado), 900);
  });

  it('sólo el párroco solicita, y sin operadores asignados nadie transcribe', async () => {
    await comoApp(secretaria, a);
    assert.equal((await trab({ transaccion: 'SOLICITAR_TRANSCRIPCION', tipo: bautismo, descripcion: 'Libro 1', registros_estimados: 10 })).correcto, false);
    await solicitar();
    assert.equal(await comoApp(operador, a), false);
  });

  it('el operador asignado entra sólo a esa parroquia y sólo transcribe', async () => {
    const id = await solicitar();
    await asignar2(id);
    assert.equal(await comoApp(operador, a), true);
    assert.equal((await q('SELECT workflow.f_solo_transcriptor($1, $2) s', [operador, a]))[0].s, true);
    assert.equal(await comoApp(operador, b), false);
    await comoApp(operador, a);
    const imp = await transcribir({ accion: 'EN_LINEA', id_trabajo: id });
    assert.equal(imp.correcto, true, imp.notificacion);
    const r = await llamar('sacramentos.p_importar_partida', fila(imp.datoadicional, '1'));
    assert.equal(r.correcto, true, r.notificacion);
    assert.equal((await q('SELECT * FROM empresa.f_mis_registros($1)', [id])).length, 1);
    // No puede usar el resto de sacramentos ni exportar.
    assert.equal((await llamar('sacramentos.p_gestion_sacramento', { transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: 1 })).correcto, false);
    assert.equal((await q('SELECT f FROM sacramentos.f_exportar($1) f', [bautismo])).length, 0);
    assert.equal((await llamar('sacramentos.p_gestion_importacion', { transaccion: 'INICIAR_IMPORTACION', tipo: bautismo, filas: 1 })).correcto, false);
    assert.equal((await trab({ transaccion: 'CONCLUIR_TRANSCRIPCION', id_trabajo: id })).correcto, false);
  });

  it('un operador puede trabajar en varias parroquias a la vez', async () => {
    const idA = await solicitar();
    const idB = await solicitar(b, parrocoB);
    await asignar2(idA);
    await asignar2(idB);
    assert.equal(await comoApp(operador, a), true);
    assert.equal(await comoApp(operador, b), true);
    assert.equal((await q('SELECT * FROM empresa.f_listar_transcripciones()')).length, 1);
    await comoApp(operador, null);
    assert.equal((await q('SELECT * FROM empresa.f_listar_transcripciones()')).length, 2);
    await comoApp(parroco, a);
    assert.equal((await trab({ transaccion: 'SUSPENDER_TRANSCRIPCION', id_trabajo: idA })).correcto, true);
    assert.equal(await comoApp(operador, a), false);
    assert.equal(await comoApp(operador, b), true);
    await comoApp(parroco, a);
    assert.equal((await trab({ transaccion: 'REANUDAR_TRANSCRIPCION', id_trabajo: idA })).correcto, true);
    assert.equal(await comoApp(operador, a), true);
  });

  it('se cobra lo transcrito y al concluir se cierra el acceso', async () => {
    const id = await solicitar();
    await asignar2(id);
    await comoApp(operador, a);
    const imp = (await transcribir({ accion: 'EN_LINEA', id_trabajo: id })).datoadicional;
    const ids = [];
    for (const p of ['1', '2', '3']) ids.push((await llamar('sacramentos.p_importar_partida', fila(imp, p))).datoadicional);
    assert.equal((await transcribir({ accion: 'QUITAR', id_trabajo: id, id_sacramento: ids[2] })).correcto, true);
    await comoApp(admin, null);
    const r = await trab({ transaccion: 'CONCLUIR_TRANSCRIPCION', id_trabajo: id });
    assert.equal(r.correcto, true, r.notificacion);
    const [t] = await q('SELECT * FROM empresa.f_listar_transcripciones() WHERE id_trabajo = $1', [id]);
    assert.deepEqual([t.transcritos, Number(t.monto_final), t.estado], [2, 2.4, 'CONCLUIDA']);
    assert.equal(await comoApp(operador, a), false);
  });

  it('cancelar exige motivo, y un operador retirado pierde el acceso', async () => {
    const id = await solicitar();
    assert.equal((await trab({ transaccion: 'CANCELAR_TRANSCRIPCION', id_trabajo: id })).correcto, false);
    const id2 = await solicitar();
    await asignar2(id2);
    await comoApp(admin, null);
    assert.equal((await llamar('empresa.p_gestion_operador', { transaccion: 'RETIRAR_OPERADOR', id_usuario: operador })).correcto, true);
    assert.equal(await comoApp(operador, a), false);
    await comoApp(parroco, a);
    assert.equal((await trab({ transaccion: 'CANCELAR_TRANSCRIPCION', id_trabajo: id, motivo: 'Ya no se necesita' })).correcto, true);
  });

  it('sólo la empresa ve operadores y edita tarifas; el párroco ve sus trabajos', async () => {
    await solicitar();
    await comoApp(secretaria, a);
    assert.equal((await q('SELECT * FROM empresa.f_listar_transcripciones()')).length, 0);
    assert.equal((await q('SELECT * FROM empresa.f_listar_operadores()')).length, 0);
    await comoDueno();
    const [{ id_tarifa }] = await q('SELECT id_tarifa FROM empresa.tarifas_transcripcion ORDER BY desde LIMIT 1');
    await comoApp(parroco, a);
    assert.equal((await llamar('empresa.p_gestion_tarifa', { transaccion: 'EDITAR_TARIFA', id_tarifa, precio: '2' })).correcto, false);
    await comoApp(admin, null);
    assert.equal((await llamar('empresa.p_gestion_tarifa', { transaccion: 'EDITAR_TARIFA', id_tarifa, precio: '1.5' })).correcto, true);
    assert.equal(Number((await cotizar(100)).monto), 150);
  });

  it('el menú de catequesis no aparece en la administración del sistema', async () => {
    await comoApp(admin, null);
    assert.ok(!(await q('SELECT ruta FROM workflow.f_menu_usuario()')).some((m) => m.ruta === '/catequesis'));
    await comoApp(secretaria, a);
    assert.ok((await q('SELECT ruta FROM workflow.f_menu_usuario()')).some((m) => m.ruta === '/catequesis'));
  });
});

describe('misas e intenciones', () => {
  let admin, a, parroco, secretaria, sacristan, vicario, templo, capilla, padre1, padre2, comunitaria, particular, domingo, difunto, salud, fiesta;

  const id = async (g, x) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, x]))[0].id;
  const misa = (d) => llamar('misas.p_gestion_misa', d);
  const intencion = (d) => llamar('misas.p_gestion_intencion', d);
  const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
  const det = async (x) => (await q('SELECT misas.f_detalle($1) d', [x]))[0].d;
  const nueva = async (extra = {}) => {
    const r = await misa({ transaccion: 'PROGRAMAR_MISA', tipo_misa: comunitaria, fecha: dia(3), hora: '19:00', duracion_min: 60, id_templo: templo, id_clero: padre1, ...extra });
    assert.equal(r.correcto, true, r.notificacion);
    return r.datoadicional;
  };
  const clero = async (nombres, codigo = 'SACERDOTE') => (await llamar('parroquia.p_gestion_clero', { transaccion: 'CREAR_CLERO', tipo: await id('TIPO_CLERO', codigo), nombres, apellidos: 'Pérez' })).datoadicional;

  beforeEach(async () => {
    admin = await usuario('admin15@prueba.bo', 'SUPERADMIN');
    a = await crearParroquia(admin, 'Parroquia A', 'parroco.a@prueba.bo');
    parroco = await idPorCorreo('parroco.a@prueba.bo');
    secretaria = await usuario('sec10@prueba.bo');
    sacristan = await usuario('sac10@prueba.bo');
    vicario = await usuario('vic10@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', a);
    await asignar(sacristan, 'SACRISTAN', a);
    await asignar(vicario, 'VICARIO', a);
    await comoApp(parroco, a);
    await llamar('parroquia.p_gestion_arancel', { transaccion: 'ACEPTAR_ESCALA' });
    await comoApp(secretaria, a);
    const tt = await id('TIPO_TEMPLO', 'TEMPLO');
    templo = (await llamar('misas.p_gestion_templo', { transaccion: 'CREAR_TEMPLO', tipo: tt, nombre: 'Templo San Agustín' })).datoadicional;
    capilla = (await llamar('misas.p_gestion_templo', { transaccion: 'CREAR_TEMPLO', tipo: await id('TIPO_TEMPLO', 'CAPILLA'), nombre: 'Capilla Villa Fátima' })).datoadicional;
    padre1 = await clero('Juan');
    padre2 = await clero('Luis');
    comunitaria = await id('TIPO_MISA', 'COMUNITARIA');
    particular = await id('TIPO_MISA', 'PARTICULAR');
    domingo = await id('DIA_SEMANA', 'DOMINGO');
    difunto = await id('TIPO_INTENCION', 'DIFUNTO');
    salud = await id('TIPO_INTENCION', 'SALUD');
    fiesta = await id('TIPO_INTENCION', 'FIESTA');
  });

  it('el primer templo queda como principal', async () => {
    const t = await q('SELECT * FROM misas.f_listar_templos()');
    assert.deepEqual(t.map((x) => [x.nombre, x.principal]), [['Templo San Agustín', true], ['Capilla Villa Fátima', false]]);
  });

  it('un horario genera las misas de los próximos meses y no las duplica', async () => {
    const r = await llamar('misas.p_gestion_horario', { transaccion: 'CREAR_HORARIO', dia_semana: domingo, hora: '08:00', duracion_min: 60, id_templo: templo, tipo_misa: comunitaria, id_clero: padre1, vigente_desde: dia(0) });
    assert.equal(r.correcto, true, r.notificacion);
    const n = Number((await q('SELECT count(*) n FROM misas.f_listar_misas($1, $2)', [dia(0), dia(400)]))[0].n);
    assert.ok(n >= 51 && n <= 54, String(n));
    await comoDueno();
    assert.equal((await q('SELECT misas.f_extender_horarios() n'))[0].n, 0);
  });

  it('bloquea al celebrante y al templo con otra celebración superpuesta', async () => {
    await nueva();
    const choque = await misa({ transaccion: 'PROGRAMAR_MISA', tipo_misa: comunitaria, fecha: dia(3), hora: '19:30', duracion_min: 60, id_templo: capilla, id_clero: padre1 });
    assert.match(choque.notificacion, /celebrante ya tiene una misa a las 19:00/);
    assert.match((await misa({ transaccion: 'PROGRAMAR_MISA', tipo_misa: comunitaria, fecha: dia(3), hora: '19:45', duracion_min: 30, id_templo: templo, id_clero: padre2 })).notificacion, /templo ya tiene/);
    // Con otra duración ya no se superpone.
    assert.equal((await misa({ transaccion: 'PROGRAMAR_MISA', tipo_misa: comunitaria, fecha: dia(3), hora: '20:00', duracion_min: 45, id_templo: templo, id_clero: padre1 })).correcto, true);
    const propuestos = await q('SELECT * FROM misas.f_proponer_celebrante($1, $2, 60)', [dia(3), '19:15']);
    assert.deepEqual(propuestos.map((p) => p.nombre), ['Luis Pérez']);
  });

  it('también choca con un sacramento programado del mismo celebrante', async () => {
    const bautismo = await id('TIPO_SACRAMENTO', 'BAUTISMO');
    const persona = (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Ana', primer_apellido: 'Poma' })).datoadicional;
    const s = (await llamar('sacramentos.p_gestion_sacramento', { transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona })).datoadicional;
    await llamar('sacramentos.p_gestion_sacramento', { id_sacramento: s, transaccion: 'PROGRAMAR_SACRAMENTO', id_persona: persona, fecha_programada: dia(3), hora: '19:30', id_clero: padre1 });
    assert.match((await misa({ transaccion: 'PROGRAMAR_MISA', tipo_misa: comunitaria, fecha: dia(3), hora: '19:00', duracion_min: 60, id_templo: templo, id_clero: padre1 })).notificacion, /bautismo/);
  });

  it('la ofrenda comunitaria de difuntos se multiplica con tope en la misa individual', async () => {
    const m = await nueva();
    const r1 = await intencion({ transaccion: 'REGISTRAR_INTENCION', id_misa: m, tipo: difunto, nombres: 'Juan Quispe, Rosa Mamani', cantidad: 2, solicitante: 'Familia Quispe', celular: '71234567' });
    assert.equal(r1.correcto, true, r1.notificacion);
    await intencion({ transaccion: 'REGISTRAR_INTENCION', id_misa: m, tipo: difunto, nombres: 'Siete difuntos de la familia Apaza', cantidad: 7 });
    await intencion({ transaccion: 'REGISTRAR_INTENCION', id_misa: m, tipo: salud, nombres: 'Por la salud de Ana' });
    const d = await det(m);
    assert.deepEqual(d.intenciones.map((i) => Number(i.ofrenda)).sort((x, y) => x - y), [40, 100, 100]);
    assert.equal(d.intenciones.find((i) => i.cantidad === 2).solicitante, 'Familia Quispe');
    await comoDueno();
    const [f] = await q('SELECT nombres_cif FROM misas.intenciones WHERE id_intencion = $1', [r1.datoadicional]);
    assert.ok(!f.nombres_cif.toString('latin1').includes('Quispe'));
  });

  it('la misa particular admite una sola intención con su propio concepto', async () => {
    const m = await nueva({ tipo_misa: particular, descripcion: 'Fiesta del Señor del Gran Poder' });
    const r = await intencion({ transaccion: 'REGISTRAR_INTENCION', id_misa: m, tipo: fiesta, nombres: 'Fraternidad Morenada Central' });
    assert.equal(r.correcto, true, r.notificacion);
    assert.equal(Number((await det(m)).intenciones[0].ofrenda), 500);
    assert.match((await intencion({ transaccion: 'REGISTRAR_INTENCION', id_misa: m, tipo: salud, nombres: 'Otra persona' })).notificacion, /una sola intención/);
    const c = await nueva({ hora: '07:00' });
    assert.match((await intencion({ transaccion: 'REGISTRAR_INTENCION', id_misa: c, tipo: fiesta, nombres: 'Preste' })).notificacion, /misa particular/);
  });

  it('respeta las fechas y no cancela una misa con intenciones', async () => {
    assert.equal((await misa({ transaccion: 'PROGRAMAR_MISA', tipo_misa: comunitaria, fecha: dia(-1), hora: '19:00', duracion_min: 60, id_templo: templo })).correcto, false);
    assert.equal((await misa({ transaccion: 'PROGRAMAR_MISA', tipo_misa: comunitaria, fecha: dia(400), hora: '19:00', duracion_min: 60, id_templo: templo })).correcto, false);
    const m = await nueva();
    await intencion({ transaccion: 'REGISTRAR_INTENCION', id_misa: m, tipo: salud, nombres: 'Por la salud de Ana' });
    assert.match((await misa({ transaccion: 'CANCELAR_MISA', id_misa: m, motivo: 'Lluvia fuerte' })).notificacion, /tiene intenciones/);
    assert.match((await misa({ transaccion: 'MARCAR_CELEBRADA', id_misa: m })).notificacion, /aún no se celebró/);
  });

  it('la misa fuera del templo pide dirección y registra si recogen al celebrante', async () => {
    assert.equal((await misa({ transaccion: 'PROGRAMAR_MISA', tipo_misa: particular, fecha: dia(5), hora: '10:00', duracion_min: 90, fuera_templo: true })).correcto, false);
    const m = await nueva({ tipo_misa: particular, fecha: dia(5), hora: '10:00', duracion_min: 90, fuera_templo: true, direccion: 'Calle 21 de Calacoto', recogen_celebrante: true });
    const d = await det(m);
    assert.deepEqual([d.fuera_templo, d.templo, d.recogen_celebrante, d.duracion_min], [true, null, true, 90]);
  });

  it('sólo párroco y secretaría gestionan misas; el clero vinculado ve su agenda', async () => {
    const m = await nueva();
    await comoApp(sacristan, a);
    assert.equal((await misa({ transaccion: 'PROGRAMAR_MISA', tipo_misa: comunitaria, fecha: dia(4), hora: '19:00', duracion_min: 60, id_templo: templo })).correcto, false);
    assert.equal((await q('SELECT misas.f_detalle($1) d', [m]))[0].d, null);
    await comoApp(parroco, a);
    assert.equal((await llamar('misas.p_vincular_clero', { id_clero: padre1, id_usuario: vicario })).correcto, true);
    await comoApp(vicario, a);
    const agenda = await q('SELECT * FROM misas.f_mi_agenda($1, $2)', [dia(0), dia(30)]);
    assert.equal(agenda.length, 1);
    assert.equal(agenda[0].lugar, 'Templo San Agustín');
    assert.equal((await misa({ transaccion: 'EDITAR_MISA', id_misa: m, tipo_misa: comunitaria, fecha: dia(3), hora: '19:00', duracion_min: 60, id_templo: templo })).correcto, false);
  });
});

describe('colaboradores y estipendio del clero', () => {
  let admin, a, b, parroco, parrocoB, secretaria, padreB, templo, comunitaria, sacerdote, juan, misaId;

  const id = async (g, x) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, x]))[0].id;
  const sol = (d) => llamar('misas.p_gestion_solicitud', d);
  const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
  const mes = (n = 0) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + n); return d.toLocaleDateString('en-CA'); };

  beforeEach(async () => {
    admin = await usuario('admin16@prueba.bo', 'SUPERADMIN');
    a = await crearParroquia(admin, 'Parroquia A', 'parroco.a@prueba.bo');
    b = await crearParroquia(admin, 'Parroquia B', 'parroco.b@prueba.bo');
    parroco = await idPorCorreo('parroco.a@prueba.bo');
    parrocoB = await idPorCorreo('parroco.b@prueba.bo');
    secretaria = await usuario('sec11@prueba.bo');
    padreB = await usuario('padre.b@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', a);
    await asignar(padreB, 'VICARIO', b);
    sacerdote = await id('TIPO_CLERO', 'SACERDOTE');
    // El vicario de la parroquia B está registrado y vinculado allí.
    await comoApp(parrocoB, b);
    const cB = (await llamar('parroquia.p_gestion_clero', { transaccion: 'CREAR_CLERO', tipo: sacerdote, nombres: 'Mario', apellidos: 'Ríos' })).datoadicional;
    await llamar('misas.p_vincular_clero', { id_clero: cB, id_usuario: padreB });
    await comoApp(secretaria, a);
    templo = (await llamar('misas.p_gestion_templo', { transaccion: 'CREAR_TEMPLO', tipo: await id('TIPO_TEMPLO', 'TEMPLO'), nombre: 'Templo A' })).datoadicional;
    comunitaria = await id('TIPO_MISA', 'COMUNITARIA');
    juan = (await llamar('parroquia.p_gestion_clero', { transaccion: 'CREAR_CLERO', tipo: sacerdote, nombres: 'Juan', apellidos: 'Choque' })).datoadicional;
    misaId = (await llamar('misas.p_gestion_misa', { transaccion: 'PROGRAMAR_MISA', tipo_misa: comunitaria, fecha: dia(4), hora: '19:00', duracion_min: 60, id_templo: templo })).datoadicional;
  });

  it('pide por WhatsApp a un externo sin cuenta y al confirmar queda como celebrante', async () => {
    const msj = (await q('SELECT misas.f_mensaje_invitacion($1, $2) m', [misaId, 'José']))[0].m;
    assert.match(msj, /^Estimado P\. José, tenemos una misa en la Parroquia A/);
    assert.match(msj, /a las 19:00, en Templo A/);
    assert.equal((await sol({ transaccion: 'SOLICITAR_WHATSAPP', id_misa: misaId, nombres: 'José', apellidos: 'Mamani', celular: '0123', mensaje: msj })).correcto, false);
    const r = await sol({ transaccion: 'SOLICITAR_WHATSAPP', id_misa: misaId, nombres: 'José', apellidos: 'Mamani', celular: '71112222', parroquia_origen: 'San Pedro', mensaje: msj });
    assert.equal(r.correcto, true, r.notificacion);
    assert.ok(!(await q('SELECT misas.f_parametros() p'))[0].p.celebrantes.some((c) => c.nombre === 'José Mamani'));
    const c = await sol({ transaccion: 'MARCAR_CONFIRMADA', id_solicitud: r.datoadicional });
    assert.equal(c.correcto, true, c.notificacion);
    assert.equal((await q('SELECT misas.f_detalle($1) d', [misaId]))[0].d.celebrante, 'José Mamani');
    assert.ok((await q('SELECT misas.f_parametros() p'))[0].p.celebrantes.some((x) => x.nombre === 'José Mamani'));
  });

  it('el sacerdote decide aparecer en el directorio y acepta la invitación desde su cuenta', async () => {
    assert.equal((await q('SELECT * FROM parroquia.f_buscar_directorio($1)', ['']))[0], undefined);
    await comoApp(padreB, b);
    const ficha = (await q('SELECT parroquia.f_mi_ficha() f'))[0].f;
    assert.equal(ficha.nombres, 'Mario');
    assert.equal((await llamar('parroquia.p_mi_ficha', { ...ficha, visible: true })).correcto, false);
    assert.equal((await llamar('parroquia.p_mi_ficha', { ...ficha, celular: '72223333', visible: true })).correcto, true);
    await comoApp(secretaria, a);
    const [d] = await q('SELECT * FROM parroquia.f_buscar_directorio($1)', ['rios']);
    assert.equal(d.nombre, 'Mario Ríos');
    const inv = await sol({ transaccion: 'INVITAR_SISTEMA', id_usuario: d.id_usuario, id_misa: misaId, mensaje: 'Por favor' });
    assert.equal(inv.codigoresultado, 201, inv.notificacion);
    // Otro usuario no puede responder por él.
    assert.equal((await sol({ transaccion: 'ACEPTAR_INVITACION', id_solicitud: inv.datoadicional })).correcto, false);
    await comoApp(padreB, null);
    const [i] = await q('SELECT * FROM parroquia.f_mis_invitaciones()');
    assert.equal(i.parroquia, 'Parroquia A');
    const r = await sol({ transaccion: 'ACEPTAR_INVITACION', id_solicitud: inv.datoadicional });
    assert.equal(r.correcto, true, r.notificacion);
    assert.match(r.notificacion, /quedó como celebrante/);
    assert.deepEqual((await q('SELECT parroquia FROM parroquia.f_mis_colaboraciones()')).map((x) => x.parroquia).sort(), ['Parroquia A', 'Parroquia B']);
    assert.equal((await q('SELECT * FROM misas.f_agenda_global($1, $2)', [dia(0), dia(10)]))[0].parroquia, 'Parroquia A');
    // Colaborar no le da acceso a los datos de la parroquia.
    assert.equal(await comoApp(padreB, a), false);
  });

  it('sólo el párroco configura el estipendio, liquida el mes y registra pagos con adicionales', async () => {
    const cfg = { transaccion: 'EDITAR_ESTIPENDIO', id_clero: juan, modalidad: 'MIXTO', monto_mensual: '500', monto_misa: '50', monto_sacramento: '30' };
    assert.equal((await llamar('parroquia.p_gestion_estipendio', cfg)).correcto, false);
    assert.equal((await q('SELECT parroquia.f_liquidacion($1, $2) l', [juan, mes()]))[0].l, null);
    await comoApp(parroco, a);
    assert.equal((await llamar('parroquia.p_gestion_estipendio', cfg)).correcto, true);
    // Una misa celebrada hoy cuenta para la liquidación del mes.
    const hoy = (await llamar('misas.p_gestion_misa', { transaccion: 'PROGRAMAR_MISA', tipo_misa: comunitaria, fecha: dia(0), hora: '23:00', duracion_min: 30, id_templo: templo, id_clero: juan })).datoadicional;
    await llamar('misas.p_gestion_misa', { transaccion: 'MARCAR_CELEBRADA', id_misa: hoy });
    let l = (await q('SELECT parroquia.f_liquidacion($1, $2) l', [juan, mes()]))[0].l;
    assert.deepEqual([l.misas, Number(l.total), Number(l.saldo)], [1, 550, 550]);
    const [estip, transp] = [await id('CONCEPTO_PAGO_CLERO', 'ESTIPENDIO'), await id('CONCEPTO_PAGO_CLERO', 'TRANSPORTE')];
    const pago = { transaccion: 'REGISTRAR_PAGO', id_clero: juan, periodo: mes(), fecha_pago: dia(0), lineas: [{ concepto: estip, monto: '300' }, { concepto: transp, monto: '40', detalle: 'Taxi' }] };
    assert.equal((await llamar('parroquia.p_gestion_pago_clero', { ...pago, fecha_pago: dia(1) })).correcto, false);
    assert.equal((await llamar('parroquia.p_gestion_pago_clero', { ...pago, fecha_pago: dia(-61) })).correcto, false);
    assert.equal((await llamar('parroquia.p_gestion_pago_clero', { ...pago, periodo: mes(1) })).correcto, false);
    const r = await llamar('parroquia.p_gestion_pago_clero', pago);
    assert.equal(r.correcto, true, r.notificacion);
    l = (await q('SELECT parroquia.f_liquidacion($1, $2) l', [juan, mes()]))[0].l;
    assert.deepEqual([Number(l.pagado), Number(l.saldo)], [300, 250]);
    const det = (await q('SELECT parroquia.f_detalle_clero($1) d', [juan]))[0].d;
    assert.equal(Number(det.pagos[0].total), 340);
    await comoApp(secretaria, a);
    assert.equal((await q('SELECT parroquia.f_detalle_clero($1) d', [juan]))[0].d.pagos, null);
    assert.equal((await llamar('parroquia.p_gestion_pago_clero', { transaccion: 'ANULAR_PAGO', id_pago: r.datoadicional, motivo: 'Error de monto' })).correcto, false);
  });
});
