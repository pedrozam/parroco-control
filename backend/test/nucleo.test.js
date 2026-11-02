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
