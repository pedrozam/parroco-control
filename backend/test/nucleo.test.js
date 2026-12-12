// Pruebas del núcleo contra la base de desarrollo. Cada prueba corre como dueño en una transacción
// que se revierte y usa SET LOCAL ROLE pc_app para comportarse igual que la aplicación: RLS activo y
// sin privilegios de dueño. No dejan datos en la base.
import { after, before, beforeEach, afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { reporteExcel, reportePdf } from '../src/utils/reportesContabilidad.js';
import { duracionEnTexto, documentoPersonalPdf, enLetras, faltantesDocumento } from '../src/utils/documentoPersonalPdf.js';
import { armarReporteViaje, paraPdf, TIPOS_REPORTE_VIAJE } from '../src/utils/reportesViaje.js';
import { comunionPdf } from '../src/utils/comunionPdf.js';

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
  // Las pruebas de cada módulo no deben chocar con los límites del plan: se prueban aparte.
  await comoDueno();
  await q(`UPDATE empresa.suscripciones SET cantidad_templos = 50, cantidad_usuarios = 50, fecha_fin_gratis = current_date + 30,
             modulos = (SELECT array_agg(id_portal_modulo) FROM empresa.portal_modulos WHERE NOT incluido_base)
           WHERE id_suscripcion = (SELECT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = $1)`, [r.datoadicional]);
  return r.datoadicional;
};

// Cuenta de cobro de la empresa: primero la cuenta de banco en su contabilidad y, en el contexto que indica "volver",
// la cuenta de cobro que la elige.
const cuentaCobro = async (numero, volver, banco = 'Banco Unión') => {
  await comoDueno();
  const [{ id }] = await q(`INSERT INTO contabilidad.cuentas (id_parroquia, tipo, nombre, banco, numero, saldo_inicial, fecha_saldo, estado, transaccion)
    VALUES (parroquia.f_lugar_empresa(), parametricas.f_clasificador_id('TIPO_CUENTA', 'BANCO'), $1, $2, $3, 0, date_trunc('month', current_date), 'ACTIVA', 'CREAR_CUENTA')
    RETURNING id_cuenta AS id`, [`${banco} ${numero}`, banco, numero]);
  await volver();
  return llamar('empresa.p_gestion_cuenta_cobro', { transaccion: 'CREAR_CUENTA_COBRO', id_cuenta_contable: id, titular: 'Párroco Control' });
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

describe('suscripciones', () => {
  let admin;
  const sus = async (p) => (await q('SELECT s.* FROM empresa.suscripciones s JOIN parroquia.parroquias p ON p.id_suscripcion = s.id_suscripcion WHERE p.id_parroquia = $1', [p]))[0];
  const tipoTemplo = async () => (await q(`SELECT id FROM parametricas.f_clasificador('TIPO_TEMPLO') LIMIT 1`))[0].id;
  // Una parroquia con el plan base, sin las ampliaciones que el ayudante general da a las demás pruebas.
  const parroquiaBase = async (correo = 'titular@prueba.bo') => {
    await comoApp(admin, null);
    const r = await llamar('parroquia.p_gestion_parroquia', {
      transaccion: 'CREAR_PARROQUIA', nombre: 'Parroquia Base', correo, nombres: 'Juan', apellidos: 'Pérez', password_hash: 'x', id_circunscripcion: 1, id_territorio: 157,
    });
    assert.equal(r.correcto, true, r.notificacion);
    return { p: r.datoadicional, parroco: await idPorCorreo(correo) };
  };
  const plan = (datos) => llamar('empresa.p_gestion_suscripcion', { transaccion: 'CAMBIAR_PLAN', ...datos });
  const vencer = async (p, dias) => { await comoDueno(); await q('UPDATE empresa.suscripciones SET fecha_fin_gratis = current_date - $2::int, pagado_hasta = NULL WHERE id_suscripcion = (SELECT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = $1)', [p, dias]); };

  beforeEach(async () => { admin = await usuario('admin@prueba.bo', 'SUPERADMIN'); });

  it('el alta desde una solicitud usa lo pedido y la promoción que tenía', async () => {
    await comoDueno();
    const [cat] = await q(`SELECT id_portal_modulo id FROM empresa.portal_modulos WHERE codigo = 'CATEQUESIS'`);
    const [promo] = await q(`SELECT cantidad, unidad FROM empresa.promociones WHERE id_promocion = (empresa.f_promocion_vigente(1) ->> 'id')::int`);
    const s = await llamar('empresa.p_registrar_solicitud', {
      nombre: 'Juan Pérez', correo: 'nuevo@prueba.bo', id_circunscripcion: 1, parroquias: [{ nombre: 'San Uno' }, { nombre: 'San Dos' }], templos: 2, usuarios: 4, modulos: [cat.id],
    });
    assert.equal(s.correcto, true, s.notificacion);
    await comoApp(admin, null);
    const alta = (indice, nombre) => llamar('parroquia.p_gestion_parroquia', {
      transaccion: 'CREAR_PARROQUIA', nombre, correo: 'nuevo@prueba.bo', nombres: 'Juan', apellidos: 'Pérez', password_hash: 'x', id_circunscripcion: 1, id_territorio: 157,
      id_solicitud: s.datoadicional, solicitud_indice: indice,
    });
    const r = await alta(0, 'San Uno');
    assert.equal(r.correcto, true, r.notificacion);
    await comoDueno();
    const x = await sus(r.datoadicional);
    assert.deepEqual([x.cantidad_parroquias, x.cantidad_templos, x.cantidad_usuarios, x.modulos], [2, 2, 4, [cat.id]]);
    const [{ fin }] = await q(`SELECT (current_date + CASE $2 WHEN 'MESES' THEN make_interval(months => $1) ELSE make_interval(days => $1) END)::date::text fin`, [promo.cantidad, promo.unidad]);
    assert.equal(x.fecha_fin_gratis.toLocaleDateString('en-CA'), fin);
    const [{ precio }] = await q(`SELECT (empresa.f_cotizar_plan(2, 2, 4, ARRAY[$1::int]) ->> 'mensual')::numeric precio`, [cat.id]);
    assert.equal(Number(x.monto_mensual), Number(precio));
    assert.equal((await q('SELECT estado FROM empresa.solicitudes_contacto WHERE id_solicitud = $1', [s.datoadicional]))[0].estado, 'NUEVA', 'falta la segunda parroquia');
    await comoApp(admin, null);
    assert.match((await alta(0, 'San Uno otra vez')).notificacion, /ya fue dada de alta/);
    const r2 = await alta(1, 'San Dos');
    assert.equal(r2.correcto, true, r2.notificacion);
    await comoDueno();
    assert.equal((await sus(r2.datoadicional)).id_suscripcion, x.id_suscripcion, 'la segunda entra en la misma suscripción');
    assert.equal((await q('SELECT estado FROM empresa.solicitudes_contacto WHERE id_solicitud = $1', [s.datoadicional]))[0].estado, 'ATENDIDA');
  });

  it('una parroquia más del mismo párroco amplía el plan', async () => {
    const { p } = await parroquiaBase();
    const { p: p2 } = await parroquiaBase();
    await comoDueno();
    const x = await sus(p2);
    assert.equal((await sus(p)).id_suscripcion, x.id_suscripcion);
    assert.equal(x.cantidad_parroquias, 2);
    const [{ precio }] = await q(`SELECT (empresa.f_cotizar_plan(2, 1, 3, '{}') ->> 'mensual')::numeric precio`);
    assert.equal(Number(x.monto_mensual), Number(precio));
  });

  it('hace cumplir los templos y usuarios contratados, y el párroco amplía el plan', async () => {
    const { p, parroco } = await parroquiaBase();
    const tipo = await tipoTemplo();
    await comoApp(parroco, p);
    const templo = (nombre) => llamar('misas.p_gestion_templo', { transaccion: 'CREAR_TEMPLO', tipo, nombre });
    assert.equal((await templo('Templo uno')).correcto, true);
    assert.match((await templo('Templo dos')).notificacion, /Su plan permite 1 templo o capilla/);
    const sumar = (correo) => llamar('workflow.p_gestion_usuario_parroquia', { transaccion: 'ASIGNAR_USUARIO', correo, nombres: 'Ana', apellidos: 'Ríos', perfil: 'SECRETARIA', password_hash: 'x' });
    assert.equal((await sumar('u1@prueba.bo')).correcto, true);
    assert.equal((await sumar('u2@prueba.bo')).correcto, true);
    const tope = await sumar('u3@prueba.bo');
    assert.match(tope.notificacion, /Su plan permite 3 usuarios/);
    await comoDueno();
    assert.equal((await q(`SELECT count(*)::int n FROM workflow.wf_usuario WHERE correo = 'u3@prueba.bo'`))[0].n, 0, 'el rechazo no crea el usuario');

    await comoApp(parroco, p);
    const r = await plan({ templos: 2, usuarios: 3, modulos: [] });
    assert.equal(r.correcto, true, r.notificacion);
    assert.match(r.notificacion, /Desde el próximo período pagará Bs 130,00 al mes|Desde el próximo período pagará Bs/);
    assert.equal((await templo('Templo dos')).correcto, true);
    assert.match((await plan({ templos: 1, usuarios: 3, modulos: [] })).notificacion, /Tiene 2 templos o capillas habilitados/);
    assert.match((await plan({ templos: 2, usuarios: 2, modulos: [] })).notificacion, /Tiene 3 usuarios con acceso/);
    assert.equal((await plan({ templos: 2, usuarios: 3, modulos: [], parroquias: 9 })).correcto, true);
    await comoDueno();
    assert.equal((await sus(p)).cantidad_parroquias, 9, 'el párroco titular amplía sus parroquias');
  });

  it('un módulo no contratado no aparece en el menú ni permite sus acciones', async () => {
    const { p, parroco } = await parroquiaBase();
    await comoDueno();
    const [cat] = await q(`SELECT id_portal_modulo id FROM empresa.portal_modulos WHERE codigo = 'CATEQUESIS'`);
    await comoApp(parroco, p);
    const ver = async () => ({
      menu: (await q('SELECT ruta FROM workflow.f_menu_usuario()')).some((m) => m.ruta === '/catequesis'),
      accion: (await q(`SELECT workflow.f_obtener_siguiente_estado('INICIAL', 'CREAR_CURSO', 'CURSOS') e`))[0].e !== null,
    });
    assert.deepEqual(await ver(), { menu: false, accion: false });
    assert.ok((await q('SELECT ruta FROM workflow.f_menu_usuario()')).some((m) => m.ruta === '/parroquia/suscripcion'));
    assert.equal((await plan({ templos: 1, usuarios: 3, modulos: [cat.id] })).correcto, true);
    assert.deepEqual(await ver(), { menu: true, accion: true });
  });

  it('vencida pasa por los días de gracia y después a sólo consulta', async () => {
    const { p, parroco } = await parroquiaBase();
    const bloqueo = async (proc) => (await q('SELECT empresa.f_bloqueo_escritura($1) b', [proc]))[0].b;
    await vencer(p, 3);
    await comoApp(parroco, p);
    assert.equal((await q('SELECT empresa.f_aviso_suscripcion() a'))[0].a.estado, 'EN_GRACIA');
    assert.equal(await bloqueo('misas.p_gestion_templo'), null);
    await vencer(p, 6);
    await comoApp(parroco, p);
    const aviso = (await q('SELECT empresa.f_aviso_suscripcion() a'))[0].a;
    assert.deepEqual([aviso.estado, aviso.escribe, aviso.titular], ['SOLO_CONSULTA', false, true]);
    assert.match(await bloqueo('misas.p_gestion_templo'), /venció el .* puede consultar/);
    assert.equal(await bloqueo('empresa.p_gestion_suscripcion'), null, 'puede cambiar el plan para renovar');
    await comoApp(admin, null);
    assert.equal(await bloqueo('misas.p_gestion_templo'), null, 'la empresa no queda bloqueada');
  });

  it('la empresa suspende, reactiva y extiende el uso gratis', async () => {
    const { p, parroco } = await parroquiaBase();
    await comoDueno();
    const id = (await sus(p)).id_suscripcion;
    await comoApp(admin, null);
    const accion = (datos) => llamar('empresa.p_gestion_suscripcion', { id, ...datos });
    assert.match((await accion({ transaccion: 'SUSPENDER_SUSCRIPCION', motivo: 'no' })).notificacion, /motivo/);
    assert.equal((await accion({ transaccion: 'SUSPENDER_SUSCRIPCION', motivo: 'Falta de pago' })).correcto, true);
    await comoApp(parroco, p);
    assert.match((await q(`SELECT empresa.f_bloqueo_escritura('misas.p_gestion_templo') b`))[0].b, /suspendida/);
    assert.equal((await q('SELECT empresa.f_suscripcion() s'))[0].s.situacion.estado, 'SUSPENDIDA');
    await comoApp(admin, null);
    assert.equal((await accion({ transaccion: 'REACTIVAR_SUSCRIPCION' })).correcto, true);
    await vencer(p, 30);
    await comoApp(admin, null);
    assert.match((await accion({ transaccion: 'EXTENDER_PRUEBA', dias: 400 })).notificacion, /entre 1 y 365/);
    assert.equal((await accion({ transaccion: 'EXTENDER_PRUEBA', dias: 10 })).correcto, true);
    await comoDueno();
    const [{ ok }] = await q('SELECT fecha_fin_gratis = current_date + 10 ok FROM empresa.suscripciones WHERE id_suscripcion = $1', [id]);
    assert.ok(ok, 'extiende desde hoy si ya estaba vencida');
    await comoApp(parroco, p);
    assert.equal((await llamar('empresa.p_gestion_suscripcion', { transaccion: 'SUSPENDER_SUSCRIPCION', motivo: 'Por mi cuenta' })).correcto, false, 'el párroco no suspende');
  });
});

describe('cobro de la suscripción', () => {
  let admin, p, parroco, susc, cuenta;
  const enEmpresa = () => comoApp(admin, null);
  const enParroquia = () => comoApp(parroco, p);
  const pago = (datos) => llamar('empresa.p_gestion_pago', datos);
  const enviar = (modalidad, meses) => pago({ transaccion: 'ENVIAR_PAGO', modalidad, meses, id_cuenta_cobro: cuenta, comprobante_archivo: 'x.pdf', comprobante_tipo: 'application/pdf' });
  const fila = async () => { await comoDueno(); return (await q('SELECT * FROM empresa.suscripciones WHERE id_suscripcion = $1', [susc]))[0]; };
  const iso = (d) => d.toLocaleDateString('en-CA');
  const fecha = async (sql, v = []) => { await comoDueno(); return (await q(`SELECT (${sql})::date::text f`, v))[0].f; };
  const firmar = async () => {
    await comoDueno();
    const [{ id }] = await q(`SELECT id_version id FROM empresa.contrato_versiones WHERE version = 1`);
    await q(`UPDATE empresa.contrato_versiones SET estado = 'RETIRADA' WHERE estado = 'PUBLICADA'`);
    await enEmpresa();
    assert.equal((await llamar('empresa.p_gestion_contrato_version', { transaccion: 'PUBLICAR_VERSION', id })).correcto, true);
    await enParroquia();
    const g = await llamar('empresa.p_gestion_contrato', { transaccion: 'GENERAR_CONTRATO' });
    assert.equal(g.correcto, true, g.notificacion);
    const s = await llamar('empresa.p_gestion_contrato', { transaccion: 'SUBIR_FIRMADO', id_contrato: g.datoadicional, firmado_archivo: 'f.pdf', firmado_tipo: 'application/pdf' });
    assert.equal(s.correcto, true, s.notificacion);
    return g.datoadicional;
  };

  beforeEach(async () => {
    admin = await usuario('admin@prueba.bo', 'SUPERADMIN');
    await enEmpresa();
    const r = await llamar('parroquia.p_gestion_parroquia', {
      transaccion: 'CREAR_PARROQUIA', nombre: 'Parroquia Cobro', correo: 'cobro@prueba.bo', nombres: 'Juan', apellidos: 'Pérez', password_hash: 'x', id_circunscripcion: 1, id_territorio: 157,
    });
    p = r.datoadicional;
    parroco = await idPorCorreo('cobro@prueba.bo');
    susc = (await q('SELECT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = $1', [p]))[0].id_suscripcion;
    await enEmpresa();
    cuenta = (await cuentaCobro('1-234567', () => enEmpresa())).datoadicional;
  });

  it('sin contrato firmado no se paga; el contrato lleva los datos de la suscripción', async () => {
    await enParroquia();
    assert.match((await enviar('MESES', 1)).notificacion, /Antes de pagar, suba el contrato firmado/);
    assert.match((await llamar('empresa.p_gestion_contrato', { transaccion: 'GENERAR_CONTRATO' })).notificacion, /Todavía no hay un contrato publicado/);
    const id = await firmar();
    await enParroquia();
    const [{ c }] = await q('SELECT empresa.f_contrato($1) c', [id]);
    assert.match(c.texto, /Juan Pérez/);
    assert.match(c.texto, /Parroquia Cobro/);
    assert.doesNotMatch(c.texto, /\{\{/);
    assert.equal((await llamar('empresa.p_gestion_contrato', { transaccion: 'GENERAR_CONTRATO' })).datoadicional, id, 'no duplica el contrato de la misma versión');
    assert.equal((await enviar('MESES', 1)).correcto, true);
  });

  it('el pago sigue sin cortes desde el vencimiento; en sólo consulta corre desde que se confirma', async () => {
    await firmar();
    const antes = await fila();
    await enParroquia();
    const e = await enviar('MESES', 3);
    assert.equal(e.correcto, true, e.notificacion);
    assert.match((await enviar('MESES', 1)).notificacion, /Ya hay un comprobante por confirmar/);
    await comoDueno();
    assert.equal(Number((await q('SELECT monto FROM empresa.pagos WHERE id_pago = $1', [e.datoadicional]))[0].monto), Number(antes.monto_mensual) * 3);
    await enEmpresa();
    assert.equal((await pago({ transaccion: 'CONFIRMAR_PAGO', id_pago: e.datoadicional })).correcto, true);
    assert.equal(iso((await fila()).pagado_hasta), await fecha(`$1::date + 1 + interval '3 months' - interval '1 day'`, [antes.fecha_fin_gratis]));

    await comoDueno();
    await q('UPDATE empresa.suscripciones SET fecha_fin_gratis = current_date - 20, pagado_hasta = current_date - 10 WHERE id_suscripcion = $1', [susc]);
    await enParroquia();
    assert.equal((await q(`SELECT empresa.f_bloqueo_escritura('empresa.p_gestion_pago') b`))[0].b, null, 'en sólo consulta se puede pagar');
    const anual = await enviar('ANUAL');
    assert.equal(anual.correcto, true, anual.notificacion);
    await enEmpresa();
    await pago({ transaccion: 'CONFIRMAR_PAGO', id_pago: anual.datoadicional });
    assert.equal(iso((await fila()).pagado_hasta), await fecha(`current_date + interval '12 months' - interval '1 day'`));
  });

  it('el año en 3 cuotas redondeadas que suman el total, cada una de 4 meses', async () => {
    await comoDueno();
    assert.deepEqual((await q('SELECT empresa.f_cuotas_montos(1000) m'))[0].m.map(Number), [333, 333, 334]);
    assert.deepEqual((await q('SELECT empresa.f_cuotas_montos(1300.50) m'))[0].m.map(Number), [433, 433, 434.5]);
    await firmar();
    const s = await fila();
    const [{ anual }] = await q('SELECT $1::numeric * meses_pagados_anual anual FROM empresa.plan_base', [s.monto_mensual]);
    await enParroquia();
    const c1 = await enviar('CUOTA');
    assert.equal(c1.correcto, true, c1.notificacion);
    await enEmpresa();
    await pago({ transaccion: 'CONFIRMAR_PAGO', id_pago: c1.datoadicional });
    assert.equal(iso((await fila()).pagado_hasta), await fecha(`$1::date + 1 + interval '4 months' - interval '1 day'`, [s.fecha_fin_gratis]));
    // Deshabilitar las cuotas no corta un plan ya empezado.
    await comoDueno();
    await q(`UPDATE parametricas.par_configuracion SET valor = 'false' WHERE clave = 'SUSCRIPCION_CUOTAS'`);
    await enParroquia();
    const [{ cot }] = await q(`SELECT empresa.f_cotizar_pago($1, 'CUOTA', NULL) cot`, [susc]);
    assert.equal(cot.cuota_nro, 2);
    assert.equal(cot.montos.reduce((t, m) => t + Number(m), 0), Number(anual));
    const c2 = await enviar('CUOTA');
    await enEmpresa();
    await pago({ transaccion: 'CONFIRMAR_PAGO', id_pago: c2.datoadicional });
    await enParroquia();
    const c3 = await enviar('CUOTA');
    await enEmpresa();
    await pago({ transaccion: 'CONFIRMAR_PAGO', id_pago: c3.datoadicional });
    await comoDueno();
    assert.equal((await q('SELECT estado FROM empresa.planes_cuotas WHERE id_suscripcion = $1', [susc]))[0].estado, 'COMPLETO');
    assert.equal(iso((await fila()).pagado_hasta), await fecha(`$1::date + 1 + interval '12 months' - interval '1 day'`, [s.fecha_fin_gratis]));
    await enParroquia();
    assert.match((await enviar('CUOTA')).notificacion, /no está habilitado/, 'sin plan empezado y deshabilitado, no se ofrece');
  });

  it('rechazo con motivo y factura sólo de un pago confirmado', async () => {
    await firmar();
    await enParroquia();
    const e = await enviar('MESES', 1);
    await enEmpresa();
    assert.match((await pago({ transaccion: 'RECHAZAR_PAGO', id_pago: e.datoadicional, motivo: 'no' })).notificacion, /motivo/);
    assert.equal((await pago({ transaccion: 'RECHAZAR_PAGO', id_pago: e.datoadicional, motivo: 'El monto no coincide' })).correcto, true);
    const factura = (id_pago) => llamar('empresa.p_gestion_factura', { transaccion: 'SUBIR_FACTURA', id_pago, numero: '123', pdf_archivo: 'f.pdf' });
    assert.match((await factura(e.datoadicional)).notificacion, /Sólo se factura un pago confirmado/);
    const r = await pago({ transaccion: 'REGISTRAR_PAGO', id_suscripcion: susc, modalidad: 'MESES', meses: 2 });
    assert.equal(r.correcto, true, r.notificacion);
    const f = await factura(r.datoadicional);
    assert.equal(f.correcto, true, f.notificacion);
    assert.match((await factura(r.datoadicional)).notificacion, /ya tiene factura/);
    assert.equal((await llamar('empresa.p_gestion_factura', { transaccion: 'ANULAR_FACTURA', id_factura: f.datoadicional, motivo: 'Número equivocado' })).correcto, true);
    assert.equal((await factura(r.datoadicional)).correcto, true, 'anulada, se sube la correcta');
    await enParroquia();
    assert.equal((await q('SELECT * FROM empresa.f_archivo_factura($1, false)', [f.datoadicional])).length, 1, 'el párroco descarga su factura');
    const otro = await usuario('otro@prueba.bo');
    await asignar(otro, 'SECRETARIA', p);
    await comoApp(otro, p);
    assert.equal((await q('SELECT * FROM empresa.f_archivo_pago($1)', [e.datoadicional])).length, 0, 'la secretaría no ve los comprobantes');
  });

  it('las versiones del contrato sólo usan variables conocidas y publicar retira la anterior', async () => {
    await enEmpresa();
    const texto = 'Contrato entre {{empresa}} y {{parroco}}. '.repeat(3);
    assert.match((await llamar('empresa.p_gestion_contrato_version', { transaccion: 'CREAR_VERSION', titulo: 'Contrato nuevo', texto: `${texto} {{inventada}}` })).notificacion, /variable que no existe/);
    const v = await llamar('empresa.p_gestion_contrato_version', { transaccion: 'CREAR_VERSION', titulo: 'Contrato nuevo', texto });
    assert.equal(v.correcto, true, v.notificacion);
    await firmar();
    await enEmpresa();
    assert.equal((await llamar('empresa.p_gestion_contrato_version', { transaccion: 'PUBLICAR_VERSION', id: v.datoadicional })).correcto, true);
    await comoDueno();
    assert.deepEqual((await q(`SELECT version FROM empresa.contrato_versiones WHERE estado = 'PUBLICADA'`)).length, 1);
    await enParroquia();
    assert.equal((await enviar('MESES', 1)).correcto, true, 'el contrato firmado de la versión anterior sigue valiendo');
  });
});

describe('política de privacidad', () => {
  it('la página pública muestra la versión publicada con los datos de la empresa', async () => {
    const admin = await usuario('admin@prueba.bo', 'SUPERADMIN');
    await q(`UPDATE parametricas.par_configuracion SET valor = 'privacidad@empresa.bo' WHERE clave = 'EMPRESA_CORREO'`);
    await c.query('SET LOCAL ROLE pc_app');
    const publica = async () => (await q('SELECT empresa.f_privacidad_publica() d'))[0].d;
    const antes = await publica();
    assert.ok(antes.texto.includes('privacidad@empresa.bo') && !antes.texto.includes('{{'), 'reemplaza las variables');
    assert.equal(await (async () => (await q('SELECT empresa.f_privacidad_admin() d'))[0].d)(), null, 'sin sesión no ve la administración');

    await comoApp(admin, null);
    const texto = 'Cuidamos los datos. Escriba a {{empresa_correo}} para cualquier consulta sobre privacidad.';
    assert.match((await llamar('empresa.p_gestion_privacidad_version', { transaccion: 'CREAR_VERSION', titulo: 'Privacidad', texto: `${texto} {{parroco}}` })).notificacion, /variable que no existe/);
    const v = await llamar('empresa.p_gestion_privacidad_version', { transaccion: 'CREAR_VERSION', titulo: 'Política nueva', texto });
    assert.equal(v.correcto, true, v.notificacion);
    assert.equal((await publica()).version, antes.version, 'el borrador no se publica solo');
    assert.equal((await llamar('empresa.p_gestion_privacidad_version', { transaccion: 'PUBLICAR_VERSION', id: v.datoadicional })).correcto, true);
    const nueva = await publica();
    assert.ok(nueva.version > antes.version, 'puede haber otro borrador en medio');
    assert.equal(nueva.texto, 'Cuidamos los datos. Escriba a privacidad@empresa.bo para cualquier consulta sobre privacidad.');
    assert.equal((await llamar('empresa.p_gestion_privacidad_version', { transaccion: 'EDITAR_VERSION', id: v.datoadicional, titulo: 'Otra', texto })).correcto, false, 'lo publicado no se edita');

    const config = (valor) => llamar('parametricas.p_gestion_configuracion', { transaccion: 'EDITAR_CONFIGURACION', clave: 'EMPRESA_CORREO', valor });
    assert.match((await config('no-es-correo')).notificacion, /correo válido/);
    assert.equal((await config('contacto@empresa.bo')).correcto, true);
  });
});

describe('entrega de parroquia', () => {
  let admin, p1, p2, saliente, bautismo;
  const id = async (g, x) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, x]))[0].id;
  const entrega = (d) => llamar('empresa.p_gestion_entrega', d);
  const iniciar = (extra = {}) => entrega({ transaccion: 'INICIAR_ENTREGA', correo: 'nuevo.parroco@prueba.bo', nombres: 'Pedro', apellidos: 'Nuevo', password_hash: 'x', ...extra });
  const susDe = async (p) => { await comoDueno(); return (await q('SELECT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = $1', [p]))[0].id_suscripcion; };
  const persona = async (nombre) => (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: nombre, primer_apellido: 'Quispe' })).datoadicional;
  const bautizar = async (idPersona) => (await llamar('sacramentos.p_gestion_sacramento', { transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: idPersona })).datoadicional;
  const duenaDe = async (tabla, col, idFila, colId) => { await comoDueno(); return (await q(`SELECT p.id_parroquia, p.id_persona FROM ${tabla} t JOIN comun.personas p ON p.id_persona = t.${col} WHERE t.${colId} = $1`, [idFila]))[0]; };

  beforeEach(async () => {
    admin = await usuario('admin@prueba.bo', 'SUPERADMIN');
    p1 = await crearParroquia(admin, 'Parroquia Uno', 'saliente@prueba.bo');
    p2 = await crearParroquia(admin, 'Parroquia Dos', 'saliente@prueba.bo');
    saliente = await idPorCorreo('saliente@prueba.bo');
    bautismo = await id('TIPO_SACRAMENTO', 'BAUTISMO');
  });

  it('el sucesor acepta: la parroquia pasa a su suscripción y cada lado conserva sus personas', async () => {
    await comoApp(saliente, p2);
    const deDos = await persona('Rosa');
    await comoApp(saliente, p1);
    const deUno = await persona('Juana');
    const sacUno = await bautizar(deDos);
    await comoApp(saliente, p2);
    const sacDos = await bautizar(deUno);
    const origen = await susDe(p1);

    await comoApp(saliente, p1);
    const r = await iniciar({ observaciones: 'Traslado a otra parroquia' });
    assert.equal(r.correcto, true, r.notificacion);
    assert.match((await iniciar()).notificacion, /Ya hay una entrega/);
    const entrante = await idPorCorreo('nuevo.parroco@prueba.bo');

    await comoApp(saliente, null);
    assert.equal((await entrega({ transaccion: 'ACEPTAR_ENTREGA', id_entrega: r.datoadicional })).correcto, false, 'el saliente no puede aceptar');
    await comoApp(entrante, null);
    const [{ n }] = await q('SELECT empresa.f_contar_entregas_recibidas() n');
    assert.equal(n, 1);
    const a = await entrega({ transaccion: 'ACEPTAR_ENTREGA', id_entrega: r.datoadicional });
    assert.equal(a.correcto, true, a.notificacion);

    const destino = await susDe(p1);
    assert.notEqual(destino, origen);
    assert.equal(await susDe(p2), origen);
    await comoDueno();
    const [x] = await q('SELECT id_titular, fecha_fin_gratis IS NOT NULL gratis FROM empresa.suscripciones WHERE id_suscripcion = $1', [destino]);
    assert.equal(x.id_titular, entrante);
    const [e] = await q('SELECT acta, personas_copiadas FROM empresa.entregas_parroquia WHERE id_entrega = $1', [r.datoadicional]);
    assert.equal(e.personas_copiadas, 2);
    assert.equal(e.acta.parroquia, 'Parroquia Uno');
    // Cada sacramento apunta ahora a una persona de su propia parroquia.
    assert.equal((await duenaDe('sacramentos.sacramentos', 'id_persona', sacUno, 'id_sacramento')).id_parroquia, p1);
    assert.equal((await duenaDe('sacramentos.sacramentos', 'id_persona', sacDos, 'id_sacramento')).id_parroquia, p2);
    // Accesos: el saliente sale de la parroquia entregada y conserva la otra; el sucesor es párroco.
    assert.equal(await comoApp(saliente, p1), false);
    assert.equal(await comoApp(saliente, p2), true);
    assert.equal(await comoApp(entrante, p1), true);
    assert.ok(await q(`SELECT 1 FROM workflow.f_menu_usuario() WHERE ruta = '/parroquia/suscripcion'`).then((f) => f.length === 1));
    // El sucesor ve el nombre de la persona copiada, descifrado con la clave de su parroquia.
    const [{ d }] = await q('SELECT sacramentos.f_detalle($1) d', [sacUno]);
    assert.match(JSON.stringify(d), /Rosa/);
  });

  it('el sucesor rechaza con motivo y el párroco puede cancelar', async () => {
    await comoApp(saliente, p1);
    const r = await iniciar();
    const entrante = await idPorCorreo('nuevo.parroco@prueba.bo');
    await comoApp(entrante, null);
    assert.match((await entrega({ transaccion: 'RECHAZAR_ENTREGA', id_entrega: r.datoadicional, motivo: 'no' })).notificacion, /motivo/);
    assert.equal((await entrega({ transaccion: 'RECHAZAR_ENTREGA', id_entrega: r.datoadicional, motivo: 'Todavía no fui nombrado' })).correcto, true);
    assert.match((await entrega({ transaccion: 'ACEPTAR_ENTREGA', id_entrega: r.datoadicional })).notificacion, /ya fue respondida/);
    await comoApp(saliente, p1);
    const r2 = await iniciar();
    assert.equal(r2.correcto, true, 'rechazada, se puede iniciar otra');
    assert.equal((await entrega({ transaccion: 'CANCELAR_ENTREGA', id_entrega: r2.datoadicional, motivo: 'Se suspendió el traslado' })).correcto, true);
    assert.match((await iniciar({ correo: 'saliente@prueba.bo' })).notificacion, /otra persona/);
  });

  it('la empresa la inicia sólo con respaldo; la secretaría no puede entregar', async () => {
    const sec = await usuario('sec@prueba.bo');
    await asignar(sec, 'SECRETARIA', p1);
    await comoApp(sec, p1);
    assert.equal((await iniciar()).correcto, false);
    await comoApp(admin, null);
    assert.match((await iniciar({ id_parroquia: p1 })).notificacion, /documento del arzobispado/);
    const r = await iniciar({ id_parroquia: p1, respaldo_archivo: 'r.pdf' });
    assert.equal(r.correcto, true, r.notificacion);
  });

  it('el saliente conserva lo pagado y, sin parroquias, se le devuelve por los días que faltan', async () => {
    const origen = await susDe(p1);
    await comoDueno();
    await q(`INSERT INTO empresa.pagos (id_suscripcion, modalidad, meses, monto, desde, hasta, estado) VALUES ($1, 'MESES', 1, 300, current_date - 10, current_date + 19, 'CONFIRMADO')`, [origen]);
    for (const p of [p1, p2]) {
      await comoApp(saliente, p);
      const r = await iniciar({ correo: `sucesor${p}@prueba.bo` });
      await comoApp(await idPorCorreo(`sucesor${p}@prueba.bo`), null);
      assert.equal((await entrega({ transaccion: 'ACEPTAR_ENTREGA', id_entrega: r.datoadicional })).correcto, true);
    }
    await comoApp(admin, null);
    const [{ s }] = await q('SELECT empresa.f_suscripcion($1) s', [origen]);
    assert.equal(s.parroquias.length, 0);
    assert.equal(Number(s.saldo_a_favor), 200, '20 de 30 días de Bs 300');
    const dev = (d) => llamar('empresa.p_gestion_suscripcion', { id: origen, transaccion: 'DEVOLVER_SALDO', ...d });
    assert.match((await dev({ monto: 150 })).notificacion, /indique el motivo/);
    const r = await dev({ monto: 200, referencia: 'TRF-1' });
    assert.equal(r.correcto, true, r.notificacion);
    await comoDueno();
    assert.equal((await q('SELECT estado FROM empresa.suscripciones WHERE id_suscripcion = $1', [origen]))[0].estado, 'CANCELADA');
  });
});

describe('inmuebles y activos', () => {
  let admin, p, parroco, secretaria;
  const id = async (g, x) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, x]))[0].id;
  const inmueble = (d) => llamar('bienes.p_gestion_inmueble', d);
  const ambiente = (d) => llamar('bienes.p_gestion_ambiente', d);
  const activo = (d) => llamar('bienes.p_gestion_activo', d);
  const mejora = (d) => llamar('bienes.p_gestion_mejora', d);
  const cotizacion = (d) => llamar('bienes.p_gestion_cotizacion', d);
  const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/La_Paz' });
  const fila = async (sql, v) => { await comoDueno(); const [x] = await q(sql, v); await comoApp(parroco, p); return x; };
  const conCotizacion = async (valor) => {
    await comoDueno();
    await q(`INSERT INTO parroquia.parroquia_parametros (id_parroquia, clave, valor) VALUES ($1, 'BIENES_MEJORAS_CON_COTIZACION', $2)
             ON CONFLICT (id_parroquia, clave) DO UPDATE SET valor = EXCLUDED.valor`, [p, String(valor)]);
    await comoApp(parroco, p);
  };

  beforeEach(async () => {
    admin = await usuario('admin.bienes@prueba.bo', 'SUPERADMIN');
    p = await crearParroquia(admin, 'Parroquia Bienes', 'parroco.bienes@prueba.bo');
    parroco = await idPorCorreo('parroco.bienes@prueba.bo');
    secretaria = await usuario('sec.bienes@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', p);
    await comoApp(parroco, p);
  });

  it('un templo es un inmueble: se crea y se edita desde cualquiera de los dos lados', async () => {
    const t = await llamar('misas.p_gestion_templo', { transaccion: 'CREAR_TEMPLO', tipo: await id('TIPO_TEMPLO', 'TEMPLO'), nombre: 'Templo San Pedro' });
    assert.equal(t.correcto, true, t.notificacion);
    const desdeTemplo = await fila('SELECT * FROM bienes.inmuebles WHERE id_templo = $1', [t.datoadicional]);
    assert.equal(desdeTemplo.nombre, 'Templo San Pedro');

    const c = await inmueble({ transaccion: 'CREAR_INMUEBLE', tipo: await id('TIPO_INMUEBLE', 'CAPILLA'), nombre: 'Capilla del Carmen', folio_real: '2.01.1.01.0001234',
      titular: await id('TITULAR_INMUEBLE', 'ARQUIDIOCESIS'), situacion_legal: await id('SITUACION_LEGAL', 'SANEADO'), superficie_terreno: '350.5' });
    assert.equal(c.correcto, true, c.notificacion);
    const capilla = await fila('SELECT i.*, t.nombre templo, t.tipo tipo_templo FROM bienes.inmuebles i JOIN parroquia.templos t ON t.id_templo = i.id_templo WHERE i.id_inmueble = $1', [c.datoadicional]);
    assert.deepEqual([capilla.templo, capilla.folio_real, Number(capilla.superficie_terreno)], ['Capilla del Carmen', '2.01.1.01.0001234', 350.5]);
    assert.equal(capilla.tipo_templo, await id('TIPO_TEMPLO', 'CAPILLA'));

    const e = await inmueble({ id: c.datoadicional, transaccion: 'EDITAR_INMUEBLE', tipo: await id('TIPO_INMUEBLE', 'CAPILLA'), nombre: 'Capilla Virgen del Carmen' });
    assert.equal(e.correcto, true, e.notificacion);
    assert.equal((await fila('SELECT nombre FROM parroquia.templos WHERE id_templo = $1', [capilla.id_templo])).nombre, 'Capilla Virgen del Carmen');
    assert.match((await inmueble({ id: c.datoadicional, transaccion: 'EDITAR_INMUEBLE', tipo: await id('TIPO_INMUEBLE', 'SALON'), nombre: 'Salón' })).notificacion, /no puede cambiar/);
    assert.equal((await inmueble({ id: c.datoadicional, transaccion: 'INHABILITAR_INMUEBLE' })).correcto, true);
    assert.equal((await fila('SELECT estado FROM parroquia.templos WHERE id_templo = $1', [capilla.id_templo])).estado, 'INACTIVO');
    assert.equal((await fila('SELECT estado FROM bienes.inmuebles WHERE id_inmueble = $1', [c.datoadicional])).estado, 'INACTIVO');
  });

  it('ambientes y activos con su ubicación, código y baja', async () => {
    const casa = (await inmueble({ transaccion: 'CREAR_INMUEBLE', tipo: await id('TIPO_INMUEBLE', 'OFICINAS'), nombre: 'Oficinas parroquiales' })).datoadicional;
    const otra = (await inmueble({ transaccion: 'CREAR_INMUEBLE', tipo: await id('TIPO_INMUEBLE', 'SALON'), nombre: 'Salón Juan Méndez' })).datoadicional;
    const oficina = await ambiente({ transaccion: 'CREAR_AMBIENTE', id_inmueble: casa, nombre: 'Oficina del párroco', tipo: await id('TIPO_AMBIENTE', 'OFICINA') });
    assert.equal(oficina.correcto, true, oficina.notificacion);
    assert.match((await ambiente({ transaccion: 'CREAR_AMBIENTE', id_inmueble: casa, nombre: 'oficina del PÁRROCO', tipo: await id('TIPO_AMBIENTE', 'OFICINA') })).notificacion, /Ya hay un ambiente/);

    const mueble = { transaccion: 'CREAR_ACTIVO', tipo: await id('TIPO_ACTIVO', 'MOBILIARIO'), nombre: 'Escritorio' };
    assert.match((await activo({ ...mueble, id_inmueble: otra, id_ambiente: oficina.datoadicional })).notificacion, /ambiente debe ser del inmueble/);
    assert.match((await activo({ ...mueble, fecha_adquisicion: '2999-01-01' })).notificacion, /no puede ser futura/);
    const a1 = await activo({ ...mueble, id_inmueble: casa, id_ambiente: oficina.datoadicional, fecha_adquisicion: '1950-05-01', valor_estimado: '800' });
    assert.match(a1.notificacion, /ACT-00001/);
    const a2 = await activo({ ...mueble, tipo: await id('TIPO_ACTIVO', 'SIGNO'), nombre: 'Cáliz' });
    assert.match(a2.notificacion, /ACT-00002/);
    assert.match((await activo({ id: a2.datoadicional, transaccion: 'DAR_BAJA_ACTIVO' })).notificacion, /motivo/);
    assert.equal((await activo({ id: a2.datoadicional, transaccion: 'DAR_BAJA_ACTIVO', motivo: 'Se donó a otra parroquia' })).correcto, true);
    const lista = await q('SELECT * FROM bienes.f_listar_activos()');
    assert.equal(lista.find((x) => x.id === a1.datoadicional).ubicacion, 'Oficinas parroquiales · Oficina del párroco');
    const [{ d }] = await q('SELECT bienes.f_inmueble($1) d', [casa]);
    assert.equal(d.ambientes[0].activos, 1);
    await comoApp(secretaria, p);
    assert.equal((await q('SELECT * FROM bienes.f_listar_inmuebles()')).length, 2, 'la secretaría consulta');
    assert.equal((await activo(mueble)).correcto, false, 'pero no registra');
  });

  it('mejora como lista simple: sin cotizaciones, se empieza y se concluye', async () => {
    const casa = (await inmueble({ transaccion: 'CREAR_INMUEBLE', tipo: await id('TIPO_INMUEBLE', 'CASA_PARROQUIAL'), nombre: 'Casa parroquial' })).datoadicional;
    const base = { tipo: await id('TIPO_MEJORA', 'REPARACION'), titulo: 'Arreglar el techo', prioridad: 'ALTA', id_inmueble: casa };
    assert.match((await mejora({ ...base, transaccion: 'CREAR_MEJORA', fecha_limite: '2000-01-01' })).notificacion, /entre hoy y 3 años/);
    const m = await mejora({ ...base, transaccion: 'CREAR_MEJORA', costo_estimado: '1500', fecha_limite: hoy() });
    assert.equal(m.correcto, true, m.notificacion);
    assert.match((await cotizacion({ transaccion: 'REGISTRAR_COTIZACION', id_mejora: m.datoadicional, proveedor: 'Constructora', monto: '1400' })).notificacion, /lista simple/);
    assert.equal((await mejora({ id: m.datoadicional, transaccion: 'INICIAR_MEJORA' })).correcto, true);
    assert.equal((await mejora({ id: m.datoadicional, transaccion: 'CONCLUIR_MEJORA' })).correcto, true);
  });

  it('mejora con cotizaciones: el párroco aprueba una y el pago sale como gasto', async () => {
    await conCotizacion(true);
    const activo1 = (await activo({ transaccion: 'CREAR_ACTIVO', tipo: await id('TIPO_ACTIVO', 'IMAGEN'), nombre: 'Imagen de San Agustín' })).datoadicional;
    const m = (await mejora({ transaccion: 'CREAR_MEJORA', tipo: await id('TIPO_MEJORA', 'RESTAURACION'), titulo: 'Restaurar la imagen', prioridad: 'MEDIA', id_activo: activo1 })).datoadicional;
    assert.match((await mejora({ id: m, transaccion: 'INICIAR_MEJORA' })).notificacion, /Apruebe una cotización/);
    const c1 = (await cotizacion({ transaccion: 'REGISTRAR_COTIZACION', id_mejora: m, proveedor: 'Taller Uno', monto: '3000' })).datoadicional;
    const c2 = (await cotizacion({ transaccion: 'REGISTRAR_COTIZACION', id_mejora: m, proveedor: 'Taller Dos', monto: '2500' })).datoadicional;
    await comoApp(secretaria, p);
    assert.equal((await cotizacion({ id: c2, transaccion: 'APROBAR_COTIZACION' })).correcto, false, 'la secretaría no aprueba');
    await comoApp(parroco, p);
    assert.equal((await cotizacion({ id: c2, transaccion: 'APROBAR_COTIZACION' })).correcto, true);
    const x = await fila('SELECT m.estado, m.costo_estimado, (SELECT estado FROM bienes.cotizaciones WHERE id_cotizacion = $2) otra FROM bienes.mejoras m WHERE m.id_mejora = $1', [m, c1]);
    assert.deepEqual([x.estado, Number(x.costo_estimado), x.otra], ['APROBADA', 2500, 'DESCARTADA']);

    const banco = await id('TIPO_CUENTA', 'BANCO');
    const cuenta = (await llamar('contabilidad.p_gestion_cuenta', { transaccion: 'CREAR_CUENTA', tipo: banco, nombre: 'Cuenta', banco: 'BNB', numero: '1', fecha_saldo: `${hoy().slice(0, 7)}-01`, saldo_inicial: 5000 })).datoadicional;
    const pago = await llamar('bienes.p_gestion_pago_mejora', { transaccion: 'REGISTRAR_PAGO_MEJORA', id_mejora: m, id_cuenta: cuenta, id_medio: await id('MEDIO_PAGO', 'EFECTIVO'), fecha: hoy(), monto: '1000' });
    assert.equal(pago.correcto, true, pago.notificacion);
    assert.match(pago.notificacion, /Pagado: Bs 1\.000,00 de Bs 2\.500,00/);
    const mov = await fila(`SELECT m.tipo, m.monto, c.codigo FROM contabilidad.movimientos m JOIN contabilidad.categorias c ON c.id_categoria = m.id_categoria WHERE m.origen = 'MEJORA' AND m.id_origen = $1`, [pago.datoadicional]);
    assert.deepEqual([mov.tipo, Number(mov.monto), mov.codigo], ['GASTO', 1000, 'MEJORAS_BIENES']);
    assert.equal((await llamar('bienes.p_gestion_pago_mejora', { transaccion: 'ANULAR_PAGO_MEJORA', id: pago.datoadicional, motivo: 'Fue en otra cuenta' })).correcto, true);
    assert.equal((await fila(`SELECT estado FROM contabilidad.movimientos WHERE origen = 'MEJORA' AND id_origen = $1`, [pago.datoadicional])).estado, 'ANULADO');
  });

  it('sin el módulo contratado no se ve ni se registra', async () => {
    await comoDueno();
    await q(`UPDATE empresa.suscripciones SET modulos = '{}' WHERE id_suscripcion = (SELECT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = $1)`, [p]);
    await comoApp(parroco, p);
    assert.equal((await q('SELECT bienes.f_parametros() d'))[0].d, null);
    assert.equal((await inmueble({ transaccion: 'CREAR_INMUEBLE', tipo: await id('TIPO_INMUEBLE', 'SALON'), nombre: 'Salón' })).correcto, false);
    assert.equal((await q(`SELECT 1 FROM workflow.f_menu_usuario() WHERE ruta = '/bienes/inmuebles'`)).length, 0);
    const t = await llamar('misas.p_gestion_templo', { transaccion: 'CREAR_TEMPLO', tipo: await id('TIPO_TEMPLO', 'TEMPLO'), nombre: 'Templo' });
    assert.equal(t.correcto, true, 'los templos siguen en el plan base');
  });
});

describe('personal', () => {
  let admin, p, parroco, secretaria, cuenta, efectivo;
  const id = async (g, x) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, x]))[0].id;
  const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/La_Paz' });
  const fecha = (dias = 0, meses = 0, anios = 0) => { const d = new Date(`${hoy()}T12:00:00`); d.setFullYear(d.getFullYear() + anios, d.getMonth() + meses, d.getDate() + dias); return d.toLocaleDateString('en-CA'); };
  const mes = (n = 0) => `${fecha(0, n).slice(0, 7)}-01`;
  const gestionPersonal = (d) => llamar('personal.p_gestion_personal', d);
  const persona = async (nombre) => (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: nombre, primer_apellido: 'Mamani' })).datoadicional;
  const contratar = async (nombre, extra = {}) => {
    const r = await gestionPersonal({ transaccion: 'CREAR_PERSONAL', id_persona: await persona(nombre), tipo_vinculo: await id('TIPO_VINCULO', 'CONTRATO'),
      area: await id('AREA_PERSONAL', 'LIMPIEZA'), fecha_ingreso: fecha(0, 0, -1), sueldo_mensual: '3000', ...extra });
    assert.equal(r.correcto, true, r.notificacion);
    return r.datoadicional;
  };
  const pagoBase = async () => ({ id_cuenta: cuenta, id_medio: efectivo, fecha: hoy() });

  beforeEach(async () => {
    admin = await usuario('admin.personal@prueba.bo', 'SUPERADMIN');
    p = await crearParroquia(admin, 'Parroquia Personal', 'parroco.personal@prueba.bo');
    parroco = await idPorCorreo('parroco.personal@prueba.bo');
    secretaria = await usuario('sec.personal@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', p);
    await comoApp(parroco, p);
    efectivo = await id('MEDIO_PAGO', 'EFECTIVO');
    cuenta = (await llamar('contabilidad.p_gestion_cuenta', { transaccion: 'CREAR_CUENTA', tipo: await id('TIPO_CUENTA', 'BANCO'), nombre: 'Cuenta', banco: 'BNB', numero: '1',
      fecha_saldo: mes(-13), saldo_inicial: 90000 })).datoadicional;
  });

  it('registra al personal desde los feligreses, con sueldo sólo si es a contrato', async () => {
    const voluntario = await gestionPersonal({ transaccion: 'CREAR_PERSONAL', id_persona: await persona('Rosa'), tipo_vinculo: await id('TIPO_VINCULO', 'VOLUNTARIO'),
      area: await id('AREA_PERSONAL', 'PASTORAL'), fecha_ingreso: hoy(), sueldo_mensual: '500', id_usuario: secretaria });
    assert.equal(voluntario.correcto, true, voluntario.notificacion);
    assert.equal((await q('SELECT personal.f_personal($1) d', [voluntario.datoadicional]))[0].d.sueldo_mensual, null, 'el voluntario no tiene sueldo');
    const base = { transaccion: 'CREAR_PERSONAL', id_persona: await persona('Juan'), tipo_vinculo: await id('TIPO_VINCULO', 'CONTRATO'), area: await id('AREA_PERSONAL', 'SACRISTIA') };
    assert.match((await gestionPersonal({ ...base, fecha_ingreso: hoy() })).notificacion, /sueldo mensual/);
    assert.match((await gestionPersonal({ ...base, fecha_ingreso: fecha(1), sueldo_mensual: '2500' })).notificacion, /hace 50 años y hoy/);
    assert.equal((await gestionPersonal({ ...base, fecha_ingreso: hoy(), sueldo_mensual: '2500' })).correcto, true);
    assert.match((await gestionPersonal({ ...base, fecha_ingreso: hoy(), sueldo_mensual: '2500' })).notificacion, /ya es parte del personal/);
    assert.equal((await gestionPersonal({ ...base, id_persona: 999999999, fecha_ingreso: hoy(), sueldo_mensual: '2500' })).correcto, false);
    await comoApp(secretaria, p);
    assert.equal((await q('SELECT * FROM personal.f_listar_personal()')).length, 0, 'la secretaría no ve sueldos');
  });

  it('eventual o voluntario con pago mensual o por día y su horario entran en la planilla', async () => {
    const eventual = await id('TIPO_VINCULO', 'EVENTUAL');
    const area = await id('AREA_PERSONAL', 'LIMPIEZA');
    const lmv = [1, 3, 5].map((dia) => ({ dia, turnos: [{ desde: '08:00', hasta: '12:00' }, { desde: '15:00', hasta: '18:00' }] }));
    const base = { transaccion: 'CREAR_PERSONAL', tipo_vinculo: eventual, area, fecha_ingreso: fecha(0, 0, -1) };
    assert.match((await gestionPersonal({ ...base, id_persona: await persona('Teo'), modalidad_pago: 'DIARIO', pago_diario: '80' })).notificacion, /Marque los días/);
    assert.match((await gestionPersonal({ ...base, id_persona: await persona('Teo'), modalidad_pago: 'DIARIO' })).notificacion, /pago por día/);
    assert.match((await gestionPersonal({ ...base, id_persona: await persona('Teo'), horario: [{ dia: 2, turnos: [{ desde: '12:00', hasta: '08:00' }] }] })).notificacion, /después de la entrada para el martes/);
    assert.match((await gestionPersonal({ ...base, id_persona: await persona('Teo'), horario: [{ dia: 2, turnos: [{ desde: '15:00', hasta: '18:00' }, { desde: '08:00', hasta: '12:00' }] }] })).notificacion, /segundo turno/);
    const diario = await gestionPersonal({ ...base, id_persona: await persona('Teo'), modalidad_pago: 'DIARIO', pago_diario: '80', horario: [...lmv].reverse() });
    assert.equal(diario.correcto, true, diario.notificacion);
    const ficha = (await q('SELECT personal.f_personal($1) d', [diario.datoadicional]))[0].d;
    assert.deepEqual([ficha.modalidad_pago, Number(ficha.pago_diario), ficha.sueldo_mensual, ficha.horario.map((h) => h.dia)], ['DIARIO', 80, null, [1, 3, 5]]);
    const mensual = await gestionPersonal({ ...base, tipo_vinculo: await id('TIPO_VINCULO', 'VOLUNTARIO'), id_persona: await persona('Eva'), modalidad_pago: 'MENSUAL', sueldo_mensual: '500' });
    assert.equal(mensual.correcto, true, mensual.notificacion);
    const sinPago = await gestionPersonal({ ...base, id_persona: await persona('Leo'), horario: lmv });
    assert.equal(sinPago.correcto, true, sinPago.notificacion);

    const g = await llamar('personal.p_gestion_planilla', { transaccion: 'GENERAR_PLANILLA', periodo: mes(-1) });
    assert.equal(g.correcto, true, g.notificacion);
    const { d } = (await q('SELECT personal.f_planilla($1) d', [g.datoadicional]))[0];
    const linea = (x) => d.lineas.find((l) => l.id_personal === x);
    const inicio = new Date(`${mes(-1)}T12:00:00`);
    let dias = 0;
    for (const x = new Date(inicio); x.getMonth() === inicio.getMonth(); x.setDate(x.getDate() + 1)) if ([1, 3, 5].includes(x.getDay())) dias += 1;
    assert.deepEqual([linea(diario.datoadicional).dias, Number(linea(diario.datoadicional).sueldo)], [dias, 80 * dias]);
    assert.deepEqual([linea(mensual.datoadicional).dias, Number(linea(mensual.datoadicional).sueldo)], [30, 500]);
    assert.equal(linea(sinPago.datoadicional), undefined, 'sin pago no entra en la planilla');
    assert.equal((await q('SELECT personal.f_personal($1) d', [mensual.datoadicional]))[0].d.beneficios, null, 'sin beneficios sociales');
  });

  it('cada vínculo tiene su documento de respaldo, y lo firmado se sube y se retira sin borrarse', async () => {
    assert.equal(enLetras(3520.5), 'tres mil quinientos veinte 50/100');
    assert.equal(enLetras(1000000), 'un millón 00/100');
    assert.deepEqual([duracionEnTexto('2023-03-01', '2026-12-03'), duracionEnTexto('2026-11-20', '2026-12-03'), duracionEnTexto('2025-12-03', '2026-12-03')], ['3 años y 9 meses', '14 días', '1 año']);
    const contrato = await contratar('Ana', { cargo: 'Secretaria', id_usuario: secretaria, horario: [{ dia: 1, turnos: [{ desde: '08:00', hasta: '12:00' }] }] });
    let datos = (await q('SELECT personal.f_datos_documento($1) d', [contrato]))[0].d;
    assert.deepEqual([datos.tipo, datos.nombre, Number(datos.sueldo_mensual)], ['CONTRATO_TRABAJO', 'Ana Mamani', 3000]);
    // Sin los datos de la persona el contrato no se arma: el formulario los pide y se guardan en su registro.
    const o = { plazo: 'INDEFINIDO', firmante: 'P. Juan Pérez', ci_firmante: '1234567', lugar: 'Av. Busch 1', ciudad_firma: 'La Paz' };
    assert.deepEqual(faltantesDocumento(datos, o), ['el documento de identidad de la persona', 'la fecha de nacimiento de la persona', 'el estado civil de la persona',
      'la nacionalidad de la persona', 'el domicilio de la persona']);
    const completar = (x) => llamar('personal.p_completar_datos_documento', { id: contrato, ...x });
    assert.match((await completar({ fecha_nacimiento: hoy() })).notificacion, /entre 14 y 110 años/);
    assert.match((await completar({ celular: '0123' })).notificacion, /8 dígitos/);
    const c = await completar({ documento: { tipo: await id('TIPO_DOCUMENTO', 'CI_NACIONAL'), numero: '7654321' }, fecha_nacimiento: '1990-05-04',
      id_estado_civil: (await q(`SELECT id FROM parametricas.f_clasificador('ESTADO_CIVIL') LIMIT 1`))[0].id, nacionalidad: 'Boliviana',
      direccion: 'Calle 1 N° 2', celular: '71234567', funciones: 'atención de la secretaría y archivo' });
    assert.equal(c.correcto, true, c.notificacion);
    datos = (await q('SELECT personal.f_datos_documento($1) d', [contrato]))[0].d;
    assert.deepEqual([datos.documento.endsWith('7654321'), datos.nacionalidad, datos.direccion, datos.celular, datos.funciones],
      [true, 'Boliviana', 'Calle 1 N° 2', '71234567', 'atención de la secretaría y archivo']);
    assert.deepEqual(faltantesDocumento(datos, o), []);
    assert.equal((await q('SELECT telefono FROM workflow.wf_usuario WHERE id_usuario = $1', [secretaria]))[0].telefono, '71234567', 'el celular pasa al usuario');
    if (datos.id_clero_firmante) {
      assert.equal((await completar({ ci_firmante: '1234567 lp' })).correcto, true);
      assert.equal((await q('SELECT parroquia.f_ci_clero($1) ci', [datos.id_clero_firmante]))[0].ci, '1234567 LP', 'la cédula de quien firma queda en el clero');
    }
    // Un campo vacío no borra lo guardado.
    assert.equal((await completar({ direccion: '', nacionalidad: '' })).correcto, true);
    assert.equal((await q('SELECT personal.f_datos_documento($1) d', [contrato]))[0].d.direccion, 'Calle 1 N° 2');
    const pdf = Buffer.from(await documentoPersonalPdf(datos, o));
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    const cert = Buffer.from(await documentoPersonalPdf(datos, { firmante: 'P. Juan Pérez', texto: 'Buen desempeño.' }, { certificado: true }));
    assert.equal(cert.subarray(0, 5).toString(), '%PDF-');
    const vol = await gestionPersonal({ transaccion: 'CREAR_PERSONAL', id_persona: await persona('Lía'), tipo_vinculo: await id('TIPO_VINCULO', 'VOLUNTARIO'),
      area: await id('AREA_PERSONAL', 'PASTORAL'), fecha_ingreso: hoy() });
    const dv = (await q('SELECT personal.f_datos_documento($1) d', [vol.datoadicional]))[0].d;
    assert.equal(dv.tipo, 'VOLUNTARIADO');
    assert.deepEqual(faltantesDocumento(dv, { firmante: 'P. Juan Pérez', ciudad_firma: 'La Paz' }, { certificado: true }), ['el documento de identidad de la persona']);

    const doc = (await q('SELECT personal.f_agregar_documento($1, $2, $3, $4, $5) id', [contrato, 'CONTRATO_TRABAJO', 'Firmado', 'x.pdf', 'application/pdf']))[0].id;
    assert.ok(doc);
    assert.equal((await q('SELECT personal.f_agregar_documento($1, $2, $3, $4, $5) id', [contrato, 'NO_EXISTE', '', 'x.pdf', 'application/pdf']))[0].id, null);
    assert.match((await llamar('personal.p_retirar_documento', { id: doc, motivo: 'no' })).notificacion, /motivo/);
    assert.equal((await llamar('personal.p_retirar_documento', { id: doc, motivo: 'Se firmó uno nuevo' })).correcto, true);
    const ficha = (await q('SELECT personal.f_personal($1) d', [contrato]))[0].d;
    assert.deepEqual([ficha.tipo_documento, ficha.documentos.length, ficha.documentos[0].estado], ['CONTRATO_TRABAJO', 1, 'RETIRADO']);
    await comoApp(secretaria, p);
    assert.equal((await q('SELECT personal.f_datos_documento($1) d', [contrato]))[0].d, null, 'sin permiso de gestión no arma documentos');
  });

  it('planilla mensual proporcional a los días, y su pago sale como gasto', async () => {
    const completo = await contratar('Ana');
    const fin = new Date(`${mes(-1)}T12:00:00`); fin.setMonth(fin.getMonth() + 1); fin.setDate(0);
    const medio = await contratar('Luis', { fecha_ingreso: `${mes(-1).slice(0, 8)}16` });
    const planilla = (d) => llamar('personal.p_gestion_planilla', d);
    assert.match((await planilla({ transaccion: 'GENERAR_PLANILLA', periodo: mes(1) })).notificacion, /hace 12 meses y el actual/);
    const g = await planilla({ transaccion: 'GENERAR_PLANILLA', periodo: mes(-1) });
    assert.equal(g.correcto, true, g.notificacion);
    assert.match((await planilla({ transaccion: 'GENERAR_PLANILLA', periodo: mes(-1) })).notificacion, /Ya hay una planilla/);
    let [{ d }] = await q('SELECT personal.f_planilla($1) d', [g.datoadicional]);
    const linea = (x) => d.lineas.find((l) => l.id_personal === x);
    assert.deepEqual([linea(completo).dias, Number(linea(completo).sueldo)], [30, 3000]);
    const diasMedio = Math.min(30, fin.getDate() - 15);
    assert.deepEqual([linea(medio).dias, Number(linea(medio).sueldo)], [diasMedio, Math.round(3000 * diasMedio / 30 * 100) / 100]);
    assert.match((await planilla({ id: g.datoadicional, transaccion: 'EDITAR_PLANILLA', lineas: [{ id: linea(completo).id, bonos: '0', descuentos: '9999' }] })).notificacion, /no pueden pasar/);
    assert.equal((await planilla({ id: g.datoadicional, transaccion: 'EDITAR_PLANILLA', lineas: [{ id: linea(completo).id, bonos: '200', descuentos: '100', detalle: 'Bono y anticipo' }] })).correcto, true);
    [{ d }] = await q('SELECT personal.f_planilla($1) d', [g.datoadicional]);
    const pago = await planilla({ id: g.datoadicional, transaccion: 'PAGAR_PLANILLA', ...(await pagoBase()) });
    assert.equal(pago.correcto, true, pago.notificacion);
    await comoDueno();
    const [m] = await q(`SELECT m.monto, c.codigo FROM contabilidad.movimientos m JOIN contabilidad.categorias c ON c.id_categoria = m.id_categoria WHERE m.origen = 'PLANILLA' AND m.id_origen = $1`, [g.datoadicional]);
    assert.deepEqual([Number(m.monto), m.codigo], [Number(d.total), 'SUELDOS_PERSONAL']);
    assert.equal(Number((await q('SELECT personal.f_promedio($1) p', [completo]))[0].p), 3200, 'el promedio sale de la planilla pagada, con bonos');
  });

  it('vacaciones según la antigüedad y beneficios al retiro por despido sin preaviso', async () => {
    const x = await contratar('Pedro', { fecha_ingreso: fecha(-10, 0, -6) });
    let [{ d }] = await q('SELECT personal.f_personal($1) d', [x]);
    assert.deepEqual([d.vacaciones.anios, d.vacaciones.ganados], [6, 15 * 4 + 20 * 2]);
    const lunes = new Date(`${fecha(0, 1)}T12:00:00`); while (lunes.getDay() !== 1) lunes.setDate(lunes.getDate() + 1);
    const viernes = new Date(lunes); viernes.setDate(lunes.getDate() + 4);
    const vac = (desde, hasta) => llamar('personal.p_gestion_vacacion', { transaccion: 'REGISTRAR_VACACION', id_personal: x, desde, hasta });
    const r = await vac(lunes.toLocaleDateString('en-CA'), viernes.toLocaleDateString('en-CA'));
    assert.match(r.notificacion, /5 días hábiles. Le quedan 95/);
    assert.match((await vac(lunes.toLocaleDateString('en-CA'), lunes.toLocaleDateString('en-CA'))).notificacion, /Se cruza/);
    assert.match((await vac(fecha(0, 7), fecha(1, 7))).notificacion, /6 meses adelante/);

    assert.equal((await gestionPersonal({ id: x, transaccion: 'RETIRAR_PERSONAL', fecha_retiro: hoy(), motivo_retiro: await id('MOTIVO_RETIRO', 'DESPIDO'), con_preaviso: false })).correcto, true);
    [{ d }] = await q('SELECT personal.f_personal($1) d', [x]);
    const item = (c) => d.beneficios.items.find((i) => i.codigo === c);
    assert.equal(Number(item('DESAHUCIO').calculado), 9000);
    assert.equal(Number(item('INDEMNIZACION').calculado), Math.round(3000 * d.beneficios.dias_trabajados / 360 * 100) / 100);
    assert.equal(Number(item('VACACIONES').calculado), 95 * 100);
    const pagar = await llamar('personal.p_gestion_pago_personal', { transaccion: 'REGISTRAR_PAGO_PERSONAL', id_personal: x, concepto: await id('CONCEPTO_PAGO_PERSONAL', 'DESAHUCIO'), monto: '9000', ...(await pagoBase()) });
    assert.equal(pagar.correcto, true, pagar.notificacion);
    [{ d }] = await q('SELECT personal.f_personal($1) d', [x]);
    assert.equal(Number(d.beneficios.items.find((i) => i.codigo === 'DESAHUCIO').pendiente), 0);
  });

  it('pagos sueltos: el eventual cobra jornales y el voluntario no recibe beneficios', async () => {
    const eventual = (await gestionPersonal({ transaccion: 'CREAR_PERSONAL', id_persona: await persona('Mario'), tipo_vinculo: await id('TIPO_VINCULO', 'EVENTUAL'),
      area: await id('AREA_PERSONAL', 'MANTENIMIENTO'), fecha_ingreso: hoy() })).datoadicional;
    const r = await llamar('personal.p_gestion_pago_personal', { transaccion: 'REGISTRAR_PAGO_PERSONAL', id_personal: eventual, concepto: await id('CONCEPTO_PAGO_PERSONAL', 'JORNAL'), monto: '150', detalle: 'Arreglo de puertas', ...(await pagoBase()) });
    assert.equal(r.correcto, true, r.notificacion);
    assert.match((await llamar('personal.p_gestion_pago_personal', { transaccion: 'REGISTRAR_PAGO_PERSONAL', id_personal: eventual, concepto: await id('CONCEPTO_PAGO_PERSONAL', 'AGUINALDO'), monto: '150', ...(await pagoBase()) })).notificacion, /personal a contrato/);
    await comoApp(secretaria, p);
    assert.equal((await llamar('personal.p_gestion_pago_personal', { transaccion: 'REGISTRAR_PAGO_PERSONAL', id_personal: eventual, concepto: await id('CONCEPTO_PAGO_PERSONAL', 'JORNAL'), monto: '1', ...(await pagoBase()) })).correcto, false);
  });

  it('turnos por ambiente: quien tiene usuario marca su tarea de hoy', async () => {
    const casa = (await llamar('bienes.p_gestion_inmueble', { transaccion: 'CREAR_INMUEBLE', tipo: await id('TIPO_INMUEBLE', 'OFICINAS'), nombre: 'Oficinas' })).datoadicional;
    const salon = (await llamar('bienes.p_gestion_ambiente', { transaccion: 'CREAR_AMBIENTE', id_inmueble: casa, nombre: 'Salón principal', tipo: await id('TIPO_AMBIENTE', 'SALON') })).datoadicional;
    const x = await contratar('Lidia', { id_usuario: secretaria });
    const turno = (d) => llamar('personal.p_gestion_turno', d);
    assert.match((await turno({ transaccion: 'CREAR_TURNO', id_personal: x, id_ambiente: salon, dias: [], tarea: 'Barrer' })).notificacion, /al menos un día/);
    const t = await turno({ transaccion: 'CREAR_TURNO', id_personal: x, id_ambiente: salon, dias: [1, 2, 3, 4, 5, 6, 7], tarea: 'Barrer y trapear' });
    assert.equal(t.correcto, true, t.notificacion);
    assert.equal((await q('SELECT personal.f_mis_tareas() t'))[0].t.length, 0, 'al párroco no le toca');
    await comoApp(secretaria, p);
    const [{ t: tareas }] = await q('SELECT personal.f_mis_tareas() t');
    assert.deepEqual([tareas.length, tareas[0].cumplido], [1, false]);
    assert.equal((await llamar('personal.p_marcar_tarea', { id_turno: t.datoadicional })).correcto, true);
    assert.equal((await q('SELECT personal.f_mis_tareas() t'))[0].t[0].cumplido, true);
    await comoApp(parroco, p);
    assert.match((await llamar('personal.p_marcar_tarea', { id_turno: t.datoadicional })).notificacion, /no le toca/);
    assert.equal((await gestionPersonal({ id: x, transaccion: 'RETIRAR_PERSONAL', fecha_retiro: hoy(), motivo_retiro: await id('MOTIVO_RETIRO', 'RENUNCIA') })).correcto, true);
    await comoDueno();
    assert.equal((await q('SELECT estado FROM personal.turnos WHERE id_turno = $1', [t.datoadicional]))[0].estado, 'INACTIVO', 'al retirarse se inhabilitan sus turnos');
  });
});

describe('grupos parroquiales', () => {
  let admin, p, parroco, secretaria, coordinador, miembroU;
  const id = async (g, x) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, x]))[0].id;
  const grupo = (d) => llamar('grupos.p_gestion_grupo', d);
  const miembro = (d) => llamar('grupos.p_gestion_miembro', d);
  const servicio = (d) => llamar('grupos.p_gestion_servicio', d);
  const persona = async (nombre) => (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: nombre, primer_apellido: 'Quispe' })).datoadicional;
  const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
  const crearGrupo = async (nombre, tipo, servicios) => {
    const r = await grupo({ transaccion: 'CREAR_GRUPO', nombre, tipo: await id('TIPO_GRUPO', tipo), horario: 'Sábados 16:00', servicios: await Promise.all(servicios.map((s) => id('SERVICIO_LITURGICO', s))) });
    assert.equal(r.correcto, true, r.notificacion);
    return r.datoadicional;
  };
  const misa = async () => {
    const t = (await llamar('misas.p_gestion_templo', { transaccion: 'CREAR_TEMPLO', tipo: await id('TIPO_TEMPLO', 'TEMPLO'), nombre: `Templo ${Math.random()}` })).datoadicional;
    const r = await llamar('misas.p_gestion_misa', { transaccion: 'PROGRAMAR_MISA', tipo_misa: await id('TIPO_MISA', 'COMUNITARIA'), fecha: dia(3), hora: '19:00', duracion_min: 60, id_templo: t });
    assert.equal(r.correcto, true, r.notificacion);
    return r.datoadicional;
  };

  beforeEach(async () => {
    admin = await usuario('admin.grupos@prueba.bo', 'SUPERADMIN');
    p = await crearParroquia(admin, 'Parroquia Grupos', 'parroco.grupos@prueba.bo');
    parroco = await idPorCorreo('parroco.grupos@prueba.bo');
    secretaria = await usuario('sec.grupos@prueba.bo');
    coordinador = await usuario('coord.grupos@prueba.bo');
    miembroU = await usuario('miembro.grupos@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', p);
    await asignar(coordinador, 'RESPONSABLE_GRUPO', p);
    await asignar(miembroU, 'COLABORADOR', p);
    await comoApp(parroco, p);
  });

  it('el responsable maneja sólo su grupo; la secretaría maneja todos', async () => {
    const coro = await crearGrupo('Coro parroquial', 'CORO', ['CANTOS']);
    const lectores = await crearGrupo('Lectores', 'LECTORES', ['LECTURAS', 'MONITOREO']);
    assert.match((await grupo({ transaccion: 'CREAR_GRUPO', nombre: 'coro PARROQUIAL', tipo: await id('TIPO_GRUPO', 'CORO') })).notificacion, /Ya hay un grupo/);
    const coordinadora = await persona('Marta');
    const r = await miembro({ transaccion: 'AGREGAR_MIEMBRO', id_grupo: coro, id_persona: coordinadora, rol: await id('ROL_GRUPO', 'COORDINADOR'),
      aptitudes: [await id('APTITUD_MIEMBRO', 'CANTO')], id_usuario: coordinador });
    assert.equal(r.correcto, true, r.notificacion);
    assert.match((await miembro({ transaccion: 'AGREGAR_MIEMBRO', id_grupo: coro, id_persona: coordinadora, rol: await id('ROL_GRUPO', 'MIEMBRO') })).notificacion, /ya es del grupo/);

    await comoApp(coordinador, p);
    const lista = await q('SELECT * FROM grupos.f_listar_grupos()');
    assert.deepEqual(lista.map((g) => [g.nombre, g.gestiona]).sort(), [['Coro parroquial', true], ['Lectores', false]]);
    const luis = await persona('Luis'); // el responsable registra feligreses nuevos
    assert.ok(luis);
    assert.equal((await miembro({ transaccion: 'AGREGAR_MIEMBRO', id_grupo: coro, id_persona: luis, rol: await id('ROL_GRUPO', 'MIEMBRO'), id_usuario: miembroU })).correcto, true);
    assert.equal((await miembro({ transaccion: 'AGREGAR_MIEMBRO', id_grupo: lectores, id_persona: luis, rol: await id('ROL_GRUPO', 'MIEMBRO') })).correcto, false, 'no maneja otro grupo');
    assert.equal((await grupo({ transaccion: 'CREAR_GRUPO', nombre: 'Otro', tipo: await id('TIPO_GRUPO', 'OTRO') })).correcto, false, 'no crea grupos');

    await comoApp(secretaria, p);
    assert.equal((await miembro({ transaccion: 'AGREGAR_MIEMBRO', id_grupo: lectores, id_persona: await persona('Ana'), rol: await id('ROL_GRUPO', 'COORDINADOR') })).correcto, true);
  });

  it('servicios de una misa: el grupo sólo hace los suyos y un responsable no reemplaza a otro', async () => {
    const coro = await crearGrupo('Coro', 'CORO', ['CANTOS']);
    const juvenil = await crearGrupo('Coro juvenil', 'JOVENES', ['CANTOS']);
    await miembro({ transaccion: 'AGREGAR_MIEMBRO', id_grupo: coro, id_persona: await persona('Marta'), rol: await id('ROL_GRUPO', 'COORDINADOR'), id_usuario: coordinador });
    await miembro({ transaccion: 'AGREGAR_MIEMBRO', id_grupo: juvenil, id_persona: await persona('Luis'), rol: await id('ROL_GRUPO', 'MIEMBRO'), id_usuario: miembroU });
    const m = await misa();
    const cantos = await id('SERVICIO_LITURGICO', 'CANTOS');

    await comoApp(coordinador, p);
    assert.match((await servicio({ transaccion: 'ASIGNAR_SERVICIO', id_grupo: coro, id_misa: m, servicio: await id('SERVICIO_LITURGICO', 'LECTURAS') })).notificacion, /no es de los que hace/);
    const a = await servicio({ transaccion: 'ASIGNAR_SERVICIO', id_grupo: coro, id_misa: m, servicio: cantos });
    assert.equal(a.correcto, true, a.notificacion);
    assert.equal((await q('SELECT grupos.f_misas($1) d', [coro]))[0].d.find((x) => x.id === m).asignados.length, 1);

    await comoApp(parroco, p);
    const [{ d }] = await q('SELECT misas.f_detalle($1) d', [m]);
    assert.deepEqual(d.servicios, [{ servicio: 'Cantos', grupo: 'Coro' }]);
    assert.equal((await servicio({ transaccion: 'ASIGNAR_SERVICIO', id_grupo: juvenil, id_misa: m, servicio: cantos })).correcto, true, 'quien maneja todos sí reemplaza');
    await comoApp(miembroU, p);
    const [{ s }] = await q('SELECT grupos.f_mis_servicios() s');
    assert.deepEqual(s.map((x) => [x.servicio, x.grupo]), [['Cantos', 'Coro juvenil']]);
    await comoApp(coordinador, p);
    assert.match((await servicio({ transaccion: 'ASIGNAR_SERVICIO', id_grupo: coro, id_misa: m, servicio: cantos })).notificacion, /ya lo tiene Coro juvenil/);
  });

  it('un grupo a cargo de un ambiente y los catequistas primero en catequesis', async () => {
    const catequistas = await crearGrupo('Catequistas', 'CATEQUISTAS', []);
    await miembro({ transaccion: 'AGREGAR_MIEMBRO', id_grupo: catequistas, id_persona: await persona('Rosa'), rol: await id('ROL_GRUPO', 'MIEMBRO'), id_usuario: miembroU });
    const [{ d }] = await q('SELECT catequesis.f_parametros() d');
    assert.deepEqual([d.usuarios[0].id, d.usuarios[0].descripcion], [miembroU, 'Catequista']);

    const casa = (await llamar('bienes.p_gestion_inmueble', { transaccion: 'CREAR_INMUEBLE', tipo: await id('TIPO_INMUEBLE', 'SALON'), nombre: 'Centro pastoral' })).datoadicional;
    const amb = await llamar('bienes.p_gestion_ambiente', { transaccion: 'CREAR_AMBIENTE', id_inmueble: casa, nombre: 'Aula 1', tipo: await id('TIPO_AMBIENTE', 'AULA'), id_grupo: catequistas });
    assert.equal(amb.correcto, true, amb.notificacion);
    const [{ i }] = await q('SELECT bienes.f_inmueble($1) i', [casa]);
    assert.equal(i.ambientes[0].grupo, 'Catequistas');
    assert.equal((await q('SELECT grupos.f_grupo($1) g', [catequistas]))[0].g.ambientes[0], 'Aula 1 · Centro pastoral');
    assert.equal((await grupo({ id: catequistas, transaccion: 'INHABILITAR_GRUPO' })).correcto, true);
    await comoDueno();
    assert.equal((await q('SELECT id_grupo FROM bienes.ambientes WHERE id_ambiente = $1', [amb.datoadicional]))[0].id_grupo, null, 'al inhabilitar el grupo deja el ambiente');
  });
});

describe('página parroquial', () => {
  let admin, p, parroco, secretaria, cuenta;
  const id = async (g, x) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, x]))[0].id;
  const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
  // Sin sesión: como una página pública o el proceso diario (sin parroquia ni usuario en el contexto).
  const sinSesion = () => q("SELECT set_config('pc.id_parroquia', '', true), set_config('pc.id_usuario', '', true)");
  const anonimo = async () => { await c.query('RESET ROLE'); await sinSesion(); await c.query('SET LOCAL ROLE pc_app'); };
  const publica = async (slug) => { await anonimo(); return (await q('SELECT web.f_pagina_publica($1) d', [slug]))[0].d; };
  const pagina = async () => (await q('SELECT web.f_pagina() d'))[0].d;
  const guardar = (d) => llamar('web.p_gestion_pagina', { transaccion: 'EDITAR_PAGINA', slug: 'san-jose-web', id_paleta: null, sol_dias_min: 7, sol_dias_max: 365, ...d });
  const enviar = async (slug, d) => { await anonimo(); return (await q('SELECT web.f_enviar_solicitud($1, $2, null) r', [slug, d]))[0].r; };

  beforeEach(async () => {
    admin = await usuario('admin.web@prueba.bo', 'SUPERADMIN');
    p = await crearParroquia(admin, 'Parroquia San José', 'parroco.web@prueba.bo');
    parroco = await idPorCorreo('parroco.web@prueba.bo');
    secretaria = await usuario('secre.web@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', p);
    await comoDueno();
    [{ id_cuenta: cuenta }] = await q(`INSERT INTO contabilidad.cuentas (id_parroquia, tipo, nombre, banco, numero, saldo_inicial, fecha_saldo, estado, transaccion)
      VALUES ($1, (SELECT id FROM parametricas.f_clasificador('TIPO_CUENTA') WHERE codigo = 'BANCO'), 'Cuenta parroquial', 'Banco Unión', '100200', 0, date_trunc('month', current_date), 'ACTIVA', 'CREAR_CUENTA')
      RETURNING id_cuenta`, [p]);
  });

  it('propone la dirección, guarda la página y muestra la ficha completa con el módulo', async () => {
    await comoDueno();
    const [{ slug }] = await q('SELECT slug FROM web.paginas WHERE id_parroquia = $1', [p]);
    assert.match(slug, /^san-jose(-\d+)?$/, 'propone el nombre corto sin "parroquia" ni tildes');
    await comoApp(parroco, p);
    const paleta = (await pagina()).paletas[1].id;
    const fb = await id('RED_SOCIAL', 'FACEBOOK');
    assert.match((await guardar({ slug: 'San José' })).notificacion, /minúsculas/);
    assert.match((await guardar({ id_paleta: paleta, redes: [{ tipo: fb, url: 'https://instagram.com/x' }] })).notificacion, /debe ser de facebook\.com/);
    assert.match((await guardar({ id_paleta: paleta, sol_dias_min: 30, sol_dias_max: 10 })).notificacion, /mayor que el mínimo/);
    assert.match((await guardar({ id_paleta: paleta, donaciones: [cuenta] })).notificacion, /no tiene QR/);
    await q(`SELECT contabilidad.f_asociar_qr($1, 'qr.png', 'image/png')`, [cuenta]);
    const r = await guardar({ id_paleta: paleta, presentacion: 'Bienvenidos', solicitudes: true, sol_dias_min: 10, sol_dias_max: 60, donaciones: [cuenta],
      redes: [{ tipo: fb, url: 'https://www.facebook.com/sanjose' }], oficina: [{ dia: await id('DIA_SEMANA', 'LUNES'), desde: '09:00', hasta: '12:00' }] });
    assert.equal(r.correcto, true, r.notificacion);

    const w = await publica('san-jose-web');
    assert.equal(w.completa, true);
    assert.equal(w.presentacion, 'Bienvenidos');
    assert.ok(w.paleta.oscuro.acento && w.paleta.claro.acento, 'trae la paleta');
    assert.deepEqual(w.donaciones.map((x) => x.banco), ['Banco Unión']);
    assert.equal(w.redes[0].url, 'https://www.facebook.com/sanjose');
    assert.equal(w.oficina[0].desde, '09:00');
    assert.equal(w.solicitudes.desde, dia(10));
    assert.equal((await q('SELECT count(*)::int n FROM web.f_qr_publico($1, $2)', ['san-jose-web', cuenta]))[0].n, 1, 'el QR de la donación es público');

    await comoApp(secretaria, p);
    assert.equal((await guardar({ id_paleta: paleta })).correcto, false, 'la secretaría no edita la página');

    // Sin el módulo queda la ficha básica.
    await comoDueno();
    await q(`UPDATE empresa.suscripciones SET modulos = '{}' WHERE id_suscripcion = (SELECT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = $1)`, [p]);
    const basica = await publica('san-jose-web');
    assert.equal(basica.completa, false);
    assert.equal(basica.presentacion, null);
    assert.deepEqual([basica.donaciones, basica.redes, basica.solicitudes], [[], [], null]);
    assert.equal(basica.templos.length >= 0, true);
    assert.equal((await enviar('san-jose-web', { nombre: 'Ana Pérez' })).correcto, false, 'sin el módulo no recibe solicitudes');
  });

  it('publica avisos entre sus fechas y recibe solicitudes con el nombre cifrado', async () => {
    await comoApp(parroco, p);
    assert.equal((await guardar({ id_paleta: (await pagina()).paletas[0].id, solicitudes: true, sol_dias_min: 7, sol_dias_max: 30 })).correcto, true);
    await comoApp(secretaria, p);
    const aviso = (d) => llamar('web.p_gestion_aviso', { transaccion: 'CREAR_AVISO', titulo: 'Misa de fiesta', texto: 'Los esperamos', ...d });
    assert.match((await aviso({ desde: dia(0) })).notificacion, /desde y hasta/, 'las dos fechas son obligatorias');
    assert.match((await aviso({ desde: dia(-1), hasta: dia(3) })).notificacion, /fecha pasada/);
    assert.match((await aviso({ desde: dia(5), hasta: dia(2) })).notificacion, /anterior a la de inicio/);
    const hoy = await aviso({ desde: dia(0), hasta: dia(7) });
    assert.equal(hoy.correcto, true, hoy.notificacion);
    assert.match((await aviso({ desde: dia(3), hasta: dia(9), titulo: 'Retiro' })).notificacion, /se muestra desde/);
    assert.deepEqual((await publica('san-jose-web')).avisos.map((a) => a.titulo), ['Misa de fiesta'], 'el aviso futuro todavía no se ve');
    await comoApp(secretaria, p);
    assert.equal((await llamar('web.p_gestion_aviso', { transaccion: 'RETIRAR_AVISO', id: hoy.datoadicional })).correcto, true);
    assert.deepEqual((await publica('san-jose-web')).avisos, []);

    const bautismo = await id('TIPO_SACRAMENTO', 'BAUTISMO');
    const base = { nombre: 'Ana  Pérez', telefono: '71234567', correo: 'ana@correo.bo', sacramento: bautismo, fecha_deseada: dia(10) };
    assert.match((await enviar('san-jose-web', { ...base, fecha_deseada: dia(3) })).mensaje, /entre el/);
    assert.match((await enviar('san-jose-web', { ...base, telefono: '0123' })).mensaje, /teléfono/);
    assert.match((await enviar('san-jose-web', { ...base, sacramento: await id('TIPO_SACRAMENTO', 'UNCION_ENFERMOS') })).mensaje, /sacramento/);
    await c.query(`SELECT set_config('pc.clave_maestra', $1, true)`, [MAESTRA]);
    const ok = await enviar('san-jose-web', base);
    assert.equal(ok.correcto, true, ok.mensaje);
    assert.equal(ok.aviso.sacramento, 'Bautismo');
    await comoDueno();
    const [{ cif }] = await q('SELECT nombre_cif::text cif FROM web.solicitudes WHERE id_solicitud = $1', [ok.aviso.id]);
    assert.ok(!cif.includes('Ana'), 'el nombre se guarda cifrado');

    await comoApp(secretaria, p);
    const [s] = (await pagina()).solicitudes;
    assert.equal(s.nombre, 'Ana Pérez');
    assert.equal((await q('SELECT web.f_contar_solicitudes() n'))[0].n, 1);
    assert.match((await llamar('web.p_gestion_solicitud', { transaccion: 'DESCARTAR_SOLICITUD', id: s.id })).notificacion, /motivo/);
    assert.equal((await llamar('web.p_gestion_solicitud', { transaccion: 'ATENDER_SOLICITUD', id: s.id, nota: 'Se la llamó' })).correcto, true);
    assert.equal((await llamar('web.p_gestion_solicitud', { transaccion: 'ATENDER_SOLICITUD', id: s.id })).correcto, false, 'ya fue atendida');
  });

  it('pide varias intenciones en un pedido: grupos por tipo, ofrenda por nombre y un lote al anotarlas', async () => {
    await comoApp(parroco, p);
    await llamar('parroquia.p_gestion_arancel', { transaccion: 'ACEPTAR_ESCALA' });
    assert.equal((await guardar({ id_paleta: (await pagina()).paletas[0].id })).correcto, true);
    const cfg = await llamar('web.p_gestion_pedidos', { solicitudes: false, sacramentos: [], intenciones: true, int_dias_min: '1', int_dias_max: '90', int_no_programadas: true });
    assert.equal(cfg.correcto, true, cfg.notificacion);
    const templo = (await llamar('misas.p_gestion_templo', { transaccion: 'CREAR_TEMPLO', tipo: await id('TIPO_TEMPLO', 'TEMPLO'), nombre: 'Templo San José' })).datoadicional;
    const comunitaria = await id('TIPO_MISA', 'COMUNITARIA');
    const m = await llamar('misas.p_gestion_misa', { transaccion: 'PROGRAMAR_MISA', tipo_misa: comunitaria, fecha: dia(3), hora: '19:00', duracion_min: 60, id_templo: templo });
    assert.equal(m.correcto, true, m.notificacion);
    const [difunto, salud] = [await id('TIPO_INTENCION', 'DIFUNTO'), await id('TIPO_INTENCION', 'SALUD')];
    const [{ a, b }] = await q('SELECT web.f_ofrenda_publica($1, $2, $4) a, web.f_ofrenda_publica($1, $3, $4) b', [p, difunto, salud, comunitaria]);
    assert.ok(Number(a) > 0 && Number(b) > 0, 'la escala trae la ofrenda de los dos tipos');

    const pedir = async (d) => {
      await anonimo();
      await c.query(`SELECT set_config('pc.clave_maestra', $1, true)`, [MAESTRA]);
      return (await q('SELECT web.f_enviar_pedido($1, $2, null) r', ['san-jose-web', { clase: 'INTENCION', nombre: 'Ana Pérez', telefono: '71234567', id_templo: templo, fecha_deseada: dia(3), pago: 'OFICINA', ...d }]))[0].r;
    };
    const grupos = [{ tipo: difunto, nombres: 'Juan Pérez\n  María   Rojas \n\n', detalle: '1 año de su fallecimiento' }, { tipo: salud, nombres: 'Rosa Mamani' }];
    assert.match((await pedir({ id_misa: m.datoadicional, intenciones: [grupos[0], { tipo: salud, nombres: 'R' }] })).mensaje, /^Intención 2: indique el nombre completo/);
    assert.match((await pedir({ hora: '16:00', intenciones: grupos })).mensaje, /misa particular lleva una sola intención/);
    const r = await pedir({ id_misa: m.datoadicional, intenciones: grupos });
    assert.equal(r.correcto, true, r.mensaje);
    assert.equal(r.aviso.sacramento, '2 intenciones de misa');
    await comoDueno();
    const [fila] = await q('SELECT ofrenda, intenciones_cif::text cif FROM web.solicitudes WHERE id_solicitud = $1', [r.aviso.id]);
    assert.equal(Number(fila.ofrenda), Number(a) * 2 + Number(b), 'el arancel por cada nombre de cada grupo');
    assert.ok(!fila.cif.includes('Rosa'), 'los grupos se guardan cifrados');

    await comoApp(secretaria, p);
    const pedido = (await q('SELECT web.f_pagina_extra() d'))[0].d.pedidos.find((x) => x.id === r.aviso.id);
    assert.deepEqual(pedido.grupos.map((g) => [g.nombres, g.cantidad, g.detalle]), [['Juan Pérez\nMaría Rojas', 2, '1 año de su fallecimiento'], ['Rosa Mamani', 1, null]]);
    const anotar = await llamar('web.p_registrar_intencion', { id: r.aviso.id });
    assert.equal(anotar.correcto, true, anotar.notificacion);
    const ya = (await q('SELECT web.f_pagina_extra() d'))[0].d.pedidos.find((x) => x.id === r.aviso.id);
    assert.equal(ya.intenciones_ids.length, 2, 'las dos intenciones quedan en el lote del pedido');
    await comoDueno();
    const ints = await q(`SELECT i.cantidad, i.id_lote, parroquia.f_descifrar(i.nombres_cif, i.version_clave, i.id_parroquia) nombres FROM misas.intenciones i
                           WHERE i.id_intencion = ANY($1::int[]) ORDER BY i.id_intencion`, [ya.intenciones_ids]);
    assert.deepEqual(ints.map((i) => [i.nombres, i.cantidad]), [['Juan Pérez\nMaría Rojas\n(1 año de su fallecimiento)', 2], ['Rosa Mamani', 1]]);
    assert.equal(ints[0].id_lote, ints[1].id_lote);

    // El formulario anterior (un tipo y un texto) se sigue aceptando.
    const viejo = await pedir({ id_misa: m.datoadicional, tipo_intencion: salud, intencion: 'Pedro Quispe', detalle: 'cumpleaños' });
    assert.equal(viejo.correcto, true, viejo.mensaje);
    assert.equal(viejo.aviso.sacramento, 'una intención de misa (salud)');
  });
});

describe('peregrinaciones', () => {
  let admin, p, parroco, secretaria, mov, responsable, pais, peru, moneda, ci;
  const id = async (g, x) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, x]))[0].id;
  const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
  // Sin sesión: como una página pública o el proceso diario (sin parroquia ni usuario en el contexto).
  const sinSesion = () => q("SELECT set_config('pc.id_parroquia', '', true), set_config('pc.id_usuario', '', true)");
  const anonimo = async () => { await c.query('RESET ROLE'); await sinSesion(); await c.query('SET LOCAL ROLE pc_app'); };
  const falla = async (fn, re) => { await c.query('SAVEPOINT falla'); await assert.rejects(fn(), re); await c.query('ROLLBACK TO SAVEPOINT falla'); };
  const viaje = (d) => llamar('peregrinaciones.p_gestion_viaje', { transaccion: 'CREAR_VIAJE', titulo: 'Peregrinación a Copacabana', objetivo: 'Visitar a la Virgen',
    id_moneda: moneda, fecha_salida: dia(30), fecha_regreso: dia(34), publica: true, ...d });
  const editar = (idv, parte, d) => llamar('peregrinaciones.p_gestion_viaje', { transaccion: 'EDITAR_VIAJE', id: idv, parte, ...d });
  const detalle = async (v) => (await q('SELECT peregrinaciones.f_viaje($1) d', [v]))[0].d;
  const persona = (d) => ({ nombres: 'Ana', primer_apellido: 'Mamani', segundo_apellido: 'Rojas', tipo_documento: ci, documento: '4455667', fecha_nacimiento: '1990-05-01',
    celular: '71234567', correo: 'ana.mamani@correo.bo', ...d });
  // Prepara un viaje abierto con un destino, una opción y una delegación de la parroquia p.
  const abierto = async (d = {}) => {
    const v = await viaje(d);
    assert.equal(v.correcto, true, v.notificacion);
    assert.equal((await editar(v.datoadicional, 'DESTINOS', { destinos: [{ id_pais: pais, id_territorio: 157, lugar: 'Santuario de Copacabana', llegada: dia(30), salida: dia(32) }] })).correcto, true);
    assert.equal((await editar(v.datoadicional, 'OPCIONES', { opciones: [{ nombre: 'Habitación doble', precio: '1200' }] })).correcto, true);
    assert.equal((await editar(v.datoadicional, 'DELEGACIONES', { delegaciones: [{ nombre: 'Parroquia Peregrina', id_parroquia_ref: p }, { nombre: 'Cochabamba' }] })).correcto, true);
    assert.equal((await llamar('peregrinaciones.p_gestion_viaje', { transaccion: 'ABRIR_INSCRIPCIONES', id: v.datoadicional })).correcto, true);
    return detalle(v.datoadicional);
  };

  beforeEach(async () => {
    admin = await usuario('admin.pere@prueba.bo', 'SUPERADMIN');
    p = await crearParroquia(admin, 'Parroquia Peregrina', 'parroco.pere@prueba.bo');
    parroco = await idPorCorreo('parroco.pere@prueba.bo');
    secretaria = await usuario('secre.pere@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', p);
    await comoDueno();
    [pais, peru, moneda, ci] = [await id('PAIS', 'BO'), await id('PAIS', 'PE'), await id('MONEDA', 'BOB'), await id('TIPO_DOCUMENTO', 'CI_NACIONAL')];
    await comoApp(admin, null);
    const m = await llamar('peregrinaciones.p_gestion_movimiento', { transaccion: 'CREAR_MOVIMIENTO', nombre: 'Renovación Carismática', id_territorio: 157,
      correo: 'resp.mov@prueba.bo', nombres: 'Luis', apellidos: 'Vargas', password_hash: 'x' });
    assert.equal(m.correcto, true, m.notificacion);
    mov = m.datoadicional;
    responsable = await idPorCorreo('resp.mov@prueba.bo');
  });

  it('un movimiento sólo ve peregrinaciones y asigna sus perfiles', async () => {
    assert.equal(await comoApp(responsable, mov), true);
    assert.deepEqual((await q(`SELECT empresa.f_modulo_habilitado('PEREGRINACIONES') a, empresa.f_modulo_habilitado('CAMPANAS') b, empresa.f_modulo_habilitado('SACRAMENTOS') s`))[0],
      { a: true, b: false, s: false });
    assert.deepEqual((await q('SELECT id FROM workflow.f_perfiles_asignables()')).map((x) => x.id), ['ORGANIZADOR']);
    const rutas = (await q('SELECT ruta FROM workflow.f_menu_usuario() WHERE ruta IS NOT NULL')).map((x) => x.ruta);
    assert.ok(rutas.includes('/peregrinaciones') && !rutas.includes('/sacramentos/libros'), rutas.join(','));
    await comoApp(parroco, p);
    assert.ok(!(await q('SELECT id FROM workflow.f_perfiles_asignables()')).some((x) => x.id === 'ORGANIZADOR'), 'una parroquia no asigna perfiles de movimiento');
    assert.equal((await q(`SELECT empresa.f_modulo_habilitado('PEREGRINACIONES') a`))[0].a, true, 'toda parroquia tiene peregrinaciones');
  });

  it('la sesión y el menú distinguen un movimiento de una parroquia', async () => {
    await comoApp(responsable, mov);
    const [lugar] = await q('SELECT tipo, perfiles FROM workflow.f_mis_parroquias($1)', [responsable]);
    assert.equal(lugar.tipo, 'MOVIMIENTO');
    const nombres = (await q('SELECT nombre FROM workflow.f_menu_usuario()')).map((x) => x.nombre);
    assert.ok(nombres.includes('Configuración') && nombres.includes('Personas'), nombres.join(','));
    assert.ok(!nombres.includes('Mi parroquia') && !nombres.includes('Feligreses'), nombres.join(','));
    const accesos = await q('SELECT titulo, descripcion FROM workflow.f_accesos_usuario()');
    assert.ok(accesos.some((x) => x.titulo === 'Personas'), 'el acceso directo usa el nombre del movimiento');
    assert.ok(!JSON.stringify(accesos).includes('parroquia'), JSON.stringify(accesos));
    await comoApp(parroco, p);
    const deParroquia = (await q('SELECT nombre FROM workflow.f_menu_usuario()')).map((x) => x.nombre);
    assert.ok(deParroquia.includes('Configuración') && deParroquia.includes('Feligreses'), deParroquia.join(','));
    assert.equal((await q('SELECT tipo FROM workflow.f_mis_parroquias($1)', [parroco]))[0].tipo, 'PARROQUIA');
  });

  it('la empresa cambia al responsable con motivo; el anterior se queda sin acceso hasta que lo reactiven', async () => {
    const cambiar = (d) => llamar('peregrinaciones.p_gestion_movimiento', { transaccion: 'CAMBIAR_RESPONSABLE', id: mov, motivo: 'Lo pidió el movimiento', ...d });
    const perfiles = async (u) => {
      await comoDueno();
      return (await q(`SELECT perfil FROM workflow.wf_perfiles_usuario WHERE id_usuario = $1 AND id_parroquia = $2 AND estado_wf = 'ACTIVO' ORDER BY perfil`, [u, mov])).map((x) => x.perfil);
    };
    const titular = async () => {
      await comoDueno();
      return (await q(`SELECT s.id_titular t FROM empresa.suscripciones s JOIN parroquia.parroquias pa ON pa.id_suscripcion = s.id_suscripcion WHERE pa.id_parroquia = $1`, [mov]))[0].t;
    };

    await comoApp(responsable, mov);
    assert.match((await cambiar({ correo: 'intruso@prueba.bo', nombres: 'In', apellidos: 'Truso', password_hash: 'x' })).notificacion, /denegada/, 'el propio movimiento no lo cambia');

    await comoApp(admin, null);
    assert.match((await cambiar({ motivo: 'no', correo: 'nuevo.resp@prueba.bo', nombres: 'Ana', apellidos: 'Rojas', password_hash: 'x' })).notificacion, /motivo/);
    assert.match((await cambiar({ correo: 'mal', nombres: 'Ana', apellidos: 'Rojas', password_hash: 'x' })).notificacion, /correo/);
    assert.match((await cambiar({ correo: 'resp.mov@prueba.bo', nombres: 'Luis', apellidos: 'Vargas' })).notificacion, /ya es la responsable/);
    const ajeno = await usuario('ajeno.mov@prueba.bo');
    await comoApp(admin, null);
    assert.match((await cambiar({ id_usuario: ajeno })).notificacion, /persona del movimiento/, 'de la lista sólo se elige a gente del movimiento');

    // Persona nueva: se crea su cuenta.
    await comoApp(admin, null);
    const a = await cambiar({ correo: 'nuevo.resp@prueba.bo', nombres: 'Ana', apellidos: 'Rojas', password_hash: 'x' });
    assert.equal(a.correcto, true, a.notificacion);
    assert.equal(a.codigoresultado, 201);
    const ana = await idPorCorreo('nuevo.resp@prueba.bo');
    assert.equal(await titular(), ana);
    assert.deepEqual(await perfiles(ana), ['RESPONSABLE_MOVIMIENTO']);
    assert.deepEqual(await perfiles(responsable), [], 'el anterior se queda sin acceso');
    assert.equal(await comoApp(responsable, mov), false, 'ni con una sesión abierta entra al movimiento');

    // El nuevo responsable lo ve retirado en Usuarios y lo reactiva como organizador.
    await comoApp(ana, mov);
    const retirado = (await q('SELECT id_perfil_usuario, perfil, estado FROM workflow.f_listar_usuarios_parroquia() WHERE id_usuario = $1', [responsable]))[0];
    assert.deepEqual([retirado.perfil, retirado.estado], ['ORGANIZADOR', 'INACTIVO']);
    const re = await llamar('workflow.p_gestion_usuario_parroquia', { transaccion: 'REACTIVAR_USUARIO', id_perfil_usuario: retirado.id_perfil_usuario });
    assert.equal(re.correcto, true, re.notificacion);
    assert.deepEqual(await perfiles(responsable), ['ORGANIZADOR']);

    await comoApp(admin, null);
    const [{ a: aviso }] = await q('SELECT peregrinaciones.f_aviso_cambio_responsable($1) a', [a.datoadicional]);
    assert.equal(aviso.nuevo.correo, 'nuevo.resp@prueba.bo');
    assert.equal(aviso.anterior.correo, 'resp.mov@prueba.bo');
    const [{ d }] = await q('SELECT peregrinaciones.f_movimientos() d');
    const fila = d.find((x) => x.id === mov);
    assert.equal(fila.responsable.correo, 'nuevo.resp@prueba.bo');
    assert.equal(fila.cambios[0].motivo, 'Lo pidió el movimiento');
    assert.deepEqual(fila.usuarios.map((x) => x.id), [responsable], 'la lista son quienes trabajan en el movimiento');

    await comoApp(ana, mov);
    assert.equal((await q('SELECT peregrinaciones.f_aviso_cambio_responsable($1) a', [a.datoadicional]))[0].a, null, 'el aviso es sólo para la empresa');

    // Se elige a alguien del movimiento, y el titular no se toca desde Usuarios.
    await comoApp(admin, null);
    const b = await cambiar({ id_usuario: responsable, motivo: 'Vuelve el anterior' });
    assert.equal(b.correcto, true, b.notificacion);
    assert.equal(b.codigoresultado, 200);
    assert.equal(await titular(), responsable);
    assert.deepEqual(await perfiles(responsable), ['RESPONSABLE_MOVIMIENTO'], 'deja de figurar como organizador');
    assert.deepEqual(await perfiles(ana), [], 'la que sale también se queda sin acceso');

    await comoApp(responsable, mov);
    const [{ id_perfil_usuario: propio }] = await q(`SELECT id_perfil_usuario FROM workflow.f_listar_usuarios_parroquia() WHERE perfil = 'RESPONSABLE_MOVIMIENTO'`);
    assert.match((await llamar('workflow.p_gestion_usuario_parroquia', { transaccion: 'RETIRAR_USUARIO', id_perfil_usuario: propio })).notificacion, /lo cambia la empresa/);
  });

  it('el aviso de acceso sólo se lee dentro del lugar', async () => {
    await comoApp(responsable, mov);
    const nuevo = await llamar('workflow.p_gestion_usuario_parroquia', { transaccion: 'ASIGNAR_USUARIO', correo: 'secretaria.acceso@prueba.bo', nombres: 'Eva', apellidos: 'Paz', perfil: 'ORGANIZADOR', password_hash: 'x' });
    assert.equal(nuevo.correcto, true, nuevo.notificacion);
    const [{ a }] = await q('SELECT workflow.f_aviso_acceso($1) a', [nuevo.datoadicional]);
    assert.equal(a.correo, 'secretaria.acceso@prueba.bo');
    assert.equal(a.lugar, 'Renovación Carismática');
    assert.equal(a.perfil, 'Organizador de peregrinaciones');
    await comoApp(parroco, p);
    assert.equal((await q('SELECT workflow.f_aviso_acceso($1) a', [nuevo.datoadicional]))[0].a, null);
  });

  it('arma un viaje con varios destinos y valida las fechas', async () => {
    await comoApp(responsable, mov);
    assert.match((await viaje({ fecha_regreso: dia(29) })).notificacion, /regreso no puede ser antes/);
    const v = await viaje();
    assert.equal(v.correcto, true, v.notificacion);
    assert.match((await llamar('peregrinaciones.p_gestion_viaje', { transaccion: 'ABRIR_INSCRIPCIONES', id: v.datoadicional })).notificacion, /al menos un destino/);
    assert.match((await editar(v.datoadicional, 'DESTINOS', { destinos: [{ id_pais: pais, lugar: 'Copacabana' }] })).notificacion, /municipio/);
    assert.match((await editar(v.datoadicional, 'DESTINOS', { destinos: [{ id_pais: peru, lugar: 'Santuario' }] })).notificacion, /ciudad/);
    assert.match((await editar(v.datoadicional, 'DESTINOS', { destinos: [{ id_pais: peru, ciudad: 'Lima', lugar: 'Santa Rosa', llegada: dia(40) }] })).notificacion, /entre la salida y el regreso/);
    const dest = await editar(v.datoadicional, 'DESTINOS', { destinos: [
      { id_pais: pais, id_territorio: 157, lugar: 'Copacabana', llegada: dia(30), salida: dia(31) },
      { id_pais: peru, ciudad: 'Puno', lugar: 'Virgen de la Candelaria', llegada: dia(32), salida: dia(34) }] });
    assert.equal(dest.correcto, true, dest.notificacion);
    let d = await detalle(v.datoadicional);
    assert.deepEqual(d.destinos.map((x) => [x.lugar, x.nacional]), [['Copacabana', true], ['Virgen de la Candelaria', false]]);
    assert.match((await editar(v.datoadicional, 'ITINERARIO', { itinerario: [{ fecha: dia(35), titulo: 'Regreso' }] })).notificacion, /entre la salida y el regreso/);
    assert.equal((await editar(v.datoadicional, 'ITINERARIO', { itinerario: [{ fecha: dia(30), titulo: 'Misa de envío', id_destino: d.destinos[0].id }, { fecha: dia(33), titulo: 'Procesión' }] })).correcto, true);
    // Quitar un destino suelta el itinerario que lo usaba.
    assert.equal((await editar(v.datoadicional, 'DESTINOS', { destinos: [{ id: d.destinos[1].id, id_pais: peru, ciudad: 'Puno', lugar: 'Virgen de la Candelaria' }] })).correcto, true);
    d = await detalle(v.datoadicional);
    assert.equal(d.destinos.length, 1);
    assert.equal(d.itinerario[0].id_destino, null);
    assert.match((await llamar('peregrinaciones.p_gestion_viaje', { transaccion: 'ABRIR_INSCRIPCIONES', id: v.datoadicional })).notificacion, /opción de precio/);
    assert.equal((await editar(v.datoadicional, 'OPCIONES', { opciones: [{ nombre: 'Doble', precio: '1500' }] })).correcto, true);
    assert.equal((await llamar('peregrinaciones.p_gestion_viaje', { transaccion: 'ABRIR_INSCRIPCIONES', id: v.datoadicional })).correcto, true);
    d = await detalle(v.datoadicional);
    assert.equal(d.estado, 'ABIERTA');
    assert.equal(String(d.servicio.desde).slice(0, 10), new Date().toLocaleDateString('en-CA'), 'el servicio corre desde que se abren las inscripciones');
    assert.match(d.equipo.map((x) => x.funcion).join(), /ORGANIZADOR/, 'quien crea queda como organizador');
  });

  it('inscribe desde la página, el coordinador acepta y la persona entra a los dos registros', async () => {
    // La parroquia ya tiene a Ana registrada con su carnet: se reutiliza en vez de duplicarla.
    await comoApp(parroco, p);
    const fel = await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Ana', primer_apellido: 'Mamani', documentos: [{ tipo: ci, numero: '4455667' }] });
    assert.equal(fel.correcto, true, fel.notificacion);
    await comoApp(responsable, mov);
    const v = await abierto();
    const [delP, delC] = v.delegaciones;
    const eq = await llamar('peregrinaciones.p_gestion_equipo', { transaccion: 'AGREGAR_EQUIPO', id_viaje: v.id, funcion: 'COORDINADOR', id_delegacion: delC.id,
      correo: 'coord.cbba@prueba.bo', nombres: 'Rosa', apellidos: 'Flores', password_hash: 'x' });
    assert.equal(eq.codigoresultado, 201, eq.notificacion);
    const coord = await idPorCorreo('coord.cbba@prueba.bo');

    await anonimo();
    const pub = (await q('SELECT peregrinaciones.f_viaje_publico($1) d', [v.codigo.toLowerCase()]))[0].d;
    assert.equal(pub.abierta, true);
    assert.equal(pub.organiza, 'Renovación Carismática');
    const pre = (d) => q('SELECT peregrinaciones.f_preinscribir($1, $2, null) r', [v.codigo, d]);
    await falla(() => pre(persona({ id_opcion: v.opciones[0].id, id_delegacion: delP.id, correo: '' })), /correo/);
    await falla(() => pre(persona({ id_opcion: v.opciones[0].id })), /delegación/);
    await falla(() => pre(persona({ id_opcion: v.opciones[0].id, id_delegacion: delP.id, documento: '12' })), /Cédula/);
    const r = (await pre(persona({ id_opcion: v.opciones[0].id, id_delegacion: delP.id, id_parroquia_origen: p })))[0].r;
    assert.ok(r.codigo);
    await falla(() => pre(persona({ id_opcion: v.opciones[0].id, id_delegacion: delP.id })), /Ya hay una inscripción/);
    assert.deepEqual(r.avisar, ['resp.mov@prueba.bo'], 'avisa a los organizadores');

    await comoDueno();
    const [{ id_inscripcion: ins }] = await q('SELECT id_inscripcion FROM peregrinaciones.inscripciones WHERE codigo = $1', [r.codigo]);
    // El coordinador de Cochabamba no ve ni acepta una inscripción de otra delegación.
    await comoApp(coord, mov);
    assert.equal((await detalle(v.id)).inscripciones.length, 0);
    assert.equal((await llamar('peregrinaciones.p_gestion_inscripcion', { transaccion: 'ACEPTAR_INSCRIPCION', id: ins })).correcto, false);
    await comoApp(responsable, mov);
    assert.equal((await detalle(v.id)).inscripciones[0].nombre, 'Ana Mamani Rojas', 'el nombre de la preinscripción se descifra');
    const ok = await llamar('peregrinaciones.p_gestion_inscripcion', { transaccion: 'ACEPTAR_INSCRIPCION', id: ins, password_hash: 'x' });
    assert.equal(ok.codigoresultado, 201, ok.notificacion);

    await comoDueno();
    const [i] = await q('SELECT * FROM peregrinaciones.inscripciones WHERE id_inscripcion = $1', [ins]);
    assert.equal(i.datos_cif, null, 'los datos cifrados de la preinscripción se descartan');
    assert.equal(i.id_persona_origen, fel.datoadicional, 'reutiliza a la feligresa de su parroquia');
    assert.equal((await q('SELECT id_parroquia FROM comun.personas WHERE id_persona = $1', [i.id_persona]))[0].id_parroquia, mov, 'también queda en el registro del movimiento');
    assert.deepEqual((await q(`SELECT perfil FROM workflow.wf_perfiles_usuario WHERE id_usuario = $1 AND id_parroquia = $2 AND estado_wf = 'ACTIVO'`, [i.id_usuario, mov])).map((x) => x.perfil), ['PARTICIPANTE']);
    await comoApp(i.id_usuario, mov);
    const mis = (await q('SELECT peregrinaciones.f_mis_viajes() d'))[0].d;
    assert.equal(mis[0].viaje.titulo, 'Peregrinación a Copacabana');
    assert.equal(mis[0].delegacion, 'Parroquia Peregrina');
    assert.equal((await q('SELECT peregrinaciones.f_viaje($1) d', [v.id]))[0].d, null, 'un participante no ve el manejo del viaje');

    // El coordinador inscribe en su delegación a alguien sin correo: queda sin cuenta.
    await comoApp(coord, mov);
    const sin = await llamar('peregrinaciones.p_gestion_inscripcion', { transaccion: 'INSCRIBIR', id_viaje: v.id, id_delegacion: delC.id, id_opcion: v.opciones[0].id,
      ...persona({ nombres: 'Pedro', documento: '7788990', correo: '' }) });
    assert.equal(sin.correcto, true, sin.notificacion);
    assert.match(sin.notificacion, /Sin correo/);
    assert.equal((await llamar('peregrinaciones.p_gestion_inscripcion', { transaccion: 'INSCRIBIR', id_viaje: v.id, id_delegacion: delP.id, id_opcion: v.opciones[0].id,
      ...persona({ documento: '1112223', correo: '' }) })).correcto, false, 'no inscribe en otra delegación');
  });

  it('calcula el cobro mensual con el mayor descuento y sin cobrar a quien ya paga en una parroquia', async () => {
    await comoApp(responsable, mov);
    const v = await abierto({ cupo: '200' });
    await comoDueno();
    // Simula un mes anterior de servicio con 120 participantes: 1 es secretaria de una parroquia y no se cobra.
    const mes = dia(-40).slice(0, 7) + '-01';
    await q(`UPDATE peregrinaciones.viajes SET servicio_desde = $2::date, servicio_hasta = $2::date + 400 WHERE id_viaje = $1`, [v.id, mes]);
    await q(`UPDATE peregrinaciones.equipo SET desde = $2::date WHERE id_viaje = $1`, [v.id, mes]);
    await q(`INSERT INTO peregrinaciones.inscripciones (id_viaje, codigo, id_delegacion, id_opcion, version_clave, datos_cif, id_usuario, canal, fecha_alta, estado)
      SELECT $1, 'T' || g, $2, $3, 1, decode('00', 'hex'), CASE WHEN g = 1 THEN $5::integer END, 'ORGANIZADOR', $4::date, 'INSCRITA' FROM generate_series(1, 120) g`,
      [v.id, v.delegaciones[0].id, v.opciones[0].id, mes, secretaria]);
    const x = (await q('SELECT peregrinaciones.f_cargo_mes($1, $2::date) x', [v.id, mes]))[0].x;
    assert.equal(x.participantes, 119);
    assert.equal(x.organizadores, 1);
    // 60 + (119 − 10) × 3 = 387; con 15 % por más de 100 participantes = 328,95.
    assert.equal(Number(x.bruto), 387);
    assert.equal(x.descuento_tipo, 'CANTIDAD');
    assert.equal(Number(x.monto), 328.95);
    assert.ok(Number((await q('SELECT peregrinaciones.f_generar_cargos() n'))[0].n) >= 1);
    assert.equal((await q(`SELECT count(*)::int n FROM peregrinaciones.cargos WHERE id_viaje = $1 AND mes = $2::date`, [v.id, mes]))[0].n, 1);
    await q('SELECT peregrinaciones.f_generar_cargos()');
    assert.equal((await q(`SELECT count(*)::int n FROM peregrinaciones.cargos WHERE id_viaje = $1 AND mes = $2::date`, [v.id, mes]))[0].n, 1, 'no repite el cobro');
    // En una parroquia el descuento de parroquia (20 %) es mayor: se aplica sólo ese.
    assert.equal(Number((await q('SELECT empresa.f_cotizar_peregrinacion(119, 1, true) x'))[0].x.monto), 309.6);
    assert.equal(Number((await q('SELECT empresa.f_cotizar_peregrinacion(5, 4, false) x'))[0].x.monto), 70, 'cuota más un organizador extra');
    await comoApp(admin, null);
    const k = (await q('SELECT peregrinaciones.f_cobros_empresa() d'))[0].d.cargos.find((y) => y.viaje === 'Peregrinación a Copacabana');
    assert.match((await llamar('peregrinaciones.p_gestion_cargo', { transaccion: 'MARCAR_PAGADO', id: k.id })).notificacion, /referencia/);
    assert.equal((await llamar('peregrinaciones.p_gestion_cargo', { transaccion: 'MARCAR_PAGADO', id: k.id, referencia: 'Transf 123' })).correcto, true);
  });

  it('una parroquia organiza, publica en su página y una secretaria sólo consulta', async () => {
    await comoApp(parroco, p);
    const v = await abierto();
    await comoDueno();
    const [{ slug }] = await q('SELECT slug FROM web.paginas WHERE id_parroquia = $1', [p]);
    await anonimo();
    assert.equal((await q('SELECT web.f_pagina_publica($1) d', [slug]))[0].d.peregrinaciones.length, 1);
    await comoApp(secretaria, p);
    const d = await detalle(v.id);
    assert.equal(d.mi_rol, 'CONSULTA');
    assert.equal(d.maneja, false);
    assert.equal((await llamar('peregrinaciones.p_gestion_viaje', { transaccion: 'CERRAR_INSCRIPCIONES', id: v.id })).correcto, false);
    await comoApp(parroco, p);
    assert.match((await llamar('peregrinaciones.p_gestion_viaje', { transaccion: 'CANCELAR_VIAJE', id: v.id })).notificacion, /motivo/);
    assert.equal((await llamar('peregrinaciones.p_gestion_viaje', { transaccion: 'CANCELAR_VIAJE', id: v.id, motivo: 'No hay pasajes' })).correcto, true);
  });

  // ---------------------------------------------------------------- etapa 2: pagos
  const finanzas = async (v) => (await q('SELECT peregrinaciones.f_finanzas($1) d', [v]))[0].d;
  const cuenta = (d) => llamar('peregrinaciones.p_gestion_cuenta_viaje', { transaccion: 'CREAR_CUENTA_VIAJE', ...d });
  const pago = (d) => llamar('peregrinaciones.p_gestion_pago_viaje', d);
  const mover = (d) => llamar('peregrinaciones.p_gestion_movimiento_viaje', { transaccion: 'REGISTRAR_MOVIMIENTO_VIAJE', fecha: dia(0), ...d });
  const inscribir = async (v, d = {}) => {
    const r = await llamar('peregrinaciones.p_gestion_inscripcion', { transaccion: 'INSCRIBIR', id_viaje: v.id, id_delegacion: v.delegaciones[0].id, id_opcion: v.opciones[0].id,
      password_hash: 'x', ...persona(d) });
    assert.equal(r.correcto, true, r.notificacion);
    await comoDueno();
    const [i] = await q('SELECT * FROM peregrinaciones.inscripciones WHERE id_inscripcion = $1', [r.datoadicional]);
    return i;
  };

  it('cobra a los participantes con plan de cuotas, cuentas, traspasos, reembolsos y avisos', async () => {
    await comoApp(responsable, mov);
    const v = await abierto();
    const plan = (d) => llamar('peregrinaciones.p_gestion_plan_pagos', { transaccion: 'CONFIGURAR_PAGOS', id: v.id, ...d });
    assert.match((await plan({ monto_inscripcion: '1500' })).notificacion, /opción más barata/);
    assert.match((await plan({ cuotas: [{ fecha_limite: dia(-1), tipo: 'MONTO', valor: '100' }] })).notificacion, /va de hoy/);
    assert.match((await plan({ cuotas: [{ fecha_limite: dia(40), tipo: 'MONTO', valor: '100' }] })).notificacion, /va de hoy/, 'no después de la salida');
    assert.match((await plan({ cuotas: [{ fecha_limite: dia(5), tipo: 'PORCENTAJE', valor: '70' }, { fecha_limite: dia(9), tipo: 'PORCENTAJE', valor: '40' }] })).notificacion, /más de 100/);
    const ok = await plan({ monto_inscripcion: '300', aviso_reembolso: 'Ya contratamos el bus', cuotas: [{ fecha_limite: dia(10), tipo: 'PORCENTAJE', valor: '50' }, { fecha_limite: dia(25), tipo: 'MONTO', valor: '600' }],
      tramos: [{ dias_antes: '30', porcentaje: '100' }, { dias_antes: '10', porcentaje: '50' }] });
    assert.equal(ok.correcto, true, ok.notificacion);

    // Cuentas: banco en bolivianos, banco en dólares y la caja del responsable.
    const usd = await id('MONEDA', 'USD');
    await comoApp(responsable, mov);
    assert.match((await cuenta({ id_viaje: v.id, tipo: 'BANCO', id_moneda: moneda, nombre: 'Banco', banco: 'BNB' })).notificacion, /número/);
    const banco = (await cuenta({ id_viaje: v.id, tipo: 'BANCO', id_moneda: moneda, nombre: 'Cuenta del movimiento', banco: 'BNB', numero: '1000200030', titular: 'Renovación' })).datoadicional;
    const dolares = (await cuenta({ id_viaje: v.id, tipo: 'BANCO', id_moneda: usd, nombre: 'Cuenta en dólares', banco: 'BNB', numero: '2000300040', titular: 'Renovación', para_pagos: false })).datoadicional;
    const caja = (await cuenta({ id_viaje: v.id, tipo: 'EFECTIVO', id_moneda: moneda })).datoadicional;
    assert.ok(banco && dolares && caja);

    const i = await inscribir(v);
    // El participante sube un comprobante menor al monto de inscripción: no queda confirmada.
    await comoApp(i.id_usuario, mov);
    assert.equal((await pago({ transaccion: 'SUBIR_PAGO_VIAJE', id_inscripcion: i.id_inscripcion, id_cuenta: dolares, monto: '10', comprobante_archivo: 'a.png' })).correcto, false, 'sólo cuentas para pagos');
    const p1 = await pago({ transaccion: 'SUBIR_PAGO_VIAJE', id_inscripcion: i.id_inscripcion, id_cuenta: banco, monto: '200', comprobante_archivo: 'a.png', comprobante_tipo: 'image/png' });
    assert.match(p1.notificacion, /Depositaste menos/);
    await comoApp(responsable, mov);
    assert.equal((await pago({ transaccion: 'CONFIRMAR_PAGO_VIAJE', id: p1.datoadicional })).correcto, true);
    await comoApp(i.id_usuario, mov);
    const p2 = await pago({ transaccion: 'SUBIR_PAGO_VIAJE', id_inscripcion: i.id_inscripcion, id_cuenta: banco, monto: '150', comprobante_archivo: 'b.png', comprobante_tipo: 'image/png' });
    assert.match(p2.notificacion, /Perfecto! Tu inscripción está confirmada/);
    await comoApp(responsable, mov);
    assert.equal((await pago({ transaccion: 'RECHAZAR_PAGO_VIAJE', id: p2.datoadicional, motivo: 'No llegó el depósito' })).correcto, true);
    let f = await finanzas(v.id);
    assert.equal(f.inscritos[0].cuenta.confirmada, false, 'al rechazar el pago que la confirmaba, vuelve a quedar por confirmar');
    assert.equal(Number(f.inscritos[0].cuenta.neto), 200);

    // El organizador registra efectivo y un pago en dólares con el cambio real.
    assert.match((await pago({ transaccion: 'REGISTRAR_PAGO_VIAJE', id_inscripcion: i.id_inscripcion, id_cuenta: caja, monto: '100', fecha: dia(-400) })).notificacion, /desde que se creó/);
    assert.match((await pago({ transaccion: 'REGISTRAR_PAGO_VIAJE', id_inscripcion: i.id_inscripcion, id_cuenta: caja, monto: '100', fecha: dia(0) })).notificacion, /confirmada/);
    assert.match((await pago({ transaccion: 'REGISTRAR_PAGO_VIAJE', id_inscripcion: i.id_inscripcion, id_cuenta: dolares, monto: '50', fecha: dia(0) })).notificacion, /otra moneda/);
    assert.equal((await pago({ transaccion: 'REGISTRAR_PAGO_VIAJE', id_inscripcion: i.id_inscripcion, id_cuenta: dolares, monto: '50', monto_abonado: '345', fecha: dia(0) })).correcto, true);
    f = await finanzas(v.id);
    assert.equal(Number(f.inscritos[0].cuenta.neto), 645);
    assert.equal(f.inscritos[0].cuenta.confirmacion, 'PAGO');
    assert.deepEqual(f.cuentas.map((x) => [x.nombre, Number(x.saldo)]).sort(), [['Cuenta del movimiento', 200], ['Cuenta en dólares', 50], ['Efectivo de Luis Vargas', 100]]);

    // Traspaso del efectivo al banco y un gasto; no se gasta más de lo que hay.
    assert.equal((await mover({ id_viaje: v.id, tipo: 'TRASPASO', id_cuenta: caja, id_cuenta_destino: banco, monto: '100', descripcion: 'Depósito del efectivo' })).correcto, true);
    const transporte = (await q(`SELECT id FROM parametricas.f_clasificador('CATEGORIA_VIAJE') WHERE codigo = 'TRANSPORTE'`))[0]?.id
      ?? f.categorias.find((x) => x.nombre === 'Transporte').id;
    assert.match((await mover({ id_viaje: v.id, tipo: 'GASTO', id_cuenta: banco, monto: '1000', id_categoria: transporte, descripcion: 'Bus' })).notificacion, /saldo suficiente/);
    assert.match((await mover({ id_viaje: v.id, tipo: 'INGRESO', id_cuenta: banco, monto: '10', id_categoria: f.categorias.find((x) => x.tipo === 'INGRESO').id, descripcion: 'Aporte', fecha: dia(-400) })).notificacion, /desde que se creó/);
    assert.match((await mover({ id_viaje: v.id, tipo: 'GASTO', id_cuenta: banco, monto: '250', id_categoria: transporte, descripcion: 'Adelanto del bus', fecha: dia(1) })).notificacion, /posterior a hoy/);
    assert.equal((await mover({ id_viaje: v.id, tipo: 'GASTO', id_cuenta: banco, monto: '250', id_categoria: transporte, descripcion: 'Adelanto del bus', fecha: dia(-400) })).correcto, true, 'un gasto puede ser anterior a la creación del viaje');
    f = await finanzas(v.id);
    assert.deepEqual(f.cuentas.map((x) => [x.nombre, Number(x.saldo)]).sort(), [['Cuenta del movimiento', 50], ['Cuenta en dólares', 50], ['Efectivo de Luis Vargas', 0]]);
    assert.equal(f.resumen.gastos[0].categoria, 'Transporte');

    // Reembolso: faltan 30 días, la política devuelve el 100 % salvo el monto de inscripción.
    assert.equal(Number(f.inscritos[0].sugerido), 345);
    const reem = (d) => llamar('peregrinaciones.p_gestion_reembolso', { transaccion: 'REGISTRAR_REEMBOLSO', id_inscripcion: i.id_inscripcion, fecha: dia(0), motivo: 'Se retira por salud', ...d });
    assert.match((await reem({ id_cuenta: dolares, monto_descontado: '700' })).notificacion, /más de lo que la persona pagó/);
    assert.match((await reem({ id_cuenta: dolares, monto_descontado: '345' })).notificacion, /cuánto sale/);
    const r1 = await reem({ id_cuenta: dolares, monto_descontado: '345', monto: '50' });
    assert.equal(r1.correcto, true, r1.notificacion);
    assert.doesNotMatch(r1.notificacion, /excepcional/);
    const r2 = await reem({ id_cuenta: banco, monto_descontado: '50' });
    assert.match(r2.notificacion, /excepcional/, 'devolver más de lo sugerido es excepcional, pero se permite');
    f = await finanzas(v.id);
    assert.equal(Number(f.inscritos[0].cuenta.neto), 250);
    assert.equal(f.inscritos[0].cuenta.confirmada, false, 'con lo devuelto ya no cubre el monto de inscripción');

    // Lo que ve el participante.
    await comoApp(i.id_usuario, mov);
    const mis = (await q('SELECT peregrinaciones.f_mis_pagos() d'))[0].d[0];
    assert.equal(mis.plan.length, 2);
    assert.equal(Number(mis.plan[0].monto), 600);
    assert.equal(mis.cuentas_pago.length, 1, 'sólo ve las cuentas para pagos');
    assert.equal(mis.politica.aviso, 'Ya contratamos el bus');

    // Cumplida la fecha de la primera cuota, avisa una sola vez a quien no llegó.
    await comoDueno();
    await q(`UPDATE peregrinaciones.cuotas SET fecha_limite = $2::date WHERE id_viaje = $1 AND orden = 1`, [v.id, dia(-1)]);
    await sinSesion();
    const avisos = (await q('SELECT peregrinaciones.f_avisos_cuotas() a'))[0].a.filter((x) => x.viaje === 'Peregrinación a Copacabana');
    assert.equal(avisos.length, 1);
    assert.equal(avisos[0].participantes[0].correo, 'ana.mamani@correo.bo');
    assert.equal(Number(avisos[0].participantes[0].falta), 350);
    assert.equal((await q('SELECT peregrinaciones.f_avisos_cuotas() a'))[0].a.filter((x) => x.viaje === 'Peregrinación a Copacabana').length, 0, 'no repite el aviso');
  });

  it('suspende el viaje por un cobro impago y la empresa confirma, rechaza, prorroga o acuerda un pago único', async () => {
    await comoApp(responsable, mov);
    const v = await abierto();
    const eq = await llamar('peregrinaciones.p_gestion_equipo', { transaccion: 'AGREGAR_EQUIPO', id_viaje: v.id, funcion: 'COORDINADOR', id_delegacion: v.delegaciones[1].id,
      correo: 'coord.sus@prueba.bo', nombres: 'Rosa', apellidos: 'Flores', password_hash: 'x' });
    assert.equal(eq.correcto, true, eq.notificacion);
    const coord = await idPorCorreo('coord.sus@prueba.bo');
    await comoDueno();
    const [{ id_cargo: cargo }] = await q(`INSERT INTO peregrinaciones.cargos (id_viaje, mes, participantes, organizadores, detalle, monto, estado, transaccion, fecha_creado)
      VALUES ($1, date_trunc('month', current_date - 40)::date, 10, 1, '{}', 60, 'PENDIENTE', 'GENERAR_CARGO', now() - interval '16 days') RETURNING id_cargo`, [v.id]);
    const [{ id_cuenta_cobro: cc }] = await q(`INSERT INTO empresa.cuentas_cobro (banco, titular, numero, estado) VALUES ('BNB', 'Párroco Control', '123456', 'ACTIVA') RETURNING id_cuenta_cobro`);
    const sus = async () => (await q('SELECT peregrinaciones.f_suspension($1) s', [v.id]))[0].s;
    assert.equal(await sus(), 'TEMPORAL');
    await comoApp(responsable, mov);
    assert.match((await editar(v.id, 'DATOS', { titulo: 'Otro nombre', objetivo: 'x', id_moneda: moneda, fecha_salida: dia(30), fecha_regreso: dia(34) })).notificacion, /suspendido/);
    await anonimo();
    assert.equal((await q('SELECT peregrinaciones.f_viaje_publico($1) d', [v.codigo]))[0].d.abierta, false, 'suspendido no recibe inscripciones');

    await comoDueno();
    await q(`UPDATE peregrinaciones.cargos SET fecha_creado = now() - interval '31 days' WHERE id_cargo = $1`, [cargo]);
    await comoApp(coord, mov);
    assert.equal(await detalle(v.id), null, 'en la suspensión definitiva el equipo no entra');
    await comoApp(responsable, mov);
    const d = await detalle(v.id);
    assert.equal(d.suspension, 'DEFINITIVA');
    assert.equal(d.servicio.cargos[0].estado, 'PENDIENTE', 'quien maneja todos ve el cobro para pagarlo');
    const env = (x) => llamar('peregrinaciones.p_gestion_servicio', { transaccion: 'ENVIAR_PAGO_SERVICIO', id: cargo, id_cuenta_cobro: cc, ...x });
    assert.match((await env({})).notificacion, /comprobante/);
    assert.equal((await env({ comprobante_archivo: 'c.pdf', comprobante_tipo: 'application/pdf' })).correcto, true);
    assert.equal(await sus(), null, 'con el pago enviado ya no se suspende');

    await comoApp(admin, null);
    const svc = (x) => llamar('peregrinaciones.p_gestion_servicio', x);
    assert.equal((await svc({ transaccion: 'RECHAZAR_PAGO_SERVICIO', id: cargo, motivo: 'El monto no coincide' })).correcto, true);
    assert.equal(await sus(), 'DEFINITIVA');
    assert.match((await svc({ transaccion: 'PRORROGAR_SERVICIO', id_viaje: v.id, dias: '200', motivo: 'Lo pidió el movimiento' })).notificacion, /1 a 180/);
    assert.equal((await svc({ transaccion: 'PRORROGAR_SERVICIO', id_viaje: v.id, dias: '10', motivo: 'Lo pidió el movimiento' })).correcto, true);
    assert.equal(await sus(), null);
    const cob = (await q('SELECT peregrinaciones.f_cobros_empresa() d'))[0].d;
    assert.ok(cob.viajes.some((x) => x.id === v.id && x.prorroga_hasta));
    // Pago único: reemplaza los cobros pendientes y ya no se generan mensuales.
    assert.equal((await svc({ transaccion: 'PAGO_UNICO', id_viaje: v.id, monto: '500', motivo: 'Acuerdo por el jubileo' })).correcto, true);
    assert.equal((await svc({ transaccion: 'PAGO_UNICO', id_viaje: v.id, monto: '400', motivo: 'Otro acuerdo' })).correcto, false);
    await comoDueno();
    assert.deepEqual((await q(`SELECT tipo, estado FROM peregrinaciones.cargos WHERE id_viaje = $1 ORDER BY id_cargo`, [v.id])).map((x) => `${x.tipo}:${x.estado}`), ['MENSUAL:ANULADO', 'UNICO:PENDIENTE']);
    await q(`UPDATE peregrinaciones.viajes SET servicio_desde = current_date - 70 WHERE id_viaje = $1`, [v.id]);
    await q('SELECT peregrinaciones.f_generar_cargos()');
    assert.equal((await q(`SELECT count(*)::int n FROM peregrinaciones.cargos WHERE id_viaje = $1`, [v.id]))[0].n, 2);
  });

  it('en una parroquia con Contabilidad, el dinero del viaje entra con su centro de costo', async () => {
    await comoDueno();
    const contable = (await q(`SELECT pastoral.f_tiene_modulo($1, 'CONTABILIDAD') x`, [p]))[0].x;
    if (!contable) await q(`UPDATE empresa.suscripciones s SET modulos = array_append(s.modulos, (SELECT id_portal_modulo FROM empresa.portal_modulos WHERE codigo = 'CONTABILIDAD'))
      FROM parroquia.parroquias pa WHERE pa.id_suscripcion = s.id_suscripcion AND pa.id_parroquia = $1`, [p]);
    assert.equal((await q(`SELECT pastoral.f_tiene_modulo($1, 'CONTABILIDAD') x`, [p]))[0].x, true);
    const [{ id_cuenta: bancoParroquia }] = await q(`INSERT INTO contabilidad.cuentas (id_parroquia, tipo, nombre, banco, numero, saldo_inicial, fecha_saldo, estado, transaccion)
      VALUES ($1, parametricas.f_clasificador_id('TIPO_CUENTA', 'BANCO'), 'BNB parroquia', 'BNB', '555', 0, date_trunc('month', current_date)::date, 'ACTIVA', 'CREAR_CUENTA') RETURNING id_cuenta`, [p]);
    await comoApp(parroco, p);
    const v = await abierto();
    assert.match((await cuenta({ id_viaje: v.id, tipo: 'BANCO', id_moneda: moneda, nombre: 'Escrita', banco: 'X', numero: '12345', titular: 'Parroquia' })).notificacion, /Contabilidad/,
      'en bolivianos, la cuenta de banco se elige de Contabilidad');
    const banco = await cuenta({ id_viaje: v.id, tipo: 'BANCO', id_moneda: moneda, id_cuenta_contable: bancoParroquia });
    assert.equal(banco.correcto, true, banco.notificacion);
    const caja = (await cuenta({ id_viaje: v.id, tipo: 'EFECTIVO', id_moneda: moneda })).datoadicional;
    const i = await inscribir(v, { documento: '9988776', correo: 'paga.parroquia@correo.bo' });
    await comoApp(parroco, p);
    assert.equal((await pago({ transaccion: 'REGISTRAR_PAGO_VIAJE', id_inscripcion: i.id_inscripcion, id_cuenta: banco.datoadicional, monto: '400', fecha: dia(0) })).correcto, true);
    assert.equal((await mover({ id_viaje: v.id, tipo: 'TRASPASO', id_cuenta: banco.datoadicional, id_cuenta_destino: caja, monto: '100', descripcion: 'Retiro para gastos' })).correcto, true);
    await comoDueno();
    const movs = await q(`SELECT m.tipo, m.monto, k.codigo, m.id_centro IS NOT NULL AS centro FROM contabilidad.movimientos m LEFT JOIN contabilidad.categorias k ON k.id_categoria = m.id_categoria
      WHERE m.origen = 'VIAJE' AND m.id_parroquia = $1 AND m.estado = 'REGISTRADO' ORDER BY m.id_movimiento`, [p]);
    assert.deepEqual(movs.map((x) => [x.tipo, Number(x.monto), x.codigo, x.centro]), [['INGRESO', 400, 'PEREGRINACIONES', true], ['TRANSFERENCIA', 100, null, true]]);
    // Al anular el pago se anula también en Contabilidad.
    await comoApp(parroco, p);
    const [{ id_pago }] = (await finanzas(v.id)).pagos.map((x) => ({ id_pago: x.id }));
    assert.equal((await pago({ transaccion: 'ANULAR_PAGO_VIAJE', id: id_pago, motivo: 'Se registró dos veces' })).correcto, true);
    await comoDueno();
    assert.equal((await q(`SELECT count(*)::int n FROM contabilidad.movimientos WHERE origen = 'VIAJE' AND id_parroquia = $1 AND estado = 'REGISTRADO' AND tipo = 'INGRESO'`, [p]))[0].n, 0);
  });

  // ---------------------------------------------------------------- etapa 3: preparación
  it('pide documentos según la persona, guarda la ficha médica cifrada y controla reuniones', async () => {
    await comoApp(responsable, mov);
    const v = await abierto();
    const a = await inscribir(v, { documento: '1231231', correo: 'adulta@correo.bo' });
    await comoApp(responsable, mov);
    const b = await inscribir(v, { nombres: 'Lucas', documento: '3213213', fecha_nacimiento: '2015-02-01', correo: 'menor@correo.bo' });
    await comoApp(responsable, mov);
    const eq = await llamar('peregrinaciones.p_gestion_equipo', { transaccion: 'AGREGAR_EQUIPO', id_viaje: v.id, funcion: 'COORDINADOR', id_delegacion: v.delegaciones[1].id,
      correo: 'coord.prep@prueba.bo', nombres: 'Eva', apellidos: 'Coordina', password_hash: 'x' });
    assert.equal(eq.correcto, true, eq.notificacion);
    const coord = await idPorCorreo('coord.prep@prueba.bo');
    const prep = async () => (await q('SELECT peregrinaciones.f_preparacion($1) d', [v.id]))[0].d;
    const conf = (parte, d) => llamar('peregrinaciones.p_gestion_preparacion', { transaccion: 'CONFIGURAR_PREPARACION', id: v.id, parte, ...d });

    // Documentos: a todos, a menores, si hay destino en el exterior y a elegidos.
    assert.match((await conf('DOCUMENTOS', { requisitos: [{ nombre: 'Carnet', aplica: 'TODOS', fecha_limite: dia(-1) }] })).notificacion, /va de hoy/);
    const r = await conf('DOCUMENTOS', { requisitos: [
      { nombre: 'Carnet de identidad', explicacion: 'Vigente', aplica: 'TODOS', pide_vencimiento: true, fecha_limite: dia(5) },
      { nombre: 'Permiso de viaje de menores', explicacion: 'Se tramita en la Defensoría', aplica: 'MENORES' },
      { nombre: 'Pasaporte', aplica: 'EXTERIOR' },
      { nombre: 'Certificado médico', aplica: 'ELEGIDOS', inscritos: [b.id_inscripcion] }] });
    assert.equal(r.correcto, true, r.notificacion);
    let d = await prep();
    const docs = (i) => d.inscritos.find((x) => x.id === i).documentos.length;
    assert.equal(docs(a.id_inscripcion), 1, 'a la adulta sólo el carnet: el viaje no sale del país');
    assert.equal(docs(b.id_inscripcion), 3, 'al menor, carnet, permiso y certificado');
    const [carnet, permiso] = d.requisitos.map((x) => x.id);

    const subir = (x) => llamar('peregrinaciones.p_gestion_entrega', { transaccion: 'SUBIR_DOCUMENTO', id_inscripcion: a.id_inscripcion, archivo: 'c.pdf', tipo_archivo: 'application/pdf', ...x });
    await comoApp(a.id_usuario, mov);
    assert.match((await subir({ id_requisito: carnet })).notificacion, /vencimiento/);
    assert.match((await subir({ id_requisito: carnet, vencimiento: dia(-1) })).notificacion, /vencido/);
    assert.match((await subir({ id_requisito: permiso, vencimiento: dia(100) })).notificacion, /no se le pide/);
    const s1 = await subir({ id_requisito: carnet, vencimiento: dia(31) });
    assert.match(s1.notificacion, /antes del regreso/);
    await comoApp(responsable, mov);
    assert.match((await llamar('peregrinaciones.p_gestion_entrega', { transaccion: 'RECHAZAR_DOCUMENTO', id: s1.datoadicional })).notificacion, /motivo/);
    assert.equal((await llamar('peregrinaciones.p_gestion_entrega', { transaccion: 'APROBAR_DOCUMENTO', id: s1.datoadicional })).correcto, true);

    // Cumplida la fecha límite, avisa quién no entregó (no bloquea).
    await comoDueno();
    await q('UPDATE peregrinaciones.requisitos SET fecha_limite = $2::date WHERE id_requisito = $1', [carnet, dia(-1)]);
    await sinSesion();
    const av = (await q('SELECT peregrinaciones.f_avisos_documentos() a'))[0].a.filter((x) => x.viaje === 'Peregrinación a Copacabana');
    assert.deepEqual(av.map((x) => x.participantes.map((y) => y.nombre)), [['Lucas Mamani Rojas']]);
    assert.equal((await q('SELECT peregrinaciones.f_avisos_documentos() a'))[0].a.filter((x) => x.viaje === 'Peregrinación a Copacabana').length, 0, 'avisa una sola vez');

    // Ficha médica: de la cuenta, cifrada, la ve el organizador pero no un coordinador de otra delegación.
    const grupo = (await q(`SELECT id FROM parametricas.f_clasificador('GRUPO_SANGUINEO') WHERE codigo = 'O_POS'`))[0].id;
    const madre = (await q(`SELECT id FROM parametricas.f_clasificador('PARENTESCO') WHERE codigo = 'MADRE'`))[0].id;
    const ficha = (x) => llamar('peregrinaciones.p_gestion_ficha', { transaccion: 'GUARDAR_FICHA', grupo_sanguineo: grupo, alergias: 'Penicilina', ...x });
    const contacto = { nombre: 'Rosa Rojas', parentesco: madre, celular: '71112233' };
    await comoApp(a.id_usuario, mov);
    assert.match((await ficha({ contactos: [contacto, contacto, contacto, contacto] })).notificacion, /hasta 3/);
    assert.match((await ficha({ contactos: [{ ...contacto, celular: '123' }] })).notificacion, /celular/);
    assert.match((await ficha({ contactos: [contacto] })).notificacion, /otros viajes/);
    await comoDueno();
    const [{ cif }] = await q('SELECT encode(datos_cif, \'escape\') cif FROM peregrinaciones.fichas WHERE id_usuario = $1', [a.id_usuario]);
    assert.ok(!cif.includes('Penicilina'), 'la ficha se guarda cifrada');
    await comoApp(responsable, mov);
    const fi = (await q('SELECT peregrinaciones.f_ficha_inscrito($1) d', [a.id_inscripcion]))[0].d;
    assert.equal(fi.ficha.alergias, 'Penicilina');
    assert.equal(fi.ficha.grupo_sanguineo_nombre, 'O+');
    assert.equal(fi.ficha.contactos[0].parentesco_nombre, 'Madre');
    await comoApp(coord, mov);
    assert.equal((await q('SELECT peregrinaciones.f_ficha_inscrito($1) d', [a.id_inscripcion]))[0].d, null, 'otro coordinador no ve la ficha');

    // Preguntas propias del viaje.
    await comoApp(responsable, mov);
    assert.equal((await conf('PREGUNTAS', { preguntas: [{ texto: 'Talla de polera', tipo: 'OPCION', opciones: ['S', 'M', 'L'], obligatoria: true }] })).correcto, true);
    const [pr] = (await prep()).preguntas;
    await comoApp(a.id_usuario, mov);
    const resp = (x) => llamar('peregrinaciones.p_gestion_ficha', { transaccion: 'GUARDAR_RESPUESTAS', id_inscripcion: a.id_inscripcion, respuestas: x });
    assert.match((await resp({})).notificacion, /Responda/);
    assert.match((await resp({ [pr.id]: 'XL' })).notificacion, /Elija una opción/);
    assert.equal((await resp({ [pr.id]: 'M' })).correcto, true);

    // Reuniones: del viaje con asistencia; el coordinador sólo convoca a su delegación.
    await comoApp(responsable, mov);
    const reunion = (x) => llamar('peregrinaciones.p_gestion_reunion', { transaccion: 'CREAR_REUNION', id_viaje: v.id, titulo: 'Reunión informativa', modalidad: 'VIRTUAL', fecha: dia(3), ...x });
    assert.match((await reunion({ fecha: dia(40) })).notificacion, /hasta el regreso/);
    assert.match((await reunion({ enlace: 'zoom.us/j/1' })).notificacion, /https/);
    const re = await reunion({ enlace: 'https://meet.example.org/abc', controla_asistencia: true, hora_inicio: '19:00', hora_fin: '20:00' });
    assert.equal(re.codigoresultado, 201, re.notificacion);
    assert.ok((await q('SELECT peregrinaciones.f_aviso_reunion($1) a', [re.datoadicional]))[0].a.destinos.includes('adulta@correo.bo'), 'se avisa a los participantes');
    await comoApp(a.id_usuario, mov);
    const marcar = () => llamar('peregrinaciones.p_marcar_asistencia', { transaccion: 'MARCAR_ASISTENCIA', id: re.datoadicional, propia: true });
    assert.match((await marcar()).notificacion, /día de la reunión/);
    await comoDueno();
    await q('UPDATE peregrinaciones.reuniones SET fecha = current_date WHERE id_reunion = $1', [re.datoadicional]);
    await comoApp(a.id_usuario, mov);
    assert.equal((await marcar()).correcto, true);
    await comoApp(responsable, mov);
    assert.equal((await llamar('peregrinaciones.p_marcar_asistencia', { transaccion: 'MARCAR_ASISTENCIA', id: re.datoadicional, lista: [{ id_inscripcion: b.id_inscripcion, presente: false }] })).correcto, true);
    assert.equal((await llamar('peregrinaciones.p_gestion_reunion', { transaccion: 'REGISTRAR_ACUERDOS', id: re.datoadicional, acuerdos: 'Llevar abrigo' })).correcto, true);
    d = await prep();
    assert.equal(d.reuniones[0].presentes, 1);
    assert.equal(d.reuniones[0].estado, 'REALIZADA');
    await comoApp(a.id_usuario, mov);
    const mi = (await q('SELECT peregrinaciones.f_mi_preparacion() d'))[0].d[0];
    assert.equal(mi.reuniones[0].acuerdos, 'Llevar abrigo');
    assert.equal(mi.reuniones[0].presente, true);
    assert.equal(mi.documentos[0].estado, 'APROBADO');
    assert.equal(mi.respuestas[pr.id], 'M');
    await comoDueno();
    await q("UPDATE peregrinaciones.viajes SET fecha_creado = now() - interval '10 days' WHERE id_viaje = $1", [v.id]);
    await comoApp(coord, mov);
    assert.equal((await reunion({ alcance: 'DELEGACION', id_delegacion: v.delegaciones[0].id })).correcto, false, 'no convoca a otra delegación');
    assert.equal((await reunion({ alcance: 'DELEGACION', id_delegacion: v.delegaciones[1].id, fecha: dia(-1) })).notificacion, 'Reunión registrada: anote sus acuerdos', 'una reunión pasada se registra para anotar acuerdos');
  });

  // ---------------------------------------------------------------- etapa 4: apoyos
  it('abona ayudas con tope, becas, fondo común y actividades repartidas; el reembolso sólo devuelve lo propio', async () => {
    await comoApp(responsable, mov);
    const v = await abierto();
    const apoyos = (d) => llamar('peregrinaciones.p_gestion_apoyos', { transaccion: 'CONFIGURAR_APOYOS', id: v.id, ...d });
    assert.match((await apoyos({ ayuda_publica: true })).notificacion, /cuenta de banco/);
    const banco = (await cuenta({ id_viaje: v.id, tipo: 'BANCO', id_moneda: moneda, nombre: 'Banco', banco: 'BNB', numero: '1000200030', titular: 'Renovación' })).datoadicional;
    assert.equal((await apoyos({ ayuda_publica: true, becas_publica: true, tope_ayuda: '500' })).correcto, true);
    const a = await inscribir(v, { documento: '5556667', correo: 'ayudada@correo.bo' });
    await comoApp(responsable, mov);
    const b = await inscribir(v, { nombres: 'Beto', documento: '5556668', correo: 'becado@correo.bo' });
    const cuentaDe = async (i) => (await q('SELECT peregrinaciones.f_cuenta_inscrito($1) c', [i]))[0].c;
    const apoyosDe = async () => (await q('SELECT peregrinaciones.f_apoyos($1) d', [v.id]))[0].d;

    // Ayuda: el donante da el código y su correo; el aporte se abona hasta el tope y el resto queda como excedente.
    await anonimo();
    const ini = (cod) => q('SELECT peregrinaciones.f_iniciar_ayuda($1, $2, $3, null) r', [v.codigo, cod, 'donante@correo.bo']);
    await falla(() => ini('NOEXISTE'), /No encontramos/);
    const [{ r: inicio }] = await ini(a.codigo);
    assert.equal(inicio.participante, 'Ana Mamani Rojas');
    const pub = (await q('SELECT peregrinaciones.f_aporte_publico($1) d', [inicio.token]))[0].d;
    assert.equal(Number(pub.cupo), 500);
    await falla(() => q('SELECT peregrinaciones.f_enviar_ayuda($1, $2) r', [inicio.token, { nombre: 'Tía Rosa', id_cuenta: banco, monto: '700' }]), /comprobante/);
    const env = (await q('SELECT peregrinaciones.f_enviar_ayuda($1, $2) r', [inicio.token, { nombre: 'Tía Rosa', anonimo: true, id_cuenta: banco, monto: '700', archivo: 'x.png', tipo: 'image/png' }]))[0].r;
    assert.equal(env.correo_participante, 'ayudada@correo.bo');
    await comoApp(responsable, mov);
    let ap = await apoyosDe();
    const aporte = ap.aportes.find((x) => x.destino === 'AYUDA');
    assert.equal(aporte.donante, 'Tía Rosa', 'el equipo ve el nombre aunque sea anónimo');
    assert.match((await llamar('peregrinaciones.p_gestion_aporte', { transaccion: 'CONFIRMAR_APORTE', id: aporte.id })).notificacion, /quedan 200/);
    let c = await cuentaDe(a.id_inscripcion);
    assert.deepEqual([Number(c.neto), Number(c.abonos), Number(c.propio)], [500, 500, 0]);
    await comoApp(a.id_usuario, mov);
    assert.equal((await q('SELECT peregrinaciones.f_mis_pagos() d'))[0].d[0].abonos[0].donante, 'Anónimo', 'el participante no ve a quien pidió quedar anónimo');
    await comoApp(responsable, mov);
    assert.equal((await llamar('peregrinaciones.p_gestion_aporte', { transaccion: 'RESOLVER_EXCEDENTE', id: aporte.id, destino: 'BECAS' })).correcto, true);

    // Becas desde la página: sólo se publica el total.
    await anonimo();
    await q('SELECT peregrinaciones.f_donar_becas($1, $2, null)', [v.codigo, { nombre: 'Parroquia vecina', correo: 'vecina@correo.bo', id_cuenta: banco, monto: '300', archivo: 'y.pdf', tipo: 'application/pdf' }]);
    await comoApp(responsable, mov);
    const beca = (await apoyosDe()).aportes.find((x) => x.destino === 'BECAS');
    assert.equal((await llamar('peregrinaciones.p_gestion_aporte', { transaccion: 'CONFIRMAR_APORTE', id: beca.id })).correcto, true);
    ap = await apoyosDe();
    assert.equal(Number(ap.fondos.BECAS), 500);
    await anonimo();
    assert.equal(Number((await q('SELECT peregrinaciones.f_viaje_publico($1) d', [v.codigo]))[0].d.apoyos.becas_reunido), 500);
    await comoApp(responsable, mov);
    const asignar = (monto) => llamar('peregrinaciones.p_gestion_fondo', { transaccion: 'ASIGNAR_FONDO', fondo: 'BECAS', id_inscripcion: b.id_inscripcion, monto });
    assert.match((await asignar('600')).notificacion, /sólo tiene 500/);
    assert.equal((await asignar('400')).correcto, true);
    assert.equal(Number((await cuentaDe(b.id_inscripcion)).saldo), 800);

    // El reembolso sólo devuelve lo que la persona pagó.
    assert.match((await llamar('peregrinaciones.p_gestion_reembolso', { transaccion: 'REGISTRAR_REEMBOLSO', id_inscripcion: a.id_inscripcion, id_cuenta: banco, fecha: dia(0),
      monto_descontado: '100', motivo: 'Se retira' })).notificacion, /pagó/);

    // Actividad: la responsable declara, el organizador confirma y se reparte en partes iguales.
    const tipo = ap.tipos.find((x) => x.nombre === 'Venta de comida').id;
    const act = await llamar('peregrinaciones.p_gestion_actividad', { transaccion: 'CREAR_ACTIVIDAD', id_viaje: v.id, titulo: 'Venta de api', tipo, fecha: dia(0), reparto: 'IGUALES',
      miembros: [{ id_inscripcion: a.id_inscripcion, responsable: true }, { id_inscripcion: b.id_inscripcion }] });
    assert.equal(act.correcto, true, act.notificacion);
    const reg = (x) => llamar('peregrinaciones.p_gestion_registro', { id_actividad: act.datoadicional, fecha: dia(0), ...x });
    await comoApp(a.id_usuario, mov);
    const dec = await reg({ transaccion: 'DECLARAR_REGISTRO', tipo: 'INGRESO', monto: '300', descripcion: 'Venta del sábado' });
    assert.match(dec.notificacion, /Declarado/);
    await comoApp(b.id_usuario, mov);
    assert.equal((await reg({ transaccion: 'DECLARAR_REGISTRO', tipo: 'INGRESO', monto: '10', descripcion: 'Otra venta' })).correcto, false, 'sólo declaran los responsables');
    await comoApp(responsable, mov);
    const repartir = (x) => llamar('peregrinaciones.p_gestion_actividad', { transaccion: 'REPARTIR_ACTIVIDAD', id: act.datoadicional, ...x });
    assert.match((await repartir()).notificacion, /por confirmar/);
    assert.equal((await llamar('peregrinaciones.p_gestion_registro', { transaccion: 'CONFIRMAR_REGISTRO', id: dec.datoadicional, id_cuenta: banco })).correcto, true);
    assert.equal((await reg({ transaccion: 'REGISTRAR_DIRECTO', tipo: 'GASTO', monto: '50', descripcion: 'Insumos', id_cuenta: banco })).correcto, true);
    assert.equal((await repartir()).notificacion, 'Actividad repartida');
    assert.equal(Number((await cuentaDe(a.id_inscripcion)).abonos), 625);
    assert.equal(Number((await cuentaDe(b.id_inscripcion)).abonos), 525);

    // Anular la ayuda la devuelve como excedente por decidir.
    const ab = (await apoyosDe()).inscritos.find((x) => x.id === a.id_inscripcion).abonos.find((x) => x.origen === 'AYUDA');
    assert.equal((await llamar('peregrinaciones.p_gestion_fondo', { transaccion: 'ANULAR_ABONO', id_abono: ab.id, motivo: 'Se retiró del viaje' })).correcto, true);
    const ap2 = (await apoyosDe()).aportes.find((x) => x.id === aporte.id);
    assert.deepEqual([Number(ap2.excedente), ap2.excedente_destino], [700, 'PENDIENTE']);
  });

  // ---------------------------------------------------------------- etapa 5: logística
  // ---------------------------------------------------------------- venta de actividades
  it('vende entradas y rifas en la página del viaje: reserva, comprobante, ingreso a la actividad, control y sorteo', async () => {
    await comoApp(responsable, mov);
    const v = await abierto();
    const banco = (await cuenta({ id_viaje: v.id, tipo: 'BANCO', id_moneda: moneda, nombre: 'Banco', banco: 'BNB', numero: '1000200030', titular: 'Renovación' })).datoadicional;
    const a = await inscribir(v, { documento: '7776661', correo: 'vende@correo.bo' });
    await comoApp(responsable, mov);
    const tipo = (await q('SELECT peregrinaciones.f_apoyos($1) d', [v.id]))[0].d.tipos[0].id;
    const act = (await llamar('peregrinaciones.p_gestion_actividad', { transaccion: 'CREAR_ACTIVIDAD', id_viaje: v.id, titulo: 'Rifa pro viaje', tipo, fecha: dia(0), reparto: 'IGUALES',
      miembros: [{ id_inscripcion: a.id_inscripcion, responsable: true }] })).datoadicional;
    const oferta = (d) => llamar('peregrinaciones.p_gestion_oferta', { transaccion: 'CREAR_OFERTA_VIAJE', id_actividad: act, tipo: 'RIFA', nombre: 'Rifa de una canasta', precio: '10', cupo: '50', max_por_compra: '5',
      fecha_evento: dia(10), venta_desde: dia(0), venta_hasta: dia(10), horas_reserva: '24', modo_sorteo: 'AZAR', premios: ['Canasta', 'Torta'], ...d });
    // Límites de fechas: el evento no pasa del regreso; la venta abre desde la actividad y termina, como tarde, el día del evento.
    assert.match((await oferta({ fecha_evento: dia(60), venta_hasta: dia(60) })).notificacion, /regreso del viaje/);
    assert.match((await oferta({ venta_desde: dia(-3) })).notificacion, /abre desde/);
    assert.match((await oferta({ venta_hasta: dia(11) })).notificacion, /como tarde/);
    assert.match((await oferta({ modo_sorteo: '' })).notificacion, /cómo se sortea/);
    assert.match((await oferta({ premios: [] })).notificacion, /premios/);
    const rifa = (await oferta({})).datoadicional;
    const entrada = (await oferta({ tipo: 'ENTRADA', nombre: 'Kermesse', precio: '25', cupo: '3', premios: undefined, modo_sorteo: undefined })).datoadicional;
    const gratis = (await oferta({ tipo: 'ENTRADA', nombre: 'Charla', precio: '0', cupo: '3', premios: undefined, modo_sorteo: undefined })).datoadicional;
    const reservar = (d) => q('SELECT peregrinaciones.f_reservar_venta($1, $2, null) r', [v.codigo, { nombre: 'Rosa Quispe', telefono: '71112222', correo: 'rosa@correo.bo', id_cuenta: banco, ...d }]);
    const compra = async (c) => { await comoDueno(); return (await q('SELECT * FROM peregrinaciones.oferta_compras WHERE codigo = $1', [c]))[0]; };

    // Sin QR no hay cuenta para pagar.
    await anonimo();
    assert.match((await reservar({ id_oferta: rifa, numeros: [1] }))[0].r.mensaje, /cuenta/);
    await comoDueno();
    await q(`UPDATE peregrinaciones.cuentas SET qr_archivo = 'q.png', qr_tipo = 'image/png' WHERE id_cuenta = $1`, [banco]);
    await anonimo();
    const pub = (await q('SELECT peregrinaciones.f_viaje_publico($1) d', [v.codigo]))[0].d.ventas;
    assert.equal(pub.ofertas.length, 3);
    assert.equal(pub.cuentas[0].id, banco);
    assert.equal(JSON.stringify(pub).includes('Rosa'), false);

    // Reserva: aparta los números y guarda el nombre cifrado.
    const r1 = (await reservar({ id_oferta: rifa, numeros: [1, 2] }))[0].r;
    assert.equal(r1.correcto, true, r1.mensaje);
    assert.deepEqual([r1.aviso.nombre, Number(r1.aviso.monto), r1.aviso.estado, r1.aviso.moneda.length > 0], ['Rosa Quispe', 20, 'RESERVADA', true]);
    assert.ok(r1.aviso.enlace.startsWith(`/peregrinacion/${v.codigo}/compra/`));
    await falla(() => reservar({ id_oferta: rifa, numeros: [2, 3] }), /Ya no están libres: 2/);
    await falla(() => reservar({ id_oferta: rifa, numeros: [1, 2, 3, 4, 5, 6] }), /Ya no están libres|hasta 5/);
    // Una reserva vencida libera los números.
    const r2 = (await reservar({ id_oferta: rifa, numeros: [7] }))[0].r;
    await comoDueno();
    await q(`UPDATE peregrinaciones.oferta_compras SET reserva_hasta = now() - interval '1 minute' WHERE codigo = $1`, [r2.aviso.codigo]);
    await anonimo();
    assert.equal((await q('SELECT peregrinaciones.f_compra_publica($1) d', [r2.aviso.codigo]))[0].d.estado, 'VENCIDA');
    assert.equal((await reservar({ id_oferta: rifa, numeros: [7] }))[0].r.correcto, true);

    // Comprobante, y no se cierra la actividad mientras haya por revisar.
    assert.equal((await q('SELECT peregrinaciones.f_comprobante_compra($1, $2, $3) r', [r1.aviso.codigo, 'c.pdf', 'application/pdf']))[0].r.aviso.estado, 'ENVIADA');
    await comoApp(responsable, mov);
    assert.match((await llamar('peregrinaciones.p_gestion_actividad', { transaccion: 'REPARTIR_ACTIVIDAD', id: act })).notificacion, /por revisar/);
    const venta = (d) => llamar('peregrinaciones.p_gestion_venta', d);
    const total = async () => Number((await q(`SELECT peregrinaciones.f_actividad_total($1, 'INGRESO') t`, [act]))[0].t);
    const saldo = async () => Number((await q('SELECT peregrinaciones.f_saldo_cuenta($1) s', [banco]))[0].s);
    const k1 = await compra(r1.aviso.codigo);
    await comoApp(responsable, mov);
    assert.equal(await total(), 0, 'hasta confirmar no es ingreso');
    assert.equal((await venta({ id: k1.id_compra, transaccion: 'CONFIRMAR_COMPRA_VIAJE' })).correcto, true);
    assert.equal(await total(), 20);
    assert.equal(await saldo(), 20);
    const t = (await q('SELECT peregrinaciones.f_tickets_venta($1) t', [r1.aviso.codigo]))[0].t;
    assert.deepEqual([t.ruta_ticket, t.tickets.map((x) => x.numero), t.nombre], ['tv', [1, 2], 'Rosa Quispe']);

    // Rechazar libera; anular revierte el ingreso.
    await anonimo();
    const r3 = (await reservar({ id_oferta: rifa, numeros: [9] }))[0].r;
    await q('SELECT peregrinaciones.f_comprobante_compra($1, $2, $3)', [r3.aviso.codigo, 'd.pdf', 'application/pdf']);
    const k3 = await compra(r3.aviso.codigo);
    await comoApp(responsable, mov);
    assert.match((await venta({ id: k3.id_compra, transaccion: 'RECHAZAR_COMPRA_VIAJE', motivo: 'No' })).notificacion, /motivo/);
    assert.equal((await venta({ id: k3.id_compra, transaccion: 'RECHAZAR_COMPRA_VIAJE', motivo: 'El comprobante no se lee' })).correcto, true);
    assert.ok(!(await q('SELECT peregrinaciones.f_ocupados_venta($1) o', [rifa]))[0].o.includes(9));
    const loc = await venta({ transaccion: 'VENDER_LOCAL_VIAJE', id_oferta: rifa, nombre: 'Juan Paz', numeros: [9], id_cuenta: banco });
    assert.equal(loc.correcto, true, loc.notificacion);
    assert.equal(await total(), 30);
    assert.equal((await venta({ id: loc.datoadicional, transaccion: 'ANULAR_COMPRA_VIAJE', motivo: 'Se equivocó de rifa' })).correcto, true);
    assert.equal(await total(), 20);
    assert.equal(await saldo(), 20);

    // Entrada: cantidad y control de una sola vez; también lo controla la responsable de la actividad.
    await anonimo();
    await falla(() => reservar({ id_oferta: entrada, cantidad: '4' }), /Quedan 3/);
    assert.equal((await reservar({ id_oferta: gratis, cantidad: '1', id_cuenta: null }))[0].r.aviso.estado, 'CONFIRMADA', 'lo gratis se confirma solo');
    await comoApp(responsable, mov);
    const lv = await venta({ transaccion: 'VENDER_LOCAL_VIAJE', id_oferta: entrada, nombre: 'Ana Rojas', cantidad: '1', id_cuenta: banco });
    assert.equal(lv.correcto, true, lv.notificacion);
    await comoDueno();
    const [{ codigo }] = await q('SELECT codigo FROM peregrinaciones.oferta_tickets WHERE id_compra = $1', [lv.datoadicional]);
    await comoApp(a.id_usuario, mov);
    assert.equal((await q('SELECT peregrinaciones.f_ticket($1) d', [codigo]))[0].d.valido, true);
    assert.equal((await llamar('peregrinaciones.p_usar_ticket', { codigo })).correcto, true);
    assert.match((await llamar('peregrinaciones.p_usar_ticket', { codigo })).notificacion, /ya se usó/);
    assert.equal((await q('SELECT peregrinaciones.f_ventas_actividad($1) d', [act]))[0].d.puede_crear, false, 'la responsable ve pero no gestiona');
    assert.equal((await venta({ transaccion: 'VENDER_LOCAL_VIAJE', id_oferta: entrada, nombre: 'Ana Rojas', cantidad: '1', id_cuenta: banco })).correcto, false);

    // Sorteo al azar: desde el día del sorteo, entre lo confirmado y una sola vez.
    await comoApp(responsable, mov);
    const sortear = () => llamar('peregrinaciones.p_gestion_oferta', { id: rifa, transaccion: 'SORTEAR_OFERTA_VIAJE' });
    assert.match((await sortear()).notificacion, /sólo desde ese día/);
    await comoDueno();
    await q('UPDATE peregrinaciones.ofertas SET fecha_evento = current_date, venta_hasta = current_date WHERE id_oferta = $1', [rifa]);
    await q(`UPDATE peregrinaciones.oferta_compras SET reserva_hasta = now() - interval '1 minute' WHERE id_oferta = $1 AND estado = 'RESERVADA'`, [rifa]);
    await comoApp(responsable, mov);
    assert.match((await llamar('peregrinaciones.p_gestion_oferta', { id: rifa, transaccion: 'GANADORES_OFERTA_VIAJE', ganadores: [] })).notificacion, /al azar/);
    const so = await sortear();
    assert.equal(so.correcto, true, so.notificacion);
    await comoDueno();
    const gan = (await q('SELECT numero_ganador n FROM peregrinaciones.oferta_premios WHERE id_oferta = $1 ORDER BY orden', [rifa])).map((x) => x.n);
    assert.equal(gan.length, 2);
    assert.ok(gan.every((x) => [1, 2].includes(x)) && gan[0] !== gan[1], `sólo números confirmados y distintos: ${gan}`);
    await comoApp(responsable, mov);
    assert.equal((await sortear()).correcto, false, 'una sola vez');
    assert.equal((await q('SELECT peregrinaciones.f_avisos_ganadores($1) d', [rifa]))[0].d.length, 2);
    await anonimo();
    assert.ok((await q('SELECT peregrinaciones.f_viaje_publico($1) d', [v.codigo]))[0].d.ventas.ofertas.find((o) => o.id === rifa).premios[0].numero_ganador, 'la página muestra los ganadores');

    // Sorteo a mano: sólo números vendidos.
    await comoApp(responsable, mov);
    const manual = (await oferta({ nombre: 'Rifa a mano', modo_sorteo: 'MANUAL', premios: ['Radio'] })).datoadicional;
    await venta({ transaccion: 'VENDER_LOCAL_VIAJE', id_oferta: manual, nombre: 'Luz Mamani', numeros: [4], id_cuenta: banco });
    await comoDueno();
    await q('UPDATE peregrinaciones.ofertas SET fecha_evento = current_date, venta_hasta = current_date WHERE id_oferta = $1', [manual]);
    const [{ id: premio }] = await q('SELECT id_premio id FROM peregrinaciones.oferta_premios WHERE id_oferta = $1', [manual]);
    await comoApp(responsable, mov);
    const ganadores = (numero) => llamar('peregrinaciones.p_gestion_oferta', { id: manual, transaccion: 'GANADORES_OFERTA_VIAJE', ganadores: [{ id_premio: premio, numero }] });
    await falla(() => ganadores('8'), /No se vendieron/);
    assert.match((await llamar('peregrinaciones.p_gestion_oferta', { id: manual, transaccion: 'SORTEAR_OFERTA_VIAJE' })).notificacion, /a mano/);
    assert.equal((await ganadores('4')).correcto, true);

    // Lo vendido cuenta para el reparto de la actividad.
    const antes = await total();
    assert.ok(antes > 0);
    const rep = await llamar('peregrinaciones.p_gestion_actividad', { transaccion: 'REPARTIR_ACTIVIDAD', id: act });
    assert.equal(rep.correcto, true, rep.notificacion);
    await comoDueno();
    assert.equal(Number((await q(`SELECT COALESCE(sum(monto), 0) m FROM peregrinaciones.abonos WHERE id_inscripcion = $1 AND origen = 'ACTIVIDAD'`, [a.id_inscripcion]))[0].m), antes);
    assert.equal((await q(`SELECT count(*)::int n FROM peregrinaciones.ofertas WHERE id_actividad = $1 AND estado = 'ACTIVA'`, [act]))[0].n, 0, 'al cerrar la actividad termina la venta');
  });

  it('carga transporte y hospedaje, arma grupos con coordinador, pasa lista, confirma encargos y arma lo de sin conexión', async () => {
    await comoApp(responsable, mov);
    const v = await abierto();
    const a = await inscribir(v, { documento: '6661111', correo: 'coordina.grupo@correo.bo' });
    await comoApp(responsable, mov);
    const b = await inscribir(v, { nombres: 'Beto', documento: '6662222', correo: 'miembro.grupo@correo.bo' });
    await comoApp(responsable, mov);
    const c2 = await inscribir(v, { nombres: 'Carla', documento: '6663333', correo: 'otra.grupo@correo.bo', id_delegacion: v.delegaciones[1].id });
    await comoApp(responsable, mov);
    const ag = await llamar('peregrinaciones.p_gestion_equipo', { transaccion: 'AGREGAR_EQUIPO', id_viaje: v.id, funcion: 'AGENCIA', correo: 'agencia.log@prueba.bo', nombres: 'Tours', apellidos: 'Andes', password_hash: 'x' });
    assert.equal(ag.correcto, true, ag.notificacion);
    const agencia = await idPorCorreo('agencia.log@prueba.bo');
    await comoDueno();
    const [bus, acogida, doble] = [await id('TIPO_TRANSPORTE_VIAJE', 'BUS'), await id('TIPO_HOSPEDAJE_VIAJE', 'CASA_ACOGIDA'), await id('TIPO_HABITACION_VIAJE', 'DOBLE')];
    const log = async () => (await q('SELECT peregrinaciones.f_logistica($1) d', [v.id]))[0].d;

    // La agencia carga el transporte: fecha dentro del viaje y de qué hora a qué hora espera.
    await comoApp(agencia, mov);
    const tr = (x) => llamar('peregrinaciones.p_gestion_transporte', { transaccion: 'CREAR_TRANSPORTE', id_viaje: v.id, tipo: bus, nombre: 'Bus 1', origen: 'La Paz', destino: 'Copacabana', fecha: dia(30), hora_desde: '06:00', hora_hasta: '07:00', capacidad: '2', ...x });
    assert.match((await tr({ fecha: dia(29) })).notificacion, /salida/);
    assert.match((await tr({ hora_desde: '' })).notificacion, /qué hora/);
    assert.match((await tr({ hora_desde: '08:00' })).notificacion, /no puede ser antes/);
    const t1 = await tr({});
    assert.equal(t1.correcto, true, t1.notificacion);
    const pasajeros = (lista) => llamar('peregrinaciones.p_gestion_transporte', { transaccion: 'ASIGNAR_PASAJEROS', id: t1.datoadicional, pasajeros: lista });
    assert.match((await pasajeros([a.id_inscripcion, b.id_inscripcion, c2.id_inscripcion])).notificacion, /entran 2/);
    assert.equal((await pasajeros([a.id_inscripcion, b.id_inscripcion])).correcto, true);

    // Casa de acogida: se indica quién acoge, y su nombre se guarda cifrado; una habitación para varios.
    const ho = (x) => llamar('peregrinaciones.p_gestion_hospedaje', { transaccion: 'CREAR_HOSPEDAJE', id_viaje: v.id, tipo: acogida, nombre: 'Casa de la familia Condori', entrada_fecha: dia(30), entrada_desde: '18:00', entrada_hasta: '21:00', salida_fecha: dia(32), ...x });
    assert.match((await ho({})).notificacion, /quién acoge/);
    assert.match((await ho({ anfitrion: 'Julia Condori', salida_fecha: dia(40) })).notificacion, /regreso/);
    const h1 = await ho({ anfitrion: 'Julia Condori', pertenece: 'Renovación Carismática', telefono: '71112222' });
    assert.equal(h1.correcto, true, h1.notificacion);
    await comoDueno();
    const [{ cif }] = await q(`SELECT encode(anfitrion_cif, 'escape') cif FROM peregrinaciones.hospedajes WHERE id_hospedaje = $1`, [h1.datoadicional]);
    assert.ok(!cif.includes('Julia'), 'el nombre de quien acoge va cifrado');
    await comoApp(agencia, mov);
    const hab = (lista) => llamar('peregrinaciones.p_gestion_hospedaje', { transaccion: 'ASIGNAR_HABITACIONES', id: h1.datoadicional, habitaciones: lista });
    assert.match((await hab([{ nombre: 'Cuarto 1', capacidad: '1', huespedes: [a.id_inscripcion, b.id_inscripcion] }])).notificacion, /más personas/);
    assert.match((await hab([{ nombre: 'Cuarto 1', capacidad: '2', huespedes: [a.id_inscripcion] }, { nombre: 'Cuarto 2', capacidad: '2', huespedes: [a.id_inscripcion] }])).notificacion, /dos habitaciones/);
    assert.equal((await hab([{ nombre: 'Cuarto 1', tipo: doble, capacidad: '2', huespedes: [a.id_inscripcion, b.id_inscripcion] }])).correcto, true);
    assert.equal((await log()).hospedajes[0].anfitrion, 'Julia Condori');
    assert.equal((await log()).puede_grupos, false, 'la agencia no arma grupos');
    assert.equal((await llamar('peregrinaciones.p_gestion_grupo_viaje', { transaccion: 'CREAR_GRUPO_VIAJE', id_viaje: v.id, nombre: 'Intruso' })).correcto, false);
    assert.equal((await q(`SELECT peregrinaciones.f_reporte($1, 'participantes') d`, [v.id]))[0].d, null, 'la agencia no ve los pagos');
    assert.equal((await q(`SELECT peregrinaciones.f_reporte($1, 'vehiculos') d`, [v.id]))[0].d.secciones[0].filas.length, 2);

    // Grupo: una participante coordina y ve lista, ficha y contactos, pero no pagos.
    await comoApp(responsable, mov);
    const grupo = await llamar('peregrinaciones.p_gestion_grupo_viaje', { transaccion: 'CREAR_GRUPO_VIAJE', id_viaje: v.id, nombre: 'Grupo San José', miembros: [a.id_inscripcion, b.id_inscripcion], coordinadores: [a.id_usuario] });
    assert.equal(grupo.correcto, true, grupo.notificacion);
    assert.match((await llamar('peregrinaciones.p_gestion_grupo_viaje', { transaccion: 'EDITAR_GRUPO_VIAJE', id: grupo.datoadicional, nombre: 'Grupo San José', coordinadores: [secretaria] })).notificacion, /del equipo o un participante/);
    await comoDueno();
    const madre = await id('PARENTESCO', 'MADRE');
    await comoApp(b.id_usuario, mov);
    assert.equal((await llamar('peregrinaciones.p_gestion_ficha', { transaccion: 'GUARDAR_FICHA', alergias: 'Maní', contactos: [{ nombre: 'Marta Rojas', parentesco: madre, celular: '71113333' }] })).correcto, true);
    const verGrupo = async () => (await q('SELECT peregrinaciones.f_grupo($1) d', [grupo.datoadicional]))[0].d;
    assert.equal(await verGrupo(), null, 'un miembro no ve los datos del grupo');
    await comoApp(a.id_usuario, mov);
    let g = await verGrupo();
    assert.equal(g.miembros.find((x) => x.id_inscripcion === b.id_inscripcion).ficha.alergias, 'Maní');
    assert.ok(!JSON.stringify(g).includes('saldo'), 'el coordinador de grupo no ve pagos');
    const ml = (await q('SELECT peregrinaciones.f_mi_logistica() d'))[0].d[0];
    assert.equal(ml.transportes[0].hora_desde, '06:00');
    assert.equal(ml.hospedajes[0].anfitrion, 'Julia Condori');
    assert.deepEqual(ml.hospedajes[0].comparte, ['Beto Mamani Rojas']);
    assert.equal(ml.coordino[0].nombre, 'Grupo San José');

    // Lista: sólo durante el viaje, y sólo con los del grupo.
    const lista = (x) => llamar('peregrinaciones.p_pasar_lista', { transaccion: 'PASAR_LISTA', id_grupo_viaje: grupo.datoadicional, titulo: 'Salida a Puno', marcas: [{ id_inscripcion: a.id_inscripcion, presente: true }, { id_inscripcion: b.id_inscripcion, presente: false }], ...x });
    assert.match((await lista()).notificacion, /durante las fechas/);
    await comoDueno();
    await q('UPDATE peregrinaciones.viajes SET fecha_salida = current_date WHERE id_viaje = $1', [v.id]);
    await comoApp(a.id_usuario, mov);
    assert.equal((await lista({ marcas: [{ id_inscripcion: c2.id_inscripcion, presente: true }] })).correcto, false, 'no marca a quien no es del grupo');
    assert.match((await lista()).notificacion, /1 presente\(s\) de 2/);
    g = await verGrupo();
    assert.deepEqual(g.listas[0].ausentes, ['Beto Mamani Rojas']);

    // Encargos: el organizador los pide y la coordinadora confirma la entrega.
    await comoApp(responsable, mov);
    assert.equal((await llamar('peregrinaciones.p_gestion_encargo', { transaccion: 'CREAR_ENCARGO', id_viaje: v.id, descripcion: 'Refrigerios del día', cantidad: '20', grupos: [grupo.datoadicional] })).correcto, true);
    assert.equal((await llamar('peregrinaciones.p_gestion_encargo', { transaccion: 'CREAR_ENCARGO', id_viaje: v.id, descripcion: 'Velas', grupos: [grupo.datoadicional] })).correcto, true);
    await comoApp(b.id_usuario, mov);
    assert.equal((await llamar('peregrinaciones.p_gestion_encargo', { transaccion: 'CREAR_ENCARGO', id_viaje: v.id, descripcion: 'Intruso', grupos: [grupo.datoadicional] })).correcto, false);
    await comoApp(a.id_usuario, mov);
    g = await verGrupo();
    const [e2, e1] = g.encargos;
    assert.deepEqual(e1.acciones.map((x) => x.transaccion).sort(), ['CONFIRMAR_ENCARGO', 'NO_ENTREGAR_ENCARGO'], 'la coordinadora sólo confirma');
    assert.equal((await llamar('peregrinaciones.p_gestion_encargo', { transaccion: 'CONFIRMAR_ENCARGO', id: e1.id })).correcto, true);
    assert.match((await llamar('peregrinaciones.p_gestion_encargo', { transaccion: 'NO_ENTREGAR_ENCARGO', id: e2.id })).notificacion, /motivo/);
    assert.equal((await llamar('peregrinaciones.p_gestion_encargo', { transaccion: 'NO_ENTREGAR_ENCARGO', id: e2.id, observacion: 'No había en la tienda' })).correcto, true);
    await comoApp(b.id_usuario, mov);
    assert.equal((await llamar('peregrinaciones.p_gestion_encargo', { transaccion: 'REABRIR_ENCARGO', id: e1.id })).correcto, false);

    // Reunión del grupo: la convoca la coordinadora y sólo les toca a sus miembros.
    await comoApp(a.id_usuario, mov);
    const re = await llamar('peregrinaciones.p_gestion_reunion', { transaccion: 'CREAR_REUNION', id_viaje: v.id, alcance: 'GRUPO', id_grupo_viaje: grupo.datoadicional, titulo: 'Reunión del grupo', modalidad: 'PRESENCIAL', fecha: dia(1) });
    assert.equal(re.correcto, true, re.notificacion);
    assert.equal((await llamar('peregrinaciones.p_gestion_reunion', { transaccion: 'CREAR_REUNION', id_viaje: v.id, titulo: 'De todo el viaje', modalidad: 'PRESENCIAL', fecha: dia(1) })).correcto, false, 'no convoca a todo el viaje');
    await comoApp(b.id_usuario, mov);
    assert.ok((await q('SELECT peregrinaciones.f_mi_preparacion() d'))[0].d[0].reuniones.some((x) => x.titulo === 'Reunión del grupo'));
    await comoApp(c2.id_usuario, mov);
    assert.ok(!(await q('SELECT peregrinaciones.f_mi_preparacion() d'))[0].d[0].reuniones.some((x) => x.titulo === 'Reunión del grupo'), 'a otro participante no le toca');

    // Sin conexión: cada uno lleva lo suyo; la lista de emergencia, sólo quien cuida a otros.
    const sin = async () => (await q('SELECT peregrinaciones.f_sin_conexion() d'))[0].d[0];
    let s = await sin();
    assert.equal(s.emergencia.length, 0, 'un participante no lleva datos médicos de otros');
    assert.equal(s.mi_transporte.length, 0);
    await comoApp(b.id_usuario, mov);
    s = await sin();
    assert.equal(s.mi_ficha.alergias, 'Maní');
    assert.equal(s.emergencia.length, 0);
    await comoApp(a.id_usuario, mov);
    s = await sin();
    assert.deepEqual(s.emergencia.map((x) => x.id_inscripcion).sort(), [a.id_inscripcion, b.id_inscripcion].sort(), 'la coordinadora lleva sólo a su grupo');
    await comoApp(responsable, mov);
    assert.equal((await sin()).emergencia.length, 3);
    await comoApp(agencia, mov);
    assert.equal(await sin(), undefined, 'la agencia no lleva la lista de emergencia');

    // Los reportes se generan en PDF y Excel, también con caracteres que el PDF no admite.
    await comoApp(responsable, mov);
    for (const tipo of TIPOS_REPORTE_VIAJE) {
      const datos = (await q('SELECT peregrinaciones.f_reporte($1, $2) d', [v.id, tipo]))[0].d;
      assert.ok(datos, tipo);
      const r = armarReporteViaje(tipo, { ...datos, viaje: `${datos.viaje} 🙏 O−` });
      assert.ok((await reportePdf(paraPdf(r))).length > 500, `PDF de ${tipo}`);
      assert.ok((await reporteExcel(r)).byteLength > 500, `Excel de ${tipo}`);
    }
  });

  it('cobra la página pública: al movimiento, a la parroquia sin módulo web, y a la que lo tiene no', async () => {
    const pagina = async (v, n = 0) => Number((await q('SELECT peregrinaciones.f_pagina_mes($1, $2::date) x', [v, dia(n)]))[0].x);
    const datos = (d) => ({ titulo: 'Peregrinación a Copacabana', objetivo: 'Visitar a la Virgen', id_moneda: moneda, fecha_salida: dia(30), fecha_regreso: dia(34), ...d });

    // Movimiento: publicado con el viaje en curso, se suma al cobro del mes y sin descuento.
    await comoApp(responsable, mov);
    assert.equal(Number((await q('SELECT peregrinaciones.f_parametros() d'))[0].d.costo_pagina), 89);
    const sinPublicar = await abierto({ publica: false });
    await comoDueno();
    assert.equal(await pagina(sinPublicar.id), 0, 'sin publicar no se cobra');
    await comoApp(responsable, mov);
    const v = await abierto();
    await comoDueno();
    assert.equal(await pagina(v.id), 89);
    const cargo = (await q('SELECT peregrinaciones.f_cargo_mes($1, current_date) x', [v.id]))[0].x;
    assert.deepEqual([Number(cargo.pagina), Number(cargo.monto)], [89, 149], 'cuota de 60 más la página');

    // Deja de publicarse: ese mes se cobra, y el siguiente ya no.
    await comoApp(responsable, mov);
    assert.equal((await editar(v.id, 'DATOS', datos({ publica: false }))).correcto, true);
    await comoDueno();
    assert.equal(await pagina(v.id), 89, 'el mes en que estuvo publicado se cobra completo');
    assert.equal(await pagina(v.id, 40), 0, 'el mes siguiente ya no');
    await comoApp(responsable, mov);
    assert.equal((await editar(v.id, 'DATOS', datos({ publica: true }))).correcto, true);
    await comoDueno();
    assert.equal((await q('SELECT count(*)::int n FROM peregrinaciones.pagina_periodos WHERE id_viaje = $1', [v.id]))[0].n, 1, 'volver a publicar el mismo día sigue el mismo período');
    assert.equal(await pagina(v.id, 40), 89);

    // Termina cuando el viaje concluye en el sistema.
    await comoApp(responsable, mov);
    assert.equal((await llamar('peregrinaciones.p_gestion_viaje', { transaccion: 'FINALIZAR_VIAJE', id: v.id })).correcto, true);
    await comoDueno();
    assert.equal(await pagina(v.id, 40), 0, 'al finalizar deja de cobrarse');

    // Parroquia sin módulo de página web: el monto menor. Con el módulo: nada.
    await q(`UPDATE empresa.suscripciones s SET modulos = array_remove(s.modulos, (SELECT id_portal_modulo FROM empresa.portal_modulos WHERE codigo = 'WEB'))
      FROM parroquia.parroquias pa WHERE pa.id_suscripcion = s.id_suscripcion AND pa.id_parroquia = $1`, [p]);
    await comoApp(parroco, p);
    assert.equal(Number((await q('SELECT peregrinaciones.f_parametros() d'))[0].d.costo_pagina), 39);
    const vp = await abierto();
    await comoDueno();
    assert.equal(await pagina(vp.id), 39);
    await q(`UPDATE empresa.suscripciones s SET modulos = array_append(s.modulos, (SELECT id_portal_modulo FROM empresa.portal_modulos WHERE codigo = 'WEB'))
      FROM parroquia.parroquias pa WHERE pa.id_suscripcion = s.id_suscripcion AND pa.id_parroquia = $1`, [p]);
    assert.equal(await pagina(vp.id), 0, 'con el módulo de página web no paga nada adicional');

    // Los montos se configuran en la tarifa.
    await comoApp(admin, null);
    const t = (await q('SELECT empresa.f_tarifa_peregrinacion() d'))[0].d;
    assert.match((await llamar('peregrinaciones.p_gestion_tarifa', { ...t, transaccion: 'EDITAR_TARIFA', pagina_movimiento: 'x' })).notificacion, /página pública/);
    assert.equal((await llamar('peregrinaciones.p_gestion_tarifa', { ...t, transaccion: 'EDITAR_TARIFA', pagina_movimiento: '100' })).correcto, true);
    assert.equal(Number((await q('SELECT empresa.f_tarifa_peregrinacion() d'))[0].d.pagina_movimiento), 100);
  });
});

describe('campañas', () => {
  let admin, p, parroco, secretaria, vendedor, otro, cuenta, slug;
  const id = async (g, x) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, x]))[0].id;
  const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
  // Sin sesión: como una página pública o el proceso diario (sin parroquia ni usuario en el contexto).
  const sinSesion = () => q("SELECT set_config('pc.id_parroquia', '', true), set_config('pc.id_usuario', '', true)");
  const anonimo = async () => { await c.query('RESET ROLE'); await sinSesion(); await c.query('SET LOCAL ROLE pc_app'); };
  const campana = (d) => llamar('campanas.p_gestion_campana', { transaccion: 'CREAR_CAMPANA', titulo: 'Arreglo del techo', desde: dia(0), horas_reserva: 24, ...d });
  const oferta = (d) => llamar('campanas.p_gestion_oferta', { transaccion: 'CREAR_OFERTA', nombre: 'Cena', precio: '50', cupo: '3', max_por_compra: 5,
    fecha_evento: dia(10), venta_desde: dia(0), venta_hasta: dia(9), en_linea: true, ...d });
  const reservar = async (d) => { await anonimo(); return (await q('SELECT campanas.f_reservar($1, $2, null) r', [slug, d]))[0].r; };
  const detalle = async (k) => (await q('SELECT campanas.f_campana($1) d', [k]))[0].d;
  // Un rechazo que deshace lo escrito aborta la transacción: se prueba dentro de un punto de guardado.
  const falla = async (fn, re) => { await c.query('SAVEPOINT falla'); await assert.rejects(fn(), re); await c.query('ROLLBACK TO SAVEPOINT falla'); };

  beforeEach(async () => {
    admin = await usuario('admin.camp@prueba.bo', 'SUPERADMIN');
    p = await crearParroquia(admin, 'Parroquia Campañas', 'parroco.camp@prueba.bo');
    parroco = await idPorCorreo('parroco.camp@prueba.bo');
    secretaria = await usuario('secre.camp@prueba.bo');
    vendedor = await usuario('vende.camp@prueba.bo');
    otro = await usuario('otro.camp@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', p);
    await asignar(vendedor, 'COLABORADOR', p);
    await asignar(otro, 'COLABORADOR', p);
    await comoDueno();
    [{ id_cuenta: cuenta }] = await q(`INSERT INTO contabilidad.cuentas (id_parroquia, tipo, nombre, banco, numero, saldo_inicial, fecha_saldo, estado, transaccion, qr_archivo, qr_tipo)
      VALUES ($1, (SELECT id FROM parametricas.f_clasificador('TIPO_CUENTA') WHERE codigo = 'BANCO'), 'Cuenta parroquial', 'Banco Unión', '100200', 0, date_trunc('month', current_date), 'ACTIVA', 'CREAR_CUENTA', 'qr.png', 'image/png')
      RETURNING id_cuenta`, [p]);
    [{ slug }] = await q('SELECT slug FROM web.paginas WHERE id_parroquia = $1', [p]);
    await comoApp(parroco, p);
  });

  it('vende entradas en línea, confirma el pago y lleva el dinero a Contabilidad', async () => {
    const tipo = await id('TIPO_CAMPANA', 'OBRA');
    assert.match((await campana({ tipo, desde: dia(-400) })).notificacion, /un año atrás/);
    assert.match((await campana({ tipo, hasta: dia(-1) })).notificacion, /anterior al inicio/);
    const k = await campana({ tipo, meta: '1000', publica: true, responsables: [vendedor] });
    assert.equal(k.correcto, true, k.notificacion);
    const d = await detalle(k.datoadicional);
    await comoDueno();
    assert.equal((await q('SELECT nombre FROM contabilidad.centros_costo WHERE id_centro = $1', [d.id_centro]))[0].nombre, 'Arreglo del techo', 'crea su centro de costo');
    await comoApp(parroco, p);
    assert.match((await oferta({ id_campana: k.datoadicional })).notificacion, /cuentas de banco con QR/);
    assert.equal((await campana({ transaccion: 'EDITAR_CAMPANA', id: k.datoadicional, tipo, meta: '1000', publica: true, responsables: [vendedor], cuentas_pago: [cuenta] })).correcto, true);
    assert.match((await oferta({ id_campana: k.datoadicional, venta_hasta: dia(11) })).notificacion, /como tarde, el día del evento/);
    const o = await oferta({ id_campana: k.datoadicional, tipo: 'ENTRADA' });
    assert.equal(o.correcto, true, o.notificacion);

    const base = { id_oferta: o.datoadicional, nombre: 'Rosa Quispe', telefono: '71234567', correo: 'rosa@correo.bo', id_cuenta: cuenta, cantidad: '2' };
    assert.match((await reservar({ ...base, correo: '' })).mensaje, /correo/);
    const r = await reservar(base);
    assert.equal(r.correcto, true, r.mensaje);
    assert.deepEqual(r.aviso.numeros, [1, 2]);
    await falla(() => reservar({ ...base, cantidad: '2' }), /Quedan 1 de Cena/);
    const env = (await q('SELECT campanas.f_asociar_comprobante($1, $2, $3) r', [r.aviso.codigo, 'pago.png', 'image/png']))[0].r;
    assert.equal(env.aviso.estado, 'ENVIADA');

    await comoApp(otro, p);
    assert.equal((await llamar('campanas.p_gestion_compra', { transaccion: 'CONFIRMAR_COMPRA', id: r.aviso.id })).correcto, false, 'quien no es responsable no confirma');
    await comoApp(vendedor, p);
    const conf = await llamar('campanas.p_gestion_compra', { transaccion: 'CONFIRMAR_COMPRA', id: r.aviso.id });
    assert.equal(conf.correcto, true, conf.notificacion);
    await comoApp(parroco, p);
    const d2 = await detalle(k.datoadicional);
    assert.equal(Number(d2.recaudado), 100, 'el ingreso entra con el centro de costo de la campaña');
    // Un gasto cargado en Contabilidad al centro de la campaña se ve en el uso de fondos.
    await comoDueno();
    await q(`INSERT INTO contabilidad.movimientos (id_parroquia, numero, tipo, fecha, id_cuenta, id_categoria, id_centro, monto, descripcion, estado, transaccion)
      VALUES ($1, 'G-1', 'GASTO', current_date, $2, (SELECT id_categoria FROM contabilidad.categorias WHERE codigo = 'INSUMOS' AND id_parroquia IS NULL), $3, 30, 'Calaminas', 'REGISTRADO', 'REGISTRAR_MOVIMIENTO')`, [p, cuenta, d.id_centro]);
    await anonimo();
    const pub = (await q('SELECT campanas.f_campana_publica($1, $2) d', [slug, k.datoadicional]))[0].d;
    assert.equal(Number(pub.recaudado), 100);
    assert.deepEqual(pub.gastos.map((x) => [x.categoria, Number(x.monto)]), [['Insumos', 30]]);
    assert.equal(pub.ofertas[0].disponibles, 1);
    assert.equal((await q('SELECT web.f_pagina_publica($1) d', [slug]))[0].d.campanas.length, 1, 'aparece en la página de la parroquia');

    // Control en la puerta.
    await comoDueno();
    const [{ codigo }] = await q('SELECT codigo FROM campanas.tickets WHERE id_compra = $1 ORDER BY numero LIMIT 1', [r.aviso.id]);
    await comoApp(vendedor, p);
    assert.equal((await q('SELECT campanas.f_ticket($1) d', [codigo]))[0].d.valido, true);
    assert.equal((await llamar('campanas.p_usar_ticket', { codigo })).correcto, true);
    assert.match((await llamar('campanas.p_usar_ticket', { codigo })).notificacion, /ya se usó/);
  });

  it('talonario preimpreso: sólo se venden sus números, cada venta dice quién la hizo y tiene su recibo', async () => {
    const k = (await campana({ tipo: await id('TIPO_CAMPANA', 'OBRA'), publica: true, cuentas_pago: [cuenta], responsables: [vendedor] })).datoadicional;
    assert.match((await oferta({ id_campana: k, tipo: 'ENTRADA', talonario: 'PREIMPRESO', numero_desde: '', cupo: '5', lugar_recojo: 'en la secretaría' })).notificacion, /primer número del talonario/);
    const o = await oferta({ id_campana: k, tipo: 'ENTRADA', talonario: 'PREIMPRESO', numero_desde: '1001', cupo: '5', precio: '25', en_linea: false, lugar_recojo: 'en la secretaría' });
    assert.equal(o.correcto, true, o.notificacion);
    const vender = (d) => llamar('campanas.p_gestion_compra', { transaccion: 'VENDER_LOCAL', id_oferta: o.datoadicional, nombre: 'Ana Flores', medio: 'EFECTIVO', ...d });
    await comoApp(vendedor, p);
    assert.match((await vender({ cantidad: '1' })).notificacion, /números de los tickets vendidos/);
    await falla(() => vender({ numeros: [1, 2] }), /talonario van del 1001 al 1005/);
    const v = await vender({ numeros: [1003, 1001] });
    assert.equal(v.correcto, true, v.notificacion);
    await falla(() => vender({ numeros: [1003] }), /Ya se vendieron estos tickets: 1003/);
    await comoApp(parroco, p);
    const w = await vender({ numeros: [1005], nombre: 'Luis Choque' });
    assert.equal(w.correcto, true, w.notificacion);

    const d = await detalle(k);
    assert.deepEqual([d.ofertas[0].talonario, d.ofertas[0].numero_desde, d.ofertas[0].ocupados], ['PREIMPRESO', 1001, [1001, 1003, 1005]]);
    const mia = d.compras.find((x) => x.id === w.datoadicional);
    const deOtro = d.compras.find((x) => x.id === v.datoadicional);
    assert.deepEqual([mia.mia, deOtro.mia, deOtro.vendedor.length > 0, deOtro.numeros, Number(deOtro.monto)], [true, false, true, [1001, 1003], 50]);
    // El rango no se puede achicar dejando afuera lo vendido.
    assert.match((await oferta({ transaccion: 'EDITAR_OFERTA', id: o.datoadicional, tipo: 'ENTRADA', talonario: 'PREIMPRESO', numero_desde: '1002', cupo: '4', precio: '25', en_linea: false, lugar_recojo: 'en la secretaría' })).notificacion,
      /fuera del 1002 al 1005/);

    const recibo = (await q('SELECT campanas.f_recibo_compra($1) d', [v.datoadicional]))[0].d;
    assert.deepEqual([recibo.presentado_a, Number(recibo.monto), recibo.estado], ['Ana Flores', 50, 'CONFIRMADA']);
    assert.match(recibo.numero, /^N° /, 'el número del recibo es el del ingreso en Contabilidad');
    assert.match(recibo.detalle, /Cena: 1001, 1003 \(2 × Bs 25,00\)/);
    await comoApp(otro, p);
    assert.equal((await q('SELECT campanas.f_recibo_compra($1) d', [v.datoadicional]))[0].d, null, 'quien no ve la campaña no ve el recibo');
  });

  it('comida y productos: pedidos de varias líneas, en la parroquia y en línea, con su entrega', async () => {
    const k = (await campana({ tipo: await id('TIPO_CAMPANA', 'KERMESSE'), publica: true, cuentas_pago: [cuenta], responsables: [vendedor] })).datoadicional;
    const plato = await id('CATEGORIA_VENTA', 'PLATO');
    const comida = (d) => oferta({ id_campana: k, tipo: 'COMIDA', nombre: 'Costillas', precio: '45', cupo: '50', id_categoria: plato, entrega_desde: '12:00', entrega_hasta: '15:00', ...d });
    assert.match((await comida({ id_categoria: '' })).notificacion, /categoría/);
    assert.match((await comida({ entrega_desde: '15:00', entrega_hasta: '12:00' })).notificacion, /terminar después/);
    assert.match((await comida({ delivery: true })).notificacion, /configure antes las zonas/);
    assert.equal((await campana({ transaccion: 'EDITAR_CAMPANA', id: k, tipo: await id('TIPO_CAMPANA', 'KERMESSE'), publica: true, cuentas_pago: [cuenta], responsables: [vendedor],
      zonas: [{ nombre: 'Centro', costo: '10' }, { nombre: 'Zona Sur', costo: '20' }] })).correcto, true);
    const costillas = (await comida({ para_llevar: true, delivery: true })).datoadicional;
    const postre = (await comida({ nombre: 'Gelatina', precio: '5', id_categoria: await id('CATEGORIA_VENTA', 'POSTRE'), entrega_desde: '13:00', entrega_hasta: '16:00', para_llevar: true })).datoadicional;
    assert.match((await oferta({ id_campana: k, tipo: 'PRODUCTO', nombre: 'Rosario', precio: '30', cupo: '20', id_categoria: await id('CATEGORIA_VENTA', 'ARTICULO_RELIGIOSO') })).notificacion, /dónde se recoge/);
    const rosario = (await oferta({ id_campana: k, tipo: 'PRODUCTO', nombre: 'Rosario', precio: '30', cupo: '20', id_categoria: await id('CATEGORIA_VENTA', 'ARTICULO_RELIGIOSO'), lugar_recojo: 'en la secretaría parroquial' })).datoadicional;
    assert.match((await oferta({ id_campana: k, tipo: 'RIFA', nombre: 'Rifa', precio: '10', numero_desde: '501', cupo: '100', talonario: 'PREIMPRESO', premios: ['Una canasta'] })).notificacion, /de dónde recogen los tickets/);
    const rifa = (await oferta({ id_campana: k, tipo: 'RIFA', nombre: 'Rifa', precio: '10', numero_desde: '501', cupo: '100', talonario: 'PREIMPRESO', premios: ['Una canasta'], lugar_recojo: 'en las misas comunitarias' })).datoadicional;
    assert.ok(costillas && postre && rosario && rifa);

    // En la parroquia: un solo pedido, un solo comprador y un solo recibo.
    await comoApp(vendedor, p);
    const vender = (d) => llamar('campanas.p_vender_pedido', { nombre: 'Rosa Quispe', medio: 'EFECTIVO', ...d });
    const items = [{ id_oferta: costillas, cantidad: '2' }, { id_oferta: postre, cantidad: '2' }, { id_oferta: rosario, cantidad: '1' }, { id_oferta: rifa, numeros: [503] }];
    assert.match((await vender({ items })).notificacion, /en el lugar, para llevar o con delivery/);
    assert.match((await vender({ items, modalidad: 'DELIVERY', hora: '13:30', id_zona: '', direccion: 'Calle 1' })).notificacion, /no tiene delivery/);
    assert.match((await vender({ items, modalidad: 'LLEVAR', hora: '12:30' })).notificacion, /entre las 13:00 y las 15:00/);
    const ped = await vender({ items, modalidad: 'LLEVAR', hora: '13:30', entregado: true });
    assert.equal(ped.correcto, true, ped.notificacion);
    const d = await detalle(k);
    const lineas = d.compras.filter((x) => x.id_pedido === ped.datoadicional);
    assert.equal(lineas.length, 4);
    assert.deepEqual(Object.fromEntries(lineas.map((x) => [x.oferta, x.entrega])), { Costillas: 'PENDIENTE', Gelatina: 'PENDIENTE', Rosario: 'ENTREGADO', Rifa: null });
    assert.deepEqual([lineas[0].pedido.modalidad, lineas[0].pedido.hora], ['LLEVAR', '13:30']);
    const recibo = (await q('SELECT campanas.f_recibo_compra($1) d', [lineas[0].id]))[0].d;
    assert.deepEqual([Number(recibo.monto), recibo.lineas.length], [45 * 2 + 5 * 2 + 30 + 10, 4]);

    // Entrega: escaneado un ticket de comida, el pedido entero pasa a «en proceso» y después a «entregado».
    await comoDueno();
    const [{ codigo: tk }] = await q(`SELECT t.codigo FROM campanas.tickets t JOIN campanas.compras x ON x.id_compra = t.id_compra WHERE x.id_pedido = $1 AND t.id_oferta = $2 LIMIT 1`, [ped.datoadicional, postre]);
    await comoApp(vendedor, p);
    const control = (await q('SELECT campanas.f_ticket($1) d', [tk]))[0].d;
    assert.deepEqual([control.entrega, control.pedido.items.length], ['PENDIENTE', 4]);
    const entregar = (etapa) => llamar('campanas.p_entregar_pedido', { codigo: tk, etapa });
    assert.match((await entregar('EN_PROCESO')).notificacion, /en proceso de entrega: 4 ticket/);
    assert.match((await entregar('ENTREGADO')).notificacion, /entregado: 4 ticket/);
    assert.match((await entregar('ENTREGADO')).notificacion, /ya se entregó/);
    await comoApp(otro, p);
    assert.equal((await entregar('ENTREGADO')).correcto, false, 'quien no es responsable no entrega');

    // En línea: el carrito se reserva como un pedido, con un comprobante y una confirmación para todo.
    const comprador = { nombre: 'Luis Choque', telefono: '71234567', correo: 'luis@correo.bo', id_cuenta: cuenta };
    const carrito = (d) => (async () => { await anonimo(); return (await q('SELECT campanas.f_reservar_pedido($1, $2, null) r', [slug, d]))[0].r; })();
    const enLinea = [{ id_oferta: costillas, cantidad: '1' }, { id_oferta: rifa, numeros: [510, 511] }];
    assert.match((await carrito({ ...comprador, items: enLinea, modalidad: 'DELIVERY', hora: '13:00', id_zona: d.zonas[1].id, direccion: '' })).mensaje, /dirección/);
    const r = await carrito({ ...comprador, items: enLinea, modalidad: 'DELIVERY', hora: '13:00', id_zona: d.zonas[1].id, direccion: 'Av. Arce 100' });
    assert.equal(r.correcto, true, r.mensaje);
    assert.deepEqual([r.aviso.estado, Number(r.aviso.monto)], ['RESERVADA', 45 + 20]);
    assert.match(r.aviso.detalle, /zona Zona Sur: costo estimado Bs 20,00, se paga al recibir/);
    assert.match(r.aviso.detalle, /Pase a recoger en las misas comunitarias/);
    const pub = (await q('SELECT campanas.f_pedido_publico($1) d', [r.aviso.codigo]))[0].d;
    assert.deepEqual([pub.items.length, pub.direccion, pub.zona], [2, 'Av. Arce 100', 'Zona Sur']);
    const env = (await q('SELECT campanas.f_asociar_comprobante_pedido($1, $2, $3) r', [r.aviso.codigo, 'pago.png', 'image/png']))[0].r;
    assert.equal(env.aviso.estado, 'ENVIADA');
    await comoApp(vendedor, p);
    const conf = await llamar('campanas.p_gestion_pedido', { transaccion: 'CONFIRMAR_COMPRA', id: r.aviso.id });
    assert.equal(conf.correcto, true, conf.notificacion);
    assert.equal((await q('SELECT campanas.f_aviso_pedido_ve($1) d', [r.aviso.id]))[0].d.estado, 'CONFIRMADA');
    const tickets = (await q('SELECT campanas.f_tickets_pedido($1) t', [r.aviso.codigo]))[0].t;
    assert.deepEqual(tickets.tickets.map((t) => [t.tipo, t.numero]), [['COMIDA', 3], ['RIFA', 510], ['RIFA', 511]]);
    assert.equal((await llamar('campanas.p_gestion_pedido', { transaccion: 'ANULAR_COMPRA', id: r.aviso.id, motivo: 'Lo pidió el comprador' })).correcto, false, 'anular es de quien gestiona');
    await comoApp(parroco, p);
    const anular = await llamar('campanas.p_gestion_pedido', { transaccion: 'ANULAR_COMPRA', id: r.aviso.id, motivo: 'Lo pidió el comprador' });
    assert.equal(anular.correcto, true, anular.notificacion);
    assert.equal((await q('SELECT campanas.f_aviso_pedido_ve($1) d', [r.aviso.id]))[0].d.estado, 'ANULADA');
  });

  it('vende rifas con números elegidos, libera las reservas vencidas y registra ganadores', async () => {
    const k = (await campana({ tipo: await id('TIPO_CAMPANA', 'RIFA'), publica: true, cuentas_pago: [cuenta], responsables: [vendedor] })).datoadicional;
    assert.match((await oferta({ id_campana: k, tipo: 'RIFA', nombre: 'Rifa pro templo', cupo: '100', precio: '10' })).notificacion, /de 1 a 20 premios/);
    const o = (await oferta({ id_campana: k, tipo: 'RIFA', nombre: 'Rifa pro templo', cupo: '100', precio: '10', premios: ['Una moto', 'Una canasta'] })).datoadicional;
    const base = { id_oferta: o, nombre: 'Juan Carlos Mamani', telefono: '71234567', correo: 'juan@correo.bo', id_cuenta: cuenta };
    const r = await reservar({ ...base, numeros: [7, 15] });
    assert.equal(r.correcto, true, r.mensaje);
    await falla(() => reservar({ ...base, numeros: [15, 16] }), /Ya no están libres: 15/);

    // La reserva sin comprobante vence y libera los números.
    await comoDueno();
    await q(`UPDATE campanas.compras SET reserva_hasta = now() - interval '1 minute' WHERE id_compra = $1`, [r.aviso.id]);
    const r15 = await reservar({ ...base, numeros: [15] });
    assert.equal(r15.correcto, true, 'el 15 quedó libre');
    await q('SELECT campanas.f_asociar_comprobante($1, $2, $3)', [r15.aviso.codigo, 'pago.png', 'image/png']);

    // Venta en la parroquia, en efectivo, a la caja de quien vende.
    await comoApp(vendedor, p);
    assert.equal((await llamar('campanas.p_gestion_compra', { transaccion: 'CONFIRMAR_COMPRA', id: r15.aviso.id })).correcto, true);
    const v = await llamar('campanas.p_gestion_compra', { transaccion: 'VENDER_LOCAL', id_oferta: o, nombre: 'Ana Flores', medio: 'EFECTIVO', numeros: [3, 4] });
    assert.equal(v.correcto, true, v.notificacion);
    // Reimprimir los tickets: la API sólo usa funciones (no puede leer las tablas de campañas).
    const aviso = (await q('SELECT campanas.f_aviso_compra_ve($1) d', [v.datoadicional]))[0].d;
    assert.equal(aviso.estado, 'CONFIRMADA');
    assert.deepEqual((await q('SELECT campanas.f_tickets_compra($1) t', [aviso.codigo]))[0].t.tickets.map((t) => t.numero), [3, 4]);
    await q('SAVEPOINT sin_tablas');
    await assert.rejects(q('SELECT 1 FROM campanas.compras LIMIT 1'), /permiso|permission/);
    await q('ROLLBACK TO SAVEPOINT sin_tablas');
    await comoDueno();
    const [mov] = await q(`SELECT m.monto, k.nombre caja FROM contabilidad.movimientos m JOIN contabilidad.cuentas k ON k.id_cuenta = m.id_cuenta WHERE m.origen = 'TICKET' AND m.id_origen = $1`, [v.datoadicional]);
    assert.equal(Number(mov.monto), 20);
    assert.match(mov.caja, /^Caja de/);
    const [{ codigo }] = await q('SELECT codigo FROM campanas.tickets WHERE id_compra = $1 ORDER BY numero LIMIT 1', [v.datoadicional]);
    await comoApp(vendedor, p);
    assert.match((await llamar('campanas.p_usar_ticket', { codigo })).notificacion, /Sólo las entradas/);

    await comoApp(parroco, p);
    const premios = (await detalle(k)).ofertas[0].premios;
    const ganadores = (d) => llamar('campanas.p_gestion_oferta', { transaccion: 'REGISTRAR_GANADORES', id: o, ganadores: d });
    assert.match((await ganadores([{ id_premio: premios[0].id, numero: 3 }])).notificacion, /registre los ganadores desde ese día/);
    await comoDueno();
    await q(`UPDATE campanas.ofertas SET fecha_evento = current_date, venta_hasta = current_date WHERE id_oferta = $1`, [o]);
    await comoApp(parroco, p);
    await falla(() => ganadores([{ id_premio: premios[0].id, numero: 50 }]), /No se vendieron estos números: 50/);
    assert.equal((await ganadores([{ id_premio: premios[0].id, numero: 15 }, { id_premio: premios[1].id, numero: 3 }])).correcto, true);
    await anonimo();
    const pub = (await q('SELECT campanas.f_campana_publica($1, $2) d', [slug, k]))[0].d;
    assert.deepEqual(pub.ofertas[0].premios.map((x) => [x.numero_ganador, x.ganador]), [[15, 'J. C. M.'], [3, 'A. F.']], 'publica el número y las iniciales');
  });

  it('registra profesionales y recibe ofrecimientos desde la página', async () => {
    const albanil = await id('OFICIO', 'ALBANIL');
    await anonimo();
    assert.match((await q('SELECT campanas.f_ofrecerse($1, $2, null) r', [slug, { nombre: 'Pedro', telefono: '71234567', oficios: [] }]))[0].r.mensaje, /oficios/);
    assert.equal((await q('SELECT campanas.f_ofrecerse($1, $2, null) r', [slug, { nombre: 'Pedro Condori', telefono: '71234567', oficios: [albanil] }]))[0].r.correcto, true);
    await comoApp(parroco, p);
    const persona = (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Lucía', primer_apellido: 'Rojas' })).datoadicional;
    assert.equal((await llamar('campanas.p_gestion_profesional', { transaccion: 'REGISTRAR_PROFESIONAL', tipo: 'PERSONA', id_persona: persona, oficios: [albanil] })).correcto, true);
    const lista = (await q('SELECT campanas.f_profesionales() d'))[0].d.datos;
    const pendiente = lista.find((x) => x.estado === 'PENDIENTE');
    assert.equal(pendiente.nombre, 'Pedro Condori', 'el nombre se descifra');
    assert.ok(lista.some((x) => x.estado === 'APROBADO' && /Lucía/.test(x.nombre)));
    assert.equal((await llamar('campanas.p_gestion_profesional', { transaccion: 'APROBAR_PROFESIONAL', id: pendiente.id })).correcto, true);
    await comoApp(secretaria, p);
    assert.ok((await q('SELECT campanas.f_profesionales() d'))[0].d, 'la secretaría la consulta');
    assert.equal((await llamar('campanas.p_gestion_profesional', { transaccion: 'REGISTRAR_PROFESIONAL', tipo: 'EMPRESA', nombre: 'Constructora Sur', oficios: [albanil] })).correcto, false);
  });
});

describe('calendario y plan pastoral', () => {
  let admin, p, parroco, coordinador, otro, templo, clero, objetivo, coro;
  const id = async (g, x) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, x]))[0].id;
  const actividad = (d) => llamar('pastoral.p_gestion_actividad', d);
  const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
  const anio = new Date().getFullYear();
  const enEsteAnio = () => (dia(5).startsWith(String(anio)) ? dia(5) : dia(-5));

  beforeEach(async () => {
    admin = await usuario('admin.pastoral@prueba.bo', 'SUPERADMIN');
    p = await crearParroquia(admin, 'Parroquia Pastoral', 'parroco.pastoral@prueba.bo');
    parroco = await idPorCorreo('parroco.pastoral@prueba.bo');
    coordinador = await usuario('coord.pastoral@prueba.bo');
    otro = await usuario('otro.pastoral@prueba.bo');
    await asignar(coordinador, 'RESPONSABLE_GRUPO', p);
    await asignar(otro, 'COLABORADOR', p);
    await comoApp(parroco, p);
    templo = (await llamar('misas.p_gestion_templo', { transaccion: 'CREAR_TEMPLO', tipo: await id('TIPO_TEMPLO', 'TEMPLO'), nombre: 'Templo' })).datoadicional;
    clero = (await llamar('parroquia.p_gestion_clero', { transaccion: 'CREAR_CLERO', tipo: await id('TIPO_CLERO', 'SACERDOTE'), nombres: 'Juan', apellidos: 'Pérez', celular: '70000001' })).datoadicional;
    objetivo = (await llamar('pastoral.p_gestion_objetivo', { transaccion: 'CREAR_OBJETIVO', gestion: anio, titulo: 'Fortalecer la vida comunitaria' })).datoadicional;
    coro = (await llamar('grupos.p_gestion_grupo', { transaccion: 'CREAR_GRUPO', nombre: 'Coro', tipo: await id('TIPO_GRUPO', 'CORO') })).datoadicional;
    await llamar('grupos.p_gestion_miembro', { transaccion: 'AGREGAR_MIEMBRO', id_grupo: coro,
      id_persona: (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Marta', primer_apellido: 'Coro' })).datoadicional,
      rol: await id('ROL_GRUPO', 'COORDINADOR'), id_usuario: coordinador });
  });

  it('avisa los choques con misas y otras actividades, y guarda si se confirma', async () => {
    const f = enEsteAnio();
    const m = await llamar('misas.p_gestion_misa', { transaccion: 'PROGRAMAR_MISA', tipo_misa: await id('TIPO_MISA', 'COMUNITARIA'), fecha: f, hora: '10:00', duracion_min: 60, id_templo: templo, id_clero: clero });
    assert.equal(m.correcto, true, m.notificacion);
    const base = { transaccion: 'CREAR_ACTIVIDAD', id_objetivo: objetivo, titulo: 'Retiro de jóvenes', fecha: f, hora: '10:30', duracion_min: 120 };
    assert.match((await actividad({ ...base, id_templo: templo, lugar: 'Patio' })).notificacion, /templo, un ambiente u otro lugar/);
    assert.match((await actividad({ ...base, fecha: `${anio + 1}-01-15`, lugar: 'Patio' })).notificacion, new RegExp(`gestión ${anio}`));
    const r = await actividad({ ...base, id_templo: templo, id_clero: clero });
    assert.equal(r.codigoresultado, -3);
    assert.match(r.notificacion, /Choca con: El celebrante ya tiene una misa a las 10:00/);
    const ok = await actividad({ ...base, id_templo: templo, id_clero: clero, confirmar: true });
    assert.equal(ok.correcto, true, ok.notificacion);
    const sinChoque = await actividad({ ...base, titulo: 'Kermesse', hora: '15:00', lugar: 'Cancha', id_grupo: coro });
    assert.equal(sinChoque.correcto, true, sinChoque.notificacion);
    assert.match((await actividad({ ...base, titulo: 'Ensayo', hora: '15:30', lugar: 'Salón', id_grupo: coro })).notificacion, /El grupo tiene otra actividad a las 15:00: Kermesse/);

    const [{ c }] = await q('SELECT pastoral.f_calendario($1, $2, NULL, false) c', [f, f]);
    assert.deepEqual(c.eventos.map((e) => e.tipo).sort(), ['ACTIVIDAD', 'ACTIVIDAD', 'MISA']);
    const [{ plan }] = await q('SELECT pastoral.f_plan($1) plan', [anio]);
    assert.equal(plan.objetivos[0].total, 2);
    assert.match(plan.objetivos[0].actividades.find((a) => a.titulo === 'Retiro de jóvenes').choques, /celebrante/);
  });

  it('el responsable registra sólo actividades de su grupo', async () => {
    await comoApp(coordinador, p);
    const base = { transaccion: 'CREAR_ACTIVIDAD', id_objetivo: objetivo, titulo: 'Ensayo general', fecha: enEsteAnio(), hora: '18:00', duracion_min: 90, lugar: 'Salón' };
    assert.equal((await actividad(base)).correcto, false, 'sin grupo no puede');
    const r = await actividad({ ...base, id_grupo: coro });
    assert.equal(r.correcto, true, r.notificacion);
    assert.equal((await llamar('pastoral.p_gestion_objetivo', { transaccion: 'CREAR_OBJETIVO', gestion: anio, titulo: 'Otro objetivo' })).correcto, false, 'no crea objetivos');
    await comoApp(otro, p);
    assert.equal((await actividad({ id: r.datoadicional, transaccion: 'CANCELAR_ACTIVIDAD', motivo: 'Por lluvia' })).correcto, false);
    const [{ c }] = await q('SELECT pastoral.f_calendario($1, $2, NULL, true) c', [dia(-10), dia(10)]);
    assert.equal(c.eventos.length, 0, 'sólo lo suyo: nada');
    await comoApp(coordinador, p);
    const [{ c: mio }] = await q('SELECT pastoral.f_calendario($1, $2, NULL, true) c', [dia(-10), dia(10)]);
    assert.equal(mio.eventos.length, 1, 'la coordinadora ve la actividad de su grupo');
  });

  it('el enlace iCal se renueva y deja de valer el anterior', async () => {
    await comoApp(otro, p);
    const [{ e }] = await q('SELECT pastoral.f_enlace_ical(false, true) e');
    assert.match(e.token, /^[0-9a-f]{48}$/);
    assert.equal(e.solo_mio, true);
    await comoDueno();
    assert.equal((await q('SELECT * FROM pastoral.f_dueno_ical($1)', [e.token]))[0].id_usuario, otro);
    await comoApp(otro, p);
    const [{ e: nuevo }] = await q('SELECT pastoral.f_enlace_ical(true, NULL) e');
    assert.notEqual(nuevo.token, e.token);
    assert.equal(nuevo.solo_mio, true, 'renovar conserva el alcance');
    await comoDueno();
    assert.equal((await q('SELECT * FROM pastoral.f_dueno_ical($1)', [e.token])).length, 0);
  });

  it('Google Calendar: guarda la conexión, arma lo que va a Google y marca los cambios', async () => {
    const f = enEsteAnio();
    const misa = async (hora) => (await llamar('misas.p_gestion_misa', { transaccion: 'PROGRAMAR_MISA', tipo_misa: await id('TIPO_MISA', 'COMUNITARIA'), fecha: f, hora, duracion_min: 60, id_templo: templo })).datoadicional;
    const m = await misa('08:00');
    await comoApp(otro, p);
    const estado = async () => (await q('SELECT pastoral.f_google_estado() e'))[0].e;
    assert.equal((await estado()).conexion, null);
    assert.equal((await estado()).parroquia, 'Parroquia Pastoral');
    const [{ id: con }] = await q(`SELECT pastoral.f_google_guardar('Otro@Gmail.com', 'cal1', 'v1.cifrado') id`);
    assert.ok(con);
    assert.equal((await estado()).conexion.correo, 'otro@gmail.com');
    assert.equal((await estado()).conexion.pendiente, true);
    const plan = async () => (await q('SELECT pastoral.f_google_plan() p'))[0].p;
    const p1 = await plan();
    assert.equal(p1.id_calendario, 'cal1');
    assert.deepEqual(p1.eventos.map((e) => e.clave), [`misa-${m}`]);
    await q(`SELECT pastoral.f_google_resultado($1, now(), NULL, false)`,
      [JSON.stringify({ escritos: [{ clave: `misa-${m}`, id_google: 'g1', huella: 'a'.repeat(32), inicio: `${f}T08:00:00` }] })]);
    assert.equal((await plan()).escritos[0].id_google, 'g1');
    assert.equal((await estado()).conexion.pendiente, false);

    // Un cambio en las misas de la parroquia la deja pendiente.
    await comoDueno();
    await q(`UPDATE pastoral.google_conexiones SET marcado_en = now() - interval '1 hour', sincronizado_en = now() - interval '30 minutes' WHERE id_conexion = $1`, [con]);
    const pendientes = async () => (await q('SELECT id_conexion FROM pastoral.f_google_pendientes()')).map((x) => x.id_conexion);
    await q(`UPDATE parametricas.par_configuracion SET valor = '60' WHERE clave = 'GOOGLE_CAL_MINUTOS'`);
    assert.ok(!(await pendientes()).includes(con));
    await comoApp(parroco, p);
    await misa('18:00');
    await comoDueno();
    assert.ok((await pendientes()).includes(con), 'la misa nueva marca la conexión');

    // Sólo lo mío: un colaborador sin clero ni grupos no recibe nada; el borrado lo decide la API.
    await comoApp(otro, p);
    await q('SELECT pastoral.f_google_alcance(true)');
    assert.equal((await plan()).eventos.length, 0);
    assert.equal((await plan()).escritos.length, 1);
    await q(`SELECT pastoral.f_google_resultado($1, now(), NULL, false)`, [JSON.stringify({ borrados: [`misa-${m}`] })]);
    assert.equal((await plan()).escritos.length, 0);

    // Un error grave detiene la conexión hasta que el usuario pida otra pasada o vuelva a conectar.
    await q(`SELECT pastoral.f_google_resultado('{}', now(), 'Google retiró el permiso', true)`);
    assert.equal((await estado()).conexion.estado, 'ERROR');
    await comoDueno();
    assert.ok(!(await pendientes()).includes(con));
    await comoApp(otro, p);
    await q('SELECT pastoral.f_google_pedir()');
    assert.equal((await estado()).conexion.estado, 'ACTIVA');

    // Otro usuario no ve ni toca esta conexión.
    await comoApp(coordinador, p);
    assert.equal((await estado()).conexion, null);
    assert.equal((await q('SELECT * FROM pastoral.f_google_quitar()')).length, 0);
    await comoApp(otro, p);
    assert.equal((await q('SELECT * FROM pastoral.f_google_quitar()'))[0].id_calendario, 'cal1');
    assert.equal((await estado()).conexion, null);
  });
});

describe('datos iniciales', () => {
  it('replica el territorio y el combo único encuentra el municipio', async () => {
    const [{ n }] = await q('SELECT count(*)::int n FROM parametricas.par_territorial');
    assert.equal(n, 464);
    const [fila] = await q(`SELECT * FROM parametricas.f_buscar_territorio('achacachi')`);
    assert.equal(fila.etiqueta, 'Achacachi - La Paz');
    // Con guion simple, largo o sin guion, y aunque la provincia quede en medio.
    for (const b of ['Achacachi - La Paz', 'Achacachi — La Paz', 'achacachi la paz', 'la paz achacachi']) {
      assert.ok((await q('SELECT * FROM parametricas.f_buscar_territorio($1)', [b])).some((x) => x.etiqueta === 'Achacachi - La Paz'), b);
    }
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
    assert.match(cat.etiqueta, / - Vicaría Central$/);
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
      'SELECT * FROM workflow.wf_auditoria_sellos',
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
  const solicitud = async (extra = {}) => {
    const [{ id }] = await q(`SELECT id_circunscripcion id FROM parametricas.par_eclesiastico WHERE codigo = 'ARQ_LA_PAZ'`);
    return { nombre: 'Rosa Quispe', correo: 'rosa@prueba.bo', id_circunscripcion: id, parroquias: [{ nombre: 'Parroquia nueva de Achocalla' }], ...extra };
  };

  it('el plan base suma por cada extra y cada módulo adicional', async () => {
    const cotizar = async (...a) => (await q('SELECT empresa.f_cotizar_plan($1, $2, $3, $4) c', a))[0].c;
    const base = await cotizar(1, 1, 3, []);
    assert.deepEqual([Number(base.mensual), Number(base.anual), Number(base.ahorro_anual)], [100, 1000, 200]);
    assert.equal(Number((await cotizar(2, 3, 5, [])).mensual), 100 + 80 + 60 + 20);
    const mods = await q(`SELECT id FROM empresa.f_portal_modulos() WHERE codigo IN ('CATEQUESIS', 'SACRAMENTOS') ORDER BY codigo`);
    assert.equal(Number((await cotizar(1, 1, 3, mods.map((m) => m.id))).mensual), 130);
  });

  it('el sitio muestra los módulos con lo que permite cada uno', async () => {
    const m = await q('SELECT * FROM empresa.f_portal_modulos()');
    const sac = m.find((x) => x.codigo === 'SACRAMENTOS');
    assert.ok(sac.incluido_base && sac.funciones.length >= 3);
    assert.equal(m.find((x) => x.codigo === 'CATEQUESIS').incluido_base, false);
  });

  it('la promoción de la diócesis gana a la del país, y sólo la empresa las crea', async () => {
    const admin = await usuario('admin3@prueba.bo', 'SUPERADMIN');
    const [{ id: lapaz }] = await q(`SELECT id_circunscripcion id FROM parametricas.par_eclesiastico WHERE codigo = 'ARQ_LA_PAZ'`);
    const [{ id: oruro }] = await q(`SELECT id_circunscripcion id FROM parametricas.par_eclesiastico WHERE codigo = 'DIO_ORURO'`);
    const hoy = new Date().toLocaleDateString('en-CA');
    const promo = { transaccion: 'CREAR_PROMOCION', nombre: 'La Paz', id_circunscripcion: lapaz, cantidad: '45', unidad: 'DIAS', vigente_desde: hoy };
    assert.equal((await llamar('empresa.p_gestion_promocion', promo)).correcto, false);
    await comoApp(admin, null);
    assert.equal((await llamar('empresa.p_gestion_promocion', { ...promo, vigente_desde: '2020-01-01' })).correcto, false);
    const r = await llamar('empresa.p_gestion_promocion', promo);
    assert.equal(r.correcto, true, r.notificacion);
    const vigente = async (x) => (await q('SELECT empresa.f_promocion_vigente($1) p', [x]))[0].p;
    assert.deepEqual([(await vigente(lapaz)).cantidad, (await vigente(lapaz)).unidad], [45, 'DIAS']);
    assert.deepEqual([(await vigente(oruro)).cantidad, (await vigente(oruro)).unidad], [2, 'MESES']);
    assert.equal((await llamar('empresa.p_gestion_promocion', { transaccion: 'INHABILITAR_PROMOCION', id: r.datoadicional })).correcto, true);
    assert.equal((await vigente(lapaz)).cantidad, 2);
  });

  describe('servicios adicionales', () => {
    const portal = async () => (await q('SELECT empresa.f_portal_servicios() d'))[0].d;
    const serv = (d) => llamar('empresa.p_gestion_servicio', { transaccion: 'GESTIONAR_SERVICIO', ...d });
    const grupo = (d) => llamar('empresa.p_gestion_servicio', { transaccion: 'GESTIONAR_GRUPO_SERVICIO', ...d });
    const adminPlanes = async () => (await q('SELECT empresa.f_admin_planes() d'))[0].d;

    it('el sitio los muestra por grupos, con los demás sueltos', async () => {
      const p = await portal();
      assert.deepEqual(p.grupos.map((g) => g.nombre), ['Transcripción de libros de sacramentos', 'Capacitaciones', 'Mantenimiento y soporte de computadoras e impresoras']);
      assert.deepEqual(p.grupos[0].servicios.map((s) => s.nombre), ['Hasta 500 registros', 'De 501 a 2000 registros', 'Más de 2000 registros']);
      assert.deepEqual(p.grupos[1].servicios.map((s) => s.nombre), ['Usuarios con suscripción activa', 'Externos']);
      assert.equal(Number(p.grupos[0].desde), 0.8);
      assert.equal(p.grupos[2].servicios[1].precio, null);
      assert.deepEqual(p.sueltos.map((s) => s.nombre), ['Instalación en red local', 'Relevamiento de inventario', 'Manejo de redes sociales']);
    });

    it('el precio de transcripción es uno solo', async () => {
      const admin = await usuario('admin41@prueba.bo', 'SUPERADMIN');
      await comoApp(admin, null);
      const t1 = (await adminPlanes()).servicios.find((s) => s.nombre === 'Hasta 500 registros');
      assert.match((await serv({ id: t1.id, nombre: t1.nombre, precio: '' })).notificacion, /mayor a 0/);
      assert.equal((await serv({ id: t1.id, id_grupo: t1.id_grupo, nombre: t1.nombre, criterio: 'por registro', precio: '1.5' })).correcto, true);
      assert.equal(Number((await q('SELECT precio FROM empresa.f_cotizar($1)', [100]))[0].precio), 1.5, 'la cotización usa el precio editado');
      assert.equal(Number((await portal()).grupos[0].servicios[0].precio), 1.5);
      assert.equal((await llamar('empresa.p_gestion_tarifa', { transaccion: 'EDITAR_TARIFA', id_tarifa: t1.id_tarifa, precio: '1.7' })).correcto, true);
      assert.equal(Number((await portal()).grupos[0].servicios[0].precio), 1.7, 'editar la tarifa también cambia el sitio');
    });

    it('crea grupos y subgrupos, cambia montos, y oculta lo que no ofrece', async () => {
      const admin = await usuario('admin42@prueba.bo', 'SUPERADMIN');
      await comoApp(admin, null);
      const g = await grupo({ nombre: 'Diseño', orden: 9 });
      assert.equal(g.correcto, true, g.notificacion);
      assert.match((await grupo({ nombre: 'diseño' })).notificacion, /Ya hay un grupo/);
      assert.ok(!(await portal()).grupos.some((x) => x.nombre === 'Diseño'), 'un grupo vacío no se muestra');
      const sub = await grupo({ nombre: 'Web', id_padre: g.datoadicional, orden: 1 });
      assert.equal(sub.correcto, true, sub.notificacion);
      assert.match((await grupo({ nombre: 'Más abajo', id_padre: sub.datoadicional })).notificacion, /grupo principal/);
      assert.match((await grupo({ id: g.datoadicional, nombre: 'Diseño', id_padre: g.datoadicional })).notificacion, /sí mismo/);
      assert.match((await grupo({ id: g.datoadicional, nombre: 'Diseño', id_padre: (await portal()).grupos[0].id })).notificacion, /tiene subgrupos/);
      assert.match((await serv({ nombre: 'Página web', precio: 'x', id_grupo: sub.datoadicional })).notificacion, /precio válido/);
      const s = await serv({ nombre: 'Página web', precio: '250.50', criterio: 'pago único', id_grupo: sub.datoadicional });
      assert.equal(s.correcto, true, s.notificacion);
      let d = (await portal()).grupos.find((x) => x.nombre === 'Diseño');
      assert.deepEqual([d.subgrupos[0].nombre, d.subgrupos[0].servicios[0].nombre, Number(d.desde)], ['Web', 'Página web', 250.5]);
      assert.equal((await serv({ id: s.datoadicional, nombre: 'Página web', precio: '', id_grupo: sub.datoadicional })).correcto, true);
      d = (await portal()).grupos.find((x) => x.nombre === 'Diseño');
      assert.equal(d.subgrupos[0].servicios[0].precio, null, 'sin precio es a cotizar');
      assert.equal(d.desde, null);
      assert.equal((await serv({ id: s.datoadicional, nombre: 'Página web', visible: false, id_grupo: sub.datoadicional })).correcto, true);
      assert.ok(!(await portal()).grupos.some((x) => x.nombre === 'Diseño'), 'sin servicios visibles, el grupo se oculta');
      assert.equal((await adminPlanes()).servicios.find((x) => x.id === s.datoadicional).visible, false, 'el administrador lo sigue viendo');
    });

    it('otro perfil no los administra', async () => {
      const a = await crearParroquia(await usuario('admin43@prueba.bo', 'SUPERADMIN'), 'Parroquia Z', 'parroco.z@prueba.bo');
      await comoApp(await idPorCorreo('parroco.z@prueba.bo'), a);
      assert.equal((await grupo({ nombre: 'Intento' })).correcto, false);
      assert.equal((await serv({ nombre: 'Intento', precio: '1' })).correcto, false);
    });
  });

  it('la empresa edita precios y módulos; otro perfil no', async () => {
    const admin = await usuario('admin4@prueba.bo', 'SUPERADMIN');
    const plan = { transaccion: 'EDITAR_PLAN', precio_mensual: '150', meses_pagados_anual: '10', incluye_parroquias: '1', incluye_templos: '1', incluye_usuarios: '3', extra_parroquia: '80', extra_templo: '30', extra_usuario: '10' };
    assert.equal((await llamar('empresa.p_gestion_plan', plan)).correcto, false);
    await comoApp(admin, null);
    assert.equal((await llamar('empresa.p_gestion_plan', plan)).correcto, true);
    assert.equal(Number((await q('SELECT empresa.f_cotizar_plan(1, 1, 3, NULL) c'))[0].c.mensual), 150);
    const [m] = await q(`SELECT * FROM empresa.f_portal_modulos(true) WHERE codigo = 'WEB'`);
    const r = await llamar('empresa.p_gestion_plan', { transaccion: 'GESTIONAR_MODULO', id: m.id, titulo: m.titulo, descripcion: 'Otra', imagen: m.imagen, estado: 'EN_DESARROLLO', precio_mensual: '45', funciones: ['Una cosa', ' ', 'Otra cosa'] });
    assert.equal(r.correcto, true, r.notificacion);
    const [n] = await q(`SELECT * FROM empresa.f_portal_modulos(true) WHERE codigo = 'WEB'`);
    assert.deepEqual([n.descripcion, Number(n.precio_mensual), n.funciones], ['Otra', 45, ['Una cosa', 'Otra cosa']]);
    assert.equal((await llamar('empresa.p_gestion_plan', { transaccion: 'GESTIONAR_RUBRO', nombre: 'Jardinería' })).correcto, true);
    assert.ok((await q('SELECT empresa.f_portal_colaboradores() c'))[0].c.rubros.some((x) => x.nombre === 'Jardinería'));
  });

  it('un colaborador se postula y la empresa lo acepta; otro perfil no ve su currículum', async () => {
    const admin = await usuario('admin5@prueba.bo', 'SUPERADMIN');
    const { tipos, rubros } = (await q('SELECT empresa.f_portal_colaboradores() c'))[0].c;
    const prof = tipos.find((x) => x.codigo === 'PROFESIONAL').id;
    const datos = { tipo: prof, nombres: 'Luis', apellidos: 'Poma', correo: 'luis@prueba.bo', celular: '71234567', cv_token: 'abc' };
    await c.query('SET LOCAL ROLE pc_app');
    assert.match((await llamar('empresa.p_registrar_colaborador', datos)).notificacion, /rubro/);
    assert.match((await llamar('empresa.p_registrar_colaborador', { ...datos, rubros: [rubros[0].id], celular: '012' })).notificacion, /celular/);
    const r = await llamar('empresa.p_registrar_colaborador', { ...datos, rubros: [rubros[0].id] });
    assert.equal(r.correcto, true, r.notificacion);
    assert.equal((await q('SELECT empresa.f_asociar_cv($1, $2, $3) ok', [r.datoadicional, 'malo', 'x.pdf']))[0].ok, false);
    assert.equal((await q('SELECT empresa.f_asociar_cv($1, $2, $3) ok', [r.datoadicional, 'abc', 'x.pdf']))[0].ok, true);
    assert.equal((await q('SELECT empresa.f_asociar_cv($1, $2, $3) ok', [r.datoadicional, 'abc', 'y.pdf']))[0].ok, false);
    assert.equal((await q('SELECT empresa.f_cv_colaborador($1) a', [r.datoadicional]))[0].a, null);
    await comoApp(admin, null);
    assert.equal((await q('SELECT empresa.f_cv_colaborador($1) a', [r.datoadicional]))[0].a, 'x.pdf');
    assert.equal((await llamar('empresa.p_gestion_colaborador', { id: r.datoadicional, transaccion: 'RECHAZAR_COLABORADOR', motivo: 'no' })).correcto, false);
    assert.equal((await llamar('empresa.p_gestion_colaborador', { id: r.datoadicional, transaccion: 'ACEPTAR_COLABORADOR' })).correcto, true);
    assert.equal((await q('SELECT * FROM empresa.f_listar_colaboradores() WHERE id = $1', [r.datoadicional]))[0].estado, 'ACEPTADO');
  });

  it('una visita registra su solicitud pero no puede leer las de otros', async () => {
    const datos = await solicitud({ mensaje: 'Hola', ip: '10.0.0.1', templos: 3, usuarios: 5 });
    await c.query('SET LOCAL ROLE pc_app');
    const ok = await llamar('empresa.p_registrar_solicitud', datos);
    assert.equal(ok.correcto, true, ok.notificacion);
    const [sede] = await q('SELECT id FROM parametricas.f_directorio_sedes($1, $2) LIMIT 1', ['', datos.id_circunscripcion]);
    const delDirectorio = await llamar('empresa.p_registrar_solicitud', { ...datos, parroquias: [{ id_sede: sede.id }, { nombre: 'Otra parroquia' }] });
    assert.equal(delDirectorio.correcto, true, delDirectorio.notificacion);
    assert.match((await llamar('empresa.p_registrar_solicitud', { ...datos, id_circunscripcion: null })).notificacion, /diócesis/);
    assert.match((await llamar('empresa.p_registrar_solicitud', { ...datos, parroquias: [] })).notificacion, /parroquia/);
    assert.equal((await q('SELECT * FROM empresa.solicitudes_contacto')).length, 0);
    const mala = await llamar('empresa.p_registrar_solicitud', { ...datos, correo: 'sin-arroba' });
    assert.equal(mala.correcto, false);
    await c.query('SAVEPOINT s');
    await assert.rejects(q(`INSERT INTO empresa.solicitudes_contacto (nombre, correo, estado) VALUES ('x', 'x', 'NUEVA')`), /permiso denegado|permission denied/);
    await c.query('ROLLBACK TO SAVEPOINT s');
  });

  it('sólo la empresa ve las solicitudes y las atiende', async () => {
    const admin = await usuario('admin2@prueba.bo', 'SUPERADMIN');
    const datos = await solicitud({ templos: 3, usuarios: 5 });
    await c.query('SET LOCAL ROLE pc_app');
    const { datoadicional: id } = await llamar('empresa.p_registrar_solicitud', datos);
    await comoApp(admin, null);
    assert.ok((await q('SELECT * FROM empresa.f_listar_solicitudes()')).some((s) => s.id_solicitud === id));
    const r = await llamar('empresa.p_gestion_solicitud', { id_solicitud: id, transaccion: 'ATENDER_SOLICITUD' });
    assert.equal(r.correcto, true, r.notificacion);
    const [s] = (await q('SELECT * FROM empresa.f_listar_solicitudes()')).filter((f) => f.id_solicitud === id);
    assert.equal(s.estado, 'ATENDIDA');
    assert.match(s.plan, /Bs 180 al mes · 2 meses gratis/);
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
    assert.match((await llamar('empresa.p_registrar_solicitud', { nombre: 'Rosa Quispe', correo: 'rosa@prueba.bo', telefono: '0123' })).notificacion, /celular/);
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

  describe('participantes como feligreses', () => {
    const ficha = async (id) => (await q('SELECT comun.f_detalle_persona($1) d', [id]))[0].d;
    const delRol = (d, rol) => d.participantes.find((p) => p.rol === rol);

    it('quien se escribe sin elegirlo queda registrado, y padre y madre completan la ficha', async () => {
      const r = await partida({ participantes: [
        { rol: roles.PADRE, nombre: 'Juan Carlos Pérez de la Cruz' }, { rol: roles.MADRE, nombre: 'Eulogia Sarmiento' }, { rol: roles.PADRINO, nombre: 'Mario Averanga Soria' },
      ] });
      assert.equal(r.correcto, true, r.notificacion);
      const d = await detalle(r.datoadicional);
      const padre = await ficha(delRol(d, roles.PADRE).id_persona);
      assert.deepEqual([padre.nombres, padre.primer_apellido, padre.segundo_apellido], ['Juan Carlos', 'Pérez', 'de la Cruz']);
      const madre = await ficha(delRol(d, roles.MADRE).id_persona);
      assert.deepEqual([madre.nombres, madre.primer_apellido, madre.segundo_apellido, madre.documentos], ['Eulogia', 'Sarmiento', null, []]);
      const hijo = await ficha(persona);
      assert.deepEqual([hijo.id_padre, hijo.id_madre], [padre.id_persona, madre.id_persona]);
      assert.equal((await ficha(delRol(d, roles.PADRINO).id_persona)).primer_apellido, 'Averanga');
      assert.equal((await q('SELECT * FROM comun.f_listar_alertas()')).length, 0);
    });

    it('con el mismo nombre crea otro feligrés y avisa, y su CI lo une después', async () => {
      const u = await partida({ participantes: [{ rol: roles.PADRINO, nombre: 'Mario Averanga Soria' }] });
      const d = await partida({ partida: '46', participantes: [{ rol: roles.PADRINO, nombre: 'mario  AVERANGA soria' }] });
      const primero = delRol(await detalle(u.datoadicional), roles.PADRINO).id_persona;
      const segundo = delRol(await detalle(d.datoadicional), roles.PADRINO).id_persona;
      assert.notEqual(primero, segundo);
      const [alerta] = await q('SELECT * FROM comun.f_listar_alertas()');
      assert.deepEqual([alerta.motivo, alerta.id_persona, alerta.id_coincidente], ['NOMBRE', segundo, primero]);
      const ci = await idTipo('TIPO_DOCUMENTO', 'CI_NACIONAL');
      const conCi = (id, extra = {}) => llamar('comun.p_gestion_persona', { transaccion: 'EDITAR_PERSONA', id_persona: id, nombres: 'Mario', primer_apellido: 'Averanga', segundo_apellido: 'Soria', documentos: [{ tipo: ci, numero: '4412345' }], ...extra });
      assert.equal((await conCi(primero)).correcto, true);
      assert.equal((await conCi(segundo)).codigoresultado, -3);
      assert.equal((await conCi(segundo, { confirmar_duplicado: true })).correcto, true);
      await comoApp(parroco, a);
      assert.equal((await llamar('comun.p_gestion_fusion', { transaccion: 'FUSIONAR_PERSONA', id_principal: primero, id_secundaria: segundo })).correcto, true);
      assert.equal(delRol(await detalle(d.datoadicional), roles.PADRINO).id_persona, primero);
    });

    it('elegido de la lista no crea a nadie, y lo que tenía la ficha no se reemplaza', async () => {
      const madre = await alta('Rosa');
      const otraMadre = await alta('Lidia');
      const nombres = (await q('SELECT count(*)::integer n FROM comun.f_listar_personas(NULL, 500)'))[0].n;
      const r = await partida({ participantes: [{ rol: roles.MADRE, id_persona: madre }] });
      assert.equal(delRol(await detalle(r.datoadicional), roles.MADRE).nombre, 'Rosa Quispe');
      assert.equal((await q('SELECT count(*)::integer n FROM comun.f_listar_personas(NULL, 500)'))[0].n, nombres);
      assert.equal((await ficha(persona)).id_madre, madre);
      await partida({ partida: '47', participantes: [{ rol: roles.MADRE, id_persona: otraMadre }] });
      assert.equal((await ficha(persona)).id_madre, madre);
    });

    it('en un matrimonio cada padre completa la ficha de su hijo', async () => {
      const esposa = await alta('Carla');
      const r = await sac({ transaccion: 'SOLICITAR_SACRAMENTO', tipo: matrimonio, id_persona: persona, id_persona_2: esposa, participantes: [{ rol: roles.PADRE_ESPOSA, nombre: 'Luis Vargas' }] });
      assert.equal(r.correcto, true, r.notificacion);
      assert.equal((await ficha(esposa)).id_padre, delRol(await detalle(r.datoadicional), roles.PADRE_ESPOSA).id_persona);
      assert.equal((await ficha(persona)).id_padre, null);
    });

    it('un nombre sin apellido queda como texto, y el feligrés de otra parroquia no se liga', async () => {
      await comoApp(await idPorCorreo('parroco.c@prueba.bo'), otra);
      const ajena = await alta('Ajena');
      await comoApp(secretaria, a);
      const r = await partida({ participantes: [{ rol: roles.PADRINO, nombre: 'Mario' }, { rol: roles.MADRINA, nombre: 'Ana Rojas', id_persona: ajena }] });
      assert.equal(r.correcto, true, r.notificacion);
      const d = await detalle(r.datoadicional);
      assert.deepEqual([delRol(d, roles.PADRINO).nombre, delRol(d, roles.PADRINO).id_persona], ['Mario', null]);
      assert.notEqual(delRol(d, roles.MADRINA).id_persona, ajena);
    });

    it('quien no registra feligreses guarda la partida con el nombre como texto', async () => {
      await comoDueno();
      await q(`DELETE FROM workflow.wf_perfiles_roles WHERE perfil = 'SECRETARIA' AND rol = 'PERSONAS_GESTION'`);
      await comoApp(secretaria, a);
      const r = await partida({ participantes: [{ rol: roles.PADRINO, nombre: 'Mario Averanga' }] });
      assert.equal(r.correcto, true, r.notificacion);
      assert.deepEqual(delRol(await detalle(r.datoadicional), roles.PADRINO).id_persona, null);
    });
  });

  describe('celebrante', () => {
    let cura;

    const celebrantes = async (texto = '') => q('SELECT * FROM sacramentos.f_celebrantes($1, $2)', [bautismo, texto]);
    const clero = async (id) => (await q('SELECT id_clero, celebrante_texto FROM sacramentos.sacramentos WHERE id_sacramento = $1', [id]))[0];

    beforeEach(async () => {
      cura = await usuario('cura.directorio@prueba.bo');
      await asignar(cura, 'VICARIO', otra);
      await q(`INSERT INTO parroquia.directorio_clero (id_usuario, tipo, nombres, apellidos, visible)
               SELECT $1, id_clasificador, 'Pablo', 'Rocha', true FROM parametricas.par_clasificador WHERE codigo = 'SACERDOTE'`, [cura]);
      await comoApp(secretaria, a);
    });

    it('la lista trae el clero de la parroquia y, en negativo, el directorio', async () => {
      const lista = await celebrantes();
      assert.ok(lista.some((c) => c.id === sacerdote));
      assert.ok(lista.some((c) => c.id === -cura));
      assert.ok(!lista.some((c) => c.id === ministro), 'una persona autorizada no bautiza en un registro normal');
      assert.deepEqual((await celebrantes('rocha')).map((c) => c.id), [-cura]);
    });

    it('el texto se vincula si coincide con el clero; si no, queda como texto', async () => {
      const r = await partida({ celebrante_texto: 'P. Rimer Fernandez' });
      assert.deepEqual(await clero(r.datoadicional), { id_clero: sacerdote, celebrante_texto: null });
      const s = await partida({ partida: '46', celebrante_texto: 'P. Antiguo' });
      assert.deepEqual(await clero(s.datoadicional), { id_clero: null, celebrante_texto: 'P. Antiguo' });
    });

    it('en una partida ya celebrada, el del directorio se vincula sin invitación y queda por confirmar', async () => {
      const r = await partida({ id_usuario_directorio: cura });
      assert.equal(r.codigoresultado, 200, r.notificacion);
      const { id_clero: id } = await clero(r.datoadicional);
      await comoDueno();
      const [fila] = await q('SELECT estado, origen, id_usuario FROM parroquia.clero WHERE id_clero = $1', [id]);
      assert.deepEqual(fila, { estado: 'POR_CONFIRMAR', origen: 'EXTERNO', id_usuario: cura });
      assert.equal((await q('SELECT count(*)::integer n FROM parroquia.solicitudes_celebrante WHERE id_usuario = $1', [cura]))[0].n, 0);
      await comoApp(secretaria, a);
      const s = await partida({ partida: '46', id_usuario_directorio: cura });
      assert.equal((await clero(s.datoadicional)).id_clero, id, 'no se duplica en el clero');
    });

    it('en un sacramento por celebrar se le invita, y se vincula cuando acepta', async () => {
      const r = await sac({ transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona, id_usuario_directorio: cura, fecha_programada: hoy, lugar: 'Capilla' });
      assert.equal(r.codigoresultado, 201, r.notificacion);
      assert.match(r.notificacion, /Se invitó a Pablo Rocha/);
      assert.deepEqual(await clero(r.datoadicional), { id_clero: null, celebrante_texto: 'Pablo Rocha' });
      assert.equal((await detalle(r.datoadicional)).invitacion, 'Pablo Rocha');
      const [aviso] = await q('SELECT * FROM sacramentos.f_aviso_celebrante($1)', [r.datoadicional]);
      assert.equal(aviso.correo, 'cura.directorio@prueba.bo');
      assert.ok(!aviso.mensaje.includes('Teresa'), 'el invitado todavía no ve datos de la persona');

      await comoApp(cura, otra);
      const [inv] = await q('SELECT * FROM parroquia.f_mis_invitaciones()');
      const acepta = await llamar('misas.p_gestion_solicitud', { transaccion: 'ACEPTAR_INVITACION', id_solicitud: inv.id_solicitud });
      assert.match(acepta.notificacion, /celebrante del sacramento/);
      await comoApp(secretaria, a);
      const v = await clero(r.datoadicional);
      assert.ok(v.id_clero);
      assert.equal(v.celebrante_texto, null);
      assert.equal((await detalle(r.datoadicional)).invitacion, null);
    });

    it('si se elige a otro celebrante, la invitación pendiente se cancela', async () => {
      const r = await sac({ transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona, id_usuario_directorio: cura });
      const e = await sac({ id_sacramento: r.datoadicional, transaccion: 'EDITAR_SACRAMENTO', id_persona: persona, id_clero: sacerdote });
      assert.equal(e.correcto, true, e.notificacion);
      await comoDueno();
      assert.equal((await q('SELECT estado FROM parroquia.solicitudes_celebrante WHERE id_sacramento = $1', [r.datoadicional]))[0].estado, 'CANCELADA');
    });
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
    // También está el párroco de la prueba, que se agrega solo al clero.
    assert.ok(lista.some((l) => l.id === sacerdote) && !lista.some((l) => l.id === ministro), JSON.stringify(lista));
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

  it('emiten secretaría y párroco, no el vicario; un borrador se edita y un concluido no', async () => {
    await comoApp(vicario, a);
    assert.equal((await generar({})).correcto, false);
    assert.ok((await q('SELECT * FROM sacramentos.f_listar_certificados()')).length >= 0);
    await comoApp(parroco, a);
    const delParroco = await generar({ numero: '111000' });
    assert.equal(delParroco.correcto, true, delParroco.notificacion);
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

  it('carga la escala de La Paz y los conceptos propios de cada parroquia', async () => {
    const filas = await q('SELECT * FROM parroquia.f_listar_aranceles()');
    assert.equal(filas.length, 16);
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
    assert.equal((await q('SELECT * FROM empresa.f_listar_escala($1)', [lapaz])).length, 17);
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

describe('requisitos y preparación de los sacramentos', () => {
  let admin, a, secretaria, sacristan, bautismo, matrimonio, domingo, persona, persona2, slug;

  const id = async (g, x) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, x]))[0].id;
  const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
  const prep = (d) => llamar('sacramentos.p_gestion_preparacion', { transaccion: 'EDITAR_PREPARACION', ...d });
  const config = async () => (await q('SELECT sacramentos.f_preparacion() d'))[0].d;
  const anonimo = async () => {
    await c.query('RESET ROLE');
    await q("SELECT set_config('pc.id_parroquia', '', true), set_config('pc.id_usuario', '', true), set_config('pc.clave_maestra', $1, true)", [MAESTRA]);
    await c.query('SET LOCAL ROLE pc_app');
  };
  const publica = async () => { await anonimo(); return (await q('SELECT web.f_preparacion_publica($1) d', [slug]))[0].d; };
  const reservar = async (d) => { await anonimo(); return (await q('SELECT web.f_reservar_catequesis($1, $2, null) r', [slug, d]))[0].r; };
  const sinModulo = async (codigo) => {
    await comoDueno();
    await q(`UPDATE empresa.suscripciones SET modulos = array_remove(modulos, (SELECT id_portal_modulo FROM empresa.portal_modulos WHERE codigo = $2))
              WHERE id_suscripcion = (SELECT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = $1)`, [a, codigo]);
  };
  const sugeridos = (s) => s.sugerido.requisitos;

  beforeEach(async () => {
    admin = await usuario('admin.req@prueba.bo', 'SUPERADMIN');
    a = await crearParroquia(admin, 'Parroquia Villa Copacabana', 'parroco.req@prueba.bo');
    secretaria = await usuario('sec.req@prueba.bo');
    sacristan = await usuario('sac.req@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', a);
    await asignar(sacristan, 'SACRISTAN', a);
    await comoDueno();
    slug = `villa-copacabana-${a}`;
    await q('UPDATE web.paginas SET slug = $2 WHERE id_parroquia = $1', [a, slug]);
    await comoApp(secretaria, a);
    bautismo = await id('TIPO_SACRAMENTO', 'BAUTISMO');
    matrimonio = await id('TIPO_SACRAMENTO', 'MATRIMONIO');
    domingo = await id('DIA_SEMANA', 'DOMINGO');
    persona = (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Rosa', primer_apellido: 'Quispe' })).datoadicional;
    persona2 = (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Mario', primer_apellido: 'Condori' })).datoadicional;
  });

  it('cada parroquia marca qué sacramento pide requisitos y curso, con los sugeridos y sus límites', async () => {
    const d = await config();
    assert.equal(d.puede_editar, true);
    assert.deepEqual(d.sacramentos.map((s) => s.nombre), ['Bautismo', 'Primera Comunión', 'Confirmación', 'Matrimonio', 'Unción de los enfermos']);
    const b = d.sacramentos.find((s) => s.id === bautismo);
    assert.equal(b.pide_requisitos, false, 'nada viene marcado: lo marca la parroquia');
    assert.ok(sugeridos(b).some((r) => r.seccion === 'Padrinos casados'), 'los sugeridos vienen de los modelos');
    assert.ok(d.sacramentos.every((s) => s.sugerido.requisitos.length), 'todos los sacramentos traen requisitos sugeridos');

    assert.match((await prep({ tipo: bautismo, pide_requisitos: true, requisitos: [] })).notificacion, /al menos un requisito/);
    assert.match((await prep({ tipo: bautismo, pide_requisitos: true, requisitos: [{ nombre: 'x' }] })).notificacion, /Requisito 1/);
    assert.match((await prep({ tipo: bautismo, pide_curso: true, curso_texto: '' })).notificacion, /Describa el curso/);
    assert.match((await prep({ tipo: await id('TIPO_SACRAMENTO', 'RECONCILIACION') })).notificacion, /Elija el sacramento/);
    const r = await prep({ tipo: bautismo, pide_requisitos: true, publicar_requisitos: true, requisitos: sugeridos(b), pide_curso: true, curso_texto: b.sugerido.curso_texto,
      publicar_curso: true, indicaciones: 'Todo en folder amarillo' });
    assert.equal(r.correcto, true, r.notificacion);
    const b2 = (await config()).sacramentos.find((s) => s.id === bautismo);
    assert.deepEqual(b2.requisitos.map((x) => x.nombre), sugeridos(b).map((x) => x.nombre), 'se guardan en el orden en que se anotan');
    assert.equal(b2.publicar_curso, true);
    // Sin pedir requisitos, no se publican.
    assert.equal((await prep({ tipo: matrimonio, pide_requisitos: false, publicar_requisitos: true, requisitos: [] })).correcto, true);
    assert.equal((await config()).sacramentos.find((s) => s.id === matrimonio).publicar_requisitos, false);

    await comoApp(sacristan, a);
    assert.equal(await config(), null, 'quien no gestiona sacramentos no la ve');
    assert.match((await prep({ tipo: bautismo })).notificacion, /denegada/);
  });

  it('la casilla de Catequesis es el «pide curso», y al programar avisa según el módulo', async () => {
    assert.equal((await llamar('catequesis.p_gestion_requisito', { transaccion: 'EDITAR_REQUISITO', tipo: bautismo, exige: true })).correcto, true);
    const b = (await config()).sacramentos.find((s) => s.id === bautismo);
    assert.equal(b.pide_curso, true);
    assert.match(b.curso_texto, /Cursillos/, 'toma la descripción sugerida');
    assert.equal((await q('SELECT exige FROM catequesis.f_listar_requisitos() WHERE id = $1', [bautismo]))[0].exige, true);
    assert.equal((await prep({ tipo: bautismo, pide_requisitos: true, requisitos: [{ seccion: 'Padres', nombre: 'Fotocopia del carnet' }], pide_curso: true, curso_texto: b.curso_texto })).correcto, true);

    const programar = async () => {
      const s = (await llamar('sacramentos.p_gestion_sacramento', { transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona })).datoadicional;
      return llamar('sacramentos.p_gestion_sacramento', { id_sacramento: s, transaccion: 'PROGRAMAR_SACRAMENTO', id_persona: persona, fecha_programada: dia(3) });
    };
    const con = await programar();
    assert.equal(con.correcto, true, con.notificacion);
    assert.match(con.notificacion, /no tiene catequesis aprobada.*revise que haya presentado los requisitos/);

    await sinModulo('CATEQUESIS');
    await comoApp(secretaria, a);
    const sin = await programar();
    assert.equal(sin.correcto, true, sin.notificacion);
    assert.match(sin.notificacion, /pide pasar el curso o la catequesis/, 'sin el módulo se sabe igual que pide curso');
    assert.doesNotMatch(sin.notificacion, /aprobada/);
  });

  it('la página muestra lo publicado y, en el pedido, lo del sacramento que se puede pedir', async () => {
    const d = await config();
    const b = d.sacramentos.find((s) => s.id === bautismo);
    const m = d.sacramentos.find((s) => s.id === matrimonio);
    await prep({ tipo: bautismo, pide_requisitos: true, publicar_requisitos: true, requisitos: sugeridos(b), indicaciones: 'Todo en folder amarillo' });
    await prep({ tipo: matrimonio, pide_requisitos: true, publicar_requisitos: false, requisitos: sugeridos(m) });
    let w = await publica();
    assert.deepEqual(w.map((x) => x.nombre), ['Bautismo'], 'el matrimonio no está publicado ni se pide por la página');
    assert.equal(w[0].requisitos_publicos, true);
    assert.equal(w[0].indicaciones, 'Todo en folder amarillo');

    await comoDueno();
    await q('UPDATE web.paginas SET solicitudes = true WHERE id_parroquia = $1', [a]);
    await q('INSERT INTO web.sacramentos_pedido (id_parroquia, sacramento, habilitado, dias_min, dias_max) VALUES ($1, $2, true, 60, 400)', [a, matrimonio]);
    w = await publica();
    const mw = w.find((x) => x.nombre === 'Matrimonio');
    assert.equal(mw.requisitos_publicos, false, 'no va en la sección');
    assert.ok(mw.requisitos.length, 'pero el pedido avisa qué llevar');

    await sinModulo('WEB');
    assert.deepEqual(await publica(), [], 'sin el módulo de la página no se muestra');
  });

  it('reserva de cupo desde la página: varias personas, cupo, hasta el inicio y la secretaría confirma', async () => {
    const b = (await config()).sacramentos.find((s) => s.id === bautismo);
    await prep({ tipo: bautismo, pide_curso: true, curso_texto: b.sugerido.curso_texto, publicar_curso: true });
    const curso = (d) => llamar('catequesis.p_gestion_curso', d);
    const c1 = (await curso({ transaccion: 'CREAR_CURSO', tipo: bautismo, nombre: 'Cursillo prebautismal enero', fecha_inicio: dia(5), fecha_fin: dia(40), porcentaje_minimo: 75 })).datoadicional;
    assert.match((await curso({ transaccion: 'GESTIONAR_GRUPO', id_curso: c1, nombre: 'Sábados', dia_semana: domingo, hora: '19:30', cupo: '0' })).notificacion, /cupo/);
    const g = await curso({ transaccion: 'GESTIONAR_GRUPO', id_curso: c1, nombre: 'Sábados', dia_semana: domingo, hora: '19:30', cupo: '3' });
    assert.equal(g.correcto, true, g.notificacion);
    const g1 = g.datoadicional;

    const w = await publica();
    assert.equal(w[0].curso.cursos[0].grupos[0].libres, 3);
    const base = { id_grupo: g1, nombre: 'Juana Mamani', telefono: '71234567', personas: [{ nombre: 'Juana Mamani', ci: '4567890', quien: 'Madre' }, { nombre: 'Luis Choque', quien: 'Padrino' }] };
    assert.match((await reservar({ ...base, personas: [] })).mensaje, /al menos a una persona/);
    assert.match((await reservar({ ...base, telefono: '0123' })).mensaje, /celular/);
    assert.match((await reservar({ ...base, personas: [{ nombre: 'Ana', ci: '<script>' }] })).mensaje, /carnet/);
    const ok = await reservar(base);
    assert.equal(ok.correcto, true, ok.mensaje);
    assert.match(ok.aviso.personas, /Luis Choque \(Padrino\)/);
    const lleno = await reservar(base);
    assert.equal(lleno.lleno, true);
    assert.match(lleno.mensaje, /Queda un solo lugar/, 'la reserva pendiente ocupa cupo');
    assert.equal((await publica())[0].curso.cursos[0].grupos[0].libres, 1);
    await comoDueno();
    const [{ cif }] = await q('SELECT personas_cif::text cif FROM catequesis.reservas WHERE id_curso = $1', [c1]);
    assert.ok(!cif.includes('Luis'), 'las personas se guardan cifradas');

    // Confirmar: se elige a cada persona en feligreses y queda inscrita.
    await comoApp(secretaria, a);
    const [r] = (await q('SELECT catequesis.f_reservas() d'))[0].d;
    assert.deepEqual(r.personas.map((x) => x.nombre), ['Juana Mamani', 'Luis Choque']);
    assert.equal((await q('SELECT catequesis.f_reservas_por_confirmar() n'))[0].n, 1);
    const res = (d) => llamar('catequesis.p_gestion_reserva', { id_reserva: r.id, ...d });
    assert.match((await res({ transaccion: 'CONFIRMAR_RESERVA', personas: [{}, {}] })).notificacion, /al menos a una persona/);
    assert.match((await res({ transaccion: 'DESCARTAR_RESERVA' })).notificacion, /motivo/);
    const conf = await res({ transaccion: 'CONFIRMAR_RESERVA', personas: [{ id_persona: persona }, { id_persona: persona2 }] });
    assert.equal(conf.correcto, true, conf.notificacion);
    assert.match(conf.notificacion, /2 personas inscritas/);
    const det = (await q('SELECT catequesis.f_detalle_curso($1) d', [c1]))[0].d;
    assert.equal(det.inscritos.length, 2);
    assert.deepEqual([det.grupos[0].cupo, det.grupos[0].ocupados], [3, 2], 'confirmada, la reserva deja su lugar a los inscritos');
    assert.equal((await res({ transaccion: 'CONFIRMAR_RESERVA', personas: [{ id_persona: persona }] })).correcto, false, 'ya fue confirmada');

    // Dentro del sistema se sigue inscribiendo con el curso abierto, aunque pase el cupo (avisa).
    const p3 = (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Elena', primer_apellido: 'Rojas' })).datoadicional;
    const p4 = (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Pedro', primer_apellido: 'Vargas' })).datoadicional;
    assert.equal((await llamar('catequesis.p_gestion_inscripcion', { transaccion: 'INSCRIBIR', id_curso: c1, id_grupo: g1, id_persona: p3 })).notificacion, 'Inscrito');
    assert.match((await llamar('catequesis.p_gestion_inscripcion', { transaccion: 'INSCRIBIR', id_curso: c1, id_grupo: g1, id_persona: p4 })).notificacion, /pasó su cupo/);

    // Por la página, sólo hasta el día de inicio.
    await comoDueno();
    await q('UPDATE catequesis.cursos SET fecha_inicio = current_date - 1 WHERE id_curso = $1', [c1]);
    await q('UPDATE catequesis.grupos SET cupo = NULL WHERE id_grupo = $1', [g1]);
    assert.match((await reservar(base)).mensaje, /ya empezó/);
    assert.deepEqual((await publica())[0].curso.cursos, [], 'el curso ya empezado no se ofrece');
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

  it('agrega varios ministros de un grupo y uno de ellos queda de encargado', async () => {
    const persona = async (nombres) => (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres, primer_apellido: 'Mamani' })).datoadicional;
    const [p1, p2] = [await persona('Rosa'), await persona('Hugo')];
    assert.equal((await llamar('sacramentos.p_agregar_ministros', { personas: [] })).correcto, false);
    let r = await llamar('sacramentos.p_agregar_ministros', { personas: [p1, p2] });
    assert.equal(r.correcto, true, r.notificacion);
    assert.equal(r.notificacion, 'Se agregaron 2 ministros');
    const grupo = r.datoadicional;
    r = await llamar('sacramentos.p_agregar_ministros', { id_grupo: grupo, personas: [p1] });
    assert.match(r.notificacion, /1 ya estaba en el grupo/);
    const p = (await q('SELECT sacramentos.f_parametros_comunion() p'))[0].p;
    assert.equal(p.puede_agregar_ministros, true);
    assert.deepEqual(p.grupos_ministros.map((g) => g.id), [grupo]);
    const rosa = p.ministros.find((m) => m.nombre === 'Rosa Mamani');
    assert.match(rosa.id, /^M\d+$/);
    assert.ok(p.ministros.some((m) => m.id === `C${ministro}`), 'el clero sigue en la lista');
    const miembro = Number(rosa.id.slice(1));
    assert.equal((await com(base({ id_clero: ministro, id_miembro: miembro }))).correcto, false, 'un solo encargado');
    r = await com(base({ id_miembro: miembro }));
    assert.equal(r.correcto, true, r.notificacion);
    const [fila] = await q('SELECT encargado, ministro FROM sacramentos.f_listar_comunion($1)', [lunes]);
    assert.deepEqual(fila, { encargado: rosa.id, ministro: 'Rosa Mamani' });
    // Sin el permiso de Comunión a domicilio no se agregan ministros.
    await comoApp(sacristan, a);
    assert.equal((await llamar('sacramentos.p_agregar_ministros', { personas: [p1] })).correcto, false);
  });

  it('el párroco activa el control de la entrega y se marca cada visita', async () => {
    const r = await com(base());
    assert.equal(r.correcto, true, r.notificacion);
    const visita = { id_comunion: r.datoadicional, fecha: dia(0) };
    assert.equal((await q('SELECT sacramentos.f_parametros_comunion() p'))[0].p.control_entrega, false, 'empieza apagado');
    assert.equal((await llamar('sacramentos.p_entrega_comunion', visita)).correcto, false, 'sin control no se marca');
    assert.equal((await llamar('sacramentos.p_control_entrega_comunion', { activo: true })).correcto, false, 'sólo el párroco');
    await comoApp(parroco, a);
    assert.equal((await llamar('sacramentos.p_control_entrega_comunion', { activo: true })).correcto, true);
    await comoApp(secretaria, a);
    assert.equal((await llamar('sacramentos.p_entrega_comunion', { ...visita, fecha: dia(1) })).correcto, false, 'fecha futura');
    let m = await llamar('sacramentos.p_entrega_comunion', visita);
    assert.equal(m.correcto, true, m.notificacion);
    let [fila] = await q('SELECT entregada, entregada_por FROM sacramentos.f_listar_comunion($1)', [lunes]);
    assert.equal(fila.entregada, true);
    assert.ok(fila.entregada_por);
    const pdf = await comunionPdf({ parroquia: 'Parroquia A', lunes, encargado: 'Sin encargado asignado', visitas: await q('SELECT * FROM sacramentos.f_listar_comunion($1)', [lunes]) });
    assert.equal(Buffer.from(pdf).subarray(0, 4).toString(), '%PDF');
    m = await llamar('sacramentos.p_entrega_comunion', { ...visita, entregada: false });
    assert.equal(m.correcto, true, m.notificacion);
    [fila] = await q('SELECT entregada FROM sacramentos.f_listar_comunion($1)', [lunes]);
    assert.equal(fila.entregada, false);
  });

  it('el estipendio del sacramento sale del arancel y no se puede cambiar desde el formulario', async () => {
    await comoApp(parroco, a);
    await llamar('parroquia.p_gestion_arancel', { transaccion: 'ACEPTAR_ESCALA' });
    await comoApp(secretaria, a);
    const bautismo = (await q(`SELECT id FROM parametricas.f_clasificador('TIPO_SACRAMENTO') WHERE codigo = 'BAUTISMO'`))[0].id;
    const persona = (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Teresa', primer_apellido: 'Quispe' })).datoadicional;
    const s = (await llamar('sacramentos.p_gestion_sacramento', { transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona, estipendio: '1' })).datoadicional;
    let d = (await q('SELECT sacramentos.f_detalle($1) d', [s]))[0].d;
    assert.equal(Number(d.estipendio), 100);
    await llamar('sacramentos.p_gestion_sacramento', { id_sacramento: s, transaccion: 'EDITAR_SACRAMENTO', id_persona: persona, estipendio: '5', estipendio_pagado: true, estipendio_recibo: 'R-15' });
    d = (await q('SELECT sacramentos.f_detalle($1) d', [s]))[0].d;
    assert.deepEqual([Number(d.estipendio), d.estipendio_pagado, d.estipendio_recibo], [100, false, null]);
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
    await llamar('sacramentos.p_gestion_libro', { transaccion: 'CREAR_LIBRO', tipo: bautismo, numero: '7' });
    await llamar('sacramentos.p_gestion_libro', { transaccion: 'CREAR_LIBRO', tipo: matrimonio, numero: '2' });
  });

  it('un libro que no existe no se crea: la fila se rechaza', async () => {
    const id = await iniciar(bautismo);
    assert.match((await fila(id, base({ libro: '99' }))).notificacion, /libro 99 no existe/);
    assert.equal((await q(`SELECT count(*)::int n FROM sacramentos.f_listar_libros($1) WHERE numero = '99'`, [bautismo]))[0].n, 0);
    const col = (await q('SELECT * FROM sacramentos.f_columnas_importacion($1)', [bautismo])).find((c) => c.clave === 'libro');
    assert.deepEqual([col.tipo, col.opciones], ['LISTA', ['7']]);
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

  it('importa las filas válidas y rechaza las demás sin dejar personas sueltas', async () => {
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
    const [existente] = await q(`SELECT id FROM sacramentos.f_listar_libros($1) WHERE numero = '1'`, [bautismo]);
    const libro = existente?.id ?? (await llamar('sacramentos.p_gestion_libro', { transaccion: 'CREAR_LIBRO', tipo: bautismo, numero: '1' })).datoadicional;
    const r = await trab({ transaccion: 'SOLICITAR_TRANSCRIPCION', tipo: bautismo, libros: [libro], registros_estimados: 1000 });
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

  it('el operador sólo registra en los libros del trabajo', async () => {
    const id = await solicitar();
    await comoApp(parroco, a);
    await llamar('sacramentos.p_gestion_libro', { transaccion: 'CREAR_LIBRO', tipo: bautismo, numero: '2' });
    await asignar2(id);
    await comoApp(operador, a);
    const imp = (await transcribir({ accion: 'EN_LINEA', id_trabajo: id })).datoadicional;
    assert.match((await llamar('sacramentos.p_importar_partida', fila(imp, '1', { libro: '2' }))).notificacion, /no pertenece a este trabajo/);
    assert.equal((await llamar('sacramentos.p_importar_partida', fila(imp, '1'))).correcto, true);
    assert.deepEqual((await q('SELECT libros FROM empresa.f_listar_transcripciones() WHERE id_trabajo = $1', [id]))[0].libros.map((l) => l.numero), ['1']);
  });

  it('cotiza todo el volumen al precio de su tramo', async () => {
    assert.deepEqual([Number((await cotizar(500)).monto), Number((await cotizar(1000)).monto), Number((await cotizar(2001)).monto)], [600, 900, 1600.8]);
    const id = await solicitar();
    const [t] = await q('SELECT * FROM empresa.f_listar_transcripciones() WHERE id_trabajo = $1', [id]);
    assert.equal(Number(t.monto_cotizado), 900);
  });

  it('sólo el párroco solicita, y sin operadores asignados nadie transcribe', async () => {
    await comoApp(secretaria, a);
    assert.equal((await trab({ transaccion: 'SOLICITAR_TRANSCRIPCION', tipo: bautismo, libros: [1], registros_estimados: 10 })).correcto, false);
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
    assert.match((await llamar('sacramentos.p_importar_partida', fila(imp.datoadicional, '2', { libro: '77' }))).notificacion, /no existe/);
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
    // El párroco y el vicario de la prueba también están en el clero (se agregan solos al darles el perfil).
    assert.ok(propuestos.some((p) => p.id === padre2) && !propuestos.some((p) => p.id === padre1), JSON.stringify(propuestos));
  });

  it('también choca con un sacramento programado del mismo celebrante', async () => {
    const bautismo = await id('TIPO_SACRAMENTO', 'BAUTISMO');
    const persona = (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Ana', primer_apellido: 'Poma' })).datoadicional;
    const s = (await llamar('sacramentos.p_gestion_sacramento', { transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona })).datoadicional;
    await llamar('sacramentos.p_gestion_sacramento', { id_sacramento: s, transaccion: 'PROGRAMAR_SACRAMENTO', id_persona: persona, fecha_programada: dia(3), hora: '19:30', id_clero: padre1 });
    assert.match((await misa({ transaccion: 'PROGRAMAR_MISA', tipo_misa: comunitaria, fecha: dia(3), hora: '19:00', duracion_min: 60, id_templo: templo, id_clero: padre1 })).notificacion, /programado a las 19:30: Bautismo/);
  });

  describe('choques de sacramentos', () => {
    let bautismo;
    const sacramento = (d) => llamar('sacramentos.p_gestion_sacramento', d);
    const programar = async (extra) => {
      const persona = (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Ana', primer_apellido: `Poma${Math.random()}` })).datoadicional;
      const s = (await sacramento({ transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona })).datoadicional;
      const r = await sacramento({ id_sacramento: s, transaccion: 'PROGRAMAR_SACRAMENTO', id_persona: persona, fecha_programada: dia(3), ...extra });
      return { ...r, s, persona };
    };
    const fila = async (s) => { await comoDueno(); const [x] = await q('SELECT * FROM sacramentos.sacramentos WHERE id_sacramento = $1', [s]); await comoApp(secretaria, a); return x; };

    beforeEach(async () => { bautismo = await id('TIPO_SACRAMENTO', 'BAUTISMO'); });

    it('no se programa sobre una misa del celebrante ni del templo', async () => {
      await nueva();
      assert.match((await programar({ hora: '19:30', id_clero: padre1, id_templo: capilla })).notificacion, /celebrante ya tiene una misa a las 19:00/);
      assert.match((await programar({ hora: '19:15', id_clero: padre2, id_templo: templo })).notificacion, /templo ya tiene una misa a las 19:00/);
      // La duración propia decide: 45 minutos antes de la misa no choca, 60 sí.
      assert.equal((await programar({ hora: '18:00', duracion_min: 45, id_clero: padre2, id_templo: templo })).correcto, true);
      assert.match((await programar({ hora: '18:30', duracion_min: 60, id_clero: padre2, id_templo: capilla })).notificacion, /programado a las 18:00: Bautismo/);
      assert.match((await programar({ hora: '18:30', duracion_min: 5, id_clero: padre2, id_templo: capilla })).notificacion, /entre 10 y 600/);
    });

    it('los bautizos en grupo no chocan entre sí, pero ocupan al celebrante y al templo', async () => {
      const uno = await programar({ hora: '10:00', id_clero: padre1, id_templo: templo });
      assert.equal(uno.correcto, true, uno.notificacion);
      assert.equal(Number((await fila(uno.s)).duracion_min), 60);
      assert.equal((await programar({ hora: '10:00', id_clero: padre1, id_templo: templo })).correcto, true);
      assert.match((await programar({ hora: '10:30', id_clero: padre2, id_templo: templo })).notificacion, /templo está ocupado a las 10:00: Bautismo/);
      assert.match((await programar({ hora: '10:00', id_clero: padre1, id_templo: capilla })).notificacion, /celebrante tiene programado a las 10:00/);
      assert.match((await misa({ transaccion: 'PROGRAMAR_MISA', tipo_misa: comunitaria, fecha: dia(3), hora: '10:30', duracion_min: 60, id_templo: templo, id_clero: padre2 })).notificacion, /templo está ocupado a las 10:00/);
      // Al reprogramarse no choca consigo mismo.
      assert.equal((await sacramento({ id_sacramento: uno.s, transaccion: 'EDITAR_SACRAMENTO', id_persona: uno.persona, fecha_programada: dia(3), hora: '10:00', id_clero: padre1, id_templo: templo })).correcto, true);
    });

    it('dentro de una misa toma su horario, la sigue y no deja cancelarla', async () => {
      const m = await nueva();
      const r = await programar({ id_misa: m, fecha_programada: dia(9), hora: '07:00', id_clero: padre1 });
      assert.equal(r.correcto, true, r.notificacion);
      let x = await fila(r.s);
      assert.deepEqual([x.fecha_programada.toLocaleDateString('en-CA'), x.hora, x.duracion_min, x.id_templo, x.lugar], [dia(3), '19:00:00', 60, templo, 'Templo San Agustín']);
      assert.equal((await det(m)).sacramentos.length, 1);

      assert.equal((await misa({ transaccion: 'EDITAR_MISA', id_misa: m, tipo_misa: comunitaria, fecha: dia(4), hora: '20:00', duracion_min: 90, id_templo: capilla, id_clero: padre1 })).correcto, true);
      x = await fila(r.s);
      assert.deepEqual([x.fecha_programada.toLocaleDateString('en-CA'), x.hora, x.duracion_min, x.lugar], [dia(4), '20:00:00', 90, 'Capilla Villa Fátima']);
      assert.match((await misa({ transaccion: 'CANCELAR_MISA', id_misa: m, motivo: 'Lluvia fuerte' })).notificacion, /sacramentos programados dentro/);

      // Si el sacramento tiene otro celebrante, al mover la misa también debe estar libre.
      const otro = await programar({ id_misa: m, id_clero: padre2 });
      assert.equal(otro.correcto, true, otro.notificacion);
      await misa({ transaccion: 'PROGRAMAR_MISA', tipo_misa: comunitaria, fecha: dia(4), hora: '07:00', duracion_min: 60, id_templo: templo, id_clero: padre2 });
      assert.match((await misa({ transaccion: 'EDITAR_MISA', id_misa: m, tipo_misa: comunitaria, fecha: dia(4), hora: '06:30', duracion_min: 60, id_templo: capilla, id_clero: padre1 })).notificacion, /celebrante de bautismo dentro de la misa/);
    });

    it('no acepta una misa cancelada ni pasada', async () => {
      const m = await nueva({ hora: '07:00' });
      await misa({ transaccion: 'CANCELAR_MISA', id_misa: m, motivo: 'Lluvia fuerte' });
      assert.match((await programar({ id_misa: m })).notificacion, /misa programada de hoy en adelante/);
    });

    it('la invitación aceptada no asigna a un celebrante ocupado', async () => {
      await nueva();
      const r = await programar({ hora: '19:30', id_templo: capilla });
      assert.equal(r.correcto, true, r.notificacion);
      await comoDueno();
      assert.match((await q('SELECT sacramentos.f_asignar_aceptado($1, $2) m', [r.s, padre1]))[0].m, /celebrante ya tiene una misa/);
      assert.equal((await q('SELECT sacramentos.f_asignar_aceptado($1, $2) m', [r.s, padre2]))[0].m, null);
      assert.equal((await q('SELECT id_clero FROM sacramentos.sacramentos WHERE id_sacramento = $1', [r.s]))[0].id_clero, padre2);
    });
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

  it('un pedido con varias intenciones se registra entero y se cobra con un solo recibo', async () => {
    const m = await nueva();
    const r = await llamar('misas.p_registrar_intenciones', { id_misa: m, solicitante: 'Familia Rojas', celular: '71234567', intenciones: [
      { tipo: salud, nombres: ['Ana Rojas', 'Luis Rojas'].join('\n'), cantidad: 2 },
      { tipo: difunto, nombres: ['Juan Rojas', 'Rosa Mamani', 'Pedro Rojas'].join('\n'), cantidad: 3 },
    ] });
    assert.equal(r.correcto, true, r.notificacion);
    const lote = (await det(m)).intenciones.filter((i) => i.id_lote === r.datoadicional);
    assert.deepEqual(lote.map((i) => [i.cantidad, i.solicitante]).sort(), [[2, 'Familia Rojas'], [3, 'Familia Rojas']]);
    // Todo o nada: si una falla, no queda ninguna del pedido.
    const mal = await llamar('misas.p_registrar_intenciones', { id_misa: m, intenciones: [{ tipo: salud, nombres: 'Carla Pérez' }, { tipo: salud, nombres: '' }] });
    assert.match(mal.notificacion, /^Intención 2:/);
    assert.equal((await det(m)).intenciones.length, 2);

    const efectivo = await id('MEDIO_PAGO', 'EFECTIVO');
    const lista = lote.map((i) => i.id_intencion);
    const c = await llamar('cobros.p_cobrar_varios', { origen: 'INTENCION', ids: lista, medio: efectivo });
    assert.equal(c.correcto, true, c.notificacion);
    const cobros = await Promise.all(lista.map(async (x) => (await q('SELECT cobros.f_estado_cobro($1, $2) e', ['INTENCION', x]))[0].e.cobro));
    assert.ok(cobros.every(Boolean));
    assert.equal(new Set(cobros.map((x) => x.numero)).size, 1);
    const comp = (await q('SELECT cobros.f_comprobante($1) c', [c.datoadicional]))[0].c;
    assert.equal(comp.lineas.length, 2);
    assert.equal(Number(comp.monto), cobros.reduce((s, x) => s + Number(x.monto), 0));
    assert.match((await llamar('cobros.p_cobrar_varios', { origen: 'INTENCION', ids: lista, medio: efectivo })).notificacion, /ya tiene un cobro/);
    // Al corregir uno, el recibo compartido se anula y todos pasan al nuevo.
    const k = await llamar('cobros.p_gestion_cobro', { transaccion: 'CORREGIR_COBRO', id_cobro: cobros[0].id_cobro, motivo: 'Pagó por QR', medio: await id('MEDIO_PAGO', 'QR'), referencia: 'QR-77' });
    assert.equal(k.correcto, true, k.notificacion);
    const despues = await Promise.all(lista.map(async (x) => (await q('SELECT cobros.f_estado_cobro($1, $2) e', ['INTENCION', x]))[0].e.cobro.numero));
    assert.equal(new Set(despues).size, 1);
    assert.notEqual(despues[0], cobros[0].numero);
  });

  it('lo que un formulario escribe del feligrés pasa a su registro sin borrar lo que ya tenía', async () => {
    const p = (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Elena', primer_apellido: 'Choque', celular: '71111111', direccion: 'Calle 1' })).datoadicional;
    const contacto = (d) => llamar('comun.p_actualizar_contacto', { id_persona: p, ...d });
    const ficha = async () => (await q('SELECT comun.f_detalle_persona($1) d', [p]))[0].d;
    let r = await contacto({ celular: '72222222', direccion: '', correo: 'elena@prueba.bo' });
    assert.equal(r.correcto, true, r.notificacion);
    assert.match(r.notificacion, /celular, correo/);
    assert.deepEqual([(await ficha()).celular, (await ficha()).direccion, (await ficha()).correo], ['72222222', 'Calle 1', 'elena@prueba.bo']);
    r = await contacto({ celular: '72222222' });
    assert.equal(r.datoadicional, 0);
    assert.match((await contacto({ celular: '0123' })).notificacion, /8 dígitos/);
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
    // El vicario quedó solo en el clero al recibir el perfil; aquí se lo vincula al registro que celebra la misa.
    const propio = (await q('SELECT id_clero FROM parroquia.clero WHERE id_usuario = $1 AND id_parroquia = $2', [vicario, a]))[0]?.id_clero;
    assert.ok(propio, 'el vicario se agrega solo al clero');
    assert.equal((await llamar('misas.p_vincular_clero', { id_clero: propio, id_usuario: null })).correcto, true);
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
    // Al darle el perfil de vicario quedó solo en el clero (con el nombre de su usuario): se lo pasa a su registro propio.
    const propio = (await q('SELECT id_clero FROM parroquia.clero WHERE id_usuario = $1 AND id_parroquia = $2', [padreB, b]))[0]?.id_clero;
    if (propio && propio !== cB) await llamar('misas.p_vincular_clero', { id_clero: propio, id_usuario: null });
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
    assert.ok(!(await q('SELECT * FROM parroquia.f_buscar_directorio($1)', [''])).some((d) => d.nombre === 'Mario Ríos'));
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

describe('cobros, ajustes y talonarios', () => {
  let admin, a, otra, parroco, secretaria, sacristan, bautismo, primera, persona, sac, efectivo, qr;

  const id = async (g, x) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, x]))[0].id;
  const cobro = (d) => llamar('cobros.p_gestion_cobro', d);
  const ajuste = (d) => llamar('cobros.p_gestion_ajuste', d);
  const tal = (d) => llamar('cobros.p_gestion_talonario', d);
  const estado = async (o, x) => (await q('SELECT cobros.f_estado_cobro($1, $2) e', [o, x]))[0].e;
  const nuevoSac = async (tipo = bautismo) => (await llamar('sacramentos.p_gestion_sacramento', { transaccion: 'SOLICITAR_SACRAMENTO', tipo, id_persona: persona })).datoadicional;
  const pagar = (x, extra = {}) => cobro({ transaccion: 'REGISTRAR_COBRO', origen: 'SACRAMENTO', id_origen: x, medio: efectivo, ...extra });

  beforeEach(async () => {
    admin = await usuario('admin17@prueba.bo', 'SUPERADMIN');
    a = await crearParroquia(admin, 'Parroquia San Agustín', 'parroco.a@prueba.bo');
    otra = await crearParroquia(admin, 'Parroquia Santa Ana', 'parroco.c@prueba.bo');
    parroco = await idPorCorreo('parroco.a@prueba.bo');
    secretaria = await usuario('sec12@prueba.bo');
    sacristan = await usuario('sac12@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', a);
    await asignar(sacristan, 'SACRISTAN', a);
    await comoApp(parroco, a);
    await llamar('parroquia.p_gestion_arancel', { transaccion: 'ACEPTAR_ESCALA' });
    await comoApp(secretaria, a);
    bautismo = await id('TIPO_SACRAMENTO', 'BAUTISMO');
    primera = await id('TIPO_SACRAMENTO', 'PRIMERA_COMUNION');
    efectivo = await id('MEDIO_PAGO', 'EFECTIVO');
    qr = await id('MEDIO_PAGO', 'QR');
    persona = (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Ana', primer_apellido: 'Poma' })).datoadicional;
    sac = await nuevoSac();
  });

  it('sin talonario emite un recibo automático con la sigla de la parroquia', async () => {
    const r = await pagar(sac);
    assert.equal(r.correcto, true, r.notificacion);
    const e = await estado('SACRAMENTO', sac);
    assert.match(e.cobro.numero, new RegExp('^SA-REC-' + new Date().getFullYear() + '-000001$'));
    assert.equal(Number(e.cobro.monto), 100);
    const d = (await q('SELECT sacramentos.f_detalle($1) d', [sac]))[0].d;
    assert.deepEqual([d.estipendio_pagado, d.estipendio_recibo], [true, e.cobro.numero]);
    assert.match((await pagar(sac)).notificacion, /Ya tiene un cobro/);
    assert.match((await llamar('sacramentos.p_gestion_sacramento', { id_sacramento: sac, transaccion: 'ANULAR_SACRAMENTO', id_persona: persona })).notificacion, /no se puede anular/);
  });

  it('sin arancel no se cobra, y marcado en 0 tampoco, pero por no corresponder', async () => {
    const s = await nuevoSac(primera);
    assert.equal((await estado('SACRAMENTO', s)).sin_configurar, true);
    assert.match((await pagar(s)).notificacion, /definir este concepto/);
    await comoApp(parroco, a);
    const { concepto } = (await q(`SELECT concepto FROM parroquia.f_listar_aranceles() WHERE codigo = 'PRIMERA_COMUNION'`))[0];
    assert.equal((await llamar('parroquia.p_gestion_arancel', { transaccion: 'EDITAR_ARANCEL', concepto, monto: '0' })).correcto, true);
    await comoApp(secretaria, a);
    const e = await estado('SACRAMENTO', s);
    assert.deepEqual([e.no_cobra, e.puede_cobrar], [true, false]);
    assert.match((await pagar(s)).notificacion, /no se cobra/);
  });

  it('secretaría pide otro monto, sólo el párroco lo autoriza y exonerar es llevarlo a 0', async () => {
    const pedido = { transaccion: 'SOLICITAR_AJUSTE', origen: 'SACRAMENTO', id_origen: sac, monto: '50', motivo: 'Familia de escasos recursos' };
    assert.equal((await ajuste({ ...pedido, motivo: 'no' })).correcto, false);
    const r = await ajuste(pedido);
    assert.equal(r.correcto, true, r.notificacion);
    assert.equal(Number((await estado('SACRAMENTO', sac)).monto), 100);
    assert.equal((await ajuste({ transaccion: 'APROBAR_AJUSTE', id_ajuste: r.datoadicional })).correcto, false);
    await comoApp(parroco, a);
    assert.equal((await q('SELECT cobros.f_contar_ajustes() n'))[0].n, 1);
    assert.equal((await ajuste({ transaccion: 'APROBAR_AJUSTE', id_ajuste: r.datoadicional })).correcto, true);
    await comoApp(secretaria, a);
    assert.equal(Number((await estado('SACRAMENTO', sac)).monto), 50);
    assert.equal((await pagar(sac)).correcto, true);
    assert.equal(Number((await estado('SACRAMENTO', sac)).cobro.monto), 50);
    const otro = await nuevoSac();
    await comoApp(parroco, a);
    assert.equal((await ajuste({ transaccion: 'FIJAR_MONTO', origen: 'SACRAMENTO', id_origen: otro, monto: '0', motivo: 'Exonerado por el párroco' })).correcto, true);
    await comoApp(secretaria, a);
    const e = await estado('SACRAMENTO', otro);
    assert.deepEqual([e.exonerado, e.puede_cobrar], [true, false]);
    assert.equal((await q('SELECT sacramentos.f_detalle($1) d', [otro]))[0].d.estipendio_exonerado, true);
  });

  it('el talonario preimpreso sugiere el siguiente, no repite y se agota', async () => {
    assert.equal((await tal({ transaccion: 'CREAR_TALONARIO', tipo: 'PREIMPRESO', nombre: 'Talonario 1', desde: '0001001', hasta: '0001003' })).correcto, false);
    await comoApp(parroco, a);
    const r = await tal({ transaccion: 'CREAR_TALONARIO', tipo: 'PREIMPRESO', nombre: 'Talonario 1', desde: '0001001', hasta: '0001003' });
    assert.equal(r.correcto, true, r.notificacion);
    assert.match((await tal({ transaccion: 'CREAR_TALONARIO', tipo: 'PREIMPRESO', nombre: 'Otro', desde: '0001002', hasta: '0001009' })).notificacion, /se cruza/);
    await comoApp(secretaria, a);
    const t = r.datoadicional;
    assert.equal((await pagar(sac)).correcto, true);
    assert.equal((await estado('SACRAMENTO', sac)).cobro.numero, '0001001');
    const s2 = await nuevoSac();
    assert.match((await pagar(s2, { id_talonario: t, numero: '0001001' })).notificacion, /ya fue usado/);
    assert.match((await pagar(s2, { id_talonario: t, numero: '9' })).notificacion, /debe estar entre 0001001 y 0001003/);
    assert.equal((await tal({ transaccion: 'ANULAR_RECIBO', id_talonario: t, numero: '0001002', motivo: 'Hoja rota' })).correcto, true);
    assert.equal((await pagar(s2, { id_talonario: t })).correcto, true);
    assert.equal((await estado('SACRAMENTO', s2)).cobro.numero, '0001003');
    assert.equal((await q('SELECT * FROM cobros.f_listar_recibos_anulados()'))[0].numero, '0001002');
    await comoApp(parroco, a);
    assert.equal((await q('SELECT estado FROM cobros.f_listar_talonarios() WHERE id = $1', [t]))[0].estado, 'AGOTADO');
  });

  it('con varios talonarios se elige uno, y el automático usa su código', async () => {
    await comoApp(parroco, a);
    assert.equal((await tal({ transaccion: 'CREAR_TALONARIO', tipo: 'AUTOMATICO', nombre: 'Secretaría', codigo: 'sec' })).correcto, true);
    await comoApp(secretaria, a);
    const [t] = (await q('SELECT cobros.f_parametros() p'))[0].p.talonarios;
    await comoApp(parroco, a);
    await tal({ transaccion: 'CREAR_TALONARIO', tipo: 'AUTOMATICO', nombre: 'Despacho', codigo: 'DES' });
    await comoApp(secretaria, a);
    assert.match((await pagar(sac)).notificacion, /Elija el talonario/);
    assert.equal((await pagar(sac, { id_talonario: t.id })).correcto, true);
    assert.match((await estado('SACRAMENTO', sac)).cobro.numero, /^SA-(SEC|DES)-/);
  });

  it('QR y transferencia piden referencia; el comprobante trae el detalle', async () => {
    assert.match((await pagar(sac, { medio: qr })).notificacion, /referencia/);
    const r = await pagar(sac, { medio: qr, referencia: 'QR-778' });
    assert.equal(r.correcto, true, r.notificacion);
    const c = (await q('SELECT cobros.f_comprobante($1) c', [r.datoadicional]))[0].c;
    assert.deepEqual([c.concepto, c.detalle, c.referencia, c.automatico], ['Bautismo', 'Ana Poma', 'QR-778', true]);
  });

  it('un cobro no se anula: se anula el recibo y el mismo cobro recibe otro', async () => {
    const r = await pagar(sac);
    const anterior = (await estado('SACRAMENTO', sac)).cobro.numero;
    assert.equal((await cobro({ transaccion: 'ANULAR_COBRO', id_cobro: r.datoadicional, motivo: 'Se cobró de más' })).correcto, false);
    assert.equal((await cobro({ transaccion: 'CORREGIR_COBRO', id_cobro: r.datoadicional, motivo: 'no' })).correcto, false);
    const c = await cobro({ transaccion: 'CORREGIR_COBRO', id_cobro: r.datoadicional, motivo: 'Se llenó mal' });
    assert.equal(c.correcto, true, c.notificacion);
    assert.match(c.notificacion, /Cobro corregido/);
    assert.equal(c.datoadicional, r.datoadicional);

    const e = await estado('SACRAMENTO', sac);
    assert.match(e.cobro.numero, /000002$/);
    assert.equal(e.cobro.id_cobro, r.datoadicional);
    assert.equal(Number(e.cobro.monto), 100);
    assert.deepEqual(e.cobro.recibos_anulados, [{ numero: anterior, motivo: 'Se llenó mal' }]);
    assert.equal(e.puede_cobrar, false);
    assert.equal(e.correccion.puede_corregir, true);

    const d = (await q('SELECT sacramentos.f_detalle($1) d', [sac]))[0].d;
    assert.deepEqual([d.estipendio_pagado, d.estipendio_recibo], [true, e.cobro.numero]);
    const [lista] = await q('SELECT * FROM cobros.f_listar_cobros($1, $2)', ['2020-01-01', '2100-01-01']);
    assert.deepEqual([lista.estado, lista.numero, lista.recibos_anulados, lista.correccion.puede_corregir], ['REGISTRADO', e.cobro.numero, anterior, true]);
    await comoApp(parroco, a);
    const [anulado] = await q('SELECT * FROM cobros.f_listar_recibos_anulados()');
    assert.deepEqual([anulado.numero, anulado.motivo, anulado.reemplazo], [anterior, 'Se llenó mal', e.cobro.numero]);
  });

  it('el recibo que reemplaza respeta el talonario y no repite números', async () => {
    await comoApp(parroco, a);
    const t = (await tal({ transaccion: 'CREAR_TALONARIO', tipo: 'PREIMPRESO', nombre: 'Talonario 1', desde: '0001001', hasta: '0001003' })).datoadicional;
    await comoApp(secretaria, a);
    const r = await pagar(sac, { id_talonario: t });
    const cambio = (extra) => cobro({ transaccion: 'CORREGIR_COBRO', id_cobro: r.datoadicional, motivo: 'Hoja mal llenada', ...extra });
    assert.match((await cambio({ numero: '0001001' })).notificacion, /ya fue usado/);
    assert.match((await cambio({ numero: '9' })).notificacion, /debe estar entre/);
    assert.equal((await estado('SACRAMENTO', sac)).cobro.numero, '0001001', 'si falla, conserva su recibo');
    assert.equal((await cambio({ numero: '0001003' })).correcto, true);
    assert.equal((await estado('SACRAMENTO', sac)).cobro.numero, '0001003');
    assert.match((await cambio({ numero: '0001001' })).notificacion, /ya fue usado/);
  });

  describe('corrección de cobros', () => {
    const corregir = (id_cobro, extra = {}) => cobro({ transaccion: 'CORREGIR_COBRO', id_cobro, motivo: 'Se registró mal', ...extra });
    const pedido = (d) => llamar('cobros.p_gestion_correccion', d);
    const atrasar = async (id_cobro) => {
      await comoDueno();
      await q(`UPDATE cobros.cobros SET fecha = now() - interval '3 days' WHERE id_cobro = $1`, [id_cobro]);
      await comoApp(secretaria, a);
    };

    it('del mismo día se corrige medio y referencia, y el contador también puede', async () => {
      const contador = await usuario('contador12@prueba.bo');
      await asignar(contador, 'CONTADOR', a);
      await comoApp(secretaria, a);
      const r = await pagar(sac);
      assert.equal((await estado('SACRAMENTO', sac)).correccion.del_dia, true);
      assert.match((await corregir(r.datoadicional, { medio: qr })).notificacion, /referencia/);
      assert.equal((await corregir(r.datoadicional, { medio: qr, referencia: 'QR-1' })).correcto, true);
      let e = await estado('SACRAMENTO', sac);
      assert.deepEqual([e.cobro.medio, e.cobro.referencia, Number(e.cobro.monto)], ['QR', 'QR-1', 100]);
      await comoApp(contador, a);
      assert.equal((await corregir(r.datoadicional, { medio: efectivo, referencia: '' })).correcto, true);
      e = await estado('SACRAMENTO', sac);
      assert.deepEqual([e.cobro.medio, e.cobro.referencia], ['Efectivo', null]);
      assert.equal(e.cobro.recibos_anulados.length, 2);
      const lista = await q('SELECT * FROM cobros.f_listar_correcciones()');
      assert.deepEqual(lista.map((k) => k.estado), ['APLICADA', 'APLICADA']);
      assert.ok(lista.some((k) => k.antes.medio === 'QR' && k.despues.medio === 'Efectivo'));
    });

    it('un perfil sin permiso no corrige', async () => {
      const r = await pagar(sac);
      await comoApp(sacristan, a);
      assert.equal((await corregir(r.datoadicional)).correcto, false);
      assert.equal((await pedido({ transaccion: 'SOLICITAR_CORRECCION', id_cobro: r.datoadicional, motivo: 'Quiero corregir' })).correcto, false);
    });

    it('de días pasados, secretaría necesita la autorización del párroco y vale una sola vez', async () => {
      const r = await pagar(sac);
      const id = r.datoadicional;
      assert.match((await pedido({ transaccion: 'SOLICITAR_CORRECCION', id_cobro: id, motivo: 'Es de hoy' })).notificacion, /no necesita/);
      await atrasar(id);
      let c = (await estado('SACRAMENTO', sac)).correccion;
      assert.deepEqual([c.del_dia, c.puede_corregir, c.puede_pedir], [false, false, true]);
      assert.match((await corregir(id)).notificacion, /autorización del párroco/);

      assert.equal((await pedido({ transaccion: 'SOLICITAR_CORRECCION', id_cobro: id, motivo: 'no' })).correcto, false);
      const p = await pedido({ transaccion: 'SOLICITAR_CORRECCION', id_cobro: id, motivo: 'Fue por QR' });
      assert.equal(p.correcto, true, p.notificacion);
      assert.match((await pedido({ transaccion: 'SOLICITAR_CORRECCION', id_cobro: id, motivo: 'Otra vez' })).notificacion, /ya hay uno/);
      assert.equal((await pedido({ transaccion: 'AUTORIZAR_CORRECCION', id_correccion: p.datoadicional })).correcto, false, 'secretaría no se autoriza');
      assert.match((await corregir(id)).notificacion, /autorización del párroco/);

      await comoApp(parroco, a);
      assert.equal((await q('SELECT cobros.f_contar_ajustes() n'))[0].n, 1);
      assert.equal((await pedido({ transaccion: 'AUTORIZAR_CORRECCION', id_correccion: p.datoadicional })).correcto, true);

      const otra2 = await usuario('sec12b@prueba.bo');
      await asignar(otra2, 'SECRETARIA', a);
      await comoApp(otra2, a);
      assert.equal((await corregir(id)).correcto, false, 'sólo quien pidió la aplica');

      await comoApp(secretaria, a);
      c = (await estado('SACRAMENTO', sac)).correccion;
      assert.equal(c.puede_corregir, true);
      const fecha = (await estado('SACRAMENTO', sac)).cobro.fecha;
      assert.equal((await corregir(id, { medio: qr, referencia: 'QR-9' })).correcto, true);
      const e = await estado('SACRAMENTO', sac);
      assert.equal(e.cobro.fecha, fecha, 'conserva la fecha del cobro');
      assert.match((await corregir(id)).notificacion, /autorización del párroco/, 'no sirve dos veces');
      assert.equal(e.correccion.puede_pedir, true);
      assert.equal(e.correccion.pedido, null);
    });

    it('un pedido rechazado no permite corregir; el párroco corrige directo', async () => {
      const { datoadicional: id } = await pagar(sac);
      await atrasar(id);
      const p = await pedido({ transaccion: 'SOLICITAR_CORRECCION', id_cobro: id, motivo: 'Fue por QR' });
      await comoApp(parroco, a);
      assert.equal((await pedido({ transaccion: 'RECHAZAR_CORRECCION', id_correccion: p.datoadicional })).correcto, true);
      await comoApp(secretaria, a);
      const c = (await estado('SACRAMENTO', sac)).correccion;
      assert.deepEqual([c.puede_corregir, c.puede_pedir, c.pedido.estado], [false, true, 'RECHAZADA']);
      await comoApp(parroco, a);
      assert.deepEqual([(await estado('SACRAMENTO', sac)).correccion.puede_corregir, (await estado('SACRAMENTO', sac)).correccion.puede_pedir], [true, false]);
      assert.equal((await corregir(id)).correcto, true);
    });

    it('el monto no se escribe: toma el ajuste autorizado o el arancel, y no se exonera lo cobrado', async () => {
      const { datoadicional: id } = await pagar(sac);
      assert.equal((await corregir(id, { monto: 1 })).correcto, true);
      assert.equal(Number((await estado('SACRAMENTO', sac)).cobro.monto), 100, 'un monto escrito se ignora');
      assert.match((await ajuste({ transaccion: 'SOLICITAR_AJUSTE', origen: 'SACRAMENTO', id_origen: sac, monto: 0, motivo: 'Exonerar' })).notificacion, /mayor a cero/);
      const aj = await ajuste({ transaccion: 'SOLICITAR_AJUSTE', origen: 'SACRAMENTO', id_origen: sac, monto: 60, motivo: 'Se cobró de más' });
      assert.equal(aj.correcto, true, aj.notificacion);
      assert.equal((await corregir(id, { actualizar_monto: true })).correcto, true);
      assert.equal(Number((await estado('SACRAMENTO', sac)).cobro.monto), 100, 'sin autorizar sigue el arancel');
      await comoApp(parroco, a);
      assert.equal((await ajuste({ transaccion: 'APROBAR_AJUSTE', id_ajuste: aj.datoadicional })).correcto, true);
      await comoApp(secretaria, a);
      assert.equal(Number((await estado('SACRAMENTO', sac)).cobro.monto), 100, 'autorizar no cambia lo cobrado hasta corregir');
      assert.equal((await corregir(id, { actualizar_monto: true })).correcto, true);
      assert.equal(Number((await estado('SACRAMENTO', sac)).cobro.monto), 60);
      assert.equal(Number((await q('SELECT sacramentos.f_detalle($1) d', [sac]))[0].d.estipendio), 60);
    });

    it('un cobro al servicio equivocado se mueve a otro sin cobrar, y el primero se puede anular', async () => {
      const { datoadicional: id } = await pagar(sac);
      const correcto = await nuevoSac();
      const yaCobrado = await nuevoSac();
      await pagar(yaCobrado);
      const lista = await q('SELECT * FROM cobros.f_servicios_por_cobrar($1)', ['']);
      assert.ok(lista.some((s) => s.id === `SACRAMENTO:${correcto}`));
      assert.ok(!lista.some((s) => s.id === `SACRAMENTO:${sac}` || s.id === `SACRAMENTO:${yaCobrado}`), 'sólo ofrece lo que falta cobrar');

      assert.match((await corregir(id, { servicio: `SACRAMENTO:${yaCobrado}` })).notificacion, /ya tiene un cobro/);
      assert.match((await corregir(id, { servicio: `SACRAMENTO:${sac}` })).notificacion, /distinto/);
      assert.match((await corregir(id, { servicio: 'SACRAMENTO:0' })).notificacion, /no existe/);
      assert.match((await corregir(id, { servicio: 'x; DROP' })).notificacion, /Elija el servicio/);
      assert.equal((await corregir(id, { servicio: `SACRAMENTO:${correcto}` })).correcto, true);

      const viejo = await estado('SACRAMENTO', sac);
      const nuevo = await estado('SACRAMENTO', correcto);
      assert.deepEqual([viejo.cobro, viejo.puede_cobrar], [null, true]);
      assert.equal(nuevo.cobro.id_cobro, id);
      const detalle = async (x) => (await q('SELECT sacramentos.f_detalle($1) d', [x]))[0].d.estipendio_pagado;
      assert.deepEqual([await detalle(sac), await detalle(correcto)], [false, true]);
      assert.equal((await llamar('sacramentos.p_gestion_sacramento', { id_sacramento: sac, transaccion: 'ANULAR_SACRAMENTO', id_persona: persona })).correcto, true);
    });

    it('no se ve ni se corrige el cobro de otra parroquia', async () => {
      const { datoadicional: id } = await pagar(sac);
      await comoApp(await idPorCorreo('parroco.c@prueba.bo'), otra);
      assert.equal((await corregir(id)).correcto, false);
      assert.equal((await q('SELECT cobros.f_correccion($1) c', [id]))[0].c, null);
      assert.equal((await q('SELECT * FROM cobros.f_listar_correcciones()')).length, 0);
    });
  });

  it('la sigla no se repite entre parroquias y un perfil sin permiso no cobra', async () => {
    await comoApp(parroco, a);
    assert.equal((await tal({ transaccion: 'EDITAR_SIGLA', sigla: 'sag' })).correcto, true);
    await comoApp(await idPorCorreo('parroco.c@prueba.bo'), otra);
    assert.match((await tal({ transaccion: 'EDITAR_SIGLA', sigla: 'SAG' })).notificacion, /otra parroquia/);
    await comoApp(sacristan, a);
    assert.equal((await pagar(sac)).correcto, false);
    assert.equal((await q('SELECT * FROM cobros.f_listar_cobros($1, $2)', ['2020-01-01', '2100-01-01'])).length, 0);
  });
});

describe('contabilidad', () => {
  let admin, a, otra, parroco, secretaria, contador, vicario, banco, caja, efectivo, qr, diezmos, servicios, bautismo, persona;

  const id = async (g, x) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, x]))[0].id;
  const categoria = async (c) => (await q('SELECT id_categoria FROM contabilidad.categorias WHERE codigo = $1 AND id_parroquia IS NULL', [c]))[0].id_categoria;
  const cuenta = (d) => llamar('contabilidad.p_gestion_cuenta', d);
  const mov = (d) => llamar('contabilidad.p_gestion_movimiento', { transaccion: 'REGISTRAR_MOVIMIENTO', tipo: 'INGRESO', fecha: hoy(), monto: 100, descripcion: 'Donación', ...d });
  const catalogo = (d) => llamar('contabilidad.p_gestion_catalogo', d);
  const periodo = (d) => llamar('contabilidad.p_gestion_periodo', d);
  const permiso = (perfil, habilitado) => llamar('contabilidad.p_gestion_permiso', { transaccion: 'EDITAR_PERMISO_CONTABILIDAD', perfil, habilitado });
  const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/La_Paz' });
  const mes = (n) => { const [y, m] = hoy().split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 10); };
  const saldo = async (c) => { await comoDueno(); const [{ s }] = await q('SELECT contabilidad.f_saldo($1) s', [c]); return Number(s); };
  const movs = () => q('SELECT * FROM contabilidad.f_listar_movimientos($1, $2, NULL, NULL, NULL, NULL)', ['2000-01-01', '2100-01-01']);
  const delOrigen = async (o, x) => { await comoDueno(); return q('SELECT * FROM contabilidad.movimientos WHERE origen = $1 AND id_origen = $2 ORDER BY id_movimiento', [o, x]); };
  const nuevaCuentaBanco = (extra = {}) => cuenta({ transaccion: 'CREAR_CUENTA', tipo: banco, nombre: 'Cuenta corriente', banco: 'BNB', numero: '123', fecha_saldo: mes(-3), saldo_inicial: 1000, ...extra });
  const cajaDe = (u, extra = {}) => cuenta({ transaccion: 'CREAR_CUENTA', tipo: caja, nombre: 'Caja de secretaría', id_responsable: u, fecha_saldo: mes(-3), saldo_inicial: 50, ...extra });

  beforeEach(async () => {
    admin = await usuario('admin18@prueba.bo', 'SUPERADMIN');
    a = await crearParroquia(admin, 'Parroquia San Agustín', 'parroco.a@prueba.bo');
    otra = await crearParroquia(admin, 'Parroquia Santa Ana', 'parroco.c@prueba.bo');
    parroco = await idPorCorreo('parroco.a@prueba.bo');
    secretaria = await usuario('sec18@prueba.bo');
    contador = await usuario('con18@prueba.bo');
    vicario = await usuario('vic18@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', a);
    await asignar(contador, 'CONTADOR', a);
    await asignar(vicario, 'VICARIO', a);
    await comoApp(parroco, a);
    await llamar('parroquia.p_gestion_arancel', { transaccion: 'ACEPTAR_ESCALA' });
    banco = await id('TIPO_CUENTA', 'BANCO');
    caja = await id('TIPO_CUENTA', 'CAJA');
    efectivo = await id('MEDIO_PAGO', 'EFECTIVO');
    qr = await id('MEDIO_PAGO', 'QR');
    bautismo = await id('TIPO_SACRAMENTO', 'BAUTISMO');
    await comoDueno();
    diezmos = await categoria('DIEZMOS');
    servicios = await categoria('SERVICIOS');
    await comoApp(parroco, a);
    persona = (await llamar('comun.p_gestion_persona', { transaccion: 'CREAR_PERSONA', nombres: 'Ana', primer_apellido: 'Poma' })).datoadicional;
  });

  describe('cuentas', () => {
    it('una caja es de una persona, y el saldo inicial es al primer día de un mes dentro del límite', async () => {
      assert.match((await cuenta({ transaccion: 'CREAR_CUENTA', tipo: caja, nombre: 'Caja', fecha_saldo: mes(0) })).notificacion, /responsable/);
      assert.match((await cajaDe(secretaria, { fecha_saldo: `${mes(0).slice(0, 8)}15` })).notificacion, /primer día/);
      assert.match((await cajaDe(secretaria, { fecha_saldo: mes(-25) })).notificacion, /debe estar entre/);
      assert.match((await cajaDe(secretaria, { fecha_saldo: mes(1) })).notificacion, /debe estar entre/);
      assert.equal((await cajaDe(secretaria, { fecha_saldo: mes(-24) })).correcto, true);
      assert.match((await cajaDe(secretaria)).notificacion, /una sola/);
      assert.match((await cajaDe(await usuario('ajeno18@prueba.bo'))).notificacion, /usuario de la parroquia/);
    });

    it('un banco pide su banco; secretaría no crea cuentas y sólo ve la suya', async () => {
      assert.match((await nuevaCuentaBanco({ banco: '' })).notificacion, /banco/);
      const b = (await nuevaCuentaBanco()).datoadicional;
      const c = (await cajaDe(secretaria)).datoadicional;
      await comoApp(secretaria, a);
      assert.equal((await nuevaCuentaBanco()).correcto, false);
      assert.deepEqual((await q('SELECT id FROM contabilidad.f_cuentas_visibles()')).map((x) => x.id), [c]);
      await comoApp(contador, a);
      assert.equal((await q('SELECT id FROM contabilidad.f_cuentas_visibles()')).length, 2);
      assert.equal(Number((await q('SELECT saldo FROM contabilidad.f_cuentas_visibles() WHERE id = $1', [b]))[0].saldo), 1000);
    });

    it('una cuenta con saldo no se inhabilita', async () => {
      const b = (await nuevaCuentaBanco()).datoadicional;
      assert.match((await cuenta({ transaccion: 'INHABILITAR_CUENTA', id_cuenta: b })).notificacion, /tiene saldo/);
      const v = (await nuevaCuentaBanco({ saldo_inicial: 0, nombre: 'Vacía' })).datoadicional;
      assert.equal((await cuenta({ transaccion: 'INHABILITAR_CUENTA', id_cuenta: v })).correcto, true);
    });
  });

  describe('movimientos', () => {
    let b, c;
    beforeEach(async () => {
      b = (await nuevaCuentaBanco()).datoadicional;
      c = (await cajaDe(secretaria)).datoadicional;
    });

    it('ingreso, gasto y transferencia mueven el saldo, con comprobante numerado', async () => {
      const r = await mov({ id_cuenta: b, id_categoria: diezmos, medio: efectivo });
      assert.equal(r.correcto, true, r.notificacion);
      assert.match(r.notificacion, new RegExp(`CMP-${hoy().slice(0, 4)}-000001`));
      assert.equal(await saldo(b), 1100);
      await comoApp(parroco, a);
      assert.equal((await mov({ id_cuenta: b, tipo: 'GASTO', id_categoria: servicios, monto: 30, descripcion: 'Luz', medio: efectivo })).correcto, true);
      assert.equal(await saldo(b), 1070);
      await comoApp(parroco, a);
      assert.equal((await mov({ id_cuenta: b, tipo: 'TRANSFERENCIA', id_cuenta_destino: c, monto: 70, descripcion: 'Cambio para caja' })).correcto, true);
      assert.deepEqual([await saldo(b), await saldo(c)], [1000, 120]);
      await comoApp(parroco, a);
      const [t] = await movs();
      assert.deepEqual([t.tipo, t.cuenta_destino], ['TRANSFERENCIA', 'Caja de secretaría']);
      const [{ c: comprobante }] = await q('SELECT contabilidad.f_comprobante($1) c', [t.id_movimiento]);
      assert.equal(comprobante.titulo, 'COMPROBANTE DE TRANSFERENCIA');
    });

    it('valida categoría, centro, referencia y fechas', async () => {
      assert.match((await mov({ id_cuenta: b, id_categoria: servicios })).notificacion, /categoría de ingreso/);
      assert.match((await mov({ id_cuenta: b, id_categoria: diezmos, medio: qr })).notificacion, /referencia/);
      assert.match((await mov({ id_cuenta: b, id_categoria: diezmos, id_centro: 999999 })).notificacion, /centro de costo/);
      assert.match((await mov({ id_cuenta: b, id_categoria: diezmos, monto: 0 })).notificacion, /mayor a 0/);
      const manana = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
      assert.match((await mov({ id_cuenta: b, id_categoria: diezmos, fecha: manana })).notificacion, /futura/);
      assert.match((await mov({ id_cuenta: b, id_categoria: diezmos, fecha: mes(-4) })).notificacion, /empieza/);
      assert.equal((await mov({ id_cuenta: b, id_categoria: diezmos, fecha: mes(-3) })).correcto, true);
      assert.match((await mov({ id_cuenta: b, tipo: 'TRANSFERENCIA', id_cuenta_destino: b, descripcion: 'A sí misma' })).notificacion, /otra cuenta/);
    });

    it('secretaría sólo registra en su caja y anula lo del día; lo pasado, quien administra', async () => {
      await comoApp(secretaria, a);
      assert.match((await mov({ id_cuenta: b, id_categoria: diezmos })).notificacion, /propia caja/);
      const r = await mov({ id_cuenta: c, id_categoria: diezmos });
      assert.equal(r.correcto, true, r.notificacion);
      const anular = (m, motivo = 'Se registró mal') => llamar('contabilidad.p_gestion_movimiento', { transaccion: 'ANULAR_MOVIMIENTO', id_movimiento: m, motivo });
      assert.equal((await anular(r.datoadicional, 'no')).correcto, false);
      assert.equal((await anular(r.datoadicional)).correcto, true);
      assert.equal(await saldo(c), 50);

      await comoApp(secretaria, a);
      const v = await mov({ id_cuenta: c, id_categoria: diezmos, fecha: mes(-1) });
      assert.equal(v.correcto, true, v.notificacion);
      assert.match((await anular(v.datoadicional)).notificacion, /días pasados/);
      await comoApp(contador, a);
      assert.equal((await anular(v.datoadicional)).correcto, true);
    });

    it('secretaría no ve los movimientos del banco', async () => {
      await mov({ id_cuenta: b, id_categoria: diezmos });
      await comoApp(secretaria, a);
      await mov({ id_cuenta: c, id_categoria: diezmos });
      assert.equal((await movs()).length, 1);
    });

    it('una cajita registra su apertura con su categoría, y una subcategoría cuenta en su principal', async () => {
      const k = (await catalogo({ transaccion: 'CREAR_CAJITA', nombre: 'Cajita del atrio', ubicacion: 'Atrio', id_categoria: diezmos })).datoadicional;
      assert.match((await catalogo({ transaccion: 'CREAR_CAJITA', nombre: 'Sin lugar', id_categoria: diezmos })).notificacion, /dónde está/);
      assert.equal((await catalogo({ transaccion: 'CREAR_CAJITA', nombre: 'De gasto', ubicacion: 'x', id_categoria: servicios })).correcto, false);
      const r = await mov({ id_cuenta: b, id_cajita: k, tipo: 'GASTO', descripcion: 'Apertura' });
      assert.equal(r.correcto, true, r.notificacion);
      const [c1] = await q('SELECT * FROM contabilidad.f_cajitas()');
      assert.deepEqual([Number(c1.total_gestion), c1.categoria], [100, 'Diezmos']);
      const s = (await catalogo({ transaccion: 'CREAR_CATEGORIA', id_padre: diezmos, nombre: 'Diezmo de agosto' })).datoadicional;
      assert.equal((await mov({ id_cuenta: b, id_categoria: s })).correcto, true);
      assert.equal((await q('SELECT count(*)::integer n FROM contabilidad.f_listar_movimientos($1, $2, NULL, NULL, $3, NULL)', ['2000-01-01', '2100-01-01', diezmos]))[0].n, 2);
      await comoApp(await idPorCorreo('parroco.c@prueba.bo'), otra);
      assert.ok(!(await q('SELECT id FROM contabilidad.f_categorias()')).some((x) => x.id === s), 'la subcategoría es de esa parroquia');
    });
  });

  describe('integración automática', () => {
    const sacramento = async () => (await llamar('sacramentos.p_gestion_sacramento', { transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona })).datoadicional;
    const cobrar = (s, extra = {}) => llamar('cobros.p_gestion_cobro', { transaccion: 'REGISTRAR_COBRO', origen: 'SACRAMENTO', id_origen: s, medio: efectivo, ...extra });

    it('un cobro entra a la caja de quien cobra y su corrección actualiza el movimiento', async () => {
      await comoApp(secretaria, a);
      const s = await sacramento();
      const r = await cobrar(s);
      assert.equal(r.correcto, true, r.notificacion);
      let [m] = await delOrigen('COBRO', r.datoadicional);
      assert.deepEqual([Number(m.monto), m.tipo, m.medio], [100, 'INGRESO', undefined]);
      assert.equal(m.id_medio, efectivo);
      assert.match(m.descripcion, /Bautismo · recibo/);
      assert.ok(!m.descripcion.includes('Ana'), 'no guarda el nombre en claro');
      const [{ nombre, id_responsable: resp }] = await q('SELECT * FROM contabilidad.cuentas WHERE id_cuenta = $1', [m.id_cuenta]);
      assert.equal(resp, secretaria);
      assert.match(nombre, /^Caja de /);

      await comoApp(secretaria, a);
      assert.equal((await llamar('cobros.p_gestion_cobro', { transaccion: 'CORREGIR_COBRO', id_cobro: r.datoadicional, motivo: 'Fue por QR', medio: qr, referencia: 'QR-1' })).correcto, true);
      const lista = await delOrigen('COBRO', r.datoadicional);
      assert.equal(lista.length, 1, 'corrige, no duplica');
      assert.equal(lista[0].id_medio, qr);
      assert.equal(lista[0].numero, m.numero);
      assert.match(lista[0].referencia, /000002$/);
      assert.equal(await saldo(m.id_cuenta), 100);
    });

    it('un mes cerrado no admite corregir sus cobros', async () => {
      await comoApp(secretaria, a);
      const s = await sacramento();
      const { datoadicional: c } = await cobrar(s);
      await comoDueno();
      await q(`UPDATE cobros.cobros SET fecha = $1::date + interval '12 hours' WHERE id_cobro = $2`, [mes(-1), c]);
      await q(`UPDATE contabilidad.movimientos SET fecha = $1 WHERE origen = 'COBRO' AND id_origen = $2`, [mes(-1), c]);
      await comoApp(contador, a);
      assert.equal((await periodo({ transaccion: 'CERRAR_PERIODO', periodo: mes(-1) })).correcto, true);
      await comoApp(parroco, a);
      assert.match((await llamar('cobros.p_gestion_cobro', { transaccion: 'CORREGIR_COBRO', id_cobro: c, motivo: 'Se registró mal' })).notificacion, /está cerrado/);
    });

    it('la colecta entra a la caja de quien la registra, se actualiza y en cero se anula', async () => {
      const t = (await llamar('misas.p_gestion_templo', { transaccion: 'CREAR_TEMPLO', tipo: await id('TIPO_TEMPLO', 'TEMPLO'), nombre: 'Templo' })).datoadicional;
      await comoDueno();
      const [{ id_misa: m }] = await q(`INSERT INTO misas.misas (id_parroquia, tipo_misa, fecha, hora, duracion_min, id_templo, estado, transaccion)
        SELECT $1, (SELECT id FROM parametricas.f_clasificador('TIPO_MISA') LIMIT 1), $2, '10:00', 60, $3, 'CELEBRADA', 'MARCAR_CELEBRADA' RETURNING id_misa`, [a, hoy(), t]);
      await comoApp(secretaria, a);
      const colecta = (monto) => llamar('misas.p_gestion_misa', { transaccion: 'REGISTRAR_COLECTA', id_misa: m, colecta: monto });
      assert.equal((await colecta(250)).correcto, true);
      let [x] = await delOrigen('COLECTA', m);
      assert.deepEqual([Number(x.monto), x.estado], [250, 'REGISTRADO']);
      await comoApp(secretaria, a);
      await colecta(300);
      assert.equal(Number((await delOrigen('COLECTA', m))[0].monto), 300);
      await comoApp(secretaria, a);
      await colecta(0);
      [x] = await delOrigen('COLECTA', m);
      assert.equal(x.estado, 'ANULADO');
    });

    it('el pago al clero sale de la cuenta elegida y al anularlo se anula el movimiento', async () => {
      const b = (await nuevaCuentaBanco()).datoadicional;
      const clero = (await llamar('parroquia.p_gestion_clero', { transaccion: 'CREAR_CLERO', tipo: await id('TIPO_CLERO', 'SACERDOTE'), nombres: 'Juan', apellidos: 'Pérez' })).datoadicional;
      const concepto = await id('CONCEPTO_PAGO_CLERO', 'ESTIPENDIO');
      const pago = (extra) => llamar('parroquia.p_gestion_pago_clero', { transaccion: 'REGISTRAR_PAGO', id_clero: clero, periodo: mes(0), fecha_pago: hoy(), lineas: [{ concepto, monto: 200 }], ...extra });
      assert.match((await pago({ id_cuenta: 999999 })).notificacion, /desde qué cuenta/);
      const r = await pago({ id_cuenta: b });
      assert.equal(r.correcto, true, r.notificacion);
      assert.equal(await saldo(b), 800);
      await comoApp(parroco, a);
      const [m] = await delOrigen('PAGO_CLERO', r.datoadicional);
      assert.match(m.descripcion, /Juan Pérez/);
      await comoApp(parroco, a);
      assert.match((await llamar('contabilidad.p_gestion_movimiento', { transaccion: 'ANULAR_MOVIMIENTO', id_movimiento: m.id_movimiento, motivo: 'A mano no' })).notificacion, /otro módulo/);
      assert.equal((await llamar('parroquia.p_gestion_pago_clero', { transaccion: 'ANULAR_PAGO', id_pago: r.datoadicional, motivo: 'Se pagó de más' })).correcto, true);
      assert.equal(await saldo(b), 1000);
    });
  });

  describe('cierre de mes', () => {
    let b;
    const cerrar = (p) => periodo({ transaccion: 'CERRAR_PERIODO', periodo: p });
    const reabrir = (p, extra = {}) => periodo({ transaccion: 'REABRIR_PERIODO', periodo: p, motivo: 'Falta un gasto', codigo_hash: 'hash', ...extra });
    const crearCodigo = () => q(`SELECT workflow.f_crear_codigo('REABRIR_PERIODO', 'hash')`);

    beforeEach(async () => {
      b = (await nuevaCuentaBanco()).datoadicional;
    });

    it('sólo meses terminados, en orden, y lo cierran contador o párroco', async () => {
      await mov({ id_cuenta: b, id_categoria: diezmos, fecha: mes(-2) });
      await mov({ id_cuenta: b, id_categoria: diezmos, fecha: mes(-1), monto: 40 });
      assert.match((await cerrar(mes(0))).notificacion, /terminados/);
      assert.match((await cerrar(mes(-1))).notificacion, /Primero cierre/);
      await comoApp(secretaria, a);
      assert.equal((await cerrar(mes(-2))).correcto, false);
      await comoApp(contador, a);
      assert.equal((await cerrar(mes(-2))).correcto, true);
      const r = await cerrar(mes(-1));
      assert.equal(r.correcto, true, r.notificacion);
      const fila = (await q('SELECT * FROM contabilidad.f_listar_periodos() WHERE periodo = $1', [mes(-1)]))[0];
      assert.deepEqual([fila.estado, Number(fila.ingresos), Number(fila.resumen.ingresos)], ['CERRADO', 40, 40]);
      assert.equal(Number(fila.resumen.saldos[0].saldo), 1140);
    });

    it('un mes cerrado no recibe nada; reabre sólo el párroco, con código, el último cerrado', async () => {
      const antes = (await mov({ id_cuenta: b, id_categoria: diezmos, fecha: mes(-1) })).datoadicional;
      assert.equal((await cerrar(mes(-2))).correcto, true);
      assert.equal((await cerrar(mes(-1))).correcto, true);
      assert.match((await mov({ id_cuenta: b, id_categoria: diezmos, fecha: mes(-1) })).notificacion, /está cerrado/);
      assert.match((await mov({ id_cuenta: b, id_categoria: diezmos, fecha: mes(-3) })).notificacion, /está cerrado/);
      assert.match((await cerrar(mes(-3))).notificacion, /ya está cerrado/);
      const anterior = (await q('SELECT * FROM contabilidad.f_listar_periodos() WHERE periodo = $1', [mes(-3)]))[0];
      assert.deepEqual([anterior.estado, anterior.acciones], ['CERRADO', []], 'lo anterior al último cierre se ve cerrado');
      assert.match((await llamar('contabilidad.p_gestion_movimiento', { transaccion: 'ANULAR_MOVIMIENTO', id_movimiento: antes, motivo: 'Se registró mal' })).notificacion, /está cerrado/);
      assert.match((await nuevaCuentaBanco({ nombre: 'Otra' }) && await cuenta({ transaccion: 'EDITAR_CUENTA', id_cuenta: b, nombre: 'Cuenta', banco: 'BNB', fecha_saldo: mes(-3), saldo_inicial: 5 })).notificacion, /meses cerrados/);

      await comoApp(contador, a);
      assert.equal((await reabrir(mes(-1))).correcto, false, 'el contador no reabre');
      await comoApp(parroco, a);
      await crearCodigo();
      assert.match((await reabrir(mes(-2))).notificacion, /último mes cerrado/);
      assert.equal((await reabrir(mes(-1), { codigo_hash: 'otro' })).codigoresultado, -2);
      await crearCodigo();
      assert.equal((await reabrir(mes(-1))).correcto, true);
      assert.equal((await mov({ id_cuenta: b, id_categoria: diezmos, fecha: mes(-1) })).correcto, true);
      assert.match((await mov({ id_cuenta: b, id_categoria: diezmos, fecha: mes(-2) })).notificacion, /está cerrado/);
    });

    it('un pago al clero no entra en un mes anterior al último cierre', async () => {
      assert.equal((await cerrar(mes(-1))).correcto, true);
      const clero = (await llamar('parroquia.p_gestion_clero', { transaccion: 'CREAR_CLERO', tipo: await id('TIPO_CLERO', 'SACERDOTE'), nombres: 'Juan', apellidos: 'Pérez' })).datoadicional;
      const concepto = await id('CONCEPTO_PAGO_CLERO', 'ESTIPENDIO');
      const r = await llamar('parroquia.p_gestion_pago_clero', { transaccion: 'REGISTRAR_PAGO', id_clero: clero, periodo: mes(-2), fecha_pago: `${mes(-2).slice(0, 8)}20`, lineas: [{ concepto, monto: 10 }] });
      assert.equal(r.correcto, false);
    });

    it('un mes reabierto debe cerrarse antes que los siguientes', async () => {
      assert.equal((await cerrar(mes(-2))).correcto, true);
      await crearCodigo();
      assert.equal((await reabrir(mes(-2))).correcto, true);
      assert.match((await cerrar(mes(-1))).notificacion, /Primero cierre/);
      assert.equal((await cerrar(mes(-2))).correcto, true);
      assert.equal((await cerrar(mes(-1))).correcto, true);
    });
  });

  describe('cajas y arqueo', () => {
    let c, b, dens;
    const caja2 = (d) => llamar('contabilidad.p_gestion_caja', { id_cuenta: c, ...d });
    // Cuenta exacta en billetes de 10 y monedas de 10 centavos.
    const conteo = (monto) => {
      const diez = Math.floor(monto / 10);
      return [{ id: dens.B10, cantidad: diez }, { id: dens.M010, cantidad: Math.round((monto - diez * 10) * 10) }];
    };
    const arqueo = (monto, extra = {}) => caja2({ transaccion: 'REGISTRAR_ARQUEO', conteo: conteo(monto), ...extra });
    const sesiones = async () => { await comoDueno(); return q('SELECT * FROM contabilidad.sesiones_caja WHERE id_cuenta = $1 ORDER BY id_sesion', [c]); };
    const sacramento = async () => (await llamar('sacramentos.p_gestion_sacramento', { transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona })).datoadicional;
    const cobrar = async (extra = {}) => llamar('cobros.p_gestion_cobro', { transaccion: 'REGISTRAR_COBRO', origen: 'SACRAMENTO', id_origen: await sacramento(), medio: efectivo, ...extra });

    beforeEach(async () => {
      b = (await nuevaCuentaBanco()).datoadicional;
      c = (await cajaDe(secretaria)).datoadicional;
      dens = Object.fromEntries((await q(`SELECT id, codigo FROM parametricas.f_clasificador('DENOMINACION_EFECTIVO')`)).map((d) => [d.codigo, d.id]));
      await comoApp(secretaria, a);
    });

    it('se abre sola con el primer movimiento y, arqueada, lo que entra abre otra', async () => {
      assert.equal((await sesiones()).length, 0);
      await comoApp(secretaria, a);
      await cobrar();
      let s = await sesiones();
      assert.deepEqual([s.length, s[0].estado, Number(s[0].saldo_inicial)], [1, 'ABIERTA', 50]);
      await comoApp(secretaria, a);
      const r = await arqueo(150);
      assert.equal(r.correcto, true, r.notificacion);
      assert.match(r.notificacion, /cuadra/);
      s = await sesiones();
      assert.deepEqual([s[0].estado, Number(s[0].contado), Number(s[0].diferencia)], ['ARQUEADA', 150, 0]);
      await comoApp(secretaria, a);
      await cobrar();
      s = await sesiones();
      assert.deepEqual([s.length, s[1].estado, Number(s[1].saldo_inicial)], [2, 'ABIERTA', 150]);
    });

    it('sólo el responsable o quien administra arquea; sólo el párroco cierra', async () => {
      await cobrar();
      const otra2 = await usuario('sec18c@prueba.bo');
      await asignar(otra2, 'SECRETARIA', a);
      await comoApp(otra2, a);
      assert.equal((await arqueo(150)).correcto, false);
      await comoApp(secretaria, a);
      await arqueo(150);
      const [s] = await sesiones();
      await comoApp(secretaria, a);
      assert.equal((await caja2({ transaccion: 'CERRAR_CAJA', id_sesion: s.id_sesion })).correcto, false);
      await comoApp(contador, a);
      assert.equal((await caja2({ transaccion: 'CERRAR_CAJA', id_sesion: s.id_sesion })).correcto, false, 'el contador arquea, no cierra');
      assert.equal((await arqueo(150, { id_sesion: s.id_sesion })).correcto, true);
      await comoApp(parroco, a);
      assert.equal((await caja2({ transaccion: 'CERRAR_CAJA', id_sesion: s.id_sesion })).correcto, true);
    });

    it('el párroco decide: se queda, o pasa a otra cuenta, y la diferencia queda como faltante', async () => {
      await cobrar();
      await arqueo(140);
      const [s] = await sesiones();
      assert.equal(Number(s.diferencia), -10);
      await comoApp(parroco, a);
      const cerrar = (d) => caja2({ transaccion: 'CERRAR_CAJA', id_sesion: s.id_sesion, ...d });
      assert.match((await cerrar({})).notificacion, /Explique la diferencia/);
      assert.match((await cerrar({ motivo_diferencia: 'Se dio mal un vuelto', entrega: 141 })).notificacion, /debe estar entre/);
      assert.match((await cerrar({ motivo_diferencia: 'Se dio mal un vuelto', entrega: 100 })).notificacion, /a qué cuenta/);
      const r = await cerrar({ motivo_diferencia: 'Se dio mal un vuelto', entrega: 100, id_cuenta_entrega: b });
      assert.equal(r.correcto, true, r.notificacion);
      assert.match(r.notificacion, /quedan Bs 40/);
      assert.deepEqual([await saldo(c), await saldo(b)], [40, 1100]);
      const [fin] = await sesiones();
      assert.deepEqual([fin.estado, Number(fin.remanente), Number(fin.esperado), Number(fin.diferencia)], ['CERRADA', 40, 150, -10]);
      assert.equal((await q(`SELECT count(*)::integer n FROM contabilidad.movimientos WHERE id_sesion = $1 AND origen = 'ARQUEO' AND tipo = 'GASTO'`, [s.id_sesion]))[0].n, 1);

      await comoApp(parroco, a);
      const [{ d }] = await q('SELECT contabilidad.f_reporte_arqueo($1) d', [s.id_sesion]);
      assert.deepEqual([Number(d.esperado), Number(d.ingresos), d.estado], [150, 100, 'CERRADA'], 'lo que genera el cierre no altera lo firmado');

      await comoApp(secretaria, a);
      await cobrar();
      const lista = await sesiones();
      assert.equal(Number(lista[1].saldo_inicial), 40, 'la siguiente abre con lo que quedó');
    });

    it('si se abrió otra mientras esperaba, lo entregado se descuenta de la nueva, y se cierran en orden', async () => {
      await cobrar();
      await arqueo(150);
      await cobrar();
      await comoApp(secretaria, a);
      await arqueo(100, { id_sesion: null });
      const [s1, s2] = await sesiones();
      assert.equal(Number(s2.saldo_inicial), 150);
      await comoApp(parroco, a);
      assert.match((await caja2({ transaccion: 'CERRAR_CAJA', id_sesion: s2.id_sesion })).notificacion, /arqueo anterior/);
      assert.equal((await caja2({ transaccion: 'CERRAR_CAJA', id_sesion: s1.id_sesion, entrega: 150, id_cuenta_entrega: b })).correcto, true);
      const [, nueva] = await sesiones();
      assert.equal(Number(nueva.saldo_inicial), 0);
      await comoApp(parroco, a);
      assert.equal((await caja2({ transaccion: 'CERRAR_CAJA', id_sesion: nueva.id_sesion })).correcto, true);
      assert.equal(await saldo(c), 100);
    });

    it('QR y transferencias van aparte, se verifican y lo verificado pasa al banco al cerrar', async () => {
      const r1 = await cobrar({ medio: qr, referencia: 'QR-1' });
      await comoApp(secretaria, a);
      const r2 = await cobrar({ medio: qr, referencia: 'QR-2' });
      const [m1] = await delOrigen('COBRO', r1.datoadicional);
      await delOrigen('COBRO', r2.datoadicional);
      await comoApp(secretaria, a);
      const [{ d: cajas }] = await q('SELECT contabilidad.f_cajas() d');
      assert.equal(cajas.cajas[0].por_verificar.length, 2);
      assert.equal(Number(cajas.cajas[0].digital_pendiente), 200);
      assert.equal(Number(cajas.cajas[0].sesiones[0].esperado), 50, 'el efectivo esperado no incluye lo digital');
      const verif = (id) => llamar('contabilidad.p_gestion_movimiento', { transaccion: 'VERIFICAR_PAGO', id_movimiento: id });
      const otra2 = await usuario('sec18d@prueba.bo');
      await asignar(otra2, 'SECRETARIA', a);
      await comoApp(otra2, a);
      assert.equal((await verif(m1.id_movimiento)).correcto, false, 'otra caja no verifica');
      await comoApp(secretaria, a);
      assert.equal((await verif(m1.id_movimiento)).correcto, true, 'quien cobra verifica en su aplicación');
      assert.match((await verif(m1.id_movimiento)).notificacion, /no necesita/);
      await arqueo(50);
      const [s] = await sesiones();
      await comoApp(parroco, a);
      assert.match((await caja2({ transaccion: 'CERRAR_CAJA', id_sesion: s.id_sesion })).notificacion, /cuenta de banco/);
      assert.equal((await caja2({ transaccion: 'CERRAR_CAJA', id_sesion: s.id_sesion, id_cuenta_digital: c })).correcto, false, 'lo digital sólo pasa a un banco');
      assert.equal((await caja2({ transaccion: 'CERRAR_CAJA', id_sesion: s.id_sesion, id_cuenta_digital: b })).correcto, true);
      assert.deepEqual([await saldo(b), await saldo(c)], [1100, 150], 'pasa lo verificado; lo otro sigue pendiente');
      await comoApp(parroco, a);
      const [{ d: tras }] = await q('SELECT contabilidad.f_cajas() d');
      const mia = tras.cajas.find((k) => k.id_cuenta === c);
      assert.deepEqual([Number(mia.digital_pendiente), Number(mia.digital_verificado), mia.por_verificar.length], [100, 0, 1]);
    });

    it('un movimiento de caja arqueada no se anula, y corregir su cobro pide autorización aunque sea de hoy', async () => {
      const r = await cobrar();
      await comoApp(secretaria, a);
      const m = await mov({ id_cuenta: c, id_categoria: diezmos, monto: 10 });
      await arqueo(160);
      await comoApp(secretaria, a);
      const anular = (id) => llamar('contabilidad.p_gestion_movimiento', { transaccion: 'ANULAR_MOVIMIENTO', id_movimiento: id, motivo: 'Se registró mal' });
      assert.match((await anular(m.datoadicional)).notificacion, /ya se arqueó/);
      const corregir = (extra = {}) => llamar('cobros.p_gestion_cobro', { transaccion: 'CORREGIR_COBRO', id_cobro: r.datoadicional, motivo: 'Fue por QR', ...extra });
      assert.match((await corregir()).notificacion, /autorización del párroco/);
      const c1 = (await q('SELECT cobros.f_correccion($1) c', [r.datoadicional]))[0].c;
      assert.deepEqual([c1.del_dia, c1.libre, c1.puede_pedir], [true, false, true]);
    });

    it('corregir un cobro de caja arqueada deja igual lo firmado y ajusta la caja abierta, sin acumular errores', async () => {
      const r = await cobrar();
      await comoApp(secretaria, a);
      await arqueo(150);
      const [s] = await sesiones();
      await comoApp(parroco, a);
      assert.equal((await caja2({ transaccion: 'CERRAR_CAJA', id_sesion: s.id_sesion })).correcto, true);
      const corregir = (extra) => llamar('cobros.p_gestion_cobro', { transaccion: 'CORREGIR_COBRO', id_cobro: r.datoadicional, motivo: 'Se registró mal', ...extra });
      assert.equal((await corregir({ medio: qr, referencia: 'QR-7' })).correcto, true);
      const ajustes = async () => { await comoDueno(); return q(`SELECT a.tipo, a.monto, a.id_medio FROM contabilidad.movimientos a JOIN contabilidad.movimientos m ON m.id_movimiento = a.id_origen WHERE a.origen = 'AJUSTE' AND m.origen = 'COBRO' AND m.id_origen = $1`, [r.datoadicional]); };
      let aj = await ajustes();
      assert.equal(aj.length, 2);
      assert.ok(aj.some((x) => x.tipo === 'GASTO' && x.id_medio === efectivo && Number(x.monto) === 100));
      assert.ok(aj.some((x) => x.tipo === 'INGRESO' && x.id_medio === qr && Number(x.monto) === 100));
      assert.equal(await saldo(c), 150);
      let [cerrada, abierta] = await sesiones();
      assert.deepEqual([Number(cerrada.esperado), abierta.estado], [150, 'ABIERTA']);
      const efectivoDe = async (id) => { const [{ esperado }] = await q('SELECT * FROM contabilidad.f_efectivo($1)', [id]); return Number(esperado); };
      assert.equal(await efectivoDe(abierta.id_sesion), 50, 'salen 100 en efectivo de la caja abierta');
      await comoApp(parroco, a);
      assert.equal((await corregir({ medio: efectivo, referencia: '' })).correcto, true, 'volver al medio original');
      aj = await ajustes();
      [cerrada, abierta] = await sesiones();
      assert.equal(await efectivoDe(abierta.id_sesion), 150, 'una segunda corrección no acumula errores');
      assert.equal(await saldo(c), 150);
    });

    it('secretaría registra lo recibido de otra cuenta: suma a su caja y el banco espera la confirmación', async () => {
      const recibe = (extra = {}) => mov({ id_cuenta: b, tipo: 'TRANSFERENCIA', id_cuenta_destino: c, monto: 300, descripcion: 'Para vueltos', ...extra });
      assert.match((await mov({ id_cuenta: b, tipo: 'TRANSFERENCIA', id_cuenta_destino: b, descripcion: 'x y z' })).notificacion, /propia caja/);
      const r = await recibe();
      assert.equal(r.correcto, true, r.notificacion);
      assert.match(r.notificacion, /por confirmar/);
      assert.deepEqual([await saldo(c), await saldo(b)], [350, 1000]);
      await comoApp(secretaria, a);
      const [fila] = await movs();
      assert.deepEqual([fila.estado, fila.cuenta, fila.puede_confirmar], ['POR_CONFIRMAR', 'Cuenta corriente', false]);
      assert.equal((await q('SELECT id FROM contabilidad.f_cuentas_visibles()')).length, 1, 'no ve el saldo del banco');
      const accion = (transaccion, extra = {}) => llamar('contabilidad.p_gestion_movimiento', { transaccion, id_movimiento: r.datoadicional, ...extra });
      assert.equal((await accion('CONFIRMAR_TRANSFERENCIA')).correcto, false, 'no se confirma sola');

      await arqueo(350);
      const [s] = await sesiones();
      await comoApp(parroco, a);
      assert.equal((await q('SELECT contabilidad.f_contar_por_confirmar() n'))[0].n, 1);
      assert.match((await caja2({ transaccion: 'CERRAR_CAJA', id_sesion: s.id_sesion })).notificacion, /por confirmar/);
      assert.equal((await accion('CONFIRMAR_TRANSFERENCIA')).correcto, true);
      assert.deepEqual([await saldo(c), await saldo(b)], [350, 700]);
      await comoApp(parroco, a);
      assert.equal((await caja2({ transaccion: 'CERRAR_CAJA', id_sesion: s.id_sesion })).correcto, true);
    });

    it('si el párroco rechaza lo recibido, sale de la caja', async () => {
      const r = await mov({ id_cuenta: b, tipo: 'TRANSFERENCIA', id_cuenta_destino: c, monto: 300, descripcion: 'Para vueltos' });
      await comoApp(contador, a);
      const accion = (extra = {}) => llamar('contabilidad.p_gestion_movimiento', { transaccion: 'RECHAZAR_TRANSFERENCIA', id_movimiento: r.datoadicional, ...extra });
      assert.equal((await accion({ motivo: 'No lo reconozco' })).correcto, false, 'sólo el párroco');
      await comoApp(parroco, a);
      assert.match((await accion({ motivo: 'no' })).notificacion, /motivo/);
      assert.equal((await accion({ motivo: 'No lo reconozco' })).correcto, true);
      assert.deepEqual([await saldo(c), await saldo(b)], [50, 1000]);
    });

    it('el párroco ingresa dinero a la caja de otro, por el concepto que vea', async () => {
      await comoApp(parroco, a);
      assert.equal((await mov({ id_cuenta: c, id_categoria: diezmos, monto: 25, descripcion: 'Donación recibida' })).correcto, true);
      assert.equal(await saldo(c), 75);
      await comoApp(parroco, a);
      assert.equal((await mov({ id_cuenta: b, tipo: 'TRANSFERENCIA', id_cuenta_destino: c, monto: 25, descripcion: 'Vueltos' })).correcto, true);
      assert.deepEqual([await saldo(c), await saldo(b)], [100, 975], 'lo del párroco no espera confirmación');
    });

    it('una caja con arqueo pendiente o con arqueos no cambia su saldo inicial ni se inhabilita', async () => {
      await cobrar();
      await comoApp(secretaria, a);
      await arqueo(150);
      await comoApp(parroco, a);
      assert.match((await cuenta({ transaccion: 'EDITAR_CUENTA', id_cuenta: c, nombre: 'Caja', id_responsable: secretaria, fecha_saldo: mes(-3), saldo_inicial: 5 })).notificacion, /ya tuvo un arqueo/);
      assert.match((await cuenta({ transaccion: 'INHABILITAR_CUENTA', id_cuenta: c })).notificacion, /tiene saldo/);
    });

    it('no se ve ni se toca la caja de otra parroquia', async () => {
      await cobrar();
      await comoApp(await idPorCorreo('parroco.c@prueba.bo'), otra);
      assert.equal((await arqueo(1)).correcto, false);
      const [{ d }] = await q('SELECT contabilidad.f_cajas() d');
      assert.deepEqual([d.cajas, d.historial], [[], []]);
    });
  });

  describe('conciliación de bancos', () => {
    let b;
    const con = (d) => llamar('contabilidad.p_gestion_conciliacion', { transaccion: 'REGISTRAR_CONCILIACION', id_cuenta: b, fecha_corte: hoy(), ...d });
    const estado = async () => (await q('SELECT contabilidad.f_conciliacion($1) d', [b]))[0].d;

    beforeEach(async () => {
      b = (await nuevaCuentaBanco()).datoadicional;
    });

    it('cuadra lo marcado con el extracto, explica la diferencia y se deshace la última', async () => {
      const m1 = (await mov({ id_cuenta: b, id_categoria: diezmos, monto: 100 })).datoadicional;
      const m2 = (await mov({ id_cuenta: b, tipo: 'GASTO', id_categoria: servicios, monto: 40, descripcion: 'Comisión' })).datoadicional;
      assert.equal((await estado()).pendientes.length, 2);
      assert.match((await con({ saldo_extracto: 1060, movimientos: [m1] })).notificacion, /explique la diferencia/);
      const r = await con({ saldo_extracto: 1060, movimientos: [m1, m2] });
      assert.equal(r.correcto, true, r.notificacion);
      assert.match(r.notificacion, /cuadra/);
      let e = await estado();
      assert.deepEqual([Number(e.saldo_conciliado), e.pendientes.length], [1060, 0]);
      assert.match((await con({ saldo_extracto: 1060, movimientos: [m1] })).notificacion, /ya están conciliados/);
      const d = await llamar('contabilidad.p_gestion_conciliacion', { transaccion: 'ANULAR_CONCILIACION', id_conciliacion: r.datoadicional });
      assert.equal(d.correcto, true, d.notificacion);
      e = await estado();
      assert.deepEqual([Number(e.saldo_conciliado), e.pendientes.length], [1000, 2]);
      assert.equal((await con({ saldo_extracto: 1100, movimientos: [m1], observacion: 'Falta un depósito' })).correcto, true);
    });

    it('sólo administra quien corresponde y sólo cuentas de banco', async () => {
      const c = (await cajaDe(secretaria)).datoadicional;
      assert.match((await con({ id_cuenta: c, saldo_extracto: 0 })).notificacion, /cuenta de banco/);
      await comoApp(secretaria, a);
      assert.equal((await con({ saldo_extracto: 1000 })).correcto, false);
      assert.equal((await estado()), null);
      assert.equal((await q('SELECT * FROM contabilidad.f_bancos()')).length, 0);
      await comoApp(await idPorCorreo('parroco.c@prueba.bo'), otra);
      assert.equal((await con({ saldo_extracto: 1000 })).correcto, false);
      assert.equal((await estado()), null);
    });
  });

  describe('permisos por parroquia', () => {
    const acceso = async () => (await q('SELECT contabilidad.f_parametros() p'))[0].p;
    const menu = async () => (await q('SELECT ruta FROM workflow.f_menu_usuario()')).map((m) => m.ruta);

    it('por defecto usan párroco, secretaría y contador; el vicario, cuando el párroco lo habilita', async () => {
      await comoApp(vicario, a);
      assert.equal(await acceso(), null);
      assert.ok(!(await menu()).includes('/contabilidad'));
      assert.equal((await permiso('VICARIO', true)).correcto, false, 'el vicario no se habilita solo');
      await comoApp(parroco, a);
      assert.deepEqual((await q('SELECT perfil, habilitado FROM contabilidad.f_permisos()')).find((p) => p.perfil === 'VICARIO').habilitado, false);
      assert.equal((await permiso('VICARIO', true)).correcto, true);
      await comoApp(vicario, a);
      assert.ok(await acceso());
      assert.ok((await menu()).includes('/contabilidad'));
      assert.ok(!(await menu()).includes('/contabilidad/cuentas'), 'usa, no administra');
      await comoApp(await idPorCorreo('parroco.c@prueba.bo'), otra);
      const v2 = await usuario('vic18b@prueba.bo');
      await asignar(v2, 'VICARIO', otra);
      await comoApp(v2, otra);
      assert.equal(await acceso(), null, 'sólo en esa parroquia');
    });

    it('al quitarle el permiso a un perfil, sus cobros se siguen registrando', async () => {
      assert.equal((await permiso('SECRETARIA', false)).correcto, true);
      assert.equal((await permiso('CONTADOR', false)).correcto, true);
      assert.match((await permiso('PARROCO', false)).notificacion, /perfil válido/);
      await comoApp(contador, a);
      assert.equal(await acceso(), null);
      assert.equal((await q('SELECT * FROM contabilidad.f_cuentas_visibles()')).length, 0);
      assert.equal((await nuevaCuentaBanco()).correcto, false);
      await comoApp(secretaria, a);
      assert.equal(await acceso(), null);
      assert.equal((await mov({ id_cuenta: 1, id_categoria: diezmos })).correcto, false);
      const s = (await llamar('sacramentos.p_gestion_sacramento', { transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona })).datoadicional;
      const r = await llamar('cobros.p_gestion_cobro', { transaccion: 'REGISTRAR_COBRO', origen: 'SACRAMENTO', id_origen: s, medio: efectivo });
      assert.equal(r.correcto, true, r.notificacion);
      assert.equal((await delOrigen('COBRO', r.datoadicional)).length, 1);
    });

    it('una parroquia no ve ni toca lo de otra', async () => {
      const b = (await nuevaCuentaBanco()).datoadicional;
      const { datoadicional: m } = await mov({ id_cuenta: b, id_categoria: diezmos });
      await comoApp(await idPorCorreo('parroco.c@prueba.bo'), otra);
      assert.equal((await q('SELECT * FROM contabilidad.f_cuentas_visibles()')).length, 0);
      assert.equal((await movs()).length, 0);
      assert.equal((await mov({ id_cuenta: b, id_categoria: diezmos })).correcto, false);
      assert.equal((await q('SELECT contabilidad.f_comprobante($1) c', [m]))[0].c, null);
      assert.equal((await q('SELECT contabilidad.f_asociar_adjunto($1, $2, $3) ok', [m, 'x.pdf', 'application/pdf']))[0].ok, false);
      assert.equal((await llamar('contabilidad.p_gestion_movimiento', { transaccion: 'ANULAR_MOVIMIENTO', id_movimiento: m, motivo: 'Ajeno total' })).correcto, false);
      await comoApp(contador, a);
    });
  });

  describe('arquidiócesis', () => {
    let obolo, misaHoy;
    const campana = (d) => llamar('arquidiocesis.p_gestion_campana', d);
    const entrega = (d) => llamar('arquidiocesis.p_gestion_entrega', { transaccion: 'REGISTRAR_ENTREGA', fecha: hoy(), id_medio: efectivo, ...d });
    const estipendio = (d) => llamar('arquidiocesis.p_gestion_estipendio', { transaccion: 'FIJAR_ESTIPENDIO', ...d });
    const colecta = (monto, idCampana) => llamar('misas.p_gestion_misa', { transaccion: 'REGISTRAR_COLECTA', id_misa: misaHoy, colecta: monto, id_campana: idCampana });
    const dia = (n) => { const d = new Date(`${hoy()}T12:00:00`); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
    const resumen = async (c) => (await q('SELECT * FROM arquidiocesis.f_campanas() WHERE id_campana = $1', [c]))[0];

    beforeEach(async () => {
      obolo = await id('TIPO_COLECTA_ESPECIAL', 'OBOLO');
      const t = (await llamar('misas.p_gestion_templo', { transaccion: 'CREAR_TEMPLO', tipo: await id('TIPO_TEMPLO', 'TEMPLO'), nombre: 'Templo' })).datoadicional;
      await comoDueno();
      [{ id_misa: misaHoy }] = await q(`INSERT INTO misas.misas (id_parroquia, tipo_misa, fecha, hora, duracion_min, id_templo, estado, transaccion)
        SELECT $1, (SELECT id FROM parametricas.f_clasificador('TIPO_MISA') LIMIT 1), $2, '10:00', 60, $3, 'CELEBRADA', 'MARCAR_CELEBRADA' RETURNING id_misa`, [a, hoy(), t]);
    });

    it('secretaría crea colectas especiales dentro de los límites; el vicario no', async () => {
      await comoApp(secretaria, a);
      assert.match((await campana({ transaccion: 'CREAR_CAMPANA', tipo: obolo, desde: dia(0), hasta: dia(-1) })).notificacion, /anterior a la inicial/);
      assert.match((await campana({ transaccion: 'CREAR_CAMPANA', tipo: obolo, desde: dia(0), hasta: dia(400) })).notificacion, /debe ser hasta/);
      const r = await campana({ transaccion: 'CREAR_CAMPANA', tipo: obolo, desde: '2020-01-05', hasta: dia(7), descripcion: 'Junio' });
      assert.equal(r.correcto, true, r.notificacion);
      await comoApp(vicario, a);
      assert.equal((await campana({ transaccion: 'CREAR_CAMPANA', tipo: obolo, desde: dia(0), hasta: dia(0) })).correcto, false);
      assert.equal((await q('SELECT arquidiocesis.f_parametros() p'))[0].p, null);
    });

    it('la colecta de la misa queda reservada y se entrega en partes desde cajas distintas', async () => {
      await comoApp(secretaria, a);
      const c = (await campana({ transaccion: 'CREAR_CAMPANA', tipo: obolo, desde: dia(-3), hasta: dia(3) })).datoadicional;
      const otraFecha = (await campana({ transaccion: 'CREAR_CAMPANA', tipo: obolo, desde: dia(1), hasta: dia(3) })).datoadicional;
      assert.match((await colecta(200, otraFecha)).notificacion, /vigente en la fecha/);
      assert.equal((await colecta(200, c)).correcto, true);
      const [mv] = await delOrigen('COLECTA', misaHoy);
      await comoDueno();
      assert.equal(mv.id_categoria, await categoria('COLECTAS_ARQUIDIOCESIS'));
      await comoApp(secretaria, a);
      assert.deepEqual([Number((await resumen(c)).recaudado), Number((await resumen(c)).pendiente)], [200, 200]);
      const cajaSec = (await q('SELECT id FROM contabilidad.f_cuentas_visibles()'))[0].id;

      // Secretaría no entrega; el párroco sí, desde dos cuentas.
      assert.equal((await entrega({ concepto: 'COLECTA', id_campana: c, id_cuenta: cajaSec, monto: 50 })).correcto, false);
      await comoApp(parroco, a);
      const b = (await nuevaCuentaBanco()).datoadicional;
      assert.equal((await entrega({ concepto: 'COLECTA', id_campana: c, id_cuenta: cajaSec, monto: 150 })).notificacion, 'Entrega registrada. Falta Bs 50,00');
      assert.match((await entrega({ concepto: 'COLECTA', id_campana: c, id_cuenta: b, monto: 50, id_medio: qr })).notificacion, /referencia/);
      assert.match((await entrega({ concepto: 'COLECTA', id_campana: c, id_cuenta: b, monto: 60, id_medio: qr, referencia: 'T-1' })).notificacion, /no puede pasar de lo pendiente: Bs 50,00/);
      const e2 = await entrega({ concepto: 'COLECTA', id_campana: c, id_cuenta: b, monto: 50, id_medio: qr, referencia: 'T-1' });
      assert.equal(e2.notificacion, 'Entrega registrada');
      const [g] = await delOrigen('ENTREGA_ARQ', e2.datoadicional);
      assert.deepEqual([g.tipo, Number(g.monto), g.id_cuenta, g.id_categoria], ['GASTO', 50, b, await categoria('ENTREGAS_ARQUIDIOCESIS')]);
      assert.equal(await saldo(b), 950);

      // Lo entregado no puede quedar sin respaldo, y la campaña no se anula con entregas.
      await comoApp(secretaria, a);
      assert.match((await colecta(100, c)).notificacion, /no puede quedar por debajo de lo entregado/);
      assert.match((await colecta(200, null)).notificacion, /no puede quedar por debajo/);
      assert.match((await campana({ transaccion: 'ANULAR_CAMPANA', id_campana: c, motivo: 'Me equivoqué' })).notificacion, /entregas registradas/);
      await comoApp(parroco, a);
      assert.equal((await llamar('arquidiocesis.p_gestion_entrega', { transaccion: 'ANULAR_ENTREGA', id_entrega: e2.datoadicional, motivo: 'Se devolvió' })).correcto, true);
      assert.equal((await delOrigen('ENTREGA_ARQ', e2.datoadicional))[0].estado, 'ANULADO');
      await comoApp(parroco, a);
      assert.equal(Number((await resumen(c)).pendiente), 50);
      const det = (await q('SELECT arquidiocesis.f_campana($1) d', [c]))[0].d;
      assert.deepEqual([det.misas.length, det.entregas.length], [1, 2]);
    });

    it('el estipendio fijo queda pendiente cada mes y un mes pagado no cambia de monto', async () => {
      await comoApp(parroco, a);
      assert.match((await estipendio({ desde: mes(-13), monto: 300 })).notificacion, /El mes debe estar entre/);
      assert.equal((await estipendio({ desde: mes(-2), monto: 300 })).correcto, true);
      let x = (await q('SELECT arquidiocesis.f_estipendio() e'))[0].e;
      assert.deepEqual([x.meses.length, Number(x.adeudado)], [3, 900]);
      const b = (await nuevaCuentaBanco()).datoadicional;
      assert.match((await entrega({ concepto: 'ESTIPENDIO', periodo: mes(1), id_cuenta: b, monto: 300 })).notificacion, /hasta el actual/);
      assert.equal((await entrega({ concepto: 'ESTIPENDIO', periodo: mes(-2), id_cuenta: b, monto: 300 })).correcto, true);
      assert.match((await estipendio({ desde: mes(-2), monto: 250 })).notificacion, /Ya hay pagos desde ese mes/);
      assert.equal((await estipendio({ desde: mes(-1), monto: 200 })).correcto, true);
      x = (await q('SELECT arquidiocesis.f_estipendio() e'))[0].e;
      assert.equal(Number(x.adeudado), 400);
      await comoApp(contador, a);
      const r = (await q('SELECT arquidiocesis.f_reporte($1, $2, $3) r', ['estipendio', mes(-2), hoy()]))[0].r;
      assert.deepEqual([r.meses.length, r.pagos.length, Number(r.adeudado)], [3, 1, 400]);
    });

    it('los reportes listan los sacramentos celebrados; el vicario no los ve', async () => {
      const libro = (await llamar('sacramentos.p_gestion_libro', { transaccion: 'CREAR_LIBRO', tipo: bautismo, numero: '9' })).datoadicional;
      const padre = await id('ROL_PARTICIPANTE', 'PADRE');
      const r = await llamar('sacramentos.p_gestion_sacramento', { transaccion: 'REGISTRAR_DIRECTO', tipo: bautismo, id_persona: persona, fecha_celebracion: dia(-10), id_libro: libro, folio: '4', partida: '17',
        participantes: [{ rol: padre, nombre: 'Luis Poma' }] });
      assert.equal(r.correcto, true, r.notificacion);
      await comoApp(secretaria, a);
      const lista = (await q('SELECT arquidiocesis.f_reporte($1, $2, $3) r', ['bautismos', dia(-30), hoy()]))[0].r;
      assert.deepEqual(lista.filas.map((f) => [f.persona, f.padres, f.libro, f.partida]), [['Ana Poma', 'Luis Poma', '9', '17']]);
      const est = (await q('SELECT arquidiocesis.f_reporte($1, $2, $3) r', ['estadistica', '2020-01-01', hoy()]))[0].r;
      assert.equal(est.grano, 'year');
      assert.equal(est.filas.find((f) => f.tipo === 'Bautismo').total, 1);
      assert.match((await q('SELECT arquidiocesis.f_reporte($1, $2, $3) r', ['bautismos', hoy(), dia(1)]))[0].r.error, /futura/);
      await comoApp(vicario, a);
      assert.equal((await q('SELECT arquidiocesis.f_reporte($1, $2, $3) r', ['bautismos', dia(-30), hoy()]))[0].r, null);
    });
  });

  describe('reportes', () => {
    let b, c;
    const reporte = async (tipo, desde, hasta) => (await q('SELECT contabilidad.f_reporte($1, $2, $3) d', [tipo, desde, hasta]))[0].d;
    const finMes = (m) => { const d = new Date(m + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1, 0); return d.toISOString().slice(0, 10); };

    beforeEach(async () => {
      b = (await nuevaCuentaBanco()).datoadicional;
      c = (await cajaDe(secretaria)).datoadicional;
      assert.equal((await mov({ id_cuenta: b, id_categoria: diezmos, fecha: mes(-1), monto: 100 })).correcto, true);
      assert.equal((await mov({ id_cuenta: b, tipo: 'GASTO', id_categoria: servicios, fecha: mes(-1), monto: 30, descripcion: 'Luz' })).correcto, true);
      const tr = await mov({ id_cuenta: b, tipo: 'TRANSFERENCIA', id_cuenta_destino: c, fecha: mes(-1), monto: 20, descripcion: 'Cambio' });
      assert.equal(tr.correcto, true, tr.notificacion);
    });

    it('el balance cuadra por cuenta y las transferencias no son ingresos', async () => {
      const d = await reporte('balance', mes(-1), finMes(mes(-1)));
      assert.deepEqual([Number(d.total_ingresos), Number(d.total_gastos)], [100, 30]);
      assert.deepEqual(d.ingresos.map((x) => Number(x.monto)), [100]);
      const banco_ = d.cuentas.find((x) => x.cuenta === 'Cuenta corriente');
      const caja_ = d.cuentas.find((x) => x.cuenta === 'Caja de secretaría');
      assert.deepEqual([banco_.saldo_inicial, banco_.transferencias, banco_.saldo_final].map(Number), [1000, -20, 1050]);
      assert.deepEqual([caja_.saldo_inicial, caja_.transferencias, caja_.saldo_final].map(Number), [50, 20, 70]);
      for (const x of d.cuentas) {
        assert.equal(Number(x.saldo_inicial) + Number(x.ingresos) - Number(x.gastos) + Number(x.transferencias), Number(x.saldo_final), x.cuenta);
      }
      const antes = await reporte('balance', mes(-2), finMes(mes(-2)));
      assert.deepEqual([Number(antes.total_ingresos), Number(antes.total_gastos)], [0, 0]);
    });

    it('el flujo agrupa por mes o por día y cada fila continúa la anterior', async () => {
      const largo = await reporte('flujo', mes(-3), hoy());
      assert.equal(largo.por_dia, false);
      largo.filas.forEach((f, i) => {
        assert.equal(Number(f.saldo_inicial) + Number(f.declarados) + Number(f.ingresos) - Number(f.gastos) + Number(f.por_confirmar), Number(f.saldo_final), f.inicio);
        if (i) assert.equal(Number(f.saldo_inicial), Number(largo.filas[i - 1].saldo_final));
      });
      assert.equal(Number(largo.filas[0].declarados), 1050);
      assert.equal(Number(largo.filas.at(-1).saldo_final), 1120);
      const corto = await reporte('flujo', mes(-1), finMes(mes(-1)));
      assert.equal(corto.por_dia, true);
      assert.equal(corto.filas.length, Number(finMes(mes(-1)).slice(8)));
      assert.equal(corto.filas[0].inicio, mes(-1));
      assert.equal(Number(corto.filas[0].saldo_inicial), 1050);
    });

    it('un ingreso por confirmar cuadra en el balance y en el flujo', async () => {
      await comoApp(secretaria, a);
      const r = await mov({ id_cuenta: b, tipo: 'TRANSFERENCIA', id_cuenta_destino: c, monto: 15, descripcion: 'Me dio el párroco', fecha: hoy() });
      assert.equal(r.correcto, true, r.notificacion);
      await comoApp(parroco, a);
      const d = await reporte('balance', mes(0), hoy());
      assert.equal(Number(d.por_confirmar), 15);
      for (const x of d.cuentas) assert.equal(Number(x.saldo_inicial) + Number(x.ingresos) - Number(x.gastos) + Number(x.transferencias), Number(x.saldo_final), x.cuenta);
      const fl = await reporte('flujo', mes(0), hoy());
      const u = fl.filas.at(-1);
      assert.equal(Number(u.saldo_inicial) + Number(u.declarados) + Number(u.ingresos) - Number(u.gastos) + Number(u.por_confirmar), Number(u.saldo_final));
    });

    it('categorías y centros separan lo que no tiene centro', async () => {
      await comoDueno();
      const [{ codigo }] = await q('SELECT codigo FROM parametricas.f_clasificador($1) LIMIT 1', ['TIPO_CENTRO_COSTO']);
      await comoApp(parroco, a);
      const rc = await catalogo({ transaccion: 'CREAR_CENTRO', nombre: 'Kermés', tipo: await id('TIPO_CENTRO_COSTO', codigo) });
      assert.equal(rc.correcto, true, rc.notificacion);
      assert.equal((await mov({ id_cuenta: b, id_categoria: diezmos, id_centro: rc.datoadicional, fecha: mes(-1), monto: 7 })).correcto, true);
      const d = await reporte('centros', mes(-1), finMes(mes(-1)));
      assert.deepEqual(d.filas.map((x) => [x.centro, Number(x.ingresos), Number(x.gastos), Number(x.resultado)]), [['Kermés', 7, 0, 7], ['Sin centro de costo', 100, 30, 70]]);
      const k = await reporte('categorias', mes(-1), finMes(mes(-1)));
      assert.equal(Number(k.ingresos[0].monto), 107);
      assert.equal(Number(k.gastos[0].movimientos), 1);
    });

    it('lo ven párroco y contador, sólo de su parroquia y sin fechas futuras', async () => {
      await comoApp(contador, a);
      assert.ok((await reporte('balance', mes(-1), hoy())).total_ingresos);
      await comoApp(secretaria, a);
      assert.equal(await reporte('balance', mes(-1), hoy()), null);
      await comoApp(parroco, a);
      assert.match((await reporte('balance', hoy(), mes(-1))).error, /válido/);
      assert.match((await reporte('balance', mes(-1), mes(1))).error, /futura/);
      assert.match((await reporte('otro', mes(-1), hoy())).error, /no existe/);
      assert.equal(Number((await reporte('balance', mes(-40), hoy())).total_ingresos), 100, 'sin límite hacia atrás');
      await comoApp(await idPorCorreo('parroco.c@prueba.bo'), otra);
      const ajena = await reporte('balance', mes(-1), hoy());
      assert.deepEqual([Number(ajena.total_ingresos), ajena.cuentas.length], [0, 0]);
    });
  });

  describe('reinicio', () => {
    let b, otroMov;
    const huellaActual = async () => (await q('SELECT contabilidad.f_respaldo() d'))[0].d?.huella;
    const crearCodigo = () => q("SELECT workflow.f_crear_codigo('REINICIAR_CONTABILIDAD', 'hash')");
    const reiniciar = (huella, extra = {}) => llamar('contabilidad.p_gestion_reinicio', { transaccion: 'REINICIAR_CONTABILIDAD', motivo: 'Empezamos de cero', confirmacion: 'REINICIAR', huella, codigo_hash: 'hash', ...extra });
    const contar = async (tabla, parroquia = a) => { await comoDueno(); return Number((await q('SELECT count(*) n FROM contabilidad.' + tabla + ' WHERE id_parroquia = $1', [parroquia]))[0].n); };

    beforeEach(async () => {
      b = (await nuevaCuentaBanco()).datoadicional;
      assert.equal((await mov({ id_cuenta: b, id_categoria: diezmos, fecha: mes(-1) })).correcto, true);
      assert.equal((await periodo({ transaccion: 'CERRAR_PERIODO', periodo: mes(-1) })).correcto, true);
      const parrocoOtra = await idPorCorreo('parroco.c@prueba.bo');
      await comoApp(parrocoOtra, otra);
      await llamar('parroquia.p_gestion_arancel', { transaccion: 'ACEPTAR_ESCALA' });
      const o = (await nuevaCuentaBanco()).datoadicional;
      const m = await mov({ id_cuenta: o, id_categoria: diezmos });
      assert.equal(m.correcto, true, m.notificacion);
      otroMov = m.datoadicional;
      await comoApp(parroco, a);
    });

    it('sólo el párroco, y el contador no ve ni el respaldo', async () => {
      for (const u of [contador, secretaria]) {
        await comoApp(u, a);
        assert.equal(await huellaActual(), undefined);
        assert.equal((await q('SELECT contabilidad.f_reinicio_estado() d'))[0].d, null);
        assert.equal((await reiniciar('x')).correcto, false);
      }
      await comoApp(parroco, a);
      assert.ok(await huellaActual());
      await c.query('SAVEPOINT s1');
      await assert.rejects(q('SELECT contabilidad.f_huella($1)', [a]), /permission denied|permiso/);
      await c.query('ROLLBACK TO s1');
      await assert.rejects(q('DELETE FROM contabilidad.movimientos'), /permission denied|permiso/);
      await c.query('ROLLBACK TO s1');
    });

    it('sin confirmación, motivo, código o con el respaldo viejo no borra nada', async () => {
      const h = await huellaActual();
      assert.match((await reiniciar(h, { confirmacion: 'si' })).notificacion, /REINICIAR/);
      assert.match((await reiniciar(h, { motivo: 'no' })).notificacion, /motivo/);
      assert.match((await reiniciar(h)).notificacion, /código/);
      await crearCodigo();
      assert.match((await reiniciar(h, { codigo_hash: 'otro' })).notificacion, /código/);
      assert.equal(await contar('movimientos'), 1);
      await comoApp(parroco, a);

      assert.equal((await mov({ id_cuenta: b, id_categoria: diezmos, monto: 5 })).correcto, true);
      const r = await reiniciar(h);
      assert.match(r.notificacion, /descárguelo de nuevo/);
      assert.equal(r.codigoresultado, -3);
      assert.equal(await contar('movimientos'), 2);
      await comoApp(parroco, a);
      assert.equal((await q('SELECT contabilidad.f_huella_vigente($1) v', [h]))[0].v, false);
    });

    it('el respaldo trae lo que se va a borrar', async () => {
      const [{ d }] = await q('SELECT contabilidad.f_respaldo() d');
      assert.equal(d.movimientos.length, 1);
      assert.equal(d.movimientos[0].monto, 100);
      assert.equal(d.cuentas[0].nombre, 'Cuenta corriente');
      assert.equal(d.cierres.length, 1);
      assert.equal(d.conteo.movimientos, 1);
    });

    it('borra de verdad, deja la configuración con saldos en 0 y no toca otra parroquia', async () => {
      const r0 = await catalogo({ transaccion: 'CREAR_CATEGORIA', tipo: 'INGRESO', nombre: 'Rifas' });
      assert.equal(r0.correcto, true, r0.notificacion);
      const h = await huellaActual();
      await crearCodigo();
      const r = await reiniciar(h);
      assert.equal(r.correcto, true, r.notificacion);
      for (const t of ['movimientos', 'sesiones_caja', 'conciliaciones', 'periodos', 'correlativos']) assert.equal(await contar(t), 0, t);
      assert.equal(await contar('cuentas'), 1);
      assert.equal(Number((await q('SELECT count(*) n FROM contabilidad.categorias WHERE id_parroquia = $1', [a]))[0].n), 1);
      const [k] = await q('SELECT saldo_inicial, fecha_saldo::text f FROM contabilidad.cuentas WHERE id_cuenta = $1', [b]);
      assert.deepEqual([Number(k.saldo_inicial), k.f], [0, mes(0)]);
      assert.equal(Number((await q("SELECT count(*) n FROM workflow.wf_auditoria WHERE id_parroquia = $1 AND esquema = 'contabilidad' AND tabla = 'movimientos'", [a]))[0].n), 0, 'sin copia en la auditoría');
      const [orden] = await q('SELECT esquema, tablas, hasta_id FROM workflow.wf_auditoria_borrados WHERE id_parroquia = $1', [a]);
      assert.equal(orden?.esquema, 'contabilidad', 'deja la orden de borrar lo ya trasladado a la base de auditoría');
      assert.ok(orden.tablas.includes('movimientos') && Number(orden.hasta_id) > 0);
      assert.equal(await contar('reinicios'), 1);
      assert.equal(Number((await q('SELECT count(*) n FROM contabilidad.movimientos WHERE id_movimiento = $1', [otroMov]))[0].n), 1, 'la otra parroquia sigue igual');

      await comoApp(parroco, a);
      const e = (await q('SELECT contabilidad.f_reinicio_estado() d'))[0].d;
      assert.equal(e.movimientos, 0);
      assert.equal(e.ultimo.motivo, 'Empezamos de cero');
      // Se puede empezar otra vez, con numeración nueva.
      const nuevo = await mov({ id_cuenta: b, id_categoria: diezmos });
      assert.equal(nuevo.correcto, true, nuevo.notificacion);
      await comoDueno();
      assert.match((await q('SELECT numero FROM contabilidad.movimientos WHERE id_movimiento = $1', [nuevo.datoadicional]))[0].numero, /[^0-9]0*1$/);
    });

    it('cobros, colectas y pagos anteriores quedan como historial; los nuevos funcionan', async () => {
      const sacramento = async () => (await llamar('sacramentos.p_gestion_sacramento', { transaccion: 'SOLICITAR_SACRAMENTO', tipo: bautismo, id_persona: persona })).datoadicional;
      const cobrar = (s) => llamar('cobros.p_gestion_cobro', { transaccion: 'REGISTRAR_COBRO', origen: 'SACRAMENTO', id_origen: s, medio: efectivo });
      const corregir = (idCobro) => llamar('cobros.p_gestion_cobro', { transaccion: 'CORREGIR_COBRO', id_cobro: idCobro, motivo: 'Fue por QR', medio: qr, referencia: 'QR-1' });
      const cobro = await cobrar(await sacramento());
      assert.equal(cobro.correcto, true, cobro.notificacion);

      const t = (await llamar('misas.p_gestion_templo', { transaccion: 'CREAR_TEMPLO', tipo: await id('TIPO_TEMPLO', 'TEMPLO'), nombre: 'Templo' })).datoadicional;
      let hora = 9;
      const misa = async () => {
        hora += 1;
        await comoDueno();
        const [{ id_misa: m }] = await q("INSERT INTO misas.misas (id_parroquia, tipo_misa, fecha, hora, duracion_min, id_templo, estado, transaccion) SELECT $1, (SELECT id FROM parametricas.f_clasificador('TIPO_MISA') LIMIT 1), $2, $4::time, 60, $3, 'CELEBRADA', 'MARCAR_CELEBRADA' RETURNING id_misa", [a, hoy(), t, hora + ':00']);
        await comoApp(parroco, a);
        return m;
      };
      const colecta = (m, monto) => llamar('misas.p_gestion_misa', { transaccion: 'REGISTRAR_COLECTA', id_misa: m, colecta: monto });
      const m1 = await misa();
      assert.equal((await colecta(m1, 250)).correcto, true);

      const clero = (await llamar('parroquia.p_gestion_clero', { transaccion: 'CREAR_CLERO', tipo: await id('TIPO_CLERO', 'SACERDOTE'), nombres: 'Juan', apellidos: 'Pérez' })).datoadicional;
      const concepto = await id('CONCEPTO_PAGO_CLERO', 'ESTIPENDIO');
      const pago = await llamar('parroquia.p_gestion_pago_clero', { transaccion: 'REGISTRAR_PAGO', id_clero: clero, periodo: mes(0), fecha_pago: hoy(), lineas: [{ concepto, monto: 200 }], id_cuenta: b });
      assert.equal(pago.correcto, true, pago.notificacion);

      const h = await huellaActual();
      await crearCodigo();
      assert.equal((await reiniciar(h)).correcto, true);
      await comoApp(parroco, a);

      assert.equal((await q('SELECT count(*) n FROM cobros.f_listar_cobros($1, $2)', ['2000-01-01', '2100-01-01']))[0].n, '1', 'el cobro sigue');
      const [{ d }] = await q('SELECT cobros.f_correccion($1) d', [cobro.datoadicional]);
      assert.deepEqual([d.reiniciado, d.puede_corregir, d.puede_pedir], [true, false, false]);
      assert.equal((await corregir(cobro.datoadicional)).correcto, false);
      assert.match((await colecta(m1, 300)).notificacion, /reinicio/);
      assert.match((await llamar('parroquia.p_gestion_pago_clero', { transaccion: 'ANULAR_PAGO', id_pago: pago.datoadicional, motivo: 'Se pagó de más' })).notificacion, /reinicio/);
      assert.equal(await contar('movimientos'), 0, 'nada entró al rechazar');
      await comoApp(parroco, a);

      const nuevo = await cobrar(await sacramento());
      assert.equal(nuevo.correcto, true, nuevo.notificacion);
      const m2 = await misa();
      assert.equal((await colecta(m2, 80)).correcto, true);
      assert.equal((await corregir(nuevo.datoadicional)).correcto, true, 'un cobro nuevo se corrige');
      assert.ok(await contar('movimientos') > 0);
    });
  });
});

describe('solicitudes del portal y soporte', () => {
  let admin;
  const clas = async (g, x) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, x]))[0].id;
  const estado = async (s) => (await q('SELECT estado, motivo, parroquias, id_movimiento FROM empresa.solicitudes_contacto WHERE id_solicitud = $1', [s]))[0];
  const solicitar = (d) => llamar('empresa.p_registrar_solicitud', { nombre: 'Juan Pérez', correo: 'pide@prueba.bo', id_circunscripcion: 1, parroquias: [{ nombre: 'San Uno' }], ...d });
  const gestion = (d) => llamar('empresa.p_gestion_solicitud', d);
  const alta = (s, indice, d = {}) => llamar('parroquia.p_gestion_parroquia', {
    transaccion: 'CREAR_PARROQUIA', nombre: `Parroquia ${indice}`, correo: 'pide@prueba.bo', nombres: 'Juan', apellidos: 'Pérez', password_hash: 'x', id_circunscripcion: 1, id_territorio: 157,
    id_solicitud: s, solicitud_indice: indice, ...d });

  beforeEach(async () => { admin = await usuario('admin.sol@prueba.bo', 'SUPERADMIN'); });

  it('rechaza una parroquia de la solicitud y al habilitar la otra queda atendida; con un solo titular', async () => {
    await comoDueno();
    const s = (await solicitar({ parroquias: [{ nombre: 'San Uno' }, { nombre: 'San Dos' }, { nombre: 'San Tres' }] })).datoadicional;
    await comoApp(admin, null);
    assert.match((await gestion({ id_solicitud: s, transaccion: 'RECHAZAR_PARROQUIA_SOLICITUD', indice: 1, motivo: 'No' })).notificacion, /motivo/);
    assert.equal((await gestion({ id_solicitud: s, transaccion: 'RECHAZAR_PARROQUIA_SOLICITUD', indice: 1, motivo: 'No pertenece a la diócesis' })).correcto, true);
    assert.equal((await estado(s)).estado, 'NUEVA', 'quedan dos pendientes');
    assert.match((await alta(s, 1)).notificacion, /ya fue dada de alta/, 'una rechazada no se habilita');
    const r = await alta(s, 0);
    assert.equal(r.correcto, true, r.notificacion);
    assert.match((await gestion({ id_solicitud: s, transaccion: 'RECHAZAR_SOLICITUD', motivo: 'Ya no se puede rechazar entera' })).notificacion, /una por una/);
    // La segunda parroquia, con otro correo de titular: se rechaza; con el mismo y los nombres corregidos, se corrige el titular.
    await usuario('otro.usuario@prueba.bo');
    await comoApp(admin, null);
    assert.match((await alta(s, 2, { correo: 'otro.usuario@prueba.bo' })).notificacion, /otro usuario/);
    const r3 = await alta(s, 2, { nombres: 'Juan Carlos', apellidos: 'Pérez Rojas' });
    assert.equal(r3.correcto, true, r3.notificacion);
    await comoDueno();
    const [x] = await q(`SELECT count(DISTINCT p.id_suscripcion)::int n, min(u.nombres) nombres FROM parroquia.parroquias p JOIN empresa.suscripciones su ON su.id_suscripcion = p.id_suscripcion
                          JOIN workflow.wf_usuario u ON u.id_usuario = su.id_titular WHERE p.id_parroquia IN ($1, $2)`, [r.datoadicional, r3.datoadicional]);
    assert.deepEqual(x, { n: 1, nombres: 'Juan Carlos' }, 'un titular, con los datos corregidos');
    assert.equal((await estado(s)).estado, 'ATENDIDA');
    await comoApp(admin, null);
    const [l] = await q('SELECT titular, acciones FROM empresa.f_listar_solicitudes() WHERE id_solicitud = $1', [s]);
    assert.equal(l.titular.nombres, 'Juan Carlos');
  });

  it('rechazar toda la solicitud guarda el motivo y prepara el correo', async () => {
    await comoDueno();
    const s = (await solicitar({})).datoadicional;
    await comoApp(admin, null);
    assert.equal((await gestion({ id_solicitud: s, transaccion: 'RECHAZAR_SOLICITUD', motivo: 'La parroquia ya está registrada' })).correcto, true);
    assert.deepEqual([(await estado(s)).estado, (await estado(s)).motivo], ['RECHAZADA', 'La parroquia ya está registrada']);
    const [{ a }] = await q('SELECT empresa.f_aviso_rechazo($1, NULL) a', [s]);
    assert.deepEqual([a.correo, a.motivo], ['pide@prueba.bo', 'La parroquia ya está registrada']);
    // Si se rechazan todas una por una, queda rechazada.
    await comoDueno();
    const s2 = (await solicitar({ parroquias: [{ nombre: 'San A' }, { nombre: 'San B' }] })).datoadicional;
    await comoApp(admin, null);
    await gestion({ id_solicitud: s2, transaccion: 'RECHAZAR_PARROQUIA_SOLICITUD', indice: 0, motivo: 'Duplicada en el sistema' });
    await gestion({ id_solicitud: s2, transaccion: 'RECHAZAR_PARROQUIA_SOLICITUD', indice: 1, motivo: 'Duplicada en el sistema' });
    assert.equal((await estado(s2)).estado, 'RECHAZADA');
  });

  it('un movimiento pide peregrinaciones con un grupo nuevo; al habilitarlo se crea el grupo y queda atendida', async () => {
    await comoDueno();
    const tipo = await clas('TIPO_GRUPO_IGLESIA', 'MOVIMIENTO');
    const pedir = (d) => llamar('empresa.p_registrar_solicitud', { tipo: 'PEREGRINACIONES', nombre: 'Rosa Quispe', correo: 'rosa@prueba.bo', telefono: '71234567',
      participantes: '45', organizadores: '3', con_pagina: true, ...d });
    assert.match((await pedir({ grupo_nuevo: 'Jóvenes de San Juan' })).notificacion, /tipo de grupo/);
    assert.match((await pedir({ grupo_nuevo: 'Jóvenes de San Juan', id_tipo_grupo: tipo, telefono: '' })).notificacion, /celular/);
    const s = await pedir({ grupo_nuevo: 'Jóvenes de San Juan', id_tipo_grupo: tipo, id_departamento: (await q('SELECT id_parametro id FROM parametricas.par_territorial WHERE id_nivel = 1 LIMIT 1'))[0].id });
    assert.equal(s.correcto, true, s.notificacion);
    const [{ monto }] = await q(`SELECT (empresa.f_cotizar_peregrinacion(45, 3, false) ->> 'monto')::numeric + (SELECT pagina_movimiento FROM empresa.tarifa_peregrinacion LIMIT 1) monto`);
    assert.equal(Number((await q('SELECT monto_estimado FROM empresa.solicitudes_contacto WHERE id_solicitud = $1', [s.datoadicional]))[0].monto_estimado), Number(monto));
    await comoApp(admin, null);
    const [l] = await q('SELECT grupo, plan FROM empresa.f_listar_solicitudes() WHERE id_solicitud = $1', [s.datoadicional]);
    assert.deepEqual([l.grupo.nombre, l.grupo.nuevo, l.grupo.id_tipo], ['Jóvenes de San Juan', true, tipo]);
    assert.match(l.plan, /45 participante/);
    const m = await llamar('peregrinaciones.p_gestion_movimiento', { transaccion: 'CREAR_MOVIMIENTO', nombre: 'Jóvenes de San Juan', id_territorio: 157, correo: 'rosa@prueba.bo',
      nombres: 'Rosa', apellidos: 'Quispe', password_hash: 'x', id_solicitud: s.datoadicional, grupo_nuevo: 'Jóvenes de San Juan', id_tipo_grupo: tipo });
    assert.equal(m.correcto, true, m.notificacion);
    assert.deepEqual([(await estado(s.datoadicional)).estado, (await estado(s.datoadicional)).id_movimiento], ['ATENDIDA', m.datoadicional]);
    const [mv] = (await q('SELECT peregrinaciones.f_movimientos() d'))[0].d.filter((x) => x.id === m.datoadicional);
    assert.equal(mv.grupo, 'Jóvenes de San Juan');
    assert.ok((await q('SELECT empresa.f_portal_grupos() g'))[0].g.grupos.some((g) => g.nombre === 'Jóvenes de San Juan'), 'el grupo nuevo queda en la lista');
    assert.match((await llamar('peregrinaciones.p_gestion_movimiento', { transaccion: 'CREAR_MOVIMIENTO', nombre: 'Otra vez', id_territorio: 157, correo: 'rosa2@prueba.bo',
      nombres: 'Rosa', apellidos: 'Quispe', password_hash: 'x', id_solicitud: s.datoadicional })).notificacion, /ya fue atendida/);
    // La empresa administra la lista.
    const g = await llamar('empresa.p_gestion_grupo_iglesia', { transaccion: 'CREAR_GRUPO_IGLESIA', nombre: 'Hermandad del Señor', id_tipo: await clas('TIPO_GRUPO_IGLESIA', 'COFRADIA') });
    assert.equal(g.correcto, true, g.notificacion);
    assert.match((await llamar('empresa.p_gestion_grupo_iglesia', { transaccion: 'CREAR_GRUPO_IGLESIA', nombre: 'Hermandad del señor', id_tipo: tipo })).notificacion, /Ya existe/);
    await llamar('empresa.p_gestion_grupo_iglesia', { transaccion: 'INHABILITAR_GRUPO_IGLESIA', id: g.datoadicional });
    assert.ok(!(await q('SELECT empresa.f_portal_grupos() g'))[0].g.grupos.some((x) => x.id === g.datoadicional), 'inhabilitado, ya no se ofrece');
  });

  it('el botón de soporte muestra a quien atiende ahora y recibe consultas fuera de horario', async () => {
    await comoDueno();
    const [col] = await q(`INSERT INTO empresa.colaboradores (tipo, nombres, apellidos, correo, celular, estado, transaccion)
      VALUES ((SELECT id FROM parametricas.f_clasificador('TIPO_COLABORADOR') LIMIT 1), 'Mario', 'Choque', 'mario@prueba.bo', '72345678', 'ACEPTADO', 'ACEPTAR_COLABORADOR') RETURNING id_colaborador id`);
    const tecnico = await clas('TEMA_SOPORTE', 'TECNICO');
    const pagos = await clas('TEMA_SOPORTE', 'PAGOS');
    const [{ dia, ahora }] = await q(`SELECT extract(isodow FROM now() AT TIME ZONE 'America/La_Paz')::int dia, to_char(now() AT TIME ZONE 'America/La_Paz', 'HH24:MI') ahora`);
    // Un horario que incluye este momento (todo el día) y otro que no (el día siguiente).
    const horarios = [{ dia, desde: '00:00', hasta: '23:59' }, { dia: (dia % 7) + 1, desde: '08:00', hasta: '12:00' }];
    await comoApp(admin, null);
    const linea = (d) => llamar('empresa.p_gestion_linea_soporte', { transaccion: 'CREAR_LINEA_SOPORTE', id_colaborador: col.id, nombre_visible: 'Mario', celular: '72345678',
      temas: [tecnico], horarios, ...d });
    assert.match((await linea({ horarios: [{ dia: 1, desde: '10:00', hasta: '09:00' }] })).notificacion, /horarios/);
    assert.match((await linea({ horarios: [{ dia: 1, desde: '08:00', hasta: '12:00' }, { dia: 1, desde: '11:00', hasta: '13:00' }] })).notificacion, /se cruzan/);
    assert.match((await linea({ celular: '0123' })).notificacion, /8 dígitos/);
    const l = await linea({});
    assert.equal(l.correcto, true, l.notificacion);
    await comoDueno();
    const temas = (await q('SELECT empresa.f_soporte_publico() d'))[0].d;
    const t = temas.find((x) => x.id === tecnico);
    if (ahora < '23:59') assert.deepEqual(t.disponibles, [{ nombre: 'Mario', celular: '72345678' }]);
    assert.equal(t.horarios.length, 2);
    assert.deepEqual(temas.find((x) => x.id === pagos).disponibles, [], 'pagos no lo atiende nadie');
    await comoApp(admin, null);
    await llamar('empresa.p_gestion_linea_soporte', { transaccion: 'DESACTIVAR_LINEA_SOPORTE', id: l.datoadicional });
    await comoDueno();
    assert.deepEqual((await q('SELECT empresa.f_soporte_publico() d'))[0].d.find((x) => x.id === tecnico).disponibles, [], 'pausada no atiende');
    assert.match((await llamar('empresa.p_registrar_consulta_soporte', { nombre: 'Ana', correo: 'ana@prueba.bo', id_tema: tecnico, mensaje: 'Hola' })).notificacion, /consulta/);
    const k = await llamar('empresa.p_registrar_consulta_soporte', { nombre: 'Ana Rojas', correo: 'ana@prueba.bo', id_tema: tecnico, mensaje: 'No puedo entrar al sistema' });
    assert.equal(k.correcto, true, k.notificacion);
    await comoApp(admin, null);
    const d = (await q('SELECT empresa.f_soporte_admin() d'))[0].d;
    assert.equal(d.pendientes, 1);
    assert.equal((await llamar('empresa.p_gestion_consulta_soporte', { id: k.datoadicional, transaccion: 'ATENDER_CONSULTA' })).correcto, true);
  });
});

describe('cobro de servicios extra', () => {
  let admin, p, parroco, susc, cuenta, operador, bautismo, libro;
  const cargoDe = async (t) => { await comoDueno(); return (await q(`SELECT * FROM empresa.cargos_extra WHERE origen = 'TRANSCRIPCION' AND id_origen = $1`, [t]))[0]; };
  const cuotas = async (k) => { await comoDueno(); return q('SELECT * FROM empresa.cargos_extra_cuotas WHERE id_cargo_extra = $1 ORDER BY nro', [k]); };
  const gestion = (d) => llamar('empresa.p_gestion_cargo_extra', d);
  const pago = (d) => llamar('empresa.p_gestion_pago', d);
  const enviar = (d) => pago({ transaccion: 'ENVIAR_PAGO', id_cuenta_cobro: cuenta, comprobante_archivo: 'x.pdf', comprobante_tipo: 'application/pdf', ...d });
  const confirmar = async (id) => { await comoApp(admin, null); const r = await pago({ transaccion: 'CONFIRMAR_PAGO', id_pago: id }); assert.equal(r.correcto, true, r.notificacion); return r; };
  // Un trabajo concluido con tantas partidas transcritas.
  const concluido = async (partidas = 3) => {
    await comoApp(parroco, p);
    const s = await llamar('empresa.p_gestion_transcripcion', { transaccion: 'SOLICITAR_TRANSCRIPCION', tipo: bautismo, libros: [libro], registros_estimados: 100, descripcion: 'Libro de bautismos' });
    assert.equal(s.correcto, true, s.notificacion);
    await comoApp(admin, null);
    assert.equal((await llamar('empresa.p_gestion_transcripcion', { transaccion: 'ASIGNAR_OPERADORES', id_trabajo: s.datoadicional, operadores: [operador] })).correcto, true);
    await comoApp(operador, p);
    const imp = (await llamar('empresa.p_transcribir', { accion: 'EN_LINEA', id_trabajo: s.datoadicional })).datoadicional;
    const ids = [];
    for (let i = 1; i <= partidas; i += 1) {
      const r = await llamar('sacramentos.p_importar_partida', { id_importacion: imp, fila: { libro: '1', folio: '1', partida: String(i), fecha_celebracion: '02/04/1950', s1_nombres: 'Teresa', s1_primer_apellido: 'Quispe' } });
      assert.equal(r.correcto, true, r.notificacion);
      ids.push(r.datoadicional);
    }
    await comoApp(admin, null);
    const c = await llamar('empresa.p_gestion_transcripcion', { transaccion: 'CONCLUIR_TRANSCRIPCION', id_trabajo: s.datoadicional });
    assert.equal(c.correcto, true, c.notificacion);
    return { trabajo: s.datoadicional, ids };
  };

  beforeEach(async () => {
    admin = await usuario('admin.extra@prueba.bo', 'SUPERADMIN');
    p = await crearParroquia(admin, 'Parroquia Extra', 'parroco.extra@prueba.bo');
    parroco = await idPorCorreo('parroco.extra@prueba.bo');
    susc = (await q('SELECT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = $1', [p]))[0].id_suscripcion;
    bautismo = (await q(`SELECT id FROM parametricas.f_clasificador('TIPO_SACRAMENTO') WHERE codigo = 'BAUTISMO'`))[0].id;
    await comoApp(admin, null);
    cuenta = (await cuentaCobro('1-234567', () => comoApp(admin, null))).datoadicional;
    operador = (await llamar('empresa.p_gestion_operador', { transaccion: 'CREAR_OPERADOR', correo: 'op.extra@prueba.bo', nombres: 'Olga', apellidos: 'Ticona', password_hash: 'x' })).datoadicional;
    await comoDueno();
    const [{ id }] = await q('SELECT id_version id FROM empresa.contrato_versiones WHERE version = 1');
    await q(`UPDATE empresa.contrato_versiones SET estado = 'RETIRADA' WHERE estado = 'PUBLICADA'`);
    await comoApp(admin, null);
    assert.equal((await llamar('empresa.p_gestion_contrato_version', { transaccion: 'PUBLICAR_VERSION', id })).correcto, true);
    await comoApp(parroco, p);
    const g = await llamar('empresa.p_gestion_contrato', { transaccion: 'GENERAR_CONTRATO' });
    assert.equal((await llamar('empresa.p_gestion_contrato', { transaccion: 'SUBIR_FIRMADO', id_contrato: g.datoadicional, firmado_archivo: 'f.pdf', firmado_tipo: 'application/pdf' })).correcto, true);
    libro = (await llamar('sacramentos.p_gestion_libro', { transaccion: 'CREAR_LIBRO', tipo: bautismo, numero: '1' })).datoadicional;
  });

  it('al concluir queda el cargo hasta la siguiente mensualidad, y se puede pagar aparte sin mover la vigencia', async () => {
    const { trabajo } = await concluido();
    const k = await cargoDe(trabajo);
    const [t] = await q('SELECT monto_final FROM empresa.transcripciones WHERE id_trabajo = $1', [trabajo]);
    assert.equal(Number(k.monto), Number(t.monto_final));
    const [{ prox, antes }] = await q(`SELECT empresa.f_proximo_cobro($1)::text prox, pagado_hasta::text antes FROM empresa.suscripciones WHERE id_suscripcion = $1`, [susc]);
    assert.equal(k.vence.toLocaleDateString('en-CA'), prox);
    await comoApp(parroco, p);
    const [{ d }] = await q('SELECT empresa.f_cobro() d');
    assert.equal(d.extras.length, 1);
    assert.equal(d.extras[0].estado, 'PENDIENTE');
    const e = await enviar({ modalidad: 'EXTRA', id_cargo_extra: k.id_cargo_extra });
    assert.equal(e.correcto, true, e.notificacion);
    assert.match((await enviar({ modalidad: 'EXTRA', id_cargo_extra: k.id_cargo_extra })).notificacion, /por confirmar/);
    const r = await confirmar(e.datoadicional);
    assert.match(r.notificacion, /servicio extra/);
    assert.equal((await cargoDe(trabajo)).estado, 'PAGADO');
    const [s] = await q('SELECT pagado_hasta::text ph FROM empresa.suscripciones WHERE id_suscripcion = $1', [susc]);
    assert.equal(s.ph, antes, 'no cambia el período pagado');
    await comoApp(parroco, p);
    assert.match((await enviar({ modalidad: 'EXTRA', id_cargo_extra: k.id_cargo_extra })).notificacion, /por pagar/);
  });

  it('si no se paga aparte, se suma solo a la mensualidad de esa fecha', async () => {
    const { trabajo } = await concluido();
    const k = await cargoDe(trabajo);
    const [{ mensual }] = await q('SELECT monto_mensual mensual FROM empresa.suscripciones WHERE id_suscripcion = $1', [susc]);
    await comoApp(parroco, p);
    assert.equal(Number((await q('SELECT empresa.f_cobro() d'))[0].d.extras_a_sumar), Number(k.monto));
    const e = await enviar({ modalidad: 'MESES', meses: 1 });
    assert.equal(e.correcto, true, e.notificacion);
    await comoDueno();
    const [g] = await q('SELECT monto, monto_extras FROM empresa.pagos WHERE id_pago = $1', [e.datoadicional]);
    assert.deepEqual([Number(g.monto), Number(g.monto_extras)], [Number(mensual) + Number(k.monto), Number(k.monto)]);
    assert.equal((await cargoDe(trabajo)).estado, 'PENDIENTE', 'hasta que se confirme');
    await confirmar(e.datoadicional);
    assert.equal((await cargoDe(trabajo)).estado, 'PAGADO');
    await comoApp(parroco, p);
    assert.equal(Number((await q('SELECT empresa.f_cobro() d'))[0].d.extras_a_sumar), 0, 'no se cobra dos veces');
  });

  it('un pago rechazado deja el cargo por pagar', async () => {
    const { trabajo } = await concluido();
    const k = await cargoDe(trabajo);
    await comoApp(parroco, p);
    const e = await enviar({ modalidad: 'EXTRA', id_cargo_extra: k.id_cargo_extra });
    await comoApp(admin, null);
    assert.equal((await pago({ transaccion: 'RECHAZAR_PAGO', id_pago: e.datoadicional, motivo: 'El comprobante no se lee' })).correcto, true);
    assert.equal((await cuotas(k.id_cargo_extra))[0].estado, 'PENDIENTE');
    await comoApp(parroco, p);
    assert.equal((await enviar({ modalidad: 'EXTRA', id_cargo_extra: k.id_cargo_extra })).correcto, true, 'se puede enviar de nuevo');
  });

  it('en cuotas aprobadas por la empresa: 3 por defecto, que suman el total, una con cada mensualidad', async () => {
    const { trabajo } = await concluido(7);
    const k = await cargoDe(trabajo);
    await comoApp(admin, null);
    assert.equal((await gestion({ id: k.id_cargo_extra, transaccion: 'PEDIR_CUOTAS' })).correcto, false, 'las pide la parroquia');
    await comoApp(parroco, p);
    assert.equal((await gestion({ id: k.id_cargo_extra, transaccion: 'APROBAR_CUOTAS' })).correcto, false, 'las aprueba la empresa');
    assert.match((await gestion({ id: k.id_cargo_extra, transaccion: 'PEDIR_CUOTAS', cuotas: '1' })).notificacion, /de 2 a/);
    assert.equal((await gestion({ id: k.id_cargo_extra, transaccion: 'PEDIR_CUOTAS' })).correcto, true);
    assert.equal((await cargoDe(trabajo)).cuotas_pedidas, 3);
    await comoApp(admin, null);
    assert.match((await gestion({ id: k.id_cargo_extra, transaccion: 'RECHAZAR_CUOTAS', motivo: 'No' })).notificacion, /motivo/);
    assert.equal((await gestion({ id: k.id_cargo_extra, transaccion: 'APROBAR_CUOTAS' })).correcto, true);
    const c = await cuotas(k.id_cargo_extra);
    assert.equal(c.length, 3);
    assert.equal(c.reduce((a, x) => a + Number(x.monto), 0).toFixed(2), Number(k.monto).toFixed(2));
    const mes = (x) => x.vence.getFullYear() * 12 + x.vence.getMonth();
    assert.deepEqual([mes(c[1]) - mes(c[0]), mes(c[2]) - mes(c[1])], [1, 1]);
    // La mensualidad sólo lleva la cuota que toca.
    await comoApp(parroco, p);
    assert.equal(Number((await q('SELECT empresa.f_cobro() d'))[0].d.extras_a_sumar), Number(c[0].monto));
    const e = await enviar({ modalidad: 'MESES', meses: 1 });
    await confirmar(e.datoadicional);
    assert.deepEqual((await cuotas(k.id_cargo_extra)).map((x) => x.estado), ['PAGADA', 'PENDIENTE', 'PENDIENTE']);
    assert.equal((await cargoDe(trabajo)).estado, 'EN_CUOTAS');
  });

  it('a los 15 días del plazo se suspende el acceso a los libros transcritos, y al pagar vuelve', async () => {
    const { trabajo, ids } = await concluido();
    const k = await cargoDe(trabajo);
    await comoApp(parroco, p);
    const visibles = async () => (await q(`SELECT id_sacramento FROM sacramentos.f_buscar('', $1, NULL, NULL, NULL, 50, 0)`, [bautismo])).length;
    const antes = await visibles();
    assert.ok(antes > 0);
    assert.ok((await q('SELECT sacramentos.f_detalle($1) d', [ids[0]]))[0].d);
    await comoDueno();
    await q(`UPDATE empresa.cargos_extra_cuotas SET vence = current_date - 15 WHERE id_cargo_extra = $1`, [k.id_cargo_extra]);
    assert.equal((await q('SELECT empresa.f_libro_bloqueado($1) b', [libro]))[0].b, false, 'el día 15 todavía no');
    await q(`UPDATE empresa.cargos_extra_cuotas SET vence = current_date - 16 WHERE id_cargo_extra = $1`, [k.id_cargo_extra]);
    assert.equal((await q('SELECT empresa.f_libro_bloqueado($1) b', [libro]))[0].b, true);
    await comoApp(parroco, p);
    assert.equal(await visibles(), 0);
    assert.equal((await q('SELECT sacramentos.f_detalle($1) d', [ids[0]]))[0].d, null);
    assert.equal((await q('SELECT empresa.f_cobro() d'))[0].d.extras[0].en_mora, true);
    const e = await enviar({ modalidad: 'EXTRA', id_cargo_extra: k.id_cargo_extra });
    await confirmar(e.datoadicional);
    await comoApp(parroco, p);
    assert.equal(await visibles(), antes);
  });

  it('la empresa anula un cargo con motivo y deja de contar', async () => {
    const { trabajo } = await concluido();
    const k = await cargoDe(trabajo);
    await comoDueno();
    await q(`UPDATE empresa.cargos_extra_cuotas SET vence = current_date - 40 WHERE id_cargo_extra = $1`, [k.id_cargo_extra]);
    await comoApp(admin, null);
    assert.equal((await gestion({ id: k.id_cargo_extra, transaccion: 'ANULAR_CARGO_EXTRA', motivo: 'Se acordó sin costo' })).correcto, true);
    await comoDueno();
    assert.equal((await q('SELECT empresa.f_libro_bloqueado($1) b', [libro]))[0].b, false);
    assert.equal((await cargoDe(trabajo)).estado, 'ANULADO');
  });
  it('avisa antes del plazo, antes de suspender y al suspender, una sola vez, al titular y a los administradores', async () => {
    const { trabajo } = await concluido();
    const k = await cargoDe(trabajo);
    const [cuota] = await cuotas(k.id_cargo_extra);
    const admParroquia = await usuario('adm.extra@prueba.bo');
    await asignar(admParroquia, 'ADMINISTRADOR', p);
    const avisos = async () => { await comoDueno(); return q('SELECT * FROM empresa.f_avisos_extra_pendientes() WHERE id_cuota = $1', [cuota.id_cuota]); };
    const vence = async (dias) => { await comoDueno(); await q('UPDATE empresa.cargos_extra_cuotas SET vence = current_date + $2::integer WHERE id_cuota = $1', [cuota.id_cuota, dias]); };
    const mora = async () => (await q('SELECT empresa.f_cargo_en_mora($1) m', [k.id_cargo_extra]))[0].m;

    await vence(20);
    assert.deepEqual(await avisos(), [], 'lejos del plazo no avisa');
    await vence(5);
    const [a] = await avisos();
    assert.equal(a.tipo, 'PLAZO');
    assert.deepEqual(a.destinos.map((d) => d.correo).sort(), ['adm.extra@prueba.bo', 'parroco.extra@prueba.bo']);
    await q('SELECT empresa.f_marcar_aviso_extra($1, $2)', [cuota.id_cuota, 'PLAZO']);
    assert.deepEqual(await avisos(), [], 'cada aviso sale una sola vez');

    await vence(-14);
    assert.equal((await avisos())[0].tipo, 'ANTES_SUSPENSION');
    await vence(-15);
    assert.equal(await mora(), false);
    assert.equal((await avisos())[0].tipo, 'ANTES_SUSPENSION', 'el día anterior todavía no está suspendido');
    await vence(-16);
    assert.equal((await avisos())[0].tipo, 'SUSPENDIDO');
    assert.equal(await mora(), true, 'el aviso coincide con la suspensión real');

    await q("UPDATE empresa.cargos_extra_cuotas SET estado = 'PAGADA' WHERE id_cuota = $1", [cuota.id_cuota]);
    assert.deepEqual(await avisos(), [], 'pagada, no avisa');
  });
  it('al quedar pagado el trabajo, cada operador gana su comisión por partida', async () => {
    const { trabajo } = await concluido(3);
    const k = await cargoDe(trabajo);
    await comoDueno();
    assert.equal((await q('SELECT count(*)::int n FROM empresa.comisiones WHERE origen = $1 AND id_origen = $2', ['TRABAJO', trabajo]))[0].n, 0, 'sin pagar, no hay comisión');
    await q(`UPDATE empresa.cargos_extra SET estado = 'PAGADO' WHERE id_cargo_extra = $1`, [k.id_cargo_extra]);
    const [c] = await q('SELECT id_usuario, base, tasa, monto FROM empresa.comisiones WHERE origen = $1 AND id_origen = $2', ['TRABAJO', trabajo]);
    assert.equal(c.id_usuario, operador);
    assert.deepEqual([Number(c.base), Number(c.tasa), Number(c.monto)], [3, 1.5, 4.5]);
  });
});

describe('auditoría y usuarios globales', () => {
  let admin, soporte, p, parroco, secretaria, otra, otroParroco;
  const falla = async (fn, re) => { await c.query('SAVEPOINT falla'); await assert.rejects(fn(), re); await c.query('ROLLBACK TO SAVEPOINT falla'); };
  const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/La_Paz' });
  const cuenta = (d) => llamar('workflow.p_gestion_cuenta', d);
  const estado = async (u) => { await comoDueno(); return (await q('SELECT estado_wf, mfa_activo, correo::text, bloqueado_hasta, sesiones_desde FROM workflow.wf_usuario WHERE id_usuario = $1', [u]))[0]; };

  // La base de auditoría, en su propia transacción que también se revierte.
  let aud;
  before(async () => {
    aud = new pg.Client({ database: process.env.AUD_PGDATABASE });
    await aud.connect();
  });
  after(() => aud.end());
  beforeEach(() => aud.query('BEGIN'));
  afterEach(() => aud.query('ROLLBACK'));

  // Lo que hacen la API y el traslado: la base oficial valida el filtro y decide el alcance, lo de esta prueba pasa a
  // la base de auditoría y se lee como pc_aud_lector con ese alcance.
  const consulta = async (usuario, lugar, p) => {
    await comoApp(usuario, lugar);
    return (await q('SELECT workflow.f_consulta_auditoria($1) r', [p]))[0].r;
  };
  const ver = async (funcion, usuario, lugar, p = {}) => {
    const d = await consulta(usuario, lugar, p);
    await comoDueno();
    const [{ r }] = await q('SELECT workflow.f_auditoria_por_trasladar(100000, now()) r');
    await aud.query('SELECT auditoria.f_registrar_cambios($1), auditoria.f_registrar_ingresos($2)', [JSON.stringify(r.cambios), JSON.stringify(r.ingresos)]);
    await aud.query('SET LOCAL ROLE pc_aud_lector');
    await aud.query(`SELECT set_config('aud.alcance', $1, true), set_config('aud.id_parroquia', $2, true), set_config('aud.usuarios', $3, true)`,
      [d.alcance, d.alcance === 'PARROQUIA' ? String(d.id_parroquia) : '', (d.usuarios ?? []).join(',')]);
    const x = (await aud.query(`SELECT auditoria.${funcion}($1) r`, [d])).rows[0].r;
    await aud.query('RESET ROLE');
    return x;
  };

  beforeEach(async () => {
    admin = await usuario('admin.audit@prueba.bo', 'SUPERADMIN');
    soporte = await usuario('soporte.audit@prueba.bo', 'SOPORTE');
    p = await crearParroquia(admin, 'Parroquia Auditada', 'parroco.audit@prueba.bo');
    parroco = await idPorCorreo('parroco.audit@prueba.bo');
    otra = await crearParroquia(admin, 'Parroquia Vecina', 'parroco.vecina@prueba.bo');
    otroParroco = await idPorCorreo('parroco.vecina@prueba.bo');
    secretaria = await usuario('secre.audit@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', p);
  });

  it('la empresa ve todos los cambios; el párroco sólo los de su parroquia; la secretaria nada', async () => {
    await comoApp(otroParroco, otra);
    const nuevo = await llamar('workflow.p_gestion_usuario_parroquia', { transaccion: 'ASIGNAR_USUARIO', correo: 'ayuda.vecina@prueba.bo', nombres: 'Ayu', apellidos: 'Da', perfil: 'SECRETARIA', password_hash: 'x' });
    assert.equal(nuevo.correcto, true, nuevo.notificacion);

    const todo = await ver('f_cambios', admin, null);
    assert.equal(todo.alcance, 'EMPRESA');
    const soloVecina = await ver('f_cambios', admin, null, { id_parroquia: otra });
    assert.ok(soloVecina.filas.length && soloVecina.filas.every((f) => f.lugar === 'Parroquia Vecina'));
    assert.ok(soloVecina.filas.some((f) => f.tabla === 'Accesos de usuarios' && f.modulo === 'Usuarios'), 'usa los nombres legibles');
    const porTabla = await ver('f_cambios', admin, null, { tabla: 'workflow.wf_perfiles_usuario', operacion: 'INSERT' });
    assert.ok(porTabla.filas.length && porTabla.filas.every((f) => f.tabla === 'Accesos de usuarios' && f.operacion === 'INSERT'));

    const suya = await ver('f_cambios', parroco, p, { id_parroquia: otra });
    assert.equal(suya.alcance, 'PARROQUIA');
    assert.ok(suya.filas.every((f) => f.lugar === null), 'el párroco no ve el nombre de los lugares');
    await comoDueno();
    const ids = (await q('SELECT id_auditoria FROM workflow.wf_auditoria WHERE id_parroquia = $1', [otra])).map((x) => String(x.id_auditoria));
    assert.ok(!suya.filas.some((f) => ids.includes(String(f.id))), 'aunque pida otra parroquia, sólo ve la suya');

    await comoApp(secretaria, p);
    await falla(() => q('SELECT workflow.f_consulta_auditoria($1) r', [{}]), /denegada/);
    assert.equal((await ver('f_cambios', soporte, null)).alcance, 'EMPRESA', 'Soporte también consulta');

    // Aunque la consulta pidiera otra parroquia, la base de auditoría sólo le muestra la suya al lector.
    await aud.query('SET LOCAL ROLE pc_aud_lector');
    await aud.query(`SELECT set_config('aud.alcance', 'PARROQUIA', true), set_config('aud.id_parroquia', $1, true)`, [String(p)]);
    assert.equal((await aud.query('SELECT count(*)::int n FROM auditoria.cambios WHERE id_parroquia = $1', [otra])).rows[0].n, 0, 'la seguridad por fila');
    await aud.query(`SELECT set_config('aud.alcance', '', true)`);
    assert.equal((await aud.query('SELECT count(*)::int n FROM auditoria.cambios')).rows[0].n, 0, 'sin alcance no ve nada');
    await aud.query('RESET ROLE');
  });

  it('las fechas van de lo que se guarda a hoy', async () => {
    await comoApp(admin, null);
    const [{ r }] = await q('SELECT workflow.f_filtros_auditoria() r');
    const minimo = new Date(r.desde_minimo).toISOString().slice(0, 10);
    await falla(() => q('SELECT workflow.f_consulta_auditoria($1) r', [{ hasta: '2999-01-01' }]), /posterior a hoy/);
    await falla(() => q('SELECT workflow.f_consulta_auditoria($1) r', [{ desde: '2000-01-01' }]), /Sólo se guarda desde/);
    await falla(() => q('SELECT workflow.f_consulta_auditoria($1) r', [{ desde: hoy(), hasta: minimo }]), /anterior a la fecha hasta/);
    await falla(() => q('SELECT workflow.f_consulta_auditoria($1) r', [{ desde: 'ayer' }]), /Revise la fecha/);
    assert.ok((await ver('f_cambios', admin, null, { desde: minimo, hasta: hoy() })).filas);
  });

  it('los ingresos: la empresa con IP; el párroco sólo de su gente y sin IP', async () => {
    await comoDueno();
    await q(`SELECT workflow.f_registrar_acceso('secre.audit@prueba.bo', $1, 'CREDENCIAL_INVALIDA', '10.1.1.1', 'Prueba')`, [secretaria]);
    await q(`SELECT workflow.f_registrar_acceso('parroco.vecina@prueba.bo', $1, 'EXITOSO', '10.2.2.2', 'Prueba')`, [otroParroco]);
    const e = await ver('f_ingresos', admin, null, { correo: 'audit@prueba.bo' });
    const fila = e.filas.find((f) => f.correo === 'secre.audit@prueba.bo');
    assert.equal(fila.resultado, 'Contraseña equivocada');
    assert.equal(fila.ip, '10.1.1.1');
    const s = await ver('f_ingresos', parroco, p);
    assert.ok(s.filas.some((f) => f.correo === 'secre.audit@prueba.bo'), 've a su secretaria');
    assert.ok(!s.filas.some((f) => f.correo === 'parroco.vecina@prueba.bo'), 'no ve a gente de otra parroquia');
    assert.ok(s.filas.every((f) => f.ip === null && f.agente === null), 'sin IP ni navegador');
    await comoApp(parroco, p);
    const f = (await q('SELECT workflow.f_filtros_auditoria() r'))[0].r;
    assert.ok(f.usuarios.some((u) => u.id === secretaria) && !f.usuarios.some((u) => u.id === otroParroco));
  });

  it('Soporte desbloquea, cierra sesiones y envía el enlace; no suspende ni toca a un Superadministrador', async () => {
    await comoDueno();
    await q(`UPDATE workflow.wf_usuario SET bloqueado_hasta = now() + interval '1 hour', intentos_fallidos = 5 WHERE id_usuario = $1`, [secretaria]);
    await comoApp(soporte, null);
    assert.equal((await cuenta({ transaccion: 'DESBLOQUEAR_CUENTA', id_usuario: secretaria })).correcto, true);
    assert.equal((await estado(secretaria)).bloqueado_hasta, null);
    await comoApp(soporte, null);
    assert.equal((await cuenta({ transaccion: 'CERRAR_SESIONES', id_usuario: secretaria })).correcto, true);
    assert.ok((await estado(secretaria)).sesiones_desde);
    await comoApp(soporte, null);
    const env = await cuenta({ transaccion: 'ENVIAR_RECUPERACION', id_usuario: secretaria, token_hash: 'a'.repeat(64) });
    assert.equal(env.correcto, true, env.notificacion);
    assert.equal(env.datoadicional, 60, 'devuelve los minutos del enlace');
    assert.match((await cuenta({ transaccion: 'ENVIAR_RECUPERACION', id_usuario: secretaria, token_hash: 'b'.repeat(64) })).notificacion, /menos de un minuto/);
    assert.match((await cuenta({ transaccion: 'SUSPENDER_CUENTA', id_usuario: secretaria, motivo: 'Lo pidió el párroco' })).notificacion, /denegada/);
    assert.match((await cuenta({ transaccion: 'DESBLOQUEAR_CUENTA', id_usuario: admin })).notificacion, /denegada/, 'no toca a un Superadministrador');
    const d = (await q('SELECT workflow.f_detalle_cuenta($1) r', [secretaria]))[0].r;
    assert.deepEqual(d.puede, { basicas: true, avanzadas: false });
    assert.equal(d.acciones.length, 3);
    assert.ok(d.lugares.some((l) => l.nombre === 'Parroquia Auditada' && /Secretar/.test(l.perfiles)), JSON.stringify(d.lugares));
    await comoApp(parroco, p);
    await falla(() => q('SELECT workflow.f_detalle_cuenta($1) r', [secretaria]), /denegada/);
    assert.match((await cuenta({ transaccion: 'CERRAR_SESIONES', id_usuario: secretaria })).notificacion, /denegada/);
  });

  it('el Superadministrador suspende, corrige el correo y quita los dos pasos, con motivo', async () => {
    await comoApp(admin, null);
    assert.match((await cuenta({ transaccion: 'SUSPENDER_CUENTA', id_usuario: secretaria, motivo: 'no' })).notificacion, /motivo/);
    assert.equal((await cuenta({ transaccion: 'SUSPENDER_CUENTA', id_usuario: secretaria, motivo: 'Dejó de trabajar aquí' })).correcto, true);
    const s = await estado(secretaria);
    assert.equal(s.estado_wf, 'SUSPENDIDO');
    assert.ok(s.sesiones_desde, 'se cierran sus sesiones');
    await comoApp(admin, null);
    assert.match((await cuenta({ transaccion: 'ENVIAR_RECUPERACION', id_usuario: secretaria, token_hash: 'c'.repeat(64) })).notificacion, /suspendida/);
    assert.equal((await cuenta({ transaccion: 'REACTIVAR_CUENTA', id_usuario: secretaria })).correcto, true);

    assert.match((await cuenta({ transaccion: 'CORREGIR_CORREO', id_usuario: secretaria, correo: 'parroco.audit@prueba.bo', motivo: 'Perdió su correo' })).notificacion, /otra cuenta/);
    assert.equal((await cuenta({ transaccion: 'CORREGIR_CORREO', id_usuario: secretaria, correo: 'Nueva.Secre@prueba.bo', motivo: 'Perdió su correo' })).correcto, true);
    assert.equal((await estado(secretaria)).correo, 'nueva.secre@prueba.bo');
    await comoApp(admin, null);
    const [{ a }] = await q('SELECT workflow.f_aviso_cuenta($1) a', [secretaria]);
    assert.deepEqual(a.ultima.detalle, { anterior: 'secre.audit@prueba.bo', nuevo: 'nueva.secre@prueba.bo' });

    assert.match((await cuenta({ transaccion: 'QUITAR_MFA', id_usuario: secretaria, motivo: 'Perdió su correo' })).notificacion, /no tiene/);
    await comoDueno();
    await q('UPDATE workflow.wf_usuario SET mfa_activo = true WHERE id_usuario = $1', [secretaria]);
    await comoApp(admin, null);
    assert.equal((await cuenta({ transaccion: 'QUITAR_MFA', id_usuario: secretaria, motivo: 'Perdió su correo' })).correcto, true);
    assert.equal((await estado(secretaria)).mfa_activo, false);
    await comoApp(admin, null);
    assert.match((await cuenta({ transaccion: 'QUITAR_MFA', id_usuario: soporte, motivo: 'Perdió su correo' })).notificacion, /exige/, 'Soporte la tiene obligatoria');
    assert.match((await cuenta({ transaccion: 'SUSPENDER_CUENTA', id_usuario: admin, motivo: 'Probando a mí mismo' })).notificacion, /denegada/, 'no se suspende a sí mismo');
    const [{ r }] = await q('SELECT workflow.f_usuarios_globales($1) r', [{ buscar: 'audit@prueba', filtro: 'EMPRESA' }]);
    assert.deepEqual(r.filas.map((x) => x.correo).sort(), ['admin.audit@prueba.bo', 'soporte.audit@prueba.bo']);
  });

  it('usuarios de la empresa: sólo el Superadministrador, sin quedarse sin ninguno', async () => {
    await comoApp(soporte, null);
    await falla(() => q('SELECT workflow.f_usuarios_empresa() r'), /denegada/);
    assert.match((await llamar('workflow.p_gestion_usuario_empresa', { transaccion: 'AGREGAR_USUARIO_EMPRESA', perfil: 'SOPORTE', correo: 'x.audit@prueba.bo', nombres: 'Xx', apellidos: 'Yy' })).notificacion, /denegada/);

    await comoApp(admin, null);
    const n = await llamar('workflow.p_gestion_usuario_empresa', { transaccion: 'AGREGAR_USUARIO_EMPRESA', perfil: 'SOPORTE', correo: 'Nuevo.Soporte@prueba.bo', nombres: 'Nuevo', apellidos: 'Soporte', password_hash: 'x' });
    assert.equal(n.codigoresultado, 201, n.notificacion);
    const e = await llamar('workflow.p_gestion_usuario_empresa', { transaccion: 'AGREGAR_USUARIO_EMPRESA', perfil: 'SUPERADMIN', correo: 'parroco.audit@prueba.bo', nombres: 'Juan', apellidos: 'Pérez' });
    assert.equal(e.codigoresultado, 200, 'una cuenta que ya existía conserva su contraseña');
    assert.match((await llamar('workflow.p_gestion_usuario_empresa', { transaccion: 'AGREGAR_USUARIO_EMPRESA', perfil: 'SOPORTE', correo: 'nuevo.soporte@prueba.bo', nombres: 'Nuevo', apellidos: 'Soporte' })).notificacion, /ya tiene/);

    const lista = (await q('SELECT workflow.f_usuarios_empresa() r'))[0].r;
    const propio = lista.find((x) => x.propio && x.perfil === 'SUPERADMIN');
    assert.match((await llamar('workflow.p_gestion_usuario_empresa', { transaccion: 'RETIRAR_USUARIO_EMPRESA', id: propio.id })).notificacion, /propio/);
    const delParroco = lista.find((x) => x.id_usuario === parroco);
    assert.equal((await llamar('workflow.p_gestion_usuario_empresa', { transaccion: 'RETIRAR_USUARIO_EMPRESA', id: delParroco.id })).correcto, true);
    assert.equal((await llamar('workflow.p_gestion_usuario_empresa', { transaccion: 'REACTIVAR_USUARIO_EMPRESA', id: delParroco.id })).correcto, true);

    // Con sólo dos Superadministradores, uno suspende al otro y ya no se puede dejar al último sin acceso.
    await comoDueno();
    await q(`UPDATE workflow.wf_perfiles_usuario SET estado_wf = 'INACTIVO' WHERE perfil = 'SUPERADMIN' AND id_parroquia IS NULL AND id_usuario NOT IN ($1, $2)`, [admin, parroco]);
    await comoApp(parroco, null);
    assert.equal((await cuenta({ transaccion: 'SUSPENDER_CUENTA', id_usuario: admin, motivo: 'Prueba del último' })).correcto, true);
    await comoDueno();
    await q(`UPDATE workflow.wf_usuario SET estado_wf = 'ACTIVO' WHERE id_usuario = $1`, [admin]);
    await q(`UPDATE workflow.wf_perfiles_usuario SET estado_wf = 'INACTIVO' WHERE perfil = 'SUPERADMIN' AND id_usuario = $1`, [admin]);
    await comoApp(parroco, null);
    const ultimo = (await q('SELECT workflow.f_usuarios_empresa() r'))[0].r.find((x) => x.id_usuario === parroco && x.perfil === 'SUPERADMIN');
    assert.match((await llamar('workflow.p_gestion_usuario_empresa', { transaccion: 'RETIRAR_USUARIO_EMPRESA', id: ultimo.id })).notificacion, /propio/);
  });

  it('la retención se configura entre 30 y 3650 días y la base de auditoría borra lo anterior sin romper la cadena', async () => {
    await comoApp(admin, null);
    const config = (valor) => llamar('parametricas.p_gestion_configuracion', { transaccion: 'EDITAR_CONFIGURACION', clave: 'AUDITORIA_RETENCION_DIAS', valor });
    assert.match((await config('10')).notificacion, /entre 30 y 3650/);
    assert.match((await config('dos años')).notificacion, /número entero/);
    assert.equal((await config('30')).correcto, true);

    await aud.query('TRUNCATE auditoria.cambios, auditoria.ingresos, auditoria.borrados');
    await aud.query(`UPDATE auditoria.cadenas SET primer_orden = 1, ultimo_orden = 0, ancla = sha256(convert_to(cadena, 'UTF8')), ultimo_hash = sha256(convert_to(cadena, 'UTF8'))`);
    const cambio = (id, dias, tabla) => ({ id_auditoria: id, fecha: new Date(Date.now() - dias * 864e5).toISOString(), esquema: 'x', tabla, operacion: 'INSERT' });
    await aud.query('SELECT auditoria.f_registrar_cambios($1), auditoria.f_registrar_ingresos($2)', [
      JSON.stringify([cambio(1, 40, 'vieja'), cambio(2, 10, 'nueva')]),
      JSON.stringify([{ id_acceso_log: 1, fecha: new Date(Date.now() - 40 * 864e5).toISOString(), correo: 'vieja@prueba.bo', resultado: 'EXITOSO' }])]);
    await comoDueno();
    const [{ dias }] = await q('SELECT workflow.f_retencion_dias() dias');
    assert.equal((await aud.query('SELECT auditoria.f_depurar($1) n', [dias])).rows[0].n, 2);
    assert.deepEqual((await aud.query('SELECT tabla FROM auditoria.cambios')).rows.map((x) => x.tabla), ['nueva']);
    assert.equal((await aud.query('SELECT count(*)::int n FROM auditoria.ingresos')).rows[0].n, 0);
    await aud.query(`SELECT set_config('aud.alcance', 'EMPRESA', true)`);
    const v = (await aud.query('SELECT auditoria.f_verificar(NULL) r')).rows[0].r;
    assert.equal(v.correcta, true, JSON.stringify(v));
    assert.deepEqual([v.cambios.desde, v.cambios.revisados], [2, 1], 'la cadena sigue desde el ancla');
  });
});

describe('módulos según el plan', () => {
  it('sin el módulo de catequesis no se ve ni se escribe; al contratarlo vuelve todo', async () => {
    const admin = await usuario('admin.plan@prueba.bo', 'SUPERADMIN');
    const p = await crearParroquia(admin, 'Parroquia del Plan', 'parroco.plan@prueba.bo');
    const parroco = await idPorCorreo('parroco.plan@prueba.bo');
    const tipo = (await q(`SELECT id FROM parametricas.f_clasificador('TIPO_CATEQUESIS') LIMIT 1`))[0]?.id;
    await comoApp(parroco, p);
    const antes = (await q('SELECT count(*)::int n FROM catequesis.f_listar_requisitos()'))[0].n;
    assert.ok((await q('SELECT catequesis.f_parametros() d'))[0].d, 'con el módulo responde');

    await comoDueno();
    const [{ modulos }] = await q('SELECT s.modulos FROM empresa.suscripciones s JOIN parroquia.parroquias pa ON pa.id_suscripcion = s.id_suscripcion WHERE pa.id_parroquia = $1', [p]);
    await q(`UPDATE empresa.suscripciones s SET modulos = array_remove(s.modulos, (SELECT id_portal_modulo FROM empresa.portal_modulos WHERE codigo = 'CATEQUESIS'))
              FROM parroquia.parroquias pa WHERE pa.id_suscripcion = s.id_suscripcion AND pa.id_parroquia = $1`, [p]);
    await comoApp(parroco, p);
    assert.equal((await q('SELECT catequesis.f_parametros() d'))[0].d, null);
    assert.equal((await q('SELECT count(*)::int n FROM catequesis.f_listar_requisitos()'))[0].n, 0);
    assert.equal((await q('SELECT count(*)::int n FROM catequesis.f_listar_cursos()'))[0].n, 0);
    assert.equal((await q('SELECT catequesis.f_detalle_curso(1) d'))[0].d, null);
    if (tipo) assert.match((await llamar('catequesis.p_gestion_curso', { transaccion: 'CREAR_CURSO', nombre: 'Confirmación 2027', tipo })).notificacion, /denegada/);
    const menu = (await q('SELECT ruta FROM workflow.f_menu_usuario()')).map((x) => x.ruta);
    assert.ok(!menu.includes('/catequesis'), 'tampoco aparece en el menú');

    await comoDueno();
    await q('UPDATE empresa.suscripciones s SET modulos = $2 FROM parroquia.parroquias pa WHERE pa.id_suscripcion = s.id_suscripcion AND pa.id_parroquia = $1', [p, modulos]);
    await comoApp(parroco, p);
    assert.equal((await q('SELECT count(*)::int n FROM catequesis.f_listar_requisitos()'))[0].n, antes, 'al volver a contratarlo, sus datos siguen ahí');
  });
});

describe('registro directo', () => {
  let sede;
  let otraSede;
  const registrar = async (d) => {
    await comoDueno();
    await c.query('SET LOCAL ROLE pc_app');
    await q("SELECT set_config('pc.id_usuario', '', true), set_config('pc.ambito', '', true), set_config('pc.id_parroquia', '', true), set_config('pc.clave_maestra', $1, true)", [MAESTRA]);
    return llamar('empresa.p_registro_directo', d);
  };
  const base = (d = {}) => ({ tipo: 'PARROQUIA', correo: 'nuevo.registro@prueba.bo', nombres: 'Julio', apellidos: 'Mamani', telefono: '71234567',
    password_hash: 'hash-elegido', id_circunscripcion: 1, parroquias: [{ id_sede: sede, id_territorio: 157 }], templos: 2, usuarios: 3, modulos: [], ...d });

  beforeEach(async () => {
    await comoDueno();
    [{ id_sede: sede }, { id_sede: otraSede }] = await q(`SELECT s.id_sede FROM parametricas.par_sedes s
      WHERE s.id_circunscripcion = 1 AND NOT EXISTS (SELECT 1 FROM parroquia.parroquias p WHERE p.id_sede = s.id_sede) ORDER BY s.id_sede LIMIT 2`);
    await q(`UPDATE empresa.contrato_versiones SET estado = 'RETIRADA' WHERE estado = 'PUBLICADA'`);
    await q(`UPDATE empresa.contrato_versiones SET estado = 'PUBLICADA' WHERE version = 1`);
    await q(`UPDATE parametricas.par_configuracion SET valor = 'SI' WHERE clave = 'REGISTRO_DIRECTO'`);
  });

  it('una parroquia se registra sola con su plan, el contrato aceptado y el usuario interno', async () => {
    await comoDueno();
    const [{ d }] = await q('SELECT empresa.f_registro_disponible() d');
    assert.equal(d.activo, true);
    const r = await registrar({ ...base(), id_contrato_version: d.contrato.id, ip: '10.1.2.3' });
    assert.equal(r.correcto, true, r.notificacion);
    await comoDueno();
    const [p] = await q(`SELECT pa.nombre, pa.id_sede, pa.id_territorio, s.cantidad_templos, s.cantidad_usuarios, s.id_titular, u.debe_cambiar_password, u.password_hash, sol.origen, sol.estado
      FROM parroquia.parroquias pa JOIN empresa.suscripciones s ON s.id_suscripcion = pa.id_suscripcion JOIN workflow.wf_usuario u ON u.id_usuario = s.id_titular
      JOIN empresa.solicitudes_contacto sol ON sol.id_solicitud = s.id_solicitud WHERE pa.id_parroquia = $1`, [r.datoadicional]);
    assert.equal(p.id_sede, sede);
    assert.equal(p.id_territorio, 157);
    assert.ok(p.cantidad_templos >= 2 && p.cantidad_usuarios >= 3, 'respeta el plan elegido');
    assert.equal(p.password_hash, 'hash-elegido');
    assert.equal(p.debe_cambiar_password, false, 'eligió su contraseña');
    assert.deepEqual([p.origen, p.estado], ['REGISTRO_DIRECTO', 'ATENDIDA']);
    const [k] = await q(`SELECT estado, en_linea, aceptado_ip FROM empresa.contratos WHERE id_suscripcion = (SELECT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = $1)`, [r.datoadicional]);
    assert.deepEqual([k.estado, k.en_linea, k.aceptado_ip], ['FIRMADO', true, '10.1.2.3']);
    const [{ f }] = await q('SELECT empresa.f_contrato_firmado((SELECT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = $1)) f', [r.datoadicional]);
    assert.equal(f, true, 'con la aceptación en línea ya puede pagar');
    const [a] = await q(`SELECT u.correo FROM workflow.wf_auditoria a JOIN workflow.wf_usuario u ON u.id_usuario = a.id_usuario
      WHERE a.tabla = 'parroquias' AND a.operacion = 'INSERT' AND a.id_registro = $1::text`, [r.datoadicional]);
    assert.match(a.correo, /registro\.automatico/, 'la auditoría muestra el registro automático');
    assert.equal(await comoApp(p.id_titular, r.datoadicional), true, 'el párroco entra a su parroquia');
  });

  it('rechaza una parroquia ya registrada, un contrato distinto y el registro apagado', async () => {
    await comoDueno();
    const [{ d }] = await q('SELECT empresa.f_registro_disponible() d');
    assert.equal((await registrar({ ...base(), id_contrato_version: d.contrato.id })).correcto, true);
    const dup = await registrar({ ...base({ correo: 'otro.registro@prueba.bo' }), id_contrato_version: d.contrato.id });
    assert.match(dup.notificacion, /ya está registrada/);
    assert.match((await registrar({ ...base({ correo: 'tercero@prueba.bo', parroquias: [{ id_sede: otraSede, id_territorio: 157 }] }), id_contrato_version: 999999 })).notificacion, /contrato cambió/);
    assert.match((await registrar({ ...base({ correo: 'tercero@prueba.bo', parroquias: [{ id_sede: otraSede }] }), id_contrato_version: d.contrato.id })).notificacion, /municipio/);
    await comoDueno();
    await q(`UPDATE parametricas.par_configuracion SET valor = 'NO' WHERE clave = 'REGISTRO_DIRECTO'`);
    assert.equal((await q('SELECT empresa.f_registro_disponible() d'))[0].d.activo, false);
    assert.match((await registrar({ ...base({ correo: 'tercero@prueba.bo', parroquias: [{ id_sede: otraSede, id_territorio: 157 }] }), id_contrato_version: d.contrato.id })).notificacion, /no está disponible/);
  });

  it('una cuenta que ya existe suma la parroquia a su suscripción; un movimiento también se registra', async () => {
    await comoDueno();
    const [{ d }] = await q('SELECT empresa.f_registro_disponible() d');
    const primera = await registrar({ ...base(), id_contrato_version: d.contrato.id });
    assert.equal(primera.correcto, true, primera.notificacion);
    const segunda = await registrar({ ...base({ parroquias: [{ nombre: 'Parroquia Escrita Nueva', id_territorio: 157 }] }), id_contrato_version: d.contrato.id });
    assert.equal(segunda.correcto, true, segunda.notificacion);
    await comoDueno();
    const susc = await q('SELECT DISTINCT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = ANY ($1)', [[primera.datoadicional, segunda.datoadicional]]);
    assert.equal(susc.length, 1, 'las dos en la misma suscripción');

    const grupo = (await q(`SELECT h.id_clasificador id FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
      WHERE g.codigo = 'GRUPO_IGLESIA' AND h.estado = 'ACTIVO' LIMIT 1`))[0].id;
    const m = await registrar({ tipo: 'PEREGRINACIONES', correo: 'mov.registro@prueba.bo', nombres: 'Rosa', apellidos: 'Flores', telefono: '72345678', password_hash: 'otro-hash',
      id_grupo_iglesia: grupo, id_territorio: 157, participantes: 20, organizadores: 2, id_contrato_version: d.contrato.id });
    assert.equal(m.correcto, true, m.notificacion);
    await comoDueno();
    const [mv] = await q(`SELECT tipo FROM parroquia.parroquias WHERE id_parroquia = $1`, [m.datoadicional]);
    assert.equal(mv.tipo, 'MOVIMIENTO');
  });
});

describe('avisos masivos', () => {
  let admin, soporte, p1, p2, parroco1, parroco2, secretaria, mov, responsable, participante;
  const aviso = (d) => llamar('empresa.p_gestion_aviso', { transaccion: 'CREAR_AVISO', titulo: 'Mantenimiento programado', mensaje: 'El sistema no estará disponible el domingo.', destinatarios: 'TITULARES', ...d });
  const contar = async (filtros) => (await q('SELECT empresa.f_contar_destinatarios_aviso($1) n', [filtros]))[0].n;
  const quienes = async (filtros) => { await comoDueno(); return (await q('SELECT id_usuario FROM empresa.f_destinatarios_aviso($1)', [filtros])).map((x) => x.id_usuario); };
  const enDias = (n) => { const x = new Date(Date.now() + n * 864e5); return `${x.toLocaleDateString('en-CA', { timeZone: 'America/La_Paz' })}T10:00`; };

  beforeEach(async () => {
    admin = await usuario('admin.avisos@prueba.bo', 'SUPERADMIN');
    soporte = await usuario('soporte.avisos@prueba.bo', 'SOPORTE');
    p1 = await crearParroquia(admin, 'Parroquia Avisos Uno', 'parroco1.avisos@prueba.bo');
    p2 = await crearParroquia(admin, 'Parroquia Avisos Dos', 'parroco2.avisos@prueba.bo');
    parroco1 = await idPorCorreo('parroco1.avisos@prueba.bo');
    parroco2 = await idPorCorreo('parroco2.avisos@prueba.bo');
    secretaria = await usuario('secre.avisos@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', p1);
    participante = await usuario('part.avisos@prueba.bo');
    await asignar(participante, 'PARTICIPANTE', p1);
    await comoApp(admin, null);
    const m = await llamar('peregrinaciones.p_gestion_movimiento', { transaccion: 'CREAR_MOVIMIENTO', nombre: 'Movimiento de Avisos', id_territorio: 157,
      correo: 'resp.avisos@prueba.bo', nombres: 'Rosa', apellidos: 'Flores', password_hash: 'x' });
    mov = m.datoadicional;
    responsable = await idPorCorreo('resp.avisos@prueba.bo');
    await comoDueno();
    // Sólo los lugares de esta prueba: los demás de la base quedan fuera con el filtro de diócesis o de tipo.
    await q(`UPDATE parroquia.parroquias SET id_circunscripcion = (SELECT max(id_circunscripcion) FROM parametricas.par_eclesiastico) WHERE id_parroquia = $1`, [p2]);
  });

  it('filtra por destinatarios, tipo, diócesis y estado de la suscripción', async () => {
    await comoDueno();
    const [{ c1, c2 }] = await q('SELECT (SELECT id_circunscripcion FROM parroquia.parroquias WHERE id_parroquia = $1) c1, (SELECT id_circunscripcion FROM parroquia.parroquias WHERE id_parroquia = $2) c2', [p1, p2]);
    const deP1 = await quienes({ destinatarios: 'TODOS', circunscripciones: [c1], tipos: ['PARROQUIA'] });
    assert.ok(deP1.includes(parroco1) && deP1.includes(secretaria), 'todo el personal de la parroquia');
    assert.ok(!deP1.includes(participante), 'sin los participantes de viajes');
    assert.ok(!deP1.includes(parroco2), 'no los de otra diócesis');
    const titulares = await quienes({ destinatarios: 'TITULARES', circunscripciones: [c1] });
    assert.ok(titulares.includes(parroco1) && !titulares.includes(secretaria), 'sólo titulares');
    const movimientos = await quienes({ destinatarios: 'TITULARES', tipos: ['MOVIMIENTO'] });
    assert.ok(movimientos.includes(responsable) && !movimientos.includes(parroco1), 'sólo movimientos');
    const [{ e }] = await q(`SELECT empresa.f_situacion(id_suscripcion) ->> 'estado' e FROM parroquia.parroquias WHERE id_parroquia = $1`, [p2]);
    const porEstado = await quienes({ destinatarios: 'TITULARES', circunscripciones: [c2], estados: [e] });
    assert.deepEqual(porEstado, [parroco2]);
    const otroEstado = e === 'SUSPENDIDA' ? 'AL_DIA' : 'SUSPENDIDA';
    assert.deepEqual(await quienes({ destinatarios: 'TITULARES', circunscripciones: [c2], estados: [otroEstado] }), []);
    await comoApp(soporte, null);
    assert.ok(await contar({ destinatarios: 'TODOS', circunscripciones: [c1] }) >= 2, 'Soporte también cuenta y envía');
  });

  it('valida, programa, cancela; sólo la empresa', async () => {
    await comoApp(secretaria, p1);
    assert.match((await aviso({})).notificacion, /denegada/);
    await comoApp(admin, null);
    assert.match((await aviso({ titulo: 'x' })).notificacion, /título/);
    assert.match((await aviso({ destinatarios: 'NADIE' })).notificacion, /a quién le llega/);
    assert.match((await aviso({ estados: ['INVENTADO'] })).notificacion, /filtros/);
    assert.match((await aviso({ enviar_en: enDias(-2) })).notificacion, /ya pasaron/);
    assert.match((await aviso({ enviar_en: enDias(120) })).notificacion, /90 días/);
    const prog = await aviso({ enviar_en: enDias(5) });
    assert.equal(prog.correcto, true, prog.notificacion);
    assert.match(prog.notificacion, /programado/);
    assert.equal((await llamar('empresa.p_gestion_aviso', { transaccion: 'CANCELAR_AVISO', id: prog.datoadicional })).correcto, true);
    assert.match((await llamar('empresa.p_gestion_aviso', { transaccion: 'CANCELAR_AVISO', id: prog.datoadicional })).notificacion, /todavía no salió/);
    const [{ r }] = await q('SELECT empresa.f_listar_avisos() r');
    assert.equal(r.find((x) => x.id === prog.datoadicional).estado, 'CANCELADO');
  });

  it('al salir queda con sus destinatarios, manda la tanda de correos y cada uno lo marca leído', async () => {
    await comoDueno();
    const [{ c1 }] = await q('SELECT id_circunscripcion c1 FROM parroquia.parroquias WHERE id_parroquia = $1', [p1]);
    await q(`UPDATE parametricas.par_configuracion SET valor = '1' WHERE clave = 'AVISOS_CORREOS_POR_TANDA'`);
    await comoApp(admin, null);
    const a = await aviso({ destinatarios: 'TODOS', circunscripciones: [c1], tipos: ['PARROQUIA'] });
    assert.equal(a.correcto, true, a.notificacion);
    await comoDueno();
    // Otros avisos de la base no deben interferir: sólo se mira éste.
    const tanda = (await q('SELECT * FROM empresa.f_tanda_avisos()')).filter((x) => x.id_aviso === a.datoadicional);
    const [{ total, estado }] = await q('SELECT total, estado FROM empresa.avisos WHERE id_aviso = $1', [a.datoadicional]);
    assert.ok(total >= 2);
    assert.equal(estado, 'ENVIANDO');
    assert.ok(tanda.length <= 1, 'respeta el tamaño de la tanda');
    const pendientes = await q('SELECT id_usuario FROM empresa.aviso_destinatarios WHERE id_aviso = $1', [a.datoadicional]);
    for (const x of pendientes) await q('SELECT empresa.f_marcar_correo_aviso($1, $2, $3)', [a.datoadicional, x.id_usuario, x.id_usuario === secretaria ? 'Buzón lleno' : null]);
    await q('SELECT * FROM empresa.f_tanda_avisos()');
    assert.equal((await q('SELECT estado FROM empresa.avisos WHERE id_aviso = $1', [a.datoadicional]))[0].estado, 'ENVIADO', 'sin pendientes queda enviado');

    await comoApp(secretaria, p1);
    const [{ m }] = await q('SELECT empresa.f_mis_avisos() m');
    assert.ok(m.some((x) => x.id === a.datoadicional), 'lo ve en Inicio aunque su correo falló');
    assert.equal((await q('SELECT empresa.f_marcar_aviso_leido($1) ok', [a.datoadicional]))[0].ok, true);
    assert.equal((await q('SELECT empresa.f_mis_avisos() m'))[0].m.find((x) => x.id === a.datoadicional).leido, true, 'leído, sigue en la campana para releerlo');
    await comoApp(parroco2, p2);
    assert.equal((await q('SELECT empresa.f_marcar_aviso_leido($1) ok', [a.datoadicional]))[0].ok, false, 'no marca uno que no es suyo');
    await comoApp(admin, null);
    const [{ r }] = await q('SELECT empresa.f_listar_avisos() r');
    const fila = r.find((x) => x.id === a.datoadicional);
    assert.equal(fila.errores, 1);
    assert.equal(fila.leidos, 1);
  });

  it('días de publicación y popup hasta «Ya he leído»; personal de la empresa, transcriptores y página pública', async () => {
    const transcriptor = await usuario('transcriptor.avisos@prueba.bo', 'OPERADOR_TRANSCRIPCION');
    await comoApp(admin, null);
    assert.match((await aviso({ destinatarios: 'EMPRESA', dias_publicacion: 500 })).notificacion, /de 1 a/);
    assert.match((await aviso({ destinatarios: 'EMPRESA', dias_publicacion: 3, popup: true, dias_popup: 5 })).notificacion, /no más que la publicación/);
    const a = await aviso({ destinatarios: 'EMPRESA', dias_publicacion: 7, popup: true, dias_popup: 3 });
    assert.equal(a.correcto, true, a.notificacion);
    const pub = await aviso({ destinatarios: 'PUBLICO', circunscripciones: [1], dias_publicacion: 2, popup: true, dias_popup: 1 });
    assert.match(pub.notificacion, /página pública/);
    assert.ok((await quienes({ destinatarios: 'EMPRESA' })).includes(soporte), 'soporte es personal de la empresa');
    const trans = await quienes({ destinatarios: 'TRANSCRIPTORES' });
    assert.ok(trans.includes(transcriptor) && !trans.includes(soporte));
    assert.ok(!(await quienes({ destinatarios: 'EMPRESA' })).includes(transcriptor), 'los transcriptores van aparte');
    assert.deepEqual(await quienes({ destinatarios: 'PUBLICO' }), [], 'la página pública no tiene destinatarios');
    const [{ f }] = await q(`SELECT filtros f FROM empresa.avisos WHERE id_aviso = $1`, [pub.datoadicional]);
    assert.deepEqual(f.circunscripciones, [], 'los filtros de lugar no valen fuera de parroquias');
    await q('SELECT * FROM empresa.f_tanda_avisos()');

    await comoApp(soporte, null);
    let mio = (await q('SELECT empresa.f_mis_avisos() m'))[0].m.find((x) => x.id === a.datoadicional);
    assert.equal(mio.popup, true, 'sale como popup');
    await q('SELECT empresa.f_marcar_aviso_leido($1)', [a.datoadicional]);
    mio = (await q('SELECT empresa.f_mis_avisos() m'))[0].m.find((x) => x.id === a.datoadicional);
    assert.equal(mio.popup, false, 'tras «Ya he leído» no vuelve a abrirse');
    assert.equal(mio.leido, true);

    await comoDueno();
    await c.query('SET LOCAL ROLE pc_app');
    const [{ p }] = await q('SELECT empresa.f_avisos_publicos() p');
    assert.ok(p.find((x) => x.id === pub.datoadicional).popup_hasta, 'el portal lo muestra con su popup');
    // Vencida la publicación, ya no se ve.
    await comoDueno();
    await q(`UPDATE empresa.avisos SET enviar_en = now() - interval '8 days' WHERE id_aviso IN ($1, $2)`, [a.datoadicional, pub.datoadicional]);
    await c.query('SET LOCAL ROLE pc_app');
    assert.ok(!(await q('SELECT empresa.f_avisos_publicos() p'))[0].p.some((x) => x.id === pub.datoadicional));
    await comoApp(soporte, null);
    assert.ok(!(await q('SELECT empresa.f_mis_avisos() m'))[0].m.some((x) => x.id === a.datoadicional), 'terminada la publicación sale de la campana');
  });
});

describe('clasificadores generales', () => {
  let admin, soporte, p, parroco;
  const gestion = (d) => llamar('parametricas.p_gestion_clasificador', d);
  const id = async (g, c) => { await comoDueno(); return (await q(`SELECT h.id_clasificador id FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
    WHERE g.codigo = $1 AND h.codigo = $2 AND h.id_parroquia IS NULL`, [g, c]))[0]?.id; };

  beforeEach(async () => {
    admin = await usuario('admin.clas@prueba.bo', 'SUPERADMIN');
    soporte = await usuario('soporte.clas@prueba.bo', 'SOPORTE');
    p = await crearParroquia(admin, 'Parroquia Clasificadores', 'parroco.clas@prueba.bo');
    parroco = await idPorCorreo('parroco.clas@prueba.bo');
  });

  it('agrega un valor con sus datos extra validados', async () => {
    await comoApp(admin, null);
    assert.match((await gestion({ transaccion: 'CREAR_CLASIFICADOR', grupo: 'MONEDA', nombre: 'Sol peruano', atributos: { decimales: '2' } })).notificacion, /Símbolo/);
    assert.match((await gestion({ transaccion: 'CREAR_CLASIFICADOR', grupo: 'MONEDA', nombre: 'Sol peruano', atributos: { simbolo: 'S/', decimales: '9' } })).notificacion, /0 a 4/);
    const r = await gestion({ transaccion: 'CREAR_CLASIFICADOR', grupo: 'MONEDA', nombre: 'Sol peruano', atributos: { simbolo: 'S/', decimales: '2', inventado: 'x' } });
    assert.equal(r.correcto, true, r.notificacion);
    await comoDueno();
    const [{ atributos }] = await q('SELECT atributos FROM parametricas.par_clasificador WHERE id_clasificador = $1', [r.datoadicional]);
    assert.deepEqual(atributos, { simbolo: 'S/', decimales: 2 }, 'sólo guarda los campos conocidos, con su tipo');

    await comoApp(admin, null);
    assert.match((await gestion({ transaccion: 'CREAR_CLASIFICADOR', grupo: 'PAIS', nombre: 'Uruguay', atributos: { iso: 'UY', nacional: true } })).notificacion, /Sólo un valor/);
    const uy = await gestion({ transaccion: 'CREAR_CLASIFICADOR', grupo: 'PAIS', nombre: 'Uruguay', atributos: { iso: 'uy', nacional: false } });
    assert.equal(uy.correcto, true, uy.notificacion);
    assert.match((await gestion({ transaccion: 'CREAR_CLASIFICADOR', grupo: 'TIPO_DOCUMENTO', nombre: 'Pasaporte', atributos: { patron: '^[A-Z0-9{', mensaje: 'Letras y dígitos' } })).notificacion, /formato válido/);
    const pas = await gestion({ transaccion: 'CREAR_CLASIFICADOR', grupo: 'TIPO_DOCUMENTO', nombre: 'Pasaporte', atributos: { patron: '^[A-Z0-9]{5,15}$', mensaje: 'Letras y dígitos' } });
    assert.equal(pas.correcto, true, pas.notificacion);
    const [{ d }] = await q('SELECT parametricas.f_lista_general($1) d', ['PAIS']);
    assert.equal(d.valores.find((x) => x.id === uy.datoadicional).atributos.iso, 'UY');
  });

  it('los valores del sistema y las listas sólo para ver no se tocan', async () => {
    const bob = await id('MONEDA', 'BOB');
    await comoApp(admin, null);
    assert.match((await gestion({ transaccion: 'EDITAR_CLASIFICADOR', id: bob, nombre: 'Pesos', atributos: { simbolo: 'Bs', decimales: '2' } })).notificacion, /lo usa el sistema/);
    assert.match((await gestion({ transaccion: 'INHABILITAR_CLASIFICADOR', id: bob })).notificacion, /lo usa el sistema/);
    assert.match((await gestion({ transaccion: 'CREAR_CLASIFICADOR', grupo: 'TIPO_SACRAMENTO', nombre: 'Unción de los enfermos' })).notificacion, /sólo se puede ver/);
    assert.match((await gestion({ transaccion: 'CREAR_CLASIFICADOR', grupo: 'SEXO', nombre: 'Otro' })).notificacion, /sólo se puede ver/);
    const [{ d }] = await q('SELECT parametricas.f_lista_general($1) d', ['MONEDA']);
    assert.equal(d.valores.find((x) => x.codigo === 'BOB').editable, false);
    assert.equal(d.valores.find((x) => x.codigo === 'BOB').de_sistema, true);
    // Una parroquia sigue manejando sus propios valores en las listas que lo permiten.
    await comoApp(parroco, p);
    const propio = await gestion({ transaccion: 'CREAR_CLASIFICADOR', grupo: 'PARENTESCO', nombre: 'Padrino de bautismo' });
    assert.equal(propio.correcto, true, propio.notificacion);
    assert.equal((await gestion({ transaccion: 'INHABILITAR_CLASIFICADOR', id: propio.datoadicional })).correcto, true);
  });

  it('el interruptor decide si las parroquias agregan valores; sólo el Superadministrador', async () => {
    await comoApp(soporte, null);
    await c.query('SAVEPOINT s');
    await assert.rejects(q('SELECT parametricas.f_listas_generales() d'), /denegada/);
    await c.query('ROLLBACK TO SAVEPOINT s');
    await comoApp(parroco, p);
    assert.match((await gestion({ transaccion: 'CREAR_CLASIFICADOR', grupo: 'TIPO_ACTIVO', nombre: 'Instrumento musical' })).notificacion, /no admite valores propios/);
    await comoApp(admin, null);
    assert.equal((await llamar('parametricas.p_valores_propios', { grupo: 'TIPO_ACTIVO', permitir: true })).correcto, true);
    await comoApp(parroco, p);
    assert.equal((await gestion({ transaccion: 'CREAR_CLASIFICADOR', grupo: 'TIPO_ACTIVO', nombre: 'Instrumento musical' })).correcto, true);
    await comoApp(admin, null);
    assert.match((await llamar('parametricas.p_valores_propios', { grupo: 'TIPO_ACTIVO', permitir: false })).notificacion, /se conservan/);
    const [{ d }] = await q('SELECT parametricas.f_lista_general($1) d', ['TIPO_ACTIVO']);
    assert.equal(d.parroquias, false);
    assert.equal(Number(d.propios), 1, 'lo que la parroquia agregó se conserva');
    assert.match((await llamar('parametricas.p_valores_propios', { grupo: 'GRUPO_IGLESIA', permitir: true })).notificacion, /denegada/);
  });
});

describe('contabilidad de la empresa', () => {
  let admin, p, parroco, lugar, cobro, susc, comercializador;
  const enLugar = () => comoApp(admin, lugar);
  const movimientos = async (origen) => { await comoDueno(); return q('SELECT m.tipo, m.monto, k.codigo, m.id_cuenta FROM contabilidad.movimientos m JOIN contabilidad.categorias k ON k.id_categoria = m.id_categoria WHERE m.id_parroquia = $1 AND m.origen = $2 AND m.estado = $3 ORDER BY m.id_movimiento', [lugar, origen, 'REGISTRADO']); };
  const pagar = async (monto, extras = 0, cuando = 'now()') => {
    await comoDueno();
    const [{ id_pago: id }] = await q(`INSERT INTO empresa.pagos (id_suscripcion, modalidad, meses, monto, monto_extras, id_cuenta_cobro, estado, transaccion, fecha_creado)
      VALUES ($1, 'MESES', 1, $2, $3, $4, 'ENVIADO', 'ENVIAR_PAGO', ${cuando}) RETURNING id_pago`, [susc, monto, extras, cobro]);
    await q(`UPDATE empresa.pagos SET estado = 'CONFIRMADO', fecha_atencion = ${cuando} WHERE id_pago = $1`, [id]);
    return id;
  };

  beforeEach(async () => {
    admin = await usuario('admin.contable@prueba.bo', 'SUPERADMIN');
    p = await crearParroquia(admin, 'Parroquia que Paga', 'parroco.contable@prueba.bo');
    parroco = await idPorCorreo('parroco.contable@prueba.bo');
    await comoDueno();
    lugar = (await q('SELECT parroquia.f_lugar_empresa() l'))[0].l;
    await asignar(admin, 'CONTABILIDAD_EMPRESA', lugar);
    susc = (await q('SELECT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = $1', [p]))[0].id_suscripcion;
    await comoApp(admin, null);
    cobro = (await cuentaCobro('1-999888', () => comoApp(admin, null))).datoadicional;
    await comoDueno();
    [{ id_colaborador: comercializador }] = await q(`INSERT INTO empresa.colaboradores (tipo, nombres, apellidos, correo, celular, estado, transaccion)
      VALUES ((SELECT h.id_clasificador FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre WHERE g.codigo = 'TIPO_COLABORADOR' AND h.codigo = 'COMERCIALIZADOR'),
              'Carla', 'Ventas', 'carla.ventas@prueba.bo', '71112222', 'ACEPTADO', 'ACEPTAR_COLABORADOR') RETURNING id_colaborador`);
  });

  it('un lugar aparte: sus categorías, fuera de las listas de parroquias, y sólo para su gente', async () => {
    await enLugar();
    const cats = (await q('SELECT * FROM contabilidad.f_categorias()')).map((x) => x.nombre);
    assert.ok(cats.includes('Hosting y servidores') && cats.includes('Suscripciones de parroquias'), cats.join(','));
    assert.ok(!cats.some((x) => /arquidi/i.test(x)), 'sin las categorías de las parroquias');
    const rutas = (await q('SELECT ruta FROM workflow.f_menu_usuario()')).map((x) => x.ruta);
    assert.ok(rutas.includes('/contabilidad') && rutas.includes('/empresa-contable/comisiones'), rutas.join(','));
    assert.ok(!rutas.some((r) => /^\/arquidiocesis|^\/contabilidad\/(cajitas|cajas|permisos|reinicio)$/.test(r ?? '')), 'sin lo propio de una parroquia');
    assert.ok(!(await q('SELECT titulo FROM workflow.f_accesos_usuario()')).some((x) => x.titulo === 'Dinero por confirmar'), 'sin la entrega de dinero entre cajas');
    await comoApp(admin, null);
    assert.ok(!(await q('SELECT nombre FROM parroquia.f_listar_parroquias()')).some((x) => x.nombre === 'Contabilidad del Párroco Control'));
    assert.ok(!(await q(`SELECT id_usuario FROM empresa.f_destinatarios_aviso('{"destinatarios":"TODOS"}')`)).some((x) => x.id_usuario === admin), 'el lugar no recibe avisos');
    await comoApp(parroco, p);
    await assert.rejects(q('SELECT empresa.f_comisiones_panel() d'), /denegada/);
  });

  it('un pago confirmado entra solo, separado en mensualidad y servicios extra', async () => {
    const id = await pagar(300, 50);
    const sus = await movimientos('SUSCRIPCION');
    const ext = await movimientos('SERV_EXTRA');
    assert.deepEqual(sus.map((x) => [x.tipo, Number(x.monto), x.codigo]), [['INGRESO', 250, 'SUSCRIPCIONES']]);
    assert.deepEqual(ext.map((x) => [x.tipo, Number(x.monto), x.codigo]), [['INGRESO', 50, 'SERVICIOS_EXTRA']]);
    const [{ id_cuenta_contable: cc }] = await q('SELECT id_cuenta_contable FROM empresa.cuentas_cobro WHERE id_cuenta_cobro = $1', [cobro]);
    assert.equal(sus[0].id_cuenta, cc, 'en la cuenta contable de su cuenta de cobro');
    await q(`UPDATE empresa.pagos SET estado = 'CONFIRMADO' WHERE id_pago = $1`, [id]);
    assert.equal((await movimientos('SUSCRIPCION')).length, 1, 'no se duplica');
  });

  it('comisión comercial: el porcentaje durante los meses desde el primer pago, y su pago como gasto', async () => {
    await enLugar();
    assert.equal((await llamar('empresa.p_gestion_comisiones', { transaccion: 'ASIGNAR_COMERCIALIZADOR', id_suscripcion: susc, id_comercializador: comercializador })).correcto, true);
    await pagar(200, 0, "now() - interval '13 months'");
    await pagar(100);
    await comoDueno();
    // El primero abre los 12 meses; el de hoy está fuera de ellos.
    const ks = await q('SELECT monto, base FROM empresa.comisiones WHERE id_colaborador = $1 ORDER BY id_comision', [comercializador]);
    assert.deepEqual(ks.map((x) => [Number(x.base), Number(x.monto)]), [[200, 40]]);

    await enLugar();
    assert.equal((await llamar('empresa.p_gestion_comisiones', { transaccion: 'GUARDAR_TARIFA', tipo: 'COMERCIAL', id_colaborador: comercializador, valor: '150' })).notificacion, 'El porcentaje va de 0 a 100');
    const [{ d }] = await q('SELECT empresa.f_comisiones_panel() d');
    const grupo = d.por_pagar.find((x) => x.id_colaborador === comercializador);
    assert.equal(Number(grupo.total), 40);
    const cuenta = d.cuentas[0].id;
    const hoy = (await q('SELECT contabilidad.f_hoy()::text h'))[0].h;
    const pago = await llamar('empresa.p_gestion_comisiones', { transaccion: 'PAGAR_COMISIONES', ids: grupo.comisiones.map((x) => x.id), id_cuenta: cuenta, fecha: hoy, referencia: 'TRF-1' });
    assert.equal(pago.correcto, true, pago.notificacion);
    assert.deepEqual((await movimientos('COMISION')).map((x) => [x.tipo, Number(x.monto), x.codigo]), [['GASTO', 40, 'COMISIONES']]);
    await comoDueno();
    assert.equal((await q('SELECT estado FROM empresa.comisiones WHERE id_colaborador = $1', [comercializador]))[0].estado, 'PAGADA');
  });

  it('gastos programados: fechas, pago como gasto, siguiente vencimiento y aviso', async () => {
    await enLugar();
    const [{ d }] = await q('SELECT empresa.f_gastos_programados() d');
    const hosting = d.categorias.find((x) => x.nombre === 'Hosting y servidores').id;
    const cuenta = (await q('SELECT empresa.f_cuenta_contable($1) c', [cobro]))[0].c;
    const hoy = (await q('SELECT contabilidad.f_hoy() h'))[0].h;
    const dia = (n) => { const x = new Date(hoy); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
    const base = { transaccion: 'CREAR_GASTO_PROGRAMADO', nombre: 'Hosting del servidor', id_categoria: hosting, monto: '120', frecuencia: 'MENSUAL', id_cuenta: cuenta };
    assert.match((await llamar('empresa.p_gestion_gasto_programado', { ...base, proximo: dia(-1) })).notificacion, /de hoy a dos años/);
    assert.match((await llamar('empresa.p_gestion_gasto_programado', { ...base, proximo: dia(800) })).notificacion, /de hoy a dos años/);
    const g = await llamar('empresa.p_gestion_gasto_programado', { ...base, proximo: dia(3) });
    assert.equal(g.correcto, true, g.notificacion);
    await comoDueno();
    const aviso = (await q('SELECT empresa.f_avisos_gastos_programados() a'))[0].a;
    assert.ok(aviso.gastos.some((x) => x.id === g.datoadicional));
    assert.ok(aviso.destinos.some((x) => x.correo === 'admin.contable@prueba.bo'));
    await q('SELECT empresa.f_marcar_avisos_gastos($1)', [[g.datoadicional]]);
    const otra = (await q('SELECT empresa.f_avisos_gastos_programados() a'))[0].a;
    assert.ok(!otra?.gastos.some((x) => x.id === g.datoadicional), 'cada vencimiento se avisa una vez');

    await enLugar();
    const pago = await llamar('empresa.p_gestion_gasto_programado', { transaccion: 'PAGAR_GASTO_PROGRAMADO', id: g.datoadicional, fecha: dia(0), monto: '125.50' });
    assert.equal(pago.correcto, true, pago.notificacion);
    assert.deepEqual((await movimientos('GASTO_PROG')).map((x) => [x.tipo, Number(x.monto), x.codigo]), [['GASTO', 125.5, 'HOSTING']]);
    await comoDueno();
    const [{ proximo }] = await q('SELECT proximo::text FROM empresa.gastos_programados WHERE id_gasto = $1', [g.datoadicional]);
    // El mes siguiente se calcula en la base: en JavaScript la zona horaria y los fines de mes lo correrían un día.
    const [{ esperado }] = await q(`SELECT ($1::date + interval '1 month')::date::text esperado`, [dia(3)]);
    assert.equal(proximo, esperado, 'pasa al mes siguiente');

    await enLugar();
    const [{ s }] = await q('SELECT empresa.f_sostenibilidad() s');
    assert.equal(s.meses.length, 12);
    assert.equal(Number(s.costo_fijo_mensual), 120);
    assert.ok(Number(s.meses.at(-1).gastos) >= 125.5);
  });
});

describe('cuentas de cobro elegidas de la contabilidad de la empresa', () => {
  let admin;
  const enEmpresa = () => comoApp(admin, null);
  const contable = async (numero, nombre = 'Cuenta BNB') => {
    await comoDueno();
    const [{ id }] = await q(`INSERT INTO contabilidad.cuentas (id_parroquia, tipo, nombre, banco, numero, saldo_inicial, fecha_saldo, estado, transaccion)
      VALUES (parroquia.f_lugar_empresa(), parametricas.f_clasificador_id('TIPO_CUENTA', 'BANCO'), $1, 'BNB', $2, 0, date_trunc('month', current_date), 'ACTIVA', 'CREAR_CUENTA') RETURNING id_cuenta AS id`, [nombre, numero]);
    await enEmpresa();
    return id;
  };
  const crear = (id, titular = 'Párroco Control') => llamar('empresa.p_gestion_cuenta_cobro', { transaccion: 'CREAR_CUENTA_COBRO', id_cuenta_contable: id, titular });

  beforeEach(async () => { admin = await usuario('admin.cobro@prueba.bo', 'SUPERADMIN'); });

  it('se elige una cuenta de banco con número, una sola vez, y sigue los cambios de la contabilidad', async () => {
    await enEmpresa();
    assert.match((await llamar('empresa.p_gestion_cuenta_cobro', { transaccion: 'CREAR_CUENTA_COBRO', banco: 'BNB', numero: '1-222333', titular: 'Párroco Control' })).notificacion, /Elija la cuenta/);
    assert.match((await crear(await contable(null, 'Sin número'))).notificacion, /número válido/);
    const id = await contable('1-222333');
    const [{ d }] = await q('SELECT empresa.f_cuentas_banco_empresa() d');
    assert.ok(d.some((x) => x.id === id && !x.id_cuenta_cobro), 'aparece para elegir');
    const r = await crear(id);
    assert.equal(r.correcto, true, r.notificacion);
    assert.match((await crear(id)).notificacion, /ya se usa/);
    let [k] = await q('SELECT banco, numero, estado FROM empresa.f_listar_cuentas_cobro() WHERE id = $1', [r.datoadicional]);
    assert.deepEqual([k.banco, k.numero], ['BNB', '1-222333']);

    await comoDueno();
    await q(`UPDATE contabilidad.cuentas SET numero = '1-999000' WHERE id_cuenta = $1`, [id]);
    await enEmpresa();
    [k] = await q('SELECT numero, estado FROM empresa.f_listar_cuentas_cobro() WHERE id = $1', [r.datoadicional]);
    assert.equal(k.numero, '1-999000', 'el número cambia también para cobrar');
    await comoDueno();
    await q(`UPDATE contabilidad.cuentas SET estado = 'INACTIVA' WHERE id_cuenta = $1`, [id]);
    await enEmpresa();
    [k] = await q('SELECT estado FROM empresa.f_listar_cuentas_cobro() WHERE id = $1', [r.datoadicional]);
    assert.equal(k.estado, 'INACTIVA', 'inhabilitada en contabilidad, deja de cobrar');
    assert.match((await llamar('empresa.p_gestion_cuenta_cobro', { transaccion: 'HABILITAR_CUENTA_COBRO', id: r.datoadicional })).notificacion, /habilítela allá/);
  });
});

describe('inicio por perfil y estadísticas', () => {
  let admin, soporte, p, parroco;
  const tablero = async (u, lugar) => { await comoApp(u, lugar); return (await q('SELECT workflow.f_tablero() t'))[0].t; };
  const conPerfil = async (correo, perfil) => { const u = await usuario(correo); await asignar(u, perfil, p); return u; };

  beforeEach(async () => {
    admin = await usuario('admin.tablero@prueba.bo', 'SUPERADMIN');
    soporte = await usuario('soporte.tablero@prueba.bo', 'SOPORTE');
    p = await crearParroquia(admin, 'Parroquia del Tablero', 'parroco.tablero@prueba.bo');
    parroco = await idPorCorreo('parroco.tablero@prueba.bo');
  });

  it('cada perfil ve sus bloques y el principal decide el orden', async () => {
    const e = await tablero(admin, null);
    assert.equal(e.principal, 'SUPERADMIN');
    assert.ok(e.bloques.empresa.kpi.lugares >= 1);
    assert.equal(e.bloques.empresa.altas.length, 12);
    assert.ok(e.bloques.soporte, 'el Superadministrador también atiende soporte');
    const s = await tablero(soporte, null);
    assert.equal(s.bloques.empresa, undefined, 'Soporte no ve los números del negocio');
    assert.ok(s.bloques.soporte.semanas.length === 8);

    const pa = await tablero(parroco, p);
    assert.equal(pa.principal, 'PARROCO');
    assert.ok(pa.bloques.agenda && pa.bloques.agenda.solo_mio === false);
    assert.ok(pa.bloques.modulos && pa.bloques.atencion);
    assert.equal(pa.bloques.caja, undefined);

    const sec = await tablero(await conPerfil('secretaria.tablero@prueba.bo', 'SECRETARIA'), p);
    assert.equal(sec.principal, 'SECRETARIA');
    assert.ok(sec.bloques.atencion.acciones.includes('SACRAMENTO'));
    assert.equal(sec.bloques.suscripcion, undefined, 'la secretaría no ve el aviso de la suscripción');

    const vic = await tablero(await conPerfil('vicario.tablero@prueba.bo', 'VICARIO'), p);
    assert.equal(vic.principal, 'VICARIO');
    assert.equal(vic.bloques.agenda.solo_mio, true);
    assert.deepEqual(Object.keys(vic.bloques.clero).sort(), ['misas_mes', 'por_registrar', 'sacramentos_proximos']);

    const con = await tablero(await conPerfil('contador.tablero@prueba.bo', 'CONTADOR'), p);
    assert.equal(con.principal, 'CONTADOR');
    assert.equal(con.bloques.modulos, undefined);
    if (con.bloques.contabilidad) assert.equal(con.bloques.contabilidad.meses.length, 6);

    // Ambos perfiles: manda el de mayor responsabilidad.
    const doble = await conPerfil('doble.tablero@prueba.bo', 'SECRETARIA');
    await asignar(doble, 'CONTADOR', p);
    assert.equal((await tablero(doble, p)).principal, 'CONTADOR');

    // Cada bloque corre aunque el plan de la prueba no tenga el módulo.
    await comoApp(parroco, p);
    const [{ c, k, t, m }] = await q('SELECT parroquia.f_bloque_contabilidad() c, parroquia.f_bloque_caja() k, parroquia.f_bloque_talonarios() t, parroquia.f_bloque_modulos() m');
    assert.equal(c.meses.length, 6);
    assert.ok(Array.isArray(c.alertas) && Array.isArray(t));
    assert.equal(k, null, 'sin caja propia');
    assert.ok(m);
  });

  it('el aviso de la suscripción vencida dice hasta cuándo se puede registrar', async () => {
    await comoDueno();
    await q(`UPDATE empresa.suscripciones SET fecha_fin_gratis = current_date - 2, pagado_hasta = NULL WHERE id_suscripcion = (SELECT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = $1)`, [p]);
    const { suscripcion } = (await tablero(parroco, p)).bloques;
    assert.equal(suscripcion.estado, 'EN_GRACIA');
    assert.ok(suscripcion.gracia_hasta > suscripcion.vence);
    assert.equal(suscripcion.titular, true);
    const con = await conPerfil('contador.aviso@prueba.bo', 'CONTADOR');
    assert.equal((await tablero(con, p)).bloques.suscripcion.titular, false, 'el contador lo ve, pero no es quien paga');
  });

  it('estadísticas: la empresa y el párroco generan las suyas, cada reporte funciona', async () => {
    await comoApp(admin, null);
    const deEmpresa = (await q('SELECT workflow.f_estadisticas_disponibles() d'))[0].d;
    assert.deepEqual(deEmpresa, ['suscripciones', 'solicitudes', 'ingresos', 'tickets', 'transcripciones']);
    for (const r of deEmpresa) assert.ok(Array.isArray((await q('SELECT workflow.f_estadistica($1, NULL, NULL) d', [r]))[0].d), r);
    const [{ d: subs }] = await q(`SELECT workflow.f_estadistica('suscripciones', NULL, NULL) d`);
    assert.ok(subs.some((x) => x.lugar === 'Parroquia del Tablero'));
    assert.equal((await q(`SELECT workflow.f_estadistica('sacramentos', NULL, NULL) d`))[0].d, null, 'la empresa no ve sacramentos');

    await comoApp(parroco, p);
    const deParroquia = (await q('SELECT workflow.f_estadisticas_disponibles() d'))[0].d;
    assert.ok(deParroquia.includes('sacramentos') && deParroquia.includes('cobros'), deParroquia.join(','));
    assert.ok(!deParroquia.includes('suscripciones'));
    for (const r of deParroquia) assert.ok(Array.isArray((await q('SELECT workflow.f_estadistica($1, $2, $3) d', [r, '2020-01-01', '2030-12-31']))[0].d), r);
    const sec = await conPerfil('secretaria.estad@prueba.bo', 'SECRETARIA');
    await comoApp(sec, p);
    assert.deepEqual((await q('SELECT workflow.f_estadisticas_disponibles() d'))[0].d, [], 'sólo el párroco');
  });
});

describe('portal: qué es Párroco Control, redes y publicaciones de la parroquia', () => {
  let admin, p, parroco;
  const red = async (codigo) => (await q(`SELECT h.id_clasificador id FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                                          WHERE g.codigo = 'RED_SOCIAL' AND h.codigo = $1`, [codigo]))[0].id;
  const hoyMas = (d) => { const f = new Date(); f.setDate(f.getDate() + d); return f.toLocaleDateString('en-CA'); };

  beforeEach(async () => {
    admin = await usuario('admin.portal@prueba.bo', 'SUPERADMIN');
    p = await crearParroquia(admin, 'Parroquia con Redes', 'parroco.redes@prueba.bo');
    parroco = await idPorCorreo('parroco.redes@prueba.bo');
  });

  it('la empresa edita el texto y sus redes; el portal las muestra', async () => {
    await comoApp(admin, null);
    const [{ d }] = await q('SELECT empresa.f_portal_admin() d');
    assert.match(d.quienes.secciones.map((s) => s.texto).join(' '), /can\. 535/);
    assert.ok(d.quienes.canones.length >= 15);
    const fb = await red('FACEBOOK');
    assert.match((await llamar('empresa.p_gestion_portal', { transaccion: 'GUARDAR_REDES', redes: [{ tipo: fb, cuenta: 'Párroco Control', url: 'https://instagram.com/x' }] })).notificacion, /facebook\.com/);
    assert.match((await llamar('empresa.p_gestion_portal', { transaccion: 'GUARDAR_REDES', redes: [{ tipo: fb, cuenta: '', url: 'https://facebook.com/parrococontrol' }] })).notificacion, /nombre/);
    assert.equal((await llamar('empresa.p_gestion_portal', { transaccion: 'GUARDAR_REDES', redes: [{ tipo: fb, cuenta: 'Párroco Control', url: 'https://www.facebook.com/parrococontrol' }] })).correcto, true);
    // WhatsApp: el chat (wa.me) o un canal de información (whatsapp.com/channel/…); no un dominio que se le parezca.
    const wa = await red('WHATSAPP');
    const canal = { tipo: wa, cuenta: 'Canal de Párroco Control', url: 'https://whatsapp.com/channel/0029VbE204wAInPpZTbAyB1Y' };
    assert.equal((await llamar('empresa.p_gestion_portal', { transaccion: 'GUARDAR_REDES', redes: [canal, { tipo: fb, cuenta: 'Párroco Control', url: 'https://www.facebook.com/parrococontrol' }] })).correcto, true);
    assert.match((await llamar('empresa.p_gestion_portal', { transaccion: 'GUARDAR_REDES', redes: [{ ...canal, url: 'https://evilwhatsapp.com/x' }] })).notificacion, /wa\.me o whatsapp\.com/);
    assert.equal((await llamar('empresa.p_gestion_portal', { transaccion: 'GUARDAR_REDES', redes: [{ tipo: fb, cuenta: 'Párroco Control', url: 'https://www.facebook.com/parrococontrol' }] })).correcto, true);
    const nuevo = { ...d.quienes, resumen: 'Un resumen nuevo para el portal de Párroco Control.' };
    assert.equal((await llamar('empresa.p_gestion_portal', { transaccion: 'GUARDAR_QUIENES_SOMOS', quienes: nuevo })).correcto, true);
    assert.match((await llamar('empresa.p_gestion_portal', { transaccion: 'GUARDAR_QUIENES_SOMOS', quienes: { ...nuevo, secciones: [] } })).notificacion, /secciones/);
    await comoDueno();
    await c.query('SET LOCAL ROLE pc_app');
    const [{ r, s }] = await q('SELECT empresa.f_redes_empresa() r, empresa.f_quienes_somos() s');
    assert.deepEqual(r.map((x) => [x.codigo, x.cuenta]), [['FACEBOOK', 'Párroco Control']]);
    assert.equal(s.resumen, nuevo.resumen);
    await comoApp(parroco, p);
    assert.equal((await llamar('empresa.p_gestion_portal', { transaccion: 'GUARDAR_REDES', redes: [] })).correcto, false, 'sólo la empresa');
  });

  it('videos de presentación: sección, tarjeta del módulo, límite por lugar y Peregrinaciones sin montos', async () => {
    await comoDueno();
    await q(`UPDATE parametricas.par_configuracion SET valor = '2' WHERE clave = 'VIDEO_PORTAL_MAX_CANTIDAD'`);
    const [{ sac, pere }] = await q(`SELECT (SELECT id_portal_modulo FROM empresa.portal_modulos WHERE codigo = 'SACRAMENTOS') sac,
                                            (SELECT id_portal_modulo FROM empresa.portal_modulos WHERE codigo = 'PEREGRINACIONES') pere`);
    await comoApp(admin, null);
    const [{ d }] = await q('SELECT empresa.f_videos_admin() d');
    assert.ok(d.modulos.some((m) => m.id === pere), 'Peregrinaciones se puede elegir');
    let n = 0;
    const video = (x) => { n += 1; return { transaccion: 'REGISTRAR_VIDEO', titulo: 'Presentación', formato: 'HORIZONTAL', archivo: `00000000-0000-0000-0000-${String(n).padStart(12, '0')}.mp4`, tipo: 'video/mp4', tamano: 1000, ...x }; };
    assert.match((await llamar('empresa.p_gestion_video_portal', video({ seccion: 'MODULOS' }))).notificacion, /tarjeta/);
    assert.match((await llamar('empresa.p_gestion_video_portal', video({ seccion: 'QUE_ES', formato: '' }))).notificacion, /horizontal/);
    assert.match((await llamar('empresa.p_gestion_video_portal', video({ seccion: 'OTRA' }))).notificacion, /sección/);
    assert.match((await llamar('empresa.p_gestion_video_portal', video({ seccion: 'QUE_ES', archivo: '00000000-0000-0000-0000-000000000099.avi' }))).notificacion, /Formato/);
    assert.equal((await llamar('empresa.p_gestion_video_portal', video({ seccion: 'QUE_ES', id_modulo: sac }))).correcto, true);
    assert.equal((await llamar('empresa.p_gestion_video_portal', video({ seccion: 'MODULOS', id_modulo: sac }))).correcto, true);
    assert.equal((await llamar('empresa.p_gestion_video_portal', video({ seccion: 'MODULOS', id_modulo: sac }))).correcto, true);
    assert.match((await llamar('empresa.p_gestion_video_portal', video({ seccion: 'MODULOS', id_modulo: sac }))).notificacion, /máximo/, 'dos por lugar');
    const pv = await llamar('empresa.p_gestion_video_portal', video({ seccion: 'MODULOS', id_modulo: pere }));
    assert.equal(pv.correcto, true, 'otro lugar, otro cupo');
    assert.equal((await llamar('empresa.p_gestion_video_portal', { transaccion: 'EDITAR_VIDEO', id: pv.datoadicional, titulo: 'Qué es', seccion: 'QUE_ES' })).correcto, true);
    // Versión vertical para el celular: una por formato; la única versión no se quita sola.
    const vertical = (x) => video({ transaccion: 'AGREGAR_VERSION', id: pv.datoadicional, formato: 'VERTICAL', ...x });
    assert.match((await llamar('empresa.p_gestion_video_portal', { transaccion: 'QUITAR_VERSION', id: pv.datoadicional, formato: 'HORIZONTAL' })).notificacion, /única/);
    assert.equal((await llamar('empresa.p_gestion_video_portal', vertical())).correcto, true);
    assert.match((await llamar('empresa.p_gestion_video_portal', vertical())).notificacion, /ya tiene/);
    let [{ f }] = await q('SELECT array_agg(a ORDER BY a) f FROM empresa.f_archivos_video($1) a', [pv.datoadicional]);
    assert.equal(f.length, 2);
    assert.equal((await llamar('empresa.p_gestion_video_portal', { transaccion: 'QUITAR_VERSION', id: pv.datoadicional, formato: 'HORIZONTAL' })).correcto, true);
    assert.equal((await llamar('empresa.p_gestion_video_portal', video({ transaccion: 'AGREGAR_VERSION', id: pv.datoadicional }))).correcto, true, 'vuelve a subir la horizontal');
    await comoDueno();
    await c.query('SET LOCAL ROLE pc_app');
    const [{ v }] = await q('SELECT empresa.f_videos_portal() v');
    assert.equal(v.filter((x) => x.seccion === 'QUE_ES').length, 2);
    assert.deepEqual(Object.keys(v.find((x) => x.id === pv.datoadicional).archivos).sort(), ['HORIZONTAL', 'VERTICAL']);
    assert.ok(v.every((x) => (x.seccion === 'QUE_ES') === (x.id_modulo === null)), 'Qué es no lleva módulo');
    const [mod] = await q(`SELECT descripcion, funciones FROM empresa.f_portal_modulos(true) WHERE codigo = 'PEREGRINACIONES'`);
    assert.match(mod.descripcion, /movimientos, carismas y grupos/);
    assert.ok(mod.funciones.length >= 5);
    await comoApp(parroco, p);
    assert.equal((await llamar('empresa.p_gestion_video_portal', video({ seccion: 'QUE_ES' }))).correcto, false, 'sólo la empresa');
    [{ f }] = await q('SELECT array_agg(a) f FROM empresa.f_archivos_video($1) a', [pv.datoadicional]);
    assert.equal(f, null, 'fuera de la empresa no se obtienen los archivos');
  });

  it('publicaciones de la parroquia: fechas, red y vigencia en la portada', async () => {
    await comoDueno();
    // El plan de prueba puede no traer la página web: se la habilita.
    await q(`UPDATE empresa.suscripciones SET modulos = array_append(modulos, (SELECT id_portal_modulo FROM empresa.portal_modulos WHERE codigo = 'WEB'))
              WHERE id_suscripcion = (SELECT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = $1)`, [p]);
    await comoApp(parroco, p);
    const yt = await red('YOUTUBE');
    const base = { transaccion: 'CREAR_PUBLICACION', tipo: yt, titulo: 'Misa dominical', texto: 'En vivo a las 10:00', url: 'https://www.youtube.com/live/abc', desde: hoyMas(0) };
    assert.match((await llamar('web.p_gestion_publicacion', { ...base, desde: hoyMas(-1) })).notificacion, /pasada/);
    assert.match((await llamar('web.p_gestion_publicacion', { ...base, hasta: hoyMas(-1) })).notificacion, /anterior|pasó/);
    assert.match((await llamar('web.p_gestion_publicacion', { ...base, url: 'https://facebook.com/x' })).notificacion, /youtube\.com/);
    const hoy = await llamar('web.p_gestion_publicacion', base);
    assert.equal(hoy.correcto, true, hoy.notificacion);
    assert.equal((await llamar('web.p_gestion_publicacion', { ...base, titulo: 'Retiro', desde: hoyMas(5), hasta: hoyMas(6) })).correcto, true);

    await comoDueno();
    const [{ slug }] = await q('SELECT slug FROM web.paginas WHERE id_parroquia = $1', [p]);
    await c.query('SET LOCAL ROLE pc_app');
    const [{ w }] = await q('SELECT web.f_pagina_publica($1) w', [slug]);
    assert.deepEqual(w.publicaciones.map((x) => [x.codigo, x.titulo]), [['YOUTUBE', 'Misa dominical']], 'la futura todavía no se muestra');

    await comoApp(parroco, p);
    const [{ a }] = await q('SELECT web.f_pagina() a');
    assert.equal(a.publicaciones.length, 2);
    assert.equal((await llamar('web.p_gestion_publicacion', { transaccion: 'RETIRAR_PUBLICACION', id: hoy.datoadicional })).correcto, true);
    await comoDueno();
    await c.query('SET LOCAL ROLE pc_app');
    assert.equal((await q('SELECT web.f_pagina_publica($1) w', [slug]))[0].w.publicaciones.length, 0);
  });
});

describe('donaciones al proyecto', () => {
  let admin, parroco, cuenta, lugar;
  const huella = (n) => n.toString(16).padStart(64, '0');
  // El portal llama sin sesión, con el rol de la aplicación.
  const comoPublico = async () => { await comoDueno(); await c.query('SET LOCAL ROLE pc_app'); };
  const donar = async (datos) => { await comoPublico(); return (await q('SELECT empresa.f_registrar_donacion($1) r', [{ archivo: 'x.png', tipo: 'image/png', ...datos }]))[0].r; };
  const gestionar = async (datos) => { await comoApp(admin, null); return llamar('empresa.p_gestion_donacion', datos); };
  const configurar = (datos) => gestionar({ transaccion: 'CONFIGURAR_DONACIONES', mensaje: 'Apoye este proyecto boliviano', ...datos });

  beforeEach(async () => {
    admin = await usuario('admin.donaciones@prueba.bo', 'SUPERADMIN');
    await crearParroquia(admin, 'Parroquia Donante', 'parroco.donante@prueba.bo');
    parroco = await idPorCorreo('parroco.donante@prueba.bo');
    await comoApp(admin, null);
    cuenta = (await cuentaCobro('1-555444', () => comoApp(admin, null))).datoadicional;
    await comoDueno();
    lugar = (await q('SELECT parroquia.f_lugar_empresa() l'))[0].l;
  });

  it('se publica sólo con una cuenta activa con QR, y quien no es de la empresa no la configura', async () => {
    assert.match((await donar({ monto: '50', token_hash: huella(1) })).error, /no estamos recibiendo/);
    assert.match((await configurar({ activas: true })).notificacion, /Elija la cuenta/);
    assert.match((await configurar({ activas: true, id_cuenta: cuenta })).notificacion, /no tiene QR/);
    await comoDueno();
    await q(`UPDATE empresa.cuentas_cobro SET qr_archivo = 'qr.png', qr_tipo = 'image/png' WHERE id_cuenta_cobro = $1`, [cuenta]);
    assert.equal((await configurar({ activas: true, id_cuenta: cuenta })).correcto, true);
    await comoPublico();
    const [{ d }] = await q('SELECT empresa.f_donaciones_publico() d');
    assert.equal(d.numero, '1-555444');
    assert.equal((await q('SELECT archivo FROM empresa.f_qr_donacion()'))[0].archivo, 'qr.png');
    await comoApp(parroco, null);
    assert.equal((await llamar('empresa.p_gestion_donacion', { transaccion: 'CONFIGURAR_DONACIONES', activas: false, mensaje: 'Cambiado por otro' })).correcto, false);
    assert.equal((await configurar({ activas: false })).correcto, true);
    await comoPublico();
    assert.equal((await q('SELECT empresa.f_donaciones_publico() d'))[0].d, null, 'desactivada no se muestra');
  });

  it('anónima y sin correo: se sigue con el enlace, se confirma con constancia numerada y entra a la contabilidad', async () => {
    await comoDueno();
    await q(`UPDATE empresa.cuentas_cobro SET qr_archivo = 'qr.png', qr_tipo = 'image/png' WHERE id_cuenta_cobro = $1`, [cuenta]);
    assert.equal((await configurar({ activas: true, id_cuenta: cuenta })).correcto, true);

    assert.match((await donar({ monto: 'abc', token_hash: huella(2) })).error, /monto/);
    assert.match((await donar({ monto: '0', token_hash: huella(2) })).error, /monto/);
    assert.match((await donar({ monto: '10', correo: 'no-es-correo', token_hash: huella(2) })).error, /correo/);
    const anonima = await donar({ monto: '150.50', token_hash: huella(2) });
    assert.equal(anonima.nombre, null);
    assert.equal(anonima.correo, null);
    const conNombre = await donar({ monto: '20', nombre: '  Ana Pérez ', correo: 'Ana@Prueba.bo', token_hash: huella(3) });
    assert.equal(conNombre.nombre, 'Ana Pérez');
    assert.equal(conNombre.correo, 'ana@prueba.bo');

    const [{ s }] = await q('SELECT empresa.f_donacion_seguimiento($1) s', [huella(2)]);
    assert.equal(s.estado, 'ENVIADA');
    assert.equal((await q('SELECT empresa.f_constancia_donacion(NULL, $1) d', [huella(2)]))[0].d, null, 'sin constancia hasta confirmar');

    assert.match((await gestionar({ transaccion: 'RECHAZAR_DONACION', id: conNombre.id })).notificacion, /por qué/);
    assert.equal((await gestionar({ transaccion: 'RECHAZAR_DONACION', id: conNombre.id, motivo: 'No llegó el depósito' })).correcto, true);
    const ok = await gestionar({ transaccion: 'CONFIRMAR_DONACION', id: anonima.id });
    assert.equal(ok.correcto, true, ok.notificacion);
    assert.equal((await gestionar({ transaccion: 'CONFIRMAR_DONACION', id: anonima.id })).correcto, false, 'no se confirma dos veces');

    await comoPublico();
    const [{ d }] = await q('SELECT empresa.f_constancia_donacion(NULL, $1) d', [huella(2)]);
    assert.match(d.numero, new RegExp(`^DON-${new Date().getFullYear()}-000001$`));
    assert.equal(d.nombre, null);
    assert.equal(Number(d.monto), 150.5);
    assert.equal((await q('SELECT empresa.f_donacion_seguimiento($1) s', [huella(3)]))[0].s.motivo, 'No llegó el depósito');

    await comoDueno();
    const [m] = await q(`SELECT m.monto, m.descripcion, k.codigo FROM contabilidad.movimientos m JOIN contabilidad.categorias k ON k.id_categoria = m.id_categoria
                          WHERE m.origen = 'DONACION' AND m.id_origen = $1`, [anonima.id]);
    assert.equal(Number(m.monto), 150.5);
    assert.equal(m.codigo, 'DONACIONES');
    assert.equal(m.descripcion, 'Donación anónima');
    assert.equal((await q(`SELECT id_parroquia FROM contabilidad.movimientos WHERE origen = 'DONACION'`))[0].id_parroquia, lugar);

    await comoApp(admin, null);
    const [{ a }] = await q('SELECT empresa.f_donaciones_admin() a');
    assert.equal(a.donaciones.length, 2);
    assert.equal(Number(a.confirmado), 150.5);
    assert.equal(a.pendientes, 0);
    await comoApp(parroco, null);
    assert.equal((await q('SELECT empresa.f_donaciones_admin() a'))[0].a, null, 'sólo la empresa ve las donaciones');
  });
});

describe('tickets de soporte y ayuda', () => {
  let admin, soporte, p, parroco, secretaria, otra;
  const tema = async () => { await comoDueno(); return (await q(`SELECT c.id FROM parametricas.f_clasificador('TEMA_SOPORTE') c ORDER BY c.orden LIMIT 1`))[0].id; };
  const comoPublico = async () => {
    await c.query('RESET ROLE');
    await c.query('SET LOCAL ROLE pc_app');
    await q(`SELECT set_config('pc.id_usuario', '', true), set_config('pc.id_parroquia', '', true), set_config('pc.ambito', '', true)`);
  };
  const abrir = async (quien, asunto = 'No puedo imprimir') => {
    const t = await tema();
    await comoApp(quien, p);
    const r = await llamar('empresa.p_gestion_mi_ticket', { transaccion: 'CREAR_TICKET', asunto, id_tema: t, texto: 'Al imprimir el certificado sale en blanco' });
    assert.equal(r.correcto, true, r.notificacion);
    return r.datoadicional;
  };
  const ticket = async (quien, id) => { await comoApp(quien, p); return (await q('SELECT empresa.f_ticket($1) d', [id]))[0].d; };
  const comoSoporte = () => comoApp(soporte, null);

  beforeEach(async () => {
    admin = await usuario('admin.tk@prueba.bo', 'SUPERADMIN');
    soporte = await usuario('soporte.tk@prueba.bo', 'SOPORTE');
    p = await crearParroquia(admin, 'Parroquia de la Ayuda', 'parroco.tk@prueba.bo');
    parroco = await idPorCorreo('parroco.tk@prueba.bo');
    secretaria = await usuario('secre.tk@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', p);
    otra = await usuario('otra.tk@prueba.bo');
    await asignar(otra, 'SECRETARIA', p);
  });

  it('el personal abre un ticket: lo ven quien lo abrió y el titular, y llega a soporte', async () => {
    const id = await abrir(secretaria);
    assert.ok(await ticket(secretaria, id));
    await comoApp(parroco, p);
    assert.equal((await q('SELECT empresa.f_mis_tickets() d'))[0].d.tickets.length, 1, 'el titular lo ve');
    assert.equal(await ticket(otra, id), null, 'otra persona del personal no');
    assert.equal((await q('SELECT empresa.f_mis_tickets() d'))[0].d.tickets.length, 0);
    await comoApp(secretaria, p);
    const [{ d: info }] = await q('SELECT empresa.f_correo_ticket($1) d', [id]);
    assert.equal(info.para, 'SOPORTE');
    assert.ok(info.nuevo);
    assert.ok(info.destinos.some((x) => x.correo === 'soporte.tk@prueba.bo'));
    const part = await usuario('part.tk@prueba.bo');
    await asignar(part, 'PARTICIPANTE', p);
    const t = await tema();
    await comoApp(part, p);
    const r = await llamar('empresa.p_gestion_mi_ticket', { transaccion: 'CREAR_TICKET', asunto: 'Una consulta', id_tema: t, texto: 'Quiero saber algo del viaje' });
    assert.match(r.notificacion, /denegada/, 'los participantes de viajes no abren tickets');
  });

  it('soporte responde con un artículo y resuelve; el solicitante califica y se cierra', async () => {
    const id = await abrir(secretaria);
    await comoSoporte();
    const art = await llamar('empresa.p_gestion_ayuda', { transaccion: 'CREAR_ARTICULO', titulo: 'Imprimir certificados', resumen: 'Cómo imprimir un certificado sin errores',
      contenido: 'Use el botón Imprimir y elija tamaño carta en su impresora.', modulos: [], publico: false, perfiles: [] });
    assert.equal(art.correcto, true, art.notificacion);
    await llamar('empresa.p_gestion_ayuda', { transaccion: 'PUBLICAR_ARTICULO', id: art.datoadicional });
    const r = await llamar('empresa.p_gestion_ticket_soporte', { transaccion: 'RESPONDER_TICKET', id, texto: 'Revise este artículo, por favor', id_articulo: art.datoadicional });
    assert.equal(r.correcto, true, r.notificacion);
    const [{ d: info }] = await q('SELECT empresa.f_correo_ticket($1) d', [id]);
    assert.equal(info.para, 'SOLICITANTE');
    assert.deepEqual(info.destinos.map((x) => x.correo), ['secre.tk@prueba.bo']);
    assert.equal(info.articulo, 'Imprimir certificados');

    let tk = await ticket(secretaria, id);
    assert.equal(tk.estado, 'ESPERANDO');
    assert.equal(tk.mensajes[1].articulo.titulo, 'Imprimir certificados');
    assert.equal(tk.id_asignado, soporte, 'queda asignado a quien respondió');
    assert.match((await llamar('empresa.p_gestion_mi_ticket', { transaccion: 'CONFIRMAR_TICKET', id, calificacion: 5 })).notificacion, /Sólo se confirma/);

    await comoSoporte();
    assert.equal((await llamar('empresa.p_gestion_ticket_soporte', { transaccion: 'RESPONDER_TICKET', id, texto: '', resolver: true })).correcto, true);
    await comoApp(secretaria, p);
    assert.match((await llamar('empresa.p_gestion_mi_ticket', { transaccion: 'CONFIRMAR_TICKET', id, calificacion: 9 })).notificacion, /de 1 a 5/);
    assert.equal((await llamar('empresa.p_gestion_mi_ticket', { transaccion: 'CONFIRMAR_TICKET', id, calificacion: 5, comentario: 'Muy rápido' })).correcto, true);
    tk = await ticket(secretaria, id);
    assert.deepEqual([tk.estado, tk.calificacion], ['CERRADO', 5]);
    assert.match((await llamar('empresa.p_gestion_mi_ticket', { transaccion: 'RESPONDER_TICKET', id, texto: 'Otra cosa' })).notificacion, /cerrado/);
  });

  it('una consulta del portal se vuelve ticket y se sigue con un enlace que cambia en cada respuesta', async () => {
    const t = await tema();
    await comoPublico();
    const k = await llamar('empresa.p_registrar_consulta_soporte', { nombre: 'Ana Pérez', correo: 'ana.portal@prueba.bo', telefono: '71234567', id_tema: t,
      mensaje: 'Quiero saber cómo registrar mi parroquia' });
    assert.equal(k.correcto, true, k.notificacion);
    await comoSoporte();
    const conv = await llamar('empresa.p_gestion_ticket_soporte', { transaccion: 'CONVERTIR_CONSULTA', id_consulta: k.datoadicional });
    assert.equal(conv.correcto, true, conv.notificacion);
    const id = conv.datoadicional;
    const h1 = 'a'.repeat(64);
    assert.equal((await llamar('empresa.p_gestion_ticket_soporte', { transaccion: 'RESPONDER_TICKET', id, texto: 'Hola, Ana: le explicamos los pasos', token_hash: h1 })).correcto, true);
    const [{ d: info }] = await q('SELECT empresa.f_correo_ticket($1) d', [id]);
    assert.deepEqual(info.destinos.map((x) => x.correo), ['ana.portal@prueba.bo']);
    await comoDueno();
    assert.equal((await q('SELECT estado FROM empresa.consultas_soporte WHERE id_consulta = $1', [k.datoadicional]))[0].estado, 'ATENDIDA');

    await comoPublico();
    const tk = (await q('SELECT empresa.f_ticket_portal($1) d', [h1]))[0].d;
    assert.equal(tk.mensajes.length, 2);
    assert.equal(tk.correo, null, 'por el enlace no se ven los datos de contacto');
    assert.equal((await q('SELECT empresa.f_ticket_portal($1) d', ['b'.repeat(64)]))[0].d, null);
    const r = await llamar('empresa.p_ticket_portal', { token_hash: h1, transaccion: 'RESPONDER_TICKET', texto: 'Gracias, ¿y el precio?' });
    assert.equal(r.correcto, true, r.notificacion);
    const [{ d: aviso }] = await q('SELECT empresa.f_correo_ticket($1, $2) d', [id, h1]);
    assert.deepEqual([aviso.para, aviso.destinos.map((x) => x.correo)], ['SOPORTE', ['soporte.tk@prueba.bo']], 'avisa a quien lo atiende');

    await comoSoporte();
    await llamar('empresa.p_gestion_ticket_soporte', { transaccion: 'RESPONDER_TICKET', id, texto: 'El precio depende del plan', token_hash: 'c'.repeat(64) });
    await comoPublico();
    assert.equal((await q('SELECT empresa.f_ticket_portal($1) d', [h1]))[0].d, null, 'el enlace anterior deja de valer');
    assert.ok((await q('SELECT empresa.f_ticket_portal($1) d', ['c'.repeat(64)]))[0].d);
  });

  it('un resuelto sin respuesta se cierra solo; la parroquia que sólo consulta igual pide ayuda', async () => {
    const id = await abrir(secretaria);
    await comoSoporte();
    await llamar('empresa.p_gestion_ticket_soporte', { transaccion: 'RESPONDER_TICKET', id, texto: 'Ya quedó', resolver: true });
    await comoDueno();
    await q(`UPDATE empresa.tickets_soporte SET fecha_resuelto = now() - interval '8 days' WHERE id_ticket = $1`, [id]);
    await q('SELECT empresa.f_cerrar_tickets_resueltos()');
    const tk = await ticket(secretaria, id);
    assert.deepEqual([tk.estado, tk.cierre_automatico, tk.mensajes.at(-1).autor], ['CERRADO', true, 'SISTEMA']);
    await comoDueno();
    const [{ d }] = await q(`SELECT pg_get_functiondef('empresa.f_bloqueo_escritura(character varying)'::regprocedure) d`);
    assert.ok(d.includes(`'empresa.p_gestion_mi_ticket'`) && d.includes(`'empresa.p_registrar_adjunto_ticket'`));
  });

  it('artículos: públicos o por perfil, búsqueda sin acentos, por módulo, votos y búsquedas sin resultado', async () => {
    await comoSoporte();
    const [{ id: mod }] = await q(`SELECT c.id FROM parametricas.f_clasificador('MODULO_AYUDA') c WHERE c.codigo = 'SACRAMENTOS'`);
    const crear = async (datos) => {
      const r = await llamar('empresa.p_gestion_ayuda', { transaccion: 'CREAR_ARTICULO', resumen: 'Resumen del artículo de prueba', contenido: 'Contenido suficiente para el artículo de prueba.', ...datos });
      assert.equal(r.correcto, true, r.notificacion);
      return r.datoadicional;
    };
    const a = await crear({ titulo: 'Cómo pedir un certificado de bautismo', modulos: [mod], publico: true, perfiles: ['PARROCO'] });
    const b = await crear({ titulo: 'Rectificar una partida de matrimonio', modulos: [], publico: false, perfiles: ['PARROCO'] });
    const borrador = await crear({ titulo: 'Borrador sin publicar', modulos: [], publico: false, perfiles: [] });
    for (const x of [a, b]) await llamar('empresa.p_gestion_ayuda', { transaccion: 'PUBLICAR_ARTICULO', id: x });
    const [{ d: adm }] = await q('SELECT empresa.f_ayuda_admin() d');
    assert.deepEqual(adm.articulos.find((x) => x.id === a).perfiles, [], 'un artículo público no lleva perfiles');

    const ids = (r) => r.map((x) => x.id);
    await comoPublico();
    assert.ok(ids((await q(`SELECT empresa.f_ayuda('como pedir certificado', NULL, true) d`))[0].d).includes(a), 'busca sin importar acentos');
    assert.deepEqual((await q(`SELECT empresa.f_ayuda('rectificar matrimonio', NULL, true, true) d`))[0].d, [], 'en el portal no se ve lo que no es público');
    await comoApp(secretaria, p);
    assert.ok(!ids((await q(`SELECT empresa.f_ayuda('partida', NULL, false) d`))[0].d).includes(b), 'sólo para párrocos');
    await comoApp(parroco, p);
    assert.ok(ids((await q(`SELECT empresa.f_ayuda('partida', NULL, false) d`))[0].d).includes(b));
    const delModulo = ids((await q(`SELECT empresa.f_ayuda('', $1, false) d`, [mod]))[0].d);
    assert.ok(delModulo.includes(a) && !delModulo.includes(b), 'la ayuda de la pantalla filtra por módulo');
    assert.equal((await q(`SELECT empresa.f_ayuda_articulo($1, false, 'u:1') d`, [borrador]))[0].d, null, 'un borrador no se ve');

    for (const util of [true, false]) {
      assert.equal((await llamar('empresa.p_votar_ayuda', { id: b, util, clave: `u:${parroco}`, publico: false })).correcto, true);
    }
    assert.equal((await q(`SELECT empresa.f_ayuda_articulo($1, false, $2) d`, [b, `u:${parroco}`]))[0].d.mi_voto, false, 'se cambia el voto, no se suma');
    await comoSoporte();
    const [{ d: luego }] = await q('SELECT empresa.f_ayuda_admin() d');
    const fila = luego.articulos.find((x) => x.id === b);
    assert.deepEqual([Number(fila.util_si), Number(fila.util_no), fila.vistas], [0, 1, 1]);
    assert.ok(luego.faltantes.some((x) => x.texto === 'rectificar matrimonio'), 'lo que no se encontró queda para revisar');
    await llamar('empresa.p_gestion_ayuda', { transaccion: 'DESCARTAR_BUSQUEDA', texto: 'Rectificar matrimonio' });
    assert.ok(!(await q('SELECT empresa.f_ayuda_admin() d'))[0].d.faltantes.some((x) => x.texto === 'rectificar matrimonio'));
  });
});

describe('asignación de celebrantes y ausencias', () => {
  let admin, a, secretaria, templo, padre1, padre2, comunitaria, domingo;
  const id = async (g, x) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, x]))[0].id;
  const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
  const clero = async (nombres) => (await llamar('parroquia.p_gestion_clero', { transaccion: 'CREAR_CLERO', tipo: await id('TIPO_CLERO', 'SACERDOTE'), nombres, apellidos: 'Pérez' })).datoadicional;
  const horario = async () => {
    const r = await llamar('misas.p_gestion_horario', { transaccion: 'CREAR_HORARIO', dia_semana: domingo, hora: '08:00', duracion_min: 60, id_templo: templo, tipo_misa: comunitaria, vigente_desde: dia(0) });
    assert.equal(r.correcto, true, r.notificacion);
  };
  const porCelebrante = async (hasta) => {
    await comoDueno();
    const r = await q(`SELECT id_clero, count(*)::int n FROM misas.misas WHERE id_parroquia = $1 AND fecha <= $2 GROUP BY id_clero`, [a, hasta]);
    await comoApp(secretaria, a);
    return Object.fromEntries(r.map((x) => [x.id_clero ?? 'ninguno', x.n]));
  };

  beforeEach(async () => {
    admin = await usuario('admin.cel@prueba.bo', 'SUPERADMIN');
    a = await crearParroquia(admin, 'Parroquia Celebrantes', 'parroco.cel@prueba.bo');
    secretaria = await usuario('sec.cel@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', a);
    await comoApp(secretaria, a);
    templo = (await llamar('misas.p_gestion_templo', { transaccion: 'CREAR_TEMPLO', tipo: await id('TIPO_TEMPLO', 'TEMPLO'), nombre: 'Templo Central' })).datoadicional;
    padre1 = await clero('Juan');
    padre2 = await clero('Luis');
    comunitaria = await id('TIPO_MISA', 'COMUNITARIA');
    domingo = await id('DIA_SEMANA', 'DOMINGO');
  });

  it('un horario sin celebrante reparte sus misas con equidad', async () => {
    await horario();
    const n = await porCelebrante(dia(400));
    assert.equal(n.ninguno, undefined, 'todas tienen celebrante');
    assert.ok(Math.abs(n[padre1] - n[padre2]) <= 2, JSON.stringify(n));
  });

  it('con la asignación apagada quedan sin celebrante, y el botón las completa', async () => {
    await comoDueno();
    await q(`INSERT INTO parroquia.parroquia_parametros (id_parroquia, clave, valor) VALUES ($1, 'MISA_ASIGNACION_AUTOMATICA', 'false')`, [a]);
    await comoApp(secretaria, a);
    await horario();
    assert.ok((await porCelebrante(dia(400))).ninguno > 40);
    assert.match((await llamar('misas.p_asignar_celebrantes', { desde: dia(-1), hasta: dia(30) })).notificacion, /de hoy al/);
    const r = await llamar('misas.p_asignar_celebrantes', { desde: dia(0), hasta: dia(30) });
    assert.equal(r.correcto, true, r.notificacion);
    assert.ok(r.datoadicional >= 4, r.notificacion);
    const n = await porCelebrante(dia(30));
    assert.equal(n.ninguno, undefined);
    assert.ok(Math.abs(n[padre1] - n[padre2]) <= 1, JSON.stringify(n));
  });

  it('un tiempo no disponible bloquea al celebrante y no se guarda sobre lo ya programado', async () => {
    const programar = (d) => llamar('misas.p_gestion_misa', { transaccion: 'PROGRAMAR_MISA', tipo_misa: comunitaria, duracion_min: 60, id_templo: templo, ...d });
    const m = await programar({ fecha: dia(3), hora: '19:00', id_clero: padre1 });
    assert.equal(m.correcto, true, m.notificacion);
    const ag = (d) => llamar('parroquia.p_gestion_agenda', { transaccion: 'CREAR_AGENDA', id_clero: padre1, clase: 'NO_DISPONIBLE', titulo: 'Retiro espiritual', repeticion: 'UNA_VEZ', ...d });
    assert.match((await ag({ desde: dia(-1), hasta: dia(5) })).notificacion, /anterior a hoy/);
    assert.match((await ag({ desde: dia(5), hasta: dia(1) })).notificacion, /anterior a la de inicio/);
    assert.match((await ag({ desde: dia(1), hasta: '' })).notificacion, /hasta qué fecha/);
    const choca = await ag({ desde: dia(1), hasta: dia(10) });
    assert.equal(choca.correcto, false);
    assert.match(choca.notificacion, /No se puede guardar: .*una celebración programada \(misa del .* a las 19:00\)/);
    const re = await llamar('misas.p_gestion_misa', { transaccion: 'EDITAR_MISA', id_misa: m.datoadicional, tipo_misa: comunitaria, fecha: dia(3), hora: '19:00', duracion_min: 60, id_templo: templo, id_clero: padre2 });
    assert.equal(re.correcto, true, re.notificacion);
    const r = await ag({ desde: dia(1), hasta: dia(10) });
    assert.equal(r.correcto, true, r.notificacion);
    assert.match((await programar({ fecha: dia(5), hora: '10:00', id_clero: padre1 })).notificacion, /El celebrante no está disponible del .* \(Retiro espiritual\)/);
    const propuestos = (await q('SELECT id FROM misas.f_proponer_celebrante($1, $2, 60)', [dia(5), '10:00'])).map((x) => x.id);
    assert.ok(!propuestos.includes(padre1) && propuestos.includes(padre2), 'no propone al que no está disponible');
    const [{ datos }] = await q('SELECT parroquia.f_agenda_clero($1) datos', [padre1]);
    assert.equal(datos.entradas.length, 1);
    assert.equal(datos.entradas[0].titulo, 'Retiro espiritual');
    assert.equal((await llamar('parroquia.p_gestion_agenda', { transaccion: 'ANULAR_AGENDA', id: datos.entradas[0].id })).correcto, true);
    assert.equal((await programar({ fecha: dia(5), hora: '10:00', id_clero: padre1 })).correcto, true);
  });
});

describe('agenda del clero', () => {
  let admin, a, b, secretaria, parrocoB, padreU, templo, temploB, padre1, padre1B, padre2, comunitaria, sacerdote;
  const id = async (g, x) => (await q('SELECT id FROM parametricas.f_clasificador($1) WHERE codigo = $2', [g, x]))[0].id;
  const iso = (d) => d.toLocaleDateString('en-CA');
  // El próximo día de la semana pedido (1 lunes … 7 domingo), al menos a dos días.
  const proximo = (dow) => { const d = new Date(); d.setDate(d.getDate() + 2); while (((d.getDay() + 6) % 7) + 1 !== dow) d.setDate(d.getDate() + 1); return iso(d); };
  const ag = (d) => llamar('parroquia.p_gestion_agenda', { transaccion: 'CREAR_AGENDA', clase: 'NO_DISPONIBLE', titulo: 'Atención en el colegio', ...d });
  const misa = (d) => llamar('misas.p_gestion_misa', { transaccion: 'PROGRAMAR_MISA', tipo_misa: comunitaria, duracion_min: 60, id_templo: templo, ...d });
  const cleroDe = async (u, p) => { await comoDueno(); const r = (await q('SELECT id_clero FROM parroquia.clero WHERE id_usuario = $1 AND id_parroquia = $2', [u, p]))[0]?.id_clero; return r; };

  beforeEach(async () => {
    admin = await usuario('admin.agenda@prueba.bo', 'SUPERADMIN');
    a = await crearParroquia(admin, 'Parroquia Agenda Uno', 'parroco.agenda1@prueba.bo');
    b = await crearParroquia(admin, 'Parroquia Agenda Dos', 'parroco.agenda2@prueba.bo');
    parrocoB = await idPorCorreo('parroco.agenda2@prueba.bo');
    secretaria = await usuario('sec.agenda@prueba.bo');
    padreU = await usuario('padre.agenda@prueba.bo');
    await asignar(secretaria, 'SECRETARIA', a);
    // El mismo sacerdote celebra en las dos parroquias: queda en el clero de cada una con su usuario.
    await asignar(padreU, 'VICARIO', a);
    await asignar(padreU, 'VICARIO', b);
    padre1 = await cleroDe(padreU, a);
    padre1B = await cleroDe(padreU, b);
    assert.ok(padre1 && padre1B, 'el vicario queda en el clero de las dos parroquias');
    sacerdote = await id('TIPO_CLERO', 'SACERDOTE');
    comunitaria = await id('TIPO_MISA', 'COMUNITARIA');
    await comoApp(parrocoB, b);
    temploB = (await llamar('misas.p_gestion_templo', { transaccion: 'CREAR_TEMPLO', tipo: await id('TIPO_TEMPLO', 'TEMPLO'), nombre: 'Templo Dos' })).datoadicional;
    await comoApp(secretaria, a);
    templo = (await llamar('misas.p_gestion_templo', { transaccion: 'CREAR_TEMPLO', tipo: await id('TIPO_TEMPLO', 'TEMPLO'), nombre: 'Templo Uno' })).datoadicional;
    padre2 = (await llamar('parroquia.p_gestion_clero', { transaccion: 'CREAR_CLERO', tipo: sacerdote, nombres: 'Luis', apellidos: 'Rojas' })).datoadicional;
  });

  it('se repite cada semana o cada mes, todo el día o de una hora a otra', async () => {
    assert.match((await ag({ id_clero: padre2, repeticion: 'SEMANAL', desde: iso(new Date()), dias: [] })).notificacion, /días de la semana/);
    assert.match((await ag({ id_clero: padre2, repeticion: 'MENSUAL_DIA', desde: iso(new Date()), dia_mes: 32 })).notificacion, /del 1 al 31/);
    assert.match((await ag({ id_clero: padre2, repeticion: 'SEMANAL', desde: iso(new Date()), dias: [2], todo_el_dia: false, hora_desde: '18:00', hora_hasta: '14:00' })).notificacion, /posterior/);
    const martes = proximo(2);
    const s = await ag({ id_clero: padre2, repeticion: 'SEMANAL', desde: iso(new Date()), dias: [2], todo_el_dia: false, hora_desde: '14:00', hora_hasta: '18:00' });
    assert.equal(s.correcto, true, s.notificacion);
    assert.match((await misa({ fecha: martes, hora: '15:00', id_clero: padre2 })).notificacion, /no está disponible los martes de 14:00 a 18:00 \(Atención en el colegio\)/);
    assert.match((await misa({ fecha: martes, hora: '13:30', id_clero: padre2 })).notificacion, /no está disponible/, 'una misa de 13:30 a 14:30 se cruza');
    assert.equal((await misa({ fecha: martes, hora: '10:00', id_clero: padre2 })).correcto, true, 'fuera de ese horario sí');
    assert.match((await q('SELECT misas.f_choque_sacramento($1, $2, null, $3, $4, 60, null, null) x', [a, padre2, martes, '16:00']))[0].x, /no está disponible/, 'también los sacramentos');

    const y = new Date().getFullYear() + 1;
    const m1 = await ag({ id_clero: padre2, repeticion: 'MENSUAL_SEMANA', desde: `${y}-01-01`, semana: 1, dia_semana: 1, titulo: 'Reunión del decanato' });
    const m2 = await ag({ id_clero: padre2, repeticion: 'MENSUAL_DIA', desde: `${y}-01-01`, dia_mes: 31 });
    const m3 = await ag({ id_clero: padre2, repeticion: 'MENSUAL_SEMANA', desde: `${y}-01-01`, semana: 5, dia_semana: 5 });
    const libre = await ag({ id_clero: padre2, clase: 'COMPROMISO', titulo: 'Almuerzo con su familia', repeticion: 'SEMANAL', desde: iso(new Date()), dias: [3] });
    for (const r of [m1, m2, m3, libre]) assert.equal(r.correcto, true, r.notificacion);
    await comoDueno();
    const aplica = async (idAg, fecha) => (await q('SELECT parroquia.f_agenda_aplica(a, $2) x FROM parroquia.clero_agenda a WHERE id_agenda = $1', [idAg, fecha]))[0].x;
    const cuando = async (idAg) => (await q('SELECT parroquia.f_agenda_cuando(a) x FROM parroquia.clero_agenda a WHERE id_agenda = $1', [idAg]))[0].x;
    // Primer lunes: en el mes que empieza en lunes es el 1; el 8 ya es el segundo.
    const primerLunes = new Date(y, 0, 1); while (primerLunes.getDay() !== 1) primerLunes.setDate(primerLunes.getDate() + 1);
    const segundoLunes = new Date(primerLunes); segundoLunes.setDate(segundoLunes.getDate() + 7);
    assert.equal(await aplica(m1.datoadicional, iso(primerLunes)), true);
    assert.equal(await aplica(m1.datoadicional, iso(segundoLunes)), false);
    assert.equal(await cuando(m1.datoadicional), `el primer lunes de cada mes, desde el 01/01/${y}`);
    // El 31 cae el último día en los meses más cortos.
    const finFebrero = new Date(y, 2, 0);
    assert.equal(await aplica(m2.datoadicional, iso(finFebrero)), true);
    assert.equal(await aplica(m2.datoadicional, `${y}-04-30`), true);
    assert.equal(await aplica(m2.datoadicional, `${y}-05-30`), false);
    const ultimoViernes = new Date(y, 6, 31); while (ultimoViernes.getDay() !== 5) ultimoViernes.setDate(ultimoViernes.getDate() - 1);
    const penultimo = new Date(ultimoViernes); penultimo.setDate(penultimo.getDate() - 7);
    assert.equal(await aplica(m3.datoadicional, iso(ultimoViernes)), true);
    assert.equal(await aplica(m3.datoadicional, iso(penultimo)), false);
    assert.equal(await cuando(m3.datoadicional), `el último viernes de cada mes, desde el 01/01/${y}`);
    // Un sacramento sólo con fecha choca con lo de todo el día, no con lo de unas horas.
    assert.match((await q('SELECT parroquia.f_agenda_choque($1, $2, null, null) x', [padre2, iso(primerLunes)]))[0].x, /el primer lunes de cada mes/);
    assert.equal((await q('SELECT parroquia.f_agenda_choque($1, $2, null, null) x', [padre2, martes]))[0].x, null);
    // El compromiso que no lo deja no disponible no bloquea.
    await comoApp(secretaria, a);
    assert.equal((await misa({ fecha: proximo(3), hora: '12:00', id_clero: padre2 })).correcto, true);
  });

  it('lo que anota el sacerdote rige en todas sus parroquias y puede ser privado', async () => {
    const jueves = proximo(4);
    await comoApp(padreU, a);
    const r = await ag({ repeticion: 'SEMANAL', desde: iso(new Date()), dias: [4], titulo: 'Clases en el seminario', privado: true });
    assert.equal(r.correcto, true, r.notificacion);
    assert.match(r.notificacion, /en ninguna de sus parroquias/);
    const mia = (await q('SELECT parroquia.f_agenda_clero(null) d'))[0].d;
    assert.equal(mia.propio, true);
    assert.equal(mia.entradas[0].titulo, 'Clases en el seminario');
    assert.equal(mia.entradas[0].personal, true);

    await comoApp(parrocoB, b);
    const enB = await misa({ fecha: jueves, hora: '19:00', id_templo: temploB, id_clero: padre1B });
    assert.match(enB.notificacion, /no está disponible los jueves$/, 'en la otra parroquia también, sin el motivo privado');

    await comoApp(secretaria, a);
    const vista = (await q('SELECT parroquia.f_agenda_clero($1) d', [padre1]))[0].d;
    assert.equal(vista.entradas[0].titulo, null, 'la secretaría no ve el motivo privado');
    assert.equal(vista.entradas[0].puede, false);
    assert.equal((await llamar('parroquia.p_gestion_agenda', { transaccion: 'ANULAR_AGENDA', id: r.datoadicional })).correcto, false, 'sólo el sacerdote quita lo suyo');
    const cal = (await q('SELECT pastoral.f_calendario($1, $2, null, false) d', [jueves, jueves]))[0].d;
    const ev = cal.eventos.find((e) => e.tipo === 'AGENDA');
    assert.equal(ev?.titulo, 'No disponible', 'el calendario lo muestra sin el motivo');

    // Lo que anota la secretaría rige sólo en su parroquia.
    const viernes = proximo(5);
    const s = await ag({ id_clero: padre1, repeticion: 'SEMANAL', desde: iso(new Date()), dias: [5], titulo: 'Visita a los enfermos' });
    assert.equal(s.correcto, true, s.notificacion);
    assert.match((await misa({ fecha: viernes, hora: '19:00', id_clero: padre1 })).notificacion, /\(Visita a los enfermos\)/);
    await comoApp(parrocoB, b);
    assert.equal((await misa({ fecha: viernes, hora: '19:00', id_templo: temploB, id_clero: padre1B })).correcto, true);
    await comoApp(padreU, a);
    assert.equal((await q('SELECT parroquia.f_agenda_clero(null) d'))[0].d.entradas.length, 2, 'el sacerdote ve también lo que le anotaron');
    assert.equal((await llamar('parroquia.p_gestion_agenda', { transaccion: 'ANULAR_AGENDA', id: r.datoadicional })).correcto, true);
  });

  it('la página no deja pedir una hora sin sacerdote disponible y publica lo marcado', async () => {
    const miercoles = proximo(3);
    await comoDueno();
    const curas = (await q(`SELECT c.id_clero FROM parroquia.clero c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo AND t.codigo IN ('SACERDOTE', 'OBISPO')
                             WHERE c.id_parroquia = $1 AND c.estado = 'ACTIVO' AND c.origen = 'PROPIO'`, [a])).map((x) => x.id_clero);
    assert.ok(curas.length >= 2, 'el párroco, el vicario y el padre Luis');
    const [{ slug }] = await q('SELECT slug FROM web.paginas WHERE id_parroquia = $1', [a]);
    await comoApp(secretaria, a);
    const ids = [];
    for (const c of curas) {
      const r = await ag({ id_clero: c, repeticion: 'SEMANAL', desde: iso(new Date()), dias: [3], todo_el_dia: false, hora_desde: '09:00', hora_hasta: '12:00', publicar: c === padre2 });
      assert.equal(r.correcto, true, r.notificacion);
      ids.push(r.datoadicional);
    }
    const disp = async (hora) => {
      await comoDueno();
      return (await q('SELECT web.f_disponibilidad($1, $2) d', [slug, { id_templo: templo, fecha: miercoles, hora }]))[0].d;
    };
    let d = await disp('10:00');
    assert.deepEqual(d.ocupado.filter((o) => o.que === 'Sin sacerdote disponible').map((o) => [o.desde, o.hasta]), [['09:00', '12:00']]);
    assert.deepEqual(d.verificacion, { libre: false, motivo: 'A esa hora no hay un sacerdote disponible' });
    assert.equal((await disp('13:00')).verificacion.libre, true);

    const w = (await q('SELECT web.f_pagina_publica($1) d', [slug]))[0].d;
    assert.deepEqual(w.sin_atencion, [{ clero: 'Luis Rojas', cuando: 'los miércoles de 09:00 a 12:00', motivo: 'Atención en el colegio' }]);

    // Con un sacerdote libre, la hora se puede pedir.
    await comoApp(secretaria, a);
    assert.equal((await llamar('parroquia.p_gestion_agenda', { transaccion: 'ANULAR_AGENDA', id: ids[0] })).correcto, true);
    d = await disp('10:00');
    assert.equal(d.verificacion.libre, true);
    assert.equal(d.ocupado.filter((o) => o.que === 'Sin sacerdote disponible').length, 0);
  });
});

describe('directorio de parroquias', () => {
  it('lista las parroquias activas, busca sin acentos y respeta quien no quiere aparecer', async () => {
    const admin = await usuario('admin.dir@prueba.bo', 'SUPERADMIN');
    const p = await crearParroquia(admin, 'Parroquia Nuestra Señora de Copacabana Dir', 'parroco.dir@prueba.bo');
    const parroco = await idPorCorreo('parroco.dir@prueba.bo');
    const nombres = async (texto) => {
      await c.query('RESET ROLE');
      await c.query('SET LOCAL ROLE pc_app');
      return (await q('SELECT web.f_directorio($1, NULL) d', [texto]))[0].d.parroquias.map((x) => x.nombre);
    };
    assert.ok((await nombres('senora copacabana dir')).includes('Parroquia Nuestra Señora de Copacabana Dir'), 'busca sin acentos');
    await comoDueno();
    assert.ok(!(await nombres('')).some((x) => x === 'Contabilidad del Párroco Control'), 'el lugar de la empresa no aparece');
    await comoApp(parroco, p);
    const r = await llamar('web.p_directorio', { en_directorio: false });
    assert.equal(r.correcto, true, r.notificacion);
    assert.equal((await q('SELECT web.f_pagina() d'))[0].d.pagina.en_directorio, false);
    assert.ok(!(await nombres('copacabana dir')).length, 'ya no aparece');
    await comoDueno();
    await q(`UPDATE parroquia.parroquias SET tipo = 'MOVIMIENTO' WHERE id_parroquia = $1`, [p]);
    await q('UPDATE web.paginas SET en_directorio = true WHERE id_parroquia = $1', [p]);
    assert.ok(!(await nombres('copacabana dir')).length, 'los movimientos no aparecen');
  });
});

describe('licencias de instalaciones locales en la base', () => {
  it('emite con lo pagado, renueva cuando hay más tiempo y respeta la revocación', async () => {
    const admin = await usuario('admin.lic@prueba.bo', 'SUPERADMIN');
    const p = await crearParroquia(admin, 'Parroquia Licencia Local', 'parroco.lic@prueba.bo');
    await comoDueno();
    const [{ id_suscripcion: susc }] = await q('SELECT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = $1', [p]);
    await comoApp(admin, null);
    const emitir = (d) => llamar('empresa.p_gestion_licencia', { transaccion: 'EMITIR_LICENCIA', id_suscripcion: susc, ...d });
    assert.match((await emitir({ codigo_instalacion: 'abc' })).notificacion, /XXXX-XXXX-XXXX/);
    const r = await emitir({ codigo_instalacion: 'abcd-efgh-jkmn' });
    assert.equal(r.correcto, true, r.notificacion);
    const [{ c }] = await q('SELECT empresa.f_contenido_licencia($1) c', [r.datoadicional]);
    assert.equal(c.codigo_instalacion, 'ABCD-EFGH-JKMN');
    assert.deepEqual(c.parroquias.map((x) => x.nombre), ['Parroquia Licencia Local']);
    assert.equal(c.titular.correo, 'parroco.lic@prueba.bo');
    const [{ hasta }] = await q('SELECT (empresa.f_situacion($1) ->> \'vence\') hasta', [susc]);
    assert.equal(c.vigente_hasta, hasta, 'la vigencia es lo pagado (aquí, el uso gratis)');
    await q('SELECT empresa.f_guardar_firma_licencia($1, $2)', [r.datoadicional, 'texto-firmado']);

    // Sin más tiempo pagado no se renueva; con más tiempo, sí, y la anterior queda reemplazada.
    assert.match((await q('SELECT empresa.f_renovar_licencia($1, $2) r', [r.datoadicional, 'ABCD-EFGH-JKMN']))[0].r.motivo, /más tiempo pagado/);
    await comoDueno();
    await q('UPDATE empresa.suscripciones SET fecha_fin_gratis = fecha_fin_gratis + 60 WHERE id_suscripcion = $1', [susc]);
    const [{ r: ren }] = await q('SELECT empresa.f_renovar_licencia($1, $2) r', [r.datoadicional, 'ABCD-EFGH-JKMN']);
    assert.ok(ren.id > r.datoadicional, JSON.stringify(ren));
    assert.equal((await q('SELECT estado FROM empresa.licencias_locales WHERE id_licencia = $1', [r.datoadicional]))[0].estado, 'REEMPLAZADA');
    assert.match((await q('SELECT empresa.f_renovar_licencia($1, $2) r', [r.datoadicional, 'ZZZZ-ZZZZ-ZZZZ']))[0].r.motivo, /no tiene registrada/);

    await comoApp(admin, null);
    assert.equal((await llamar('empresa.p_gestion_licencia', { transaccion: 'REVOCAR_LICENCIA', id: ren.id, motivo: 'Dejó de pagar' })).correcto, true);
    await comoDueno();
    assert.match((await q('SELECT empresa.f_renovar_licencia($1, $2) r', [ren.id, 'ABCD-EFGH-JKMN']))[0].r.motivo, /revocada/);
    const parroco = await idPorCorreo('parroco.lic@prueba.bo');
    await comoApp(parroco, p);
    assert.match((await llamar('empresa.p_gestion_licencia', { transaccion: 'EMITIR_LICENCIA', id_suscripcion: susc, codigo_instalacion: 'ABCD-EFGH-JKMN' })).notificacion, /denegada/);
  });
});
