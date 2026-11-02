// Fase 6 (parte 2): colaboradores externos, directorio de sacerdotes y estipendio del clero.
//
// Un colaborador externo sin cuenta se registra con nombre, celular y parroquia de origen; para una
// misa se le pide por WhatsApp con un mensaje editable y, si confirma (fuera del sistema), secretaría
// o el párroco lo marcan como confirmado. Un sacerdote con cuenta decide él mismo aparecer en el
// directorio; otra parroquia lo invita (con o sin misa) y la invitación le llega en el sistema y por
// correo. Al aceptarla queda como colaborador de esa parroquia, sin acceso a sus datos.
//
// El estipendio lo configura sólo el párroco: ninguno, por servicio (monto por misa y por sacramento),
// mensual o mixto. El sistema liquida el mes y el párroco registra los pagos, con líneas adicionales
// (transporte, refrigerio, alimentos). Nada se paga solo.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, misas, sacramentos, comun, parroquia, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const q = (v) => `'${String(v).replace(/'/g, "''")}'`;

const MENSAJE = 'Estimado P. {nombre}, tenemos una misa en la {parroquia} que atender pero los celebrantes propios están ocupados. '
  + 'Es el {fecha} a las {hora}, en {lugar}.{detalle} Favor confírmenos si podría celebrarla.';

const CONCEPTOS = [['ESTIPENDIO', 'Estipendio'], ['TRANSPORTE', 'Transporte'], ['REFRIGERIO', 'Refrigerio'], ['ALIMENTOS', 'Alimentos'], ['OTRO', 'Otro']];

const TABLAS = {
  SOLICITUDES_CELEBRANTE: [[['INICIAL', 'Inicio del registro', 'neutro'], ['PENDIENTE', 'Pendiente', 'alerta'], ['ACEPTADA', 'Aceptada', 'exito'],
    ['RECHAZADA', 'No puede', 'peligro'], ['CANCELADA', 'Cancelada', 'neutro']], [
    ['SOLICITAR_WHATSAPP', 'Pedir por WhatsApp', 'chat', [['INICIAL', 'PENDIENTE']], ['MISAS_GESTION']],
    ['INVITAR_SISTEMA', 'Invitar', 'mail', [['INICIAL', 'PENDIENTE']], ['MISAS_GESTION']],
    ['MARCAR_CONFIRMADA', 'Confirmó', 'task_alt', [['PENDIENTE', 'ACEPTADA']], ['MISAS_GESTION']],
    ['MARCAR_RECHAZADA', 'No puede', 'cancel', [['PENDIENTE', 'RECHAZADA']], ['MISAS_GESTION']],
    ['CANCELAR_SOLICITUD', 'Cancelar', 'block', [['PENDIENTE', 'CANCELADA']], ['MISAS_GESTION']],
  ]],
  ESTIPENDIOS_CLERO: [[['ACTIVO', 'Vigente', 'exito']], [
    ['EDITAR_ESTIPENDIO', 'Configurar estipendio', 'payments', [['ACTIVO', 'ACTIVO']], ['ESTIPENDIO_GESTION'], true],
  ]],
  PAGOS_CLERO: [[['INICIAL', 'Inicio del registro', 'neutro'], ['REGISTRADO', 'Registrado', 'exito'], ['ANULADO', 'Anulado', 'peligro']], [
    ['REGISTRAR_PAGO', 'Registrar pago', 'add', [['INICIAL', 'REGISTRADO']], ['ESTIPENDIO_GESTION'], true],
    ['ANULAR_PAGO', 'Anular', 'delete', [['REGISTRADO', 'ANULADO']], ['ESTIPENDIO_GESTION'], true],
  ]],
};

export const up = (pgm) => {
  pgm.sql(`
    ALTER TABLE parroquia.clero
      ADD COLUMN origen varchar(10) NOT NULL DEFAULT 'PROPIO' CHECK (origen IN ('PROPIO', 'EXTERNO')),
      ADD COLUMN parroquia_origen varchar(160),
      ADD COLUMN modalidad varchar(10) NOT NULL DEFAULT 'NINGUNO' CHECK (modalidad IN ('NINGUNO', 'SERVICIO', 'MENSUAL', 'MIXTO')),
      ADD COLUMN monto_mensual numeric(10, 2) CHECK (monto_mensual >= 0),
      ADD COLUMN monto_misa numeric(10, 2) CHECK (monto_misa >= 0),
      ADD COLUMN monto_sacramento numeric(10, 2) CHECK (monto_sacramento >= 0);

    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, tipo, ambito) VALUES
      ('CLERO_PAGO_DIAS_ATRAS', '60', 'Días hacia atrás que se admiten en la fecha de un pago al clero', 'ENTERO', 'PARROQUIA'),
      ('MISA_MENSAJE_INVITACION', ${q(MENSAJE)}, 'Mensaje para pedir a un sacerdote externo que celebre una misa. Use {nombre}, {parroquia}, {fecha}, {hora}, {lugar} y {detalle}', 'TEXTO', 'SISTEMA');
    INSERT INTO parametricas.par_clasificador (codigo, nombre, transaccion) VALUES ('CONCEPTO_PAGO_CLERO', 'Conceptos de pago al clero', 'CREAR_CLASIFICADOR');
  `);
  CONCEPTOS.forEach(([c, n], i) => pgm.sql(`INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, transaccion)
    SELECT id_clasificador, ${q(c)}, ${q(n)}, ${i + 1}, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = 'CONCEPTO_PAGO_CLERO' AND id_padre IS NULL;`));

  pgm.sql(String.raw`
    CREATE TABLE parroquia.directorio_clero (
      id_usuario integer PRIMARY KEY REFERENCES workflow.wf_usuario (id_usuario),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      nombres varchar(120) NOT NULL,
      apellidos varchar(120) NOT NULL,
      celular varchar(20),
      id_circunscripcion integer REFERENCES parametricas.par_eclesiastico (id_circunscripcion),
      parroquia_texto varchar(160),
      visible boolean NOT NULL DEFAULT false,
      fecha_modificado timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT ck_directorio_telefono CHECK (celular IS NULL OR parametricas.f_telefono_valido(celular))
    );

    CREATE TABLE parroquia.solicitudes_celebrante (
      id_solicitud integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      id_clero integer REFERENCES parroquia.clero (id_clero),
      id_usuario integer REFERENCES workflow.wf_usuario (id_usuario),
      id_misa integer REFERENCES misas.misas (id_misa),
      medio varchar(10) NOT NULL CHECK (medio IN ('WHATSAPP', 'SISTEMA')),
      mensaje text,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      id_respondido_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_respuesta timestamptz,
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      CHECK (id_clero IS NOT NULL OR id_usuario IS NOT NULL)
    );
    CREATE INDEX ix_solicitudes_usuario ON parroquia.solicitudes_celebrante (id_usuario, estado) WHERE id_usuario IS NOT NULL;

    CREATE TABLE parroquia.pagos_clero (
      id_pago integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      id_clero integer NOT NULL REFERENCES parroquia.clero (id_clero),
      periodo date NOT NULL CHECK (extract(day FROM periodo) = 1),
      fecha_pago date NOT NULL,
      total numeric(12, 2) NOT NULL CHECK (total > 0),
      observacion varchar(300),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz
    );
    CREATE TABLE parroquia.pagos_clero_lineas (
      id_linea integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_pago integer NOT NULL REFERENCES parroquia.pagos_clero (id_pago),
      concepto integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      monto numeric(12, 2) NOT NULL CHECK (monto > 0),
      detalle varchar(200)
    );
    REVOKE ALL ON parroquia.directorio_clero, parroquia.solicitudes_celebrante, parroquia.pagos_clero, parroquia.pagos_clero_lineas FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON parroquia.solicitudes_celebrante FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_solicitud');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON parroquia.pagos_clero FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_pago');

    -- ---------------------------------------------------------------- flujo y menús
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ('CLERO', 'POR_CONFIRMAR', 'Por confirmar', 'alerta', 3);
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES
      ('CLERO', 'CONFIRMAR_EXTERNO', 'Confirmar', 'task_alt', 10), ('CLERO', 'DESCARTAR_EXTERNO', 'Descartar', 'block', 11);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES
      ('CLERO', 'POR_CONFIRMAR', 'CONFIRMAR_EXTERNO', 'ACTIVO'), ('CLERO', 'POR_CONFIRMAR', 'DESCARTAR_EXTERNO', 'INACTIVO');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES
      ('MISAS_GESTION', 'CLERO', 'CONFIRMAR_EXTERNO'), ('MISAS_GESTION', 'CLERO', 'DESCARTAR_EXTERNO');
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES ('ESTIPENDIO_GESTION', 'MISAS', 'Configura el estipendio del clero y registra sus pagos');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol) VALUES ('PARROCO', 'ESTIPENDIO_GESTION');
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES
      ('SOLICITUDES_CELEBRANTE', 'MISAS', 'parroquia', 'solicitudes_celebrante', 'Pedidos a sacerdotes colaboradores'),
      ('ESTIPENDIOS_CLERO', 'MISAS', 'parroquia', 'clero', 'Estipendio del clero'),
      ('PAGOS_CLERO', 'MISAS', 'parroquia', 'pagos_clero', 'Pagos al clero');
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES
      (43, 'MISAS', NULL, 'Colaboraciones', '/colaboraciones', 'handshake', 23);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('AGENDA_CLERO', 43);

    -- ---------------------------------------------------------------- directorio y colaboraciones
    -- Un usuario puede tener ficha en el directorio si es clero (sacerdote, obispo o diácono) en alguna parroquia.
    CREATE FUNCTION parroquia.f_soy_clero() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT EXISTS (SELECT 1 FROM parroquia.clero c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo AND t.codigo IN ('SACERDOTE', 'OBISPO', 'DIACONO')
                      WHERE c.id_usuario = workflow.f_ctx_usuario() AND c.estado = 'ACTIVO')
    $$;

    CREATE FUNCTION parroquia.f_mi_ficha() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN parroquia.f_soy_clero() THEN COALESCE(
        (SELECT to_jsonb(d) - 'fecha_modificado' FROM parroquia.directorio_clero d WHERE d.id_usuario = workflow.f_ctx_usuario()),
        (SELECT jsonb_build_object('tipo', c.tipo, 'nombres', c.nombres, 'apellidos', c.apellidos, 'celular', c.celular, 'visible', false,
                                   'parroquia_texto', p.nombre, 'id_circunscripcion', p.id_circunscripcion)
           FROM parroquia.clero c JOIN parroquia.parroquias p ON p.id_parroquia = c.id_parroquia
          WHERE c.id_usuario = workflow.f_ctx_usuario() AND c.estado = 'ACTIVO' ORDER BY c.origen, c.id_clero LIMIT 1)) END
    $$;

    CREATE PROCEDURE parroquia.p_mi_ficha(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_cel text := NULLIF(btrim(j ->> 'celular'), '');
    BEGIN
      IF NOT parroquia.f_soy_clero() THEN notificacion := 'Sólo el clero registrado en una parroquia tiene ficha en el directorio'; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'nombres', ''))) < 2 OR length(btrim(COALESCE(j ->> 'apellidos', ''))) < 2 THEN notificacion := 'Indique nombres y apellidos'; RETURN; END IF;
      IF NOT EXISTS (SELECT 1 FROM parametricas.f_clasificador('TIPO_CLERO') c WHERE c.id = NULLIF(j ->> 'tipo', '')::integer AND c.codigo IN ('SACERDOTE', 'OBISPO', 'DIACONO')) THEN
        notificacion := 'Elija si es sacerdote, obispo o diácono'; RETURN;
      END IF;
      IF v_cel IS NOT NULL AND NOT parametricas.f_telefono_valido(v_cel) THEN notificacion := 'El celular debe tener 8 dígitos y no empezar con 0'; RETURN; END IF;
      IF COALESCE((j ->> 'visible')::boolean, false) AND v_cel IS NULL THEN notificacion := 'Para aparecer en el directorio indique su celular'; RETURN; END IF;
      INSERT INTO parroquia.directorio_clero (id_usuario, tipo, nombres, apellidos, celular, id_circunscripcion, parroquia_texto, visible, fecha_modificado)
      VALUES (workflow.f_ctx_usuario(), (j ->> 'tipo')::integer, btrim(j ->> 'nombres'), btrim(j ->> 'apellidos'), v_cel,
              NULLIF(j ->> 'id_circunscripcion', '')::integer, NULLIF(btrim(j ->> 'parroquia_texto'), ''), COALESCE((j ->> 'visible')::boolean, false), now())
      ON CONFLICT (id_usuario) DO UPDATE SET tipo = EXCLUDED.tipo, nombres = EXCLUDED.nombres, apellidos = EXCLUDED.apellidos, celular = EXCLUDED.celular,
             id_circunscripcion = EXCLUDED.id_circunscripcion, parroquia_texto = EXCLUDED.parroquia_texto, visible = EXCLUDED.visible, fecha_modificado = now();
      correcto := true; codigoresultado := 200; datoadicional := workflow.f_ctx_usuario();
      notificacion := CASE WHEN COALESCE((j ->> 'visible')::boolean, false) THEN 'Su ficha es visible en el directorio' ELSE 'Su ficha quedó oculta del directorio' END;
    END $procedure$;

    -- Directorio visible para quien programa misas: sin el propio usuario ni quienes ya colaboran en la parroquia.
    CREATE FUNCTION parroquia.f_buscar_directorio(p_texto text)
    RETURNS TABLE (id_usuario integer, nombre text, tipo_nombre varchar, celular varchar, jurisdiccion varchar, parroquia_texto varchar, invitado boolean)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT d.id_usuario, d.nombres || ' ' || d.apellidos, t.nombre, d.celular, e.nombre, d.parroquia_texto,
             EXISTS (SELECT 1 FROM parroquia.solicitudes_celebrante s WHERE s.id_usuario = d.id_usuario AND s.id_parroquia = workflow.f_ctx_parroquia() AND s.estado = 'PENDIENTE')
        FROM parroquia.directorio_clero d
        JOIN parametricas.par_clasificador t ON t.id_clasificador = d.tipo
        LEFT JOIN parametricas.par_eclesiastico e ON e.id_circunscripcion = d.id_circunscripcion
       WHERE d.visible AND d.id_usuario <> workflow.f_ctx_usuario() AND workflow.f_tiene_rol('MISAS_GESTION')
         AND NOT EXISTS (SELECT 1 FROM parroquia.clero c WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND c.id_usuario = d.id_usuario AND c.estado = 'ACTIVO')
         AND (COALESCE(btrim(p_texto), '') = '' OR extensiones.unaccent(lower(d.nombres || ' ' || d.apellidos || ' ' || COALESCE(d.parroquia_texto, ''))) LIKE '%' || extensiones.unaccent(lower(btrim(p_texto))) || '%')
       ORDER BY d.apellidos LIMIT 50
    $$;

    CREATE FUNCTION parroquia.f_mis_invitaciones()
    RETURNS TABLE (id_solicitud integer, parroquia varchar, mensaje text, fecha date, hora time, lugar text, fecha_creado timestamptz, estado varchar, estado_descripcion varchar, estado_tono varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT s.id_solicitud, p.nombre, s.mensaje, m.fecha, m.hora, CASE WHEN m.fuera_templo THEN m.direccion ELSE t.nombre END, s.fecha_creado, s.estado, e.descripcion, e.tono
        FROM parroquia.solicitudes_celebrante s
        JOIN parroquia.parroquias p ON p.id_parroquia = s.id_parroquia
        LEFT JOIN misas.misas m ON m.id_misa = s.id_misa
        LEFT JOIN parroquia.templos t ON t.id_templo = m.id_templo
        JOIN workflow.wf_estados e ON e.tabla = 'SOLICITUDES_CELEBRANTE' AND e.estado = s.estado
       WHERE s.id_usuario = workflow.f_ctx_usuario() AND s.medio = 'SISTEMA'
       ORDER BY s.estado <> 'PENDIENTE', s.fecha_creado DESC LIMIT 100
    $$;

    CREATE FUNCTION parroquia.f_mis_colaboraciones()
    RETURNS TABLE (id_parroquia integer, parroquia varchar, origen varchar, tipo_nombre varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT p.id_parroquia, p.nombre, c.origen, t.nombre FROM parroquia.clero c
        JOIN parroquia.parroquias p ON p.id_parroquia = c.id_parroquia
        JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
       WHERE c.id_usuario = workflow.f_ctx_usuario() AND c.estado = 'ACTIVO' ORDER BY c.origen DESC, p.nombre
    $$;

    CREATE FUNCTION parroquia.f_clero_origen()
    RETURNS TABLE (id_clero integer, origen varchar, parroquia_origen varchar)
    LANGUAGE sql STABLE AS $$
      SELECT c.id_clero, c.origen, c.parroquia_origen FROM parroquia.clero c WHERE c.id_parroquia = workflow.f_ctx_parroquia()
    $$;

    -- Datos para avisar por correo a quien se acaba de invitar.
    CREATE FUNCTION parroquia.f_aviso_invitacion(p_solicitud integer)
    RETURNS TABLE (correo text, nombre text, parroquia varchar, mensaje text, misa text)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT u.correo::text, d.nombres, p.nombre, s.mensaje,
             CASE WHEN m.id_misa IS NOT NULL THEN to_char(m.fecha, 'DD/MM/YYYY') || ' a las ' || to_char(m.hora, 'HH24:MI') || ', ' || COALESCE(m.direccion, t.nombre) END
        FROM parroquia.solicitudes_celebrante s
        JOIN workflow.wf_usuario u ON u.id_usuario = s.id_usuario
        JOIN parroquia.directorio_clero d ON d.id_usuario = s.id_usuario
        JOIN parroquia.parroquias p ON p.id_parroquia = s.id_parroquia
        LEFT JOIN misas.misas m ON m.id_misa = s.id_misa
        LEFT JOIN parroquia.templos t ON t.id_templo = m.id_templo
       WHERE s.id_solicitud = p_solicitud AND s.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('MISAS_GESTION')
    $$;

    -- Agenda en todas las parroquias donde el usuario es clero.
    CREATE FUNCTION misas.f_agenda_global(p_desde date, p_hasta date)
    RETURNS TABLE (tipo text, id integer, parroquia varchar, fecha date, hora time, duracion_min integer, titulo text, lugar text, intenciones bigint)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH yo AS (SELECT id_clero FROM parroquia.clero WHERE id_usuario = workflow.f_ctx_usuario() AND estado = 'ACTIVO')
      SELECT 'MISA', m.id_misa, p.nombre, m.fecha, m.hora, m.duracion_min, 'Misa ' || lower(tm.nombre) || COALESCE(' · ' || m.descripcion, ''),
             CASE WHEN m.fuera_templo THEN m.direccion || CASE WHEN m.recogen_celebrante THEN ' (lo recogen)' ELSE '' END ELSE t.nombre END,
             (SELECT count(*) FROM misas.intenciones i WHERE i.id_misa = m.id_misa AND i.estado = 'REGISTRADA')
        FROM misas.misas m JOIN parametricas.par_clasificador tm ON tm.id_clasificador = m.tipo_misa
        JOIN parroquia.parroquias p ON p.id_parroquia = m.id_parroquia
        LEFT JOIN parroquia.templos t ON t.id_templo = m.id_templo
       WHERE m.id_clero IN (SELECT id_clero FROM yo) AND m.estado <> 'CANCELADA' AND m.fecha BETWEEN p_desde AND p_hasta
      UNION ALL
      SELECT 'SACRAMENTO', s.id_sacramento, p.nombre, s.fecha_programada, s.hora, misas.f_parametro(s.id_parroquia, 'MISA_DURACION_MINUTOS'), c.nombre,
             COALESCE(s.direccion, s.lugar), NULL
        FROM sacramentos.sacramentos s JOIN parametricas.par_clasificador c ON c.id_clasificador = s.tipo
        JOIN parroquia.parroquias p ON p.id_parroquia = s.id_parroquia
       WHERE s.id_clero IN (SELECT id_clero FROM yo) AND s.estado = 'PROGRAMADO' AND s.fecha_programada BETWEEN p_desde AND p_hasta
      ORDER BY 4, 5 NULLS LAST
    $$;

    -- ---------------------------------------------------------------- pedidos de celebrante
    CREATE FUNCTION misas.f_mensaje_invitacion(p_misa integer, p_nombre text) RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT replace(replace(replace(replace(replace(replace(c.valor,
               '{nombre}', COALESCE(p_nombre, '')), '{parroquia}', pa.nombre),
               '{fecha}', to_char(m.fecha, 'DD/MM/YYYY')), '{hora}', to_char(m.hora, 'HH24:MI')),
               '{lugar}', CASE WHEN m.fuera_templo THEN m.direccion || CASE WHEN m.recogen_celebrante THEN ' (lo pasaremos a recoger)' ELSE '' END ELSE t.nombre END),
               '{detalle}', COALESCE(' Misa ' || lower(tm.nombre) || COALESCE(', ' || m.descripcion, '') ||
                 (SELECT CASE WHEN count(*) > 0 THEN format(', con %s %s', count(*), CASE WHEN count(*) = 1 THEN 'intención' ELSE 'intenciones' END) ELSE '' END
                    FROM misas.intenciones i WHERE i.id_misa = m.id_misa AND i.estado = 'REGISTRADA') || '.', ''))
        FROM misas.misas m
        JOIN parroquia.parroquias pa ON pa.id_parroquia = m.id_parroquia
        JOIN parametricas.par_clasificador tm ON tm.id_clasificador = m.tipo_misa
        LEFT JOIN parroquia.templos t ON t.id_templo = m.id_templo
        JOIN parametricas.par_configuracion c ON c.clave = 'MISA_MENSAJE_INVITACION'
       WHERE m.id_misa = p_misa AND m.id_parroquia = workflow.f_ctx_parroquia()
    $$;

    CREATE FUNCTION misas.f_solicitudes_misa(p_misa integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'solicitudes', COALESCE((SELECT jsonb_agg(jsonb_build_object('id_solicitud', s.id_solicitud, 'medio', s.medio,
            'nombre', COALESCE(c.nombres || ' ' || c.apellidos, d.nombres || ' ' || d.apellidos), 'celular', COALESCE(c.celular, d.celular),
            'estado', s.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono, 'fecha_creado', s.fecha_creado,
            'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('SOLICITUDES_CELEBRANTE', s.estado) a
                          WHERE s.medio = 'WHATSAPP' OR a.transaccion = 'CANCELAR_SOLICITUD')) ORDER BY s.fecha_creado DESC)
            FROM parroquia.solicitudes_celebrante s
            LEFT JOIN parroquia.clero c ON c.id_clero = s.id_clero
            LEFT JOIN parroquia.directorio_clero d ON d.id_usuario = s.id_usuario
            JOIN workflow.wf_estados e ON e.tabla = 'SOLICITUDES_CELEBRANTE' AND e.estado = s.estado
           WHERE s.id_misa = p_misa AND s.id_parroquia = workflow.f_ctx_parroquia()), '[]'::jsonb),
        'externos', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', c.id_clero, 'nombre', c.nombres || ' ' || c.apellidos,
            'descripcion', concat_ws(' · ', c.celular, c.parroquia_origen, CASE WHEN c.estado = 'POR_CONFIRMAR' THEN 'por confirmar' END), 'celular', c.celular) ORDER BY c.apellidos)
            FROM parroquia.clero c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo AND t.codigo IN ('SACERDOTE', 'OBISPO')
           WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND c.origen = 'EXTERNO' AND c.id_usuario IS NULL AND c.estado IN ('ACTIVO', 'POR_CONFIRMAR')), '[]'::jsonb))
       WHERE workflow.f_tiene_rol('MISAS_GESTION')
    $$;

    -- Asigna a quien aceptó como celebrante de la misa, si sigue programada y libre. Devuelve un aviso o NULL.
    CREATE FUNCTION misas.f_asignar_aceptado(p_misa integer, p_clero integer) RETURNS text
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      m misas.misas%ROWTYPE;
      v_choque text;
    BEGIN
      SELECT * INTO m FROM misas.misas WHERE id_misa = p_misa FOR UPDATE;
      IF m.id_misa IS NULL OR m.estado <> 'PROGRAMADA' OR m.fecha < current_date THEN RETURN 'La misa ya no está programada'; END IF;
      v_choque := misas.f_choque(m.id_parroquia, p_clero, NULL, m.fecha, m.hora, m.duracion_min, m.id_misa);
      IF v_choque IS NOT NULL THEN RETURN v_choque; END IF;
      UPDATE misas.misas SET id_clero = p_clero, transaccion = 'EDITAR_MISA', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_misa = m.id_misa;
      RETURN NULL;
    END $$;
    REVOKE ALL ON FUNCTION misas.f_asignar_aceptado(integer, integer) FROM PUBLIC, pc_app;

    CREATE PROCEDURE misas.p_gestion_solicitud(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      s parroquia.solicitudes_celebrante%ROWTYPE;
      m misas.misas%ROWTYPE;
      d parroquia.directorio_clero%ROWTYPE;
      v_sig varchar;
      v_clero integer := NULLIF(j ->> 'id_clero', '')::integer;
      v_aviso text;
      v_cel text := NULLIF(btrim(j ->> 'celular'), '');
    BEGIN
      SELECT * INTO s FROM parroquia.solicitudes_celebrante WHERE id_solicitud = NULLIF(j ->> 'id_solicitud', '')::integer FOR UPDATE;

      -- El sacerdote invitado responde desde su cuenta, en cualquier parroquia o fuera de ellas.
      IF v_tr IN ('ACEPTAR_INVITACION', 'RECHAZAR_INVITACION') THEN
        IF s.id_solicitud IS NULL OR s.id_usuario IS DISTINCT FROM workflow.f_ctx_usuario() OR s.medio <> 'SISTEMA' OR s.estado <> 'PENDIENTE' THEN
          notificacion := 'La invitación ya no está pendiente'; RETURN;
        END IF;
        IF v_tr = 'RECHAZAR_INVITACION' THEN
          UPDATE parroquia.solicitudes_celebrante SET estado = 'RECHAZADA', transaccion = v_tr, id_respondido_por = workflow.f_ctx_usuario(), fecha_respuesta = now() WHERE id_solicitud = s.id_solicitud;
          correcto := true; codigoresultado := 200; datoadicional := s.id_solicitud; notificacion := 'Invitación rechazada'; RETURN;
        END IF;
        SELECT * INTO d FROM parroquia.directorio_clero WHERE id_usuario = s.id_usuario;
        SELECT id_clero INTO v_clero FROM parroquia.clero WHERE id_parroquia = s.id_parroquia AND id_usuario = s.id_usuario ORDER BY estado = 'ACTIVO' DESC LIMIT 1;
        IF v_clero IS NULL THEN
          INSERT INTO parroquia.clero (id_parroquia, tipo, nombres, apellidos, celular, estado, transaccion, id_creado_por, id_usuario, origen, parroquia_origen)
          VALUES (s.id_parroquia, d.tipo, d.nombres, d.apellidos, d.celular, 'ACTIVO', 'ACEPTAR_INVITACION', workflow.f_ctx_usuario(), s.id_usuario, 'EXTERNO', d.parroquia_texto)
          RETURNING id_clero INTO v_clero;
        ELSE
          UPDATE parroquia.clero SET estado = 'ACTIVO', transaccion = 'ACEPTAR_INVITACION' WHERE id_clero = v_clero;
        END IF;
        IF s.id_misa IS NOT NULL THEN v_aviso := misas.f_asignar_aceptado(s.id_misa, v_clero); END IF;
        UPDATE parroquia.solicitudes_celebrante SET estado = 'ACEPTADA', transaccion = v_tr, id_clero = v_clero, id_respondido_por = workflow.f_ctx_usuario(), fecha_respuesta = now()
         WHERE id_solicitud = s.id_solicitud;
        correcto := true; codigoresultado := 200; datoadicional := s.id_solicitud;
        notificacion := CASE WHEN s.id_misa IS NULL THEN 'Ahora colabora con la parroquia'
                             WHEN v_aviso IS NULL THEN 'Invitación aceptada: quedó como celebrante de la misa'
                             ELSE 'Invitación aceptada, pero no se le asignó la misa: ' || v_aviso END;
        RETURN;
      END IF;

      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      IF s.id_solicitud IS NOT NULL AND s.id_parroquia <> v_p THEN ${DENEGADO} END IF;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(s.estado, 'INICIAL'), v_tr, 'SOLICITUDES_CELEBRANTE');
      IF v_sig IS NULL OR (s.id_solicitud IS NULL AND v_tr NOT IN ('SOLICITAR_WHATSAPP', 'INVITAR_SISTEMA')) THEN ${DENEGADO} END IF;

      IF v_tr IN ('SOLICITAR_WHATSAPP', 'INVITAR_SISTEMA') AND NULLIF(j ->> 'id_misa', '') IS NOT NULL THEN
        SELECT * INTO m FROM misas.misas WHERE id_misa = (j ->> 'id_misa')::integer AND id_parroquia = v_p;
        IF m.id_misa IS NULL OR m.estado <> 'PROGRAMADA' OR m.fecha < current_date THEN notificacion := 'La misa debe estar programada de hoy en adelante'; RETURN; END IF;
      END IF;

      IF v_tr = 'SOLICITAR_WHATSAPP' THEN
        IF m.id_misa IS NULL THEN notificacion := 'Elija la misa'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'mensaje', ''))) < 10 THEN notificacion := 'Escriba el mensaje'; RETURN; END IF;
        IF v_clero IS NULL THEN
          -- Colaborador nuevo: queda por confirmar hasta que responda.
          IF length(btrim(COALESCE(j ->> 'nombres', ''))) < 2 OR length(btrim(COALESCE(j ->> 'apellidos', ''))) < 2 THEN notificacion := 'Indique nombres y apellidos del sacerdote'; RETURN; END IF;
          IF v_cel IS NULL OR NOT parametricas.f_telefono_valido(v_cel) THEN notificacion := 'El celular debe tener 8 dígitos y no empezar con 0'; RETURN; END IF;
          INSERT INTO parroquia.clero (id_parroquia, tipo, nombres, apellidos, celular, estado, transaccion, id_creado_por, origen, parroquia_origen)
          VALUES (v_p, (SELECT id FROM parametricas.f_clasificador('TIPO_CLERO') WHERE codigo = 'SACERDOTE'), btrim(j ->> 'nombres'), btrim(j ->> 'apellidos'), v_cel,
                  'POR_CONFIRMAR', 'REGISTRAR_EXTERNO', workflow.f_ctx_usuario(), 'EXTERNO', NULLIF(btrim(j ->> 'parroquia_origen'), ''))
          RETURNING id_clero INTO v_clero;
        ELSIF NOT EXISTS (SELECT 1 FROM parroquia.clero WHERE id_clero = v_clero AND id_parroquia = v_p AND origen = 'EXTERNO' AND id_usuario IS NULL AND estado IN ('ACTIVO', 'POR_CONFIRMAR')) THEN
          notificacion := 'Elija un colaborador externo'; RETURN;
        END IF;
        INSERT INTO parroquia.solicitudes_celebrante (id_parroquia, id_clero, id_misa, medio, mensaje, estado, transaccion, id_creado_por)
        VALUES (v_p, v_clero, m.id_misa, 'WHATSAPP', btrim(j ->> 'mensaje'), v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING id_solicitud INTO datoadicional;
        correcto := true; codigoresultado := 200; notificacion := 'Pedido registrado: cuando responda, márquelo como confirmado'; RETURN;
      ELSIF v_tr = 'INVITAR_SISTEMA' THEN
        SELECT * INTO d FROM parroquia.directorio_clero WHERE id_usuario = NULLIF(j ->> 'id_usuario', '')::integer AND visible;
        IF d.id_usuario IS NULL THEN notificacion := 'Elija un sacerdote del directorio'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM parroquia.solicitudes_celebrante WHERE id_parroquia = v_p AND id_usuario = d.id_usuario AND estado = 'PENDIENTE'
                     AND id_misa IS NOT DISTINCT FROM m.id_misa) THEN
          notificacion := 'Ya tiene una invitación pendiente'; RETURN;
        END IF;
        INSERT INTO parroquia.solicitudes_celebrante (id_parroquia, id_usuario, id_misa, medio, mensaje, estado, transaccion, id_creado_por)
        VALUES (v_p, d.id_usuario, m.id_misa, 'SISTEMA', NULLIF(btrim(j ->> 'mensaje'), ''), v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING id_solicitud INTO datoadicional;
        -- 201 indica al servidor que avise por correo.
        correcto := true; codigoresultado := 201; notificacion := 'Invitación enviada; también le llega por correo'; RETURN;
      END IF;

      -- Respuestas que registra la parroquia: sólo para pedidos por WhatsApp (o cancelar los propios).
      IF v_tr IN ('MARCAR_CONFIRMADA', 'MARCAR_RECHAZADA') AND s.medio <> 'WHATSAPP' THEN
        notificacion := 'Esta invitación la responde el propio sacerdote en el sistema'; RETURN;
      END IF;
      IF v_tr = 'MARCAR_CONFIRMADA' THEN
        UPDATE parroquia.clero SET estado = 'ACTIVO', transaccion = 'CONFIRMAR_EXTERNO' WHERE id_clero = s.id_clero AND estado = 'POR_CONFIRMAR';
        IF s.id_misa IS NOT NULL THEN v_aviso := misas.f_asignar_aceptado(s.id_misa, s.id_clero); END IF;
      END IF;
      UPDATE parroquia.solicitudes_celebrante SET estado = v_sig, transaccion = v_tr, id_respondido_por = workflow.f_ctx_usuario(), fecha_respuesta = now() WHERE id_solicitud = s.id_solicitud;
      correcto := true; codigoresultado := 200; datoadicional := s.id_solicitud;
      notificacion := CASE v_tr WHEN 'MARCAR_CONFIRMADA' THEN COALESCE('Confirmado, pero no se le asignó la misa: ' || v_aviso, 'Confirmado: quedó como celebrante y en la lista de colaboradores')
                                WHEN 'MARCAR_RECHAZADA' THEN 'Registrado: no puede celebrarla' ELSE 'Pedido cancelado' END;
    END $procedure$;

    -- ---------------------------------------------------------------- estipendio y pagos
    CREATE FUNCTION parroquia.f_puede_estipendio() RETURNS boolean
    LANGUAGE sql STABLE AS $$
      SELECT workflow.f_obtener_siguiente_estado('ACTIVO', 'EDITAR_ESTIPENDIO', 'ESTIPENDIOS_CLERO') IS NOT NULL
    $$;

    CREATE FUNCTION parroquia.f_liquidacion(p_clero integer, p_periodo date) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      c parroquia.clero%ROWTYPE;
      v_ini date := date_trunc('month', p_periodo)::date;
      v_fin date := (date_trunc('month', p_periodo) + interval '1 month - 1 day')::date;
      v_misas integer;
      v_sac integer;
      v_mensual numeric := 0;
      v_servicio numeric := 0;
      v_pagado numeric;
    BEGIN
      SELECT * INTO c FROM parroquia.clero WHERE id_clero = p_clero AND id_parroquia = workflow.f_ctx_parroquia();
      IF c.id_clero IS NULL OR NOT parroquia.f_puede_estipendio() THEN RETURN NULL; END IF;
      SELECT count(*) INTO v_misas FROM misas.misas WHERE id_clero = c.id_clero AND estado = 'CELEBRADA' AND fecha BETWEEN v_ini AND v_fin;
      SELECT count(*) INTO v_sac FROM sacramentos.sacramentos WHERE id_clero = c.id_clero AND estado IN ('CELEBRADO', 'REGISTRADO') AND fecha_celebracion BETWEEN v_ini AND v_fin;
      IF c.modalidad IN ('MENSUAL', 'MIXTO') THEN v_mensual := COALESCE(c.monto_mensual, 0); END IF;
      IF c.modalidad IN ('SERVICIO', 'MIXTO') THEN v_servicio := v_misas * COALESCE(c.monto_misa, 0) + v_sac * COALESCE(c.monto_sacramento, 0); END IF;
      SELECT COALESCE(sum(l.monto), 0) INTO v_pagado FROM parroquia.pagos_clero p JOIN parroquia.pagos_clero_lineas l ON l.id_pago = p.id_pago
        JOIN parametricas.par_clasificador k ON k.id_clasificador = l.concepto AND k.codigo = 'ESTIPENDIO'
       WHERE p.id_clero = c.id_clero AND p.periodo = v_ini AND p.estado = 'REGISTRADO';
      RETURN jsonb_build_object('periodo', v_ini, 'modalidad', c.modalidad, 'misas', v_misas, 'sacramentos', v_sac, 'monto_mensual', v_mensual,
        'monto_servicios', v_servicio, 'total', v_mensual + v_servicio, 'pagado', v_pagado, 'saldo', GREATEST(v_mensual + v_servicio - v_pagado, 0));
    END $$;

    CREATE FUNCTION parroquia.f_detalle_clero(p_id integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('id', c.id_clero, 'nombre', c.nombres || ' ' || c.apellidos, 'tipo_nombre', t.nombre, 'celular', c.celular, 'origen', c.origen,
        'parroquia_origen', c.parroquia_origen, 'estado_descripcion', e.descripcion, 'puede_estipendio', parroquia.f_puede_estipendio(),
        'hoy', current_date, 'pago_minimo', current_date - misas.f_parametro(c.id_parroquia, 'CLERO_PAGO_DIAS_ATRAS'),
        'estipendio', CASE WHEN parroquia.f_puede_estipendio() THEN jsonb_build_object('modalidad', c.modalidad, 'monto_mensual', c.monto_mensual,
                        'monto_misa', c.monto_misa, 'monto_sacramento', c.monto_sacramento) END,
        'pagos', CASE WHEN parroquia.f_puede_estipendio() THEN COALESCE((SELECT jsonb_agg(jsonb_build_object('id_pago', p.id_pago, 'periodo', p.periodo, 'fecha_pago', p.fecha_pago,
            'total', p.total, 'observacion', p.observacion, 'motivo', p.motivo, 'estado', p.estado, 'estado_descripcion', ep.descripcion, 'estado_tono', ep.tono,
            'lineas', (SELECT jsonb_agg(jsonb_build_object('concepto', k.nombre, 'monto', l.monto, 'detalle', l.detalle) ORDER BY l.id_linea)
                         FROM parroquia.pagos_clero_lineas l JOIN parametricas.par_clasificador k ON k.id_clasificador = l.concepto WHERE l.id_pago = p.id_pago),
            'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('PAGOS_CLERO', p.estado) a))
            ORDER BY p.fecha_pago DESC, p.id_pago DESC)
            FROM parroquia.pagos_clero p JOIN workflow.wf_estados ep ON ep.tabla = 'PAGOS_CLERO' AND ep.estado = p.estado WHERE p.id_clero = c.id_clero), '[]'::jsonb) END)
        FROM parroquia.clero c
        JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
        JOIN workflow.wf_estados e ON e.tabla = 'CLERO' AND e.estado = c.estado
       WHERE c.id_clero = p_id AND c.id_parroquia = workflow.f_ctx_parroquia() AND (workflow.f_tiene_rol('MISAS_GESTION') OR parroquia.f_puede_estipendio())
    $$;

    -- Historial de celebraciones del clero en un rango.
    CREATE FUNCTION parroquia.f_servicios_clero(p_clero integer, p_desde date, p_hasta date)
    RETURNS TABLE (tipo text, id integer, fecha date, hora time, titulo text, estado varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT 'MISA', m.id_misa, m.fecha, m.hora, 'Misa ' || lower(tm.nombre) || COALESCE(' · ' || m.descripcion, ''), e.descripcion
        FROM misas.misas m JOIN parametricas.par_clasificador tm ON tm.id_clasificador = m.tipo_misa
        JOIN workflow.wf_estados e ON e.tabla = 'MISAS' AND e.estado = m.estado
       WHERE m.id_clero = p_clero AND m.id_parroquia = workflow.f_ctx_parroquia() AND m.estado <> 'CANCELADA' AND m.fecha BETWEEN p_desde AND p_hasta
         AND (workflow.f_tiene_rol('MISAS_GESTION') OR parroquia.f_puede_estipendio())
      UNION ALL
      SELECT 'SACRAMENTO', s.id_sacramento, COALESCE(s.fecha_celebracion, s.fecha_programada), s.hora, c.nombre, e.descripcion
        FROM sacramentos.sacramentos s JOIN parametricas.par_clasificador c ON c.id_clasificador = s.tipo
        JOIN workflow.wf_estados e ON e.tabla = 'SACRAMENTOS' AND e.estado = s.estado
       WHERE s.id_clero = p_clero AND s.id_parroquia = workflow.f_ctx_parroquia() AND s.estado IN ('PROGRAMADO', 'CELEBRADO', 'REGISTRADO')
         AND COALESCE(s.fecha_celebracion, s.fecha_programada) BETWEEN p_desde AND p_hasta
         AND (workflow.f_tiene_rol('MISAS_GESTION') OR parroquia.f_puede_estipendio())
      ORDER BY 3 DESC, 4 DESC NULLS LAST
    $$;

    CREATE PROCEDURE parroquia.p_gestion_estipendio(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_mod text := COALESCE(j ->> 'modalidad', 'NINGUNO');
      v_mes numeric := NULLIF(j ->> 'monto_mensual', '')::numeric;
      v_misa numeric := NULLIF(j ->> 'monto_misa', '')::numeric;
      v_sac numeric := NULLIF(j ->> 'monto_sacramento', '')::numeric;
    BEGIN
      IF NOT parroquia.f_puede_estipendio() OR j ->> 'transaccion' IS DISTINCT FROM 'EDITAR_ESTIPENDIO' THEN ${DENEGADO} END IF;
      IF v_mod NOT IN ('NINGUNO', 'SERVICIO', 'MENSUAL', 'MIXTO') THEN notificacion := 'Elija la modalidad'; RETURN; END IF;
      IF v_mod IN ('MENSUAL', 'MIXTO') AND (v_mes IS NULL OR v_mes <= 0) THEN notificacion := 'Indique el monto mensual'; RETURN; END IF;
      IF v_mod IN ('SERVICIO', 'MIXTO') AND COALESCE(v_misa, 0) <= 0 AND COALESCE(v_sac, 0) <= 0 THEN notificacion := 'Indique el monto por misa o por sacramento'; RETURN; END IF;
      IF least(v_mes, v_misa, v_sac) < 0 THEN notificacion := 'Los montos no pueden ser negativos'; RETURN; END IF;
      UPDATE parroquia.clero SET modalidad = v_mod,
             monto_mensual = CASE WHEN v_mod IN ('MENSUAL', 'MIXTO') THEN v_mes END,
             monto_misa = CASE WHEN v_mod IN ('SERVICIO', 'MIXTO') THEN v_misa END,
             monto_sacramento = CASE WHEN v_mod IN ('SERVICIO', 'MIXTO') THEN v_sac END,
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_clero = NULLIF(j ->> 'id_clero', '')::integer AND id_parroquia = workflow.f_ctx_parroquia();
      IF NOT FOUND THEN notificacion := 'El registro no existe'; RETURN; END IF;
      correcto := true; codigoresultado := 200; datoadicional := (j ->> 'id_clero')::integer; notificacion := 'Estipendio configurado';
    END $procedure$;

    CREATE PROCEDURE parroquia.p_gestion_pago_clero(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      p parroquia.pagos_clero%ROWTYPE;
      v_sig varchar;
      v_periodo date := date_trunc('month', NULLIF(j ->> 'periodo', '')::date)::date;
      v_fecha date := NULLIF(j ->> 'fecha_pago', '')::date;
      v_min date := current_date - misas.f_parametro(v_p, 'CLERO_PAGO_DIAS_ATRAS');
      v_total numeric := 0;
      x jsonb;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO p FROM parroquia.pagos_clero WHERE id_pago = NULLIF(j ->> 'id_pago', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(p.estado, 'INICIAL'), v_tr, 'PAGOS_CLERO');
      IF v_sig IS NULL OR (p.id_pago IS NULL AND v_tr <> 'REGISTRAR_PAGO') THEN ${DENEGADO} END IF;

      IF v_tr = 'ANULAR_PAGO' THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
        UPDATE parroquia.pagos_clero SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_pago = p.id_pago;
        correcto := true; codigoresultado := 200; datoadicional := p.id_pago; notificacion := 'Pago anulado'; RETURN;
      END IF;

      IF NOT EXISTS (SELECT 1 FROM parroquia.clero WHERE id_clero = NULLIF(j ->> 'id_clero', '')::integer AND id_parroquia = v_p) THEN notificacion := 'Elija a quién se paga'; RETURN; END IF;
      IF v_periodo IS NULL OR v_periodo > date_trunc('month', current_date) OR v_periodo < date_trunc('month', current_date) - interval '12 months' THEN
        notificacion := 'El mes liquidado debe ser el actual o uno de los 12 anteriores'; RETURN;
      END IF;
      IF v_fecha IS NULL OR v_fecha > current_date OR v_fecha < v_min THEN
        notificacion := format('La fecha del pago debe estar entre %s y hoy', to_char(v_min, 'DD/MM/YYYY')); RETURN;
      END IF;
      IF jsonb_array_length(COALESCE(j -> 'lineas', '[]'::jsonb)) = 0 THEN notificacion := 'Agregue al menos una línea al pago'; RETURN; END IF;
      FOR x IN SELECT * FROM jsonb_array_elements(j -> 'lineas') LOOP
        IF NOT EXISTS (SELECT 1 FROM parametricas.f_clasificador('CONCEPTO_PAGO_CLERO') c WHERE c.id = NULLIF(x ->> 'concepto', '')::integer) THEN notificacion := 'Elija el concepto de cada línea'; RETURN; END IF;
        IF NULLIF(x ->> 'monto', '') IS NULL OR (x ->> 'monto')::numeric <= 0 THEN notificacion := 'Cada línea debe tener un monto mayor a 0'; RETURN; END IF;
        v_total := v_total + round((x ->> 'monto')::numeric, 2);
      END LOOP;

      INSERT INTO parroquia.pagos_clero (id_parroquia, id_clero, periodo, fecha_pago, total, observacion, estado, transaccion, id_creado_por)
      VALUES (v_p, (j ->> 'id_clero')::integer, v_periodo, v_fecha, v_total, NULLIF(btrim(j ->> 'observacion'), ''), v_sig, v_tr, workflow.f_ctx_usuario())
      RETURNING * INTO p;
      INSERT INTO parroquia.pagos_clero_lineas (id_pago, concepto, monto, detalle)
      SELECT p.id_pago, (ln ->> 'concepto')::integer, round((ln ->> 'monto')::numeric, 2), NULLIF(btrim(ln ->> 'detalle'), '') FROM jsonb_array_elements(j -> 'lineas') ln;
      correcto := true; codigoresultado := 200; datoadicional := p.id_pago;
      notificacion := format('Pago registrado por Bs %s', to_char(v_total, 'FM999G999G990D00'));
    END $procedure$;
  `);

  for (const [tabla, [estados, transacciones]] of Object.entries(TABLAS)) {
    estados.forEach(([e, d, t], i) => pgm.sql(`INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES (${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i});`));
    transacciones.forEach(([tr, desc, icono, transiciones, roles, titular = false], i) => {
      pgm.sql(`INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden, solo_titular) VALUES (${q(tabla)}, ${q(tr)}, ${q(desc)}, ${q(icono)}, ${i + 1}, ${titular});`);
      for (const [a, b] of transiciones) pgm.sql(`INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES (${q(tabla)}, ${q(a)}, ${q(tr)}, ${q(b)});`);
      for (const r of roles) pgm.sql(`INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES (${q(r)}, ${q(tabla)}, ${q(tr)});`);
    });
  }
};

export const down = (pgm) => {
  pgm.sql(`
    DROP PROCEDURE parroquia.p_gestion_pago_clero(text, boolean, text, integer, integer), parroquia.p_gestion_estipendio(text, boolean, text, integer, integer),
      misas.p_gestion_solicitud(text, boolean, text, integer, integer), parroquia.p_mi_ficha(text, boolean, text, integer, integer);
    DROP FUNCTION parroquia.f_servicios_clero(integer, date, date), parroquia.f_detalle_clero(integer), parroquia.f_liquidacion(integer, date),
      parroquia.f_puede_estipendio(), misas.f_asignar_aceptado(integer, integer), misas.f_solicitudes_misa(integer), misas.f_mensaje_invitacion(integer, text),
      misas.f_agenda_global(date, date), parroquia.f_aviso_invitacion(integer), parroquia.f_clero_origen(), parroquia.f_mis_colaboraciones(), parroquia.f_mis_invitaciones(), parroquia.f_buscar_directorio(text),
      parroquia.f_mi_ficha(), parroquia.f_soy_clero();
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu = 43;
    DELETE FROM workflow.wf_menus WHERE nro_menu = 43;
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN ('SOLICITUDES_CELEBRANTE', 'ESTIPENDIOS_CLERO', 'PAGOS_CLERO')
       OR (tabla = 'CLERO' AND transaccion IN ('CONFIRMAR_EXTERNO', 'DESCARTAR_EXTERNO'));
    DELETE FROM workflow.wf_transiciones WHERE tabla IN ('SOLICITUDES_CELEBRANTE', 'ESTIPENDIOS_CLERO', 'PAGOS_CLERO')
       OR (tabla = 'CLERO' AND transaccion IN ('CONFIRMAR_EXTERNO', 'DESCARTAR_EXTERNO'));
    DELETE FROM workflow.wf_transacciones WHERE tabla IN ('SOLICITUDES_CELEBRANTE', 'ESTIPENDIOS_CLERO', 'PAGOS_CLERO')
       OR (tabla = 'CLERO' AND transaccion IN ('CONFIRMAR_EXTERNO', 'DESCARTAR_EXTERNO'));
    DELETE FROM workflow.wf_estados WHERE tabla IN ('SOLICITUDES_CELEBRANTE', 'ESTIPENDIOS_CLERO', 'PAGOS_CLERO') OR (tabla = 'CLERO' AND estado = 'POR_CONFIRMAR');
    DELETE FROM workflow.wf_tablas WHERE tabla IN ('SOLICITUDES_CELEBRANTE', 'ESTIPENDIOS_CLERO', 'PAGOS_CLERO');
    DELETE FROM workflow.wf_perfiles_roles WHERE rol = 'ESTIPENDIO_GESTION';
    DELETE FROM workflow.wf_roles WHERE rol = 'ESTIPENDIO_GESTION';
    DROP TABLE parroquia.pagos_clero_lineas, parroquia.pagos_clero, parroquia.solicitudes_celebrante, parroquia.directorio_clero;
    UPDATE parroquia.clero SET estado = 'INACTIVO' WHERE estado = 'POR_CONFIRMAR';
    ALTER TABLE parroquia.clero DROP COLUMN origen, DROP COLUMN parroquia_origen, DROP COLUMN modalidad, DROP COLUMN monto_mensual, DROP COLUMN monto_misa, DROP COLUMN monto_sacramento;
    DELETE FROM parametricas.par_clasificador WHERE id_padre IN (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo = 'CONCEPTO_PAGO_CLERO' AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo = 'CONCEPTO_PAGO_CLERO' AND id_padre IS NULL;
    DELETE FROM parroquia.parroquia_parametros WHERE clave = 'CLERO_PAGO_DIAS_ATRAS';
    DELETE FROM parametricas.par_configuracion WHERE clave IN ('CLERO_PAGO_DIAS_ATRAS', 'MISA_MENSAJE_INVITACION');
  `);
};
