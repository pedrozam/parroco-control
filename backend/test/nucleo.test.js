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
