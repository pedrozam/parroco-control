// Varias intenciones en un pedido desde la página de la parroquia (2026-12-04), igual que en el registro interno.
//
// - En una misa que recibe varias intenciones, el feligrés anota uno o más grupos (hasta 30): tipo de intención, por
//   quiénes se ofrece (un nombre por renglón) y, si quiere, el tiempo u ocasión de ese grupo. En una misa particular o a
//   otra hora, un solo grupo, con todos sus nombres.
// - La cantidad de nombres se cuenta por renglones y no la puede cambiar el feligrés: la ofrenda de cada grupo es el
//   arancel por la cantidad (en la misa particular, el arancel una vez) y el pedido muestra el total.
// - Los grupos se guardan cifrados con la clave de la parroquia. Al anotar el pedido en la misa, todas las intenciones
//   quedan en un mismo lote y se cobran juntas con un solo recibo desde la bandeja de pedidos.
// - Los pedidos que ya estaban (un solo tipo y un solo texto) se siguen anotando como antes, y la página acepta todavía
//   el envío del formulario anterior por si quedó abierto o guardado en el teléfono.
import { ARTICULOS } from '../contenido/articulos-ayuda.js';

export const shorthands = undefined;

const MIG = '1843200000000';
// Artículo de ayuda público que explica el pedido: se actualiza si soporte todavía no lo editó.
const AYUDA = ARTICULOS.find((a) => a.t === 'Cómo anotar una intención de Misa por internet');
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, web, misas, sacramentos, contabilidad, parroquia, empresa, pastoral, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const PGP = `cipher-algo=aes256, s2k-mode=1`;
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const nombreClas = (col) => `(SELECT c.nombre FROM parametricas.par_clasificador c WHERE c.id_clasificador = ${col})`;
const DE_SACRAMENTO = `SELECT h.id_clasificador AS id, h.nombre, h.orden, COALESCE((h.atributos ->> 'a_domicilio')::boolean, false) AS a_domicilio
                         FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                        WHERE g.codigo = 'TIPO_SACRAMENTO' AND g.id_padre IS NULL AND h.estado = 'ACTIVO'`;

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
  enviar: 'web.f_enviar_pedido(varchar,jsonb,inet)',
  registrar: 'web.p_registrar_intencion(text,boolean,text,integer,integer)',
  extra: 'web.f_pagina_extra()',
  recifrar: 'web.f_solicitudes_recifrar(integer,integer,integer,integer)',
};

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${Object.values(F).map(q).join(', ')}]) f;

    -- Grupos del pedido (cifrados) y lote de intenciones que se anotó en la misa.
    ALTER TABLE web.solicitudes ADD COLUMN intenciones_cif bytea, ADD COLUMN id_lote integer;

    CREATE OR REPLACE FUNCTION web.f_solicitudes_recifrar(p_id_parroquia integer, p_version_origen integer, p_version_destino integer, p_limite integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_n integer;
    BEGIN
      WITH lote AS (SELECT id_solicitud FROM web.solicitudes WHERE id_parroquia = p_id_parroquia AND version_clave = p_version_origen LIMIT p_limite FOR UPDATE)
      UPDATE web.solicitudes x SET version_clave = p_version_destino,
             nombre_cif = parroquia.f_recifrar_valor(p_id_parroquia, x.nombre_cif, p_version_origen, p_version_destino),
             intencion_cif = parroquia.f_recifrar_valor(p_id_parroquia, x.intencion_cif, p_version_origen, p_version_destino),
             intenciones_cif = parroquia.f_recifrar_valor(p_id_parroquia, x.intenciones_cif, p_version_origen, p_version_destino)
        FROM lote WHERE x.id_solicitud = lote.id_solicitud;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      RETURN v_n;
    END $$;

    -- ================================================================ envío de un pedido
    CREATE OR REPLACE FUNCTION web.f_enviar_pedido(p_slug varchar, p_json jsonb, p_ip inet) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      w web.paginas%ROWTYPE;
      p parroquia.parroquias%ROWTYPE;
      j jsonb := COALESCE(p_json, '{}'::jsonb);
      v_clase text := COALESCE(j ->> 'clase', 'SACRAMENTO');
      v_nombre text := btrim(regexp_replace(COALESCE(j ->> 'nombre', ''), '\s+', ' ', 'g'));
      v_tel text := btrim(COALESCE(j ->> 'telefono', ''));
      v_correo text := NULLIF(lower(btrim(COALESCE(j ->> 'correo', ''))), '');
      v_msj text := NULLIF(btrim(COALESCE(j ->> 'mensaje', '')), '');
      v_templo integer := NULLIF(j ->> 'id_templo', '')::integer;
      v_domicilio boolean := COALESCE((j ->> 'a_domicilio')::boolean, false);
      v_direccion text := NULLIF(btrim(COALESCE(j ->> 'direccion', '')), '');
      v_sac integer := NULLIF(j ->> 'sacramento', '')::integer;
      v_misa integer := NULLIF(j ->> 'id_misa', '')::integer;
      -- El formulario anterior mandaba un solo tipo y un solo texto: se toma como un grupo.
      v_items jsonb := CASE WHEN jsonb_typeof(j -> 'intenciones') = 'array' THEN j -> 'intenciones'
                            ELSE jsonb_build_array(jsonb_build_object('tipo', j ->> 'tipo_intencion', 'nombres', j ->> 'intencion', 'detalle', j ->> 'detalle')) END;
      v_grupos jsonb := '[]'::jsonb;
      v_item jsonb;
      v_k integer := 0;
      v_pre text;
      v_lineas text[];
      v_cant integer;
      v_monto numeric;
      v_comunitaria boolean;
      v_tipo integer;
      v_por text;
      v_detalle text;
      v_pago text := NULLIF(j ->> 'pago', '');
      v_ref text := NULLIF(btrim(COALESCE(j ->> 'referencia', '')), '');
      v_fecha date;
      v_hora time;
      v_desde date;
      v_hasta date;
      s record;
      m record;
      v_templo_nombre text;
      v_tipo_misa integer;
      v_ofrenda numeric;
      v_version integer;
      v_clave text;
      v_id integer;
      v_codigo uuid := gen_random_uuid();
      err text;
    BEGIN
      SELECT * INTO w FROM web.paginas WHERE slug = lower(p_slug);
      SELECT * INTO p FROM parroquia.parroquias WHERE id_parroquia = w.id_parroquia AND estado = 'ACTIVA';
      IF p.id_parroquia IS NULL OR NOT pastoral.f_tiene_modulo(p.id_parroquia, 'WEB')
         OR (v_clase = 'SACRAMENTO' AND NOT w.solicitudes) OR (v_clase = 'INTENCION' AND NOT w.intenciones) OR v_clase NOT IN ('SACRAMENTO', 'INTENCION') THEN
        RETURN jsonb_build_object('correcto', false, 'mensaje', 'Esta parroquia no recibe este pedido en línea');
      END IF;
      BEGIN
        v_fecha := (j ->> 'fecha_deseada')::date; v_hora := NULLIF(j ->> 'hora', '')::time;
      EXCEPTION WHEN OTHERS THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Revise la fecha y la hora');
      END;

      err := CASE
        WHEN length(v_nombre) NOT BETWEEN 3 AND 120 THEN 'Indique su nombre completo'
        WHEN NOT COALESCE(parametricas.f_telefono_valido(v_tel), false) THEN 'Indique un celular válido: 8 dígitos y sin iniciar en 0'
        WHEN v_correo IS NOT NULL AND (length(v_correo) > 200 OR NOT COALESCE(parametricas.f_correo_valido(v_correo), false)) THEN 'Indique un correo válido'
        WHEN length(COALESCE(v_msj, '')) > 1000 THEN 'El mensaje es demasiado largo'
        WHEN v_fecha IS NULL THEN 'Indique la fecha'
      END;
      IF err IS NOT NULL THEN RETURN jsonb_build_object('correcto', false, 'mensaje', err); END IF;

      IF v_clase = 'SACRAMENTO' THEN
        SELECT x.*, c.dias_min, c.dias_max INTO s FROM (${DE_SACRAMENTO}) x JOIN web.sacramentos_pedido c ON c.sacramento = x.id AND c.id_parroquia = p.id_parroquia AND c.habilitado
         WHERE x.id = v_sac;
        IF NOT FOUND THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Elija el sacramento'); END IF;
        v_desde := current_date + s.dias_min; v_hasta := current_date + s.dias_max;
        IF v_domicilio AND NOT s.a_domicilio THEN RETURN jsonb_build_object('correcto', false, 'mensaje', format('%s no se celebra a domicilio', s.nombre)); END IF;
      ELSE
        v_desde := current_date + w.int_dias_min; v_hasta := current_date + w.int_dias_max;
        v_domicilio := false;
      END IF;
      IF v_fecha NOT BETWEEN v_desde AND v_hasta THEN
        RETURN jsonb_build_object('correcto', false, 'mensaje', format('La fecha debe estar entre el %s y el %s', to_char(v_desde, 'DD/MM/YYYY'), to_char(v_hasta, 'DD/MM/YYYY')));
      END IF;

      IF v_domicilio THEN
        IF length(COALESCE(v_direccion, '')) NOT BETWEEN 5 AND 300 THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Indique la dirección del domicilio'); END IF;
        IF v_hora IS NULL THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Indique la hora que prefiere'); END IF;
        v_templo := NULL;
      ELSE
        v_direccion := NULL;
        SELECT nombre INTO v_templo_nombre FROM parroquia.templos WHERE id_templo = v_templo AND id_parroquia = p.id_parroquia AND estado = 'ACTIVO';
        IF v_templo_nombre IS NULL THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Elija el templo o la capilla'); END IF;
      END IF;

      IF v_clase = 'INTENCION' THEN
        IF v_misa IS NOT NULL THEN
          SELECT x.id_misa, x.hora, x.tipo_misa, COALESCE((tm.atributos ->> 'varias_intenciones')::boolean, false) AS comunitaria INTO m
            FROM misas.misas x JOIN parametricas.par_clasificador tm ON tm.id_clasificador = x.tipo_misa
           WHERE x.id_misa = v_misa AND x.id_parroquia = p.id_parroquia AND x.id_templo = v_templo AND x.fecha = v_fecha;
          IF NOT FOUND THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Elija una misa de la lista'); END IF;
          err := web.f_misa_sin_lugar(v_misa);
          IF err IS NOT NULL THEN RETURN jsonb_build_object('correcto', false, 'mensaje', err); END IF;
          v_hora := m.hora; v_tipo_misa := m.tipo_misa;
        ELSE
          IF NOT w.int_no_programadas THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Elija una de las misas programadas'); END IF;
          IF v_hora IS NULL THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Indique la hora de la misa'); END IF;
          v_tipo_misa := (SELECT h.id_clasificador FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                           WHERE g.codigo = 'TIPO_MISA' AND g.id_padre IS NULL AND h.codigo = 'PARTICULAR');
        END IF;
        v_comunitaria := COALESCE((SELECT (atributos ->> 'varias_intenciones')::boolean FROM parametricas.par_clasificador WHERE id_clasificador = v_tipo_misa), false);

        -- Grupos: tipo, nombres (uno por renglón) y ocasión. La cantidad sale de los renglones.
        IF jsonb_typeof(v_items) <> 'array' OR jsonb_array_length(v_items) = 0 THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Agregue al menos una intención'); END IF;
        IF jsonb_array_length(v_items) > 30 THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Anote hasta 30 tipos de intención en un pedido'); END IF;
        IF NOT v_comunitaria AND jsonb_array_length(v_items) > 1 THEN
          RETURN jsonb_build_object('correcto', false, 'mensaje', 'Una misa particular lleva una sola intención: anote en ella todos los nombres');
        END IF;
        v_ofrenda := 0;
        FOR v_item IN SELECT x FROM jsonb_array_elements(v_items) x LOOP
          v_k := v_k + 1;
          v_pre := CASE WHEN jsonb_array_length(v_items) > 1 THEN format('Intención %s: ', v_k) ELSE '' END;
          IF jsonb_typeof(v_item) <> 'object' THEN RETURN jsonb_build_object('correcto', false, 'mensaje', v_pre || 'revise los datos'); END IF;
          BEGIN
            v_tipo := NULLIF(v_item ->> 'tipo', '')::integer;
          EXCEPTION WHEN OTHERS THEN v_tipo := NULL;
          END;
          IF v_tipo IS NULL OR NOT EXISTS (SELECT 1 FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                          WHERE g.codigo = 'TIPO_INTENCION' AND g.id_padre IS NULL AND h.estado = 'ACTIVO' AND h.id_clasificador = v_tipo
                            AND h.atributos ? CASE WHEN v_comunitaria THEN 'concepto_comunitaria' ELSE 'concepto_particular' END) THEN
            RETURN jsonb_build_object('correcto', false, 'mensaje', v_pre || 'elija un tipo de intención que corresponda a esa misa');
          END IF;
          v_lineas := ARRAY(SELECT btrim(regexp_replace(l, '\s+', ' ', 'g')) FROM regexp_split_to_table(COALESCE(v_item ->> 'nombres', ''), E'\r?\n') l WHERE btrim(l) <> '');
          IF cardinality(v_lineas) = 0 OR EXISTS (SELECT 1 FROM unnest(v_lineas) l WHERE length(l) NOT BETWEEN 3 AND 200) THEN
            RETURN jsonb_build_object('correcto', false, 'mensaje', v_pre || 'indique el nombre completo de por quién se ofrece la misa, uno por renglón');
          END IF;
          IF cardinality(v_lineas) > 100 THEN RETURN jsonb_build_object('correcto', false, 'mensaje', v_pre || 'anote hasta 100 nombres'); END IF;
          v_detalle := NULLIF(btrim(COALESCE(v_item ->> 'detalle', '')), '');
          IF length(COALESCE(v_detalle, '')) > 200 THEN RETURN jsonb_build_object('correcto', false, 'mensaje', v_pre || 'el tiempo u ocasión puede tener hasta 200 letras'); END IF;
          v_cant := CASE WHEN v_comunitaria THEN cardinality(v_lineas) ELSE 1 END;
          v_monto := web.f_ofrenda_publica(p.id_parroquia, v_tipo, v_tipo_misa) * v_cant;
          v_ofrenda := v_ofrenda + v_monto;  -- sin arancel en algún grupo, el total queda «según arancel»
          v_grupos := v_grupos || jsonb_build_array(jsonb_build_object('tipo', v_tipo, 'nombres', array_to_string(v_lineas, E'\n'), 'detalle', v_detalle,
                                                                       'cantidad', v_cant, 'ofrenda', v_monto));
        END LOOP;
        -- Resumen legible (aviso por correo y pedidos anteriores); el primer tipo queda como tipo del pedido.
        v_tipo := (v_grupos -> 0 ->> 'tipo')::integer;
        v_detalle := CASE WHEN jsonb_array_length(v_grupos) = 1 THEN v_grupos -> 0 ->> 'detalle' END;
        SELECT string_agg(format('%s: %s%s', ${nombreClas("(g.x ->> 'tipo')::integer")}, replace(g.x ->> 'nombres', E'\n', ', '), COALESCE(' (' || (g.x ->> 'detalle') || ')', '')), E'\n' ORDER BY g.k)
          INTO v_por FROM jsonb_array_elements(v_grupos) WITH ORDINALITY g(x, k);

        IF v_pago NOT IN ('QR', 'OFICINA') OR v_pago IS NULL THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Elija cómo pagará la ofrenda'); END IF;
        IF v_pago = 'QR' AND NOT EXISTS (SELECT 1 FROM contabilidad.cuentas c WHERE c.id_cuenta = w.id_cuenta_ofrenda AND c.estado = 'ACTIVA' AND c.qr_archivo IS NOT NULL) THEN
          RETURN jsonb_build_object('correcto', false, 'mensaje', 'La parroquia no recibe ofrendas por QR: elija pagar en la oficina');
        END IF;
        IF v_pago = 'QR' AND length(COALESCE(v_ref, '')) NOT BETWEEN 3 AND 80 THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Indique el número de operación del pago por QR'); END IF;
        IF v_pago = 'OFICINA' THEN v_ref := NULL; END IF;
      ELSE
        IF v_hora IS NULL THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Indique la hora que desea'); END IF;
      END IF;

      IF v_fecha + v_hora <= localtimestamp THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Esa hora ya pasó'); END IF;
      IF NOT v_domicilio AND v_misa IS NULL THEN
        err := web.f_motivo_ocupado(p.id_parroquia, v_templo, v_fecha, v_hora, CASE WHEN v_clase = 'SACRAMENTO' THEN v_sac END);
        IF err IS NOT NULL THEN RETURN jsonb_build_object('correcto', false, 'mensaje', err || '. Elija otra hora.', 'ocupado', true); END IF;
      END IF;

      v_version := parroquia.f_version_escritura(p.id_parroquia);
      v_clave := parroquia.f_clave_interna(p.id_parroquia, v_version);
      INSERT INTO web.solicitudes (id_parroquia, version_clave, nombre_cif, telefono, correo, sacramento, fecha_deseada, mensaje, ip, estado, transaccion,
                                   clase, codigo, id_templo, hora, a_domicilio, direccion, id_misa, tipo_intencion, intencion_cif, intenciones_cif, detalle, pago, ofrenda, referencia)
      VALUES (p.id_parroquia, v_version, extensiones.pgp_sym_encrypt(v_nombre, v_clave, '${PGP}'), v_tel, v_correo,
              CASE WHEN v_clase = 'SACRAMENTO' THEN v_sac END, v_fecha, v_msj, p_ip, 'NUEVA', 'ENVIAR_SOLICITUD',
              v_clase, v_codigo, v_templo, v_hora, v_domicilio, v_direccion, v_misa,
              CASE WHEN v_clase = 'INTENCION' THEN v_tipo END,
              CASE WHEN v_clase = 'INTENCION' THEN extensiones.pgp_sym_encrypt(v_por, v_clave, '${PGP}') END,
              CASE WHEN v_clase = 'INTENCION' THEN extensiones.pgp_sym_encrypt(v_grupos::text, v_clave, '${PGP}') END,
              CASE WHEN v_clase = 'INTENCION' THEN v_detalle END, CASE WHEN v_clase = 'INTENCION' THEN v_pago END,
              CASE WHEN v_clase = 'INTENCION' THEN v_ofrenda END, v_ref)
      RETURNING id_solicitud INTO v_id;
      RETURN jsonb_build_object('correcto', true, 'codigo', v_codigo,
        'mensaje', CASE WHEN v_clase = 'INTENCION' AND v_pago = 'OFICINA' THEN 'Recibimos su pedido y la hora queda reservada. Pase por la oficina parroquial a pagar la ofrenda.'
                        WHEN v_clase = 'INTENCION' AND v_k > 1 THEN 'Recibimos su pedido. La parroquia verificará el pago y anotará las intenciones.'
                        WHEN v_clase = 'INTENCION' THEN 'Recibimos su pedido. La parroquia verificará el pago y anotará la intención.'
                        ELSE 'Recibimos su pedido. La parroquia se comunicará con usted.' END,
        'aviso', jsonb_build_object('id', v_id, 'parroquia', p.nombre, 'correo_parroquia', p.correo, 'nombre', v_nombre, 'telefono', v_tel, 'correo', v_correo,
                                    'sacramento', CASE WHEN v_clase = 'INTENCION' AND v_k > 1 THEN v_k || ' intenciones de misa'
                                                       WHEN v_clase = 'INTENCION' THEN 'una intención de misa (' || lower(${nombreClas('v_tipo')}) || ')' ELSE ${nombreClas('v_sac')} END,
                                    'fecha', to_char(v_fecha, 'DD/MM/YYYY') || ' a las ' || to_char(v_hora, 'HH24:MI') || COALESCE(' en ' || v_templo_nombre, ' a domicilio'),
                                    'mensaje', concat_ws(E'\n', CASE WHEN v_clase = 'INTENCION' THEN v_por END,
                                                         CASE WHEN v_clase = 'INTENCION' AND v_ofrenda IS NOT NULL THEN 'Ofrenda: Bs ' || to_char(v_ofrenda, 'FM999999990.00') END,
                                                         CASE v_pago WHEN 'QR' THEN 'Pagó por QR, operación ' || v_ref WHEN 'OFICINA' THEN 'Pagará en la oficina' END, v_msj)));
    END $$;

    -- ================================================================ anotar el pedido en la misa
    -- Si se pidió a otra hora, programa antes la misa particular. Con grupos, todas las intenciones quedan en un lote.
    CREATE OR REPLACE PROCEDURE web.p_registrar_intencion(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_p integer := workflow.f_ctx_parroquia();
      s web.solicitudes%ROWTYPE;
      v_sig varchar;
      v_misa integer;
      v_ok boolean;
      v_msj text;
      v_cod integer;
      v_id integer;
      v_lote integer;
      v_nota text := NULLIF(btrim(COALESCE(j ->> 'nota', '')), '');
      v_por text;
      v_nombre text;
      v_grupos jsonb;
      v_datos text;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO s FROM web.solicitudes WHERE id_solicitud = NULLIF(j ->> 'id', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(s.estado, 'ATENDER_SOLICITUD', 'SOLICITUDES_WEB');
      IF s.id_solicitud IS NULL OR v_sig IS NULL OR s.clase <> 'INTENCION' THEN ${DENEGADO} END IF;
      IF length(COALESCE(v_nota, '')) > 500 THEN notificacion := 'La nota puede tener hasta 500 caracteres'; RETURN; END IF;
      v_misa := s.id_misa;
      IF v_misa IS NULL THEN
        v_msj := web.f_motivo_ocupado(v_p, s.id_templo, s.fecha_deseada, s.hora, NULL, s.id_solicitud);
        IF v_msj IS NOT NULL THEN notificacion := v_msj || ': acuerde otra hora con el solicitante y descarte este pedido'; RETURN; END IF;
        v_ok := false; v_msj := ''; v_cod := -100; v_id := -1;
        v_datos := jsonb_build_object('transaccion', 'PROGRAMAR_MISA', 'fecha', s.fecha_deseada, 'hora', to_char(s.hora, 'HH24:MI'),
                 'duracion_min', COALESCE(misas.f_parametro(v_p, 'MISA_DURACION_MINUTOS'), 60), 'id_templo', s.id_templo,
                 'id_clero', NULLIF(j ->> 'id_clero', ''), 'descripcion', 'Pedida desde la página web',
                 'tipo_misa', (SELECT h.id_clasificador FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                                WHERE g.codigo = 'TIPO_MISA' AND g.id_padre IS NULL AND h.codigo = 'PARTICULAR'))::text;
        CALL misas.p_gestion_misa(v_datos, v_ok, v_msj, v_cod, v_id);
        IF NOT v_ok THEN notificacion := 'No se pudo programar la misa: ' || v_msj; RETURN; END IF;
        v_misa := v_id;
      END IF;
      v_nombre := extensiones.pgp_sym_decrypt(s.nombre_cif, parroquia.f_clave_interna(v_p, s.version_clave));
      v_ok := false; v_msj := ''; v_cod := -100; v_id := -1;
      IF s.intenciones_cif IS NOT NULL THEN
        -- La ocasión va en el último renglón entre paréntesis (o junto al nombre, si hay uno solo).
        v_grupos := extensiones.pgp_sym_decrypt(s.intenciones_cif, parroquia.f_clave_interna(v_p, s.version_clave))::jsonb;
        v_datos := jsonb_build_object('id_misa', v_misa, 'solicitante', v_nombre, 'celular', s.telefono, 'pagado', false,
                 'intenciones', (SELECT jsonb_agg(jsonb_build_object('tipo', g.x ->> 'tipo', 'cantidad', g.x ->> 'cantidad',
                                   'nombres', (g.x ->> 'nombres') || COALESCE(CASE WHEN position(E'\n' IN g.x ->> 'nombres') > 0 THEN E'\n(' || (g.x ->> 'detalle') || ')'
                                                                                   ELSE ' — ' || (g.x ->> 'detalle') END, '')) ORDER BY g.k)
                                   FROM jsonb_array_elements(v_grupos) WITH ORDINALITY g(x, k)))::text;
        CALL misas.p_registrar_intenciones(v_datos, v_ok, v_msj, v_cod, v_lote);
        IF NOT v_ok THEN notificacion := v_msj; RETURN; END IF;
        SELECT min(id_intencion) INTO v_id FROM misas.intenciones WHERE id_lote = v_lote;
      ELSE
        v_por := extensiones.pgp_sym_decrypt(s.intencion_cif, parroquia.f_clave_interna(v_p, s.version_clave));
        v_datos := jsonb_build_object('transaccion', 'REGISTRAR_INTENCION', 'id_misa', v_misa, 'tipo', s.tipo_intencion,
                 'nombres', left(v_por || COALESCE(' — ' || s.detalle, ''), 700), 'cantidad', 1, 'solicitante', v_nombre, 'celular', s.telefono, 'pagado', false)::text;
        CALL misas.p_gestion_intencion(v_datos, v_ok, v_msj, v_cod, v_id);
        IF NOT v_ok THEN notificacion := v_msj; RETURN; END IF;
      END IF;
      UPDATE web.solicitudes SET estado = v_sig, transaccion = 'ATENDER_SOLICITUD', id_misa = v_misa, id_intencion = v_id, id_lote = v_lote,
             nota = COALESCE(v_nota, CASE WHEN jsonb_array_length(COALESCE(v_grupos, '[]'::jsonb)) > 1 THEN 'Intenciones anotadas en la misa' ELSE 'Intención anotada en la misa' END),
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_solicitud = s.id_solicitud;
      datoadicional := v_id; correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN jsonb_array_length(COALESCE(v_grupos, '[]'::jsonb)) > 1
                           THEN CASE WHEN s.id_misa IS NULL THEN 'Misa particular programada e intenciones anotadas' ELSE format('%s intenciones anotadas en la misa', jsonb_array_length(v_grupos)) END
                           ELSE CASE WHEN s.id_misa IS NULL THEN 'Misa particular programada e intención anotada' ELSE 'Intención anotada en la misa' END END;
    END $procedure$;

    -- ================================================================ bandeja de pedidos
    -- Cada pedido trae sus grupos y, ya anotado, las intenciones de su lote para cobrarlas con un solo recibo.
    ${parche(F.extra, [[
      `'id_intencion', s.id_intencion,`,
      `'id_intencion', s.id_intencion,
                              'grupos', CASE WHEN s.intenciones_cif IS NOT NULL THEN (SELECT jsonb_agg(g.x || jsonb_build_object('tipo_nombre', ${nombreClas("(g.x ->> 'tipo')::integer")}) ORDER BY g.k)
                                          FROM jsonb_array_elements(extensiones.pgp_sym_decrypt(s.intenciones_cif, parroquia.f_clave_interna(s.id_parroquia, s.version_clave))::jsonb) WITH ORDINALITY g(x, k)) END,
                              'intenciones_ids', CASE WHEN s.id_lote IS NOT NULL THEN (SELECT jsonb_agg(i.id_intencion ORDER BY i.id_intencion) FROM misas.intenciones i WHERE i.id_lote = s.id_lote) END,`,
    ]])}

    UPDATE empresa.ayuda_articulos SET resumen = ${q(AYUDA.r.trim())}, contenido = ${q(AYUDA.c.trim())}
     WHERE titulo = ${q(AYUDA.t)} AND id_creado_por IS NULL AND id_modificado_por IS NULL;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DO $$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    ALTER TABLE web.solicitudes DROP COLUMN intenciones_cif, DROP COLUMN id_lote;
  `);
};
