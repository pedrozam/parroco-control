// Fase 9 (6): actividades y campañas (módulo 3.13).
//
// Campañas con objetivo (rifas, kermesses, ventas, restauraciones, obras) y meta opcional. Cada campaña tiene su centro
// de costo de tipo Campaña en Contabilidad: lo recaudado y lo gastado son los movimientos de ese centro, y la campaña
// muestra los totales y el uso de los fondos por categoría. El inicio puede ser de hasta un año atrás o adelante y el
// fin es opcional. El párroco y el administrador manejan todas; cada campaña puede tener responsables (usuarios o un
// grupo) que venden en la parroquia, confirman los pagos y controlan los tickets en la puerta.
//
// Tickets: entradas con precio y cupo, y rifas numeradas donde el comprador elige números libres. Quien las crea fija la
// fecha del evento o sorteo y el período de venta (la venta termina, como tarde, el día del evento). En línea, desde la
// página de la parroquia: el comprador reserva, paga por QR a una cuenta de banco de Contabilidad y sube el comprobante
// dentro del plazo de reserva de la campaña (24 horas por defecto); si no, los números se liberan. La parroquia confirma
// o rechaza. También se vende en la parroquia, en efectivo (caja de quien vende) o por QR. Al confirmar, el ingreso entra
// a Contabilidad con el centro de costo de la campaña y el comprador recibe sus tickets con un código QR único, que se
// marca como usado una sola vez. Las rifas listan sus premios y, tras el sorteo, sus números ganadores.
//
// Bolsa de profesionales: fieles (elegidos de los feligreses) y empresas con sus oficios. La parroquia los registra y
// cualquiera puede ofrecerse desde la página; la parroquia aprueba. La bolsa sólo la ve la parroquia.
//
// Los nombres de compradores y de quienes se ofrecen desde la página se guardan cifrados con la clave de la parroquia.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, campanas, contabilidad, grupos, web, pastoral, comun, parroquia, empresa, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const AUD = `id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz`;
const PGP = `cipher-algo=aes256, s2k-mode=1`;
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;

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

// La página de la parroquia muestra las campañas publicadas y el enlace para ofrecerse en la bolsa.
const PARCHES = [
  ['web.f_pagina_publica(character varying)', [[
    `'solicitudes', CASE WHEN v_mod AND w.solicitudes THEN`,
    `'campanas', campanas.f_publicas(p.id_parroquia), 'bolsa', pastoral.f_tiene_modulo(p.id_parroquia, 'CAMPANAS'),
        'solicitudes', CASE WHEN v_mod AND w.solicitudes THEN`]]],
];

const ORIGENES_ANTES = `'MANUAL', 'COBRO', 'COLECTA', 'PAGO_CLERO', 'AJUSTE', 'ARQUEO', 'ENTREGA_ARQ', 'MEJORA', 'PLANILLA', 'PERSONAL'`;

const CLASIFICADORES = {
  TIPO_CAMPANA: ['Tipos de campaña', false, [['RIFA', 'Rifa'], ['KERMESSE', 'Kermesse'], ['VENTA', 'Venta'], ['RESTAURACION', 'Restauración'], ['OBRA', 'Obra'], ['OTRA', 'Otra']]],
  OFICIO: ['Oficios y profesiones de la bolsa de profesionales', true, [
    ['ALBANIL', 'Albañilería'], ['ELECTRICIDAD', 'Electricidad'], ['PLOMERIA', 'Plomería'], ['CARPINTERIA', 'Carpintería'], ['PINTURA', 'Pintura'],
    ['ARQUITECTURA', 'Arquitectura'], ['INGENIERIA', 'Ingeniería'], ['DERECHO', 'Derecho'], ['CONTABILIDAD', 'Contabilidad'], ['SALUD', 'Salud'],
    ['DISENO', 'Diseño y comunicación'], ['INFORMATICA', 'Informática'], ['TRANSPORTE', 'Transporte'], ['COCINA', 'Cocina y eventos'], ['OTRO', 'Otro']]],
};

const G = 'CAMPANAS_GESTION';
const R = 'CAMPANAS_RESPONSABLE';
const TABLAS = {
  CAMPANAS: ['campanas', 'Campañas de la parroquia', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVA', 'En curso', 'exito'], ['CERRADA', 'Cerrada', 'neutro'], ['CANCELADA', 'Cancelada', 'peligro']], [
    ['CREAR_CAMPANA', 'Nueva campaña', 'campaign', [['INICIAL', 'ACTIVA']], [G]], ['EDITAR_CAMPANA', 'Editar', 'edit', [['ACTIVA', 'ACTIVA']], [G]],
    ['CERRAR_CAMPANA', 'Cerrar', 'task_alt', [['ACTIVA', 'CERRADA']], [G]], ['CANCELAR_CAMPANA', 'Cancelar', 'block', [['ACTIVA', 'CANCELADA']], [G]]]],
  OFERTAS_CAMPANA: ['ofertas', 'Entradas y rifas de las campañas', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVA', 'A la venta', 'exito'], ['CERRADA', 'Venta cerrada', 'neutro']], [
    ['CREAR_OFERTA', 'Nueva entrada o rifa', 'confirmation_number', [['INICIAL', 'ACTIVA']], [G]], ['EDITAR_OFERTA', 'Editar', 'edit', [['ACTIVA', 'ACTIVA']], [G]],
    ['CERRAR_OFERTA', 'Cerrar la venta', 'block', [['ACTIVA', 'CERRADA']], [G]], ['REGISTRAR_GANADORES', 'Registrar ganadores', 'emoji_events', [['ACTIVA', 'ACTIVA'], ['CERRADA', 'CERRADA']], [G]]]],
  COMPRAS_CAMPANA: ['compras', 'Compras de entradas y rifas', [['INICIAL', 'Inicio del registro', 'neutro'], ['RESERVADA', 'Esperando el pago', 'alerta'], ['ENVIADA', 'Por confirmar', 'info'],
    ['CONFIRMADA', 'Confirmada', 'exito'], ['RECHAZADA', 'Rechazada', 'peligro'], ['VENCIDA', 'Vencida', 'neutro'], ['ANULADA', 'Anulada', 'peligro']], [
    ['VENDER_LOCAL', 'Vender en la parroquia', 'point_of_sale', [['INICIAL', 'CONFIRMADA']], [G, R]],
    ['CONFIRMAR_COMPRA', 'Confirmar pago', 'task_alt', [['ENVIADA', 'CONFIRMADA']], [G, R]],
    ['RECHAZAR_COMPRA', 'Rechazar', 'cancel', [['ENVIADA', 'RECHAZADA']], [G, R]],
    ['ANULAR_COMPRA', 'Anular', 'block', [['CONFIRMADA', 'ANULADA']], [G]]]],
  PROFESIONALES: ['profesionales', 'Bolsa de profesionales', [['INICIAL', 'Inicio del registro', 'neutro'], ['PENDIENTE', 'Por aprobar', 'alerta'], ['APROBADO', 'En la bolsa', 'exito'], ['RETIRADO', 'Retirado', 'neutro']], [
    ['REGISTRAR_PROFESIONAL', 'Agregar a la bolsa', 'person_add', [['INICIAL', 'APROBADO']], [G]], ['EDITAR_PROFESIONAL', 'Editar', 'edit', [['APROBADO', 'APROBADO'], ['PENDIENTE', 'PENDIENTE']], [G]],
    ['APROBAR_PROFESIONAL', 'Aprobar', 'task_alt', [['PENDIENTE', 'APROBADO']], [G]], ['RETIRAR_PROFESIONAL', 'Retirar', 'block', [['APROBADO', 'RETIRADO'], ['PENDIENTE', 'RETIRADO']], [G]]]],
};
const flujo = () => Object.entries(TABLAS).map(([tabla, [nombre, desc, estados, trs]]) => `
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion, modulo_comercial) VALUES (${q(tabla)}, 'CAMPANAS', 'campanas', ${q(nombre)}, ${q(desc)}, 'CAMPANAS');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ${estados.map(([e, d, t], i) => `(${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i})`).join(', ')};
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ${trs.map(([t, d, i], k) => `(${q(tabla)}, ${q(t)}, ${q(d)}, ${q(i)}, ${k + 1})`).join(', ')};
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ${trs.flatMap(([t, , , pasos]) => pasos.map(([a, b]) => `(${q(tabla)}, ${q(a)}, ${q(t)}, ${q(b)})`)).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ${trs.flatMap(([t, , , , roles]) => roles.map((r) => `(${q(r)}, ${q(tabla)}, ${q(t)})`)).join(', ')};`).join('\n');
const acciones = (tabla, estado) => `(SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('${tabla}', ${estado}) a)`;
const enGrupo = (grupo, valor) => `EXISTS (SELECT 1 FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                  WHERE g.codigo = '${grupo}' AND g.id_padre IS NULL AND h.id_clasificador = ${valor} AND h.estado = 'ACTIVO'
                    AND (h.id_parroquia IS NULL OR h.id_parroquia = v_p))`;
const nombreClas = (col) => `(SELECT cl.nombre FROM parametricas.par_clasificador cl WHERE cl.id_clasificador = ${col})`;
const descifrar = (col, parroquia, version) => `extensiones.pgp_sym_decrypt(${col}, parroquia.f_clave_interna(${parroquia}, ${version}))`;
// Lo recaudado y lo gastado de una campaña son los movimientos de su centro de costo.
const total = (tipo, centro) => `COALESCE((SELECT sum(m.monto) FROM contabilidad.movimientos m WHERE m.id_centro = ${centro} AND m.tipo = '${tipo}' AND m.estado = 'REGISTRADO'), 0)`;
const porCategoria = (tipo, centro) => `(SELECT COALESCE(jsonb_agg(jsonb_build_object('categoria', x.nombre, 'monto', x.monto) ORDER BY x.monto DESC), '[]'::jsonb)
                   FROM (SELECT k.nombre, sum(m.monto) AS monto FROM contabilidad.movimientos m JOIN contabilidad.categorias k ON k.id_categoria = m.id_categoria
                          WHERE m.id_centro = ${centro} AND m.tipo = '${tipo}' AND m.estado = 'REGISTRADO' GROUP BY k.nombre) x)`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    CREATE SCHEMA campanas;
    GRANT USAGE ON SCHEMA campanas TO pc_app;
    INSERT INTO workflow.wf_modulos (modulo, nombre, descripcion, icono, orden) VALUES ('CAMPANAS', 'Campañas', 'Campañas, entradas, rifas y bolsa de profesionales', 'campaign', 13);
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES
      ('CAMPANAS_GESTION', 'CAMPANAS', 'Crea y maneja las campañas de la parroquia'),
      ('CAMPANAS_CONSULTA', 'CAMPANAS', 'Ve todas las campañas y la bolsa de profesionales'),
      ('CAMPANAS_RESPONSABLE', 'CAMPANAS', 'Vende y confirma los tickets de las campañas a su cargo');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado)
    SELECT x, 'CAMPANAS_GESTION', true FROM unnest(ARRAY['PARROCO', 'ADMINISTRADOR']) x
    UNION ALL SELECT x, 'CAMPANAS_CONSULTA', true FROM unnest(ARRAY['PARROCO', 'ADMINISTRADOR', 'SECRETARIA', 'CONTADOR']) x
    UNION ALL SELECT perfil, 'CAMPANAS_RESPONSABLE', true FROM workflow.wf_perfiles WHERE ambito = 'PARROQUIA' AND perfil <> 'TRANSCRIPTOR';
    UPDATE empresa.portal_modulos SET estado = 'DISPONIBLE' WHERE codigo = 'CAMPANAS';

    INSERT INTO contabilidad.categorias (id_parroquia, tipo, codigo, nombre, estado, transaccion) VALUES (NULL, 'INGRESO', 'CAMPANAS', 'Campañas (entradas y rifas)', 'ACTIVA', 'CREAR_CATEGORIA');
    ALTER TABLE contabilidad.movimientos DROP CONSTRAINT movimientos_origen_check;
    ALTER TABLE contabilidad.movimientos ADD CONSTRAINT movimientos_origen_check CHECK (origen IN (${ORIGENES_ANTES}, 'TICKET'));

    -- ---------------------------------------------------------------- tablas
    CREATE TABLE campanas.campanas (
      id_campana integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      titulo varchar(160) NOT NULL,
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      descripcion varchar(3000),
      meta numeric(12, 2) CHECK (meta > 0),
      desde date NOT NULL,
      hasta date,
      id_centro integer NOT NULL REFERENCES contabilidad.centros_costo (id_centro),
      id_grupo integer REFERENCES grupos.grupos (id_grupo),
      publica boolean NOT NULL DEFAULT false,
      horas_reserva integer NOT NULL DEFAULT 24 CHECK (horas_reserva BETWEEN 1 AND 168),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK (hasta IS NULL OR hasta >= desde)
    );

    CREATE TABLE campanas.responsables (
      id_campana integer NOT NULL REFERENCES campanas.campanas (id_campana),
      id_usuario integer NOT NULL REFERENCES workflow.wf_usuario (id_usuario),
      PRIMARY KEY (id_campana, id_usuario)
    );

    CREATE TABLE campanas.cuentas_pago (
      id_campana integer NOT NULL REFERENCES campanas.campanas (id_campana),
      id_cuenta integer NOT NULL REFERENCES contabilidad.cuentas (id_cuenta),
      orden integer NOT NULL,
      PRIMARY KEY (id_campana, id_cuenta)
    );

    CREATE TABLE campanas.ofertas (
      id_oferta integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_campana integer NOT NULL REFERENCES campanas.campanas (id_campana),
      tipo varchar(10) NOT NULL CHECK (tipo IN ('ENTRADA', 'RIFA')),
      nombre varchar(120) NOT NULL,
      descripcion varchar(1000),
      precio numeric(10, 2) NOT NULL CHECK (precio >= 0),
      cupo integer NOT NULL CHECK (cupo BETWEEN 1 AND 100000),
      fecha_evento date NOT NULL,
      venta_desde date NOT NULL,
      venta_hasta date NOT NULL,
      max_por_compra integer NOT NULL DEFAULT 10 CHECK (max_por_compra BETWEEN 1 AND 100),
      en_linea boolean NOT NULL DEFAULT true,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK (venta_desde <= venta_hasta AND venta_hasta <= fecha_evento)
    );

    CREATE TABLE campanas.premios (
      id_premio integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_oferta integer NOT NULL REFERENCES campanas.ofertas (id_oferta),
      orden integer NOT NULL,
      descripcion varchar(200) NOT NULL,
      numero_ganador integer,
      id_ticket integer
    );

    CREATE TABLE campanas.compras (
      id_compra integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_oferta integer NOT NULL REFERENCES campanas.ofertas (id_oferta),
      codigo varchar(48) NOT NULL UNIQUE,
      version_clave integer NOT NULL,
      nombre_cif bytea NOT NULL,
      telefono varchar(20),
      correo varchar(200),
      cantidad integer NOT NULL CHECK (cantidad BETWEEN 1 AND 100),
      monto numeric(12, 2) NOT NULL CHECK (monto >= 0),
      canal varchar(10) NOT NULL CHECK (canal IN ('LINEA', 'LOCAL')),
      id_cuenta integer REFERENCES contabilidad.cuentas (id_cuenta),
      id_medio integer REFERENCES parametricas.par_clasificador (id_clasificador),
      comprobante_archivo varchar(80),
      comprobante_tipo varchar(40),
      reserva_hasta timestamptz,
      motivo varchar(300),
      ip inet,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE INDEX ix_compras_oferta ON campanas.compras (id_oferta, estado);

    CREATE TABLE campanas.tickets (
      id_ticket integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_compra integer NOT NULL REFERENCES campanas.compras (id_compra),
      id_oferta integer NOT NULL REFERENCES campanas.ofertas (id_oferta),
      numero integer NOT NULL CHECK (numero >= 1),
      codigo varchar(48) NOT NULL UNIQUE,
      activo boolean NOT NULL DEFAULT true,
      usado_en timestamptz,
      id_usado_por integer REFERENCES workflow.wf_usuario (id_usuario)
    );
    -- Un número de rifa o de entrada no se vende dos veces.
    CREATE UNIQUE INDEX ux_tickets_numero ON campanas.tickets (id_oferta, numero) WHERE activo;
    ALTER TABLE campanas.premios ADD FOREIGN KEY (id_ticket) REFERENCES campanas.tickets (id_ticket);

    CREATE TABLE campanas.profesionales (
      id_profesional integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      tipo varchar(10) NOT NULL CHECK (tipo IN ('PERSONA', 'EMPRESA')),
      id_persona integer REFERENCES comun.personas (id_persona),
      version_clave integer,
      nombre_cif bytea,
      telefono varchar(20),
      correo varchar(200),
      oficios integer[] NOT NULL CHECK (cardinality(oficios) BETWEEN 1 AND 10),
      descripcion varchar(1000),
      origen varchar(10) NOT NULL CHECK (origen IN ('PARROQUIA', 'PAGINA')),
      ip inet,
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK ((id_persona IS NOT NULL) <> (nombre_cif IS NOT NULL)),
      CHECK (nombre_cif IS NULL OR version_clave IS NOT NULL)
    );

    REVOKE ALL ON ALL TABLES IN SCHEMA campanas FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON campanas.campanas FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_campana');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON campanas.ofertas FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_oferta');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON campanas.compras FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_compra');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON campanas.profesionales FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_profesional');
  `);

  for (const [grupo, [nombre, configurable, hijos]] of Object.entries(CLASIFICADORES)) {
    pgm.sql(`INSERT INTO parametricas.par_clasificador (codigo, nombre, configurable_parroquia, transaccion) VALUES (${q(grupo)}, ${q(nombre)}, ${configurable}, 'CREAR_CLASIFICADOR');`);
    hijos.forEach(([c, nm], i) => pgm.sql(`INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, transaccion)
      SELECT id_clasificador, ${q(c)}, ${q(nm)}, ${i + 1}, '{}'::jsonb, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = ${q(grupo)} AND id_padre IS NULL;`));
  }

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- cifrado
    CREATE FUNCTION campanas.f_compras_pendientes(p_id_parroquia integer, p_version_origen integer) RETURNS bigint
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*) FROM campanas.compras k JOIN campanas.ofertas o ON o.id_oferta = k.id_oferta JOIN campanas.campanas c ON c.id_campana = o.id_campana
       WHERE c.id_parroquia = p_id_parroquia AND k.version_clave = p_version_origen
    $$;
    CREATE FUNCTION campanas.f_compras_recifrar(p_id_parroquia integer, p_version_origen integer, p_version_destino integer, p_limite integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_n integer;
    BEGIN
      WITH lote AS (SELECT k.id_compra FROM campanas.compras k JOIN campanas.ofertas o ON o.id_oferta = k.id_oferta JOIN campanas.campanas c ON c.id_campana = o.id_campana
                     WHERE c.id_parroquia = p_id_parroquia AND k.version_clave = p_version_origen LIMIT p_limite FOR UPDATE OF k)
      UPDATE campanas.compras x SET version_clave = p_version_destino, nombre_cif = parroquia.f_recifrar_valor(p_id_parroquia, x.nombre_cif, p_version_origen, p_version_destino)
        FROM lote WHERE x.id_compra = lote.id_compra;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      RETURN v_n;
    END $$;
    CREATE FUNCTION campanas.f_profesionales_pendientes(p_id_parroquia integer, p_version_origen integer) RETURNS bigint
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*) FROM campanas.profesionales WHERE id_parroquia = p_id_parroquia AND version_clave = p_version_origen
    $$;
    CREATE FUNCTION campanas.f_profesionales_recifrar(p_id_parroquia integer, p_version_origen integer, p_version_destino integer, p_limite integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_n integer;
    BEGIN
      WITH lote AS (SELECT id_profesional FROM campanas.profesionales WHERE id_parroquia = p_id_parroquia AND version_clave = p_version_origen LIMIT p_limite FOR UPDATE)
      UPDATE campanas.profesionales x SET version_clave = p_version_destino, nombre_cif = parroquia.f_recifrar_valor(p_id_parroquia, x.nombre_cif, p_version_origen, p_version_destino)
        FROM lote WHERE x.id_profesional = lote.id_profesional;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      RETURN v_n;
    END $$;
    REVOKE ALL ON FUNCTION campanas.f_compras_pendientes(integer, integer), campanas.f_compras_recifrar(integer, integer, integer, integer),
      campanas.f_profesionales_pendientes(integer, integer), campanas.f_profesionales_recifrar(integer, integer, integer, integer) FROM PUBLIC, pc_app;
    INSERT INTO parroquia.registro_cifrado (recurso, descripcion, funcion_pendientes, funcion_recifrar, orden) VALUES
      ('COMPRAS_CAMPANA', 'Compradores de entradas y rifas', 'campanas.f_compras_pendientes', 'campanas.f_compras_recifrar', 21),
      ('PROFESIONALES', 'Bolsa de profesionales', 'campanas.f_profesionales_pendientes', 'campanas.f_profesionales_recifrar', 22);

    -- ---------------------------------------------------------------- permisos
    CREATE FUNCTION campanas.f_habilitado() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT workflow.f_ctx_parroquia() IS NOT NULL AND empresa.f_modulo_habilitado('CAMPANAS') $$;
    CREATE FUNCTION campanas.f_gestiona() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT campanas.f_habilitado() AND workflow.f_tiene_rol('CAMPANAS_GESTION') $$;
    CREATE FUNCTION campanas.f_consulta() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT campanas.f_habilitado() AND (workflow.f_tiene_rol('CAMPANAS_GESTION') OR workflow.f_tiene_rol('CAMPANAS_CONSULTA')) $$;
    -- Responsable: quien maneja las campañas, un usuario nombrado o un miembro con usuario del grupo a cargo.
    CREATE FUNCTION campanas.f_responsable(p_campana integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT campanas.f_habilitado() AND EXISTS (SELECT 1 FROM campanas.campanas c WHERE c.id_campana = p_campana AND c.id_parroquia = workflow.f_ctx_parroquia())
         AND (campanas.f_gestiona()
              OR (workflow.f_tiene_rol('CAMPANAS_RESPONSABLE') AND (
                    EXISTS (SELECT 1 FROM campanas.responsables r WHERE r.id_campana = p_campana AND r.id_usuario = workflow.f_ctx_usuario())
                 OR EXISTS (SELECT 1 FROM campanas.campanas c JOIN grupos.miembros m ON m.id_grupo = c.id_grupo
                             WHERE c.id_campana = p_campana AND m.estado = 'ACTIVO' AND m.id_usuario = workflow.f_ctx_usuario()))))
    $$;
    CREATE FUNCTION campanas.f_ve(p_campana integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT (campanas.f_consulta() AND EXISTS (SELECT 1 FROM campanas.campanas c WHERE c.id_campana = p_campana AND c.id_parroquia = workflow.f_ctx_parroquia()))
          OR campanas.f_responsable(p_campana)
    $$;

    -- ---------------------------------------------------------------- reservas y disponibilidad
    -- Libera los números de las reservas sin comprobante que pasaron su plazo.
    CREATE FUNCTION campanas.f_vencer_reservas(p_oferta integer DEFAULT NULL) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_n integer;
    BEGIN
      WITH v AS (UPDATE campanas.compras SET estado = 'VENCIDA', transaccion = 'VENCER_RESERVA', fecha_modificado = now()
                  WHERE estado = 'RESERVADA' AND reserva_hasta < now() AND (p_oferta IS NULL OR id_oferta = p_oferta) RETURNING id_compra)
      UPDATE campanas.tickets t SET activo = false FROM v WHERE t.id_compra = v.id_compra;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      RETURN v_n;
    END $$;

    CREATE FUNCTION campanas.f_vendidos(p_oferta integer) RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*)::integer FROM campanas.tickets t JOIN campanas.compras k ON k.id_compra = t.id_compra
       WHERE t.id_oferta = p_oferta AND t.activo AND (k.estado <> 'RESERVADA' OR k.reserva_hasta >= now())
    $$;

    -- Números ocupados de una rifa (vendidos o reservados vigentes).
    CREATE FUNCTION campanas.f_ocupados(p_oferta integer) RETURNS integer[]
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(array_agg(t.numero ORDER BY t.numero), '{}') FROM campanas.tickets t JOIN campanas.compras k ON k.id_compra = t.id_compra
       WHERE t.id_oferta = p_oferta AND t.activo AND (k.estado <> 'RESERVADA' OR k.reserva_hasta >= now())
    $$;

    -- Aparta los tickets de una compra: números elegidos (rifa) o los siguientes libres (entrada). Devuelve el error, si hay.
    CREATE FUNCTION campanas.f_apartar(p_compra integer, p_oferta integer, p_cantidad integer, p_numeros integer[]) RETURNS text
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      o campanas.ofertas%ROWTYPE;
      v_numeros integer[];
      v_ocupados integer[];
    BEGIN
      SELECT * INTO o FROM campanas.ofertas WHERE id_oferta = p_oferta FOR UPDATE;
      PERFORM campanas.f_vencer_reservas(p_oferta);
      v_ocupados := campanas.f_ocupados(p_oferta);
      IF o.tipo = 'RIFA' THEN
        v_numeros := ARRAY(SELECT DISTINCT x FROM unnest(COALESCE(p_numeros, '{}')) x ORDER BY 1);
        IF cardinality(v_numeros) = 0 THEN RETURN 'Elija sus números'; END IF;
        IF cardinality(v_numeros) <> cardinality(p_numeros) THEN RETURN 'Elija cada número una sola vez'; END IF;
        IF EXISTS (SELECT 1 FROM unnest(v_numeros) x WHERE x < 1 OR x > o.cupo) THEN RETURN format('Los números van del 1 al %s', o.cupo); END IF;
        IF v_numeros && v_ocupados THEN
          RETURN 'Ya no están libres: ' || (SELECT string_agg(x::text, ', ' ORDER BY x) FROM unnest(v_numeros) x WHERE x = ANY (v_ocupados));
        END IF;
      ELSE
        IF cardinality(v_ocupados) + p_cantidad > o.cupo THEN
          RETURN CASE WHEN cardinality(v_ocupados) >= o.cupo THEN 'Ya no quedan entradas' ELSE format('Quedan %s entradas', o.cupo - cardinality(v_ocupados)) END;
        END IF;
        v_numeros := ARRAY(SELECT x FROM generate_series(1, o.cupo) x WHERE NOT x = ANY (v_ocupados) ORDER BY x LIMIT p_cantidad);
      END IF;
      IF cardinality(v_numeros) > o.max_por_compra THEN RETURN format('Puede llevar hasta %s por compra', o.max_por_compra); END IF;
      INSERT INTO campanas.tickets (id_compra, id_oferta, numero, codigo)
      SELECT p_compra, p_oferta, x, encode(extensiones.gen_random_bytes(16), 'hex') FROM unnest(v_numeros) x;
      UPDATE campanas.compras SET cantidad = cardinality(v_numeros), monto = o.precio * cardinality(v_numeros) WHERE id_compra = p_compra;
      RETURN NULL;
    END $$;

    -- Ingreso de la compra en Contabilidad, con el centro de costo de la campaña.
    CREATE FUNCTION campanas.f_registrar_ingreso(p_compra integer) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      k record;
    BEGIN
      SELECT x.*, o.nombre AS oferta, c.id_parroquia, c.id_centro, c.titulo INTO k
        FROM campanas.compras x JOIN campanas.ofertas o ON o.id_oferta = x.id_oferta JOIN campanas.campanas c ON c.id_campana = o.id_campana WHERE x.id_compra = p_compra;
      IF k.monto <= 0 OR k.id_cuenta IS NULL THEN RETURN; END IF;
      PERFORM contabilidad.f_mov_auto(k.id_parroquia, 'TICKET', k.id_compra, 'INGRESO', 'CAMPANAS', k.id_cuenta, contabilidad.f_hoy(), k.monto, k.id_medio,
        'Compra ' || k.id_compra, format('%s · %s · %s ticket(s)', k.titulo, k.oferta, k.cantidad));
      UPDATE contabilidad.movimientos SET id_centro = k.id_centro WHERE origen = 'TICKET' AND id_origen = k.id_compra AND estado = 'REGISTRADO';
    END $$;

    -- Datos para avisar al comprador.
    CREATE FUNCTION campanas.f_aviso_compra(p_compra integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('id', k.id_compra, 'codigo', k.codigo, 'estado', k.estado, 'correo', k.correo, 'nombre', ${descifrar('k.nombre_cif', 'c.id_parroquia', 'k.version_clave')},
                                'campana', c.titulo, 'oferta', o.nombre, 'tipo', o.tipo, 'fecha_evento', o.fecha_evento, 'monto', k.monto, 'motivo', k.motivo,
                                'reserva_hasta', k.reserva_hasta, 'parroquia', p.nombre, 'correo_parroquia', p.correo, 'slug', w.slug,
                                'numeros', (SELECT COALESCE(jsonb_agg(t.numero ORDER BY t.numero), '[]'::jsonb) FROM campanas.tickets t WHERE t.id_compra = k.id_compra))
        FROM campanas.compras k JOIN campanas.ofertas o ON o.id_oferta = k.id_oferta JOIN campanas.campanas c ON c.id_campana = o.id_campana
        JOIN parroquia.parroquias p ON p.id_parroquia = c.id_parroquia LEFT JOIN web.paginas w ON w.id_parroquia = c.id_parroquia
       WHERE k.id_compra = p_compra
    $$;
    REVOKE ALL ON FUNCTION campanas.f_aviso_compra(integer), campanas.f_registrar_ingreso(integer), campanas.f_apartar(integer, integer, integer, integer[]) FROM PUBLIC, pc_app;
    -- La misma, para quien ve la campaña.
    CREATE FUNCTION campanas.f_aviso_compra_ve(p_compra integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT campanas.f_aviso_compra(k.id_compra) FROM campanas.compras k JOIN campanas.ofertas o ON o.id_oferta = k.id_oferta
       WHERE k.id_compra = p_compra AND campanas.f_ve(o.id_campana)
    $$;

    -- ---------------------------------------------------------------- consultas de la parroquia
    CREATE FUNCTION campanas.f_parametros() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('hoy', contabilidad.f_hoy(), 'puede_gestionar', campanas.f_gestiona(), 'consulta', campanas.f_consulta(),
        'grupos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.id_grupo, 'nombre', g.nombre) ORDER BY g.nombre), '[]'::jsonb)
                     FROM grupos.grupos g WHERE g.id_parroquia = workflow.f_ctx_parroquia() AND g.estado = 'ACTIVO'),
        'usuarios', (SELECT COALESCE(jsonb_agg(DISTINCT jsonb_build_object('id', u.id_usuario, 'nombre', u.nombres || ' ' || u.apellidos, 'descripcion', u.correo)), '[]'::jsonb)
                       FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_usuario u ON u.id_usuario = pu.id_usuario
                      WHERE pu.id_parroquia = workflow.f_ctx_parroquia() AND pu.estado_wf = 'ACTIVO' AND pu.perfil <> 'TRANSCRIPTOR'),
        'cuentas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cuenta, 'nombre', c.nombre, 'descripcion', concat_ws(' · ', c.banco, c.numero), 'tiene_qr', c.qr_archivo IS NOT NULL) ORDER BY c.nombre), '[]'::jsonb)
                      FROM contabilidad.cuentas c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
                     WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND t.codigo = 'BANCO' AND c.estado = 'ACTIVA'),
        'nueva', ${acciones('CAMPANAS', "'INICIAL'")})
       WHERE campanas.f_habilitado() AND (campanas.f_consulta() OR workflow.f_tiene_rol('CAMPANAS_RESPONSABLE'))
    $$;

    CREATE FUNCTION campanas.f_listar() RETURNS TABLE (id integer, titulo varchar, tipo varchar, desde date, hasta date, meta numeric, recaudado numeric, gastado numeric,
      publica boolean, por_confirmar integer, estado varchar, estado_descripcion varchar, estado_tono varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.id_campana, c.titulo, ${nombreClas('c.tipo')}, c.desde, c.hasta, c.meta, ${total('INGRESO', 'c.id_centro')}, ${total('GASTO', 'c.id_centro')}, c.publica,
             (SELECT count(*)::integer FROM campanas.compras k JOIN campanas.ofertas o ON o.id_oferta = k.id_oferta WHERE o.id_campana = c.id_campana AND k.estado = 'ENVIADA'),
             c.estado, e.descripcion, e.tono
        FROM campanas.campanas c JOIN workflow.wf_estados e ON e.tabla = 'CAMPANAS' AND e.estado = c.estado
       WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND campanas.f_ve(c.id_campana)
       ORDER BY c.estado <> 'ACTIVA', c.desde DESC
    $$;

    CREATE FUNCTION campanas.f_campana(p_campana integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      c campanas.campanas%ROWTYPE;
      v_resp boolean := campanas.f_responsable(p_campana);
    BEGIN
      IF NOT campanas.f_ve(p_campana) THEN RETURN NULL; END IF;
      PERFORM 1;
      SELECT * INTO c FROM campanas.campanas WHERE id_campana = p_campana;
      RETURN jsonb_build_object(
        'id', c.id_campana, 'titulo', c.titulo, 'tipo', c.tipo, 'tipo_nombre', ${nombreClas('c.tipo')}, 'descripcion', c.descripcion, 'meta', c.meta,
        'desde', c.desde, 'hasta', c.hasta, 'publica', c.publica, 'horas_reserva', c.horas_reserva, 'id_grupo', c.id_grupo,
        'grupo', (SELECT g.nombre FROM grupos.grupos g WHERE g.id_grupo = c.id_grupo), 'motivo', c.motivo, 'id_centro', c.id_centro,
        'estado', c.estado, 'estado_descripcion', (SELECT e.descripcion FROM workflow.wf_estados e WHERE e.tabla = 'CAMPANAS' AND e.estado = c.estado),
        'estado_tono', (SELECT e.tono FROM workflow.wf_estados e WHERE e.tabla = 'CAMPANAS' AND e.estado = c.estado),
        'acciones', CASE WHEN campanas.f_gestiona() THEN ${acciones('CAMPANAS', 'c.estado')} ELSE '[]'::jsonb END,
        'puede_gestionar', campanas.f_gestiona(), 'es_responsable', v_resp,
        'responsables', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', u.id_usuario, 'nombre', u.nombres || ' ' || u.apellidos) ORDER BY u.apellidos), '[]'::jsonb)
                           FROM campanas.responsables r JOIN workflow.wf_usuario u ON u.id_usuario = r.id_usuario WHERE r.id_campana = c.id_campana),
        'cuentas_pago', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', k.id_cuenta, 'nombre', k.nombre, 'descripcion', concat_ws(' · ', k.banco, k.numero)) ORDER BY x.orden), '[]'::jsonb)
                           FROM campanas.cuentas_pago x JOIN contabilidad.cuentas k ON k.id_cuenta = x.id_cuenta WHERE x.id_campana = c.id_campana),
        'recaudado', ${total('INGRESO', 'c.id_centro')}, 'gastado', ${total('GASTO', 'c.id_centro')},
        'ingresos', ${porCategoria('INGRESO', 'c.id_centro')}, 'gastos', ${porCategoria('GASTO', 'c.id_centro')},
        'movimientos', CASE WHEN campanas.f_consulta() THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', m.id_movimiento, 'numero', m.numero, 'fecha', m.fecha, 'tipo', m.tipo,
                           'categoria', k.nombre, 'monto', m.monto, 'descripcion', m.descripcion) ORDER BY m.fecha DESC, m.id_movimiento DESC), '[]'::jsonb)
                           FROM (SELECT * FROM contabilidad.movimientos WHERE id_centro = c.id_centro AND estado = 'REGISTRADO' AND tipo <> 'TRANSFERENCIA' ORDER BY fecha DESC, id_movimiento DESC LIMIT 200) m
                           LEFT JOIN contabilidad.categorias k ON k.id_categoria = m.id_categoria) ELSE '[]'::jsonb END,
        'ofertas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', o.id_oferta, 'tipo', o.tipo, 'nombre', o.nombre, 'descripcion', o.descripcion, 'precio', o.precio, 'cupo', o.cupo,
                         'fecha_evento', o.fecha_evento, 'venta_desde', o.venta_desde, 'venta_hasta', o.venta_hasta, 'max_por_compra', o.max_por_compra, 'en_linea', o.en_linea,
                         'vendidos', campanas.f_vendidos(o.id_oferta), 'ocupados', CASE WHEN o.tipo = 'RIFA' THEN to_jsonb(campanas.f_ocupados(o.id_oferta)) END,
                         'confirmados', (SELECT count(*) FROM campanas.tickets t JOIN campanas.compras k ON k.id_compra = t.id_compra WHERE t.id_oferta = o.id_oferta AND t.activo AND k.estado = 'CONFIRMADA'),
                         'usados', (SELECT count(*) FROM campanas.tickets t WHERE t.id_oferta = o.id_oferta AND t.activo AND t.usado_en IS NOT NULL),
                         'premios', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', pr.id_premio, 'descripcion', pr.descripcion, 'numero_ganador', pr.numero_ganador) ORDER BY pr.orden), '[]'::jsonb)
                                       FROM campanas.premios pr WHERE pr.id_oferta = o.id_oferta),
                         'estado', o.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
                         'acciones', CASE WHEN campanas.f_gestiona() THEN ${acciones('OFERTAS_CAMPANA', 'o.estado')} ELSE '[]'::jsonb END) ORDER BY o.fecha_evento, o.id_oferta), '[]'::jsonb)
                      FROM campanas.ofertas o JOIN workflow.wf_estados e ON e.tabla = 'OFERTAS_CAMPANA' AND e.estado = o.estado WHERE o.id_campana = c.id_campana),
        'nueva_oferta', CASE WHEN campanas.f_gestiona() AND c.estado = 'ACTIVA' THEN ${acciones('OFERTAS_CAMPANA', "'INICIAL'")} ELSE '[]'::jsonb END,
        'venta_local', CASE WHEN v_resp AND c.estado = 'ACTIVA' THEN ${acciones('COMPRAS_CAMPANA', "'INICIAL'")} ELSE '[]'::jsonb END,
        'compras', CASE WHEN v_resp OR campanas.f_consulta() THEN (SELECT COALESCE(jsonb_agg(x.fila ORDER BY x.orden, x.fecha DESC), '[]'::jsonb) FROM (
                      SELECT jsonb_build_object('id', k.id_compra, 'oferta', o.nombre, 'tipo', o.tipo, 'nombre', ${descifrar('k.nombre_cif', 'c.id_parroquia', 'k.version_clave')},
                               'telefono', k.telefono, 'correo', k.correo, 'cantidad', k.cantidad, 'monto', k.monto, 'canal', k.canal, 'cuenta', cu.nombre,
                               'numeros', (SELECT COALESCE(jsonb_agg(t.numero ORDER BY t.numero), '[]'::jsonb) FROM campanas.tickets t WHERE t.id_compra = k.id_compra),
                               'tiene_comprobante', k.comprobante_archivo IS NOT NULL, 'reserva_hasta', k.reserva_hasta, 'motivo', k.motivo, 'fecha', k.fecha_creado,
                               'estado', k.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
                               'acciones', CASE WHEN v_resp THEN ${acciones('COMPRAS_CAMPANA', 'k.estado')} ELSE '[]'::jsonb END) AS fila,
                             CASE k.estado WHEN 'ENVIADA' THEN 0 WHEN 'RESERVADA' THEN 1 ELSE 2 END AS orden, k.fecha_creado AS fecha
                        FROM campanas.compras k JOIN campanas.ofertas o ON o.id_oferta = k.id_oferta
                        JOIN workflow.wf_estados e ON e.tabla = 'COMPRAS_CAMPANA' AND e.estado = k.estado LEFT JOIN contabilidad.cuentas cu ON cu.id_cuenta = k.id_cuenta
                       WHERE o.id_campana = c.id_campana AND (k.estado NOT IN ('VENCIDA') OR k.fecha_creado > now() - interval '7 days')
                       ORDER BY CASE k.estado WHEN 'ENVIADA' THEN 0 WHEN 'RESERVADA' THEN 1 ELSE 2 END, k.fecha_creado DESC LIMIT 500) x) ELSE '[]'::jsonb END);
    END $$;

    CREATE FUNCTION campanas.f_comprobante(p_compra integer) RETURNS TABLE (archivo varchar, tipo varchar, id_parroquia integer)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT k.comprobante_archivo, k.comprobante_tipo, c.id_parroquia FROM campanas.compras k JOIN campanas.ofertas o ON o.id_oferta = k.id_oferta JOIN campanas.campanas c ON c.id_campana = o.id_campana
       WHERE k.id_compra = p_compra AND k.comprobante_archivo IS NOT NULL AND (campanas.f_responsable(c.id_campana) OR campanas.f_consulta()) AND c.id_parroquia = workflow.f_ctx_parroquia()
    $$;

    -- Control de un ticket en la puerta o para cobrar un premio.
    CREATE FUNCTION campanas.f_ticket(p_codigo varchar) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('codigo', t.codigo, 'numero', t.numero, 'activo', t.activo, 'usado_en', t.usado_en,
               'usado_por', (SELECT u.nombres || ' ' || u.apellidos FROM workflow.wf_usuario u WHERE u.id_usuario = t.id_usado_por),
               'compra', k.id_compra, 'estado_compra', k.estado, 'nombre', ${descifrar('k.nombre_cif', 'c.id_parroquia', 'k.version_clave')},
               'oferta', o.nombre, 'tipo', o.tipo, 'fecha_evento', o.fecha_evento, 'campana', c.titulo, 'id_campana', c.id_campana,
               'premio', (SELECT pr.descripcion FROM campanas.premios pr WHERE pr.id_ticket = t.id_ticket),
               'valido', t.activo AND k.estado = 'CONFIRMADA')
        FROM campanas.tickets t JOIN campanas.compras k ON k.id_compra = t.id_compra JOIN campanas.ofertas o ON o.id_oferta = t.id_oferta JOIN campanas.campanas c ON c.id_campana = o.id_campana
       WHERE t.codigo = lower(p_codigo) AND c.id_parroquia = workflow.f_ctx_parroquia() AND campanas.f_responsable(c.id_campana)
    $$;

    CREATE PROCEDURE campanas.p_usar_ticket(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      t record;
    BEGIN
      SELECT x.*, k.estado AS estado_compra, o.tipo, c.id_campana INTO t FROM campanas.tickets x JOIN campanas.compras k ON k.id_compra = x.id_compra
        JOIN campanas.ofertas o ON o.id_oferta = x.id_oferta JOIN campanas.campanas c ON c.id_campana = o.id_campana
       WHERE x.codigo = lower(COALESCE(j ->> 'codigo', '')) AND c.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF x;
      IF t.id_ticket IS NULL OR NOT campanas.f_responsable(t.id_campana) THEN ${DENEGADO} END IF;
      IF NOT t.activo OR t.estado_compra <> 'CONFIRMADA' THEN notificacion := 'El ticket no es válido'; RETURN; END IF;
      IF t.tipo <> 'ENTRADA' THEN notificacion := 'Sólo las entradas se marcan como usadas'; RETURN; END IF;
      IF t.usado_en IS NOT NULL THEN notificacion := format('Esta entrada ya se usó el %s', to_char(t.usado_en AT TIME ZONE 'America/La_Paz', 'DD/MM/YYYY HH24:MI')); RETURN; END IF;
      UPDATE campanas.tickets SET usado_en = now(), id_usado_por = workflow.f_ctx_usuario() WHERE id_ticket = t.id_ticket;
      datoadicional := t.id_ticket; correcto := true; codigoresultado := 200; notificacion := 'Entrada válida: queda marcada como usada';
    END $procedure$;

    -- ---------------------------------------------------------------- gestión
    CREATE PROCEDURE campanas.p_gestion_campana(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      c campanas.campanas%ROWTYPE;
      v_sig varchar;
      v_desde date;
      v_hasta date;
      v_meta numeric;
      v_grupo integer := NULLIF(j ->> 'id_grupo', '')::integer;
      v_horas integer;
      v_centro integer;
      v_hoy date := contabilidad.f_hoy();
      x jsonb;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO c FROM campanas.campanas WHERE id_campana = NULLIF(j ->> 'id', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(c.estado, 'INICIAL'), v_tr, 'CAMPANAS');
      IF v_sig IS NULL OR (c.id_campana IS NULL) <> (v_tr = 'CREAR_CAMPANA') THEN ${DENEGADO} END IF;

      IF v_tr IN ('CERRAR_CAMPANA', 'CANCELAR_CAMPANA') THEN
        IF v_tr = 'CANCELAR_CAMPANA' THEN
          IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
          IF EXISTS (SELECT 1 FROM campanas.compras k JOIN campanas.ofertas o ON o.id_oferta = k.id_oferta WHERE o.id_campana = c.id_campana AND k.estado IN ('CONFIRMADA', 'ENVIADA')) THEN
            notificacion := 'La campaña tiene ventas confirmadas o por confirmar: anúlelas o recházelas antes de cancelarla'; RETURN;
          END IF;
        ELSIF EXISTS (SELECT 1 FROM campanas.compras k JOIN campanas.ofertas o ON o.id_oferta = k.id_oferta WHERE o.id_campana = c.id_campana AND k.estado = 'ENVIADA') THEN
          notificacion := 'Hay comprobantes por confirmar: confírmelos o recházelos antes de cerrar la campaña'; RETURN;
        END IF;
        WITH v AS (UPDATE campanas.compras k SET estado = 'VENCIDA', transaccion = v_tr, fecha_modificado = now() FROM campanas.ofertas o
                    WHERE o.id_oferta = k.id_oferta AND o.id_campana = c.id_campana AND k.estado = 'RESERVADA' RETURNING k.id_compra)
        UPDATE campanas.tickets t SET activo = false FROM v WHERE t.id_compra = v.id_compra;
        UPDATE campanas.ofertas SET estado = 'CERRADA', transaccion = v_tr, fecha_modificado = now() WHERE id_campana = c.id_campana AND estado = 'ACTIVA';
        UPDATE contabilidad.centros_costo SET estado = 'INACTIVO', transaccion = 'INHABILITAR_CENTRO', fecha_modificado = now() WHERE id_centro = c.id_centro;
        UPDATE campanas.campanas SET estado = v_sig, transaccion = v_tr, motivo = NULLIF(btrim(j ->> 'motivo'), ''), publica = CASE WHEN v_sig = 'CANCELADA' THEN false ELSE publica END,
               id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_campana = c.id_campana;
        datoadicional := c.id_campana; correcto := true; codigoresultado := 200;
        notificacion := CASE v_sig WHEN 'CERRADA' THEN 'Campaña cerrada: ya no se venden tickets ni se cargan movimientos a su centro de costo' ELSE 'Campaña cancelada' END; RETURN;
      END IF;

      IF length(btrim(COALESCE(j ->> 'titulo', ''))) NOT BETWEEN 3 AND 160 THEN notificacion := 'Indique el nombre de la campaña'; RETURN; END IF;
      IF NOT ${enGrupo('TIPO_CAMPANA', "NULLIF(j ->> 'tipo', '')::integer")} THEN notificacion := 'Elija el tipo de campaña'; RETURN; END IF;
      IF length(COALESCE(j ->> 'descripcion', '')) > 3000 THEN notificacion := 'La descripción puede tener hasta 3.000 caracteres'; RETURN; END IF;
      IF NULLIF(j ->> 'meta', '') IS NOT NULL THEN
        IF (j ->> 'meta') !~ '^[0-9]{1,10}([.][0-9]{1,2})?$' OR (j ->> 'meta')::numeric <= 0 THEN notificacion := 'La meta debe ser un monto mayor a cero'; RETURN; END IF;
        v_meta := (j ->> 'meta')::numeric;
      END IF;
      BEGIN
        v_desde := (j ->> 'desde')::date; v_hasta := NULLIF(j ->> 'hasta', '')::date;
      EXCEPTION WHEN OTHERS THEN notificacion := 'Revise las fechas'; RETURN;
      END;
      IF v_desde IS NULL THEN notificacion := 'Indique la fecha de inicio'; RETURN; END IF;
      IF v_desde IS DISTINCT FROM c.desde AND (v_desde < v_hoy - 365 OR v_desde > v_hoy + 365) THEN notificacion := 'El inicio puede ser de hasta un año atrás o un año adelante'; RETURN; END IF;
      IF v_hasta IS NOT NULL AND v_hasta < v_desde THEN notificacion := 'El fin no puede ser anterior al inicio'; RETURN; END IF;
      IF COALESCE(j ->> 'horas_reserva', '') !~ '^[0-9]{1,3}$' OR (j ->> 'horas_reserva')::integer NOT BETWEEN 1 AND 168 THEN notificacion := 'El plazo para pagar va de 1 a 168 horas (una semana)'; RETURN; END IF;
      v_horas := (j ->> 'horas_reserva')::integer;
      IF v_grupo IS NOT NULL AND NOT EXISTS (SELECT 1 FROM grupos.grupos WHERE id_grupo = v_grupo AND id_parroquia = v_p AND estado = 'ACTIVO') THEN notificacion := 'Elija un grupo habilitado'; RETURN; END IF;
      IF jsonb_typeof(COALESCE(j -> 'responsables', '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(j -> 'responsables', '[]'::jsonb)) > 20 THEN notificacion := 'Elija hasta 20 responsables'; RETURN; END IF;
      FOR x IN SELECT * FROM jsonb_array_elements(COALESCE(j -> 'responsables', '[]'::jsonb)) LOOP
        IF NOT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario pu WHERE pu.id_usuario = (x #>> '{}')::integer AND pu.id_parroquia = v_p AND pu.estado_wf = 'ACTIVO') THEN
          notificacion := 'Elija responsables que sean usuarios de la parroquia'; RETURN;
        END IF;
      END LOOP;
      IF jsonb_typeof(COALESCE(j -> 'cuentas_pago', '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(j -> 'cuentas_pago', '[]'::jsonb)) > 5 THEN notificacion := 'Elija hasta 5 cuentas para pagar'; RETURN; END IF;
      FOR x IN SELECT * FROM jsonb_array_elements(COALESCE(j -> 'cuentas_pago', '[]'::jsonb)) LOOP
        IF NOT EXISTS (SELECT 1 FROM contabilidad.cuentas k JOIN parametricas.par_clasificador t ON t.id_clasificador = k.tipo
                        WHERE k.id_cuenta = (x #>> '{}')::integer AND k.id_parroquia = v_p AND t.codigo = 'BANCO' AND k.estado = 'ACTIVA' AND k.qr_archivo IS NOT NULL) THEN
          notificacion := 'Elija cuentas de banco de Contabilidad que tengan QR'; RETURN;
        END IF;
      END LOOP;

      IF c.id_campana IS NULL THEN
        INSERT INTO contabilidad.centros_costo (id_parroquia, tipo, nombre, estado, transaccion, id_creado_por)
        VALUES (v_p, parametricas.f_clasificador_id('TIPO_CENTRO_COSTO', 'CAMPANA'), left(btrim(j ->> 'titulo'), 120), 'ACTIVO', 'CREAR_CENTRO', workflow.f_ctx_usuario())
        RETURNING id_centro INTO v_centro;
        INSERT INTO campanas.campanas (id_parroquia, titulo, tipo, desde, id_centro, estado, transaccion, id_creado_por)
        VALUES (v_p, btrim(j ->> 'titulo'), (j ->> 'tipo')::integer, v_desde, v_centro, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING * INTO c;
      ELSE
        UPDATE contabilidad.centros_costo SET nombre = left(btrim(j ->> 'titulo'), 120), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_centro = c.id_centro;
      END IF;
      UPDATE campanas.campanas SET titulo = btrim(j ->> 'titulo'), tipo = (j ->> 'tipo')::integer, descripcion = NULLIF(btrim(j ->> 'descripcion'), ''), meta = v_meta,
             desde = v_desde, hasta = v_hasta, id_grupo = v_grupo, publica = COALESCE((j ->> 'publica')::boolean, false), horas_reserva = v_horas, transaccion = v_tr,
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_campana = c.id_campana;
      DELETE FROM campanas.responsables WHERE id_campana = c.id_campana;
      INSERT INTO campanas.responsables (id_campana, id_usuario) SELECT DISTINCT c.id_campana, (y #>> '{}')::integer FROM jsonb_array_elements(COALESCE(j -> 'responsables', '[]'::jsonb)) y;
      DELETE FROM campanas.cuentas_pago WHERE id_campana = c.id_campana;
      INSERT INTO campanas.cuentas_pago (id_campana, id_cuenta, orden)
      SELECT c.id_campana, (y #>> '{}')::integer, min(o) FROM jsonb_array_elements(COALESCE(j -> 'cuentas_pago', '[]'::jsonb)) WITH ORDINALITY AS t(y, o) GROUP BY 2;
      datoadicional := c.id_campana; correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN v_tr = 'CREAR_CAMPANA' THEN 'Campaña creada con su centro de costo en Contabilidad' ELSE 'Campaña guardada' END;
    END $procedure$;

    CREATE PROCEDURE campanas.p_gestion_oferta(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      o campanas.ofertas%ROWTYPE;
      c campanas.campanas%ROWTYPE;
      v_sig varchar;
      v_tipo text;
      v_precio numeric;
      v_cupo integer;
      v_max integer;
      v_evento date;
      v_vd date;
      v_vh date;
      v_tope integer;
      x jsonb;
      v_ganadores text := '';
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO o FROM campanas.ofertas WHERE id_oferta = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      SELECT * INTO c FROM campanas.campanas WHERE id_campana = COALESCE(o.id_campana, NULLIF(j ->> 'id_campana', '')::integer) AND id_parroquia = v_p;
      IF c.id_campana IS NULL THEN ${DENEGADO} END IF;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(o.estado, 'INICIAL'), v_tr, 'OFERTAS_CAMPANA');
      IF v_sig IS NULL OR (o.id_oferta IS NULL) <> (v_tr = 'CREAR_OFERTA') THEN ${DENEGADO} END IF;

      IF v_tr = 'CERRAR_OFERTA' THEN
        WITH v AS (UPDATE campanas.compras SET estado = 'VENCIDA', transaccion = v_tr, fecha_modificado = now() WHERE id_oferta = o.id_oferta AND estado = 'RESERVADA' RETURNING id_compra)
        UPDATE campanas.tickets t SET activo = false FROM v WHERE t.id_compra = v.id_compra;
        UPDATE campanas.ofertas SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_oferta = o.id_oferta;
        datoadicional := o.id_oferta; correcto := true; codigoresultado := 200; notificacion := 'Venta cerrada'; RETURN;
      END IF;

      IF v_tr = 'REGISTRAR_GANADORES' THEN
        IF o.tipo <> 'RIFA' THEN notificacion := 'Sólo las rifas tienen ganadores'; RETURN; END IF;
        IF o.fecha_evento > contabilidad.f_hoy() THEN notificacion := format('El sorteo es el %s: registre los ganadores desde ese día', to_char(o.fecha_evento, 'DD/MM/YYYY')); RETURN; END IF;
        IF jsonb_typeof(COALESCE(j -> 'ganadores', '[]'::jsonb)) <> 'array' THEN notificacion := 'Indique los ganadores'; RETURN; END IF;
        IF (SELECT count(*) <> count(DISTINCT y ->> 'numero') FROM jsonb_array_elements(j -> 'ganadores') y WHERE NULLIF(y ->> 'numero', '') IS NOT NULL) THEN
          notificacion := 'Un número no puede ganar dos premios'; RETURN;
        END IF;
        FOR x IN SELECT * FROM jsonb_array_elements(j -> 'ganadores') LOOP
          IF NOT EXISTS (SELECT 1 FROM campanas.premios WHERE id_premio = NULLIF(x ->> 'id_premio', '')::integer AND id_oferta = o.id_oferta) THEN notificacion := 'Elija el premio'; RETURN; END IF;
          IF NULLIF(x ->> 'numero', '') IS NULL THEN
            UPDATE campanas.premios SET numero_ganador = NULL, id_ticket = NULL WHERE id_premio = (x ->> 'id_premio')::integer;
            CONTINUE;
          END IF;
          IF (x ->> 'numero') !~ '^[0-9]{1,6}$' THEN notificacion := 'Indique números válidos'; RETURN; END IF;
          IF NOT EXISTS (SELECT 1 FROM campanas.tickets t JOIN campanas.compras k ON k.id_compra = t.id_compra
                          WHERE t.id_oferta = o.id_oferta AND t.numero = (x ->> 'numero')::integer AND t.activo AND k.estado = 'CONFIRMADA') THEN
            v_ganadores := v_ganadores || (x ->> 'numero') || ' ';
            CONTINUE;
          END IF;
          UPDATE campanas.premios SET numero_ganador = (x ->> 'numero')::integer,
                 id_ticket = (SELECT t.id_ticket FROM campanas.tickets t WHERE t.id_oferta = o.id_oferta AND t.numero = (x ->> 'numero')::integer AND t.activo)
           WHERE id_premio = (x ->> 'id_premio')::integer;
        END LOOP;
        IF v_ganadores <> '' THEN RAISE EXCEPTION USING MESSAGE = 'No se vendieron estos números: ' || btrim(v_ganadores), ERRCODE = 'P0002'; END IF;
        UPDATE campanas.ofertas SET transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_oferta = o.id_oferta;
        datoadicional := o.id_oferta; correcto := true; codigoresultado := 200; notificacion := 'Ganadores registrados'; RETURN;
      END IF;

      IF c.estado <> 'ACTIVA' THEN notificacion := 'La campaña ya no está en curso'; RETURN; END IF;
      v_tipo := COALESCE(o.tipo, j ->> 'tipo');
      IF v_tipo NOT IN ('ENTRADA', 'RIFA') THEN notificacion := 'Elija si es una entrada o una rifa'; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'nombre', ''))) NOT BETWEEN 3 AND 120 THEN notificacion := 'Indique el nombre'; RETURN; END IF;
      IF length(COALESCE(j ->> 'descripcion', '')) > 1000 THEN notificacion := 'La descripción puede tener hasta 1.000 caracteres'; RETURN; END IF;
      IF COALESCE(j ->> 'precio', '') !~ '^[0-9]{1,6}([.][0-9]{1,2})?$' THEN notificacion := 'Indique el precio (0 si es gratis)'; RETURN; END IF;
      v_precio := (j ->> 'precio')::numeric;
      IF COALESCE(j ->> 'cupo', '') !~ '^[0-9]{1,6}$' OR (j ->> 'cupo')::integer NOT BETWEEN 1 AND (CASE v_tipo WHEN 'RIFA' THEN 10000 ELSE 100000 END) THEN
        notificacion := CASE v_tipo WHEN 'RIFA' THEN 'La rifa puede tener de 1 a 10.000 números' ELSE 'El cupo va de 1 a 100.000' END; RETURN;
      END IF;
      v_cupo := (j ->> 'cupo')::integer;
      IF o.id_oferta IS NOT NULL THEN
        v_tope := (SELECT COALESCE(max(t.numero), 0) FROM campanas.tickets t WHERE t.id_oferta = o.id_oferta AND t.activo);
        IF v_cupo < v_tope THEN notificacion := format('Ya se vendió o reservó hasta el número %s: el cupo no puede ser menor', v_tope); RETURN; END IF;
        IF v_precio <> o.precio AND EXISTS (SELECT 1 FROM campanas.tickets t WHERE t.id_oferta = o.id_oferta AND t.activo) THEN notificacion := 'Ya hay ventas: el precio no se puede cambiar'; RETURN; END IF;
      END IF;
      IF COALESCE(j ->> 'max_por_compra', '') !~ '^[0-9]{1,3}$' OR (j ->> 'max_por_compra')::integer NOT BETWEEN 1 AND 100 THEN notificacion := 'El máximo por compra va de 1 a 100'; RETURN; END IF;
      v_max := (j ->> 'max_por_compra')::integer;
      BEGIN
        v_evento := (j ->> 'fecha_evento')::date; v_vd := (j ->> 'venta_desde')::date; v_vh := (j ->> 'venta_hasta')::date;
      EXCEPTION WHEN OTHERS THEN notificacion := 'Revise las fechas'; RETURN;
      END;
      IF v_evento IS NULL THEN notificacion := CASE v_tipo WHEN 'RIFA' THEN 'Indique la fecha del sorteo' ELSE 'Indique la fecha del evento' END; RETURN; END IF;
      IF v_vd IS NULL OR v_vh IS NULL THEN notificacion := 'Indique desde y hasta cuándo se vende'; RETURN; END IF;
      IF v_vh < v_vd THEN notificacion := 'El fin de la venta no puede ser anterior a su inicio'; RETURN; END IF;
      IF v_vh > v_evento THEN notificacion := CASE v_tipo WHEN 'RIFA' THEN 'La venta termina, como tarde, el día del sorteo' ELSE 'La venta termina, como tarde, el día del evento' END; RETURN; END IF;
      IF COALESCE((j ->> 'en_linea')::boolean, false) AND v_precio > 0 AND NOT EXISTS (SELECT 1 FROM campanas.cuentas_pago WHERE id_campana = c.id_campana) THEN
        notificacion := 'Para vender en línea, la campaña necesita cuentas de banco con QR'; RETURN;
      END IF;
      IF v_tipo = 'RIFA' AND (jsonb_typeof(COALESCE(j -> 'premios', '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(j -> 'premios', '[]'::jsonb)) NOT BETWEEN 1 AND 20) THEN
        notificacion := 'La rifa lleva de 1 a 20 premios'; RETURN;
      END IF;
      IF v_tipo = 'RIFA' AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(j -> 'premios') y WHERE length(btrim(y)) NOT BETWEEN 2 AND 200) THEN notificacion := 'Describa cada premio'; RETURN; END IF;
      IF v_tipo = 'RIFA' AND o.id_oferta IS NOT NULL AND EXISTS (SELECT 1 FROM campanas.premios WHERE id_oferta = o.id_oferta AND numero_ganador IS NOT NULL) THEN
        notificacion := 'La rifa ya tiene ganadores: no se puede editar'; RETURN;
      END IF;

      IF o.id_oferta IS NULL THEN
        INSERT INTO campanas.ofertas (id_campana, tipo, nombre, precio, cupo, fecha_evento, venta_desde, venta_hasta, estado, transaccion, id_creado_por)
        VALUES (c.id_campana, v_tipo, btrim(j ->> 'nombre'), v_precio, v_cupo, v_evento, v_vd, v_vh, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING * INTO o;
      END IF;
      UPDATE campanas.ofertas SET nombre = btrim(j ->> 'nombre'), descripcion = NULLIF(btrim(j ->> 'descripcion'), ''), precio = v_precio, cupo = v_cupo, fecha_evento = v_evento,
             venta_desde = v_vd, venta_hasta = v_vh, max_por_compra = v_max, en_linea = COALESCE((j ->> 'en_linea')::boolean, false), transaccion = v_tr,
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_oferta = o.id_oferta;
      IF v_tipo = 'RIFA' THEN
        DELETE FROM campanas.premios WHERE id_oferta = o.id_oferta;
        INSERT INTO campanas.premios (id_oferta, orden, descripcion) SELECT o.id_oferta, i, btrim(y) FROM jsonb_array_elements_text(j -> 'premios') WITH ORDINALITY AS t(y, i);
      END IF;
      datoadicional := o.id_oferta; correcto := true; codigoresultado := 200; notificacion := CASE v_tipo WHEN 'RIFA' THEN 'Rifa guardada' ELSE 'Entrada guardada' END;
    END $procedure$;

    CREATE PROCEDURE campanas.p_gestion_compra(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      k campanas.compras%ROWTYPE;
      o campanas.ofertas%ROWTYPE;
      c campanas.campanas%ROWTYPE;
      v_sig varchar;
      v_nombre text := btrim(regexp_replace(COALESCE(j ->> 'nombre', ''), '\s+', ' ', 'g'));
      v_tel text := NULLIF(btrim(COALESCE(j ->> 'telefono', '')), '');
      v_correo text := NULLIF(lower(btrim(COALESCE(j ->> 'correo', ''))), '');
      v_medio text := j ->> 'medio';
      v_cuenta integer;
      v_version integer;
      v_err text;
      v_numeros integer[];
      v_hoy date := contabilidad.f_hoy();
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO k FROM campanas.compras WHERE id_compra = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      SELECT * INTO o FROM campanas.ofertas WHERE id_oferta = COALESCE(k.id_oferta, NULLIF(j ->> 'id_oferta', '')::integer);
      SELECT * INTO c FROM campanas.campanas WHERE id_campana = o.id_campana AND id_parroquia = v_p;
      IF c.id_campana IS NULL OR NOT campanas.f_responsable(c.id_campana) THEN ${DENEGADO} END IF;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(k.estado, 'INICIAL'), v_tr, 'COMPRAS_CAMPANA');
      IF v_sig IS NULL OR (k.id_compra IS NULL) <> (v_tr = 'VENDER_LOCAL') THEN ${DENEGADO} END IF;

      IF v_tr = 'CONFIRMAR_COMPRA' THEN
        UPDATE campanas.compras SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_compra = k.id_compra;
        PERFORM campanas.f_registrar_ingreso(k.id_compra);
        datoadicional := k.id_compra; correcto := true; codigoresultado := 200; notificacion := 'Pago confirmado: el comprador recibe sus tickets'; RETURN;
      END IF;
      IF v_tr IN ('RECHAZAR_COMPRA', 'ANULAR_COMPRA') THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
        IF v_tr = 'ANULAR_COMPRA' AND contabilidad.f_auto_cerrado(v_p, 'TICKET', k.id_compra) THEN notificacion := 'El mes del ingreso ya se cerró en Contabilidad: no se puede anular'; RETURN; END IF;
        IF v_tr = 'ANULAR_COMPRA' AND EXISTS (SELECT 1 FROM campanas.premios pr JOIN campanas.tickets t ON t.id_ticket = pr.id_ticket WHERE t.id_compra = k.id_compra) THEN
          notificacion := 'Un número de esta compra ganó un premio: no se puede anular'; RETURN;
        END IF;
        UPDATE campanas.compras SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_compra = k.id_compra;
        UPDATE campanas.tickets SET activo = false WHERE id_compra = k.id_compra;
        IF v_tr = 'ANULAR_COMPRA' THEN PERFORM contabilidad.f_mov_anular('TICKET', k.id_compra, 'Compra anulada: ' || btrim(j ->> 'motivo')); END IF;
        datoadicional := k.id_compra; correcto := true; codigoresultado := 200;
        notificacion := CASE v_tr WHEN 'RECHAZAR_COMPRA' THEN 'Pago rechazado: los números quedan libres' ELSE 'Compra anulada y su ingreso revertido' END; RETURN;
      END IF;

      -- Venta en la parroquia: queda confirmada al instante.
      IF c.estado <> 'ACTIVA' OR o.estado <> 'ACTIVA' THEN notificacion := 'La venta está cerrada'; RETURN; END IF;
      IF v_hoy NOT BETWEEN o.venta_desde AND o.venta_hasta THEN
        notificacion := format('Se vende del %s al %s', to_char(o.venta_desde, 'DD/MM/YYYY'), to_char(o.venta_hasta, 'DD/MM/YYYY')); RETURN;
      END IF;
      IF length(v_nombre) NOT BETWEEN 3 AND 120 THEN notificacion := 'Indique el nombre del comprador'; RETURN; END IF;
      IF v_tel IS NOT NULL AND NOT COALESCE(parametricas.f_telefono_valido(v_tel), false) THEN notificacion := 'El celular debe tener 8 dígitos y no iniciar en 0'; RETURN; END IF;
      IF v_correo IS NOT NULL AND (length(v_correo) > 200 OR NOT COALESCE(parametricas.f_correo_valido(v_correo), false)) THEN notificacion := 'Indique un correo válido'; RETURN; END IF;
      IF o.precio > 0 THEN
        IF v_medio = 'EFECTIVO' THEN
          v_cuenta := contabilidad.f_caja_de(v_p, workflow.f_ctx_usuario());
        ELSIF v_medio IN ('QR', 'TRANSFERENCIA') THEN
          SELECT x.id_cuenta INTO v_cuenta FROM contabilidad.cuentas x JOIN parametricas.par_clasificador t ON t.id_clasificador = x.tipo
           WHERE x.id_cuenta = NULLIF(j ->> 'id_cuenta', '')::integer AND x.id_parroquia = v_p AND t.codigo = 'BANCO' AND x.estado = 'ACTIVA';
          IF v_cuenta IS NULL THEN notificacion := 'Elija la cuenta de banco que recibió el pago'; RETURN; END IF;
        ELSE
          notificacion := 'Elija cómo pagó'; RETURN;
        END IF;
      END IF;
      IF o.tipo = 'RIFA' THEN
        v_numeros := ARRAY(SELECT (y #>> '{}')::integer FROM jsonb_array_elements(COALESCE(j -> 'numeros', '[]'::jsonb)) y WHERE (y #>> '{}') ~ '^[0-9]{1,6}$');
        IF cardinality(v_numeros) <> jsonb_array_length(COALESCE(j -> 'numeros', '[]'::jsonb)) THEN notificacion := 'Indique números válidos'; RETURN; END IF;
      ELSIF COALESCE(j ->> 'cantidad', '') !~ '^[0-9]{1,3}$' OR (j ->> 'cantidad')::integer NOT BETWEEN 1 AND 100 THEN
        notificacion := 'Indique la cantidad'; RETURN;
      END IF;
      v_version := parroquia.f_version_escritura(v_p);
      INSERT INTO campanas.compras (id_oferta, codigo, version_clave, nombre_cif, telefono, correo, cantidad, monto, canal, id_cuenta, id_medio, estado, transaccion, id_creado_por)
      VALUES (o.id_oferta, encode(extensiones.gen_random_bytes(18), 'hex'), v_version, extensiones.pgp_sym_encrypt(v_nombre, parroquia.f_clave_interna(v_p, v_version), '${PGP}'),
              v_tel, v_correo, 1, 0, 'LOCAL', v_cuenta, CASE WHEN o.precio > 0 THEN parametricas.f_clasificador_id('MEDIO_PAGO', v_medio) END, v_sig, v_tr, workflow.f_ctx_usuario())
      RETURNING * INTO k;
      v_err := campanas.f_apartar(k.id_compra, o.id_oferta, NULLIF(j ->> 'cantidad', '')::integer, v_numeros);
      IF v_err IS NOT NULL THEN RAISE EXCEPTION USING MESSAGE = v_err, ERRCODE = 'P0002'; END IF;
      PERFORM campanas.f_registrar_ingreso(k.id_compra);
      datoadicional := k.id_compra; correcto := true; codigoresultado := 200; notificacion := 'Venta registrada';
    END $procedure$;

    -- ---------------------------------------------------------------- público
    -- Campañas publicadas de una parroquia, para su página.
    CREATE FUNCTION campanas.f_publicas(p_parroquia integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN pastoral.f_tiene_modulo(p_parroquia, 'CAMPANAS') THEN
        (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_campana, 'titulo', c.titulo, 'tipo', ${nombreClas('c.tipo')}, 'descripcion', left(c.descripcion, 300),
                  'meta', c.meta, 'recaudado', ${total('INGRESO', 'c.id_centro')}, 'desde', c.desde, 'hasta', c.hasta,
                  'a_la_venta', EXISTS (SELECT 1 FROM campanas.ofertas o WHERE o.id_campana = c.id_campana AND o.estado = 'ACTIVA' AND o.en_linea
                                          AND contabilidad.f_hoy() BETWEEN o.venta_desde AND o.venta_hasta)) ORDER BY c.desde DESC), '[]'::jsonb)
           FROM campanas.campanas c WHERE c.id_parroquia = p_parroquia AND c.publica AND c.estado IN ('ACTIVA', 'CERRADA')
            AND (c.estado = 'ACTIVA' OR c.fecha_modificado > now() - interval '90 days'))
      ELSE '[]'::jsonb END
    $$;

    CREATE FUNCTION campanas.f_id_publica(p_slug varchar, p_campana integer) RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.id_campana FROM campanas.campanas c JOIN web.paginas w ON w.id_parroquia = c.id_parroquia JOIN parroquia.parroquias p ON p.id_parroquia = c.id_parroquia AND p.estado = 'ACTIVA'
       WHERE w.slug = lower(p_slug) AND c.id_campana = p_campana AND c.publica AND c.estado IN ('ACTIVA', 'CERRADA') AND pastoral.f_tiene_modulo(c.id_parroquia, 'CAMPANAS')
    $$;

    CREATE FUNCTION campanas.f_campana_publica(p_slug varchar, p_campana integer) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_id integer := campanas.f_id_publica(p_slug, p_campana);
      c campanas.campanas%ROWTYPE;
    BEGIN
      IF v_id IS NULL THEN RETURN NULL; END IF;
      SELECT * INTO c FROM campanas.campanas WHERE id_campana = v_id;
      PERFORM campanas.f_vencer_reservas(o.id_oferta) FROM campanas.ofertas o WHERE o.id_campana = v_id AND o.estado = 'ACTIVA';
      RETURN jsonb_build_object('id', c.id_campana, 'titulo', c.titulo, 'tipo', ${nombreClas('c.tipo')}, 'descripcion', c.descripcion, 'meta', c.meta, 'desde', c.desde, 'hasta', c.hasta,
        'estado', c.estado, 'parroquia', (SELECT nombre FROM parroquia.parroquias WHERE id_parroquia = c.id_parroquia),
        'paleta', (SELECT pl.atributos FROM web.paginas w JOIN parametricas.par_clasificador pl ON pl.id_clasificador = w.id_paleta WHERE w.id_parroquia = c.id_parroquia AND pastoral.f_tiene_modulo(c.id_parroquia, 'WEB')),
        'recaudado', ${total('INGRESO', 'c.id_centro')}, 'gastado', ${total('GASTO', 'c.id_centro')}, 'gastos', ${porCategoria('GASTO', 'c.id_centro')},
        'cuentas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', k.id_cuenta, 'nombre', k.nombre, 'banco', k.banco, 'numero', k.numero) ORDER BY x.orden), '[]'::jsonb)
                      FROM campanas.cuentas_pago x JOIN contabilidad.cuentas k ON k.id_cuenta = x.id_cuenta AND k.estado = 'ACTIVA' AND k.qr_archivo IS NOT NULL WHERE x.id_campana = c.id_campana),
        'horas_reserva', c.horas_reserva,
        'ofertas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', o.id_oferta, 'tipo', o.tipo, 'nombre', o.nombre, 'descripcion', o.descripcion, 'precio', o.precio, 'cupo', o.cupo,
                         'fecha_evento', o.fecha_evento, 'venta_desde', o.venta_desde, 'venta_hasta', o.venta_hasta, 'max_por_compra', o.max_por_compra,
                         'a_la_venta', c.estado = 'ACTIVA' AND o.estado = 'ACTIVA' AND o.en_linea AND contabilidad.f_hoy() BETWEEN o.venta_desde AND o.venta_hasta,
                         'disponibles', o.cupo - campanas.f_vendidos(o.id_oferta),
                         'ocupados', CASE WHEN o.tipo = 'RIFA' THEN to_jsonb(campanas.f_ocupados(o.id_oferta)) END,
                         'premios', (SELECT COALESCE(jsonb_agg(jsonb_build_object('descripcion', pr.descripcion, 'numero_ganador', pr.numero_ganador,
                                        'ganador', CASE WHEN k.id_compra IS NOT NULL THEN (SELECT string_agg(left(w, 1) || '.', ' ')
                                                     FROM regexp_split_to_table(${descifrar('k.nombre_cif', 'c.id_parroquia', 'k.version_clave')}, '\s+') w) END)
                                        ORDER BY pr.orden), '[]'::jsonb)
                                       FROM campanas.premios pr LEFT JOIN campanas.tickets t ON t.id_ticket = pr.id_ticket LEFT JOIN campanas.compras k ON k.id_compra = t.id_compra
                                      WHERE pr.id_oferta = o.id_oferta)) ORDER BY o.fecha_evento, o.id_oferta), '[]'::jsonb)
                      FROM campanas.ofertas o WHERE o.id_campana = c.id_campana AND (o.estado = 'ACTIVA' OR o.tipo = 'RIFA')));
    END $$;

    CREATE FUNCTION campanas.f_qr_publico(p_slug varchar, p_campana integer, p_cuenta integer) RETURNS TABLE (archivo varchar, tipo varchar, id_parroquia integer)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT k.qr_archivo, k.qr_tipo, k.id_parroquia FROM campanas.cuentas_pago x JOIN contabilidad.cuentas k ON k.id_cuenta = x.id_cuenta AND k.estado = 'ACTIVA' AND k.qr_archivo IS NOT NULL
       WHERE x.id_campana = campanas.f_id_publica(p_slug, p_campana) AND x.id_cuenta = p_cuenta
    $$;

    -- Reserva en línea. Necesita la clave maestra en la transacción para cifrar el nombre.
    CREATE FUNCTION campanas.f_reservar(p_slug varchar, p_json jsonb, p_ip inet) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      j jsonb := COALESCE(p_json, '{}'::jsonb);
      o campanas.ofertas%ROWTYPE;
      c campanas.campanas%ROWTYPE;
      v_nombre text := btrim(regexp_replace(COALESCE(j ->> 'nombre', ''), '\s+', ' ', 'g'));
      v_tel text := btrim(COALESCE(j ->> 'telefono', ''));
      v_correo text := lower(btrim(COALESCE(j ->> 'correo', '')));
      v_cuenta integer := NULLIF(j ->> 'id_cuenta', '')::integer;
      v_numeros integer[];
      v_version integer;
      v_id integer;
      v_err text;
      v_gratis boolean;
    BEGIN
      SELECT * INTO o FROM campanas.ofertas WHERE id_oferta = NULLIF(j ->> 'id_oferta', '')::integer;
      SELECT * INTO c FROM campanas.campanas WHERE id_campana = campanas.f_id_publica(p_slug, o.id_campana);
      IF c.id_campana IS NULL OR c.estado <> 'ACTIVA' OR o.estado <> 'ACTIVA' OR NOT o.en_linea OR contabilidad.f_hoy() NOT BETWEEN o.venta_desde AND o.venta_hasta THEN
        RETURN jsonb_build_object('correcto', false, 'mensaje', 'Esta venta no está abierta');
      END IF;
      v_gratis := o.precio = 0;
      v_err := CASE
        WHEN length(v_nombre) NOT BETWEEN 3 AND 120 THEN 'Indique su nombre completo'
        WHEN NOT COALESCE(parametricas.f_telefono_valido(v_tel), false) THEN 'Indique un celular válido: 8 dígitos y sin iniciar en 0'
        WHEN length(v_correo) > 200 OR NOT COALESCE(parametricas.f_correo_valido(v_correo), false) THEN 'Indique un correo válido: ahí le llegan sus tickets'
        WHEN NOT v_gratis AND NOT EXISTS (SELECT 1 FROM campanas.cuentas_pago x JOIN contabilidad.cuentas k ON k.id_cuenta = x.id_cuenta AND k.estado = 'ACTIVA' AND k.qr_archivo IS NOT NULL
                                           WHERE x.id_campana = c.id_campana AND x.id_cuenta = v_cuenta) THEN 'Elija la cuenta a la que va a pagar'
        WHEN o.tipo = 'ENTRADA' AND (COALESCE(j ->> 'cantidad', '') !~ '^[0-9]{1,3}$' OR (j ->> 'cantidad')::integer < 1) THEN 'Indique cuántas entradas'
      END;
      IF v_err IS NOT NULL THEN RETURN jsonb_build_object('correcto', false, 'mensaje', v_err); END IF;
      IF o.tipo = 'RIFA' THEN
        v_numeros := ARRAY(SELECT (y #>> '{}')::integer FROM jsonb_array_elements(CASE WHEN jsonb_typeof(j -> 'numeros') = 'array' THEN j -> 'numeros' ELSE '[]'::jsonb END) y WHERE (y #>> '{}') ~ '^[0-9]{1,6}$');
      END IF;
      v_version := parroquia.f_version_escritura(c.id_parroquia);
      INSERT INTO campanas.compras (id_oferta, codigo, version_clave, nombre_cif, telefono, correo, cantidad, monto, canal, id_cuenta, id_medio, reserva_hasta, ip, estado, transaccion)
      VALUES (o.id_oferta, encode(extensiones.gen_random_bytes(18), 'hex'), v_version, extensiones.pgp_sym_encrypt(v_nombre, parroquia.f_clave_interna(c.id_parroquia, v_version), '${PGP}'),
              v_tel, v_correo, 1, 0, 'LINEA', CASE WHEN NOT v_gratis THEN v_cuenta END, CASE WHEN NOT v_gratis THEN parametricas.f_clasificador_id('MEDIO_PAGO', 'QR') END,
              CASE WHEN NOT v_gratis THEN now() + make_interval(hours => c.horas_reserva) END, p_ip, CASE WHEN v_gratis THEN 'CONFIRMADA' ELSE 'RESERVADA' END, 'RESERVAR')
      RETURNING id_compra INTO v_id;
      v_err := campanas.f_apartar(v_id, o.id_oferta, NULLIF(j ->> 'cantidad', '')::integer, v_numeros);
      IF v_err IS NOT NULL THEN RAISE EXCEPTION USING MESSAGE = v_err, ERRCODE = 'P0002'; END IF;
      RETURN jsonb_build_object('correcto', true, 'mensaje', CASE WHEN v_gratis THEN 'Listo: le enviamos sus tickets por correo' ELSE 'Reservado: pague y suba el comprobante' END,
                                'aviso', campanas.f_aviso_compra(v_id));
    END $$;

    -- Compra vista por quien la hizo, con el código que recibió.
    CREATE FUNCTION campanas.f_compra_publica(p_codigo varchar) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      k campanas.compras%ROWTYPE;
    BEGIN
      SELECT * INTO k FROM campanas.compras WHERE codigo = lower(p_codigo);
      IF k.id_compra IS NULL THEN RETURN NULL; END IF;
      PERFORM campanas.f_vencer_reservas(k.id_oferta);
      RETURN (SELECT jsonb_build_object('codigo', x.codigo, 'estado', x.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono, 'monto', x.monto, 'cantidad', x.cantidad,
                'reserva_hasta', x.reserva_hasta, 'motivo', x.motivo, 'tiene_comprobante', x.comprobante_archivo IS NOT NULL, 'id_cuenta', x.id_cuenta,
                'nombre', ${descifrar('x.nombre_cif', 'c.id_parroquia', 'x.version_clave')}, 'oferta', o.nombre, 'tipo', o.tipo, 'fecha_evento', o.fecha_evento,
                'campana', c.titulo, 'id_campana', c.id_campana, 'parroquia', p.nombre, 'slug', w.slug,
                'paleta', (SELECT pl.atributos FROM parametricas.par_clasificador pl WHERE pl.id_clasificador = w.id_paleta AND pastoral.f_tiene_modulo(c.id_parroquia, 'WEB')),
                'cuenta', (SELECT jsonb_build_object('id', cu.id_cuenta, 'nombre', cu.nombre, 'banco', cu.banco, 'numero', cu.numero) FROM contabilidad.cuentas cu WHERE cu.id_cuenta = x.id_cuenta),
                'numeros', (SELECT COALESCE(jsonb_agg(t.numero ORDER BY t.numero), '[]'::jsonb) FROM campanas.tickets t WHERE t.id_compra = x.id_compra))
              FROM campanas.compras x JOIN campanas.ofertas o ON o.id_oferta = x.id_oferta JOIN campanas.campanas c ON c.id_campana = o.id_campana
              JOIN parroquia.parroquias p ON p.id_parroquia = c.id_parroquia JOIN web.paginas w ON w.id_parroquia = c.id_parroquia
              JOIN workflow.wf_estados e ON e.tabla = 'COMPRAS_CAMPANA' AND e.estado = x.estado WHERE x.id_compra = k.id_compra);
    END $$;

    -- El comprador sube su comprobante mientras la reserva sigue vigente. Devuelve el archivo anterior y la parroquia.
    CREATE FUNCTION campanas.f_asociar_comprobante(p_codigo varchar, p_archivo varchar, p_tipo varchar) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      k campanas.compras%ROWTYPE;
    BEGIN
      SELECT * INTO k FROM campanas.compras WHERE codigo = lower(p_codigo) FOR UPDATE;
      IF k.id_compra IS NULL THEN RAISE EXCEPTION USING MESSAGE = 'No encontramos la compra', ERRCODE = 'P0002'; END IF;
      IF k.estado = 'RESERVADA' AND k.reserva_hasta < now() THEN
        PERFORM campanas.f_vencer_reservas(k.id_oferta);
        RAISE EXCEPTION USING MESSAGE = 'La reserva venció: vuelva a elegir sus tickets', ERRCODE = 'P0002';
      END IF;
      IF k.estado NOT IN ('RESERVADA', 'ENVIADA') THEN RAISE EXCEPTION USING MESSAGE = 'Esta compra ya no recibe comprobantes', ERRCODE = 'P0002'; END IF;
      UPDATE campanas.compras SET comprobante_archivo = p_archivo, comprobante_tipo = p_tipo, estado = 'ENVIADA', transaccion = 'ENVIAR_COMPROBANTE', fecha_modificado = now()
       WHERE id_compra = k.id_compra;
      RETURN jsonb_build_object('antes', k.comprobante_archivo, 'id_parroquia', (SELECT c.id_parroquia FROM campanas.ofertas o JOIN campanas.campanas c ON c.id_campana = o.id_campana WHERE o.id_oferta = k.id_oferta),
                                'aviso', campanas.f_aviso_compra(k.id_compra));
    END $$;

    -- Tickets de una compra confirmada, para el PDF.
    CREATE FUNCTION campanas.f_tickets_compra(p_codigo varchar) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('nombre', ${descifrar('k.nombre_cif', 'c.id_parroquia', 'k.version_clave')}, 'campana', c.titulo, 'oferta', o.nombre, 'tipo', o.tipo,
               'fecha_evento', o.fecha_evento, 'precio', o.precio, 'parroquia', p.nombre, 'compra', k.id_compra,
               'tickets', (SELECT jsonb_agg(jsonb_build_object('numero', t.numero, 'codigo', t.codigo) ORDER BY t.numero) FROM campanas.tickets t WHERE t.id_compra = k.id_compra AND t.activo))
        FROM campanas.compras k JOIN campanas.ofertas o ON o.id_oferta = k.id_oferta JOIN campanas.campanas c ON c.id_campana = o.id_campana JOIN parroquia.parroquias p ON p.id_parroquia = c.id_parroquia
       WHERE k.codigo = lower(p_codigo) AND k.estado = 'CONFIRMADA'
    $$;

    -- ---------------------------------------------------------------- bolsa de profesionales
    CREATE FUNCTION campanas.f_profesionales() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('puede_gestionar', campanas.f_gestiona(),
        'nuevo', CASE WHEN campanas.f_gestiona() THEN ${acciones('PROFESIONALES', "'INICIAL'")} ELSE '[]'::jsonb END,
        'datos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id_profesional, 'tipo', x.tipo, 'id_persona', x.id_persona,
                    'nombre', COALESCE((SELECT comun.f_nombre(pe) FROM comun.personas pe WHERE pe.id_persona = x.id_persona), ${descifrar('x.nombre_cif', 'x.id_parroquia', 'x.version_clave')}),
                    'telefono', x.telefono, 'correo', x.correo, 'oficios', to_jsonb(x.oficios),
                    'oficios_nombres', (SELECT COALESCE(jsonb_agg(h.nombre ORDER BY h.orden), '[]'::jsonb) FROM parametricas.par_clasificador h WHERE h.id_clasificador = ANY (x.oficios)),
                    'descripcion', x.descripcion, 'origen', x.origen, 'fecha', x.fecha_creado,
                    'estado', x.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
                    'acciones', CASE WHEN campanas.f_gestiona() THEN ${acciones('PROFESIONALES', 'x.estado')} ELSE '[]'::jsonb END)
                    ORDER BY x.estado <> 'PENDIENTE', x.estado <> 'APROBADO', x.fecha_creado DESC), '[]'::jsonb)
                    FROM campanas.profesionales x JOIN workflow.wf_estados e ON e.tabla = 'PROFESIONALES' AND e.estado = x.estado
                   WHERE x.id_parroquia = workflow.f_ctx_parroquia() AND (x.estado <> 'RETIRADO' OR x.fecha_modificado > now() - interval '180 days')))
       WHERE campanas.f_consulta()
    $$;

    CREATE PROCEDURE campanas.p_gestion_profesional(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      x campanas.profesionales%ROWTYPE;
      v_sig varchar;
      v_tipo text;
      v_persona integer := NULLIF(j ->> 'id_persona', '')::integer;
      v_nombre text := btrim(regexp_replace(COALESCE(j ->> 'nombre', ''), '\s+', ' ', 'g'));
      v_tel text := NULLIF(btrim(COALESCE(j ->> 'telefono', '')), '');
      v_correo text := NULLIF(lower(btrim(COALESCE(j ->> 'correo', ''))), '');
      v_oficios integer[];
      v_version integer;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO x FROM campanas.profesionales WHERE id_profesional = NULLIF(j ->> 'id', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(x.estado, 'INICIAL'), v_tr, 'PROFESIONALES');
      IF v_sig IS NULL OR (x.id_profesional IS NULL) <> (v_tr = 'REGISTRAR_PROFESIONAL') THEN ${DENEGADO} END IF;
      IF v_tr IN ('APROBAR_PROFESIONAL', 'RETIRAR_PROFESIONAL') THEN
        UPDATE campanas.profesionales SET estado = v_sig, transaccion = v_tr, motivo = NULLIF(btrim(j ->> 'motivo'), ''), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_profesional = x.id_profesional;
        datoadicional := x.id_profesional; correcto := true; codigoresultado := 200;
        notificacion := CASE v_sig WHEN 'APROBADO' THEN 'Queda en la bolsa de profesionales' ELSE 'Retirado de la bolsa' END; RETURN;
      END IF;
      v_tipo := COALESCE(x.tipo, j ->> 'tipo');
      IF v_tipo NOT IN ('PERSONA', 'EMPRESA') THEN notificacion := 'Elija si es una persona o una empresa'; RETURN; END IF;
      IF v_tipo = 'PERSONA' AND x.nombre_cif IS NULL THEN
        IF v_persona IS NULL OR NOT EXISTS (SELECT 1 FROM comun.personas pe WHERE pe.id_persona = v_persona AND pe.id_parroquia IN (SELECT parroquia.f_parroquias_hermanas())) THEN
          notificacion := 'Elija a la persona de los feligreses'; RETURN;
        END IF;
      ELSIF length(v_nombre) NOT BETWEEN 3 AND 160 THEN
        notificacion := CASE v_tipo WHEN 'EMPRESA' THEN 'Indique el nombre de la empresa' ELSE 'Indique el nombre' END; RETURN;
      END IF;
      IF v_tel IS NOT NULL AND NOT COALESCE(parametricas.f_telefono_valido(v_tel), false) THEN notificacion := 'El celular debe tener 8 dígitos y no iniciar en 0'; RETURN; END IF;
      IF v_correo IS NOT NULL AND (length(v_correo) > 200 OR NOT COALESCE(parametricas.f_correo_valido(v_correo), false)) THEN notificacion := 'Indique un correo válido'; RETURN; END IF;
      v_oficios := ARRAY(SELECT DISTINCT (y #>> '{}')::integer FROM jsonb_array_elements(COALESCE(j -> 'oficios', '[]'::jsonb)) y WHERE (y #>> '{}') ~ '^[0-9]{1,9}$' ORDER BY 1);
      IF cardinality(v_oficios) NOT BETWEEN 1 AND 10 OR EXISTS (SELECT 1 FROM unnest(v_oficios) y WHERE NOT ${enGrupo('OFICIO', 'y')}) THEN notificacion := 'Elija de 1 a 10 oficios'; RETURN; END IF;
      IF length(COALESCE(j ->> 'descripcion', '')) > 1000 THEN notificacion := 'La descripción puede tener hasta 1.000 caracteres'; RETURN; END IF;
      IF x.id_profesional IS NULL THEN
        v_version := parroquia.f_version_escritura(v_p);
        INSERT INTO campanas.profesionales (id_parroquia, tipo, id_persona, version_clave, nombre_cif, oficios, origen, estado, transaccion, id_creado_por)
        VALUES (v_p, v_tipo, CASE WHEN v_tipo = 'PERSONA' THEN v_persona END, CASE WHEN v_tipo = 'EMPRESA' THEN v_version END,
                CASE WHEN v_tipo = 'EMPRESA' THEN extensiones.pgp_sym_encrypt(v_nombre, parroquia.f_clave_interna(v_p, v_version), '${PGP}') END,
                v_oficios, 'PARROQUIA', v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING * INTO x;
      ELSIF x.nombre_cif IS NOT NULL THEN
        v_version := parroquia.f_version_escritura(v_p);
        UPDATE campanas.profesionales SET version_clave = v_version, nombre_cif = extensiones.pgp_sym_encrypt(v_nombre, parroquia.f_clave_interna(v_p, v_version), '${PGP}') WHERE id_profesional = x.id_profesional;
      ELSE
        UPDATE campanas.profesionales SET id_persona = v_persona WHERE id_profesional = x.id_profesional;
      END IF;
      UPDATE campanas.profesionales SET telefono = v_tel, correo = v_correo, oficios = v_oficios, descripcion = NULLIF(btrim(j ->> 'descripcion'), ''), transaccion = v_tr,
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_profesional = x.id_profesional;
      datoadicional := x.id_profesional; correcto := true; codigoresultado := 200; notificacion := 'Guardado en la bolsa de profesionales';
    END $procedure$;

    -- Quien se ofrece desde la página: queda por aprobar. Necesita la clave maestra en la transacción.
    CREATE FUNCTION campanas.f_ofrecerse(p_slug varchar, p_json jsonb, p_ip inet) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      j jsonb := COALESCE(p_json, '{}'::jsonb);
      v_p integer := (SELECT w.id_parroquia FROM web.paginas w JOIN parroquia.parroquias p ON p.id_parroquia = w.id_parroquia AND p.estado = 'ACTIVA' WHERE w.slug = lower(p_slug));
      v_tipo text := COALESCE(j ->> 'tipo', 'PERSONA');
      v_nombre text := btrim(regexp_replace(COALESCE(j ->> 'nombre', ''), '\s+', ' ', 'g'));
      v_tel text := btrim(COALESCE(j ->> 'telefono', ''));
      v_correo text := NULLIF(lower(btrim(COALESCE(j ->> 'correo', ''))), '');
      v_oficios integer[];
      v_version integer;
      v_err text;
    BEGIN
      IF v_p IS NULL OR NOT pastoral.f_tiene_modulo(v_p, 'CAMPANAS') THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Esta parroquia no recibe ofrecimientos en línea'); END IF;
      v_oficios := ARRAY(SELECT DISTINCT (y #>> '{}')::integer FROM jsonb_array_elements(CASE WHEN jsonb_typeof(j -> 'oficios') = 'array' THEN j -> 'oficios' ELSE '[]'::jsonb END) y
                         WHERE (y #>> '{}') ~ '^[0-9]{1,9}$' ORDER BY 1);
      v_err := CASE
        WHEN v_tipo NOT IN ('PERSONA', 'EMPRESA') THEN 'Elija si es una persona o una empresa'
        WHEN length(v_nombre) NOT BETWEEN 3 AND 160 THEN 'Indique su nombre o el de su empresa'
        WHEN NOT COALESCE(parametricas.f_telefono_valido(v_tel), false) THEN 'Indique un celular válido: 8 dígitos y sin iniciar en 0'
        WHEN v_correo IS NOT NULL AND (length(v_correo) > 200 OR NOT COALESCE(parametricas.f_correo_valido(v_correo), false)) THEN 'Indique un correo válido'
        WHEN cardinality(v_oficios) NOT BETWEEN 1 AND 10 OR EXISTS (SELECT 1 FROM unnest(v_oficios) y WHERE NOT ${enGrupo('OFICIO', 'y')}) THEN 'Elija de 1 a 10 oficios'
        WHEN length(COALESCE(j ->> 'descripcion', '')) > 1000 THEN 'La descripción puede tener hasta 1.000 caracteres'
      END;
      IF v_err IS NOT NULL THEN RETURN jsonb_build_object('correcto', false, 'mensaje', v_err); END IF;
      v_version := parroquia.f_version_escritura(v_p);
      INSERT INTO campanas.profesionales (id_parroquia, tipo, version_clave, nombre_cif, telefono, correo, oficios, descripcion, origen, ip, estado, transaccion)
      VALUES (v_p, v_tipo, v_version, extensiones.pgp_sym_encrypt(v_nombre, parroquia.f_clave_interna(v_p, v_version), '${PGP}'), v_tel, v_correo, v_oficios,
              NULLIF(btrim(j ->> 'descripcion'), ''), 'PAGINA', p_ip, 'PENDIENTE', 'OFRECERSE');
      RETURN jsonb_build_object('correcto', true, 'mensaje', 'Gracias. La parroquia revisará sus datos y le contactará cuando necesite su ayuda.');
    END $$;

    CREATE FUNCTION campanas.f_oficios_publicos(p_slug varchar) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', h.id_clasificador, 'nombre', h.nombre) ORDER BY h.orden, h.nombre), '[]'::jsonb)
        FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre, web.paginas w
       WHERE g.codigo = 'OFICIO' AND g.id_padre IS NULL AND h.estado = 'ACTIVO' AND w.slug = lower(p_slug) AND (h.id_parroquia IS NULL OR h.id_parroquia = w.id_parroquia)
    $$;

    -- Ganadores de una rifa, para avisarles por correo.
    CREATE FUNCTION campanas.f_avisos_ganadores(p_oferta integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('correo', k.correo, 'nombre', ${descifrar('k.nombre_cif', 'c.id_parroquia', 'k.version_clave')}, 'premio', pr.descripcion,
               'numero', pr.numero_ganador, 'rifa', o.nombre, 'campana', c.titulo, 'parroquia', p.nombre, 'telefono_parroquia', p.telefono, 'correo_parroquia', p.correo)), '[]'::jsonb)
        FROM campanas.premios pr JOIN campanas.tickets t ON t.id_ticket = pr.id_ticket JOIN campanas.compras k ON k.id_compra = t.id_compra
        JOIN campanas.ofertas o ON o.id_oferta = pr.id_oferta JOIN campanas.campanas c ON c.id_campana = o.id_campana JOIN parroquia.parroquias p ON p.id_parroquia = c.id_parroquia
       WHERE pr.id_oferta = p_oferta AND c.id_parroquia = workflow.f_ctx_parroquia() AND campanas.f_gestiona() AND k.correo IS NOT NULL
    $$;

    CREATE FUNCTION campanas.f_contar_por_confirmar() RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*)::integer FROM campanas.compras k JOIN campanas.ofertas o ON o.id_oferta = k.id_oferta JOIN campanas.campanas c ON c.id_campana = o.id_campana
       WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND k.estado = 'ENVIADA' AND campanas.f_responsable(c.id_campana)
    $$;

    -- ---------------------------------------------------------------- flujo, menús y accesos
    ${flujo()}
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden, modulo_comercial) VALUES
      (79, 'CAMPANAS', 70, 'Campañas', '/campanas', 'campaign', 2, 'CAMPANAS'),
      (80, 'CAMPANAS', 70, 'Bolsa de profesionales', '/campanas/bolsa', 'engineering', 3, 'CAMPANAS');
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('CAMPANAS_GESTION', 79), ('CAMPANAS_CONSULTA', 79), ('CAMPANAS_RESPONSABLE', 79), ('CAMPANAS_CONSULTA', 80), ('CAMPANAS_GESTION', 80);
    INSERT INTO workflow.wf_accesos_directos (modulo, titulo, descripcion, ruta, icono, funcion_contador, etiqueta_contador, orden, modulo_comercial)
    VALUES ('CAMPANAS', 'Campañas', 'Comprobantes de tickets por confirmar', '/campanas', 'campaign', 'campanas.f_contar_por_confirmar', 'por confirmar', 10, 'CAMPANAS');
    INSERT INTO workflow.wf_roles_accesos (rol, id_acceso) SELECT r, id_acceso FROM workflow.wf_accesos_directos, unnest(ARRAY['CAMPANAS_GESTION', 'CAMPANAS_RESPONSABLE']) r WHERE ruta = '/campanas' AND modulo = 'CAMPANAS';
  `);
  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
};

export const down = (pgm) => {
  [...PARCHES].reverse().forEach(([firma, pares]) => pgm.sql(parche(firma, inverso(pares))));
  const tablas = Object.keys(TABLAS).map(q).join(', ');
  pgm.sql(String.raw`
    DELETE FROM workflow.wf_roles_accesos WHERE id_acceso IN (SELECT id_acceso FROM workflow.wf_accesos_directos WHERE modulo = 'CAMPANAS');
    DELETE FROM workflow.wf_accesos_directos WHERE modulo = 'CAMPANAS';
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu IN (79, 80);
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (79, 80);
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_transiciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_transacciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_estados WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_tablas WHERE tabla IN (${tablas});
    DELETE FROM parroquia.registro_cifrado WHERE recurso IN ('COMPRAS_CAMPANA', 'PROFESIONALES');
    DELETE FROM contabilidad.movimientos WHERE origen = 'TICKET';
    UPDATE contabilidad.movimientos SET id_centro = NULL WHERE id_centro IN (SELECT id_centro FROM campanas.campanas);
    CREATE TEMP TABLE centros_campana ON COMMIT DROP AS SELECT id_centro FROM campanas.campanas;
    DROP SCHEMA campanas CASCADE;
    DELETE FROM contabilidad.centros_costo WHERE id_centro IN (SELECT id_centro FROM centros_campana);
    ALTER TABLE contabilidad.movimientos DROP CONSTRAINT movimientos_origen_check;
    ALTER TABLE contabilidad.movimientos ADD CONSTRAINT movimientos_origen_check CHECK (origen IN (${ORIGENES_ANTES}));
    DELETE FROM contabilidad.categorias WHERE codigo = 'CAMPANAS' AND id_parroquia IS NULL;
    DELETE FROM parametricas.par_clasificador WHERE id_padre IN (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo IN ('TIPO_CAMPANA', 'OFICIO') AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo IN ('TIPO_CAMPANA', 'OFICIO') AND id_padre IS NULL;
    UPDATE empresa.portal_modulos SET estado = 'PLANIFICADO' WHERE codigo = 'CAMPANAS';
    DELETE FROM workflow.wf_perfiles_roles_parroquia WHERE rol IN ('CAMPANAS_GESTION', 'CAMPANAS_CONSULTA', 'CAMPANAS_RESPONSABLE');
    DELETE FROM workflow.wf_perfiles_roles WHERE rol IN ('CAMPANAS_GESTION', 'CAMPANAS_CONSULTA', 'CAMPANAS_RESPONSABLE');
    DELETE FROM workflow.wf_roles WHERE rol IN ('CAMPANAS_GESTION', 'CAMPANAS_CONSULTA', 'CAMPANAS_RESPONSABLE');
    DELETE FROM workflow.wf_modulos WHERE modulo = 'CAMPANAS';
  `);
};
