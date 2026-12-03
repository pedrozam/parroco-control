// Base de auditoría: la bitácora de cambios (lo que registran los triggers de la base oficial) y la de ingresos al
// sistema. Vive en otra base del mismo servidor, con su dueño (pc_aud) y dos roles para la API:
// - pc_aud_escritor sólo ejecuta las funciones que agregan, borran por un reinicio de contabilidad o depuran por
//   antigüedad: no tiene permiso sobre las tablas, así que no puede alterar un registro.
// - pc_aud_lector sólo lee, y la seguridad por fila le muestra lo que la base oficial decidió que el usuario puede ver
//   (aud.alcance, aud.id_parroquia y aud.usuarios, que la API fija en cada consulta).
//
// Cadena de hashes: cada registro guarda el hash del anterior y el suyo, sha256(hash_anterior || contenido). Si alguien
// cambia o borra un registro por fuera de estas funciones, f_verificar lo detecta. Lo que borra un reinicio de
// contabilidad deja su eslabón (sin contenido) en borrados; la depuración por antigüedad corta el comienzo de la cadena
// y guarda el ancla desde la que se verifica. Los sellos que la base oficial guarda cada día (último eslabón y su hash)
// impiden rehacer la cadena completa sin que se note.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, auditoria`;
const NEGAR = `RAISE EXCEPTION 'Operación denegada, no tiene permiso para realizar esta acción' USING ERRCODE = 'P0002';`;
const QUITAR = `ARRAY['google_sub', 'sesiones_desde']`;

// Verificación de una cadena: recorre registros y eslabones borrados en orden.
const verificar = (cadena, tabla, contenido, id) => `
      SELECT * INTO k FROM auditoria.cadenas WHERE cadena = '${cadena}';
      v_prev := k.ancla; v_esperado := k.primer_orden; v_n := 0; v_borrados := 0; v_error := NULL; v_id := NULL;
      FOR r IN
        SELECT s.orden, s.hash_anterior, s.hash, s.contenido, s.id FROM (
          SELECT t.orden, t.hash_anterior, t.hash, ${contenido} AS contenido, t.${id} AS id FROM auditoria.${tabla} t
          UNION ALL
          SELECT b.orden, b.hash_anterior, b.hash, NULL, b.id_origen FROM auditoria.borrados b WHERE b.cadena = '${cadena}') s
         ORDER BY s.orden
      LOOP
        IF r.orden <> v_esperado THEN v_error := 'Falta el registro ' || v_esperado || ' de la cadena'; EXIT; END IF;
        IF r.hash_anterior <> v_prev THEN v_error := 'El registro ' || r.orden || ' no continúa la cadena'; v_id := r.id; EXIT; END IF;
        IF r.contenido IS NOT NULL AND sha256(r.hash_anterior || r.contenido) <> r.hash THEN
          v_error := 'El registro ' || r.orden || ' fue modificado'; v_id := r.id; EXIT;
        END IF;
        IF r.contenido IS NULL THEN v_borrados := v_borrados + 1; END IF;
        v_sellos := v_sellos - (r.orden::text || ':' || encode(r.hash, 'hex'));
        v_prev := r.hash; v_esperado := v_esperado + 1; v_n := v_n + 1;
      END LOOP;
      IF v_error IS NULL AND (v_esperado - 1 <> k.ultimo_orden OR v_prev <> k.ultimo_hash) THEN
        v_error := 'Faltan los últimos registros de la cadena';
      END IF;
      -- Un sello que no coincide con ningún eslabón vigente: la cadena se rehízo después de sellarse.
      IF v_error IS NULL AND EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_sellos, '[]')) s
                                      WHERE s ->> 'cadena' = '${cadena}' AND (s ->> 'orden')::bigint >= k.primer_orden
                                        AND v_sellos ? ((s ->> 'orden') || ':' || (s ->> 'hash'))) THEN
        v_error := 'La cadena no coincide con los sellos diarios guardados en la base oficial';
      END IF;
      v_res := v_res || jsonb_build_object('${cadena}', jsonb_build_object('correcta', v_error IS NULL, 'revisados', v_n, 'borrados', v_borrados,
                                           'error', v_error, 'id', v_id, 'desde', k.primer_orden, 'hasta', k.ultimo_orden));`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    CREATE SCHEMA auditoria;
    REVOKE ALL ON SCHEMA public FROM PUBLIC;
    GRANT USAGE ON SCHEMA auditoria TO pc_aud_escritor, pc_aud_lector;

    -- ---------------------------------------------------------------- tablas
    -- Estado de cada cadena. ancla: el hash_anterior que debe tener el primer registro que queda (primer_orden).
    CREATE TABLE auditoria.cadenas (
      cadena varchar(20) PRIMARY KEY,
      primer_orden bigint NOT NULL DEFAULT 1,
      ancla bytea NOT NULL,
      ultimo_orden bigint NOT NULL DEFAULT 0,
      ultimo_hash bytea NOT NULL
    );
    INSERT INTO auditoria.cadenas (cadena, ancla, ultimo_hash)
    SELECT c, sha256(convert_to('parroco-control:' || c, 'UTF8')), sha256(convert_to('parroco-control:' || c, 'UTF8'))
      FROM unnest(ARRAY['cambios', 'ingresos']) c;

    -- Los nombres (usuario, lugar, módulo) se copian al trasladar: la bitácora se lee sola y conserva cómo se llamaban.
    CREATE TABLE auditoria.cambios (
      orden bigint PRIMARY KEY,
      id_auditoria bigint NOT NULL UNIQUE,
      fecha timestamptz NOT NULL,
      id_usuario integer,
      usuario varchar(250),
      correo varchar(200),
      id_parroquia integer,
      lugar varchar(250),
      esquema varchar(60) NOT NULL,
      tabla varchar(60) NOT NULL,
      modulo varchar(60),
      descripcion varchar(120),
      operacion varchar(10) NOT NULL,
      id_registro text,
      antes jsonb,
      despues jsonb,
      hash_anterior bytea NOT NULL,
      hash bytea NOT NULL,
      trasladado_en timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX ix_cambios_fecha ON auditoria.cambios (fecha);
    CREATE INDEX ix_cambios_parroquia_fecha ON auditoria.cambios (id_parroquia, fecha DESC);
    CREATE INDEX ix_cambios_usuario_fecha ON auditoria.cambios (id_usuario, fecha DESC);

    CREATE TABLE auditoria.ingresos (
      orden bigint PRIMARY KEY,
      id_acceso_log bigint NOT NULL UNIQUE,
      fecha timestamptz NOT NULL,
      id_usuario integer,
      usuario varchar(250),
      correo varchar(200),
      resultado varchar(30) NOT NULL,
      ip varchar(60),
      agente varchar(300),
      hash_anterior bytea NOT NULL,
      hash bytea NOT NULL,
      trasladado_en timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX ix_ingresos_fecha ON auditoria.ingresos (fecha);
    CREATE INDEX ix_ingresos_usuario_fecha ON auditoria.ingresos (id_usuario, fecha DESC);

    -- Eslabones de lo que borró un reinicio de contabilidad: sin contenido, para que la cadena siga verificable.
    CREATE TABLE auditoria.borrados (
      cadena varchar(20) NOT NULL REFERENCES auditoria.cadenas (cadena),
      orden bigint NOT NULL,
      id_origen bigint NOT NULL,
      hash_anterior bytea NOT NULL,
      hash bytea NOT NULL,
      motivo varchar(200) NOT NULL,
      borrado_en timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (cadena, orden)
    );
    CREATE INDEX ix_borrados_origen ON auditoria.borrados (cadena, id_origen);

    -- ---------------------------------------------------------------- contenido que se firma
    -- Un arreglo JSON con todos los campos, en orden fijo y con la fecha en UTC: el mismo texto en cualquier servidor.
    CREATE FUNCTION auditoria.f_contenido(c auditoria.cambios) RETURNS bytea
    LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
      SELECT convert_to(jsonb_build_array(c.id_auditoria, to_char(c.fecha AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'), c.id_usuario, c.usuario,
               c.correo, c.id_parroquia, c.lugar, c.esquema, c.tabla, c.modulo, c.descripcion, c.operacion, c.id_registro, c.antes, c.despues)::text, 'UTF8')
    $$;

    CREATE FUNCTION auditoria.f_contenido(i auditoria.ingresos) RETURNS bytea
    LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
      SELECT convert_to(jsonb_build_array(i.id_acceso_log, to_char(i.fecha AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'), i.id_usuario, i.usuario,
               i.correo, i.resultado, i.ip, i.agente)::text, 'UTF8')
    $$;

    -- ---------------------------------------------------------------- escritura (pc_aud_escritor)
    -- Agrega los cambios que trae la API desde la base oficial. Lo que ya estaba (un traslado repetido) se omite.
    CREATE FUNCTION auditoria.f_registrar_cambios(p jsonb) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      k auditoria.cadenas%ROWTYPE;
      x jsonb;
      f auditoria.cambios%ROWTYPE;
      n integer := 0;
    BEGIN
      SELECT * INTO k FROM auditoria.cadenas WHERE cadena = 'cambios' FOR UPDATE;
      FOR x IN SELECT e FROM jsonb_array_elements(COALESCE(p, '[]')) e ORDER BY (e ->> 'id_auditoria')::bigint LOOP
        CONTINUE WHEN EXISTS (SELECT 1 FROM auditoria.cambios WHERE id_auditoria = (x ->> 'id_auditoria')::bigint)
                   OR EXISTS (SELECT 1 FROM auditoria.borrados WHERE cadena = 'cambios' AND id_origen = (x ->> 'id_auditoria')::bigint);
        f := jsonb_populate_record(NULL::auditoria.cambios, x);
        f.orden := k.ultimo_orden + 1;
        f.hash_anterior := k.ultimo_hash;
        f.trasladado_en := now();
        f.hash := sha256(f.hash_anterior || auditoria.f_contenido(f));
        INSERT INTO auditoria.cambios SELECT f.*;
        k.ultimo_orden := f.orden; k.ultimo_hash := f.hash; n := n + 1;
      END LOOP;
      UPDATE auditoria.cadenas SET ultimo_orden = k.ultimo_orden, ultimo_hash = k.ultimo_hash WHERE cadena = 'cambios';
      RETURN n;
    END $$;

    CREATE FUNCTION auditoria.f_registrar_ingresos(p jsonb) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      k auditoria.cadenas%ROWTYPE;
      x jsonb;
      f auditoria.ingresos%ROWTYPE;
      n integer := 0;
    BEGIN
      SELECT * INTO k FROM auditoria.cadenas WHERE cadena = 'ingresos' FOR UPDATE;
      FOR x IN SELECT e FROM jsonb_array_elements(COALESCE(p, '[]')) e ORDER BY (e ->> 'id_acceso_log')::bigint LOOP
        CONTINUE WHEN EXISTS (SELECT 1 FROM auditoria.ingresos WHERE id_acceso_log = (x ->> 'id_acceso_log')::bigint);
        f := jsonb_populate_record(NULL::auditoria.ingresos, x);
        f.orden := k.ultimo_orden + 1;
        f.hash_anterior := k.ultimo_hash;
        f.trasladado_en := now();
        f.hash := sha256(f.hash_anterior || auditoria.f_contenido(f));
        INSERT INTO auditoria.ingresos SELECT f.*;
        k.ultimo_orden := f.orden; k.ultimo_hash := f.hash; n := n + 1;
      END LOOP;
      UPDATE auditoria.cadenas SET ultimo_orden = k.ultimo_orden, ultimo_hash = k.ultimo_hash WHERE cadena = 'ingresos';
      RETURN n;
    END $$;

    -- Reinicio de contabilidad: borra los cambios de esas tablas de la parroquia hasta el último id que existía al
    -- reiniciar. El contenido se va; el eslabón queda en borrados con el motivo.
    CREATE FUNCTION auditoria.f_borrar_cambios(p jsonb) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE n integer;
    BEGIN
      IF NULLIF(p ->> 'id_parroquia', '') IS NULL OR NULLIF(p ->> 'esquema', '') IS NULL OR jsonb_array_length(COALESCE(p -> 'tablas', '[]')) = 0
         OR NULLIF(p ->> 'hasta_id', '') IS NULL OR NULLIF(btrim(COALESCE(p ->> 'motivo', '')), '') IS NULL THEN
        RAISE EXCEPTION 'Orden de borrado incompleta' USING ERRCODE = 'P0002';
      END IF;
      WITH b AS (
        DELETE FROM auditoria.cambios
         WHERE id_parroquia = (p ->> 'id_parroquia')::integer AND esquema = p ->> 'esquema'
           AND tabla IN (SELECT jsonb_array_elements_text(p -> 'tablas')) AND id_auditoria <= (p ->> 'hasta_id')::bigint
        RETURNING orden, id_auditoria, hash_anterior, hash)
      INSERT INTO auditoria.borrados (cadena, orden, id_origen, hash_anterior, hash, motivo)
      SELECT 'cambios', orden, id_auditoria, hash_anterior, hash, left(p ->> 'motivo', 200) FROM b;
      GET DIAGNOSTICS n = ROW_COUNT;
      RETURN n;
    END $$;

    -- Depuración por antigüedad (mínimo 30 días): corta el comienzo de cada cadena mientras sea más antiguo que el
    -- plazo, de modo que lo que queda sigue siendo una cadena continua.
    CREATE FUNCTION auditoria.f_depurar(p_dias integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_corte timestamptz := now() - make_interval(days => GREATEST(COALESCE(p_dias, 730), 30));
      k auditoria.cadenas%ROWTYPE;
      v_hasta bigint;
      v_ancla bytea;
      v_n integer;
      v_total integer := 0;
    BEGIN
      FOR k IN SELECT * FROM auditoria.cadenas ORDER BY cadena FOR UPDATE LOOP
        IF k.cadena = 'cambios' THEN
          v_hasta := COALESCE((SELECT min(orden) - 1 FROM auditoria.cambios WHERE fecha >= v_corte), k.ultimo_orden);
        ELSE
          v_hasta := COALESCE((SELECT min(orden) - 1 FROM auditoria.ingresos WHERE fecha >= v_corte), k.ultimo_orden);
        END IF;
        CONTINUE WHEN v_hasta < k.primer_orden;
        v_ancla := COALESCE((SELECT hash FROM auditoria.cambios WHERE k.cadena = 'cambios' AND orden = v_hasta),
                            (SELECT hash FROM auditoria.ingresos WHERE k.cadena = 'ingresos' AND orden = v_hasta),
                            (SELECT hash FROM auditoria.borrados WHERE cadena = k.cadena AND orden = v_hasta));
        IF k.cadena = 'cambios' THEN DELETE FROM auditoria.cambios WHERE orden <= v_hasta;
        ELSE DELETE FROM auditoria.ingresos WHERE orden <= v_hasta; END IF;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        DELETE FROM auditoria.borrados WHERE cadena = k.cadena AND orden <= v_hasta;
        UPDATE auditoria.cadenas SET primer_orden = v_hasta + 1, ancla = v_ancla WHERE cadena = k.cadena;
        v_total := v_total + v_n;
      END LOOP;
      RETURN v_total;
    END $$;

    -- El último eslabón de cada cadena, para el sello diario que se guarda en la base oficial.
    CREATE FUNCTION auditoria.f_sello() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('cadena', cadena, 'orden', ultimo_orden, 'hash', encode(ultimo_hash, 'hex'))), '[]'::jsonb)
        FROM auditoria.cadenas WHERE ultimo_orden > 0
    $$;

    REVOKE ALL ON FUNCTION auditoria.f_registrar_cambios(jsonb), auditoria.f_registrar_ingresos(jsonb), auditoria.f_borrar_cambios(jsonb),
      auditoria.f_depurar(integer), auditoria.f_sello() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION auditoria.f_registrar_cambios(jsonb), auditoria.f_registrar_ingresos(jsonb), auditoria.f_borrar_cambios(jsonb),
      auditoria.f_depurar(integer), auditoria.f_sello() TO pc_aud_escritor;

    -- ---------------------------------------------------------------- lectura (pc_aud_lector)
    CREATE FUNCTION auditoria.f_alcance() RETURNS text LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('aud.alcance', true), '') $$;
    CREATE FUNCTION auditoria.f_parroquia() RETURNS integer LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('aud.id_parroquia', true), '')::integer $$;
    CREATE FUNCTION auditoria.f_usuarios() RETURNS integer[] LANGUAGE sql STABLE AS $$
      SELECT COALESCE(string_to_array(NULLIF(current_setting('aud.usuarios', true), ''), ',')::integer[], '{}')
    $$;

    ALTER TABLE auditoria.cambios ENABLE ROW LEVEL SECURITY;
    ALTER TABLE auditoria.ingresos ENABLE ROW LEVEL SECURITY;
    CREATE POLICY p_lectura ON auditoria.cambios FOR SELECT TO pc_aud_lector
      USING (auditoria.f_alcance() = 'EMPRESA' OR (auditoria.f_alcance() = 'PARROQUIA' AND id_parroquia = auditoria.f_parroquia()));
    CREATE POLICY p_lectura ON auditoria.ingresos FOR SELECT TO pc_aud_lector
      USING (auditoria.f_alcance() = 'EMPRESA' OR (auditoria.f_alcance() = 'PARROQUIA' AND id_usuario = ANY (auditoria.f_usuarios())));
    GRANT SELECT ON auditoria.cambios, auditoria.ingresos TO pc_aud_lector;

    -- p: lo que devuelve workflow.f_consulta_auditoria en la base oficial (fechas, filtros y alcance ya validados).
    CREATE FUNCTION auditoria.f_cambios(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE SET search_path = pg_catalog, auditoria AS $$
    DECLARE
      v_empresa boolean := auditoria.f_alcance() = 'EMPRESA';
      v_res jsonb;
    BEGIN
      SELECT COALESCE(jsonb_agg(x ORDER BY (x ->> 'id')::bigint DESC), '[]'::jsonb) INTO v_res FROM (
        SELECT jsonb_build_object('id', a.id_auditoria, 'fecha', a.fecha, 'operacion', a.operacion, 'id_registro', a.id_registro,
                 'usuario', a.usuario, 'correo', a.correo, 'lugar', CASE WHEN v_empresa THEN a.lugar END,
                 'modulo', COALESCE(a.modulo, initcap(a.esquema)), 'tabla', COALESCE(a.descripcion, initcap(replace(a.tabla, '_', ' '))),
                 'antes', a.antes - ${QUITAR}, 'despues', a.despues - ${QUITAR}) x
          FROM auditoria.cambios a
         WHERE a.fecha >= (p ->> 'ini')::timestamptz AND a.fecha < (p ->> 'fin')::timestamptz
           AND (NULLIF(p ->> 'id_parroquia', '') IS NULL OR a.id_parroquia = (p ->> 'id_parroquia')::integer)
           AND (NULLIF(p ->> 'id_usuario', '') IS NULL OR a.id_usuario = (p ->> 'id_usuario')::integer)
           AND (NULLIF(p ->> 'tabla', '') IS NULL OR a.esquema || '.' || a.tabla = p ->> 'tabla')
           AND (NULLIF(p ->> 'operacion', '') IS NULL OR a.operacion = p ->> 'operacion')
           AND (NULLIF(p ->> 'antes', '') IS NULL OR a.id_auditoria < (p ->> 'antes')::bigint)
         ORDER BY a.id_auditoria DESC
         LIMIT 51) s;
      RETURN jsonb_build_object('filas', CASE WHEN jsonb_array_length(v_res) > 50 THEN v_res - 50 ELSE v_res END,
                                'mas', jsonb_array_length(v_res) > 50, 'desde_minimo', p -> 'desde_minimo', 'alcance', auditoria.f_alcance());
    END $$;

    CREATE FUNCTION auditoria.f_ingresos(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE SET search_path = pg_catalog, auditoria AS $$
    DECLARE
      v_empresa boolean := auditoria.f_alcance() = 'EMPRESA';
      v_res jsonb;
    BEGIN
      SELECT COALESCE(jsonb_agg(x ORDER BY (x ->> 'id')::bigint DESC), '[]'::jsonb) INTO v_res FROM (
        SELECT jsonb_build_object('id', l.id_acceso_log, 'fecha', l.fecha, 'correo', l.correo, 'usuario', l.usuario,
                 'resultado', COALESCE(p -> 'resultados' -> l.resultado ->> 'descripcion', l.resultado),
                 'tono', COALESCE(p -> 'resultados' -> l.resultado ->> 'tono', 'neutro'),
                 'ip', CASE WHEN v_empresa THEN l.ip END, 'agente', CASE WHEN v_empresa THEN l.agente END) x
          FROM auditoria.ingresos l
         WHERE l.fecha >= (p ->> 'ini')::timestamptz AND l.fecha < (p ->> 'fin')::timestamptz
           AND (NULLIF(p ->> 'id_usuario', '') IS NULL OR l.id_usuario = (p ->> 'id_usuario')::integer)
           AND (NULLIF(p ->> 'resultado', '') IS NULL OR l.resultado = p ->> 'resultado')
           AND (NULLIF(p ->> 'correo', '') IS NULL OR NOT v_empresa OR l.correo ILIKE '%' || (p ->> 'correo') || '%')
           AND (NULLIF(p ->> 'antes', '') IS NULL OR l.id_acceso_log < (p ->> 'antes')::bigint)
         ORDER BY l.id_acceso_log DESC
         LIMIT 51) s;
      RETURN jsonb_build_object('filas', CASE WHEN jsonb_array_length(v_res) > 50 THEN v_res - 50 ELSE v_res END,
                                'mas', jsonb_array_length(v_res) > 50, 'desde_minimo', p -> 'desde_minimo', 'alcance', auditoria.f_alcance());
    END $$;

    -- Los últimos ingresos de una cuenta, para su ficha en Administración > Usuarios.
    CREATE FUNCTION auditoria.f_ultimos_ingresos(p_usuario integer, p_resultados jsonb) RETURNS jsonb
    LANGUAGE sql STABLE SET search_path = pg_catalog, auditoria AS $$
      SELECT COALESCE(jsonb_agg(x ORDER BY (x ->> 'fecha') DESC), '[]'::jsonb) FROM (
        SELECT jsonb_build_object('fecha', l.fecha, 'resultado', COALESCE(p_resultados -> l.resultado ->> 'descripcion', l.resultado),
                 'tono', COALESCE(p_resultados -> l.resultado ->> 'tono', 'neutro'), 'ip', l.ip, 'agente', l.agente) x
          FROM auditoria.ingresos l WHERE l.id_usuario = p_usuario ORDER BY l.fecha DESC LIMIT 15) s
    $$;

    -- Recorre las dos cadenas completas. Sólo para la empresa. p_sellos: los sellos diarios de la base oficial.
    CREATE FUNCTION auditoria.f_verificar(p_sellos jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      k auditoria.cadenas%ROWTYPE;
      r record;
      v_prev bytea; v_esperado bigint; v_n bigint; v_borrados bigint; v_error text; v_id bigint;
      v_sellos jsonb;
      v_res jsonb := '{}'::jsonb;
    BEGIN
      IF auditoria.f_alcance() IS DISTINCT FROM 'EMPRESA' THEN ${NEGAR} END IF;
      -- Cada sello como 'orden:hash'; se tachan los que coinciden con un eslabón vigente.
      SELECT COALESCE(jsonb_agg((s ->> 'orden') || ':' || (s ->> 'hash')), '[]'::jsonb) INTO v_sellos FROM jsonb_array_elements(COALESCE(p_sellos, '[]')) s;
      ${verificar('cambios', 'cambios', 'auditoria.f_contenido(t)', 'id_auditoria')}
      ${verificar('ingresos', 'ingresos', 'auditoria.f_contenido(t)', 'id_acceso_log')}
      RETURN v_res || jsonb_build_object('correcta', (v_res -> 'cambios' ->> 'correcta')::boolean AND (v_res -> 'ingresos' ->> 'correcta')::boolean,
                                         'sellos', jsonb_array_length(COALESCE(p_sellos, '[]')), 'fecha', now());
    END $$;

    REVOKE ALL ON FUNCTION auditoria.f_cambios(jsonb), auditoria.f_ingresos(jsonb), auditoria.f_ultimos_ingresos(integer, jsonb),
      auditoria.f_verificar(jsonb) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION auditoria.f_cambios(jsonb), auditoria.f_ingresos(jsonb), auditoria.f_ultimos_ingresos(integer, jsonb),
      auditoria.f_verificar(jsonb), auditoria.f_alcance(), auditoria.f_parroquia(), auditoria.f_usuarios() TO pc_aud_lector;
  `);
};

export const down = (pgm) => {
  pgm.sql(`DROP SCHEMA auditoria CASCADE;`);
};
