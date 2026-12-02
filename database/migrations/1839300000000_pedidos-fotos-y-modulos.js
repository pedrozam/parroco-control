// Ajustes de la página web, del menú y del clero (pedido del 2026-12-01).
//
// Página web (módulo WEB):
// - Pedidos de sacramento: todos los sacramentos aparecen en la configuración; el párroco habilita cada uno y fija con
//   cuántos días de anticipación mínima y máxima se puede pedir. El feligrés elige templo o capilla, fecha y hora (o
//   domicilio, en los sacramentos que lo admiten).
// - Pedidos de intención: en una misa ya programada o, si la parroquia lo permite, en una misa particular a otra hora.
//   Se anota el tipo de intención, por quién se ofrece y el tiempo u ocasión (por ejemplo, «1 año de su fallecimiento»).
//   La ofrenda se paga por QR (con el número de operación y, si quiere, la foto del comprobante) o en la oficina; en ese
//   caso el horario queda reservado hasta que la secretaría registra la intención y la cobra.
// - Ocupado: la página no deja enviar un pedido para una hora en que el templo tiene misa, un sacramento programado u
//   otro pedido por confirmar, ni una intención en una misa particular que ya tiene la suya. Un sacramento del mismo tipo
//   a la misma hora sí se acepta (bautizos en grupo).
// - Fotos de la parroquia (hasta 12, la portada sale al azar en cada visita) y galerías de eventos (hasta 40 fotos), que
//   se publican desde hoy o una fecha futura hasta una fecha obligatoria de un año como máximo. Treinta días después de
//   terminar o de retirarse, sus fotos se borran del disco.
//
// Menú: cada usuario elige sus accesos de la barra inferior por módulo (grupo del menú).
//
// Clero: al activar un perfil de párroco, vicario o diácono en una parroquia, la persona queda en su clero (se vincula a
// un registro propio con el mismo nombre o se crea uno). Desde el clero se le puede dar acceso al sistema.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, web, misas, sacramentos, contabilidad, parroquia, empresa, pastoral, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const PGP = `cipher-algo=aes256, s2k-mode=1`;
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const acciones = (tabla, estado) => `(SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('${tabla}', ${estado}) a)`;
const nombreClas = (col) => `(SELECT c.nombre FROM parametricas.par_clasificador c WHERE c.id_clasificador = ${col})`;
const descifrar = (col, ver = 's.version_clave') => `CASE WHEN ${col} IS NOT NULL THEN extensiones.pgp_sym_decrypt(${col}, parroquia.f_clave_interna(s.id_parroquia, ${ver})) END`;
const DE_SACRAMENTO = `SELECT h.id_clasificador AS id, h.nombre, h.orden, COALESCE((h.atributos ->> 'a_domicilio')::boolean, false) AS a_domicilio
                         FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                        WHERE g.codigo = 'TIPO_SACRAMENTO' AND g.id_padre IS NULL AND h.estado = 'ACTIVO'`;
// Bloque que lee la definición vigente, aplica los reemplazos (cada uno debe existir) y la vuelve a crear.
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
// El cobro sugiere el medio con que pagó el fiel: los medios llevan su código.
const PARCHES = [
  ['cobros.f_parametros()', [["jsonb_build_object('id', c.id, 'nombre', c.nombre, 'requiere_referencia'", "jsonb_build_object('id', c.id, 'codigo', c.codigo, 'nombre', c.nombre, 'requiere_referencia'"]]],
];
const LIMITE_FOTOS = 12;
const LIMITE_GALERIA = 40;

const TABLAS = {
  GALERIAS_WEB: ['galerias', 'Galerías de fotos de la página parroquial', [['INICIAL', 'Inicio del registro', 'neutro'], ['PUBLICADA', 'Publicada', 'exito'], ['RETIRADA', 'Retirada', 'neutro']], [
    ['CREAR_GALERIA', 'Nueva galería', 'photo_library', [['INICIAL', 'PUBLICADA']], ['WEB_AVISOS']],
    ['EDITAR_GALERIA', 'Editar', 'edit', [['PUBLICADA', 'PUBLICADA']], ['WEB_AVISOS']],
    ['RETIRAR_GALERIA', 'Retirar', 'block', [['PUBLICADA', 'RETIRADA']], ['WEB_AVISOS']]]],
};
const flujo = () => Object.entries(TABLAS).map(([tabla, [nombre, desc, estados, trs]]) => `
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion, modulo_comercial) VALUES (${q(tabla)}, 'WEB', 'web', ${q(nombre)}, ${q(desc)}, 'WEB');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ${estados.map(([e, d, t], i) => `(${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i})`).join(', ')};
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ${trs.map(([t, d, i], k) => `(${q(tabla)}, ${q(t)}, ${q(d)}, ${q(i)}, ${k + 1})`).join(', ')};
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ${trs.flatMap(([t, , , pasos]) => pasos.map(([a, b]) => `(${q(tabla)}, ${q(a)}, ${q(t)}, ${q(b)})`)).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ${trs.flatMap(([t, , , , roles]) => roles.map((r) => `(${q(r)}, ${q(tabla)}, ${q(t)})`)).join(', ')};`).join('\n');

// Versión anterior del recifrado de las solicitudes (para revertir).
const RECIFRAR = (extra) => `
    CREATE OR REPLACE FUNCTION web.f_solicitudes_recifrar(p_id_parroquia integer, p_version_origen integer, p_version_destino integer, p_limite integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_n integer;
    BEGIN
      WITH lote AS (SELECT id_solicitud FROM web.solicitudes WHERE id_parroquia = p_id_parroquia AND version_clave = p_version_origen LIMIT p_limite FOR UPDATE)
      UPDATE web.solicitudes x SET version_clave = p_version_destino,
             nombre_cif = parroquia.f_recifrar_valor(p_id_parroquia, x.nombre_cif, p_version_origen, p_version_destino)${extra}
        FROM lote WHERE x.id_solicitud = lote.id_solicitud;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      RETURN v_n;
    END $$;
    REVOKE ALL ON FUNCTION web.f_solicitudes_recifrar(integer, integer, integer, integer) FROM PUBLIC, pc_app;`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    -- ================================================================ pedidos: configuración
    CREATE TABLE web.sacramentos_pedido (
      id_parroquia integer NOT NULL REFERENCES web.paginas (id_parroquia),
      sacramento integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      habilitado boolean NOT NULL DEFAULT false,
      dias_min integer NOT NULL DEFAULT 7 CHECK (dias_min BETWEEN 0 AND 365),
      dias_max integer NOT NULL DEFAULT 365 CHECK (dias_max BETWEEN 1 AND 730),
      PRIMARY KEY (id_parroquia, sacramento),
      CHECK (dias_max > dias_min)
    );
    -- Lo que ya estaba configurado: los cuatro sacramentos de antes con el rango general de la página.
    INSERT INTO web.sacramentos_pedido (id_parroquia, sacramento, habilitado, dias_min, dias_max)
    SELECT w.id_parroquia, s.id, COALESCE((h.atributos ->> 'solicitud_web')::boolean, false), w.sol_dias_min, w.sol_dias_max
      FROM web.paginas w CROSS JOIN (${DE_SACRAMENTO}) s JOIN parametricas.par_clasificador h ON h.id_clasificador = s.id;

    ALTER TABLE web.paginas
      ADD COLUMN intenciones boolean NOT NULL DEFAULT false,
      ADD COLUMN int_dias_min integer NOT NULL DEFAULT 1 CHECK (int_dias_min BETWEEN 0 AND 365),
      ADD COLUMN int_dias_max integer NOT NULL DEFAULT 90 CHECK (int_dias_max BETWEEN 1 AND 730),
      ADD COLUMN int_no_programadas boolean NOT NULL DEFAULT true,
      ADD COLUMN id_cuenta_ofrenda integer REFERENCES contabilidad.cuentas (id_cuenta),
      ADD CONSTRAINT ck_paginas_int_dias CHECK (int_dias_max > int_dias_min);

    -- ================================================================ pedidos: datos nuevos
    ALTER TABLE web.solicitudes
      ALTER COLUMN sacramento DROP NOT NULL,
      ADD COLUMN clase varchar(12) NOT NULL DEFAULT 'SACRAMENTO' CHECK (clase IN ('SACRAMENTO', 'INTENCION')),
      ADD COLUMN codigo uuid UNIQUE,
      ADD COLUMN id_templo integer REFERENCES parroquia.templos (id_templo),
      ADD COLUMN hora time,
      ADD COLUMN a_domicilio boolean NOT NULL DEFAULT false,
      ADD COLUMN direccion varchar(300),
      ADD COLUMN id_misa integer REFERENCES misas.misas (id_misa),
      ADD COLUMN tipo_intencion integer REFERENCES parametricas.par_clasificador (id_clasificador),
      ADD COLUMN intencion_cif bytea,
      ADD COLUMN detalle varchar(200),
      ADD COLUMN pago varchar(10) CHECK (pago IN ('QR', 'OFICINA')),
      ADD COLUMN ofrenda numeric(10, 2),
      ADD COLUMN referencia varchar(80),
      ADD COLUMN comprobante_archivo varchar(80),
      ADD COLUMN comprobante_tipo varchar(40),
      ADD COLUMN id_intencion integer REFERENCES misas.intenciones (id_intencion),
      ADD CONSTRAINT ck_solicitud_clase CHECK ((clase = 'SACRAMENTO' AND sacramento IS NOT NULL)
                                               OR (clase = 'INTENCION' AND tipo_intencion IS NOT NULL AND intencion_cif IS NOT NULL AND pago IS NOT NULL));
    CREATE INDEX ix_solicitudes_templo ON web.solicitudes (id_templo, fecha_deseada) WHERE estado = 'NUEVA';
    ${RECIFRAR(`,
             intencion_cif = parroquia.f_recifrar_valor(p_id_parroquia, x.intencion_cif, p_version_origen, p_version_destino)`)}

    -- ================================================================ fotos y galerías
    CREATE TABLE web.galerias (
      id_galeria integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      titulo varchar(160) NOT NULL,
      descripcion varchar(1000),
      fecha_evento date,
      desde date NOT NULL,
      hasta date NOT NULL,
      fotos_borradas boolean NOT NULL DEFAULT false,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz,
      CHECK (hasta >= desde AND hasta <= desde + 366)
    );
    CREATE INDEX ix_galerias_parroquia ON web.galerias (id_parroquia, hasta);

    CREATE TABLE web.fotos (
      id_foto integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      id_galeria integer REFERENCES web.galerias (id_galeria),
      archivo varchar(80) NOT NULL,
      tipo varchar(40) NOT NULL,
      descripcion varchar(200),
      orden integer NOT NULL DEFAULT 0,
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX ix_fotos_parroquia ON web.fotos (id_parroquia, id_galeria);

    REVOKE ALL ON web.sacramentos_pedido, web.galerias, web.fotos FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON web.galerias FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_galeria');
    ${flujo()}

    -- ================================================================ disponibilidad
    -- Ofrenda de una intención según el arancel de la parroquia (sin contexto: la usa la página pública).
    CREATE FUNCTION web.f_ofrenda_publica(p_parroquia integer, p_tipo integer, p_tipo_misa integer) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT a.monto FROM parametricas.par_clasificador ti
        JOIN parametricas.par_clasificador tm ON tm.id_clasificador = p_tipo_misa
        JOIN parametricas.par_clasificador c ON c.codigo = ti.atributos ->> CASE WHEN COALESCE((tm.atributos ->> 'varias_intenciones')::boolean, false) THEN 'concepto_comunitaria' ELSE 'concepto_particular' END
        JOIN parametricas.par_clasificador g ON g.id_clasificador = c.id_padre AND g.codigo = 'CONCEPTO_ARANCEL' AND g.id_padre IS NULL
        JOIN parroquia.aranceles a ON a.concepto = c.id_clasificador AND a.id_parroquia = p_parroquia
       WHERE ti.id_clasificador = p_tipo LIMIT 1
    $$;

    -- Motivo por el que el templo está ocupado a esa hora, o NULL. Un sacramento del mismo tipo a la misma hora no choca.
    CREATE FUNCTION web.f_motivo_ocupado(p_parroquia integer, p_templo integer, p_fecha date, p_hora time, p_sacramento integer, p_excluir integer DEFAULT NULL) RETURNS text
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_dur integer := COALESCE(misas.f_parametro(p_parroquia, 'MISA_DURACION_MINUTOS'), 60);
      v_ini timestamp := p_fecha + p_hora;
      v_fin timestamp := p_fecha + p_hora + make_interval(mins => COALESCE(misas.f_parametro(p_parroquia, 'MISA_DURACION_MINUTOS'), 60));
      r record;
    BEGIN
      SELECT m.hora INTO r FROM misas.misas m
       WHERE m.id_templo = p_templo AND m.estado IN ('PROGRAMADA', 'CELEBRADA') AND NOT m.fuera_templo AND m.fecha BETWEEN p_fecha - 1 AND p_fecha + 1
         AND m.fecha + m.hora < v_fin AND m.fecha + m.hora + make_interval(mins => m.duracion_min) > v_ini ORDER BY m.fecha, m.hora LIMIT 1;
      IF FOUND THEN RETURN format('A esa hora el templo tiene misa (%s)', to_char(r.hora, 'HH24:MI')); END IF;
      SELECT s.hora, c.nombre INTO r FROM sacramentos.sacramentos s JOIN parametricas.par_clasificador c ON c.id_clasificador = s.tipo
       WHERE s.id_templo = p_templo AND s.estado = 'PROGRAMADO' AND NOT s.a_domicilio AND s.id_misa IS NULL AND s.fecha_programada = p_fecha AND s.hora IS NOT NULL
         AND NOT (p_sacramento IS NOT NULL AND s.tipo = p_sacramento AND s.hora = p_hora)
         AND s.fecha_programada + s.hora < v_fin AND s.fecha_programada + s.hora + make_interval(mins => COALESCE(s.duracion_min, v_dur)) > v_ini ORDER BY s.hora LIMIT 1;
      IF FOUND THEN RETURN format('A esa hora el templo está ocupado: %s a las %s', lower(r.nombre), to_char(r.hora, 'HH24:MI')); END IF;
      SELECT x.hora INTO r FROM web.solicitudes x
       WHERE x.id_parroquia = p_parroquia AND x.id_templo = p_templo AND x.estado = 'NUEVA' AND x.fecha_deseada = p_fecha AND x.hora IS NOT NULL
         AND NOT x.a_domicilio AND x.id_misa IS NULL AND x.id_solicitud IS DISTINCT FROM p_excluir
         AND NOT (p_sacramento IS NOT NULL AND x.clase = 'SACRAMENTO' AND x.sacramento = p_sacramento AND x.hora = p_hora)
         AND x.fecha_deseada + x.hora < v_fin AND x.fecha_deseada + x.hora + make_interval(mins => v_dur) > v_ini ORDER BY x.hora LIMIT 1;
      IF FOUND THEN RETURN format('Las %s ya las pidió otra persona y la parroquia lo está confirmando', to_char(r.hora, 'HH24:MI')); END IF;
      RETURN NULL;
    END $$;

    -- Motivo por el que una misa programada no recibe más intenciones, o NULL.
    CREATE FUNCTION web.f_misa_sin_lugar(p_misa integer, p_excluir integer DEFAULT NULL) RETURNS text
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      m record;
    BEGIN
      SELECT x.estado, x.fecha, x.hora, COALESCE((tm.atributos ->> 'varias_intenciones')::boolean, false) AS comunitaria INTO m
        FROM misas.misas x JOIN parametricas.par_clasificador tm ON tm.id_clasificador = x.tipo_misa WHERE x.id_misa = p_misa;
      IF NOT FOUND OR m.estado <> 'PROGRAMADA' THEN RETURN 'Esa misa ya no está programada'; END IF;
      IF m.fecha + m.hora <= localtimestamp THEN RETURN 'Esa misa ya pasó'; END IF;
      IF NOT m.comunitaria AND (EXISTS (SELECT 1 FROM misas.intenciones i WHERE i.id_misa = p_misa AND i.estado = 'REGISTRADA')
                                OR EXISTS (SELECT 1 FROM web.solicitudes s WHERE s.id_misa = p_misa AND s.estado = 'NUEVA' AND s.id_solicitud IS DISTINCT FROM p_excluir)) THEN
        RETURN 'Esa misa particular ya tiene su intención';
      END IF;
      RETURN NULL;
    END $$;

    -- Para la página: misas de ese templo ese día, horas ocupadas y, si se indica, si la hora o la misa elegida están libres.
    CREATE FUNCTION web.f_disponibilidad(p_slug varchar, p_json jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      w web.paginas%ROWTYPE;
      j jsonb := COALESCE(p_json, '{}'::jsonb);
      v_templo integer := NULLIF(j ->> 'id_templo', '')::integer;
      v_sac integer := NULLIF(j ->> 'sacramento', '')::integer;
      v_misa integer := NULLIF(j ->> 'id_misa', '')::integer;
      v_fecha date;
      v_hora time;
      v_dur integer;
      v_motivo text;
    BEGIN
      SELECT * INTO w FROM web.paginas WHERE slug = lower(p_slug);
      IF w.id_parroquia IS NULL OR NOT pastoral.f_tiene_modulo(w.id_parroquia, 'WEB') THEN RETURN NULL; END IF;
      BEGIN
        v_fecha := (j ->> 'fecha')::date; v_hora := NULLIF(j ->> 'hora', '')::time;
      EXCEPTION WHEN OTHERS THEN RETURN jsonb_build_object('mensaje', 'Revise la fecha y la hora');
      END;
      IF v_fecha IS NULL OR NOT EXISTS (SELECT 1 FROM parroquia.templos t WHERE t.id_templo = v_templo AND t.id_parroquia = w.id_parroquia AND t.estado = 'ACTIVO') THEN
        RETURN jsonb_build_object('mensaje', 'Elija el templo y la fecha');
      END IF;
      v_dur := COALESCE(misas.f_parametro(w.id_parroquia, 'MISA_DURACION_MINUTOS'), 60);
      IF v_misa IS NOT NULL THEN
        v_motivo := CASE WHEN NOT EXISTS (SELECT 1 FROM misas.misas m WHERE m.id_misa = v_misa AND m.id_templo = v_templo AND m.fecha = v_fecha) THEN 'Elija una misa de la lista'
                         ELSE web.f_misa_sin_lugar(v_misa) END;
      ELSIF v_hora IS NOT NULL THEN
        v_motivo := CASE WHEN v_fecha + v_hora <= localtimestamp THEN 'Esa hora ya pasó' ELSE web.f_motivo_ocupado(w.id_parroquia, v_templo, v_fecha, v_hora, v_sac) END;
      END IF;
      RETURN jsonb_build_object(
        'misas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', m.id_misa, 'hora', to_char(m.hora, 'HH24:MI'), 'tipo', tm.nombre, 'tipo_misa', m.tipo_misa,
                                                                'comunitaria', COALESCE((tm.atributos ->> 'varias_intenciones')::boolean, false),
                                                                'descripcion', m.descripcion, 'motivo', web.f_misa_sin_lugar(m.id_misa)) ORDER BY m.hora), '[]'::jsonb)
                    FROM misas.misas m JOIN parametricas.par_clasificador tm ON tm.id_clasificador = m.tipo_misa
                   WHERE m.id_templo = v_templo AND m.fecha = v_fecha AND m.estado = 'PROGRAMADA' AND NOT m.fuera_templo),
        'ocupado', (SELECT COALESCE(jsonb_agg(jsonb_build_object('desde', to_char(o.desde, 'HH24:MI'), 'hasta', to_char(o.hasta, 'HH24:MI'), 'que', o.que) ORDER BY o.desde), '[]'::jsonb) FROM (
                      SELECT m.hora AS desde, (m.hora + make_interval(mins => m.duracion_min))::time AS hasta, 'Misa' AS que FROM misas.misas m
                       WHERE m.id_templo = v_templo AND m.fecha = v_fecha AND m.estado IN ('PROGRAMADA', 'CELEBRADA') AND NOT m.fuera_templo
                      UNION ALL
                      SELECT s.hora, (s.hora + make_interval(mins => COALESCE(s.duracion_min, v_dur)))::time, c.nombre FROM sacramentos.sacramentos s
                        JOIN parametricas.par_clasificador c ON c.id_clasificador = s.tipo
                       WHERE s.id_templo = v_templo AND s.fecha_programada = v_fecha AND s.estado = 'PROGRAMADO' AND s.hora IS NOT NULL AND NOT s.a_domicilio AND s.id_misa IS NULL
                      UNION ALL
                      SELECT x.hora, (x.hora + make_interval(mins => v_dur))::time, 'Pedido por confirmar' FROM web.solicitudes x
                       WHERE x.id_parroquia = w.id_parroquia AND x.id_templo = v_templo AND x.fecha_deseada = v_fecha AND x.estado = 'NUEVA' AND x.hora IS NOT NULL
                         AND NOT x.a_domicilio AND x.id_misa IS NULL) o),
        'verificacion', CASE WHEN v_misa IS NOT NULL OR v_hora IS NOT NULL THEN jsonb_build_object('libre', v_motivo IS NULL, 'motivo', v_motivo) END);
    END $$;

    -- ================================================================ página pública: lo nuevo
    CREATE FUNCTION web.f_pagina_publica_extra(p_slug varchar) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      w web.paginas%ROWTYPE;
      v_hoy date := current_date;
      v_comunitaria integer := (SELECT h.id_clasificador FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                                 WHERE g.codigo = 'TIPO_MISA' AND g.id_padre IS NULL AND h.codigo = 'COMUNITARIA');
      v_particular integer := (SELECT h.id_clasificador FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                                WHERE g.codigo = 'TIPO_MISA' AND g.id_padre IS NULL AND h.codigo = 'PARTICULAR');
      v_qr boolean;
    BEGIN
      SELECT * INTO w FROM web.paginas WHERE slug = lower(p_slug);
      IF w.id_parroquia IS NULL OR NOT EXISTS (SELECT 1 FROM parroquia.parroquias WHERE id_parroquia = w.id_parroquia AND estado = 'ACTIVA')
         OR NOT pastoral.f_tiene_modulo(w.id_parroquia, 'WEB') THEN
        RETURN jsonb_build_object('fotos', '[]'::jsonb, 'galerias', '[]'::jsonb, 'pedidos', NULL);
      END IF;
      v_qr := EXISTS (SELECT 1 FROM contabilidad.cuentas c WHERE c.id_cuenta = w.id_cuenta_ofrenda AND c.estado = 'ACTIVA' AND c.qr_archivo IS NOT NULL);
      RETURN jsonb_build_object(
        'fotos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', f.id_foto, 'descripcion', f.descripcion) ORDER BY f.orden, f.id_foto), '[]'::jsonb)
                    FROM web.fotos f WHERE f.id_parroquia = w.id_parroquia AND f.id_galeria IS NULL),
        'galerias', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.id_galeria, 'titulo', g.titulo, 'descripcion', g.descripcion, 'fecha_evento', g.fecha_evento,
                       'fotos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', f.id_foto, 'descripcion', f.descripcion) ORDER BY f.orden, f.id_foto), '[]'::jsonb)
                                   FROM web.fotos f WHERE f.id_galeria = g.id_galeria)) ORDER BY g.fecha_evento DESC NULLS LAST, g.desde DESC, g.id_galeria DESC), '[]'::jsonb)
                       FROM web.galerias g WHERE g.id_parroquia = w.id_parroquia AND g.estado = 'PUBLICADA' AND v_hoy BETWEEN g.desde AND g.hasta
                        AND EXISTS (SELECT 1 FROM web.fotos f WHERE f.id_galeria = g.id_galeria)),
        'pedidos', jsonb_build_object(
          'templos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id_templo, 'nombre', t.nombre, 'descripcion', t.direccion) ORDER BY t.principal DESC, t.nombre), '[]'::jsonb)
                        FROM parroquia.templos t WHERE t.id_parroquia = w.id_parroquia AND t.estado = 'ACTIVO'),
          'sacramentos', CASE WHEN w.solicitudes THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', s.id, 'nombre', s.nombre, 'a_domicilio', s.a_domicilio,
                                'desde', v_hoy + c.dias_min, 'hasta', v_hoy + c.dias_max) ORDER BY s.orden), '[]'::jsonb)
                           FROM (${DE_SACRAMENTO}) s JOIN web.sacramentos_pedido c ON c.sacramento = s.id AND c.id_parroquia = w.id_parroquia AND c.habilitado) ELSE '[]'::jsonb END,
          'intenciones', CASE WHEN w.intenciones THEN jsonb_build_object('desde', v_hoy + w.int_dias_min, 'hasta', v_hoy + w.int_dias_max,
                           'no_programadas', w.int_no_programadas, 'tipo_particular', v_particular, 'qr', v_qr,
                           'cuenta', CASE WHEN v_qr THEN (SELECT jsonb_build_object('nombre', c.nombre, 'banco', c.banco, 'numero', c.numero) FROM contabilidad.cuentas c WHERE c.id_cuenta = w.id_cuenta_ofrenda) END,
                           'tipos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', h.id_clasificador, 'nombre', h.nombre,
                                        'comunitaria', h.atributos ? 'concepto_comunitaria', 'particular', h.atributos ? 'concepto_particular',
                                        'monto_comunitaria', web.f_ofrenda_publica(w.id_parroquia, h.id_clasificador, v_comunitaria),
                                        'monto_particular', web.f_ofrenda_publica(w.id_parroquia, h.id_clasificador, v_particular)) ORDER BY h.orden), '[]'::jsonb)
                                       FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                                      WHERE g.codigo = 'TIPO_INTENCION' AND g.id_padre IS NULL AND h.estado = 'ACTIVO')) END));
    END $$;

    -- Foto de la parroquia o de una galería que se está mostrando.
    CREATE FUNCTION web.f_foto_publica(p_slug varchar, p_foto integer) RETURNS TABLE (archivo varchar, tipo varchar, id_parroquia integer)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT f.archivo, f.tipo, f.id_parroquia FROM web.paginas w
        JOIN parroquia.parroquias p ON p.id_parroquia = w.id_parroquia AND p.estado = 'ACTIVA'
        JOIN web.fotos f ON f.id_parroquia = w.id_parroquia AND f.id_foto = p_foto
        LEFT JOIN web.galerias g ON g.id_galeria = f.id_galeria
       WHERE w.slug = lower(p_slug) AND pastoral.f_tiene_modulo(w.id_parroquia, 'WEB')
         AND (f.id_galeria IS NULL OR (g.estado = 'PUBLICADA' AND current_date BETWEEN g.desde AND g.hasta))
    $$;

    -- QR de la cuenta para las ofrendas de intenciones.
    CREATE FUNCTION web.f_qr_ofrenda(p_slug varchar) RETURNS TABLE (archivo varchar, tipo varchar, id_parroquia integer)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.qr_archivo, c.qr_tipo, c.id_parroquia FROM web.paginas w
        JOIN parroquia.parroquias p ON p.id_parroquia = w.id_parroquia AND p.estado = 'ACTIVA'
        JOIN contabilidad.cuentas c ON c.id_cuenta = w.id_cuenta_ofrenda AND c.estado = 'ACTIVA' AND c.qr_archivo IS NOT NULL
       WHERE w.slug = lower(p_slug) AND w.intenciones AND pastoral.f_tiene_modulo(w.id_parroquia, 'WEB')
    $$;

    -- ================================================================ envío de un pedido
    -- Necesita la clave maestra en la transacción para cifrar los nombres.
    CREATE FUNCTION web.f_enviar_pedido(p_slug varchar, p_json jsonb, p_ip inet) RETURNS jsonb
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
      v_tipo integer := NULLIF(j ->> 'tipo_intencion', '')::integer;
      v_por text := NULLIF(btrim(COALESCE(j ->> 'intencion', '')), '');
      v_detalle text := NULLIF(btrim(COALESCE(j ->> 'detalle', '')), '');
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
        IF NOT EXISTS (SELECT 1 FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                        WHERE g.codigo = 'TIPO_INTENCION' AND g.id_padre IS NULL AND h.estado = 'ACTIVO' AND h.id_clasificador = v_tipo
                          AND h.atributos ? CASE WHEN (SELECT COALESCE((atributos ->> 'varias_intenciones')::boolean, false) FROM parametricas.par_clasificador WHERE id_clasificador = v_tipo_misa)
                                                 THEN 'concepto_comunitaria' ELSE 'concepto_particular' END) THEN
          RETURN jsonb_build_object('correcto', false, 'mensaje', 'Elija un tipo de intención que corresponda a esa misa');
        END IF;
        IF length(COALESCE(v_por, '')) NOT BETWEEN 3 AND 500 THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Indique el nombre completo de por quién se ofrece la misa'); END IF;
        IF length(COALESCE(v_detalle, '')) > 200 THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'El tiempo u ocasión puede tener hasta 200 letras'); END IF;
        IF v_pago NOT IN ('QR', 'OFICINA') OR v_pago IS NULL THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Elija cómo pagará la ofrenda'); END IF;
        IF v_pago = 'QR' AND NOT EXISTS (SELECT 1 FROM contabilidad.cuentas c WHERE c.id_cuenta = w.id_cuenta_ofrenda AND c.estado = 'ACTIVA' AND c.qr_archivo IS NOT NULL) THEN
          RETURN jsonb_build_object('correcto', false, 'mensaje', 'La parroquia no recibe ofrendas por QR: elija pagar en la oficina');
        END IF;
        IF v_pago = 'QR' AND length(COALESCE(v_ref, '')) NOT BETWEEN 3 AND 80 THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Indique el número de operación del pago por QR'); END IF;
        IF v_pago = 'OFICINA' THEN v_ref := NULL; END IF;
        v_ofrenda := web.f_ofrenda_publica(p.id_parroquia, v_tipo, v_tipo_misa);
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
                                   clase, codigo, id_templo, hora, a_domicilio, direccion, id_misa, tipo_intencion, intencion_cif, detalle, pago, ofrenda, referencia)
      VALUES (p.id_parroquia, v_version, extensiones.pgp_sym_encrypt(v_nombre, v_clave, '${PGP}'), v_tel, v_correo,
              CASE WHEN v_clase = 'SACRAMENTO' THEN v_sac END, v_fecha, v_msj, p_ip, 'NUEVA', 'ENVIAR_SOLICITUD',
              v_clase, v_codigo, v_templo, v_hora, v_domicilio, v_direccion, v_misa,
              CASE WHEN v_clase = 'INTENCION' THEN v_tipo END,
              CASE WHEN v_clase = 'INTENCION' THEN extensiones.pgp_sym_encrypt(v_por, v_clave, '${PGP}') END,
              CASE WHEN v_clase = 'INTENCION' THEN v_detalle END, CASE WHEN v_clase = 'INTENCION' THEN v_pago END, v_ofrenda, v_ref)
      RETURNING id_solicitud INTO v_id;
      RETURN jsonb_build_object('correcto', true, 'codigo', v_codigo,
        'mensaje', CASE WHEN v_clase = 'INTENCION' AND v_pago = 'OFICINA' THEN 'Recibimos su pedido y la hora queda reservada. Pase por la oficina parroquial a pagar la ofrenda.'
                        WHEN v_clase = 'INTENCION' THEN 'Recibimos su pedido. La parroquia verificará el pago y anotará la intención.'
                        ELSE 'Recibimos su pedido. La parroquia se comunicará con usted.' END,
        'aviso', jsonb_build_object('id', v_id, 'parroquia', p.nombre, 'correo_parroquia', p.correo, 'nombre', v_nombre, 'telefono', v_tel, 'correo', v_correo,
                                    'sacramento', CASE WHEN v_clase = 'INTENCION' THEN 'una intención de misa (' || lower(${nombreClas('v_tipo')}) || ')' ELSE ${nombreClas('v_sac')} END,
                                    'fecha', to_char(v_fecha, 'DD/MM/YYYY') || ' a las ' || to_char(v_hora, 'HH24:MI') || COALESCE(' en ' || v_templo_nombre, ' a domicilio'),
                                    'mensaje', concat_ws(E'\n', CASE WHEN v_clase = 'INTENCION' THEN 'Por: ' || v_por || COALESCE(' (' || v_detalle || ')', '') END,
                                                         CASE v_pago WHEN 'QR' THEN 'Pagó por QR, operación ' || v_ref WHEN 'OFICINA' THEN 'Pagará en la oficina' END, v_msj)));
    END $$;

    -- Foto del comprobante del pago por QR: una sola vez y dentro de la hora del envío.
    CREATE FUNCTION web.f_comprobante_pedido(p_slug varchar, p_codigo uuid, p_archivo varchar, p_tipo varchar) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      s web.solicitudes%ROWTYPE;
    BEGIN
      SELECT x.* INTO s FROM web.solicitudes x JOIN web.paginas w ON w.id_parroquia = x.id_parroquia AND w.slug = lower(p_slug)
       WHERE x.codigo = p_codigo FOR UPDATE OF x;
      IF s.id_solicitud IS NULL OR s.pago IS DISTINCT FROM 'QR' OR s.estado <> 'NUEVA' OR s.comprobante_archivo IS NOT NULL OR s.fecha_creado < now() - interval '1 hour' THEN
        RETURN jsonb_build_object('error', 'Ya no se puede subir el comprobante de este pedido');
      END IF;
      UPDATE web.solicitudes SET comprobante_archivo = p_archivo, comprobante_tipo = p_tipo WHERE id_solicitud = s.id_solicitud;
      RETURN jsonb_build_object('id_parroquia', s.id_parroquia);
    END $$;

    CREATE FUNCTION web.f_comprobante_ver(p_id integer) RETURNS TABLE (archivo varchar, tipo varchar, id_parroquia integer)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT s.comprobante_archivo, s.comprobante_tipo, s.id_parroquia FROM web.solicitudes s
       WHERE s.id_solicitud = p_id AND s.id_parroquia = workflow.f_ctx_parroquia() AND s.comprobante_archivo IS NOT NULL AND workflow.f_tiene_rol('WEB_AVISOS')
    $$;

    -- ================================================================ administración
    CREATE FUNCTION web.f_pagina_extra() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_p integer := workflow.f_ctx_parroquia();
      v_ges boolean := workflow.f_tiene_rol('WEB_GESTION');
      v_avi boolean := workflow.f_tiene_rol('WEB_AVISOS');
      v_mod boolean := empresa.f_modulo_habilitado('WEB');
      w web.paginas%ROWTYPE;
    BEGIN
      IF v_p IS NULL OR NOT (v_ges OR v_avi) THEN RETURN NULL; END IF;
      SELECT * INTO w FROM web.paginas WHERE id_parroquia = v_p;
      RETURN jsonb_build_object(
        'limites', jsonb_build_object('fotos', ${LIMITE_FOTOS}, 'galeria', ${LIMITE_GALERIA}),
        'pedidos_config', jsonb_build_object('solicitudes', w.solicitudes, 'intenciones', w.intenciones, 'int_dias_min', w.int_dias_min, 'int_dias_max', w.int_dias_max,
            'int_no_programadas', w.int_no_programadas, 'id_cuenta_ofrenda', w.id_cuenta_ofrenda,
            'sacramentos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', s.id, 'nombre', s.nombre, 'a_domicilio', s.a_domicilio, 'habilitado', COALESCE(c.habilitado, false),
                                                                         'dias_min', COALESCE(c.dias_min, 7), 'dias_max', COALESCE(c.dias_max, 365)) ORDER BY s.orden), '[]'::jsonb)
                              FROM (${DE_SACRAMENTO}) s LEFT JOIN web.sacramentos_pedido c ON c.sacramento = s.id AND c.id_parroquia = v_p)),
        'fotos', CASE WHEN v_mod THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', f.id_foto, 'descripcion', f.descripcion) ORDER BY f.orden, f.id_foto), '[]'::jsonb)
                   FROM web.fotos f WHERE f.id_parroquia = v_p AND f.id_galeria IS NULL) ELSE '[]'::jsonb END,
        'galerias', CASE WHEN v_mod AND v_avi THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.id_galeria, 'titulo', g.titulo, 'descripcion', g.descripcion,
                       'fecha_evento', g.fecha_evento, 'desde', g.desde, 'hasta', g.hasta, 'fotos_borradas', g.fotos_borradas,
                       'vigente', g.estado = 'PUBLICADA' AND current_date BETWEEN g.desde AND g.hasta, 'vencido', g.hasta < current_date,
                       'estado', g.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono, 'acciones', ${acciones('GALERIAS_WEB', 'g.estado')},
                       'fotos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', f.id_foto, 'descripcion', f.descripcion) ORDER BY f.orden, f.id_foto), '[]'::jsonb)
                                   FROM web.fotos f WHERE f.id_galeria = g.id_galeria))
                       ORDER BY g.estado, g.hasta < current_date, g.desde DESC, g.id_galeria DESC), '[]'::jsonb)
                     FROM web.galerias g JOIN workflow.wf_estados e ON e.tabla = 'GALERIAS_WEB' AND e.estado = g.estado
                    WHERE g.id_parroquia = v_p AND (g.estado = 'PUBLICADA' OR g.fecha_modificado > now() - interval '90 days') AND (NOT g.fotos_borradas OR g.hasta > current_date - 90)) ELSE '[]'::jsonb END,
        'nueva_galeria', CASE WHEN v_mod AND v_avi THEN ${acciones('GALERIAS_WEB', "'INICIAL'")} ELSE '[]'::jsonb END,
        'pedidos', CASE WHEN v_avi AND v_mod THEN (SELECT COALESCE(jsonb_agg(x.fila ORDER BY x.orden, x.fecha DESC), '[]'::jsonb) FROM (
                     SELECT jsonb_build_object('id', s.id_solicitud, 'clase', s.clase,
                              'nombre', ${descifrar('s.nombre_cif')}, 'telefono', s.telefono, 'correo', s.correo,
                              'sacramento', ${nombreClas('s.sacramento')}, 'fecha_deseada', s.fecha_deseada, 'hora', to_char(s.hora, 'HH24:MI'),
                              'templo', t.nombre, 'a_domicilio', s.a_domicilio, 'direccion', s.direccion,
                              'misa', CASE WHEN s.id_misa IS NOT NULL THEN (SELECT jsonb_build_object('id', m.id_misa, 'tipo', ${nombreClas('m.tipo_misa')}, 'estado', m.estado) FROM misas.misas m WHERE m.id_misa = s.id_misa) END,
                              'tipo_intencion', ${nombreClas('s.tipo_intencion')}, 'intencion', ${descifrar('s.intencion_cif')}, 'detalle', s.detalle,
                              'pago', s.pago, 'ofrenda', s.ofrenda, 'referencia', s.referencia, 'comprobante', s.comprobante_archivo IS NOT NULL, 'id_intencion', s.id_intencion,
                              'ocupado', CASE WHEN s.estado = 'NUEVA' AND s.clase = 'INTENCION' AND s.id_misa IS NOT NULL THEN web.f_misa_sin_lugar(s.id_misa, s.id_solicitud)
                                              WHEN s.estado = 'NUEVA' AND NOT s.a_domicilio AND s.id_templo IS NOT NULL AND s.hora IS NOT NULL AND s.id_misa IS NULL
                                              THEN web.f_motivo_ocupado(s.id_parroquia, s.id_templo, s.fecha_deseada, s.hora, s.sacramento, s.id_solicitud) END,
                              'mensaje', s.mensaje, 'nota', s.nota, 'fecha', s.fecha_creado,
                              'estado', s.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono, 'acciones', ${acciones('SOLICITUDES_WEB', 's.estado')}) AS fila,
                            CASE s.estado WHEN 'NUEVA' THEN 0 ELSE 1 END AS orden, s.fecha_creado AS fecha
                       FROM web.solicitudes s JOIN workflow.wf_estados e ON e.tabla = 'SOLICITUDES_WEB' AND e.estado = s.estado
                       LEFT JOIN parroquia.templos t ON t.id_templo = s.id_templo
                      WHERE s.id_parroquia = v_p AND (s.estado = 'NUEVA' OR s.fecha_creado > now() - interval '180 days')
                      ORDER BY CASE s.estado WHEN 'NUEVA' THEN 0 ELSE 1 END, s.fecha_creado DESC LIMIT 300) x) ELSE '[]'::jsonb END);
    END $$;

    -- Configuración de los pedidos en línea (sacramentos e intenciones).
    CREATE PROCEDURE web.p_gestion_pedidos(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_p integer := workflow.f_ctx_parroquia();
      w web.paginas%ROWTYPE;
      x jsonb;
      s record;
      v_min integer;
      v_max integer;
      v_cuenta integer := NULLIF(j ->> 'id_cuenta_ofrenda', '')::integer;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO w FROM web.paginas WHERE id_parroquia = v_p FOR UPDATE;
      IF w.id_parroquia IS NULL OR NOT workflow.f_tiene_rol('WEB_GESTION') OR workflow.f_obtener_siguiente_estado(w.estado, 'EDITAR_PAGINA', 'PAGINAS_WEB') IS NULL THEN ${DENEGADO} END IF;
      IF NOT empresa.f_modulo_habilitado('WEB') THEN notificacion := 'Los pedidos en línea vienen con el módulo Página web parroquial'; RETURN; END IF;
      IF jsonb_typeof(COALESCE(j -> 'sacramentos', '[]'::jsonb)) <> 'array' THEN notificacion := 'Revise los sacramentos'; RETURN; END IF;

      FOR x IN SELECT * FROM jsonb_array_elements(COALESCE(j -> 'sacramentos', '[]'::jsonb)) LOOP
        SELECT * INTO s FROM (${DE_SACRAMENTO}) z WHERE z.id = NULLIF(x ->> 'id', '')::integer;
        IF NOT FOUND THEN notificacion := 'Revise los sacramentos'; RETURN; END IF;
        IF COALESCE(x ->> 'dias_min', '') !~ '^[0-9]{1,3}$' OR COALESCE(x ->> 'dias_max', '') !~ '^[0-9]{1,3}$' THEN
          notificacion := format('%s: indique los días de anticipación mínima y máxima', s.nombre); RETURN;
        END IF;
        v_min := (x ->> 'dias_min')::integer; v_max := (x ->> 'dias_max')::integer;
        IF v_min > 365 THEN notificacion := format('%s: la anticipación mínima puede ser hasta 365 días', s.nombre); RETURN; END IF;
        IF v_max <= v_min OR v_max > 730 THEN notificacion := format('%s: la anticipación máxima debe ser mayor que la mínima y de hasta 730 días', s.nombre); RETURN; END IF;
      END LOOP;
      IF COALESCE((j ->> 'solicitudes')::boolean, false) AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(j -> 'sacramentos', '[]'::jsonb)) y WHERE (y ->> 'habilitado')::boolean) THEN
        notificacion := 'Habilite al menos un sacramento, o deje de recibir pedidos de sacramentos'; RETURN;
      END IF;

      IF COALESCE(j ->> 'int_dias_min', '') !~ '^[0-9]{1,3}$' OR COALESCE(j ->> 'int_dias_max', '') !~ '^[0-9]{1,3}$' THEN
        notificacion := 'Intenciones: indique los días de anticipación mínima y máxima'; RETURN;
      END IF;
      v_min := (j ->> 'int_dias_min')::integer; v_max := (j ->> 'int_dias_max')::integer;
      IF v_min > 365 THEN notificacion := 'Intenciones: la anticipación mínima puede ser hasta 365 días'; RETURN; END IF;
      IF v_max <= v_min OR v_max > 730 THEN notificacion := 'Intenciones: la anticipación máxima debe ser mayor que la mínima y de hasta 730 días'; RETURN; END IF;
      IF v_cuenta IS NOT NULL AND NOT EXISTS (SELECT 1 FROM contabilidad.cuentas c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
                                                WHERE c.id_cuenta = v_cuenta AND c.id_parroquia = v_p AND t.codigo = 'BANCO' AND c.estado = 'ACTIVA' AND c.qr_archivo IS NOT NULL) THEN
        notificacion := 'Elija una cuenta de banco habilitada y con QR para las ofrendas'; RETURN;
      END IF;

      INSERT INTO web.sacramentos_pedido (id_parroquia, sacramento, habilitado, dias_min, dias_max)
      SELECT v_p, (y ->> 'id')::integer, COALESCE((y ->> 'habilitado')::boolean, false), (y ->> 'dias_min')::integer, (y ->> 'dias_max')::integer
        FROM jsonb_array_elements(COALESCE(j -> 'sacramentos', '[]'::jsonb)) y
      ON CONFLICT (id_parroquia, sacramento) DO UPDATE SET habilitado = EXCLUDED.habilitado, dias_min = EXCLUDED.dias_min, dias_max = EXCLUDED.dias_max;
      UPDATE web.paginas SET solicitudes = COALESCE((j ->> 'solicitudes')::boolean, false), intenciones = COALESCE((j ->> 'intenciones')::boolean, false),
             int_dias_min = v_min, int_dias_max = v_max, int_no_programadas = COALESCE((j ->> 'int_no_programadas')::boolean, false), id_cuenta_ofrenda = v_cuenta,
             transaccion = 'EDITAR_PAGINA', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_parroquia = v_p;
      datoadicional := v_p; correcto := true; codigoresultado := 200; notificacion := 'Pedidos en línea guardados';
    END $procedure$;

    -- Registra en la misa la intención pedida desde la página. Si se pidió a otra hora, programa antes la misa particular.
    CREATE PROCEDURE web.p_registrar_intencion(${SALIDA}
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
      v_nota text := NULLIF(btrim(COALESCE(j ->> 'nota', '')), '');
      v_por text;
      v_nombre text;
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
      v_por := extensiones.pgp_sym_decrypt(s.intencion_cif, parroquia.f_clave_interna(v_p, s.version_clave));
      v_nombre := extensiones.pgp_sym_decrypt(s.nombre_cif, parroquia.f_clave_interna(v_p, s.version_clave));
      v_ok := false; v_msj := ''; v_cod := -100; v_id := -1;
      v_datos := jsonb_build_object('transaccion', 'REGISTRAR_INTENCION', 'id_misa', v_misa, 'tipo', s.tipo_intencion,
               'nombres', left(v_por || COALESCE(' — ' || s.detalle, ''), 700), 'cantidad', 1, 'solicitante', v_nombre, 'celular', s.telefono, 'pagado', false)::text;
      CALL misas.p_gestion_intencion(v_datos, v_ok, v_msj, v_cod, v_id);
      IF NOT v_ok THEN notificacion := v_msj; RETURN; END IF;
      UPDATE web.solicitudes SET estado = v_sig, transaccion = 'ATENDER_SOLICITUD', id_misa = v_misa, id_intencion = v_id,
             nota = COALESCE(v_nota, 'Intención anotada en la misa'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_solicitud = s.id_solicitud;
      datoadicional := v_id; correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN s.id_misa IS NULL THEN 'Misa particular programada e intención anotada' ELSE 'Intención anotada en la misa' END;
    END $procedure$;

    -- Galerías.
    CREATE PROCEDURE web.p_gestion_galeria(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      g web.galerias%ROWTYPE;
      v_sig varchar;
      v_desde date;
      v_hasta date;
      v_evento date;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      IF NOT empresa.f_modulo_habilitado('WEB') THEN notificacion := 'Las galerías vienen con el módulo Página web parroquial'; RETURN; END IF;
      SELECT * INTO g FROM web.galerias WHERE id_galeria = NULLIF(j ->> 'id', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(g.estado, 'INICIAL'), v_tr, 'GALERIAS_WEB');
      IF v_sig IS NULL OR (g.id_galeria IS NULL) <> (v_tr = 'CREAR_GALERIA') THEN ${DENEGADO} END IF;
      IF v_tr = 'RETIRAR_GALERIA' THEN
        UPDATE web.galerias SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_galeria = g.id_galeria;
        datoadicional := g.id_galeria; correcto := true; codigoresultado := 200; notificacion := 'Galería retirada: sus fotos se borran en 30 días'; RETURN;
      END IF;
      IF length(btrim(COALESCE(j ->> 'titulo', ''))) NOT BETWEEN 3 AND 160 THEN notificacion := 'Indique el título de la galería'; RETURN; END IF;
      IF length(COALESCE(j ->> 'descripcion', '')) > 1000 THEN notificacion := 'La descripción puede tener hasta 1.000 caracteres'; RETURN; END IF;
      BEGIN
        v_desde := (j ->> 'desde')::date; v_hasta := (j ->> 'hasta')::date; v_evento := NULLIF(j ->> 'fecha_evento', '')::date;
      EXCEPTION WHEN OTHERS THEN notificacion := 'Revise las fechas'; RETURN;
      END;
      IF v_desde IS NULL OR v_hasta IS NULL THEN notificacion := 'Indique desde y hasta cuándo se muestra la galería'; RETURN; END IF;
      IF v_desde < current_date AND v_desde IS DISTINCT FROM g.desde THEN notificacion := 'La galería no puede empezar en una fecha pasada'; RETURN; END IF;
      IF v_hasta < v_desde THEN notificacion := 'La fecha de fin no puede ser anterior a la de inicio'; RETURN; END IF;
      IF v_hasta < current_date THEN notificacion := 'La fecha de fin ya pasó'; RETURN; END IF;
      IF v_hasta > v_desde + 365 THEN notificacion := 'Una galería se muestra como máximo un año'; RETURN; END IF;
      IF v_evento > current_date THEN notificacion := 'La fecha del evento no puede ser futura'; RETURN; END IF;
      IF g.fotos_borradas THEN notificacion := 'Las fotos de esta galería ya se borraron: cree una nueva'; RETURN; END IF;
      IF g.id_galeria IS NULL THEN
        INSERT INTO web.galerias (id_parroquia, titulo, descripcion, fecha_evento, desde, hasta, estado, transaccion, id_creado_por)
        VALUES (v_p, btrim(j ->> 'titulo'), NULLIF(btrim(j ->> 'descripcion'), ''), v_evento, v_desde, v_hasta, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING id_galeria INTO datoadicional;
        notificacion := 'Galería creada: agregue sus fotos';
      ELSE
        UPDATE web.galerias SET titulo = btrim(j ->> 'titulo'), descripcion = NULLIF(btrim(j ->> 'descripcion'), ''), fecha_evento = v_evento, desde = v_desde, hasta = v_hasta,
               transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_galeria = g.id_galeria;
        datoadicional := g.id_galeria; notificacion := 'Galería guardada';
      END IF;
      correcto := true; codigoresultado := 200;
    END $procedure$;

    -- Fotos: las de la parroquia las maneja quien edita la página; las de una galería, quien publica avisos.
    CREATE FUNCTION web.f_puede_fotos(p_galeria integer) RETURNS text
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF workflow.f_ctx_parroquia() IS NULL OR NOT empresa.f_modulo_habilitado('WEB') THEN RETURN 'Las fotos vienen con el módulo Página web parroquial'; END IF;
      IF p_galeria IS NULL THEN
        IF NOT workflow.f_tiene_rol('WEB_GESTION') THEN RETURN 'Operación denegada, no tiene permiso para realizar esta acción'; END IF;
      ELSE
        IF NOT workflow.f_tiene_rol('WEB_AVISOS') THEN RETURN 'Operación denegada, no tiene permiso para realizar esta acción'; END IF;
        IF NOT EXISTS (SELECT 1 FROM web.galerias g WHERE g.id_galeria = p_galeria AND g.id_parroquia = workflow.f_ctx_parroquia() AND g.estado = 'PUBLICADA' AND NOT g.fotos_borradas) THEN
          RETURN 'La galería no existe o ya no está publicada';
        END IF;
      END IF;
      RETURN NULL;
    END $$;

    CREATE FUNCTION web.f_foto_agregar(p_galeria integer, p_archivo varchar, p_tipo varchar, p_descripcion varchar) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_p integer := workflow.f_ctx_parroquia();
      v_err text := web.f_puede_fotos(p_galeria);
      v_n integer;
      v_id integer;
    BEGIN
      IF v_err IS NOT NULL THEN RETURN jsonb_build_object('error', v_err); END IF;
      IF length(COALESCE(p_descripcion, '')) > 200 THEN RETURN jsonb_build_object('error', 'La descripción puede tener hasta 200 letras'); END IF;
      PERFORM 1 FROM web.paginas WHERE id_parroquia = v_p FOR UPDATE;
      SELECT count(*) INTO v_n FROM web.fotos WHERE id_parroquia = v_p AND id_galeria IS NOT DISTINCT FROM p_galeria;
      IF p_galeria IS NULL AND v_n >= ${LIMITE_FOTOS} THEN RETURN jsonb_build_object('error', 'La parroquia puede tener hasta ${LIMITE_FOTOS} fotos: quite alguna antes de subir otra'); END IF;
      IF p_galeria IS NOT NULL AND v_n >= ${LIMITE_GALERIA} THEN RETURN jsonb_build_object('error', 'Una galería puede tener hasta ${LIMITE_GALERIA} fotos'); END IF;
      INSERT INTO web.fotos (id_parroquia, id_galeria, archivo, tipo, descripcion, orden, id_creado_por)
      VALUES (v_p, p_galeria, p_archivo, p_tipo, NULLIF(btrim(p_descripcion), ''), v_n + 1, workflow.f_ctx_usuario()) RETURNING id_foto INTO v_id;
      RETURN jsonb_build_object('id', v_id);
    END $$;

    CREATE FUNCTION web.f_foto_quitar(p_foto integer) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      f web.fotos%ROWTYPE;
      v_err text;
    BEGIN
      SELECT * INTO f FROM web.fotos WHERE id_foto = p_foto AND id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE;
      IF f.id_foto IS NULL THEN RETURN jsonb_build_object('error', 'La foto no existe'); END IF;
      v_err := web.f_puede_fotos(f.id_galeria);
      IF v_err IS NOT NULL THEN RETURN jsonb_build_object('error', v_err); END IF;
      DELETE FROM web.fotos WHERE id_foto = f.id_foto;
      RETURN jsonb_build_object('archivo', f.archivo, 'id_parroquia', f.id_parroquia);
    END $$;

    -- Cambia la descripción y mueve la foto un lugar (-1 antes, 1 después, 0 se queda).
    CREATE FUNCTION web.f_foto_editar(p_foto integer, p_descripcion varchar, p_mover integer) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      f web.fotos%ROWTYPE;
      v_err text;
      o record;
    BEGIN
      SELECT * INTO f FROM web.fotos WHERE id_foto = p_foto AND id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE;
      IF f.id_foto IS NULL THEN RETURN jsonb_build_object('error', 'La foto no existe'); END IF;
      v_err := web.f_puede_fotos(f.id_galeria);
      IF v_err IS NOT NULL THEN RETURN jsonb_build_object('error', v_err); END IF;
      IF length(COALESCE(p_descripcion, '')) > 200 THEN RETURN jsonb_build_object('error', 'La descripción puede tener hasta 200 letras'); END IF;
      -- Se renumera para que el orden no tenga empates.
      UPDATE web.fotos x SET orden = r.n FROM (SELECT id_foto, row_number() OVER (ORDER BY orden, id_foto) AS n FROM web.fotos
                                                 WHERE id_parroquia = f.id_parroquia AND id_galeria IS NOT DISTINCT FROM f.id_galeria) r WHERE x.id_foto = r.id_foto;
      SELECT orden INTO f.orden FROM web.fotos WHERE id_foto = f.id_foto;
      IF COALESCE(p_mover, 0) <> 0 THEN
        SELECT id_foto, orden INTO o FROM web.fotos WHERE id_parroquia = f.id_parroquia AND id_galeria IS NOT DISTINCT FROM f.id_galeria AND orden = f.orden + sign(p_mover)::integer;
        IF FOUND THEN
          UPDATE web.fotos SET orden = f.orden WHERE id_foto = o.id_foto;
          UPDATE web.fotos SET orden = o.orden WHERE id_foto = f.id_foto;
        END IF;
      END IF;
      IF p_descripcion IS NOT NULL THEN UPDATE web.fotos SET descripcion = NULLIF(btrim(p_descripcion), '') WHERE id_foto = f.id_foto; END IF;
      RETURN jsonb_build_object('id', f.id_foto);
    END $$;

    CREATE FUNCTION web.f_foto_ver(p_foto integer) RETURNS TABLE (archivo varchar, tipo varchar, id_parroquia integer)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT f.archivo, f.tipo, f.id_parroquia FROM web.fotos f
       WHERE f.id_foto = p_foto AND f.id_parroquia = workflow.f_ctx_parroquia() AND (workflow.f_tiene_rol('WEB_GESTION') OR workflow.f_tiene_rol('WEB_AVISOS'))
    $$;

    -- Fotos de galerías que terminaron o se retiraron hace más de 30 días: se quitan de la base y la API borra los archivos.
    CREATE FUNCTION web.f_fotos_vencidas() RETURNS TABLE (id_parroquia integer, archivo varchar)
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_galerias integer[];
    BEGIN
      SELECT array_agg(g.id_galeria) INTO v_galerias FROM web.galerias g
       WHERE NOT g.fotos_borradas AND (g.hasta < current_date - 30 OR (g.estado = 'RETIRADA' AND g.fecha_modificado < now() - interval '30 days'));
      IF v_galerias IS NULL THEN RETURN; END IF;
      UPDATE web.galerias SET fotos_borradas = true WHERE id_galeria = ANY (v_galerias);
      RETURN QUERY DELETE FROM web.fotos f WHERE f.id_galeria = ANY (v_galerias) RETURNING f.id_parroquia, f.archivo;
    END $$;
    -- Nombres de todos los archivos de fotos, para borrar los que quedaron sin ficha.
    CREATE FUNCTION web.f_archivos_fotos() RETURNS SETOF varchar
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT archivo FROM web.fotos $$;
    GRANT EXECUTE ON FUNCTION web.f_fotos_vencidas(), web.f_archivos_fotos() TO pc_app;

    -- ================================================================ barra de accesos por módulo
    -- área 0: lo general (Inicio, Feligreses, Ayuda); si no, el número del grupo del menú.
    CREATE TABLE workflow.wf_barra_usuario (
      id_usuario integer NOT NULL REFERENCES workflow.wf_usuario (id_usuario),
      area integer NOT NULL,
      nro_menu integer NOT NULL REFERENCES workflow.wf_menus (nro_menu),
      orden integer NOT NULL,
      PRIMARY KEY (id_usuario, area, nro_menu)
    );
    REVOKE ALL ON workflow.wf_barra_usuario FROM pc_app;

    -- Grupos del menú que no son un módulo de trabajo (Ayuda): se muestran en todos.
    CREATE FUNCTION workflow.f_menus_generales() RETURNS integer[]
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, workflow AS $$
      SELECT COALESCE(array_agg(nro_menu ORDER BY nro_menu), '{}') FROM workflow.wf_menus WHERE nro_menu_padre IS NULL AND modulo = 'GENERAL'
    $$;

    CREATE FUNCTION workflow.f_barra_usuario() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, workflow AS $$
      SELECT COALESCE(jsonb_object_agg(x.area, x.menus), '{}'::jsonb) FROM (
        SELECT area, jsonb_agg(nro_menu ORDER BY orden) AS menus FROM workflow.wf_barra_usuario WHERE id_usuario = workflow.f_ctx_usuario() GROUP BY area) x
    $$;

    CREATE PROCEDURE workflow.p_guardar_barra(${SALIDA}
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, workflow, parroquia, empresa, parametricas AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_u integer := workflow.f_ctx_usuario();
      v_area integer := NULLIF(j ->> 'area', '')::integer;
    BEGIN
      IF v_u IS NULL THEN ${DENEGADO} END IF;
      IF v_area IS NULL OR (v_area <> 0 AND NOT EXISTS (SELECT 1 FROM workflow.wf_menus WHERE nro_menu = v_area AND nro_menu_padre IS NULL)) THEN
        notificacion := 'Elija el módulo'; RETURN;
      END IF;
      IF jsonb_typeof(COALESCE(j -> 'menus', '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(j -> 'menus', '[]'::jsonb)) > 5 THEN
        notificacion := 'Elija hasta 5 accesos'; RETURN;
      END IF;
      IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(j -> 'menus', '[]'::jsonb)) y
                  WHERE NOT EXISTS (SELECT 1 FROM workflow.f_menu_usuario() m WHERE m.nro_menu = y::integer AND m.ruta IS NOT NULL)) THEN
        notificacion := 'Elija opciones de su menú'; RETURN;
      END IF;
      DELETE FROM workflow.wf_barra_usuario WHERE id_usuario = v_u AND area = v_area;
      INSERT INTO workflow.wf_barra_usuario (id_usuario, area, nro_menu, orden)
      SELECT v_u, v_area, y::integer, min(o) FROM jsonb_array_elements_text(COALESCE(j -> 'menus', '[]'::jsonb)) WITH ORDINALITY AS t(y, o) GROUP BY 2, 3;
      correcto := true; codigoresultado := 200; datoadicional := v_area;
      notificacion := CASE WHEN jsonb_array_length(COALESCE(j -> 'menus', '[]'::jsonb)) = 0 THEN 'Accesos restablecidos' ELSE 'Accesos guardados' END;
    END $procedure$;

    -- ================================================================ clero y usuarios
    CREATE FUNCTION parroquia.f_nombre_comparable(p text) RETURNS text
    LANGUAGE sql IMMUTABLE AS $$
      SELECT lower(regexp_replace(btrim(translate(COALESCE(p, ''), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')), '\s+', ' ', 'g'))
    $$;

    -- Deja a la persona en el clero de la parroquia: el registro indicado en pc.clero_destino, el que ya la tiene, uno
    -- propio sin usuario con el mismo nombre o uno nuevo.
    CREATE FUNCTION parroquia.f_asegurar_clero(p_usuario integer, p_parroquia integer, p_perfil varchar) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, parroquia, workflow, parametricas AS $$
    DECLARE
      u workflow.wf_usuario%ROWTYPE;
      v_id integer;
      v_destino integer := NULLIF(current_setting('pc.clero_destino', true), '')::integer;
    BEGIN
      IF p_perfil NOT IN ('PARROCO', 'VICARIO', 'DIACONO') OR parroquia.f_tipo_entidad(p_parroquia) IS DISTINCT FROM 'PARROQUIA' THEN RETURN NULL; END IF;
      SELECT id_clero INTO v_id FROM parroquia.clero WHERE id_parroquia = p_parroquia AND id_usuario = p_usuario LIMIT 1;
      IF v_id IS NOT NULL THEN
        UPDATE parroquia.clero SET estado = 'ACTIVO', transaccion = 'HABILITAR_CLERO', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_clero = v_id AND estado = 'INACTIVO';
        RETURN v_id;
      END IF;
      SELECT * INTO u FROM workflow.wf_usuario WHERE id_usuario = p_usuario;
      SELECT id_clero INTO v_id FROM parroquia.clero WHERE id_clero = v_destino AND id_parroquia = p_parroquia AND id_usuario IS NULL;
      IF v_id IS NULL THEN
        SELECT id_clero INTO v_id FROM parroquia.clero
         WHERE id_parroquia = p_parroquia AND id_usuario IS NULL AND origen = 'PROPIO'
           AND parroquia.f_nombre_comparable(nombres || ' ' || apellidos) = parroquia.f_nombre_comparable(u.nombres || ' ' || u.apellidos)
         ORDER BY estado = 'ACTIVO' DESC, id_clero LIMIT 1;
      END IF;
      IF v_id IS NOT NULL THEN
        UPDATE parroquia.clero SET id_usuario = p_usuario, estado = CASE WHEN estado = 'INACTIVO' THEN 'ACTIVO' ELSE estado END,
               id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_clero = v_id;
        RETURN v_id;
      END IF;
      INSERT INTO parroquia.clero (id_parroquia, tipo, nombres, apellidos, celular, estado, transaccion, id_creado_por, id_usuario)
      VALUES (p_parroquia, (SELECT id FROM parametricas.f_clasificador('TIPO_CLERO') WHERE codigo = CASE p_perfil WHEN 'DIACONO' THEN 'DIACONO' ELSE 'SACERDOTE' END),
              left(u.nombres, 120), left(u.apellidos, 120), CASE WHEN parametricas.f_telefono_valido(u.telefono) THEN u.telefono END,
              'ACTIVO', 'CREAR_CLERO', workflow.f_ctx_usuario(), p_usuario)
      RETURNING id_clero INTO v_id;
      RETURN v_id;
    END $$;

    CREATE FUNCTION parroquia.tg_clero_desde_perfil() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, parroquia, workflow AS $$
    BEGIN
      IF NEW.estado_wf = 'ACTIVO' AND NEW.id_parroquia IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.estado_wf IS DISTINCT FROM 'ACTIVO') THEN
        PERFORM parroquia.f_asegurar_clero(NEW.id_usuario, NEW.id_parroquia, NEW.perfil);
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER tg_clero_desde_perfil AFTER INSERT OR UPDATE OF estado_wf ON workflow.wf_perfiles_usuario
      FOR EACH ROW WHEN (NEW.perfil IN ('PARROCO', 'VICARIO', 'DIACONO')) EXECUTE FUNCTION parroquia.tg_clero_desde_perfil();

    -- Los que ya tienen acceso.
    SELECT parroquia.f_asegurar_clero(pu.id_usuario, pu.id_parroquia, pu.perfil) FROM workflow.wf_perfiles_usuario pu
     WHERE pu.estado_wf = 'ACTIVO' AND pu.id_parroquia IS NOT NULL AND pu.perfil IN ('PARROCO', 'VICARIO', 'DIACONO') ORDER BY pu.id_perfil_usuario;

    -- Datos para el formulario del clero: si tiene usuario y si conectó Google Calendar.
    CREATE FUNCTION parroquia.f_acceso_clero(p_clero integer) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, parroquia, pastoral, workflow AS $$
      SELECT jsonb_build_object('id_usuario', u.id_usuario, 'usuario', u.nombres || ' ' || u.apellidos, 'correo', u.correo,
               'perfiles', (SELECT COALESCE(jsonb_agg(p.descripcion ORDER BY p.descripcion), '[]'::jsonb) FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil
                             WHERE pu.id_usuario = u.id_usuario AND pu.id_parroquia = c.id_parroquia AND pu.estado_wf = 'ACTIVO'),
               'google', (SELECT jsonb_build_object('correo', g.correo, 'estado', g.estado, 'sincronizado_en', g.sincronizado_en) FROM pastoral.google_conexiones g
                           WHERE g.id_usuario = u.id_usuario AND g.id_parroquia = c.id_parroquia))
        FROM parroquia.clero c LEFT JOIN workflow.wf_usuario u ON u.id_usuario = c.id_usuario
       WHERE c.id_clero = p_clero AND c.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('CLERO_GESTION')
    $$;
  `);
  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
};

export const down = (pgm) => {
  [...PARCHES].reverse().forEach(([firma, pares]) => pgm.sql(parche(firma, inverso(pares))));
  const tablas = Object.keys(TABLAS).map(q).join(', ');
  pgm.sql(String.raw`
    DROP FUNCTION parroquia.f_acceso_clero(integer);
    DROP TRIGGER tg_clero_desde_perfil ON workflow.wf_perfiles_usuario;
    DROP FUNCTION parroquia.tg_clero_desde_perfil();
    DROP FUNCTION parroquia.f_asegurar_clero(integer, integer, varchar);
    DROP FUNCTION parroquia.f_nombre_comparable(text);

    DROP PROCEDURE workflow.p_guardar_barra(text, boolean, text, integer, integer);
    DROP FUNCTION workflow.f_barra_usuario(), workflow.f_menus_generales();
    DROP TABLE workflow.wf_barra_usuario;

    DROP FUNCTION web.f_archivos_fotos(), web.f_fotos_vencidas(), web.f_foto_ver(integer), web.f_foto_editar(integer, varchar, integer), web.f_foto_quitar(integer),
                  web.f_foto_agregar(integer, varchar, varchar, varchar), web.f_puede_fotos(integer);
    DROP PROCEDURE web.p_gestion_galeria(text, boolean, text, integer, integer), web.p_registrar_intencion(text, boolean, text, integer, integer),
                   web.p_gestion_pedidos(text, boolean, text, integer, integer);
    DROP FUNCTION web.f_pagina_extra(), web.f_comprobante_ver(integer), web.f_comprobante_pedido(varchar, uuid, varchar, varchar), web.f_enviar_pedido(varchar, jsonb, inet),
                  web.f_qr_ofrenda(varchar), web.f_foto_publica(varchar, integer), web.f_pagina_publica_extra(varchar), web.f_disponibilidad(varchar, jsonb),
                  web.f_misa_sin_lugar(integer, integer), web.f_motivo_ocupado(integer, integer, date, time, integer, integer), web.f_ofrenda_publica(integer, integer, integer);

    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_transiciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_transacciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_estados WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_tablas WHERE tabla IN (${tablas});
    DROP TABLE web.fotos, web.galerias;

    ${RECIFRAR('')}
    DELETE FROM web.solicitudes WHERE clase = 'INTENCION';
    ALTER TABLE web.solicitudes DROP CONSTRAINT ck_solicitud_clase, DROP COLUMN clase, DROP COLUMN codigo, DROP COLUMN id_templo, DROP COLUMN hora, DROP COLUMN a_domicilio,
      DROP COLUMN direccion, DROP COLUMN id_misa, DROP COLUMN tipo_intencion, DROP COLUMN intencion_cif, DROP COLUMN detalle, DROP COLUMN pago, DROP COLUMN ofrenda,
      DROP COLUMN referencia, DROP COLUMN comprobante_archivo, DROP COLUMN comprobante_tipo, DROP COLUMN id_intencion;
    ALTER TABLE web.solicitudes ALTER COLUMN sacramento SET NOT NULL;
    ALTER TABLE web.paginas DROP CONSTRAINT ck_paginas_int_dias, DROP COLUMN intenciones, DROP COLUMN int_dias_min, DROP COLUMN int_dias_max,
      DROP COLUMN int_no_programadas, DROP COLUMN id_cuenta_ofrenda;
    DROP TABLE web.sacramentos_pedido;
  `);
};
