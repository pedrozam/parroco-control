// Venta de comida y productos, carrito y entrega (2026-12-03).
//  - Además de entradas y rifas, una campaña vende COMIDA (platos, postres, refrescos…) y PRODUCTOS (adornos,
//    artesanías…), con su categoría (lista CATEGORIA_VENTA, que la parroquia puede ampliar). La comida tiene fecha y
//    horario de entrega, y puede ofrecer «para llevar» y delivery. Las zonas de delivery son de la campaña, con un costo
//    estimado que se paga al recibir: no entra en el pago.
//  - Cada venta es un PEDIDO de una o varias líneas (una compra por oferta) de la misma campaña, con un solo comprador,
//    un solo pago, un solo comprobante y un solo recibo. Las compras que ya existían quedan como pedidos de una línea
//    con el mismo código, así los enlaces enviados siguen sirviendo.
//  - Los tickets de comida y productos llevan su entrega: PENDIENTE, EN_PROCESO (sólo comida) y ENTREGADO. Al escanear
//    uno se marca el pedido entero.
//  - Con talonario preimpreso (y en los productos) la parroquia indica de dónde se recogen los tickets o lo comprado
//    (por ejemplo, en la secretaría parroquial o en las misas comunitarias); en línea, al comprador se le dice
//    «Pase a recoger a …».
export const shorthands = undefined;

const MIG = '1842800000000';
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, campanas, contabilidad, grupos, web, pastoral, comun, parroquia, empresa, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '', INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const PGP = 'cipher-algo=aes256, s2k-mode=1';
const descifrar = (col, parroquia, version) => `extensiones.pgp_sym_decrypt(${col}, parroquia.f_clave_interna(${parroquia}, ${version}))`;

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

const F = {
  apartar: 'campanas.f_apartar(integer,integer,integer,integer[])',
  oferta: 'campanas.p_gestion_oferta(text,boolean,text,integer,integer)',
  campana: 'campanas.p_gestion_campana(text,boolean,text,integer,integer)',
  detalle: 'campanas.f_campana(integer)',
  publica: 'campanas.f_campana_publica(varchar,integer)',
  reservar: 'campanas.f_reservar(varchar,jsonb,inet)',
  compra: 'campanas.p_gestion_compra(text,boolean,text,integer,integer)',
  vencer: 'campanas.f_vencer_reservas(integer)',
  ticket: 'campanas.f_ticket(varchar)',
  recibo: 'campanas.f_recibo_compra(integer)',
};

// Datos del pedido para avisos, la página del comprador y el control de entrega.
const DATOS_PEDIDO = (alias, parroquia) => `'modalidad', ${alias}.modalidad, 'hora', to_char(${alias}.hora, 'HH24:MI'), 'zona', ${alias}.zona, 'costo_delivery', ${alias}.costo_delivery,
        'direccion', CASE WHEN ${alias}.direccion_cif IS NOT NULL THEN ${descifrar(`${alias}.direccion_cif`, parroquia, `${alias}.version_clave`)} END`;

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${Object.values(F).map(q).join(', ')}]) f;

    -- ---------------------------------------------------------------- categorías
    INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, transaccion, configurable_parroquia)
    VALUES (NULL, 'CATEGORIA_VENTA', 'Categorías de venta (comida y productos)', 0, '{}', 'CREAR_CLASIFICADOR', true);
    INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, transaccion)
    SELECT g.id_clasificador, v.codigo, v.nombre, v.orden, v.atributos::jsonb, 'CREAR_CLASIFICADOR'
      FROM parametricas.par_clasificador g, (VALUES ('PLATO', 'Plato', 1, '{"tipo": "COMIDA"}'), ('POSTRE', 'Postre', 2, '{"tipo": "COMIDA"}'),
             ('REFRESCO', 'Refresco o bebida', 3, '{"tipo": "COMIDA"}'), ('SNACK', 'Snack o merienda', 4, '{"tipo": "COMIDA"}'),
             ('ADORNO', 'Adorno', 5, '{"tipo": "PRODUCTO"}'), ('ARTESANIA', 'Artesanía', 6, '{"tipo": "PRODUCTO"}'),
             ('ARTICULO_RELIGIOSO', 'Artículo religioso', 7, '{"tipo": "PRODUCTO"}'), ('OTRO', 'Otro', 9, '{}')) v(codigo, nombre, orden, atributos)
     WHERE g.codigo = 'CATEGORIA_VENTA' AND g.id_padre IS NULL;

    -- ---------------------------------------------------------------- ofertas, zonas, pedidos y entrega
    DO $tipo$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT conname FROM pg_constraint WHERE conrelid = 'campanas.ofertas'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%tipo%ENTRADA%' LOOP
        EXECUTE format('ALTER TABLE campanas.ofertas DROP CONSTRAINT %I', r.conname);
      END LOOP;
    END $tipo$;
    ALTER TABLE campanas.ofertas ADD CONSTRAINT ck_ofertas_tipo CHECK (tipo IN ('ENTRADA', 'RIFA', 'COMIDA', 'PRODUCTO')),
      ADD COLUMN id_categoria integer REFERENCES parametricas.par_clasificador (id_clasificador),
      ADD COLUMN entrega_desde time, ADD COLUMN entrega_hasta time,
      ADD COLUMN para_llevar boolean NOT NULL DEFAULT false, ADD COLUMN delivery boolean NOT NULL DEFAULT false,
      ADD COLUMN lugar_recojo varchar(200);

    CREATE TABLE campanas.zonas (
      id_zona integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_campana integer NOT NULL REFERENCES campanas.campanas (id_campana),
      nombre varchar(80) NOT NULL,
      costo numeric(10, 2) NOT NULL CHECK (costo >= 0),
      orden integer NOT NULL
    );
    CREATE INDEX ix_zonas_campana ON campanas.zonas (id_campana);

    -- La zona y su costo se copian al pedido: cambiar las zonas después no altera lo ya pedido.
    CREATE TABLE campanas.pedidos (
      id_pedido integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_campana integer NOT NULL REFERENCES campanas.campanas (id_campana),
      codigo varchar(48) NOT NULL UNIQUE,
      modalidad varchar(10) CHECK (modalidad IN ('EN_LUGAR', 'LLEVAR', 'DELIVERY')),
      hora time,
      zona varchar(80),
      costo_delivery numeric(10, 2),
      version_clave integer,
      direccion_cif bytea,
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario)
    );
    ALTER TABLE campanas.compras ADD COLUMN id_pedido integer REFERENCES campanas.pedidos (id_pedido);
    CREATE INDEX ix_compras_pedido ON campanas.compras (id_pedido);
    INSERT INTO campanas.pedidos (id_campana, codigo, fecha_creado, id_creado_por)
    SELECT o.id_campana, k.codigo, k.fecha_creado, k.id_creado_por FROM campanas.compras k JOIN campanas.ofertas o ON o.id_oferta = k.id_oferta;
    UPDATE campanas.compras k SET id_pedido = p.id_pedido FROM campanas.pedidos p WHERE p.codigo = k.codigo;

    ALTER TABLE campanas.tickets ADD COLUMN entrega varchar(12) CHECK (entrega IN ('PENDIENTE', 'EN_PROCESO', 'ENTREGADO')),
      ADD COLUMN fecha_en_proceso timestamptz, ADD COLUMN fecha_entregado timestamptz,
      ADD COLUMN id_entregado_por integer REFERENCES workflow.wf_usuario (id_usuario);
    REVOKE ALL ON campanas.zonas, campanas.pedidos FROM pc_app;

    -- ---------------------------------------------------------------- reglas de venta
    -- Los tickets de comida y productos nacen pendientes de entrega; los mensajes hablan de lo que se vende.
    ${parche(F.apartar, [
      [`RETURN CASE WHEN cardinality(v_ocupados) >= o.cupo THEN 'Ya no quedan entradas' ELSE format('Quedan %s entradas', o.cupo - cardinality(v_ocupados)) END;`,
       `RETURN CASE WHEN cardinality(v_ocupados) >= o.cupo THEN format('Ya no quedan: %s', o.nombre)
                    ELSE format('Quedan %s de %s', o.cupo - cardinality(v_ocupados), o.nombre) END;`],
      [`INSERT INTO campanas.tickets (id_compra, id_oferta, numero, codigo)
      SELECT p_compra, p_oferta, x, encode(extensiones.gen_random_bytes(16), 'hex') FROM unnest(v_numeros) x;`,
       `INSERT INTO campanas.tickets (id_compra, id_oferta, numero, codigo, entrega)
      SELECT p_compra, p_oferta, x, encode(extensiones.gen_random_bytes(16), 'hex'), CASE WHEN o.tipo IN ('COMIDA', 'PRODUCTO') THEN 'PENDIENTE' END FROM unnest(v_numeros) x;`],
    ])}
    ${parche(F.vencer, [[
      `AND (p_oferta IS NULL OR id_oferta = p_oferta)`,
      // Una reserva vencida libera el pedido entero, no sólo la línea de esa oferta.
      `AND (p_oferta IS NULL OR id_oferta = p_oferta OR id_pedido IN (SELECT x.id_pedido FROM campanas.compras x WHERE x.id_oferta = p_oferta AND x.estado = 'RESERVADA' AND x.reserva_hasta < now()))`,
    ]])}

    ${parche(F.oferta, [
      [`IF v_tipo NOT IN ('ENTRADA', 'RIFA') THEN notificacion := 'Elija si es una entrada o una rifa'; RETURN; END IF;`,
       `IF v_tipo NOT IN ('ENTRADA', 'RIFA', 'COMIDA', 'PRODUCTO') THEN notificacion := 'Elija qué se vende: entrada, rifa, comida o producto'; RETURN; END IF;`],
      [`IF v_evento IS NULL THEN notificacion := CASE v_tipo WHEN 'RIFA' THEN 'Indique la fecha del sorteo' ELSE 'Indique la fecha del evento' END; RETURN; END IF;`,
       `IF v_evento IS NULL THEN notificacion := CASE v_tipo WHEN 'RIFA' THEN 'Indique la fecha del sorteo' WHEN 'ENTRADA' THEN 'Indique la fecha del evento' ELSE 'Indique la fecha de entrega' END; RETURN; END IF;
      IF v_tipo IN ('COMIDA', 'PRODUCTO') THEN
        IF NOT EXISTS (SELECT 1 FROM parametricas.f_clasificador('CATEGORIA_VENTA') WHERE id = NULLIF(j ->> 'id_categoria', '')::integer) THEN notificacion := 'Elija la categoría'; RETURN; END IF;
      END IF;
      IF (v_talonario = 'PREIMPRESO' OR v_tipo = 'PRODUCTO') AND length(btrim(COALESCE(j ->> 'lugar_recojo', ''))) NOT BETWEEN 3 AND 200 THEN
        notificacion := CASE WHEN v_tipo = 'PRODUCTO' THEN 'Indique dónde se recoge lo comprado' ELSE 'Indique de dónde recogen los tickets' END; RETURN;
      END IF;
      IF v_tipo = 'COMIDA' THEN
        IF COALESCE(j ->> 'entrega_desde', '') !~ '^[0-2][0-9]:[0-5][0-9]' OR COALESCE(j ->> 'entrega_hasta', '') !~ '^[0-2][0-9]:[0-5][0-9]' THEN
          notificacion := 'Indique el horario de entrega'; RETURN;
        END IF;
        IF (j ->> 'entrega_desde')::time >= (j ->> 'entrega_hasta')::time THEN notificacion := 'La entrega debe terminar después de empezar'; RETURN; END IF;
        IF COALESCE((j ->> 'delivery')::boolean, false) AND NOT EXISTS (SELECT 1 FROM campanas.zonas WHERE id_campana = c.id_campana) THEN
          notificacion := 'Para ofrecer delivery, configure antes las zonas y su costo en la campaña'; RETURN;
        END IF;
      END IF;`],
      [`max_por_compra = v_max, talonario = v_talonario, numero_desde = v_desde,`,
       `max_por_compra = v_max, talonario = v_talonario, numero_desde = v_desde,
             id_categoria = CASE WHEN v_tipo IN ('COMIDA', 'PRODUCTO') THEN NULLIF(j ->> 'id_categoria', '')::integer END,
             entrega_desde = CASE WHEN v_tipo = 'COMIDA' THEN (j ->> 'entrega_desde')::time END, entrega_hasta = CASE WHEN v_tipo = 'COMIDA' THEN (j ->> 'entrega_hasta')::time END,
             lugar_recojo = CASE WHEN v_talonario = 'PREIMPRESO' OR v_tipo = 'PRODUCTO' THEN left(btrim(j ->> 'lugar_recojo'), 200) END,
             para_llevar = v_tipo = 'COMIDA' AND COALESCE((j ->> 'para_llevar')::boolean, false), delivery = v_tipo = 'COMIDA' AND COALESCE((j ->> 'delivery')::boolean, false),`],
      [`notificacion := CASE v_tipo WHEN 'RIFA' THEN 'Rifa guardada' ELSE 'Entrada guardada' END;`,
       `notificacion := CASE v_tipo WHEN 'RIFA' THEN 'Rifa guardada' WHEN 'COMIDA' THEN 'Comida guardada' WHEN 'PRODUCTO' THEN 'Producto guardado' ELSE 'Entrada guardada' END;`],
    ])}

    -- Zonas de delivery de la campaña, con su costo estimado (si vienen en el formulario).
    ${parche(F.campana, [[
      `      datoadicional := c.id_campana; correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN v_tr = 'CREAR_CAMPANA'`,
      `      IF j ? 'zonas' THEN
        IF jsonb_typeof(j -> 'zonas') <> 'array' OR jsonb_array_length(j -> 'zonas') > 30 THEN RAISE EXCEPTION USING MESSAGE = 'Indique hasta 30 zonas', ERRCODE = 'P0002'; END IF;
        IF EXISTS (SELECT 1 FROM jsonb_array_elements(j -> 'zonas') z WHERE length(btrim(COALESCE(z ->> 'nombre', ''))) NOT BETWEEN 2 AND 80
                    OR COALESCE(z ->> 'costo', '') !~ '^[0-9]{1,5}([.][0-9]{1,2})?$') THEN
          RAISE EXCEPTION USING MESSAGE = 'Cada zona lleva su nombre y su costo estimado (0 si es gratis)', ERRCODE = 'P0002';
        END IF;
        DELETE FROM campanas.zonas WHERE id_campana = c.id_campana;
        INSERT INTO campanas.zonas (id_campana, nombre, costo, orden)
        SELECT c.id_campana, btrim(z ->> 'nombre'), (z ->> 'costo')::numeric, o FROM jsonb_array_elements(j -> 'zonas') WITH ORDINALITY AS t(z, o);
      END IF;
      datoadicional := c.id_campana; correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN v_tr = 'CREAR_CAMPANA'`,
    ]])}

    -- ---------------------------------------------------------------- pedidos
    -- Valida cómo se entrega la comida de un pedido. Sin comida no hay nada que validar. Devuelve el error o NULL.
    CREATE FUNCTION campanas.f_error_entrega(p_campana integer, p_ofertas integer[], j jsonb) RETURNS text
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      r record;
      v_mod text := j ->> 'modalidad';
      v_hora text := btrim(COALESCE(j ->> 'hora', ''));
    BEGIN
      SELECT count(*) AS n, count(DISTINCT fecha_evento) AS dias, bool_and(para_llevar) AS llevar, bool_and(delivery) AS delivery,
             max(entrega_desde) AS desde, min(entrega_hasta) AS hasta
        INTO r FROM campanas.ofertas WHERE id_oferta = ANY (p_ofertas) AND tipo = 'COMIDA';
      IF r.n = 0 THEN RETURN NULL; END IF;
      IF r.dias > 1 THEN RETURN 'La comida de un mismo pedido debe ser para el mismo día de entrega'; END IF;
      IF v_mod IS NULL OR v_mod NOT IN ('EN_LUGAR', 'LLEVAR', 'DELIVERY') THEN RETURN 'Indique si la comida es para servirse en el lugar, para llevar o con delivery'; END IF;
      IF v_mod = 'LLEVAR' AND NOT r.llevar THEN RETURN 'Alguna de las comidas elegidas no se vende para llevar'; END IF;
      IF v_mod = 'DELIVERY' AND NOT r.delivery THEN RETURN 'Alguna de las comidas elegidas no tiene delivery'; END IF;
      IF v_mod IN ('LLEVAR', 'DELIVERY') THEN
        IF v_hora !~ '^[0-2][0-9]:[0-5][0-9]$' THEN RETURN 'Indique la hora en que la recoge o la recibe'; END IF;
        IF r.desde >= r.hasta THEN RETURN 'Las comidas elegidas no tienen un horario de entrega en común: pídalas por separado'; END IF;
        IF v_hora::time NOT BETWEEN r.desde AND r.hasta THEN
          RETURN format('La hora debe estar entre las %s y las %s', to_char(r.desde, 'HH24:MI'), to_char(r.hasta, 'HH24:MI'));
        END IF;
      END IF;
      IF v_mod = 'DELIVERY' THEN
        IF NOT EXISTS (SELECT 1 FROM campanas.zonas WHERE id_zona = NULLIF(j ->> 'id_zona', '')::integer AND id_campana = p_campana) THEN RETURN 'Elija la zona del delivery'; END IF;
        IF length(btrim(COALESCE(j ->> 'direccion', ''))) NOT BETWEEN 5 AND 300 THEN RETURN 'Indique la dirección de entrega'; END IF;
      END IF;
      RETURN NULL;
    END $$;

    -- Crea el pedido (sin sus líneas). La modalidad sólo se guarda si hay comida; la zona y su costo se copian.
    CREATE FUNCTION campanas.f_crear_pedido(p_campana integer, p_ofertas integer[], j jsonb) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_comida boolean := EXISTS (SELECT 1 FROM campanas.ofertas WHERE id_oferta = ANY (p_ofertas) AND tipo = 'COMIDA');
      v_mod text := CASE WHEN v_comida THEN j ->> 'modalidad' END;
      v_p integer := (SELECT id_parroquia FROM campanas.campanas WHERE id_campana = p_campana);
      v_version integer := parroquia.f_version_escritura(v_p);
      z campanas.zonas%ROWTYPE;
      v_id integer;
    BEGIN
      IF v_mod = 'DELIVERY' THEN SELECT * INTO z FROM campanas.zonas WHERE id_zona = NULLIF(j ->> 'id_zona', '')::integer AND id_campana = p_campana; END IF;
      INSERT INTO campanas.pedidos (id_campana, codigo, modalidad, hora, zona, costo_delivery, version_clave, direccion_cif, id_creado_por)
      VALUES (p_campana, encode(extensiones.gen_random_bytes(18), 'hex'), v_mod, CASE WHEN v_mod IN ('LLEVAR', 'DELIVERY') THEN (j ->> 'hora')::time END,
              z.nombre, z.costo, v_version,
              CASE WHEN v_mod = 'DELIVERY' THEN extensiones.pgp_sym_encrypt(left(btrim(j ->> 'direccion'), 300), parroquia.f_clave_interna(v_p, v_version), '${PGP}') END,
              workflow.f_ctx_usuario())
      RETURNING id_pedido INTO v_id;
      RETURN v_id;
    END $$;

    -- Las ofertas de las líneas de un pedido (items: [{ id_oferta, cantidad, numeros }]). Todas de la misma campaña.
    CREATE FUNCTION campanas.f_ofertas_items(p_items jsonb) RETURNS TABLE (ofertas integer[], campanas integer)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT array_agg(o.id_oferta), count(DISTINCT o.id_campana)::integer
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_items) = 'array' THEN p_items ELSE '[]'::jsonb END) i
        JOIN campanas.ofertas o ON o.id_oferta = NULLIF(i ->> 'id_oferta', '')::integer
    $$;

    -- Venta en la parroquia de un pedido de una o varias líneas: cada línea es una venta local (con su ingreso en
    -- Contabilidad) y todas quedan en el mismo pedido. Si una línea falla, no se registra nada.
    CREATE PROCEDURE campanas.p_vender_pedido(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_items jsonb := CASE WHEN jsonb_typeof(j -> 'items') = 'array' THEN j -> 'items' ELSE '[]'::jsonb END;
      v_ofertas integer[];
      v_n integer;
      v_campana integer;
      v_err text;
      v_ped integer;
      i jsonb;
      v_ok boolean; v_msg text; v_cod integer; v_dato integer;
    BEGIN
      IF workflow.f_ctx_parroquia() IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      IF jsonb_array_length(v_items) NOT BETWEEN 1 AND 20 THEN notificacion := 'Agregue entre 1 y 20 productos al pedido'; RETURN; END IF;
      SELECT ofertas, campanas INTO v_ofertas, v_n FROM campanas.f_ofertas_items(v_items);
      IF cardinality(v_ofertas) <> jsonb_array_length(v_items) THEN notificacion := 'Elija lo que se vende'; RETURN; END IF;
      IF v_n <> 1 THEN notificacion := 'Un pedido junta ventas de una sola campaña'; RETURN; END IF;
      IF (SELECT count(DISTINCT x) FROM unnest(v_ofertas) x) <> cardinality(v_ofertas) THEN notificacion := 'Cada producto va una sola vez en el pedido: cambie su cantidad'; RETURN; END IF;
      SELECT o.id_campana INTO v_campana FROM campanas.ofertas o WHERE o.id_oferta = v_ofertas[1];
      IF NOT EXISTS (SELECT 1 FROM campanas.campanas WHERE id_campana = v_campana AND id_parroquia = workflow.f_ctx_parroquia()) OR NOT campanas.f_responsable(v_campana) THEN ${DENEGADO} END IF;
      v_err := campanas.f_error_entrega(v_campana, v_ofertas, j);
      IF v_err IS NOT NULL THEN notificacion := v_err; RETURN; END IF;
      v_ped := campanas.f_crear_pedido(v_campana, v_ofertas, j);
      PERFORM set_config('pc.pedido_actual', v_ped::text, true);
      FOR i IN SELECT * FROM jsonb_array_elements(v_items) LOOP
        v_ok := false; v_msg := ''; v_cod := -100; v_dato := -1;
        CALL campanas.p_gestion_compra(((j - 'items') || i || jsonb_build_object('transaccion', 'VENDER_LOCAL'))::text, v_ok, v_msg, v_cod, v_dato);
        IF NOT v_ok THEN
          RAISE EXCEPTION USING MESSAGE = (SELECT o.nombre FROM campanas.ofertas o WHERE o.id_oferta = (i ->> 'id_oferta')::integer) || ': ' || v_msg, ERRCODE = 'P0002';
        END IF;
      END LOOP;
      PERFORM set_config('pc.pedido_actual', '', true);
      -- Los productos que se llevan en el momento quedan entregados; la comida se entrega en su día y horario.
      IF COALESCE((j ->> 'entregado')::boolean, false) THEN
        UPDATE campanas.tickets t SET entrega = 'ENTREGADO', fecha_entregado = now(), id_entregado_por = workflow.f_ctx_usuario()
          FROM campanas.compras k, campanas.ofertas o
         WHERE k.id_compra = t.id_compra AND o.id_oferta = t.id_oferta AND k.id_pedido = v_ped AND o.tipo = 'PRODUCTO' AND t.activo;
      END IF;
      datoadicional := v_ped; correcto := true; codigoresultado := 200; notificacion := 'Venta registrada';
    END $procedure$;

    -- Confirmar, rechazar o anular un pedido: la acción se aplica a cada una de sus líneas; si una falla, a ninguna.
    CREATE PROCEDURE campanas.p_gestion_pedido(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr text := j ->> 'transaccion';
      k record;
      v_n integer := 0;
      v_ok boolean; v_msg text; v_cod integer; v_dato integer;
    BEGIN
      IF v_tr NOT IN ('CONFIRMAR_COMPRA', 'RECHAZAR_COMPRA', 'ANULAR_COMPRA') THEN ${DENEGADO} END IF;
      FOR k IN SELECT x.id_compra FROM campanas.compras x JOIN campanas.pedidos p ON p.id_pedido = x.id_pedido
                 JOIN campanas.campanas c ON c.id_campana = p.id_campana
                WHERE x.id_pedido = NULLIF(j ->> 'id', '')::integer AND c.id_parroquia = workflow.f_ctx_parroquia()
                  AND x.estado = CASE v_tr WHEN 'ANULAR_COMPRA' THEN 'CONFIRMADA' ELSE x.estado END
                  AND x.estado NOT IN ('RECHAZADA', 'ANULADA', 'VENCIDA') ORDER BY x.id_compra LOOP
        v_ok := false; v_msg := ''; v_cod := -100; v_dato := -1;
        CALL campanas.p_gestion_compra(jsonb_build_object('transaccion', v_tr, 'id', k.id_compra, 'motivo', j ->> 'motivo')::text, v_ok, v_msg, v_cod, v_dato);
        IF NOT v_ok THEN
          IF v_n = 0 THEN notificacion := v_msg; RETURN; END IF;
          RAISE EXCEPTION USING MESSAGE = v_msg, ERRCODE = 'P0002';
        END IF;
        v_n := v_n + 1;
        notificacion := v_msg;
      END LOOP;
      IF v_n = 0 THEN notificacion := 'No encontramos el pedido o ya no admite esa acción'; RETURN; END IF;
      datoadicional := NULLIF(j ->> 'id', '')::integer; correcto := true; codigoresultado := 200;
    END $procedure$;

    -- Reserva en línea de un pedido (el carrito de la página): cada línea se reserva como antes y todas quedan juntas.
    CREATE FUNCTION campanas.f_reservar_pedido(p_slug varchar, p_json jsonb, p_ip inet) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      j jsonb := COALESCE(p_json, '{}'::jsonb);
      v_items jsonb := CASE WHEN jsonb_typeof(j -> 'items') = 'array' THEN j -> 'items' ELSE '[]'::jsonb END;
      v_ofertas integer[];
      v_n integer;
      v_campana integer;
      v_err text;
      v_ped integer;
      i jsonb;
      r jsonb;
    BEGIN
      IF jsonb_array_length(v_items) NOT BETWEEN 1 AND 20 THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Agregue entre 1 y 20 productos al carrito'); END IF;
      SELECT ofertas, campanas INTO v_ofertas, v_n FROM campanas.f_ofertas_items(v_items);
      IF cardinality(v_ofertas) <> jsonb_array_length(v_items) OR v_n <> 1 THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'El carrito junta compras de una sola campaña'); END IF;
      IF (SELECT count(DISTINCT x) FROM unnest(v_ofertas) x) <> cardinality(v_ofertas) THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Cada producto va una sola vez en el carrito'); END IF;
      SELECT o.id_campana INTO v_campana FROM campanas.ofertas o WHERE o.id_oferta = v_ofertas[1];
      IF campanas.f_id_publica(p_slug, v_campana) IS NULL THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Esta venta no está abierta'); END IF;
      v_err := campanas.f_error_entrega(v_campana, v_ofertas, j);
      IF v_err IS NOT NULL THEN RETURN jsonb_build_object('correcto', false, 'mensaje', v_err); END IF;
      v_ped := campanas.f_crear_pedido(v_campana, v_ofertas, j);
      PERFORM set_config('pc.pedido_actual', v_ped::text, true);
      FOR i IN SELECT * FROM jsonb_array_elements(v_items) LOOP
        r := campanas.f_reservar(p_slug, (j - 'items') || i, p_ip);
        IF NOT (r ->> 'correcto')::boolean THEN
          RAISE EXCEPTION USING MESSAGE = (SELECT o.nombre FROM campanas.ofertas o WHERE o.id_oferta = (i ->> 'id_oferta')::integer) || ': ' || (r ->> 'mensaje'), ERRCODE = 'P0002';
        END IF;
      END LOOP;
      PERFORM set_config('pc.pedido_actual', '', true);
      -- Todas las líneas vencen juntas.
      UPDATE campanas.compras SET reserva_hasta = (SELECT min(reserva_hasta) FROM campanas.compras WHERE id_pedido = v_ped) WHERE id_pedido = v_ped AND reserva_hasta IS NOT NULL;
      r := campanas.f_aviso_pedido(v_ped);
      RETURN jsonb_build_object('correcto', true, 'aviso', r,
        'mensaje', CASE WHEN r ->> 'estado' = 'CONFIRMADA' THEN 'Listo: le enviamos sus tickets por correo' ELSE 'Reservado: pague y suba el comprobante' END);
    END $$;

    -- ---------------------------------------------------------------- vistas del pedido
    -- Estado del pedido: el de sus líneas (van juntas); si alguna quedó distinta, la más atrasada.
    CREATE FUNCTION campanas.f_estado_pedido(p_pedido integer) RETURNS varchar
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT estado FROM campanas.compras WHERE id_pedido = p_pedido
       ORDER BY CASE estado WHEN 'RESERVADA' THEN 0 WHEN 'ENVIADA' THEN 1 WHEN 'CONFIRMADA' THEN 2 WHEN 'ANULADA' THEN 3 WHEN 'RECHAZADA' THEN 4 ELSE 5 END LIMIT 1
    $$;

    -- Líneas del pedido: lo que se compró, con sus números y su entrega.
    CREATE FUNCTION campanas.f_items_pedido(p_pedido integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id_compra', k.id_compra, 'id_oferta', o.id_oferta, 'oferta', o.nombre, 'tipo', o.tipo, 'cantidad', k.cantidad,
               'precio', o.precio, 'monto', k.monto, 'fecha_evento', o.fecha_evento, 'lugar_recojo', o.lugar_recojo, 'talonario', o.talonario, 'entrega_desde', to_char(o.entrega_desde, 'HH24:MI'), 'entrega_hasta', to_char(o.entrega_hasta, 'HH24:MI'),
               'numeros', (SELECT COALESCE(jsonb_agg(t.numero ORDER BY t.numero), '[]'::jsonb) FROM campanas.tickets t WHERE t.id_compra = k.id_compra),
               'entrega', (SELECT CASE WHEN count(*) = 0 THEN NULL WHEN bool_and(t.entrega = 'ENTREGADO') THEN 'ENTREGADO' WHEN bool_or(t.entrega IN ('EN_PROCESO', 'ENTREGADO')) THEN 'EN_PROCESO' ELSE 'PENDIENTE' END
                             FROM campanas.tickets t WHERE t.id_compra = k.id_compra AND t.activo AND t.entrega IS NOT NULL))
             ORDER BY k.id_compra), '[]'::jsonb)
        FROM campanas.compras k JOIN campanas.ofertas o ON o.id_oferta = k.id_oferta WHERE k.id_pedido = p_pedido
    $$;

    -- Aviso por correo de un pedido: los mismos datos que el de una compra, con el detalle de todas sus líneas.
    CREATE FUNCTION campanas.f_aviso_pedido(p_pedido integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('id', p.id_pedido, 'codigo', p.codigo, 'estado', campanas.f_estado_pedido(p.id_pedido), 'correo', k.correo,
               'nombre', ${descifrar('k.nombre_cif', 'c.id_parroquia', 'k.version_clave')}, 'campana', c.titulo,
               'oferta', (SELECT string_agg(CASE WHEN x.cantidad > 1 THEN x.cantidad || ' × ' ELSE '' END || o.nombre, ', ' ORDER BY x.id_compra) FROM campanas.compras x JOIN campanas.ofertas o ON o.id_oferta = x.id_oferta WHERE x.id_pedido = p.id_pedido),
               'tipo', CASE WHEN (SELECT count(DISTINCT o.tipo) FROM campanas.compras x JOIN campanas.ofertas o ON o.id_oferta = x.id_oferta WHERE x.id_pedido = p.id_pedido) = 1
                            THEN (SELECT o.tipo FROM campanas.compras x JOIN campanas.ofertas o ON o.id_oferta = x.id_oferta WHERE x.id_pedido = p.id_pedido LIMIT 1) ELSE 'VARIOS' END,
               'detalle', (SELECT string_agg(o.nombre || CASE WHEN o.tipo = 'RIFA' THEN ': números ' ELSE ': ' END
                                   || (SELECT string_agg(t.numero::text, ', ' ORDER BY t.numero) FROM campanas.tickets t WHERE t.id_compra = x.id_compra), '; ' ORDER BY x.id_compra)
                             FROM campanas.compras x JOIN campanas.ofertas o ON o.id_oferta = x.id_oferta WHERE x.id_pedido = p.id_pedido)
                          || CASE p.modalidad WHEN 'LLEVAR' THEN '. Para llevar, a las ' || to_char(p.hora, 'HH24:MI')
                                              WHEN 'DELIVERY' THEN format('. Delivery a las %s, zona %s: costo estimado Bs %s, se paga al recibir', to_char(p.hora, 'HH24:MI'), p.zona, replace(to_char(p.costo_delivery, 'FM99990.00'), '.', ','))
                                              WHEN 'EN_LUGAR' THEN '. Para servirse en el lugar' ELSE '' END
                          || COALESCE((SELECT '. Pase a recoger ' || string_agg(DISTINCT o.lugar_recojo, '; ') FROM campanas.compras x JOIN campanas.ofertas o ON o.id_oferta = x.id_oferta
                                        WHERE x.id_pedido = p.id_pedido AND x.canal = 'LINEA' AND o.lugar_recojo IS NOT NULL), ''),
               'fecha_evento', (SELECT min(o.fecha_evento) FROM campanas.compras x JOIN campanas.ofertas o ON o.id_oferta = x.id_oferta WHERE x.id_pedido = p.id_pedido),
               'monto', (SELECT sum(x.monto) FROM campanas.compras x WHERE x.id_pedido = p.id_pedido), 'motivo', k.motivo, 'reserva_hasta', k.reserva_hasta,
               'parroquia', pa.nombre, 'correo_parroquia', pa.correo, 'slug', w.slug,
               'numeros', (SELECT COALESCE(jsonb_agg(t.numero ORDER BY t.numero), '[]'::jsonb) FROM campanas.tickets t JOIN campanas.compras x ON x.id_compra = t.id_compra WHERE x.id_pedido = p.id_pedido))
        FROM campanas.pedidos p JOIN campanas.campanas c ON c.id_campana = p.id_campana JOIN parroquia.parroquias pa ON pa.id_parroquia = c.id_parroquia
        LEFT JOIN web.paginas w ON w.id_parroquia = c.id_parroquia
        JOIN LATERAL (SELECT * FROM campanas.compras x WHERE x.id_pedido = p.id_pedido ORDER BY x.id_compra LIMIT 1) k ON true
       WHERE p.id_pedido = p_pedido
    $$;
    -- El pedido de una compra, para quien ve la campaña.
    CREATE FUNCTION campanas.f_pedido_de_compra(p_compra integer) RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT k.id_pedido FROM campanas.compras k JOIN campanas.ofertas o ON o.id_oferta = k.id_oferta JOIN campanas.campanas c ON c.id_campana = o.id_campana
       WHERE k.id_compra = p_compra AND c.id_parroquia = workflow.f_ctx_parroquia() AND campanas.f_ve(c.id_campana)
    $$;
    CREATE FUNCTION campanas.f_aviso_pedido_ve(p_pedido integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT campanas.f_aviso_pedido(p.id_pedido) FROM campanas.pedidos p JOIN campanas.campanas c ON c.id_campana = p.id_campana
       WHERE p.id_pedido = p_pedido AND c.id_parroquia = workflow.f_ctx_parroquia() AND campanas.f_ve(c.id_campana)
    $$;

    -- El pedido visto por quien lo hizo, con el código que recibió.
    CREATE FUNCTION campanas.f_pedido_publico(p_codigo varchar) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      p campanas.pedidos%ROWTYPE;
    BEGIN
      SELECT * INTO p FROM campanas.pedidos WHERE codigo = lower(p_codigo);
      IF p.id_pedido IS NULL THEN RETURN NULL; END IF;
      PERFORM campanas.f_vencer_reservas(x.id_oferta) FROM campanas.compras x WHERE x.id_pedido = p.id_pedido;
      RETURN (SELECT jsonb_build_object('codigo', p.codigo, 'estado', v.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
                'monto', (SELECT sum(x.monto) FROM campanas.compras x WHERE x.id_pedido = p.id_pedido),
                'reserva_hasta', k.reserva_hasta, 'motivo', k.motivo, 'tiene_comprobante', k.comprobante_archivo IS NOT NULL, 'id_cuenta', k.id_cuenta,
                'nombre', ${descifrar('k.nombre_cif', 'c.id_parroquia', 'k.version_clave')}, 'items', campanas.f_items_pedido(p.id_pedido),
                'campana', c.titulo, 'id_campana', c.id_campana, 'parroquia', pa.nombre, 'slug', w.slug,
                ${DATOS_PEDIDO('p', 'c.id_parroquia')},
                'paleta', (SELECT pl.atributos FROM parametricas.par_clasificador pl WHERE pl.id_clasificador = w.id_paleta AND pastoral.f_tiene_modulo(c.id_parroquia, 'WEB')),
                'cuenta', (SELECT jsonb_build_object('id', cu.id_cuenta, 'nombre', cu.nombre, 'banco', cu.banco, 'numero', cu.numero) FROM contabilidad.cuentas cu WHERE cu.id_cuenta = k.id_cuenta),
                -- Compatibilidad con la página anterior (una sola línea).
                'oferta', (SELECT string_agg(o.nombre, ', ') FROM campanas.compras x JOIN campanas.ofertas o ON o.id_oferta = x.id_oferta WHERE x.id_pedido = p.id_pedido),
                'numeros', (SELECT COALESCE(jsonb_agg(t.numero ORDER BY t.numero), '[]'::jsonb) FROM campanas.tickets t JOIN campanas.compras x ON x.id_compra = t.id_compra WHERE x.id_pedido = p.id_pedido))
              FROM (SELECT campanas.f_estado_pedido(p.id_pedido) AS estado) v
              JOIN LATERAL (SELECT * FROM campanas.compras x WHERE x.id_pedido = p.id_pedido ORDER BY x.id_compra LIMIT 1) k ON true
              JOIN campanas.campanas c ON c.id_campana = p.id_campana JOIN parroquia.parroquias pa ON pa.id_parroquia = c.id_parroquia
              JOIN web.paginas w ON w.id_parroquia = c.id_parroquia
              JOIN workflow.wf_estados e ON e.tabla = 'COMPRAS_CAMPANA' AND e.estado = v.estado);
    END $$;

    -- El comprador sube un solo comprobante para todo el pedido.
    CREATE FUNCTION campanas.f_asociar_comprobante_pedido(p_codigo varchar, p_archivo varchar, p_tipo varchar) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      p campanas.pedidos%ROWTYPE;
      v_antes varchar;
    BEGIN
      SELECT * INTO p FROM campanas.pedidos WHERE codigo = lower(p_codigo);
      IF p.id_pedido IS NULL THEN RAISE EXCEPTION USING MESSAGE = 'No encontramos la compra', ERRCODE = 'P0002'; END IF;
      PERFORM 1 FROM campanas.compras WHERE id_pedido = p.id_pedido FOR UPDATE;
      IF EXISTS (SELECT 1 FROM campanas.compras WHERE id_pedido = p.id_pedido AND estado = 'RESERVADA' AND reserva_hasta < now()) THEN
        PERFORM campanas.f_vencer_reservas(x.id_oferta) FROM campanas.compras x WHERE x.id_pedido = p.id_pedido;
        RAISE EXCEPTION USING MESSAGE = 'La reserva venció: vuelva a hacer su pedido', ERRCODE = 'P0002';
      END IF;
      IF EXISTS (SELECT 1 FROM campanas.compras WHERE id_pedido = p.id_pedido AND estado NOT IN ('RESERVADA', 'ENVIADA')) THEN
        RAISE EXCEPTION USING MESSAGE = 'Esta compra ya no recibe comprobantes', ERRCODE = 'P0002';
      END IF;
      SELECT comprobante_archivo INTO v_antes FROM campanas.compras WHERE id_pedido = p.id_pedido AND comprobante_archivo IS NOT NULL LIMIT 1;
      UPDATE campanas.compras SET comprobante_archivo = p_archivo, comprobante_tipo = p_tipo, estado = 'ENVIADA', transaccion = 'ENVIAR_COMPROBANTE', fecha_modificado = now()
       WHERE id_pedido = p.id_pedido;
      RETURN jsonb_build_object('antes', v_antes, 'id_parroquia', (SELECT c.id_parroquia FROM campanas.campanas c WHERE c.id_campana = p.id_campana),
                                'aviso', campanas.f_aviso_pedido(p.id_pedido));
    END $$;

    -- Tickets de un pedido confirmado, para el PDF: cada ticket con lo que es y, si es comida, cuándo se entrega.
    CREATE FUNCTION campanas.f_tickets_pedido(p_codigo varchar) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('nombre', ${descifrar('k.nombre_cif', 'c.id_parroquia', 'k.version_clave')}, 'campana', c.titulo, 'parroquia', pa.nombre, 'pedido', p.id_pedido,
               'oferta', (SELECT string_agg(o.nombre, ', ') FROM campanas.compras x JOIN campanas.ofertas o ON o.id_oferta = x.id_oferta WHERE x.id_pedido = p.id_pedido),
               ${DATOS_PEDIDO('p', 'c.id_parroquia')},
               'tickets', (SELECT jsonb_agg(jsonb_build_object('numero', t.numero, 'codigo', t.codigo, 'oferta', o.nombre, 'tipo', o.tipo, 'fecha_evento', o.fecha_evento, 'precio', o.precio,
                                   'entrega_desde', to_char(o.entrega_desde, 'HH24:MI'), 'entrega_hasta', to_char(o.entrega_hasta, 'HH24:MI')) ORDER BY x.id_compra, t.numero)
                             FROM campanas.compras x JOIN campanas.tickets t ON t.id_compra = x.id_compra AND t.activo JOIN campanas.ofertas o ON o.id_oferta = x.id_oferta
                            WHERE x.id_pedido = p.id_pedido AND x.estado = 'CONFIRMADA'))
        FROM campanas.pedidos p JOIN campanas.campanas c ON c.id_campana = p.id_campana JOIN parroquia.parroquias pa ON pa.id_parroquia = c.id_parroquia
        JOIN LATERAL (SELECT * FROM campanas.compras x WHERE x.id_pedido = p.id_pedido ORDER BY x.id_compra LIMIT 1) k ON true
       WHERE p.codigo = lower(p_codigo) AND campanas.f_estado_pedido(p.id_pedido) = 'CONFIRMADA'
    $$;

    -- Recibo de una venta: el del pedido entero, con una línea por producto. Su número es el del primer ingreso.
    CREATE OR REPLACE FUNCTION campanas.f_recibo_compra(p_compra integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH ped AS (SELECT campanas.f_pedido_de_compra(p_compra) AS id),
      lineas AS (
        SELECT k.*, o.nombre AS oferta, o.tipo, o.precio FROM campanas.compras k JOIN campanas.ofertas o ON o.id_oferta = k.id_oferta, ped
         WHERE k.id_pedido = ped.id AND k.estado IN ('CONFIRMADA', 'ANULADA'))
      SELECT jsonb_build_object(
        'titulo', 'RECIBO', 'id_parroquia', pa.id_parroquia, 'parroquia', pa.nombre, 'direccion', pa.direccion,
        'numero', COALESCE((SELECT 'N° ' || m.numero FROM contabilidad.movimientos m JOIN lineas l ON l.id_compra = m.id_origen WHERE m.origen = 'TICKET' ORDER BY m.id_movimiento LIMIT 1),
                           'Pedido N° ' || p.id_pedido),
        'fecha', to_char(p.fecha_creado AT TIME ZONE COALESCE(pa.zona_horaria, 'America/La_Paz'), 'DD/MM/YYYY HH24:MI'),
        'concepto', c.titulo || ' · ' || (SELECT string_agg(l.oferta, ', ' ORDER BY l.id_compra) FROM lineas l),
        'detalle', (SELECT string_agg(l.oferta || ': ' || CASE l.tipo WHEN 'RIFA' THEN 'números ' ELSE '' END
                      || (SELECT string_agg(t.numero::text, ', ' ORDER BY t.numero) FROM campanas.tickets t WHERE t.id_compra = l.id_compra)
                      || format(' (%s × Bs %s)', l.cantidad, replace(to_char(l.precio, 'FM9999990.00'), '.', ',')), '; ' ORDER BY l.id_compra) FROM lineas l)
                   || CASE p.modalidad WHEN 'LLEVAR' THEN '. Para llevar, ' || to_char(p.hora, 'HH24:MI')
                                       WHEN 'DELIVERY' THEN format('. Delivery %s, zona %s (costo estimado Bs %s, se paga al recibir)', to_char(p.hora, 'HH24:MI'), p.zona, replace(to_char(p.costo_delivery, 'FM99990.00'), '.', ','))
                                       WHEN 'EN_LUGAR' THEN '. En el lugar' ELSE '' END,
        'lineas', (SELECT jsonb_agg(jsonb_build_object('concepto', l.oferta, 'monto', l.monto,
                     'detalle', CASE l.tipo WHEN 'RIFA' THEN 'Números ' ELSE 'N° ' END || (SELECT string_agg(t.numero::text, ', ' ORDER BY t.numero) FROM campanas.tickets t WHERE t.id_compra = l.id_compra)
                                || format(' (%s × Bs %s)', l.cantidad, replace(to_char(l.precio, 'FM9999990.00'), '.', ','))) ORDER BY l.id_compra) FROM lineas l),
        'presentado_a', ${descifrar('k.nombre_cif', 'c.id_parroquia', 'k.version_clave')},
        'medio', concat_ws(' · ', (SELECT m.nombre FROM parametricas.par_clasificador m WHERE m.id_clasificador = k.id_medio), (SELECT cu.nombre FROM contabilidad.cuentas cu WHERE cu.id_cuenta = k.id_cuenta)),
        'monto', (SELECT sum(l.monto) FROM lineas l WHERE l.estado = 'CONFIRMADA' OR NOT EXISTS (SELECT 1 FROM lineas z WHERE z.estado = 'CONFIRMADA')),
        'estado', CASE WHEN EXISTS (SELECT 1 FROM lineas l WHERE l.estado = 'CONFIRMADA') THEN 'CONFIRMADA' ELSE 'ANULADO' END,
        'cajero', CASE WHEN k.canal = 'LOCAL' THEN (SELECT u.nombres || ' ' || u.apellidos FROM workflow.wf_usuario u WHERE u.id_usuario = k.id_creado_por) ELSE 'Venta en línea' END,
        'publicidad', true)
        FROM ped JOIN campanas.pedidos p ON p.id_pedido = ped.id
        JOIN campanas.campanas c ON c.id_campana = p.id_campana JOIN parroquia.parroquias pa ON pa.id_parroquia = c.id_parroquia
        JOIN LATERAL (SELECT * FROM lineas l ORDER BY l.id_compra LIMIT 1) k ON true
    $$;

    -- El recibo de un pedido (el de su primera línea abarca todo el pedido).
    CREATE FUNCTION campanas.f_recibo_pedido(p_pedido integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT campanas.f_recibo_compra((SELECT min(id_compra) FROM campanas.compras WHERE id_pedido = p_pedido))
    $$;

    -- ---------------------------------------------------------------- entrega
    -- Control de un ticket: además, si es comida o producto, el pedido entero con la entrega de cada línea.
    ${parche(F.ticket, [[
      `'valido', t.activo AND k.estado = 'CONFIRMADA')`,
      `'valido', t.activo AND k.estado = 'CONFIRMADA', 'entrega', t.entrega,
               'pedido', CASE WHEN t.entrega IS NOT NULL THEN (SELECT jsonb_build_object('id', p.id_pedido, 'items', campanas.f_items_pedido(p.id_pedido), ${DATOS_PEDIDO('p', 'c.id_parroquia')})
                                                               FROM campanas.pedidos p WHERE p.id_pedido = k.id_pedido) END)`,
    ]])}

    -- Marca la entrega de todo el pedido de un ticket: EN_PROCESO (la comida que se está preparando o llevando) o
    -- ENTREGADO (comida y productos). Basta escanear uno de sus tickets.
    CREATE PROCEDURE campanas.p_entregar_pedido(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_etapa text := j ->> 'etapa';
      t record;
      v_n integer;
    BEGIN
      SELECT x.*, k.estado AS estado_compra, k.id_pedido, c.id_campana INTO t FROM campanas.tickets x JOIN campanas.compras k ON k.id_compra = x.id_compra
        JOIN campanas.ofertas o ON o.id_oferta = x.id_oferta JOIN campanas.campanas c ON c.id_campana = o.id_campana
       WHERE x.codigo = lower(COALESCE(j ->> 'codigo', '')) AND c.id_parroquia = workflow.f_ctx_parroquia();
      IF t.id_ticket IS NULL OR NOT campanas.f_responsable(t.id_campana) THEN ${DENEGADO} END IF;
      IF NOT t.activo OR t.estado_compra <> 'CONFIRMADA' THEN notificacion := 'El ticket no es válido'; RETURN; END IF;
      IF t.entrega IS NULL THEN notificacion := 'Este ticket no es de comida ni de un producto'; RETURN; END IF;
      IF v_etapa NOT IN ('EN_PROCESO', 'ENTREGADO') THEN notificacion := 'Indique la etapa de la entrega'; RETURN; END IF;
      PERFORM 1 FROM campanas.tickets x JOIN campanas.compras k ON k.id_compra = x.id_compra WHERE k.id_pedido = t.id_pedido FOR UPDATE OF x;
      IF v_etapa = 'EN_PROCESO' THEN
        UPDATE campanas.tickets x SET entrega = 'EN_PROCESO', fecha_en_proceso = now(), id_entregado_por = workflow.f_ctx_usuario()
          FROM campanas.compras k, campanas.ofertas o
         WHERE k.id_compra = x.id_compra AND o.id_oferta = x.id_oferta AND k.id_pedido = t.id_pedido AND k.estado = 'CONFIRMADA' AND x.activo
           AND o.tipo = 'COMIDA' AND x.entrega = 'PENDIENTE';
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n = 0 THEN notificacion := 'No hay comida pendiente en este pedido'; RETURN; END IF;
        notificacion := format('Pedido en proceso de entrega: %s ticket(s)', v_n);
      ELSE
        UPDATE campanas.tickets x SET entrega = 'ENTREGADO', fecha_entregado = now(), id_entregado_por = workflow.f_ctx_usuario()
          FROM campanas.compras k
         WHERE k.id_compra = x.id_compra AND k.id_pedido = t.id_pedido AND k.estado = 'CONFIRMADA' AND x.activo AND x.entrega IN ('PENDIENTE', 'EN_PROCESO');
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n = 0 THEN notificacion := 'Este pedido ya se entregó'; RETURN; END IF;
        notificacion := format('Pedido entregado: %s ticket(s)', v_n);
      END IF;
      datoadicional := t.id_pedido; correcto := true; codigoresultado := 200;
    END $procedure$;

    -- ---------------------------------------------------------------- la campaña y su página
    ${parche(F.detalle, [
      [`'precio', o.precio, 'cupo', o.cupo, 'talonario', o.talonario, 'numero_desde', o.numero_desde,`,
       `'precio', o.precio, 'cupo', o.cupo, 'talonario', o.talonario, 'numero_desde', o.numero_desde,
                         'id_categoria', o.id_categoria, 'categoria', (SELECT g.nombre FROM parametricas.par_clasificador g WHERE g.id_clasificador = o.id_categoria),
                         'entrega_desde', to_char(o.entrega_desde, 'HH24:MI'), 'entrega_hasta', to_char(o.entrega_hasta, 'HH24:MI'), 'para_llevar', o.para_llevar, 'delivery', o.delivery,
                         'lugar_recojo', o.lugar_recojo,
                         'entregados', (SELECT count(*) FROM campanas.tickets t WHERE t.id_oferta = o.id_oferta AND t.activo AND t.entrega = 'ENTREGADO'),`],
      [`'ocupados', CASE WHEN o.tipo = 'RIFA' OR o.talonario = 'PREIMPRESO' THEN`, `'ocupados', CASE WHEN o.tipo = 'RIFA' OR o.talonario = 'PREIMPRESO' THEN`],
      [`'fecha', k.fecha_creado, 'id_oferta', k.id_oferta,`,
       `'fecha', k.fecha_creado, 'id_oferta', k.id_oferta, 'id_pedido', k.id_pedido,
                               'pedido', (SELECT jsonb_build_object(${DATOS_PEDIDO('pd', 'c.id_parroquia')}) FROM campanas.pedidos pd WHERE pd.id_pedido = k.id_pedido),
                               'entrega', (SELECT CASE WHEN count(*) = 0 THEN NULL WHEN bool_and(t.entrega = 'ENTREGADO') THEN 'ENTREGADO' WHEN bool_or(t.entrega IN ('EN_PROCESO', 'ENTREGADO')) THEN 'EN_PROCESO' ELSE 'PENDIENTE' END
                                             FROM campanas.tickets t WHERE t.id_compra = k.id_compra AND t.activo AND t.entrega IS NOT NULL),`],
      [`'cuentas_pago', (SELECT`, `'zonas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', z.id_zona, 'nombre', z.nombre, 'costo', z.costo) ORDER BY z.orden), '[]'::jsonb) FROM campanas.zonas z WHERE z.id_campana = c.id_campana),
        'cuentas_pago', (SELECT`],
    ])}
    ${parche(F.publica, [
      [`'precio', o.precio, 'cupo', o.cupo, 'numero_desde', o.numero_desde,`,
       `'precio', o.precio, 'cupo', o.cupo, 'numero_desde', o.numero_desde, 'talonario', o.talonario,
                         'categoria', (SELECT g.nombre FROM parametricas.par_clasificador g WHERE g.id_clasificador = o.id_categoria),
                         'entrega_desde', to_char(o.entrega_desde, 'HH24:MI'), 'entrega_hasta', to_char(o.entrega_hasta, 'HH24:MI'), 'para_llevar', o.para_llevar, 'delivery', o.delivery, 'lugar_recojo', o.lugar_recojo,`],
      [`'horas_reserva', c.horas_reserva,`,
       `'horas_reserva', c.horas_reserva,
        'zonas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', z.id_zona, 'nombre', z.nombre, 'costo', z.costo) ORDER BY z.orden), '[]'::jsonb) FROM campanas.zonas z WHERE z.id_campana = c.id_campana),`],
    ])}
    -- Toda compra va en un pedido: el que está armando p_vender_pedido o f_reservar_pedido (marcado en la transacción,
    -- no en el JSON, para que nadie cuelgue su compra del pedido de otro) o uno nuevo, de una sola línea.
    ${parche(F.compra, [[`RETURNING * INTO k;`, `RETURNING * INTO k;
      UPDATE campanas.compras SET id_pedido = COALESCE(NULLIF(current_setting('pc.pedido_actual', true), '')::integer, campanas.f_crear_pedido(c.id_campana, ARRAY[o.id_oferta], j))
       WHERE id_compra = k.id_compra;`]])}
    -- En línea, la comida y los productos se piden por cantidad, como las entradas.
    ${parche(F.reservar, [[`WHEN o.tipo = 'ENTRADA' AND (COALESCE(j ->> 'cantidad', '') !~ '^[0-9]{1,3}$' OR (j ->> 'cantidad')::integer < 1) THEN 'Indique cuántas entradas'`,
      `WHEN o.tipo <> 'RIFA' AND (COALESCE(j ->> 'cantidad', '') !~ '^[0-9]{1,3}$' OR (j ->> 'cantidad')::integer < 1) THEN 'Indique la cantidad'`],
      [`RETURNING id_compra INTO v_id;`, `RETURNING id_compra INTO v_id;
      UPDATE campanas.compras SET id_pedido = COALESCE(NULLIF(current_setting('pc.pedido_actual', true), '')::integer, campanas.f_crear_pedido(c.id_campana, ARRAY[o.id_oferta], j))
       WHERE id_compra = v_id;`]])}
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DO $respaldo$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $respaldo$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP PROCEDURE campanas.p_entregar_pedido(text, boolean, text, integer, integer);
    DROP PROCEDURE campanas.p_vender_pedido(text, boolean, text, integer, integer);
    DROP PROCEDURE campanas.p_gestion_pedido(text, boolean, text, integer, integer);
    DROP FUNCTION campanas.f_recibo_pedido(integer), campanas.f_reservar_pedido(varchar, jsonb, inet), campanas.f_tickets_pedido(varchar), campanas.f_asociar_comprobante_pedido(varchar, varchar, varchar),
      campanas.f_pedido_publico(varchar), campanas.f_aviso_pedido_ve(integer), campanas.f_pedido_de_compra(integer), campanas.f_aviso_pedido(integer),
      campanas.f_items_pedido(integer), campanas.f_estado_pedido(integer), campanas.f_ofertas_items(jsonb), campanas.f_crear_pedido(integer, integer[], jsonb),
      campanas.f_error_entrega(integer, integer[], jsonb);
    ALTER TABLE campanas.tickets DROP COLUMN entrega, DROP COLUMN fecha_en_proceso, DROP COLUMN fecha_entregado, DROP COLUMN id_entregado_por;
    ALTER TABLE campanas.compras DROP COLUMN id_pedido;
    DROP TABLE campanas.pedidos, campanas.zonas;
    DELETE FROM campanas.ofertas WHERE tipo IN ('COMIDA', 'PRODUCTO');
    ALTER TABLE campanas.ofertas DROP CONSTRAINT ck_ofertas_tipo, DROP COLUMN id_categoria, DROP COLUMN entrega_desde, DROP COLUMN entrega_hasta,
      DROP COLUMN para_llevar, DROP COLUMN delivery, DROP COLUMN lugar_recojo, ADD CONSTRAINT ofertas_tipo_check CHECK (tipo IN ('ENTRADA', 'RIFA'));
    DELETE FROM parametricas.par_clasificador h USING parametricas.par_clasificador g WHERE h.id_padre = g.id_clasificador AND g.codigo = 'CATEGORIA_VENTA' AND g.id_padre IS NULL;
    DELETE FROM parametricas.par_clasificador WHERE codigo = 'CATEGORIA_VENTA' AND id_padre IS NULL;
  `);
};
