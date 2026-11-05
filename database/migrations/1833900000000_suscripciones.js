// Fase 8 (1/3): suscripciones.
//
// La suscripción es del párroco titular y cubre sus parroquias. Guarda lo contratado (parroquias, templos o capillas,
// usuarios y módulos adicionales), el monto mensual que resulta del plan y la periodicidad (mensual o anual).
//
// Vigencia: vence en el mayor entre el fin del uso gratis y lo pagado. Desde siete días antes avisa; al vencer quedan
// días de gracia (5 por defecto, configurable) y después la parroquia pasa a sólo consulta: se ve todo, pero no se
// registra ni se cambia nada hasta renovar. Una suscripción suspendida por la empresa también queda en sólo consulta.
//
// Límites: lo contratado se hace cumplir al crear o habilitar templos y usuarios, y un módulo no contratado no aparece
// en el menú ni permite sus acciones. Un cambio de plan rige al instante y el monto nuevo se cobra desde el próximo
// período. Al dar de alta una parroquia más del mismo párroco, el plan la suma.
//
// Alta: la empresa revisa la solicitud del sitio y da de alta cada parroquia; la primera crea la suscripción con lo
// pedido y el uso gratis de la promoción que tenía la solicitud.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, workflow, parametricas`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;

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

// ---------------------------------------------------------------- parches
const PARROQUIA = 'parroquia.p_gestion_parroquia(text,boolean,text,integer,integer)';
const parroquia = [
  [`      v_id integer;
    BEGIN`, `      v_id integer;
      v_sol empresa.solicitudes_contacto%ROWTYPE;
      v_idx integer := NULLIF(j ->> 'solicitud_indice', '')::integer;
      v_promo jsonb;
      v_base empresa.plan_base%ROWTYPE;
    BEGIN`],
  [`        SELECT * INTO v_usr FROM workflow.f_asegurar_usuario(j);
        -- La suscripción es del párroco: una parroquia más entra en la que ya tiene vigente.
        SELECT id_suscripcion INTO v_susc FROM empresa.suscripciones WHERE id_titular = v_usr.id_usuario AND estado = 'VIGENTE' LIMIT 1;
        IF v_susc IS NULL THEN
          INSERT INTO empresa.suscripciones (id_titular, id_plan, transaccion, id_creado_por)
          SELECT v_usr.id_usuario, id_plan, v_tr, workflow.f_ctx_usuario() FROM empresa.planes WHERE codigo = 'BASE'
          RETURNING id_suscripcion INTO v_susc;
        END IF;`,
  `        -- Alta desde una solicitud del sitio: cada parroquia pedida se da de alta una sola vez.
        IF NULLIF(j ->> 'id_solicitud', '') IS NOT NULL THEN
          SELECT * INTO v_sol FROM empresa.solicitudes_contacto WHERE id_solicitud = (j ->> 'id_solicitud')::integer FOR UPDATE;
          IF v_sol.id_solicitud IS NULL OR v_sol.estado <> 'NUEVA' OR v_idx IS NULL OR v_idx NOT BETWEEN 0 AND jsonb_array_length(v_sol.parroquias) - 1
             OR (v_sol.parroquias -> v_idx) ? 'id_parroquia' THEN
            notificacion := 'Esa parroquia de la solicitud ya fue dada de alta'; RETURN;
          END IF;
        END IF;
        SELECT * INTO v_usr FROM workflow.f_asegurar_usuario(j);
        -- La suscripción es del párroco: una parroquia más entra en la que ya tiene.
        SELECT id_suscripcion INTO v_susc FROM empresa.suscripciones WHERE id_titular = v_usr.id_usuario AND estado <> 'CANCELADA' ORDER BY id_suscripcion LIMIT 1;
        IF v_susc IS NULL THEN
          SELECT * INTO v_base FROM empresa.plan_base;
          -- Se respeta la promoción vigente cuando se hizo la solicitud; si no hubo, la de hoy.
          v_promo := COALESCE((SELECT jsonb_build_object('cantidad', pr.cantidad, 'unidad', pr.unidad) FROM empresa.promociones pr WHERE pr.id_promocion = v_sol.id_promocion),
                              empresa.f_promocion_vigente(COALESCE(v_sol.id_circunscripcion, (j ->> 'id_circunscripcion')::integer)));
          INSERT INTO empresa.suscripciones (id_titular, id_plan, transaccion, id_creado_por, id_solicitud, cantidad_parroquias, cantidad_templos, cantidad_usuarios, modulos, fecha_fin_gratis)
          SELECT v_usr.id_usuario, pl.id_plan, v_tr, workflow.f_ctx_usuario(), v_sol.id_solicitud,
                 GREATEST(jsonb_array_length(COALESCE(v_sol.parroquias, '[]'::jsonb)), v_base.incluye_parroquias),
                 GREATEST(COALESCE(v_sol.templos, 0), v_base.incluye_templos), GREATEST(COALESCE(v_sol.usuarios, 0), v_base.incluye_usuarios),
                 COALESCE(v_sol.modulos, '{}'),
                 (current_date + CASE WHEN v_promo IS NULL THEN interval '0 days' WHEN v_promo ->> 'unidad' = 'MESES' THEN make_interval(months => (v_promo ->> 'cantidad')::integer)
                                      ELSE make_interval(days => (v_promo ->> 'cantidad')::integer) END)::date
            FROM empresa.planes pl WHERE pl.codigo = 'BASE'
          RETURNING id_suscripcion INTO v_susc;
        END IF;`],
  [`        PERFORM parroquia.f_crear_clave(v_id, 1, 'ACTIVA');`,
    `        PERFORM parroquia.f_crear_clave(v_id, 1, 'ACTIVA');
        -- Una parroquia más del mismo párroco amplía el plan; el monto nuevo rige desde el próximo período.
        UPDATE empresa.suscripciones s SET cantidad_parroquias = GREATEST(s.cantidad_parroquias, (SELECT count(*) FROM parroquia.parroquias p WHERE p.id_suscripcion = s.id_suscripcion))
         WHERE s.id_suscripcion = v_susc;
        PERFORM empresa.f_recotizar(v_susc);
        IF v_sol.id_solicitud IS NOT NULL THEN
          UPDATE empresa.solicitudes_contacto SET parroquias = jsonb_set(parroquias, ARRAY[v_idx::text, 'id_parroquia'], to_jsonb(v_id)) WHERE id_solicitud = v_sol.id_solicitud;
          UPDATE empresa.solicitudes_contacto SET estado = 'ATENDIDA', transaccion = 'ATENDER_SOLICITUD', id_atendido_por = workflow.f_ctx_usuario(), fecha_atencion = now()
           WHERE id_solicitud = v_sol.id_solicitud AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(parroquias) x WHERE NOT x ? 'id_parroquia');
        END IF;`],
];

const USUARIOS = 'workflow.p_gestion_usuario_parroquia(text,boolean,text,integer,integer)';
const usuarios = [
  [`        SELECT * INTO v_usr FROM workflow.f_asegurar_usuario(j);`,
    `        IF j ->> 'perfil' <> 'TRANSCRIPTOR' AND NOT empresa.f_usuario_cabe(v_p, (SELECT u.id_usuario FROM workflow.wf_usuario u WHERE lower(u.correo) = lower(btrim(j ->> 'correo')))) THEN
          notificacion := empresa.f_mensaje_limite(v_p, 'USUARIOS'); RETURN;
        END IF;
        SELECT * INTO v_usr FROM workflow.f_asegurar_usuario(j);`],
  [`      UPDATE workflow.wf_perfiles_usuario SET estado_wf = v_sig, transaccion = v_tr,`,
    `      IF v_tr = 'REACTIVAR_USUARIO' AND v_fila.perfil <> 'TRANSCRIPTOR' AND NOT empresa.f_usuario_cabe(v_p, v_fila.id_usuario) THEN
        notificacion := empresa.f_mensaje_limite(v_p, 'USUARIOS'); RETURN;
      END IF;
      UPDATE workflow.wf_perfiles_usuario SET estado_wf = v_sig, transaccion = v_tr,`],
];

const TEMPLO = 'misas.p_gestion_templo(text,boolean,text,integer,integer)';
const templo = [[`      IF v_tr IN ('CREAR_TEMPLO', 'EDITAR_TEMPLO') THEN`,
  `      IF v_tr IN ('CREAR_TEMPLO', 'HABILITAR_TEMPLO') AND NOT empresa.f_templo_cabe(v_p) THEN notificacion := empresa.f_mensaje_limite(v_p, 'TEMPLOS'); RETURN; END IF;
      IF v_tr IN ('CREAR_TEMPLO', 'EDITAR_TEMPLO') THEN`]];

const SIGUIENTE = 'workflow.f_obtener_siguiente_estado(character varying,character varying,character varying)';
const siguiente = [[`         AND (NOT t.solo_titular OR p.es_titular)`,
  `         AND (NOT t.solo_titular OR p.es_titular)
         AND empresa.f_modulo_habilitado((SELECT tb.modulo_comercial FROM workflow.wf_tablas tb WHERE tb.tabla = p_tabla))`]];

const MENU = 'workflow.f_menu_usuario()';
const menu = [[`WHERE m.estado_wf = 'ACTIVO' AND m.nro_menu IN (`, `WHERE m.estado_wf = 'ACTIVO' AND empresa.f_modulo_habilitado(m.modulo_comercial) AND m.nro_menu IN (`]];

const ACCESOS = 'workflow.f_accesos_usuario()';
const accesos = [[`JOIN workflow.wf_accesos_directos d ON d.id_acceso = ra.id_acceso AND d.estado_wf = 'ACTIVO'`,
  `JOIN workflow.wf_accesos_directos d ON d.id_acceso = ra.id_acceso AND d.estado_wf = 'ACTIVO' AND empresa.f_modulo_habilitado(d.modulo_comercial)`]];

const CONFIG = 'parametricas.p_gestion_configuracion(text,boolean,text,integer,integer)';
const config = [[`      UPDATE parametricas.par_configuracion SET valor = j ->> 'valor' WHERE clave = v_fila.clave;`,
  `      IF v_fila.tipo = 'ENTERO' AND COALESCE(j ->> 'valor', '') !~ '^[0-9]{1,3}$' THEN notificacion := 'Indique un número entero de hasta 3 cifras'; RETURN; END IF;
      UPDATE parametricas.par_configuracion SET valor = j ->> 'valor' WHERE clave = v_fila.clave;`]];

const PARCHES = [[PARROQUIA, parroquia], [USUARIOS, usuarios], [TEMPLO, templo], [SIGUIENTE, siguiente], [MENU, menu], [ACCESOS, accesos], [CONFIG, config]];

const LISTAR_SOLICITUDES_ANTES = `
    CREATE FUNCTION empresa.f_listar_solicitudes()
    RETURNS TABLE (id_solicitud integer, nombre varchar, parroquia varchar, diocesis varchar, parroquias jsonb, correo varchar, telefono varchar, plan text, mensaje text,
                   fecha_solicitud timestamptz, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE AS $$
      SELECT s.id_solicitud, s.nombre, s.parroquia, e.nombre, s.parroquias, s.correo, s.telefono,
             CASE WHEN s.monto_mensual IS NOT NULL THEN concat_ws(' · ', format('%s parroquia(s), %s templo(s), %s usuario(s)', GREATEST(jsonb_array_length(s.parroquias), 1), COALESCE(s.templos, 1), COALESCE(s.usuarios, 3)),
               format('Bs %s al mes', trim_scale(s.monto_mensual)), (SELECT format('%s %s gratis', pr.cantidad, CASE pr.unidad WHEN 'MESES' THEN 'meses' ELSE 'días' END) FROM empresa.promociones pr WHERE pr.id_promocion = s.id_promocion)) END,
             s.mensaje, s.fecha_solicitud, s.estado, d.descripcion, d.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('SOLICITUDES_CONTACTO', s.estado) a)
        FROM empresa.solicitudes_contacto s
        LEFT JOIN parametricas.par_eclesiastico e ON e.id_circunscripcion = s.id_circunscripcion
        JOIN workflow.wf_estados d ON d.tabla = 'SOLICITUDES_CONTACTO' AND d.estado = s.estado
       ORDER BY s.fecha_solicitud DESC LIMIT 200
    $$;`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ('SUSCRIPCION_DIAS_GRACIA', '5', 'Días de gracia después del vencimiento de una suscripción, antes de pasar a sólo consulta', true, 'ENTERO', 'SISTEMA'),
      ('SUSCRIPCION_DIAS_AVISO', '7', 'Días antes del vencimiento de una suscripción en que se empieza a avisar', true, 'ENTERO', 'SISTEMA');

    -- ---------------------------------------------------------------- datos
    ALTER TABLE empresa.suscripciones
      ADD COLUMN periodicidad varchar(10) NOT NULL DEFAULT 'MENSUAL' CHECK (periodicidad IN ('MENSUAL', 'ANUAL')),
      ADD COLUMN pagado_hasta date,
      ADD COLUMN id_solicitud integer REFERENCES empresa.solicitudes_contacto (id_solicitud),
      ADD COLUMN motivo varchar(300);

    -- Módulos que se venden aparte: sus tablas, menús y accesos sólo funcionan si están contratados.
    ALTER TABLE workflow.wf_tablas ADD COLUMN modulo_comercial varchar(30);
    ALTER TABLE workflow.wf_menus ADD COLUMN modulo_comercial varchar(30);
    ALTER TABLE workflow.wf_accesos_directos ADD COLUMN modulo_comercial varchar(30);
    UPDATE workflow.wf_tablas SET modulo_comercial = 'CATEQUESIS' WHERE tabla IN ('CURSOS', 'INSCRIPCIONES', 'REQUISITOS_CATEQUESIS');
    UPDATE workflow.wf_tablas SET modulo_comercial = 'COMUNION' WHERE tabla = 'COMUNION_DOMICILIO';
    UPDATE workflow.wf_menus SET modulo_comercial = 'CATEQUESIS' WHERE ruta = '/catequesis';
    UPDATE workflow.wf_menus SET modulo_comercial = 'COMUNION' WHERE ruta = '/comunion-domicilio';
    UPDATE workflow.wf_accesos_directos SET modulo_comercial = 'CATEQUESIS' WHERE ruta = '/catequesis';
    UPDATE workflow.wf_accesos_directos SET modulo_comercial = 'COMUNION' WHERE ruta = '/comunion-domicilio';

    -- ---------------------------------------------------------------- funciones base
    CREATE FUNCTION empresa.f_recotizar(p_susc integer) RETURNS numeric
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v numeric;
    BEGIN
      UPDATE empresa.suscripciones s
         SET monto_mensual = (empresa.f_cotizar_plan(s.cantidad_parroquias, s.cantidad_templos, s.cantidad_usuarios, s.modulos) ->> 'mensual')::numeric
       WHERE s.id_suscripcion = p_susc RETURNING s.monto_mensual INTO v;
      RETURN v;
    END $$;

    CREATE FUNCTION empresa.f_suscripcion_de(p_parroquia integer) RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = p_parroquia $$;

    CREATE FUNCTION empresa.f_config_entero(p_clave varchar, p_defecto integer) RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE((SELECT CASE WHEN valor ~ '^[0-9]{1,3}$' THEN valor::integer END FROM parametricas.par_configuracion WHERE clave = p_clave), p_defecto)
    $$;

    -- Lo que usa hoy una suscripción, para compararlo con lo contratado.
    CREATE FUNCTION empresa.f_uso(p_susc integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'parroquias', (SELECT count(*) FROM parroquia.parroquias p WHERE p.id_suscripcion = p_susc),
        'templos', (SELECT count(*) FROM parroquia.templos t JOIN parroquia.parroquias p ON p.id_parroquia = t.id_parroquia WHERE p.id_suscripcion = p_susc AND t.estado = 'ACTIVO'),
        'usuarios', (SELECT count(DISTINCT pu.id_usuario) FROM workflow.wf_perfiles_usuario pu JOIN parroquia.parroquias p ON p.id_parroquia = pu.id_parroquia
                      WHERE p.id_suscripcion = p_susc AND pu.estado_wf = 'ACTIVO' AND pu.perfil <> 'TRANSCRIPTOR'))
    $$;

    CREATE FUNCTION empresa.f_templo_cabe(p_parroquia integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT (empresa.f_uso(s.id_suscripcion) ->> 'templos')::integer < s.cantidad_templos
        FROM empresa.suscripciones s WHERE s.id_suscripcion = empresa.f_suscripcion_de(p_parroquia)
    $$;

    -- Quien ya tiene acceso en alguna parroquia de la suscripción no ocupa un usuario más.
    CREATE FUNCTION empresa.f_usuario_cabe(p_parroquia integer, p_usuario integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario pu JOIN parroquia.parroquias p ON p.id_parroquia = pu.id_parroquia
                      WHERE pu.id_usuario = p_usuario AND p.id_suscripcion = s.id_suscripcion AND pu.estado_wf = 'ACTIVO' AND pu.perfil <> 'TRANSCRIPTOR')
             OR (empresa.f_uso(s.id_suscripcion) ->> 'usuarios')::integer < s.cantidad_usuarios
        FROM empresa.suscripciones s WHERE s.id_suscripcion = empresa.f_suscripcion_de(p_parroquia)
    $$;

    CREATE FUNCTION empresa.f_mensaje_limite(p_parroquia integer, p_recurso varchar) RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT format('Su plan permite %s %s y ya están en uso. El párroco puede ampliarlo en Mi parroquia > Suscripción',
                    CASE p_recurso WHEN 'TEMPLOS' THEN s.cantidad_templos ELSE s.cantidad_usuarios END,
                    CASE p_recurso WHEN 'TEMPLOS' THEN CASE WHEN s.cantidad_templos = 1 THEN 'templo o capilla' ELSE 'templos o capillas' END
                                   ELSE CASE WHEN s.cantidad_usuarios = 1 THEN 'usuario' ELSE 'usuarios' END END)
        FROM empresa.suscripciones s WHERE s.id_suscripcion = empresa.f_suscripcion_de(p_parroquia)
    $$;

    -- Códigos de los módulos que puede usar una suscripción: los de la base y los contratados.
    CREATE FUNCTION empresa.f_modulos_codigos(p_susc integer) RETURNS varchar[]
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(array_agg(m.codigo), '{}') FROM empresa.portal_modulos m, empresa.suscripciones s
       WHERE s.id_suscripcion = p_susc AND m.codigo IS NOT NULL AND (m.incluido_base OR m.id_portal_modulo = ANY (s.modulos))
    $$;

    -- Sin parroquia en el contexto (empresa o portal) todo está habilitado.
    CREATE FUNCTION empresa.f_modulo_habilitado(p_codigo varchar) RETURNS boolean
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF p_codigo IS NULL OR workflow.f_ctx_parroquia() IS NULL OR workflow.f_ctx_es_empresa() THEN RETURN true; END IF;
      RETURN p_codigo = ANY (empresa.f_modulos_codigos(empresa.f_suscripcion_de(workflow.f_ctx_parroquia())));
    END $$;

    -- Situación de la suscripción a la fecha.
    CREATE FUNCTION empresa.f_situacion(p_susc integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      s empresa.suscripciones%ROWTYPE;
      v_hoy date := current_date;
      v_vence date;
      v_gracia integer := empresa.f_config_entero('SUSCRIPCION_DIAS_GRACIA', 5);
      v_aviso integer := empresa.f_config_entero('SUSCRIPCION_DIAS_AVISO', 7);
      v_prueba boolean;
      v_estado text;
    BEGIN
      SELECT * INTO s FROM empresa.suscripciones WHERE id_suscripcion = p_susc;
      IF s.id_suscripcion IS NULL THEN RETURN NULL; END IF;
      v_vence := GREATEST(s.fecha_fin_gratis, s.pagado_hasta);
      v_prueba := s.fecha_fin_gratis IS NOT NULL AND COALESCE(s.pagado_hasta, '-infinity'::date) < s.fecha_fin_gratis;
      v_estado := CASE
        WHEN s.estado = 'SUSPENDIDA' THEN 'SUSPENDIDA'
        WHEN s.estado = 'CANCELADA' THEN 'CANCELADA'
        WHEN v_vence IS NULL THEN 'AL_DIA'
        WHEN v_hoy <= v_vence AND v_vence - v_hoy < v_aviso THEN 'POR_VENCER'
        WHEN v_hoy <= v_vence THEN CASE WHEN v_prueba THEN 'PRUEBA' ELSE 'AL_DIA' END
        WHEN v_hoy <= v_vence + v_gracia THEN 'EN_GRACIA'
        ELSE 'SOLO_CONSULTA' END;
      RETURN jsonb_build_object('estado', v_estado, 'vence', v_vence, 'gracia_hasta', v_vence + v_gracia, 'dias', v_vence - v_hoy, 'prueba', v_prueba,
        'escribe', v_estado NOT IN ('SOLO_CONSULTA', 'SUSPENDIDA', 'CANCELADA'),
        'descripcion', CASE v_estado WHEN 'PRUEBA' THEN 'Uso gratis' WHEN 'AL_DIA' THEN 'Al día' WHEN 'POR_VENCER' THEN 'Por vencer' WHEN 'EN_GRACIA' THEN 'Vencida, en días de gracia'
                                     WHEN 'SOLO_CONSULTA' THEN 'Sólo consulta' WHEN 'SUSPENDIDA' THEN 'Suspendida' ELSE 'Cancelada' END,
        'tono', CASE WHEN v_estado IN ('PRUEBA') THEN 'info' WHEN v_estado = 'AL_DIA' THEN 'exito' WHEN v_estado IN ('POR_VENCER', 'EN_GRACIA') THEN 'alerta'
                     WHEN v_estado = 'CANCELADA' THEN 'neutro' ELSE 'peligro' END);
    END $$;

    -- Lo llama el backend antes de cada escritura. Devuelve el motivo si la parroquia sólo puede consultar.
    -- Quedan libres la propia suscripción (para cambiar el plan y pagar), la clave de cifrado y el trabajo
    -- de los transcriptores de la empresa.
    CREATE FUNCTION empresa.f_bloqueo_escritura(p_procedimiento varchar) RETURNS text
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE v jsonb;
    BEGIN
      IF workflow.f_ctx_es_empresa() OR workflow.f_ctx_parroquia() IS NULL
         OR p_procedimiento IN ('empresa.p_gestion_suscripcion', 'empresa.p_transcribir', 'parroquia.p_gestion_clave') THEN
        RETURN NULL;
      END IF;
      v := empresa.f_situacion(empresa.f_suscripcion_de(workflow.f_ctx_parroquia()));
      IF v IS NULL OR (v ->> 'escribe')::boolean THEN RETURN NULL; END IF;
      RETURN CASE v ->> 'estado'
        WHEN 'SUSPENDIDA' THEN 'La suscripción está suspendida: puede consultar, pero no registrar ni cambiar datos. Comuníquese con Párroco Control'
        ELSE format('La suscripción venció el %s: puede consultar, pero para registrar o cambiar datos el párroco debe renovarla en Mi parroquia > Suscripción',
                    to_char((v ->> 'vence')::date, 'DD/MM/YYYY')) END;
    END $$;

    -- Aviso para la cabecera: sólo cuando hay algo que atender.
    CREATE FUNCTION empresa.f_aviso_suscripcion() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE v jsonb;
    BEGIN
      IF workflow.f_ctx_parroquia() IS NULL OR workflow.f_ctx_es_empresa() THEN RETURN NULL; END IF;
      v := empresa.f_situacion(empresa.f_suscripcion_de(workflow.f_ctx_parroquia()));
      IF v IS NULL OR v ->> 'estado' NOT IN ('POR_VENCER', 'EN_GRACIA', 'SOLO_CONSULTA', 'SUSPENDIDA') THEN RETURN NULL; END IF;
      RETURN v || jsonb_build_object('titular', workflow.f_tiene_rol('SUSCRIPCION_TITULAR'));
    END $$;

    -- ---------------------------------------------------------------- lo que ya existe
    -- Las suscripciones anteriores conservan lo que usan, con los módulos disponibles y el uso gratis de lanzamiento.
    UPDATE empresa.suscripciones s SET
      cantidad_parroquias = GREATEST((empresa.f_uso(s.id_suscripcion) ->> 'parroquias')::integer, b.incluye_parroquias),
      cantidad_templos = GREATEST((empresa.f_uso(s.id_suscripcion) ->> 'templos')::integer, b.incluye_templos),
      cantidad_usuarios = GREATEST((empresa.f_uso(s.id_suscripcion) ->> 'usuarios')::integer, b.incluye_usuarios),
      modulos = (SELECT COALESCE(array_agg(m.id_portal_modulo), '{}') FROM empresa.portal_modulos m WHERE NOT m.incluido_base AND m.estado = 'DISPONIBLE' AND m.visible),
      fecha_fin_gratis = COALESCE(s.fecha_fin_gratis, (current_date + interval '2 months')::date)
      FROM empresa.plan_base b;
    UPDATE empresa.suscripciones s SET monto_mensual = (empresa.f_cotizar_plan(s.cantidad_parroquias, s.cantidad_templos, s.cantidad_usuarios, s.modulos) ->> 'mensual')::numeric;
    ALTER TABLE empresa.suscripciones ALTER COLUMN cantidad_parroquias SET NOT NULL, ALTER COLUMN cantidad_templos SET NOT NULL, ALTER COLUMN cantidad_usuarios SET NOT NULL;

    -- ---------------------------------------------------------------- flujo y menús
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES ('SUSCRIPCION_TITULAR', 'PARROQUIA', 'Ve y cambia la suscripción del párroco');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado) VALUES ('PARROCO', 'SUSCRIPCION_TITULAR', true);
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES ('SUSCRIPCIONES', 'EMPRESA', 'empresa', 'suscripciones', 'Suscripciones de los párrocos');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES
      ('SUSCRIPCIONES', 'VIGENTE', 'Vigente', 'exito', 1), ('SUSCRIPCIONES', 'SUSPENDIDA', 'Suspendida', 'peligro', 2), ('SUSCRIPCIONES', 'CANCELADA', 'Cancelada', 'neutro', 3);
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES
      ('SUSCRIPCIONES', 'CAMBIAR_PLAN', 'Cambiar plan', 'tune', 1), ('SUSCRIPCIONES', 'EXTENDER_PRUEBA', 'Extender uso gratis', 'more_time', 2),
      ('SUSCRIPCIONES', 'SUSPENDER_SUSCRIPCION', 'Suspender', 'block', 3), ('SUSCRIPCIONES', 'REACTIVAR_SUSCRIPCION', 'Reactivar', 'check_circle', 4);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES
      ('SUSCRIPCIONES', 'VIGENTE', 'CAMBIAR_PLAN', 'VIGENTE'), ('SUSCRIPCIONES', 'SUSPENDIDA', 'CAMBIAR_PLAN', 'SUSPENDIDA'),
      ('SUSCRIPCIONES', 'VIGENTE', 'EXTENDER_PRUEBA', 'VIGENTE'),
      ('SUSCRIPCIONES', 'VIGENTE', 'SUSPENDER_SUSCRIPCION', 'SUSPENDIDA'), ('SUSCRIPCIONES', 'SUSPENDIDA', 'REACTIVAR_SUSCRIPCION', 'VIGENTE');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion)
    SELECT 'EMPRESA_ADMIN', 'SUSCRIPCIONES', transaccion FROM workflow.wf_transacciones WHERE tabla = 'SUSCRIPCIONES'
    UNION ALL SELECT 'SUSCRIPCION_TITULAR', 'SUSCRIPCIONES', 'CAMBIAR_PLAN';
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES
      (18, 'PARROQUIA', 10, 'Suscripción', '/parroquia/suscripcion', 'workspace_premium', 18),
      (99, 'EMPRESA', 90, 'Suscripciones', '/empresa/suscripciones', 'workspace_premium', 2);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('SUSCRIPCION_TITULAR', 18), ('EMPRESA_ADMIN', 99);

    -- ---------------------------------------------------------------- consultas
    -- Detalle de una suscripción: la de la parroquia del contexto para su párroco, o cualquiera para la empresa.
    CREATE FUNCTION empresa.f_suscripcion(p_susc integer DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_id integer;
      s empresa.suscripciones%ROWTYPE;
      b empresa.plan_base%ROWTYPE;
    BEGIN
      IF workflow.f_ctx_es_empresa() THEN
        IF NOT workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN') THEN RETURN NULL; END IF;
        v_id := p_susc;
      ELSE
        IF NOT workflow.f_tiene_rol('SUSCRIPCION_TITULAR') THEN RETURN NULL; END IF;
        v_id := empresa.f_suscripcion_de(workflow.f_ctx_parroquia());
      END IF;
      SELECT * INTO s FROM empresa.suscripciones WHERE id_suscripcion = v_id;
      IF s.id_suscripcion IS NULL THEN RETURN NULL; END IF;
      SELECT * INTO b FROM empresa.plan_base;
      RETURN jsonb_build_object(
        'id', s.id_suscripcion, 'estado', s.estado, 'motivo', s.motivo, 'fecha_inicio', s.fecha_inicio, 'fecha_fin_gratis', s.fecha_fin_gratis, 'pagado_hasta', s.pagado_hasta,
        'periodicidad', s.periodicidad, 'monto_mensual', s.monto_mensual,
        'monto_periodo', CASE s.periodicidad WHEN 'ANUAL' THEN s.monto_mensual * b.meses_pagados_anual ELSE s.monto_mensual END,
        'cantidades', jsonb_build_object('parroquias', s.cantidad_parroquias, 'templos', s.cantidad_templos, 'usuarios', s.cantidad_usuarios),
        'uso', empresa.f_uso(s.id_suscripcion),
        'modulos', to_jsonb(s.modulos),
        'situacion', empresa.f_situacion(s.id_suscripcion),
        'titular', (SELECT jsonb_build_object('nombres', u.nombres, 'apellidos', u.apellidos, 'correo', u.correo) FROM workflow.wf_usuario u WHERE u.id_usuario = s.id_titular),
        'parroquias', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p.id_parroquia, 'nombre', p.nombre, 'estado', p.estado) ORDER BY p.nombre), '[]'::jsonb)
                         FROM parroquia.parroquias p WHERE p.id_suscripcion = s.id_suscripcion),
        'plan', empresa.f_portal_plan(),
        'incluidos', (SELECT COALESCE(jsonb_agg(m.titulo ORDER BY m.orden), '[]'::jsonb) FROM empresa.portal_modulos m WHERE m.incluido_base AND m.visible),
        'opciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', m.id_portal_modulo, 'titulo', m.titulo, 'precio_mensual', m.precio_mensual, 'estado', m.estado) ORDER BY m.orden), '[]'::jsonb)
                       FROM empresa.portal_modulos m WHERE NOT m.incluido_base AND m.visible AND (m.estado = 'DISPONIBLE' OR m.id_portal_modulo = ANY (s.modulos))),
        'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('SUSCRIPCIONES', s.estado) a));
    END $$;

    CREATE FUNCTION empresa.f_listar_suscripciones()
    RETURNS TABLE (id integer, titular text, correo varchar, parroquias text, plan text, periodicidad varchar, monto_mensual numeric, vence date,
                   situacion jsonb, estado varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT s.id_suscripcion, u.nombres || ' ' || u.apellidos, u.correo,
             (SELECT string_agg(p.nombre, ', ' ORDER BY p.nombre) FROM parroquia.parroquias p WHERE p.id_suscripcion = s.id_suscripcion),
             format('%s parroquia(s), %s templo(s), %s usuario(s)', s.cantidad_parroquias, s.cantidad_templos, s.cantidad_usuarios)
               || COALESCE(' · ' || (SELECT string_agg(m.titulo, ', ' ORDER BY m.orden) FROM empresa.portal_modulos m WHERE m.id_portal_modulo = ANY (s.modulos)), ''),
             s.periodicidad, s.monto_mensual, (empresa.f_situacion(s.id_suscripcion) ->> 'vence')::date, empresa.f_situacion(s.id_suscripcion), s.estado,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('SUSCRIPCIONES', s.estado) a)
        FROM empresa.suscripciones s JOIN workflow.wf_usuario u ON u.id_usuario = s.id_titular
       WHERE workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')
       ORDER BY s.estado = 'CANCELADA', (empresa.f_situacion(s.id_suscripcion) ->> 'vence')::date NULLS LAST, s.id_suscripcion
    $$;

    -- ---------------------------------------------------------------- gestión
    CREATE PROCEDURE empresa.p_gestion_suscripcion(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      s empresa.suscripciones%ROWTYPE;
      v_sig varchar;
      v_uso jsonb;
      v_par integer;
      v_tem integer;
      v_usu integer;
      v_mod integer[];
      v_per varchar;
      v_monto numeric;
      v_meses integer;
    BEGIN
      SELECT * INTO s FROM empresa.suscripciones
       WHERE id_suscripcion = CASE WHEN workflow.f_ctx_es_empresa() THEN NULLIF(j ->> 'id', '')::integer ELSE empresa.f_suscripcion_de(workflow.f_ctx_parroquia()) END
         FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(s.estado, v_tr, 'SUSCRIPCIONES');
      IF s.id_suscripcion IS NULL OR v_sig IS NULL THEN ${DENEGADO} END IF;

      IF v_tr = 'CAMBIAR_PLAN' THEN
        IF COALESCE(j ->> 'templos', '') !~ '^[1-9][0-9]{0,2}$' OR COALESCE(j ->> 'usuarios', '') !~ '^[1-9][0-9]{0,2}$' THEN
          notificacion := 'Templos y usuarios deben estar entre 1 y 999'; RETURN;
        END IF;
        v_tem := (j ->> 'templos')::integer; v_usu := (j ->> 'usuarios')::integer;
        -- Las parroquias sólo las cambia la empresa: el párroco las suma al pedir el alta de otra.
        v_par := s.cantidad_parroquias;
        IF workflow.f_ctx_es_empresa() AND NULLIF(j ->> 'parroquias', '') IS NOT NULL THEN
          IF j ->> 'parroquias' !~ '^[1-9][0-9]{0,2}$' THEN notificacion := 'Las parroquias deben estar entre 1 y 999'; RETURN; END IF;
          v_par := (j ->> 'parroquias')::integer;
        END IF;
        v_per := COALESCE(NULLIF(j ->> 'periodicidad', ''), s.periodicidad);
        IF v_per NOT IN ('MENSUAL', 'ANUAL') THEN notificacion := 'Elija si paga por mes o por año'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(j -> 'modulos', '[]'::jsonb)) y
                    WHERE y !~ '^[0-9]{1,9}$' OR NOT EXISTS (SELECT 1 FROM empresa.portal_modulos m WHERE m.id_portal_modulo = y::integer AND NOT m.incluido_base AND m.visible
                                                               AND (m.estado = 'DISPONIBLE' OR m.id_portal_modulo = ANY (s.modulos)))) THEN
          notificacion := 'Elija módulos disponibles'; RETURN;
        END IF;
        SELECT COALESCE(array_agg(DISTINCT y::integer ORDER BY y::integer), '{}') INTO v_mod FROM jsonb_array_elements_text(COALESCE(j -> 'modulos', '[]'::jsonb)) y;
        v_uso := empresa.f_uso(s.id_suscripcion);
        IF v_par < (v_uso ->> 'parroquias')::integer THEN notificacion := format('Ya tiene %s parroquias en esta suscripción', v_uso ->> 'parroquias'); RETURN; END IF;
        IF v_tem < (v_uso ->> 'templos')::integer THEN notificacion := format('Tiene %s templos o capillas habilitados: inhabilite alguno antes de bajar el plan', v_uso ->> 'templos'); RETURN; END IF;
        IF v_usu < (v_uso ->> 'usuarios')::integer THEN notificacion := format('Tiene %s usuarios con acceso: retire alguno antes de bajar el plan', v_uso ->> 'usuarios'); RETURN; END IF;
        UPDATE empresa.suscripciones SET cantidad_parroquias = v_par, cantidad_templos = v_tem, cantidad_usuarios = v_usu, modulos = v_mod, periodicidad = v_per,
               transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_suscripcion = s.id_suscripcion;
        v_monto := empresa.f_recotizar(s.id_suscripcion);
        SELECT meses_pagados_anual INTO v_meses FROM empresa.plan_base;
        datoadicional := s.id_suscripcion; correcto := true; codigoresultado := 200;
        notificacion := format('Plan actualizado. Desde el próximo período pagará Bs %s %s', to_char(CASE v_per WHEN 'ANUAL' THEN v_monto * v_meses ELSE v_monto END, 'FM999G999G990D00'),
                               CASE v_per WHEN 'ANUAL' THEN 'al año' ELSE 'al mes' END);
        RETURN;
      END IF;

      IF v_tr = 'EXTENDER_PRUEBA' THEN
        IF COALESCE(j ->> 'dias', '') !~ '^[1-9][0-9]{0,2}$' OR (j ->> 'dias')::integer > 365 THEN notificacion := 'Indique entre 1 y 365 días'; RETURN; END IF;
        UPDATE empresa.suscripciones SET fecha_fin_gratis = GREATEST(COALESCE(fecha_fin_gratis, current_date), current_date) + (j ->> 'dias')::integer,
               transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_suscripcion = s.id_suscripcion RETURNING fecha_fin_gratis INTO s.fecha_fin_gratis;
        datoadicional := s.id_suscripcion; correcto := true; codigoresultado := 200;
        notificacion := format('Uso gratis hasta el %s', to_char(s.fecha_fin_gratis, 'DD/MM/YYYY')); RETURN;
      END IF;

      IF v_tr = 'SUSPENDER_SUSCRIPCION' AND length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
      UPDATE empresa.suscripciones SET estado = v_sig, transaccion = v_tr, motivo = CASE WHEN v_tr = 'SUSPENDER_SUSCRIPCION' THEN btrim(j ->> 'motivo') END,
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_suscripcion = s.id_suscripcion;
      datoadicional := s.id_suscripcion; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'SUSPENDER_SUSCRIPCION' THEN 'Suscripción suspendida: sus parroquias quedan en sólo consulta' ELSE 'Suscripción reactivada' END;
    END $procedure$;

    -- La lista de solicitudes indica qué parroquias faltan dar de alta.
    DROP FUNCTION empresa.f_listar_solicitudes();
    CREATE FUNCTION empresa.f_listar_solicitudes()
    RETURNS TABLE (id_solicitud integer, nombre varchar, parroquia varchar, id_circunscripcion integer, diocesis varchar, parroquias jsonb, correo varchar, telefono varchar, plan text, mensaje text,
                   fecha_solicitud timestamptz, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE AS $$
      SELECT s.id_solicitud, s.nombre, s.parroquia, s.id_circunscripcion, e.nombre, s.parroquias, s.correo, s.telefono,
             CASE WHEN s.monto_mensual IS NOT NULL THEN concat_ws(' · ', format('%s parroquia(s), %s templo(s), %s usuario(s)', GREATEST(jsonb_array_length(s.parroquias), 1), COALESCE(s.templos, 1), COALESCE(s.usuarios, 3)),
               format('Bs %s al mes', trim_scale(s.monto_mensual)), (SELECT format('%s %s gratis', pr.cantidad, CASE pr.unidad WHEN 'MESES' THEN 'meses' ELSE 'días' END) FROM empresa.promociones pr WHERE pr.id_promocion = s.id_promocion)) END,
             s.mensaje, s.fecha_solicitud, s.estado, d.descripcion, d.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('SOLICITUDES_CONTACTO', s.estado) a)
        FROM empresa.solicitudes_contacto s
        LEFT JOIN parametricas.par_eclesiastico e ON e.id_circunscripcion = s.id_circunscripcion
        JOIN workflow.wf_estados d ON d.tabla = 'SOLICITUDES_CONTACTO' AND d.estado = s.estado
       ORDER BY s.fecha_solicitud DESC LIMIT 200
    $$;
  `);
  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
};

export const down = (pgm) => {
  [...PARCHES].reverse().forEach(([firma, pares]) => pgm.sql(parche(firma, inverso(pares))));
  pgm.sql(String.raw`
    DROP FUNCTION empresa.f_listar_solicitudes();
    ${LISTAR_SOLICITUDES_ANTES}
    DROP PROCEDURE empresa.p_gestion_suscripcion(text, boolean, text, integer, integer);
    DROP FUNCTION empresa.f_listar_suscripciones(), empresa.f_suscripcion(integer), empresa.f_aviso_suscripcion(), empresa.f_bloqueo_escritura(varchar),
      empresa.f_situacion(integer), empresa.f_modulo_habilitado(varchar), empresa.f_modulos_codigos(integer), empresa.f_mensaje_limite(integer, varchar),
      empresa.f_usuario_cabe(integer, integer), empresa.f_templo_cabe(integer), empresa.f_uso(integer), empresa.f_config_entero(varchar, integer),
      empresa.f_suscripcion_de(integer), empresa.f_recotizar(integer);
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu IN (18, 99);
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (18, 99);
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla = 'SUSCRIPCIONES';
    DELETE FROM workflow.wf_transiciones WHERE tabla = 'SUSCRIPCIONES';
    DELETE FROM workflow.wf_transacciones WHERE tabla = 'SUSCRIPCIONES';
    DELETE FROM workflow.wf_estados WHERE tabla = 'SUSCRIPCIONES';
    DELETE FROM workflow.wf_tablas WHERE tabla = 'SUSCRIPCIONES';
    DELETE FROM workflow.wf_perfiles_roles_parroquia WHERE rol = 'SUSCRIPCION_TITULAR';
    DELETE FROM workflow.wf_perfiles_roles WHERE rol = 'SUSCRIPCION_TITULAR';
    DELETE FROM workflow.wf_roles WHERE rol = 'SUSCRIPCION_TITULAR';
    ALTER TABLE workflow.wf_accesos_directos DROP COLUMN modulo_comercial;
    ALTER TABLE workflow.wf_menus DROP COLUMN modulo_comercial;
    ALTER TABLE workflow.wf_tablas DROP COLUMN modulo_comercial;
    ALTER TABLE empresa.suscripciones ALTER COLUMN cantidad_parroquias DROP NOT NULL, ALTER COLUMN cantidad_templos DROP NOT NULL, ALTER COLUMN cantidad_usuarios DROP NOT NULL,
      DROP COLUMN periodicidad, DROP COLUMN pagado_hasta, DROP COLUMN id_solicitud, DROP COLUMN motivo;
    DELETE FROM parametricas.par_configuracion WHERE clave IN ('SUSCRIPCION_DIAS_GRACIA', 'SUSCRIPCION_DIAS_AVISO');
  `);
};
