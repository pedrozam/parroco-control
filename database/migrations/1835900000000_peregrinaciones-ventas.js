// Fase 9 (13): viajes y peregrinaciones: venta en línea de las actividades para recaudar.
//
// Una actividad puede vender entradas o rifas numeradas en la página pública del viaje, igual que una campaña: el comprador
// reserva, paga por QR a una cuenta de banco del viaje y sube el comprobante dentro de las horas de reserva (24 por defecto).
// El organizador confirma o rechaza; al confirmar entra como ingreso de la actividad, en la cuenta del viaje, y por eso cuenta
// para el reparto. El comprador recibe sus tickets con QR, que el equipo o los responsables de la actividad controlan una vez.
// También se puede registrar una venta en efectivo o por transferencia a una cuenta del viaje.
//
// La rifa se sortea de una de dos formas, a elección de quien la configura: se registran a mano los números ganadores, o el
// sistema sortea al azar entre los números vendidos y confirmados. Sólo desde el día del sorteo, y al azar una sola vez.
//
// Fechas: la venta abre desde que se creó la actividad y termina, como tarde, el día del evento o sorteo; ese día no pasa del
// regreso del viaje. Un movimiento vende sin tener el módulo de campañas: está incluido en peregrinaciones.
// Los nombres de los compradores se guardan cifrados con la clave de quien organiza.

export const shorthands = undefined;

const MIG = '1835900000000';
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, peregrinaciones, comun, parroquia, empresa, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
      INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const AUD = `id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz`;
const PGP = `cipher-algo=aes256, s2k-mode=1`;
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const acciones = (tabla, estado) => `(SELECT COALESCE(jsonb_agg(to_jsonb(ac)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('${tabla}', ${estado}) ac)`;
const fechaValida = (campo) => `(COALESCE(${campo}, '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')`;
const nombreCompra = `peregrinaciones.f_desc(k.nombre_cif, k.version_clave, v.id_parroquia)`;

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

const PARCHES = [
  ['peregrinaciones.f_viaje_publico(character varying)', [[`'apoyos', peregrinaciones.f_apoyos_publico(v.id_viaje),`,
    `'apoyos', peregrinaciones.f_apoyos_publico(v.id_viaje), 'ventas', peregrinaciones.f_ventas_publicas(v.id_viaje),`]]],
  // Una actividad no se cierra con comprobantes por revisar; al cerrarla termina su venta.
  ['peregrinaciones.p_gestion_actividad(text,boolean,text,integer,integer)', [[`      IF v_tr = 'CANCELAR_ACTIVIDAD' THEN`,
    `      IF EXISTS (SELECT 1 FROM peregrinaciones.oferta_compras k JOIN peregrinaciones.ofertas o ON o.id_oferta = k.id_oferta WHERE o.id_actividad = x.id_actividad AND k.estado = 'ENVIADA') THEN
        notificacion := 'Hay comprobantes de la venta por revisar'; RETURN;
      END IF;
      IF v_tr = 'CANCELAR_ACTIVIDAD' AND EXISTS (SELECT 1 FROM peregrinaciones.oferta_compras k JOIN peregrinaciones.ofertas o ON o.id_oferta = k.id_oferta WHERE o.id_actividad = x.id_actividad AND k.estado = 'CONFIRMADA') THEN
        notificacion := 'La actividad ya vendió tickets: ciérrela y repártala, o anule esas compras'; RETURN;
      END IF;
      PERFORM peregrinaciones.f_cerrar_ofertas(x.id_actividad);
      IF v_tr = 'CANCELAR_ACTIVIDAD' THEN`]]],
];

const G = 'PEREGRINACIONES_GESTION';
const E = 'PEREGRINACIONES_EQUIPO';
const TABLAS = {
  OFERTAS_ACTIVIDAD: ['ofertas', 'Entradas y rifas de las actividades de los viajes', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVA', 'A la venta', 'exito'], ['CERRADA', 'Venta cerrada', 'neutro']], [
    ['CREAR_OFERTA_VIAJE', 'Nueva entrada o rifa', 'confirmation_number', [['INICIAL', 'ACTIVA']]],
    ['EDITAR_OFERTA_VIAJE', 'Editar', 'edit', [['ACTIVA', 'ACTIVA']]],
    ['CERRAR_OFERTA_VIAJE', 'Cerrar la venta', 'block', [['ACTIVA', 'CERRADA']]],
    ['GANADORES_OFERTA_VIAJE', 'Registrar ganadores', 'emoji_events', [['ACTIVA', 'ACTIVA'], ['CERRADA', 'CERRADA']]],
    ['SORTEAR_OFERTA_VIAJE', 'Sortear', 'casino', [['ACTIVA', 'CERRADA'], ['CERRADA', 'CERRADA']]]]],
  COMPRAS_ACTIVIDAD: ['oferta_compras', 'Compras de entradas y rifas de los viajes', [['INICIAL', 'Inicio del registro', 'neutro'], ['RESERVADA', 'Esperando el pago', 'alerta'], ['ENVIADA', 'Por confirmar', 'info'],
    ['CONFIRMADA', 'Confirmada', 'exito'], ['RECHAZADA', 'Rechazada', 'peligro'], ['VENCIDA', 'Venció la reserva', 'neutro'], ['ANULADA', 'Anulada', 'peligro']], [
    ['VENDER_LOCAL_VIAJE', 'Registrar una venta', 'point_of_sale', [['INICIAL', 'CONFIRMADA']]],
    ['CONFIRMAR_COMPRA_VIAJE', 'Confirmar', 'task_alt', [['ENVIADA', 'CONFIRMADA']]],
    ['RECHAZAR_COMPRA_VIAJE', 'Rechazar', 'cancel', [['ENVIADA', 'RECHAZADA']]],
    ['ANULAR_COMPRA_VIAJE', 'Anular', 'block', [['CONFIRMADA', 'ANULADA']]]]],
};
const flujo = () => Object.entries(TABLAS).map(([tabla, [nombre, desc, estados, trs]]) => `
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion, modulo_comercial) VALUES (${q(tabla)}, 'PEREGRINACIONES', 'peregrinaciones', ${q(nombre)}, ${q(desc)}, 'PEREGRINACIONES');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ${estados.map(([e, d, t], i) => `(${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i})`).join(', ')};
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ${trs.map(([t, d, i], k) => `(${q(tabla)}, ${q(t)}, ${q(d)}, ${q(i)}, ${k + 1})`).join(', ')};
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ${trs.flatMap(([t, , , pasos]) => pasos.map(([a, b]) => `(${q(tabla)}, ${q(a)}, ${q(t)}, ${q(b)})`)).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ${trs.flatMap(([t]) => [G, E].map((r) => `(${q(r)}, ${q(tabla)}, ${q(t)})`)).join(', ')};`).join('\n');

export const up = (pgm) => {
  pgm.sql(String.raw`
    CREATE TABLE IF NOT EXISTS empresa.respaldo_definiciones (migracion varchar(20) NOT NULL, firma text NOT NULL, definicion text NOT NULL, PRIMARY KEY (migracion, firma));
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${PARCHES.map(([f]) => q(f)).join(', ')}]) f;

    CREATE TABLE peregrinaciones.ofertas (
      id_oferta integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_actividad integer NOT NULL REFERENCES peregrinaciones.actividades (id_actividad),
      tipo varchar(10) NOT NULL CHECK (tipo IN ('ENTRADA', 'RIFA')),
      nombre varchar(120) NOT NULL,
      descripcion varchar(1000),
      precio numeric(10, 2) NOT NULL CHECK (precio >= 0),
      cupo integer NOT NULL CHECK (cupo BETWEEN 1 AND 100000),
      fecha_evento date NOT NULL,
      venta_desde date NOT NULL,
      venta_hasta date NOT NULL,
      max_por_compra integer NOT NULL DEFAULT 10 CHECK (max_por_compra BETWEEN 1 AND 100),
      horas_reserva integer NOT NULL DEFAULT 24 CHECK (horas_reserva BETWEEN 1 AND 168),
      modo_sorteo varchar(10) CHECK (modo_sorteo IN ('MANUAL', 'AZAR')),
      sorteado_en timestamptz,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK (venta_desde <= venta_hasta AND venta_hasta <= fecha_evento),
      CHECK ((tipo = 'RIFA') = (modo_sorteo IS NOT NULL))
    );
    CREATE INDEX ix_ofertas_actividad ON peregrinaciones.ofertas (id_actividad);

    CREATE TABLE peregrinaciones.oferta_compras (
      id_compra integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_oferta integer NOT NULL REFERENCES peregrinaciones.ofertas (id_oferta),
      codigo varchar(48) NOT NULL UNIQUE,
      version_clave integer NOT NULL,
      nombre_cif bytea NOT NULL,
      telefono varchar(20),
      correo varchar(200),
      cantidad integer NOT NULL CHECK (cantidad BETWEEN 1 AND 100),
      monto numeric(12, 2) NOT NULL CHECK (monto >= 0),
      canal varchar(10) NOT NULL CHECK (canal IN ('LINEA', 'LOCAL')),
      id_cuenta integer REFERENCES peregrinaciones.cuentas (id_cuenta),
      id_registro integer REFERENCES peregrinaciones.actividad_registros (id_registro),
      comprobante_archivo varchar(80),
      comprobante_tipo varchar(40),
      reserva_hasta timestamptz,
      motivo varchar(300),
      ip inet,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE INDEX ix_oferta_compras ON peregrinaciones.oferta_compras (id_oferta, estado);

    CREATE TABLE peregrinaciones.oferta_tickets (
      id_ticket integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_compra integer NOT NULL REFERENCES peregrinaciones.oferta_compras (id_compra),
      id_oferta integer NOT NULL REFERENCES peregrinaciones.ofertas (id_oferta),
      numero integer NOT NULL CHECK (numero >= 1),
      codigo varchar(48) NOT NULL UNIQUE,
      activo boolean NOT NULL DEFAULT true,
      usado_en timestamptz,
      id_usado_por integer REFERENCES workflow.wf_usuario (id_usuario)
    );
    -- Un número no se vende dos veces.
    CREATE UNIQUE INDEX ux_oferta_tickets_numero ON peregrinaciones.oferta_tickets (id_oferta, numero) WHERE activo;

    CREATE TABLE peregrinaciones.oferta_premios (
      id_premio integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_oferta integer NOT NULL REFERENCES peregrinaciones.ofertas (id_oferta),
      orden integer NOT NULL,
      descripcion varchar(200) NOT NULL,
      numero_ganador integer,
      id_ticket integer REFERENCES peregrinaciones.oferta_tickets (id_ticket)
    );
    CREATE INDEX ix_oferta_premios ON peregrinaciones.oferta_premios (id_oferta, orden);

    REVOKE ALL ON peregrinaciones.ofertas, peregrinaciones.oferta_compras, peregrinaciones.oferta_tickets, peregrinaciones.oferta_premios FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.ofertas FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_oferta');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON peregrinaciones.oferta_compras FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_compra');
    ${flujo()}

    -- ---------------------------------------------------------------- cifrado
    CREATE FUNCTION peregrinaciones.f_compras_pendientes(p_id_parroquia integer, p_version_origen integer) RETURNS bigint
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*) FROM peregrinaciones.oferta_compras k JOIN peregrinaciones.ofertas o ON o.id_oferta = k.id_oferta JOIN peregrinaciones.actividades a ON a.id_actividad = o.id_actividad
        JOIN peregrinaciones.viajes v ON v.id_viaje = a.id_viaje WHERE v.id_parroquia = p_id_parroquia AND k.version_clave = p_version_origen
    $$;
    CREATE FUNCTION peregrinaciones.f_compras_recifrar(p_id_parroquia integer, p_version_origen integer, p_version_destino integer, p_limite integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_n integer;
    BEGIN
      WITH lote AS (SELECT k.id_compra FROM peregrinaciones.oferta_compras k JOIN peregrinaciones.ofertas o ON o.id_oferta = k.id_oferta JOIN peregrinaciones.actividades a ON a.id_actividad = o.id_actividad
                      JOIN peregrinaciones.viajes v ON v.id_viaje = a.id_viaje WHERE v.id_parroquia = p_id_parroquia AND k.version_clave = p_version_origen LIMIT p_limite FOR UPDATE OF k)
      UPDATE peregrinaciones.oferta_compras x SET version_clave = p_version_destino, nombre_cif = parroquia.f_recifrar_valor(p_id_parroquia, x.nombre_cif, p_version_origen, p_version_destino)
        FROM lote WHERE x.id_compra = lote.id_compra;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      RETURN v_n;
    END $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_compras_pendientes(integer, integer), peregrinaciones.f_compras_recifrar(integer, integer, integer, integer) FROM PUBLIC, pc_app;
    INSERT INTO parroquia.registro_cifrado (recurso, descripcion, funcion_pendientes, funcion_recifrar, orden) VALUES
      ('COMPRAS_VIAJE', 'Compradores de entradas y rifas de los viajes', 'peregrinaciones.f_compras_pendientes', 'peregrinaciones.f_compras_recifrar', 27);

    -- ---------------------------------------------------------------- utilidades
    CREATE FUNCTION peregrinaciones.f_vencer_ventas(p_oferta integer) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      WITH x AS (UPDATE peregrinaciones.oferta_compras SET estado = 'VENCIDA', transaccion = 'VENCER_RESERVA', fecha_modificado = now()
                  WHERE id_oferta = p_oferta AND estado = 'RESERVADA' AND reserva_hasta < now() RETURNING id_compra)
      UPDATE peregrinaciones.oferta_tickets t SET activo = false FROM x WHERE t.id_compra = x.id_compra;
    END $$;

    CREATE FUNCTION peregrinaciones.f_ocupados_venta(p_oferta integer) RETURNS integer[]
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(array_agg(t.numero ORDER BY t.numero), '{}') FROM peregrinaciones.oferta_tickets t JOIN peregrinaciones.oferta_compras k ON k.id_compra = t.id_compra
       WHERE t.id_oferta = p_oferta AND t.activo AND (k.estado <> 'RESERVADA' OR k.reserva_hasta >= now())
    $$;

    -- Aparta los tickets: números elegidos (rifa) o los siguientes libres (entrada). Devuelve el error, si hay.
    CREATE FUNCTION peregrinaciones.f_apartar_venta(p_compra integer, p_oferta integer, p_cantidad integer, p_numeros integer[]) RETURNS text
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      o peregrinaciones.ofertas%ROWTYPE;
      v_numeros integer[];
      v_ocupados integer[];
    BEGIN
      SELECT * INTO o FROM peregrinaciones.ofertas WHERE id_oferta = p_oferta FOR UPDATE;
      PERFORM peregrinaciones.f_vencer_ventas(p_oferta);
      v_ocupados := peregrinaciones.f_ocupados_venta(p_oferta);
      IF o.tipo = 'RIFA' THEN
        v_numeros := ARRAY(SELECT DISTINCT y FROM unnest(COALESCE(p_numeros, '{}')) y ORDER BY 1);
        IF cardinality(v_numeros) = 0 THEN RETURN 'Elija sus números'; END IF;
        IF cardinality(v_numeros) <> cardinality(p_numeros) THEN RETURN 'Elija cada número una sola vez'; END IF;
        IF EXISTS (SELECT 1 FROM unnest(v_numeros) y WHERE y < 1 OR y > o.cupo) THEN RETURN format('Los números van del 1 al %s', o.cupo); END IF;
        IF v_numeros && v_ocupados THEN
          RETURN 'Ya no están libres: ' || (SELECT string_agg(y::text, ', ' ORDER BY y) FROM unnest(v_numeros) y WHERE y = ANY (v_ocupados));
        END IF;
      ELSE
        IF p_cantidad IS NULL OR p_cantidad < 1 THEN RETURN 'Indique la cantidad'; END IF;
        IF cardinality(v_ocupados) + p_cantidad > o.cupo THEN
          RETURN CASE WHEN cardinality(v_ocupados) >= o.cupo THEN 'Ya no quedan entradas' ELSE format('Quedan %s entradas', o.cupo - cardinality(v_ocupados)) END;
        END IF;
        v_numeros := ARRAY(SELECT y FROM generate_series(1, o.cupo) y WHERE NOT y = ANY (v_ocupados) ORDER BY y LIMIT p_cantidad);
      END IF;
      IF cardinality(v_numeros) > o.max_por_compra THEN RETURN format('Puede llevar hasta %s por compra', o.max_por_compra); END IF;
      -- Un ticket vencido libera su número, pero su fila queda: el índice sólo mira los activos.
      INSERT INTO peregrinaciones.oferta_tickets (id_compra, id_oferta, numero, codigo)
      SELECT p_compra, p_oferta, y, encode(extensiones.gen_random_bytes(16), 'hex') FROM unnest(v_numeros) y;
      UPDATE peregrinaciones.oferta_compras SET cantidad = cardinality(v_numeros), monto = o.precio * cardinality(v_numeros) WHERE id_compra = p_compra;
      RETURN NULL;
    END $$;

    -- El ingreso de una venta confirmada entra a la actividad, en la cuenta del viaje: por eso cuenta para el reparto.
    CREATE FUNCTION peregrinaciones.f_ingreso_venta(p_compra integer) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      k peregrinaciones.oferta_compras%ROWTYPE;
      o peregrinaciones.ofertas%ROWTYPE;
      a peregrinaciones.actividades%ROWTYPE;
      v_id integer;
    BEGIN
      SELECT * INTO k FROM peregrinaciones.oferta_compras WHERE id_compra = p_compra;
      SELECT * INTO o FROM peregrinaciones.ofertas WHERE id_oferta = k.id_oferta;
      SELECT * INTO a FROM peregrinaciones.actividades WHERE id_actividad = o.id_actividad;
      IF k.monto <= 0 OR k.id_cuenta IS NULL THEN RETURN; END IF;
      INSERT INTO peregrinaciones.actividad_registros (id_actividad, tipo, monto, descripcion, fecha, id_cuenta, estado, transaccion, id_creado_por)
      VALUES (a.id_actividad, 'INGRESO', k.monto, left(format('Venta de %s: %s ticket(s), compra %s', o.nombre, k.cantidad, k.id_compra), 300), current_date, k.id_cuenta, 'CONFIRMADO', 'REGISTRAR_DIRECTO', workflow.f_ctx_usuario())
      RETURNING id_registro INTO v_id;
      PERFORM peregrinaciones.f_mover(a.id_viaje, 'INGRESO', current_date, k.id_cuenta, NULL, k.monto, NULL, NULL, a.titulo || ' · ' || o.nombre, NULL, 'ACTIVIDAD', v_id);
      UPDATE peregrinaciones.oferta_compras SET id_registro = v_id WHERE id_compra = p_compra;
    END $$;

    CREATE FUNCTION peregrinaciones.f_cerrar_ofertas(p_actividad integer) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      WITH x AS (UPDATE peregrinaciones.oferta_compras k SET estado = 'VENCIDA', transaccion = 'CERRAR_OFERTA_VIAJE', fecha_modificado = now()
                   FROM peregrinaciones.ofertas o WHERE o.id_oferta = k.id_oferta AND o.id_actividad = p_actividad AND k.estado = 'RESERVADA' RETURNING k.id_compra)
      UPDATE peregrinaciones.oferta_tickets t SET activo = false FROM x WHERE t.id_compra = x.id_compra;
      UPDATE peregrinaciones.ofertas SET estado = 'CERRADA', transaccion = 'CERRAR_OFERTA_VIAJE', fecha_modificado = now() WHERE id_actividad = p_actividad AND estado = 'ACTIVA';
    END $$;

    CREATE FUNCTION peregrinaciones.f_aviso_venta(p_compra integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('id', k.id_compra, 'codigo', k.codigo, 'estado', k.estado, 'correo', k.correo, 'nombre', ${nombreCompra},
               'campana', a.titulo || ' · ' || v.titulo, 'oferta', o.nombre, 'tipo', o.tipo, 'fecha_evento', o.fecha_evento, 'monto', k.monto, 'motivo', k.motivo,
               'reserva_hasta', k.reserva_hasta, 'parroquia', p.nombre, 'quien', p.nombre, 'moneda', peregrinaciones.f_moneda(v.id_moneda),
               'correo_parroquia', COALESCE(p.correo, (SELECT u.correo FROM empresa.suscripciones s JOIN workflow.wf_usuario u ON u.id_usuario = s.id_titular WHERE s.id_suscripcion = p.id_suscripcion)),
               'enlace', '/peregrinacion/' || v.codigo || '/compra/' || k.codigo, 'enlace_gestion', '/peregrinaciones/' || v.id_viaje,
               'numeros', (SELECT COALESCE(jsonb_agg(t.numero ORDER BY t.numero), '[]'::jsonb) FROM peregrinaciones.oferta_tickets t WHERE t.id_compra = k.id_compra))
        FROM peregrinaciones.oferta_compras k JOIN peregrinaciones.ofertas o ON o.id_oferta = k.id_oferta JOIN peregrinaciones.actividades a ON a.id_actividad = o.id_actividad
        JOIN peregrinaciones.viajes v ON v.id_viaje = a.id_viaje JOIN parroquia.parroquias p ON p.id_parroquia = v.id_parroquia
       WHERE k.id_compra = p_compra
    $$;
    REVOKE ALL ON FUNCTION peregrinaciones.f_vencer_ventas(integer), peregrinaciones.f_apartar_venta(integer, integer, integer, integer[]), peregrinaciones.f_ingreso_venta(integer),
      peregrinaciones.f_cerrar_ofertas(integer), peregrinaciones.f_aviso_venta(integer) FROM PUBLIC, pc_app;

    -- ¿Puede ver las ventas y controlar tickets? El equipo del viaje y los responsables de la actividad.
    CREATE FUNCTION peregrinaciones.f_ve_ventas(p_actividad integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT EXISTS (SELECT 1 FROM peregrinaciones.actividades a WHERE a.id_actividad = p_actividad AND (peregrinaciones.f_rol_en(a.id_viaje) IS NOT NULL AND peregrinaciones.f_rol_en(a.id_viaje) <> 'CONSULTA'
               OR EXISTS (SELECT 1 FROM peregrinaciones.actividad_miembros m JOIN peregrinaciones.inscripciones i ON i.id_inscripcion = m.id_inscripcion
                           WHERE m.id_actividad = a.id_actividad AND m.responsable AND i.id_usuario = workflow.f_ctx_usuario() AND i.estado = 'INSCRITA')))
    $$;

    -- ---------------------------------------------------------------- consultas del equipo
    CREATE FUNCTION peregrinaciones.f_ventas_actividad(p_actividad integer) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      a peregrinaciones.actividades%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      v_maneja boolean;
      r record;
    BEGIN
      SELECT * INTO a FROM peregrinaciones.actividades WHERE id_actividad = p_actividad;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = a.id_viaje AND id_parroquia = workflow.f_ctx_parroquia();
      IF v.id_viaje IS NULL OR NOT peregrinaciones.f_ve_ventas(p_actividad) THEN RETURN NULL; END IF;
      v_maneja := peregrinaciones.f_maneja(v.id_viaje) AND peregrinaciones.f_suspension(v.id_viaje) IS NULL;
      FOR r IN SELECT id_oferta FROM peregrinaciones.ofertas WHERE id_actividad = p_actividad LOOP PERFORM peregrinaciones.f_vencer_ventas(r.id_oferta); END LOOP;
      RETURN jsonb_build_object(
        'puede_crear', v_maneja AND a.estado = 'ABIERTA', 'moneda', peregrinaciones.f_moneda(v.id_moneda), 'hoy', current_date,
        'fecha_minima', a.fecha_creado::date, 'fecha_maxima', v.fecha_regreso, 'publica', v.publica,
        'cuentas_venta', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cuenta, 'nombre', c.nombre, 'descripcion', concat_ws(' · ', c.banco, c.numero)) ORDER BY c.nombre), '[]'::jsonb)
                            FROM peregrinaciones.cuentas c WHERE c.id_viaje = v.id_viaje AND c.estado = 'ACTIVA' AND c.id_moneda = v.id_moneda),
        'ofertas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', o.id_oferta, 'tipo', o.tipo, 'nombre', o.nombre, 'descripcion', o.descripcion, 'precio', o.precio, 'cupo', o.cupo,
                     'fecha_evento', o.fecha_evento, 'venta_desde', o.venta_desde, 'venta_hasta', o.venta_hasta, 'max_por_compra', o.max_por_compra, 'horas_reserva', o.horas_reserva,
                     'modo_sorteo', o.modo_sorteo, 'sorteado_en', o.sorteado_en, 'estado', o.estado, 'estado_descripcion', s.descripcion, 'estado_tono', s.tono,
                     'ocupados', to_jsonb(peregrinaciones.f_ocupados_venta(o.id_oferta)),
                     'premios', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p.id_premio, 'descripcion', p.descripcion, 'numero_ganador', p.numero_ganador,
                                   'ganador', (SELECT peregrinaciones.f_desc(k2.nombre_cif, k2.version_clave, v.id_parroquia) FROM peregrinaciones.oferta_tickets t2 JOIN peregrinaciones.oferta_compras k2 ON k2.id_compra = t2.id_compra WHERE t2.id_ticket = p.id_ticket)) ORDER BY p.orden), '[]'::jsonb)
                                   FROM peregrinaciones.oferta_premios p WHERE p.id_oferta = o.id_oferta),
                     'compras', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', k.id_compra, 'nombre', ${nombreCompra}, 'telefono', k.telefono, 'correo', k.correo, 'cantidad', k.cantidad, 'monto', k.monto, 'canal', k.canal,
                                   'cuenta', c.nombre, 'reserva_hasta', k.reserva_hasta, 'motivo', k.motivo, 'tiene_comprobante', k.comprobante_archivo IS NOT NULL, 'fecha', k.fecha_creado,
                                   'numeros', (SELECT COALESCE(jsonb_agg(t.numero ORDER BY t.numero), '[]'::jsonb) FROM peregrinaciones.oferta_tickets t WHERE t.id_compra = k.id_compra),
                                   'estado', k.estado, 'estado_descripcion', s2.descripcion, 'estado_tono', s2.tono,
                                   'acciones', CASE WHEN v_maneja THEN ${acciones('COMPRAS_ACTIVIDAD', 'k.estado')} ELSE '[]'::jsonb END)
                                   ORDER BY k.estado <> 'ENVIADA', k.fecha_creado DESC), '[]'::jsonb)
                                   FROM peregrinaciones.oferta_compras k LEFT JOIN peregrinaciones.cuentas c ON c.id_cuenta = k.id_cuenta
                                   JOIN workflow.wf_estados s2 ON s2.tabla = 'COMPRAS_ACTIVIDAD' AND s2.estado = k.estado WHERE k.id_oferta = o.id_oferta),
                     'acciones', CASE WHEN v_maneja THEN (SELECT COALESCE(jsonb_agg(to_jsonb(ac)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('OFERTAS_ACTIVIDAD', o.estado) ac
                                   WHERE (a.estado = 'ABIERTA' OR ac.transaccion IN ('GANADORES_OFERTA_VIAJE', 'SORTEAR_OFERTA_VIAJE'))
                                     AND (ac.transaccion <> 'GANADORES_OFERTA_VIAJE' OR o.modo_sorteo = 'MANUAL')
                                     AND (ac.transaccion <> 'SORTEAR_OFERTA_VIAJE' OR (o.modo_sorteo = 'AZAR' AND o.sorteado_en IS NULL))) ELSE '[]'::jsonb END)
                     ORDER BY o.estado <> 'ACTIVA', o.fecha_evento), '[]'::jsonb)
                     FROM peregrinaciones.ofertas o JOIN workflow.wf_estados s ON s.tabla = 'OFERTAS_ACTIVIDAD' AND s.estado = o.estado WHERE o.id_actividad = p_actividad));
    END $$;

    CREATE FUNCTION peregrinaciones.f_comprobante_venta(p_compra integer) RETURNS TABLE (archivo varchar, tipo varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT k.comprobante_archivo, k.comprobante_tipo FROM peregrinaciones.oferta_compras k JOIN peregrinaciones.ofertas o ON o.id_oferta = k.id_oferta JOIN peregrinaciones.actividades a ON a.id_actividad = o.id_actividad
        JOIN peregrinaciones.viajes v ON v.id_viaje = a.id_viaje
       WHERE k.id_compra = p_compra AND v.id_parroquia = workflow.f_ctx_parroquia() AND peregrinaciones.f_ve_ventas(a.id_actividad) AND k.comprobante_archivo IS NOT NULL
    $$;

    -- ---------------------------------------------------------------- control de tickets
    CREATE FUNCTION peregrinaciones.f_ticket(p_codigo varchar) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('codigo', t.codigo, 'numero', t.numero, 'activo', t.activo, 'usado_en', t.usado_en,
               'usado_por', (SELECT u.nombres || ' ' || u.apellidos FROM workflow.wf_usuario u WHERE u.id_usuario = t.id_usado_por),
               'estado_compra', k.estado, 'nombre', ${nombreCompra}, 'oferta', o.nombre, 'tipo', o.tipo, 'fecha_evento', o.fecha_evento, 'campana', a.titulo,
               'premio', (SELECT pr.descripcion FROM peregrinaciones.oferta_premios pr WHERE pr.id_ticket = t.id_ticket),
               'valido', t.activo AND k.estado = 'CONFIRMADA')
        FROM peregrinaciones.oferta_tickets t JOIN peregrinaciones.oferta_compras k ON k.id_compra = t.id_compra JOIN peregrinaciones.ofertas o ON o.id_oferta = t.id_oferta
        JOIN peregrinaciones.actividades a ON a.id_actividad = o.id_actividad JOIN peregrinaciones.viajes v ON v.id_viaje = a.id_viaje
       WHERE t.codigo = lower(p_codigo) AND v.id_parroquia = workflow.f_ctx_parroquia() AND peregrinaciones.f_ve_ventas(a.id_actividad)
    $$;

    CREATE PROCEDURE peregrinaciones.p_usar_ticket(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      t record;
    BEGIN
      SELECT x.*, k.estado AS estado_compra, o.tipo, o.id_actividad INTO t FROM peregrinaciones.oferta_tickets x JOIN peregrinaciones.oferta_compras k ON k.id_compra = x.id_compra
        JOIN peregrinaciones.ofertas o ON o.id_oferta = x.id_oferta JOIN peregrinaciones.actividades a ON a.id_actividad = o.id_actividad JOIN peregrinaciones.viajes v ON v.id_viaje = a.id_viaje
       WHERE x.codigo = lower(COALESCE(j ->> 'codigo', '')) AND v.id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE OF x;
      IF t.id_ticket IS NULL OR NOT peregrinaciones.f_ve_ventas(t.id_actividad) THEN ${DENEGADO} END IF;
      IF NOT t.activo OR t.estado_compra <> 'CONFIRMADA' THEN notificacion := 'El ticket no es válido'; RETURN; END IF;
      IF t.tipo <> 'ENTRADA' THEN notificacion := 'Sólo las entradas se marcan como usadas'; RETURN; END IF;
      IF t.usado_en IS NOT NULL THEN notificacion := format('Esta entrada ya se usó el %s', to_char(t.usado_en, 'DD/MM/YYYY HH24:MI')); RETURN; END IF;
      UPDATE peregrinaciones.oferta_tickets SET usado_en = now(), id_usado_por = workflow.f_ctx_usuario() WHERE id_ticket = t.id_ticket;
      datoadicional := t.id_ticket; correcto := true; codigoresultado := 200; notificacion := 'Entrada válida: queda marcada como usada';
    END $procedure$;

    -- ---------------------------------------------------------------- gestión
    CREATE PROCEDURE peregrinaciones.p_gestion_oferta(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      o peregrinaciones.ofertas%ROWTYPE;
      a peregrinaciones.actividades%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      v_sig varchar;
      v_tipo text;
      v_cupo integer;
      v_evento date;
      v_desde date;
      v_hasta date;
      v_tope integer;
      v_id integer;
      y jsonb;
      v_faltan text := '';
      v_premio record;
      v_ticket record;
      v_n integer := 0;
    BEGIN
      SELECT * INTO o FROM peregrinaciones.ofertas WHERE id_oferta = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      SELECT * INTO a FROM peregrinaciones.actividades WHERE id_actividad = COALESCE(o.id_actividad, NULLIF(j ->> 'id_actividad', '')::integer);
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = a.id_viaje AND id_parroquia = workflow.f_ctx_parroquia();
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(o.estado, 'INICIAL'), v_tr, 'OFERTAS_ACTIVIDAD');
      IF v.id_viaje IS NULL OR v_sig IS NULL OR (o.id_oferta IS NULL) <> (v_tr = 'CREAR_OFERTA_VIAJE') OR NOT peregrinaciones.f_maneja(v.id_viaje) THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_suspension(v.id_viaje) IS NOT NULL THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;

      IF v_tr = 'CERRAR_OFERTA_VIAJE' THEN
        WITH x AS (UPDATE peregrinaciones.oferta_compras SET estado = 'VENCIDA', transaccion = v_tr, fecha_modificado = now() WHERE id_oferta = o.id_oferta AND estado = 'RESERVADA' RETURNING id_compra)
        UPDATE peregrinaciones.oferta_tickets t SET activo = false FROM x WHERE t.id_compra = x.id_compra;
        UPDATE peregrinaciones.ofertas SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_oferta = o.id_oferta;
        datoadicional := o.id_oferta; correcto := true; codigoresultado := 200; notificacion := 'Venta cerrada'; RETURN;
      END IF;

      IF v_tr IN ('GANADORES_OFERTA_VIAJE', 'SORTEAR_OFERTA_VIAJE') THEN
        IF o.tipo <> 'RIFA' THEN notificacion := 'Sólo las rifas tienen ganadores'; RETURN; END IF;
        IF o.fecha_evento > current_date THEN notificacion := format('El sorteo es el %s: sólo desde ese día', to_char(o.fecha_evento, 'DD/MM/YYYY')); RETURN; END IF;
        IF a.estado = 'CANCELADA' THEN notificacion := 'La actividad se canceló'; RETURN; END IF;
        PERFORM peregrinaciones.f_vencer_ventas(o.id_oferta);
        IF EXISTS (SELECT 1 FROM peregrinaciones.oferta_compras WHERE id_oferta = o.id_oferta AND estado IN ('ENVIADA', 'RESERVADA')) THEN
          notificacion := 'Hay compras sin resolver: revise los comprobantes y espere a que venzan las reservas, o cierre la venta'; RETURN;
        END IF;
      END IF;

      IF v_tr = 'GANADORES_OFERTA_VIAJE' THEN
        IF o.modo_sorteo <> 'MANUAL' THEN notificacion := 'Esta rifa se sortea al azar en el sistema'; RETURN; END IF;
        IF jsonb_typeof(COALESCE(j -> 'ganadores', '[]'::jsonb)) <> 'array' THEN notificacion := 'Indique los ganadores'; RETURN; END IF;
        IF (SELECT count(*) <> count(DISTINCT z ->> 'numero') FROM jsonb_array_elements(j -> 'ganadores') z WHERE NULLIF(z ->> 'numero', '') IS NOT NULL) THEN notificacion := 'Un número no puede ganar dos premios'; RETURN; END IF;
        FOR y IN SELECT * FROM jsonb_array_elements(j -> 'ganadores') LOOP
          IF NOT EXISTS (SELECT 1 FROM peregrinaciones.oferta_premios WHERE id_premio = NULLIF(y ->> 'id_premio', '')::integer AND id_oferta = o.id_oferta) THEN notificacion := 'Elija el premio'; RETURN; END IF;
          IF NULLIF(y ->> 'numero', '') IS NULL THEN
            UPDATE peregrinaciones.oferta_premios SET numero_ganador = NULL, id_ticket = NULL WHERE id_premio = (y ->> 'id_premio')::integer;
            CONTINUE;
          END IF;
          IF (y ->> 'numero') !~ '^[0-9]{1,6}$' THEN notificacion := 'Indique números válidos'; RETURN; END IF;
          SELECT t.id_ticket, t.numero INTO v_ticket FROM peregrinaciones.oferta_tickets t JOIN peregrinaciones.oferta_compras k ON k.id_compra = t.id_compra
           WHERE t.id_oferta = o.id_oferta AND t.numero = (y ->> 'numero')::integer AND t.activo AND k.estado = 'CONFIRMADA';
          IF v_ticket.id_ticket IS NULL THEN v_faltan := v_faltan || (y ->> 'numero') || ' '; CONTINUE; END IF;
          UPDATE peregrinaciones.oferta_premios SET numero_ganador = v_ticket.numero, id_ticket = v_ticket.id_ticket WHERE id_premio = (y ->> 'id_premio')::integer;
        END LOOP;
        IF v_faltan <> '' THEN RAISE EXCEPTION USING MESSAGE = 'No se vendieron estos números: ' || btrim(v_faltan), ERRCODE = 'P0002'; END IF;
        UPDATE peregrinaciones.ofertas SET sorteado_en = now(), transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_oferta = o.id_oferta;
        datoadicional := o.id_oferta; correcto := true; codigoresultado := 200; notificacion := 'Ganadores registrados'; RETURN;
      END IF;

      -- Al azar, una sola vez, entre los números vendidos y confirmados. Un premio por número.
      IF v_tr = 'SORTEAR_OFERTA_VIAJE' THEN
        IF o.modo_sorteo <> 'AZAR' THEN notificacion := 'En esta rifa los ganadores se registran a mano'; RETURN; END IF;
        IF o.sorteado_en IS NOT NULL THEN notificacion := 'Esta rifa ya se sorteó'; RETURN; END IF;
        IF NOT EXISTS (SELECT 1 FROM peregrinaciones.oferta_premios WHERE id_oferta = o.id_oferta) THEN notificacion := 'Indique los premios antes de sortear'; RETURN; END IF;
        FOR v_premio IN SELECT id_premio FROM peregrinaciones.oferta_premios WHERE id_oferta = o.id_oferta ORDER BY orden LOOP
          SELECT t.id_ticket, t.numero INTO v_ticket FROM peregrinaciones.oferta_tickets t JOIN peregrinaciones.oferta_compras k ON k.id_compra = t.id_compra
           WHERE t.id_oferta = o.id_oferta AND t.activo AND k.estado = 'CONFIRMADA'
             AND NOT EXISTS (SELECT 1 FROM peregrinaciones.oferta_premios p WHERE p.id_ticket = t.id_ticket)
           ORDER BY extensiones.gen_random_bytes(16) LIMIT 1;
          EXIT WHEN NOT FOUND;
          UPDATE peregrinaciones.oferta_premios SET numero_ganador = v_ticket.numero, id_ticket = v_ticket.id_ticket WHERE id_premio = v_premio.id_premio;
          v_n := v_n + 1;
        END LOOP;
        IF v_n = 0 THEN notificacion := 'No hay números vendidos para sortear'; RETURN; END IF;
        UPDATE peregrinaciones.ofertas SET estado = v_sig, sorteado_en = now(), transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_oferta = o.id_oferta;
        datoadicional := o.id_oferta; correcto := true; codigoresultado := 200; notificacion := format('Sorteo hecho: %s premio(s) con ganador', v_n); RETURN;
      END IF;

      IF a.estado <> 'ABIERTA' THEN notificacion := 'La actividad ya está cerrada'; RETURN; END IF;
      v_tipo := COALESCE(o.tipo, j ->> 'tipo');
      IF v_tipo IS NULL OR v_tipo NOT IN ('ENTRADA', 'RIFA') THEN notificacion := 'Elija si es una entrada o una rifa'; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'nombre', ''))) NOT BETWEEN 3 AND 120 THEN notificacion := 'Indique el nombre'; RETURN; END IF;
      IF length(COALESCE(j ->> 'descripcion', '')) > 1000 THEN notificacion := 'La descripción puede tener hasta 1.000 caracteres'; RETURN; END IF;
      IF COALESCE(j ->> 'precio', '') !~ '^[0-9]{1,6}([.][0-9]{1,2})?$' THEN notificacion := 'Indique el precio (0 si es gratis)'; RETURN; END IF;
      IF COALESCE(j ->> 'cupo', '') !~ '^[0-9]{1,6}$' OR (j ->> 'cupo')::integer NOT BETWEEN 1 AND (CASE v_tipo WHEN 'RIFA' THEN 10000 ELSE 100000 END) THEN
        notificacion := CASE v_tipo WHEN 'RIFA' THEN 'La rifa puede tener de 1 a 10.000 números' ELSE 'El cupo va de 1 a 100.000' END; RETURN;
      END IF;
      v_cupo := (j ->> 'cupo')::integer;
      IF o.id_oferta IS NOT NULL THEN
        v_tope := (SELECT COALESCE(max(t.numero), 0) FROM peregrinaciones.oferta_tickets t WHERE t.id_oferta = o.id_oferta AND t.activo);
        IF v_cupo < v_tope THEN notificacion := format('Ya se vendió o reservó hasta el número %s: el cupo no puede ser menor', v_tope); RETURN; END IF;
        IF (j ->> 'precio')::numeric <> o.precio AND v_tope > 0 THEN notificacion := 'Ya hay ventas: el precio no se puede cambiar'; RETURN; END IF;
      END IF;
      IF COALESCE(j ->> 'max_por_compra', '') !~ '^[0-9]{1,3}$' OR (j ->> 'max_por_compra')::integer NOT BETWEEN 1 AND 100 THEN notificacion := 'El máximo por compra va de 1 a 100'; RETURN; END IF;
      IF COALESCE(j ->> 'horas_reserva', '') !~ '^[0-9]{1,3}$' OR (j ->> 'horas_reserva')::integer NOT BETWEEN 1 AND 168 THEN notificacion := 'Las horas de reserva van de 1 a 168'; RETURN; END IF;
      IF v_tipo = 'RIFA' AND COALESCE(j ->> 'modo_sorteo', '') NOT IN ('MANUAL', 'AZAR') THEN notificacion := 'Elija cómo se sortea la rifa'; RETURN; END IF;
      IF NOT ${fechaValida("j ->> 'fecha_evento'")} OR NOT ${fechaValida("j ->> 'venta_desde'")} OR NOT ${fechaValida("j ->> 'venta_hasta'")} THEN notificacion := 'Indique las fechas'; RETURN; END IF;
      BEGIN
        v_evento := (j ->> 'fecha_evento')::date; v_desde := (j ->> 'venta_desde')::date; v_hasta := (j ->> 'venta_hasta')::date;
      EXCEPTION WHEN OTHERS THEN notificacion := 'Revise las fechas'; RETURN; END;
      IF v_evento NOT BETWEEN a.fecha_creado::date AND v.fecha_regreso THEN
        notificacion := format('La fecha del evento o sorteo va desde que se creó la actividad (%s) hasta el regreso del viaje (%s)', to_char(a.fecha_creado, 'DD/MM/YYYY'), to_char(v.fecha_regreso, 'DD/MM/YYYY')); RETURN;
      END IF;
      IF v_desde < a.fecha_creado::date THEN notificacion := format('La venta abre desde que se creó la actividad (%s)', to_char(a.fecha_creado, 'DD/MM/YYYY')); RETURN; END IF;
      IF v_hasta < v_desde OR v_hasta > v_evento THEN notificacion := 'La venta termina después de abrir y, como tarde, el día del evento o sorteo'; RETURN; END IF;
      IF v_tipo = 'RIFA' AND (jsonb_typeof(COALESCE(j -> 'premios', '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(j -> 'premios', '[]'::jsonb)) NOT BETWEEN 1 AND 50
          OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(j -> 'premios') z WHERE length(btrim(z)) NOT BETWEEN 2 AND 200)) THEN
        notificacion := 'Indique los premios de la rifa, de 2 a 200 caracteres cada uno'; RETURN;
      END IF;

      IF o.id_oferta IS NULL THEN
        INSERT INTO peregrinaciones.ofertas (id_actividad, tipo, nombre, descripcion, precio, cupo, fecha_evento, venta_desde, venta_hasta, max_por_compra, horas_reserva, modo_sorteo, estado, transaccion, id_creado_por)
        VALUES (a.id_actividad, v_tipo, btrim(j ->> 'nombre'), NULLIF(btrim(j ->> 'descripcion'), ''), (j ->> 'precio')::numeric, v_cupo, v_evento, v_desde, v_hasta, (j ->> 'max_por_compra')::integer,
                (j ->> 'horas_reserva')::integer, CASE WHEN v_tipo = 'RIFA' THEN j ->> 'modo_sorteo' END, v_sig, v_tr, workflow.f_ctx_usuario())
        RETURNING id_oferta INTO v_id;
      ELSE
        v_id := o.id_oferta;
        UPDATE peregrinaciones.ofertas SET nombre = btrim(j ->> 'nombre'), descripcion = NULLIF(btrim(j ->> 'descripcion'), ''), precio = (j ->> 'precio')::numeric, cupo = v_cupo, fecha_evento = v_evento,
               venta_desde = v_desde, venta_hasta = v_hasta, max_por_compra = (j ->> 'max_por_compra')::integer, horas_reserva = (j ->> 'horas_reserva')::integer,
               modo_sorteo = CASE WHEN o.tipo = 'RIFA' THEN j ->> 'modo_sorteo' END, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_oferta = v_id;
        DELETE FROM peregrinaciones.oferta_premios WHERE id_oferta = v_id;
      END IF;
      IF v_tipo = 'RIFA' THEN
        INSERT INTO peregrinaciones.oferta_premios (id_oferta, orden, descripcion)
        SELECT v_id, ord, btrim(z) FROM jsonb_array_elements_text(j -> 'premios') WITH ORDINALITY AS p(z, ord);
      END IF;
      datoadicional := v_id; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'CREAR_OFERTA_VIAJE' THEN CASE v_tipo WHEN 'RIFA' THEN 'Rifa a la venta' ELSE 'Entradas a la venta' END ELSE 'Guardado' END;
    END $procedure$;

    CREATE PROCEDURE peregrinaciones.p_gestion_venta(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      k peregrinaciones.oferta_compras%ROWTYPE;
      o peregrinaciones.ofertas%ROWTYPE;
      a peregrinaciones.actividades%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
      v_sig varchar;
      v_nombre text := btrim(regexp_replace(COALESCE(j ->> 'nombre', ''), '\s+', ' ', 'g'));
      v_tel text := NULLIF(btrim(COALESCE(j ->> 'telefono', '')), '');
      v_correo text := NULLIF(lower(btrim(COALESCE(j ->> 'correo', ''))), '');
      v_cuenta integer := NULLIF(j ->> 'id_cuenta', '')::integer;
      v_numeros integer[];
      v_version integer;
      v_err text;
    BEGIN
      SELECT * INTO k FROM peregrinaciones.oferta_compras WHERE id_compra = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      SELECT * INTO o FROM peregrinaciones.ofertas WHERE id_oferta = COALESCE(k.id_oferta, NULLIF(j ->> 'id_oferta', '')::integer);
      SELECT * INTO a FROM peregrinaciones.actividades WHERE id_actividad = o.id_actividad;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = a.id_viaje AND id_parroquia = workflow.f_ctx_parroquia();
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(k.estado, 'INICIAL'), v_tr, 'COMPRAS_ACTIVIDAD');
      IF v.id_viaje IS NULL OR v_sig IS NULL OR (k.id_compra IS NULL) <> (v_tr = 'VENDER_LOCAL_VIAJE') OR NOT peregrinaciones.f_maneja(v.id_viaje) THEN ${DENEGADO} END IF;
      IF peregrinaciones.f_suspension(v.id_viaje) IS NOT NULL THEN notificacion := peregrinaciones.f_motivo_consulta(v.id_viaje); RETURN; END IF;

      IF v_tr = 'CONFIRMAR_COMPRA_VIAJE' THEN
        IF a.estado <> 'ABIERTA' THEN notificacion := 'La actividad ya está cerrada'; RETURN; END IF;
        UPDATE peregrinaciones.oferta_compras SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_compra = k.id_compra;
        PERFORM peregrinaciones.f_ingreso_venta(k.id_compra);
        datoadicional := k.id_compra; correcto := true; codigoresultado := 200; notificacion := 'Pago confirmado: el comprador recibe sus tickets'; RETURN;
      END IF;
      IF v_tr IN ('RECHAZAR_COMPRA_VIAJE', 'ANULAR_COMPRA_VIAJE') THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
        IF v_tr = 'ANULAR_COMPRA_VIAJE' AND a.estado <> 'ABIERTA' THEN notificacion := 'La actividad ya se repartió: no se puede anular'; RETURN; END IF;
        IF v_tr = 'ANULAR_COMPRA_VIAJE' AND EXISTS (SELECT 1 FROM peregrinaciones.oferta_premios p JOIN peregrinaciones.oferta_tickets t ON t.id_ticket = p.id_ticket WHERE t.id_compra = k.id_compra) THEN
          notificacion := 'Un número de esta compra ganó un premio: no se puede anular'; RETURN;
        END IF;
        IF k.id_registro IS NOT NULL AND peregrinaciones.f_mes_cerrado(ARRAY[k.id_cuenta], (SELECT r.fecha FROM peregrinaciones.actividad_registros r WHERE r.id_registro = k.id_registro)) THEN
          notificacion := 'Ese mes ya está cerrado en Contabilidad: no se puede anular'; RETURN;
        END IF;
        UPDATE peregrinaciones.oferta_compras SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_compra = k.id_compra;
        UPDATE peregrinaciones.oferta_tickets SET activo = false WHERE id_compra = k.id_compra;
        IF k.id_registro IS NOT NULL THEN
          PERFORM peregrinaciones.f_anular_mov('ACTIVIDAD', k.id_registro, 'Compra anulada: ' || btrim(j ->> 'motivo'));
          UPDATE peregrinaciones.actividad_registros SET estado = 'RECHAZADO', transaccion = 'RECHAZAR_REGISTRO', motivo = left('Compra anulada: ' || btrim(j ->> 'motivo'), 300), fecha_modificado = now() WHERE id_registro = k.id_registro;
        END IF;
        datoadicional := k.id_compra; correcto := true; codigoresultado := 200;
        notificacion := CASE v_tr WHEN 'RECHAZAR_COMPRA_VIAJE' THEN 'Pago rechazado: los números quedan libres' ELSE 'Compra anulada y su ingreso revertido' END; RETURN;
      END IF;

      -- Venta registrada por el equipo: queda confirmada al instante.
      IF a.estado <> 'ABIERTA' OR o.estado <> 'ACTIVA' THEN notificacion := 'La venta está cerrada'; RETURN; END IF;
      IF current_date NOT BETWEEN o.venta_desde AND o.venta_hasta THEN
        notificacion := format('Se vende del %s al %s', to_char(o.venta_desde, 'DD/MM/YYYY'), to_char(o.venta_hasta, 'DD/MM/YYYY')); RETURN;
      END IF;
      IF length(v_nombre) NOT BETWEEN 3 AND 120 THEN notificacion := 'Indique el nombre del comprador'; RETURN; END IF;
      IF v_tel IS NOT NULL AND NOT COALESCE(parametricas.f_telefono_valido(v_tel), false) THEN notificacion := 'El celular debe tener 8 dígitos y no iniciar en 0'; RETURN; END IF;
      IF v_correo IS NOT NULL AND (length(v_correo) > 200 OR NOT COALESCE(parametricas.f_correo_valido(v_correo), false)) THEN notificacion := 'Indique un correo válido'; RETURN; END IF;
      IF o.precio > 0 AND NOT EXISTS (SELECT 1 FROM peregrinaciones.cuentas c WHERE c.id_cuenta = v_cuenta AND c.id_viaje = v.id_viaje AND c.estado = 'ACTIVA' AND c.id_moneda = v.id_moneda) THEN
        notificacion := format('Elija una cuenta del viaje en %s', peregrinaciones.f_moneda(v.id_moneda)); RETURN;
      END IF;
      IF o.tipo = 'RIFA' THEN
        v_numeros := ARRAY(SELECT (z #>> '{}')::integer FROM jsonb_array_elements(COALESCE(j -> 'numeros', '[]'::jsonb)) z WHERE (z #>> '{}') ~ '^[0-9]{1,6}$');
        IF cardinality(v_numeros) <> jsonb_array_length(COALESCE(j -> 'numeros', '[]'::jsonb)) THEN notificacion := 'Indique números válidos'; RETURN; END IF;
      ELSIF COALESCE(j ->> 'cantidad', '') !~ '^[0-9]{1,3}$' OR (j ->> 'cantidad')::integer NOT BETWEEN 1 AND 100 THEN
        notificacion := 'Indique la cantidad'; RETURN;
      END IF;
      v_version := parroquia.f_version_escritura(v.id_parroquia);
      INSERT INTO peregrinaciones.oferta_compras (id_oferta, codigo, version_clave, nombre_cif, telefono, correo, cantidad, monto, canal, id_cuenta, estado, transaccion, id_creado_por)
      VALUES (o.id_oferta, encode(extensiones.gen_random_bytes(18), 'hex'), v_version, extensiones.pgp_sym_encrypt(v_nombre, parroquia.f_clave_interna(v.id_parroquia, v_version), '${PGP}'),
              v_tel, v_correo, 1, 0, 'LOCAL', CASE WHEN o.precio > 0 THEN v_cuenta END, v_sig, v_tr, workflow.f_ctx_usuario())
      RETURNING * INTO k;
      v_err := peregrinaciones.f_apartar_venta(k.id_compra, o.id_oferta, NULLIF(j ->> 'cantidad', '')::integer, v_numeros);
      IF v_err IS NOT NULL THEN RAISE EXCEPTION USING MESSAGE = v_err, ERRCODE = 'P0002'; END IF;
      PERFORM peregrinaciones.f_ingreso_venta(k.id_compra);
      datoadicional := k.id_compra; correcto := true; codigoresultado := 200; notificacion := 'Venta registrada';
    END $procedure$;

    -- Avisos: la compra para quien la ve, los tickets y los ganadores.
    CREATE FUNCTION peregrinaciones.f_aviso_venta_ve(p_compra integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT peregrinaciones.f_aviso_venta(k.id_compra) FROM peregrinaciones.oferta_compras k JOIN peregrinaciones.ofertas o ON o.id_oferta = k.id_oferta
       WHERE k.id_compra = p_compra AND peregrinaciones.f_ve_ventas(o.id_actividad)
    $$;

    CREATE FUNCTION peregrinaciones.f_tickets_venta(p_codigo varchar) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('nombre', ${nombreCompra}, 'campana', a.titulo, 'oferta', o.nombre, 'tipo', o.tipo, 'fecha_evento', o.fecha_evento, 'precio', o.precio, 'parroquia', p.nombre, 'compra', k.id_compra,
               'moneda', peregrinaciones.f_moneda(v.id_moneda), 'ruta_ticket', 'tv',
               'tickets', (SELECT jsonb_agg(jsonb_build_object('numero', t.numero, 'codigo', t.codigo) ORDER BY t.numero) FROM peregrinaciones.oferta_tickets t WHERE t.id_compra = k.id_compra AND t.activo))
        FROM peregrinaciones.oferta_compras k JOIN peregrinaciones.ofertas o ON o.id_oferta = k.id_oferta JOIN peregrinaciones.actividades a ON a.id_actividad = o.id_actividad
        JOIN peregrinaciones.viajes v ON v.id_viaje = a.id_viaje JOIN parroquia.parroquias p ON p.id_parroquia = v.id_parroquia
       WHERE k.codigo = lower(p_codigo) AND k.estado = 'CONFIRMADA'
    $$;

    CREATE FUNCTION peregrinaciones.f_avisos_ganadores(p_oferta integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('correo', k.correo, 'nombre', ${nombreCompra}, 'premio', pr.descripcion, 'numero', pr.numero_ganador, 'rifa', o.nombre,
               'campana', a.titulo, 'parroquia', p.nombre, 'telefono_parroquia', p.telefono, 'correo_parroquia', p.correo)), '[]'::jsonb)
        FROM peregrinaciones.oferta_premios pr JOIN peregrinaciones.oferta_tickets t ON t.id_ticket = pr.id_ticket JOIN peregrinaciones.oferta_compras k ON k.id_compra = t.id_compra
        JOIN peregrinaciones.ofertas o ON o.id_oferta = pr.id_oferta JOIN peregrinaciones.actividades a ON a.id_actividad = o.id_actividad JOIN peregrinaciones.viajes v ON v.id_viaje = a.id_viaje
        JOIN parroquia.parroquias p ON p.id_parroquia = v.id_parroquia
       WHERE pr.id_oferta = p_oferta AND v.id_parroquia = workflow.f_ctx_parroquia() AND peregrinaciones.f_maneja(v.id_viaje) AND k.correo IS NOT NULL
    $$;

    -- ---------------------------------------------------------------- público
    CREATE FUNCTION peregrinaciones.f_a_la_venta(o peregrinaciones.ofertas, a peregrinaciones.actividades, v peregrinaciones.viajes) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT v.publica AND v.estado IN ('ABIERTA', 'CERRADA') AND a.estado = 'ABIERTA' AND o.estado = 'ACTIVA' AND current_date BETWEEN o.venta_desde AND o.venta_hasta
             AND peregrinaciones.f_suspension(v.id_viaje) IS NULL
    $$;

    -- Cuentas de banco del viaje en su moneda, con QR, para pagar los tickets.
    CREATE FUNCTION peregrinaciones.f_cuentas_venta(p_viaje integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cuenta, 'nombre', c.nombre, 'banco', COALESCE(cc.banco, c.banco), 'numero', COALESCE(cc.numero, c.numero), 'titular', c.titular) ORDER BY c.nombre), '[]'::jsonb)
        FROM peregrinaciones.cuentas c JOIN peregrinaciones.viajes v ON v.id_viaje = c.id_viaje LEFT JOIN contabilidad.cuentas cc ON cc.id_cuenta = c.id_cuenta_contable
       WHERE c.id_viaje = p_viaje AND c.tipo = 'BANCO' AND c.para_pagos AND c.estado = 'ACTIVA' AND c.id_moneda = v.id_moneda AND COALESCE(cc.qr_archivo, c.qr_archivo) IS NOT NULL
    $$;

    -- Lo que muestra la página del viaje: lo que está a la venta y los ganadores de las rifas ya sorteadas.
    CREATE FUNCTION peregrinaciones.f_ventas_publicas(p_viaje integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('cuentas', peregrinaciones.f_cuentas_venta(p_viaje),
        'ofertas', COALESCE(jsonb_agg(jsonb_build_object('id', o.id_oferta, 'tipo', o.tipo, 'actividad', a.titulo, 'nombre', o.nombre, 'descripcion', o.descripcion, 'precio', o.precio, 'cupo', o.cupo,
                 'fecha_evento', o.fecha_evento, 'venta_hasta', o.venta_hasta, 'max_por_compra', o.max_por_compra, 'horas_reserva', o.horas_reserva, 'modo_sorteo', o.modo_sorteo,
                 'a_la_venta', peregrinaciones.f_a_la_venta(o, a, v),
                 'ocupados', CASE WHEN o.tipo = 'RIFA' THEN to_jsonb(peregrinaciones.f_ocupados_venta(o.id_oferta)) END,
                 'disponibles', o.cupo - cardinality(peregrinaciones.f_ocupados_venta(o.id_oferta)),
                 'premios', (SELECT COALESCE(jsonb_agg(jsonb_build_object('descripcion', p.descripcion, 'numero_ganador', p.numero_ganador) ORDER BY p.orden), '[]'::jsonb) FROM peregrinaciones.oferta_premios p WHERE p.id_oferta = o.id_oferta))
               ORDER BY o.fecha_evento, o.id_oferta), '[]'::jsonb))
        FROM peregrinaciones.ofertas o JOIN peregrinaciones.actividades a ON a.id_actividad = o.id_actividad JOIN peregrinaciones.viajes v ON v.id_viaje = a.id_viaje
       WHERE a.id_viaje = p_viaje AND (peregrinaciones.f_a_la_venta(o, a, v) OR (o.sorteado_en IS NOT NULL AND EXISTS (SELECT 1 FROM peregrinaciones.oferta_premios p WHERE p.id_oferta = o.id_oferta AND p.numero_ganador IS NOT NULL)))
    $$;

    CREATE FUNCTION peregrinaciones.f_qr_venta(p_viaje varchar, p_cuenta integer) RETURNS TABLE (archivo varchar, tipo varchar, contable boolean, id_parroquia integer)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(cc.qr_archivo, c.qr_archivo), COALESCE(cc.qr_tipo, c.qr_tipo), cc.id_cuenta IS NOT NULL, v.id_parroquia
        FROM peregrinaciones.cuentas c JOIN peregrinaciones.viajes v ON v.id_viaje = c.id_viaje LEFT JOIN contabilidad.cuentas cc ON cc.id_cuenta = c.id_cuenta_contable
       WHERE c.id_cuenta = p_cuenta AND v.codigo = upper(p_viaje) AND v.publica AND c.tipo = 'BANCO' AND c.para_pagos AND c.estado = 'ACTIVA' AND COALESCE(cc.qr_archivo, c.qr_archivo) IS NOT NULL
         AND EXISTS (SELECT 1 FROM peregrinaciones.ofertas o JOIN peregrinaciones.actividades a ON a.id_actividad = o.id_actividad WHERE a.id_viaje = v.id_viaje)
    $$;

    CREATE FUNCTION peregrinaciones.f_reservar_venta(p_viaje varchar, p_json jsonb, p_ip inet) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      j jsonb := COALESCE(p_json, '{}'::jsonb);
      o peregrinaciones.ofertas%ROWTYPE;
      a peregrinaciones.actividades%ROWTYPE;
      v peregrinaciones.viajes%ROWTYPE;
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
      SELECT * INTO o FROM peregrinaciones.ofertas WHERE id_oferta = NULLIF(j ->> 'id_oferta', '')::integer;
      SELECT * INTO a FROM peregrinaciones.actividades WHERE id_actividad = o.id_actividad;
      SELECT * INTO v FROM peregrinaciones.viajes WHERE id_viaje = a.id_viaje AND codigo = upper(p_viaje);
      IF v.id_viaje IS NULL OR NOT peregrinaciones.f_a_la_venta(o, a, v) THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Esta venta no está abierta'); END IF;
      v_gratis := o.precio = 0;
      v_err := CASE
        WHEN length(v_nombre) NOT BETWEEN 3 AND 120 THEN 'Indique su nombre completo'
        WHEN NOT COALESCE(parametricas.f_telefono_valido(v_tel), false) THEN 'Indique un celular válido: 8 dígitos y sin iniciar en 0'
        WHEN length(v_correo) > 200 OR NOT COALESCE(parametricas.f_correo_valido(v_correo), false) THEN 'Indique un correo válido: ahí le llegan sus tickets'
        WHEN NOT v_gratis AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(peregrinaciones.f_cuentas_venta(v.id_viaje)) x WHERE (x ->> 'id')::integer = v_cuenta) THEN 'Elija la cuenta a la que va a pagar'
        WHEN o.tipo = 'ENTRADA' AND (COALESCE(j ->> 'cantidad', '') !~ '^[0-9]{1,3}$' OR (j ->> 'cantidad')::integer < 1) THEN 'Indique cuántas entradas'
      END;
      IF v_err IS NOT NULL THEN RETURN jsonb_build_object('correcto', false, 'mensaje', v_err); END IF;
      IF o.tipo = 'RIFA' THEN
        v_numeros := ARRAY(SELECT (z #>> '{}')::integer FROM jsonb_array_elements(CASE WHEN jsonb_typeof(j -> 'numeros') = 'array' THEN j -> 'numeros' ELSE '[]'::jsonb END) z WHERE (z #>> '{}') ~ '^[0-9]{1,6}$');
      END IF;
      v_version := parroquia.f_version_escritura(v.id_parroquia);
      INSERT INTO peregrinaciones.oferta_compras (id_oferta, codigo, version_clave, nombre_cif, telefono, correo, cantidad, monto, canal, id_cuenta, reserva_hasta, ip, estado, transaccion)
      VALUES (o.id_oferta, encode(extensiones.gen_random_bytes(18), 'hex'), v_version, extensiones.pgp_sym_encrypt(v_nombre, parroquia.f_clave_interna(v.id_parroquia, v_version), '${PGP}'),
              v_tel, v_correo, 1, 0, 'LINEA', CASE WHEN NOT v_gratis THEN v_cuenta END, CASE WHEN NOT v_gratis THEN now() + make_interval(hours => o.horas_reserva) END, p_ip,
              CASE WHEN v_gratis THEN 'CONFIRMADA' ELSE 'RESERVADA' END, 'RESERVAR')
      RETURNING id_compra INTO v_id;
      v_err := peregrinaciones.f_apartar_venta(v_id, o.id_oferta, NULLIF(j ->> 'cantidad', '')::integer, v_numeros);
      IF v_err IS NOT NULL THEN RAISE EXCEPTION USING MESSAGE = v_err, ERRCODE = 'P0002'; END IF;
      RETURN jsonb_build_object('correcto', true, 'mensaje', CASE WHEN v_gratis THEN 'Listo: le enviamos sus tickets por correo' ELSE 'Reservado: pague y suba el comprobante' END, 'aviso', peregrinaciones.f_aviso_venta(v_id));
    END $$;

    -- Compra vista por quien la hizo, con el código que recibió.
    CREATE FUNCTION peregrinaciones.f_compra_publica(p_codigo varchar) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      x peregrinaciones.oferta_compras%ROWTYPE;
    BEGIN
      SELECT * INTO x FROM peregrinaciones.oferta_compras WHERE codigo = lower(p_codigo);
      IF x.id_compra IS NULL THEN RETURN NULL; END IF;
      PERFORM peregrinaciones.f_vencer_ventas(x.id_oferta);
      RETURN (SELECT jsonb_build_object('codigo', k.codigo, 'estado', k.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono, 'monto', k.monto, 'cantidad', k.cantidad,
                'reserva_hasta', k.reserva_hasta, 'motivo', k.motivo, 'tiene_comprobante', k.comprobante_archivo IS NOT NULL, 'nombre', ${nombreCompra}, 'oferta', o.nombre, 'tipo', o.tipo,
                'fecha_evento', o.fecha_evento, 'actividad', a.titulo, 'viaje', v.titulo, 'codigo_viaje', v.codigo, 'organiza', p.nombre, 'moneda', peregrinaciones.f_moneda(v.id_moneda),
                'cuenta', (SELECT jsonb_build_object('id', c.id_cuenta, 'nombre', c.nombre, 'banco', COALESCE(cc.banco, c.banco), 'numero', COALESCE(cc.numero, c.numero),
                                    'tiene_qr', COALESCE(cc.qr_archivo, c.qr_archivo) IS NOT NULL)
                             FROM peregrinaciones.cuentas c LEFT JOIN contabilidad.cuentas cc ON cc.id_cuenta = c.id_cuenta_contable WHERE c.id_cuenta = k.id_cuenta),
                'numeros', (SELECT COALESCE(jsonb_agg(t.numero ORDER BY t.numero), '[]'::jsonb) FROM peregrinaciones.oferta_tickets t WHERE t.id_compra = k.id_compra))
              FROM peregrinaciones.oferta_compras k JOIN peregrinaciones.ofertas o ON o.id_oferta = k.id_oferta JOIN peregrinaciones.actividades a ON a.id_actividad = o.id_actividad
              JOIN peregrinaciones.viajes v ON v.id_viaje = a.id_viaje JOIN parroquia.parroquias p ON p.id_parroquia = v.id_parroquia
              JOIN workflow.wf_estados e ON e.tabla = 'COMPRAS_ACTIVIDAD' AND e.estado = k.estado WHERE k.id_compra = x.id_compra);
    END $$;

    CREATE FUNCTION peregrinaciones.f_comprobante_compra(p_codigo varchar, p_archivo varchar, p_tipo varchar) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      k peregrinaciones.oferta_compras%ROWTYPE;
    BEGIN
      SELECT * INTO k FROM peregrinaciones.oferta_compras WHERE codigo = lower(p_codigo) FOR UPDATE;
      IF k.id_compra IS NULL THEN RAISE EXCEPTION USING MESSAGE = 'No encontramos la compra', ERRCODE = 'P0002'; END IF;
      IF k.estado = 'RESERVADA' AND k.reserva_hasta < now() THEN RAISE EXCEPTION USING MESSAGE = 'La reserva venció: vuelva a elegir sus tickets', ERRCODE = 'P0002'; END IF;
      IF k.estado NOT IN ('RESERVADA', 'ENVIADA') THEN RAISE EXCEPTION USING MESSAGE = 'Esta compra ya no recibe comprobantes', ERRCODE = 'P0002'; END IF;
      UPDATE peregrinaciones.oferta_compras SET comprobante_archivo = p_archivo, comprobante_tipo = p_tipo, estado = 'ENVIADA', transaccion = 'ENVIAR_COMPROBANTE', fecha_modificado = now() WHERE id_compra = k.id_compra;
      RETURN jsonb_build_object('antes', k.comprobante_archivo, 'aviso', peregrinaciones.f_aviso_venta(k.id_compra));
    END $$;
  `);

  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    DO $restaurar$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT firma, definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP
        EXECUTE r.definicion;
      END LOOP;
    END $restaurar$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP PROCEDURE peregrinaciones.p_gestion_venta(text, boolean, text, integer, integer), peregrinaciones.p_gestion_oferta(text, boolean, text, integer, integer), peregrinaciones.p_usar_ticket(text, boolean, text, integer, integer);
    DROP FUNCTION peregrinaciones.f_comprobante_compra(varchar, varchar, varchar), peregrinaciones.f_compra_publica(varchar), peregrinaciones.f_reservar_venta(varchar, jsonb, inet),
      peregrinaciones.f_qr_venta(varchar, integer), peregrinaciones.f_ventas_publicas(integer), peregrinaciones.f_cuentas_venta(integer),
      peregrinaciones.f_a_la_venta(peregrinaciones.ofertas, peregrinaciones.actividades, peregrinaciones.viajes), peregrinaciones.f_avisos_ganadores(integer), peregrinaciones.f_tickets_venta(varchar),
      peregrinaciones.f_aviso_venta_ve(integer), peregrinaciones.f_ticket(varchar), peregrinaciones.f_comprobante_venta(integer), peregrinaciones.f_ventas_actividad(integer), peregrinaciones.f_ve_ventas(integer),
      peregrinaciones.f_aviso_venta(integer), peregrinaciones.f_cerrar_ofertas(integer), peregrinaciones.f_ingreso_venta(integer), peregrinaciones.f_apartar_venta(integer, integer, integer, integer[]),
      peregrinaciones.f_ocupados_venta(integer), peregrinaciones.f_vencer_ventas(integer), peregrinaciones.f_compras_recifrar(integer, integer, integer, integer), peregrinaciones.f_compras_pendientes(integer, integer);
    DELETE FROM parroquia.registro_cifrado WHERE recurso = 'COMPRAS_VIAJE';
    DROP TABLE peregrinaciones.oferta_premios, peregrinaciones.oferta_tickets, peregrinaciones.oferta_compras, peregrinaciones.ofertas;
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_transiciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_transacciones WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_estados WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
    DELETE FROM workflow.wf_tablas WHERE tabla IN (${Object.keys(TABLAS).map(q).join(', ')});
  `);
};
