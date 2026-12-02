// El menú respeta los módulos que se ofrecen en el portal (empresa.portal_modulos), pedido del 2026-12-02.
//
// Cada módulo ofrecido es un grupo del menú con sólo sus opciones: Usuarios y seguridad, Feligreses, Sacramentos, Misas e
// intenciones, Clero, Contabilidad (con secciones: caja y cobros, movimientos y bancos, cierres y reportes, arquidiócesis),
// Catequesis, Comunión a domicilio, Grupos parroquiales, Actividades y campañas, Inmuebles y activos, Personal, Página web
// parroquial, Plan pastoral y Peregrinaciones. Lo que no es un módulo (parámetros, clasificadores, aranceles, suscripción,
// entrega y estadísticas) va aparte, en Configuración, que se muestra junto a cualquier módulo a quien tenga permiso.
// Los templos y capillas quedan en Misas e intenciones. Cada módulo tiene sus accesos directos con indicadores para su
// tablero del Inicio.
//
// Aranceles propios: cada parroquia crea conceptos para otros servicios que cobra (por ejemplo, alquiler del salón o
// constancias) con su monto. Se cobran desde Contabilidad › Cobros como «otro servicio», con recibo y caja como cualquier
// cobro. También se pueden cobrar así los conceptos de la escala que no van ligados a un sacramento, intención o
// certificado (por ejemplo, el pase matrimonial).
export const shorthands = undefined;

const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const DEF_COBROS = `SECURITY DEFINER SET search_path = pg_catalog, cobros, misas, sacramentos, comun, parroquia, workflow, parametricas, extensiones`;
const q = (t) => (t === null || t === undefined ? 'NULL' : `'${String(t).replace(/'/g, "''")}'`);

// ---------------------------------------------------------------- menú
// Grupos nuevos: nro, nombre, icono, orden, modulo (de workflow), modulo_comercial, padre (para las secciones).
const GRUPOS = [
  [200, 'Usuarios y seguridad', 'admin_panel_settings', 10, 'PARROQUIA', null, null],
  [201, 'Feligreses', 'groups', 11, 'PERSONAS', null, null],
  [202, 'Clero', 'record_voice_over', 14, 'MISAS', null, null],
  [203, 'Catequesis', 'school', 16, 'SACRAMENTOS', 'CATEQUESIS', null],
  [204, 'Comunión a domicilio', 'home_health', 17, 'SACRAMENTOS', 'COMUNION', null],
  [205, 'Grupos parroquiales', 'diversity_3', 18, 'GRUPOS', 'GRUPOS', null],
  [206, 'Actividades y campañas', 'campaign', 19, 'CAMPANAS', 'CAMPANAS', null],
  [207, 'Inmuebles y activos', 'apartment', 20, 'BIENES', 'INMUEBLES', null],
  [208, 'Personal', 'badge', 21, 'PERSONAL', 'PERSONAL', null],
  [209, 'Página web parroquial', 'language', 22, 'WEB', 'WEB', null],
  [210, 'Plan pastoral', 'flag', 23, 'PASTORAL', 'PASTORAL', null],
  [211, 'Peregrinaciones', 'luggage', 24, 'PEREGRINACIONES', 'PEREGRINACIONES', null],
  [212, 'Configuración', 'settings', 95, 'GENERAL', null, null],
  [213, 'Caja y cobros', 'point_of_sale', 1, 'CONTABILIDAD', null, 50],
  [214, 'Movimientos y bancos', 'account_balance_wallet', 2, 'CONTABILIDAD', null, 50],
  [215, 'Cierres y reportes', 'bar_chart', 3, 'CONTABILIDAD', null, 50],
  [216, 'Arquidiócesis', 'account_balance', 4, 'ARQUIDIOCESIS', null, 50],
];
// Opción nueva: Posibles duplicados (ya tenía su página y su acceso directo).
const DUPLICADOS = 217;

// nro, padre nuevo, orden nuevo, padre antes, orden antes
const MOVIDOS = [
  [11, 200, 1, 10, 1], [13, 200, 2, 10, 3], [108, 200, 3, 10, 9],
  [20, 201, 1, null, 5],
  [31, 30, 1, 30, 1], [32, 30, 2, 30, 2], [34, 30, 3, 30, 3], [35, 30, 4, 30, 4], [38, 30, 5, 30, 7], [39, 30, 6, 30, 8], [16, 30, 7, 10, 16],
  [40, 44, 1, 44, 1], [41, 44, 2, 44, 2], [45, 44, 3, 44, 0], [17, 44, 4, 10, 17],
  [33, 202, 1, 44, 4], [42, 202, 2, 44, 3], [43, 202, 3, 44, 5],
  [47, 213, 1, 46, 1], [57, 213, 2, 50, 2], [52, 213, 3, 50, 3], [48, 213, 4, 46, 2], [49, 213, 5, 46, 3],
  [51, 214, 1, 50, 1], [53, 214, 2, 50, 4], [58, 214, 3, 50, 5],
  [55, 215, 1, 50, 7], [59, 215, 2, 50, 8], [54, 215, 3, 50, 6], [56, 215, 4, 50, 9], [60, 215, 5, 50, 10],
  [62, 216, 1, 61, 1], [63, 216, 2, 61, 2], [64, 216, 3, 61, 3],
  [36, 203, 1, 30, 5], [37, 204, 1, 30, 6], [77, 205, 1, 70, 0], [79, 206, 1, 70, 2], [80, 206, 2, 70, 3],
  [71, 207, 1, 70, 1], [72, 207, 2, 70, 2], [73, 207, 3, 70, 3], [74, 208, 1, 70, 4], [75, 208, 2, 70, 5], [76, 208, 3, 70, 6],
  [21, 209, 1, 10, 6], [78, 210, 1, 70, 1], [81, 211, 1, null, 65], [82, 211, 2, null, 66],
  [14, 212, 1, 10, 4], [12, 212, 2, 10, 2], [15, 212, 3, 10, 5], [18, 212, 4, 10, 18], [19, 212, 5, 10, 19], [127, 212, 6, 10, 0],
];
// Grupos existentes que cambian: nro, nombre, icono, orden ahora / antes.
const CAMBIADOS = [
  [30, 'Sacramentos', 'water_drop', 12, 'Sacramentos', 'church', 10],
  [44, 'Misas e intenciones', 'church', 13, 'Misas', 'event', 20],
  [50, 'Contabilidad', 'account_balance', 15, 'Contabilidad', 'account_balance', 26],
];
// Grupos que quedan vacíos.
const RETIRADOS = [10, 46, 61, 70];

// ---------------------------------------------------------------- accesos directos nuevos
// título, descripción, ruta, icono, contador, etiqueta, módulo comercial, menú del que toma los roles, orden
const ACCESOS = [
  ['Clero', 'Sacerdotes, diáconos y ministros', '/clero', 'record_voice_over', 'parroquia.f_contar_clero', 'activos', null, 33, 30],
  ['Templos y capillas', 'Lugares donde se celebran misas y sacramentos', '/parroquia/templos', 'location_city', 'parroquia.f_contar_templos', 'habilitados', null, 17, 31],
  ['Horarios de misa', 'Horarios que programan las misas solos', '/misas/horarios', 'schedule', null, null, null, 41, 32],
  ['Cobros', 'Cobros del día con su recibo', '/cobros', 'receipt_long', 'cobros.f_contar_cobros_hoy', 'hoy', null, 47, 33],
  ['Cajas y arqueo', 'Efectivo de cada caja y su arqueo', '/contabilidad/cajas', 'point_of_sale', null, null, 'CONTABILIDAD', 57, 34],
  ['Auditoría', 'Quién hizo cada cambio y cuándo', '/parroquia/auditoria', 'history', null, null, null, 108, 35],
  ['Aranceles', 'Montos de los servicios y conceptos propios', '/parroquia/aranceles', 'payments', null, null, null, 15, 36],
  ['Grupos parroquiales', 'Coros, lectores, monitores y jóvenes', '/grupos', 'diversity_3', 'grupos.f_contar_grupos', 'activos', 'GRUPOS', 77, 37],
  ['Mejoras pendientes', 'Arreglos y mejoras de inmuebles y activos', '/bienes/mejoras', 'construction', 'bienes.f_contar_mejoras_pendientes', 'pendientes', 'INMUEBLES', 73, 38],
  ['Personal', 'Personal a contrato, eventual o voluntario', '/personal', 'badge', 'personal.f_contar_personal', 'activos', 'PERSONAL', 74, 39],
  ['Próximas actividades', 'Actividades del plan pastoral de los próximos 30 días', '/pastoral', 'flag', 'pastoral.f_contar_proximas', 'en 30 días', 'PASTORAL', 78, 40],
  ['Página web', 'Fotos, galerías, avisos y pedidos en línea', '/parroquia/pagina', 'language', null, null, null, 21, 41],
];
const DEF = (esquema) => `STABLE SECURITY DEFINER SET search_path = pg_catalog, ${esquema}, parroquia, workflow, parametricas`;
const CONTADORES = `
    CREATE FUNCTION parroquia.f_contar_clero() RETURNS integer LANGUAGE sql ${DEF('parroquia')} AS $$
      SELECT count(*)::integer FROM parroquia.clero WHERE id_parroquia = workflow.f_ctx_parroquia() AND estado = 'ACTIVO' $$;
    CREATE FUNCTION parroquia.f_contar_templos() RETURNS integer LANGUAGE sql ${DEF('parroquia')} AS $$
      SELECT count(*)::integer FROM parroquia.templos WHERE id_parroquia = workflow.f_ctx_parroquia() AND estado = 'ACTIVO' $$;
    CREATE FUNCTION cobros.f_contar_cobros_hoy() RETURNS integer LANGUAGE sql ${DEF('cobros')} AS $$
      SELECT count(*)::integer FROM cobros.cobros WHERE id_parroquia = workflow.f_ctx_parroquia() AND estado = 'REGISTRADO'
         AND (fecha AT TIME ZONE 'America/La_Paz')::date = (now() AT TIME ZONE 'America/La_Paz')::date $$;
    CREATE FUNCTION grupos.f_contar_grupos() RETURNS integer LANGUAGE sql ${DEF('grupos')} AS $$
      SELECT count(*)::integer FROM grupos.grupos WHERE id_parroquia = workflow.f_ctx_parroquia() AND estado = 'ACTIVO' $$;
    CREATE FUNCTION bienes.f_contar_mejoras_pendientes() RETURNS integer LANGUAGE sql ${DEF('bienes')} AS $$
      SELECT count(*)::integer FROM bienes.mejoras WHERE id_parroquia = workflow.f_ctx_parroquia() AND estado IN ('IDENTIFICADA', 'COTIZADA', 'APROBADA', 'EN_EJECUCION') $$;
    CREATE FUNCTION personal.f_contar_personal() RETURNS integer LANGUAGE sql ${DEF('personal')} AS $$
      SELECT count(*)::integer FROM personal.personal WHERE id_parroquia = workflow.f_ctx_parroquia() AND estado = 'ACTIVO' $$;
    CREATE FUNCTION pastoral.f_contar_proximas() RETURNS integer LANGUAGE sql ${DEF('pastoral')} AS $$
      SELECT count(*)::integer FROM pastoral.actividades WHERE id_parroquia = workflow.f_ctx_parroquia() AND estado = 'PLANIFICADA'
         AND fecha BETWEEN current_date AND current_date + 30 $$;`;
const SIN_CONTADORES = `DROP FUNCTION parroquia.f_contar_clero(), parroquia.f_contar_templos(), cobros.f_contar_cobros_hoy(), grupos.f_contar_grupos(),
      bienes.f_contar_mejoras_pendientes(), personal.f_contar_personal(), pastoral.f_contar_proximas();`;

// ---------------------------------------------------------------- parches de cobros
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
const PARCHES = [
  ['cobros.f_base(text,integer)', [[
    `        concepto := 'Certificado de ' || lower(r.nombre); detalle := r.solicitante;
      END IF;`,
    `        concepto := 'Certificado de ' || lower(r.nombre); detalle := r.solicitante;
      ELSIF p_origen = 'SERVICIO' THEN
        SELECT s.estado, s.cantidad, c.nombre, c.codigo, s.detalle, CASE WHEN pe.id_persona IS NOT NULL THEN comun.f_nombre(pe) END AS persona INTO r
          FROM cobros.servicios s JOIN parametricas.par_clasificador c ON c.id_clasificador = s.concepto
          LEFT JOIN comun.personas pe ON pe.id_persona = s.id_persona
         WHERE s.id_servicio = p_id AND s.id_parroquia = v_p;
        IF NOT FOUND THEN RETURN; END IF;
        existe := true; vigente := r.estado <> 'ANULADO'; monto := parroquia.f_arancel(r.codigo) * r.cantidad;
        concepto := r.nombre || CASE WHEN r.cantidad > 1 THEN ' (' || r.cantidad || ')' ELSE '' END; detalle := NULLIF(concat_ws(' · ', r.persona, r.detalle), '');
      END IF;`]]],
  ['cobros.f_sincronizar(text,integer)', [[
    `      ELSE
        UPDATE sacramentos.certificados`,
    `      ELSIF p_origen = 'SERVICIO' THEN
        UPDATE cobros.servicios SET monto = v_monto, pagado = v_pagado, recibo = v_recibo WHERE id_servicio = p_id;
      ELSE
        UPDATE sacramentos.certificados`]]],
  ['cobros.p_gestion_cobro(text,boolean,text,integer,integer)', [[`'^(SACRAMENTO|INTENCION|CERTIFICADO):[0-9]+$'`, `'^(SACRAMENTO|INTENCION|CERTIFICADO|SERVICIO):[0-9]+$'`]]],
  // La suscripción ahora está en Configuración.
  ['empresa.f_mensaje_limite(integer,character varying)', [['ampliarlo en Mi parroquia > Suscripción', 'ampliarlo en Configuración > Suscripción']]],
  ['empresa.f_bloqueo_escritura(character varying)', [['renovarla en Mi parroquia > Suscripción', 'renovarla en Configuración > Suscripción']]],
];

const TRANS_ARANCEL = [['CREAR_CONCEPTO', 'Nuevo concepto', 'add'], ['EDITAR_CONCEPTO', 'Editar concepto', 'edit'], ['QUITAR_CONCEPTO', 'Quitar concepto', 'delete']];

export const up = (pgm) => {
  // -------------------------------------------------------------- menú por módulos
  pgm.sql(`
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden, modulo_comercial) VALUES
      ${GRUPOS.map(([nro, nombre, icono, orden, modulo, mc, padre]) => `(${nro}, ${q(modulo)}, ${padre ?? 'NULL'}, ${q(nombre)}, NULL, ${q(icono)}, ${orden}, ${q(mc)})`).join(',\n      ')},
      (${DUPLICADOS}, 'PERSONAS', 201, 'Posibles duplicados', '/feligreses/duplicados', 'join', 2, NULL);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) SELECT rol, ${DUPLICADOS} FROM workflow.wf_roles_menu WHERE nro_menu = 20;
    ${MOVIDOS.map(([nro, padre, orden]) => `UPDATE workflow.wf_menus SET nro_menu_padre = ${padre}, orden = ${orden} WHERE nro_menu = ${nro};`).join('\n    ')}
    ${CAMBIADOS.map(([nro, nombre, icono, orden]) => `UPDATE workflow.wf_menus SET nombre = ${q(nombre)}, icono = ${q(icono)}, orden = ${orden} WHERE nro_menu = ${nro};`).join('\n    ')}
    UPDATE workflow.wf_menus SET estado_wf = 'INACTIVO' WHERE nro_menu IN (${RETIRADOS.join(', ')});
    -- En un movimiento, los feligreses se llaman personas.
    UPDATE workflow.wf_menus SET nombre_movimiento = (SELECT nombre_movimiento FROM workflow.wf_menus WHERE nro_menu = 20) WHERE nro_menu = 201;
  `);

  // -------------------------------------------------------------- accesos directos de cada módulo
  pgm.sql(CONTADORES);
  ACCESOS.forEach(([titulo, desc, ruta, icono, contador, etiqueta, mc, menu, orden]) => pgm.sql(`
    WITH a AS (
      INSERT INTO workflow.wf_accesos_directos (modulo, titulo, descripcion, ruta, icono, funcion_contador, etiqueta_contador, orden, modulo_comercial)
      SELECT m.modulo, ${q(titulo)}, ${q(desc)}, ${q(ruta)}, ${q(icono)}, ${q(contador)}, ${q(etiqueta)}, ${orden}, ${q(mc)} FROM workflow.wf_menus m WHERE m.nro_menu = ${menu}
      RETURNING id_acceso)
    INSERT INTO workflow.wf_roles_accesos (rol, id_acceso) SELECT rm.rol, a.id_acceso FROM a, workflow.wf_roles_menu rm WHERE rm.nro_menu = ${menu};`));

  // -------------------------------------------------------------- conceptos propios y cobro de otros servicios
  pgm.sql(String.raw`
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES
      ${TRANS_ARANCEL.map(([t, d, i], k) => `('ARANCELES_PARROQUIA', ${q(t)}, ${q(d)}, ${q(i)}, ${10 + k})`).join(', ')};
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES
      ${TRANS_ARANCEL.map(([t]) => `('ARANCELES_PARROQUIA', 'ACTIVO', ${q(t)}, 'ACTIVO')`).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES
      ${TRANS_ARANCEL.map(([t]) => `('PARROQUIA_SEGURIDAD', 'ARANCELES_PARROQUIA', ${q(t)})`).join(', ')};

    -- Conceptos que se cobran solos: los propios de la parroquia y los de la escala que no usa ningún sacramento, intención
    -- ni certificado. Con su monto en la parroquia.
    CREATE FUNCTION cobros.f_conceptos_servicio() RETURNS TABLE (id integer, codigo varchar, nombre varchar, descripcion text, monto numeric, propio boolean)
    LANGUAGE sql STABLE ${DEF_COBROS} AS $$
      WITH ligados AS (
        SELECT DISTINCT e.value AS codigo FROM parametricas.par_clasificador h, jsonb_each_text(h.atributos) e
         WHERE e.key LIKE 'concepto%' OR e.key = 'tope_concepto')
      SELECT c.id_clasificador, c.codigo, c.nombre, c.descripcion, a.monto, c.id_parroquia IS NOT NULL
        FROM parametricas.par_clasificador g JOIN parametricas.par_clasificador c ON c.id_padre = g.id_clasificador AND c.estado = 'ACTIVO'
        LEFT JOIN parroquia.aranceles a ON a.concepto = c.id_clasificador AND a.id_parroquia = workflow.f_ctx_parroquia()
       WHERE g.codigo = 'CONCEPTO_ARANCEL' AND g.id_padre IS NULL
         AND (c.id_parroquia = workflow.f_ctx_parroquia() OR (c.id_parroquia IS NULL AND c.codigo NOT IN (SELECT codigo FROM ligados)))
       ORDER BY c.id_parroquia IS NULL, c.orden, c.nombre
    $$;

    -- Conceptos propios de la parroquia, para Configuración › Aranceles.
    CREATE FUNCTION parroquia.f_conceptos_propios() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, parroquia, workflow, parametricas AS $$
      SELECT jsonb_build_object(
        'puede', workflow.f_obtener_siguiente_estado('ACTIVO', 'CREAR_CONCEPTO', 'ARANCELES_PARROQUIA') IS NOT NULL,
        'conceptos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_clasificador, 'nombre', c.nombre, 'descripcion', c.descripcion, 'monto', a.monto) ORDER BY c.orden, c.nombre), '[]'::jsonb)
                        FROM parametricas.par_clasificador g JOIN parametricas.par_clasificador c ON c.id_padre = g.id_clasificador AND c.estado = 'ACTIVO'
                        LEFT JOIN parroquia.aranceles a ON a.concepto = c.id_clasificador AND a.id_parroquia = c.id_parroquia
                       WHERE g.codigo = 'CONCEPTO_ARANCEL' AND g.id_padre IS NULL AND c.id_parroquia = workflow.f_ctx_parroquia()))
    $$;

    CREATE PROCEDURE parroquia.p_gestion_concepto_propio(${SALIDA}
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, parroquia, workflow, parametricas AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      v_grupo integer := (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo = 'CONCEPTO_ARANCEL' AND id_padre IS NULL);
      v_nombre text := btrim(regexp_replace(COALESCE(j ->> 'nombre', ''), '\s+', ' ', 'g'));
      v_desc text := NULLIF(btrim(COALESCE(j ->> 'descripcion', '')), '');
      v_monto numeric;
      c parametricas.par_clasificador%ROWTYPE;
    BEGIN
      IF v_p IS NULL OR workflow.f_obtener_siguiente_estado('ACTIVO', v_tr, 'ARANCELES_PARROQUIA') IS NULL OR v_tr NOT IN ('CREAR_CONCEPTO', 'EDITAR_CONCEPTO', 'QUITAR_CONCEPTO') THEN
        notificacion := 'Sólo el párroco puede definir los aranceles'; RETURN;
      END IF;
      IF v_tr <> 'CREAR_CONCEPTO' THEN
        SELECT * INTO c FROM parametricas.par_clasificador WHERE id_clasificador = NULLIF(j ->> 'id', '')::integer AND id_padre = v_grupo AND id_parroquia = v_p AND estado = 'ACTIVO' FOR UPDATE;
        IF c.id_clasificador IS NULL THEN notificacion := 'El concepto no existe'; RETURN; END IF;
      END IF;
      IF v_tr = 'QUITAR_CONCEPTO' THEN
        IF EXISTS (SELECT 1 FROM cobros.servicios s WHERE s.concepto = c.id_clasificador AND s.estado = 'REGISTRADO' AND NOT s.pagado) THEN
          notificacion := 'Hay servicios de este concepto por cobrar: cóbrelos o anúlelos antes de quitarlo'; RETURN;
        END IF;
        UPDATE parametricas.par_clasificador SET estado = 'INACTIVO', transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_clasificador = c.id_clasificador;
        datoadicional := c.id_clasificador; correcto := true; codigoresultado := 200; notificacion := 'Concepto quitado: lo ya cobrado se conserva'; RETURN;
      END IF;
      IF length(v_nombre) NOT BETWEEN 3 AND 120 THEN notificacion := 'Indique el nombre del concepto (de 3 a 120 letras)'; RETURN; END IF;
      IF length(COALESCE(v_desc, '')) > 300 THEN notificacion := 'La descripción puede tener hasta 300 letras'; RETURN; END IF;
      IF COALESCE(j ->> 'monto', '') !~ '^[0-9]{1,7}([.][0-9]{1,2})?$' THEN notificacion := 'Indique un monto válido (0 si no se cobra)'; RETURN; END IF;
      v_monto := (j ->> 'monto')::numeric;
      IF EXISTS (SELECT 1 FROM parametricas.par_clasificador x WHERE x.id_padre = v_grupo AND x.estado = 'ACTIVO' AND (x.id_parroquia IS NULL OR x.id_parroquia = v_p)
                    AND lower(x.nombre) = lower(v_nombre) AND x.id_clasificador IS DISTINCT FROM c.id_clasificador) THEN
        notificacion := 'Ya hay un concepto con ese nombre'; RETURN;
      END IF;
      IF c.id_clasificador IS NULL THEN
        INSERT INTO parametricas.par_clasificador (id_padre, id_parroquia, codigo, nombre, descripcion, orden, atributos, transaccion, id_creado_por)
        VALUES (v_grupo, v_p, 'P' || v_p || '_' || (SELECT count(*) + 1 FROM parametricas.par_clasificador WHERE id_padre = v_grupo AND id_parroquia = v_p),
                v_nombre, v_desc, 900, '{"servicio": true}'::jsonb, v_tr, workflow.f_ctx_usuario())
        RETURNING * INTO c;
      ELSE
        UPDATE parametricas.par_clasificador SET nombre = v_nombre, descripcion = v_desc, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_clasificador = c.id_clasificador;
      END IF;
      INSERT INTO parroquia.aranceles (id_parroquia, concepto, monto, propio, id_modificado_por) VALUES (v_p, c.id_clasificador, v_monto, true, workflow.f_ctx_usuario())
      ON CONFLICT (id_parroquia, concepto) DO UPDATE SET monto = EXCLUDED.monto, propio = true, id_modificado_por = EXCLUDED.id_modificado_por, fecha_modificado = now();
      datoadicional := c.id_clasificador; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'CREAR_CONCEPTO' THEN 'Concepto creado: ya se puede cobrar en Contabilidad › Cobros' ELSE 'Concepto guardado' END;
    END $procedure$;

    -- Otros servicios que se cobran.
    CREATE TABLE cobros.servicios (
      id_servicio integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      concepto integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      cantidad integer NOT NULL DEFAULT 1 CHECK (cantidad BETWEEN 1 AND 100),
      id_persona integer REFERENCES comun.personas (id_persona),
      detalle varchar(300),
      monto numeric(10, 2),
      pagado boolean NOT NULL DEFAULT false,
      recibo varchar(40),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz
    );
    CREATE INDEX ix_servicios_parroquia ON cobros.servicios (id_parroquia, fecha_creado DESC);
    REVOKE ALL ON cobros.servicios FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON cobros.servicios FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_servicio');

    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES ('SERVICIOS_COBRO', 'COBROS', 'cobros', 'servicios', 'Otros servicios que cobra la parroquia');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES
      ('SERVICIOS_COBRO', 'INICIAL', 'Inicio del registro', 'neutro', 0), ('SERVICIOS_COBRO', 'REGISTRADO', 'Registrado', 'exito', 1), ('SERVICIOS_COBRO', 'ANULADO', 'Anulado', 'neutro', 2);
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES
      ('SERVICIOS_COBRO', 'REGISTRAR_SERVICIO', 'Cobrar otro servicio', 'add_card', 1), ('SERVICIOS_COBRO', 'ANULAR_SERVICIO', 'Anular', 'block', 2);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES
      ('SERVICIOS_COBRO', 'INICIAL', 'REGISTRAR_SERVICIO', 'REGISTRADO'), ('SERVICIOS_COBRO', 'REGISTRADO', 'ANULAR_SERVICIO', 'ANULADO');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES
      ('COBROS_GESTION', 'SERVICIOS_COBRO', 'REGISTRAR_SERVICIO'), ('COBROS_GESTION', 'SERVICIOS_COBRO', 'ANULAR_SERVICIO');

    ALTER TABLE cobros.cobros DROP CONSTRAINT cobros_origen_check, ADD CONSTRAINT cobros_origen_check CHECK (origen IN ('SACRAMENTO', 'INTENCION', 'CERTIFICADO', 'SERVICIO'));
    ALTER TABLE cobros.ajustes DROP CONSTRAINT ajustes_origen_check, ADD CONSTRAINT ajustes_origen_check CHECK (origen IN ('SACRAMENTO', 'INTENCION', 'CERTIFICADO', 'SERVICIO'));

    CREATE PROCEDURE cobros.p_gestion_servicio(${SALIDA}
    LANGUAGE plpgsql ${DEF_COBROS} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      s cobros.servicios%ROWTYPE;
      v_sig varchar;
      v_concepto integer := NULLIF(j ->> 'concepto', '')::integer;
      v_cantidad integer;
      v_persona integer := NULLIF(j ->> 'id_persona', '')::integer;
      v_detalle text := NULLIF(btrim(COALESCE(j ->> 'detalle', '')), '');
      k record;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO s FROM cobros.servicios WHERE id_servicio = NULLIF(j ->> 'id', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(s.estado, 'INICIAL'), v_tr, 'SERVICIOS_COBRO');
      IF v_sig IS NULL OR (s.id_servicio IS NULL) <> (v_tr = 'REGISTRAR_SERVICIO') THEN ${DENEGADO} END IF;
      IF v_tr = 'ANULAR_SERVICIO' THEN
        IF cobros.f_tiene_cobro('SERVICIO', s.id_servicio) THEN notificacion := 'Este servicio ya se cobró: corrija el cobro desde Cobros'; RETURN; END IF;
        UPDATE cobros.servicios SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_servicio = s.id_servicio;
        datoadicional := s.id_servicio; correcto := true; codigoresultado := 200; notificacion := 'Servicio anulado'; RETURN;
      END IF;
      SELECT * INTO k FROM cobros.f_conceptos_servicio() x WHERE x.id = v_concepto;
      IF NOT FOUND THEN notificacion := 'Elija el concepto'; RETURN; END IF;
      IF k.monto IS NULL THEN notificacion := 'Ese concepto no tiene monto: defínalo en Configuración › Aranceles'; RETURN; END IF;
      IF k.monto = 0 THEN notificacion := 'Según los aranceles ese concepto no se cobra'; RETURN; END IF;
      IF COALESCE(j ->> 'cantidad', '1') !~ '^[0-9]{1,3}$' OR (COALESCE(j ->> 'cantidad', '1'))::integer NOT BETWEEN 1 AND 100 THEN notificacion := 'La cantidad va de 1 a 100'; RETURN; END IF;
      v_cantidad := COALESCE(NULLIF(j ->> 'cantidad', ''), '1')::integer;
      IF v_persona IS NOT NULL AND NOT EXISTS (SELECT 1 FROM comun.personas WHERE id_persona = v_persona) THEN notificacion := 'Elija a la persona de Feligreses'; RETURN; END IF;
      IF length(COALESCE(v_detalle, '')) > 300 THEN notificacion := 'El detalle puede tener hasta 300 letras'; RETURN; END IF;
      IF v_persona IS NULL AND v_detalle IS NULL THEN notificacion := 'Elija a la persona o escriba el detalle del servicio'; RETURN; END IF;
      INSERT INTO cobros.servicios (id_parroquia, concepto, cantidad, id_persona, detalle, monto, estado, transaccion, id_creado_por)
      VALUES (v_p, v_concepto, v_cantidad, v_persona, v_detalle, k.monto * v_cantidad, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING id_servicio INTO datoadicional;
      correcto := true; codigoresultado := 200; notificacion := 'Servicio registrado: ahora cóbrelo';
    END $procedure$;

    CREATE FUNCTION cobros.f_listar_servicios() RETURNS jsonb
    LANGUAGE sql STABLE ${DEF_COBROS} AS $$
      SELECT jsonb_build_object(
        'conceptos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre,
                         'descripcion', concat_ws(' · ', CASE WHEN c.monto IS NULL THEN 'sin monto' ELSE 'Bs ' || to_char(c.monto, 'FM999G990D00') END, CASE WHEN c.propio THEN 'propio de la parroquia' END),
                         'monto', c.monto, 'inactivo', c.monto IS NULL OR c.monto = 0)), '[]'::jsonb) FROM cobros.f_conceptos_servicio() c),
        'nuevo', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('SERVICIOS_COBRO', 'INICIAL') a),
        'servicios', (SELECT COALESCE(jsonb_agg(x.fila ORDER BY x.fecha DESC), '[]'::jsonb) FROM (
                        SELECT s.fecha_creado AS fecha, jsonb_build_object('id', s.id_servicio, 'concepto', b.concepto, 'detalle', b.detalle, 'monto', s.monto,
                                 'pagado', s.pagado, 'recibo', s.recibo, 'fecha', s.fecha_creado, 'estado', s.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
                                 'acciones', CASE WHEN s.pagado THEN '[]'::jsonb ELSE (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('SERVICIOS_COBRO', s.estado) a) END) AS fila
                          FROM cobros.servicios s CROSS JOIN LATERAL cobros.f_base('SERVICIO', s.id_servicio) b
                          JOIN workflow.wf_estados e ON e.tabla = 'SERVICIOS_COBRO' AND e.estado = s.estado
                         WHERE s.id_parroquia = workflow.f_ctx_parroquia() AND (NOT s.pagado AND s.estado = 'REGISTRADO' OR s.fecha_creado > now() - interval '30 days')
                         ORDER BY s.fecha_creado DESC LIMIT 100) x))
    $$;
  `);
  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
};

export const down = (pgm) => {
  [...PARCHES].reverse().forEach(([firma, pares]) => pgm.sql(parche(firma, inverso(pares))));
  pgm.sql(String.raw`
    DROP FUNCTION cobros.f_listar_servicios();
    DROP PROCEDURE cobros.p_gestion_servicio(text, boolean, text, integer, integer);
    DELETE FROM cobros.cobros WHERE origen = 'SERVICIO';
    DELETE FROM cobros.ajustes WHERE origen = 'SERVICIO';
    ALTER TABLE cobros.cobros DROP CONSTRAINT cobros_origen_check, ADD CONSTRAINT cobros_origen_check CHECK (origen IN ('SACRAMENTO', 'INTENCION', 'CERTIFICADO'));
    ALTER TABLE cobros.ajustes DROP CONSTRAINT ajustes_origen_check, ADD CONSTRAINT ajustes_origen_check CHECK (origen IN ('SACRAMENTO', 'INTENCION', 'CERTIFICADO'));
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla = 'SERVICIOS_COBRO';
    DELETE FROM workflow.wf_transiciones WHERE tabla = 'SERVICIOS_COBRO';
    DELETE FROM workflow.wf_transacciones WHERE tabla = 'SERVICIOS_COBRO';
    DELETE FROM workflow.wf_estados WHERE tabla = 'SERVICIOS_COBRO';
    DELETE FROM workflow.wf_tablas WHERE tabla = 'SERVICIOS_COBRO';
    DROP TABLE cobros.servicios;
    DROP PROCEDURE parroquia.p_gestion_concepto_propio(text, boolean, text, integer, integer);
    DROP FUNCTION parroquia.f_conceptos_propios(), cobros.f_conceptos_servicio();
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla = 'ARANCELES_PARROQUIA' AND transaccion IN (${TRANS_ARANCEL.map(([t]) => q(t)).join(', ')});
    DELETE FROM workflow.wf_transiciones WHERE tabla = 'ARANCELES_PARROQUIA' AND transaccion IN (${TRANS_ARANCEL.map(([t]) => q(t)).join(', ')});
    DELETE FROM workflow.wf_transacciones WHERE tabla = 'ARANCELES_PARROQUIA' AND transaccion IN (${TRANS_ARANCEL.map(([t]) => q(t)).join(', ')});

    DELETE FROM workflow.wf_roles_accesos WHERE id_acceso IN (SELECT id_acceso FROM workflow.wf_accesos_directos WHERE (ruta, titulo) IN (${ACCESOS.map(([t, , r]) => `(${q(r)}, ${q(t)})`).join(', ')}));
    DELETE FROM workflow.wf_accesos_directos WHERE (ruta, titulo) IN (${ACCESOS.map(([t, , r]) => `(${q(r)}, ${q(t)})`).join(', ')});
    ${SIN_CONTADORES}

    UPDATE workflow.wf_menus SET estado_wf = 'ACTIVO' WHERE nro_menu IN (${RETIRADOS.join(', ')});
    ${CAMBIADOS.map(([nro, , , , nombre, icono, orden]) => `UPDATE workflow.wf_menus SET nombre = ${q(nombre)}, icono = ${q(icono)}, orden = ${orden} WHERE nro_menu = ${nro};`).join('\n    ')}
    ${MOVIDOS.map(([nro, , , padre, orden]) => `UPDATE workflow.wf_menus SET nro_menu_padre = ${padre ?? 'NULL'}, orden = ${orden} WHERE nro_menu = ${nro};`).join('\n    ')}
    DELETE FROM workflow.wf_barra_usuario WHERE nro_menu IN (${DUPLICADOS}) OR area IN (${GRUPOS.map(([nro]) => nro).join(', ')});
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu = ${DUPLICADOS};
    DELETE FROM workflow.wf_menus WHERE nro_menu = ${DUPLICADOS};
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (${GRUPOS.filter((g) => g[6]).map(([nro]) => nro).join(', ')});
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (${GRUPOS.filter((g) => !g[6]).map(([nro]) => nro).join(', ')});
  `);
};
