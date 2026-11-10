// Base de conocimiento y tickets de soporte.
// - Artículos de ayuda: cada uno elige si es público (portal, sin sesión) o sólo para usuarios, y opcionalmente para qué
//   perfiles. Se agrupan por módulo (clasificador MODULO_AYUDA, con las rutas de cada módulo) para mostrar en cada
//   pantalla la ayuda de su módulo. Los lectores marcan si les sirvió; las búsquedas sin resultado quedan para ver qué falta.
// - Tickets: los abre el personal de parroquias y movimientos (no los participantes de viajes); los ve quien lo abrió y el
//   titular del lugar. Soporte (Superadministrador y Soporte) responde, adjunta artículos y archivos, y asigna. Una
//   consulta del portal se convierte en ticket y la persona sigue por un enlace privado que llega por correo.
// - Resuelto: el solicitante confirma y califica de 1 a 5, o responde y se reabre; si no hace nada, se cierra solo a los
//   TICKET_DIAS_CIERRE días.
export const shorthands = undefined;

const MIG = '1837300000000';
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, workflow, parametricas`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
      INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const NEGAR = `RAISE EXCEPTION 'Operación denegada, no tiene permiso para realizar esta acción' USING ERRCODE = 'P0002';`;
const AUD = `id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz`;

// Módulos de la ayuda: sus rutas salen de los menús de cada módulo, más las que se indican aquí.
const MODULOS = [
  ['GENERAL', 'Inicio y mi cuenta', ['/mi-cuenta', '/elegir-parroquia']], ['PERSONAS', 'Feligreses', []], ['SACRAMENTOS', 'Sacramentos y catequesis', []],
  ['MISAS', 'Misas y agenda', []], ['COBROS', 'Cobros', []], ['CONTABILIDAD', 'Contabilidad', []], ['ARQUIDIOCESIS', 'Arquidiócesis', []],
  ['BIENES', 'Inmuebles y activos', []], ['PARROQUIA', 'Mi parroquia', []], ['PEREGRINACIONES', 'Peregrinaciones', []],
  ['PASTORAL', 'Calendario pastoral', []], ['PERSONAL', 'Personal', []], ['GRUPOS', 'Grupos', []], ['CAMPANAS', 'Campañas', []],
  ['WEB', 'Página web', []], ['EMPRESA', 'Administración del sistema', []],
];

// Palabras que no ayudan a buscar (ya sin acentos).
const RELLENO = ['para', 'como', 'que', 'los', 'las', 'una', 'uno', 'unos', 'unas', 'del', 'con', 'por', 'sin', 'mas', 'pero', 'sus', 'este', 'esta', 'esto',
  'estos', 'estas', 'ese', 'esa', 'eso', 'hay', 'puedo', 'puede', 'pueden', 'quiero', 'tengo', 'tiene', 'hacer', 'hago', 'cual', 'donde', 'cuando', 'mis',
  'sobre', 'entre', 'son', 'ser', 'fue', 'muy', 'tambien', 'porque', 'nos', 'les', 'todo', 'todos', 'algo', 'cada', 'cosa', 'favor', 'hola', 'gracias',
  'necesito', 'ayuda', 'problema', 'sale', 'estan', 'tenemos', 'podemos'];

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
const F = { bloqueo: 'empresa.f_bloqueo_escritura(character varying)', soporte: 'empresa.f_soporte_admin()' };

const ADJUNTOS = `SELECT COALESCE(array_agg(DISTINCT x::integer), '{}') FROM jsonb_array_elements_text(COALESCE(j -> 'adjuntos', '[]')) x WHERE x ~ '^[0-9]{1,9}$'`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${Object.values(F).map(q).join(', ')}]) f;

    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ('TICKET_DIAS_CIERRE', '7', 'Días tras los que un ticket resuelto se cierra solo si el solicitante no responde', true, 'ENTERO', 'SISTEMA'),
      ('TICKET_ENLACE_DIAS', '30', 'Días que vale el enlace con el que una persona sin cuenta sigue su ticket', true, 'ENTERO', 'SISTEMA');

    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES ('SOPORTE_EMPRESA', 'EMPRESA', 'Atiende los tickets de soporte y escribe los artículos de ayuda');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado) VALUES ('SUPERADMIN', 'SOPORTE_EMPRESA', true), ('SOPORTE', 'SOPORTE_EMPRESA', true);
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES
      (117, 'EMPRESA', 90, 'Tickets de soporte', '/empresa/tickets', 'confirmation_number', 7),
      (118, 'EMPRESA', 90, 'Artículos de ayuda', '/empresa/ayuda', 'menu_book', 8),
      (119, 'GENERAL', NULL, 'Ayuda y soporte', '/ayuda', 'help', 99);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('SOPORTE_EMPRESA', 117), ('SOPORTE_EMPRESA', 118), ('INICIO', 119);

    -- Módulos de la ayuda, con las rutas de sus menús.
    WITH r AS (
      INSERT INTO parametricas.par_clasificador (codigo, nombre, descripcion, transaccion, edicion)
      VALUES ('MODULO_AYUDA', 'Módulos de la ayuda', 'Agrupan los artículos de ayuda; sus rutas deciden qué artículos se ofrecen en cada pantalla', 'CREAR_CLASIFICADOR', 'SOLO_VER')
      RETURNING id_clasificador)
    INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, transaccion, de_sistema)
    SELECT r.id_clasificador, m.codigo, m.nombre, m.orden,
           jsonb_build_object('rutas', (SELECT COALESCE(jsonb_agg(DISTINCT x), '[]'::jsonb) FROM (
             SELECT w.ruta x FROM workflow.wf_menus w WHERE w.modulo = m.codigo AND w.ruta IS NOT NULL
             UNION SELECT jsonb_array_elements_text(m.extra)) z)), 'CREAR_CLASIFICADOR', true
      FROM r, (VALUES ${MODULOS.map(([c, nom, extra], i) => `(${q(c)}, ${q(nom)}, ${i + 1}, ${q(JSON.stringify(extra))}::jsonb)`).join(', ')}) m(codigo, nombre, orden, extra);

    -- ------------------------------------------------------------------ artículos
    CREATE TABLE empresa.ayuda_articulos (
      id_articulo integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      titulo varchar(160) NOT NULL,
      resumen varchar(300) NOT NULL,
      contenido text NOT NULL CHECK (length(contenido) <= 20000),
      modulos integer[] NOT NULL DEFAULT '{}',
      publico boolean NOT NULL DEFAULT false,
      perfiles varchar(40)[] NOT NULL DEFAULT '{}',
      estado varchar(10) NOT NULL DEFAULT 'BORRADOR' CHECK (estado IN ('BORRADOR', 'PUBLICADO', 'ARCHIVADO')),
      vistas integer NOT NULL DEFAULT 0,
      fecha_publicado timestamptz,
      ${AUD}
    );
    CREATE TABLE empresa.ayuda_votos (
      id_articulo integer NOT NULL REFERENCES empresa.ayuda_articulos (id_articulo) ON DELETE CASCADE,
      clave varchar(80) NOT NULL,
      util boolean NOT NULL,
      fecha timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (id_articulo, clave)
    );
    -- Sólo las búsquedas que no encontraron nada: muestran qué artículos faltan.
    CREATE TABLE empresa.ayuda_busquedas (
      id_busqueda integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      texto varchar(120) NOT NULL,
      publico boolean NOT NULL,
      fecha timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX ix_ayuda_busquedas_fecha ON empresa.ayuda_busquedas (fecha);
    REVOKE ALL ON empresa.ayuda_articulos, empresa.ayuda_votos, empresa.ayuda_busquedas FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON empresa.ayuda_articulos FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_articulo');
    INSERT INTO workflow.wf_auditoria_tablas (esquema, tabla, modulo, descripcion) VALUES ('empresa', 'ayuda_articulos', 'Empresa', 'Artículos de ayuda');

    -- ------------------------------------------------------------------ tickets
    CREATE TABLE empresa.tickets_soporte (
      id_ticket integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      asunto varchar(160) NOT NULL,
      id_tema integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      origen varchar(8) NOT NULL CHECK (origen IN ('USUARIO', 'PORTAL')),
      id_parroquia integer REFERENCES parroquia.parroquias (id_parroquia),
      id_usuario integer REFERENCES workflow.wf_usuario (id_usuario),
      nombre varchar(160),
      correo varchar(200),
      telefono varchar(20),
      id_consulta integer REFERENCES empresa.consultas_soporte (id_consulta),
      id_asignado integer REFERENCES workflow.wf_usuario (id_usuario),
      estado varchar(12) NOT NULL CHECK (estado IN ('ABIERTO', 'EN_ATENCION', 'ESPERANDO', 'RESUELTO', 'CERRADO')),
      token_hash varchar(64),
      token_vence timestamptz,
      calificacion smallint CHECK (calificacion BETWEEN 1 AND 5),
      comentario varchar(500),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      fecha_actividad timestamptz NOT NULL DEFAULT now(),
      fecha_resuelto timestamptz,
      fecha_cerrado timestamptz,
      cierre_automatico boolean NOT NULL DEFAULT false,
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz,
      CHECK (origen = 'PORTAL' OR (id_usuario IS NOT NULL AND id_parroquia IS NOT NULL)),
      CHECK (origen = 'USUARIO' OR correo IS NOT NULL)
    );
    CREATE UNIQUE INDEX ux_tickets_token ON empresa.tickets_soporte (token_hash) WHERE token_hash IS NOT NULL;
    CREATE UNIQUE INDEX ux_tickets_consulta ON empresa.tickets_soporte (id_consulta) WHERE id_consulta IS NOT NULL;
    CREATE INDEX ix_tickets_lugar ON empresa.tickets_soporte (id_parroquia, fecha_actividad DESC);
    CREATE INDEX ix_tickets_estado ON empresa.tickets_soporte (estado, fecha_actividad DESC);
    CREATE TABLE empresa.ticket_mensajes (
      id_mensaje integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      id_ticket integer NOT NULL REFERENCES empresa.tickets_soporte (id_ticket),
      autor varchar(8) NOT NULL CHECK (autor IN ('USUARIO', 'SOPORTE', 'SISTEMA')),
      id_usuario integer REFERENCES workflow.wf_usuario (id_usuario),
      texto varchar(4000) NOT NULL,
      id_articulo integer REFERENCES empresa.ayuda_articulos (id_articulo),
      fecha timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX ix_ticket_mensajes ON empresa.ticket_mensajes (id_ticket, id_mensaje);
    -- Un adjunto se sube antes de enviar el mensaje y queda pendiente (sin mensaje) hasta un día.
    CREATE TABLE empresa.ticket_adjuntos (
      id_adjunto integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      id_mensaje integer REFERENCES empresa.ticket_mensajes (id_mensaje),
      id_ticket integer REFERENCES empresa.tickets_soporte (id_ticket),
      id_usuario integer REFERENCES workflow.wf_usuario (id_usuario),
      archivo varchar(80) NOT NULL,
      tipo varchar(40) NOT NULL,
      nombre varchar(160) NOT NULL,
      tamano integer NOT NULL,
      fecha timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX ix_ticket_adjuntos_mensaje ON empresa.ticket_adjuntos (id_mensaje);
    REVOKE ALL ON empresa.tickets_soporte, empresa.ticket_mensajes, empresa.ticket_adjuntos FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON empresa.tickets_soporte FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_ticket');
    INSERT INTO workflow.wf_auditoria_tablas (esquema, tabla, modulo, descripcion) VALUES ('empresa', 'tickets_soporte', 'Empresa', 'Tickets de soporte');

    -- ------------------------------------------------------------------ permisos
    CREATE FUNCTION empresa.f_es_soporte() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT workflow.f_ctx_es_empresa() AND workflow.f_ctx_parroquia() IS NULL
         AND COALESCE(workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'SOPORTE_EMPRESA'), false)
    $$;
    -- El personal del lugar abre tickets; los participantes de viajes, no.
    CREATE FUNCTION empresa.f_puede_abrir_ticket() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT workflow.f_ctx_parroquia() IS NOT NULL AND workflow.f_ctx_parroquia() IS DISTINCT FROM parroquia.f_lugar_empresa()
         AND EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario pu WHERE pu.id_usuario = workflow.f_ctx_usuario() AND pu.id_parroquia = workflow.f_ctx_parroquia()
                        AND pu.estado_wf = 'ACTIVO' AND pu.perfil <> 'PARTICIPANTE')
    $$;
    CREATE FUNCTION empresa.f_es_titular_ctx() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil
                      WHERE pu.id_usuario = workflow.f_ctx_usuario() AND pu.id_parroquia = workflow.f_ctx_parroquia() AND pu.estado_wf = 'ACTIVO' AND p.es_titular)
    $$;
    -- Quien lo abrió y el titular del lugar.
    CREATE FUNCTION empresa.f_ticket_visible(p_ticket integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT EXISTS (SELECT 1 FROM empresa.tickets_soporte t WHERE t.id_ticket = p_ticket AND t.origen = 'USUARIO' AND t.id_parroquia = workflow.f_ctx_parroquia()
                        AND (t.id_usuario = workflow.f_ctx_usuario() OR empresa.f_es_titular_ctx()))
    $$;
    CREATE FUNCTION empresa.f_ticket_por_token(p_hash text) RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT id_ticket FROM empresa.tickets_soporte WHERE p_hash ~ '^[0-9a-f]{64}$' AND token_hash = p_hash AND token_vence > now()
    $$;

    CREATE FUNCTION empresa.f_codigo_ticket(p_id integer) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT 'S-' || lpad(p_id::text, 5, '0') $$;
    CREATE FUNCTION empresa.f_estado_ticket(p_estado text, p_vista text) RETURNS jsonb
    LANGUAGE sql IMMUTABLE AS $$
      SELECT CASE p_estado
        WHEN 'ABIERTO' THEN '{"nombre": "Nuevo", "tono": "info"}'::jsonb
        WHEN 'EN_ATENCION' THEN '{"nombre": "En atención", "tono": "info"}'::jsonb
        WHEN 'ESPERANDO' THEN CASE WHEN p_vista = 'SOPORTE' THEN '{"nombre": "Esperando al solicitante", "tono": "neutro"}'::jsonb
                                   ELSE '{"nombre": "Esperando su respuesta", "tono": "alerta"}'::jsonb END
        WHEN 'RESUELTO' THEN CASE WHEN p_vista = 'SOPORTE' THEN '{"nombre": "Resuelto", "tono": "exito"}'::jsonb
                                  ELSE '{"nombre": "Resuelto: confírmelo", "tono": "exito"}'::jsonb END
        ELSE '{"nombre": "Cerrado", "tono": "neutro"}'::jsonb END
    $$;

    -- Un ticket con su conversación. La vista SOPORTE agrega los datos de contacto.
    CREATE FUNCTION empresa.f_ticket_json(p_ticket integer, p_vista text) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('id', t.id_ticket, 'codigo', empresa.f_codigo_ticket(t.id_ticket), 'asunto', t.asunto, 'id_tema', t.id_tema, 'tema', te.nombre,
               'origen', t.origen, 'estado', t.estado, 'estado_nombre', empresa.f_estado_ticket(t.estado, p_vista) ->> 'nombre',
               'estado_tono', empresa.f_estado_ticket(t.estado, p_vista) ->> 'tono',
               'solicitante', COALESCE(u.nombres || ' ' || u.apellidos, t.nombre), 'lugar', pa.nombre,
               'correo', CASE WHEN p_vista = 'SOPORTE' THEN COALESCE(u.correo::text, t.correo) END,
               'telefono', CASE WHEN p_vista = 'SOPORTE' THEN t.telefono END,
               'id_asignado', t.id_asignado, 'asignado', a.nombres || ' ' || a.apellidos,
               'calificacion', t.calificacion, 'comentario', t.comentario, 'fecha', t.fecha_creado, 'fecha_actividad', t.fecha_actividad,
               'cierre_el', CASE WHEN t.estado = 'RESUELTO' THEN t.fecha_resuelto + make_interval(days => empresa.f_config_entero('TICKET_DIAS_CIERRE', 7)) END,
               'cierre_automatico', t.cierre_automatico,
               'mensajes', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', m.id_mensaje, 'autor', m.autor,
                    'nombre', CASE m.autor WHEN 'SOPORTE' THEN 'Soporte' || COALESCE(' · ' || mu.nombres, '') WHEN 'SISTEMA' THEN 'Párroco Control'
                                           ELSE COALESCE(mu.nombres || ' ' || mu.apellidos, t.nombre) END,
                    'texto', m.texto, 'fecha', m.fecha,
                    'articulo', CASE WHEN ar.id_articulo IS NOT NULL THEN jsonb_build_object('id', ar.id_articulo, 'titulo', ar.titulo, 'resumen', ar.resumen, 'contenido', ar.contenido) END,
                    'adjuntos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id_adjunto, 'nombre', x.nombre, 'tipo', x.tipo) ORDER BY x.id_adjunto), '[]'::jsonb)
                                   FROM empresa.ticket_adjuntos x WHERE x.id_mensaje = m.id_mensaje)) ORDER BY m.id_mensaje), '[]'::jsonb)
                  FROM empresa.ticket_mensajes m LEFT JOIN workflow.wf_usuario mu ON mu.id_usuario = m.id_usuario
                  LEFT JOIN empresa.ayuda_articulos ar ON ar.id_articulo = m.id_articulo
                 WHERE m.id_ticket = t.id_ticket))
        FROM empresa.tickets_soporte t JOIN parametricas.par_clasificador te ON te.id_clasificador = t.id_tema
        LEFT JOIN workflow.wf_usuario u ON u.id_usuario = t.id_usuario LEFT JOIN workflow.wf_usuario a ON a.id_usuario = t.id_asignado
        LEFT JOIN parroquia.parroquias pa ON pa.id_parroquia = t.id_parroquia
       WHERE t.id_ticket = p_ticket
    $$;
    REVOKE EXECUTE ON FUNCTION empresa.f_ticket_json(integer, text) FROM PUBLIC, pc_app;

    CREATE FUNCTION empresa.f_resumen_ticket(t empresa.tickets_soporte, p_vista text) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('id', t.id_ticket, 'codigo', empresa.f_codigo_ticket(t.id_ticket), 'asunto', t.asunto,
               'tema', (SELECT nombre FROM parametricas.par_clasificador WHERE id_clasificador = t.id_tema), 'origen', t.origen,
               'lugar', (SELECT nombre FROM parroquia.parroquias WHERE id_parroquia = t.id_parroquia),
               'solicitante', COALESCE((SELECT u.nombres || ' ' || u.apellidos FROM workflow.wf_usuario u WHERE u.id_usuario = t.id_usuario), t.nombre),
               'id_asignado', t.id_asignado, 'asignado', (SELECT u.nombres || ' ' || u.apellidos FROM workflow.wf_usuario u WHERE u.id_usuario = t.id_asignado),
               'estado', t.estado, 'estado_nombre', empresa.f_estado_ticket(t.estado, p_vista) ->> 'nombre', 'estado_tono', empresa.f_estado_ticket(t.estado, p_vista) ->> 'tono',
               'calificacion', t.calificacion, 'fecha', t.fecha_creado, 'fecha_actividad', t.fecha_actividad,
               'mensajes', (SELECT count(*) FROM empresa.ticket_mensajes m WHERE m.id_ticket = t.id_ticket))
    $$;
    REVOKE EXECUTE ON FUNCTION empresa.f_resumen_ticket(empresa.tickets_soporte, text) FROM PUBLIC, pc_app;

    -- Los adjuntos de un mensaje: hasta 3, pendientes, de hace menos de un día y subidos por quien escribe.
    CREATE FUNCTION empresa.f_adjuntos_validos(p_ids integer[], p_usuario integer, p_ticket integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT cardinality(p_ids) <= 3 AND (SELECT count(*) FROM empresa.ticket_adjuntos x WHERE x.id_adjunto = ANY (p_ids) AND x.id_mensaje IS NULL
             AND x.fecha > now() - interval '1 day'
             AND CASE WHEN p_usuario IS NULL THEN x.id_usuario IS NULL AND x.id_ticket = p_ticket ELSE x.id_usuario = p_usuario END) = cardinality(p_ids)
    $$;
    CREATE FUNCTION empresa.f_agregar_mensaje(p_ticket integer, p_autor text, p_usuario integer, p_texto text, p_articulo integer, p_adjuntos integer[]) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v integer;
    BEGIN
      INSERT INTO empresa.ticket_mensajes (id_ticket, autor, id_usuario, texto, id_articulo) VALUES (p_ticket, p_autor, p_usuario, p_texto, p_articulo) RETURNING id_mensaje INTO v;
      UPDATE empresa.ticket_adjuntos SET id_mensaje = v, id_ticket = p_ticket WHERE id_adjunto = ANY (p_adjuntos) AND id_mensaje IS NULL;
      UPDATE empresa.tickets_soporte SET fecha_actividad = now() WHERE id_ticket = p_ticket;
      RETURN v;
    END $$;
    REVOKE EXECUTE ON FUNCTION empresa.f_agregar_mensaje(integer, text, integer, text, integer, integer[]) FROM PUBLIC, pc_app;

    -- Lo que hace quien pidió ayuda (con cuenta o por el enlace): responder o confirmar. Devuelve el mensaje de error o null.
    CREATE FUNCTION empresa.f_accion_solicitante(p_ticket integer, p_usuario integer, j jsonb) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      t empresa.tickets_soporte%ROWTYPE;
      v_texto text := btrim(COALESCE(j ->> 'texto', ''));
      v_adj integer[];
    BEGIN
      SELECT * INTO t FROM empresa.tickets_soporte WHERE id_ticket = p_ticket FOR UPDATE;
      ${ADJUNTOS} INTO v_adj;
      IF j ->> 'transaccion' = 'RESPONDER_TICKET' THEN
        IF t.estado = 'CERRADO' THEN RETURN jsonb_build_object('error', 'El ticket está cerrado: si necesita más ayuda, abra uno nuevo'); END IF;
        IF length(v_texto) NOT BETWEEN 2 AND 4000 THEN RETURN jsonb_build_object('error', 'Escriba su mensaje (hasta 4.000 caracteres)'); END IF;
        IF NOT empresa.f_adjuntos_validos(v_adj, p_usuario, t.id_ticket) THEN RETURN jsonb_build_object('error', 'Adjunte hasta 3 archivos, subidos hace menos de un día'); END IF;
        PERFORM empresa.f_agregar_mensaje(t.id_ticket, 'USUARIO', p_usuario, v_texto, NULL, v_adj);
        UPDATE empresa.tickets_soporte SET estado = CASE WHEN t.estado = 'ABIERTO' THEN 'ABIERTO' ELSE 'EN_ATENCION' END, fecha_resuelto = NULL,
               id_modificado_por = p_usuario, fecha_modificado = now() WHERE id_ticket = t.id_ticket;
        RETURN jsonb_build_object('mensaje', CASE WHEN t.estado = 'RESUELTO' THEN 'Mensaje enviado: el ticket vuelve a atención' ELSE 'Mensaje enviado' END);
      END IF;
      IF j ->> 'transaccion' = 'CONFIRMAR_TICKET' THEN
        IF t.estado <> 'RESUELTO' THEN RETURN jsonb_build_object('error', 'Sólo se confirma un ticket resuelto'); END IF;
        IF COALESCE(j ->> 'calificacion', '') !~ '^[1-5]$' THEN RETURN jsonb_build_object('error', 'Califique la atención de 1 a 5'); END IF;
        UPDATE empresa.tickets_soporte SET estado = 'CERRADO', calificacion = (j ->> 'calificacion')::smallint, comentario = NULLIF(left(btrim(j ->> 'comentario'), 500), ''),
               fecha_cerrado = now(), id_modificado_por = p_usuario, fecha_modificado = now() WHERE id_ticket = t.id_ticket;
        RETURN jsonb_build_object('mensaje', 'Gracias por su calificación: el ticket quedó cerrado');
      END IF;
      RETURN jsonb_build_object('error', 'Operación denegada, no tiene permiso para realizar esta acción');
    END $$;
    REVOKE EXECUTE ON FUNCTION empresa.f_accion_solicitante(integer, integer, jsonb) FROM PUBLIC, pc_app;

    -- ------------------------------------------------------------------ tickets: personal de la parroquia
    CREATE FUNCTION empresa.f_mis_tickets() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('puede_abrir', empresa.f_puede_abrir_ticket(), 'titular', empresa.f_es_titular_ctx(),
        'temas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre) ORDER BY c.orden), '[]'::jsonb) FROM parametricas.f_clasificador('TEMA_SOPORTE') c),
        'tickets', (SELECT COALESCE(jsonb_agg(empresa.f_resumen_ticket(t, 'USUARIO') ORDER BY t.fecha_actividad DESC), '[]'::jsonb) FROM empresa.tickets_soporte t
                     WHERE t.origen = 'USUARIO' AND t.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_ctx_parroquia() IS NOT NULL
                       AND (t.id_usuario = workflow.f_ctx_usuario() OR empresa.f_es_titular_ctx())))
    $$;
    CREATE FUNCTION empresa.f_ticket(p_ticket integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT CASE WHEN empresa.f_ticket_visible(p_ticket) THEN empresa.f_ticket_json(p_ticket, 'USUARIO') END $$;

    CREATE PROCEDURE empresa.p_gestion_mi_ticket(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_texto text := btrim(COALESCE(j ->> 'texto', ''));
      v_adj integer[];
      v_id integer;
      r jsonb;
    BEGIN
      IF NOT empresa.f_puede_abrir_ticket() THEN ${DENEGADO} END IF;
      ${ADJUNTOS} INTO v_adj;
      IF j ->> 'transaccion' = 'CREAR_TICKET' THEN
        IF length(btrim(COALESCE(j ->> 'asunto', ''))) NOT BETWEEN 5 AND 160 THEN notificacion := 'Escriba el asunto (de 5 a 160 caracteres)'; RETURN; END IF;
        IF COALESCE(j ->> 'id_tema', '') !~ '^[0-9]{1,9}$' OR NOT EXISTS (SELECT 1 FROM parametricas.f_clasificador('TEMA_SOPORTE') c WHERE c.id = (j ->> 'id_tema')::integer) THEN
          notificacion := 'Elija el tema'; RETURN;
        END IF;
        IF length(v_texto) NOT BETWEEN 10 AND 4000 THEN notificacion := 'Cuéntenos qué pasa (de 10 a 4.000 caracteres)'; RETURN; END IF;
        IF NOT empresa.f_adjuntos_validos(v_adj, workflow.f_ctx_usuario(), NULL) THEN notificacion := 'Adjunte hasta 3 archivos, subidos hace menos de un día'; RETURN; END IF;
        INSERT INTO empresa.tickets_soporte (asunto, id_tema, origen, id_parroquia, id_usuario, estado)
        VALUES (btrim(j ->> 'asunto'), (j ->> 'id_tema')::integer, 'USUARIO', workflow.f_ctx_parroquia(), workflow.f_ctx_usuario(), 'ABIERTO')
        RETURNING id_ticket INTO v_id;
        PERFORM empresa.f_agregar_mensaje(v_id, 'USUARIO', workflow.f_ctx_usuario(), v_texto, NULL, v_adj);
        datoadicional := v_id; correcto := true; codigoresultado := 200;
        notificacion := format('Ticket %s enviado: le avisaremos por correo cuando le respondamos', empresa.f_codigo_ticket(v_id)); RETURN;
      END IF;
      v_id := NULLIF(j ->> 'id', '')::integer;
      IF v_id IS NULL OR NOT empresa.f_ticket_visible(v_id) THEN ${DENEGADO} END IF;
      r := empresa.f_accion_solicitante(v_id, workflow.f_ctx_usuario(), j);
      IF r ? 'error' THEN notificacion := r ->> 'error'; RETURN; END IF;
      datoadicional := v_id; correcto := true; codigoresultado := 200; notificacion := r ->> 'mensaje';
    END $procedure$;

    -- ------------------------------------------------------------------ tickets: por el enlace del correo
    CREATE FUNCTION empresa.f_ticket_portal(p_hash text) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT empresa.f_ticket_json(empresa.f_ticket_por_token(p_hash), 'PORTAL') $$;

    CREATE PROCEDURE empresa.p_ticket_portal(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_id integer := empresa.f_ticket_por_token(j ->> 'token_hash');
      r jsonb;
    BEGIN
      IF v_id IS NULL THEN notificacion := 'El enlace venció o no es válido: use el del último correo que le enviamos'; RETURN; END IF;
      r := empresa.f_accion_solicitante(v_id, NULL, j);
      IF r ? 'error' THEN notificacion := r ->> 'error'; RETURN; END IF;
      datoadicional := v_id; correcto := true; codigoresultado := 200; notificacion := r ->> 'mensaje';
    END $procedure$;

    -- ------------------------------------------------------------------ tickets: soporte
    CREATE FUNCTION empresa.f_tickets_admin() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF NOT empresa.f_es_soporte() THEN ${NEGAR} END IF;
      RETURN jsonb_build_object(
        'yo', workflow.f_ctx_usuario(),
        'tickets', (SELECT COALESCE(jsonb_agg(empresa.f_resumen_ticket(t, 'SOPORTE') ORDER BY t.estado IN ('ABIERTO', 'EN_ATENCION') DESC, t.fecha_actividad DESC), '[]'::jsonb)
                      FROM (SELECT * FROM empresa.tickets_soporte ORDER BY estado = 'CERRADO', fecha_actividad DESC LIMIT 500) t),
        'por_atender', (SELECT count(*) FROM empresa.tickets_soporte WHERE estado IN ('ABIERTO', 'EN_ATENCION')),
        'calificacion', (SELECT round(avg(calificacion), 1) FROM empresa.tickets_soporte WHERE calificacion IS NOT NULL AND fecha_cerrado > now() - interval '90 days'),
        'consultas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', k.id_consulta, 'nombre', k.nombre, 'tema', te.nombre, 'mensaje', k.mensaje, 'fecha', k.fecha_consulta)
                         ORDER BY k.fecha_consulta), '[]'::jsonb)
                        FROM empresa.consultas_soporte k JOIN parametricas.par_clasificador te ON te.id_clasificador = k.id_tema
                       WHERE k.estado = 'NUEVA' AND NOT EXISTS (SELECT 1 FROM empresa.tickets_soporte x WHERE x.id_consulta = k.id_consulta)),
        'soporte', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', u.id_usuario, 'nombre', u.nombres || ' ' || u.apellidos, 'descripcion', u.correo) ORDER BY u.nombres), '[]'::jsonb)
                      FROM workflow.wf_usuario u WHERE u.estado_wf = 'ACTIVO' AND u.password_hash IS NOT NULL AND workflow.f_tiene_rol_empresa(u.id_usuario, 'SOPORTE_EMPRESA')),
        'articulos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id_articulo, 'nombre', a.titulo, 'descripcion', a.resumen, 'publico', a.publico) ORDER BY a.titulo), '[]'::jsonb)
                        FROM empresa.ayuda_articulos a WHERE a.estado = 'PUBLICADO'));
    END $$;
    CREATE FUNCTION empresa.f_ticket_admin(p_ticket integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF NOT empresa.f_es_soporte() THEN ${NEGAR} END IF;
      RETURN empresa.f_ticket_json(p_ticket, 'SOPORTE');
    END $$;
    CREATE FUNCTION empresa.f_contar_tickets_por_atender() RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT count(*)::integer FROM empresa.tickets_soporte WHERE estado IN ('ABIERTO', 'EN_ATENCION') $$;

    CREATE PROCEDURE empresa.p_gestion_ticket_soporte(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      t empresa.tickets_soporte%ROWTYPE;
      k empresa.consultas_soporte%ROWTYPE;
      v_texto text := btrim(COALESCE(j ->> 'texto', ''));
      v_resolver boolean := COALESCE((j ->> 'resolver')::boolean, false);
      v_articulo integer := NULLIF(j ->> 'id_articulo', '')::integer;
      v_adj integer[];
      v_id integer;
    BEGIN
      IF NOT empresa.f_es_soporte() THEN ${DENEGADO} END IF;
      ${ADJUNTOS} INTO v_adj;

      IF v_tr = 'CONVERTIR_CONSULTA' THEN
        SELECT * INTO k FROM empresa.consultas_soporte WHERE id_consulta = NULLIF(j ->> 'id_consulta', '')::integer FOR UPDATE;
        IF k.id_consulta IS NULL THEN ${DENEGADO} END IF;
        SELECT id_ticket INTO v_id FROM empresa.tickets_soporte WHERE id_consulta = k.id_consulta;
        IF v_id IS NOT NULL THEN datoadicional := v_id; correcto := true; codigoresultado := 200; notificacion := 'Esta consulta ya es un ticket'; RETURN; END IF;
        INSERT INTO empresa.tickets_soporte (asunto, id_tema, origen, nombre, correo, telefono, id_consulta, id_asignado, estado, fecha_creado, id_modificado_por)
        VALUES (left(COALESCE(NULLIF(btrim(j ->> 'asunto'), ''), regexp_replace(k.mensaje, '\s+', ' ', 'g')), 160), k.id_tema, 'PORTAL', k.nombre, k.correo, k.telefono,
                k.id_consulta, workflow.f_ctx_usuario(), 'EN_ATENCION', k.fecha_consulta, workflow.f_ctx_usuario())
        RETURNING id_ticket INTO v_id;
        INSERT INTO empresa.ticket_mensajes (id_ticket, autor, texto, fecha) VALUES (v_id, 'USUARIO', k.mensaje, k.fecha_consulta);
        IF k.estado = 'NUEVA' THEN
          UPDATE empresa.consultas_soporte SET estado = 'ATENDIDA', transaccion = 'ATENDER_CONSULTA', id_atendido_por = workflow.f_ctx_usuario(), fecha_atencion = now()
           WHERE id_consulta = k.id_consulta;
        END IF;
        datoadicional := v_id; correcto := true; codigoresultado := 200;
        notificacion := format('Ticket %s creado: al responder, la persona recibe un enlace para seguirlo', empresa.f_codigo_ticket(v_id)); RETURN;
      END IF;

      SELECT * INTO t FROM empresa.tickets_soporte WHERE id_ticket = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      IF t.id_ticket IS NULL THEN ${DENEGADO} END IF;

      IF v_tr = 'ASIGNAR_TICKET' THEN
        IF t.estado = 'CERRADO' THEN notificacion := 'El ticket está cerrado'; RETURN; END IF;
        IF NULLIF(j ->> 'id_asignado', '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM workflow.wf_usuario u WHERE u.id_usuario = (j ->> 'id_asignado')::integer
              AND u.estado_wf = 'ACTIVO' AND workflow.f_tiene_rol_empresa(u.id_usuario, 'SOPORTE_EMPRESA')) THEN
          notificacion := 'Elija a una persona de soporte'; RETURN;
        END IF;
        UPDATE empresa.tickets_soporte SET id_asignado = NULLIF(j ->> 'id_asignado', '')::integer, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_ticket = t.id_ticket;
        datoadicional := t.id_ticket; correcto := true; codigoresultado := 200;
        notificacion := CASE WHEN NULLIF(j ->> 'id_asignado', '') IS NULL THEN 'Ticket sin responsable' ELSE 'Responsable asignado' END; RETURN;
      END IF;

      IF v_tr <> 'RESPONDER_TICKET' THEN ${DENEGADO} END IF;
      IF t.estado = 'CERRADO' THEN notificacion := 'El ticket está cerrado'; RETURN; END IF;
      IF (length(v_texto) NOT BETWEEN 2 AND 4000) AND NOT (v_resolver AND v_texto = '') THEN notificacion := 'Escriba la respuesta (hasta 4.000 caracteres)'; RETURN; END IF;
      IF v_articulo IS NOT NULL AND NOT EXISTS (SELECT 1 FROM empresa.ayuda_articulos WHERE id_articulo = v_articulo AND estado = 'PUBLICADO') THEN
        notificacion := 'Elija un artículo publicado'; RETURN;
      END IF;
      IF NOT empresa.f_adjuntos_validos(v_adj, workflow.f_ctx_usuario(), NULL) THEN notificacion := 'Adjunte hasta 3 archivos, subidos hace menos de un día'; RETURN; END IF;
      IF t.origen = 'PORTAL' AND COALESCE(j ->> 'token_hash', '') !~ '^[0-9a-f]{64}$' THEN ${DENEGADO} END IF;
      PERFORM empresa.f_agregar_mensaje(t.id_ticket, CASE WHEN v_texto = '' THEN 'SISTEMA' ELSE 'SOPORTE' END, workflow.f_ctx_usuario(),
        CASE WHEN v_texto = '' THEN 'Soporte marcó el ticket como resuelto.' ELSE v_texto END, v_articulo, v_adj);
      -- Cada respuesta a una persona sin cuenta lleva un enlace nuevo; el anterior deja de valer.
      UPDATE empresa.tickets_soporte SET estado = CASE WHEN v_resolver THEN 'RESUELTO' ELSE 'ESPERANDO' END,
             fecha_resuelto = CASE WHEN v_resolver THEN now() END, id_asignado = COALESCE(t.id_asignado, workflow.f_ctx_usuario()),
             token_hash = CASE WHEN t.origen = 'PORTAL' THEN j ->> 'token_hash' END,
             token_vence = CASE WHEN t.origen = 'PORTAL' THEN now() + make_interval(days => empresa.f_config_entero('TICKET_ENLACE_DIAS', 30)) END,
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_ticket = t.id_ticket;
      datoadicional := t.id_ticket; correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN v_resolver THEN 'Ticket resuelto: se pide al solicitante que lo confirme' ELSE 'Respuesta enviada' END;
    END $procedure$;

    -- ------------------------------------------------------------------ adjuntos
    CREATE PROCEDURE empresa.p_registrar_adjunto_ticket(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_ticket integer;
      v_usuario integer;
    BEGIN
      IF NULLIF(j ->> 'token_hash', '') IS NOT NULL THEN
        v_ticket := empresa.f_ticket_por_token(j ->> 'token_hash');
        IF v_ticket IS NULL OR (SELECT estado FROM empresa.tickets_soporte WHERE id_ticket = v_ticket) = 'CERRADO' THEN ${DENEGADO} END IF;
      ELSIF empresa.f_es_soporte() OR empresa.f_puede_abrir_ticket() THEN
        v_usuario := workflow.f_ctx_usuario();
      ELSE ${DENEGADO}
      END IF;
      IF (SELECT count(*) FROM empresa.ticket_adjuntos WHERE id_mensaje IS NULL AND fecha > now() - interval '1 day'
           AND CASE WHEN v_usuario IS NULL THEN id_ticket = v_ticket AND id_usuario IS NULL ELSE id_usuario = v_usuario END) >= 10 THEN
        notificacion := 'Tiene muchos archivos sin enviar: envíe el mensaje o intente mañana'; RETURN;
      END IF;
      INSERT INTO empresa.ticket_adjuntos (id_ticket, id_usuario, archivo, tipo, nombre, tamano)
      VALUES (CASE WHEN v_usuario IS NULL THEN v_ticket END, v_usuario, j ->> 'archivo', j ->> 'tipo',
              left(COALESCE(NULLIF(regexp_replace(btrim(j ->> 'nombre'), '[\\/:*?"<>|\r\n]+', '_', 'g'), ''), 'archivo'), 160), (j ->> 'tamano')::integer)
      RETURNING id_adjunto INTO datoadicional;
      correcto := true; codigoresultado := 200; notificacion := 'Archivo listo para enviar';
    END $procedure$;

    CREATE FUNCTION empresa.f_adjunto_ticket(p_id integer, p_hash text) RETURNS TABLE (archivo varchar, tipo varchar, nombre varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT x.archivo, x.tipo, x.nombre FROM empresa.ticket_adjuntos x
       WHERE x.id_adjunto = p_id
         AND CASE WHEN x.id_mensaje IS NULL THEN (x.id_usuario IS NOT NULL AND x.id_usuario = workflow.f_ctx_usuario())
                                              OR (x.id_usuario IS NULL AND x.id_ticket = empresa.f_ticket_por_token(p_hash))
                  ELSE empresa.f_es_soporte() OR empresa.f_ticket_visible(x.id_ticket) OR x.id_ticket = empresa.f_ticket_por_token(p_hash) END
    $$;
    -- Para la tarea diaria: borra los adjuntos que nunca se enviaron y devuelve sus archivos.
    CREATE FUNCTION empresa.f_adjuntos_vencidos() RETURNS TABLE (archivo varchar)
    LANGUAGE sql ${DEFINER} AS $$
      DELETE FROM empresa.ticket_adjuntos x WHERE x.id_mensaje IS NULL AND x.fecha < now() - interval '1 day' RETURNING x.archivo
    $$;
    -- Para la tarea diaria: cierra los resueltos sin respuesta pasados los días configurados.
    CREATE FUNCTION empresa.f_cerrar_tickets_resueltos() RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_dias integer := empresa.f_config_entero('TICKET_DIAS_CIERRE', 7); v integer;
    BEGIN
      WITH c AS (
        UPDATE empresa.tickets_soporte SET estado = 'CERRADO', cierre_automatico = true, fecha_cerrado = now()
         WHERE estado = 'RESUELTO' AND fecha_resuelto < now() - make_interval(days => v_dias) RETURNING id_ticket)
      INSERT INTO empresa.ticket_mensajes (id_ticket, autor, texto) SELECT id_ticket, 'SISTEMA', format('Se cerró solo: pasaron %s días sin respuesta desde que se resolvió.', v_dias) FROM c;
      GET DIAGNOSTICS v = ROW_COUNT;
      RETURN v;
    END $$;

    -- A quién avisar por correo después de la última acción, y qué decirle.
    CREATE FUNCTION empresa.f_correo_ticket(p_ticket integer, p_hash text DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      t empresa.tickets_soporte%ROWTYPE;
      m empresa.ticket_mensajes%ROWTYPE;
      v_dest jsonb;
    BEGIN
      SELECT * INTO t FROM empresa.tickets_soporte WHERE id_ticket = p_ticket;
      IF t.id_ticket IS NULL OR NOT (empresa.f_es_soporte() OR empresa.f_ticket_visible(p_ticket) OR (p_hash IS NOT NULL AND t.token_hash = p_hash)) THEN RETURN NULL; END IF;
      SELECT * INTO m FROM empresa.ticket_mensajes WHERE id_ticket = p_ticket ORDER BY id_mensaje DESC LIMIT 1;
      IF m.autor = 'USUARIO' OR t.estado = 'CERRADO' THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object('correo', u.correo, 'nombre', u.nombres)), '[]'::jsonb) INTO v_dest FROM workflow.wf_usuario u
         WHERE u.estado_wf = 'ACTIVO' AND CASE WHEN t.id_asignado IS NOT NULL THEN u.id_usuario = t.id_asignado
                                               ELSE u.password_hash IS NOT NULL AND workflow.f_tiene_rol_empresa(u.id_usuario, 'SOPORTE_EMPRESA') END;
      ELSIF t.origen = 'USUARIO' THEN
        SELECT jsonb_build_array(jsonb_build_object('correo', u.correo, 'nombre', u.nombres)) INTO v_dest FROM workflow.wf_usuario u WHERE u.id_usuario = t.id_usuario;
      ELSE
        v_dest := jsonb_build_array(jsonb_build_object('correo', t.correo, 'nombre', split_part(t.nombre, ' ', 1)));
      END IF;
      RETURN jsonb_build_object('id', t.id_ticket, 'codigo', empresa.f_codigo_ticket(t.id_ticket), 'asunto', t.asunto, 'estado', t.estado, 'origen', t.origen,
        'para', CASE WHEN m.autor = 'USUARIO' OR t.estado = 'CERRADO' THEN 'SOPORTE' ELSE 'SOLICITANTE' END,
        'nuevo', (SELECT count(*) FROM empresa.ticket_mensajes WHERE id_ticket = t.id_ticket) = 1,
        'texto', m.texto, 'calificacion', t.calificacion,
        'articulo', (SELECT titulo FROM empresa.ayuda_articulos WHERE id_articulo = m.id_articulo),
        'lugar', (SELECT nombre FROM parroquia.parroquias WHERE id_parroquia = t.id_parroquia),
        'solicitante', COALESCE((SELECT u.nombres || ' ' || u.apellidos FROM workflow.wf_usuario u WHERE u.id_usuario = t.id_usuario), t.nombre),
        'dias_cierre', empresa.f_config_entero('TICKET_DIAS_CIERRE', 7), 'dias_enlace', empresa.f_config_entero('TICKET_ENLACE_DIAS', 30),
        'destinos', COALESCE(v_dest, '[]'::jsonb));
    END $$;

    -- ------------------------------------------------------------------ artículos de ayuda
    CREATE FUNCTION empresa.f_normalizar(p text) RETURNS text
    LANGUAGE sql STABLE AS $$ SELECT lower(extensiones.unaccent('extensiones.unaccent'::regdictionary, COALESCE(p, ''))) $$;

    -- Publicado y, si no es público, para usuarios con sesión con alguno de sus perfiles (o sin perfiles indicados).
    CREATE FUNCTION empresa.f_articulo_visible(a empresa.ayuda_articulos, p_publico boolean) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT a.estado = 'PUBLICADO' AND (a.publico OR (NOT p_publico AND workflow.f_ctx_usuario() IS NOT NULL AND (
               cardinality(a.perfiles) = 0 OR empresa.f_es_soporte()
               OR EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario pu WHERE pu.id_usuario = workflow.f_ctx_usuario() AND pu.estado_wf = 'ACTIVO'
                             AND pu.perfil = ANY (a.perfiles)
                             AND (workflow.f_ctx_parroquia() IS NULL OR pu.id_parroquia IS NULL OR pu.id_parroquia = workflow.f_ctx_parroquia())))))
    $$;

    CREATE FUNCTION empresa.f_modulos_ayuda() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'codigo', c.codigo, 'nombre', c.nombre, 'rutas', COALESCE(c.atributos -> 'rutas', '[]'::jsonb)) ORDER BY c.orden), '[]'::jsonb)
        FROM parametricas.f_clasificador('MODULO_AYUDA') c
    $$;

    -- Busca en los artículos visibles: todas las palabras de 3 letras o más, sin importar acentos. Lo que no encuentra
    -- nada se guarda (si se pide) para saber qué artículos faltan.
    CREATE FUNCTION empresa.f_ayuda(p_texto text, p_modulo integer, p_publico boolean, p_registrar boolean DEFAULT false) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_t text := left(btrim(COALESCE(p_texto, '')), 120);
      v_palabras text[];
      v jsonb;
    BEGIN
      -- Las palabras de relleno no cuentan: coincidirían con casi todo.
      v_palabras := ARRAY(SELECT DISTINCT w FROM regexp_split_to_table(empresa.f_normalizar(v_t), '[^a-z0-9]+') w
                           WHERE length(w) >= 3 AND w <> ALL (${q(`{${RELLENO.join(',')}}`)}::text[]) LIMIT 8);
      -- Basta una palabra; primero los que tienen más, y las del título pesan el doble.
      SELECT COALESCE(jsonb_agg(x ORDER BY rel DESC, util DESC, titulo), '[]'::jsonb) INTO v FROM (
        SELECT jsonb_build_object('id', a.id_articulo, 'titulo', a.titulo, 'resumen', a.resumen, 'publico', a.publico, 'modulos_ids', to_jsonb(a.modulos),
                 'modulos', (SELECT COALESCE(jsonb_agg(c.nombre ORDER BY c.orden), '[]'::jsonb) FROM parametricas.par_clasificador c WHERE c.id_clasificador = ANY (a.modulos))) x,
               (SELECT count(*) * 2 FROM unnest(v_palabras) w WHERE empresa.f_normalizar(a.titulo) LIKE '%' || w || '%')
                 + (SELECT count(*) FROM unnest(v_palabras) w WHERE empresa.f_normalizar(a.resumen || ' ' || a.contenido) LIKE '%' || w || '%') rel,
               (SELECT count(*) FILTER (WHERE o.util) - count(*) FILTER (WHERE NOT o.util) FROM empresa.ayuda_votos o WHERE o.id_articulo = a.id_articulo) util, a.titulo
          FROM empresa.ayuda_articulos a
         WHERE empresa.f_articulo_visible(a, p_publico)
           AND (p_modulo IS NULL OR p_modulo = ANY (a.modulos))
           AND (cardinality(v_palabras) = 0
                OR EXISTS (SELECT 1 FROM unnest(v_palabras) w WHERE empresa.f_normalizar(a.titulo || ' ' || a.resumen || ' ' || a.contenido) LIKE '%' || w || '%'))) s;
      IF p_registrar AND cardinality(v_palabras) > 0 AND v = '[]'::jsonb THEN
        INSERT INTO empresa.ayuda_busquedas (texto, publico) VALUES (v_t, p_publico);
      END IF;
      RETURN v;
    END $$;

    -- El artículo completo; cuenta una lectura. La clave identifica a quien vota (usuario o conexión).
    CREATE FUNCTION empresa.f_ayuda_articulo(p_id integer, p_publico boolean, p_clave text) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE a empresa.ayuda_articulos%ROWTYPE;
    BEGIN
      SELECT * INTO a FROM empresa.ayuda_articulos WHERE id_articulo = p_id;
      IF a.id_articulo IS NULL OR NOT empresa.f_articulo_visible(a, p_publico) THEN RETURN NULL; END IF;
      UPDATE empresa.ayuda_articulos SET vistas = vistas + 1 WHERE id_articulo = p_id;
      RETURN jsonb_build_object('id', a.id_articulo, 'titulo', a.titulo, 'resumen', a.resumen, 'contenido', a.contenido, 'publico', a.publico,
        'modulos', (SELECT COALESCE(jsonb_agg(c.nombre ORDER BY c.orden), '[]'::jsonb) FROM parametricas.par_clasificador c WHERE c.id_clasificador = ANY (a.modulos)),
        'actualizado', COALESCE(a.fecha_modificado, a.fecha_publicado, a.fecha_creado),
        'mi_voto', (SELECT o.util FROM empresa.ayuda_votos o WHERE o.id_articulo = p_id AND o.clave = p_clave));
    END $$;

    CREATE PROCEDURE empresa.p_votar_ayuda(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      a empresa.ayuda_articulos%ROWTYPE;
    BEGIN
      SELECT * INTO a FROM empresa.ayuda_articulos WHERE id_articulo = NULLIF(j ->> 'id', '')::integer;
      IF a.id_articulo IS NULL OR NOT empresa.f_articulo_visible(a, COALESCE((j ->> 'publico')::boolean, true)) OR COALESCE(j ->> 'util', '') NOT IN ('true', 'false')
         OR length(COALESCE(j ->> 'clave', '')) NOT BETWEEN 3 AND 80 THEN ${DENEGADO} END IF;
      INSERT INTO empresa.ayuda_votos (id_articulo, clave, util) VALUES (a.id_articulo, j ->> 'clave', (j ->> 'util')::boolean)
      ON CONFLICT (id_articulo, clave) DO UPDATE SET util = EXCLUDED.util, fecha = now();
      datoadicional := a.id_articulo; correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN (j ->> 'util')::boolean THEN 'Gracias por su respuesta' ELSE 'Gracias: lo usaremos para mejorar este artículo' END;
    END $procedure$;

    CREATE FUNCTION empresa.f_ayuda_admin() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF NOT empresa.f_es_soporte() THEN ${NEGAR} END IF;
      RETURN jsonb_build_object(
        'articulos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id_articulo, 'titulo', a.titulo, 'resumen', a.resumen, 'contenido', a.contenido,
                         'modulos', to_jsonb(a.modulos), 'modulos_nombres', (SELECT string_agg(c.nombre, ', ' ORDER BY c.orden) FROM parametricas.par_clasificador c WHERE c.id_clasificador = ANY (a.modulos)),
                         'publico', a.publico, 'perfiles', to_jsonb(a.perfiles),
                         'perfiles_nombres', (SELECT string_agg(p.descripcion, ', ' ORDER BY p.orden) FROM workflow.wf_perfiles p WHERE p.perfil = ANY (a.perfiles)),
                         'estado', a.estado, 'vistas', a.vistas,
                         'util_si', (SELECT count(*) FROM empresa.ayuda_votos o WHERE o.id_articulo = a.id_articulo AND o.util),
                         'util_no', (SELECT count(*) FROM empresa.ayuda_votos o WHERE o.id_articulo = a.id_articulo AND NOT o.util),
                         'actualizado', COALESCE(a.fecha_modificado, a.fecha_creado)) ORDER BY a.estado = 'ARCHIVADO', a.titulo), '[]'::jsonb)
                        FROM empresa.ayuda_articulos a),
        'modulos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre) ORDER BY c.orden), '[]'::jsonb) FROM parametricas.f_clasificador('MODULO_AYUDA') c),
        'perfiles', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p.perfil, 'nombre', p.descripcion) ORDER BY p.orden), '[]'::jsonb) FROM workflow.wf_perfiles p
                      WHERE p.estado_wf = 'ACTIVO' AND p.perfil <> 'REGISTRO_AUTOMATICO'),
        'faltantes', (SELECT COALESCE(jsonb_agg(jsonb_build_object('texto', s.texto, 'veces', s.n, 'publico', s.publico, 'ultima', s.ultima) ORDER BY s.n DESC, s.ultima DESC), '[]'::jsonb)
                        FROM (SELECT min(b.texto) texto, count(*) n, bool_or(b.publico) publico, max(b.fecha) ultima FROM empresa.ayuda_busquedas b
                               WHERE b.fecha > now() - interval '90 days' GROUP BY empresa.f_normalizar(b.texto) ORDER BY count(*) DESC, max(b.fecha) DESC LIMIT 30) s));
    END $$;

    CREATE PROCEDURE empresa.p_gestion_ayuda(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      a empresa.ayuda_articulos%ROWTYPE;
      v_modulos integer[];
      v_perfiles varchar[];
      v_publico boolean := COALESCE((j ->> 'publico')::boolean, false);
    BEGIN
      IF NOT empresa.f_es_soporte() THEN ${DENEGADO} END IF;
      IF v_tr = 'DESCARTAR_BUSQUEDA' THEN
        DELETE FROM empresa.ayuda_busquedas WHERE empresa.f_normalizar(texto) = empresa.f_normalizar(j ->> 'texto');
        correcto := true; codigoresultado := 200; notificacion := 'Búsqueda descartada'; RETURN;
      END IF;
      SELECT * INTO a FROM empresa.ayuda_articulos WHERE id_articulo = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      IF (a.id_articulo IS NULL) <> (v_tr = 'CREAR_ARTICULO') THEN ${DENEGADO} END IF;

      IF v_tr IN ('CREAR_ARTICULO', 'EDITAR_ARTICULO') THEN
        IF length(btrim(COALESCE(j ->> 'titulo', ''))) NOT BETWEEN 5 AND 160 THEN notificacion := 'Escriba el título (de 5 a 160 caracteres)'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'resumen', ''))) NOT BETWEEN 10 AND 300 THEN notificacion := 'Escriba el resumen (de 10 a 300 caracteres)'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'contenido', ''))) NOT BETWEEN 20 AND 20000 THEN notificacion := 'Escriba el contenido (de 20 a 20.000 caracteres)'; RETURN; END IF;
        SELECT COALESCE(array_agg(DISTINCT x::integer), '{}') INTO v_modulos FROM jsonb_array_elements_text(COALESCE(j -> 'modulos', '[]')) x WHERE x ~ '^[0-9]{1,9}$';
        IF EXISTS (SELECT 1 FROM unnest(v_modulos) m WHERE m NOT IN (SELECT c.id FROM parametricas.f_clasificador('MODULO_AYUDA') c)) THEN notificacion := 'Elija módulos de la lista'; RETURN; END IF;
        SELECT COALESCE(array_agg(DISTINCT x), '{}') INTO v_perfiles FROM jsonb_array_elements_text(COALESCE(j -> 'perfiles', '[]')) x;
        IF EXISTS (SELECT 1 FROM unnest(v_perfiles) p WHERE p NOT IN (SELECT perfil FROM workflow.wf_perfiles)) THEN notificacion := 'Elija perfiles de la lista'; RETURN; END IF;
        -- Un artículo público lo lee cualquiera: los perfiles no aplican.
        IF v_publico THEN v_perfiles := '{}'; END IF;
        IF a.id_articulo IS NULL THEN
          INSERT INTO empresa.ayuda_articulos (titulo, resumen, contenido, modulos, publico, perfiles, id_creado_por)
          VALUES (btrim(j ->> 'titulo'), btrim(j ->> 'resumen'), btrim(j ->> 'contenido'), v_modulos, v_publico, v_perfiles, workflow.f_ctx_usuario())
          RETURNING id_articulo INTO datoadicional;
          notificacion := 'Artículo guardado como borrador';
        ELSE
          UPDATE empresa.ayuda_articulos SET titulo = btrim(j ->> 'titulo'), resumen = btrim(j ->> 'resumen'), contenido = btrim(j ->> 'contenido'), modulos = v_modulos,
                 publico = v_publico, perfiles = v_perfiles, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
           WHERE id_articulo = a.id_articulo;
          datoadicional := a.id_articulo; notificacion := 'Artículo actualizado';
        END IF;
        correcto := true; codigoresultado := 200; RETURN;
      END IF;

      IF v_tr NOT IN ('PUBLICAR_ARTICULO', 'ARCHIVAR_ARTICULO', 'BORRADOR_ARTICULO') THEN ${DENEGADO} END IF;
      UPDATE empresa.ayuda_articulos SET estado = CASE v_tr WHEN 'PUBLICAR_ARTICULO' THEN 'PUBLICADO' WHEN 'ARCHIVAR_ARTICULO' THEN 'ARCHIVADO' ELSE 'BORRADOR' END,
             fecha_publicado = CASE WHEN v_tr = 'PUBLICAR_ARTICULO' THEN COALESCE(fecha_publicado, now()) ELSE fecha_publicado END,
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_articulo = a.id_articulo;
      datoadicional := a.id_articulo; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'PUBLICAR_ARTICULO' THEN 'Artículo publicado' WHEN 'ARCHIVAR_ARTICULO' THEN 'Artículo archivado: ya no se muestra' ELSE 'Artículo vuelto a borrador' END;
    END $procedure$;

    -- Acceso directo para soporte en el inicio.
    WITH a AS (
      INSERT INTO workflow.wf_accesos_directos (modulo, titulo, descripcion, ruta, icono, funcion_contador, etiqueta_contador, orden)
      VALUES ('EMPRESA', 'Tickets de soporte', 'Consultas de parroquias, movimientos y del portal', '/empresa/tickets', 'confirmation_number',
              'empresa.f_contar_tickets_por_atender', 'por atender', 0)
      RETURNING id_acceso)
    INSERT INTO workflow.wf_roles_accesos (rol, id_acceso) SELECT 'SOPORTE_EMPRESA', id_acceso FROM a;
  `);

  // Una parroquia que sólo consulta (suscripción vencida o suspendida) igual puede pedir ayuda.
  pgm.sql(parche(F.bloqueo, [[`'parroquia.p_gestion_clave')`, `'parroquia.p_gestion_clave', 'empresa.p_gestion_mi_ticket', 'empresa.p_registrar_adjunto_ticket')`]]));
  // Las consultas del portal muestran su ticket, si lo tienen.
  pgm.sql(parche(F.soporte, [[`'fecha', k.fecha_consulta, 'estado', k.estado,`,
    `'fecha', k.fecha_consulta, 'id_ticket', (SELECT x.id_ticket FROM empresa.tickets_soporte x WHERE x.id_consulta = k.id_consulta), 'estado', k.estado,`]]));
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    DO $restaura$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $restaura$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};

    DELETE FROM workflow.wf_roles_accesos WHERE id_acceso IN (SELECT id_acceso FROM workflow.wf_accesos_directos WHERE ruta = '/empresa/tickets');
    DELETE FROM workflow.wf_accesos_directos WHERE ruta = '/empresa/tickets';
    DROP PROCEDURE empresa.p_gestion_ayuda(text, boolean, text, integer, integer), empresa.p_votar_ayuda(text, boolean, text, integer, integer),
      empresa.p_registrar_adjunto_ticket(text, boolean, text, integer, integer), empresa.p_gestion_ticket_soporte(text, boolean, text, integer, integer),
      empresa.p_ticket_portal(text, boolean, text, integer, integer), empresa.p_gestion_mi_ticket(text, boolean, text, integer, integer);
    DROP FUNCTION empresa.f_ayuda_admin(), empresa.f_ayuda_articulo(integer, boolean, text), empresa.f_ayuda(text, integer, boolean, boolean), empresa.f_modulos_ayuda(),
      empresa.f_articulo_visible(empresa.ayuda_articulos, boolean), empresa.f_normalizar(text), empresa.f_correo_ticket(integer, text), empresa.f_cerrar_tickets_resueltos(),
      empresa.f_adjuntos_vencidos(), empresa.f_adjunto_ticket(integer, text), empresa.f_contar_tickets_por_atender(), empresa.f_ticket_admin(integer), empresa.f_tickets_admin(),
      empresa.f_ticket_portal(text), empresa.f_ticket(integer), empresa.f_mis_tickets(), empresa.f_accion_solicitante(integer, integer, jsonb),
      empresa.f_agregar_mensaje(integer, text, integer, text, integer, integer[]), empresa.f_adjuntos_validos(integer[], integer, integer),
      empresa.f_resumen_ticket(empresa.tickets_soporte, text), empresa.f_ticket_json(integer, text), empresa.f_estado_ticket(text, text), empresa.f_codigo_ticket(integer),
      empresa.f_ticket_por_token(text), empresa.f_ticket_visible(integer), empresa.f_es_titular_ctx(), empresa.f_puede_abrir_ticket(), empresa.f_es_soporte();
    DELETE FROM workflow.wf_auditoria_tablas WHERE esquema = 'empresa' AND tabla IN ('tickets_soporte', 'ayuda_articulos');
    DROP TABLE empresa.ticket_adjuntos, empresa.ticket_mensajes, empresa.tickets_soporte, empresa.ayuda_busquedas, empresa.ayuda_votos, empresa.ayuda_articulos;
    DELETE FROM parametricas.par_clasificador WHERE id_padre = (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo = 'MODULO_AYUDA' AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo = 'MODULO_AYUDA' AND id_padre IS NULL;
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu IN (117, 118, 119);
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (117, 118, 119);
    DELETE FROM workflow.wf_perfiles_roles WHERE rol = 'SOPORTE_EMPRESA';
    DELETE FROM workflow.wf_roles WHERE rol = 'SOPORTE_EMPRESA';
    DELETE FROM parametricas.par_configuracion WHERE clave IN ('TICKET_DIAS_CIERRE', 'TICKET_ENLACE_DIAS');
  `);
};
