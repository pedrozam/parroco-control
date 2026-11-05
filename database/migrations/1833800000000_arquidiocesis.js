// Reportes a la arquidiócesis (módulo 3.7 del plan base).
//
// Colectas especiales: el párroco o la secretaría crea una campaña (tipo y fechas). Al registrar la colecta de una misa
// de esas fechas se elige si va a la campaña; el dinero entra a la caja de quien la registra y queda reservado. Al
// entregarla, quien administra la contabilidad registra la salida desde una o varias cajas o cuentas.
//
// Estipendio mensual: un monto fijo que el párroco configura desde un mes (hasta 12 meses atrás). Cada mes queda
// pendiente hasta que se paga, también en partes; un mes con pagos no cambia de monto.
//
// Reportes: estadística de sacramentos, listas de matrimonios, bautizos y confirmaciones, colectas especiales y
// estipendio. Período igual que los reportes contables: sin fechas futuras ni límite hacia atrás.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, arquidiocesis, contabilidad, misas, sacramentos, comun, parroquia, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const AUD = `id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz`;
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;

const TIPOS_COLECTA = [
  ['OBOLO', 'Óbolo de San Pedro'], ['SEMINARIO', 'Seminario'], ['MISIONES', 'Misiones (DOMUND)'],
  ['TIERRA_SANTA', 'Tierra Santa'], ['CARITAS', 'Cáritas y Cuaresma'], ['OTRA', 'Otra'],
];
const CATEGORIAS = [
  ['INGRESO', 'COLECTAS_ARQUIDIOCESIS', 'Colectas para la arquidiócesis'],
  ['GASTO', 'ENTREGAS_ARQUIDIOCESIS', 'Entregas de colectas a la arquidiócesis'],
  ['GASTO', 'ESTIPENDIO_ARQUIDIOCESIS', 'Estipendio a la arquidiócesis'],
];
// tabla: [nombre_tabla, descripción, estados, transacciones [transacción, descripción, ícono, [[de, a]], rol]]
const TABLAS = {
  CAMPANAS_ARQUIDIOCESIS: ['campanas', 'Colectas especiales para la arquidiócesis', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVA', 'Vigente', 'exito'], ['ANULADA', 'Anulada', 'peligro']], [
    ['CREAR_CAMPANA', 'Crear colecta especial', 'add', [['INICIAL', 'ACTIVA']], 'ARQUIDIOCESIS_CAMPANAS'],
    ['EDITAR_CAMPANA', 'Guardar cambios', 'edit', [['ACTIVA', 'ACTIVA']], 'ARQUIDIOCESIS_CAMPANAS'],
    ['ANULAR_CAMPANA', 'Anular', 'block', [['ACTIVA', 'ANULADA']], 'ARQUIDIOCESIS_CAMPANAS'],
  ]],
  ENTREGAS_ARQUIDIOCESIS: ['entregas', 'Entregas y pagos a la arquidiócesis', [['INICIAL', 'Inicio del registro', 'neutro'], ['REGISTRADA', 'Registrada', 'exito'], ['ANULADA', 'Anulada', 'peligro']], [
    ['REGISTRAR_ENTREGA', 'Registrar entrega', 'outbox', [['INICIAL', 'REGISTRADA']], 'CONTABILIDAD_ADMIN'],
    ['ANULAR_ENTREGA', 'Anular', 'block', [['REGISTRADA', 'ANULADA']], 'CONTABILIDAD_ADMIN'],
  ]],
  ESTIPENDIO_ARQUIDIOCESIS: ['estipendio_montos', 'Monto del estipendio mensual a la arquidiócesis', [['INICIAL', 'Inicio del registro', 'neutro'], ['VIGENTE', 'Vigente', 'exito']], [
    ['FIJAR_ESTIPENDIO', 'Fijar monto', 'edit', [['INICIAL', 'VIGENTE'], ['VIGENTE', 'VIGENTE']], 'CONTABILIDAD_ADMIN'],
  ]],
};

// Parches sobre definiciones vigentes (ver 1833700000000).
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

const MISA = 'misas.p_gestion_misa(text,boolean,text,integer,integer)';
const misa = [
  [`      v_lugar text;
    BEGIN`, `      v_lugar text;
      v_campana integer := NULLIF(j ->> 'id_campana', '')::integer;
      v_monto numeric;
      v_queda numeric;
    BEGIN`],
  [`        IF NULLIF(j ->> 'colecta', '') IS NULL OR (j ->> 'colecta')::numeric < 0 THEN notificacion := 'Indique el monto de la colecta'; RETURN; END IF;`,
    `        IF NULLIF(j ->> 'colecta', '') IS NULL OR (j ->> 'colecta')::numeric < 0 THEN notificacion := 'Indique el monto de la colecta'; RETURN; END IF;
        v_monto := round((j ->> 'colecta')::numeric, 2);
        IF v_campana IS DISTINCT FROM m.id_campana AND v_campana IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM arquidiocesis.campanas c WHERE c.id_campana = v_campana AND c.id_parroquia = v_p AND c.estado = 'ACTIVA' AND m.fecha BETWEEN c.desde AND c.hasta) THEN
          notificacion := 'Elija una colecta especial vigente en la fecha de la misa'; RETURN;
        END IF;
        -- Lo ya entregado a la arquidiócesis debe seguir respaldado por lo recaudado.
        v_queda := arquidiocesis.f_recaudado(m.id_campana) - COALESCE(m.colecta, 0) + CASE WHEN v_campana = m.id_campana THEN v_monto ELSE 0 END;
        IF m.id_campana IS NOT NULL AND v_queda < arquidiocesis.f_entregado(m.id_campana) THEN
          notificacion := 'Esa colecta ya se entregó a la arquidiócesis: lo recaudado no puede quedar por debajo de lo entregado'; RETURN;
        END IF;`],
  [`UPDATE misas.misas SET colecta = round((j ->> 'colecta')::numeric, 2), transaccion = v_tr,`,
    `UPDATE misas.misas SET colecta = round((j ->> 'colecta')::numeric, 2), id_campana = v_campana, transaccion = v_tr,`],
];

const COLECTA = 'contabilidad.f_mov_colecta(integer,numeric)';
const colecta = [
  [`SELECT x.id_parroquia, x.fecha, x.hora INTO m`, `SELECT x.id_parroquia, x.fecha, x.hora, x.id_campana INTO m`],
  [`'INGRESO', 'COLECTAS',`, `'INGRESO', CASE WHEN m.id_campana IS NULL THEN 'COLECTAS' ELSE 'COLECTAS_ARQUIDIOCESIS' END,`],
  [`to_char(m.hora, 'HH24:MI')));`, `to_char(m.hora, 'HH24:MI')) || CASE WHEN m.id_campana IS NOT NULL THEN ', para la arquidiócesis' ELSE '' END);`],
];

const DETALLE_MISA = 'misas.f_detalle(integer)';
const detalleMisa = [[`'colecta', m.colecta, 'notas', m.notas,`,
  `'colecta', m.colecta, 'notas', m.notas, 'id_campana', m.id_campana, 'campanas', arquidiocesis.f_campanas_de_fecha(m.id_parroquia, m.fecha, m.id_campana),`]];

const REINICIO = 'contabilidad.p_gestion_reinicio(text,boolean,text,integer,integer)';
const reinicio = [[`m.origen IN ('COBRO', 'COLECTA', 'PAGO_CLERO')`, `m.origen IN ('COBRO', 'COLECTA', 'PAGO_CLERO', 'ENTREGA_ARQ')`]];

const PARCHES = [[MISA, misa], [COLECTA, colecta], [DETALLE_MISA, detalleMisa], [REINICIO, reinicio]];

// Filas de una lista de sacramentos celebrados de un tipo en el período.
const participantes = (roles) => `(SELECT string_agg(parroquia.f_descifrar(x.nombre_cif, s.version_clave, s.id_parroquia), ', ' ORDER BY r.orden, x.id_participante)
           FROM sacramentos.participantes x JOIN parametricas.par_clasificador r ON r.id_clasificador = x.rol
          WHERE x.id_sacramento = s.id_sacramento AND r.codigo IN (${roles.map(q).join(', ')}))`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    CREATE SCHEMA arquidiocesis;
    GRANT USAGE ON SCHEMA arquidiocesis TO pc_app;

    INSERT INTO workflow.wf_modulos (modulo, nombre, descripcion, icono, orden) VALUES
      ('ARQUIDIOCESIS', 'Arquidiócesis', 'Colectas especiales, estipendio mensual y reportes para la arquidiócesis', 'account_balance', 7);
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES
      ('ARQUIDIOCESIS_CONSULTA', 'ARQUIDIOCESIS', 'Ve los reportes y las colectas para la arquidiócesis'),
      ('ARQUIDIOCESIS_CAMPANAS', 'ARQUIDIOCESIS', 'Crea las colectas especiales para la arquidiócesis');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado) VALUES
      ('PARROCO', 'ARQUIDIOCESIS_CONSULTA', true), ('PARROCO', 'ARQUIDIOCESIS_CAMPANAS', true),
      ('SECRETARIA', 'ARQUIDIOCESIS_CONSULTA', true), ('SECRETARIA', 'ARQUIDIOCESIS_CAMPANAS', true),
      ('CONTADOR', 'ARQUIDIOCESIS_CONSULTA', true);

    CREATE TABLE arquidiocesis.campanas (
      id_campana integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      descripcion varchar(200),
      desde date NOT NULL,
      hasta date NOT NULL,
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK (hasta >= desde)
    );
    CREATE INDEX ix_campanas_parroquia ON arquidiocesis.campanas (id_parroquia, desde DESC);

    CREATE TABLE arquidiocesis.estipendio_montos (
      id_monto integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      desde date NOT NULL CHECK (extract(day FROM desde) = 1),
      monto numeric(14, 2) NOT NULL CHECK (monto >= 0),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      UNIQUE (id_parroquia, desde)
    );

    CREATE TABLE arquidiocesis.entregas (
      id_entrega integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      concepto varchar(12) NOT NULL CHECK (concepto IN ('COLECTA', 'ESTIPENDIO')),
      id_campana integer REFERENCES arquidiocesis.campanas (id_campana),
      periodo date CHECK (extract(day FROM periodo) = 1),
      fecha date NOT NULL,
      id_cuenta integer NOT NULL REFERENCES contabilidad.cuentas (id_cuenta),
      id_medio integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      referencia varchar(80),
      monto numeric(14, 2) NOT NULL CHECK (monto > 0),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK ((concepto = 'COLECTA') = (id_campana IS NOT NULL)),
      CHECK ((concepto = 'ESTIPENDIO') = (periodo IS NOT NULL))
    );
    CREATE INDEX ix_entregas_campana ON arquidiocesis.entregas (id_campana) WHERE id_campana IS NOT NULL;
    CREATE INDEX ix_entregas_periodo ON arquidiocesis.entregas (id_parroquia, periodo) WHERE periodo IS NOT NULL;

    REVOKE ALL ON ALL TABLES IN SCHEMA arquidiocesis FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON arquidiocesis.campanas FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_campana');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON arquidiocesis.estipendio_montos FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_monto');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON arquidiocesis.entregas FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_entrega');

    ALTER TABLE misas.misas ADD COLUMN id_campana integer REFERENCES arquidiocesis.campanas (id_campana);
    CREATE INDEX ix_misas_campana ON misas.misas (id_campana) WHERE id_campana IS NOT NULL;

    ALTER TABLE contabilidad.movimientos DROP CONSTRAINT movimientos_origen_check,
      ADD CONSTRAINT movimientos_origen_check CHECK (origen IN ('MANUAL', 'COBRO', 'COLECTA', 'PAGO_CLERO', 'AJUSTE', 'ARQUEO', 'ENTREGA_ARQ'));

    INSERT INTO parametricas.par_clasificador (codigo, nombre, transaccion) VALUES ('TIPO_COLECTA_ESPECIAL', 'Tipos de colecta para la arquidiócesis', 'CREAR_CLASIFICADOR');
    ${TIPOS_COLECTA.map(([c, nm], i) => `INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, transaccion)
      SELECT id_clasificador, ${q(c)}, ${q(nm)}, ${i + 1}, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = 'TIPO_COLECTA_ESPECIAL' AND id_padre IS NULL;`).join('\n    ')}
    ${CATEGORIAS.map(([t, c, nm]) => `INSERT INTO contabilidad.categorias (tipo, codigo, nombre, estado, transaccion) VALUES (${q(t)}, ${q(c)}, ${q(nm)}, 'ACTIVA', 'CREAR_CATEGORIA');`).join('\n    ')}

    ${Object.entries(TABLAS).map(([tabla, [nt, desc, estados, transacciones]]) => [
    `INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES (${q(tabla)}, 'ARQUIDIOCESIS', 'arquidiocesis', ${q(nt)}, ${q(desc)});`,
    ...estados.map(([e, d, t], i) => `INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES (${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i});`),
    ...transacciones.flatMap(([tr, d, ic, trans, rol], i) => [
      `INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES (${q(tabla)}, ${q(tr)}, ${q(d)}, ${q(ic)}, ${i + 1});`,
      ...trans.map(([a, b]) => `INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES (${q(tabla)}, ${q(a)}, ${q(tr)}, ${q(b)});`),
      `INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES (${q(rol)}, ${q(tabla)}, ${q(tr)});`,
    ]),
  ].join('\n    ')).join('\n    ')}

    INSERT INTO workflow.wf_menus (nro_menu, modulo, nombre, icono, orden) VALUES (61, 'ARQUIDIOCESIS', 'Arquidiócesis', 'account_balance', 27);
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES
      (62, 'ARQUIDIOCESIS', 61, 'Reportes', '/arquidiocesis/reportes', 'summarize', 1),
      (63, 'ARQUIDIOCESIS', 61, 'Colectas especiales', '/arquidiocesis/colectas', 'volunteer_activism', 2),
      (64, 'ARQUIDIOCESIS', 61, 'Estipendio mensual', '/arquidiocesis/estipendio', 'event_repeat', 3);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES
      ('ARQUIDIOCESIS_CONSULTA', 62), ('ARQUIDIOCESIS_CONSULTA', 63), ('ARQUIDIOCESIS_CAMPANAS', 63), ('CONTABILIDAD_ADMIN', 63), ('CONTABILIDAD_ADMIN', 64);

    -- ---------------------------------------------------------------- utilidades
    CREATE FUNCTION arquidiocesis.f_ve() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(workflow.f_tiene_rol('ARQUIDIOCESIS_CONSULTA') OR workflow.f_tiene_rol('ARQUIDIOCESIS_CAMPANAS') OR workflow.f_tiene_rol('CONTABILIDAD_ADMIN'), false)
    $$;

    CREATE FUNCTION arquidiocesis.f_recaudado(p_campana integer) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(sum(m.colecta), 0) FROM misas.misas m WHERE m.id_campana = p_campana AND m.estado <> 'CANCELADA'
    $$;

    CREATE FUNCTION arquidiocesis.f_entregado(p_campana integer) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(sum(e.monto), 0) FROM arquidiocesis.entregas e WHERE e.id_campana = p_campana AND e.estado = 'REGISTRADA'
    $$;

    -- Monto que rige en un mes: el último fijado desde ese mes o antes.
    CREATE FUNCTION arquidiocesis.f_monto_mes(p_parroquia integer, p_mes date) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT x.monto FROM arquidiocesis.estipendio_montos x WHERE x.id_parroquia = p_parroquia AND x.desde <= p_mes ORDER BY x.desde DESC LIMIT 1
    $$;

    -- Meses del estipendio, desde el primero configurado hasta el actual.
    CREATE FUNCTION arquidiocesis.f_meses(p_parroquia integer)
    RETURNS TABLE (periodo date, monto numeric, pagado numeric, pendiente numeric)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH meses AS (
        SELECT g::date AS periodo FROM generate_series(
          (SELECT min(desde) FROM arquidiocesis.estipendio_montos WHERE id_parroquia = p_parroquia),
          date_trunc('month', contabilidad.f_hoy()), interval '1 month') g
      )
      SELECT m.periodo, arquidiocesis.f_monto_mes(p_parroquia, m.periodo), p.pagado,
             greatest(arquidiocesis.f_monto_mes(p_parroquia, m.periodo) - p.pagado, 0)
        FROM meses m
        CROSS JOIN LATERAL (SELECT COALESCE(sum(e.monto), 0) AS pagado FROM arquidiocesis.entregas e
                             WHERE e.id_parroquia = p_parroquia AND e.periodo = m.periodo AND e.estado = 'REGISTRADA') p
       ORDER BY m.periodo
    $$;

    CREATE FUNCTION arquidiocesis.f_entregas_json(p_campana integer, p_periodo date) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id_entrega', e.id_entrega, 'fecha', e.fecha, 'cuenta', c.nombre, 'medio', me.nombre, 'referencia', e.referencia,
               'monto', e.monto, 'periodo', e.periodo, 'numero', mv.numero, 'estado', e.estado, 'estado_descripcion', es.descripcion, 'estado_tono', es.tono, 'motivo', e.motivo,
               'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('ENTREGAS_ARQUIDIOCESIS', e.estado) a
                             WHERE NOT contabilidad.f_documento_reiniciado(e.id_parroquia, 'ENTREGA_ARQ', e.id_entrega)))
               ORDER BY e.fecha DESC, e.id_entrega DESC), '[]'::jsonb)
        FROM arquidiocesis.entregas e
        JOIN contabilidad.cuentas c ON c.id_cuenta = e.id_cuenta
        JOIN parametricas.par_clasificador me ON me.id_clasificador = e.id_medio
        JOIN workflow.wf_estados es ON es.tabla = 'ENTREGAS_ARQUIDIOCESIS' AND es.estado = e.estado
        LEFT JOIN contabilidad.movimientos mv ON mv.origen = 'ENTREGA_ARQ' AND mv.id_origen = e.id_entrega AND mv.estado = 'REGISTRADO'
       WHERE e.id_parroquia = workflow.f_ctx_parroquia()
         AND (e.id_campana = p_campana OR (p_campana IS NULL AND p_periodo IS NULL AND e.concepto = 'ESTIPENDIO') OR e.periodo = p_periodo)
    $$;

    -- ---------------------------------------------------------------- lecturas
    CREATE FUNCTION arquidiocesis.f_parametros() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('hoy', l.hoy, 'abierto_desde', l.abierto_desde,
        'campana_maxima', (l.hoy + interval '1 year')::date,
        'estipendio_desde_minimo', (date_trunc('month', l.hoy) - interval '12 months')::date,
        'estipendio_desde_maximo', (date_trunc('month', l.hoy) + interval '1 month')::date,
        'puede_campanas', workflow.f_tiene_rol('ARQUIDIOCESIS_CAMPANAS'),
        'puede_entregar', workflow.f_tiene_rol('CONTABILIDAD_ADMIN'),
        'puede_reportes', workflow.f_tiene_rol('ARQUIDIOCESIS_CONSULTA'),
        'primera_fecha', LEAST(l.hoy, (SELECT min(s.fecha_celebracion) FROM sacramentos.sacramentos s WHERE s.id_parroquia = workflow.f_ctx_parroquia() AND s.estado IN ('CELEBRADO', 'REGISTRADO'))),
        'tipos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre) ORDER BY c.orden), '[]'::jsonb) FROM parametricas.f_clasificador('TIPO_COLECTA_ESPECIAL') c),
        'cuentas', CASE WHEN workflow.f_tiene_rol('CONTABILIDAD_ADMIN') THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', v.id, 'nombre', v.nombre, 'descripcion', v.tipo_nombre || ' · Bs ' || to_char(v.saldo, 'FM999G999G990D00'), 'fecha_saldo', v.fecha_saldo)), '[]'::jsonb)
                      FROM contabilidad.f_cuentas_visibles() v WHERE v.estado = 'ACTIVA') ELSE '[]'::jsonb END,
        'medios', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', m.id, 'nombre', m.nombre, 'requiere_referencia', (m.atributos ->> 'requiere_referencia')::boolean) ORDER BY m.orden), '[]'::jsonb) FROM parametricas.f_clasificador('MEDIO_PAGO') m))
        FROM contabilidad.f_limites() l
       WHERE arquidiocesis.f_ve()
    $$;

    CREATE FUNCTION arquidiocesis.f_campanas()
    RETURNS TABLE (id_campana integer, tipo integer, tipo_nombre varchar, descripcion varchar, desde date, hasta date, misas bigint, recaudado numeric, entregado numeric,
                   pendiente numeric, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.id_campana, c.tipo, t.nombre, c.descripcion, c.desde, c.hasta,
             (SELECT count(*) FROM misas.misas m WHERE m.id_campana = c.id_campana AND m.estado <> 'CANCELADA'),
             arquidiocesis.f_recaudado(c.id_campana), arquidiocesis.f_entregado(c.id_campana),
             arquidiocesis.f_recaudado(c.id_campana) - arquidiocesis.f_entregado(c.id_campana),
             c.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CAMPANAS_ARQUIDIOCESIS', c.estado) a)
        FROM arquidiocesis.campanas c
        JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
        JOIN workflow.wf_estados e ON e.tabla = 'CAMPANAS_ARQUIDIOCESIS' AND e.estado = c.estado
       WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND arquidiocesis.f_ve()
       ORDER BY c.estado = 'ANULADA', c.desde DESC, c.id_campana DESC
    $$;

    CREATE FUNCTION arquidiocesis.f_campana(p_id integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT to_jsonb(c) || jsonb_build_object(
        'misas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id_misa', m.id_misa, 'fecha', m.fecha, 'hora', m.hora, 'lugar', CASE WHEN m.fuera_templo THEN m.direccion ELSE t.nombre END, 'colecta', m.colecta)
                    ORDER BY m.fecha, m.hora), '[]'::jsonb)
                    FROM misas.misas m LEFT JOIN parroquia.templos t ON t.id_templo = m.id_templo WHERE m.id_campana = c.id_campana AND m.estado <> 'CANCELADA'),
        'entregas', arquidiocesis.f_entregas_json(c.id_campana, NULL))
        FROM arquidiocesis.f_campanas() c WHERE c.id_campana = p_id
    $$;

    -- Colectas especiales que una misa puede elegir: las vigentes en su fecha y la que ya tiene.
    CREATE FUNCTION arquidiocesis.f_campanas_de_fecha(p_parroquia integer, p_fecha date, p_actual integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_campana, 'nombre', t.nombre || COALESCE(' · ' || c.descripcion, '')) ORDER BY c.desde), '[]'::jsonb)
        FROM arquidiocesis.campanas c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
       WHERE c.id_parroquia = p_parroquia AND ((c.estado = 'ACTIVA' AND p_fecha BETWEEN c.desde AND c.hasta) OR c.id_campana = p_actual)
    $$;

    CREATE FUNCTION arquidiocesis.f_estipendio() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'montos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('desde', x.desde, 'monto', x.monto) ORDER BY x.desde DESC), '[]'::jsonb)
                     FROM arquidiocesis.estipendio_montos x WHERE x.id_parroquia = workflow.f_ctx_parroquia()),
        'meses', (SELECT COALESCE(jsonb_agg(to_jsonb(m) ORDER BY m.periodo DESC), '[]'::jsonb) FROM arquidiocesis.f_meses(workflow.f_ctx_parroquia()) m),
        'adeudado', (SELECT COALESCE(sum(m.pendiente), 0) FROM arquidiocesis.f_meses(workflow.f_ctx_parroquia()) m),
        'ultimo_pagado', (SELECT max(e.periodo) FROM arquidiocesis.entregas e WHERE e.id_parroquia = workflow.f_ctx_parroquia() AND e.concepto = 'ESTIPENDIO' AND e.estado = 'REGISTRADA'),
        'entregas', arquidiocesis.f_entregas_json(NULL, NULL),
        'puede_fijar', workflow.f_obtener_siguiente_estado('VIGENTE', 'FIJAR_ESTIPENDIO', 'ESTIPENDIO_ARQUIDIOCESIS') IS NOT NULL)
       WHERE arquidiocesis.f_ve()
    $$;

    -- ---------------------------------------------------------------- colectas especiales
    CREATE PROCEDURE arquidiocesis.p_gestion_campana(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      c arquidiocesis.campanas%ROWTYPE;
      v_sig varchar;
      v_tipo integer := NULLIF(j ->> 'tipo', '')::integer;
      v_desde date := NULLIF(j ->> 'desde', '')::date;
      v_hasta date := NULLIF(j ->> 'hasta', '')::date;
      v_desc text := NULLIF(btrim(j ->> 'descripcion'), '');
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO c FROM arquidiocesis.campanas WHERE id_campana = NULLIF(j ->> 'id_campana', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(c.estado, 'INICIAL'), v_tr, 'CAMPANAS_ARQUIDIOCESIS');
      IF v_sig IS NULL OR (c.id_campana IS NULL AND v_tr <> 'CREAR_CAMPANA') THEN ${DENEGADO} END IF;

      IF v_tr = 'ANULAR_CAMPANA' THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM arquidiocesis.entregas WHERE id_campana = c.id_campana AND estado = 'REGISTRADA') THEN
          notificacion := 'Tiene entregas registradas: anúlelas antes'; RETURN;
        END IF;
        IF EXISTS (SELECT 1 FROM misas.misas WHERE id_campana = c.id_campana AND estado <> 'CANCELADA') THEN
          notificacion := 'Tiene colectas de misas: páselas a colecta ordinaria antes de anularla'; RETURN;
        END IF;
        UPDATE arquidiocesis.campanas SET estado = v_sig, transaccion = v_tr, motivo = left(btrim(j ->> 'motivo'), 300), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_campana = c.id_campana;
        correcto := true; codigoresultado := 200; datoadicional := c.id_campana; notificacion := 'Colecta especial anulada'; RETURN;
      END IF;

      IF NOT EXISTS (SELECT 1 FROM parametricas.f_clasificador('TIPO_COLECTA_ESPECIAL') x WHERE x.id = v_tipo) THEN notificacion := 'Elija el tipo de colecta'; RETURN; END IF;
      IF v_desde IS NULL OR v_hasta IS NULL THEN notificacion := 'Indique desde y hasta qué fecha'; RETURN; END IF;
      IF v_hasta < v_desde THEN notificacion := 'La fecha final no puede ser anterior a la inicial'; RETURN; END IF;
      IF v_hasta > contabilidad.f_hoy() + interval '1 year' THEN
        notificacion := format('La fecha final debe ser hasta el %s', to_char(contabilidad.f_hoy() + interval '1 year', 'DD/MM/YYYY')); RETURN;
      END IF;
      IF length(COALESCE(v_desc, '')) > 200 THEN notificacion := 'La descripción admite hasta 200 caracteres'; RETURN; END IF;
      IF c.id_campana IS NOT NULL AND EXISTS (SELECT 1 FROM misas.misas WHERE id_campana = c.id_campana AND estado <> 'CANCELADA' AND fecha NOT BETWEEN v_desde AND v_hasta) THEN
        notificacion := 'Hay colectas de misas fuera de esas fechas'; RETURN;
      END IF;

      IF c.id_campana IS NULL THEN
        INSERT INTO arquidiocesis.campanas (id_parroquia, tipo, descripcion, desde, hasta, estado, transaccion, id_creado_por)
        VALUES (v_p, v_tipo, v_desc, v_desde, v_hasta, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING * INTO c;
        notificacion := 'Colecta especial creada';
      ELSE
        UPDATE arquidiocesis.campanas SET tipo = v_tipo, descripcion = v_desc, desde = v_desde, hasta = v_hasta, transaccion = v_tr,
               id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_campana = c.id_campana;
        notificacion := 'Colecta especial actualizada';
      END IF;
      correcto := true; codigoresultado := 200; datoadicional := c.id_campana;
    END $procedure$;

    -- ---------------------------------------------------------------- estipendio
    CREATE PROCEDURE arquidiocesis.p_gestion_estipendio(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      v_desde date := date_trunc('month', NULLIF(j ->> 'desde', '')::date)::date;
      v_monto numeric := round(NULLIF(j ->> 'monto', '')::numeric, 2);
      v_min date := (date_trunc('month', contabilidad.f_hoy()) - interval '12 months')::date;
      v_max date := (date_trunc('month', contabilidad.f_hoy()) + interval '1 month')::date;
      v_id integer;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      IF v_tr IS DISTINCT FROM 'FIJAR_ESTIPENDIO' OR workflow.f_obtener_siguiente_estado('VIGENTE', v_tr, 'ESTIPENDIO_ARQUIDIOCESIS') IS NULL THEN ${DENEGADO} END IF;
      IF v_monto IS NULL OR v_monto < 0 THEN notificacion := 'Indique el monto (0 si ya no corresponde)'; RETURN; END IF;
      IF v_desde IS NULL OR v_desde < v_min OR v_desde > v_max THEN
        notificacion := format('El mes debe estar entre %s y %s', to_char(v_min, 'MM/YYYY'), to_char(v_max, 'MM/YYYY')); RETURN;
      END IF;
      PERFORM pg_advisory_xact_lock(hashtext('estipendio_arquidiocesis'), v_p);
      IF EXISTS (SELECT 1 FROM arquidiocesis.entregas WHERE id_parroquia = v_p AND concepto = 'ESTIPENDIO' AND estado = 'REGISTRADA' AND periodo >= v_desde) THEN
        notificacion := 'Ya hay pagos desde ese mes: el monto nuevo debe regir desde un mes posterior'; RETURN;
      END IF;
      INSERT INTO arquidiocesis.estipendio_montos (id_parroquia, desde, monto, estado, transaccion, id_creado_por)
      VALUES (v_p, v_desde, v_monto, 'VIGENTE', v_tr, workflow.f_ctx_usuario())
      ON CONFLICT (id_parroquia, desde) DO UPDATE SET monto = EXCLUDED.monto, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
      RETURNING id_monto INTO v_id;
      correcto := true; codigoresultado := 200; datoadicional := v_id;
      notificacion := format('Estipendio de Bs %s desde %s', to_char(v_monto, 'FM999G999G990D00'), to_char(v_desde, 'MM/YYYY'));
    END $procedure$;

    -- ---------------------------------------------------------------- entregas y pagos
    CREATE PROCEDURE arquidiocesis.p_gestion_entrega(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      e arquidiocesis.entregas%ROWTYPE;
      c arquidiocesis.campanas%ROWTYPE;
      k contabilidad.cuentas%ROWTYPE;
      v_sig varchar;
      v_concepto text := j ->> 'concepto';
      v_periodo date := date_trunc('month', NULLIF(j ->> 'periodo', '')::date)::date;
      v_fecha date := NULLIF(j ->> 'fecha', '')::date;
      v_monto numeric := round(NULLIF(j ->> 'monto', '')::numeric, 2);
      v_medio integer := NULLIF(j ->> 'id_medio', '')::integer;
      v_ref text := NULLIF(btrim(j ->> 'referencia'), '');
      v_requiere boolean;
      v_abierto date;
      v_pendiente numeric;
      v_desc text;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO e FROM arquidiocesis.entregas WHERE id_entrega = NULLIF(j ->> 'id_entrega', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(e.estado, 'INICIAL'), v_tr, 'ENTREGAS_ARQUIDIOCESIS');
      IF v_sig IS NULL OR (e.id_entrega IS NULL AND v_tr <> 'REGISTRAR_ENTREGA') THEN ${DENEGADO} END IF;
      PERFORM pg_advisory_xact_lock(hashtext('entregas_arquidiocesis'), v_p);

      IF v_tr = 'ANULAR_ENTREGA' THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
        IF contabilidad.f_documento_reiniciado(v_p, 'ENTREGA_ARQ', e.id_entrega) THEN notificacion := 'Esta entrega es anterior al reinicio de la contabilidad: ya no se puede anular'; RETURN; END IF;
        IF contabilidad.f_auto_cerrado(v_p, 'ENTREGA_ARQ', e.id_entrega) THEN notificacion := 'El mes de esta entrega está cerrado: el párroco debe reabrirlo'; RETURN; END IF;
        UPDATE arquidiocesis.entregas SET estado = v_sig, transaccion = v_tr, motivo = left(btrim(j ->> 'motivo'), 300), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_entrega = e.id_entrega;
        PERFORM contabilidad.f_mov_anular('ENTREGA_ARQ', e.id_entrega, 'Entrega anulada: ' || btrim(j ->> 'motivo'));
        correcto := true; codigoresultado := 200; datoadicional := e.id_entrega; notificacion := 'Entrega anulada'; RETURN;
      END IF;

      -- Qué se entrega y cuánto falta.
      IF v_concepto = 'COLECTA' THEN
        SELECT * INTO c FROM arquidiocesis.campanas WHERE id_campana = NULLIF(j ->> 'id_campana', '')::integer AND id_parroquia = v_p AND estado = 'ACTIVA' FOR UPDATE;
        IF c.id_campana IS NULL THEN notificacion := 'Elija una colecta especial vigente'; RETURN; END IF;
        v_pendiente := arquidiocesis.f_recaudado(c.id_campana) - arquidiocesis.f_entregado(c.id_campana);
        v_periodo := NULL;
        v_desc := (SELECT 'Entrega a la arquidiócesis: colecta ' || t.nombre || COALESCE(', ' || c.descripcion, '') FROM parametricas.par_clasificador t WHERE t.id_clasificador = c.tipo);
      ELSIF v_concepto = 'ESTIPENDIO' THEN
        SELECT m.pendiente INTO v_pendiente FROM arquidiocesis.f_meses(v_p) m WHERE m.periodo = v_periodo;
        IF v_pendiente IS NULL THEN notificacion := 'Elija un mes del estipendio, hasta el actual'; RETURN; END IF;
        v_desc := 'Estipendio a la arquidiócesis, mes ' || to_char(v_periodo, 'MM/YYYY');
      ELSE
        notificacion := 'Indique si es una colecta o el estipendio'; RETURN;
      END IF;
      IF v_monto IS NULL OR v_monto <= 0 THEN notificacion := 'Indique un monto mayor a 0'; RETURN; END IF;
      IF v_monto > v_pendiente THEN notificacion := format('El monto no puede pasar de lo pendiente: Bs %s', to_char(v_pendiente, 'FM999G999G990D00')); RETURN; END IF;

      -- Mismas reglas que un gasto de la contabilidad.
      SELECT x.* INTO k FROM contabilidad.cuentas x JOIN contabilidad.f_cuentas_visibles() v ON v.id = x.id_cuenta
       WHERE x.id_cuenta = NULLIF(j ->> 'id_cuenta', '')::integer AND x.estado = 'ACTIVA';
      IF k.id_cuenta IS NULL THEN notificacion := 'Elija la caja o cuenta de donde sale'; RETURN; END IF;
      SELECT (atributos ->> 'requiere_referencia')::boolean INTO v_requiere FROM parametricas.f_clasificador('MEDIO_PAGO') WHERE id = v_medio;
      IF v_requiere IS NULL THEN notificacion := 'Elija el medio de pago'; RETURN; END IF;
      IF v_requiere AND v_ref IS NULL THEN notificacion := 'Indique el número de referencia o comprobante'; RETURN; END IF;
      v_abierto := GREATEST((SELECT abierto_desde FROM contabilidad.f_limites()), k.fecha_saldo);
      IF v_fecha IS NULL OR v_fecha > contabilidad.f_hoy() THEN notificacion := 'La fecha no puede ser futura'; RETURN; END IF;
      IF contabilidad.f_cerrado(v_p, v_fecha) OR v_fecha < v_abierto THEN notificacion := format('La fecha debe ser desde %s', to_char(v_abierto, 'DD/MM/YYYY')); RETURN; END IF;

      INSERT INTO arquidiocesis.entregas (id_parroquia, concepto, id_campana, periodo, fecha, id_cuenta, id_medio, referencia, monto, estado, transaccion, id_creado_por)
      VALUES (v_p, v_concepto, c.id_campana, v_periodo, v_fecha, k.id_cuenta, v_medio, left(v_ref, 80), v_monto, v_sig, v_tr, workflow.f_ctx_usuario())
      RETURNING * INTO e;
      PERFORM contabilidad.f_mov_auto(v_p, 'ENTREGA_ARQ', e.id_entrega, 'GASTO', CASE v_concepto WHEN 'COLECTA' THEN 'ENTREGAS_ARQUIDIOCESIS' ELSE 'ESTIPENDIO_ARQUIDIOCESIS' END,
        k.id_cuenta, v_fecha, v_monto, v_medio, v_ref, v_desc);
      correcto := true; codigoresultado := 200; datoadicional := e.id_entrega;
      notificacion := CASE WHEN v_monto < v_pendiente THEN format('Entrega registrada. Falta Bs %s', to_char(v_pendiente - v_monto, 'FM999G999G990D00')) ELSE 'Entrega registrada' END;
    END $procedure$;

    -- ---------------------------------------------------------------- reportes
    CREATE FUNCTION arquidiocesis.f_rep_lista(p_parroquia integer, p_codigo text, p_desde date, p_hasta date) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH x AS MATERIALIZED (
        SELECT s.fecha_celebracion AS fecha, comun.f_nombre(p) AS persona, comun.f_nombre(p2) AS persona_2,
               CASE p.precision_nacimiento WHEN 'ANIO' THEN to_char(p.fecha_nacimiento, 'YYYY') ELSE to_char(p.fecha_nacimiento, 'DD/MM/YYYY') END AS nacimiento,
               ${participantes(['PADRE', 'MADRE'])} AS padres,
               ${participantes(['PADRINO', 'MADRINA'])} AS padrinos,
               ${participantes(['TESTIGO'])} AS testigos,
               COALESCE(k.nombres || ' ' || k.apellidos, s.celebrante_texto) AS celebrante,
               COALESCE(t.nombre, s.lugar) AS lugar, l.numero AS libro, s.folio, s.partida, s.id_sacramento
          FROM sacramentos.sacramentos s
          JOIN parametricas.par_clasificador c ON c.id_clasificador = s.tipo AND c.codigo = p_codigo
          JOIN comun.personas p ON p.id_persona = s.id_persona
          LEFT JOIN comun.personas p2 ON p2.id_persona = s.id_persona_2
          LEFT JOIN parroquia.clero k ON k.id_clero = s.id_clero
          LEFT JOIN parroquia.templos t ON t.id_templo = s.id_templo
          LEFT JOIN sacramentos.libros l ON l.id_libro = s.id_libro
         WHERE s.id_parroquia = p_parroquia AND s.estado IN ('CELEBRADO', 'REGISTRADO') AND s.fecha_celebracion BETWEEN p_desde AND p_hasta
      )
      SELECT jsonb_build_object('filas', COALESCE(jsonb_agg(to_jsonb(x) - 'id_sacramento' ORDER BY x.fecha, x.libro, x.partida, x.id_sacramento), '[]'::jsonb)) FROM x
    $$;

    CREATE FUNCTION arquidiocesis.f_rep_estadistica(p_parroquia integer, p_desde date, p_hasta date) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH grano AS (SELECT CASE WHEN p_hasta - p_desde <= 366 THEN 'month' ELSE 'year' END AS g),
      cortes AS (
        SELECT DISTINCT date_trunc((SELECT g FROM grano), x)::date AS corte
          FROM generate_series(p_desde, p_hasta, interval '1 day') x
      ),
      tipos AS (
        SELECT c.id, c.nombre, c.orden FROM parametricas.f_clasificador('TIPO_SACRAMENTO') c WHERE COALESCE((c.atributos ->> 'registro_por_persona')::boolean, false)
      ),
      conteo AS (
        SELECT s.tipo, date_trunc((SELECT g FROM grano), s.fecha_celebracion)::date AS corte, count(*) AS n
          FROM sacramentos.sacramentos s
         WHERE s.id_parroquia = p_parroquia AND s.estado IN ('CELEBRADO', 'REGISTRADO') AND s.fecha_celebracion BETWEEN p_desde AND p_hasta
         GROUP BY 1, 2
      )
      SELECT jsonb_build_object('grano', (SELECT g FROM grano),
        'cortes', (SELECT jsonb_agg(corte ORDER BY corte) FROM cortes),
        'filas', (SELECT jsonb_agg(jsonb_build_object('tipo', t.nombre,
                    'conteos', (SELECT COALESCE(jsonb_object_agg(k.corte, k.n), '{}'::jsonb) FROM conteo k WHERE k.tipo = t.id),
                    'total', (SELECT COALESCE(sum(k.n), 0) FROM conteo k WHERE k.tipo = t.id)) ORDER BY t.orden) FROM tipos t))
    $$;

    CREATE FUNCTION arquidiocesis.f_rep_colectas(p_parroquia integer, p_desde date, p_hasta date) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'campanas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('tipo', t.nombre, 'descripcion', c.descripcion, 'desde', c.desde, 'hasta', c.hasta,
                        'misas', (SELECT count(*) FROM misas.misas m WHERE m.id_campana = c.id_campana AND m.estado <> 'CANCELADA'),
                        'recaudado', arquidiocesis.f_recaudado(c.id_campana), 'entregado', arquidiocesis.f_entregado(c.id_campana),
                        'pendiente', arquidiocesis.f_recaudado(c.id_campana) - arquidiocesis.f_entregado(c.id_campana)) ORDER BY c.desde), '[]'::jsonb)
                       FROM arquidiocesis.campanas c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
                      WHERE c.id_parroquia = p_parroquia AND c.estado = 'ACTIVA' AND c.desde <= p_hasta AND c.hasta >= p_desde),
        'entregas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('fecha', e.fecha, 'concepto', t.nombre || COALESCE(' · ' || c.descripcion, ''), 'cuenta', k.nombre,
                        'medio', me.nombre, 'referencia', e.referencia, 'monto', e.monto) ORDER BY e.fecha, e.id_entrega), '[]'::jsonb)
                       FROM arquidiocesis.entregas e JOIN arquidiocesis.campanas c ON c.id_campana = e.id_campana
                       JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
                       JOIN contabilidad.cuentas k ON k.id_cuenta = e.id_cuenta
                       JOIN parametricas.par_clasificador me ON me.id_clasificador = e.id_medio
                      WHERE e.id_parroquia = p_parroquia AND e.estado = 'REGISTRADA' AND e.fecha BETWEEN p_desde AND p_hasta))
    $$;

    CREATE FUNCTION arquidiocesis.f_rep_estipendio(p_parroquia integer, p_desde date, p_hasta date) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'meses', (SELECT COALESCE(jsonb_agg(to_jsonb(m) ORDER BY m.periodo), '[]'::jsonb) FROM arquidiocesis.f_meses(p_parroquia) m
                   WHERE m.periodo BETWEEN date_trunc('month', p_desde) AND p_hasta),
        'adeudado', (SELECT COALESCE(sum(m.pendiente), 0) FROM arquidiocesis.f_meses(p_parroquia) m),
        'pagos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('fecha', e.fecha, 'periodo', e.periodo, 'cuenta', k.nombre, 'medio', me.nombre, 'referencia', e.referencia, 'monto', e.monto)
                    ORDER BY e.fecha, e.id_entrega), '[]'::jsonb)
                    FROM arquidiocesis.entregas e JOIN contabilidad.cuentas k ON k.id_cuenta = e.id_cuenta
                    JOIN parametricas.par_clasificador me ON me.id_clasificador = e.id_medio
                   WHERE e.id_parroquia = p_parroquia AND e.concepto = 'ESTIPENDIO' AND e.estado = 'REGISTRADA' AND e.fecha BETWEEN p_desde AND p_hasta))
    $$;

    CREATE FUNCTION arquidiocesis.f_reporte(p_tipo text, p_desde date, p_hasta date) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_p integer := workflow.f_ctx_parroquia();
      v jsonb;
    BEGIN
      IF v_p IS NULL OR NOT COALESCE(workflow.f_tiene_rol('ARQUIDIOCESIS_CONSULTA'), false) THEN RETURN NULL; END IF;
      IF p_desde IS NULL OR p_hasta IS NULL OR p_hasta < p_desde THEN RETURN jsonb_build_object('error', 'Indique un período válido'); END IF;
      IF p_hasta > contabilidad.f_hoy() THEN RETURN jsonb_build_object('error', 'El período no puede terminar en una fecha futura'); END IF;
      v := CASE p_tipo
        WHEN 'estadistica' THEN arquidiocesis.f_rep_estadistica(v_p, p_desde, p_hasta)
        WHEN 'matrimonios' THEN arquidiocesis.f_rep_lista(v_p, 'MATRIMONIO', p_desde, p_hasta)
        WHEN 'bautismos' THEN arquidiocesis.f_rep_lista(v_p, 'BAUTISMO', p_desde, p_hasta)
        WHEN 'confirmaciones' THEN arquidiocesis.f_rep_lista(v_p, 'CONFIRMACION', p_desde, p_hasta)
        WHEN 'colectas' THEN arquidiocesis.f_rep_colectas(v_p, p_desde, p_hasta)
        WHEN 'estipendio' THEN arquidiocesis.f_rep_estipendio(v_p, p_desde, p_hasta)
      END;
      IF v IS NULL THEN RETURN jsonb_build_object('error', 'Ese reporte no existe'); END IF;
      RETURN v || jsonb_build_object('parroquia', (SELECT nombre FROM parroquia.parroquias WHERE id_parroquia = v_p), 'desde', p_desde, 'hasta', p_hasta, 'generado', now());
    END $$;

    -- El portal vuelve a mostrar los reportes a la arquidiócesis.
    INSERT INTO empresa.portal_modulo_funciones (id_portal_modulo, texto, orden)
    SELECT id_portal_modulo, 'Colectas, estipendio y reportes a la arquidiócesis', 5 FROM empresa.portal_modulos WHERE codigo = 'CONTABILIDAD';
    ${PARCHES.map(([f, p]) => parche(f, p)).join('\n')}
  `);
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    ${PARCHES.map(([f, p]) => parche(f, inverso(p))).reverse().join('\n')}
    DELETE FROM empresa.portal_modulo_funciones WHERE texto = 'Colectas, estipendio y reportes a la arquidiócesis';
    DELETE FROM contabilidad.documentos_reiniciados WHERE origen = 'ENTREGA_ARQ';
    DELETE FROM contabilidad.movimientos WHERE origen = 'ENTREGA_ARQ';
    UPDATE contabilidad.movimientos m SET id_categoria = (SELECT id_categoria FROM contabilidad.categorias WHERE codigo = 'COLECTAS' AND id_parroquia IS NULL)
     WHERE id_categoria = (SELECT id_categoria FROM contabilidad.categorias WHERE codigo = 'COLECTAS_ARQUIDIOCESIS' AND id_parroquia IS NULL);
    ALTER TABLE contabilidad.movimientos DROP CONSTRAINT movimientos_origen_check,
      ADD CONSTRAINT movimientos_origen_check CHECK (origen IN ('MANUAL', 'COBRO', 'COLECTA', 'PAGO_CLERO', 'AJUSTE', 'ARQUEO'));
    DELETE FROM contabilidad.categorias WHERE id_parroquia IS NULL AND codigo IN (${CATEGORIAS.map(([, c]) => q(c)).join(', ')});
    ALTER TABLE misas.misas DROP COLUMN id_campana;
    DROP SCHEMA arquidiocesis CASCADE;
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu BETWEEN 61 AND 64;
    DELETE FROM workflow.wf_menus WHERE nro_menu BETWEEN 62 AND 64;
    DELETE FROM workflow.wf_menus WHERE nro_menu = 61;
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_transiciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_transacciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_estados WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_tablas WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM parametricas.par_clasificador WHERE id_padre = (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo = 'TIPO_COLECTA_ESPECIAL' AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo = 'TIPO_COLECTA_ESPECIAL' AND id_padre IS NULL;
    DELETE FROM workflow.wf_perfiles_roles_parroquia WHERE rol IN ('ARQUIDIOCESIS_CONSULTA', 'ARQUIDIOCESIS_CAMPANAS');
    DELETE FROM workflow.wf_perfiles_roles WHERE rol IN ('ARQUIDIOCESIS_CONSULTA', 'ARQUIDIOCESIS_CAMPANAS');
    DELETE FROM workflow.wf_roles WHERE rol IN ('ARQUIDIOCESIS_CONSULTA', 'ARQUIDIOCESIS_CAMPANAS');
    DELETE FROM workflow.wf_modulos WHERE modulo = 'ARQUIDIOCESIS';
  `);
};
