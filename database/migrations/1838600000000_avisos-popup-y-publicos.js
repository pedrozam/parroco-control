// Avisos de la empresa: días de publicación, popup con «Ya he leído», página pública y destinatarios internos.
//
// - Todo aviso se publica unos días (7 por defecto) contados desde que sale. Mientras está vigente se ve en la campana,
//   junto al botón de claro y oscuro, en el sistema y en el portal; el número rojo cuenta los que faltan leer.
// - Si lleva popup (por defecto sí, los primeros 3 días), se abre solo al entrar y obliga a pulsar «Ya he leído»; después
//   no vuelve a abrirse, pero se puede releer desde la campana hasta que termine su publicación.
// - Destinatarios: además de los titulares o todo el personal de parroquias y movimientos, el personal de la empresa,
//   los colaboradores aceptados (con cuenta, por su correo), los transcriptores y la página pública. La página pública no
//   manda correos y no sabe quién lo leyó: «Ya he leído» se recuerda en el navegador.
export const shorthands = undefined;

const MIG = '1838600000000';
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, workflow, parametricas`;
const PUEDE = `workflow.f_ctx_es_empresa() AND workflow.f_ctx_parroquia() IS NULL AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'AVISOS_EMPRESA')`;
const NEGAR = `RAISE EXCEPTION 'Operación denegada, no tiene permiso para realizar esta acción' USING ERRCODE = 'P0002';`;
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const DESTINATARIOS = ['TITULARES', 'TODOS', 'EMPRESA', 'COLABORADORES', 'TRANSCRIPTORES', 'PUBLICO'];
const LISTA = DESTINATARIOS.map(q).join(', ');
const ESTADOS_SUSCRIPCION = [['PRUEBA', 'Uso gratis'], ['AL_DIA', 'Al día'], ['POR_VENCER', 'Por vencer'], ['EN_GRACIA', 'Vencida, en días de gracia'],
  ['SOLO_CONSULTA', 'Sólo consulta'], ['SUSPENDIDA', 'Suspendida']];

const CONFIG = [
  ['AVISOS_DIAS_PUBLICACION', '7', 'Días que se publica un aviso de la empresa, por defecto'],
  ['AVISOS_DIAS_POPUP', '3', 'Días que un aviso sale como popup, por defecto (0: sin popup)'],
  ['AVISOS_DIAS_PUBLICACION_MAXIMO', '90', 'Máximo de días que se puede publicar un aviso de la empresa'],
];

const FUNCIONES = ['empresa.f_destinatarios_aviso(jsonb)', 'empresa.f_mis_avisos()', 'empresa.f_filtros_avisos()', 'empresa.f_listar_avisos()',
  'empresa.p_gestion_aviso(text,boolean,text,integer,integer)'];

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

const GESTION = [
  ['v_n integer;', `v_n integer;
      v_pub integer;
      v_max_pub integer := empresa.f_config_entero('AVISOS_DIAS_PUBLICACION_MAXIMO', 90);
      v_popup boolean := COALESCE(j ->> 'popup', 'false') = 'true';
      v_dpop integer;`],
  [`IF COALESCE(j ->> 'destinatarios', '') NOT IN ('TITULARES', 'TODOS') THEN notificacion := 'Elija a quién le llega'; RETURN; END IF;`,
   `IF COALESCE(j ->> 'destinatarios', '') NOT IN (${LISTA}) THEN notificacion := 'Elija a quién le llega'; RETURN; END IF;
      -- Sin días, los de la configuración; el popup sólo si se pide.
      IF COALESCE(NULLIF(j ->> 'dias_publicacion', ''), '0') !~ '^[0-9]{1,3}$' THEN notificacion := 'Indique cuántos días se publica el aviso'; RETURN; END IF;
      v_pub := COALESCE(NULLIF(NULLIF(j ->> 'dias_publicacion', ''), '0')::integer, empresa.f_config_entero('AVISOS_DIAS_PUBLICACION', 7));
      IF v_pub NOT BETWEEN 1 AND v_max_pub THEN notificacion := format('El aviso se publica de 1 a %s días', v_max_pub); RETURN; END IF;
      IF v_popup THEN
        IF COALESCE(j ->> 'dias_popup', '') !~ '^[0-9]{1,3}$' OR (j ->> 'dias_popup')::integer NOT BETWEEN 1 AND v_pub THEN
          notificacion := format('El popup sale de 1 a %s días: no más que la publicación', v_pub); RETURN;
        END IF;
        v_dpop := (j ->> 'dias_popup')::integer;
      END IF;`],
  [`-- Sin fecha sale ahora.`, `-- Los filtros de lugar sólo valen para parroquias y movimientos.
      IF j ->> 'destinatarios' NOT IN ('TITULARES', 'TODOS') THEN
        v_filtros := jsonb_build_object('destinatarios', j ->> 'destinatarios', 'tipos', '[]'::jsonb, 'circunscripciones', '[]'::jsonb, 'estados', '[]'::jsonb);
      END IF;
      -- Sin fecha sale ahora.`],
  [`IF v_n = 0 AND NULLIF(j ->> 'enviar_en', '') IS NULL THEN`, `IF v_n = 0 AND NULLIF(j ->> 'enviar_en', '') IS NULL AND j ->> 'destinatarios' <> 'PUBLICO' THEN`],
  [`INSERT INTO empresa.avisos (titulo, mensaje, filtros, enviar_en, estado, id_creado_por)
      VALUES (btrim(j ->> 'titulo'), btrim(j ->> 'mensaje'), v_filtros, v_cuando, 'PROGRAMADO', workflow.f_ctx_usuario())`,
   `INSERT INTO empresa.avisos (titulo, mensaje, filtros, enviar_en, estado, id_creado_por, dias_publicacion, popup, dias_popup)
      VALUES (btrim(j ->> 'titulo'), btrim(j ->> 'mensaje'), v_filtros, v_cuando, 'PROGRAMADO', workflow.f_ctx_usuario(), v_pub, v_popup, v_dpop)`],
  [`notificacion := CASE WHEN NULLIF(j ->> 'enviar_en', '') IS NULL THEN format('Aviso en camino a %s persona(s)', v_n)`,
   `notificacion := CASE WHEN NULLIF(j ->> 'enviar_en', '') IS NULL AND j ->> 'destinatarios' = 'PUBLICO' THEN format('Aviso publicado en la página pública por %s día(s)', v_pub)
                           WHEN NULLIF(j ->> 'enviar_en', '') IS NULL THEN format('Aviso en camino a %s persona(s)', v_n)`],
];

// Personas de la empresa con un perfil propio de ella (no la cuenta automática ni los transcriptores, que van aparte).
const EMPRESA = `SELECT pu.id_usuario FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_perfiles f ON f.perfil = pu.perfil
                  WHERE pu.estado_wf = 'ACTIVO' AND f.grupo_confidencialidad = 'EMPRESA' AND pu.perfil NOT IN ('OPERADOR_TRANSCRIPCION', 'REGISTRO_AUTOMATICO')`;
const COLABORADORES = (codigo) => `SELECT lower(c.correo) FROM empresa.colaboradores c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
                  WHERE c.estado = 'ACEPTADO'${codigo ? ` AND t.codigo = '${codigo}'` : ''}`;
const VIGENTE = `now() < v.enviar_en + make_interval(days => v.dias_publicacion)`;

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${FUNCIONES.map(q).join(', ')}]) f;

    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ${CONFIG.map(([c, v, d]) => `(${q(c)}, ${q(v)}, ${q(d)}, true, 'ENTERO', 'SISTEMA')`).join(',\n      ')};

    ALTER TABLE empresa.avisos ADD COLUMN dias_publicacion smallint NOT NULL DEFAULT 7 CHECK (dias_publicacion BETWEEN 1 AND 365),
                               ADD COLUMN popup boolean NOT NULL DEFAULT false,
                               ADD COLUMN dias_popup smallint,
                               ADD CONSTRAINT ck_aviso_popup CHECK ((popup AND dias_popup BETWEEN 1 AND dias_publicacion) OR (NOT popup AND dias_popup IS NULL));
    COMMENT ON COLUMN empresa.avisos.dias_publicacion IS 'Días que se ve en la campana, desde que sale';
    COMMENT ON COLUMN empresa.avisos.dias_popup IS 'Días que se abre solo como popup hasta que la persona pulsa «Ya he leído»';

    CREATE OR REPLACE FUNCTION empresa.f_destinatarios_aviso(p_filtros jsonb) RETURNS TABLE (id_usuario integer)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH lugares AS (
        SELECT pa.id_parroquia, s.id_titular
          FROM parroquia.parroquias pa JOIN empresa.suscripciones s ON s.id_suscripcion = pa.id_suscripcion
         WHERE pa.estado = 'ACTIVA' AND pa.tipo <> 'EMPRESA'
           AND (jsonb_array_length(COALESCE(p_filtros -> 'tipos', '[]')) = 0 OR pa.tipo IN (SELECT jsonb_array_elements_text(p_filtros -> 'tipos')))
           AND (jsonb_array_length(COALESCE(p_filtros -> 'circunscripciones', '[]')) = 0
                OR pa.id_circunscripcion IN (SELECT jsonb_array_elements_text(p_filtros -> 'circunscripciones')::integer))
           AND (jsonb_array_length(COALESCE(p_filtros -> 'estados', '[]')) = 0
                OR empresa.f_situacion(s.id_suscripcion) ->> 'estado' IN (SELECT jsonb_array_elements_text(p_filtros -> 'estados')))
      )
      SELECT DISTINCT u.id_usuario FROM workflow.wf_usuario u
       WHERE u.estado_wf = 'ACTIVO' AND u.password_hash IS NOT NULL
         AND CASE COALESCE(p_filtros ->> 'destinatarios', 'TITULARES')
               WHEN 'TODOS' THEN u.id_usuario IN (SELECT pu.id_usuario FROM workflow.wf_perfiles_usuario pu JOIN lugares l ON l.id_parroquia = pu.id_parroquia
                                                   WHERE pu.estado_wf = 'ACTIVO' AND pu.perfil <> 'PARTICIPANTE')
               WHEN 'TITULARES' THEN u.id_usuario IN (SELECT l.id_titular FROM lugares l)
               WHEN 'EMPRESA' THEN u.id_usuario IN (${EMPRESA})
               WHEN 'COLABORADORES' THEN lower(u.correo) IN (${COLABORADORES()})
               WHEN 'TRANSCRIPTORES' THEN u.id_usuario IN (SELECT pu.id_usuario FROM workflow.wf_perfiles_usuario pu WHERE pu.estado_wf = 'ACTIVO' AND pu.perfil = 'OPERADOR_TRANSCRIPCION')
                                          OR lower(u.correo) IN (${COLABORADORES('TRANSCRIPTOR')})
               ELSE false END
    $$;

    -- Los avisos vigentes de la persona, para la campana: los no leídos cuentan, y el popup se abre mientras toca.
    CREATE OR REPLACE FUNCTION empresa.f_mis_avisos() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', v.id_aviso, 'titulo', v.titulo, 'mensaje', v.mensaje, 'fecha', v.enviar_en, 'leido', d.leido_en IS NOT NULL,
               'popup', COALESCE(v.popup AND d.leido_en IS NULL AND now() < v.enviar_en + make_interval(days => v.dias_popup), false),
               'hasta', v.enviar_en + make_interval(days => v.dias_publicacion)) ORDER BY v.enviar_en DESC), '[]'::jsonb)
        FROM empresa.aviso_destinatarios d JOIN empresa.avisos v ON v.id_aviso = d.id_aviso
       WHERE d.id_usuario = workflow.f_ctx_usuario() AND v.estado IN ('ENVIANDO', 'ENVIADO') AND ${VIGENTE}
    $$;

    -- Los de la página pública, vigentes. Lo leído lo recuerda cada navegador.
    CREATE FUNCTION empresa.f_avisos_publicos() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', v.id_aviso, 'titulo', v.titulo, 'mensaje', v.mensaje, 'fecha', v.enviar_en,
               'popup_hasta', CASE WHEN v.popup THEN v.enviar_en + make_interval(days => v.dias_popup) END,
               'hasta', v.enviar_en + make_interval(days => v.dias_publicacion)) ORDER BY v.enviar_en DESC), '[]'::jsonb)
        FROM empresa.avisos v
       WHERE v.filtros ->> 'destinatarios' = 'PUBLICO' AND v.estado IN ('ENVIANDO', 'ENVIADO') AND v.enviar_en <= now() AND ${VIGENTE}
    $$;

    CREATE OR REPLACE FUNCTION empresa.f_filtros_avisos() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF NOT (${PUEDE}) THEN ${NEGAR} END IF;
      RETURN jsonb_build_object(
        'estados', '${JSON.stringify(ESTADOS_SUSCRIPCION.map(([id, nombre]) => ({ id, nombre })))}'::jsonb,
        'diocesis', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', e.id_circunscripcion, 'nombre', e.nombre,
                                                                  'descripcion', (SELECT count(*) || ' lugar(es)' FROM parroquia.parroquias p WHERE p.id_circunscripcion = e.id_circunscripcion AND p.estado = 'ACTIVA'))
                                               ORDER BY e.nombre), '[]'::jsonb)
                       FROM parametricas.par_eclesiastico e WHERE EXISTS (SELECT 1 FROM parroquia.parroquias p WHERE p.id_circunscripcion = e.id_circunscripcion)),
        'dias_programar', empresa.f_config_entero('AVISOS_DIAS_PROGRAMAR', 90),
        'dias_publicacion', empresa.f_config_entero('AVISOS_DIAS_PUBLICACION', 7),
        'dias_popup', empresa.f_config_entero('AVISOS_DIAS_POPUP', 3),
        'dias_maximo', empresa.f_config_entero('AVISOS_DIAS_PUBLICACION_MAXIMO', 90));
    END $$;

    CREATE OR REPLACE FUNCTION empresa.f_listar_avisos() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF NOT (${PUEDE}) THEN ${NEGAR} END IF;
      RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id_aviso, 'titulo', a.titulo, 'mensaje', a.mensaje, 'filtros', a.filtros, 'enviar_en', a.enviar_en,
                'estado', a.estado, 'total', a.total, 'enviado_en', a.enviado_en, 'por', u.nombres || ' ' || u.apellidos, 'fecha', a.fecha_creado,
                'dias_publicacion', a.dias_publicacion, 'popup', a.popup, 'dias_popup', a.dias_popup,
                'hasta', a.enviar_en + make_interval(days => a.dias_publicacion),
                'vigente', a.estado IN ('ENVIANDO', 'ENVIADO') AND now() < a.enviar_en + make_interval(days => a.dias_publicacion),
                'correos', (SELECT count(*) FROM empresa.aviso_destinatarios d WHERE d.id_aviso = a.id_aviso AND d.correo_enviado_en IS NOT NULL),
                'errores', (SELECT count(*) FROM empresa.aviso_destinatarios d WHERE d.id_aviso = a.id_aviso AND d.correo_error IS NOT NULL),
                'leidos', (SELECT count(*) FROM empresa.aviso_destinatarios d WHERE d.id_aviso = a.id_aviso AND d.leido_en IS NOT NULL)) ORDER BY a.enviar_en DESC), '[]'::jsonb)
                FROM empresa.avisos a LEFT JOIN workflow.wf_usuario u ON u.id_usuario = a.id_creado_por);
    END $$;
  `);
  pgm.sql(parche('empresa.p_gestion_aviso(text,boolean,text,integer,integer)', GESTION));
};

export const down = (pgm) => {
  pgm.sql(`
    DO $volver$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $volver$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP FUNCTION empresa.f_avisos_publicos();
    DELETE FROM empresa.avisos WHERE filtros ->> 'destinatarios' NOT IN ('TITULARES', 'TODOS');
    ALTER TABLE empresa.avisos DROP CONSTRAINT ck_aviso_popup, DROP COLUMN dias_popup, DROP COLUMN popup, DROP COLUMN dias_publicacion;
    DELETE FROM parametricas.par_configuracion WHERE clave IN (${CONFIG.map((c) => q(c[0])).join(', ')});
  `);
};
