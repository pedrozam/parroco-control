// Auditoría y usuarios globales.
// - Auditoría: la empresa (Superadministrador y Soporte) consulta todos los cambios y los ingresos; el párroco o el
//   responsable de un movimiento, sólo los de su lugar, y los ingresos de sus usuarios sin IP ni navegador. Se busca
//   entre lo que se guarda y hoy. Lo más antiguo que AUDITORIA_RETENCION_DIAS (2 años) se borra solo.
// - Usuarios globales: la empresa ve todas las cuentas. Soporte desbloquea, cierra sesiones y envía el enlace de
//   recuperación; el Superadministrador además suspende, corrige el correo y quita los dos pasos, con motivo, y crea los
//   usuarios de Soporte y de Superadministrador. Cada acción queda en wf_acciones_cuenta.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, workflow, parroquia, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
      INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const filas = (lista) => lista.map((f) => `(${f.map(q).join(', ')})`).join(',\n      ');

const MODULOS = {
  arquidiocesis: 'Arquidiócesis', bienes: 'Bienes', campanas: 'Campañas', catequesis: 'Catequesis', cobros: 'Cobros', comun: 'Personas',
  contabilidad: 'Contabilidad', empresa: 'Empresa', grupos: 'Grupos', misas: 'Misas', parametricas: 'Listas', parroquia: 'Parroquia',
  pastoral: 'Plan pastoral', peregrinaciones: 'Peregrinaciones', personal: 'Personal', sacramentos: 'Sacramentos', web: 'Página web', workflow: 'Usuarios',
};

const TABLAS = [
  ['arquidiocesis', 'campanas', 'Colectas de la arquidiócesis'], ['arquidiocesis', 'entregas', 'Entregas a la arquidiócesis'],
  ['arquidiocesis', 'estipendio_montos', 'Montos del estipendio'],
  ['bienes', 'activos', 'Activos'], ['bienes', 'ambientes', 'Ambientes'], ['bienes', 'cotizaciones', 'Cotizaciones de mejoras'],
  ['bienes', 'documentos', 'Documentos de inmuebles'], ['bienes', 'inmuebles', 'Inmuebles'], ['bienes', 'mejoras', 'Mejoras'], ['bienes', 'pagos_mejora', 'Pagos de mejoras'],
  ['campanas', 'campanas', 'Campañas y actividades'], ['campanas', 'compras', 'Compras de tickets'], ['campanas', 'ofertas', 'Ofrecimientos'],
  ['campanas', 'profesionales', 'Profesionales'],
  ['catequesis', 'inscripciones', 'Inscripciones a catequesis'],
  ['cobros', 'ajustes', 'Ajustes de cobros'], ['cobros', 'cobros', 'Cobros'], ['cobros', 'correcciones', 'Correcciones de cobros'],
  ['cobros', 'recibos', 'Recibos'], ['cobros', 'talonarios', 'Talonarios'],
  ['comun', 'personas', 'Feligreses y personas'],
  ['contabilidad', 'cajitas', 'Cajitas'], ['contabilidad', 'categorias', 'Categorías contables'], ['contabilidad', 'centros_costo', 'Centros de costo'],
  ['contabilidad', 'conciliaciones', 'Conciliaciones'], ['contabilidad', 'cuentas', 'Cuentas'], ['contabilidad', 'movimientos', 'Movimientos contables'],
  ['contabilidad', 'periodos', 'Cierres de mes'], ['contabilidad', 'reinicios', 'Reinicios de contabilidad'], ['contabilidad', 'sesiones_caja', 'Cajas'],
  ['empresa', 'arancel_escala', 'Escalas de ofrendas'], ['empresa', 'colaboradores', 'Colaboradores'], ['empresa', 'contrato_versiones', 'Versiones de contrato'],
  ['empresa', 'contratos', 'Contratos'], ['empresa', 'cuentas_cobro', 'Cuentas de cobro'], ['empresa', 'devoluciones', 'Devoluciones'],
  ['empresa', 'entregas_parroquia', 'Entregas de parroquia'], ['empresa', 'facturas', 'Facturas'], ['empresa', 'pagos', 'Pagos de suscripción'],
  ['empresa', 'plan_base', 'Plan base'], ['empresa', 'privacidad_versiones', 'Política de privacidad'], ['empresa', 'promociones', 'Promociones'],
  ['empresa', 'servicio_grupos', 'Grupos de servicios'], ['empresa', 'servicios_adicionales', 'Servicios adicionales'],
  ['empresa', 'solicitudes_contacto', 'Solicitudes del sitio'], ['empresa', 'suscripciones', 'Suscripciones'],
  ['empresa', 'tarifas_transcripcion', 'Tarifas de transcripción'], ['empresa', 'transcripciones', 'Transcripciones'],
  ['grupos', 'grupos', 'Grupos parroquiales'], ['grupos', 'miembros', 'Miembros de grupos'],
  ['misas', 'horarios', 'Horarios de misa'], ['misas', 'intenciones', 'Intenciones de misa'], ['misas', 'misas', 'Misas'],
  ['parametricas', 'par_clasificador', 'Clasificadores'], ['parametricas', 'par_configuracion', 'Configuración del sistema'],
  ['parroquia', 'aranceles', 'Aranceles'], ['parroquia', 'clero', 'Clero'], ['parroquia', 'pagos_clero', 'Pagos al clero'],
  ['parroquia', 'parroquia_parametros', 'Parámetros de la parroquia'], ['parroquia', 'parroquias', 'Parroquias y movimientos'],
  ['parroquia', 'rotaciones_clave', 'Rotación de la clave de cifrado'], ['parroquia', 'solicitudes_celebrante', 'Solicitudes de celebrante'],
  ['parroquia', 'templos', 'Templos y capillas'],
  ['pastoral', 'actividades', 'Actividades pastorales'], ['pastoral', 'objetivos', 'Objetivos pastorales'],
  ['peregrinaciones', 'abonos', 'Abonos'], ['peregrinaciones', 'actividad_registros', 'Ingresos y gastos de actividades'],
  ['peregrinaciones', 'actividades', 'Actividades de recaudación'], ['peregrinaciones', 'aportes', 'Ayudas y becas'], ['peregrinaciones', 'cargos', 'Cobros del servicio'],
  ['peregrinaciones', 'cuentas', 'Cuentas del viaje'], ['peregrinaciones', 'encargos', 'Encargos'], ['peregrinaciones', 'entregas', 'Documentos entregados'],
  ['peregrinaciones', 'equipo', 'Equipo del viaje'], ['peregrinaciones', 'fichas', 'Fichas médicas'], ['peregrinaciones', 'grupos_viaje', 'Grupos de viaje'],
  ['peregrinaciones', 'hospedajes', 'Hospedajes'], ['peregrinaciones', 'inscripciones', 'Inscripciones a viajes'],
  ['peregrinaciones', 'movimientos', 'Ingresos y gastos del viaje'], ['peregrinaciones', 'oferta_compras', 'Compras de actividades'],
  ['peregrinaciones', 'ofertas', 'Venta de actividades'], ['peregrinaciones', 'pagos', 'Pagos de participantes'], ['peregrinaciones', 'reembolsos', 'Reembolsos'],
  ['peregrinaciones', 'reuniones', 'Reuniones'], ['peregrinaciones', 'transportes', 'Transporte'], ['peregrinaciones', 'viajes', 'Viajes'],
  ['personal', 'pagos', 'Pagos al personal'], ['personal', 'personal', 'Personal'], ['personal', 'planillas', 'Planillas'],
  ['personal', 'turnos', 'Turnos'], ['personal', 'vacaciones', 'Vacaciones'],
  ['sacramentos', 'comunion_domicilio', 'Comunión a domicilio'], ['sacramentos', 'importaciones', 'Importaciones de libros'], ['sacramentos', 'sacramentos', 'Partidas sacramentales'],
  ['web', 'avisos', 'Avisos de la página'], ['web', 'solicitudes', 'Solicitudes de la página'],
  ['workflow', 'wf_perfiles_roles_parroquia', 'Permisos por perfil'], ['workflow', 'wf_perfiles_usuario', 'Accesos de usuarios'], ['workflow', 'wf_usuario', 'Cuentas de usuario'],
];

const RESULTADOS = [
  ['EXITOSO', 'Ingresó', 'exito'], ['CREDENCIAL_INVALIDA', 'Contraseña equivocada', 'alerta'], ['CODIGO_INVALIDO', 'Código equivocado', 'alerta'],
  ['BLOQUEADO', 'Intentó con la cuenta bloqueada', 'peligro'], ['CUENTA_NO_VALIDA', 'Cuenta inexistente o suspendida', 'peligro'],
  ['GOOGLE_SIN_CUENTA', 'Google sin cuenta en el sistema', 'alerta'], ['GOOGLE_OTRA_CUENTA', 'Otra cuenta de Google', 'peligro'],
  ['RECUPERACION_PEDIDA', 'Pidió recuperar la contraseña', 'neutro'], ['PASSWORD_RESTABLECIDA', 'Restableció la contraseña', 'neutro'],
];

const ACCIONES = [
  ['DESBLOQUEAR_CUENTA', 'Desbloqueó la cuenta'], ['CERRAR_SESIONES', 'Cerró sus sesiones'], ['ENVIAR_RECUPERACION', 'Envió el enlace de recuperación'],
  ['SUSPENDER_CUENTA', 'Suspendió la cuenta'], ['REACTIVAR_CUENTA', 'Reactivó la cuenta'], ['CORREGIR_CORREO', 'Corrigió el correo'],
  ['QUITAR_MFA', 'Quitó la verificación en dos pasos'], ['AGREGAR_USUARIO_EMPRESA', 'Le dio acceso a la empresa'],
  ['RETIRAR_USUARIO_EMPRESA', 'Le quitó el acceso a la empresa'], ['REACTIVAR_USUARIO_EMPRESA', 'Le devolvió el acceso a la empresa'],
];

// Fechas del filtro: entre lo que se guarda y hoy, en la hora de Bolivia.
const RANGO = `
      v_ret := workflow.f_retencion_dias();
      v_min := current_date - v_ret;
      IF COALESCE(p ->> 'desde', '') <> '' AND p ->> 'desde' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'Revise la fecha desde' USING ERRCODE = 'P0002'; END IF;
      IF COALESCE(p ->> 'hasta', '') <> '' AND p ->> 'hasta' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'Revise la fecha hasta' USING ERRCODE = 'P0002'; END IF;
      v_desde := COALESCE(NULLIF(p ->> 'desde', '')::date, current_date - 6);
      v_hasta := COALESCE(NULLIF(p ->> 'hasta', '')::date, current_date);
      IF v_desde < v_min THEN RAISE EXCEPTION 'Sólo se guarda desde el %', to_char(v_min, 'DD/MM/YYYY') USING ERRCODE = 'P0002'; END IF;
      IF v_hasta > current_date THEN RAISE EXCEPTION 'La fecha hasta no puede ser posterior a hoy' USING ERRCODE = 'P0002'; END IF;
      IF v_desde > v_hasta THEN RAISE EXCEPTION 'La fecha desde debe ser anterior a la fecha hasta' USING ERRCODE = 'P0002'; END IF;
      v_ini := v_desde::timestamp AT TIME ZONE 'America/La_Paz';
      v_fin := (v_hasta + 1)::timestamp AT TIME ZONE 'America/La_Paz';
      v_antes := NULLIF(p ->> 'antes_de', '')::bigint;`;
const VARS_RANGO = `
      v_ret integer; v_min date; v_desde date; v_hasta date; v_ini timestamptz; v_fin timestamptz; v_antes bigint;`;
const NEGAR = `RAISE EXCEPTION 'Operación denegada, no tiene permiso para realizar esta acción' USING ERRCODE = 'P0002';`;

export const up = (pgm) => {
  pgm.sql(`
    -- ---------------------------------------------------------------- catálogos
    CREATE TABLE workflow.wf_auditoria_tablas (
      esquema varchar(60) NOT NULL,
      tabla varchar(60) NOT NULL,
      modulo varchar(60) NOT NULL,
      descripcion varchar(120) NOT NULL,
      PRIMARY KEY (esquema, tabla)
    );
    INSERT INTO workflow.wf_auditoria_tablas (esquema, tabla, modulo, descripcion) VALUES
      ${filas(TABLAS.map(([e, t, d]) => [e, t, MODULOS[e], d]))};

    CREATE TABLE workflow.wf_resultados_acceso (codigo varchar(30) PRIMARY KEY, descripcion varchar(80) NOT NULL, tono varchar(12) NOT NULL);
    INSERT INTO workflow.wf_resultados_acceso (codigo, descripcion, tono) VALUES
      ${filas(RESULTADOS)};

    CREATE TABLE workflow.wf_acciones_cuenta_tipos (codigo varchar(30) PRIMARY KEY, descripcion varchar(80) NOT NULL);
    INSERT INTO workflow.wf_acciones_cuenta_tipos (codigo, descripcion) VALUES
      ${filas(ACCIONES)};

    CREATE TABLE workflow.wf_acciones_cuenta (
      id_accion bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      id_usuario integer NOT NULL REFERENCES workflow.wf_usuario (id_usuario) ON DELETE CASCADE,
      accion varchar(30) NOT NULL REFERENCES workflow.wf_acciones_cuenta_tipos (codigo),
      motivo varchar(300),
      detalle jsonb,
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX ix_acciones_cuenta_usuario ON workflow.wf_acciones_cuenta (id_usuario, fecha_creado DESC);
    REVOKE ALL ON workflow.wf_auditoria_tablas, workflow.wf_resultados_acceso, workflow.wf_acciones_cuenta_tipos, workflow.wf_acciones_cuenta FROM pc_app;

    CREATE INDEX ix_auditoria_fecha ON workflow.wf_auditoria (fecha);
    CREATE INDEX ix_auditoria_usuario_fecha ON workflow.wf_auditoria (id_usuario, fecha DESC);
    CREATE INDEX ix_accesos_log_fecha ON workflow.wf_accesos_log (fecha);
    CREATE INDEX ix_accesos_log_usuario_fecha ON workflow.wf_accesos_log (id_usuario, fecha DESC);

    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ('AUDITORIA_RETENCION_DIAS', '730', 'Días que se guardan la auditoría y los ingresos (mínimo 30); lo anterior se borra solo', true, 'ENTERO', 'SISTEMA');

    -- ---------------------------------------------------------------- permisos y menú
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES
      ('AUDITORIA_EMPRESA', 'EMPRESA', 'Consulta la auditoría y atiende las cuentas de todos los usuarios'),
      ('AUDITORIA_PARROQUIA', 'PARROQUIA', 'Consulta los cambios e ingresos de su parroquia o movimiento');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado) VALUES
      ('SUPERADMIN', 'AUDITORIA_EMPRESA', true), ('SOPORTE', 'AUDITORIA_EMPRESA', true),
      ('PARROCO', 'AUDITORIA_PARROQUIA', true), ('RESPONSABLE_MOVIMIENTO', 'AUDITORIA_PARROQUIA', true);
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES
      (106, 'EMPRESA', 90, 'Usuarios', '/empresa/usuarios', 'manage_accounts', 1),
      (107, 'EMPRESA', 90, 'Auditoría', '/empresa/auditoria', 'history', 8),
      (108, 'PARROQUIA', 10, 'Auditoría', '/parroquia/auditoria', 'history', 9);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES
      ('AUDITORIA_EMPRESA', 106), ('AUDITORIA_EMPRESA', 107), ('AUDITORIA_PARROQUIA', 108);

    -- ---------------------------------------------------------------- ayudantes
    CREATE FUNCTION workflow.f_retencion_dias() RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT GREATEST(COALESCE((SELECT NULLIF(valor, '')::integer FROM parametricas.par_configuracion WHERE clave = 'AUDITORIA_RETENCION_DIAS'), 730), 30)
    $$;

    -- EMPRESA: ve todo. PARROQUIA: sólo su parroquia o movimiento. NULL: nada.
    CREATE FUNCTION workflow.f_alcance_auditoria() RETURNS varchar
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE
        WHEN workflow.f_ctx_es_empresa() AND workflow.f_ctx_parroquia() IS NULL AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'AUDITORIA_EMPRESA') THEN 'EMPRESA'
        WHEN workflow.f_ctx_parroquia() IS NOT NULL AND workflow.f_tiene_rol('AUDITORIA_PARROQUIA') THEN 'PARROQUIA' END
    $$;

    CREATE FUNCTION workflow.f_es_superadmin(p_usuario integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_usuario u ON u.id_usuario = pu.id_usuario
                      WHERE pu.id_usuario = p_usuario AND pu.perfil = 'SUPERADMIN' AND pu.id_parroquia IS NULL AND pu.estado_wf = 'ACTIVO' AND u.estado_wf = 'ACTIVO')
    $$;

    -- Superadministradores activos sin contar a una persona: nunca debe quedar ninguno.
    CREATE FUNCTION workflow.f_otros_superadmin(p_usuario integer) RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(DISTINCT pu.id_usuario)::integer FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_usuario u ON u.id_usuario = pu.id_usuario
       WHERE pu.perfil = 'SUPERADMIN' AND pu.id_parroquia IS NULL AND pu.estado_wf = 'ACTIVO' AND u.estado_wf = 'ACTIVO' AND pu.id_usuario <> p_usuario
    $$;

    -- Usuarios que tienen o tuvieron acceso a la parroquia o movimiento.
    CREATE FUNCTION workflow.f_usuarios_del_lugar(p_parroquia integer) RETURNS SETOF integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT DISTINCT id_usuario FROM workflow.wf_perfiles_usuario WHERE id_parroquia = p_parroquia
    $$;

    -- ---------------------------------------------------------------- auditoría de cambios
    CREATE FUNCTION workflow.f_auditoria(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_alc varchar := workflow.f_alcance_auditoria();
      v_lugar integer;
      v_usuario integer := NULLIF(p ->> 'id_usuario', '')::integer;
      v_tabla text := NULLIF(p ->> 'tabla', '');
      v_op text := NULLIF(p ->> 'operacion', '');
      v_res jsonb;${VARS_RANGO}
    BEGIN
      IF v_alc IS NULL THEN ${NEGAR} END IF;${RANGO}
      v_lugar := CASE WHEN v_alc = 'PARROQUIA' THEN workflow.f_ctx_parroquia() ELSE NULLIF(p ->> 'id_parroquia', '')::integer END;
      IF v_op IS NOT NULL AND v_op NOT IN ('INSERT', 'UPDATE', 'DELETE') THEN RAISE EXCEPTION 'Elija el tipo de cambio' USING ERRCODE = 'P0002'; END IF;
      SELECT COALESCE(jsonb_agg(x ORDER BY (x ->> 'id')::bigint DESC), '[]'::jsonb) INTO v_res FROM (
        SELECT jsonb_build_object('id', a.id_auditoria, 'fecha', a.fecha, 'operacion', a.operacion, 'id_registro', a.id_registro,
                 'usuario', CASE WHEN u.id_usuario IS NULL THEN NULL ELSE u.nombres || ' ' || u.apellidos END,
                 'correo', u.correo,
                 'lugar', CASE WHEN v_alc = 'EMPRESA' THEN pa.nombre END,
                 'modulo', COALESCE(t.modulo, initcap(a.esquema)), 'tabla', COALESCE(t.descripcion, initcap(replace(a.tabla, '_', ' '))),
                 'antes', a.antes - ARRAY['google_sub', 'sesiones_desde'], 'despues', a.despues - ARRAY['google_sub', 'sesiones_desde']) x
          FROM workflow.wf_auditoria a
          LEFT JOIN workflow.wf_usuario u ON u.id_usuario = a.id_usuario
          LEFT JOIN parroquia.parroquias pa ON pa.id_parroquia = a.id_parroquia
          LEFT JOIN workflow.wf_auditoria_tablas t ON t.esquema = a.esquema AND t.tabla = a.tabla
         WHERE a.fecha >= v_ini AND a.fecha < v_fin
           AND (v_lugar IS NULL OR a.id_parroquia = v_lugar)
           AND (v_usuario IS NULL OR a.id_usuario = v_usuario)
           AND (v_tabla IS NULL OR a.esquema || '.' || a.tabla = v_tabla)
           AND (v_op IS NULL OR a.operacion = v_op)
           AND (v_antes IS NULL OR a.id_auditoria < v_antes)
         ORDER BY a.id_auditoria DESC
         LIMIT 51) s;
      RETURN jsonb_build_object('filas', CASE WHEN jsonb_array_length(v_res) > 50 THEN v_res - 50 ELSE v_res END,
                                'mas', jsonb_array_length(v_res) > 50, 'desde_minimo', v_min, 'alcance', v_alc);
    END $$;

    -- Lo que se puede elegir en los filtros, según el alcance.
    CREATE FUNCTION workflow.f_filtros_auditoria() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE v_alc varchar := workflow.f_alcance_auditoria();
    BEGIN
      IF v_alc IS NULL THEN ${NEGAR} END IF;
      RETURN jsonb_build_object(
        'alcance', v_alc,
        'desde_minimo', current_date - workflow.f_retencion_dias(),
        'tablas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', esquema || '.' || tabla, 'nombre', descripcion, 'descripcion', modulo) ORDER BY modulo, descripcion), '[]'::jsonb)
                     FROM workflow.wf_auditoria_tablas),
        'resultados', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', codigo, 'nombre', descripcion, 'tono', tono) ORDER BY descripcion), '[]'::jsonb) FROM workflow.wf_resultados_acceso),
        'usuarios', CASE WHEN v_alc = 'PARROQUIA' THEN (
          SELECT COALESCE(jsonb_agg(jsonb_build_object('id', u.id_usuario, 'nombre', u.nombres || ' ' || u.apellidos, 'descripcion', u.correo) ORDER BY u.nombres), '[]'::jsonb)
            FROM workflow.wf_usuario u WHERE u.id_usuario IN (SELECT workflow.f_usuarios_del_lugar(workflow.f_ctx_parroquia()))) END);
    END $$;

    -- Buscadores de la empresa para los filtros: cuentas y lugares.
    CREATE FUNCTION workflow.f_buscar_cuentas(p_texto text) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF workflow.f_alcance_auditoria() IS DISTINCT FROM 'EMPRESA' THEN ${NEGAR} END IF;
      RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id_usuario, 'nombre', nombres || ' ' || apellidos, 'descripcion', correo)), '[]'::jsonb) FROM (
        SELECT u.id_usuario, u.nombres, u.apellidos, u.correo FROM workflow.wf_usuario u
         WHERE length(btrim(COALESCE(p_texto, ''))) >= 2
           AND (u.correo::text ILIKE '%' || btrim(p_texto) || '%' OR (u.nombres || ' ' || u.apellidos) ILIKE '%' || btrim(p_texto) || '%')
         ORDER BY u.nombres LIMIT 20) s);
    END $$;

    CREATE FUNCTION workflow.f_buscar_lugares(p_texto text) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF workflow.f_alcance_auditoria() IS DISTINCT FROM 'EMPRESA' THEN ${NEGAR} END IF;
      RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id_parroquia, 'nombre', nombre, 'descripcion', CASE tipo WHEN 'MOVIMIENTO' THEN 'Movimiento' ELSE 'Parroquia' END)), '[]'::jsonb) FROM (
        SELECT pa.id_parroquia, pa.nombre, pa.tipo FROM parroquia.parroquias pa
         WHERE length(btrim(COALESCE(p_texto, ''))) >= 2 AND (pa.nombre ILIKE '%' || btrim(p_texto) || '%' OR pa.codigo ILIKE '%' || btrim(p_texto) || '%')
         ORDER BY pa.nombre LIMIT 20) s);
    END $$;

    -- ---------------------------------------------------------------- ingresos
    CREATE FUNCTION workflow.f_ingresos(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_alc varchar := workflow.f_alcance_auditoria();
      v_usuario integer := NULLIF(p ->> 'id_usuario', '')::integer;
      v_resultado text := NULLIF(p ->> 'resultado', '');
      v_correo text := NULLIF(btrim(COALESCE(p ->> 'correo', '')), '');
      v_res jsonb;${VARS_RANGO}
    BEGIN
      IF v_alc IS NULL THEN ${NEGAR} END IF;${RANGO}
      SELECT COALESCE(jsonb_agg(x ORDER BY (x ->> 'id')::bigint DESC), '[]'::jsonb) INTO v_res FROM (
        SELECT jsonb_build_object('id', l.id_acceso_log, 'fecha', l.fecha, 'correo', COALESCE(u.correo::text, l.correo),
                 'usuario', CASE WHEN u.id_usuario IS NULL THEN NULL ELSE u.nombres || ' ' || u.apellidos END,
                 'resultado', COALESCE(r.descripcion, l.resultado), 'tono', COALESCE(r.tono, 'neutro'),
                 'ip', CASE WHEN v_alc = 'EMPRESA' THEN l.ip END, 'agente', CASE WHEN v_alc = 'EMPRESA' THEN l.agente END) x
          FROM workflow.wf_accesos_log l
          LEFT JOIN workflow.wf_usuario u ON u.id_usuario = l.id_usuario
          LEFT JOIN workflow.wf_resultados_acceso r ON r.codigo = l.resultado
         WHERE l.fecha >= v_ini AND l.fecha < v_fin
           AND (v_alc = 'EMPRESA' OR l.id_usuario IN (SELECT workflow.f_usuarios_del_lugar(workflow.f_ctx_parroquia())))
           AND (v_usuario IS NULL OR l.id_usuario = v_usuario)
           AND (v_resultado IS NULL OR l.resultado = v_resultado)
           AND (v_correo IS NULL OR v_alc <> 'EMPRESA' OR l.correo ILIKE '%' || v_correo || '%')
           AND (v_antes IS NULL OR l.id_acceso_log < v_antes)
         ORDER BY l.id_acceso_log DESC
         LIMIT 51) s;
      RETURN jsonb_build_object('filas', CASE WHEN jsonb_array_length(v_res) > 50 THEN v_res - 50 ELSE v_res END,
                                'mas', jsonb_array_length(v_res) > 50, 'desde_minimo', v_min, 'alcance', v_alc);
    END $$;

    -- ---------------------------------------------------------------- usuarios globales
    CREATE FUNCTION workflow.f_resumen_cuenta(p_usuario integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('id', u.id_usuario, 'nombre', u.nombres || ' ' || u.apellidos, 'correo', u.correo, 'telefono', u.telefono,
               'estado', u.estado_wf, 'bloqueado', COALESCE(u.bloqueado_hasta > now(), false), 'bloqueado_hasta', u.bloqueado_hasta,
               'mfa_activo', u.mfa_activo, 'mfa_obligatorio', workflow.f_mfa_obligatorio(u.id_usuario), 'google', u.google_sub IS NOT NULL,
               'ultimo_acceso', u.ultimo_acceso, 'fecha_creado', u.fecha_creado,
               'empresa', (SELECT COALESCE(jsonb_agg(p.descripcion ORDER BY p.orden), '[]'::jsonb) FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil
                            WHERE pu.id_usuario = u.id_usuario AND pu.id_parroquia IS NULL AND pu.estado_wf = 'ACTIVO' AND p.ambito = 'EMPRESA'),
               'es_superadmin', workflow.f_es_superadmin(u.id_usuario),
               'lugares', (SELECT COALESCE(jsonb_agg(jsonb_build_object('nombre', l.nombre, 'tipo', l.tipo, 'estado', l.estado, 'perfiles', l.perfiles) ORDER BY l.nombre), '[]'::jsonb) FROM (
                             SELECT pa.nombre, pa.tipo, pa.estado, string_agg(p.descripcion, ', ' ORDER BY p.orden) AS perfiles
                               FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil JOIN parroquia.parroquias pa ON pa.id_parroquia = pu.id_parroquia
                              WHERE pu.id_usuario = u.id_usuario AND pu.estado_wf = 'ACTIVO' GROUP BY pa.id_parroquia) l))
        FROM workflow.wf_usuario u WHERE u.id_usuario = p_usuario
    $$;

    CREATE FUNCTION workflow.f_usuarios_globales(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_texto text := NULLIF(btrim(COALESCE(p ->> 'buscar', '')), '');
      v_filtro text := COALESCE(NULLIF(p ->> 'filtro', ''), 'TODOS');
      v_pagina integer := GREATEST(COALESCE(NULLIF(p ->> 'pagina', '')::integer, 0), 0);
      v_res jsonb;
    BEGIN
      IF workflow.f_alcance_auditoria() IS DISTINCT FROM 'EMPRESA' THEN ${NEGAR} END IF;
      SELECT COALESCE(jsonb_agg(workflow.f_resumen_cuenta(s.id_usuario) ORDER BY s.orden), '[]'::jsonb) INTO v_res FROM (
        SELECT u.id_usuario, row_number() OVER (ORDER BY u.nombres, u.apellidos, u.id_usuario) AS orden FROM workflow.wf_usuario u
         WHERE (v_texto IS NULL OR u.correo::text ILIKE '%' || v_texto || '%' OR (u.nombres || ' ' || u.apellidos) ILIKE '%' || v_texto || '%')
           AND CASE v_filtro
                 WHEN 'SUSPENDIDOS' THEN u.estado_wf = 'SUSPENDIDO'
                 WHEN 'BLOQUEADOS' THEN COALESCE(u.bloqueado_hasta > now(), false)
                 WHEN 'EMPRESA' THEN EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_perfiles pf ON pf.perfil = pu.perfil
                                              WHERE pu.id_usuario = u.id_usuario AND pu.id_parroquia IS NULL AND pu.estado_wf = 'ACTIVO' AND pf.ambito = 'EMPRESA')
                 WHEN 'SIN_LUGAR' THEN NOT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario pu WHERE pu.id_usuario = u.id_usuario AND pu.estado_wf = 'ACTIVO')
                 ELSE true END
         ORDER BY u.nombres, u.apellidos, u.id_usuario
         OFFSET v_pagina * 50 LIMIT 51) s;
      RETURN jsonb_build_object('filas', CASE WHEN jsonb_array_length(v_res) > 50 THEN v_res - 50 ELSE v_res END, 'mas', jsonb_array_length(v_res) > 50);
    END $$;

    -- Qué puede hacer quien mira con esa cuenta. Soporte no toca las cuentas de Superadministrador.
    CREATE FUNCTION workflow.f_permisos_cuenta(p_usuario integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'basicas', workflow.f_alcance_auditoria() = 'EMPRESA' AND (workflow.f_es_superadmin(workflow.f_ctx_usuario()) OR NOT workflow.f_es_superadmin(p_usuario)),
        'avanzadas', workflow.f_alcance_auditoria() = 'EMPRESA' AND workflow.f_es_superadmin(workflow.f_ctx_usuario()) AND p_usuario <> workflow.f_ctx_usuario())
    $$;

    CREATE FUNCTION workflow.f_detalle_cuenta(p_usuario integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF workflow.f_alcance_auditoria() IS DISTINCT FROM 'EMPRESA' THEN ${NEGAR} END IF;
      IF NOT EXISTS (SELECT 1 FROM workflow.wf_usuario WHERE id_usuario = p_usuario) THEN RAISE EXCEPTION 'No existe esa cuenta' USING ERRCODE = 'P0002'; END IF;
      RETURN workflow.f_resumen_cuenta(p_usuario) || jsonb_build_object(
        'puede', workflow.f_permisos_cuenta(p_usuario),
        'ingresos', (SELECT COALESCE(jsonb_agg(x ORDER BY (x ->> 'fecha') DESC), '[]'::jsonb) FROM (
                       SELECT jsonb_build_object('fecha', l.fecha, 'resultado', COALESCE(r.descripcion, l.resultado), 'tono', COALESCE(r.tono, 'neutro'), 'ip', l.ip, 'agente', l.agente) x
                         FROM workflow.wf_accesos_log l LEFT JOIN workflow.wf_resultados_acceso r ON r.codigo = l.resultado
                        WHERE l.id_usuario = p_usuario ORDER BY l.fecha DESC LIMIT 15) s),
        'acciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('fecha', a.fecha_creado, 'accion', t.descripcion, 'motivo', a.motivo, 'detalle', a.detalle,
                                                                  'por', pu.nombres || ' ' || pu.apellidos) ORDER BY a.fecha_creado DESC), '[]'::jsonb)
                       FROM workflow.wf_acciones_cuenta a JOIN workflow.wf_acciones_cuenta_tipos t ON t.codigo = a.accion
                       LEFT JOIN workflow.wf_usuario pu ON pu.id_usuario = a.id_creado_por WHERE a.id_usuario = p_usuario));
    END $$;

    -- Para el correo que sale después de una acción: sólo la empresa.
    CREATE FUNCTION workflow.f_aviso_cuenta(p_usuario integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN workflow.f_alcance_auditoria() = 'EMPRESA' THEN (
        SELECT jsonb_build_object('correo', u.correo, 'nombres', u.nombres,
                 'ultima', (SELECT jsonb_build_object('accion', a.accion, 'detalle', a.detalle) FROM workflow.wf_acciones_cuenta a WHERE a.id_usuario = u.id_usuario ORDER BY a.id_accion DESC LIMIT 1))
          FROM workflow.wf_usuario u WHERE u.id_usuario = p_usuario) END
    $$;

    -- ---------------------------------------------------------------- acciones sobre una cuenta
    CREATE PROCEDURE workflow.p_gestion_cuenta(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      u workflow.wf_usuario%ROWTYPE;
      v_puede jsonb;
      v_motivo text := NULLIF(btrim(COALESCE(j ->> 'motivo', '')), '');
      v_correo text;
      v_minutos integer;
      v_detalle jsonb;
    BEGIN
      IF v_tr NOT IN ('DESBLOQUEAR_CUENTA', 'CERRAR_SESIONES', 'ENVIAR_RECUPERACION', 'SUSPENDER_CUENTA', 'REACTIVAR_CUENTA', 'CORREGIR_CORREO', 'QUITAR_MFA') THEN ${DENEGADO} END IF;
      SELECT * INTO u FROM workflow.wf_usuario WHERE id_usuario = NULLIF(j ->> 'id_usuario', '')::integer FOR UPDATE;
      IF u.id_usuario IS NULL THEN ${DENEGADO} END IF;
      v_puede := workflow.f_permisos_cuenta(u.id_usuario);
      IF NOT (v_puede ->> CASE WHEN v_tr IN ('DESBLOQUEAR_CUENTA', 'CERRAR_SESIONES', 'ENVIAR_RECUPERACION') THEN 'basicas' ELSE 'avanzadas' END)::boolean THEN ${DENEGADO} END IF;
      IF v_tr IN ('SUSPENDER_CUENTA', 'CORREGIR_CORREO', 'QUITAR_MFA') AND length(COALESCE(v_motivo, '')) NOT BETWEEN 5 AND 300 THEN
        notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN;
      END IF;

      IF v_tr = 'DESBLOQUEAR_CUENTA' THEN
        IF NOT COALESCE(u.bloqueado_hasta > now(), false) AND u.intentos_fallidos = 0 THEN notificacion := 'La cuenta no está bloqueada'; RETURN; END IF;
        UPDATE workflow.wf_usuario SET bloqueado_hasta = NULL, intentos_fallidos = 0, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_usuario = u.id_usuario;
        notificacion := 'Cuenta desbloqueada';
      ELSIF v_tr = 'CERRAR_SESIONES' THEN
        PERFORM workflow.f_cerrar_sesiones(u.id_usuario);
        notificacion := 'Se cerraron sus sesiones';
      ELSIF v_tr = 'ENVIAR_RECUPERACION' THEN
        IF u.estado_wf <> 'ACTIVO' THEN notificacion := 'La cuenta está suspendida: reactívela primero'; RETURN; END IF;
        IF COALESCE(j ->> 'token_hash', '') !~ '^[0-9a-f]{64}$' THEN ${DENEGADO} END IF;
        v_minutos := workflow.f_crear_codigo_cuenta(u.id_usuario, 'RECUPERAR_PASSWORD', j ->> 'token_hash', 'RECUPERAR_PASSWORD_MINUTOS');
        IF v_minutos IS NULL THEN notificacion := 'Ya se le envió un enlace hace menos de un minuto'; RETURN; END IF;
        notificacion := 'Enlace de recuperación enviado';
      ELSIF v_tr = 'SUSPENDER_CUENTA' THEN
        IF u.estado_wf = 'SUSPENDIDO' THEN notificacion := 'La cuenta ya está suspendida'; RETURN; END IF;
        IF workflow.f_es_superadmin(u.id_usuario) AND workflow.f_otros_superadmin(u.id_usuario) = 0 THEN notificacion := 'Es el único Superadministrador: agregue otro antes'; RETURN; END IF;
        UPDATE workflow.wf_usuario SET estado_wf = 'SUSPENDIDO', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_usuario = u.id_usuario;
        PERFORM workflow.f_cerrar_sesiones(u.id_usuario);
        notificacion := 'Cuenta suspendida';
      ELSIF v_tr = 'REACTIVAR_CUENTA' THEN
        IF u.estado_wf = 'ACTIVO' THEN notificacion := 'La cuenta ya está activa'; RETURN; END IF;
        UPDATE workflow.wf_usuario SET estado_wf = 'ACTIVO', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_usuario = u.id_usuario;
        notificacion := 'Cuenta reactivada';
      ELSIF v_tr = 'CORREGIR_CORREO' THEN
        v_correo := lower(btrim(COALESCE(j ->> 'correo', '')));
        IF NOT COALESCE(parametricas.f_correo_valido(v_correo), false) THEN notificacion := 'Indique un correo válido'; RETURN; END IF;
        IF v_correo = lower(u.correo::text) THEN notificacion := 'Es el mismo correo'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM workflow.wf_usuario WHERE correo = v_correo::citext AND id_usuario <> u.id_usuario) THEN notificacion := 'Ese correo ya es de otra cuenta'; RETURN; END IF;
        UPDATE workflow.wf_usuario SET correo = v_correo, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_usuario = u.id_usuario;
        UPDATE workflow.wf_codigos_confirmacion SET usado_en = now() WHERE id_usuario = u.id_usuario AND usado_en IS NULL;
        PERFORM workflow.f_cerrar_sesiones(u.id_usuario);
        v_detalle := jsonb_build_object('anterior', u.correo::text, 'nuevo', v_correo);
        notificacion := 'Correo corregido';
      ELSIF v_tr = 'QUITAR_MFA' THEN
        IF workflow.f_mfa_obligatorio(u.id_usuario) THEN notificacion := 'Su perfil exige la verificación en dos pasos: no se puede quitar'; RETURN; END IF;
        IF NOT u.mfa_activo THEN notificacion := 'La cuenta no tiene la verificación en dos pasos'; RETURN; END IF;
        UPDATE workflow.wf_usuario SET mfa_activo = false, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_usuario = u.id_usuario;
        notificacion := 'Verificación en dos pasos quitada';
      END IF;

      INSERT INTO workflow.wf_acciones_cuenta (id_usuario, accion, motivo, detalle, id_creado_por)
      VALUES (u.id_usuario, v_tr, v_motivo, v_detalle, workflow.f_ctx_usuario());
      datoadicional := COALESCE(v_minutos, u.id_usuario); correcto := true; codigoresultado := 200;
    END $procedure$;

    -- ---------------------------------------------------------------- usuarios de la empresa
    CREATE FUNCTION workflow.f_usuarios_empresa() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF NOT (workflow.f_alcance_auditoria() = 'EMPRESA' AND workflow.f_es_superadmin(workflow.f_ctx_usuario())) THEN ${NEGAR} END IF;
      RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', pu.id_perfil_usuario, 'id_usuario', u.id_usuario, 'nombre', u.nombres || ' ' || u.apellidos, 'correo', u.correo,
                        'perfil', pu.perfil, 'perfil_descripcion', p.descripcion, 'estado', pu.estado_wf, 'cuenta', u.estado_wf, 'ultimo_acceso', u.ultimo_acceso,
                        'propio', u.id_usuario = workflow.f_ctx_usuario()) ORDER BY pu.estado_wf, p.orden, u.nombres), '[]'::jsonb)
                FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil JOIN workflow.wf_usuario u ON u.id_usuario = pu.id_usuario
               WHERE pu.id_parroquia IS NULL AND pu.perfil IN ('SUPERADMIN', 'SOPORTE'));
    END $$;

    CREATE PROCEDURE workflow.p_gestion_usuario_empresa(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_fila workflow.wf_perfiles_usuario%ROWTYPE;
      v_usr record;
      v_perfil text := j ->> 'perfil';
    BEGIN
      IF NOT (workflow.f_alcance_auditoria() = 'EMPRESA' AND workflow.f_es_superadmin(workflow.f_ctx_usuario()))
         OR v_tr NOT IN ('AGREGAR_USUARIO_EMPRESA', 'RETIRAR_USUARIO_EMPRESA', 'REACTIVAR_USUARIO_EMPRESA') THEN ${DENEGADO} END IF;

      IF v_tr = 'AGREGAR_USUARIO_EMPRESA' THEN
        IF COALESCE(v_perfil, '') NOT IN ('SUPERADMIN', 'SOPORTE') THEN notificacion := 'Elija el perfil'; RETURN; END IF;
        IF NOT COALESCE(parametricas.f_correo_valido(btrim(j ->> 'correo')), false) THEN notificacion := 'Indique un correo válido'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'nombres', ''))) < 2 OR length(btrim(COALESCE(j ->> 'apellidos', ''))) < 2 THEN notificacion := 'Indique los nombres y apellidos'; RETURN; END IF;
        IF NULLIF(btrim(j ->> 'telefono'), '') IS NOT NULL AND NOT COALESCE(parametricas.f_telefono_valido(btrim(j ->> 'telefono')), false) THEN
          notificacion := 'El celular debe tener 8 dígitos y no iniciar en 0'; RETURN;
        END IF;
        SELECT * INTO v_usr FROM workflow.f_asegurar_usuario(jsonb_build_object('correo', lower(btrim(j ->> 'correo')), 'nombres', j ->> 'nombres', 'apellidos', j ->> 'apellidos',
                                                                                'telefono', j ->> 'telefono', 'password_hash', j ->> 'password_hash'));
        SELECT * INTO v_fila FROM workflow.wf_perfiles_usuario WHERE id_usuario = v_usr.id_usuario AND perfil = v_perfil AND id_parroquia IS NULL;
        IF v_fila.estado_wf = 'ACTIVO' THEN notificacion := 'Esa persona ya tiene ese perfil'; RETURN; END IF;
        IF v_fila.id_perfil_usuario IS NULL THEN
          INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, transaccion, id_creado_por) VALUES (v_usr.id_usuario, v_perfil, 'ASIGNAR_USUARIO', workflow.f_ctx_usuario())
          RETURNING id_perfil_usuario INTO datoadicional;
        ELSE
          UPDATE workflow.wf_perfiles_usuario SET estado_wf = 'ACTIVO', transaccion = 'REACTIVAR_USUARIO', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
           WHERE id_perfil_usuario = v_fila.id_perfil_usuario;
          datoadicional := v_fila.id_perfil_usuario;
        END IF;
        INSERT INTO workflow.wf_acciones_cuenta (id_usuario, accion, detalle, id_creado_por) VALUES (v_usr.id_usuario, v_tr, jsonb_build_object('perfil', v_perfil), workflow.f_ctx_usuario());
        correcto := true; codigoresultado := CASE WHEN v_usr.es_nuevo THEN 201 ELSE 200 END; notificacion := 'Usuario agregado'; RETURN;
      END IF;

      SELECT * INTO v_fila FROM workflow.wf_perfiles_usuario WHERE id_perfil_usuario = NULLIF(j ->> 'id', '')::integer AND id_parroquia IS NULL AND perfil IN ('SUPERADMIN', 'SOPORTE') FOR UPDATE;
      IF v_fila.id_perfil_usuario IS NULL THEN ${DENEGADO} END IF;
      IF v_tr = 'RETIRAR_USUARIO_EMPRESA' THEN
        IF v_fila.estado_wf <> 'ACTIVO' THEN notificacion := 'Ya no tiene ese acceso'; RETURN; END IF;
        IF v_fila.id_usuario = workflow.f_ctx_usuario() THEN notificacion := 'No puede quitarse su propio acceso'; RETURN; END IF;
        IF v_fila.perfil = 'SUPERADMIN' AND workflow.f_otros_superadmin(v_fila.id_usuario) = 0 THEN notificacion := 'Es el único Superadministrador: agregue otro antes'; RETURN; END IF;
        UPDATE workflow.wf_perfiles_usuario SET estado_wf = 'INACTIVO', transaccion = 'RETIRAR_USUARIO', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_perfil_usuario = v_fila.id_perfil_usuario;
        PERFORM workflow.f_cerrar_sesiones(v_fila.id_usuario);
        notificacion := 'Acceso quitado';
      ELSE
        IF v_fila.estado_wf = 'ACTIVO' THEN notificacion := 'Ya tiene ese acceso'; RETURN; END IF;
        UPDATE workflow.wf_perfiles_usuario SET estado_wf = 'ACTIVO', transaccion = 'REACTIVAR_USUARIO', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_perfil_usuario = v_fila.id_perfil_usuario;
        notificacion := 'Acceso devuelto';
      END IF;
      INSERT INTO workflow.wf_acciones_cuenta (id_usuario, accion, detalle, id_creado_por) VALUES (v_fila.id_usuario, v_tr, jsonb_build_object('perfil', v_fila.perfil), workflow.f_ctx_usuario());
      datoadicional := v_fila.id_perfil_usuario; correcto := true; codigoresultado := 200;
    END $procedure$;

    -- Una cuenta suspendida no tiene sesión válida, aunque la haya abierto en el mismo segundo de la suspensión.
    CREATE OR REPLACE FUNCTION workflow.f_sesion_revocada(p_jti uuid, p_id_usuario integer, p_iat bigint) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, workflow, extensiones AS $$
      SELECT EXISTS (SELECT 1 FROM workflow.wf_black_list_jwt WHERE jti = p_jti)
          OR EXISTS (SELECT 1 FROM workflow.wf_usuario
                      WHERE id_usuario = p_id_usuario AND (estado_wf <> 'ACTIVO' OR p_iat < floor(extract(epoch FROM sesiones_desde))))
    $$;

    -- ---------------------------------------------------------------- retención
    -- Lo llama la tarea diaria. Borra por tandas para no bloquear la tabla.
    CREATE FUNCTION workflow.f_depurar_auditoria() RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_corte timestamptz := now() - make_interval(days => workflow.f_retencion_dias());
      v_n integer;
      v_total integer := 0;
    BEGIN
      LOOP
        DELETE FROM workflow.wf_auditoria WHERE id_auditoria IN (SELECT id_auditoria FROM workflow.wf_auditoria WHERE fecha < v_corte LIMIT 5000);
        GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
        EXIT WHEN v_n = 0;
      END LOOP;
      LOOP
        DELETE FROM workflow.wf_accesos_log WHERE id_acceso_log IN (SELECT id_acceso_log FROM workflow.wf_accesos_log WHERE fecha < v_corte LIMIT 5000);
        GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
        EXIT WHEN v_n = 0;
      END LOOP;
      RETURN v_total;
    END $$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    CREATE OR REPLACE FUNCTION workflow.f_sesion_revocada(p_jti uuid, p_id_usuario integer, p_iat bigint) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, workflow, extensiones AS $$
      SELECT EXISTS (SELECT 1 FROM workflow.wf_black_list_jwt WHERE jti = p_jti)
          OR EXISTS (SELECT 1 FROM workflow.wf_usuario
                      WHERE id_usuario = p_id_usuario AND p_iat < floor(extract(epoch FROM sesiones_desde)))
    $$;
    DROP FUNCTION workflow.f_depurar_auditoria();
    DROP PROCEDURE workflow.p_gestion_usuario_empresa(text, boolean, text, integer, integer);
    DROP FUNCTION workflow.f_usuarios_empresa();
    DROP PROCEDURE workflow.p_gestion_cuenta(text, boolean, text, integer, integer);
    DROP FUNCTION workflow.f_aviso_cuenta(integer);
    DROP FUNCTION workflow.f_detalle_cuenta(integer);
    DROP FUNCTION workflow.f_permisos_cuenta(integer);
    DROP FUNCTION workflow.f_usuarios_globales(jsonb);
    DROP FUNCTION workflow.f_resumen_cuenta(integer);
    DROP FUNCTION workflow.f_ingresos(jsonb);
    DROP FUNCTION workflow.f_buscar_lugares(text);
    DROP FUNCTION workflow.f_buscar_cuentas(text);
    DROP FUNCTION workflow.f_filtros_auditoria();
    DROP FUNCTION workflow.f_auditoria(jsonb);
    DROP FUNCTION workflow.f_usuarios_del_lugar(integer);
    DROP FUNCTION workflow.f_otros_superadmin(integer);
    DROP FUNCTION workflow.f_es_superadmin(integer);
    DROP FUNCTION workflow.f_alcance_auditoria();
    DROP FUNCTION workflow.f_retencion_dias();
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu IN (106, 107, 108);
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (106, 107, 108);
    DELETE FROM workflow.wf_perfiles_roles_parroquia WHERE rol IN ('AUDITORIA_EMPRESA', 'AUDITORIA_PARROQUIA');
    DELETE FROM workflow.wf_perfiles_roles WHERE rol IN ('AUDITORIA_EMPRESA', 'AUDITORIA_PARROQUIA');
    DELETE FROM workflow.wf_roles WHERE rol IN ('AUDITORIA_EMPRESA', 'AUDITORIA_PARROQUIA');
    UPDATE workflow.wf_usuario SET estado_wf = 'ACTIVO' WHERE estado_wf = 'SUSPENDIDO';
    DELETE FROM parametricas.par_configuracion WHERE clave = 'AUDITORIA_RETENCION_DIAS';
    DROP INDEX workflow.ix_accesos_log_usuario_fecha;
    DROP INDEX workflow.ix_accesos_log_fecha;
    DROP INDEX workflow.ix_auditoria_usuario_fecha;
    DROP INDEX workflow.ix_auditoria_fecha;
    DROP TABLE workflow.wf_acciones_cuenta;
    DROP TABLE workflow.wf_acciones_cuenta_tipos;
    DROP TABLE workflow.wf_resultados_acceso;
    DROP TABLE workflow.wf_auditoria_tablas;
  `);
};
