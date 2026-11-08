// Fase 9 (8): viajes y peregrinaciones, etapa 2 (módulo 3.14): pagos, cuentas, reembolsos y pago del servicio.
//
// Plan de pagos: cada participante debe el precio de su opción y puede pagarlo de una vez o abonar las veces que quiera,
// sin montos fijos. El organizador fija un plan de cuotas ideal (monto o porcentaje del precio, con fecha límite) que
// sirve para saber quién va al día; cumplida cada fecha, el sistema avisa por correo a quien no llegó y manda la lista al
// organizador y a cada coordinador (sólo su delegación). El monto de inscripción es el primer pago que confirma la
// inscripción: si el participante sube un comprobante que lo cubre, queda confirmada; si es menor, el organizador o el
// coordinador deciden (confirmarla igual, devolver el dinero o liberar el cupo). Nada se libera solo.
//
// Cuentas del viaje: de banco (con QR, para que los participantes paguen) y de efectivo (cada una a cargo de un
// organizador o coordinador). Cada cuenta tiene su moneda. Si el dinero llega en otra moneda que la del viaje, quien
// confirma anota el monto que se abona en la moneda del viaje: el tipo de cambio es el real de cada operación, no uno
// fijo. Los traspasos (depositar el efectivo en el banco, cambiar moneda) mueven el dinero entre cuentas, así que el
// organizador sabe en todo momento dónde está. Contabilidad simplificada: ingresos, gastos por categoría (configurables),
// traspasos y reembolsos, con comprobante. En una parroquia con Contabilidad, las cuentas en bolivianos son las suyas
// (se eligen las de banco; el efectivo va a la caja de cada persona) y todo lo del viaje entra con su centro de costo.
//
// Reembolsos: el organizador fija tramos (hasta tantos días antes de la salida se devuelve tal porcentaje), si el monto
// de inscripción se devuelve y un aviso propio (por ejemplo, cuando ya contrató transporte u hospedaje). Los puede cambiar
// cuando quiera. El sistema sugiere el monto; devolver más es un reembolso excepcional, siempre permitido con motivo.
//
// Fechas: un pago, un ingreso o un traspaso, desde que se creó el viaje hasta hoy; un gasto puede ser anterior (hasta hoy); se registran hasta los meses configurados después del
// regreso (2 por defecto). Las fechas límite de las cuotas, desde hoy hasta la salida.
//
// Pago del servicio: quien organiza paga cada cobro mensual con el QR de una cuenta de la empresa y sube el comprobante;
// la empresa lo confirma o lo rechaza. Con un cobro impago, a los 15 días el viaje queda sólo para consulta (suspensión
// temporal) y a los 30 nadie entra salvo para pagar (definitiva); los días se configuran. La empresa puede dar días de
// prórroga a un viaje o acordar un pago único que reemplaza los cobros mensuales (es la excepción).
import { up as etapa1 } from './1835100000000_peregrinaciones.js';

export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, peregrinaciones, contabilidad, comun, grupos, web, pastoral, parroquia, empresa, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const AUD = `id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz`;
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const MONTO = `'^[0-9]{1,9}([.][0-9]{1,2})?$'`;
const fechaValida = (campo) => `(COALESCE(${campo}, '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')`;
const acciones = (tabla, estado) => `(SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('${tabla}', ${estado}) a)`;
const estadoDe = (tabla, estado, campo) => `(SELECT s.${campo} FROM workflow.wf_estados s WHERE s.tabla = '${tabla}' AND s.estado = ${estado})`;

let n = 0;
const parche = (firma, pares) => {
  const lit = (t) => { n += 1; return `$p${n}$${t}$p${n}$`; };
  const pasos = pares.map(([a, b]) => `
      IF position(${lit(a)} IN d) = 0 THEN RAISE EXCEPTION 'No se encontró el texto a cambiar en ${firma}: %', ${lit(a.slice(0, 80))}; END IF;
      d := replace(d, ${lit(a)}, ${lit(b)});`).join('');
  return `
    DO $parche$
    DECLARE d text := pg_get_functiondef('${firma}'::regprocedure);
    BEGIN${pasos}
      EXECUTE d;
    END $parche$;`;
};
const inverso = (pares) => pares.map(([a, b]) => [b, a]).reverse();

// Las funciones que esta etapa reescribe enteras se restauran desde la etapa 1 al bajar.
const ETAPA1 = (() => { const s = []; etapa1({ sql: (x) => s.push(x) }); return s.join('\n'); })();
const original = (inicio) => {
  const a = ETAPA1.indexOf(inicio);
  const b = ETAPA1.indexOf('$$;', a);
  if (a < 0 || b < 0) throw new Error(`No se encontró ${inicio}`);
  return ETAPA1.slice(a, b + 3).replace('CREATE FUNCTION', 'CREATE OR REPLACE FUNCTION');
};

const CONSULTA_ANTES = `notificacion := 'El servicio de este viaje terminó: queda sólo para consulta'; RETURN;`;
const PARCHES = [
  // Un viaje suspendido por falta de pago queda sólo para consulta; en la definitiva sólo entra quien maneja todos, para pagar.
  ['peregrinaciones.f_solo_consulta(integer)', [[`current_date > v.servicio_hasta FROM peregrinaciones.viajes v WHERE v.id_viaje = p_viaje), false)`,
    `current_date > v.servicio_hasta FROM peregrinaciones.viajes v WHERE v.id_viaje = p_viaje), false) OR peregrinaciones.f_suspension(p_viaje) IS NOT NULL`]]],
  ['peregrinaciones.f_rol_en(integer)', [[`WHEN peregrinaciones.f_gestiona() THEN 'GESTION'`,
    `WHEN peregrinaciones.f_suspension(p_viaje) = 'DEFINITIVA' AND NOT peregrinaciones.f_gestiona() THEN NULL
        WHEN peregrinaciones.f_gestiona() THEN 'GESTION'`]]],
  ['peregrinaciones.f_mis_viajes()', [[`AND i.id_usuario = workflow.f_ctx_usuario() AND i.estado IN ('INSCRITA', 'RETIRADA')`,
    `AND i.id_usuario = workflow.f_ctx_usuario() AND i.estado IN ('INSCRITA', 'RETIRADA') AND peregrinaciones.f_suspension(v.id_viaje) IS DISTINCT FROM 'DEFINITIVA'`]]],
  ['peregrinaciones.f_inscripcion_abierta(peregrinaciones.viajes)', [[`AND peregrinaciones.f_hay_cupo(v.id_viaje)`,
    `AND peregrinaciones.f_hay_cupo(v.id_viaje) AND peregrinaciones.f_suspension(v.id_viaje) IS NULL`]]],
  ['peregrinaciones.f_viaje(integer)', [
    [`IF v_rol IS NULL THEN RETURN NULL; END IF;`,
      `IF v_rol IS NULL THEN RETURN NULL; END IF;
      IF peregrinaciones.f_suspension(p_viaje) = 'DEFINITIVA' THEN
        RETURN (SELECT jsonb_build_object('id', w.id_viaje, 'codigo', w.codigo, 'titulo', w.titulo, 'suspension', 'DEFINITIVA', 'mi_rol', v_rol, 'maneja', false,
                                          'solo_consulta', true, 'servicio', peregrinaciones.f_servicio(p_viaje)) FROM peregrinaciones.viajes w WHERE w.id_viaje = p_viaje);
      END IF;`],
    [`'servicio', CASE WHEN v_rol IN ('GESTION', 'ORGANIZADOR') THEN peregrinaciones.f_servicio(p_viaje) END);`,
      `'servicio', CASE WHEN v_rol IN ('GESTION', 'ORGANIZADOR') THEN peregrinaciones.f_servicio(p_viaje) END,
        'suspension', peregrinaciones.f_suspension(p_viaje), 'motivo_consulta', CASE WHEN peregrinaciones.f_solo_consulta(p_viaje) THEN peregrinaciones.f_motivo_consulta(p_viaje) END);`]]],
  ['peregrinaciones.p_gestion_viaje(text,boolean,text,integer,integer)', [[CONSULTA_ANTES, `notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN;`]]],
  ['peregrinaciones.p_gestion_inscripcion(text,boolean,text,integer,integer)', [[CONSULTA_ANTES, `notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN;`]]],
  ['peregrinaciones.p_gestion_equipo(text,boolean,text,integer,integer)', [[CONSULTA_ANTES, `notificacion := peregrinaciones.f_motivo_consulta(v_viaje); RETURN;`]]],
  // Con un pago único acordado ya no se generan cobros mensuales.
  ['peregrinaciones.f_generar_cargos()', [
    [`WHERE v.servicio_desde IS NOT NULL AND v.servicio_desde < date_trunc('month', current_date)`, `WHERE v.pago_unico IS NULL AND v.servicio_desde IS NOT NULL AND v.servicio_desde < date_trunc('month', current_date)`],
    [`ON CONFLICT (id_viaje, mes) DO NOTHING`, `ON CONFLICT (id_viaje, mes) WHERE tipo = 'MENSUAL' DO NOTHING`]]],
  ['peregrinaciones.p_gestion_tarifa(text,boolean,text,integer,integer)', [
    [`UPDATE empresa.tarifa_peregrinacion SET cuota_mensual`,
      `IF COALESCE(j ->> 'dias_suspension_temporal', '') !~ '^[0-9]{1,3}$' OR COALESCE(j ->> 'dias_suspension_definitiva', '') !~ '^[0-9]{1,3}$'
         OR (j ->> 'dias_suspension_temporal')::integer < 1 OR (j ->> 'dias_suspension_definitiva')::integer > 365
         OR (j ->> 'dias_suspension_definitiva')::integer <= (j ->> 'dias_suspension_temporal')::integer THEN
        notificacion := 'La suspensión temporal va desde 1 día y la definitiva, después de la temporal y hasta 365 días'; RETURN;
      END IF;
      IF COALESCE(j ->> 'meses_gastos', '') !~ '^[0-9]{1,2}$' OR (j ->> 'meses_gastos')::integer > 12 THEN notificacion := 'Los meses para registrar gastos después del regreso van de 0 a 12'; RETURN; END IF;
      UPDATE empresa.tarifa_peregrinacion SET dias_suspension_temporal = (j ->> 'dias_suspension_temporal')::integer, dias_suspension_definitiva = (j ->> 'dias_suspension_definitiva')::integer,
             meses_gastos = (j ->> 'meses_gastos')::integer, cuota_mensual`]]],
];

const G = 'PEREGRINACIONES_GESTION';
const E = 'PEREGRINACIONES_EQUIPO';
const P = 'PEREGRINACIONES_PARTICIPANTE';
const TABLAS = {
  CUENTAS_VIAJE: ['cuentas', 'Cuentas de dinero de cada viaje', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVA', 'Activa', 'exito'], ['INACTIVA', 'Inactiva', 'neutro']], [
    ['CREAR_CUENTA_VIAJE', 'Nueva cuenta', 'account_balance_wallet', [['INICIAL', 'ACTIVA']], [G, E]],
    ['EDITAR_CUENTA_VIAJE', 'Editar', 'edit', [['ACTIVA', 'ACTIVA']], [G, E]],
    ['INHABILITAR_CUENTA_VIAJE', 'Inhabilitar', 'block', [['ACTIVA', 'INACTIVA']], [G, E]],
    ['HABILITAR_CUENTA_VIAJE', 'Habilitar', 'check_circle', [['INACTIVA', 'ACTIVA']], [G, E]]]],
  PAGOS_VIAJE: ['pagos', 'Pagos de los participantes', [['INICIAL', 'Inicio del registro', 'neutro'], ['ENVIADO', 'Por verificar', 'alerta'], ['CONFIRMADO', 'Confirmado', 'exito'],
    ['RECHAZADO', 'Rechazado', 'peligro'], ['ANULADO', 'Anulado', 'neutro']], [
    ['SUBIR_PAGO_VIAJE', 'Subir comprobante', 'upload_file', [['INICIAL', 'ENVIADO']], [P]],
    ['REGISTRAR_PAGO_VIAJE', 'Registrar pago', 'payments', [['INICIAL', 'CONFIRMADO']], [G, E]],
    ['CONFIRMAR_PAGO_VIAJE', 'Confirmar', 'task_alt', [['ENVIADO', 'CONFIRMADO']], [G, E]],
    ['RECHAZAR_PAGO_VIAJE', 'Rechazar', 'cancel', [['ENVIADO', 'RECHAZADO']], [G, E]],
    ['ANULAR_PAGO_VIAJE', 'Anular', 'block', [['CONFIRMADO', 'ANULADO']], [G, E]]]],
  REEMBOLSOS_VIAJE: ['reembolsos', 'Reembolsos a los participantes', [['INICIAL', 'Inicio del registro', 'neutro'], ['REGISTRADO', 'Devuelto', 'exito'], ['ANULADO', 'Anulado', 'neutro']], [
    ['REGISTRAR_REEMBOLSO', 'Registrar reembolso', 'currency_exchange', [['INICIAL', 'REGISTRADO']], [G, E]],
    ['ANULAR_REEMBOLSO', 'Anular', 'block', [['REGISTRADO', 'ANULADO']], [G, E]]]],
  MOVIMIENTOS_VIAJE: ['movimientos', 'Ingresos, gastos y traspasos de cada viaje', [['INICIAL', 'Inicio del registro', 'neutro'], ['REGISTRADO', 'Registrado', 'exito'], ['ANULADO', 'Anulado', 'neutro']], [
    ['REGISTRAR_MOVIMIENTO_VIAJE', 'Registrar', 'add', [['INICIAL', 'REGISTRADO']], [G, E]],
    ['ANULAR_MOVIMIENTO_VIAJE', 'Anular', 'block', [['REGISTRADO', 'ANULADO']], [G, E]]]],
};
const flujo = () => Object.entries(TABLAS).map(([tabla, [nombre, desc, estados, trs]]) => `
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion, modulo_comercial) VALUES (${q(tabla)}, 'PEREGRINACIONES', 'peregrinaciones', ${q(nombre)}, ${q(desc)}, 'PEREGRINACIONES');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ${estados.map(([e, d, t], i) => `(${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i})`).join(', ')};
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ${trs.map(([t, d, i], k) => `(${q(tabla)}, ${q(t)}, ${q(d)}, ${q(i)}, ${k + 1})`).join(', ')};
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ${trs.flatMap(([t, , , pasos]) => pasos.map(([a, b]) => `(${q(tabla)}, ${q(a)}, ${q(t)}, ${q(b)})`)).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ${trs.flatMap(([t, , , , roles]) => roles.map((r) => `(${q(r)}, ${q(tabla)}, ${q(t)})`)).join(', ')};`).join('\n');

// Transacciones nuevas en tablas de la etapa 1.
const AGREGADAS = [
  ['VIAJES', 'CONFIGURAR_PAGOS', 'Plan de pagos y reembolsos', 'request_quote', 10, [['BORRADOR', 'BORRADOR'], ['ABIERTA', 'ABIERTA'], ['CERRADA', 'CERRADA']], [G, E]],
  ['INSCRIPCIONES_VIAJE', 'CONFIRMAR_INSCRIPCION', 'Confirmar inscripción', 'verified', 10, [['INSCRITA', 'INSCRITA']], [G, E]],
  ['CARGOS_PEREGRINACION', 'ENVIAR_PAGO_SERVICIO', 'Pagar', 'upload_file', 10, [['PENDIENTE', 'ENVIADO']], [G]],
  ['CARGOS_PEREGRINACION', 'RECHAZAR_PAGO_SERVICIO', 'Rechazar el pago', 'cancel', 11, [['ENVIADO', 'PENDIENTE']], ['EMPRESA_ADMIN']],
];
const agregadas = () => AGREGADAS.map(([tabla, t, d, i, o, pasos, roles]) => `
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES (${q(tabla)}, ${q(t)}, ${q(d)}, ${q(i)}, ${o});
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ${pasos.map(([a, b]) => `(${q(tabla)}, ${q(a)}, ${q(t)}, ${q(b)})`).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ${roles.map((r) => `(${q(r)}, ${q(tabla)}, ${q(t)})`).join(', ')};`).join('\n');

const CATEGORIAS = [['TRANSPORTE', 'Transporte', 'GASTO'], ['ALOJAMIENTO', 'Hospedaje', 'GASTO'], ['ALIMENTACION', 'Alimentación', 'GASTO'], ['AGENCIA', 'Agencia de viajes', 'GASTO'],
  ['SEGUROS', 'Seguros', 'GASTO'], ['ENTRADAS', 'Entradas y visitas', 'GASTO'], ['TRAMITES', 'Trámites y documentos', 'GASTO'], ['MATERIALES', 'Materiales', 'GASTO'],
  ['OTRO_GASTO', 'Otros gastos', 'GASTO'], ['DONACION', 'Donaciones', 'INGRESO'], ['ACTIVIDAD', 'Actividades para recaudar fondos', 'INGRESO'], ['OTRO_INGRESO', 'Otros ingresos', 'INGRESO']];

const ORIGENES = `'MANUAL', 'COBRO', 'COLECTA', 'PAGO_CLERO', 'AJUSTE', 'ARQUEO', 'ENTREGA_ARQ', 'MEJORA', 'PLANILLA', 'PERSONAL', 'TICKET'`;

// ¿Quién ve qué en el viaje? Organizadores, gestión y consulta: todo. Coordinador: su delegación y sus cajas.
const VE_INSCRITO = `(v_rol IN ('GESTION', 'ORGANIZADOR', 'CONSULTA') OR i.id_delegacion = ANY (v_mis))`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- columnas nuevas
    ALTER TABLE empresa.tarifa_peregrinacion
      ADD COLUMN dias_suspension_temporal integer NOT NULL DEFAULT 15 CHECK (dias_suspension_temporal BETWEEN 1 AND 365),
      ADD COLUMN dias_suspension_definitiva integer NOT NULL DEFAULT 30 CHECK (dias_suspension_definitiva BETWEEN 2 AND 365),
      ADD COLUMN meses_gastos integer NOT NULL DEFAULT 2 CHECK (meses_gastos BETWEEN 0 AND 12),
      ADD CONSTRAINT tarifa_suspension_orden CHECK (dias_suspension_definitiva > dias_suspension_temporal);

    ALTER TABLE peregrinaciones.viajes
      ADD COLUMN monto_inscripcion numeric(12, 2) CHECK (monto_inscripcion > 0),
      ADD COLUMN reembolsa_inscripcion boolean NOT NULL DEFAULT false,
      ADD COLUMN aviso_reembolso varchar(1000),
      ADD COLUMN id_centro integer REFERENCES contabilidad.centros_costo (id_centro),
      ADD COLUMN prorroga_hasta date,
      ADD COLUMN prorroga_motivo varchar(300),
      ADD COLUMN pago_unico numeric(12, 2) CHECK (pago_unico >= 0);

    ALTER TABLE peregrinaciones.inscripciones
      ADD COLUMN confirmada_en timestamptz,
      ADD COLUMN confirmacion varchar(10) CHECK (confirmacion IN ('PAGO', 'MANUAL')),
      ADD COLUMN id_confirmada_por integer REFERENCES workflow.wf_usuario (id_usuario),
      ADD CONSTRAINT inscripciones_confirmacion CHECK ((confirmada_en IS NULL) = (confirmacion IS NULL));

    ALTER TABLE peregrinaciones.cargos
      ADD COLUMN tipo varchar(10) NOT NULL DEFAULT 'MENSUAL' CHECK (tipo IN ('MENSUAL', 'UNICO')),
      ADD COLUMN id_cuenta_cobro integer REFERENCES empresa.cuentas_cobro (id_cuenta_cobro),
      ADD COLUMN comprobante_archivo varchar(80),
      ADD COLUMN comprobante_tipo varchar(40),
      ADD COLUMN fecha_envio timestamptz;
    ALTER TABLE peregrinaciones.cargos DROP CONSTRAINT cargos_id_viaje_mes_key;
    CREATE UNIQUE INDEX ux_cargos_mes ON peregrinaciones.cargos (id_viaje, mes) WHERE tipo = 'MENSUAL';
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ('CARGOS_PEREGRINACION', 'ENVIADO', 'Pago por confirmar', 'info', 3);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ('CARGOS_PEREGRINACION', 'ENVIADO', 'MARCAR_PAGADO', 'PAGADO');
    ${agregadas()}

    -- ---------------------------------------------------------------- tablas
    CREATE TABLE peregrinaciones.cuotas (
      id_cuota integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      orden integer NOT NULL,
      fecha_limite date NOT NULL,
      tipo varchar(10) NOT NULL CHECK (tipo IN ('MONTO', 'PORCENTAJE')),
      valor numeric(12, 2) NOT NULL CHECK (valor > 0),
      descripcion varchar(120),
      avisado_en timestamptz,
      CHECK (tipo = 'MONTO' OR valor <= 100)
    );
    CREATE INDEX ix_cuotas_viaje ON peregrinaciones.cuotas (id_viaje, fecha_limite);

    CREATE TABLE peregrinaciones.tramos_reembolso (
      id_tramo integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      dias_antes integer NOT NULL CHECK (dias_antes BETWEEN 0 AND 730),
      porcentaje numeric(5, 2) NOT NULL CHECK (porcentaje BETWEEN 0 AND 100),
      UNIQUE (id_viaje, dias_antes)
    );

    CREATE TABLE peregrinaciones.cuentas (
      id_cuenta integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      tipo varchar(10) NOT NULL CHECK (tipo IN ('BANCO', 'EFECTIVO')),
      nombre varchar(120) NOT NULL,
      banco varchar(120),
      numero varchar(40),
      titular varchar(160),
      id_moneda integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      id_responsable integer REFERENCES workflow.wf_usuario (id_usuario),
      id_cuenta_contable integer REFERENCES contabilidad.cuentas (id_cuenta),
      para_pagos boolean NOT NULL DEFAULT true,
      qr_archivo varchar(80),
      qr_tipo varchar(20),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK ((tipo = 'EFECTIVO') = (id_responsable IS NOT NULL)),
      CHECK (tipo = 'BANCO' OR NOT para_pagos)
    );
    CREATE INDEX ix_cuentas_viaje ON peregrinaciones.cuentas (id_viaje);

    CREATE TABLE peregrinaciones.pagos (
      id_pago integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_inscripcion integer NOT NULL REFERENCES peregrinaciones.inscripciones (id_inscripcion),
      id_cuenta integer NOT NULL REFERENCES peregrinaciones.cuentas (id_cuenta),
      canal varchar(10) NOT NULL CHECK (canal IN ('LINEA', 'EQUIPO')),
      fecha date NOT NULL,
      monto numeric(12, 2) NOT NULL CHECK (monto > 0),
      monto_abonado numeric(12, 2) CHECK (monto_abonado > 0),
      referencia varchar(80),
      nota varchar(300),
      comprobante_archivo varchar(80),
      comprobante_tipo varchar(40),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK (estado <> 'CONFIRMADO' OR monto_abonado IS NOT NULL)
    );
    CREATE INDEX ix_pagos_inscripcion ON peregrinaciones.pagos (id_inscripcion, estado);

    CREATE TABLE peregrinaciones.reembolsos (
      id_reembolso integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_inscripcion integer NOT NULL REFERENCES peregrinaciones.inscripciones (id_inscripcion),
      id_cuenta integer NOT NULL REFERENCES peregrinaciones.cuentas (id_cuenta),
      fecha date NOT NULL,
      monto numeric(12, 2) NOT NULL CHECK (monto > 0),
      monto_descontado numeric(12, 2) NOT NULL CHECK (monto_descontado > 0),
      sugerido numeric(12, 2) NOT NULL,
      porcentaje numeric(5, 2),
      excepcional boolean NOT NULL,
      referencia varchar(80),
      motivo varchar(300) NOT NULL,
      motivo_anulacion varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE INDEX ix_reembolsos_inscripcion ON peregrinaciones.reembolsos (id_inscripcion, estado);

    CREATE TABLE peregrinaciones.movimientos (
      id_movimiento integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_viaje integer NOT NULL REFERENCES peregrinaciones.viajes (id_viaje),
      tipo varchar(10) NOT NULL CHECK (tipo IN ('INGRESO', 'GASTO', 'TRASPASO')),
      fecha date NOT NULL,
      id_cuenta integer NOT NULL REFERENCES peregrinaciones.cuentas (id_cuenta),
      id_cuenta_destino integer REFERENCES peregrinaciones.cuentas (id_cuenta),
      monto numeric(12, 2) NOT NULL CHECK (monto > 0),
      monto_destino numeric(12, 2) CHECK (monto_destino > 0),
      id_categoria integer REFERENCES parametricas.par_clasificador (id_clasificador),
      descripcion varchar(300) NOT NULL,
      referencia varchar(80),
      adjunto varchar(80),
      adjunto_tipo varchar(40),
      origen varchar(10) NOT NULL CHECK (origen IN ('MANUAL', 'PAGO', 'REEMBOLSO')),
      id_origen integer,
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK ((tipo = 'TRASPASO') = (id_cuenta_destino IS NOT NULL)),
      CHECK ((tipo = 'TRASPASO') = (monto_destino IS NOT NULL)),
      CHECK (id_cuenta <> id_cuenta_destino),
      CHECK (origen = 'MANUAL' OR id_origen IS NOT NULL)
    );
    CREATE INDEX ix_movimientos_viaje ON peregrinaciones.movimientos (id_viaje, fecha DESC);
    CREATE INDEX ix_movimientos_cuenta ON peregrinaciones.movimientos (id_cuenta);
    CREATE INDEX ix_movimientos_destino ON peregrinaciones.movimientos (id_cuenta_destino) WHERE id_cuenta_destino IS NOT NULL;
    CREATE UNIQUE INDEX ux_movimientos_origen ON peregrinaciones.movimientos (origen, id_origen) WHERE origen <> 'MANUAL' AND estado = 'REGISTRADO';

    REVOKE ALL ON peregrinaciones.cuotas, peregrinaciones.tramos_reembolso, peregrinaciones.cuentas, peregrinaciones.pagos, peregrinaciones.reembolsos, peregrinaciones.movimientos FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.cuentas FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_cuenta');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.pagos FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_pago');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.reembolsos FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_reembolso');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.movimientos FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_movimiento');
    ${flujo()}

    -- Lo del viaje entra a la Contabilidad de la parroquia con su centro de costo.
    ALTER TABLE contabilidad.movimientos DROP CONSTRAINT movimientos_origen_check;
    ALTER TABLE contabilidad.movimientos ADD CONSTRAINT movimientos_origen_check CHECK (origen IN (${ORIGENES}, 'VIAJE'));
    INSERT INTO contabilidad.categorias (id_parroquia, tipo, codigo, nombre, estado, transaccion) VALUES
      (NULL, 'INGRESO', 'PEREGRINACIONES', 'Peregrinaciones (pagos y aportes)', 'ACTIVA', 'CREAR_CATEGORIA'),
      (NULL, 'GASTO', 'PEREGRINACIONES_GASTO', 'Peregrinaciones (gastos y reembolsos)', 'ACTIVA', 'CREAR_CATEGORIA');
    INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, transaccion)
    SELECT id_clasificador, 'PEREGRINACION', 'Peregrinación', 10, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = 'TIPO_CENTRO_COSTO' AND id_padre IS NULL;
    INSERT INTO parametricas.par_clasificador (codigo, nombre, configurable_parroquia, transaccion) VALUES ('CATEGORIA_VIAJE', 'Categorías de ingresos y gastos de los viajes', true, 'CREAR_CLASIFICADOR');
    ${CATEGORIAS.map(([c, nm, t], i) => `INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, transaccion)
    SELECT id_clasificador, ${q(c)}, ${q(nm)}, ${i + 1}, ${q(JSON.stringify({ tipo: t }))}::jsonb, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = 'CATEGORIA_VIAJE' AND id_padre IS NULL;`).join('\n    ')}
  `);

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- suspensión del servicio
    -- Días desde que se generó el cobro impago más antiguo. Una prórroga vigente la levanta.
    CREATE FUNCTION peregrinaciones.f_suspension(p_viaje integer) RETURNS varchar
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN v.prorroga_hasta >= current_date OR x.dias IS NULL THEN NULL
                  WHEN x.dias >= t.dias_suspension_definitiva THEN 'DEFINITIVA'
                  WHEN x.dias >= t.dias_suspension_temporal THEN 'TEMPORAL' END
        FROM peregrinaciones.viajes v CROSS JOIN empresa.tarifa_peregrinacion t
        CROSS JOIN LATERAL (SELECT current_date - min(k.fecha_creado::date) AS dias FROM peregrinaciones.cargos k WHERE k.id_viaje = v.id_viaje AND k.estado = 'PENDIENTE') x
       WHERE v.id_viaje = p_viaje
    $$;

    CREATE FUNCTION peregrinaciones.f_motivo_consulta(p_viaje integer) RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE peregrinaciones.f_suspension(p_viaje)
        WHEN 'TEMPORAL' THEN 'El servicio de este viaje está suspendido por un cobro impago: queda sólo para consulta hasta que se pague'
        WHEN 'DEFINITIVA' THEN 'El servicio de este viaje está suspendido por un cobro impago'
        ELSE 'El servicio de este viaje terminó: queda sólo para consulta' END
    $$;

    -- ---------------------------------------------------------------- utilidades de dinero
    CREATE FUNCTION peregrinaciones.f_saldo_cuenta(p_cuenta integer) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(sum(CASE WHEN m.id_cuenta_destino = p_cuenta THEN m.monto_destino WHEN m.tipo = 'INGRESO' THEN m.monto ELSE -m.monto END), 0)
        FROM peregrinaciones.movimientos m WHERE (m.id_cuenta = p_cuenta OR m.id_cuenta_destino = p_cuenta) AND m.estado = 'REGISTRADO'
    $$;

    -- Lo abonado (confirmado) menos lo devuelto, en la moneda del viaje.
    CREATE FUNCTION peregrinaciones.f_neto(p_inscripcion integer) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE((SELECT sum(monto_abonado) FROM peregrinaciones.pagos WHERE id_inscripcion = p_inscripcion AND estado = 'CONFIRMADO'), 0)
           - COALESCE((SELECT sum(monto_descontado) FROM peregrinaciones.reembolsos WHERE id_inscripcion = p_inscripcion AND estado = 'REGISTRADO'), 0)
    $$;

    -- Lo que el plan de cuotas pide tener pagado hasta una fecha.
    CREATE FUNCTION peregrinaciones.f_esperado(p_viaje integer, p_precio numeric, p_hasta date) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT LEAST(p_precio, COALESCE(sum(CASE WHEN c.tipo = 'MONTO' THEN c.valor ELSE round(p_precio * c.valor / 100, 2) END), 0))
        FROM peregrinaciones.cuotas c WHERE c.id_viaje = p_viaje AND c.fecha_limite <= p_hasta
    $$;

    -- Hasta cuándo se registran pagos y gastos: los meses configurados después del regreso.
    CREATE FUNCTION peregrinaciones.f_ventana(p_viaje integer) RETURNS date
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT (v.fecha_regreso + make_interval(months => t.meses_gastos))::date FROM peregrinaciones.viajes v CROSS JOIN empresa.tarifa_peregrinacion t WHERE v.id_viaje = p_viaje
    $$;

    -- Porcentaje de la política de reembolso que rige hoy (el tramo con más días que todavía se cumple).
    CREATE FUNCTION peregrinaciones.f_porcentaje_reembolso(p_viaje integer) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN v.estado = 'CANCELADO' THEN 100
                  ELSE COALESCE((SELECT t.porcentaje FROM peregrinaciones.tramos_reembolso t WHERE t.id_viaje = v.id_viaje AND v.fecha_salida - current_date >= t.dias_antes
                                  ORDER BY t.dias_antes DESC LIMIT 1), 0) END
        FROM peregrinaciones.viajes v WHERE v.id_viaje = p_viaje
    $$;

    -- Lo que la política sugiere devolver hoy a un participante, en la moneda del viaje.
    CREATE FUNCTION peregrinaciones.f_reembolso_sugerido(p_inscripcion integer) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT GREATEST(round((x.neto - CASE WHEN v.estado <> 'CANCELADO' AND NOT v.reembolsa_inscripcion AND v.monto_inscripcion IS NOT NULL THEN LEAST(x.neto, v.monto_inscripcion) ELSE 0 END)
                            * peregrinaciones.f_porcentaje_reembolso(v.id_viaje) / 100, 2), 0)
        FROM peregrinaciones.inscripciones i JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje
        CROSS JOIN LATERAL (SELECT peregrinaciones.f_neto(i.id_inscripcion) AS neto) x
       WHERE i.id_inscripcion = p_inscripcion
    $$;

    -- Estado de cuenta de un participante, en la moneda del viaje.
    CREATE FUNCTION peregrinaciones.f_cuenta_inscrito(p_inscripcion integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('precio', o.precio, 'abonado', x.abonado, 'reembolsado', x.reembolsado, 'neto', x.abonado - x.reembolsado,
               'saldo', GREATEST(o.precio - (x.abonado - x.reembolsado), 0), 'excedente', GREATEST(x.abonado - x.reembolsado - o.precio, 0),
               'por_verificar', x.enviados, 'esperado', e.esperado, 'falta_cuotas', GREATEST(e.esperado - (x.abonado - x.reembolsado), 0),
               'atrasado', i.estado = 'INSCRITA' AND x.abonado - x.reembolsado < e.esperado,
               'confirmada', i.confirmada_en IS NOT NULL OR v.monto_inscripcion IS NULL, 'confirmacion', i.confirmacion, 'confirmada_en', i.confirmada_en,
               'monto_inscripcion', v.monto_inscripcion)
        FROM peregrinaciones.inscripciones i JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje JOIN peregrinaciones.opciones o ON o.id_opcion = i.id_opcion
        CROSS JOIN LATERAL (SELECT COALESCE((SELECT sum(monto_abonado) FROM peregrinaciones.pagos WHERE id_inscripcion = i.id_inscripcion AND estado = 'CONFIRMADO'), 0) AS abonado,
                                   COALESCE((SELECT sum(monto_descontado) FROM peregrinaciones.reembolsos WHERE id_inscripcion = i.id_inscripcion AND estado = 'REGISTRADO'), 0) AS reembolsado,
                                   (SELECT count(*) FROM peregrinaciones.pagos WHERE id_inscripcion = i.id_inscripcion AND estado = 'ENVIADO') AS enviados) x
        CROSS JOIN LATERAL (SELECT peregrinaciones.f_esperado(v.id_viaje, o.precio, current_date - 1) AS esperado) e
       WHERE i.id_inscripcion = p_inscripcion
    $$;

    -- La inscripción queda confirmada cuando lo pagado (incluidos los comprobantes por verificar en la moneda del viaje)
    -- cubre el monto de inscripción; si un pago se rechaza o se anula y deja de cubrirlo, vuelve a quedar por confirmar,
    -- salvo que la haya confirmado alguien a mano. Devuelve true si quedó confirmada ahora.
    CREATE FUNCTION peregrinaciones.f_revisar_confirmacion(p_inscripcion integer) RETURNS boolean
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      i record;
      v_cubre boolean;
    BEGIN
      SELECT x.id_inscripcion, x.estado, x.confirmada_en, x.confirmacion, v.monto_inscripcion, v.id_moneda INTO i
        FROM peregrinaciones.inscripciones x JOIN peregrinaciones.viajes v ON v.id_viaje = x.id_viaje WHERE x.id_inscripcion = p_inscripcion FOR UPDATE OF x;
      IF i.monto_inscripcion IS NULL OR i.estado <> 'INSCRITA' THEN RETURN false; END IF;
      v_cubre := peregrinaciones.f_neto(p_inscripcion)
               + COALESCE((SELECT sum(g.monto) FROM peregrinaciones.pagos g JOIN peregrinaciones.cuentas c ON c.id_cuenta = g.id_cuenta
                            WHERE g.id_inscripcion = p_inscripcion AND g.estado = 'ENVIADO' AND c.id_moneda = i.id_moneda), 0) >= i.monto_inscripcion;
      IF i.confirmada_en IS NULL AND v_cubre THEN
        UPDATE peregrinaciones.inscripciones SET confirmada_en = now(), confirmacion = 'PAGO', id_confirmada_por = workflow.f_ctx_usuario() WHERE id_inscripcion = p_inscripcion;
        RETURN true;
      END IF;
      IF i.confirmacion = 'PAGO' AND NOT v_cubre THEN
        UPDATE peregrinaciones.inscripciones SET confirmada_en = NULL, confirmacion = NULL, id_confirmada_por = NULL WHERE id_inscripcion = p_inscripcion;
      END IF;
      RETURN false;
    END $$;

    -- ---------------------------------------------------------------- reflejo en Contabilidad (parroquias)
    CREATE FUNCTION peregrinaciones.f_contable(p_viaje integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT pa.tipo = 'PARROQUIA' AND pastoral.f_tiene_modulo(pa.id_parroquia, 'CONTABILIDAD')
        FROM peregrinaciones.viajes v JOIN parroquia.parroquias pa ON pa.id_parroquia = v.id_parroquia WHERE v.id_viaje = p_viaje
    $$;

    CREATE FUNCTION peregrinaciones.f_mes_cerrado(p_cuentas integer[], p_fecha date) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT EXISTS (SELECT 1 FROM peregrinaciones.cuentas c JOIN peregrinaciones.viajes v ON v.id_viaje = c.id_viaje
                      WHERE c.id_cuenta = ANY (p_cuentas) AND c.id_cuenta_contable IS NOT NULL AND contabilidad.f_cerrado(v.id_parroquia, p_fecha))
    $$;

    CREATE FUNCTION peregrinaciones.f_centro(p_viaje integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v peregrinaciones.viajes%ROWTYPE;
      v_id integer;
    BEGIN
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = p_viaje FOR UPDATE;
      IF v.id_centro IS NOT NULL THEN RETURN v.id_centro; END IF;
      INSERT INTO contabilidad.centros_costo (id_parroquia, tipo, nombre, estado, transaccion, id_creado_por)
      VALUES (v.id_parroquia, parametricas.f_clasificador_id('TIPO_CENTRO_COSTO', 'PEREGRINACION'), left(v.titulo, 120), 'ACTIVO', 'CREAR_CENTRO', workflow.f_ctx_usuario())
      RETURNING id_centro INTO v_id;
      UPDATE peregrinaciones.viajes SET id_centro = v_id WHERE id_viaje = p_viaje;
      RETURN v_id;
    END $$;

    -- Cada movimiento del viaje que toca una cuenta de la parroquia entra a su Contabilidad. Un traspaso entre dos cuentas
    -- suyas es una transferencia; si sólo una es suya, es un ingreso o un gasto del viaje.
    CREATE FUNCTION peregrinaciones.f_reflejar(p_mov integer) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      m record;
      a integer;
      b integer;
      v_centro integer;
      v_medio integer;
      v_desc text;
    BEGIN
      SELECT x.*, v.id_parroquia, v.titulo, c.tipo AS tipo_cuenta,
             (SELECT g.canal FROM peregrinaciones.pagos g WHERE x.origen = 'PAGO' AND g.id_pago = x.id_origen) AS canal
        INTO m FROM peregrinaciones.movimientos x JOIN peregrinaciones.viajes v ON v.id_viaje = x.id_viaje JOIN peregrinaciones.cuentas c ON c.id_cuenta = x.id_cuenta
       WHERE x.id_movimiento = p_mov;
      a := (SELECT id_cuenta_contable FROM peregrinaciones.cuentas WHERE id_cuenta = m.id_cuenta);
      b := (SELECT id_cuenta_contable FROM peregrinaciones.cuentas WHERE id_cuenta = m.id_cuenta_destino);
      IF a IS NULL AND b IS NULL THEN RETURN; END IF;
      v_centro := peregrinaciones.f_centro(m.id_viaje);
      v_desc := left(m.titulo || ' · ' || m.descripcion, 300);
      IF m.tipo = 'TRASPASO' AND a IS NOT NULL AND b IS NOT NULL THEN
        INSERT INTO contabilidad.movimientos (id_parroquia, numero, tipo, fecha, id_cuenta, id_cuenta_destino, id_centro, monto, descripcion, referencia, origen, id_origen, estado, transaccion, id_creado_por)
        VALUES (m.id_parroquia, contabilidad.f_numero(m.id_parroquia, m.fecha), 'TRANSFERENCIA', m.fecha, a, b, v_centro, m.monto, v_desc, m.referencia, 'VIAJE', m.id_movimiento,
                'REGISTRADO', 'REGISTRAR_MOVIMIENTO', workflow.f_ctx_usuario());
        RETURN;
      END IF;
      v_medio := parametricas.f_clasificador_id('MEDIO_PAGO', CASE WHEN m.tipo_cuenta = 'EFECTIVO' THEN 'EFECTIVO' WHEN m.canal = 'LINEA' THEN 'QR' ELSE 'TRANSFERENCIA' END);
      IF m.tipo = 'INGRESO' THEN
        PERFORM contabilidad.f_mov_auto(m.id_parroquia, 'VIAJE', m.id_movimiento, 'INGRESO', 'PEREGRINACIONES', a, m.fecha, m.monto, v_medio, m.referencia, v_desc);
      ELSIF m.tipo = 'TRASPASO' AND b IS NOT NULL THEN
        PERFORM contabilidad.f_mov_auto(m.id_parroquia, 'VIAJE', m.id_movimiento, 'INGRESO', 'PEREGRINACIONES', b, m.fecha, m.monto_destino, NULL, m.referencia, v_desc);
      ELSE
        PERFORM contabilidad.f_mov_auto(m.id_parroquia, 'VIAJE', m.id_movimiento, 'GASTO', 'PEREGRINACIONES_GASTO', a, m.fecha, m.monto, v_medio, m.referencia, v_desc);
      END IF;
      UPDATE contabilidad.movimientos SET id_centro = v_centro WHERE origen = 'VIAJE' AND id_origen = m.id_movimiento AND estado = 'REGISTRADO';
    END $$;

    -- Registra un movimiento del viaje (y su reflejo). Devuelve su id.
    CREATE FUNCTION peregrinaciones.f_mover(p_viaje integer, p_tipo text, p_fecha date, p_cuenta integer, p_destino integer, p_monto numeric, p_monto_destino numeric,
                                            p_categoria integer, p_descripcion text, p_referencia text, p_origen text, p_id_origen integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_id integer;
    BEGIN
      INSERT INTO peregrinaciones.movimientos (id_viaje, tipo, fecha, id_cuenta, id_cuenta_destino, monto, monto_destino, id_categoria, descripcion, referencia, origen, id_origen,
                                               estado, transaccion, id_creado_por)
      VALUES (p_viaje, p_tipo, p_fecha, p_cuenta, p_destino, p_monto, p_monto_destino, p_categoria, left(p_descripcion, 300), left(p_referencia, 80), p_origen, p_id_origen,
              'REGISTRADO', 'REGISTRAR_MOVIMIENTO_VIAJE', workflow.f_ctx_usuario())
      RETURNING id_movimiento INTO v_id;
      PERFORM peregrinaciones.f_reflejar(v_id);
      RETURN v_id;
    END $$;

    CREATE FUNCTION peregrinaciones.f_anular_mov(p_origen text, p_id integer, p_motivo text) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_mov integer;
    BEGIN
      UPDATE peregrinaciones.movimientos SET estado = 'ANULADO', transaccion = 'ANULAR_MOVIMIENTO_VIAJE', motivo = left(p_motivo, 300), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE ((p_origen = 'MANUAL' AND id_movimiento = p_id) OR (p_origen <> 'MANUAL' AND origen = p_origen AND id_origen = p_id)) AND estado = 'REGISTRADO'
      RETURNING id_movimiento INTO v_mov;
      IF v_mov IS NOT NULL THEN PERFORM contabilidad.f_mov_anular('VIAJE', v_mov, p_motivo); END IF;
    END $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_revisar_confirmacion(integer), peregrinaciones.f_centro(integer), peregrinaciones.f_reflejar(integer),
      peregrinaciones.f_mover(integer, text, date, integer, integer, numeric, numeric, integer, text, text, text, integer), peregrinaciones.f_anular_mov(text, integer, text) FROM PUBLIC, pc_app;

    -- ¿El usuario puede registrar dinero en esta cuenta? El organizador, en todas; el coordinador, en las de banco y en sus cajas.
    CREATE FUNCTION peregrinaciones.f_usa_cuenta(p_cuenta integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE((SELECT c.estado = 'ACTIVA' AND (peregrinaciones.f_maneja(c.id_viaje)
                                OR (peregrinaciones.f_rol_en(c.id_viaje) = 'COORDINADOR' AND (c.tipo = 'BANCO' OR c.id_responsable = workflow.f_ctx_usuario())))
                         FROM peregrinaciones.cuentas c WHERE c.id_cuenta = p_cuenta), false)
    $$;
  `);

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- consultas
    CREATE FUNCTION peregrinaciones.f_cuentas_json(p_viaje integer, p_todas boolean) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cuenta, 'tipo', c.tipo, 'nombre', c.nombre, 'banco', COALESCE(cc.banco, c.banco), 'numero', COALESCE(cc.numero, c.numero),
               'titular', c.titular, 'id_moneda', c.id_moneda, 'moneda', peregrinaciones.f_moneda(c.id_moneda), 'id_responsable', c.id_responsable,
               'responsable', u.nombres || ' ' || u.apellidos, 'id_cuenta_contable', c.id_cuenta_contable, 'cuenta_contable', cc.nombre, 'para_pagos', c.para_pagos,
               'tiene_qr', COALESCE(cc.qr_archivo, c.qr_archivo) IS NOT NULL, 'qr_propio', c.id_cuenta_contable IS NULL, 'saldo', peregrinaciones.f_saldo_cuenta(c.id_cuenta),
               'usa', peregrinaciones.f_usa_cuenta(c.id_cuenta),
               'puede_editar', NOT peregrinaciones.f_solo_consulta(p_viaje) AND (peregrinaciones.f_maneja(p_viaje) OR c.id_responsable = workflow.f_ctx_usuario()),
               'estado', c.estado, 'estado_descripcion', ${estadoDe('CUENTAS_VIAJE', 'c.estado', 'descripcion')}, 'estado_tono', ${estadoDe('CUENTAS_VIAJE', 'c.estado', 'tono')},
               'acciones', CASE WHEN NOT peregrinaciones.f_solo_consulta(p_viaje) AND (peregrinaciones.f_maneja(p_viaje) OR c.id_responsable = workflow.f_ctx_usuario())
                                THEN ${acciones('CUENTAS_VIAJE', 'c.estado')} ELSE '[]'::jsonb END)
             ORDER BY c.estado, c.tipo, c.nombre), '[]'::jsonb)
        FROM peregrinaciones.cuentas c LEFT JOIN contabilidad.cuentas cc ON cc.id_cuenta = c.id_cuenta_contable LEFT JOIN workflow.wf_usuario u ON u.id_usuario = c.id_responsable
       WHERE c.id_viaje = p_viaje AND (p_todas OR c.tipo = 'BANCO' OR c.id_responsable = workflow.f_ctx_usuario())
    $$;

    -- Lo que ve el equipo de las finanzas de un viaje. La agencia no lo ve.
    CREATE FUNCTION peregrinaciones.f_finanzas(p_viaje integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v peregrinaciones.viajes%ROWTYPE;
      v_rol varchar := peregrinaciones.f_rol_en(p_viaje);
      v_mis integer[];
      v_maneja boolean;
      v_activo boolean;
      v_todas boolean;
      v_contable boolean := peregrinaciones.f_contable(p_viaje);
      v_p integer := workflow.f_ctx_parroquia();
    BEGIN
      IF v_rol IS NULL OR v_rol = 'AGENCIA' OR peregrinaciones.f_suspension(p_viaje) = 'DEFINITIVA' THEN RETURN NULL; END IF;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = p_viaje;
      SELECT array_agg(e.id_delegacion) INTO v_mis FROM peregrinaciones.equipo e WHERE e.id_viaje = p_viaje AND e.id_usuario = workflow.f_ctx_usuario() AND e.estado = 'ACTIVO' AND e.funcion = 'COORDINADOR';
      v_todas := v_rol IN ('GESTION', 'ORGANIZADOR', 'CONSULTA');
      v_activo := peregrinaciones.f_suspension(p_viaje) IS NULL AND current_date <= peregrinaciones.f_ventana(p_viaje) AND v.estado <> 'BORRADOR';
      v_maneja := v_rol IN ('GESTION', 'ORGANIZADOR') AND peregrinaciones.f_suspension(p_viaje) IS NULL;
      RETURN jsonb_build_object(
        'id_moneda', v.id_moneda, 'moneda', peregrinaciones.f_moneda(v.id_moneda), 'hoy', current_date, 'creado', v.fecha_creado::date, 'fecha_salida', v.fecha_salida,
        'ventana_hasta', peregrinaciones.f_ventana(p_viaje), 'activo', v_activo, 'maneja', v_maneja, 'contable', v_contable,
        'puede_configurar', v_maneja AND v.estado IN ('BORRADOR', 'ABIERTA', 'CERRADA'),
        'monto_inscripcion', v.monto_inscripcion, 'reembolsa_inscripcion', v.reembolsa_inscripcion, 'aviso_reembolso', v.aviso_reembolso,
        'porcentaje_hoy', peregrinaciones.f_porcentaje_reembolso(p_viaje),
        'precio_minimo', (SELECT min(precio) FROM peregrinaciones.opciones WHERE id_viaje = p_viaje AND estado = 'ACTIVA'),
        'precio_maximo', (SELECT max(precio) FROM peregrinaciones.opciones WHERE id_viaje = p_viaje AND estado = 'ACTIVA'),
        'cuotas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cuota, 'fecha_limite', c.fecha_limite, 'tipo', c.tipo, 'valor', c.valor, 'descripcion', c.descripcion,
                                                                'vencida', c.fecha_limite < current_date, 'avisado_en', c.avisado_en) ORDER BY c.fecha_limite, c.orden), '[]'::jsonb)
                     FROM peregrinaciones.cuotas c WHERE c.id_viaje = p_viaje),
        'tramos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('dias_antes', t.dias_antes, 'porcentaje', t.porcentaje) ORDER BY t.dias_antes DESC), '[]'::jsonb)
                     FROM peregrinaciones.tramos_reembolso t WHERE t.id_viaje = p_viaje),
        'cuentas', peregrinaciones.f_cuentas_json(p_viaje, v_todas),
        'cuentas_contables', CASE WHEN v_maneja AND v_contable THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cuenta, 'nombre', c.nombre, 'banco', c.banco, 'numero', c.numero,
                                                                                                        'tiene_qr', c.qr_archivo IS NOT NULL) ORDER BY c.nombre), '[]'::jsonb)
                                                                        FROM contabilidad.cuentas c WHERE c.id_parroquia = v.id_parroquia AND c.estado = 'ACTIVA'
                                                                         AND c.tipo = parametricas.f_clasificador_id('TIPO_CUENTA', 'BANCO')) END,
        'id_moneda_local', parametricas.f_clasificador_id('MONEDA', 'BOB'),
        'categorias', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', h.id_clasificador, 'nombre', h.nombre, 'tipo', h.atributos ->> 'tipo') ORDER BY h.orden, h.nombre), '[]'::jsonb)
                         FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                        WHERE g.codigo = 'CATEGORIA_VIAJE' AND g.id_padre IS NULL AND h.estado = 'ACTIVO' AND (h.id_parroquia IS NULL OR h.id_parroquia = v_p)),
        'responsables', CASE WHEN v_maneja THEN (SELECT COALESCE(jsonb_agg(DISTINCT jsonb_build_object('id', u.id_usuario, 'nombre', u.nombres || ' ' || u.apellidos, 'descripcion', e.funcion)), '[]'::jsonb)
                                                   FROM peregrinaciones.equipo e JOIN workflow.wf_usuario u ON u.id_usuario = e.id_usuario
                                                  WHERE e.id_viaje = p_viaje AND e.estado = 'ACTIVO' AND e.funcion IN ('ORGANIZADOR', 'COORDINADOR')) END,
        'inscritos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', i.id_inscripcion, 'codigo', i.codigo, 'nombre', peregrinaciones.f_nombre_inscrito(i), 'id_delegacion', i.id_delegacion,
                                                                   'delegacion', d.nombre, 'opcion', o.nombre, 'estado', i.estado, 'fecha_alta', i.fecha_alta,
                                                                   'cuenta', peregrinaciones.f_cuenta_inscrito(i.id_inscripcion), 'sugerido', peregrinaciones.f_reembolso_sugerido(i.id_inscripcion),
                                                                   'puede_pagar', v_activo AND i.estado = 'INSCRITA' AND peregrinaciones.f_maneja_delegacion(p_viaje, i.id_delegacion),
                                                                   'puede_confirmar', v_activo AND i.estado = 'INSCRITA' AND i.confirmada_en IS NULL AND v.monto_inscripcion IS NOT NULL
                                                                                      AND peregrinaciones.f_maneja_delegacion(p_viaje, i.id_delegacion),
                                                                   'puede_reembolsar', v_activo AND v_maneja AND peregrinaciones.f_neto(i.id_inscripcion) > 0)
                                                ORDER BY peregrinaciones.f_nombre_inscrito(i)), '[]'::jsonb)
                        FROM peregrinaciones.inscripciones i JOIN peregrinaciones.opciones o ON o.id_opcion = i.id_opcion
                        LEFT JOIN peregrinaciones.delegaciones d ON d.id_delegacion = i.id_delegacion
                       WHERE i.id_viaje = p_viaje AND ${VE_INSCRITO}
                         AND (i.estado = 'INSCRITA' OR EXISTS (SELECT 1 FROM peregrinaciones.pagos g WHERE g.id_inscripcion = i.id_inscripcion AND g.estado IN ('ENVIADO', 'CONFIRMADO')))),
        'pagos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.id_pago, 'id_inscripcion', g.id_inscripcion, 'nombre', peregrinaciones.f_nombre_inscrito(i), 'delegacion', d.nombre,
                                                               'cuenta', c.nombre, 'tipo_cuenta', c.tipo, 'moneda', peregrinaciones.f_moneda(c.id_moneda), 'misma_moneda', c.id_moneda = v.id_moneda,
                                                               'fecha', g.fecha, 'monto', g.monto, 'monto_abonado', g.monto_abonado, 'canal', g.canal, 'referencia', g.referencia, 'nota', g.nota,
                                                               'motivo', g.motivo, 'tiene_comprobante', g.comprobante_archivo IS NOT NULL, 'registrado', g.fecha_creado,
                                                               'estado', g.estado, 'estado_descripcion', s.descripcion, 'estado_tono', s.tono,
                                                               'acciones', CASE WHEN NOT v_activo THEN '[]'::jsonb
                                                                                WHEN g.estado = 'CONFIRMADO' AND NOT v_maneja THEN '[]'::jsonb
                                                                                WHEN peregrinaciones.f_maneja_delegacion(p_viaje, i.id_delegacion) THEN ${acciones('PAGOS_VIAJE', 'g.estado')}
                                                                                ELSE '[]'::jsonb END)
                                            ORDER BY g.estado <> 'ENVIADO', g.fecha DESC, g.id_pago DESC), '[]'::jsonb)
                    FROM peregrinaciones.pagos g JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = g.id_inscripcion JOIN peregrinaciones.cuentas c ON c.id_cuenta = g.id_cuenta
                    LEFT JOIN peregrinaciones.delegaciones d ON d.id_delegacion = i.id_delegacion
                    JOIN workflow.wf_estados s ON s.tabla = 'PAGOS_VIAJE' AND s.estado = g.estado
                   WHERE i.id_viaje = p_viaje AND ${VE_INSCRITO}),
        'reembolsos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', r.id_reembolso, 'id_inscripcion', r.id_inscripcion, 'nombre', peregrinaciones.f_nombre_inscrito(i), 'cuenta', c.nombre,
                                                                    'moneda', peregrinaciones.f_moneda(c.id_moneda), 'fecha', r.fecha, 'monto', r.monto, 'monto_descontado', r.monto_descontado,
                                                                    'sugerido', r.sugerido, 'porcentaje', r.porcentaje, 'excepcional', r.excepcional, 'motivo', r.motivo, 'referencia', r.referencia,
                                                                    'estado', r.estado, 'estado_descripcion', s.descripcion, 'estado_tono', s.tono,
                                                                    'acciones', CASE WHEN v_activo AND v_maneja THEN ${acciones('REEMBOLSOS_VIAJE', 'r.estado')} ELSE '[]'::jsonb END)
                                                 ORDER BY r.fecha DESC, r.id_reembolso DESC), '[]'::jsonb)
                         FROM peregrinaciones.reembolsos r JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = r.id_inscripcion JOIN peregrinaciones.cuentas c ON c.id_cuenta = r.id_cuenta
                         JOIN workflow.wf_estados s ON s.tabla = 'REEMBOLSOS_VIAJE' AND s.estado = r.estado
                        WHERE i.id_viaje = p_viaje AND ${VE_INSCRITO}),
        'movimientos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', m.id_movimiento, 'tipo', m.tipo, 'fecha', m.fecha, 'cuenta', c.nombre, 'moneda', peregrinaciones.f_moneda(c.id_moneda),
                                                                     'cuenta_destino', cd.nombre, 'moneda_destino', peregrinaciones.f_moneda(cd.id_moneda), 'monto', m.monto, 'monto_destino', m.monto_destino,
                                                                     'categoria', k.nombre, 'descripcion', m.descripcion, 'referencia', m.referencia, 'origen', m.origen, 'motivo', m.motivo,
                                                                     'tiene_adjunto', m.adjunto IS NOT NULL, 'estado', m.estado, 'estado_descripcion', s.descripcion, 'estado_tono', s.tono,
                                                                     'puede_adjuntar', v_activo AND m.estado = 'REGISTRADO' AND (v_maneja OR c.id_responsable = workflow.f_ctx_usuario()),
                                                                     'acciones', CASE WHEN v_activo AND v_maneja AND m.origen = 'MANUAL' THEN ${acciones('MOVIMIENTOS_VIAJE', 'm.estado')} ELSE '[]'::jsonb END)
                                                  ORDER BY m.fecha DESC, m.id_movimiento DESC), '[]'::jsonb)
                          FROM peregrinaciones.movimientos m JOIN peregrinaciones.cuentas c ON c.id_cuenta = m.id_cuenta LEFT JOIN peregrinaciones.cuentas cd ON cd.id_cuenta = m.id_cuenta_destino
                          LEFT JOIN parametricas.par_clasificador k ON k.id_clasificador = m.id_categoria
                          JOIN workflow.wf_estados s ON s.tabla = 'MOVIMIENTOS_VIAJE' AND s.estado = m.estado
                         WHERE m.id_viaje = p_viaje AND (v_todas OR c.id_responsable = workflow.f_ctx_usuario() OR cd.id_responsable = workflow.f_ctx_usuario())),
        'resumen', CASE WHEN v_todas THEN (SELECT jsonb_build_object(
                     'por_moneda', (SELECT COALESCE(jsonb_agg(jsonb_build_object('moneda', peregrinaciones.f_moneda(z.id_moneda), 'ingresos', z.ingresos, 'gastos', z.gastos, 'saldo', z.saldo)), '[]'::jsonb)
                                      FROM (SELECT c.id_moneda,
                                                   COALESCE(sum(m.monto) FILTER (WHERE m.tipo = 'INGRESO'), 0) AS ingresos,
                                                   COALESCE(sum(m.monto) FILTER (WHERE m.tipo = 'GASTO'), 0) AS gastos,
                                                   (SELECT COALESCE(sum(peregrinaciones.f_saldo_cuenta(c2.id_cuenta)), 0) FROM peregrinaciones.cuentas c2 WHERE c2.id_viaje = p_viaje AND c2.id_moneda = c.id_moneda) AS saldo
                                              FROM peregrinaciones.cuentas c LEFT JOIN peregrinaciones.movimientos m ON m.id_cuenta = c.id_cuenta AND m.estado = 'REGISTRADO'
                                             WHERE c.id_viaje = p_viaje GROUP BY c.id_moneda) z),
                     'gastos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('categoria', z.categoria, 'moneda', peregrinaciones.f_moneda(z.id_moneda), 'monto', z.monto) ORDER BY z.monto DESC), '[]'::jsonb)
                                  FROM (SELECT COALESCE(k.nombre, CASE WHEN m.origen = 'REEMBOLSO' THEN 'Reembolsos' ELSE 'Sin categoría' END) AS categoria, c.id_moneda, sum(m.monto) AS monto
                                          FROM peregrinaciones.movimientos m JOIN peregrinaciones.cuentas c ON c.id_cuenta = m.id_cuenta
                                          LEFT JOIN parametricas.par_clasificador k ON k.id_clasificador = m.id_categoria
                                         WHERE m.id_viaje = p_viaje AND m.tipo = 'GASTO' AND m.estado = 'REGISTRADO' GROUP BY 1, 2) z),
                     'esperado_total', (SELECT COALESCE(sum(o.precio), 0) FROM peregrinaciones.inscripciones i JOIN peregrinaciones.opciones o ON o.id_opcion = i.id_opcion
                                         WHERE i.id_viaje = p_viaje AND i.estado = 'INSCRITA'),
                     'abonado_total', (SELECT COALESCE(sum(peregrinaciones.f_neto(i.id_inscripcion)), 0) FROM peregrinaciones.inscripciones i WHERE i.id_viaje = p_viaje AND i.estado = 'INSCRITA'))) END);
    END $$;

    -- Lo que ve un participante de sus pagos: estado de cuenta, plan, cuentas para pagar y política de reembolso.
    CREATE FUNCTION peregrinaciones.f_mis_pagos() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'id_inscripcion', i.id_inscripcion, 'moneda', peregrinaciones.f_moneda(v.id_moneda), 'cuenta', peregrinaciones.f_cuenta_inscrito(i.id_inscripcion),
               'suspension', peregrinaciones.f_suspension(v.id_viaje),
               'puede_pagar', i.estado = 'INSCRITA' AND v.estado IN ('ABIERTA', 'CERRADA', 'FINALIZADO') AND peregrinaciones.f_suspension(v.id_viaje) IS NULL
                              AND current_date <= peregrinaciones.f_ventana(v.id_viaje),
               'plan', (SELECT COALESCE(jsonb_agg(jsonb_build_object('fecha_limite', c.fecha_limite, 'descripcion', c.descripcion,
                                                                    'monto', CASE WHEN c.tipo = 'MONTO' THEN c.valor ELSE round(o.precio * c.valor / 100, 2) END,
                                                                    'acumulado', peregrinaciones.f_esperado(v.id_viaje, o.precio, c.fecha_limite),
                                                                    'cumplida', peregrinaciones.f_neto(i.id_inscripcion) >= peregrinaciones.f_esperado(v.id_viaje, o.precio, c.fecha_limite),
                                                                    'vencida', c.fecha_limite < current_date) ORDER BY c.fecha_limite, c.orden), '[]'::jsonb)
                          FROM peregrinaciones.cuotas c WHERE c.id_viaje = v.id_viaje),
               'pagos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.id_pago, 'fecha', g.fecha, 'cuenta', c.nombre, 'moneda', peregrinaciones.f_moneda(c.id_moneda), 'monto', g.monto,
                                                                     'monto_abonado', g.monto_abonado, 'canal', g.canal, 'motivo', g.motivo, 'tiene_comprobante', g.comprobante_archivo IS NOT NULL,
                                                                     'estado', g.estado, 'estado_descripcion', s.descripcion, 'estado_tono', s.tono) ORDER BY g.fecha DESC, g.id_pago DESC), '[]'::jsonb)
                           FROM peregrinaciones.pagos g JOIN peregrinaciones.cuentas c ON c.id_cuenta = g.id_cuenta JOIN workflow.wf_estados s ON s.tabla = 'PAGOS_VIAJE' AND s.estado = g.estado
                          WHERE g.id_inscripcion = i.id_inscripcion),
               'reembolsos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('fecha', r.fecha, 'monto', r.monto_descontado, 'motivo', r.motivo) ORDER BY r.fecha DESC), '[]'::jsonb)
                                FROM peregrinaciones.reembolsos r WHERE r.id_inscripcion = i.id_inscripcion AND r.estado = 'REGISTRADO'),
               'cuentas_pago', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cuenta, 'nombre', c.nombre, 'banco', COALESCE(cc.banco, c.banco), 'numero', COALESCE(cc.numero, c.numero),
                                                                            'titular', c.titular, 'moneda', peregrinaciones.f_moneda(c.id_moneda), 'misma_moneda', c.id_moneda = v.id_moneda,
                                                                            'tiene_qr', COALESCE(cc.qr_archivo, c.qr_archivo) IS NOT NULL) ORDER BY c.nombre), '[]'::jsonb)
                                  FROM peregrinaciones.cuentas c LEFT JOIN contabilidad.cuentas cc ON cc.id_cuenta = c.id_cuenta_contable
                                 WHERE c.id_viaje = v.id_viaje AND c.tipo = 'BANCO' AND c.para_pagos AND c.estado = 'ACTIVA'),
               'politica', jsonb_build_object('tramos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('dias_antes', t.dias_antes, 'porcentaje', t.porcentaje) ORDER BY t.dias_antes DESC), '[]'::jsonb)
                                                           FROM peregrinaciones.tramos_reembolso t WHERE t.id_viaje = v.id_viaje),
                                              'aviso', v.aviso_reembolso, 'reembolsa_inscripcion', v.reembolsa_inscripcion, 'porcentaje_hoy', peregrinaciones.f_porcentaje_reembolso(v.id_viaje))
             ) ORDER BY v.fecha_salida DESC), '[]'::jsonb)
        FROM peregrinaciones.inscripciones i JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje JOIN peregrinaciones.opciones o ON o.id_opcion = i.id_opcion
       WHERE peregrinaciones.f_habilitado() AND v.id_parroquia = workflow.f_ctx_parroquia() AND i.id_usuario = workflow.f_ctx_usuario() AND i.estado IN ('INSCRITA', 'RETIRADA')
         AND peregrinaciones.f_suspension(v.id_viaje) IS DISTINCT FROM 'DEFINITIVA'
    $$;

    -- Archivos: el QR de una cuenta (lo ve el equipo y quien está inscrito), los comprobantes y adjuntos.
    CREATE FUNCTION peregrinaciones.f_qr_cuenta(p_cuenta integer) RETURNS TABLE (archivo varchar, tipo varchar, contable boolean, id_parroquia integer)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(cc.qr_archivo, c.qr_archivo), COALESCE(cc.qr_tipo, c.qr_tipo), cc.id_cuenta IS NOT NULL, v.id_parroquia
        FROM peregrinaciones.cuentas c JOIN peregrinaciones.viajes v ON v.id_viaje = c.id_viaje LEFT JOIN contabilidad.cuentas cc ON cc.id_cuenta = c.id_cuenta_contable
       WHERE c.id_cuenta = p_cuenta AND v.id_parroquia = workflow.f_ctx_parroquia() AND COALESCE(cc.qr_archivo, c.qr_archivo) IS NOT NULL
         AND (peregrinaciones.f_rol_en(v.id_viaje) IS NOT NULL
              OR (c.para_pagos AND EXISTS (SELECT 1 FROM peregrinaciones.inscripciones i WHERE i.id_viaje = v.id_viaje AND i.id_usuario = workflow.f_ctx_usuario() AND i.estado = 'INSCRITA')))
    $$;

    CREATE FUNCTION peregrinaciones.f_asociar_qr(p_cuenta integer, p_archivo varchar, p_tipo varchar) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE c peregrinaciones.cuentas%ROWTYPE;
    BEGIN
      SELECT x.* INTO c FROM peregrinaciones.cuentas x JOIN peregrinaciones.viajes v ON v.id_viaje = x.id_viaje
       WHERE x.id_cuenta = p_cuenta AND v.id_parroquia = workflow.f_ctx_parroquia() AND x.tipo = 'BANCO' AND x.id_cuenta_contable IS NULL FOR UPDATE OF x;
      IF c.id_cuenta IS NULL OR NOT peregrinaciones.f_maneja(c.id_viaje) OR peregrinaciones.f_solo_consulta(c.id_viaje) THEN RETURN jsonb_build_object('error', 'No puede cambiar el QR de esa cuenta'); END IF;
      UPDATE peregrinaciones.cuentas SET qr_archivo = p_archivo, qr_tipo = p_tipo, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_cuenta = p_cuenta;
      RETURN jsonb_build_object('antes', c.qr_archivo);
    END $$;

    CREATE FUNCTION peregrinaciones.f_comprobante_pago(p_pago integer) RETURNS TABLE (archivo varchar, tipo varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT g.comprobante_archivo, g.comprobante_tipo
        FROM peregrinaciones.pagos g JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = g.id_inscripcion JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje
       WHERE g.id_pago = p_pago AND v.id_parroquia = workflow.f_ctx_parroquia() AND g.comprobante_archivo IS NOT NULL
         AND (i.id_usuario = workflow.f_ctx_usuario() OR peregrinaciones.f_rol_en(v.id_viaje) IN ('GESTION', 'ORGANIZADOR', 'CONSULTA')
              OR peregrinaciones.f_maneja_delegacion(v.id_viaje, i.id_delegacion))
    $$;

    -- El equipo adjunta el comprobante de un pago que registró.
    CREATE FUNCTION peregrinaciones.f_asociar_comprobante(p_pago integer, p_archivo varchar, p_tipo varchar) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE g record;
    BEGIN
      SELECT x.id_pago, x.comprobante_archivo, x.estado, i.id_delegacion, i.id_viaje INTO g
        FROM peregrinaciones.pagos x JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = x.id_inscripcion JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje
       WHERE x.id_pago = p_pago AND v.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF x;
      IF g.id_pago IS NULL OR g.estado <> 'CONFIRMADO' OR NOT peregrinaciones.f_maneja_delegacion(g.id_viaje, g.id_delegacion) OR peregrinaciones.f_suspension(g.id_viaje) IS NOT NULL THEN
        RETURN jsonb_build_object('error', 'No puede adjuntar el comprobante de ese pago');
      END IF;
      UPDATE peregrinaciones.pagos SET comprobante_archivo = p_archivo, comprobante_tipo = p_tipo, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_pago = p_pago;
      RETURN jsonb_build_object('antes', g.comprobante_archivo);
    END $$;

    CREATE FUNCTION peregrinaciones.f_adjunto(p_mov integer) RETURNS TABLE (archivo varchar, tipo varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT m.adjunto, m.adjunto_tipo FROM peregrinaciones.movimientos m JOIN peregrinaciones.viajes v ON v.id_viaje = m.id_viaje JOIN peregrinaciones.cuentas c ON c.id_cuenta = m.id_cuenta
        LEFT JOIN peregrinaciones.cuentas cd ON cd.id_cuenta = m.id_cuenta_destino
       WHERE m.id_movimiento = p_mov AND v.id_parroquia = workflow.f_ctx_parroquia() AND m.adjunto IS NOT NULL
         AND (peregrinaciones.f_rol_en(v.id_viaje) IN ('GESTION', 'ORGANIZADOR', 'CONSULTA') OR c.id_responsable = workflow.f_ctx_usuario() OR cd.id_responsable = workflow.f_ctx_usuario())
    $$;

    CREATE FUNCTION peregrinaciones.f_asociar_adjunto(p_mov integer, p_archivo varchar, p_tipo varchar) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE m record;
    BEGIN
      SELECT x.id_movimiento, x.adjunto, x.estado, x.id_viaje, c.id_responsable INTO m
        FROM peregrinaciones.movimientos x JOIN peregrinaciones.viajes v ON v.id_viaje = x.id_viaje JOIN peregrinaciones.cuentas c ON c.id_cuenta = x.id_cuenta
       WHERE x.id_movimiento = p_mov AND v.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF x;
      IF m.id_movimiento IS NULL OR m.estado <> 'REGISTRADO' OR peregrinaciones.f_suspension(m.id_viaje) IS NOT NULL
         OR NOT (peregrinaciones.f_maneja(m.id_viaje) OR m.id_responsable = workflow.f_ctx_usuario()) THEN
        RETURN jsonb_build_object('error', 'No puede adjuntar el comprobante de ese movimiento');
      END IF;
      UPDATE peregrinaciones.movimientos SET adjunto = p_archivo, adjunto_tipo = p_tipo, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_movimiento = p_mov;
      RETURN jsonb_build_object('antes', m.adjunto);
    END $$;

    -- Para avisar por correo de un pago: al participante y, si espera verificación, a quienes lo pueden confirmar.
    CREATE FUNCTION peregrinaciones.f_aviso_pago(p_pago integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('correo', COALESCE(u.correo::text, i.correo), 'nombres', COALESCE(u.nombres, peregrinaciones.f_nombre_inscrito(i)), 'participante', peregrinaciones.f_nombre_inscrito(i),
               'viaje', v.titulo, 'organiza', pa.nombre, 'estado', g.estado, 'motivo', g.motivo, 'monto', g.monto, 'moneda', peregrinaciones.f_moneda(c.id_moneda),
               'monto_abonado', g.monto_abonado, 'moneda_viaje', peregrinaciones.f_moneda(v.id_moneda), 'cuenta', peregrinaciones.f_cuenta_inscrito(i.id_inscripcion),
               'equipo', (SELECT COALESCE(jsonb_agg(DISTINCT eu.correo), '[]'::jsonb) FROM peregrinaciones.equipo e JOIN workflow.wf_usuario eu ON eu.id_usuario = e.id_usuario
                           WHERE e.id_viaje = v.id_viaje AND e.estado = 'ACTIVO' AND (e.funcion = 'ORGANIZADOR' OR e.id_delegacion = i.id_delegacion)))
        FROM peregrinaciones.pagos g JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = g.id_inscripcion JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje
        JOIN peregrinaciones.cuentas c ON c.id_cuenta = g.id_cuenta JOIN parroquia.parroquias pa ON pa.id_parroquia = v.id_parroquia
        LEFT JOIN workflow.wf_usuario u ON u.id_usuario = i.id_usuario
       WHERE g.id_pago = p_pago AND v.id_parroquia = workflow.f_ctx_parroquia()
         AND (i.id_usuario = workflow.f_ctx_usuario() OR peregrinaciones.f_rol_en(v.id_viaje) IS NOT NULL)
    $$;

    -- Cuotas cuya fecha límite ya pasó y todavía no se avisaron. La llama el proceso diario, sin usuario; marca lo avisado.
    CREATE FUNCTION peregrinaciones.f_avisos_cuotas() RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_salida jsonb := '[]'::jsonb;
            c record;
            v_lista jsonb;
    BEGIN
      FOR c IN SELECT k.id_cuota, k.fecha_limite, v.id_viaje, v.titulo, v.id_moneda, pa.nombre AS organiza
                 FROM peregrinaciones.cuotas k JOIN peregrinaciones.viajes v ON v.id_viaje = k.id_viaje JOIN parroquia.parroquias pa ON pa.id_parroquia = v.id_parroquia
                WHERE k.fecha_limite < current_date AND k.avisado_en IS NULL FOR UPDATE OF k LOOP
        IF (SELECT estado FROM peregrinaciones.viajes WHERE id_viaje = c.id_viaje) IN ('ABIERTA', 'CERRADA') AND peregrinaciones.f_suspension(c.id_viaje) IS NULL THEN
          SELECT COALESCE(jsonb_agg(jsonb_build_object('correo', COALESCE(u.correo::text, i.correo), 'nombre', peregrinaciones.f_nombre_inscrito(i), 'id_delegacion', i.id_delegacion,
                                                       'delegacion', d.nombre, 'esperado', x.esperado, 'neto', x.neto, 'falta', x.esperado - x.neto)
                                    ORDER BY peregrinaciones.f_nombre_inscrito(i)), '[]'::jsonb) INTO v_lista
            FROM peregrinaciones.inscripciones i JOIN peregrinaciones.opciones o ON o.id_opcion = i.id_opcion LEFT JOIN workflow.wf_usuario u ON u.id_usuario = i.id_usuario
            LEFT JOIN peregrinaciones.delegaciones d ON d.id_delegacion = i.id_delegacion
            CROSS JOIN LATERAL (SELECT peregrinaciones.f_esperado(c.id_viaje, o.precio, c.fecha_limite) AS esperado, peregrinaciones.f_neto(i.id_inscripcion) AS neto) x
           WHERE i.id_viaje = c.id_viaje AND i.estado = 'INSCRITA' AND x.neto < x.esperado;
          IF jsonb_array_length(v_lista) > 0 THEN
            v_salida := v_salida || jsonb_build_object('viaje', c.titulo, 'organiza', c.organiza, 'fecha_limite', c.fecha_limite, 'moneda', peregrinaciones.f_moneda(c.id_moneda),
              'participantes', v_lista,
              'equipo', (SELECT COALESCE(jsonb_agg(jsonb_build_object('correo', u.correo, 'nombres', u.nombres, 'id_delegacion', e.id_delegacion)), '[]'::jsonb)
                           FROM peregrinaciones.equipo e JOIN workflow.wf_usuario u ON u.id_usuario = e.id_usuario
                          WHERE e.id_viaje = c.id_viaje AND e.estado = 'ACTIVO' AND e.funcion IN ('ORGANIZADOR', 'COORDINADOR')));
          END IF;
        END IF;
        UPDATE peregrinaciones.cuotas SET avisado_en = now() WHERE id_cuota = c.id_cuota;
      END LOOP;
      RETURN v_salida;
    END $$;
  `);

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- plan de pagos y reembolsos
    CREATE PROCEDURE peregrinaciones.p_gestion_plan_pagos(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v peregrinaciones.viajes%ROWTYPE;
      v_monto numeric;
      v_min numeric;
      v_max numeric;
      v_cuotas jsonb := COALESCE(j -> 'cuotas', '[]'::jsonb);
      v_tramos jsonb := COALESCE(j -> 'tramos', '[]'::jsonb);
      v_fecha date;
      v_antes record;
      v_pct numeric := 0;
      x jsonb;
      k integer := 0;
    BEGIN
      IF j ->> 'transaccion' <> 'CONFIGURAR_PAGOS' THEN ${DENEGADO} END IF;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = NULLIF(j ->> 'id', '')::integer AND id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE;
      IF v.id_viaje IS NULL OR workflow.f_obtener_siguiente_estado(v.estado, 'CONFIGURAR_PAGOS', 'VIAJES') IS NULL OR NOT peregrinaciones.f_maneja(v.id_viaje) THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_solo_consulta(v.id_viaje) THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;
      SELECT min(precio), max(precio) INTO v_min, v_max FROM peregrinaciones.opciones WHERE id_viaje = v.id_viaje AND estado = 'ACTIVA';
      IF v_max IS NULL THEN notificacion := 'Agregue primero las opciones de precio'; RETURN; END IF;

      IF NULLIF(j ->> 'monto_inscripcion', '') IS NOT NULL THEN
        IF (j ->> 'monto_inscripcion') !~ ${MONTO} OR (j ->> 'monto_inscripcion')::numeric <= 0 THEN notificacion := 'Indique el monto de inscripción'; RETURN; END IF;
        v_monto := (j ->> 'monto_inscripcion')::numeric;
        IF v_monto > v_min THEN notificacion := 'El monto de inscripción no puede ser mayor que el precio de la opción más barata'; RETURN; END IF;
      END IF;
      IF length(COALESCE(j ->> 'aviso_reembolso', '')) > 1000 THEN notificacion := 'El aviso sobre reembolsos puede tener hasta 1.000 caracteres'; RETURN; END IF;

      IF jsonb_typeof(v_cuotas) <> 'array' OR jsonb_array_length(v_cuotas) > 24 THEN notificacion := 'El plan puede tener hasta 24 cuotas'; RETURN; END IF;
      FOR x IN SELECT * FROM jsonb_array_elements(v_cuotas) LOOP
        k := k + 1;
        IF NOT ${fechaValida("x ->> 'fecha_limite'")} THEN notificacion := format('Cuota %s: indique la fecha límite', k); RETURN; END IF;
        BEGIN v_fecha := (x ->> 'fecha_limite')::date; EXCEPTION WHEN OTHERS THEN notificacion := format('Cuota %s: revise la fecha límite', k); RETURN; END;
        SELECT * INTO v_antes FROM peregrinaciones.cuotas WHERE id_cuota = NULLIF(x ->> 'id', '')::integer AND id_viaje = v.id_viaje;
        IF NULLIF(x ->> 'id', '') IS NOT NULL AND v_antes.id_cuota IS NULL THEN ${DENEGADO} END IF;
        -- Una fecha nueva o cambiada va de hoy a la salida; la que ya pasó y no se toca, queda.
        IF (v_antes.id_cuota IS NULL OR v_antes.fecha_limite <> v_fecha) AND v_fecha NOT BETWEEN current_date AND v.fecha_salida THEN
          notificacion := format('Cuota %s: la fecha límite va de hoy (%s) a la salida del viaje (%s)', k, to_char(current_date, 'DD/MM/YYYY'), to_char(v.fecha_salida, 'DD/MM/YYYY')); RETURN;
        END IF;
        IF COALESCE(x ->> 'tipo', '') NOT IN ('MONTO', 'PORCENTAJE') THEN notificacion := format('Cuota %s: elija si es un monto o un porcentaje', k); RETURN; END IF;
        IF COALESCE(x ->> 'valor', '') !~ ${MONTO} OR (x ->> 'valor')::numeric <= 0 THEN notificacion := format('Cuota %s: indique el valor', k); RETURN; END IF;
        IF x ->> 'tipo' = 'PORCENTAJE' THEN
          v_pct := v_pct + (x ->> 'valor')::numeric;
        ELSIF (x ->> 'valor')::numeric > v_max THEN notificacion := format('Cuota %s: el monto no puede pasar el precio más alto', k); RETURN;
        END IF;
        IF length(COALESCE(x ->> 'descripcion', '')) > 120 THEN notificacion := format('Cuota %s: la descripción puede tener hasta 120 caracteres', k); RETURN; END IF;
      END LOOP;
      IF v_pct > 100 THEN notificacion := 'Los porcentajes de las cuotas suman más de 100 %'; RETURN; END IF;
      IF (SELECT count(DISTINCT y ->> 'fecha_limite') FROM jsonb_array_elements(v_cuotas) y) <> jsonb_array_length(v_cuotas) THEN notificacion := 'Hay dos cuotas con la misma fecha límite'; RETURN; END IF;

      IF jsonb_typeof(v_tramos) <> 'array' OR jsonb_array_length(v_tramos) > 10 THEN notificacion := 'La política puede tener hasta 10 tramos'; RETURN; END IF;
      k := 0;
      FOR x IN SELECT * FROM jsonb_array_elements(v_tramos) LOOP
        k := k + 1;
        IF COALESCE(x ->> 'dias_antes', '') !~ '^[0-9]{1,3}$' OR (x ->> 'dias_antes')::integer > 730 THEN notificacion := format('Tramo %s: los días antes de la salida van de 0 a 730', k); RETURN; END IF;
        IF COALESCE(x ->> 'porcentaje', '') !~ '^[0-9]{1,3}([.][0-9]{1,2})?$' OR (x ->> 'porcentaje')::numeric > 100 THEN notificacion := format('Tramo %s: el porcentaje va de 0 a 100', k); RETURN; END IF;
      END LOOP;
      IF (SELECT count(DISTINCT (y ->> 'dias_antes')::integer) FROM jsonb_array_elements(v_tramos) y) <> jsonb_array_length(v_tramos) THEN notificacion := 'Hay dos tramos con los mismos días'; RETURN; END IF;

      UPDATE peregrinaciones.viajes SET monto_inscripcion = v_monto, reembolsa_inscripcion = COALESCE((j ->> 'reembolsa_inscripcion')::boolean, false),
             aviso_reembolso = NULLIF(btrim(j ->> 'aviso_reembolso'), ''), transaccion = 'CONFIGURAR_PAGOS', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_viaje = v.id_viaje;
      -- Las cuotas que siguen conservan su aviso si no cambió la fecha.
      DELETE FROM peregrinaciones.cuotas c WHERE c.id_viaje = v.id_viaje
         AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_cuotas) y WHERE NULLIF(y ->> 'id', '')::integer = c.id_cuota);
      UPDATE peregrinaciones.cuotas c SET orden = t.o, tipo = t.y ->> 'tipo', valor = (t.y ->> 'valor')::numeric, descripcion = NULLIF(btrim(t.y ->> 'descripcion'), ''),
             avisado_en = CASE WHEN c.fecha_limite = (t.y ->> 'fecha_limite')::date THEN c.avisado_en END, fecha_limite = (t.y ->> 'fecha_limite')::date
        FROM jsonb_array_elements(v_cuotas) WITH ORDINALITY AS t(y, o) WHERE c.id_cuota = NULLIF(t.y ->> 'id', '')::integer;
      INSERT INTO peregrinaciones.cuotas (id_viaje, orden, fecha_limite, tipo, valor, descripcion)
      SELECT v.id_viaje, t.o, (t.y ->> 'fecha_limite')::date, t.y ->> 'tipo', (t.y ->> 'valor')::numeric, NULLIF(btrim(t.y ->> 'descripcion'), '')
        FROM jsonb_array_elements(v_cuotas) WITH ORDINALITY AS t(y, o) WHERE NULLIF(t.y ->> 'id', '') IS NULL;
      DELETE FROM peregrinaciones.tramos_reembolso WHERE id_viaje = v.id_viaje;
      INSERT INTO peregrinaciones.tramos_reembolso (id_viaje, dias_antes, porcentaje)
      SELECT v.id_viaje, (y ->> 'dias_antes')::integer, (y ->> 'porcentaje')::numeric FROM jsonb_array_elements(v_tramos) y;
      -- Con otro monto de inscripción se revisa quién queda confirmado.
      PERFORM peregrinaciones.f_revisar_confirmacion(i.id_inscripcion) FROM peregrinaciones.inscripciones i WHERE i.id_viaje = v.id_viaje AND i.estado = 'INSCRITA';
      datoadicional := v.id_viaje; correcto := true; codigoresultado := 200; notificacion := 'Plan de pagos y política de reembolso guardados';
    END $procedure$;

    -- ---------------------------------------------------------------- cuentas
    CREATE PROCEDURE peregrinaciones.p_gestion_cuenta_viaje(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      c peregrinaciones.cuentas%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      v_sig varchar;
      v_tipo varchar;
      v_moneda integer;
      v_resp integer;
      v_contable integer;
      v_bob integer := parametricas.f_clasificador_id('MONEDA', 'BOB');
      v_nombre text;
      v_es_contable boolean;
      v_id integer;
    BEGIN
      SELECT x.* INTO c FROM peregrinaciones.cuentas x JOIN peregrinaciones.viajes w ON w.id_viaje = x.id_viaje
       WHERE x.id_cuenta = NULLIF(j ->> 'id', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF x;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = COALESCE(c.id_viaje, NULLIF(j ->> 'id_viaje', '')::integer) AND id_parroquia = workflow.f_ctx_parroquia();
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(c.estado, 'INICIAL'), v_tr, 'CUENTAS_VIAJE');
      IF v.id_viaje IS NULL OR v_sig IS NULL OR (c.id_cuenta IS NULL) <> (v_tr = 'CREAR_CUENTA_VIAJE') THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_solo_consulta(v.id_viaje) THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;
      v_es_contable := peregrinaciones.f_contable(v.id_viaje);

      IF v_tr IN ('INHABILITAR_CUENTA_VIAJE', 'HABILITAR_CUENTA_VIAJE') THEN
        IF NOT (peregrinaciones.f_maneja(v.id_viaje) OR (peregrinaciones.f_rol_en(v.id_viaje) = 'COORDINADOR' AND c.id_responsable = workflow.f_ctx_usuario())) THEN ${DENEGADO} END IF;
        IF v_tr = 'INHABILITAR_CUENTA_VIAJE' AND peregrinaciones.f_saldo_cuenta(c.id_cuenta) <> 0 AND c.id_cuenta_contable IS NULL THEN
          notificacion := 'La cuenta todavía tiene saldo: páselo a otra cuenta antes de inhabilitarla'; RETURN;
        END IF;
        UPDATE peregrinaciones.cuentas SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_cuenta = c.id_cuenta;
        datoadicional := c.id_cuenta; correcto := true; codigoresultado := 200;
        notificacion := CASE v_tr WHEN 'INHABILITAR_CUENTA_VIAJE' THEN 'Cuenta inhabilitada' ELSE 'Cuenta habilitada' END; RETURN;
      END IF;

      v_tipo := COALESCE(c.tipo, j ->> 'tipo');
      IF v_tipo NOT IN ('BANCO', 'EFECTIVO') THEN notificacion := 'Elija si es una cuenta de banco o de efectivo'; RETURN; END IF;
      -- Banco: el organizador. Efectivo: el organizador para cualquiera del equipo; el coordinador, la suya.
      IF v_tipo = 'BANCO' AND NOT peregrinaciones.f_maneja(v.id_viaje) THEN ${DENEGADO} END IF;
      IF v_tipo = 'EFECTIVO' AND NOT peregrinaciones.f_maneja(v.id_viaje) AND NOT (peregrinaciones.f_rol_en(v.id_viaje) = 'COORDINADOR'
           AND COALESCE(c.id_responsable, NULLIF(j ->> 'id_responsable', '')::integer, workflow.f_ctx_usuario()) = workflow.f_ctx_usuario()) THEN ${DENEGADO} END IF;
      -- La moneda no cambia una vez que la cuenta tiene movimientos.
      v_moneda := NULLIF(j ->> 'id_moneda', '')::integer;
      IF NOT EXISTS (SELECT 1 FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                      WHERE g.codigo = 'MONEDA' AND g.id_padre IS NULL AND h.id_clasificador = v_moneda AND h.estado = 'ACTIVO') THEN notificacion := 'Elija la moneda de la cuenta'; RETURN; END IF;
      IF c.id_cuenta IS NOT NULL AND c.id_moneda <> v_moneda AND EXISTS (SELECT 1 FROM peregrinaciones.movimientos m WHERE m.id_cuenta = c.id_cuenta OR m.id_cuenta_destino = c.id_cuenta) THEN
        notificacion := 'La cuenta ya tiene movimientos: la moneda no se puede cambiar'; RETURN;
      END IF;
      IF v_tipo = 'EFECTIVO' THEN
        v_resp := COALESCE(NULLIF(j ->> 'id_responsable', '')::integer, workflow.f_ctx_usuario());
        IF NOT EXISTS (SELECT 1 FROM peregrinaciones.equipo e WHERE e.id_viaje = v.id_viaje AND e.id_usuario = v_resp AND e.estado = 'ACTIVO' AND e.funcion IN ('ORGANIZADOR', 'COORDINADOR'))
           AND v_resp <> workflow.f_ctx_usuario() THEN notificacion := 'Elija a un organizador o coordinador del viaje'; RETURN; END IF;
        IF c.id_cuenta IS NOT NULL AND c.id_responsable <> v_resp AND peregrinaciones.f_saldo_cuenta(c.id_cuenta) <> 0 THEN notificacion := 'La caja tiene saldo: no puede cambiar de responsable'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM peregrinaciones.cuentas x WHERE x.id_viaje = v.id_viaje AND x.id_responsable = v_resp AND x.id_moneda = v_moneda AND x.estado = 'ACTIVA' AND x.id_cuenta <> COALESCE(c.id_cuenta, 0)) THEN
          notificacion := 'Esa persona ya tiene una caja en esa moneda en este viaje'; RETURN;
        END IF;
        -- En una parroquia con Contabilidad, el efectivo en bolivianos va a la caja de la persona.
        IF v_es_contable AND v_moneda = v_bob THEN v_contable := contabilidad.f_caja_de(v.id_parroquia, v_resp); END IF;
        v_nombre := COALESCE(NULLIF(btrim(j ->> 'nombre'), ''), (SELECT 'Efectivo de ' || u.nombres || ' ' || u.apellidos FROM workflow.wf_usuario u WHERE u.id_usuario = v_resp));
      ELSE
        -- En una parroquia con Contabilidad, la cuenta de banco en bolivianos se elige de las suyas.
        IF v_es_contable AND v_moneda = v_bob THEN
          v_contable := NULLIF(j ->> 'id_cuenta_contable', '')::integer;
          SELECT nombre INTO v_nombre FROM contabilidad.cuentas WHERE id_cuenta = v_contable AND id_parroquia = v.id_parroquia AND estado = 'ACTIVA' AND tipo = parametricas.f_clasificador_id('TIPO_CUENTA', 'BANCO');
          IF v_nombre IS NULL THEN notificacion := 'Elija la cuenta de banco de Contabilidad'; RETURN; END IF;
          IF EXISTS (SELECT 1 FROM peregrinaciones.cuentas x WHERE x.id_viaje = v.id_viaje AND x.id_cuenta_contable = v_contable AND x.id_cuenta <> COALESCE(c.id_cuenta, 0)) THEN
            notificacion := 'Esa cuenta ya está en el viaje'; RETURN;
          END IF;
        ELSE
          v_nombre := NULLIF(btrim(j ->> 'nombre'), '');
          IF length(COALESCE(v_nombre, '')) NOT BETWEEN 2 AND 120 THEN notificacion := 'Indique un nombre para la cuenta'; RETURN; END IF;
          IF length(btrim(COALESCE(j ->> 'banco', ''))) NOT BETWEEN 2 AND 120 THEN notificacion := 'Indique el banco'; RETURN; END IF;
          IF COALESCE(j ->> 'numero', '') !~ '^[0-9A-Za-z -]{4,40}$' THEN notificacion := 'Indique el número de cuenta (de 4 a 40 caracteres)'; RETURN; END IF;
          IF length(btrim(COALESCE(j ->> 'titular', ''))) NOT BETWEEN 3 AND 160 THEN notificacion := 'Indique a nombre de quién está la cuenta'; RETURN; END IF;
        END IF;
        IF c.id_cuenta IS NOT NULL AND c.id_cuenta_contable IS DISTINCT FROM v_contable AND EXISTS (SELECT 1 FROM peregrinaciones.movimientos m WHERE m.id_cuenta = c.id_cuenta OR m.id_cuenta_destino = c.id_cuenta) THEN
          notificacion := 'La cuenta ya tiene movimientos: no puede cambiar la cuenta de Contabilidad'; RETURN;
        END IF;
      END IF;

      IF c.id_cuenta IS NULL THEN
        INSERT INTO peregrinaciones.cuentas (id_viaje, tipo, nombre, banco, numero, titular, id_moneda, id_responsable, id_cuenta_contable, para_pagos, estado, transaccion, id_creado_por)
        VALUES (v.id_viaje, v_tipo, left(v_nombre, 120), CASE WHEN v_tipo = 'BANCO' AND v_contable IS NULL THEN btrim(j ->> 'banco') END,
                CASE WHEN v_tipo = 'BANCO' AND v_contable IS NULL THEN btrim(j ->> 'numero') END, CASE WHEN v_tipo = 'BANCO' THEN NULLIF(btrim(j ->> 'titular'), '') END,
                v_moneda, v_resp, v_contable, v_tipo = 'BANCO' AND COALESCE((j ->> 'para_pagos')::boolean, true), v_sig, v_tr, workflow.f_ctx_usuario())
        RETURNING id_cuenta INTO v_id;
      ELSE
        v_id := c.id_cuenta;
        UPDATE peregrinaciones.cuentas SET nombre = left(v_nombre, 120), banco = CASE WHEN v_tipo = 'BANCO' AND v_contable IS NULL THEN btrim(j ->> 'banco') END,
               numero = CASE WHEN v_tipo = 'BANCO' AND v_contable IS NULL THEN btrim(j ->> 'numero') END, titular = CASE WHEN v_tipo = 'BANCO' THEN NULLIF(btrim(j ->> 'titular'), '') END,
               id_moneda = v_moneda, id_responsable = v_resp, id_cuenta_contable = v_contable, para_pagos = v_tipo = 'BANCO' AND COALESCE((j ->> 'para_pagos')::boolean, true),
               transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_cuenta = c.id_cuenta;
      END IF;
      datoadicional := v_id; correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN v_tr = 'CREAR_CUENTA_VIAJE' THEN 'Cuenta creada' ELSE 'Cuenta guardada' END
                      || CASE WHEN v_tipo = 'BANCO' AND v_contable IS NULL AND c.qr_archivo IS NULL THEN '. Suba su QR para que los participantes paguen' ELSE '' END;
    END $procedure$;
  `);

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- pagos de los participantes
    CREATE PROCEDURE peregrinaciones.p_gestion_pago_viaje(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      g peregrinaciones.pagos%ROWTYPE;
      i peregrinaciones.inscripciones%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      c peregrinaciones.cuentas%ROWTYPE;
      v_sig varchar;
      v_fecha date;
      v_monto numeric;
      v_abonado numeric;
      v_confirmo boolean := false;
      v_cubre boolean;
    BEGIN
      SELECT x.* INTO g FROM peregrinaciones.pagos x JOIN peregrinaciones.inscripciones y ON y.id_inscripcion = x.id_inscripcion JOIN peregrinaciones.viajes w ON w.id_viaje = y.id_viaje
       WHERE x.id_pago = NULLIF(j ->> 'id', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF x;
      SELECT y.* INTO i FROM peregrinaciones.inscripciones y JOIN peregrinaciones.viajes w ON w.id_viaje = y.id_viaje
       WHERE y.id_inscripcion = COALESCE(g.id_inscripcion, NULLIF(j ->> 'id_inscripcion', '')::integer) AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF y;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = i.id_viaje;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(g.estado, 'INICIAL'), v_tr, 'PAGOS_VIAJE');
      IF i.id_inscripcion IS NULL OR v_sig IS NULL OR (g.id_pago IS NULL) <> (v_tr IN ('SUBIR_PAGO_VIAJE', 'REGISTRAR_PAGO_VIAJE')) THEN ${DENEGADO} END IF;
      IF v_tr = 'SUBIR_PAGO_VIAJE' THEN
        IF i.id_usuario IS DISTINCT FROM workflow.f_ctx_usuario() THEN ${DENEGADO} END IF;
      ELSIF v_tr = 'ANULAR_PAGO_VIAJE' THEN
        IF NOT peregrinaciones.f_maneja(v.id_viaje) THEN ${DENEGADO} END IF;
      ELSIF NOT peregrinaciones.f_maneja_delegacion(v.id_viaje, i.id_delegacion) THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_suspension(v.id_viaje) IS NOT NULL THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;
      IF current_date > peregrinaciones.f_ventana(v.id_viaje) THEN notificacion := 'Ya pasó el plazo para registrar pagos de este viaje'; RETURN; END IF;

      IF v_tr IN ('SUBIR_PAGO_VIAJE', 'REGISTRAR_PAGO_VIAJE') THEN
        IF i.estado <> 'INSCRITA' OR v.estado NOT IN ('ABIERTA', 'CERRADA', 'FINALIZADO') THEN notificacion := 'Sólo se registran pagos de participantes inscritos en un viaje en curso'; RETURN; END IF;
        SELECT * INTO c FROM peregrinaciones.cuentas WHERE id_cuenta = NULLIF(j ->> 'id_cuenta', '')::integer AND id_viaje = v.id_viaje AND estado = 'ACTIVA';
        IF c.id_cuenta IS NULL OR (v_tr = 'SUBIR_PAGO_VIAJE' AND (c.tipo <> 'BANCO' OR NOT c.para_pagos)) OR (v_tr = 'REGISTRAR_PAGO_VIAJE' AND NOT peregrinaciones.f_usa_cuenta(c.id_cuenta)) THEN
          notificacion := 'Elija la cuenta donde entró el dinero'; RETURN;
        END IF;
        IF COALESCE(j ->> 'monto', '') !~ ${MONTO} OR (j ->> 'monto')::numeric <= 0 THEN notificacion := 'Indique el monto'; RETURN; END IF;
        v_monto := (j ->> 'monto')::numeric;
        IF length(COALESCE(j ->> 'nota', '')) > 300 THEN notificacion := 'La nota puede tener hasta 300 caracteres'; RETURN; END IF;
        IF length(COALESCE(j ->> 'referencia', '')) > 80 THEN notificacion := 'La referencia puede tener hasta 80 caracteres'; RETURN; END IF;
        IF v_tr = 'SUBIR_PAGO_VIAJE' THEN
          IF NULLIF(j ->> 'comprobante_archivo', '') IS NULL THEN notificacion := 'Suba el comprobante del depósito'; RETURN; END IF;
          IF (SELECT count(*) FROM peregrinaciones.pagos WHERE id_inscripcion = i.id_inscripcion AND estado = 'ENVIADO') >= 5 THEN
            notificacion := 'Tiene 5 comprobantes por verificar: espere a que la organización los revise'; RETURN;
          END IF;
          v_fecha := current_date;
        ELSE
          IF NOT ${fechaValida("j ->> 'fecha'")} THEN notificacion := 'Indique la fecha del pago'; RETURN; END IF;
          BEGIN v_fecha := (j ->> 'fecha')::date; EXCEPTION WHEN OTHERS THEN notificacion := 'Revise la fecha del pago'; RETURN; END;
          IF v_fecha NOT BETWEEN v.fecha_creado::date AND current_date THEN
            notificacion := format('La fecha del pago va desde que se creó el viaje (%s) hasta hoy', to_char(v.fecha_creado, 'DD/MM/YYYY')); RETURN;
          END IF;
          IF c.id_moneda = v.id_moneda THEN v_abonado := v_monto;
          ELSE
            IF COALESCE(j ->> 'monto_abonado', '') !~ ${MONTO} OR (j ->> 'monto_abonado')::numeric <= 0 THEN
              notificacion := format('El pago es en otra moneda: indique cuánto se abona en %s según el cambio real', peregrinaciones.f_moneda(v.id_moneda)); RETURN;
            END IF;
            v_abonado := (j ->> 'monto_abonado')::numeric;
          END IF;
          IF peregrinaciones.f_mes_cerrado(ARRAY[c.id_cuenta], v_fecha) THEN notificacion := 'Ese mes ya está cerrado en Contabilidad'; RETURN; END IF;
        END IF;
        INSERT INTO peregrinaciones.pagos (id_inscripcion, id_cuenta, canal, fecha, monto, monto_abonado, referencia, nota, comprobante_archivo, comprobante_tipo, estado, transaccion, id_creado_por)
        VALUES (i.id_inscripcion, c.id_cuenta, CASE WHEN v_tr = 'SUBIR_PAGO_VIAJE' THEN 'LINEA' ELSE 'EQUIPO' END, v_fecha, v_monto, v_abonado, NULLIF(btrim(j ->> 'referencia'), ''),
                NULLIF(btrim(j ->> 'nota'), ''), NULLIF(j ->> 'comprobante_archivo', ''), NULLIF(j ->> 'comprobante_tipo', ''), v_sig, v_tr, workflow.f_ctx_usuario())
        RETURNING * INTO g;
        IF v_tr = 'REGISTRAR_PAGO_VIAJE' THEN
          PERFORM peregrinaciones.f_mover(v.id_viaje, 'INGRESO', v_fecha, c.id_cuenta, NULL, v_monto, NULL, NULL, 'Pago de ' || peregrinaciones.f_nombre_inscrito(i), g.referencia, 'PAGO', g.id_pago);
        END IF;
        v_confirmo := peregrinaciones.f_revisar_confirmacion(i.id_inscripcion);
        datoadicional := g.id_pago; correcto := true; codigoresultado := 200;
        IF v_tr = 'REGISTRAR_PAGO_VIAJE' THEN
          notificacion := 'Pago registrado' || CASE WHEN v_confirmo THEN ': la inscripción quedó confirmada' ELSE '' END; RETURN;
        END IF;
        -- Lo que se le dice al participante al subir su comprobante.
        notificacion := CASE
          WHEN v_confirmo THEN '¡Perfecto! Tu inscripción está confirmada. La organización verificará tu depósito y lo abonará a tu cuenta.'
          WHEN v.monto_inscripcion IS NULL OR (SELECT confirmada_en FROM peregrinaciones.inscripciones WHERE id_inscripcion = i.id_inscripcion) IS NOT NULL
            THEN 'Recibimos tu comprobante. La organización lo verificará y lo abonará a tu cuenta.'
          WHEN c.id_moneda <> v.id_moneda THEN format('Recibimos tu comprobante. Como depositaste en otra moneda, la organización confirmará el cambio y el monto en %s que se abona a tu cuenta; con eso sabrás si tu inscripción queda confirmada.', peregrinaciones.f_moneda(v.id_moneda))
          ELSE 'Depositaste menos del monto que la organización solicita para tu inscripción: coordina con el responsable o coordinador para verificar si tu inscripción quedará confirmada.' END;
        RETURN;
      END IF;

      SELECT * INTO c FROM peregrinaciones.cuentas WHERE id_cuenta = g.id_cuenta;
      IF v_tr = 'CONFIRMAR_PAGO_VIAJE' THEN
        IF c.id_moneda = v.id_moneda THEN v_abonado := g.monto;
        ELSE
          IF COALESCE(j ->> 'monto_abonado', '') !~ ${MONTO} OR (j ->> 'monto_abonado')::numeric <= 0 THEN
            notificacion := format('El pago es en %s: indique cuánto se abona en %s según el cambio real', peregrinaciones.f_moneda(c.id_moneda), peregrinaciones.f_moneda(v.id_moneda)); RETURN;
          END IF;
          v_abonado := (j ->> 'monto_abonado')::numeric;
        END IF;
        IF peregrinaciones.f_mes_cerrado(ARRAY[c.id_cuenta], g.fecha) THEN notificacion := 'Ese mes ya está cerrado en Contabilidad'; RETURN; END IF;
        UPDATE peregrinaciones.pagos SET estado = v_sig, transaccion = v_tr, monto_abonado = v_abonado, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_pago = g.id_pago;
        PERFORM peregrinaciones.f_mover(v.id_viaje, 'INGRESO', g.fecha, c.id_cuenta, NULL, g.monto, NULL, NULL, 'Pago de ' || peregrinaciones.f_nombre_inscrito(i), g.referencia, 'PAGO', g.id_pago);
        v_confirmo := peregrinaciones.f_revisar_confirmacion(i.id_inscripcion);
        datoadicional := g.id_pago; correcto := true; codigoresultado := 200;
        notificacion := 'Pago confirmado y abonado' || CASE WHEN v_confirmo THEN ': la inscripción quedó confirmada' ELSE '' END; RETURN;
      END IF;

      IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
      IF v_tr = 'ANULAR_PAGO_VIAJE' THEN
        IF peregrinaciones.f_mes_cerrado(ARRAY[c.id_cuenta], g.fecha) THEN notificacion := 'Ese mes ya está cerrado en Contabilidad'; RETURN; END IF;
        IF c.id_cuenta_contable IS NULL AND peregrinaciones.f_saldo_cuenta(c.id_cuenta) < g.monto THEN notificacion := 'Ese dinero ya salió de la cuenta: anularlo la dejaría en negativo'; RETURN; END IF;
        IF peregrinaciones.f_neto(i.id_inscripcion) - g.monto_abonado < 0 THEN notificacion := 'Ya se devolvió parte de ese dinero: anule primero el reembolso'; RETURN; END IF;
        PERFORM peregrinaciones.f_anular_mov('PAGO', g.id_pago, btrim(j ->> 'motivo'));
      END IF;
      UPDATE peregrinaciones.pagos SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_pago = g.id_pago;
      PERFORM peregrinaciones.f_revisar_confirmacion(i.id_inscripcion);
      datoadicional := g.id_pago; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'RECHAZAR_PAGO_VIAJE' THEN 'Pago rechazado: se avisa al participante' ELSE 'Pago anulado' END;
    END $procedure$;

    -- El organizador o el coordinador confirman a mano una inscripción que no cubrió el monto de inscripción.
    CREATE PROCEDURE peregrinaciones.p_confirmar_inscripcion(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      i peregrinaciones.inscripciones%ROWTYPE;
    BEGIN
      SELECT y.* INTO i FROM peregrinaciones.inscripciones y JOIN peregrinaciones.viajes w ON w.id_viaje = y.id_viaje
       WHERE y.id_inscripcion = NULLIF(j ->> 'id', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF y;
      IF i.id_inscripcion IS NULL OR j ->> 'transaccion' <> 'CONFIRMAR_INSCRIPCION' OR workflow.f_obtener_siguiente_estado(i.estado, 'CONFIRMAR_INSCRIPCION', 'INSCRIPCIONES_VIAJE') IS NULL
         OR NOT peregrinaciones.f_maneja_delegacion(i.id_viaje, i.id_delegacion) THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_solo_consulta(i.id_viaje) THEN notificacion := peregrinaciones.f_motivo_consulta(i.id_viaje); RETURN; END IF;
      IF i.confirmada_en IS NOT NULL THEN notificacion := 'La inscripción ya está confirmada'; RETURN; END IF;
      UPDATE peregrinaciones.inscripciones SET confirmada_en = now(), confirmacion = 'MANUAL', id_confirmada_por = workflow.f_ctx_usuario(), transaccion = 'CONFIRMAR_INSCRIPCION',
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_inscripcion = i.id_inscripcion;
      datoadicional := i.id_inscripcion; correcto := true; codigoresultado := 200; notificacion := 'Inscripción confirmada';
    END $procedure$;

    -- ---------------------------------------------------------------- reembolsos
    CREATE PROCEDURE peregrinaciones.p_gestion_reembolso(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      r peregrinaciones.reembolsos%ROWTYPE;
      i peregrinaciones.inscripciones%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      c peregrinaciones.cuentas%ROWTYPE;
      v_sig varchar;
      v_fecha date;
      v_desc numeric;
      v_monto numeric;
      v_sug numeric;
      v_mov integer;
    BEGIN
      SELECT x.* INTO r FROM peregrinaciones.reembolsos x JOIN peregrinaciones.inscripciones y ON y.id_inscripcion = x.id_inscripcion JOIN peregrinaciones.viajes w ON w.id_viaje = y.id_viaje
       WHERE x.id_reembolso = NULLIF(j ->> 'id', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF x;
      SELECT y.* INTO i FROM peregrinaciones.inscripciones y JOIN peregrinaciones.viajes w ON w.id_viaje = y.id_viaje
       WHERE y.id_inscripcion = COALESCE(r.id_inscripcion, NULLIF(j ->> 'id_inscripcion', '')::integer) AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF y;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = i.id_viaje;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(r.estado, 'INICIAL'), v_tr, 'REEMBOLSOS_VIAJE');
      IF i.id_inscripcion IS NULL OR v_sig IS NULL OR (r.id_reembolso IS NULL) <> (v_tr = 'REGISTRAR_REEMBOLSO') OR NOT peregrinaciones.f_maneja(v.id_viaje) THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_suspension(v.id_viaje) IS NOT NULL THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;
      IF current_date > peregrinaciones.f_ventana(v.id_viaje) THEN notificacion := 'Ya pasó el plazo para registrar movimientos de este viaje'; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;

      IF v_tr = 'ANULAR_REEMBOLSO' THEN
        IF peregrinaciones.f_mes_cerrado(ARRAY[r.id_cuenta], r.fecha) THEN notificacion := 'Ese mes ya está cerrado en Contabilidad'; RETURN; END IF;
        PERFORM peregrinaciones.f_anular_mov('REEMBOLSO', r.id_reembolso, btrim(j ->> 'motivo'));
        UPDATE peregrinaciones.reembolsos SET estado = v_sig, transaccion = v_tr, motivo_anulacion = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_reembolso = r.id_reembolso;
        PERFORM peregrinaciones.f_revisar_confirmacion(i.id_inscripcion);
        datoadicional := r.id_reembolso; correcto := true; codigoresultado := 200; notificacion := 'Reembolso anulado'; RETURN;
      END IF;

      IF i.estado = 'PREINSCRITA' THEN notificacion := 'La inscripción todavía no fue aceptada'; RETURN; END IF;
      SELECT * INTO c FROM peregrinaciones.cuentas WHERE id_cuenta = NULLIF(j ->> 'id_cuenta', '')::integer AND id_viaje = v.id_viaje AND estado = 'ACTIVA';
      IF c.id_cuenta IS NULL THEN notificacion := 'Elija la cuenta de donde sale el dinero'; RETURN; END IF;
      IF NOT ${fechaValida("j ->> 'fecha'")} THEN notificacion := 'Indique la fecha'; RETURN; END IF;
      BEGIN v_fecha := (j ->> 'fecha')::date; EXCEPTION WHEN OTHERS THEN notificacion := 'Revise la fecha'; RETURN; END;
      IF v_fecha NOT BETWEEN v.fecha_creado::date AND current_date THEN notificacion := format('La fecha va desde que se creó el viaje (%s) hasta hoy', to_char(v.fecha_creado, 'DD/MM/YYYY')); RETURN; END IF;
      IF COALESCE(j ->> 'monto_descontado', '') !~ ${MONTO} OR (j ->> 'monto_descontado')::numeric <= 0 THEN notificacion := format('Indique cuánto se devuelve en %s', peregrinaciones.f_moneda(v.id_moneda)); RETURN; END IF;
      v_desc := (j ->> 'monto_descontado')::numeric;
      IF v_desc > peregrinaciones.f_neto(i.id_inscripcion) THEN notificacion := 'No puede devolver más de lo que la persona tiene abonado'; RETURN; END IF;
      IF c.id_moneda = v.id_moneda THEN v_monto := v_desc;
      ELSE
        IF COALESCE(j ->> 'monto', '') !~ ${MONTO} OR (j ->> 'monto')::numeric <= 0 THEN notificacion := format('La cuenta es en %s: indique cuánto sale de ella', peregrinaciones.f_moneda(c.id_moneda)); RETURN; END IF;
        v_monto := (j ->> 'monto')::numeric;
      END IF;
      IF c.id_cuenta_contable IS NULL AND peregrinaciones.f_saldo_cuenta(c.id_cuenta) < v_monto THEN notificacion := 'La cuenta no tiene saldo suficiente'; RETURN; END IF;
      IF peregrinaciones.f_mes_cerrado(ARRAY[c.id_cuenta], v_fecha) THEN notificacion := 'Ese mes ya está cerrado en Contabilidad'; RETURN; END IF;
      v_sug := peregrinaciones.f_reembolso_sugerido(i.id_inscripcion);
      INSERT INTO peregrinaciones.reembolsos (id_inscripcion, id_cuenta, fecha, monto, monto_descontado, sugerido, porcentaje, excepcional, referencia, motivo, estado, transaccion, id_creado_por)
      VALUES (i.id_inscripcion, c.id_cuenta, v_fecha, v_monto, v_desc, v_sug, peregrinaciones.f_porcentaje_reembolso(v.id_viaje), v_desc > v_sug,
              NULLIF(left(btrim(j ->> 'referencia'), 80), ''), btrim(j ->> 'motivo'), v_sig, v_tr, workflow.f_ctx_usuario())
      RETURNING * INTO r;
      v_mov := peregrinaciones.f_mover(v.id_viaje, 'GASTO', v_fecha, c.id_cuenta, NULL, v_monto, NULL, NULL, 'Reembolso a ' || peregrinaciones.f_nombre_inscrito(i), r.referencia, 'REEMBOLSO', r.id_reembolso);
      PERFORM peregrinaciones.f_revisar_confirmacion(i.id_inscripcion);
      datoadicional := r.id_reembolso; correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN r.excepcional THEN 'Reembolso excepcional registrado (más de lo que sugiere la política)' ELSE 'Reembolso registrado' END;
    END $procedure$;

    -- ---------------------------------------------------------------- contabilidad simplificada
    CREATE PROCEDURE peregrinaciones.p_gestion_movimiento_viaje(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      m peregrinaciones.movimientos%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      a peregrinaciones.cuentas%ROWTYPE;
      b peregrinaciones.cuentas%ROWTYPE;
      v_sig varchar;
      v_tipo varchar := j ->> 'tipo';
      v_fecha date;
      v_monto numeric;
      v_destino numeric;
      v_cat integer := NULLIF(j ->> 'id_categoria', '')::integer;
      v_id integer;
    BEGIN
      SELECT x.* INTO m FROM peregrinaciones.movimientos x JOIN peregrinaciones.viajes w ON w.id_viaje = x.id_viaje
       WHERE x.id_movimiento = NULLIF(j ->> 'id', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF x;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = COALESCE(m.id_viaje, NULLIF(j ->> 'id_viaje', '')::integer) AND id_parroquia = workflow.f_ctx_parroquia();
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(m.estado, 'INICIAL'), v_tr, 'MOVIMIENTOS_VIAJE');
      IF v.id_viaje IS NULL OR v_sig IS NULL OR (m.id_movimiento IS NULL) <> (v_tr = 'REGISTRAR_MOVIMIENTO_VIAJE') THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_suspension(v.id_viaje) IS NOT NULL THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;
      IF current_date > peregrinaciones.f_ventana(v.id_viaje) THEN notificacion := 'Ya pasó el plazo para registrar movimientos de este viaje'; RETURN; END IF;

      IF v_tr = 'ANULAR_MOVIMIENTO_VIAJE' THEN
        IF NOT peregrinaciones.f_maneja(v.id_viaje) OR m.origen <> 'MANUAL' THEN ${DENEGADO} END IF;
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
        IF peregrinaciones.f_mes_cerrado(ARRAY[m.id_cuenta, m.id_cuenta_destino], m.fecha) THEN notificacion := 'Ese mes ya está cerrado en Contabilidad'; RETURN; END IF;
        -- Anular un ingreso o un traspaso no puede dejar una caja en negativo.
        IF m.tipo = 'INGRESO' AND (SELECT id_cuenta_contable FROM peregrinaciones.cuentas WHERE id_cuenta = m.id_cuenta) IS NULL AND peregrinaciones.f_saldo_cuenta(m.id_cuenta) < m.monto THEN
          notificacion := 'Ese dinero ya salió de la cuenta: anularlo la dejaría en negativo'; RETURN;
        END IF;
        IF m.tipo = 'TRASPASO' AND (SELECT id_cuenta_contable FROM peregrinaciones.cuentas WHERE id_cuenta = m.id_cuenta_destino) IS NULL AND peregrinaciones.f_saldo_cuenta(m.id_cuenta_destino) < m.monto_destino THEN
          notificacion := 'Ese dinero ya salió de la cuenta de destino: anularlo la dejaría en negativo'; RETURN;
        END IF;
        PERFORM peregrinaciones.f_anular_mov('MANUAL', m.id_movimiento, btrim(j ->> 'motivo'));
        datoadicional := m.id_movimiento; correcto := true; codigoresultado := 200; notificacion := 'Movimiento anulado'; RETURN;
      END IF;

      IF v.estado = 'BORRADOR' THEN notificacion := 'Abra las inscripciones antes de registrar movimientos'; RETURN; END IF;
      IF v_tipo NOT IN ('INGRESO', 'GASTO', 'TRASPASO') THEN notificacion := 'Elija si es un ingreso, un gasto o un traspaso'; RETURN; END IF;
      SELECT * INTO a FROM peregrinaciones.cuentas WHERE id_cuenta = NULLIF(j ->> 'id_cuenta', '')::integer AND id_viaje = v.id_viaje AND estado = 'ACTIVA';
      IF a.id_cuenta IS NULL THEN notificacion := CASE WHEN v_tipo = 'INGRESO' THEN 'Elija la cuenta donde entra el dinero' ELSE 'Elija la cuenta de donde sale el dinero' END; RETURN; END IF;
      -- Ingresos y gastos los registra el organizador; un traspaso, también quien tiene a su cargo la caja de origen.
      IF NOT peregrinaciones.f_maneja(v.id_viaje) AND NOT (v_tipo = 'TRASPASO' AND a.id_responsable = workflow.f_ctx_usuario() AND peregrinaciones.f_rol_en(v.id_viaje) = 'COORDINADOR') THEN ${DENEGADO} END IF;
      IF NOT ${fechaValida("j ->> 'fecha'")} THEN notificacion := 'Indique la fecha'; RETURN; END IF;
      BEGIN v_fecha := (j ->> 'fecha')::date; EXCEPTION WHEN OTHERS THEN notificacion := 'Revise la fecha'; RETURN; END;
      -- Un gasto puede ser anterior a la creación del viaje (reservas, anticipos); los ingresos y traspasos, no.
      IF v_fecha > current_date THEN notificacion := 'La fecha no puede ser posterior a hoy'; RETURN; END IF;
      IF v_tipo <> 'GASTO' AND v_fecha < v.fecha_creado::date THEN notificacion := format('La fecha va desde que se creó el viaje (%s) hasta hoy', to_char(v.fecha_creado, 'DD/MM/YYYY')); RETURN; END IF;
      IF COALESCE(j ->> 'monto', '') !~ ${MONTO} OR (j ->> 'monto')::numeric <= 0 THEN notificacion := 'Indique el monto'; RETURN; END IF;
      v_monto := (j ->> 'monto')::numeric;
      IF length(btrim(COALESCE(j ->> 'descripcion', ''))) NOT BETWEEN 3 AND 300 THEN notificacion := 'Indique el detalle (de 3 a 300 caracteres)'; RETURN; END IF;
      IF length(COALESCE(j ->> 'referencia', '')) > 80 THEN notificacion := 'La referencia puede tener hasta 80 caracteres'; RETURN; END IF;

      IF v_tipo = 'TRASPASO' THEN
        SELECT * INTO b FROM peregrinaciones.cuentas WHERE id_cuenta = NULLIF(j ->> 'id_cuenta_destino', '')::integer AND id_viaje = v.id_viaje AND estado = 'ACTIVA';
        IF b.id_cuenta IS NULL OR b.id_cuenta = a.id_cuenta THEN notificacion := 'Elija otra cuenta del viaje como destino'; RETURN; END IF;
        IF NOT peregrinaciones.f_maneja(v.id_viaje) AND b.tipo <> 'BANCO' THEN notificacion := 'Puede pasar el efectivo a una cuenta de banco del viaje'; RETURN; END IF;
        IF a.id_moneda = b.id_moneda THEN v_destino := v_monto;
        ELSE
          IF COALESCE(j ->> 'monto_destino', '') !~ ${MONTO} OR (j ->> 'monto_destino')::numeric <= 0 THEN
            notificacion := format('Las cuentas tienen distinta moneda: indique cuánto entra en %s según el cambio real', peregrinaciones.f_moneda(b.id_moneda)); RETURN;
          END IF;
          v_destino := (j ->> 'monto_destino')::numeric;
        END IF;
        v_cat := NULL;
      ELSE
        IF NOT EXISTS (SELECT 1 FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                        WHERE g.codigo = 'CATEGORIA_VIAJE' AND g.id_padre IS NULL AND h.id_clasificador = v_cat AND h.estado = 'ACTIVO' AND h.atributos ->> 'tipo' = v_tipo
                          AND (h.id_parroquia IS NULL OR h.id_parroquia = v.id_parroquia)) THEN notificacion := 'Elija la categoría'; RETURN; END IF;
      END IF;
      IF v_tipo <> 'INGRESO' AND a.id_cuenta_contable IS NULL AND peregrinaciones.f_saldo_cuenta(a.id_cuenta) < v_monto THEN notificacion := 'La cuenta no tiene saldo suficiente'; RETURN; END IF;
      IF peregrinaciones.f_mes_cerrado(ARRAY[a.id_cuenta, b.id_cuenta], v_fecha) THEN notificacion := 'Ese mes ya está cerrado en Contabilidad'; RETURN; END IF;
      v_id := peregrinaciones.f_mover(v.id_viaje, v_tipo, v_fecha, a.id_cuenta, b.id_cuenta, v_monto, v_destino, v_cat, btrim(j ->> 'descripcion'), NULLIF(btrim(j ->> 'referencia'), ''), 'MANUAL', NULL);
      datoadicional := v_id; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tipo WHEN 'INGRESO' THEN 'Ingreso registrado' WHEN 'GASTO' THEN 'Gasto registrado' ELSE 'Traspaso registrado' END;
    END $procedure$;
  `);

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- pago del servicio
    CREATE FUNCTION peregrinaciones.f_cuentas_cobro() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN peregrinaciones.f_gestiona() THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cuenta_cobro, 'banco', c.banco, 'titular', c.titular, 'numero', c.numero,
                                                                                                  'tiene_qr', c.qr_archivo IS NOT NULL) ORDER BY c.banco), '[]'::jsonb)
                                                           FROM empresa.cuentas_cobro c WHERE c.estado = 'ACTIVA') END
    $$;
    CREATE FUNCTION peregrinaciones.f_qr_cobro(p_cuenta integer) RETURNS TABLE (archivo varchar, tipo varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT qr_archivo, qr_tipo FROM empresa.cuentas_cobro WHERE id_cuenta_cobro = p_cuenta AND estado = 'ACTIVA' AND qr_archivo IS NOT NULL AND peregrinaciones.f_gestiona()
    $$;
    CREATE FUNCTION peregrinaciones.f_comprobante_cargo(p_cargo integer) RETURNS TABLE (archivo varchar, tipo varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT k.comprobante_archivo, k.comprobante_tipo FROM peregrinaciones.cargos k JOIN peregrinaciones.viajes v ON v.id_viaje = k.id_viaje
       WHERE k.id_cargo = p_cargo AND k.comprobante_archivo IS NOT NULL
         AND (peregrinaciones.f_es_admin() OR (v.id_parroquia = workflow.f_ctx_parroquia() AND peregrinaciones.f_gestiona()))
    $$;
    CREATE FUNCTION peregrinaciones.f_aviso_cargo(p_cargo integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('viaje', v.titulo, 'organiza', pa.nombre, 'mes', k.mes, 'tipo', k.tipo, 'monto', k.monto, 'estado', k.estado, 'motivo', k.motivo,
               'correos', (SELECT COALESCE(jsonb_agg(DISTINCT u.correo), '[]'::jsonb) FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_usuario u ON u.id_usuario = pu.id_usuario
                            JOIN workflow.wf_perfiles_roles pr ON pr.perfil = pu.perfil AND pr.rol = 'PEREGRINACIONES_GESTION' AND pr.habilitado
                           WHERE pu.id_parroquia = v.id_parroquia AND pu.estado_wf = 'ACTIVO' AND u.estado_wf = 'ACTIVO'))
        FROM peregrinaciones.cargos k JOIN peregrinaciones.viajes v ON v.id_viaje = k.id_viaje JOIN parroquia.parroquias pa ON pa.id_parroquia = v.id_parroquia
       WHERE k.id_cargo = p_cargo AND (peregrinaciones.f_es_admin() OR (v.id_parroquia = workflow.f_ctx_parroquia() AND peregrinaciones.f_gestiona()))
    $$;

    -- Quien organiza paga un cobro; la empresa rechaza el pago, da días de prórroga o acuerda un pago único.
    CREATE PROCEDURE peregrinaciones.p_gestion_servicio(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      k peregrinaciones.cargos%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      v_sig varchar;
    BEGIN
      IF v_tr = 'ENVIAR_PAGO_SERVICIO' THEN
        SELECT x.* INTO k FROM peregrinaciones.cargos x JOIN peregrinaciones.viajes w ON w.id_viaje = x.id_viaje
         WHERE x.id_cargo = NULLIF(j ->> 'id', '')::integer AND w.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF x;
        v_sig := workflow.f_obtener_siguiente_estado(k.estado, v_tr, 'CARGOS_PEREGRINACION');
        IF k.id_cargo IS NULL OR v_sig IS NULL OR NOT peregrinaciones.f_gestiona() THEN ${DENEGADO} END IF;
        IF NOT EXISTS (SELECT 1 FROM empresa.cuentas_cobro WHERE id_cuenta_cobro = NULLIF(j ->> 'id_cuenta_cobro', '')::integer AND estado = 'ACTIVA') THEN notificacion := 'Elija la cuenta donde pagó'; RETURN; END IF;
        IF NULLIF(j ->> 'comprobante_archivo', '') IS NULL THEN notificacion := 'Suba el comprobante del pago'; RETURN; END IF;
        UPDATE peregrinaciones.cargos SET estado = v_sig, transaccion = v_tr, id_cuenta_cobro = (j ->> 'id_cuenta_cobro')::integer, comprobante_archivo = j ->> 'comprobante_archivo',
               comprobante_tipo = j ->> 'comprobante_tipo', fecha_envio = now(), motivo = NULL, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_cargo = k.id_cargo;
        datoadicional := k.id_cargo; correcto := true; codigoresultado := 200; notificacion := 'Comprobante enviado: Párroco Control confirmará el pago'; RETURN;
      END IF;

      IF NOT peregrinaciones.f_es_admin() THEN ${DENEGADO} END IF;
      IF v_tr = 'RECHAZAR_PAGO_SERVICIO' THEN
        SELECT * INTO k FROM peregrinaciones.cargos WHERE id_cargo = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
        v_sig := workflow.f_obtener_siguiente_estado(k.estado, v_tr, 'CARGOS_PEREGRINACION');
        IF k.id_cargo IS NULL OR v_sig IS NULL THEN ${DENEGADO} END IF;
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
        UPDATE peregrinaciones.cargos SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_cargo = k.id_cargo;
        datoadicional := k.id_cargo; correcto := true; codigoresultado := 200; notificacion := 'Pago rechazado: el cobro vuelve a quedar por pagar'; RETURN;
      END IF;

      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = NULLIF(j ->> 'id_viaje', '')::integer FOR UPDATE;
      IF v.id_viaje IS NULL OR v.servicio_desde IS NULL THEN ${DENEGADO} END IF;
      IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
      IF v_tr = 'PRORROGAR_SERVICIO' THEN
        IF COALESCE(j ->> 'dias', '') !~ '^[0-9]{1,3}$' OR (j ->> 'dias')::integer NOT BETWEEN 1 AND 180 THEN notificacion := 'La prórroga va de 1 a 180 días'; RETURN; END IF;
        UPDATE peregrinaciones.viajes SET prorroga_hasta = current_date + (j ->> 'dias')::integer, prorroga_motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_viaje = v.id_viaje;
        datoadicional := v.id_viaje; correcto := true; codigoresultado := 200;
        notificacion := format('Prórroga hasta el %s: el viaje vuelve a funcionar normalmente', to_char(current_date + (j ->> 'dias')::integer, 'DD/MM/YYYY')); RETURN;
      END IF;
      IF v_tr = 'PAGO_UNICO' THEN
        IF v.pago_unico IS NOT NULL THEN notificacion := 'Este viaje ya tiene un pago único acordado'; RETURN; END IF;
        IF COALESCE(j ->> 'monto', '') !~ '^[0-9]{1,7}([.][0-9]{1,2})?$' THEN notificacion := 'Indique el monto acordado'; RETURN; END IF;
        UPDATE peregrinaciones.cargos SET estado = 'ANULADO', transaccion = 'ANULAR_CARGO', motivo = 'Reemplazado por el pago único acordado', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_viaje = v.id_viaje AND estado = 'PENDIENTE';
        INSERT INTO peregrinaciones.cargos (id_viaje, mes, participantes, organizadores, detalle, monto, tipo, motivo, estado, transaccion, id_creado_por)
        VALUES (v.id_viaje, date_trunc('month', current_date)::date, 0, 0, jsonb_build_object('acuerdo', btrim(j ->> 'motivo')), (j ->> 'monto')::numeric, 'UNICO', btrim(j ->> 'motivo'),
                CASE WHEN (j ->> 'monto')::numeric = 0 THEN 'PAGADO' ELSE 'PENDIENTE' END, 'ACORDAR_PAGO_UNICO', workflow.f_ctx_usuario());
        UPDATE peregrinaciones.viajes SET pago_unico = (j ->> 'monto')::numeric, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_viaje = v.id_viaje;
        datoadicional := v.id_viaje; correcto := true; codigoresultado := 200; notificacion := 'Pago único acordado: ya no se generan cobros mensuales para este viaje'; RETURN;
      END IF;
      ${DENEGADO}
    END $procedure$;

    -- ---------------------------------------------------------------- funciones reescritas
    CREATE OR REPLACE FUNCTION peregrinaciones.f_servicio(p_viaje integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('desde', v.servicio_desde, 'hasta', v.servicio_hasta, 'solo_consulta', peregrinaciones.f_solo_consulta(v.id_viaje),
        'suspension', peregrinaciones.f_suspension(v.id_viaje), 'prorroga_hasta', v.prorroga_hasta, 'pago_unico', v.pago_unico, 'puede_pagar', peregrinaciones.f_gestiona(),
        'plazos', (SELECT jsonb_build_object('temporal', t.dias_suspension_temporal, 'definitiva', t.dias_suspension_definitiva) FROM empresa.tarifa_peregrinacion t),
        'estimado', CASE WHEN v.pago_unico IS NULL AND v.servicio_desde IS NOT NULL AND current_date BETWEEN v.servicio_desde AND v.servicio_hasta THEN peregrinaciones.f_cargo_mes(v.id_viaje, current_date) END,
        'cargos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', k.id_cargo, 'mes', k.mes, 'tipo', k.tipo, 'participantes', k.participantes, 'organizadores', k.organizadores, 'detalle', k.detalle,
                                                                'monto', k.monto, 'estado', k.estado, 'estado_descripcion', s.descripcion, 'estado_tono', s.tono, 'referencia', k.referencia,
                                                                'motivo', k.motivo, 'tiene_comprobante', k.comprobante_archivo IS NOT NULL, 'fecha_envio', k.fecha_envio,
                                                                'dias', current_date - k.fecha_creado::date) ORDER BY k.mes DESC, k.id_cargo DESC), '[]'::jsonb)
                     FROM peregrinaciones.cargos k JOIN workflow.wf_estados s ON s.tabla = 'CARGOS_PEREGRINACION' AND s.estado = k.estado WHERE k.id_viaje = v.id_viaje))
        FROM peregrinaciones.viajes v WHERE v.id_viaje = p_viaje
    $$;

    CREATE OR REPLACE FUNCTION peregrinaciones.f_cobros_empresa() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN peregrinaciones.f_es_admin() THEN jsonb_build_object(
        'tarifa', empresa.f_tarifa_peregrinacion(),
        'cargos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', k.id_cargo, 'mes', k.mes, 'tipo', k.tipo, 'viaje', v.titulo, 'organiza', pa.nombre, 'tipo_entidad', pa.tipo,
                                                                'participantes', k.participantes, 'organizadores', k.organizadores, 'detalle', k.detalle, 'monto', k.monto,
                                                                'referencia', k.referencia, 'motivo', k.motivo, 'tiene_comprobante', k.comprobante_archivo IS NOT NULL,
                                                                'cuenta', (SELECT cc.banco || ' · ' || cc.numero FROM empresa.cuentas_cobro cc WHERE cc.id_cuenta_cobro = k.id_cuenta_cobro),
                                                                'fecha_envio', k.fecha_envio, 'dias', current_date - k.fecha_creado::date,
                                                                'estado', k.estado, 'estado_descripcion', s.descripcion, 'estado_tono', s.tono,
                                                                'acciones', (SELECT COALESCE(jsonb_agg(a), '[]'::jsonb) FROM jsonb_array_elements(${acciones('CARGOS_PEREGRINACION', 'k.estado')}) a
                                                                              WHERE a ->> 'transaccion' <> 'ENVIAR_PAGO_SERVICIO'))
                                            ORDER BY k.estado NOT IN ('ENVIADO', 'PENDIENTE'), k.estado <> 'ENVIADO', k.mes DESC, pa.nombre), '[]'::jsonb)
                     FROM peregrinaciones.cargos k JOIN peregrinaciones.viajes v ON v.id_viaje = k.id_viaje JOIN parroquia.parroquias pa ON pa.id_parroquia = v.id_parroquia
                     JOIN workflow.wf_estados s ON s.tabla = 'CARGOS_PEREGRINACION' AND s.estado = k.estado),
        'viajes', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', v.id_viaje, 'viaje', v.titulo, 'organiza', pa.nombre, 'tipo_entidad', pa.tipo, 'desde', v.servicio_desde, 'hasta', v.servicio_hasta,
                                                                'estado', v.estado, 'suspension', peregrinaciones.f_suspension(v.id_viaje), 'prorroga_hasta', v.prorroga_hasta,
                                                                'prorroga_motivo', v.prorroga_motivo, 'pago_unico', v.pago_unico,
                                                                'pendiente', (SELECT COALESCE(sum(k.monto), 0) FROM peregrinaciones.cargos k WHERE k.id_viaje = v.id_viaje AND k.estado IN ('PENDIENTE', 'ENVIADO')),
                                                                'estimado', CASE WHEN v.pago_unico IS NULL AND current_date BETWEEN v.servicio_desde AND v.servicio_hasta THEN peregrinaciones.f_cargo_mes(v.id_viaje, current_date) END)
                                            ORDER BY peregrinaciones.f_suspension(v.id_viaje) IS NULL, pa.nombre, v.titulo), '[]'::jsonb)
                     FROM peregrinaciones.viajes v JOIN parroquia.parroquias pa ON pa.id_parroquia = v.id_parroquia
                    WHERE v.servicio_desde IS NOT NULL AND (current_date <= v.servicio_hasta OR EXISTS (SELECT 1 FROM peregrinaciones.cargos k WHERE k.id_viaje = v.id_viaje AND k.estado IN ('PENDIENTE', 'ENVIADO'))))) END
    $$;

    -- ---------------------------------------------------------------- contador
    CREATE OR REPLACE FUNCTION peregrinaciones.f_contar_por_aceptar() RETURNS bigint
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT (SELECT count(*) FROM peregrinaciones.inscripciones i JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje
               WHERE v.id_parroquia = workflow.f_ctx_parroquia() AND i.estado = 'PREINSCRITA' AND peregrinaciones.f_maneja_delegacion(v.id_viaje, i.id_delegacion))
           + (SELECT count(*) FROM peregrinaciones.pagos g JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = g.id_inscripcion JOIN peregrinaciones.viajes v ON v.id_viaje = i.id_viaje
               WHERE v.id_parroquia = workflow.f_ctx_parroquia() AND g.estado = 'ENVIADO' AND peregrinaciones.f_maneja_delegacion(v.id_viaje, i.id_delegacion))
    $$;
    UPDATE workflow.wf_accesos_directos SET etiqueta_contador = 'por atender', descripcion = 'Viajes, inscripciones, pagos y equipo' WHERE modulo = 'PEREGRINACIONES' AND ruta = '/peregrinaciones';
  `);
  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
};

export const down = (pgm) => {
  [...PARCHES].reverse().forEach(([firma, pares]) => pgm.sql(parche(firma, inverso(pares))));
  pgm.sql(String.raw`
    UPDATE workflow.wf_accesos_directos SET etiqueta_contador = 'por aceptar', descripcion = 'Viajes, inscripciones y equipo' WHERE modulo = 'PEREGRINACIONES' AND ruta = '/peregrinaciones';
    ${original('CREATE FUNCTION peregrinaciones.f_contar_por_aceptar(')}
    ${original('CREATE FUNCTION peregrinaciones.f_servicio(')}
    ${original('CREATE FUNCTION peregrinaciones.f_cobros_empresa(')}
    DROP PROCEDURE peregrinaciones.p_gestion_servicio(text, boolean, text, integer, integer), peregrinaciones.p_gestion_movimiento_viaje(text, boolean, text, integer, integer),
      peregrinaciones.p_gestion_reembolso(text, boolean, text, integer, integer), peregrinaciones.p_confirmar_inscripcion(text, boolean, text, integer, integer),
      peregrinaciones.p_gestion_pago_viaje(text, boolean, text, integer, integer), peregrinaciones.p_gestion_cuenta_viaje(text, boolean, text, integer, integer),
      peregrinaciones.p_gestion_plan_pagos(text, boolean, text, integer, integer);
    DROP FUNCTION peregrinaciones.f_aviso_cargo(integer), peregrinaciones.f_comprobante_cargo(integer), peregrinaciones.f_qr_cobro(integer), peregrinaciones.f_cuentas_cobro(),
      peregrinaciones.f_avisos_cuotas(), peregrinaciones.f_aviso_pago(integer), peregrinaciones.f_asociar_adjunto(integer, varchar, varchar), peregrinaciones.f_adjunto(integer),
      peregrinaciones.f_asociar_comprobante(integer, varchar, varchar), peregrinaciones.f_comprobante_pago(integer), peregrinaciones.f_asociar_qr(integer, varchar, varchar),
      peregrinaciones.f_qr_cuenta(integer), peregrinaciones.f_mis_pagos(), peregrinaciones.f_finanzas(integer), peregrinaciones.f_cuentas_json(integer, boolean),
      peregrinaciones.f_usa_cuenta(integer), peregrinaciones.f_anular_mov(text, integer, text),
      peregrinaciones.f_mover(integer, text, date, integer, integer, numeric, numeric, integer, text, text, text, integer), peregrinaciones.f_reflejar(integer),
      peregrinaciones.f_centro(integer), peregrinaciones.f_mes_cerrado(integer[], date), peregrinaciones.f_contable(integer), peregrinaciones.f_revisar_confirmacion(integer),
      peregrinaciones.f_cuenta_inscrito(integer), peregrinaciones.f_reembolso_sugerido(integer), peregrinaciones.f_porcentaje_reembolso(integer), peregrinaciones.f_ventana(integer),
      peregrinaciones.f_esperado(integer, numeric, date), peregrinaciones.f_neto(integer), peregrinaciones.f_saldo_cuenta(integer);

    -- Lo que entró a Contabilidad desde los viajes se borra con su centro de costo.
    DELETE FROM contabilidad.movimientos WHERE origen = 'VIAJE';
    UPDATE contabilidad.movimientos SET id_centro = NULL WHERE id_centro IN (SELECT id_centro FROM peregrinaciones.viajes WHERE id_centro IS NOT NULL);
    CREATE TEMP TABLE _centros ON COMMIT DROP AS SELECT id_centro FROM peregrinaciones.viajes WHERE id_centro IS NOT NULL;
    ALTER TABLE peregrinaciones.viajes DROP COLUMN id_centro;
    DELETE FROM contabilidad.centros_costo WHERE id_centro IN (SELECT id_centro FROM _centros);
    ALTER TABLE contabilidad.movimientos DROP CONSTRAINT movimientos_origen_check;
    ALTER TABLE contabilidad.movimientos ADD CONSTRAINT movimientos_origen_check CHECK (origen IN (${ORIGENES}));
    DELETE FROM contabilidad.categorias WHERE codigo IN ('PEREGRINACIONES', 'PEREGRINACIONES_GASTO') AND id_parroquia IS NULL;
    DELETE FROM parametricas.par_clasificador WHERE codigo = 'PEREGRINACION' AND id_padre = (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo = 'TIPO_CENTRO_COSTO' AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE id_padre = (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo = 'CATEGORIA_VIAJE' AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo = 'CATEGORIA_VIAJE' AND id_padre IS NULL;

    DROP TABLE peregrinaciones.movimientos, peregrinaciones.reembolsos, peregrinaciones.pagos, peregrinaciones.cuentas, peregrinaciones.tramos_reembolso, peregrinaciones.cuotas;
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_transiciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_transacciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_estados WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_tablas WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});

    UPDATE peregrinaciones.cargos SET estado = 'PENDIENTE' WHERE estado = 'ENVIADO';
    DELETE FROM peregrinaciones.cargos WHERE tipo = 'UNICO';
    ${AGREGADAS.map(([tabla, t]) => `DELETE FROM workflow.wf_roles_transacciones WHERE tabla = ${q(tabla)} AND transaccion = ${q(t)};
    DELETE FROM workflow.wf_transiciones WHERE tabla = ${q(tabla)} AND transaccion = ${q(t)};
    DELETE FROM workflow.wf_transacciones WHERE tabla = ${q(tabla)} AND transaccion = ${q(t)};`).join('\n    ')}
    DELETE FROM workflow.wf_transiciones WHERE tabla = 'CARGOS_PEREGRINACION' AND estado_inicial = 'ENVIADO';
    DELETE FROM workflow.wf_estados WHERE tabla = 'CARGOS_PEREGRINACION' AND estado = 'ENVIADO';
    DROP INDEX peregrinaciones.ux_cargos_mes;
    ALTER TABLE peregrinaciones.cargos DROP COLUMN tipo, DROP COLUMN id_cuenta_cobro, DROP COLUMN comprobante_archivo, DROP COLUMN comprobante_tipo, DROP COLUMN fecha_envio;
    ALTER TABLE peregrinaciones.cargos ADD CONSTRAINT cargos_id_viaje_mes_key UNIQUE (id_viaje, mes);
    UPDATE peregrinaciones.viajes SET transaccion = 'EDITAR_VIAJE' WHERE transaccion = 'CONFIGURAR_PAGOS';
    UPDATE peregrinaciones.inscripciones SET transaccion = 'INSCRIBIR' WHERE transaccion = 'CONFIRMAR_INSCRIPCION';
    ALTER TABLE peregrinaciones.inscripciones DROP CONSTRAINT inscripciones_confirmacion, DROP COLUMN confirmada_en, DROP COLUMN confirmacion, DROP COLUMN id_confirmada_por;
    ALTER TABLE peregrinaciones.viajes DROP COLUMN monto_inscripcion, DROP COLUMN reembolsa_inscripcion, DROP COLUMN aviso_reembolso, DROP COLUMN prorroga_hasta,
      DROP COLUMN prorroga_motivo, DROP COLUMN pago_unico;
    DROP FUNCTION peregrinaciones.f_motivo_consulta(integer), peregrinaciones.f_suspension(integer);
    ALTER TABLE empresa.tarifa_peregrinacion DROP CONSTRAINT tarifa_suspension_orden, DROP COLUMN dias_suspension_temporal, DROP COLUMN dias_suspension_definitiva, DROP COLUMN meses_gastos;
  `);
};
