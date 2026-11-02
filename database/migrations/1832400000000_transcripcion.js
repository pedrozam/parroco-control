// Fase 5 (parte 2): servicio de transcripción de libros.
//
// El párroco pide un trabajo (sacramento, libros y registros estimados) y, al pedirlo, acepta la
// cotización. La empresa asigna operadores: personal propio o subcontratado con el perfil
// OPERADOR_TRANSCRIPCION. Mientras el trabajo está en curso, cada operador asignado recibe en esa
// parroquia el perfil TRANSCRIPTOR, que sólo permite registrar partidas; al suspender, cancelar o
// concluir, el perfil se desactiva. Un operador puede tener trabajos en varias parroquias a la vez.
//
// El operador transcribe en línea, fila por fila, o sube un Excel con la plantilla. Ambas vías usan
// p_importar_partida y quedan ligadas al trabajo, así que al concluir se cobra lo realmente
// transcrito: la tarifa del tramo en que cae el total se aplica a todos los registros.
import { up as sacramentosUp } from './1831700000000_sacramentos.js';

export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, sacramentos, comun, parroquia, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;

// El transcriptor registra partidas sin ser gestor de sacramentos. Se toma p_gestion_sacramento tal
// como lo define su migración y se cambia sólo esa condición.
const CONDICION = `IF NOT workflow.f_tiene_rol('SACRAMENTOS_GESTION') AND (`;
const procedimientoSacramento = (transcriptor) => {
  const sqls = [];
  sacramentosUp({ sql: (s) => sqls.push(s) });
  const todo = sqls.join('\n');
  const inicio = todo.indexOf('CREATE PROCEDURE sacramentos.p_gestion_sacramento(');
  const fin = todo.indexOf('END $procedure$;', inicio);
  if (inicio < 0 || fin < 0 || !todo.slice(inicio, fin).includes(CONDICION)) throw new Error('No se encontró p_gestion_sacramento');
  let cuerpo = todo.slice(inicio, fin + 'END $procedure$;'.length).replace('CREATE PROCEDURE', 'CREATE OR REPLACE PROCEDURE');
  if (transcriptor) {
    cuerpo = cuerpo.replace(CONDICION, `IF NOT workflow.f_tiene_rol('SACRAMENTOS_GESTION')
         AND NOT (v_tr = 'REGISTRAR_DIRECTO' AND workflow.f_tiene_rol('TRANSCRIPCION_OPERADOR')) AND (`);
  }
  return cuerpo;
};

const q = (v) => `'${String(v).replace(/'/g, "''")}'`;
const TRANSACCIONES = [
  // transacción, descripción, ícono, [[inicial, final]], roles, solo titular
  ['SOLICITAR_TRANSCRIPCION', 'Solicitar', 'send', [['INICIAL', 'SOLICITADA']], ['TRANSCRIPCION_SOLICITUD'], true],
  ['CANCELAR_TRANSCRIPCION', 'Cancelar', 'cancel', [['SOLICITADA', 'CANCELADA']], ['TRANSCRIPCION_SOLICITUD'], true],
  ['RECHAZAR_TRANSCRIPCION', 'Rechazar', 'block', [['SOLICITADA', 'CANCELADA']], ['TRANSCRIPCION_EMPRESA']],
  ['ASIGNAR_OPERADORES', 'Asignar operadores', 'group_add', [['SOLICITADA', 'EN_PROCESO'], ['EN_PROCESO', 'EN_PROCESO'], ['SUSPENDIDA', 'SUSPENDIDA']], ['TRANSCRIPCION_EMPRESA']],
  ['SUSPENDER_TRANSCRIPCION', 'Suspender acceso', 'pause_circle', [['EN_PROCESO', 'SUSPENDIDA']], ['TRANSCRIPCION_SOLICITUD'], true],
  ['REANUDAR_TRANSCRIPCION', 'Reanudar acceso', 'play_circle', [['SUSPENDIDA', 'EN_PROCESO']], ['TRANSCRIPCION_SOLICITUD'], true],
  ['CONCLUIR_TRANSCRIPCION', 'Concluir', 'task_alt', [['EN_PROCESO', 'CONCLUIDA'], ['SUSPENDIDA', 'CONCLUIDA']], ['TRANSCRIPCION_EMPRESA']],
  ['TRANSCRIBIR', 'Transcribir', 'edit_note', [['EN_PROCESO', 'EN_PROCESO']], ['TRANSCRIPCION_OPERADOR']],
];

export const up = (pgm) => {
  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- perfiles y roles
    INSERT INTO workflow.wf_perfiles (perfil, descripcion, ambito, es_titular, asignable, requiere_mfa, orden) VALUES
      ('OPERADOR_TRANSCRIPCION', 'Operador de transcripción', 'EMPRESA', false, false, false, 22),
      ('TRANSCRIPTOR', 'Transcriptor', 'PARROQUIA', false, false, false, 30);
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES
      ('TRANSCRIPCION_SOLICITUD', 'SACRAMENTOS', 'Solicita la transcripción de libros y autoriza el acceso'),
      ('TRANSCRIPCION_OPERADOR', 'SACRAMENTOS', 'Transcribe partidas de un trabajo asignado'),
      ('TRANSCRIPCION_EMPRESA', 'EMPRESA', 'Cotiza, asigna y concluye trabajos de transcripción'),
      ('OPERADOR_EMPRESA', 'EMPRESA', 'Ve sus trabajos de transcripción');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol) VALUES
      ('PARROCO', 'TRANSCRIPCION_SOLICITUD'), ('TRANSCRIPTOR', 'TRANSCRIPCION_OPERADOR'),
      ('SUPERADMIN', 'TRANSCRIPCION_EMPRESA'), ('OPERADOR_TRANSCRIPCION', 'OPERADOR_EMPRESA');

    -- Lo que el transcriptor necesita para registrar una partida y sus personas.
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES
      ('TRANSCRIPCION_OPERADOR', 'SACRAMENTOS', 'REGISTRAR_DIRECTO'), ('TRANSCRIPCION_OPERADOR', 'PERSONAS', 'CREAR_PERSONA'),
      ('TRANSCRIPCION_OPERADOR', 'IMPORTACIONES', 'IMPORTAR_FILA'), ('TRANSCRIPCION_OPERADOR', 'IMPORTACIONES', 'CONCLUIR_IMPORTACION');

    -- ---------------------------------------------------------------- tablas
    CREATE TABLE empresa.tarifas_transcripcion (
      id_tarifa integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      desde integer NOT NULL CHECK (desde >= 1),
      hasta integer CHECK (hasta IS NULL OR hasta >= desde),
      precio numeric(8, 2) NOT NULL CHECK (precio > 0),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz
    );
    INSERT INTO empresa.tarifas_transcripcion (desde, hasta, precio) VALUES (1, 500, 1.20), (501, 2000, 0.90), (2001, NULL, 0.80);

    CREATE TABLE empresa.transcripciones (
      id_trabajo integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      descripcion varchar(500) NOT NULL,
      registros_estimados integer NOT NULL CHECK (registros_estimados BETWEEN 1 AND 100000),
      precio_cotizado numeric(8, 2) NOT NULL,
      monto_cotizado numeric(12, 2) NOT NULL,
      registros_transcritos integer,
      precio_final numeric(8, 2),
      monto_final numeric(12, 2),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      id_solicitado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_solicitud timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz,
      fecha_conclusion timestamptz
    );
    CREATE INDEX ix_transcripciones_parroquia ON empresa.transcripciones (id_parroquia, estado);

    CREATE TABLE empresa.transcripcion_operadores (
      id_trabajo integer NOT NULL REFERENCES empresa.transcripciones (id_trabajo),
      id_usuario integer NOT NULL REFERENCES workflow.wf_usuario (id_usuario),
      PRIMARY KEY (id_trabajo, id_usuario)
    );

    REVOKE ALL ON empresa.tarifas_transcripcion, empresa.transcripciones, empresa.transcripcion_operadores FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON empresa.transcripciones FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_trabajo');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON empresa.tarifas_transcripcion FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_tarifa');
    ALTER TABLE sacramentos.importaciones ADD COLUMN id_trabajo integer REFERENCES empresa.transcripciones (id_trabajo);
    CREATE INDEX ix_importaciones_trabajo ON sacramentos.importaciones (id_trabajo) WHERE id_trabajo IS NOT NULL;

    -- ---------------------------------------------------------------- flujo
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES
      ('TRANSCRIPCIONES', 'SACRAMENTOS', 'empresa', 'transcripciones', 'Trabajos de transcripción de libros'),
      ('OPERADORES_TRANSCRIPCION', 'EMPRESA', 'workflow', 'wf_perfiles_usuario', 'Operadores de transcripción'),
      ('TARIFAS_TRANSCRIPCION', 'EMPRESA', 'empresa', 'tarifas_transcripcion', 'Tarifas de transcripción');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES
      ('TRANSCRIPCIONES', 'INICIAL', 'Inicio del registro', 'neutro', 0), ('TRANSCRIPCIONES', 'SOLICITADA', 'Solicitada', 'info', 1),
      ('TRANSCRIPCIONES', 'EN_PROCESO', 'En proceso', 'alerta', 2), ('TRANSCRIPCIONES', 'SUSPENDIDA', 'Acceso suspendido', 'neutro', 3),
      ('TRANSCRIPCIONES', 'CONCLUIDA', 'Concluida', 'exito', 4), ('TRANSCRIPCIONES', 'CANCELADA', 'Cancelada', 'peligro', 5),
      ('OPERADORES_TRANSCRIPCION', 'INICIAL', 'Inicio del registro', 'neutro', 0), ('OPERADORES_TRANSCRIPCION', 'ACTIVO', 'Activo', 'exito', 1),
      ('OPERADORES_TRANSCRIPCION', 'INACTIVO', 'Inactivo', 'neutro', 2), ('TARIFAS_TRANSCRIPCION', 'ACTIVO', 'Vigente', 'exito', 0);
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES
      ('OPERADORES_TRANSCRIPCION', 'CREAR_OPERADOR', 'Agregar operador', 'person_add', 1),
      ('OPERADORES_TRANSCRIPCION', 'RETIRAR_OPERADOR', 'Retirar', 'person_remove', 2),
      ('OPERADORES_TRANSCRIPCION', 'REACTIVAR_OPERADOR', 'Reactivar', 'how_to_reg', 3),
      ('TARIFAS_TRANSCRIPCION', 'EDITAR_TARIFA', 'Editar', 'edit', 1);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES
      ('OPERADORES_TRANSCRIPCION', 'INICIAL', 'CREAR_OPERADOR', 'ACTIVO'), ('OPERADORES_TRANSCRIPCION', 'ACTIVO', 'RETIRAR_OPERADOR', 'INACTIVO'),
      ('OPERADORES_TRANSCRIPCION', 'INACTIVO', 'REACTIVAR_OPERADOR', 'ACTIVO'), ('TARIFAS_TRANSCRIPCION', 'ACTIVO', 'EDITAR_TARIFA', 'ACTIVO');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion)
    SELECT 'TRANSCRIPCION_EMPRESA', tabla, transaccion FROM workflow.wf_transacciones WHERE tabla IN ('OPERADORES_TRANSCRIPCION', 'TARIFAS_TRANSCRIPCION');

    -- ---------------------------------------------------------------- menús
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES
      (16, 'PARROQUIA', 10, 'Transcripción de libros', '/parroquia/transcripcion', 'history_edu', 16),
      (39, 'SACRAMENTOS', NULL, 'Transcribir', '/transcripcion', 'edit_note', 16),
      (95, 'EMPRESA', 90, 'Transcripciones', '/empresa/transcripciones', 'history_edu', 95),
      (96, 'EMPRESA', NULL, 'Mis trabajos', '/mis-trabajos', 'work', 2);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES
      ('TRANSCRIPCION_SOLICITUD', 16), ('TRANSCRIPCION_OPERADOR', 39), ('TRANSCRIPCION_EMPRESA', 95), ('OPERADOR_EMPRESA', 96);

    -- ---------------------------------------------------------------- funciones
    CREATE FUNCTION empresa.f_cotizar(p_registros integer, OUT precio numeric, OUT monto numeric)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT t.precio, round(t.precio * p_registros, 2) FROM empresa.tarifas_transcripcion t
       WHERE p_registros >= t.desde AND (t.hasta IS NULL OR p_registros <= t.hasta)
       ORDER BY t.desde DESC LIMIT 1
    $$;

    CREATE FUNCTION empresa.f_transcritos(p_trabajo integer) RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*)::integer FROM sacramentos.sacramentos s JOIN sacramentos.importaciones i ON i.id_importacion = s.id_importacion
       WHERE i.id_trabajo = p_trabajo AND s.estado = 'REGISTRADO'
    $$;

    CREATE FUNCTION empresa.f_es_operador(p_usuario integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario WHERE id_usuario = p_usuario AND perfil = 'OPERADOR_TRANSCRIPCION' AND estado_wf = 'ACTIVO')
    $$;

    -- El perfil TRANSCRIPTOR de un operador en una parroquia queda activo mientras tenga ahí un trabajo en curso.
    CREATE FUNCTION empresa.f_sincronizar_acceso(p_parroquia integer, p_usuario integer) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_activo boolean := empresa.f_es_operador(p_usuario) AND EXISTS (
        SELECT 1 FROM empresa.transcripcion_operadores o JOIN empresa.transcripciones t ON t.id_trabajo = o.id_trabajo
         WHERE o.id_usuario = p_usuario AND t.id_parroquia = p_parroquia AND t.estado = 'EN_PROCESO');
    BEGIN
      UPDATE workflow.wf_perfiles_usuario SET estado_wf = CASE WHEN v_activo THEN 'ACTIVO' ELSE 'INACTIVO' END,
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_usuario = p_usuario AND perfil = 'TRANSCRIPTOR' AND id_parroquia = p_parroquia
         AND estado_wf IS DISTINCT FROM CASE WHEN v_activo THEN 'ACTIVO' ELSE 'INACTIVO' END;
      IF v_activo AND NOT FOUND AND NOT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario
                                                 WHERE id_usuario = p_usuario AND perfil = 'TRANSCRIPTOR' AND id_parroquia = p_parroquia) THEN
        INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_parroquia, id_creado_por) VALUES (p_usuario, 'TRANSCRIPTOR', p_parroquia, workflow.f_ctx_usuario());
      END IF;
    END $$;
    REVOKE ALL ON FUNCTION empresa.f_sincronizar_acceso(integer, integer) FROM PUBLIC, pc_app;

    CREATE FUNCTION empresa.f_sincronizar_trabajo(p_trabajo integer) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$
      SELECT empresa.f_sincronizar_acceso(t.id_parroquia, o.id_usuario)
        FROM empresa.transcripcion_operadores o JOIN empresa.transcripciones t ON t.id_trabajo = o.id_trabajo
       WHERE o.id_trabajo = p_trabajo
    $$;
    REVOKE ALL ON FUNCTION empresa.f_sincronizar_trabajo(integer) FROM PUBLIC, pc_app;

    -- Para el servidor: un usuario que en la parroquia sólo es transcriptor no usa las demás rutas.
    CREATE FUNCTION workflow.f_solo_transcriptor(p_usuario integer, p_parroquia integer) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, workflow AS $$
      SELECT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario WHERE id_usuario = p_usuario AND id_parroquia = p_parroquia AND perfil = 'TRANSCRIPTOR' AND estado_wf = 'ACTIVO')
         AND NOT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario WHERE id_usuario = p_usuario AND id_parroquia = p_parroquia AND perfil <> 'TRANSCRIPTOR' AND estado_wf = 'ACTIVO')
    $$;

    -- Para el servidor: rol de empresa sin depender del contexto de la petición.
    CREATE FUNCTION workflow.f_tiene_rol_empresa(p_usuario integer, p_rol varchar) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, workflow AS $$
      SELECT EXISTS (
        SELECT 1 FROM workflow.wf_perfiles_usuario pu
          JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil AND p.estado_wf = 'ACTIVO' AND p.ambito = 'EMPRESA'
          JOIN workflow.wf_perfiles_roles pr ON pr.perfil = p.perfil AND pr.rol = p_rol AND pr.estado_wf = 'ACTIVO'
         WHERE pu.id_usuario = p_usuario AND pu.estado_wf = 'ACTIVO' AND pu.id_parroquia IS NULL)
    $$;

    -- Trabajos visibles: la empresa ve todos; el párroco los de su parroquia; el operador los suyos.
    CREATE FUNCTION empresa.f_listar_transcripciones()
    RETURNS TABLE (id_trabajo integer, tipo integer, id_parroquia integer, parroquia varchar, tipo_nombre varchar, descripcion varchar, registros_estimados integer,
                   precio_cotizado numeric, monto_cotizado numeric, transcritos integer, precio_final numeric, monto_final numeric,
                   operadores jsonb, motivo varchar, fecha_solicitud timestamptz, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT t.id_trabajo, t.tipo, t.id_parroquia, pa.nombre, c.nombre, t.descripcion, t.registros_estimados, t.precio_cotizado, t.monto_cotizado,
             COALESCE(t.registros_transcritos, empresa.f_transcritos(t.id_trabajo)), t.precio_final, t.monto_final,
             COALESCE((SELECT jsonb_agg(jsonb_build_object('id', u.id_usuario, 'nombre', u.nombres || ' ' || u.apellidos) ORDER BY u.nombres)
                         FROM empresa.transcripcion_operadores o JOIN workflow.wf_usuario u ON u.id_usuario = o.id_usuario WHERE o.id_trabajo = t.id_trabajo), '[]'::jsonb),
             t.motivo, t.fecha_solicitud, t.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('TRANSCRIPCIONES', t.estado) a WHERE a.transaccion <> 'TRANSCRIBIR')
        FROM empresa.transcripciones t
        JOIN parroquia.parroquias pa ON pa.id_parroquia = t.id_parroquia
        JOIN parametricas.par_clasificador c ON c.id_clasificador = t.tipo
        JOIN workflow.wf_estados e ON e.tabla = 'TRANSCRIPCIONES' AND e.estado = t.estado
       WHERE (workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'TRANSCRIPCION_EMPRESA'))
          OR (t.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('TRANSCRIPCION_SOLICITUD'))
          OR EXISTS (SELECT 1 FROM empresa.transcripcion_operadores o WHERE o.id_trabajo = t.id_trabajo AND o.id_usuario = workflow.f_ctx_usuario()
                       AND t.estado IN ('EN_PROCESO', 'SUSPENDIDA') AND (workflow.f_ctx_es_empresa() OR t.id_parroquia = workflow.f_ctx_parroquia()))
       ORDER BY CASE t.estado WHEN 'SOLICITADA' THEN 0 WHEN 'EN_PROCESO' THEN 1 WHEN 'SUSPENDIDA' THEN 2 ELSE 3 END, t.fecha_solicitud DESC
    $$;

    CREATE FUNCTION empresa.f_parametros_transcripcion() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'tarifas', (SELECT jsonb_agg(jsonb_build_object('id', id_tarifa, 'desde', desde, 'hasta', hasta, 'precio', precio) ORDER BY desde) FROM empresa.tarifas_transcripcion),
        'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('TRANSCRIPCIONES', 'INICIAL') a),
        'tipos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre) ORDER BY c.orden), '[]'::jsonb)
                    FROM parametricas.f_clasificador('TIPO_SACRAMENTO') c WHERE COALESCE((c.atributos ->> 'registro_por_persona')::boolean, false)),
        'puede_tarifas', workflow.f_obtener_siguiente_estado('ACTIVO', 'EDITAR_TARIFA', 'TARIFAS_TRANSCRIPCION') IS NOT NULL,
        'operadores', CASE WHEN workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'TRANSCRIPCION_EMPRESA') THEN
          (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', u.id_usuario, 'nombre', u.nombres || ' ' || u.apellidos, 'descripcion', u.correo::text) ORDER BY u.nombres), '[]'::jsonb)
             FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_usuario u ON u.id_usuario = pu.id_usuario
            WHERE pu.perfil = 'OPERADOR_TRANSCRIPCION' AND pu.estado_wf = 'ACTIVO') END)
    $$;

    CREATE FUNCTION empresa.f_listar_operadores()
    RETURNS TABLE (id integer, nombre text, correo text, trabajos bigint, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT u.id_usuario, u.nombres || ' ' || u.apellidos, u.correo::text,
             (SELECT count(*) FROM empresa.transcripcion_operadores o JOIN empresa.transcripciones t ON t.id_trabajo = o.id_trabajo
               WHERE o.id_usuario = u.id_usuario AND t.estado IN ('EN_PROCESO', 'SUSPENDIDA')),
             pu.estado_wf, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('OPERADORES_TRANSCRIPCION', pu.estado_wf) a)
        FROM workflow.wf_perfiles_usuario pu
        JOIN workflow.wf_usuario u ON u.id_usuario = pu.id_usuario
        JOIN workflow.wf_estados e ON e.tabla = 'OPERADORES_TRANSCRIPCION' AND e.estado = pu.estado_wf
       WHERE pu.perfil = 'OPERADOR_TRANSCRIPCION' AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'TRANSCRIPCION_EMPRESA')
       ORDER BY pu.estado_wf, u.nombres
    $$;

    -- Últimas partidas que el operador registró en un trabajo, para revisar y quitar errores.
    CREATE FUNCTION empresa.f_mis_registros(p_trabajo integer)
    RETURNS TABLE (id_sacramento integer, libro varchar, folio varchar, partida varchar, nombre text, fecha_celebracion date, origen varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT s.id_sacramento, l.numero, s.folio, s.partida, comun.f_nombre(p), s.fecha_celebracion, i.origen
        FROM sacramentos.sacramentos s
        JOIN sacramentos.importaciones i ON i.id_importacion = s.id_importacion
        JOIN sacramentos.libros l ON l.id_libro = s.id_libro
        JOIN comun.personas p ON p.id_persona = s.id_persona
       WHERE i.id_trabajo = p_trabajo AND i.id_creado_por = workflow.f_ctx_usuario() AND s.estado = 'REGISTRADO'
         AND i.id_parroquia = workflow.f_ctx_parroquia()
       ORDER BY s.id_sacramento DESC LIMIT 100
    $$;

    -- ---------------------------------------------------------------- procedimientos
    CREATE PROCEDURE empresa.p_gestion_operador(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_usuario record;
      pu workflow.wf_perfiles_usuario%ROWTYPE;
      v_sig varchar;
      r record;
    BEGIN
      IF NOT workflow.f_ctx_es_empresa() THEN ${DENEGADO} END IF;
      SELECT * INTO pu FROM workflow.wf_perfiles_usuario WHERE id_usuario = NULLIF(j ->> 'id_usuario', '')::integer AND perfil = 'OPERADOR_TRANSCRIPCION';
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(pu.estado_wf, 'INICIAL'), v_tr, 'OPERADORES_TRANSCRIPCION');
      IF v_sig IS NULL OR (pu.id_perfil_usuario IS NULL AND v_tr <> 'CREAR_OPERADOR') THEN ${DENEGADO} END IF;

      IF v_tr = 'CREAR_OPERADOR' THEN
        IF NOT parametricas.f_correo_valido(j ->> 'correo') THEN notificacion := 'El correo no es válido'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'nombres', ''))) < 2 OR length(btrim(COALESCE(j ->> 'apellidos', ''))) < 2 THEN
          notificacion := 'Indique nombres y apellidos'; RETURN;
        END IF;
        SELECT * INTO v_usuario FROM workflow.f_asegurar_usuario(j);
        IF EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario WHERE id_usuario = v_usuario.id_usuario AND perfil = 'OPERADOR_TRANSCRIPCION') THEN
          notificacion := 'Ese usuario ya es operador'; RETURN;
        END IF;
        INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_creado_por) VALUES (v_usuario.id_usuario, 'OPERADOR_TRANSCRIPCION', workflow.f_ctx_usuario());
        datoadicional := v_usuario.id_usuario; correcto := true;
        codigoresultado := CASE WHEN v_usuario.es_nuevo THEN 201 ELSE 200 END;
        notificacion := CASE WHEN v_usuario.es_nuevo THEN 'Operador creado; se envió su contraseña temporal por correo' ELSE 'Operador agregado' END;
        RETURN;
      END IF;

      UPDATE workflow.wf_perfiles_usuario SET estado_wf = v_sig, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_perfil_usuario = pu.id_perfil_usuario;
      -- Al retirar a un operador se cierra su acceso en todas las parroquias; al reactivarlo vuelve donde tenga trabajos en curso.
      FOR r IN SELECT DISTINCT t.id_parroquia FROM empresa.transcripcion_operadores o JOIN empresa.transcripciones t ON t.id_trabajo = o.id_trabajo
                WHERE o.id_usuario = pu.id_usuario LOOP
        PERFORM empresa.f_sincronizar_acceso(r.id_parroquia, pu.id_usuario);
      END LOOP;
      datoadicional := pu.id_usuario; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'RETIRAR_OPERADOR' THEN 'Operador retirado' ELSE 'Operador reactivado' END;
    END $procedure$;

    CREATE PROCEDURE empresa.p_gestion_tarifa(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_precio numeric := NULLIF(j ->> 'precio', '')::numeric;
    BEGIN
      IF NOT workflow.f_ctx_es_empresa() OR workflow.f_obtener_siguiente_estado('ACTIVO', j ->> 'transaccion', 'TARIFAS_TRANSCRIPCION') IS NULL THEN ${DENEGADO} END IF;
      IF v_precio IS NULL OR v_precio <= 0 OR v_precio > 1000 THEN notificacion := 'El precio debe ser mayor a 0'; RETURN; END IF;
      UPDATE empresa.tarifas_transcripcion SET precio = round(v_precio, 2), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_tarifa = NULLIF(j ->> 'id_tarifa', '')::integer;
      IF NOT FOUND THEN notificacion := 'La tarifa no existe'; RETURN; END IF;
      datoadicional := (j ->> 'id_tarifa')::integer; correcto := true; codigoresultado := 200; notificacion := 'Tarifa actualizada';
    END $procedure$;

    CREATE PROCEDURE empresa.p_gestion_transcripcion(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      t empresa.transcripciones%ROWTYPE;
      v_sig varchar;
      v_estimados integer := NULLIF(j ->> 'registros_estimados', '')::integer;
      v_tipo integer := NULLIF(j ->> 'tipo', '')::integer;
      v_cot record;
      v_n integer;
      v_motivo text := NULLIF(btrim(j ->> 'motivo'), '');
      v_antes integer[];
      v_mensaje text;
      v_nuevos integer[];
      u integer;
    BEGIN
      SELECT * INTO t FROM empresa.transcripciones WHERE id_trabajo = NULLIF(j ->> 'id_trabajo', '')::integer FOR UPDATE;
      -- El párroco sólo actúa sobre trabajos de su parroquia activa.
      IF t.id_trabajo IS NOT NULL AND NOT workflow.f_ctx_es_empresa() AND t.id_parroquia IS DISTINCT FROM workflow.f_ctx_parroquia() THEN ${DENEGADO} END IF;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(t.estado, 'INICIAL'), v_tr, 'TRANSCRIPCIONES');
      IF v_sig IS NULL OR v_tr = 'TRANSCRIBIR' OR (t.id_trabajo IS NULL AND v_tr <> 'SOLICITAR_TRANSCRIPCION') THEN ${DENEGADO} END IF;

      IF v_tr = 'SOLICITAR_TRANSCRIPCION' THEN
        IF NOT EXISTS (SELECT 1 FROM sacramentos.f_columnas_importacion(v_tipo)) THEN notificacion := 'Elija el sacramento'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'descripcion', ''))) < 3 THEN notificacion := 'Indique qué libros se transcribirán'; RETURN; END IF;
        IF v_estimados IS NULL OR v_estimados NOT BETWEEN 1 AND 100000 THEN notificacion := 'Indique cuántos registros tienen los libros, entre 1 y 100000'; RETURN; END IF;
        SELECT * INTO v_cot FROM empresa.f_cotizar(v_estimados);
        INSERT INTO empresa.transcripciones (id_parroquia, tipo, descripcion, registros_estimados, precio_cotizado, monto_cotizado, estado, transaccion, id_solicitado_por)
        VALUES (workflow.f_ctx_parroquia(), v_tipo, left(btrim(j ->> 'descripcion'), 500), v_estimados, v_cot.precio, v_cot.monto, v_sig, v_tr, workflow.f_ctx_usuario())
        RETURNING id_trabajo INTO datoadicional;
        correcto := true; codigoresultado := 200;
        notificacion := format('Solicitud enviada. Cotización: Bs %s', to_char(v_cot.monto, 'FM999G999G990D00'));
        RETURN;
      END IF;

      IF v_tr IN ('CANCELAR_TRANSCRIPCION', 'RECHAZAR_TRANSCRIPCION') AND length(COALESCE(v_motivo, '')) < 5 THEN
        notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN;
      END IF;

      IF v_tr = 'ASIGNAR_OPERADORES' THEN
        SELECT array_agg(o.id_usuario) INTO v_antes FROM empresa.transcripcion_operadores o WHERE o.id_trabajo = t.id_trabajo;
        SELECT array_agg(DISTINCT x::integer) INTO v_nuevos FROM jsonb_array_elements_text(COALESCE(j -> 'operadores', '[]'::jsonb)) x;
        IF v_nuevos IS NULL THEN notificacion := 'Elija al menos un operador'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM unnest(v_nuevos) n WHERE NOT empresa.f_es_operador(n)) THEN notificacion := 'Sólo se asignan operadores activos'; RETURN; END IF;
        DELETE FROM empresa.transcripcion_operadores WHERE id_trabajo = t.id_trabajo;
        INSERT INTO empresa.transcripcion_operadores (id_trabajo, id_usuario) SELECT t.id_trabajo, n FROM unnest(v_nuevos) n;
      END IF;

      IF v_tr = 'CONCLUIR_TRANSCRIPCION' THEN
        v_n := empresa.f_transcritos(t.id_trabajo);
        SELECT * INTO v_cot FROM empresa.f_cotizar(GREATEST(v_n, 1));
        UPDATE empresa.transcripciones SET registros_transcritos = v_n, precio_final = v_cot.precio,
               monto_final = round(v_cot.precio * v_n, 2), fecha_conclusion = now() WHERE id_trabajo = t.id_trabajo;
        v_mensaje := format('Trabajo concluido: %s registros, Bs %s', v_n, to_char(round(v_cot.precio * v_n, 2), 'FM999G999G990D00'));
        UPDATE sacramentos.importaciones SET estado = 'CONCLUIDA', fecha_concluida = now(), transaccion = 'CONCLUIR_IMPORTACION',
               importadas = (SELECT count(*) FROM sacramentos.sacramentos s WHERE s.id_importacion = importaciones.id_importacion)
         WHERE id_trabajo = t.id_trabajo AND estado = 'EN_CURSO';
      END IF;

      UPDATE empresa.transcripciones SET estado = v_sig, transaccion = v_tr, motivo = COALESCE(v_motivo, motivo),
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_trabajo = t.id_trabajo;
      PERFORM empresa.f_sincronizar_trabajo(t.id_trabajo);
      FOREACH u IN ARRAY COALESCE(v_antes, ARRAY[]::integer[]) LOOP
        PERFORM empresa.f_sincronizar_acceso(t.id_parroquia, u);
      END LOOP;

      datoadicional := t.id_trabajo; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr
        WHEN 'ASIGNAR_OPERADORES' THEN 'Operadores asignados'
        WHEN 'CONCLUIR_TRANSCRIPCION' THEN v_mensaje
        WHEN 'SUSPENDER_TRANSCRIPCION' THEN 'Acceso suspendido'
        WHEN 'REANUDAR_TRANSCRIPCION' THEN 'Acceso reanudado'
        ELSE 'Trabajo cancelado' END;
    END $procedure$;

    -- Operador: abre una importación del trabajo (en línea o Excel), o quita una partida suya.
    CREATE PROCEDURE empresa.p_transcribir(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_accion varchar := j ->> 'accion';
      v_usuario integer := workflow.f_ctx_usuario();
      t empresa.transcripciones%ROWTYPE;
      v_imp integer;
      v_filas integer := NULLIF(j ->> 'filas', '')::integer;
    BEGIN
      SELECT * INTO t FROM empresa.transcripciones WHERE id_trabajo = NULLIF(j ->> 'id_trabajo', '')::integer AND id_parroquia = workflow.f_ctx_parroquia();
      IF t.id_trabajo IS NULL OR workflow.f_obtener_siguiente_estado(t.estado, 'TRANSCRIBIR', 'TRANSCRIPCIONES') IS NULL
         OR NOT EXISTS (SELECT 1 FROM empresa.transcripcion_operadores WHERE id_trabajo = t.id_trabajo AND id_usuario = v_usuario) THEN
        notificacion := 'El trabajo no está en curso o no le fue asignado'; RETURN;
      END IF;

      IF v_accion = 'EN_LINEA' THEN
        -- Una importación por operador y trabajo agrupa lo que escribe en línea; se cuenta fila a fila.
        SELECT id_importacion INTO v_imp FROM sacramentos.importaciones
         WHERE id_trabajo = t.id_trabajo AND id_creado_por = v_usuario AND origen = 'TRANSCRIPCION' AND estado = 'EN_CURSO' FOR UPDATE;
        IF v_imp IS NULL THEN
          INSERT INTO sacramentos.importaciones (id_parroquia, tipo, archivo, origen, filas, estado, transaccion, id_creado_por, id_trabajo)
          VALUES (t.id_parroquia, t.tipo, 'Transcripción en línea', 'TRANSCRIPCION', 1, 'EN_CURSO', 'INICIAR_IMPORTACION', v_usuario, t.id_trabajo)
          RETURNING id_importacion INTO v_imp;
        ELSE
          UPDATE sacramentos.importaciones SET filas = filas + 1 WHERE id_importacion = v_imp;
        END IF;
        notificacion := 'Importación lista';
      ELSIF v_accion = 'EXCEL' THEN
        IF v_filas IS NULL OR v_filas NOT BETWEEN 1 AND 5000 THEN notificacion := 'El archivo debe tener entre 1 y 5000 filas'; RETURN; END IF;
        INSERT INTO sacramentos.importaciones (id_parroquia, tipo, archivo, origen, filas, estado, transaccion, id_creado_por, id_trabajo)
        VALUES (t.id_parroquia, t.tipo, left(NULLIF(btrim(j ->> 'archivo'), ''), 200), 'EXCEL', v_filas, 'EN_CURSO', 'INICIAR_IMPORTACION', v_usuario, t.id_trabajo)
        RETURNING id_importacion INTO v_imp;
        notificacion := 'Importación iniciada';
      ELSIF v_accion = 'QUITAR' THEN
        UPDATE sacramentos.sacramentos s SET estado = 'ANULADO', transaccion = 'ANULAR_SACRAMENTO', id_modificado_por = v_usuario, fecha_modificado = now()
          FROM sacramentos.importaciones i
         WHERE s.id_sacramento = NULLIF(j ->> 'id_sacramento', '')::integer AND i.id_importacion = s.id_importacion
           AND i.id_trabajo = t.id_trabajo AND i.id_creado_por = v_usuario AND s.estado = 'REGISTRADO';
        IF NOT FOUND THEN notificacion := 'Sólo puede quitar partidas que usted transcribió en este trabajo'; RETURN; END IF;
        datoadicional := (j ->> 'id_sacramento')::integer; correcto := true; codigoresultado := 200; notificacion := 'Partida quitada';
        RETURN;
      ELSE
        ${DENEGADO}
      END IF;
      datoadicional := v_imp; correcto := true; codigoresultado := 200;
    END $procedure$;
  `);

  TRANSACCIONES.forEach(([tr, desc, icono, transiciones, roles, titular = false], i) => {
    pgm.sql(`INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden, solo_titular) VALUES ('TRANSCRIPCIONES', ${q(tr)}, ${q(desc)}, ${q(icono)}, ${i + 1}, ${titular});`);
    for (const [a, b] of transiciones) pgm.sql(`INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ('TRANSCRIPCIONES', ${q(a)}, ${q(tr)}, ${q(b)});`);
    for (const r of roles) pgm.sql(`INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES (${q(r)}, 'TRANSCRIPCIONES', ${q(tr)});`);
  });

  pgm.sql(procedimientoSacramento(true));
};

export const down = (pgm) => {
  pgm.sql(procedimientoSacramento(false));
  pgm.sql(`
    DROP PROCEDURE empresa.p_transcribir(text, boolean, text, integer, integer), empresa.p_gestion_transcripcion(text, boolean, text, integer, integer),
      empresa.p_gestion_tarifa(text, boolean, text, integer, integer), empresa.p_gestion_operador(text, boolean, text, integer, integer);
    DROP FUNCTION empresa.f_mis_registros(integer), empresa.f_listar_operadores(), empresa.f_parametros_transcripcion(), empresa.f_listar_transcripciones(),
      workflow.f_tiene_rol_empresa(integer, varchar), workflow.f_solo_transcriptor(integer, integer), empresa.f_sincronizar_trabajo(integer),
      empresa.f_sincronizar_acceso(integer, integer), empresa.f_es_operador(integer), empresa.f_transcritos(integer), empresa.f_cotizar(integer);
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu IN (16, 39, 95, 96);
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (16, 39, 95, 96);
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN ('TRANSCRIPCIONES', 'OPERADORES_TRANSCRIPCION', 'TARIFAS_TRANSCRIPCION')
       OR rol = 'TRANSCRIPCION_OPERADOR';
    DELETE FROM workflow.wf_transiciones WHERE tabla IN ('TRANSCRIPCIONES', 'OPERADORES_TRANSCRIPCION', 'TARIFAS_TRANSCRIPCION');
    DELETE FROM workflow.wf_transacciones WHERE tabla IN ('TRANSCRIPCIONES', 'OPERADORES_TRANSCRIPCION', 'TARIFAS_TRANSCRIPCION');
    DELETE FROM workflow.wf_estados WHERE tabla IN ('TRANSCRIPCIONES', 'OPERADORES_TRANSCRIPCION', 'TARIFAS_TRANSCRIPCION');
    DELETE FROM workflow.wf_tablas WHERE tabla IN ('TRANSCRIPCIONES', 'OPERADORES_TRANSCRIPCION', 'TARIFAS_TRANSCRIPCION');
    DROP INDEX sacramentos.ix_importaciones_trabajo;
    ALTER TABLE sacramentos.importaciones DROP COLUMN id_trabajo;
    DROP TABLE empresa.transcripcion_operadores, empresa.transcripciones, empresa.tarifas_transcripcion;
    DELETE FROM workflow.wf_perfiles_usuario WHERE perfil IN ('OPERADOR_TRANSCRIPCION', 'TRANSCRIPTOR');
    DELETE FROM workflow.wf_perfiles_roles WHERE perfil IN ('OPERADOR_TRANSCRIPCION', 'TRANSCRIPTOR') OR rol IN ('TRANSCRIPCION_SOLICITUD', 'TRANSCRIPCION_OPERADOR', 'TRANSCRIPCION_EMPRESA', 'OPERADOR_EMPRESA');
    DELETE FROM workflow.wf_roles WHERE rol IN ('TRANSCRIPCION_SOLICITUD', 'TRANSCRIPCION_OPERADOR', 'TRANSCRIPCION_EMPRESA', 'OPERADOR_EMPRESA');
    DELETE FROM workflow.wf_perfiles WHERE perfil IN ('OPERADOR_TRANSCRIPCION', 'TRANSCRIPTOR');
  `);
};
