// Talonario de entradas y rifas, y ventas con recibo (2026-12-03).
//  - Cada entrada o rifa tiene talonario AUTOMATICO (como antes: números del 1 al cupo) o PREIMPRESO: un rango
//    desde–hasta (por ejemplo 1001 a 1500) del que sale la cantidad. Sólo se venden números del rango y, en la parroquia,
//    quien vende anota el número de cada ticket del talonario impreso (en la rifa los elige en la grilla del rango).
//    En línea, una entrada preimpresa toma el siguiente número libre del rango.
//  - Las compras dicen quién registró la venta, para la lista «mis ventas» (y todas, para quien gestiona la campaña).
//  - f_recibo_compra arma el recibo de una venta; su número es el del ingreso en Contabilidad, el mismo del arqueo.
export const shorthands = undefined;

const MIG = '1842700000000';
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, campanas, contabilidad, grupos, web, pastoral, comun, parroquia, empresa, workflow, parametricas, extensiones`;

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

const APARTAR = 'campanas.f_apartar(integer,integer,integer,integer[])';
const OFERTA = 'campanas.p_gestion_oferta(text,boolean,text,integer,integer)';
const COMPRA = 'campanas.p_gestion_compra(text,boolean,text,integer,integer)';
const CAMPANA = 'campanas.f_campana(integer)';
const PUBLICA = 'campanas.f_campana_publica(varchar,integer)';
const RESPALDADAS = [APARTAR, OFERTA, COMPRA, CAMPANA, PUBLICA];

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${RESPALDADAS.map(q).join(', ')}]) f;

    ALTER TABLE campanas.ofertas
      ADD COLUMN talonario varchar(12) NOT NULL DEFAULT 'AUTOMATICO' CHECK (talonario IN ('AUTOMATICO', 'PREIMPRESO')),
      ADD COLUMN numero_desde integer NOT NULL DEFAULT 1 CHECK (numero_desde BETWEEN 1 AND 999999);

    -- Aparta los tickets de una compra dentro del rango del talonario (numero_desde .. numero_desde + cupo - 1): números
    -- indicados (rifa, o entrada de talonario preimpreso) o los siguientes libres (entrada). Devuelve el error, si hay.
    CREATE OR REPLACE FUNCTION campanas.f_apartar(p_compra integer, p_oferta integer, p_cantidad integer, p_numeros integer[]) RETURNS text
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      o campanas.ofertas%ROWTYPE;
      v_numeros integer[];
      v_ocupados integer[];
      v_hasta integer;
    BEGIN
      SELECT * INTO o FROM campanas.ofertas WHERE id_oferta = p_oferta FOR UPDATE;
      PERFORM campanas.f_vencer_reservas(p_oferta);
      v_ocupados := campanas.f_ocupados(p_oferta);
      v_hasta := o.numero_desde + o.cupo - 1;
      IF o.tipo = 'RIFA' OR cardinality(COALESCE(p_numeros, '{}')) > 0 THEN
        v_numeros := ARRAY(SELECT DISTINCT x FROM unnest(COALESCE(p_numeros, '{}')) x ORDER BY 1);
        IF cardinality(v_numeros) = 0 THEN RETURN 'Elija sus números'; END IF;
        IF cardinality(v_numeros) <> cardinality(p_numeros) THEN RETURN 'Indique cada número una sola vez'; END IF;
        IF EXISTS (SELECT 1 FROM unnest(v_numeros) x WHERE x < o.numero_desde OR x > v_hasta) THEN
          RETURN format(CASE WHEN o.talonario = 'PREIMPRESO' THEN 'Los tickets del talonario van del %s al %s' ELSE 'Los números van del %s al %s' END, o.numero_desde, v_hasta);
        END IF;
        IF v_numeros && v_ocupados THEN
          RETURN CASE WHEN o.tipo = 'RIFA' THEN 'Ya no están libres: ' ELSE 'Ya se vendieron estos tickets: ' END
                 || (SELECT string_agg(x::text, ', ' ORDER BY x) FROM unnest(v_numeros) x WHERE x = ANY (v_ocupados));
        END IF;
      ELSE
        IF cardinality(v_ocupados) + p_cantidad > o.cupo THEN
          RETURN CASE WHEN cardinality(v_ocupados) >= o.cupo THEN 'Ya no quedan entradas' ELSE format('Quedan %s entradas', o.cupo - cardinality(v_ocupados)) END;
        END IF;
        v_numeros := ARRAY(SELECT x FROM generate_series(o.numero_desde, v_hasta) x WHERE NOT x = ANY (v_ocupados) ORDER BY x LIMIT p_cantidad);
      END IF;
      IF cardinality(v_numeros) > o.max_por_compra THEN RETURN format('Puede llevar hasta %s por compra', o.max_por_compra); END IF;
      INSERT INTO campanas.tickets (id_compra, id_oferta, numero, codigo)
      SELECT p_compra, p_oferta, x, encode(extensiones.gen_random_bytes(16), 'hex') FROM unnest(v_numeros) x;
      UPDATE campanas.compras SET cantidad = cardinality(v_numeros), monto = o.precio * cardinality(v_numeros) WHERE id_compra = p_compra;
      RETURN NULL;
    END $$;

    -- Oferta: el talonario y su primer número. El cupo (cantidad del rango) lo manda el formulario.
    ${parche(OFERTA, [
      [`v_ganadores text := '';`, `v_ganadores text := '';
      v_talonario text := CASE WHEN j ->> 'talonario' = 'PREIMPRESO' THEN 'PREIMPRESO' ELSE 'AUTOMATICO' END;
      v_desde integer := 1;`],
      [`v_cupo := (j ->> 'cupo')::integer;`, `v_cupo := (j ->> 'cupo')::integer;
      IF v_talonario = 'PREIMPRESO' THEN
        IF COALESCE(j ->> 'numero_desde', '') !~ '^[0-9]{1,6}$' OR (j ->> 'numero_desde')::integer < 1 THEN notificacion := 'Indique el primer número del talonario'; RETURN; END IF;
        v_desde := (j ->> 'numero_desde')::integer;
        IF v_desde + v_cupo - 1 > 999999 THEN notificacion := 'El talonario puede llegar, como mucho, al número 999999'; RETURN; END IF;
      END IF;`],
      [`        v_tope := (SELECT COALESCE(max(t.numero), 0) FROM campanas.tickets t WHERE t.id_oferta = o.id_oferta AND t.activo);
        IF v_cupo < v_tope THEN notificacion := format('Ya se vendió o reservó hasta el número %s: el cupo no puede ser menor', v_tope); RETURN; END IF;`,
       `        IF EXISTS (SELECT 1 FROM campanas.tickets t WHERE t.id_oferta = o.id_oferta AND t.activo AND (t.numero < v_desde OR t.numero > v_desde + v_cupo - 1)) THEN
          notificacion := format('Ya se vendieron o reservaron números fuera del %s al %s: el talonario debe incluirlos', v_desde, v_desde + v_cupo - 1); RETURN;
        END IF;`],
      [`max_por_compra = v_max,`, `max_por_compra = v_max, talonario = v_talonario, numero_desde = v_desde,`],
    ])}

    -- Venta en la parroquia: con talonario preimpreso, también la entrada se vende por los números de sus tickets.
    ${parche(COMPRA, [[
      `      IF o.tipo = 'RIFA' THEN
        v_numeros := ARRAY(SELECT (y #>> '{}')::integer FROM jsonb_array_elements(COALESCE(j -> 'numeros', '[]'::jsonb)) y WHERE (y #>> '{}') ~ '^[0-9]{1,6}$');
        IF cardinality(v_numeros) <> jsonb_array_length(COALESCE(j -> 'numeros', '[]'::jsonb)) THEN notificacion := 'Indique números válidos'; RETURN; END IF;`,
      `      IF o.tipo = 'RIFA' OR o.talonario = 'PREIMPRESO' THEN
        v_numeros := ARRAY(SELECT (y #>> '{}')::integer FROM jsonb_array_elements(COALESCE(j -> 'numeros', '[]'::jsonb)) y WHERE (y #>> '{}') ~ '^[0-9]{1,6}$');
        IF cardinality(v_numeros) <> jsonb_array_length(COALESCE(j -> 'numeros', '[]'::jsonb)) THEN notificacion := 'Indique números válidos'; RETURN; END IF;
        IF cardinality(v_numeros) = 0 THEN
          notificacion := CASE WHEN o.tipo = 'RIFA' THEN 'Elija los números' ELSE 'Indique los números de los tickets vendidos' END; RETURN;
        END IF;`,
    ]])}

    -- La campaña: talonario de cada oferta, sus números ocupados y, en cada compra, quién la registró.
    ${parche(CAMPANA, [
      [`'precio', o.precio, 'cupo', o.cupo,`, `'precio', o.precio, 'cupo', o.cupo, 'talonario', o.talonario, 'numero_desde', o.numero_desde,`],
      [`'ocupados', CASE WHEN o.tipo = 'RIFA' THEN`, `'ocupados', CASE WHEN o.tipo = 'RIFA' OR o.talonario = 'PREIMPRESO' THEN`],
      [`'fecha', k.fecha_creado,`, `'fecha', k.fecha_creado, 'id_oferta', k.id_oferta, 'mia', k.id_creado_por = workflow.f_ctx_usuario(),
                               'vendedor', CASE WHEN k.canal = 'LOCAL' THEN (SELECT u.nombres || ' ' || u.apellidos FROM workflow.wf_usuario u WHERE u.id_usuario = k.id_creado_por) END,
                               'medio', (SELECT m.nombre FROM parametricas.par_clasificador m WHERE m.id_clasificador = k.id_medio),`],
    ])}
    ${parche(PUBLICA, [[`'precio', o.precio, 'cupo', o.cupo,`, `'precio', o.precio, 'cupo', o.cupo, 'numero_desde', o.numero_desde,`]])}

    -- Recibo de una venta, para quien ve la campaña. Su número es el del ingreso en Contabilidad (el del arqueo).
    CREATE FUNCTION campanas.f_recibo_compra(p_compra integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'titulo', 'RECIBO', 'id_parroquia', p.id_parroquia, 'parroquia', p.nombre, 'direccion', p.direccion,
        'numero', COALESCE((SELECT 'N° ' || m.numero FROM contabilidad.movimientos m WHERE m.origen = 'TICKET' AND m.id_origen = k.id_compra ORDER BY m.id_movimiento LIMIT 1),
                           'Venta N° ' || k.id_compra),
        'fecha', to_char(k.fecha_creado AT TIME ZONE COALESCE(p.zona_horaria, 'America/La_Paz'), 'DD/MM/YYYY HH24:MI'),
        'concepto', c.titulo || ' · ' || CASE o.tipo WHEN 'RIFA' THEN 'Rifa: ' ELSE 'Entrada: ' END || o.nombre,
        'detalle', CASE o.tipo WHEN 'RIFA' THEN 'Números ' ELSE CASE WHEN k.cantidad = 1 THEN 'Ticket ' ELSE 'Tickets ' END END
                   || (SELECT string_agg(t.numero::text, ', ' ORDER BY t.numero) FROM campanas.tickets t WHERE t.id_compra = k.id_compra)
                   || format(' (%s × Bs %s)', k.cantidad, replace(to_char(o.precio, 'FM9999990.00'), '.', ',')),
        'presentado_a', extensiones.pgp_sym_decrypt(k.nombre_cif, parroquia.f_clave_interna(c.id_parroquia, k.version_clave)),
        'medio', concat_ws(' · ', (SELECT m.nombre FROM parametricas.par_clasificador m WHERE m.id_clasificador = k.id_medio), cu.nombre),
        'monto', k.monto, 'estado', CASE WHEN k.estado IN ('ANULADA', 'RECHAZADA', 'VENCIDA') THEN 'ANULADO' ELSE k.estado END,
        'cajero', CASE WHEN k.canal = 'LOCAL' THEN (SELECT u.nombres || ' ' || u.apellidos FROM workflow.wf_usuario u WHERE u.id_usuario = k.id_creado_por) ELSE 'Venta en línea' END,
        'publicidad', true)
        FROM campanas.compras k
        JOIN campanas.ofertas o ON o.id_oferta = k.id_oferta
        JOIN campanas.campanas c ON c.id_campana = o.id_campana
        JOIN parroquia.parroquias p ON p.id_parroquia = c.id_parroquia
        LEFT JOIN contabilidad.cuentas cu ON cu.id_cuenta = k.id_cuenta
       WHERE k.id_compra = p_compra AND c.id_parroquia = workflow.f_ctx_parroquia() AND campanas.f_ve(c.id_campana) AND k.estado IN ('CONFIRMADA', 'ANULADA')
    $$;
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
    DROP FUNCTION campanas.f_recibo_compra(integer);
    ALTER TABLE campanas.ofertas DROP COLUMN talonario, DROP COLUMN numero_desde;
  `);
};
