// Perfiles y usuarios de la parroquia (2026-12-02):
// - Un usuario puede tener varios perfiles en la parroquia; el párroco (o el administrador) lo edita: datos y perfiles.
// - El párroco ajusta los permisos de cada perfil y crea perfiles propios. Rige sólo en su parroquia: los perfiles del
//   sistema se cambian con wf_perfiles_roles_parroquia (que ya leen todas las funciones de permisos); los propios llevan
//   id_parroquia y sus permisos en wf_perfiles_roles.
// - Servicios que atiende un perfil (wf_perfiles_servicios): cada tipo de sacramento, las intenciones de misa y cada
//   concepto de arancel. Sin filas, atiende todos. Limita registrar, cobrar y consultar esos servicios.
// - Usuarios sobre el límite del plan: sólo el párroco titular, después de confirmar la mensualidad nueva (código -3);
//   la suscripción suma un usuario y el monto nuevo rige desde el próximo período.
export const shorthands = undefined;

const MIG = '1841000000000';
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, parroquia, workflow, parametricas, empresa, extensiones`;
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

// El permiso de un perfil en una parroquia dada (no la del contexto).
const habilitadoEn = (parroquia, alias = 'pr') =>
  `COALESCE((SELECT o.habilitado FROM workflow.wf_perfiles_roles_parroquia o WHERE o.id_parroquia = ${parroquia} AND o.perfil = ${alias}.perfil AND o.rol = ${alias}.rol), ${alias}.habilitado)`;

const F = {
  usuario: 'workflow.p_gestion_usuario_parroquia(text,boolean,text,integer,integer)',
  listar: 'workflow.f_listar_usuarios_parroquia()',
  asignables: 'workflow.f_perfiles_asignables()',
  permisos: 'contabilidad.f_permisos()',
  permiso: 'contabilidad.p_gestion_permiso(text,boolean,text,integer,integer)',
  avisoCargo: 'peregrinaciones.f_aviso_cargo(integer)',
  equipo: 'peregrinaciones.p_gestion_equipo(text,boolean,text,integer,integer)',
  ayuda: 'empresa.f_ayuda_admin()',
  documentos: 'empresa.f_documentos_admin()',
  cobros: 'cobros.f_listar_cobros(date,date)',
  cobro: 'cobros.p_gestion_cobro(text,boolean,text,integer,integer)',
  porCobrar: 'cobros.f_servicios_por_cobrar(text)',
  servicios: 'cobros.f_listar_servicios()',
  servicio: 'cobros.p_gestion_servicio(text,boolean,text,integer,integer)',
  buscar: 'sacramentos.f_buscar(text,integer,date,date,character varying,integer,integer)',
  detalle: 'sacramentos.f_detalle(integer)',
  sacramento: 'sacramentos.p_gestion_sacramento(text,boolean,text,integer,integer)',
  intencion: 'misas.p_gestion_intencion(text,boolean,text,integer,integer)',
  misa: 'misas.f_detalle(integer)',
  extra: 'pastoral.f_evento_extra(text,integer)',
};

// Roles que el párroco no reparte: los del titular, los que se dan por otra vía y los de la empresa.
const NO_CONFIGURABLES = ['INICIO', 'SUSCRIPCION_TITULAR', 'ENTREGA_PARROQUIA', 'PARROQUIA_SEGURIDAD', 'ELIMINAR_REGISTROS',
  'CONTABILIDAD_TITULAR', 'CONTABILIDAD_EMPRESA', 'TRANSCRIPCION_OPERADOR', 'TRANSCRIPCION_SOLICITUD', 'PEREGRINACIONES_EQUIPO',
  'PEREGRINACIONES_PARTICIPANTE', 'AUDITORIA_PARROQUIA', 'PERFILES_PARROQUIA'];

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${Object.values(F).map(q).join(', ')}]) f;

    ALTER TABLE workflow.wf_perfiles ADD COLUMN id_parroquia integer REFERENCES parroquia.parroquias (id_parroquia);
    COMMENT ON COLUMN workflow.wf_perfiles.id_parroquia IS 'Perfil propio de una parroquia (creado por el párroco); NULL en los perfiles del sistema';
    ALTER TABLE workflow.wf_roles ADD COLUMN configurable_parroquia boolean NOT NULL DEFAULT false;
    COMMENT ON COLUMN workflow.wf_roles.configurable_parroquia IS 'El párroco puede dar o quitar este rol a los perfiles de su parroquia';

    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES ('PERFILES_PARROQUIA', 'PARROQUIA', 'Ajusta los permisos de los perfiles y crea perfiles propios');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol) VALUES ('PARROCO', 'PERFILES_PARROQUIA'), ('RESPONSABLE_MOVIMIENTO', 'PERFILES_PARROQUIA');
    UPDATE workflow.wf_roles SET configurable_parroquia = true
     WHERE modulo NOT IN ('EMPRESA', 'GENERAL') AND rol NOT IN (${NO_CONFIGURABLES.map(q).join(', ')});

    CREATE TABLE workflow.wf_perfiles_servicios (
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      perfil varchar(50) NOT NULL REFERENCES workflow.wf_perfiles (perfil),
      tipo varchar(20) NOT NULL CHECK (tipo IN ('SACRAMENTO', 'INTENCION', 'CONCEPTO')),
      id integer NOT NULL DEFAULT 0,
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (id_parroquia, perfil, tipo, id)
    );
    COMMENT ON TABLE workflow.wf_perfiles_servicios IS 'Servicios que atiende un perfil en una parroquia (sin filas: todos). id: tipo de sacramento o concepto de arancel; 0 en intenciones';
    GRANT SELECT ON workflow.wf_perfiles_servicios TO pc_app;
    ALTER TABLE workflow.wf_perfiles_servicios ENABLE ROW LEVEL SECURITY;
    CREATE POLICY p_lectura ON workflow.wf_perfiles_servicios FOR SELECT USING (id_parroquia = workflow.f_ctx_parroquia());
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE OR DELETE ON workflow.wf_perfiles_servicios FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('perfil');

    -- Flujo de los perfiles y edición de usuarios.
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES ('PERFILES_PARROQUIA', 'PARROQUIA', 'workflow', 'wf_perfiles', 'Perfiles de la parroquia');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES
      ('PERFILES_PARROQUIA', 'INICIAL', 'Inicio del registro', 'neutro', 0),
      ('PERFILES_PARROQUIA', 'ACTIVO', 'Activo', 'exito', 1),
      ('PERFILES_PARROQUIA', 'INACTIVO', 'Inactivo', 'neutro', 2);
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES
      ('PERFILES_PARROQUIA', 'CREAR_PERFIL', 'Nuevo perfil', 'add', 0),
      ('PERFILES_PARROQUIA', 'EDITAR_PERFIL', 'Editar', 'edit', 1),
      ('PERFILES_PARROQUIA', 'INHABILITAR_PERFIL', 'Inhabilitar', 'block', 2),
      ('PERFILES_PARROQUIA', 'HABILITAR_PERFIL', 'Habilitar', 'check_circle', 3),
      ('USUARIOS_PARROQUIA', 'EDITAR_USUARIO', 'Editar', 'edit', 0);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES
      ('PERFILES_PARROQUIA', 'INICIAL', 'CREAR_PERFIL', 'ACTIVO'),
      ('PERFILES_PARROQUIA', 'ACTIVO', 'EDITAR_PERFIL', 'ACTIVO'),
      ('PERFILES_PARROQUIA', 'ACTIVO', 'INHABILITAR_PERFIL', 'INACTIVO'),
      ('PERFILES_PARROQUIA', 'INACTIVO', 'HABILITAR_PERFIL', 'ACTIVO'),
      ('USUARIOS_PARROQUIA', 'ACTIVO', 'EDITAR_USUARIO', 'ACTIVO');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES
      ('PERFILES_PARROQUIA', 'PERFILES_PARROQUIA', 'CREAR_PERFIL'), ('PERFILES_PARROQUIA', 'PERFILES_PARROQUIA', 'EDITAR_PERFIL'),
      ('PERFILES_PARROQUIA', 'PERFILES_PARROQUIA', 'INHABILITAR_PERFIL'), ('PERFILES_PARROQUIA', 'PERFILES_PARROQUIA', 'HABILITAR_PERFIL'),
      ('PARROQUIA_ADMIN', 'USUARIOS_PARROQUIA', 'EDITAR_USUARIO');
    UPDATE workflow.wf_transacciones SET orden = orden + 1 WHERE tabla = 'USUARIOS_PARROQUIA' AND transaccion <> 'EDITAR_USUARIO' AND transaccion <> 'ASIGNAR_USUARIO';

    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, descripcion, ruta, icono, orden) VALUES
      (219, 'PARROQUIA', 200, 'Perfiles', 'perfiles permisos alcance roles servicios que atiende nuevo perfil', '/parroquia/perfiles', 'badge', 2);
    UPDATE workflow.wf_menus SET orden = orden + 1 WHERE nro_menu_padre = 200 AND nro_menu IN (13, 108);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('PERFILES_PARROQUIA', 219);

    -- ------------------------------------------------------------ perfiles asignables
    ${parche(F.asignables, [[
      `WHERE ambito = 'PARROQUIA' AND asignable AND estado_wf = 'ACTIVO'`,
      `WHERE ambito = 'PARROQUIA' AND asignable AND estado_wf = 'ACTIVO' AND (id_parroquia IS NULL OR id_parroquia = workflow.f_ctx_parroquia())`,
    ], [`ORDER BY orden`, `ORDER BY orden, descripcion`]])}

    -- Las listas de la empresa no muestran los perfiles propios de las parroquias.
    ${parche(F.ayuda, [[`WHERE p.estado_wf = 'ACTIVO' AND p.perfil <> 'REGISTRO_AUTOMATICO'`, `WHERE p.estado_wf = 'ACTIVO' AND p.perfil <> 'REGISTRO_AUTOMATICO' AND p.id_parroquia IS NULL`]])}
    ${parche(F.documentos, [[`WHERE p.estado_wf = 'ACTIVO' AND p.perfil <> 'REGISTRO_AUTOMATICO'`, `WHERE p.estado_wf = 'ACTIVO' AND p.perfil <> 'REGISTRO_AUTOMATICO' AND p.id_parroquia IS NULL`]])}

    -- Un perfil del sistema puede tener ahora filas deshabilitadas en wf_perfiles_roles (las crea la configuración de una
    -- parroquia): lo que antes miraba sólo si existía la fila, ahora mira si está habilitada allí.
    ${parche(F.permisos, [[
      `EXISTS (SELECT 1 FROM workflow.wf_perfiles_roles a WHERE a.perfil = pr.perfil AND a.rol = 'CONTABILIDAD_ADMIN')`,
      `EXISTS (SELECT 1 FROM workflow.wf_perfiles_roles a WHERE a.perfil = pr.perfil AND a.rol = 'CONTABILIDAD_ADMIN' AND ${habilitadoEn('workflow.f_ctx_parroquia()', 'a')})`,
    ]])}
    ${parche(F.permiso, [[
      `WHERE perfil = v_perfil AND rol IN ('CONTABILIDAD_USO', 'CONTABILIDAD_ADMIN') LOOP`,
      `WHERE perfil = v_perfil AND (rol = 'CONTABILIDAD_USO' OR rol = 'CONTABILIDAD_ADMIN' AND habilitado) LOOP`,
    ]])}
    ${parche(F.avisoCargo, [[`AND pr.rol = 'PEREGRINACIONES_GESTION' AND pr.habilitado`, `AND pr.rol = 'PEREGRINACIONES_GESTION' AND ${habilitadoEn('v.id_parroquia')}`]])}
    ${parche(F.equipo, [[`AND pr.rol = 'PEREGRINACIONES_GESTION' AND pr.habilitado`, `AND pr.rol = 'PEREGRINACIONES_GESTION' AND ${habilitadoEn('v_p')}`]])}

    -- ------------------------------------------------------------ servicios que atiende
    -- Verdadero si el usuario puede atender ese servicio: sin restricciones en la parroquia, sin usuario (tareas
    -- automáticas), o si alguno de sus perfiles que atienden servicios es titular, no tiene lista o lo incluye.
    -- Perfiles que atienden servicios: los que tienen habilitado un rol de sacramentos, misas o cobros.
    CREATE FUNCTION workflow.f_servicio_permitido(p_tipo varchar, p_id integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH ctx AS (SELECT workflow.f_ctx_parroquia() AS p, workflow.f_ctx_usuario() AS u),
      mios AS (
        SELECT DISTINCT pf.perfil, pf.es_titular FROM ctx, workflow.wf_perfiles_usuario pu JOIN workflow.wf_perfiles pf ON pf.perfil = pu.perfil
         WHERE pu.id_usuario = ctx.u AND pu.id_parroquia = ctx.p AND pu.estado_wf = 'ACTIVO'
           AND (pf.es_titular OR EXISTS (SELECT 1 FROM workflow.wf_perfiles_roles pr
                                          WHERE pr.perfil = pf.perfil AND pr.estado_wf = 'ACTIVO' AND ${habilitadoEn('ctx.p')}
                                            AND pr.rol IN ('SACRAMENTOS_GESTION', 'SACRAMENTOS_EMERGENCIA', 'SACRAMENTOS_CONSULTA', 'MISAS_GESTION', 'COBROS_GESTION', 'COMUNION_GESTION'))))
      SELECT ctx.p IS NULL OR ctx.u IS NULL OR workflow.f_ctx_es_empresa()
          OR NOT EXISTS (SELECT 1 FROM workflow.wf_perfiles_servicios s WHERE s.id_parroquia = ctx.p)
          OR NOT EXISTS (SELECT 1 FROM mios)
          OR EXISTS (SELECT 1 FROM mios m WHERE m.es_titular
                        OR NOT EXISTS (SELECT 1 FROM workflow.wf_perfiles_servicios s WHERE s.id_parroquia = ctx.p AND s.perfil = m.perfil)
                        OR EXISTS (SELECT 1 FROM workflow.wf_perfiles_servicios s WHERE s.id_parroquia = ctx.p AND s.perfil = m.perfil
                                      AND s.tipo = p_tipo AND (p_id IS NULL OR s.id = p_id)))
        FROM ctx
    $$;

    -- El servicio de un cobro (los certificados no se restringen).
    CREATE FUNCTION cobros.f_cobro_permitido(p_origen text, p_id integer) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, cobros, sacramentos, workflow AS $$
      SELECT CASE p_origen
               WHEN 'SACRAMENTO' THEN workflow.f_servicio_permitido('SACRAMENTO', (SELECT s.tipo FROM sacramentos.sacramentos s WHERE s.id_sacramento = p_id))
               WHEN 'INTENCION' THEN workflow.f_servicio_permitido('INTENCION', 0)
               WHEN 'SERVICIO' THEN workflow.f_servicio_permitido('CONCEPTO', (SELECT s.concepto FROM cobros.servicios s WHERE s.id_servicio = p_id))
               ELSE true END
    $$;

    ${parche(F.cobros, [[
      `AND workflow.f_obtener_siguiente_estado('INICIAL', 'REGISTRAR_COBRO', 'COBROS') IS NOT NULL`,
      `AND workflow.f_obtener_siguiente_estado('INICIAL', 'REGISTRAR_COBRO', 'COBROS') IS NOT NULL AND cobros.f_cobro_permitido(x.origen, x.id_origen)`,
    ]])}
    ${parche(F.cobro, [[
      `IF v_sig IS NULL OR (c.id_cobro IS NULL AND v_tr <> 'REGISTRAR_COBRO') THEN ${DENEGADO} END IF;`,
      `IF v_sig IS NULL OR (c.id_cobro IS NULL AND v_tr <> 'REGISTRAR_COBRO') THEN ${DENEGADO} END IF;
      IF NOT cobros.f_cobro_permitido(COALESCE(c.origen, v_origen), COALESCE(c.id_origen, v_id)) THEN notificacion := 'Su perfil no atiende ese servicio'; RETURN; END IF;`,
    ]])}
    ${parche(F.porCobrar, [[`WHERE (d.e ->> 'puede_cobrar')::boolean`, `WHERE (d.e ->> 'puede_cobrar')::boolean AND cobros.f_cobro_permitido(d.origen, d.id_origen)`]])}
    ${parche(F.servicios, [
      [`FROM cobros.f_conceptos_servicio() c)`, `FROM cobros.f_conceptos_servicio() c WHERE workflow.f_servicio_permitido('CONCEPTO', c.id))`],
      [`WHERE s.id_parroquia = workflow.f_ctx_parroquia() AND (NOT s.pagado`, `WHERE s.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_servicio_permitido('CONCEPTO', s.concepto) AND (NOT s.pagado`],
    ])}
    ${parche(F.servicio, [[
      `IF v_tr = 'ANULAR_SERVICIO' THEN`,
      `IF NOT workflow.f_servicio_permitido('CONCEPTO', COALESCE(s.concepto, v_concepto)) THEN notificacion := 'Su perfil no atiende ese servicio'; RETURN; END IF;
      IF v_tr = 'ANULAR_SERVICIO' THEN`,
    ]])}
    ${parche(F.buscar, [[`AND (p_tipo IS NULL OR s.tipo = p_tipo)`, `AND (p_tipo IS NULL OR s.tipo = p_tipo) AND workflow.f_servicio_permitido('SACRAMENTO', s.tipo)`]])}
    ${parche(F.detalle, [[
      `WHERE s.id_sacramento = p_id AND s.id_parroquia = workflow.f_ctx_parroquia() AND NOT empresa.f_libro_bloqueado(s.id_libro)`,
      `WHERE s.id_sacramento = p_id AND s.id_parroquia = workflow.f_ctx_parroquia() AND NOT empresa.f_libro_bloqueado(s.id_libro) AND workflow.f_servicio_permitido('SACRAMENTO', s.tipo)`,
    ]])}
    ${parche(F.sacramento, [[
      `IF NOT workflow.f_tiene_rol('SACRAMENTOS_GESTION')`,
      `IF NOT workflow.f_servicio_permitido('SACRAMENTO', COALESCE(v_fila.tipo, v_tipo)) THEN notificacion := 'Su perfil no atiende ese sacramento'; RETURN; END IF;
      IF NOT workflow.f_tiene_rol('SACRAMENTOS_GESTION')`,
    ]])}
    ${parche(F.intencion, [[
      `IF m.estado <> 'PROGRAMADA' OR m.fecha < current_date THEN`,
      `IF NOT workflow.f_servicio_permitido('INTENCION', 0) THEN notificacion := 'Su perfil no atiende intenciones de misa'; RETURN; END IF;
      IF m.estado <> 'PROGRAMADA' OR m.fecha < current_date THEN`,
    ]])}
    ${parche(F.misa, [
      [`'puede_intenciones', m.estado = 'PROGRAMADA'`, `'puede_intenciones', workflow.f_servicio_permitido('INTENCION', 0) AND m.estado = 'PROGRAMADA'`],
      [`WHERE i.id_misa = m.id_misa AND i.estado = 'REGISTRADA')`, `WHERE i.id_misa = m.id_misa AND i.estado = 'REGISTRADA' AND workflow.f_servicio_permitido('INTENCION', 0))`],
    ])}
    ${parche(F.extra, [[
      `jsonb_build_object('intenciones', misas.f_intenciones_texto(p_id))`,
      `jsonb_build_object('intenciones', CASE WHEN workflow.f_servicio_permitido('INTENCION', 0) THEN misas.f_intenciones_texto(p_id) ELSE '[]'::jsonb END)`,
    ]])}

    -- ------------------------------------------------------------ perfiles de la parroquia
    -- Perfiles que el párroco puede ajustar en esta parroquia: los asignables del sistema y los propios.
    CREATE FUNCTION workflow.f_perfiles_de_la_parroquia() RETURNS SETOF workflow.wf_perfiles
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT p.* FROM workflow.wf_perfiles p
       WHERE p.ambito = 'PARROQUIA' AND p.asignable AND NOT p.es_titular
         AND (p.id_parroquia = workflow.f_ctx_parroquia()
              OR p.id_parroquia IS NULL AND p.estado_wf = 'ACTIVO' AND p.entidad IN ('AMBAS', COALESCE(parroquia.f_tipo_entidad(workflow.f_ctx_parroquia()), 'PARROQUIA')))
    $$;

    -- Roles que se pueden dar a un perfil, sólo de los módulos del plan (si el rol está ligado a uno).
    CREATE FUNCTION workflow.f_roles_configurables()
    RETURNS TABLE (rol varchar, descripcion varchar, modulo varchar, modulo_nombre varchar, modulo_icono varchar, modulo_orden integer)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH ligados AS (
        SELECT rm.rol, m.modulo_comercial AS codigo FROM workflow.wf_roles_menu rm JOIN workflow.wf_menus m ON m.nro_menu = rm.nro_menu WHERE m.modulo_comercial IS NOT NULL
        UNION
        SELECT rt.rol, t.modulo_comercial FROM workflow.wf_roles_transacciones rt JOIN workflow.wf_tablas t ON t.tabla = rt.tabla WHERE t.modulo_comercial IS NOT NULL)
      SELECT r.rol, r.descripcion, m.modulo, m.nombre, m.icono, m.orden
        FROM workflow.wf_roles r JOIN workflow.wf_modulos m ON m.modulo = r.modulo AND m.estado_wf = 'ACTIVO'
       WHERE r.configurable_parroquia AND r.estado_wf = 'ACTIVO'
         AND (NOT EXISTS (SELECT 1 FROM ligados l WHERE l.rol = r.rol)
              OR EXISTS (SELECT 1 FROM ligados l WHERE l.rol = r.rol AND empresa.f_modulo_habilitado(l.codigo)))
       ORDER BY m.orden, m.nombre, r.descripcion
    $$;

    CREATE FUNCTION workflow.f_rol_de_perfil(p_perfil varchar, p_rol varchar) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE((SELECT ${habilitadoEn('workflow.f_ctx_parroquia()')} FROM workflow.wf_perfiles_roles pr
                        WHERE pr.perfil = p_perfil AND pr.rol = p_rol AND pr.estado_wf = 'ACTIVO'), false)
    $$;

    CREATE FUNCTION workflow.f_perfiles_parroquia() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'perfiles', (SELECT COALESCE(jsonb_agg(jsonb_build_object('perfil', p.perfil, 'nombre', p.descripcion, 'propio', p.id_parroquia IS NOT NULL,
                        'estado', p.estado_wf, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
                        'usuarios', (SELECT count(DISTINCT pu.id_usuario) FROM workflow.wf_perfiles_usuario pu
                                      WHERE pu.perfil = p.perfil AND pu.id_parroquia = workflow.f_ctx_parroquia() AND pu.estado_wf = 'ACTIVO'),
                        'roles', (SELECT COALESCE(jsonb_agg(r.rol ORDER BY r.modulo_orden, r.descripcion), '[]'::jsonb) FROM workflow.f_roles_configurables() r
                                   WHERE workflow.f_rol_de_perfil(p.perfil, r.rol)),
                        'servicios', (SELECT COALESCE(jsonb_agg(s.tipo || ':' || s.id ORDER BY s.tipo, s.id), '[]'::jsonb) FROM workflow.wf_perfiles_servicios s
                                       WHERE s.id_parroquia = workflow.f_ctx_parroquia() AND s.perfil = p.perfil),
                        'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a) ORDER BY a.orden), '[]'::jsonb) FROM workflow.f_acciones_disponibles('PERFILES_PARROQUIA', p.estado_wf) a
                                      WHERE a.transaccion = 'EDITAR_PERFIL' OR p.id_parroquia IS NOT NULL))
                      ORDER BY p.id_parroquia IS NOT NULL, p.orden, p.descripcion), '[]'::jsonb)
                       FROM workflow.f_perfiles_de_la_parroquia() p JOIN workflow.wf_estados e ON e.tabla = 'PERFILES_PARROQUIA' AND e.estado = p.estado_wf),
        'roles', (SELECT COALESCE(jsonb_agg(jsonb_build_object('modulo', x.modulo, 'nombre', x.modulo_nombre, 'icono', x.modulo_icono, 'roles', x.roles) ORDER BY x.modulo_orden, x.modulo_nombre), '[]'::jsonb)
                    FROM (SELECT r.modulo, r.modulo_nombre, r.modulo_icono, r.modulo_orden,
                                 jsonb_agg(jsonb_build_object('id', r.rol, 'nombre', r.descripcion) ORDER BY r.descripcion) AS roles
                            FROM workflow.f_roles_configurables() r GROUP BY 1, 2, 3, 4) x),
        'servicios', jsonb_build_object(
           'sacramentos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', 'SACRAMENTO:' || c.id, 'nombre', c.nombre) ORDER BY c.orden, c.nombre), '[]'::jsonb)
                             FROM parametricas.f_clasificador('TIPO_SACRAMENTO') c),
           'conceptos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', 'CONCEPTO:' || c.id, 'nombre', c.nombre,
                                  'descripcion', CASE WHEN c.propio THEN 'propio de la parroquia' END)), '[]'::jsonb)
                           FROM cobros.f_conceptos_servicio() c)),
        'nuevo', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('PERFILES_PARROQUIA', 'INICIAL') a))
       WHERE workflow.f_tiene_rol('PERFILES_PARROQUIA')
    $$;

    CREATE PROCEDURE workflow.p_perfil_parroquia(IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
                                                 INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      v_yo integer := workflow.f_ctx_usuario();
      f workflow.wf_perfiles%ROWTYPE;
      v_sig varchar;
      v_nombre text := btrim(COALESCE(j ->> 'nombre', ''));
      v_roles varchar[];
      v_servicios text[];
      v_perfil varchar;
      x record;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO f FROM workflow.f_perfiles_de_la_parroquia() p WHERE p.perfil = j ->> 'perfil';
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(f.estado_wf, 'INICIAL'), v_tr, 'PERFILES_PARROQUIA');
      IF v_sig IS NULL OR (f.perfil IS NULL) <> (v_tr = 'CREAR_PERFIL') THEN ${DENEGADO} END IF;

      IF v_tr IN ('INHABILITAR_PERFIL', 'HABILITAR_PERFIL') THEN
        IF f.id_parroquia IS NULL THEN notificacion := 'Los perfiles del sistema no se inhabilitan: quíteles los permisos que no deban tener'; RETURN; END IF;
        IF v_tr = 'INHABILITAR_PERFIL' AND EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario WHERE perfil = f.perfil AND id_parroquia = v_p AND estado_wf = 'ACTIVO') THEN
          notificacion := 'Antes quite este perfil a los usuarios que lo tienen'; RETURN;
        END IF;
        UPDATE workflow.wf_perfiles SET estado_wf = v_sig, id_modificado_por = v_yo, fecha_modificado = now() WHERE perfil = f.perfil;
        correcto := true; codigoresultado := 200; datoadicional := 0;
        notificacion := CASE v_tr WHEN 'INHABILITAR_PERFIL' THEN 'Perfil inhabilitado' ELSE 'Perfil habilitado' END; RETURN;
      END IF;

      -- Crear o editar: nombre (sólo los propios), permisos y servicios.
      IF f.perfil IS NULL OR f.id_parroquia IS NOT NULL THEN
        IF length(v_nombre) NOT BETWEEN 3 AND 50 THEN notificacion := 'El nombre del perfil va de 3 a 50 letras'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM workflow.f_perfiles_de_la_parroquia() p WHERE lower(p.descripcion) = lower(v_nombre) AND p.perfil IS DISTINCT FROM f.perfil) THEN
          notificacion := 'Ya hay un perfil con ese nombre'; RETURN;
        END IF;
      END IF;
      IF jsonb_typeof(COALESCE(j -> 'roles', '[]'::jsonb)) <> 'array' OR jsonb_typeof(COALESCE(j -> 'servicios', '[]'::jsonb)) <> 'array' THEN ${DENEGADO} END IF;
      SELECT COALESCE(array_agg(DISTINCT y), '{}') INTO v_roles FROM jsonb_array_elements_text(COALESCE(j -> 'roles', '[]'::jsonb)) y;
      IF EXISTS (SELECT 1 FROM unnest(v_roles) y WHERE y NOT IN (SELECT r.rol FROM workflow.f_roles_configurables() r)) THEN
        notificacion := 'Elija permisos de la lista'; RETURN;
      END IF;
      IF cardinality(v_roles) = 0 THEN notificacion := 'Elija al menos un permiso'; RETURN; END IF;
      SELECT COALESCE(array_agg(DISTINCT y), '{}') INTO v_servicios FROM jsonb_array_elements_text(COALESCE(j -> 'servicios', '[]'::jsonb)) y;
      IF EXISTS (SELECT 1 FROM unnest(v_servicios) y
                  WHERE y <> 'INTENCION:0'
                    AND NOT (y ~ '^SACRAMENTO:[0-9]{1,9}$' AND split_part(y, ':', 2)::integer IN (SELECT c.id FROM parametricas.f_clasificador('TIPO_SACRAMENTO') c))
                    AND NOT (y ~ '^CONCEPTO:[0-9]{1,9}$' AND split_part(y, ':', 2)::integer IN (SELECT c.id FROM cobros.f_conceptos_servicio() c))) THEN
        notificacion := 'Elija servicios de la lista'; RETURN;
      END IF;

      IF f.perfil IS NULL THEN
        SELECT format('P%s_%s', v_p, COALESCE(max(substring(p.perfil FROM '_([0-9]+)$')::integer), 0) + 1) INTO v_perfil
          FROM workflow.wf_perfiles p WHERE p.id_parroquia = v_p;
        INSERT INTO workflow.wf_perfiles (perfil, descripcion, ambito, es_titular, asignable, orden, estado_wf, entidad, id_parroquia, id_creado_por)
        VALUES (v_perfil, v_nombre, 'PARROQUIA', false, true, 50, v_sig, COALESCE(parroquia.f_tipo_entidad(v_p), 'PARROQUIA'), v_p, v_yo);
        INSERT INTO workflow.wf_perfiles_roles (perfil, rol, id_creado_por) VALUES (v_perfil, 'INICIO', v_yo);
      ELSE
        v_perfil := f.perfil;
        IF f.id_parroquia IS NOT NULL THEN
          UPDATE workflow.wf_perfiles SET descripcion = v_nombre, id_modificado_por = v_yo, fecha_modificado = now() WHERE perfil = v_perfil;
        END IF;
      END IF;

      -- Permisos: los propios van en wf_perfiles_roles; los del sistema, como excepción de esta parroquia.
      FOR x IN SELECT r.rol, r.rol = ANY (v_roles) AS quiere, workflow.f_rol_de_perfil(v_perfil, r.rol) AS tiene FROM workflow.f_roles_configurables() r LOOP
        CONTINUE WHEN x.quiere = x.tiene;
        IF f.id_parroquia IS NOT NULL OR f.perfil IS NULL THEN
          INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado, id_creado_por) VALUES (v_perfil, x.rol, x.quiere, v_yo)
          ON CONFLICT (perfil, rol) DO UPDATE SET habilitado = EXCLUDED.habilitado, estado_wf = 'ACTIVO', id_modificado_por = v_yo, fecha_modificado = now();
        ELSE
          INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado, id_creado_por) VALUES (v_perfil, x.rol, false, v_yo) ON CONFLICT (perfil, rol) DO NOTHING;
          INSERT INTO workflow.wf_perfiles_roles_parroquia (id_parroquia, perfil, rol, habilitado, id_modificado_por) VALUES (v_p, v_perfil, x.rol, x.quiere, v_yo)
          ON CONFLICT (id_parroquia, perfil, rol) DO UPDATE SET habilitado = EXCLUDED.habilitado, id_modificado_por = v_yo, fecha_modificado = now();
        END IF;
      END LOOP;

      DELETE FROM workflow.wf_perfiles_servicios s WHERE s.id_parroquia = v_p AND s.perfil = v_perfil AND s.tipo || ':' || s.id <> ALL (v_servicios);
      INSERT INTO workflow.wf_perfiles_servicios (id_parroquia, perfil, tipo, id, id_modificado_por)
      SELECT v_p, v_perfil, split_part(y, ':', 1), split_part(y, ':', 2)::integer, v_yo FROM unnest(v_servicios) y
      ON CONFLICT DO NOTHING;

      correcto := true; codigoresultado := 200; datoadicional := 0;
      notificacion := CASE WHEN f.perfil IS NULL THEN 'Perfil creado: ya puede asignarlo en Usuarios' ELSE 'Perfil actualizado' END;
    END $$;

    -- ------------------------------------------------------------ usuarios con varios perfiles
    -- Una fila por persona con sus perfiles. El estado es Activo si tiene algún perfil activo aquí.
    CREATE FUNCTION workflow.f_usuarios_parroquia() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH filas AS (
        SELECT pu.id_usuario, pu.estado_wf, p.perfil, p.descripcion, p.orden, p.es_titular, p.asignable
          FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil
         WHERE pu.id_parroquia = workflow.f_ctx_parroquia()),
      personas AS (
        SELECT f.id_usuario, bool_or(f.es_titular AND f.estado_wf = 'ACTIVO') AS titular,
               CASE WHEN bool_or(f.estado_wf = 'ACTIVO') THEN 'ACTIVO' ELSE 'INACTIVO' END AS estado, min(f.orden) AS orden
          FROM filas f GROUP BY f.id_usuario)
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'id_usuario', u.id_usuario, 'correo', u.correo::text, 'nombres', u.nombres, 'apellidos', u.apellidos, 'telefono', u.telefono,
               'ultimo_acceso', u.ultimo_acceso, 'titular', x.titular, 'estado', x.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
               'perfiles', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', f.perfil, 'nombre', f.descripcion, 'asignable', f.asignable AND NOT f.es_titular) ORDER BY f.orden, f.descripcion), '[]'::jsonb)
                             FROM filas f WHERE f.id_usuario = x.id_usuario AND f.estado_wf = CASE x.estado WHEN 'ACTIVO' THEN 'ACTIVO' ELSE f.estado_wf END),
               -- Nombre y celular se cambian aquí sólo si la persona no tiene acceso a otra parroquia ni a la empresa.
               'datos_editables', NOT x.titular AND NOT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario o WHERE o.id_usuario = x.id_usuario
                                                                  AND o.id_parroquia IS DISTINCT FROM workflow.f_ctx_parroquia()),
               'acciones', CASE WHEN x.titular THEN '[]'::jsonb ELSE
                 (SELECT COALESCE(jsonb_agg(to_jsonb(a) ORDER BY a.orden), '[]'::jsonb) FROM workflow.f_acciones_disponibles('USUARIOS_PARROQUIA', x.estado) a) END)
             ORDER BY NOT x.titular, x.estado, x.orden, u.apellidos, u.nombres), '[]'::jsonb)
        FROM personas x JOIN workflow.wf_usuario u ON u.id_usuario = x.id_usuario
        JOIN workflow.wf_estados e ON e.tabla = 'USUARIOS_PARROQUIA' AND e.estado = x.estado
    $$;

    -- Usuario de la parroquia: agregar (con uno o varios perfiles), editar, retirar o reactivar el acceso.
    CREATE OR REPLACE PROCEDURE workflow.p_gestion_usuario_parroquia(IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
                                                                     INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      v_yo integer := workflow.f_ctx_usuario();
      v_id integer;
      v_estado varchar;
      v_sig varchar;
      v_titular boolean;
      v_perfiles varchar[];
      v_usr record;
      v_nuevo integer;
      s empresa.suscripciones%ROWTYPE;
      v_monto numeric;
      v_editables boolean;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;

      IF v_tr = 'ASIGNAR_USUARIO' THEN
        v_id := (SELECT u.id_usuario FROM workflow.wf_usuario u WHERE lower(u.correo) = lower(btrim(COALESCE(j ->> 'correo', ''))));
      ELSE
        v_id := COALESCE(NULLIF(j ->> 'id_usuario', '')::integer,
                         (SELECT pu.id_usuario FROM workflow.wf_perfiles_usuario pu WHERE pu.id_perfil_usuario = NULLIF(j ->> 'id_perfil_usuario', '')::integer AND pu.id_parroquia = v_p));
      END IF;
      SELECT CASE WHEN bool_or(pu.estado_wf = 'ACTIVO') THEN 'ACTIVO' WHEN count(*) > 0 THEN 'INACTIVO' END, COALESCE(bool_or(p.es_titular AND pu.estado_wf = 'ACTIVO'), false)
        INTO v_estado, v_titular
        FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil
       WHERE pu.id_usuario = v_id AND pu.id_parroquia = v_p;

      IF v_tr = 'ASIGNAR_USUARIO' AND v_estado IS NOT NULL THEN
        notificacion := 'Esa persona ya figura en Usuarios: use Editar para cambiar sus perfiles'; RETURN;
      END IF;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(v_estado, 'INICIAL'), v_tr, 'USUARIOS_PARROQUIA');
      IF v_sig IS NULL OR (v_estado IS NULL AND v_tr <> 'ASIGNAR_USUARIO') THEN ${DENEGADO} END IF;
      IF v_titular THEN
        notificacion := CASE WHEN parroquia.f_tipo_entidad(v_p) = 'MOVIMIENTO' THEN 'El responsable lo cambia la empresa, a pedido del movimiento'
                             ELSE 'El acceso del párroco cambia sólo por transferencia de la parroquia' END;
        RETURN;
      END IF;

      -- Perfiles elegidos (uno o varios; «perfil» se admite por compatibilidad).
      IF v_tr IN ('ASIGNAR_USUARIO', 'EDITAR_USUARIO') THEN
        IF jsonb_typeof(j -> 'perfiles') = 'array' THEN
          SELECT COALESCE(array_agg(DISTINCT y), '{}') INTO v_perfiles FROM jsonb_array_elements_text(j -> 'perfiles') y;
        ELSE
          v_perfiles := array_remove(ARRAY[NULLIF(j ->> 'perfil', '')], NULL);
        END IF;
        IF cardinality(v_perfiles) = 0 THEN notificacion := 'Elija al menos un perfil'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM unnest(v_perfiles) y WHERE y NOT IN (SELECT a.id FROM workflow.f_perfiles_asignables() a)) THEN
          notificacion := 'Elija perfiles de la lista'; RETURN;
        END IF;
      END IF;

      IF v_tr = 'ASIGNAR_USUARIO' THEN
        IF NOT parametricas.f_correo_valido(COALESCE(btrim(j ->> 'correo'), '')) THEN notificacion := 'Indique un correo válido'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'nombres', ''))) < 2 OR length(btrim(COALESCE(j ->> 'apellidos', ''))) < 2 THEN
          notificacion := 'Indique los nombres y apellidos'; RETURN;
        END IF;
        IF NULLIF(btrim(j ->> 'telefono'), '') IS NOT NULL AND NOT parametricas.f_telefono_valido(btrim(j ->> 'telefono')) THEN
          notificacion := 'El celular lleva 8 dígitos y no empieza en 0'; RETURN;
        END IF;
      END IF;

      -- Límite del plan al agregar, reactivar o dar un perfil a quien no contaba (transcriptor, participante). Sólo el párroco titular puede pasarlo, después de ver la mensualidad nueva.
      IF v_tr IN ('ASIGNAR_USUARIO', 'EDITAR_USUARIO', 'REACTIVAR_USUARIO') AND NOT empresa.f_usuario_cabe(v_p, v_id) THEN
        IF NOT workflow.f_tiene_rol('SUSCRIPCION_TITULAR') THEN notificacion := empresa.f_mensaje_limite(v_p, 'USUARIOS'); RETURN; END IF;
        SELECT * INTO s FROM empresa.suscripciones WHERE id_suscripcion = empresa.f_suscripcion_de(v_p) FOR UPDATE;
        IF NOT COALESCE((j ->> 'ampliar')::boolean, false) THEN
          v_monto := (empresa.f_cotizar_plan(s.cantidad_parroquias, s.cantidad_templos, s.cantidad_usuarios + 1, s.modulos) ->> 'mensual')::numeric;
          codigoresultado := -3;
          notificacion := format('Su plan permite %s %s y ya están en uso. Si continúa, el plan sube a %s usuarios y la mensualidad pasa de Bs %s a Bs %s desde el próximo período.',
                                 s.cantidad_usuarios, CASE WHEN s.cantidad_usuarios = 1 THEN 'usuario' ELSE 'usuarios' END, s.cantidad_usuarios + 1,
                                 to_char(s.monto_mensual, 'FM999G999G990D00'), to_char(v_monto, 'FM999G999G990D00'));
          RETURN;
        END IF;
        UPDATE empresa.suscripciones SET cantidad_usuarios = cantidad_usuarios + 1, transaccion = 'CAMBIAR_PLAN', id_modificado_por = v_yo, fecha_modificado = now()
         WHERE id_suscripcion = s.id_suscripcion;
        PERFORM empresa.f_recotizar(s.id_suscripcion);
      END IF;

      IF v_tr = 'ASIGNAR_USUARIO' THEN
        SELECT * INTO v_usr FROM workflow.f_asegurar_usuario(j || jsonb_build_object('correo', btrim(j ->> 'correo')));
        INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_parroquia, transaccion, id_creado_por)
        SELECT v_usr.id_usuario, y, v_p, v_tr, v_yo FROM unnest(v_perfiles) y;
        SELECT min(id_perfil_usuario) INTO datoadicional FROM workflow.wf_perfiles_usuario WHERE id_usuario = v_usr.id_usuario AND id_parroquia = v_p;
        codigoresultado := CASE WHEN v_usr.es_nuevo THEN 201 ELSE 200 END;
        notificacion := 'Usuario agregado'; correcto := true; RETURN;
      END IF;

      IF v_tr = 'EDITAR_USUARIO' THEN
        v_editables := NOT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario o WHERE o.id_usuario = v_id AND o.id_parroquia IS DISTINCT FROM v_p);
        IF v_editables AND j ? 'nombres' THEN
          IF length(btrim(COALESCE(j ->> 'nombres', ''))) < 2 OR length(btrim(COALESCE(j ->> 'apellidos', ''))) < 2 THEN
            notificacion := 'Indique los nombres y apellidos'; RETURN;
          END IF;
          IF NULLIF(btrim(j ->> 'telefono'), '') IS NOT NULL AND NOT parametricas.f_telefono_valido(btrim(j ->> 'telefono')) THEN
            notificacion := 'El celular lleva 8 dígitos y no empieza en 0'; RETURN;
          END IF;
          UPDATE workflow.wf_usuario SET nombres = btrim(j ->> 'nombres'), apellidos = btrim(j ->> 'apellidos'), telefono = NULLIF(btrim(j ->> 'telefono'), ''),
                 id_modificado_por = v_yo, fecha_modificado = now()
           WHERE id_usuario = v_id;
        END IF;
        -- Los perfiles que no se asignan desde aquí (transcriptor, equipo de viaje, participante) no se tocan.
        UPDATE workflow.wf_perfiles_usuario pu SET estado_wf = CASE WHEN pu.perfil = ANY (v_perfiles) THEN 'ACTIVO' ELSE 'INACTIVO' END,
               transaccion = v_tr, id_modificado_por = v_yo, fecha_modificado = now()
         WHERE pu.id_usuario = v_id AND pu.id_parroquia = v_p AND pu.perfil IN (SELECT p.perfil FROM workflow.f_perfiles_de_la_parroquia() p)
           AND pu.estado_wf IS DISTINCT FROM CASE WHEN pu.perfil = ANY (v_perfiles) THEN 'ACTIVO' ELSE 'INACTIVO' END;
        INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_parroquia, transaccion, id_creado_por)
        SELECT v_id, y, v_p, v_tr, v_yo FROM unnest(v_perfiles) y
         WHERE NOT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario pu WHERE pu.id_usuario = v_id AND pu.id_parroquia = v_p AND pu.perfil = y);
        datoadicional := v_id; correcto := true; codigoresultado := 200; notificacion := 'Usuario actualizado'; RETURN;
      END IF;

      -- Retirar o reactivar: todos sus perfiles aquí (al reactivar, sólo los de perfiles todavía activos).
      UPDATE workflow.wf_perfiles_usuario pu SET estado_wf = v_sig, transaccion = v_tr, id_modificado_por = v_yo, fecha_modificado = now()
       WHERE pu.id_usuario = v_id AND pu.id_parroquia = v_p AND pu.estado_wf <> v_sig
         AND (v_tr = 'RETIRAR_USUARIO' OR EXISTS (SELECT 1 FROM workflow.wf_perfiles p WHERE p.perfil = pu.perfil AND p.estado_wf = 'ACTIVO'));
      datoadicional := v_id; notificacion := 'Acceso actualizado'; correcto := true; codigoresultado := 200;
    END $$;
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

    DROP FUNCTION workflow.f_usuarios_parroquia();
    DROP PROCEDURE workflow.p_perfil_parroquia(text, boolean, text, integer, integer);
    DROP FUNCTION workflow.f_perfiles_parroquia();
    DROP FUNCTION workflow.f_rol_de_perfil(varchar, varchar);
    DROP FUNCTION workflow.f_roles_configurables();
    DROP FUNCTION workflow.f_perfiles_de_la_parroquia();
    DROP FUNCTION cobros.f_cobro_permitido(text, integer);
    DROP FUNCTION workflow.f_servicio_permitido(varchar, integer);

    DELETE FROM workflow.wf_roles_menu WHERE nro_menu = 219;
    DELETE FROM workflow.wf_menus WHERE nro_menu = 219;
    UPDATE workflow.wf_menus SET orden = orden - 1 WHERE nro_menu_padre = 200 AND nro_menu IN (13, 108);
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla = 'PERFILES_PARROQUIA' OR transaccion = 'EDITAR_USUARIO';
    DELETE FROM workflow.wf_transiciones WHERE tabla = 'PERFILES_PARROQUIA' OR transaccion = 'EDITAR_USUARIO';
    DELETE FROM workflow.wf_transacciones WHERE tabla = 'PERFILES_PARROQUIA' OR transaccion = 'EDITAR_USUARIO';
    UPDATE workflow.wf_transacciones SET orden = orden - 1 WHERE tabla = 'USUARIOS_PARROQUIA' AND transaccion <> 'ASIGNAR_USUARIO';
    DELETE FROM workflow.wf_estados WHERE tabla = 'PERFILES_PARROQUIA';
    DELETE FROM workflow.wf_tablas WHERE tabla = 'PERFILES_PARROQUIA';

    DROP TABLE workflow.wf_perfiles_servicios;
    -- Accesos y permisos de los perfiles propios de las parroquias.
    DELETE FROM workflow.wf_perfiles_usuario WHERE perfil IN (SELECT perfil FROM workflow.wf_perfiles WHERE id_parroquia IS NOT NULL);
    DELETE FROM workflow.wf_perfiles_roles_parroquia WHERE perfil IN (SELECT perfil FROM workflow.wf_perfiles WHERE id_parroquia IS NOT NULL) OR rol = 'PERFILES_PARROQUIA';
    DELETE FROM workflow.wf_perfiles_roles WHERE perfil IN (SELECT perfil FROM workflow.wf_perfiles WHERE id_parroquia IS NOT NULL) OR rol = 'PERFILES_PARROQUIA';
    DELETE FROM workflow.wf_perfiles WHERE id_parroquia IS NOT NULL;
    DELETE FROM workflow.wf_roles WHERE rol = 'PERFILES_PARROQUIA';
    ALTER TABLE workflow.wf_roles DROP COLUMN configurable_parroquia;
    ALTER TABLE workflow.wf_perfiles DROP COLUMN id_parroquia;
  `);
};
