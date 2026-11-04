// Corrección de cobros.
//
// Un cobro equivocado se corrige: medio de pago, referencia, monto o el servicio al que se cobró. Siempre se
// anula el recibo y se asocia uno nuevo (físico) o se genera (automático). El cobro conserva su fecha y cajero.
//
// Del mismo día lo corrigen párroco, secretaría o contabilidad. De días pasados afecta el arqueo: el párroco lo
// hace directo; los demás piden autorización y, cuando la tienen, quien pidió la aplica una sola vez.
//
// El monto nuevo no se escribe: es el arancel vigente o el ajuste autorizado. Por eso un ajuste ahora se puede
// pedir aunque el servicio ya esté cobrado; no exonera, porque un cobro no se anula.
import { up as cobrosUp } from './1832900000000_cobros-y-talonarios.js';
import { up as recibosUp } from './1833100000000_recibos-y-vinculos.js';

export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, cobros, misas, sacramentos, comun, parroquia, workflow, parametricas, extensiones`;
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
const COB = capturar(cobrosUp);
const REC = capturar(recibosUp);

const estadoAntes = extraer(REC, 'CREATE OR REPLACE FUNCTION cobros.f_estado_cobro(', 'END $$;');
const cobroAntes = extraer(REC, 'CREATE OR REPLACE PROCEDURE cobros.p_gestion_cobro(', FIN_PROC);
const listarAntes = extraer(REC, 'CREATE FUNCTION cobros.f_listar_cobros(', '$$;');
const ajusteAntes = reemplazable(extraer(COB, 'CREATE PROCEDURE cobros.p_gestion_ajuste(', FIN_PROC));
const sincronizarAntes = reemplazable(extraer(COB, 'CREATE FUNCTION cobros.f_sincronizar(', 'END $$;'));
const contarAntes = reemplazable(extraer(COB, 'CREATE FUNCTION cobros.f_contar_ajustes(', '$$;'));

const estadoNuevo = cambiar(estadoAntes, [
  [`SELECT x.id_cobro, x.monto, x.fecha, x.referencia, m.nombre AS medio, r.numero, t.tipo AS talonario INTO c`, `SELECT x.id_cobro, x.monto, x.fecha, x.referencia, x.medio AS id_medio, m.nombre AS medio, r.numero, t.tipo AS talonario INTO c`],
  [`'id_cobro', c.id_cobro, 'monto', c.monto, 'fecha', c.fecha, 'medio', c.medio,`, `'id_cobro', c.id_cobro, 'monto', c.monto, 'fecha', c.fecha, 'id_medio', c.id_medio, 'medio', c.medio,`],
  [`'puede_cambiar_recibo', v_gestiona AND c.id_cobro IS NOT NULL);`, `'correccion', CASE WHEN c.id_cobro IS NOT NULL THEN cobros.f_correccion(c.id_cobro) END);`],
  [`'puede_ajustar', v_gestiona AND b.vigente AND c.id_cobro IS NULL AND v_monto IS NOT NULL`, `'puede_ajustar', v_gestiona AND b.vigente AND v_monto IS NOT NULL`],
  [`'puede_fijar', v_titular AND b.vigente AND c.id_cobro IS NULL AND v_monto IS NOT NULL`, `'puede_fijar', v_titular AND b.vigente AND v_monto IS NOT NULL`],
]);

// Con el servicio cobrado, el módulo de origen muestra lo cobrado aunque el arancel vigente sea otro.
const sincronizarNuevo = cambiar(sincronizarAntes, [[`v_monto numeric := (e ->> 'monto')::numeric;`, `v_monto numeric := COALESCE((e -> 'cobro' ->> 'monto')::numeric, (e ->> 'monto')::numeric);`],
  [`v_exo boolean := COALESCE((e ->> 'exonerado')::boolean, false);`, `v_exo boolean := COALESCE((e ->> 'exonerado')::boolean, false) AND NOT (e -> 'cobro' IS NOT NULL AND jsonb_typeof(e -> 'cobro') = 'object');`]]);

const ajusteNuevo = cambiar(ajusteAntes, [
  [`        IF cobros.f_tiene_cobro(v_origen, v_id) THEN notificacion := 'Ya se cobró: anule el cobro primero'; RETURN; END IF;
        IF v_monto IS NULL OR v_monto < 0 THEN notificacion := 'Indique el monto'; RETURN; END IF;`, `        IF v_monto IS NULL OR v_monto < 0 THEN notificacion := 'Indique el monto'; RETURN; END IF;
        IF v_monto = 0 AND cobros.f_tiene_cobro(v_origen, v_id) THEN notificacion := 'Ya se cobró: el monto debe ser mayor a cero'; RETURN; END IF;`],
  [`      IF cobros.f_tiene_cobro(a.origen, a.id_origen) THEN notificacion := 'Ya se cobró: anule el cobro primero'; RETURN; END IF;\n`,
    `      IF v_tr = 'APROBAR_AJUSTE' AND a.monto = 0 AND cobros.f_tiene_cobro(a.origen, a.id_origen) THEN notificacion := 'Ya se cobró: no se puede exonerar'; RETURN; END IF;\n`],
]);

const contarNuevo = cambiar(contarAntes, [[`SELECT count(*)::integer FROM cobros.ajustes WHERE id_parroquia = workflow.f_ctx_parroquia() AND estado = 'SOLICITADO'`,
  `SELECT (SELECT count(*)::integer FROM cobros.ajustes WHERE id_parroquia = workflow.f_ctx_parroquia() AND estado = 'SOLICITADO')
           + (SELECT count(*)::integer FROM cobros.correcciones WHERE id_parroquia = workflow.f_ctx_parroquia() AND estado = 'SOLICITADA')`]]);

const listarNuevo = cambiar(listarAntes, [
  [`puede_cambiar_recibo boolean, recibos_anulados text)`, `correccion jsonb, recibos_anulados text)`],
  [`x.estado = 'REGISTRADO' AND workflow.f_obtener_siguiente_estado('REGISTRADO', 'CAMBIAR_RECIBO', 'COBROS') IS NOT NULL,`, `CASE WHEN x.estado = 'REGISTRADO' THEN cobros.f_correccion(x.id_cobro) END,`],
]);

const ESTADOS = [['INICIAL', 'Inicio del registro', 'neutro'], ['SOLICITADA', 'Por autorizar', 'alerta'], ['AUTORIZADA', 'Autorizada', 'info'], ['RECHAZADA', 'Rechazada', 'peligro'], ['APLICADA', 'Aplicada', 'exito']];
const TRANSACCIONES = [
  ['SOLICITAR_CORRECCION', 'Pedir corrección', 'send', 1, false, 'INICIAL', 'SOLICITADA', 'COBROS_GESTION'],
  ['AUTORIZAR_CORRECCION', 'Autorizar', 'task_alt', 2, true, 'SOLICITADA', 'AUTORIZADA', 'AJUSTES_AUTORIZAR'],
  ['RECHAZAR_CORRECCION', 'Rechazar', 'cancel', 3, true, 'SOLICITADA', 'RECHAZADA', 'AJUSTES_AUTORIZAR'],
];

export const up = (pgm) => {
  pgm.sql(`INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES ('CORRECCIONES_COBRO', 'COBROS', 'cobros', 'correcciones', 'Correcciones de cobros');`);
  ESTADOS.forEach(([e, d, t], i) => pgm.sql(`INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ('CORRECCIONES_COBRO', ${q(e)}, ${q(d)}, ${q(t)}, ${i});`));
  TRANSACCIONES.forEach(([tr, d, ic, o, tit, ini, fin, rol]) => pgm.sql(`
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden, solo_titular) VALUES ('CORRECCIONES_COBRO', ${q(tr)}, ${q(d)}, ${q(ic)}, ${o}, ${tit});
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ('CORRECCIONES_COBRO', ${q(ini)}, ${q(tr)}, ${q(fin)});
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES (${q(rol)}, 'CORRECCIONES_COBRO', ${q(tr)});`));

  pgm.sql(String.raw`
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla = 'COBROS' AND transaccion = 'CAMBIAR_RECIBO';
    DELETE FROM workflow.wf_transiciones WHERE tabla = 'COBROS' AND transaccion = 'CAMBIAR_RECIBO';
    DELETE FROM workflow.wf_transacciones WHERE tabla = 'COBROS' AND transaccion = 'CAMBIAR_RECIBO';
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden, solo_titular) VALUES ('COBROS', 'CORREGIR_COBRO', 'Corregir cobro', 'edit_note', 2, false);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ('COBROS', 'REGISTRADO', 'CORREGIR_COBRO', 'REGISTRADO');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ('COBROS_GESTION', 'COBROS', 'CORREGIR_COBRO');

    UPDATE workflow.wf_menus SET nombre = 'Ajustes y correcciones' WHERE nro_menu = 48;
    UPDATE workflow.wf_accesos_directos SET titulo = 'Ajustes y correcciones', descripcion = 'Montos y correcciones de cobros por autorizar' WHERE ruta = '/cobros/ajustes';

    -- Cada corrección aplicada queda aquí con lo que había y lo que quedó, aunque fuera del mismo día.
    CREATE TABLE cobros.correcciones (
      id_correccion integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      id_cobro integer NOT NULL REFERENCES cobros.cobros (id_cobro),
      motivo varchar(300) NOT NULL,
      antes jsonb,
      despues jsonb,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      id_solicitado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_solicitud timestamptz NOT NULL DEFAULT now(),
      id_resuelto_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_resuelto timestamptz,
      id_aplicado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_aplicada timestamptz
    );
    CREATE UNIQUE INDEX ux_correccion_vigente ON cobros.correcciones (id_cobro) WHERE estado IN ('SOLICITADA', 'AUTORIZADA');
    CREATE INDEX ix_correcciones_parroquia ON cobros.correcciones (id_parroquia, estado);
    REVOKE ALL ON cobros.correcciones FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON cobros.correcciones FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_correccion');

    -- Qué puede hacer el usuario con un cobro: corregirlo, pedir que lo autoricen, o esperar.
    CREATE FUNCTION cobros.f_correccion(p_cobro integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      c cobros.cobros%ROWTYPE;
      p cobros.correcciones%ROWTYPE;
      v_hoy boolean;
      v_gestiona boolean := workflow.f_obtener_siguiente_estado('REGISTRADO', 'CORREGIR_COBRO', 'COBROS') IS NOT NULL;
      v_titular boolean := workflow.f_obtener_siguiente_estado('SOLICITADA', 'AUTORIZAR_CORRECCION', 'CORRECCIONES_COBRO') IS NOT NULL;
      v_vigente boolean;
    BEGIN
      SELECT * INTO c FROM cobros.cobros WHERE id_cobro = p_cobro AND id_parroquia = workflow.f_ctx_parroquia();
      IF c.id_cobro IS NULL THEN RETURN NULL; END IF;
      v_hoy := (c.fecha AT TIME ZONE 'America/La_Paz')::date = (now() AT TIME ZONE 'America/La_Paz')::date;
      SELECT * INTO p FROM cobros.correcciones WHERE id_cobro = p_cobro ORDER BY id_correccion DESC LIMIT 1;
      v_vigente := p.estado IN ('SOLICITADA', 'AUTORIZADA');
      RETURN jsonb_build_object('del_dia', v_hoy,
        'puede_corregir', v_gestiona AND c.estado = 'REGISTRADO' AND (v_hoy OR v_titular OR COALESCE(p.estado = 'AUTORIZADA' AND p.id_solicitado_por = workflow.f_ctx_usuario(), false)),
        'puede_pedir', v_gestiona AND c.estado = 'REGISTRADO' AND NOT v_hoy AND NOT v_titular AND NOT COALESCE(v_vigente, false),
        'pedido', CASE WHEN p.estado IN ('SOLICITADA', 'AUTORIZADA', 'RECHAZADA') THEN jsonb_build_object('estado', p.estado, 'motivo', p.motivo) END);
    END $$;

    ${estadoNuevo}

    ${sincronizarNuevo}

    ${ajusteNuevo}

    ${contarNuevo}

    DROP FUNCTION cobros.f_listar_cobros(date, date);
    ${listarNuevo}

    CREATE FUNCTION cobros.f_listar_correcciones()
    RETURNS TABLE (id_correccion integer, id_cobro integer, numero varchar, concepto varchar, detalle text, monto numeric, fecha_cobro timestamptz, motivo varchar, antes jsonb, despues jsonb,
                   solicitante text, fecha_solicitud timestamptz, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT k.id_correccion, x.id_cobro, r.numero, x.concepto, (cobros.f_base(x.origen, x.id_origen)).detalle, x.monto, x.fecha, k.motivo, k.antes, k.despues,
             u.nombres || ' ' || u.apellidos, k.fecha_solicitud, k.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CORRECCIONES_COBRO', k.estado) a)
        FROM cobros.correcciones k
        JOIN cobros.cobros x ON x.id_cobro = k.id_cobro
        JOIN cobros.recibos r ON r.id_recibo = x.id_recibo
        JOIN workflow.wf_estados e ON e.tabla = 'CORRECCIONES_COBRO' AND e.estado = k.estado
        LEFT JOIN workflow.wf_usuario u ON u.id_usuario = k.id_solicitado_por
       WHERE k.id_parroquia = workflow.f_ctx_parroquia() AND (workflow.f_tiene_rol('COBROS_GESTION') OR workflow.f_tiene_rol('AJUSTES_AUTORIZAR'))
       ORDER BY k.estado <> 'SOLICITADA', k.fecha_solicitud DESC LIMIT 200
    $$;

    -- Servicios todavía sin cobrar, para mover a uno de ellos un cobro hecho al servicio equivocado.
    CREATE FUNCTION cobros.f_servicios_por_cobrar(p_texto text)
    RETURNS TABLE (id text, nombre text, descripcion text)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH buscado AS (
        SELECT array_to_string(comun.f_palabras(p_texto), ' ') AS t
      ), candidatos AS MATERIALIZED (
        SELECT 'SACRAMENTO'::text AS origen, b.id_sacramento AS id_origen, b.fecha AS fecha FROM sacramentos.f_buscar(p_texto, NULL, NULL, NULL, NULL, 30, 0) b WHERE b.estado <> 'ANULADO'
        UNION ALL
        SELECT 'INTENCION', i.id_intencion, m.fecha FROM (SELECT * FROM misas.intenciones x WHERE x.id_parroquia = workflow.f_ctx_parroquia() AND x.estado = 'REGISTRADA' ORDER BY x.id_intencion DESC LIMIT 100) i JOIN misas.misas m ON m.id_misa = i.id_misa
        UNION ALL
        SELECT 'CERTIFICADO', c.id_certificado, c.fecha_emision FROM (SELECT * FROM sacramentos.certificados x WHERE x.id_parroquia = workflow.f_ctx_parroquia() AND x.estado <> 'ANULADO' ORDER BY x.id_certificado DESC LIMIT 100) c
      ), datos AS MATERIALIZED (
        SELECT c.origen, c.id_origen, c.fecha, b.concepto, b.detalle, cobros.f_estado_cobro(c.origen, c.id_origen) AS e
          FROM candidatos c CROSS JOIN LATERAL cobros.f_base(c.origen, c.id_origen) b
      )
      SELECT d.origen || ':' || d.id_origen, d.concepto,
             concat_ws(' · ', d.detalle, to_char(d.fecha, 'DD/MM/YYYY'), 'Bs ' || to_char((d.e ->> 'monto')::numeric, 'FM999G990D00'))
        FROM datos d, buscado b
       WHERE (d.e ->> 'puede_cobrar')::boolean
         AND (b.t = '' OR d.origen = 'SACRAMENTO' OR array_to_string(comun.f_palabras(concat_ws(' ', d.concepto, d.detalle)), ' ') LIKE '%' || b.t || '%')
       ORDER BY d.fecha DESC NULLS LAST LIMIT 30
    $$;

    CREATE PROCEDURE cobros.p_gestion_correccion(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      k cobros.correcciones%ROWTYPE;
      c cobros.cobros%ROWTYPE;
      v_sig varchar;
      v_motivo text := btrim(COALESCE(j ->> 'motivo', ''));
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO k FROM cobros.correcciones WHERE id_correccion = NULLIF(j ->> 'id_correccion', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(k.estado, 'INICIAL'), v_tr, 'CORRECCIONES_COBRO');
      IF v_sig IS NULL OR (k.id_correccion IS NULL AND v_tr <> 'SOLICITAR_CORRECCION') THEN ${DENEGADO} END IF;

      IF v_tr = 'SOLICITAR_CORRECCION' THEN
        SELECT * INTO c FROM cobros.cobros WHERE id_cobro = NULLIF(j ->> 'id_cobro', '')::integer AND id_parroquia = v_p AND estado = 'REGISTRADO' FOR UPDATE;
        IF c.id_cobro IS NULL THEN notificacion := 'El cobro no existe'; RETURN; END IF;
        IF NOT COALESCE((cobros.f_correccion(c.id_cobro) ->> 'puede_pedir')::boolean, false) THEN notificacion := 'Este cobro no necesita un pedido, o ya hay uno en curso'; RETURN; END IF;
        IF length(v_motivo) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
        INSERT INTO cobros.correcciones (id_parroquia, id_cobro, motivo, estado, transaccion, id_solicitado_por)
        VALUES (v_p, c.id_cobro, left(v_motivo, 300), v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING id_correccion INTO datoadicional;
        correcto := true; codigoresultado := 200; notificacion := 'Pedido enviado al párroco'; RETURN;
      END IF;

      UPDATE cobros.correcciones SET estado = v_sig, transaccion = v_tr, id_resuelto_por = workflow.f_ctx_usuario(), fecha_resuelto = now() WHERE id_correccion = k.id_correccion;
      correcto := true; codigoresultado := 200; datoadicional := k.id_correccion;
      notificacion := CASE v_tr WHEN 'AUTORIZAR_CORRECCION' THEN 'Autorizado: quien lo pidió ya puede corregir el cobro' ELSE 'Pedido rechazado: el cobro queda como está' END;
    END $procedure$;

    CREATE OR REPLACE PROCEDURE cobros.p_gestion_cobro(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      c cobros.cobros%ROWTYPE;
      k cobros.correcciones%ROWTYPE;
      v_sig varchar;
      v_origen text := j ->> 'origen';
      v_id integer := NULLIF(j ->> 'id_origen', '')::integer;
      v_medio record;
      v_ref text := NULLIF(btrim(j ->> 'referencia'), '');
      v_ajuste integer;
      v_anterior varchar;
      v_monto numeric;
      v_arancel numeric;
      v_concepto text;
      v_servicio text := NULLIF(j ->> 'servicio', '');
      v_motivo text := left(btrim(COALESCE(j ->> 'motivo', '')), 300);
      v_despues jsonb;
      r record;
      e jsonb;
      b record;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO c FROM cobros.cobros WHERE id_cobro = NULLIF(j ->> 'id_cobro', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(c.estado, 'INICIAL'), v_tr, 'COBROS');
      IF v_sig IS NULL OR (c.id_cobro IS NULL AND v_tr <> 'REGISTRAR_COBRO') THEN ${DENEGADO} END IF;

      IF v_tr = 'CORREGIR_COBRO' THEN
        IF NOT COALESCE((cobros.f_correccion(c.id_cobro) ->> 'puede_corregir')::boolean, false) THEN
          notificacion := 'Este cobro es de otro día y afecta el arqueo: necesita la autorización del párroco'; RETURN;
        END IF;
        IF length(v_motivo) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;

        v_origen := c.origen; v_id := c.id_origen; v_monto := c.monto; v_arancel := c.monto_arancel; v_concepto := c.concepto; v_ajuste := c.id_ajuste;
        IF v_servicio IS NOT NULL THEN
          IF v_servicio !~ '^(SACRAMENTO|INTENCION|CERTIFICADO):[0-9]+$' THEN notificacion := 'Elija el servicio correcto'; RETURN; END IF;
          v_origen := split_part(v_servicio, ':', 1);
          v_id := split_part(v_servicio, ':', 2)::integer;
          IF v_origen = c.origen AND v_id = c.id_origen THEN notificacion := 'Elija un servicio distinto al actual'; RETURN; END IF;
          IF cobros.f_tiene_cobro(v_origen, v_id) THEN notificacion := 'Ese servicio ya tiene un cobro registrado'; RETURN; END IF;
        END IF;
        IF v_servicio IS NOT NULL OR COALESCE((j ->> 'actualizar_monto')::boolean, false) THEN
          SELECT * INTO b FROM cobros.f_base(v_origen, v_id);
          IF NOT COALESCE(b.existe, false) OR NOT b.vigente THEN notificacion := 'El servicio no existe o está anulado'; RETURN; END IF;
          e := cobros.f_estado_cobro(v_origen, v_id);
          IF (e ->> 'sin_configurar')::boolean THEN notificacion := 'El párroco debe definir este concepto en Aranceles'; RETURN; END IF;
          IF (e ->> 'monto')::numeric = 0 THEN notificacion := 'Según los aranceles ese servicio no se cobra'; RETURN; END IF;
          v_monto := (e ->> 'monto')::numeric; v_arancel := b.monto; v_concepto := left(b.concepto, 160);
          SELECT id_ajuste INTO v_ajuste FROM cobros.ajustes WHERE origen = v_origen AND id_origen = v_id AND estado = 'APROBADO';
        END IF;

        SELECT m.id, (m.atributos ->> 'requiere_referencia')::boolean AS requiere INTO v_medio FROM parametricas.f_clasificador('MEDIO_PAGO') m WHERE m.id = COALESCE(NULLIF(j ->> 'medio', '')::integer, c.medio);
        IF v_medio.id IS NULL THEN notificacion := 'Elija el medio de pago'; RETURN; END IF;
        IF NOT j ? 'referencia' THEN v_ref := c.referencia; END IF;
        IF v_medio.requiere AND v_ref IS NULL THEN notificacion := 'Indique el número de referencia o comprobante'; RETURN; END IF;

        SELECT * INTO r FROM cobros.f_emitir_recibo(NULLIF(j ->> 'id_talonario', '')::integer, j ->> 'numero');
        IF r.error IS NOT NULL THEN notificacion := r.error; RETURN; END IF;
        UPDATE cobros.recibos SET estado = 'ANULADO', motivo = v_motivo, id_anulado_por = workflow.f_ctx_usuario(), fecha_anulacion = now(), id_cobro = c.id_cobro, id_reemplazo = r.id_recibo
         WHERE id_recibo = c.id_recibo RETURNING numero INTO v_anterior;
        UPDATE cobros.cobros SET id_recibo = r.id_recibo, origen = v_origen, id_origen = v_id, concepto = v_concepto, monto = v_monto, monto_arancel = v_arancel, id_ajuste = v_ajuste,
               medio = v_medio.id, referencia = v_ref, transaccion = v_tr
         WHERE id_cobro = c.id_cobro;
        PERFORM cobros.f_sincronizar(c.origen, c.id_origen);
        IF v_origen <> c.origen OR v_id <> c.id_origen THEN PERFORM cobros.f_sincronizar(v_origen, v_id); END IF;

        v_despues := jsonb_build_object('numero', r.numero, 'monto', v_monto, 'medio', (SELECT nombre FROM parametricas.par_clasificador WHERE id_clasificador = v_medio.id), 'referencia', v_ref, 'concepto', v_concepto);
        SELECT * INTO k FROM cobros.correcciones WHERE id_cobro = c.id_cobro AND estado IN ('SOLICITADA', 'AUTORIZADA') FOR UPDATE;
        IF k.id_correccion IS NULL THEN
          INSERT INTO cobros.correcciones (id_parroquia, id_cobro, motivo, estado, transaccion, id_solicitado_por) VALUES (v_p, c.id_cobro, v_motivo, 'APLICADA', v_tr, workflow.f_ctx_usuario()) RETURNING * INTO k;
        END IF;
        UPDATE cobros.correcciones SET estado = 'APLICADA', transaccion = v_tr, id_aplicado_por = workflow.f_ctx_usuario(), fecha_aplicada = now(), despues = v_despues,
               antes = jsonb_build_object('numero', v_anterior, 'monto', c.monto, 'medio', (SELECT nombre FROM parametricas.par_clasificador WHERE id_clasificador = c.medio), 'referencia', c.referencia, 'concepto', c.concepto)
         WHERE id_correccion = k.id_correccion;

        correcto := true; codigoresultado := 200; datoadicional := c.id_cobro;
        notificacion := format('Cobro corregido. Recibo %s anulado; ahora tiene el recibo %s', v_anterior, r.numero); RETURN;
      END IF;

      SELECT * INTO b FROM cobros.f_base(v_origen, v_id);
      IF NOT COALESCE(b.existe, false) OR NOT b.vigente THEN notificacion := 'El registro no existe o está anulado'; RETURN; END IF;
      e := cobros.f_estado_cobro(v_origen, v_id);
      IF (e ->> 'sin_configurar')::boolean THEN notificacion := 'No se puede cobrar: el párroco debe definir este concepto en Aranceles'; RETURN; END IF;
      IF (e ->> 'monto')::numeric = 0 THEN notificacion := 'Este servicio no se cobra'; RETURN; END IF;
      IF cobros.f_tiene_cobro(v_origen, v_id) THEN notificacion := 'Ya tiene un cobro registrado'; RETURN; END IF;

      SELECT m.id, (m.atributos ->> 'requiere_referencia')::boolean AS requiere INTO v_medio FROM parametricas.f_clasificador('MEDIO_PAGO') m WHERE m.id = NULLIF(j ->> 'medio', '')::integer;
      IF v_medio.id IS NULL THEN notificacion := 'Elija el medio de pago'; RETURN; END IF;
      IF v_medio.requiere AND v_ref IS NULL THEN notificacion := 'Indique el número de referencia o comprobante'; RETURN; END IF;

      SELECT * INTO r FROM cobros.f_emitir_recibo(NULLIF(j ->> 'id_talonario', '')::integer, j ->> 'numero');
      IF r.error IS NOT NULL THEN notificacion := r.error; RETURN; END IF;
      SELECT id_ajuste INTO v_ajuste FROM cobros.ajustes WHERE origen = v_origen AND id_origen = v_id AND estado = 'APROBADO';
      INSERT INTO cobros.cobros (id_parroquia, origen, id_origen, concepto, monto_arancel, monto, id_ajuste, medio, referencia, id_recibo, id_cajero, estado, transaccion)
      VALUES (v_p, v_origen, v_id, left(b.concepto, 160), b.monto, (e ->> 'monto')::numeric, v_ajuste, v_medio.id, v_ref, r.id_recibo, workflow.f_ctx_usuario(), v_sig, v_tr)
      RETURNING id_cobro INTO datoadicional;
      PERFORM cobros.f_sincronizar(v_origen, v_id);
      correcto := true; codigoresultado := 200; notificacion := format('Cobro registrado. Recibo %s', r.numero);
    END $procedure$;
  `);
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    ${cobroAntes}
    ${estadoAntes}
    ${sincronizarAntes}
    ${ajusteAntes}
    ${contarAntes}

    DROP FUNCTION cobros.f_listar_cobros(date, date);
    ${listarAntes}

    DROP PROCEDURE cobros.p_gestion_correccion(text, boolean, text, integer, integer);
    DROP FUNCTION cobros.f_servicios_por_cobrar(text), cobros.f_listar_correcciones(), cobros.f_correccion(integer);
    DROP TABLE cobros.correcciones;

    UPDATE workflow.wf_menus SET nombre = 'Ajustes de monto' WHERE nro_menu = 48;
    UPDATE workflow.wf_accesos_directos SET titulo = 'Ajustes de monto', descripcion = 'Descuentos y exoneraciones por autorizar' WHERE ruta = '/cobros/ajustes';

    DELETE FROM workflow.wf_roles_transacciones WHERE tabla = 'CORRECCIONES_COBRO' OR transaccion = 'CORREGIR_COBRO';
    DELETE FROM workflow.wf_transiciones WHERE tabla = 'CORRECCIONES_COBRO' OR transaccion = 'CORREGIR_COBRO';
    DELETE FROM workflow.wf_transacciones WHERE tabla = 'CORRECCIONES_COBRO' OR transaccion = 'CORREGIR_COBRO';
    DELETE FROM workflow.wf_estados WHERE tabla = 'CORRECCIONES_COBRO';
    DELETE FROM workflow.wf_tablas WHERE tabla = 'CORRECCIONES_COBRO';
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden, solo_titular) VALUES ('COBROS', 'CAMBIAR_RECIBO', 'Anular recibo y asignar otro', 'receipt_long', 2, false);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ('COBROS', 'REGISTRADO', 'CAMBIAR_RECIBO', 'REGISTRADO');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ('COBROS_GESTION', 'COBROS', 'CAMBIAR_RECIBO');
  `);
};
