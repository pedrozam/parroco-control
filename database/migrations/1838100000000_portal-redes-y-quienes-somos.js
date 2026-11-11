// Portal de la empresa y página de cada parroquia: redes sociales, "Qué es Párroco Control" y publicaciones de redes.
// - La empresa configura en Sistema > Portal el texto de "Qué es Párroco Control" (resumen, secciones, la tabla de cánones y
//   las fuentes) y sus redes sociales, que se muestran en el pie del portal con su logo, el nombre de la cuenta y el enlace.
// - Cada red de la parroquia lleva también el nombre de la cuenta, para mostrarlo con el logo en su portada.
// - Publicaciones de redes en la portada de la parroquia (por ejemplo, "Misa dominical"): una tarjeta con el logo de la red,
//   título, texto breve, foto opcional y el enlace a la publicación. Se muestra desde una fecha (hoy o futura) y, si se
//   indica, hasta otra; sin fecha de fin queda hasta que se retire.
import { QUIENES_SOMOS } from '../contenido/quienes-somos.js';

export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, web, empresa, parroquia, workflow, parametricas`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
      INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const MIG = '1838100000000';
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const acciones = (tabla, estado) => `(SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('${tabla}', ${estado}) a)`;
const catalogoRedes = `(SELECT COALESCE(jsonb_agg(jsonb_build_object('id', h.id_clasificador, 'codigo', h.codigo, 'nombre', h.nombre, 'atributos', h.atributos) ORDER BY h.orden), '[]'::jsonb)
                 FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                WHERE g.codigo = 'RED_SOCIAL' AND g.id_padre IS NULL AND h.estado = 'ACTIVO')`;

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
  publica: 'web.f_pagina_publica(character varying)',
  pagina: 'web.f_pagina()',
  gestion: 'web.p_gestion_pagina(text,boolean,text,integer,integer)',
};

const PUBLICACIONES_PUBLICAS = `'publicaciones', CASE WHEN v_mod THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', u.id_publicacion, 'codigo', c.codigo, 'red', c.nombre,
                    'titulo', u.titulo, 'texto', u.texto, 'url', u.url, 'foto', u.foto_archivo IS NOT NULL, 'desde', u.desde) ORDER BY u.desde DESC, u.id_publicacion DESC), '[]'::jsonb)
                    FROM web.publicaciones u JOIN parametricas.par_clasificador c ON c.id_clasificador = u.tipo
                   WHERE u.id_parroquia = p.id_parroquia AND u.estado = 'PUBLICADA' AND u.desde <= v_hoy AND (u.hasta IS NULL OR u.hasta >= v_hoy)) ELSE '[]'::jsonb END,
        'avisos', CASE WHEN v_mod THEN`;

const PUBLICACIONES_ADMIN = `'publicaciones', CASE WHEN v_avi AND v_mod THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', u.id_publicacion, 'tipo', u.tipo, 'codigo', c.codigo, 'red', c.nombre,
                    'titulo', u.titulo, 'texto', u.texto, 'url', u.url, 'foto', u.foto_archivo IS NOT NULL, 'desde', u.desde, 'hasta', u.hasta,
                    'vigente', u.estado = 'PUBLICADA' AND u.desde <= current_date AND (u.hasta IS NULL OR u.hasta >= current_date),
                    'estado', u.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono, 'acciones', ${acciones('PUBLICACIONES_WEB', 'u.estado')})
                    ORDER BY u.estado, u.desde DESC, u.id_publicacion DESC), '[]'::jsonb)
                    FROM web.publicaciones u JOIN parametricas.par_clasificador c ON c.id_clasificador = u.tipo JOIN workflow.wf_estados e ON e.tabla = 'PUBLICACIONES_WEB' AND e.estado = u.estado
                   WHERE u.id_parroquia = v_p) ELSE '[]'::jsonb END,
        'nueva_publicacion', CASE WHEN v_avi AND v_mod THEN ${acciones('PUBLICACIONES_WEB', "'INICIAL'")} ELSE '[]'::jsonb END,
        'nuevo_aviso', CASE`;

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${Object.values(F).map(q).join(', ')}]) f;

    -- Más redes en la lista; el código decide el logo, por eso son valores del sistema.
    INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, transaccion, de_sistema)
    SELECT g.id_clasificador, v.codigo, v.nombre, v.orden, v.atributos::jsonb, 'CREAR_CLASIFICADOR', true
      FROM parametricas.par_clasificador g, (VALUES ('X', 'X (Twitter)', 6, '{"dominio": "x.com"}'), ('TELEGRAM', 'Telegram', 7, '{"dominio": "t.me"}'),
             ('THREADS', 'Threads', 8, '{"dominio": "threads.com"}'), ('SPOTIFY', 'Spotify', 9, '{"dominio": "spotify.com"}')) v(codigo, nombre, orden, atributos)
     WHERE g.codigo = 'RED_SOCIAL' AND g.id_padre IS NULL;
    UPDATE parametricas.par_clasificador h SET de_sistema = true, orden = CASE WHEN h.codigo = 'SITIO' THEN 99 ELSE h.orden END
      FROM parametricas.par_clasificador g WHERE g.id_clasificador = h.id_padre AND g.codigo = 'RED_SOCIAL' AND g.id_padre IS NULL;

    -- Valida la dirección de una red: https y, si la red lo indica, de su dominio. Devuelve el error o null.
    CREATE FUNCTION parametricas.f_error_red(p_tipo integer, p_url text) RETURNS text
    LANGUAGE sql STABLE AS $$
      SELECT CASE
        WHEN h.id_clasificador IS NULL THEN 'Elija la red social'
        WHEN length(COALESCE(p_url, '')) > 300 OR COALESCE(p_url, '') !~ '^https://[^\\s]+$' THEN format('La dirección de %s debe empezar con https://', h.nombre)
        WHEN h.atributos ->> 'dominio' IS NOT NULL AND lower(p_url) !~ ('^https://([a-z0-9-]+\\.)*' || replace(h.atributos ->> 'dominio', '.', '\\.') || '(/|\\?|$)')
          THEN format('La dirección de %s debe ser de %s', h.nombre, h.atributos ->> 'dominio') END
        FROM (SELECT 1) uno LEFT JOIN (parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre AND g.codigo = 'RED_SOCIAL' AND g.id_padre IS NULL)
          ON h.id_clasificador = p_tipo AND h.estado = 'ACTIVO'
    $$;

    -- ---------------------------------------------------------------- empresa
    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito)
    VALUES ('QUIENES_SOMOS', $qs$${JSON.stringify(QUIENES_SOMOS)}$qs$, 'Contenido de la página Qué es Párroco Control (se edita en Sistema > Portal)', false, 'TEXTO', 'SISTEMA');

    CREATE TABLE empresa.redes_sociales (
      id_red integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      tipo integer NOT NULL UNIQUE REFERENCES parametricas.par_clasificador (id_clasificador),
      cuenta varchar(80) NOT NULL,
      url varchar(300) NOT NULL CHECK (url ~ '^https://[^\\s]+$'),
      orden smallint NOT NULL DEFAULT 0
    );
    REVOKE ALL ON empresa.redes_sociales FROM pc_app;

    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES (128, 'EMPRESA', 90, 'Portal', '/empresa/portal', 'web', 0);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('EMPRESA_ADMIN', 128);

    CREATE FUNCTION empresa.f_redes_empresa() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('tipo', r.tipo, 'codigo', c.codigo, 'red', c.nombre, 'cuenta', r.cuenta, 'url', r.url) ORDER BY r.orden, c.orden), '[]'::jsonb)
        FROM empresa.redes_sociales r JOIN parametricas.par_clasificador c ON c.id_clasificador = r.tipo WHERE c.estado = 'ACTIVO'
    $$;

    CREATE FUNCTION empresa.f_quienes_somos() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT valor::jsonb FROM parametricas.par_configuracion WHERE clave = 'QUIENES_SOMOS' $$;

    CREATE FUNCTION empresa.f_portal_admin() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN peregrinaciones.f_es_admin() THEN jsonb_build_object('quienes', empresa.f_quienes_somos(), 'redes', empresa.f_redes_empresa(), 'tipos_red', ${catalogoRedes}) END
    $$;

    CREATE PROCEDURE empresa.p_gestion_portal(${SALIDA})
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      d jsonb;
      x jsonb;
      v_error text;
      i integer := 0;
    BEGIN
      IF NOT peregrinaciones.f_es_admin() THEN ${DENEGADO} END IF;
      IF j ->> 'transaccion' = 'GUARDAR_QUIENES_SOMOS' THEN
        d := j -> 'quienes';
        IF jsonb_typeof(d) <> 'object' THEN notificacion := 'Revise el contenido'; RETURN; END IF;
        IF length(btrim(COALESCE(d ->> 'titulo', ''))) NOT BETWEEN 3 AND 120 THEN notificacion := 'Escriba el título (de 3 a 120 letras)'; RETURN; END IF;
        IF length(btrim(COALESCE(d ->> 'resumen', ''))) NOT BETWEEN 20 AND 600 THEN notificacion := 'El resumen del portal debe tener de 20 a 600 letras'; RETURN; END IF;
        IF jsonb_typeof(d -> 'secciones') <> 'array' OR jsonb_array_length(d -> 'secciones') NOT BETWEEN 1 AND 20 THEN notificacion := 'Agregue entre 1 y 20 secciones'; RETURN; END IF;
        FOR x IN SELECT * FROM jsonb_array_elements(d -> 'secciones') LOOP
          IF length(btrim(COALESCE(x ->> 'titulo', ''))) NOT BETWEEN 3 AND 120 OR length(btrim(COALESCE(x ->> 'texto', ''))) NOT BETWEEN 10 AND 6000 THEN
            notificacion := 'Cada sección necesita un título (de 3 a 120 letras) y un texto (de 10 a 6000)'; RETURN;
          END IF;
        END LOOP;
        IF jsonb_typeof(COALESCE(d -> 'canones', '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(d -> 'canones', '[]'::jsonb)) > 60 THEN notificacion := 'Revise la tabla de cánones'; RETURN; END IF;
        FOR x IN SELECT * FROM jsonb_array_elements(COALESCE(d -> 'canones', '[]'::jsonb)) LOOP
          IF length(btrim(COALESCE(x ->> 'canon', ''))) NOT BETWEEN 1 AND 40 OR length(btrim(COALESCE(x ->> 'exigencia', ''))) NOT BETWEEN 3 AND 200
             OR length(btrim(COALESCE(x ->> 'respuesta', ''))) NOT BETWEEN 3 AND 200 THEN
            notificacion := 'Cada fila de la tabla necesita el canon, lo que exige y cómo responde el sistema'; RETURN;
          END IF;
        END LOOP;
        IF length(COALESCE(d ->> 'fuentes', '')) > 2000 THEN notificacion := 'Las fuentes son demasiado largas'; RETURN; END IF;
        UPDATE parametricas.par_configuracion SET valor = jsonb_build_object(
            'titulo', btrim(d ->> 'titulo'), 'resumen', btrim(d ->> 'resumen'), 'fuentes', btrim(COALESCE(d ->> 'fuentes', '')),
            'secciones', (SELECT jsonb_agg(jsonb_build_object('titulo', btrim(s ->> 'titulo'), 'texto', btrim(s ->> 'texto'))) FROM jsonb_array_elements(d -> 'secciones') s),
            'canones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('canon', btrim(c ->> 'canon'), 'exigencia', btrim(c ->> 'exigencia'), 'respuesta', btrim(c ->> 'respuesta'))), '[]'::jsonb)
                          FROM jsonb_array_elements(COALESCE(d -> 'canones', '[]'::jsonb)) c))::text
         WHERE clave = 'QUIENES_SOMOS';
        correcto := true; codigoresultado := 200; datoadicional := 0; notificacion := 'Guardado: el portal ya muestra el texto nuevo';
        RETURN;
      END IF;

      IF j ->> 'transaccion' = 'GUARDAR_REDES' THEN
        IF jsonb_typeof(COALESCE(j -> 'redes', '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(j -> 'redes', '[]'::jsonb)) > 12 THEN notificacion := 'Revise las redes sociales'; RETURN; END IF;
        FOR x IN SELECT * FROM jsonb_array_elements(COALESCE(j -> 'redes', '[]'::jsonb)) LOOP
          v_error := parametricas.f_error_red(NULLIF(x ->> 'tipo', '')::integer, x ->> 'url');
          IF v_error IS NOT NULL THEN notificacion := v_error; RETURN; END IF;
          IF length(btrim(COALESCE(x ->> 'cuenta', ''))) NOT BETWEEN 2 AND 80 THEN notificacion := 'Escriba el nombre de cada cuenta (de 2 a 80 letras)'; RETURN; END IF;
        END LOOP;
        IF (SELECT count(*) <> count(DISTINCT y ->> 'tipo') FROM jsonb_array_elements(COALESCE(j -> 'redes', '[]'::jsonb)) y) THEN notificacion := 'Cada red social va una sola vez'; RETURN; END IF;
        DELETE FROM empresa.redes_sociales;
        FOR x IN SELECT * FROM jsonb_array_elements(COALESCE(j -> 'redes', '[]'::jsonb)) LOOP
          i := i + 1;
          INSERT INTO empresa.redes_sociales (tipo, cuenta, url, orden) VALUES ((x ->> 'tipo')::integer, btrim(x ->> 'cuenta'), btrim(x ->> 'url'), i);
        END LOOP;
        correcto := true; codigoresultado := 200; datoadicional := i;
        notificacion := CASE WHEN i = 0 THEN 'Sin redes: el pie del portal no las muestra' ELSE 'Redes guardadas: ya se ven en el pie del portal' END;
        RETURN;
      END IF;
      ${DENEGADO}
    END $procedure$;

    -- ---------------------------------------------------------------- parroquia
    ALTER TABLE web.redes ADD COLUMN cuenta varchar(80);

    CREATE TABLE web.publicaciones (
      id_publicacion integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES web.paginas (id_parroquia),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      titulo varchar(120) NOT NULL,
      texto varchar(500),
      url varchar(300) NOT NULL CHECK (url ~ '^https://[^\\s]+$'),
      foto_archivo varchar(80),
      foto_tipo varchar(20),
      desde date NOT NULL,
      hasta date CHECK (hasta >= desde),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz
    );
    CREATE INDEX ix_publicaciones ON web.publicaciones (id_parroquia, estado, desde);
    REVOKE ALL ON web.publicaciones FROM pc_app;

    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion, modulo_comercial) VALUES ('PUBLICACIONES_WEB', 'WEB', 'web', 'publicaciones', 'Publicaciones de redes en la página parroquial', 'WEB');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES
      ('PUBLICACIONES_WEB', 'INICIAL', 'Inicio del registro', 'neutro', 0), ('PUBLICACIONES_WEB', 'PUBLICADA', 'Publicada', 'exito', 1), ('PUBLICACIONES_WEB', 'RETIRADA', 'Retirada', 'neutro', 2);
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES
      ('PUBLICACIONES_WEB', 'CREAR_PUBLICACION', 'Nueva publicación', 'add_link', 1), ('PUBLICACIONES_WEB', 'EDITAR_PUBLICACION', 'Editar', 'edit', 2),
      ('PUBLICACIONES_WEB', 'RETIRAR_PUBLICACION', 'Retirar', 'block', 3), ('PUBLICACIONES_WEB', 'PUBLICAR_DE_NUEVO', 'Publicar de nuevo', 'replay', 4);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES
      ('PUBLICACIONES_WEB', 'INICIAL', 'CREAR_PUBLICACION', 'PUBLICADA'), ('PUBLICACIONES_WEB', 'PUBLICADA', 'EDITAR_PUBLICACION', 'PUBLICADA'),
      ('PUBLICACIONES_WEB', 'PUBLICADA', 'RETIRAR_PUBLICACION', 'RETIRADA'), ('PUBLICACIONES_WEB', 'RETIRADA', 'PUBLICAR_DE_NUEVO', 'PUBLICADA');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion)
    SELECT 'WEB_AVISOS', 'PUBLICACIONES_WEB', t FROM unnest(ARRAY['CREAR_PUBLICACION', 'EDITAR_PUBLICACION', 'RETIRAR_PUBLICACION', 'PUBLICAR_DE_NUEVO']) t;

    CREATE PROCEDURE web.p_gestion_publicacion(${SALIDA})
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      u web.publicaciones%ROWTYPE;
      v_sig varchar;
      v_desde date;
      v_hasta date;
      v_error text;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      IF NOT empresa.f_modulo_habilitado('WEB') THEN notificacion := 'Las publicaciones son parte del módulo de página web'; RETURN; END IF;
      SELECT * INTO u FROM web.publicaciones WHERE id_publicacion = NULLIF(j ->> 'id', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(u.estado, 'INICIAL'), v_tr, 'PUBLICACIONES_WEB');
      IF v_sig IS NULL OR (u.id_publicacion IS NULL) <> (v_tr = 'CREAR_PUBLICACION') THEN ${DENEGADO} END IF;
      IF v_tr = 'RETIRAR_PUBLICACION' THEN
        UPDATE web.publicaciones SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_publicacion = u.id_publicacion;
        datoadicional := u.id_publicacion; correcto := true; codigoresultado := 200; notificacion := 'Publicación retirada de la página'; RETURN;
      END IF;
      IF v_tr = 'PUBLICAR_DE_NUEVO' THEN
        IF u.hasta < current_date THEN notificacion := 'Su fecha de fin ya pasó: edítela después de publicarla, o cree una nueva'; RETURN; END IF;
        UPDATE web.publicaciones SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_publicacion = u.id_publicacion;
        datoadicional := u.id_publicacion; correcto := true; codigoresultado := 200; notificacion := 'Publicación visible otra vez'; RETURN;
      END IF;

      v_error := parametricas.f_error_red(NULLIF(j ->> 'tipo', '')::integer, j ->> 'url');
      IF v_error IS NOT NULL THEN notificacion := v_error; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'titulo', ''))) NOT BETWEEN 3 AND 120 THEN notificacion := 'Escriba el título (de 3 a 120 letras)'; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'texto', ''))) > 500 THEN notificacion := 'El texto puede tener hasta 500 letras'; RETURN; END IF;
      BEGIN
        v_desde := (j ->> 'desde')::date; v_hasta := NULLIF(j ->> 'hasta', '')::date;
      EXCEPTION WHEN OTHERS THEN notificacion := 'Revise las fechas'; RETURN;
      END;
      IF v_desde IS NULL THEN notificacion := 'Indique desde cuándo se muestra'; RETURN; END IF;
      IF v_desde < current_date AND v_desde IS DISTINCT FROM u.desde THEN notificacion := 'La publicación no puede empezar en una fecha pasada'; RETURN; END IF;
      IF v_hasta < v_desde THEN notificacion := 'La fecha de fin no puede ser anterior a la de inicio'; RETURN; END IF;
      IF v_hasta < current_date THEN notificacion := 'La fecha de fin ya pasó'; RETURN; END IF;
      IF u.id_publicacion IS NULL AND (SELECT count(*) FROM web.publicaciones WHERE id_parroquia = v_p AND estado = 'PUBLICADA' AND (hasta IS NULL OR hasta >= current_date)) >= 30 THEN
        notificacion := 'Ya hay 30 publicaciones vigentes: retire alguna antes de agregar otra'; RETURN;
      END IF;
      IF u.id_publicacion IS NULL THEN
        INSERT INTO web.publicaciones (id_parroquia, tipo, titulo, texto, url, desde, hasta, estado, transaccion, id_creado_por)
        VALUES (v_p, (j ->> 'tipo')::integer, btrim(j ->> 'titulo'), NULLIF(btrim(COALESCE(j ->> 'texto', '')), ''), btrim(j ->> 'url'), v_desde, v_hasta, v_sig, v_tr, workflow.f_ctx_usuario())
        RETURNING id_publicacion INTO datoadicional;
      ELSE
        UPDATE web.publicaciones SET tipo = (j ->> 'tipo')::integer, titulo = btrim(j ->> 'titulo'), texto = NULLIF(btrim(COALESCE(j ->> 'texto', '')), ''), url = btrim(j ->> 'url'),
               desde = v_desde, hasta = v_hasta, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_publicacion = u.id_publicacion;
        datoadicional := u.id_publicacion;
      END IF;
      correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN v_desde > current_date THEN format('Guardada: se muestra desde el %s', to_char(v_desde, 'DD/MM/YYYY')) ELSE 'Publicación visible en la página' END;
    END $procedure$;

    -- Foto opcional de la publicación: devuelve la anterior para borrarla.
    CREATE FUNCTION web.f_foto_publicacion_asociar(p_id integer, p_archivo varchar, p_tipo varchar) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_antes varchar;
    BEGIN
      IF NOT workflow.f_tiene_rol('WEB_AVISOS') THEN RETURN jsonb_build_object('error', 'No tiene permiso'); END IF;
      SELECT foto_archivo INTO v_antes FROM web.publicaciones WHERE id_publicacion = p_id AND id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE;
      IF NOT FOUND THEN RETURN jsonb_build_object('error', 'No encontramos la publicación'); END IF;
      UPDATE web.publicaciones SET foto_archivo = p_archivo, foto_tipo = p_tipo, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_publicacion = p_id;
      RETURN jsonb_build_object('antes', v_antes);
    END $$;

    -- Foto para la página pública: sólo de una publicación que se está mostrando; o para quien la administra.
    CREATE FUNCTION web.f_foto_publicacion(p_slug varchar, p_id integer) RETURNS TABLE (archivo varchar, tipo varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT u.foto_archivo, u.foto_tipo FROM web.publicaciones u JOIN web.paginas w ON w.id_parroquia = u.id_parroquia
       WHERE u.id_publicacion = p_id AND u.foto_archivo IS NOT NULL
         AND CASE WHEN p_slug IS NULL THEN u.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('WEB_AVISOS')
                  ELSE w.slug = lower(p_slug) AND u.estado = 'PUBLICADA' AND u.desde <= current_date AND (u.hasta IS NULL OR u.hasta >= current_date) END
    $$;
  `);

  // La red de la parroquia lleva el nombre de la cuenta.
  pgm.sql(parche(F.gestion, [
    [`IF v_tipo.id_clasificador IS NULL THEN notificacion := 'Elija la red social'; RETURN; END IF;`,
     `IF v_tipo.id_clasificador IS NULL THEN notificacion := 'Elija la red social'; RETURN; END IF;
          IF length(btrim(COALESCE(x ->> 'cuenta', ''))) > 80 THEN notificacion := 'El nombre de la cuenta puede tener hasta 80 letras'; RETURN; END IF;`],
    [`INSERT INTO web.redes (id_parroquia, tipo, url) SELECT v_p, (y ->> 'tipo')::integer, btrim(y ->> 'url')`,
     `INSERT INTO web.redes (id_parroquia, tipo, url, cuenta) SELECT v_p, (y ->> 'tipo')::integer, btrim(y ->> 'url'), NULLIF(btrim(COALESCE(y ->> 'cuenta', '')), '')`],
  ]));
  pgm.sql(parche(F.pagina, [
    [`jsonb_build_object('tipo', r.tipo, 'url', r.url)`, `jsonb_build_object('tipo', r.tipo, 'url', r.url, 'cuenta', r.cuenta)`],
    [`'nuevo_aviso', CASE`, PUBLICACIONES_ADMIN],
  ]));
  pgm.sql(parche(F.publica, [
    [`jsonb_build_object('codigo', c.codigo, 'nombre', c.nombre, 'url', r.url)`, `jsonb_build_object('codigo', c.codigo, 'nombre', c.nombre, 'url', r.url, 'cuenta', r.cuenta)`],
    [`'avisos', CASE WHEN v_mod THEN`, PUBLICACIONES_PUBLICAS],
  ]));
};

export const down = (pgm) => {
  pgm.sql(`
    DO $restaura$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $restaura$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP FUNCTION web.f_foto_publicacion(varchar, integer);
    DROP FUNCTION web.f_foto_publicacion_asociar(integer, varchar, varchar);
    DROP PROCEDURE web.p_gestion_publicacion(text, boolean, text, integer, integer);
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla = 'PUBLICACIONES_WEB';
    DELETE FROM workflow.wf_transiciones WHERE tabla = 'PUBLICACIONES_WEB';
    DELETE FROM workflow.wf_transacciones WHERE tabla = 'PUBLICACIONES_WEB';
    DELETE FROM workflow.wf_estados WHERE tabla = 'PUBLICACIONES_WEB';
    DELETE FROM workflow.wf_tablas WHERE tabla = 'PUBLICACIONES_WEB';
    DROP TABLE web.publicaciones;
    ALTER TABLE web.redes DROP COLUMN cuenta;
    DROP PROCEDURE empresa.p_gestion_portal(text, boolean, text, integer, integer);
    DROP FUNCTION empresa.f_portal_admin();
    DROP FUNCTION empresa.f_quienes_somos();
    DROP FUNCTION empresa.f_redes_empresa();
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu = 128;
    DELETE FROM workflow.wf_menus WHERE nro_menu = 128;
    DROP TABLE empresa.redes_sociales;
    DELETE FROM parametricas.par_configuracion WHERE clave = 'QUIENES_SOMOS';
    DROP FUNCTION parametricas.f_error_red(integer, text);
    DELETE FROM web.redes WHERE tipo IN (SELECT h.id_clasificador FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                                          WHERE g.codigo = 'RED_SOCIAL' AND h.codigo IN ('X', 'TELEGRAM', 'THREADS', 'SPOTIFY'));
    DELETE FROM parametricas.par_clasificador h USING parametricas.par_clasificador g
     WHERE g.id_clasificador = h.id_padre AND g.codigo = 'RED_SOCIAL' AND h.codigo IN ('X', 'TELEGRAM', 'THREADS', 'SPOTIFY');
    UPDATE parametricas.par_clasificador h SET de_sistema = (h.codigo = 'WHATSAPP'), orden = CASE WHEN h.codigo = 'SITIO' THEN 6 ELSE h.orden END
      FROM parametricas.par_clasificador g WHERE g.id_clasificador = h.id_padre AND g.codigo = 'RED_SOCIAL';
  `);
};
