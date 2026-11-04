// Fase 7 (parte 2): apertura y cierre de cajas, verificación de pagos digitales y conciliación de bancos.
//
// Una caja se abre sola con su primer movimiento después del último cierre, y se cierra cuando el párroco lo
// decide; puede haber varias abiertas, una por persona. Quien maneja la caja, o quien administra, cuenta billetes
// y monedas (arqueo): desde ahí esa apertura queda congelada y lo que entre abre otra. El párroco la cierra: explica
// la diferencia, que queda como sobrante o faltante, y decide si el efectivo se queda o pasa a otra cuenta.
//
// QR y transferencias van en una sección aparte: no están físicamente en la caja. Quien cobra los verifica en la
// aplicación con que cobra (por ejemplo Altoke, sin ver los movimientos de la cuenta); párroco y contador también
// pueden. Al cerrar, los verificados pasan a la cuenta de banco; los demás siguen pendientes.
//
// Si secretaría recibe dinero y lo registra ella, elige de qué cuenta salió sin ver su saldo. Suma a su caja, pero
// no descuenta del origen hasta que el párroco lo confirma; si lo rechaza, sale de la caja.
//
// Un movimiento de una caja ya arqueada no se toca: lo que firmaron queda igual. Si una corrección cambia el dinero,
// la diferencia entra como ajuste en la caja abierta. Por eso corregir un cobro de una caja arqueada pide autorización.
import { up as correccionUp } from './1833200000000_correccion-de-cobros.js';
import { up as contabilidadUp } from './1833300000000_contabilidad.js';

export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, contabilidad, cobros, misas, parroquia, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const q = (v) => `'${String(v).replace(/'/g, "''")}'`;

const capturar = (up) => {
  const sqls = [];
  up({ sql: (s) => sqls.push(s) });
  return sqls.join('\n');
};
const extraer = (texto, inicio, fin) => {
  const a = texto.indexOf(inicio);
  const b = texto.indexOf(fin, a);
  if (a < 0 || b < 0) throw new Error(`No se encontró ${inicio}`);
  return texto.slice(a, b + fin.length);
};
const cambiar = (texto, pares) => pares.reduce((t, [a, b]) => {
  if (!t.includes(a)) throw new Error(`No se encontró: ${a.slice(0, 90)}`);
  return t.split(a).join(b);
}, texto);
const reemplazable = (t) => t.replace(/^CREATE (PROCEDURE|FUNCTION)/, 'CREATE OR REPLACE $1');

const FIN_PROC = 'END $procedure$;';
const CON = capturar(contabilidadUp);
const COR = capturar(correccionUp);

const saldoAntes = reemplazable(extraer(CON, 'CREATE FUNCTION contabilidad.f_saldo(', '$$;'));
const autoAntes = reemplazable(extraer(CON, 'CREATE FUNCTION contabilidad.f_mov_auto(', 'END $$;'));
const anularAntes = reemplazable(extraer(CON, 'CREATE FUNCTION contabilidad.f_mov_anular(', '$$;'));
const tocarAntes = reemplazable(extraer(CON, 'CREATE FUNCTION contabilidad.f_puede_tocar(', '$$;'));
const listarAntes = extraer(CON, 'CREATE FUNCTION contabilidad.f_listar_movimientos(', '$$;');
const parametrosAntes = reemplazable(extraer(CON, 'CREATE FUNCTION contabilidad.f_parametros(', '$$;'));
const cuentaAntes = reemplazable(extraer(CON, 'CREATE PROCEDURE contabilidad.p_gestion_cuenta(', FIN_PROC));
const movimientoAntes = reemplazable(extraer(CON, 'CREATE PROCEDURE contabilidad.p_gestion_movimiento(', FIN_PROC));
const correccionAntes = reemplazable(extraer(COR, 'CREATE FUNCTION cobros.f_correccion(', 'END $$;'));

const correccionNueva = cambiar(correccionAntes, [
  [`      v_vigente boolean;
    BEGIN`, `      v_vigente boolean;
      v_libre boolean;
    BEGIN`],
  [`      SELECT * INTO p FROM cobros.correcciones WHERE id_cobro = p_cobro ORDER BY id_correccion DESC LIMIT 1;`,
    `      -- Sin autorización, sólo lo del día y mientras su caja no se haya arqueado.
      v_libre := v_hoy AND COALESCE((SELECT s.estado = 'ABIERTA' FROM contabilidad.movimientos m JOIN contabilidad.sesiones_caja s ON s.id_sesion = m.id_sesion
                                      WHERE m.origen = 'COBRO' AND m.id_origen = p_cobro AND m.estado = 'REGISTRADO'), true);
      SELECT * INTO p FROM cobros.correcciones WHERE id_cobro = p_cobro ORDER BY id_correccion DESC LIMIT 1;`],
  [`RETURN jsonb_build_object('del_dia', v_hoy,`, `RETURN jsonb_build_object('del_dia', v_hoy, 'libre', v_libre,`],
  [`AND (v_hoy OR v_titular OR COALESCE(`, `AND (v_libre OR v_titular OR COALESCE(`],
  [`AND NOT v_hoy AND NOT v_titular AND`, `AND NOT v_libre AND NOT v_titular AND`],
]);

const saldoNuevo = cambiar(saldoAntes, [
  [`SELECT sum(CASE WHEN m.id_cuenta_destino = p_cuenta OR m.tipo = 'INGRESO' THEN m.monto ELSE -m.monto END)`,
    `SELECT sum(CASE WHEN m.id_cuenta_destino = p_cuenta OR m.tipo = 'INGRESO' THEN m.monto WHEN m.estado = 'REGISTRADO' THEN -m.monto ELSE 0 END)`],
  [`AND m.estado = 'REGISTRADO' AND (p_hasta IS NULL`, `AND m.estado IN ('REGISTRADO', 'POR_CONFIRMAR') AND (p_hasta IS NULL`],
]);

const autoNuevo = cambiar(autoAntes, [
  [`      v_categoria integer := (SELECT id_categoria FROM contabilidad.categorias WHERE codigo = p_categoria AND id_parroquia IS NULL);
    BEGIN`, `      v_categoria integer := (SELECT id_categoria FROM contabilidad.categorias WHERE codigo = p_categoria AND id_parroquia IS NULL);
      m contabilidad.movimientos%ROWTYPE;
    BEGIN
      -- Si su caja ya se arqueó, el movimiento queda como lo firmaron y la diferencia entra a la caja abierta.
      SELECT * INTO m FROM contabilidad.movimientos WHERE origen = p_origen AND id_origen = p_id AND estado = 'REGISTRADO';
      IF m.id_movimiento IS NOT NULL AND contabilidad.f_sesion_congelada(m.id_sesion) THEN
        PERFORM contabilidad.f_mov_igualar(m, p_monto, p_medio, 'Corrección de ' || m.numero);
        UPDATE contabilidad.movimientos SET id_categoria = v_categoria, referencia = left(p_referencia, 80), descripcion = left(p_descripcion, 300), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_movimiento = m.id_movimiento;
        RETURN;
      END IF;
`],
]);

const anularNuevo = `CREATE OR REPLACE FUNCTION contabilidad.f_mov_anular(p_origen text, p_id integer, p_motivo text) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      m contabilidad.movimientos%ROWTYPE;
    BEGIN
      SELECT * INTO m FROM contabilidad.movimientos WHERE origen = p_origen AND id_origen = p_id AND estado = 'REGISTRADO';
      IF m.id_movimiento IS NULL THEN RETURN; END IF;
      IF contabilidad.f_sesion_congelada(m.id_sesion) THEN
        PERFORM contabilidad.f_mov_igualar(m, 0, m.id_medio, left(p_motivo, 250) || ': se revierte ' || m.numero);
        RETURN;
      END IF;
      UPDATE contabilidad.movimientos SET estado = 'ANULADO', transaccion = 'ANULAR_MOVIMIENTO', motivo = left(p_motivo, 300), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_movimiento = m.id_movimiento;
    END $$;`;

const tocarNuevo = cambiar(tocarAntes, [[`SELECT NOT contabilidad.f_cerrado(m.id_parroquia, m.fecha)
             AND`, `SELECT NOT contabilidad.f_cerrado(m.id_parroquia, m.fecha)
             AND NOT contabilidad.f_sesion_congelada(m.id_sesion) AND NOT contabilidad.f_sesion_congelada(m.id_sesion_destino)
             AND`]]);

const listarNuevo = cambiar(listarAntes, [
  [`puede_anular boolean, puede_adjuntar boolean)`, `puede_anular boolean, puede_adjuntar boolean, puede_confirmar boolean, por_verificar boolean, verificado boolean)`],
  [`             m.estado = 'REGISTRADO' AND contabilidad.f_puede_tocar(m.id_movimiento)
        FROM`, `             m.estado = 'REGISTRADO' AND contabilidad.f_puede_tocar(m.id_movimiento),
             m.estado = 'POR_CONFIRMAR' AND workflow.f_obtener_siguiente_estado('POR_CONFIRMAR', 'CONFIRMAR_TRANSFERENCIA', 'MOVIMIENTOS') IS NOT NULL,
             contabilidad.f_por_verificar(m) AND (workflow.f_tiene_rol('CONTABILIDAD_ADMIN') OR c.id_responsable = workflow.f_ctx_usuario()),
             m.fecha_verificacion IS NOT NULL
        FROM`],
]);

const parametrosNuevo = cambiar(parametrosAntes, [[`'es_admin', workflow.f_tiene_rol('CONTABILIDAD_ADMIN'),`, `'es_admin', workflow.f_tiene_rol('CONTABILIDAD_ADMIN'), 'es_titular', workflow.f_tiene_rol('CONTABILIDAD_TITULAR'),`]]);

const cuentaNueva = cambiar(cuentaAntes, [
  [`        IF v_tr = 'INHABILITAR_CUENTA' AND contabilidad.f_saldo(c.id_cuenta) <> 0 THEN notificacion := 'La cuenta tiene saldo: páselo antes a otra cuenta'; RETURN; END IF;`,
    `        IF v_tr = 'INHABILITAR_CUENTA' AND contabilidad.f_saldo(c.id_cuenta) <> 0 THEN notificacion := 'La cuenta tiene saldo: páselo antes a otra cuenta'; RETURN; END IF;
        IF v_tr = 'INHABILITAR_CUENTA' AND EXISTS (SELECT 1 FROM contabilidad.sesiones_caja WHERE id_cuenta = c.id_cuenta AND estado <> 'CERRADA') THEN notificacion := 'La caja está abierta: ciérrela primero'; RETURN; END IF;`],
  [`        IF EXISTS (SELECT 1 FROM contabilidad.periodos WHERE id_parroquia = v_p AND estado = 'CERRADO') THEN notificacion := 'Con meses cerrados, el saldo inicial no se cambia'; RETURN; END IF;`,
    `        IF EXISTS (SELECT 1 FROM contabilidad.periodos WHERE id_parroquia = v_p AND estado = 'CERRADO') THEN notificacion := 'Con meses cerrados, el saldo inicial no se cambia'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM contabilidad.sesiones_caja WHERE id_cuenta = c.id_cuenta AND estado <> 'ABIERTA') THEN notificacion := 'Esta caja ya tuvo un arqueo: el saldo inicial no se cambia'; RETURN; END IF;`],
  [`        datoadicional := c.id_cuenta; notificacion := 'Cuenta actualizada';
      END IF;
      correcto := true; codigoresultado := 200;`, `        UPDATE contabilidad.sesiones_caja SET saldo_inicial = round(v_saldo, 2) WHERE id_cuenta = c.id_cuenta AND estado = 'ABIERTA';
        datoadicional := c.id_cuenta; notificacion := 'Cuenta actualizada';
      END IF;
      correcto := true; codigoresultado := 200;`],
]);

const movimientoNuevo = cambiar(movimientoAntes, [
  [`      v_numero varchar;
    BEGIN`, `      v_numero varchar;
      v_pendiente boolean := false;
    BEGIN`],
  [`        IF NOT COALESCE(contabilidad.f_puede_tocar(m.id_movimiento), false) THEN notificacion := 'Un movimiento de días pasados`,
    `        IF contabilidad.f_sesion_congelada(m.id_sesion) OR contabilidad.f_sesion_congelada(m.id_sesion_destino) THEN notificacion := 'La caja de este movimiento ya se arqueó: registre un movimiento contrario'; RETURN; END IF;
        IF NOT COALESCE(contabilidad.f_puede_tocar(m.id_movimiento), false) THEN notificacion := 'Un movimiento de días pasados`],
  [`      IF v_cajita IS NOT NULL THEN
        SELECT id_categoria`, `      IF v_tr = 'VERIFICAR_PAGO' THEN
        IF NOT contabilidad.f_por_verificar(m) THEN notificacion := 'Este pago no necesita verificarse'; RETURN; END IF;
        IF NOT contabilidad.f_es_admin() AND NOT EXISTS (SELECT 1 FROM contabilidad.cuentas WHERE id_cuenta = m.id_cuenta AND id_responsable = workflow.f_ctx_usuario()) THEN ${DENEGADO} END IF;
        UPDATE contabilidad.movimientos SET fecha_verificacion = now(), id_verificado_por = workflow.f_ctx_usuario(), transaccion = v_tr WHERE id_movimiento = m.id_movimiento;
        correcto := true; codigoresultado := 200; datoadicional := m.id_movimiento; notificacion := 'Pago verificado'; RETURN;
      END IF;

      IF v_tr IN ('CONFIRMAR_TRANSFERENCIA', 'RECHAZAR_TRANSFERENCIA') THEN
        IF contabilidad.f_cerrado(v_p, m.fecha) THEN notificacion := 'El mes está cerrado: reábralo primero'; RETURN; END IF;
        IF v_tr = 'RECHAZAR_TRANSFERENCIA' THEN
          IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
          UPDATE contabilidad.movimientos SET estado = v_sig, transaccion = v_tr, motivo = left(btrim(j ->> 'motivo'), 300), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_movimiento = m.id_movimiento;
          correcto := true; codigoresultado := 200; datoadicional := m.id_movimiento; notificacion := 'Rechazado: el monto sale de la caja'; RETURN;
        END IF;
        -- Si el origen es una caja, descuenta de su apertura actual: una arqueada ya no cambia.
        UPDATE contabilidad.movimientos SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now(),
               id_sesion = CASE WHEN EXISTS (SELECT 1 FROM contabilidad.cuentas k WHERE k.id_cuenta = m.id_cuenta AND k.id_responsable IS NOT NULL) THEN contabilidad.f_sesion_abierta(m.id_cuenta) END
         WHERE id_movimiento = m.id_movimiento;
        correcto := true; codigoresultado := 200; datoadicional := m.id_movimiento; notificacion := 'Confirmado: ya se descontó de la cuenta de origen'; RETURN;
      END IF;

      IF v_cajita IS NOT NULL THEN
        SELECT id_categoria`],
  [`      IF NOT contabilidad.f_es_admin() AND c.id_responsable IS DISTINCT FROM workflow.f_ctx_usuario() THEN notificacion := 'Usted sólo puede registrar en su propia caja'; RETURN; END IF;`,
    `      IF NOT contabilidad.f_es_admin() AND c.id_responsable IS DISTINCT FROM workflow.f_ctx_usuario() THEN
        -- Dinero que recibe de otra cuenta: elige el origen, sin verlo, y queda por confirmar.
        IF v_tipo = 'TRANSFERENCIA' AND EXISTS (SELECT 1 FROM contabilidad.cuentas k WHERE k.id_cuenta = v_destino AND k.id_parroquia = v_p AND k.estado = 'ACTIVA' AND k.id_responsable = workflow.f_ctx_usuario()) THEN
          v_pendiente := true;
        ELSE
          notificacion := 'Usted sólo puede registrar en su propia caja'; RETURN;
        END IF;
      END IF;`],
  [`      IF v_fecha < c.fecha_saldo THEN notificacion :=`, `      IF v_fecha < c.fecha_saldo AND NOT v_pendiente THEN notificacion :=`],
  [`VALUES (v_p, v_numero, v_tipo, v_fecha, c.id_cuenta, v_destino, v_categoria, v_centro, v_cajita, v_medio, v_monto, left(v_desc, 300), left(v_ref, 80), v_sig, v_tr, workflow.f_ctx_usuario())`,
    `VALUES (v_p, v_numero, v_tipo, v_fecha, c.id_cuenta, v_destino, v_categoria, v_centro, v_cajita, v_medio, v_monto, left(v_desc, 300), left(v_ref, 80), CASE WHEN v_pendiente THEN 'POR_CONFIRMAR' ELSE v_sig END, v_tr, workflow.f_ctx_usuario())`],
  [`      correcto := true; codigoresultado := 200; notificacion := format('Movimiento %s registrado', v_numero);`,
    `      correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN v_pendiente THEN format('Movimiento %s registrado: queda por confirmar el párroco', v_numero) ELSE format('Movimiento %s registrado', v_numero) END;`],
]);

const DENOMINACIONES = [
  ['B200', 'Billete de Bs 200', 200, 'BILLETE'], ['B100', 'Billete de Bs 100', 100, 'BILLETE'], ['B50', 'Billete de Bs 50', 50, 'BILLETE'], ['B20', 'Billete de Bs 20', 20, 'BILLETE'], ['B10', 'Billete de Bs 10', 10, 'BILLETE'],
  ['M5', 'Moneda de Bs 5', 5, 'MONEDA'], ['M2', 'Moneda de Bs 2', 2, 'MONEDA'], ['M1', 'Moneda de Bs 1', 1, 'MONEDA'], ['M050', 'Moneda de 50 centavos', 0.5, 'MONEDA'], ['M020', 'Moneda de 20 centavos', 0.2, 'MONEDA'], ['M010', 'Moneda de 10 centavos', 0.1, 'MONEDA'],
];
const TABLAS = {
  SESIONES_CAJA: ['sesiones_caja', 'Aperturas de caja', [['ABIERTA', 'Abierta', 'info'], ['ARQUEADA', 'Arqueada, por cerrar', 'alerta'], ['CERRADA', 'Cerrada', 'exito']], [
    ['REGISTRAR_ARQUEO', 'Arquear', 'calculate', [['ABIERTA', 'ARQUEADA'], ['ARQUEADA', 'ARQUEADA']], 'CONTABILIDAD_USO', false],
    ['CERRAR_CAJA', 'Cerrar caja', 'lock', [['ARQUEADA', 'CERRADA']], 'CONTABILIDAD_TITULAR', true],
  ]],
  CONCILIACIONES: ['conciliaciones', 'Conciliaciones de banco', [['INICIAL', 'Inicio del registro', 'neutro'], ['REGISTRADA', 'Registrada', 'exito'], ['ANULADA', 'Anulada', 'neutro']], [
    ['REGISTRAR_CONCILIACION', 'Conciliar', 'task_alt', [['INICIAL', 'REGISTRADA']], 'CONTABILIDAD_ADMIN', false],
    ['ANULAR_CONCILIACION', 'Deshacer', 'undo', [['REGISTRADA', 'ANULADA']], 'CONTABILIDAD_ADMIN', false],
  ]],
};
const ORIGENES = `'MANUAL', 'COBRO', 'COLECTA', 'PAGO_CLERO', 'AJUSTE', 'ARQUEO'`;

export const up = (pgm) => {
  pgm.sql(`INSERT INTO parametricas.par_clasificador (codigo, nombre, transaccion) VALUES ('DENOMINACION_EFECTIVO', 'Billetes y monedas', 'CREAR_CLASIFICADOR');`);
  DENOMINACIONES.forEach(([c, n, v, t], i) => pgm.sql(`INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, transaccion)
    SELECT id_clasificador, ${q(c)}, ${q(n)}, ${i + 1}, '{"valor": ${v}, "tipo": "${t}"}'::jsonb, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = 'DENOMINACION_EFECTIVO' AND id_padre IS NULL;`));

  for (const [tabla, [nt, desc, estados, transacciones]] of Object.entries(TABLAS)) {
    pgm.sql(`INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES (${q(tabla)}, 'CONTABILIDAD', 'contabilidad', ${q(nt)}, ${q(desc)});`);
    estados.forEach(([e, d, t], i) => pgm.sql(`INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES (${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i});`));
    transacciones.forEach(([tr, d, ic, trans, rol, tit], i) => {
      pgm.sql(`INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden, solo_titular) VALUES (${q(tabla)}, ${q(tr)}, ${q(d)}, ${q(ic)}, ${i + 1}, ${tit});`);
      trans.forEach(([a, b]) => pgm.sql(`INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES (${q(tabla)}, ${q(a)}, ${q(tr)}, ${q(b)});`));
      pgm.sql(`INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES (${q(rol)}, ${q(tabla)}, ${q(tr)});`);
    });
  }

  pgm.sql(String.raw`
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ('MOVIMIENTOS', 'POR_CONFIRMAR', 'Por confirmar', 'alerta', 3), ('MOVIMIENTOS', 'RECHAZADO', 'Rechazado', 'peligro', 4);
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden, solo_titular, visible) VALUES
      ('MOVIMIENTOS', 'VERIFICAR_PAGO', 'Verificar pago', 'verified', 3, false, false),
      ('MOVIMIENTOS', 'CONFIRMAR_TRANSFERENCIA', 'Confirmar', 'task_alt', 4, true, true),
      ('MOVIMIENTOS', 'RECHAZAR_TRANSFERENCIA', 'Rechazar', 'cancel', 5, true, true);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES
      ('MOVIMIENTOS', 'REGISTRADO', 'VERIFICAR_PAGO', 'REGISTRADO'),
      ('MOVIMIENTOS', 'POR_CONFIRMAR', 'CONFIRMAR_TRANSFERENCIA', 'REGISTRADO'),
      ('MOVIMIENTOS', 'POR_CONFIRMAR', 'RECHAZAR_TRANSFERENCIA', 'RECHAZADO');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES
      ('CONTABILIDAD_USO', 'MOVIMIENTOS', 'VERIFICAR_PAGO'),
      ('CONTABILIDAD_TITULAR', 'MOVIMIENTOS', 'CONFIRMAR_TRANSFERENCIA'),
      ('CONTABILIDAD_TITULAR', 'MOVIMIENTOS', 'RECHAZAR_TRANSFERENCIA');

    INSERT INTO contabilidad.categorias (tipo, codigo, nombre, estado, transaccion) VALUES
      ('INGRESO', 'SOBRANTES', 'Sobrantes y ajustes de caja', 'ACTIVA', 'CREAR_CATEGORIA'), ('GASTO', 'FALTANTES', 'Faltantes y ajustes de caja', 'ACTIVA', 'CREAR_CATEGORIA');

    UPDATE workflow.wf_menus SET orden = orden + 1 WHERE nro_menu IN (52, 53, 54, 55, 56);
    UPDATE workflow.wf_menus SET orden = orden + 1 WHERE nro_menu IN (54, 55, 56);
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES
      (57, 'CONTABILIDAD', 50, 'Cajas y arqueo', '/contabilidad/cajas', 'point_of_sale', 2),
      (58, 'CONTABILIDAD', 50, 'Conciliación de bancos', '/contabilidad/conciliacion', 'rule', 5);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('CONTABILIDAD_USO', 57), ('CONTABILIDAD_ADMIN', 58);

    CREATE TABLE contabilidad.sesiones_caja (
      id_sesion integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      id_cuenta integer NOT NULL REFERENCES contabilidad.cuentas (id_cuenta),
      saldo_inicial numeric(14, 2) NOT NULL DEFAULT 0,
      fecha_apertura timestamptz NOT NULL DEFAULT now(),
      conteo jsonb,
      esperado numeric(14, 2),
      contado numeric(14, 2),
      diferencia numeric(14, 2),
      observacion varchar(300),
      fecha_arqueo timestamptz,
      id_arqueado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      motivo_diferencia varchar(300),
      entrega numeric(14, 2),
      id_cuenta_entrega integer REFERENCES contabilidad.cuentas (id_cuenta),
      digital_entregado numeric(14, 2),
      id_cuenta_digital integer REFERENCES contabilidad.cuentas (id_cuenta),
      remanente numeric(14, 2),
      fecha_cierre timestamptz,
      id_cerrado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      estado varchar(20) NOT NULL,
      transaccion varchar(50)
    );
    CREATE UNIQUE INDEX ux_sesion_abierta ON contabilidad.sesiones_caja (id_cuenta) WHERE estado = 'ABIERTA';
    CREATE INDEX ix_sesiones_parroquia ON contabilidad.sesiones_caja (id_parroquia, estado);
    CREATE INDEX ix_sesiones_cuenta ON contabilidad.sesiones_caja (id_cuenta, id_sesion);

    CREATE TABLE contabilidad.conciliaciones (
      id_conciliacion integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      id_cuenta integer NOT NULL REFERENCES contabilidad.cuentas (id_cuenta),
      fecha_corte date NOT NULL,
      saldo_extracto numeric(14, 2) NOT NULL,
      saldo_conciliado numeric(14, 2) NOT NULL,
      diferencia numeric(14, 2) NOT NULL,
      observacion varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_anulado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_anulado timestamptz
    );
    CREATE INDEX ix_conciliaciones_cuenta ON contabilidad.conciliaciones (id_cuenta, fecha_corte DESC);

    ALTER TABLE contabilidad.movimientos
      ADD COLUMN id_sesion integer REFERENCES contabilidad.sesiones_caja (id_sesion),
      ADD COLUMN id_sesion_destino integer REFERENCES contabilidad.sesiones_caja (id_sesion),
      ADD COLUMN fecha_verificacion timestamptz,
      ADD COLUMN id_verificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      ADD COLUMN id_sesion_entrega integer REFERENCES contabilidad.sesiones_caja (id_sesion),
      ADD COLUMN id_conciliacion integer REFERENCES contabilidad.conciliaciones (id_conciliacion),
      DROP CONSTRAINT movimientos_origen_check,
      ADD CONSTRAINT movimientos_origen_check CHECK (origen IN (${ORIGENES}));
    DROP INDEX contabilidad.ux_movimiento_origen;
    CREATE UNIQUE INDEX ux_movimiento_origen ON contabilidad.movimientos (origen, id_origen) WHERE origen IN ('COBRO', 'COLECTA', 'PAGO_CLERO') AND estado = 'REGISTRADO';
    CREATE INDEX ix_movimientos_sesion ON contabilidad.movimientos (id_sesion);
    CREATE INDEX ix_movimientos_sesion_destino ON contabilidad.movimientos (id_sesion_destino);
    CREATE INDEX ix_movimientos_conciliacion ON contabilidad.movimientos (id_conciliacion);

    REVOKE ALL ON contabilidad.sesiones_caja, contabilidad.conciliaciones FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON contabilidad.sesiones_caja FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_sesion');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON contabilidad.conciliaciones FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_conciliacion');

    -- Lo ya registrado queda en una apertura de cada caja.
    INSERT INTO contabilidad.sesiones_caja (id_parroquia, id_cuenta, saldo_inicial, estado, transaccion)
    SELECT c.id_parroquia, c.id_cuenta, c.saldo_inicial, 'ABIERTA', 'APERTURA' FROM contabilidad.cuentas c
     WHERE c.id_responsable IS NOT NULL AND EXISTS (SELECT 1 FROM contabilidad.movimientos m WHERE m.id_cuenta = c.id_cuenta OR m.id_cuenta_destino = c.id_cuenta);
    UPDATE contabilidad.movimientos m SET id_sesion = s.id_sesion FROM contabilidad.sesiones_caja s WHERE s.id_cuenta = m.id_cuenta;
    UPDATE contabilidad.movimientos m SET id_sesion_destino = s.id_sesion FROM contabilidad.sesiones_caja s WHERE s.id_cuenta = m.id_cuenta_destino;

    -- ---------------------------------------------------------------- aperturas
    CREATE FUNCTION contabilidad.f_es_digital(p_medio integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE((SELECT (x.atributos ->> 'requiere_referencia')::boolean FROM parametricas.par_clasificador x WHERE x.id_clasificador = p_medio), false)
    $$;

    CREATE FUNCTION contabilidad.f_sesion_congelada(p_sesion integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE((SELECT estado <> 'ABIERTA' FROM contabilidad.sesiones_caja WHERE id_sesion = p_sesion), false)
    $$;

    -- La apertura en curso. Si no hay, se abre con lo que quedó en la caja la última vez.
    CREATE FUNCTION contabilidad.f_sesion_abierta(p_cuenta integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_id integer;
      c contabilidad.cuentas%ROWTYPE;
      v_inicial numeric;
    BEGIN
      SELECT id_sesion INTO v_id FROM contabilidad.sesiones_caja WHERE id_cuenta = p_cuenta AND estado = 'ABIERTA';
      IF v_id IS NOT NULL THEN RETURN v_id; END IF;
      SELECT * INTO c FROM contabilidad.cuentas WHERE id_cuenta = p_cuenta;
      SELECT COALESCE(s.remanente, s.contado) INTO v_inicial FROM contabilidad.sesiones_caja s WHERE s.id_cuenta = p_cuenta ORDER BY s.id_sesion DESC LIMIT 1;
      INSERT INTO contabilidad.sesiones_caja (id_parroquia, id_cuenta, saldo_inicial, estado, transaccion)
      VALUES (c.id_parroquia, p_cuenta, COALESCE(v_inicial, c.saldo_inicial), 'ABIERTA', 'APERTURA') RETURNING id_sesion INTO v_id;
      RETURN v_id;
    END $$;

    CREATE FUNCTION contabilidad.f_tg_sesion() RETURNS trigger
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      IF NEW.id_sesion IS NULL AND EXISTS (SELECT 1 FROM contabilidad.cuentas WHERE id_cuenta = NEW.id_cuenta AND id_responsable IS NOT NULL) THEN
        NEW.id_sesion := contabilidad.f_sesion_abierta(NEW.id_cuenta);
      END IF;
      IF NEW.id_cuenta_destino IS NOT NULL AND NEW.id_sesion_destino IS NULL AND EXISTS (SELECT 1 FROM contabilidad.cuentas WHERE id_cuenta = NEW.id_cuenta_destino AND id_responsable IS NOT NULL) THEN
        NEW.id_sesion_destino := contabilidad.f_sesion_abierta(NEW.id_cuenta_destino);
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER tg_sesion BEFORE INSERT ON contabilidad.movimientos FOR EACH ROW EXECUTE FUNCTION contabilidad.f_tg_sesion();

    -- Sólo efectivo: QR y transferencias van aparte. Lo recibido por confirmar ya está físicamente en la caja.
    CREATE FUNCTION contabilidad.f_efectivo(p_sesion integer, OUT ingresos numeric, OUT gastos numeric, OUT esperado numeric)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH s AS (SELECT * FROM contabilidad.sesiones_caja WHERE id_sesion = p_sesion),
      e AS (
        SELECT COALESCE(sum(m.monto) FILTER (WHERE m.id_sesion = p_sesion AND m.tipo = 'INGRESO' AND m.estado = 'REGISTRADO'), 0)
               + COALESCE(sum(m.monto) FILTER (WHERE m.id_sesion_destino = p_sesion AND m.estado IN ('REGISTRADO', 'POR_CONFIRMAR')), 0) AS entra,
               COALESCE(sum(m.monto) FILTER (WHERE m.id_sesion = p_sesion AND m.tipo IN ('GASTO', 'TRANSFERENCIA') AND m.estado = 'REGISTRADO'), 0) AS sale
          FROM contabilidad.movimientos m
         WHERE (m.id_sesion = p_sesion OR m.id_sesion_destino = p_sesion) AND NOT contabilidad.f_es_digital(m.id_medio)
           AND NOT (m.origen = 'ARQUEO' AND m.id_origen = p_sesion)
      )
      SELECT e.entra, e.sale, s.saldo_inicial + e.entra - e.sale FROM s, e
    $$;

    CREATE FUNCTION contabilidad.f_por_verificar(m contabilidad.movimientos) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT m.tipo = 'INGRESO' AND m.estado = 'REGISTRADO' AND m.fecha_verificacion IS NULL AND m.id_sesion IS NOT NULL AND contabilidad.f_es_digital(m.id_medio)
    $$;

    -- Lo digital de una caja que todavía no pasó a la cuenta de banco.
    CREATE FUNCTION contabilidad.f_digital(p_cuenta integer, OUT pendiente numeric, OUT verificado numeric)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(sum(CASE m.tipo WHEN 'INGRESO' THEN m.monto ELSE -m.monto END), 0),
             COALESCE(sum(CASE m.tipo WHEN 'INGRESO' THEN m.monto ELSE -m.monto END) FILTER (WHERE m.fecha_verificacion IS NOT NULL), 0)
        FROM contabilidad.movimientos m
       WHERE m.id_cuenta = p_cuenta AND m.estado = 'REGISTRADO' AND m.tipo IN ('INGRESO', 'GASTO') AND m.id_sesion_entrega IS NULL AND contabilidad.f_es_digital(m.id_medio)
    $$;

    -- ---------------------------------------------------------------- ajustes de una caja ya arqueada
    CREATE FUNCTION contabilidad.f_mov_ajuste(m contabilidad.movimientos, p_tipo text, p_monto numeric, p_medio integer, p_descripcion text) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_categoria integer := CASE WHEN p_tipo = m.tipo THEN m.id_categoria
                                  ELSE (SELECT id_categoria FROM contabilidad.categorias WHERE codigo = CASE p_tipo WHEN 'INGRESO' THEN 'SOBRANTES' ELSE 'FALTANTES' END AND id_parroquia IS NULL) END;
    BEGIN
      INSERT INTO contabilidad.movimientos (id_parroquia, numero, tipo, fecha, id_cuenta, id_categoria, id_medio, monto, descripcion, origen, id_origen, estado, transaccion, id_creado_por, fecha_verificacion, id_verificado_por)
      VALUES (m.id_parroquia, contabilidad.f_numero(m.id_parroquia, contabilidad.f_hoy()), p_tipo, contabilidad.f_hoy(), m.id_cuenta, v_categoria, p_medio, p_monto, left(p_descripcion, 300), 'AJUSTE', m.id_movimiento, 'REGISTRADO', 'REGISTRAR_MOVIMIENTO', workflow.f_ctx_usuario(),
              CASE WHEN contabilidad.f_es_digital(p_medio) THEN now() END, CASE WHEN contabilidad.f_es_digital(p_medio) THEN workflow.f_ctx_usuario() END);
    END $$;

    -- Deja el movimiento, con sus ajustes anteriores, en el monto y medio indicados. Se compara por cada medio.
    CREATE FUNCTION contabilidad.f_mov_igualar(m contabilidad.movimientos, p_monto numeric, p_medio integer, p_descripcion text) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      r record;
      v_delta numeric;
    BEGIN
      FOR r IN
        WITH vigente AS (
          SELECT m.id_medio AS medio, m.monto AS neto
          UNION ALL
          SELECT a.id_medio, CASE WHEN a.tipo = m.tipo THEN a.monto ELSE -a.monto END FROM contabilidad.movimientos a WHERE a.origen = 'AJUSTE' AND a.id_origen = m.id_movimiento AND a.estado = 'REGISTRADO'
          UNION ALL
          SELECT p_medio, 0
        )
        SELECT v.medio, sum(v.neto) AS neto FROM vigente v GROUP BY v.medio
      LOOP
        v_delta := CASE WHEN r.medio IS NOT DISTINCT FROM p_medio THEN p_monto ELSE 0 END - r.neto;
        IF v_delta > 0 THEN
          PERFORM contabilidad.f_mov_ajuste(m, m.tipo, v_delta, r.medio, p_descripcion);
        ELSIF v_delta < 0 THEN
          PERFORM contabilidad.f_mov_ajuste(m, CASE m.tipo WHEN 'INGRESO' THEN 'GASTO' ELSE 'INGRESO' END, -v_delta, r.medio, p_descripcion);
        END IF;
      END LOOP;
    END $$;

    ${autoNuevo}

    ${anularNuevo}

    ${saldoNuevo}

    ${tocarNuevo}

    DROP FUNCTION contabilidad.f_listar_movimientos(date, date, integer, varchar, integer, integer);
    ${listarNuevo}

    ${parametrosNuevo}

    ${cuentaNueva}

    ${movimientoNuevo}

    ${correccionNueva}

    -- ---------------------------------------------------------------- consultas de cajas
    CREATE FUNCTION contabilidad.f_sesion_json(s contabilidad.sesiones_caja) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('id_sesion', s.id_sesion, 'id_cuenta', s.id_cuenta, 'estado', s.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono, 'fecha_apertura', s.fecha_apertura,
        'saldo_inicial', s.saldo_inicial, 'ingresos', x.ingresos, 'gastos', x.gastos, 'esperado', x.esperado, 'contado', s.contado, 'diferencia', s.contado - x.esperado, 'conteo', s.conteo, 'fecha_arqueo', s.fecha_arqueo,
        'arqueado_por', u.nombres || ' ' || u.apellidos, 'observacion', s.observacion, 'motivo_diferencia', s.motivo_diferencia, 'entrega', s.entrega, 'digital_entregado', s.digital_entregado, 'remanente', s.remanente,
        'fecha_cierre', s.fecha_cierre, 'cerrado_por', w.nombres || ' ' || w.apellidos, 'cuenta_entrega', k.nombre, 'cuenta_digital', d.nombre,
        'por_confirmar', (SELECT count(*) FROM contabilidad.movimientos m WHERE m.id_sesion_destino = s.id_sesion AND m.estado = 'POR_CONFIRMAR'),
        'puede_arquear', workflow.f_obtener_siguiente_estado(s.estado, 'REGISTRAR_ARQUEO', 'SESIONES_CAJA') IS NOT NULL,
        'puede_cerrar', workflow.f_obtener_siguiente_estado(s.estado, 'CERRAR_CAJA', 'SESIONES_CAJA') IS NOT NULL)
        FROM contabilidad.f_efectivo(s.id_sesion) x
        JOIN workflow.wf_estados e ON e.tabla = 'SESIONES_CAJA' AND e.estado = s.estado
        LEFT JOIN workflow.wf_usuario u ON u.id_usuario = s.id_arqueado_por
        LEFT JOIN workflow.wf_usuario w ON w.id_usuario = s.id_cerrado_por
        LEFT JOIN contabilidad.cuentas k ON k.id_cuenta = s.id_cuenta_entrega
        LEFT JOIN contabilidad.cuentas d ON d.id_cuenta = s.id_cuenta_digital
    $$;

    -- Quien maneja la caja ve la suya; quien administra, todas. A una caja propia no se le muestra el banco.
    CREATE FUNCTION contabilidad.f_cajas() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'denominaciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre, 'valor', (x.atributos ->> 'valor')::numeric, 'tipo', x.atributos ->> 'tipo') ORDER BY x.orden), '[]'::jsonb) FROM parametricas.f_clasificador('DENOMINACION_EFECTIVO') x),
        'destinos', CASE WHEN workflow.f_tiene_rol('CONTABILIDAD_TITULAR') THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cuenta, 'nombre', c.nombre, 'descripcion', t.nombre, 'tipo_codigo', t.codigo) ORDER BY c.nombre), '[]'::jsonb)
                       FROM contabilidad.cuentas c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND c.estado = 'ACTIVA') ELSE '[]'::jsonb END,
        'cajas', COALESCE((SELECT jsonb_agg(jsonb_build_object('id_cuenta', c.id_cuenta, 'nombre', c.nombre, 'responsable', u.nombres || ' ' || u.apellidos, 'saldo', contabilidad.f_saldo(c.id_cuenta),
            'digital_pendiente', (contabilidad.f_digital(c.id_cuenta)).pendiente, 'digital_verificado', (contabilidad.f_digital(c.id_cuenta)).verificado,
            'sesiones', COALESCE((SELECT jsonb_agg(contabilidad.f_sesion_json(s) ORDER BY s.id_sesion) FROM contabilidad.sesiones_caja s WHERE s.id_cuenta = c.id_cuenta AND s.estado <> 'CERRADA'), '[]'::jsonb),
            'por_verificar', COALESCE((SELECT jsonb_agg(jsonb_build_object('id_movimiento', m.id_movimiento, 'fecha', m.fecha, 'descripcion', m.descripcion, 'monto', m.monto, 'medio', mp.nombre, 'referencia', m.referencia) ORDER BY m.fecha, m.id_movimiento)
                 FROM contabilidad.movimientos m JOIN parametricas.par_clasificador mp ON mp.id_clasificador = m.id_medio WHERE m.id_cuenta = c.id_cuenta AND contabilidad.f_por_verificar(m)), '[]'::jsonb)) ORDER BY c.nombre)
          FROM contabilidad.cuentas c JOIN workflow.wf_usuario u ON u.id_usuario = c.id_responsable
         WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND c.estado = 'ACTIVA'
           AND (workflow.f_tiene_rol('CONTABILIDAD_ADMIN') OR (workflow.f_tiene_rol('CONTABILIDAD_USO') AND c.id_responsable = workflow.f_ctx_usuario()))), '[]'::jsonb),
        'historial', COALESCE((SELECT jsonb_agg(h.d ORDER BY h.i DESC) FROM (
            SELECT s.id_sesion AS i, contabilidad.f_sesion_json(s) || jsonb_build_object('caja', c.nombre) AS d
              FROM contabilidad.sesiones_caja s JOIN contabilidad.cuentas c ON c.id_cuenta = s.id_cuenta
             WHERE s.id_parroquia = workflow.f_ctx_parroquia() AND s.estado = 'CERRADA'
               AND (workflow.f_tiene_rol('CONTABILIDAD_ADMIN') OR (workflow.f_tiene_rol('CONTABILIDAD_USO') AND c.id_responsable = workflow.f_ctx_usuario()))
             ORDER BY s.id_sesion DESC LIMIT 50) h), '[]'::jsonb))
       WHERE workflow.f_tiene_rol('CONTABILIDAD_USO')
    $$;

    CREATE FUNCTION contabilidad.f_contar_por_confirmar() RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*)::integer FROM contabilidad.movimientos WHERE id_parroquia = workflow.f_ctx_parroquia() AND estado = 'POR_CONFIRMAR'
    $$;
    INSERT INTO workflow.wf_accesos_directos (modulo, titulo, descripcion, ruta, icono, funcion_contador, etiqueta_contador, orden)
    VALUES ('CONTABILIDAD', 'Dinero por confirmar', 'Lo que registraron haber recibido de otra cuenta', '/contabilidad', 'task_alt', 'contabilidad.f_contar_por_confirmar', 'por confirmar', 9);
    INSERT INTO workflow.wf_roles_accesos (rol, id_acceso) SELECT 'CONTABILIDAD_TITULAR', id_acceso FROM workflow.wf_accesos_directos WHERE funcion_contador = 'contabilidad.f_contar_por_confirmar';

    -- Lo que se imprime para firmar.
    CREATE FUNCTION contabilidad.f_reporte_arqueo(p_sesion integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT contabilidad.f_sesion_json(s) || jsonb_build_object('parroquia', p.nombre, 'caja', c.nombre, 'responsable', u.nombres || ' ' || u.apellidos,
        'conteo_detalle', COALESCE((SELECT jsonb_agg(jsonb_build_object('nombre', x.nombre, 'valor', (x.atributos ->> 'valor')::numeric, 'cantidad', (l ->> 'cantidad')::integer) ORDER BY x.orden)
             FROM jsonb_array_elements(COALESCE(s.conteo, '[]'::jsonb)) l JOIN parametricas.par_clasificador x ON x.id_clasificador = (l ->> 'id')::integer WHERE (l ->> 'cantidad')::integer > 0), '[]'::jsonb),
        'digital', COALESCE((SELECT jsonb_agg(jsonb_build_object('descripcion', m.descripcion, 'monto', m.monto, 'medio', mp.nombre, 'referencia', m.referencia, 'verificado', m.fecha_verificacion IS NOT NULL) ORDER BY m.id_movimiento)
             FROM contabilidad.movimientos m JOIN parametricas.par_clasificador mp ON mp.id_clasificador = m.id_medio
            WHERE m.id_sesion = s.id_sesion AND m.tipo IN ('INGRESO', 'GASTO') AND m.estado = 'REGISTRADO' AND contabilidad.f_es_digital(m.id_medio)), '[]'::jsonb))
        FROM contabilidad.sesiones_caja s
        JOIN contabilidad.cuentas c ON c.id_cuenta = s.id_cuenta
        JOIN workflow.wf_usuario u ON u.id_usuario = c.id_responsable
        JOIN parroquia.parroquias p ON p.id_parroquia = s.id_parroquia
       WHERE s.id_sesion = p_sesion AND s.id_parroquia = workflow.f_ctx_parroquia()
         AND (workflow.f_tiene_rol('CONTABILIDAD_ADMIN') OR (workflow.f_tiene_rol('CONTABILIDAD_USO') AND c.id_responsable = workflow.f_ctx_usuario()))
    $$;

    -- ---------------------------------------------------------------- arqueo y cierre
    CREATE PROCEDURE contabilidad.p_gestion_caja(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      c contabilidad.cuentas%ROWTYPE;
      s contabilidad.sesiones_caja%ROWTYPE;
      v_sig varchar;
      v_contado numeric := 0;
      v_conteo jsonb := '[]'::jsonb;
      l jsonb;
      v_valor numeric;
      v_n integer;
      x record;
      v_dif numeric;
      v_motivo text := NULLIF(btrim(j ->> 'motivo_diferencia'), '');
      v_entrega numeric := round(COALESCE(NULLIF(j ->> 'entrega', '')::numeric, 0), 2);
      v_destino integer := NULLIF(j ->> 'id_cuenta_entrega', '')::integer;
      v_banco integer := NULLIF(j ->> 'id_cuenta_digital', '')::integer;
      v_digital numeric;
      v_hoy date := contabilidad.f_hoy();
      m_base contabilidad.movimientos%ROWTYPE;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO c FROM contabilidad.cuentas WHERE id_cuenta = NULLIF(j ->> 'id_cuenta', '')::integer AND id_parroquia = v_p AND id_responsable IS NOT NULL AND estado = 'ACTIVA' FOR UPDATE;
      IF c.id_cuenta IS NULL THEN notificacion := 'Elija una caja'; RETURN; END IF;

      IF v_tr = 'REGISTRAR_ARQUEO' THEN
        IF NOT contabilidad.f_es_admin() AND c.id_responsable IS DISTINCT FROM workflow.f_ctx_usuario() THEN ${DENEGADO} END IF;
        IF workflow.f_obtener_siguiente_estado('ABIERTA', v_tr, 'SESIONES_CAJA') IS NULL THEN ${DENEGADO} END IF;
        IF jsonb_typeof(j -> 'conteo') IS DISTINCT FROM 'array' THEN notificacion := 'Indique el conteo de billetes y monedas'; RETURN; END IF;
        FOR l IN SELECT * FROM jsonb_array_elements(j -> 'conteo') LOOP
          SELECT (d.atributos ->> 'valor')::numeric INTO v_valor FROM parametricas.f_clasificador('DENOMINACION_EFECTIVO') d WHERE d.id = NULLIF(l ->> 'id', '')::integer;
          IF v_valor IS NULL THEN notificacion := 'Hay un billete o moneda que no existe'; RETURN; END IF;
          IF COALESCE(l ->> 'cantidad', '0') !~ '^[0-9]{1,7}$' THEN notificacion := 'Las cantidades deben ser números enteros'; RETURN; END IF;
          v_n := COALESCE(NULLIF(l ->> 'cantidad', ''), '0')::integer;
          v_contado := v_contado + v_n * v_valor;
          v_conteo := v_conteo || jsonb_build_object('id', (l ->> 'id')::integer, 'cantidad', v_n);
        END LOOP;
        -- Se vuelve a contar la apertura arqueada que falta cerrar, si la indican; si no, se congela la abierta.
        SELECT * INTO s FROM contabilidad.sesiones_caja WHERE id_sesion = NULLIF(j ->> 'id_sesion', '')::integer AND id_cuenta = c.id_cuenta AND estado = 'ARQUEADA' FOR UPDATE;
        IF s.id_sesion IS NULL THEN
          SELECT * INTO s FROM contabilidad.sesiones_caja WHERE id_sesion = contabilidad.f_sesion_abierta(c.id_cuenta) FOR UPDATE;
        END IF;
        SELECT * INTO x FROM contabilidad.f_efectivo(s.id_sesion);
        UPDATE contabilidad.sesiones_caja SET conteo = v_conteo, contado = round(v_contado, 2), esperado = x.esperado, diferencia = round(v_contado, 2) - x.esperado, observacion = NULLIF(left(btrim(j ->> 'observacion'), 300), ''),
               fecha_arqueo = now(), id_arqueado_por = workflow.f_ctx_usuario(), estado = 'ARQUEADA', transaccion = v_tr
         WHERE id_sesion = s.id_sesion;
        correcto := true; codigoresultado := 200; datoadicional := s.id_sesion;
        v_dif := round(v_contado, 2) - x.esperado;
        notificacion := CASE WHEN v_dif = 0 THEN 'Arqueo registrado: cuadra' ELSE format('Arqueo registrado con una diferencia de Bs %s', to_char(v_dif, 'FM999G999G990D00')) END;
        RETURN;
      END IF;

      SELECT * INTO s FROM contabilidad.sesiones_caja WHERE id_sesion = NULLIF(j ->> 'id_sesion', '')::integer AND id_cuenta = c.id_cuenta FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(s.estado, ''), v_tr, 'SESIONES_CAJA');
      IF v_tr <> 'CERRAR_CAJA' OR s.id_sesion IS NULL THEN ${DENEGADO} END IF;
      IF v_sig IS NULL THEN
        notificacion := CASE WHEN s.estado = 'ABIERTA' AND workflow.f_tiene_rol('CONTABILIDAD_TITULAR') THEN 'Primero registre el arqueo de esta caja' ELSE 'Operación denegada, no tiene permiso para realizar esta acción' END; RETURN;
      END IF;
      IF EXISTS (SELECT 1 FROM contabilidad.sesiones_caja z WHERE z.id_cuenta = c.id_cuenta AND z.estado = 'ARQUEADA' AND z.id_sesion < s.id_sesion) THEN notificacion := 'Cierre primero el arqueo anterior de esta caja'; RETURN; END IF;
      IF EXISTS (SELECT 1 FROM contabilidad.movimientos m WHERE m.id_sesion_destino = s.id_sesion AND m.estado = 'POR_CONFIRMAR') THEN notificacion := 'Hay dinero recibido por confirmar: confírmelo o recházelo antes de cerrar'; RETURN; END IF;

      SELECT * INTO x FROM contabilidad.f_efectivo(s.id_sesion);
      v_dif := s.contado - x.esperado;
      IF v_dif <> 0 AND length(COALESCE(v_motivo, '')) < 5 THEN notificacion := 'Explique la diferencia (al menos 5 caracteres)'; RETURN; END IF;
      IF v_entrega < 0 OR v_entrega > s.contado THEN notificacion := format('Lo que se entrega debe estar entre 0 y Bs %s', to_char(s.contado, 'FM999G999G990D00')); RETURN; END IF;
      IF v_entrega > 0 AND (v_destino IS NULL OR v_destino = c.id_cuenta OR NOT EXISTS (SELECT 1 FROM contabilidad.cuentas WHERE id_cuenta = v_destino AND id_parroquia = v_p AND estado = 'ACTIVA')) THEN
        notificacion := 'Elija a qué cuenta pasa el efectivo'; RETURN;
      END IF;
      v_digital := (contabilidad.f_digital(c.id_cuenta)).verificado;
      IF v_digital > 0 AND NOT EXISTS (SELECT 1 FROM contabilidad.cuentas k JOIN parametricas.par_clasificador t ON t.id_clasificador = k.tipo AND t.codigo = 'BANCO'
                                         WHERE k.id_cuenta = v_banco AND k.id_parroquia = v_p AND k.estado = 'ACTIVA') THEN
        notificacion := 'Elija la cuenta de banco de los pagos digitales verificados'; RETURN;
      END IF;

      -- La diferencia queda como sobrante o faltante, dentro de esta apertura.
      IF v_dif <> 0 THEN
        INSERT INTO contabilidad.movimientos (id_parroquia, numero, tipo, fecha, id_cuenta, id_categoria, id_medio, monto, descripcion, origen, id_origen, id_sesion, estado, transaccion, id_creado_por)
        VALUES (v_p, contabilidad.f_numero(v_p, v_hoy), CASE WHEN v_dif > 0 THEN 'INGRESO' ELSE 'GASTO' END, v_hoy, c.id_cuenta,
                (SELECT id_categoria FROM contabilidad.categorias WHERE codigo = CASE WHEN v_dif > 0 THEN 'SOBRANTES' ELSE 'FALTANTES' END AND id_parroquia IS NULL),
                parametricas.f_clasificador_id('MEDIO_PAGO', 'EFECTIVO'), abs(v_dif), left(CASE WHEN v_dif > 0 THEN 'Sobrante de arqueo: ' ELSE 'Faltante de arqueo: ' END || v_motivo, 300), 'ARQUEO', s.id_sesion, s.id_sesion, 'REGISTRADO', 'REGISTRAR_MOVIMIENTO', workflow.f_ctx_usuario());
      END IF;
      IF v_entrega > 0 THEN
        INSERT INTO contabilidad.movimientos (id_parroquia, numero, tipo, fecha, id_cuenta, id_cuenta_destino, monto, descripcion, origen, id_origen, id_sesion, estado, transaccion, id_creado_por)
        VALUES (v_p, contabilidad.f_numero(v_p, v_hoy), 'TRANSFERENCIA', v_hoy, c.id_cuenta, v_destino, v_entrega, left('Entrega al cerrar ' || c.nombre, 300), 'ARQUEO', s.id_sesion, s.id_sesion, 'REGISTRADO', 'REGISTRAR_MOVIMIENTO', workflow.f_ctx_usuario());
      END IF;
      IF v_digital > 0 THEN
        INSERT INTO contabilidad.movimientos (id_parroquia, numero, tipo, fecha, id_cuenta, id_cuenta_destino, id_medio, monto, descripcion, origen, id_origen, id_sesion, estado, transaccion, id_creado_por)
        VALUES (v_p, contabilidad.f_numero(v_p, v_hoy), 'TRANSFERENCIA', v_hoy, c.id_cuenta, v_banco, parametricas.f_clasificador_id('MEDIO_PAGO', 'TRANSFERENCIA'), v_digital, left('Pagos digitales verificados de ' || c.nombre, 300), 'ARQUEO', s.id_sesion, s.id_sesion, 'REGISTRADO', 'REGISTRAR_MOVIMIENTO', workflow.f_ctx_usuario());
        UPDATE contabilidad.movimientos m SET id_sesion_entrega = s.id_sesion
         WHERE m.id_cuenta = c.id_cuenta AND m.estado = 'REGISTRADO' AND m.tipo IN ('INGRESO', 'GASTO') AND m.id_sesion_entrega IS NULL AND m.fecha_verificacion IS NOT NULL AND contabilidad.f_es_digital(m.id_medio);
      END IF;

      UPDATE contabilidad.sesiones_caja SET esperado = x.esperado, diferencia = v_dif, motivo_diferencia = left(v_motivo, 300), entrega = v_entrega, id_cuenta_entrega = CASE WHEN v_entrega > 0 THEN v_destino END,
             digital_entregado = GREATEST(v_digital, 0), id_cuenta_digital = CASE WHEN v_digital > 0 THEN v_banco END, remanente = s.contado - v_entrega, fecha_cierre = now(), id_cerrado_por = workflow.f_ctx_usuario(), estado = v_sig, transaccion = v_tr
       WHERE id_sesion = s.id_sesion;
      -- Si ya se abrió otra mientras ésta esperaba, arrancó contando con todo el efectivo: se descuenta lo entregado.
      UPDATE contabilidad.sesiones_caja SET saldo_inicial = saldo_inicial - v_entrega WHERE id_cuenta = c.id_cuenta AND id_sesion > s.id_sesion AND estado <> 'CERRADA';

      correcto := true; codigoresultado := 200; datoadicional := s.id_sesion;
      notificacion := CASE WHEN v_entrega > 0 THEN format('Caja cerrada. Bs %s pasaron a otra cuenta y quedan Bs %s en la caja', to_char(v_entrega, 'FM999G999G990D00'), to_char(s.contado - v_entrega, 'FM999G999G990D00'))
                           ELSE format('Caja cerrada. Quedan Bs %s en la caja', to_char(s.contado, 'FM999G999G990D00')) END;
    END $procedure$;

    -- ---------------------------------------------------------------- conciliación
    CREATE FUNCTION contabilidad.f_bancos() RETURNS TABLE (id integer, nombre varchar, descripcion text, saldo numeric)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.id_cuenta, c.nombre, concat_ws(' · ', c.banco, c.numero), contabilidad.f_saldo(c.id_cuenta)
        FROM contabilidad.cuentas c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo AND t.codigo = 'BANCO'
       WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND c.estado = 'ACTIVA' AND workflow.f_tiene_rol('CONTABILIDAD_ADMIN')
       ORDER BY c.nombre
    $$;

    -- Saldo de la cuenta según lo ya marcado como visto en un extracto.
    CREATE FUNCTION contabilidad.f_saldo_conciliado(p_cuenta integer) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.saldo_inicial + COALESCE((SELECT sum(CASE WHEN m.id_cuenta_destino = p_cuenta OR m.tipo = 'INGRESO' THEN m.monto ELSE -m.monto END)
          FROM contabilidad.movimientos m WHERE (m.id_cuenta = p_cuenta OR m.id_cuenta_destino = p_cuenta) AND m.estado = 'REGISTRADO' AND m.id_conciliacion IS NOT NULL), 0)
        FROM contabilidad.cuentas c WHERE c.id_cuenta = p_cuenta
    $$;

    CREATE FUNCTION contabilidad.f_conciliacion(p_cuenta integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('saldo_conciliado', contabilidad.f_saldo_conciliado(c.id_cuenta), 'saldo', contabilidad.f_saldo(c.id_cuenta), 'hoy', contabilidad.f_hoy(), 'fecha_minima', c.fecha_saldo,
        'pendientes', COALESCE((SELECT jsonb_agg(jsonb_build_object('id_movimiento', m.id_movimiento, 'numero', m.numero, 'fecha', m.fecha, 'descripcion', m.descripcion, 'referencia', m.referencia,
             'monto', CASE WHEN m.id_cuenta_destino = c.id_cuenta OR m.tipo = 'INGRESO' THEN m.monto ELSE -m.monto END) ORDER BY m.fecha, m.id_movimiento)
             FROM contabilidad.movimientos m WHERE (m.id_cuenta = c.id_cuenta OR m.id_cuenta_destino = c.id_cuenta) AND m.estado = 'REGISTRADO' AND m.id_conciliacion IS NULL), '[]'::jsonb),
        'historial', COALESCE((SELECT jsonb_agg(jsonb_build_object('id_conciliacion', k.id_conciliacion, 'fecha_corte', k.fecha_corte, 'saldo_extracto', k.saldo_extracto, 'saldo_conciliado', k.saldo_conciliado, 'diferencia', k.diferencia, 'observacion', k.observacion,
             'usuario', u.nombres || ' ' || u.apellidos, 'estado', k.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
             'puede_deshacer', k.estado = 'REGISTRADA' AND k.id_conciliacion = (SELECT max(z.id_conciliacion) FROM contabilidad.conciliaciones z WHERE z.id_cuenta = c.id_cuenta AND z.estado = 'REGISTRADA')) ORDER BY k.id_conciliacion DESC)
             FROM contabilidad.conciliaciones k JOIN workflow.wf_estados e ON e.tabla = 'CONCILIACIONES' AND e.estado = k.estado LEFT JOIN workflow.wf_usuario u ON u.id_usuario = k.id_creado_por WHERE k.id_cuenta = c.id_cuenta), '[]'::jsonb))
        FROM contabilidad.cuentas c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo AND t.codigo = 'BANCO'
       WHERE c.id_cuenta = p_cuenta AND c.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('CONTABILIDAD_ADMIN')
    $$;

    CREATE PROCEDURE contabilidad.p_gestion_conciliacion(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      k contabilidad.conciliaciones%ROWTYPE;
      c contabilidad.cuentas%ROWTYPE;
      v_sig varchar;
      v_corte date := NULLIF(j ->> 'fecha_corte', '')::date;
      v_extracto numeric := round(NULLIF(j ->> 'saldo_extracto', '')::numeric, 2);
      v_ids integer[];
      v_validos integer;
      v_conciliado numeric;
      v_obs text := NULLIF(btrim(j ->> 'observacion'), '');
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO k FROM contabilidad.conciliaciones WHERE id_conciliacion = NULLIF(j ->> 'id_conciliacion', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(k.estado, 'INICIAL'), v_tr, 'CONCILIACIONES');
      IF v_sig IS NULL OR (k.id_conciliacion IS NULL AND v_tr <> 'REGISTRAR_CONCILIACION') THEN ${DENEGADO} END IF;

      IF v_tr = 'ANULAR_CONCILIACION' THEN
        IF k.id_conciliacion <> (SELECT max(id_conciliacion) FROM contabilidad.conciliaciones WHERE id_cuenta = k.id_cuenta AND estado = 'REGISTRADA') THEN notificacion := 'Sólo se deshace la última conciliación'; RETURN; END IF;
        UPDATE contabilidad.movimientos SET id_conciliacion = NULL WHERE id_conciliacion = k.id_conciliacion;
        UPDATE contabilidad.conciliaciones SET estado = v_sig, transaccion = v_tr, id_anulado_por = workflow.f_ctx_usuario(), fecha_anulado = now() WHERE id_conciliacion = k.id_conciliacion;
        correcto := true; codigoresultado := 200; datoadicional := k.id_conciliacion; notificacion := 'Conciliación deshecha'; RETURN;
      END IF;

      SELECT c2.* INTO c FROM contabilidad.cuentas c2 JOIN parametricas.par_clasificador t ON t.id_clasificador = c2.tipo AND t.codigo = 'BANCO'
       WHERE c2.id_cuenta = NULLIF(j ->> 'id_cuenta', '')::integer AND c2.id_parroquia = v_p FOR UPDATE OF c2;
      IF c.id_cuenta IS NULL THEN notificacion := 'Elija una cuenta de banco'; RETURN; END IF;
      IF v_corte IS NULL OR v_corte > contabilidad.f_hoy() OR v_corte < c.fecha_saldo THEN notificacion := format('La fecha de corte debe estar entre %s y hoy', to_char(c.fecha_saldo, 'DD/MM/YYYY')); RETURN; END IF;
      IF v_corte < (SELECT max(fecha_corte) FROM contabilidad.conciliaciones WHERE id_cuenta = c.id_cuenta AND estado = 'REGISTRADA') THEN notificacion := 'Ya hay una conciliación con fecha de corte posterior'; RETURN; END IF;
      IF v_extracto IS NULL THEN notificacion := 'Indique el saldo del extracto'; RETURN; END IF;
      SELECT array_agg(DISTINCT (x)::integer) INTO v_ids FROM jsonb_array_elements_text(COALESCE(j -> 'movimientos', '[]'::jsonb)) x;
      v_ids := COALESCE(v_ids, ARRAY[]::integer[]);
      SELECT count(*) INTO v_validos FROM contabilidad.movimientos m
       WHERE m.id_movimiento = ANY (v_ids) AND (m.id_cuenta = c.id_cuenta OR m.id_cuenta_destino = c.id_cuenta) AND m.estado = 'REGISTRADO' AND m.id_conciliacion IS NULL AND m.fecha <= v_corte;
      IF v_validos <> cardinality(v_ids) THEN notificacion := 'Hay movimientos que no son de esta cuenta, ya están conciliados o son posteriores al corte'; RETURN; END IF;

      SELECT contabilidad.f_saldo_conciliado(c.id_cuenta) + COALESCE(sum(CASE WHEN m.id_cuenta_destino = c.id_cuenta OR m.tipo = 'INGRESO' THEN m.monto ELSE -m.monto END), 0) INTO v_conciliado
        FROM contabilidad.movimientos m WHERE m.id_movimiento = ANY (v_ids);
      IF v_extracto <> v_conciliado AND length(COALESCE(v_obs, '')) < 5 THEN notificacion := 'No cuadra con el extracto: explique la diferencia (al menos 5 caracteres)'; RETURN; END IF;

      INSERT INTO contabilidad.conciliaciones (id_parroquia, id_cuenta, fecha_corte, saldo_extracto, saldo_conciliado, diferencia, observacion, estado, transaccion, id_creado_por)
      VALUES (v_p, c.id_cuenta, v_corte, v_extracto, v_conciliado, v_extracto - v_conciliado, left(v_obs, 300), v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING id_conciliacion INTO datoadicional;
      UPDATE contabilidad.movimientos SET id_conciliacion = datoadicional WHERE id_movimiento = ANY (v_ids);
      correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN v_extracto = v_conciliado THEN 'Conciliación registrada: cuadra con el extracto' ELSE format('Conciliación registrada con una diferencia de Bs %s', to_char(v_extracto - v_conciliado, 'FM999G999G990D00')) END;
    END $procedure$;

    REVOKE ALL ON FUNCTION contabilidad.f_sesion_abierta(integer), contabilidad.f_tg_sesion(), contabilidad.f_mov_ajuste(contabilidad.movimientos, text, numeric, integer, text), contabilidad.f_mov_igualar(contabilidad.movimientos, numeric, integer, text) FROM PUBLIC, pc_app;
  `);
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    ${correccionAntes}
    ${autoAntes}
    ${anularAntes}
    ${saldoAntes}
    ${tocarAntes}
    DROP FUNCTION contabilidad.f_listar_movimientos(date, date, integer, varchar, integer, integer);
    ${listarAntes}
    ${parametrosAntes}
    ${cuentaAntes}
    ${movimientoAntes}

    DELETE FROM workflow.wf_roles_accesos WHERE id_acceso IN (SELECT id_acceso FROM workflow.wf_accesos_directos WHERE funcion_contador = 'contabilidad.f_contar_por_confirmar');
    DELETE FROM workflow.wf_accesos_directos WHERE funcion_contador = 'contabilidad.f_contar_por_confirmar';

    DROP PROCEDURE contabilidad.p_gestion_conciliacion(text, boolean, text, integer, integer), contabilidad.p_gestion_caja(text, boolean, text, integer, integer);
    DROP FUNCTION contabilidad.f_conciliacion(integer), contabilidad.f_saldo_conciliado(integer), contabilidad.f_bancos(), contabilidad.f_reporte_arqueo(integer), contabilidad.f_contar_por_confirmar(), contabilidad.f_cajas(),
      contabilidad.f_sesion_json(contabilidad.sesiones_caja), contabilidad.f_mov_igualar(contabilidad.movimientos, numeric, integer, text), contabilidad.f_mov_ajuste(contabilidad.movimientos, text, numeric, integer, text),
      contabilidad.f_digital(integer), contabilidad.f_por_verificar(contabilidad.movimientos), contabilidad.f_efectivo(integer);
    DROP TRIGGER tg_sesion ON contabilidad.movimientos;
    DROP FUNCTION contabilidad.f_tg_sesion(), contabilidad.f_sesion_abierta(integer), contabilidad.f_sesion_congelada(integer), contabilidad.f_es_digital(integer);

    DELETE FROM contabilidad.movimientos WHERE origen IN ('AJUSTE', 'ARQUEO');
    UPDATE contabilidad.movimientos SET estado = 'ANULADO', motivo = COALESCE(motivo, 'Reversión de la migración') WHERE estado IN ('POR_CONFIRMAR', 'RECHAZADO');
    DROP INDEX contabilidad.ux_movimiento_origen;
    ALTER TABLE contabilidad.movimientos
      DROP COLUMN id_sesion, DROP COLUMN id_sesion_destino, DROP COLUMN fecha_verificacion, DROP COLUMN id_verificado_por, DROP COLUMN id_sesion_entrega, DROP COLUMN id_conciliacion,
      DROP CONSTRAINT movimientos_origen_check,
      ADD CONSTRAINT movimientos_origen_check CHECK (origen IN ('MANUAL', 'COBRO', 'COLECTA', 'PAGO_CLERO'));
    CREATE UNIQUE INDEX ux_movimiento_origen ON contabilidad.movimientos (origen, id_origen) WHERE origen <> 'MANUAL' AND estado = 'REGISTRADO';
    DROP TABLE contabilidad.conciliaciones, contabilidad.sesiones_caja;
    DELETE FROM contabilidad.categorias WHERE codigo IN ('SOBRANTES', 'FALTANTES') AND id_parroquia IS NULL;

    DELETE FROM workflow.wf_roles_menu WHERE nro_menu IN (57, 58);
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (57, 58);
    UPDATE workflow.wf_menus SET orden = orden - 1 WHERE nro_menu IN (54, 55, 56);
    UPDATE workflow.wf_menus SET orden = orden - 1 WHERE nro_menu IN (52, 53, 54, 55, 56);
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN ('SESIONES_CAJA', 'CONCILIACIONES') OR transaccion IN ('VERIFICAR_PAGO', 'CONFIRMAR_TRANSFERENCIA', 'RECHAZAR_TRANSFERENCIA');
    DELETE FROM workflow.wf_transiciones WHERE tabla IN ('SESIONES_CAJA', 'CONCILIACIONES') OR transaccion IN ('VERIFICAR_PAGO', 'CONFIRMAR_TRANSFERENCIA', 'RECHAZAR_TRANSFERENCIA');
    DELETE FROM workflow.wf_transacciones WHERE tabla IN ('SESIONES_CAJA', 'CONCILIACIONES') OR transaccion IN ('VERIFICAR_PAGO', 'CONFIRMAR_TRANSFERENCIA', 'RECHAZAR_TRANSFERENCIA');
    DELETE FROM workflow.wf_estados WHERE tabla IN ('SESIONES_CAJA', 'CONCILIACIONES') OR (tabla = 'MOVIMIENTOS' AND estado IN ('POR_CONFIRMAR', 'RECHAZADO'));
    DELETE FROM workflow.wf_tablas WHERE tabla IN ('SESIONES_CAJA', 'CONCILIACIONES');
    DELETE FROM parametricas.par_clasificador WHERE id_padre IN (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo = 'DENOMINACION_EFECTIVO' AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo = 'DENOMINACION_EFECTIVO' AND id_padre IS NULL;
  `);
};
