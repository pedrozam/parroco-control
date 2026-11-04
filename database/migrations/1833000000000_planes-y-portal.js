// Planes por componentes, promociones, colaboradores y módulos del portal.
//
// El plan parte de una base (1 parroquia, 1 templo o capilla, 3 usuarios) y suma un precio por cada
// parroquia, templo y usuario extra y por cada módulo adicional. Reemplaza a los planes fijos. Todo se
// configura desde la administración, igual que los módulos que muestra el sitio y lo que cada uno permite.
//
// Una promoción da días o meses gratis en un país o una diócesis; si coinciden, gana la diócesis.
// Una solicitud guarda lo elegido y su precio; la suscripción lo aplicará al activarse.
//
// Comercializadores, transcriptores y profesionales se postulan desde el sitio con su currículum y la
// empresa los acepta. El archivo es privado: sólo lo descarga la administración.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, parametricas, workflow`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const q = (v) => `'${String(v).replace(/'/g, "''")}'`;

// título actual (o nuevo), código, imagen, en la base, precio, estado, orden, funciones
const MODULOS = [
  ['Usuarios y seguridad', 'SEGURIDAD', 'seguridad', true, 0, 'DISPONIBLE', 1, ['Perfiles y permisos por parroquia', 'Inicio con accesos según cada persona', 'Datos personales cifrados con clave propia de la parroquia', 'Registro de quién hizo cada acción']],
  ['Feligreses', 'FELIGRESES', 'feligreses', true, 0, 'DISPONIBLE', 2, ['Registro único de cada persona', 'Búsqueda por nombre aunque esté mal escrito', 'Aviso de posibles duplicados y fusión reversible', 'Compartido entre las parroquias del mismo párroco']],
  ['Sacramentos', 'SACRAMENTOS', 'sacramentos', true, 0, 'DISPONIBLE', 3, ['De la solicitud a la partida registrada', 'Libros, folios y numeración de partidas', 'Certificados con formulario del Arzobispado o formato propio', 'Editor visual de plantillas de certificado', 'Importación y exportación de libros en Excel']],
  ['Misas e intenciones', 'MISAS', 'misas', true, 0, 'DISPONIBLE', 4, ['Horarios que programan las misas solos', 'Intenciones con su ofrenda según aranceles', 'Colecta de cada misa', 'Sin choques de celebrante ni de templo', 'Lista de intenciones para imprimir o enviar por WhatsApp']],
  ['Clero', 'CLERO', 'clero', true, 0, 'DISPONIBLE', 5, ['Agenda de cada sacerdote y diácono', 'Colaboradores externos y directorio entre parroquias', 'Estipendio por servicio, mensual o mixto', 'Liquidación del mes e historial de pagos']],
  ['Contabilidad', 'CONTABILIDAD', 'contabilidad', true, 0, 'EN_DESARROLLO', 6, ['Cobros con recibo y talonarios', 'Arqueo diario de caja con reporte firmado', 'Ingresos, gastos y centros de costo', 'Cierre de mes y reportes en Excel y PDF', 'Reportes a la arquidiócesis']],
  ['Catequesis', 'CATEQUESIS', 'catequesis', false, 30, 'DISPONIBLE', 7, ['Cursos, grupos y sesiones semanales', 'Lista de asistencia desde el celular', 'Aprobación por porcentaje de asistencia', 'Aviso al programar un sacramento sin catequesis']],
  ['Comunión a domicilio', 'COMUNION', 'comunion', false, 30, 'DISPONIBLE', 8, ['Visitas únicas o semanales a enfermos', 'Listado semanal por ministro', 'Envío del listado por WhatsApp']],
  ['Grupos parroquiales', 'GRUPOS', 'grupos', false, 30, 'PLANIFICADO', 9, ['Coros, lectores, monitores y jóvenes', 'Miembros y responsables', 'Asignación a servicios litúrgicos']],
  ['Actividades y campañas', 'CAMPANAS', 'campanas', false, 30, 'PLANIFICADO', 10, ['Kermesses, rifas y obras con metas', 'Transparencia en el uso de los fondos', 'Venta de entradas']],
  ['Inmuebles y activos', 'INMUEBLES', 'inmuebles', false, 30, 'PLANIFICADO', 11, ['Templos, ambientes y vehículos', 'Estado y mejoras pendientes', 'Imágenes de cada bien']],
  ['Página web parroquial', 'WEB', 'web', false, 30, 'PLANIFICADO', 12, ['Horarios y avisos para los fieles', 'Solicitudes en línea', 'Donaciones por QR']],
];

const TIPOS_COLAB = [['COMERCIALIZADOR', 'Comercializador del sistema'], ['TRANSCRIPTOR', 'Transcriptor de libros'], ['PROFESIONAL', 'Profesional o negocio de servicios']];
const RUBROS = ['Catering', 'Arreglos de flores', 'Limpieza', 'Plomería', 'Diseño gráfico', 'Electricidad', 'Fotografía y video', 'Música'];

export const up = (pgm) => {
  pgm.sql(String.raw`
    ALTER TABLE parametricas.par_eclesiastico ADD COLUMN pais varchar(80);
    UPDATE parametricas.par_eclesiastico SET pais = 'Bolivia' WHERE es_raiz;

    -- ---------------------------------------------------------------- plan
    CREATE TABLE empresa.plan_base (
      id_plan_base integer PRIMARY KEY DEFAULT 1 CHECK (id_plan_base = 1),
      precio_mensual numeric(10, 2) NOT NULL CHECK (precio_mensual >= 0),
      meses_pagados_anual integer NOT NULL CHECK (meses_pagados_anual BETWEEN 1 AND 12),
      incluye_parroquias integer NOT NULL CHECK (incluye_parroquias >= 1),
      incluye_templos integer NOT NULL CHECK (incluye_templos >= 1),
      incluye_usuarios integer NOT NULL CHECK (incluye_usuarios >= 1),
      extra_parroquia numeric(10, 2) NOT NULL CHECK (extra_parroquia >= 0),
      extra_templo numeric(10, 2) NOT NULL CHECK (extra_templo >= 0),
      extra_usuario numeric(10, 2) NOT NULL CHECK (extra_usuario >= 0),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz
    );
    INSERT INTO empresa.plan_base (precio_mensual, meses_pagados_anual, incluye_parroquias, incluye_templos, incluye_usuarios, extra_parroquia, extra_templo, extra_usuario)
    VALUES (100, 10, 1, 1, 3, 80, 30, 10);
    UPDATE empresa.planes SET estado = 'INACTIVO' WHERE codigo IN ('INTERMEDIO', 'TOTAL');

    ALTER TABLE empresa.portal_modulos
      ADD COLUMN codigo varchar(30),
      ADD COLUMN incluido_base boolean NOT NULL DEFAULT false,
      ADD COLUMN precio_mensual numeric(10, 2) NOT NULL DEFAULT 0 CHECK (precio_mensual >= 0),
      ADD COLUMN visible boolean NOT NULL DEFAULT true;
    CREATE TABLE empresa.portal_modulo_funciones (
      id_funcion integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_portal_modulo integer NOT NULL REFERENCES empresa.portal_modulos (id_portal_modulo) ON DELETE CASCADE,
      texto varchar(200) NOT NULL,
      orden integer NOT NULL DEFAULT 0
    );
    CREATE INDEX ix_modulo_funciones ON empresa.portal_modulo_funciones (id_portal_modulo, orden);

    CREATE TABLE empresa.promociones (
      id_promocion integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      nombre varchar(120) NOT NULL,
      id_circunscripcion integer NOT NULL REFERENCES parametricas.par_eclesiastico (id_circunscripcion),
      cantidad integer NOT NULL CHECK (cantidad BETWEEN 1 AND 999),
      unidad varchar(10) NOT NULL CHECK (unidad IN ('DIAS', 'MESES')),
      vigente_desde date NOT NULL,
      vigente_hasta date,
      estado varchar(20) NOT NULL,
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      CHECK (vigente_hasta IS NULL OR vigente_hasta >= vigente_desde)
    );
    INSERT INTO empresa.promociones (nombre, id_circunscripcion, cantidad, unidad, vigente_desde, estado)
    SELECT 'Lanzamiento', id_circunscripcion, 2, 'MESES', current_date, 'ACTIVO' FROM parametricas.par_eclesiastico WHERE es_raiz;

    ALTER TABLE empresa.solicitudes_contacto
      ADD COLUMN id_circunscripcion integer REFERENCES parametricas.par_eclesiastico (id_circunscripcion),
      ADD COLUMN parroquias jsonb NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN templos integer,
      ADD COLUMN usuarios integer,
      ADD COLUMN modulos integer[] NOT NULL DEFAULT '{}',
      ADD COLUMN monto_mensual numeric(10, 2),
      ADD COLUMN id_promocion integer REFERENCES empresa.promociones (id_promocion);
    ALTER TABLE empresa.suscripciones
      ADD COLUMN cantidad_parroquias integer, ADD COLUMN cantidad_templos integer, ADD COLUMN cantidad_usuarios integer,
      ADD COLUMN modulos integer[] NOT NULL DEFAULT '{}', ADD COLUMN monto_mensual numeric(10, 2), ADD COLUMN fecha_fin_gratis date;

    -- ---------------------------------------------------------------- colaboradores
    INSERT INTO parametricas.par_clasificador (codigo, nombre, transaccion) VALUES
      ('TIPO_COLABORADOR', 'Tipos de colaborador', 'CREAR_CLASIFICADOR'), ('RUBRO_SERVICIO', 'Rubros de servicio', 'CREAR_CLASIFICADOR');

    CREATE TABLE empresa.colaboradores (
      id_colaborador integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      rubros integer[] NOT NULL DEFAULT '{}',
      nombres varchar(120) NOT NULL,
      apellidos varchar(120) NOT NULL,
      negocio varchar(160),
      correo varchar(200) NOT NULL,
      celular varchar(20) NOT NULL,
      id_territorio integer REFERENCES parametricas.par_territorial (id_parametro),
      descripcion varchar(1000),
      cv_archivo varchar(80),
      cv_token varchar(64),
      motivo varchar(300),
      ip varchar(60),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      fecha_registro timestamptz NOT NULL DEFAULT now(),
      id_atendido_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_atencion timestamptz,
      CONSTRAINT ck_colaborador_telefono CHECK (parametricas.f_telefono_valido(celular)),
      CONSTRAINT ck_colaborador_correo CHECK (parametricas.f_correo_valido(correo))
    );
    CREATE INDEX ix_colaboradores_estado ON empresa.colaboradores (estado, fecha_registro DESC);
    REVOKE ALL ON empresa.plan_base, empresa.portal_modulo_funciones, empresa.promociones, empresa.colaboradores FROM pc_app;
    GRANT SELECT ON empresa.promociones TO pc_app;
    CREATE TRIGGER tg_auditar AFTER UPDATE ON empresa.plan_base FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_plan_base');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON empresa.promociones FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_promocion');
    CREATE TRIGGER tg_auditar AFTER UPDATE ON empresa.colaboradores FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_colaborador');

    -- ---------------------------------------------------------------- flujo y menús
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES
      ('PLAN_COMERCIAL', 'EMPRESA', 'empresa', 'plan_base', 'Plan, módulos del portal y rubros'),
      ('PROMOCIONES', 'EMPRESA', 'empresa', 'promociones', 'Promociones de uso gratis'),
      ('COLABORADORES', 'EMPRESA', 'empresa', 'colaboradores', 'Colaboradores postulantes');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES
      ('PLAN_COMERCIAL', 'ACTIVO', 'Vigente', 'exito', 0),
      ('PROMOCIONES', 'INICIAL', 'Inicio del registro', 'neutro', 0), ('PROMOCIONES', 'ACTIVO', 'Activa', 'exito', 1), ('PROMOCIONES', 'INACTIVO', 'Inactiva', 'neutro', 2),
      ('COLABORADORES', 'POSTULADO', 'Por revisar', 'alerta', 0), ('COLABORADORES', 'ACEPTADO', 'Aceptado', 'exito', 1), ('COLABORADORES', 'RECHAZADO', 'Rechazado', 'peligro', 2);
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES
      ('PLAN_COMERCIAL', 'EDITAR_PLAN', 'Guardar plan', 'save', 1), ('PLAN_COMERCIAL', 'GESTIONAR_MODULO', 'Guardar módulo', 'save', 2), ('PLAN_COMERCIAL', 'GESTIONAR_RUBRO', 'Guardar rubro', 'save', 3),
      ('PROMOCIONES', 'CREAR_PROMOCION', 'Nueva promoción', 'add', 1), ('PROMOCIONES', 'INHABILITAR_PROMOCION', 'Inhabilitar', 'block', 2), ('PROMOCIONES', 'HABILITAR_PROMOCION', 'Habilitar', 'check_circle', 3),
      ('COLABORADORES', 'ACEPTAR_COLABORADOR', 'Aceptar', 'task_alt', 1), ('COLABORADORES', 'RECHAZAR_COLABORADOR', 'Rechazar', 'cancel', 2);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES
      ('PLAN_COMERCIAL', 'ACTIVO', 'EDITAR_PLAN', 'ACTIVO'), ('PLAN_COMERCIAL', 'ACTIVO', 'GESTIONAR_MODULO', 'ACTIVO'), ('PLAN_COMERCIAL', 'ACTIVO', 'GESTIONAR_RUBRO', 'ACTIVO'),
      ('PROMOCIONES', 'INICIAL', 'CREAR_PROMOCION', 'ACTIVO'), ('PROMOCIONES', 'ACTIVO', 'INHABILITAR_PROMOCION', 'INACTIVO'), ('PROMOCIONES', 'INACTIVO', 'HABILITAR_PROMOCION', 'ACTIVO'),
      ('COLABORADORES', 'POSTULADO', 'ACEPTAR_COLABORADOR', 'ACEPTADO'), ('COLABORADORES', 'POSTULADO', 'RECHAZAR_COLABORADOR', 'RECHAZADO'), ('COLABORADORES', 'RECHAZADO', 'ACEPTAR_COLABORADOR', 'ACEPTADO');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion)
    SELECT 'EMPRESA_ADMIN', tabla, transaccion FROM workflow.wf_transacciones WHERE tabla IN ('PLAN_COMERCIAL', 'PROMOCIONES', 'COLABORADORES');
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES
      (97, 'EMPRESA', 90, 'Planes y módulos', '/empresa/planes', 'sell', 5), (98, 'EMPRESA', 90, 'Colaboradores', '/empresa/colaboradores', 'handshake', 6);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('EMPRESA_ADMIN', 97), ('EMPRESA_ADMIN', 98);

    -- ---------------------------------------------------------------- funciones públicas
    CREATE FUNCTION empresa.f_portal_plan() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT to_jsonb(p) - 'id_plan_base' - 'id_modificado_por' - 'fecha_modificado' FROM empresa.plan_base p
    $$;

    CREATE FUNCTION empresa.f_portal_modulos(p_todos boolean DEFAULT false)
    RETURNS TABLE (id integer, codigo varchar, titulo varchar, descripcion text, icono varchar, imagen varchar, estado varchar, incluido_base boolean, precio_mensual numeric, visible boolean, orden integer, funciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT m.id_portal_modulo, m.codigo, m.titulo, m.descripcion, m.icono, m.imagen, m.estado, m.incluido_base, m.precio_mensual, m.visible, m.orden,
             COALESCE((SELECT jsonb_agg(f.texto ORDER BY f.orden, f.id_funcion) FROM empresa.portal_modulo_funciones f WHERE f.id_portal_modulo = m.id_portal_modulo), '[]'::jsonb)
        FROM empresa.portal_modulos m WHERE p_todos OR m.visible ORDER BY m.orden, m.id_portal_modulo
    $$;

    CREATE FUNCTION empresa.f_portal_paises()
    RETURNS TABLE (id integer, nombre varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT id_circunscripcion, pais FROM parametricas.par_eclesiastico WHERE es_raiz AND estado = 'ACTIVO' ORDER BY pais
    $$;

    -- Diócesis de un país, sin las vicarías.
    CREATE FUNCTION empresa.f_portal_diocesis(p_pais integer)
    RETURNS TABLE (id integer, nombre varchar, descripcion varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT e.id_circunscripcion, e.nombre, c.nombre FROM parametricas.par_eclesiastico e
        JOIN parametricas.par_clasificador c ON c.id_clasificador = e.tipo AND c.codigo <> 'VICARIA'
       WHERE e.id_padre = p_pais AND e.estado = 'ACTIVO' ORDER BY e.nombre
    $$;

    -- Promoción vigente: primero la de la diócesis, después la de su país.
    CREATE FUNCTION empresa.f_promocion_vigente(p_circunscripcion integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH RECURSIVE cadena AS (
        SELECT id_circunscripcion, id_padre, 0 AS nivel FROM parametricas.par_eclesiastico WHERE id_circunscripcion = p_circunscripcion
        UNION ALL
        SELECT e.id_circunscripcion, e.id_padre, c.nivel + 1 FROM parametricas.par_eclesiastico e JOIN cadena c ON e.id_circunscripcion = c.id_padre
      )
      SELECT jsonb_build_object('id', p.id_promocion, 'nombre', p.nombre, 'cantidad', p.cantidad, 'unidad', p.unidad)
        FROM empresa.promociones p JOIN cadena c ON c.id_circunscripcion = p.id_circunscripcion
       WHERE p.estado = 'ACTIVO' AND current_date >= p.vigente_desde AND (p.vigente_hasta IS NULL OR current_date <= p.vigente_hasta)
       ORDER BY c.nivel, p.id_promocion DESC LIMIT 1
    $$;

    CREATE FUNCTION empresa.f_cotizar_plan(p_parroquias integer, p_templos integer, p_usuarios integer, p_modulos integer[]) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      b empresa.plan_base%ROWTYPE;
      v_par integer;
      v_tem integer;
      v_usu integer;
      v_mod numeric;
      v_total numeric;
    BEGIN
      SELECT * INTO b FROM empresa.plan_base;
      v_par := GREATEST(COALESCE(p_parroquias, b.incluye_parroquias) - b.incluye_parroquias, 0);
      v_tem := GREATEST(COALESCE(p_templos, b.incluye_templos) - b.incluye_templos, 0);
      v_usu := GREATEST(COALESCE(p_usuarios, b.incluye_usuarios) - b.incluye_usuarios, 0);
      SELECT COALESCE(sum(precio_mensual), 0) INTO v_mod FROM empresa.portal_modulos
       WHERE id_portal_modulo = ANY (COALESCE(p_modulos, '{}')) AND NOT incluido_base AND visible;
      v_total := b.precio_mensual + v_par * b.extra_parroquia + v_tem * b.extra_templo + v_usu * b.extra_usuario + v_mod;
      RETURN jsonb_build_object('base', b.precio_mensual, 'parroquias', v_par * b.extra_parroquia, 'templos', v_tem * b.extra_templo, 'usuarios', v_usu * b.extra_usuario,
        'modulos', v_mod, 'mensual', v_total, 'anual', v_total * b.meses_pagados_anual, 'ahorro_anual', v_total * (12 - b.meses_pagados_anual));
    END $$;

    CREATE FUNCTION empresa.f_portal_colaboradores() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'tipos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'codigo', c.codigo, 'nombre', c.nombre) ORDER BY c.orden), '[]'::jsonb) FROM parametricas.f_clasificador('TIPO_COLABORADOR') c),
        'rubros', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre) ORDER BY c.orden, c.nombre), '[]'::jsonb) FROM parametricas.f_clasificador('RUBRO_SERVICIO') c))
    $$;

    -- ---------------------------------------------------------------- registro público
    DROP PROCEDURE empresa.p_registrar_solicitud(text, boolean, text, integer, integer);
    CREATE PROCEDURE empresa.p_registrar_solicitud(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_circ integer := NULLIF(j ->> 'id_circunscripcion', '')::integer;
      v_templos integer := NULLIF(j ->> 'templos', '')::integer;
      v_usuarios integer := NULLIF(j ->> 'usuarios', '')::integer;
      v_parroquias jsonb := COALESCE(j -> 'parroquias', '[]'::jsonb);
      v_modulos integer[];
      v_promo jsonb;
      v_par jsonb;
      v_nombres jsonb := '[]'::jsonb;
      v_nombre text;
    BEGIN
      IF length(btrim(COALESCE(j ->> 'nombre', ''))) NOT BETWEEN 3 AND 160 THEN notificacion := 'Indique su nombre'; RETURN; END IF;
      IF length(j ->> 'correo') > 200 OR NOT parametricas.f_correo_valido(COALESCE(j ->> 'correo', '')) THEN notificacion := 'Indique un correo válido'; RETURN; END IF;
      IF NULLIF(btrim(j ->> 'telefono'), '') IS NOT NULL AND NOT parametricas.f_telefono_valido(btrim(j ->> 'telefono')) THEN notificacion := 'El celular debe tener 8 dígitos y no empezar con 0'; RETURN; END IF;
      IF length(COALESCE(j ->> 'mensaje', '')) > 2000 THEN notificacion := 'El mensaje es demasiado largo'; RETURN; END IF;
      IF v_circ IS NULL OR NOT EXISTS (SELECT 1 FROM parametricas.par_eclesiastico e WHERE e.id_circunscripcion = v_circ AND NOT e.es_raiz AND e.estado = 'ACTIVO') THEN
        notificacion := 'Elija la diócesis'; RETURN;
      END IF;
      IF jsonb_typeof(v_parroquias) <> 'array' OR jsonb_array_length(v_parroquias) NOT BETWEEN 1 AND 50 THEN notificacion := 'Indique al menos una parroquia'; RETURN; END IF;
      -- Se guarda el nombre oficial si se eligió del directorio; si no, lo escrito, para que la empresa lo agregue.
      FOR v_par IN SELECT * FROM jsonb_array_elements(v_parroquias) LOOP
        v_nombre := NULL;
        IF NULLIF(v_par ->> 'id_sede', '') IS NOT NULL THEN
          SELECT s.nombre INTO v_nombre FROM parametricas.par_sedes s WHERE s.id_sede = (v_par ->> 'id_sede')::integer AND s.id_circunscripcion = v_circ;
          IF v_nombre IS NULL THEN notificacion := 'Esa parroquia no pertenece a la diócesis elegida'; RETURN; END IF;
        ELSE
          v_nombre := NULLIF(btrim(v_par ->> 'nombre'), '');
          IF v_nombre IS NULL OR length(v_nombre) NOT BETWEEN 3 AND 160 THEN notificacion := 'Indique el nombre de cada parroquia'; RETURN; END IF;
        END IF;
        v_nombres := v_nombres || jsonb_build_object('id_sede', NULLIF(v_par ->> 'id_sede', '')::integer, 'nombre', v_nombre);
      END LOOP;
      IF COALESCE(v_templos, 1) NOT BETWEEN 1 AND 500 OR COALESCE(v_usuarios, 1) NOT BETWEEN 1 AND 500 THEN notificacion := 'Revise la cantidad de templos y usuarios'; RETURN; END IF;
      SELECT array_agg(m.id_portal_modulo) INTO v_modulos FROM jsonb_array_elements_text(COALESCE(j -> 'modulos', '[]'::jsonb)) y(id)
        JOIN empresa.portal_modulos m ON m.id_portal_modulo = y.id::integer;
      v_promo := empresa.f_promocion_vigente(v_circ);
      INSERT INTO empresa.solicitudes_contacto (nombre, parroquia, correo, telefono, mensaje, ip, estado, transaccion, id_circunscripcion, parroquias, templos, usuarios, modulos, monto_mensual, id_promocion)
      VALUES (btrim(j ->> 'nombre'), left((SELECT string_agg(z ->> 'nombre', ', ') FROM jsonb_array_elements(v_nombres) z), 200), btrim(j ->> 'correo'), NULLIF(btrim(j ->> 'telefono'), ''),
              NULLIF(btrim(j ->> 'mensaje'), ''), left(j ->> 'ip', 60), 'NUEVA', 'REGISTRAR_SOLICITUD', v_circ, v_nombres, v_templos, v_usuarios, COALESCE(v_modulos, '{}'),
              (empresa.f_cotizar_plan(jsonb_array_length(v_nombres), v_templos, v_usuarios, v_modulos) ->> 'mensual')::numeric, (v_promo ->> 'id')::integer)
      RETURNING id_solicitud INTO datoadicional;
      correcto := true; codigoresultado := 200; notificacion := 'Recibimos su solicitud. Le escribiremos pronto.';
    END $procedure$;

    DROP FUNCTION empresa.f_listar_solicitudes();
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
    $$;

    CREATE PROCEDURE empresa.p_registrar_colaborador(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tipo record;
      v_rubros integer[];
      v_cel text := btrim(COALESCE(j ->> 'celular', ''));
    BEGIN
      SELECT c.id, c.codigo INTO v_tipo FROM parametricas.f_clasificador('TIPO_COLABORADOR') c WHERE c.id = NULLIF(j ->> 'tipo', '')::integer;
      IF v_tipo.id IS NULL THEN notificacion := 'Elija cómo quiere colaborar'; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'nombres', ''))) NOT BETWEEN 2 AND 120 OR length(btrim(COALESCE(j ->> 'apellidos', ''))) NOT BETWEEN 2 AND 120 THEN notificacion := 'Indique nombres y apellidos'; RETURN; END IF;
      IF length(j ->> 'correo') > 200 OR NOT parametricas.f_correo_valido(COALESCE(j ->> 'correo', '')) THEN notificacion := 'Indique un correo válido'; RETURN; END IF;
      IF NOT parametricas.f_telefono_valido(v_cel) THEN notificacion := 'El celular debe tener 8 dígitos y no empezar con 0'; RETURN; END IF;
      IF length(COALESCE(j ->> 'descripcion', '')) > 1000 OR length(COALESCE(j ->> 'negocio', '')) > 160 THEN notificacion := 'El contenido es demasiado largo'; RETURN; END IF;
      SELECT array_agg(c.id) INTO v_rubros FROM parametricas.f_clasificador('RUBRO_SERVICIO') c
       WHERE c.id IN (SELECT y::integer FROM jsonb_array_elements_text(COALESCE(j -> 'rubros', '[]'::jsonb)) y);
      IF v_tipo.codigo = 'PROFESIONAL' AND v_rubros IS NULL THEN notificacion := 'Elija al menos un rubro'; RETURN; END IF;
      IF NULLIF(j ->> 'id_territorio', '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM parametricas.par_territorial t WHERE t.id_parametro = (j ->> 'id_territorio')::integer) THEN
        notificacion := 'Elija su municipio'; RETURN;
      END IF;
      INSERT INTO empresa.colaboradores (tipo, rubros, nombres, apellidos, negocio, correo, celular, id_territorio, descripcion, cv_token, ip, estado, transaccion)
      VALUES (v_tipo.id, COALESCE(v_rubros, '{}'), btrim(j ->> 'nombres'), btrim(j ->> 'apellidos'), NULLIF(btrim(j ->> 'negocio'), ''), btrim(j ->> 'correo'), v_cel,
              NULLIF(j ->> 'id_territorio', '')::integer, NULLIF(btrim(j ->> 'descripcion'), ''), j ->> 'cv_token', left(j ->> 'ip', 60), 'POSTULADO', 'REGISTRAR_COLABORADOR')
      RETURNING id_colaborador INTO datoadicional;
      correcto := true; codigoresultado := 200; notificacion := 'Recibimos sus datos. Le avisaremos cuando los revisemos.';
    END $procedure$;

    -- Guarda el nombre del currículum una sola vez, con el token que recibió quien se postuló.
    CREATE FUNCTION empresa.f_asociar_cv(p_id integer, p_token varchar, p_archivo varchar) RETURNS boolean
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      UPDATE empresa.colaboradores SET cv_archivo = p_archivo, cv_token = NULL WHERE id_colaborador = p_id AND cv_token = p_token AND cv_archivo IS NULL;
      RETURN FOUND;
    END $$;

    -- ---------------------------------------------------------------- administración
    CREATE FUNCTION empresa.f_admin_planes() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('plan', empresa.f_portal_plan(), 'hoy', current_date,
        'modulos', (SELECT COALESCE(jsonb_agg(to_jsonb(m)), '[]'::jsonb) FROM empresa.f_portal_modulos(true) m),
        'promociones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p.id_promocion, 'nombre', p.nombre, 'alcance', COALESCE(e.pais, e.nombre), 'cantidad', p.cantidad, 'unidad', p.unidad,
            'vigente_desde', p.vigente_desde, 'vigente_hasta', p.vigente_hasta, 'estado', p.estado, 'estado_descripcion', d.descripcion, 'estado_tono', d.tono,
            'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('PROMOCIONES', p.estado) a)) ORDER BY p.estado, p.fecha_creado DESC), '[]'::jsonb)
            FROM empresa.promociones p JOIN parametricas.par_eclesiastico e ON e.id_circunscripcion = p.id_circunscripcion
            JOIN workflow.wf_estados d ON d.tabla = 'PROMOCIONES' AND d.estado = p.estado),
        'alcances', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', e.id_circunscripcion, 'nombre', COALESCE(e.pais, e.nombre), 'descripcion', CASE WHEN e.es_raiz THEN 'Todo el país' ELSE c.nombre END) ORDER BY NOT e.es_raiz, e.nombre), '[]'::jsonb)
            FROM parametricas.par_eclesiastico e JOIN parametricas.par_clasificador c ON c.id_clasificador = e.tipo AND c.codigo <> 'VICARIA' WHERE e.estado = 'ACTIVO'),
        'rubros', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre) ORDER BY c.orden, c.nombre), '[]'::jsonb) FROM parametricas.f_clasificador('RUBRO_SERVICIO') c))
       WHERE workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')
    $$;

    CREATE PROCEDURE empresa.p_gestion_plan(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      m empresa.portal_modulos%ROWTYPE;
      v_id integer := NULLIF(j ->> 'id', '')::integer;
      v_nombre text := NULLIF(btrim(j ->> 'nombre'), '');
      v_grupo integer;
      x text;
      v_n integer := 0;
    BEGIN
      IF NOT workflow.f_ctx_es_empresa() OR workflow.f_obtener_siguiente_estado('ACTIVO', v_tr, 'PLAN_COMERCIAL') IS NULL THEN ${DENEGADO} END IF;
      IF v_tr = 'EDITAR_PLAN' THEN
        IF (SELECT count(*) FROM unnest(ARRAY['precio_mensual', 'extra_parroquia', 'extra_templo', 'extra_usuario']) c WHERE COALESCE(j ->> c, '') !~ '^[0-9]{1,7}([.][0-9]{1,2})?$') > 0 THEN
          notificacion := 'Revise los precios'; RETURN;
        END IF;
        IF (SELECT count(*) FROM unnest(ARRAY['incluye_parroquias', 'incluye_templos', 'incluye_usuarios']) c WHERE COALESCE(j ->> c, '') !~ '^[1-9][0-9]{0,2}$') > 0 THEN
          notificacion := 'Lo incluido en la base debe ser al menos 1'; RETURN;
        END IF;
        IF COALESCE(j ->> 'meses_pagados_anual', '') !~ '^[0-9]{1,2}$' OR (j ->> 'meses_pagados_anual')::integer NOT BETWEEN 1 AND 12 THEN notificacion := 'Los meses que se pagan al año deben estar entre 1 y 12'; RETURN; END IF;
        UPDATE empresa.plan_base SET precio_mensual = (j ->> 'precio_mensual')::numeric, meses_pagados_anual = (j ->> 'meses_pagados_anual')::integer,
               incluye_parroquias = (j ->> 'incluye_parroquias')::integer, incluye_templos = (j ->> 'incluye_templos')::integer, incluye_usuarios = (j ->> 'incluye_usuarios')::integer,
               extra_parroquia = (j ->> 'extra_parroquia')::numeric, extra_templo = (j ->> 'extra_templo')::numeric, extra_usuario = (j ->> 'extra_usuario')::numeric,
               id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now();
        correcto := true; codigoresultado := 200; notificacion := 'Plan guardado'; RETURN;
      END IF;

      IF v_tr = 'GESTIONAR_RUBRO' THEN
        IF length(COALESCE(v_nombre, '')) NOT BETWEEN 3 AND 80 THEN notificacion := 'Indique el rubro'; RETURN; END IF;
        SELECT id_clasificador INTO v_grupo FROM parametricas.par_clasificador WHERE codigo = 'RUBRO_SERVICIO' AND id_padre IS NULL;
        INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, transaccion, id_creado_por)
        VALUES (v_grupo, upper(regexp_replace(extensiones.unaccent(v_nombre), '[^A-Za-z0-9]+', '_', 'g')), v_nombre, 100, 'CREAR_CLASIFICADOR', workflow.f_ctx_usuario())
        ON CONFLICT DO NOTHING RETURNING id_clasificador INTO datoadicional;
        IF datoadicional IS NULL THEN notificacion := 'Ese rubro ya existe'; RETURN; END IF;
        correcto := true; codigoresultado := 200; notificacion := 'Rubro agregado'; RETURN;
      END IF;

      -- Un módulo del sitio y lo que permite hacer.
      IF length(btrim(COALESCE(j ->> 'titulo', ''))) NOT BETWEEN 3 AND 80 OR length(btrim(COALESCE(j ->> 'descripcion', ''))) < 3 THEN notificacion := 'Indique título y descripción'; RETURN; END IF;
      IF COALESCE(j ->> 'estado', '') NOT IN ('DISPONIBLE', 'EN_DESARROLLO', 'PLANIFICADO') THEN notificacion := 'Elija el estado'; RETURN; END IF;
      IF COALESCE(j ->> 'imagen', '') !~ '^[a-z-]{1,40}$' THEN notificacion := 'Elija la imagen'; RETURN; END IF;
      IF COALESCE(j ->> 'precio_mensual', '0') !~ '^[0-9]{1,7}([.][0-9]{1,2})?$' THEN notificacion := 'Revise el precio'; RETURN; END IF;
      IF v_id IS NULL THEN
        INSERT INTO empresa.portal_modulos (titulo, descripcion, icono, imagen, estado, orden, incluido_base, precio_mensual, visible)
        VALUES (btrim(j ->> 'titulo'), btrim(j ->> 'descripcion'), 'extension', j ->> 'imagen', j ->> 'estado', COALESCE((SELECT max(orden) + 1 FROM empresa.portal_modulos), 1),
                COALESCE((j ->> 'incluido_base')::boolean, false), COALESCE(NULLIF(j ->> 'precio_mensual', '')::numeric, 0), COALESCE((j ->> 'visible')::boolean, true))
        RETURNING * INTO m;
      ELSE
        UPDATE empresa.portal_modulos SET titulo = btrim(j ->> 'titulo'), descripcion = btrim(j ->> 'descripcion'), imagen = j ->> 'imagen', estado = j ->> 'estado',
               incluido_base = COALESCE((j ->> 'incluido_base')::boolean, false), precio_mensual = COALESCE(NULLIF(j ->> 'precio_mensual', '')::numeric, 0), visible = COALESCE((j ->> 'visible')::boolean, true)
         WHERE id_portal_modulo = v_id RETURNING * INTO m;
        IF m.id_portal_modulo IS NULL THEN notificacion := 'El módulo no existe'; RETURN; END IF;
      END IF;
      DELETE FROM empresa.portal_modulo_funciones WHERE id_portal_modulo = m.id_portal_modulo;
      FOR x IN SELECT btrim(y) FROM jsonb_array_elements_text(COALESCE(j -> 'funciones', '[]'::jsonb)) y WHERE btrim(y) <> '' LOOP
        v_n := v_n + 1;
        INSERT INTO empresa.portal_modulo_funciones (id_portal_modulo, texto, orden) VALUES (m.id_portal_modulo, left(x, 200), v_n);
      END LOOP;
      datoadicional := m.id_portal_modulo; correcto := true; codigoresultado := 200; notificacion := 'Módulo guardado';
    EXCEPTION WHEN unique_violation THEN
      correcto := false; notificacion := 'Ya existe un módulo con ese título';
    END $procedure$;

    CREATE PROCEDURE empresa.p_gestion_promocion(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      p empresa.promociones%ROWTYPE;
      v_sig varchar;
      v_desde date := NULLIF(j ->> 'vigente_desde', '')::date;
      v_hasta date := NULLIF(j ->> 'vigente_hasta', '')::date;
    BEGIN
      IF NOT workflow.f_ctx_es_empresa() THEN ${DENEGADO} END IF;
      SELECT * INTO p FROM empresa.promociones WHERE id_promocion = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(p.estado, 'INICIAL'), v_tr, 'PROMOCIONES');
      IF v_sig IS NULL OR (p.id_promocion IS NULL AND v_tr <> 'CREAR_PROMOCION') THEN ${DENEGADO} END IF;
      IF v_tr = 'CREAR_PROMOCION' THEN
        IF length(btrim(COALESCE(j ->> 'nombre', ''))) < 3 THEN notificacion := 'Indique un nombre'; RETURN; END IF;
        IF NOT EXISTS (SELECT 1 FROM parametricas.par_eclesiastico e JOIN parametricas.par_clasificador c ON c.id_clasificador = e.tipo AND c.codigo <> 'VICARIA' WHERE e.id_circunscripcion = NULLIF(j ->> 'id_circunscripcion', '')::integer) THEN
          notificacion := 'Elija el país o la diócesis'; RETURN;
        END IF;
        IF COALESCE(j ->> 'unidad', '') NOT IN ('DIAS', 'MESES') THEN notificacion := 'Elija días o meses'; RETURN; END IF;
        IF COALESCE(j ->> 'cantidad', '') !~ '^[1-9][0-9]{0,2}$' THEN notificacion := 'La cantidad debe estar entre 1 y 999'; RETURN; END IF;
        IF v_desde IS NULL OR v_desde < current_date THEN notificacion := 'El inicio debe ser de hoy en adelante'; RETURN; END IF;
        IF v_hasta IS NOT NULL AND v_hasta < v_desde THEN notificacion := 'El fin no puede ser anterior al inicio'; RETURN; END IF;
        INSERT INTO empresa.promociones (nombre, id_circunscripcion, cantidad, unidad, vigente_desde, vigente_hasta, estado, id_creado_por)
        VALUES (btrim(j ->> 'nombre'), (j ->> 'id_circunscripcion')::integer, (j ->> 'cantidad')::integer, j ->> 'unidad', v_desde, v_hasta, v_sig, workflow.f_ctx_usuario())
        RETURNING id_promocion INTO datoadicional;
        correcto := true; codigoresultado := 200; notificacion := 'Promoción creada'; RETURN;
      END IF;
      UPDATE empresa.promociones SET estado = v_sig WHERE id_promocion = p.id_promocion;
      datoadicional := p.id_promocion; correcto := true; codigoresultado := 200; notificacion := 'Promoción actualizada';
    END $procedure$;

    CREATE FUNCTION empresa.f_listar_colaboradores()
    RETURNS TABLE (id integer, tipo_codigo varchar, tipo_nombre varchar, rubros text, nombres varchar, apellidos varchar, negocio varchar, correo varchar, celular varchar, municipio text, descripcion varchar, tiene_cv boolean,
                   motivo varchar, fecha_registro timestamptz, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT k.id_colaborador, t.codigo, t.nombre,
             (SELECT string_agg(r.nombre, ', ' ORDER BY r.nombre) FROM parametricas.par_clasificador r WHERE r.id_clasificador = ANY (k.rubros)),
             k.nombres, k.apellidos, k.negocio, k.correo, k.celular, parametricas.f_territorio_etiqueta(k.id_territorio), k.descripcion, k.cv_archivo IS NOT NULL,
             k.motivo, k.fecha_registro, k.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('COLABORADORES', k.estado) a)
        FROM empresa.colaboradores k
        JOIN parametricas.par_clasificador t ON t.id_clasificador = k.tipo
        JOIN workflow.wf_estados e ON e.tabla = 'COLABORADORES' AND e.estado = k.estado
       WHERE workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')
       ORDER BY k.estado <> 'POSTULADO', k.fecha_registro DESC LIMIT 300
    $$;

    CREATE FUNCTION empresa.f_cv_colaborador(p_id integer) RETURNS varchar
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT cv_archivo FROM empresa.colaboradores WHERE id_colaborador = p_id AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')
    $$;

    CREATE PROCEDURE empresa.p_gestion_colaborador(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      k empresa.colaboradores%ROWTYPE;
      v_sig varchar;
    BEGIN
      IF NOT workflow.f_ctx_es_empresa() THEN ${DENEGADO} END IF;
      SELECT * INTO k FROM empresa.colaboradores WHERE id_colaborador = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(k.estado, v_tr, 'COLABORADORES');
      IF k.id_colaborador IS NULL OR v_sig IS NULL THEN ${DENEGADO} END IF;
      IF v_tr = 'RECHAZAR_COLABORADOR' AND length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
      UPDATE empresa.colaboradores SET estado = v_sig, transaccion = v_tr, motivo = CASE WHEN v_tr = 'RECHAZAR_COLABORADOR' THEN btrim(j ->> 'motivo') END,
             id_atendido_por = workflow.f_ctx_usuario(), fecha_atencion = now() WHERE id_colaborador = k.id_colaborador;
      datoadicional := k.id_colaborador; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'ACEPTAR_COLABORADOR' THEN 'Colaborador aceptado' ELSE 'Postulación rechazada' END;
    END $procedure$;

    CREATE FUNCTION empresa.f_contar_postulantes() RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT count(*)::integer FROM empresa.colaboradores WHERE estado = 'POSTULADO' $$;
    INSERT INTO workflow.wf_accesos_directos (modulo, titulo, descripcion, ruta, icono, funcion_contador, etiqueta_contador, orden)
    VALUES ('EMPRESA', 'Colaboradores', 'Postulaciones desde el sitio público', '/empresa/colaboradores', 'handshake', 'empresa.f_contar_postulantes', 'por revisar', 3),
           ('EMPRESA', 'Planes y módulos', 'Precios, promociones y lo que muestra el sitio', '/empresa/planes', 'sell', NULL, NULL, 4);
    INSERT INTO workflow.wf_roles_accesos (rol, id_acceso) SELECT 'EMPRESA_ADMIN', id_acceso FROM workflow.wf_accesos_directos WHERE ruta IN ('/empresa/colaboradores', '/empresa/planes');
  `);

  const CLAS = (grupo, codigo, nombre, orden) => `INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, transaccion)
    SELECT id_clasificador, ${q(codigo)}, ${q(nombre)}, ${orden}, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = ${q(grupo)} AND id_padre IS NULL;`;
  TIPOS_COLAB.forEach(([c, n], i) => pgm.sql(CLAS('TIPO_COLABORADOR', c, n, i + 1)));
  RUBROS.forEach((n, i) => pgm.sql(CLAS('RUBRO_SERVICIO', n.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]+/g, '_'), n, i + 1)));

  for (const [titulo, codigo, imagen, base, precio, estado, orden, funciones] of MODULOS) {
    pgm.sql(`INSERT INTO empresa.portal_modulos (titulo, descripcion, icono, imagen, estado, orden, codigo, incluido_base, precio_mensual)
      VALUES (${q(titulo)}, ${q(`Lo que permite ${titulo.toLowerCase()}.`)}, 'extension', ${q(imagen)}, ${q(estado)}, ${orden}, ${q(codigo)}, ${base}, ${precio})
      ON CONFLICT (titulo) DO UPDATE SET imagen = EXCLUDED.imagen, estado = EXCLUDED.estado, orden = EXCLUDED.orden, codigo = EXCLUDED.codigo, incluido_base = EXCLUDED.incluido_base, precio_mensual = EXCLUDED.precio_mensual;`);
    funciones.forEach((f, i) => pgm.sql(`INSERT INTO empresa.portal_modulo_funciones (id_portal_modulo, texto, orden)
      SELECT id_portal_modulo, ${q(f)}, ${i + 1} FROM empresa.portal_modulos WHERE titulo = ${q(titulo)};`));
  }
  pgm.sql(`
    UPDATE empresa.portal_modulos SET descripcion = 'Quién es quién en la parroquia, en un solo registro.' WHERE codigo = 'FELIGRESES';
    UPDATE empresa.portal_modulos SET descripcion = 'Cursos y grupos de preparación para los sacramentos.' WHERE codigo = 'CATEQUESIS';
    UPDATE empresa.portal_modulos SET descripcion = 'Visitas organizadas a los enfermos de la parroquia.' WHERE codigo = 'COMUNION';
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DELETE FROM workflow.wf_roles_accesos WHERE id_acceso IN (SELECT id_acceso FROM workflow.wf_accesos_directos WHERE ruta IN ('/empresa/colaboradores', '/empresa/planes'));
    DELETE FROM workflow.wf_accesos_directos WHERE ruta IN ('/empresa/colaboradores', '/empresa/planes');
    DROP FUNCTION empresa.f_contar_postulantes(), empresa.f_cv_colaborador(integer), empresa.f_listar_colaboradores(), empresa.f_admin_planes(), empresa.f_asociar_cv(integer, varchar),
      empresa.f_portal_colaboradores(), empresa.f_cotizar_plan(integer, integer, integer, integer[]), empresa.f_promocion_vigente(integer), empresa.f_portal_diocesis(integer),
      empresa.f_portal_paises(), empresa.f_portal_modulos(boolean), empresa.f_portal_plan();
  `.replace('empresa.f_asociar_cv(integer, varchar)', 'empresa.f_asociar_cv(integer, varchar, varchar)'));
  pgm.sql(`
    DROP PROCEDURE empresa.p_gestion_colaborador(text, boolean, text, integer, integer), empresa.p_gestion_promocion(text, boolean, text, integer, integer),
      empresa.p_gestion_plan(text, boolean, text, integer, integer), empresa.p_registrar_colaborador(text, boolean, text, integer, integer);
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu IN (97, 98);
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (97, 98);
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN ('PLAN_COMERCIAL', 'PROMOCIONES', 'COLABORADORES');
    DELETE FROM workflow.wf_transiciones WHERE tabla IN ('PLAN_COMERCIAL', 'PROMOCIONES', 'COLABORADORES');
    DELETE FROM workflow.wf_transacciones WHERE tabla IN ('PLAN_COMERCIAL', 'PROMOCIONES', 'COLABORADORES');
    DELETE FROM workflow.wf_estados WHERE tabla IN ('PLAN_COMERCIAL', 'PROMOCIONES', 'COLABORADORES');
    DELETE FROM workflow.wf_tablas WHERE tabla IN ('PLAN_COMERCIAL', 'PROMOCIONES', 'COLABORADORES');
    DROP TABLE empresa.colaboradores;
    DELETE FROM parametricas.par_clasificador WHERE id_padre IN (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo IN ('TIPO_COLABORADOR', 'RUBRO_SERVICIO') AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo IN ('TIPO_COLABORADOR', 'RUBRO_SERVICIO') AND id_padre IS NULL;
    ALTER TABLE empresa.suscripciones DROP COLUMN cantidad_parroquias, DROP COLUMN cantidad_templos, DROP COLUMN cantidad_usuarios, DROP COLUMN modulos, DROP COLUMN monto_mensual, DROP COLUMN fecha_fin_gratis;
    ALTER TABLE empresa.solicitudes_contacto DROP COLUMN id_circunscripcion, DROP COLUMN parroquias, DROP COLUMN templos, DROP COLUMN usuarios, DROP COLUMN modulos, DROP COLUMN monto_mensual, DROP COLUMN id_promocion;
    DROP TABLE empresa.promociones, empresa.portal_modulo_funciones, empresa.plan_base;
    DELETE FROM empresa.portal_modulos WHERE codigo IN ('FELIGRESES', 'CATEQUESIS', 'COMUNION');
    ALTER TABLE empresa.portal_modulos DROP COLUMN codigo, DROP COLUMN incluido_base, DROP COLUMN precio_mensual, DROP COLUMN visible;
    UPDATE empresa.planes SET estado = 'ACTIVO' WHERE codigo IN ('INTERMEDIO', 'TOTAL');
    ALTER TABLE parametricas.par_eclesiastico DROP COLUMN pais;
    DROP FUNCTION empresa.f_listar_solicitudes();
    DROP PROCEDURE empresa.p_registrar_solicitud(text, boolean, text, integer, integer);
    CREATE PROCEDURE empresa.p_registrar_solicitud(${SALIDA}
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, empresa AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_plan integer := NULLIF(j ->> 'id_plan', '')::integer;
    BEGIN
      IF length(btrim(COALESCE(j ->> 'nombre', ''))) NOT BETWEEN 3 AND 160 THEN notificacion := 'Indique su nombre'; RETURN; END IF;
      IF length(j ->> 'correo') > 200 OR COALESCE(j ->> 'correo', '') !~ '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$' THEN notificacion := 'Indique un correo válido'; RETURN; END IF;
      INSERT INTO empresa.solicitudes_contacto (nombre, parroquia, correo, telefono, id_plan, mensaje, ip, estado, transaccion)
      VALUES (btrim(j ->> 'nombre'), NULLIF(btrim(j ->> 'parroquia'), ''), btrim(j ->> 'correo'), NULLIF(btrim(j ->> 'telefono'), ''), v_plan,
              NULLIF(btrim(j ->> 'mensaje'), ''), left(j ->> 'ip', 60), 'NUEVA', 'REGISTRAR_SOLICITUD')
      RETURNING id_solicitud INTO datoadicional;
      correcto := true; codigoresultado := 200; notificacion := 'Recibimos su solicitud. Le escribiremos pronto.';
    END $procedure$;
    CREATE FUNCTION empresa.f_listar_solicitudes()
    RETURNS TABLE (id_solicitud integer, nombre varchar, parroquia varchar, correo varchar, telefono varchar, plan varchar, mensaje text,
                   fecha_solicitud timestamptz, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE AS $$
      SELECT s.id_solicitud, s.nombre, s.parroquia, s.correo, s.telefono, p.nombre, s.mensaje, s.fecha_solicitud, s.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('SOLICITUDES_CONTACTO', s.estado) a)
        FROM empresa.solicitudes_contacto s
        LEFT JOIN empresa.planes p ON p.id_plan = s.id_plan
        JOIN workflow.wf_estados e ON e.tabla = 'SOLICITUDES_CONTACTO' AND e.estado = s.estado
       ORDER BY s.fecha_solicitud DESC LIMIT 200
    $$;
  `);
};
