// Fase 6 (parte 1): templos, misas e intenciones.
//
// Un horario (domingos 8:00 en el templo principal) genera misas concretas desde hoy hasta N meses
// (MISA_PROGRAMACION_MESES); una tarea diaria extiende la ventana. También hay misas extraordinarias.
// Cada misa tiene su duración: el valor de MISA_DURACION_MINUTOS sólo se propone.
//
// Una misa es comunitaria (muchas intenciones, cada una con su ofrenda) o particular (un solicitante).
// La ofrenda se propone desde los aranceles según el tipo de intención y de misa; en la comunitaria se
// multiplica por la cantidad de nombres, con el tope del concepto que indique tope_concepto (en La Paz,
// "si supera 5 difuntos sólo se cobra Bs 100", que es la misa individual).
//
// No se puede asignar a un celebrante dos celebraciones superpuestas, ni dos misas a la vez en el mismo
// templo. Los nombres de las intenciones y del solicitante se guardan cifrados.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, misas, sacramentos, comun, parroquia, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const PGP = `cipher-algo=aes256, s2k-mode=1`;
const q = (v) => `'${String(v).replace(/'/g, "''")}'`;

const CLASIFICADORES = {
  TIPO_TEMPLO: ['Tipos de templo', [['TEMPLO', 'Templo', {}], ['CAPILLA', 'Capilla', {}]]],
  TIPO_MISA: ['Tipos de misa', [
    ['COMUNITARIA', 'Comunitaria', { varias_intenciones: true }],
    ['PARTICULAR', 'Particular', { varias_intenciones: false }],
  ]],
  // concepto_comunitaria y concepto_particular apuntan a CONCEPTO_ARANCEL.
  TIPO_INTENCION: ['Tipos de intención', [
    ['DIFUNTO', 'Difunto', { concepto_comunitaria: 'MISA_DIFUNTOS_COMUNITARIA', concepto_particular: 'MISA_DIFUNTOS_INDIVIDUAL' }],
    ['SALUD', 'Salud', { concepto_comunitaria: 'MISA_SALUD', concepto_particular: 'MISA_SALUD' }],
    ['ACCION_GRACIAS', 'Acción de gracias', { concepto_comunitaria: 'MISA_SALUD', concepto_particular: 'MISA_DEVOCION' }],
    ['CUMPLEANOS', 'Cumpleaños', { concepto_comunitaria: 'MISA_SALUD', concepto_particular: 'MISA_DEVOCION' }],
    ['ANIVERSARIO_BODAS', 'Aniversario de bodas', { concepto_comunitaria: 'MISA_SALUD', concepto_particular: 'MISA_ANIVERSARIO' }],
    ['CUERPO_PRESENTE', 'Cuerpo presente', { concepto_particular: 'MISA_CUERPO_PRESENTE' }],
    ['FIESTA', 'Fiesta o preste', { concepto_particular: 'MISA_FIESTA' }],
    ['OTRA', 'Otra petición', { concepto_comunitaria: 'MISA_SALUD', concepto_particular: 'MISA_DEVOCION' }],
  ]],
};

const TABLAS = {
  TEMPLOS: [[['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVO', 'Activo', 'exito'], ['INACTIVO', 'Inactivo', 'neutro']], [
    ['CREAR_TEMPLO', 'Agregar', 'add', [['INICIAL', 'ACTIVO']]],
    ['EDITAR_TEMPLO', 'Editar', 'edit', [['ACTIVO', 'ACTIVO']]],
    ['INHABILITAR_TEMPLO', 'Inhabilitar', 'block', [['ACTIVO', 'INACTIVO']]],
    ['HABILITAR_TEMPLO', 'Habilitar', 'check_circle', [['INACTIVO', 'ACTIVO']]],
  ]],
  HORARIOS_MISA: [[['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVO', 'Vigente', 'exito'], ['INACTIVO', 'Suspendido', 'neutro']], [
    ['CREAR_HORARIO', 'Nuevo horario', 'add', [['INICIAL', 'ACTIVO']]],
    ['EDITAR_HORARIO', 'Editar', 'edit', [['ACTIVO', 'ACTIVO']]],
    ['SUSPENDER_HORARIO', 'Suspender', 'pause_circle', [['ACTIVO', 'INACTIVO']]],
    ['REANUDAR_HORARIO', 'Reanudar', 'play_circle', [['INACTIVO', 'ACTIVO']]],
  ]],
  MISAS: [[['INICIAL', 'Inicio del registro', 'neutro'], ['PROGRAMADA', 'Programada', 'info'], ['CELEBRADA', 'Celebrada', 'exito'], ['CANCELADA', 'Cancelada', 'peligro']], [
    ['PROGRAMAR_MISA', 'Programar misa', 'add', [['INICIAL', 'PROGRAMADA']]],
    ['EDITAR_MISA', 'Guardar', 'edit', [['PROGRAMADA', 'PROGRAMADA']]],
    ['MARCAR_CELEBRADA', 'Marcar celebrada', 'task_alt', [['PROGRAMADA', 'CELEBRADA']]],
    ['REGISTRAR_COLECTA', 'Registrar colecta', 'savings', [['CELEBRADA', 'CELEBRADA']]],
    ['CANCELAR_MISA', 'Cancelar misa', 'event_busy', [['PROGRAMADA', 'CANCELADA']]],
  ]],
  INTENCIONES: [[['INICIAL', 'Inicio del registro', 'neutro'], ['REGISTRADA', 'Registrada', 'exito'], ['ANULADA', 'Anulada', 'peligro']], [
    ['REGISTRAR_INTENCION', 'Agregar intención', 'add', [['INICIAL', 'REGISTRADA']]],
    ['EDITAR_INTENCION', 'Editar', 'edit', [['REGISTRADA', 'REGISTRADA']]],
    ['ANULAR_INTENCION', 'Anular', 'delete', [['REGISTRADA', 'ANULADA']]],
  ]],
};

export const up = (pgm) => {
  pgm.sql(`
    CREATE SCHEMA misas;
    GRANT USAGE ON SCHEMA misas TO pc_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA misas GRANT EXECUTE ON FUNCTIONS TO pc_app;
    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, tipo, ambito) VALUES
      ('MISA_PROGRAMACION_MESES', '12', 'Meses hacia adelante en que se pueden programar misas', 'ENTERO', 'PARROQUIA'),
      ('MISA_DURACION_MINUTOS', '60', 'Duración que se propone para una misa o un sacramento, en minutos', 'ENTERO', 'PARROQUIA');
    UPDATE parametricas.par_clasificador h SET atributos = h.atributos || '{"tope_concepto": "MISA_DIFUNTOS_INDIVIDUAL"}'::jsonb
      FROM parametricas.par_clasificador g WHERE g.id_clasificador = h.id_padre AND g.codigo = 'CONCEPTO_ARANCEL' AND h.codigo = 'MISA_DIFUNTOS_COMUNITARIA';
    ALTER TABLE parroquia.clero ADD COLUMN id_usuario integer REFERENCES workflow.wf_usuario (id_usuario);
  `);
  for (const [grupo, [nombre, valores]] of Object.entries(CLASIFICADORES)) {
    pgm.sql(`INSERT INTO parametricas.par_clasificador (codigo, nombre, transaccion) VALUES (${q(grupo)}, ${q(nombre)}, 'CREAR_CLASIFICADOR');`);
    valores.forEach(([c, n, a], i) => pgm.sql(`INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, transaccion)
      SELECT id_clasificador, ${q(c)}, ${q(n)}, ${i + 1}, ${q(JSON.stringify(a))}::jsonb, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = ${q(grupo)} AND id_padre IS NULL;`));
  }

  pgm.sql(String.raw`
    CREATE TABLE parroquia.templos (
      id_templo integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      nombre varchar(160) NOT NULL,
      direccion varchar(300),
      mapa_url varchar(500),
      principal boolean NOT NULL DEFAULT false,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX ux_templo_principal ON parroquia.templos (id_parroquia) WHERE principal;
    ALTER TABLE parroquia.templos ENABLE ROW LEVEL SECURITY;
    CREATE POLICY p_lectura ON parroquia.templos FOR SELECT USING (id_parroquia = workflow.f_ctx_parroquia());
    GRANT SELECT ON parroquia.templos TO pc_app;

    CREATE TABLE misas.horarios (
      id_horario integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      dia_semana integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      hora time NOT NULL,
      duracion_min integer NOT NULL CHECK (duracion_min BETWEEN 10 AND 600),
      id_templo integer NOT NULL REFERENCES parroquia.templos (id_templo),
      tipo_misa integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      descripcion varchar(160),
      id_clero integer REFERENCES parroquia.clero (id_clero),
      vigente_desde date NOT NULL,
      vigente_hasta date,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      CHECK (vigente_hasta IS NULL OR vigente_hasta >= vigente_desde)
    );

    CREATE TABLE misas.misas (
      id_misa integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      id_horario integer REFERENCES misas.horarios (id_horario),
      tipo_misa integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      descripcion varchar(160),
      fecha date NOT NULL,
      hora time NOT NULL,
      duracion_min integer NOT NULL CHECK (duracion_min BETWEEN 10 AND 600),
      id_templo integer REFERENCES parroquia.templos (id_templo),
      fuera_templo boolean NOT NULL DEFAULT false,
      direccion varchar(300),
      mapa_url varchar(500),
      recogen_celebrante boolean NOT NULL DEFAULT false,
      id_clero integer REFERENCES parroquia.clero (id_clero),
      colecta numeric(12, 2) CHECK (colecta >= 0),
      notas varchar(500),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz,
      CHECK (fuera_templo OR id_templo IS NOT NULL)
    );
    CREATE UNIQUE INDEX ux_misa_horario_fecha ON misas.misas (id_horario, fecha) WHERE id_horario IS NOT NULL;
    CREATE INDEX ix_misas_parroquia_fecha ON misas.misas (id_parroquia, fecha);
    CREATE INDEX ix_misas_clero_fecha ON misas.misas (id_clero, fecha) WHERE id_clero IS NOT NULL;

    CREATE TABLE misas.intenciones (
      id_intencion integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_misa integer NOT NULL REFERENCES misas.misas (id_misa),
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      version_clave integer NOT NULL,
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      nombres_cif bytea NOT NULL,
      cantidad integer NOT NULL CHECK (cantidad BETWEEN 1 AND 100),
      solicitante_cif bytea,
      celular varchar(20),
      ofrenda numeric(10, 2) CHECK (ofrenda >= 0),
      pagado boolean NOT NULL DEFAULT false,
      recibo varchar(40),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz,
      CONSTRAINT ck_intencion_telefono CHECK (celular IS NULL OR parametricas.f_telefono_valido(celular))
    );
    CREATE INDEX ix_intenciones_misa ON misas.intenciones (id_misa);

    REVOKE ALL ON misas.horarios, misas.misas, misas.intenciones FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON parroquia.templos FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_templo');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON misas.horarios FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_horario');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON misas.misas FOR EACH ROW WHEN (pg_trigger_depth() = 0) EXECUTE FUNCTION workflow.f_auditar('id_misa');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON misas.intenciones FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_intencion');

    -- ---------------------------------------------------------------- permisos y menús
    INSERT INTO workflow.wf_modulos (modulo, nombre, descripcion, icono, orden) VALUES ('MISAS', 'Misas', 'Misas, intenciones y templos', 'church', 4);
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES
      ('MISAS_GESTION', 'MISAS', 'Programa misas, registra intenciones y colectas, y administra templos'),
      ('AGENDA_CLERO', 'MISAS', 'Ve su agenda de celebraciones');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol) VALUES
      ('PARROCO', 'MISAS_GESTION'), ('SECRETARIA', 'MISAS_GESTION'),
      ('PARROCO', 'AGENDA_CLERO'), ('VICARIO', 'AGENDA_CLERO'), ('DIACONO', 'AGENDA_CLERO');
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES
      ('TEMPLOS', 'MISAS', 'parroquia', 'templos', 'Templos y capillas'),
      ('HORARIOS_MISA', 'MISAS', 'misas', 'horarios', 'Horarios de misa'),
      ('MISAS', 'MISAS', 'misas', 'misas', 'Misas'),
      ('INTENCIONES', 'MISAS', 'misas', 'intenciones', 'Intenciones de misa');
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES
      (40, 'MISAS', NULL, 'Misas', '/misas', 'church', 20),
      (41, 'MISAS', NULL, 'Horarios de misa', '/misas/horarios', 'schedule', 21),
      (42, 'MISAS', NULL, 'Mi agenda', '/agenda', 'calendar_month', 22),
      (17, 'PARROQUIA', 10, 'Templos y capillas', '/parroquia/templos', 'location_city', 17);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('MISAS_GESTION', 40), ('MISAS_GESTION', 41), ('AGENDA_CLERO', 42), ('MISAS_GESTION', 17);

    -- ---------------------------------------------------------------- funciones
    CREATE FUNCTION misas.f_parametro(p_parroquia integer, p_clave varchar) RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE((SELECT valor FROM parroquia.parroquia_parametros WHERE id_parroquia = p_parroquia AND clave = p_clave),
                      (SELECT valor FROM parametricas.par_configuracion WHERE clave = p_clave))::integer
    $$;

    CREATE FUNCTION misas.f_fecha_maxima(p_parroquia integer) RETURNS date
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT (current_date + make_interval(months => misas.f_parametro(p_parroquia, 'MISA_PROGRAMACION_MESES')))::date
    $$;

    -- Choque de horario: devuelve el motivo o NULL. Considera misas y sacramentos programados del
    -- celebrante, y misas del mismo templo.
    CREATE FUNCTION misas.f_choque(p_parroquia integer, p_clero integer, p_templo integer, p_fecha date, p_hora time, p_duracion integer, p_excluir integer)
    RETURNS text
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_ini timestamp := p_fecha + p_hora;
      v_fin timestamp := p_fecha + p_hora + make_interval(mins => p_duracion);
      v_sac integer := misas.f_parametro(p_parroquia, 'MISA_DURACION_MINUTOS');
      r record;
    BEGIN
      IF p_clero IS NOT NULL THEN
        SELECT m.hora, t.nombre INTO r FROM misas.misas m LEFT JOIN parroquia.templos t ON t.id_templo = m.id_templo
         WHERE m.id_clero = p_clero AND m.estado IN ('PROGRAMADA', 'CELEBRADA') AND m.id_misa IS DISTINCT FROM p_excluir
           AND m.fecha BETWEEN p_fecha - 1 AND p_fecha + 1
           AND m.fecha + m.hora < v_fin AND m.fecha + m.hora + make_interval(mins => m.duracion_min) > v_ini LIMIT 1;
        IF FOUND THEN RETURN format('El celebrante ya tiene una misa a las %s%s', to_char(r.hora, 'HH24:MI'), COALESCE(' en ' || r.nombre, '')); END IF;
        SELECT s.hora, c.nombre INTO r FROM sacramentos.sacramentos s JOIN parametricas.par_clasificador c ON c.id_clasificador = s.tipo
         WHERE s.id_clero = p_clero AND s.estado = 'PROGRAMADO' AND s.fecha_programada = p_fecha AND s.hora IS NOT NULL
           AND s.fecha_programada + s.hora < v_fin AND s.fecha_programada + s.hora + make_interval(mins => v_sac) > v_ini LIMIT 1;
        IF FOUND THEN RETURN format('El celebrante tiene programado un %s a las %s', lower(r.nombre), to_char(r.hora, 'HH24:MI')); END IF;
      END IF;
      IF p_templo IS NOT NULL THEN
        SELECT m.hora INTO r FROM misas.misas m
         WHERE m.id_templo = p_templo AND m.estado IN ('PROGRAMADA', 'CELEBRADA') AND m.id_misa IS DISTINCT FROM p_excluir AND NOT m.fuera_templo
           AND m.fecha BETWEEN p_fecha - 1 AND p_fecha + 1
           AND m.fecha + m.hora < v_fin AND m.fecha + m.hora + make_interval(mins => m.duracion_min) > v_ini LIMIT 1;
        IF FOUND THEN RETURN format('El templo ya tiene una misa a las %s', to_char(r.hora, 'HH24:MI')); END IF;
      END IF;
      RETURN NULL;
    END $$;

    -- Celebrantes posibles: sacerdotes y obispos activos sin choque, primero quien menos celebra ese mes.
    CREATE FUNCTION misas.f_proponer_celebrante(p_fecha date, p_hora time, p_duracion integer, p_excluir integer DEFAULT NULL)
    RETURNS TABLE (id integer, nombre text, descripcion text)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.id_clero, c.nombres || ' ' || c.apellidos,
             (SELECT count(*) FROM misas.misas m WHERE m.id_clero = c.id_clero AND m.estado <> 'CANCELADA'
                AND date_trunc('month', m.fecha) = date_trunc('month', p_fecha))::text || ' misas en el mes'
        FROM parroquia.clero c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo AND t.codigo IN ('SACERDOTE', 'OBISPO')
       WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND c.estado = 'ACTIVO'
         AND misas.f_choque(c.id_parroquia, c.id_clero, NULL, p_fecha, p_hora, p_duracion, p_excluir) IS NULL
       ORDER BY (SELECT count(*) FROM misas.misas m WHERE m.id_clero = c.id_clero AND m.estado <> 'CANCELADA'
                   AND date_trunc('month', m.fecha) = date_trunc('month', p_fecha)), c.apellidos
    $$;

    -- Genera las misas de un horario que faltan entre hoy y la fecha máxima. Si el horario tiene
    -- celebrante y éste choca, la misa queda sin celebrante para asignarlo después.
    CREATE FUNCTION misas.f_generar_horario(p_horario integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      h misas.horarios%ROWTYPE;
      d date;
      v_n integer := 0;
      v_clero integer;
    BEGIN
      SELECT * INTO h FROM misas.horarios WHERE id_horario = p_horario AND estado = 'ACTIVO';
      IF NOT FOUND THEN RETURN 0; END IF;
      FOR d IN SELECT x::date FROM generate_series(GREATEST(h.vigente_desde, current_date),
                                                   LEAST(COALESCE(h.vigente_hasta, 'infinity'::date), misas.f_fecha_maxima(h.id_parroquia)), interval '1 day') x
                WHERE extract(isodow FROM x) = (SELECT (atributos ->> 'isodow')::integer FROM parametricas.par_clasificador WHERE id_clasificador = h.dia_semana) LOOP
        CONTINUE WHEN EXISTS (SELECT 1 FROM misas.misas WHERE id_horario = h.id_horario AND fecha = d);
        CONTINUE WHEN misas.f_choque(h.id_parroquia, NULL, h.id_templo, d, h.hora, h.duracion_min, NULL) IS NOT NULL;
        v_clero := CASE WHEN misas.f_choque(h.id_parroquia, h.id_clero, NULL, d, h.hora, h.duracion_min, NULL) IS NULL THEN h.id_clero END;
        INSERT INTO misas.misas (id_parroquia, id_horario, tipo_misa, descripcion, fecha, hora, duracion_min, id_templo, id_clero, estado, transaccion, id_creado_por)
        VALUES (h.id_parroquia, h.id_horario, h.tipo_misa, h.descripcion, d, h.hora, h.duracion_min, h.id_templo, v_clero, 'PROGRAMADA', 'PROGRAMAR_MISA', workflow.f_ctx_usuario());
        v_n := v_n + 1;
      END LOOP;
      RETURN v_n;
    END $$;
    REVOKE ALL ON FUNCTION misas.f_generar_horario(integer) FROM PUBLIC, pc_app;

    -- Para la tarea diaria del servidor: extiende todos los horarios vigentes.
    CREATE FUNCTION misas.f_extender_horarios() RETURNS integer
    LANGUAGE sql ${DEFINER} AS $$
      SELECT COALESCE(sum(misas.f_generar_horario(id_horario)), 0)::integer FROM misas.horarios WHERE estado = 'ACTIVO'
    $$;

    CREATE FUNCTION misas.f_ofrenda(p_tipo integer, p_tipo_misa integer, p_cantidad integer) RETURNS numeric
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_comunitaria boolean;
      v_concepto text;
      v_tope text;
      v_monto numeric;
    BEGIN
      SELECT (atributos ->> 'varias_intenciones')::boolean INTO v_comunitaria FROM parametricas.par_clasificador WHERE id_clasificador = p_tipo_misa;
      SELECT atributos ->> CASE WHEN v_comunitaria THEN 'concepto_comunitaria' ELSE 'concepto_particular' END INTO v_concepto
        FROM parametricas.par_clasificador WHERE id_clasificador = p_tipo;
      v_monto := parroquia.f_arancel(v_concepto);
      IF v_monto IS NULL THEN RETURN NULL; END IF;
      IF v_comunitaria THEN
        v_monto := v_monto * GREATEST(p_cantidad, 1);
        SELECT c.atributos ->> 'tope_concepto' INTO v_tope FROM parametricas.f_clasificador('CONCEPTO_ARANCEL') c WHERE c.codigo = v_concepto;
        IF v_tope IS NOT NULL AND parroquia.f_arancel(v_tope) IS NOT NULL THEN v_monto := LEAST(v_monto, parroquia.f_arancel(v_tope)); END IF;
      END IF;
      RETURN v_monto;
    END $$;

    CREATE FUNCTION misas.f_parametros() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('hoy', current_date, 'fecha_maxima', misas.f_fecha_maxima(workflow.f_ctx_parroquia()),
        'duracion', misas.f_parametro(workflow.f_ctx_parroquia(), 'MISA_DURACION_MINUTOS'),
        'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('MISAS', 'INICIAL') a),
        'acciones_horario', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('HORARIOS_MISA', 'INICIAL') a),
        'templos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id_templo, 'nombre', t.nombre, 'descripcion', c.nombre, 'principal', t.principal) ORDER BY NOT t.principal, t.nombre), '[]'::jsonb)
                      FROM parroquia.templos t JOIN parametricas.par_clasificador c ON c.id_clasificador = t.tipo
                     WHERE t.id_parroquia = workflow.f_ctx_parroquia() AND t.estado = 'ACTIVO'),
        'celebrantes', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_clero, 'nombre', c.nombres || ' ' || c.apellidos, 'descripcion', t.nombre) ORDER BY c.apellidos), '[]'::jsonb)
                          FROM parroquia.clero c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo AND t.codigo IN ('SACERDOTE', 'OBISPO')
                         WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND c.estado = 'ACTIVO'))
    $$;

    CREATE FUNCTION misas.f_listar_templos()
    RETURNS TABLE (id integer, nombre varchar, tipo integer, tipo_nombre varchar, direccion varchar, mapa_url varchar, principal boolean,
                   estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT t.id_templo, t.nombre, t.tipo, c.nombre, t.direccion, t.mapa_url, t.principal, t.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('TEMPLOS', t.estado) a)
        FROM parroquia.templos t JOIN parametricas.par_clasificador c ON c.id_clasificador = t.tipo
        JOIN workflow.wf_estados e ON e.tabla = 'TEMPLOS' AND e.estado = t.estado
       WHERE t.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('MISAS_GESTION')
       ORDER BY t.estado, NOT t.principal, t.nombre
    $$;

    CREATE FUNCTION misas.f_listar_horarios()
    RETURNS TABLE (id integer, dia_semana integer, dia varchar, hora time, duracion_min integer, id_templo integer, templo varchar, tipo_misa integer,
                   tipo_misa_nombre varchar, descripcion varchar, id_clero integer, celebrante text, vigente_desde date, vigente_hasta date,
                   estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT h.id_horario, h.dia_semana, d.nombre, h.hora, h.duracion_min, h.id_templo, t.nombre, h.tipo_misa, tm.nombre, h.descripcion,
             h.id_clero, c.nombres || ' ' || c.apellidos, h.vigente_desde, h.vigente_hasta, h.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('HORARIOS_MISA', h.estado) a)
        FROM misas.horarios h
        JOIN parametricas.par_clasificador d ON d.id_clasificador = h.dia_semana
        JOIN parametricas.par_clasificador tm ON tm.id_clasificador = h.tipo_misa
        JOIN parroquia.templos t ON t.id_templo = h.id_templo
        LEFT JOIN parroquia.clero c ON c.id_clero = h.id_clero
        JOIN workflow.wf_estados e ON e.tabla = 'HORARIOS_MISA' AND e.estado = h.estado
       WHERE h.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('MISAS_GESTION')
       ORDER BY h.estado, d.orden, h.hora
    $$;

    CREATE FUNCTION misas.f_listar_misas(p_desde date, p_hasta date, p_clero integer DEFAULT NULL)
    RETURNS TABLE (id_misa integer, fecha date, hora time, duracion_min integer, tipo_misa_nombre varchar, descripcion varchar, lugar text,
                   fuera_templo boolean, id_clero integer, celebrante text, intenciones bigint, ofrendas numeric, colecta numeric,
                   estado varchar, estado_descripcion varchar, estado_tono varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT m.id_misa, m.fecha, m.hora, m.duracion_min, tm.nombre, m.descripcion, CASE WHEN m.fuera_templo THEN m.direccion ELSE t.nombre END,
             m.fuera_templo, m.id_clero, c.nombres || ' ' || c.apellidos,
             (SELECT count(*) FROM misas.intenciones i WHERE i.id_misa = m.id_misa AND i.estado = 'REGISTRADA'),
             (SELECT sum(i.ofrenda) FROM misas.intenciones i WHERE i.id_misa = m.id_misa AND i.estado = 'REGISTRADA'),
             m.colecta, m.estado, e.descripcion, e.tono
        FROM misas.misas m
        JOIN parametricas.par_clasificador tm ON tm.id_clasificador = m.tipo_misa
        LEFT JOIN parroquia.templos t ON t.id_templo = m.id_templo
        LEFT JOIN parroquia.clero c ON c.id_clero = m.id_clero
        JOIN workflow.wf_estados e ON e.tabla = 'MISAS' AND e.estado = m.estado
       WHERE m.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('MISAS_GESTION')
         AND m.fecha BETWEEN p_desde AND p_hasta AND (p_clero IS NULL OR m.id_clero = p_clero)
       ORDER BY m.fecha, m.hora
    $$;

    CREATE FUNCTION misas.f_detalle(p_id integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('id_misa', m.id_misa, 'id_horario', m.id_horario, 'tipo_misa', m.tipo_misa, 'tipo_misa_nombre', tm.nombre,
        'varias_intenciones', (tm.atributos ->> 'varias_intenciones')::boolean, 'descripcion', m.descripcion, 'fecha', m.fecha, 'hora', m.hora,
        'duracion_min', m.duracion_min, 'id_templo', m.id_templo, 'templo', t.nombre, 'fuera_templo', m.fuera_templo, 'direccion', m.direccion,
        'mapa_url', m.mapa_url, 'recogen_celebrante', m.recogen_celebrante, 'id_clero', m.id_clero, 'celebrante', c.nombres || ' ' || c.apellidos,
        'celular_celebrante', c.celular, 'colecta', m.colecta, 'notas', m.notas, 'motivo', m.motivo, 'estado', m.estado, 'estado_descripcion', e.descripcion,
        'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('MISAS', m.estado) a
                      WHERE a.transaccion <> 'MARCAR_CELEBRADA' OR m.fecha <= current_date),
        'puede_intenciones', m.estado = 'PROGRAMADA' AND m.fecha >= current_date
                             AND workflow.f_obtener_siguiente_estado('INICIAL', 'REGISTRAR_INTENCION', 'INTENCIONES') IS NOT NULL,
        'intenciones', COALESCE((SELECT jsonb_agg(jsonb_build_object('id_intencion', i.id_intencion, 'tipo', i.tipo, 'tipo_nombre', ti.nombre,
            'nombres', parroquia.f_descifrar(i.nombres_cif, i.version_clave, i.id_parroquia), 'cantidad', i.cantidad,
            'solicitante', parroquia.f_descifrar(i.solicitante_cif, i.version_clave, i.id_parroquia), 'celular', i.celular,
            'ofrenda', i.ofrenda, 'pagado', i.pagado, 'recibo', i.recibo,
            'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('INTENCIONES', i.estado) a
                          WHERE m.estado = 'PROGRAMADA')) ORDER BY ti.orden, i.id_intencion)
            FROM misas.intenciones i JOIN parametricas.par_clasificador ti ON ti.id_clasificador = i.tipo
           WHERE i.id_misa = m.id_misa AND i.estado = 'REGISTRADA'), '[]'::jsonb))
        FROM misas.misas m
        JOIN parametricas.par_clasificador tm ON tm.id_clasificador = m.tipo_misa
        LEFT JOIN parroquia.templos t ON t.id_templo = m.id_templo
        LEFT JOIN parroquia.clero c ON c.id_clero = m.id_clero
        JOIN workflow.wf_estados e ON e.tabla = 'MISAS' AND e.estado = m.estado
       WHERE m.id_misa = p_id AND m.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('MISAS_GESTION')
    $$;

    -- Agenda del clero vinculado al usuario: misas y sacramentos programados.
    CREATE FUNCTION misas.f_mi_agenda(p_desde date, p_hasta date)
    RETURNS TABLE (tipo text, id integer, fecha date, hora time, duracion_min integer, titulo text, lugar text, intenciones bigint)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH yo AS (SELECT id_clero FROM parroquia.clero WHERE id_parroquia = workflow.f_ctx_parroquia() AND id_usuario = workflow.f_ctx_usuario() AND estado = 'ACTIVO')
      SELECT 'MISA', m.id_misa, m.fecha, m.hora, m.duracion_min, 'Misa ' || lower(tm.nombre) || COALESCE(' · ' || m.descripcion, ''),
             CASE WHEN m.fuera_templo THEN m.direccion || CASE WHEN m.recogen_celebrante THEN ' (lo recogen)' ELSE '' END ELSE t.nombre END,
             (SELECT count(*) FROM misas.intenciones i WHERE i.id_misa = m.id_misa AND i.estado = 'REGISTRADA')
        FROM misas.misas m JOIN parametricas.par_clasificador tm ON tm.id_clasificador = m.tipo_misa
        LEFT JOIN parroquia.templos t ON t.id_templo = m.id_templo
       WHERE m.id_clero IN (SELECT id_clero FROM yo) AND m.estado <> 'CANCELADA' AND m.fecha BETWEEN p_desde AND p_hasta
      UNION ALL
      SELECT 'SACRAMENTO', s.id_sacramento, s.fecha_programada, s.hora, misas.f_parametro(s.id_parroquia, 'MISA_DURACION_MINUTOS'), c.nombre,
             COALESCE(s.direccion, s.lugar), NULL
        FROM sacramentos.sacramentos s JOIN parametricas.par_clasificador c ON c.id_clasificador = s.tipo
       WHERE s.id_clero IN (SELECT id_clero FROM yo) AND s.estado = 'PROGRAMADO' AND s.fecha_programada BETWEEN p_desde AND p_hasta
      ORDER BY 3, 4 NULLS LAST
    $$;

    -- Usuarios de la parroquia que se pueden vincular a un registro de clero, para su agenda.
    CREATE FUNCTION misas.f_usuarios_clero()
    RETURNS TABLE (id integer, nombre text, descripcion text)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT u.id_usuario, u.nombres || ' ' || u.apellidos, u.correo::text FROM workflow.wf_usuario u
       WHERE u.id_usuario IN (SELECT pu.id_usuario FROM workflow.wf_perfiles_usuario pu
                               WHERE pu.id_parroquia = workflow.f_ctx_parroquia() AND pu.estado_wf = 'ACTIVO' AND pu.perfil IN ('PARROCO', 'VICARIO', 'DIACONO'))
         AND workflow.f_obtener_siguiente_estado('ACTIVO', 'EDITAR_CLERO', 'CLERO') IS NOT NULL
       ORDER BY 2
    $$;

    CREATE FUNCTION misas.f_clero_usuarios()
    RETURNS TABLE (id_clero integer, id_usuario integer, usuario text)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.id_clero, c.id_usuario, u.nombres || ' ' || u.apellidos FROM parroquia.clero c JOIN workflow.wf_usuario u ON u.id_usuario = c.id_usuario
       WHERE c.id_parroquia = workflow.f_ctx_parroquia()
    $$;

    -- ---------------------------------------------------------------- procedimientos
    CREATE PROCEDURE misas.p_vincular_clero(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_usuario integer := NULLIF(j ->> 'id_usuario', '')::integer;
    BEGIN
      IF workflow.f_obtener_siguiente_estado('ACTIVO', 'EDITAR_CLERO', 'CLERO') IS NULL THEN ${DENEGADO} END IF;
      IF v_usuario IS NOT NULL AND NOT EXISTS (SELECT 1 FROM misas.f_usuarios_clero() u WHERE u.id = v_usuario) THEN
        notificacion := 'Elija un usuario de la parroquia con perfil de párroco, vicario o diácono'; RETURN;
      END IF;
      IF v_usuario IS NOT NULL AND EXISTS (SELECT 1 FROM parroquia.clero WHERE id_parroquia = workflow.f_ctx_parroquia() AND id_usuario = v_usuario
                                              AND id_clero <> NULLIF(j ->> 'id_clero', '')::integer) THEN
        notificacion := 'Ese usuario ya está vinculado a otro registro del clero'; RETURN;
      END IF;
      UPDATE parroquia.clero SET id_usuario = v_usuario, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_clero = NULLIF(j ->> 'id_clero', '')::integer AND id_parroquia = workflow.f_ctx_parroquia();
      IF NOT FOUND THEN notificacion := 'El registro no existe'; RETURN; END IF;
      correcto := true; codigoresultado := 200; datoadicional := (j ->> 'id_clero')::integer;
      notificacion := CASE WHEN v_usuario IS NULL THEN 'Usuario desvinculado' ELSE 'Usuario vinculado: verá su agenda' END;
    END $procedure$;

    CREATE PROCEDURE misas.p_gestion_templo(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      t parroquia.templos%ROWTYPE;
      v_sig varchar;
      v_principal boolean := COALESCE((j ->> 'principal')::boolean, false);
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO t FROM parroquia.templos WHERE id_templo = NULLIF(j ->> 'id_templo', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(t.estado, 'INICIAL'), v_tr, 'TEMPLOS');
      IF v_sig IS NULL OR (t.id_templo IS NULL AND v_tr <> 'CREAR_TEMPLO') THEN ${DENEGADO} END IF;
      IF v_tr IN ('CREAR_TEMPLO', 'EDITAR_TEMPLO') THEN
        IF length(btrim(COALESCE(j ->> 'nombre', ''))) < 3 THEN notificacion := 'Indique el nombre'; RETURN; END IF;
        IF NOT EXISTS (SELECT 1 FROM parametricas.f_clasificador('TIPO_TEMPLO') c WHERE c.id = NULLIF(j ->> 'tipo', '')::integer) THEN notificacion := 'Elija el tipo'; RETURN; END IF;
        IF v_principal THEN UPDATE parroquia.templos SET principal = false WHERE id_parroquia = v_p AND principal AND id_templo IS DISTINCT FROM t.id_templo; END IF;
        IF t.id_templo IS NULL THEN
          INSERT INTO parroquia.templos (id_parroquia, tipo, nombre, direccion, mapa_url, principal, estado, transaccion, id_creado_por)
          VALUES (v_p, (j ->> 'tipo')::integer, btrim(j ->> 'nombre'), NULLIF(btrim(j ->> 'direccion'), ''), NULLIF(btrim(j ->> 'mapa_url'), ''),
                  v_principal OR NOT EXISTS (SELECT 1 FROM parroquia.templos WHERE id_parroquia = v_p), v_sig, v_tr, workflow.f_ctx_usuario())
          RETURNING id_templo INTO datoadicional;
        ELSE
          UPDATE parroquia.templos SET tipo = (j ->> 'tipo')::integer, nombre = btrim(j ->> 'nombre'), direccion = NULLIF(btrim(j ->> 'direccion'), ''),
                 mapa_url = NULLIF(btrim(j ->> 'mapa_url'), ''), principal = v_principal OR principal, transaccion = v_tr
           WHERE id_templo = t.id_templo;
          datoadicional := t.id_templo;
        END IF;
      ELSE
        IF v_tr = 'INHABILITAR_TEMPLO' AND EXISTS (SELECT 1 FROM misas.horarios WHERE id_templo = t.id_templo AND estado = 'ACTIVO') THEN
          notificacion := 'Hay horarios de misa vigentes en este templo'; RETURN;
        END IF;
        UPDATE parroquia.templos SET estado = v_sig, transaccion = v_tr, principal = principal AND v_sig = 'ACTIVO' WHERE id_templo = t.id_templo;
        datoadicional := t.id_templo;
      END IF;
      correcto := true; codigoresultado := 200; notificacion := 'Templo guardado';
    END $procedure$;

    CREATE PROCEDURE misas.p_gestion_horario(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      h misas.horarios%ROWTYPE;
      v_sig varchar;
      v_desde date := NULLIF(j ->> 'vigente_desde', '')::date;
      v_hasta date := NULLIF(j ->> 'vigente_hasta', '')::date;
      v_dur integer := NULLIF(j ->> 'duracion_min', '')::integer;
      v_n integer;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO h FROM misas.horarios WHERE id_horario = NULLIF(j ->> 'id_horario', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(h.estado, 'INICIAL'), v_tr, 'HORARIOS_MISA');
      IF v_sig IS NULL OR (h.id_horario IS NULL AND v_tr <> 'CREAR_HORARIO') THEN ${DENEGADO} END IF;

      IF v_tr IN ('CREAR_HORARIO', 'EDITAR_HORARIO') THEN
        IF NOT EXISTS (SELECT 1 FROM parametricas.f_clasificador('DIA_SEMANA') d WHERE d.id = NULLIF(j ->> 'dia_semana', '')::integer) THEN notificacion := 'Elija el día'; RETURN; END IF;
        IF NULLIF(j ->> 'hora', '') IS NULL THEN notificacion := 'Indique la hora'; RETURN; END IF;
        IF v_dur IS NULL OR v_dur NOT BETWEEN 10 AND 600 THEN notificacion := 'La duración debe estar entre 10 y 600 minutos'; RETURN; END IF;
        IF NOT EXISTS (SELECT 1 FROM parroquia.templos WHERE id_templo = NULLIF(j ->> 'id_templo', '')::integer AND id_parroquia = v_p AND estado = 'ACTIVO') THEN
          notificacion := 'Elija el templo'; RETURN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM parametricas.f_clasificador('TIPO_MISA') c WHERE c.id = NULLIF(j ->> 'tipo_misa', '')::integer) THEN notificacion := 'Elija el tipo de misa'; RETURN; END IF;
        IF NULLIF(j ->> 'id_clero', '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM misas.f_parametros() x, jsonb_array_elements(x -> 'celebrantes') c WHERE (c ->> 'id')::integer = (j ->> 'id_clero')::integer) THEN
          notificacion := 'Elija un sacerdote de la parroquia'; RETURN;
        END IF;
        IF v_desde IS NULL OR (v_desde < current_date AND v_desde IS DISTINCT FROM h.vigente_desde) OR v_desde > misas.f_fecha_maxima(v_p) THEN
          notificacion := format('El inicio debe estar entre hoy y %s', to_char(misas.f_fecha_maxima(v_p), 'DD/MM/YYYY')); RETURN;
        END IF;
        IF v_hasta IS NOT NULL AND v_hasta < v_desde THEN notificacion := 'El fin no puede ser anterior al inicio'; RETURN; END IF;
      END IF;

      IF v_tr = 'CREAR_HORARIO' THEN
        INSERT INTO misas.horarios (id_parroquia, dia_semana, hora, duracion_min, id_templo, tipo_misa, descripcion, id_clero, vigente_desde, vigente_hasta, estado, transaccion, id_creado_por)
        VALUES (v_p, (j ->> 'dia_semana')::integer, (j ->> 'hora')::time, v_dur, (j ->> 'id_templo')::integer, (j ->> 'tipo_misa')::integer,
                NULLIF(btrim(j ->> 'descripcion'), ''), NULLIF(j ->> 'id_clero', '')::integer, v_desde, v_hasta, v_sig, v_tr, workflow.f_ctx_usuario())
        RETURNING * INTO h;
      ELSIF v_tr = 'EDITAR_HORARIO' THEN
        UPDATE misas.horarios SET dia_semana = (j ->> 'dia_semana')::integer, hora = (j ->> 'hora')::time, duracion_min = v_dur, id_templo = (j ->> 'id_templo')::integer,
               tipo_misa = (j ->> 'tipo_misa')::integer, descripcion = NULLIF(btrim(j ->> 'descripcion'), ''), id_clero = NULLIF(j ->> 'id_clero', '')::integer,
               vigente_desde = v_desde, vigente_hasta = v_hasta, transaccion = v_tr
         WHERE id_horario = h.id_horario RETURNING * INTO h;
      ELSE
        UPDATE misas.horarios SET estado = v_sig, transaccion = v_tr WHERE id_horario = h.id_horario RETURNING * INTO h;
      END IF;

      -- Las misas futuras sin intenciones se rehacen; las que ya tienen intenciones se conservan.
      IF v_tr <> 'CREAR_HORARIO' THEN
        DELETE FROM misas.misas m WHERE m.id_horario = h.id_horario AND m.estado = 'PROGRAMADA' AND m.fecha >= current_date
           AND NOT EXISTS (SELECT 1 FROM misas.intenciones i WHERE i.id_misa = m.id_misa AND i.estado = 'REGISTRADA');
      END IF;
      v_n := misas.f_generar_horario(h.id_horario);
      datoadicional := h.id_horario; correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN v_sig = 'ACTIVO' THEN format('Horario guardado: %s misas programadas', v_n) ELSE 'Horario suspendido; se quitaron las misas futuras sin intenciones' END;
    END $procedure$;

    CREATE PROCEDURE misas.p_gestion_misa(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      m misas.misas%ROWTYPE;
      v_sig varchar;
      v_fecha date := NULLIF(j ->> 'fecha', '')::date;
      v_hora time := NULLIF(j ->> 'hora', '')::time;
      v_dur integer := NULLIF(j ->> 'duracion_min', '')::integer;
      v_fuera boolean := COALESCE((j ->> 'fuera_templo')::boolean, false);
      v_templo integer := NULLIF(j ->> 'id_templo', '')::integer;
      v_clero integer := NULLIF(j ->> 'id_clero', '')::integer;
      v_tipo integer := NULLIF(j ->> 'tipo_misa', '')::integer;
      v_choque text;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO m FROM misas.misas WHERE id_misa = NULLIF(j ->> 'id_misa', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(m.estado, 'INICIAL'), v_tr, 'MISAS');
      IF v_sig IS NULL OR (m.id_misa IS NULL AND v_tr <> 'PROGRAMAR_MISA') THEN ${DENEGADO} END IF;

      IF v_tr = 'MARCAR_CELEBRADA' THEN
        IF m.fecha > current_date THEN notificacion := 'La misa aún no se celebró'; RETURN; END IF;
        IF m.id_clero IS NULL AND v_clero IS NULL THEN notificacion := 'Indique quién la celebró'; RETURN; END IF;
        UPDATE misas.misas SET estado = v_sig, transaccion = v_tr, id_clero = COALESCE(v_clero, id_clero), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_misa = m.id_misa;
        datoadicional := m.id_misa; correcto := true; codigoresultado := 200; notificacion := 'Misa celebrada'; RETURN;
      ELSIF v_tr = 'REGISTRAR_COLECTA' THEN
        IF NULLIF(j ->> 'colecta', '') IS NULL OR (j ->> 'colecta')::numeric < 0 THEN notificacion := 'Indique el monto de la colecta'; RETURN; END IF;
        UPDATE misas.misas SET colecta = round((j ->> 'colecta')::numeric, 2), transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_misa = m.id_misa;
        datoadicional := m.id_misa; correcto := true; codigoresultado := 200; notificacion := 'Colecta registrada'; RETURN;
      ELSIF v_tr = 'CANCELAR_MISA' THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM misas.intenciones WHERE id_misa = m.id_misa AND estado = 'REGISTRADA') THEN
          notificacion := 'La misa tiene intenciones: muévalas o anúlelas antes de cancelarla'; RETURN;
        END IF;
        UPDATE misas.misas SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_misa = m.id_misa;
        datoadicional := m.id_misa; correcto := true; codigoresultado := 200; notificacion := 'Misa cancelada'; RETURN;
      END IF;

      -- Programar o editar.
      IF NOT EXISTS (SELECT 1 FROM parametricas.f_clasificador('TIPO_MISA') c WHERE c.id = v_tipo) THEN notificacion := 'Elija el tipo de misa'; RETURN; END IF;
      IF v_fecha IS NULL OR v_hora IS NULL THEN notificacion := 'Indique fecha y hora'; RETURN; END IF;
      IF (v_fecha < current_date AND v_fecha IS DISTINCT FROM m.fecha) OR v_fecha > misas.f_fecha_maxima(v_p) THEN
        notificacion := format('La fecha debe estar entre hoy y %s', to_char(misas.f_fecha_maxima(v_p), 'DD/MM/YYYY')); RETURN;
      END IF;
      IF v_dur IS NULL OR v_dur NOT BETWEEN 10 AND 600 THEN notificacion := 'La duración debe estar entre 10 y 600 minutos'; RETURN; END IF;
      IF v_fuera THEN
        IF length(btrim(COALESCE(j ->> 'direccion', ''))) < 3 THEN notificacion := 'Indique la dirección del lugar'; RETURN; END IF;
        v_templo := NULL;
      ELSIF NOT EXISTS (SELECT 1 FROM parroquia.templos WHERE id_templo = v_templo AND id_parroquia = v_p AND estado = 'ACTIVO') THEN
        notificacion := 'Elija el templo'; RETURN;
      END IF;
      IF v_clero IS NOT NULL AND NOT EXISTS (SELECT 1 FROM misas.f_parametros() x, jsonb_array_elements(x -> 'celebrantes') c WHERE (c ->> 'id')::integer = v_clero) THEN
        notificacion := 'Elija un sacerdote de la parroquia'; RETURN;
      END IF;
      IF m.id_misa IS NOT NULL AND v_tipo <> m.tipo_misa AND NOT (SELECT (atributos ->> 'varias_intenciones')::boolean FROM parametricas.par_clasificador WHERE id_clasificador = v_tipo)
         AND (SELECT count(*) FROM misas.intenciones WHERE id_misa = m.id_misa AND estado = 'REGISTRADA') > 1 THEN
        notificacion := 'Una misa particular admite una sola intención'; RETURN;
      END IF;
      v_choque := misas.f_choque(v_p, v_clero, v_templo, v_fecha, v_hora, v_dur, m.id_misa);
      IF v_choque IS NOT NULL THEN notificacion := v_choque; RETURN; END IF;

      IF m.id_misa IS NULL THEN
        INSERT INTO misas.misas (id_parroquia, tipo_misa, fecha, hora, duracion_min, id_templo, fuera_templo, estado, transaccion, id_creado_por)
        VALUES (v_p, v_tipo, v_fecha, v_hora, v_dur, v_templo, v_fuera, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING * INTO m;
      END IF;
      UPDATE misas.misas SET tipo_misa = v_tipo, descripcion = NULLIF(btrim(j ->> 'descripcion'), ''), fecha = v_fecha, hora = v_hora, duracion_min = v_dur,
             id_templo = v_templo, fuera_templo = v_fuera, direccion = CASE WHEN v_fuera THEN btrim(j ->> 'direccion') END,
             mapa_url = CASE WHEN v_fuera THEN NULLIF(btrim(j ->> 'mapa_url'), '') END, recogen_celebrante = v_fuera AND COALESCE((j ->> 'recogen_celebrante')::boolean, false),
             id_clero = v_clero, notas = NULLIF(btrim(j ->> 'notas'), ''), transaccion = v_tr,
             id_modificado_por = CASE WHEN v_tr = 'EDITAR_MISA' THEN workflow.f_ctx_usuario() END, fecha_modificado = CASE WHEN v_tr = 'EDITAR_MISA' THEN now() END
       WHERE id_misa = m.id_misa;
      datoadicional := m.id_misa; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'PROGRAMAR_MISA' THEN 'Misa programada' ELSE 'Misa actualizada' END;
    END $procedure$;

    CREATE PROCEDURE misas.p_gestion_intencion(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      i misas.intenciones%ROWTYPE;
      m misas.misas%ROWTYPE;
      v_sig varchar;
      v_tipo integer := NULLIF(j ->> 'tipo', '')::integer;
      v_nombres text := NULLIF(btrim(j ->> 'nombres'), '');
      v_cantidad integer := COALESCE(NULLIF(j ->> 'cantidad', '')::integer, 1);
      v_varias boolean;
      v_concepto text;
      v_version integer;
      v_clave text;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO i FROM misas.intenciones WHERE id_intencion = NULLIF(j ->> 'id_intencion', '')::integer AND id_parroquia = v_p FOR UPDATE;
      SELECT * INTO m FROM misas.misas WHERE id_misa = COALESCE(i.id_misa, NULLIF(j ->> 'id_misa', '')::integer) AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(i.estado, 'INICIAL'), v_tr, 'INTENCIONES');
      IF v_sig IS NULL OR m.id_misa IS NULL OR (i.id_intencion IS NULL AND v_tr <> 'REGISTRAR_INTENCION') THEN ${DENEGADO} END IF;
      IF m.estado <> 'PROGRAMADA' OR m.fecha < current_date THEN notificacion := 'Las intenciones se registran en misas programadas de hoy en adelante'; RETURN; END IF;

      IF v_tr = 'ANULAR_INTENCION' THEN
        UPDATE misas.intenciones SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_intencion = i.id_intencion;
        datoadicional := i.id_intencion; correcto := true; codigoresultado := 200; notificacion := 'Intención anulada'; RETURN;
      END IF;

      SELECT (atributos ->> 'varias_intenciones')::boolean INTO v_varias FROM parametricas.par_clasificador WHERE id_clasificador = m.tipo_misa;
      SELECT c.atributos ->> CASE WHEN v_varias THEN 'concepto_comunitaria' ELSE 'concepto_particular' END INTO v_concepto
        FROM parametricas.f_clasificador('TIPO_INTENCION') c WHERE c.id = v_tipo;
      IF NOT FOUND THEN notificacion := 'Elija el tipo de intención'; RETURN; END IF;
      IF v_concepto IS NULL THEN notificacion := 'Ese tipo de intención corresponde a una misa particular'; RETURN; END IF;
      IF length(COALESCE(v_nombres, '')) < 3 THEN notificacion := 'Indique por quién se ofrece la misa'; RETURN; END IF;
      IF v_cantidad NOT BETWEEN 1 AND 100 THEN notificacion := 'La cantidad de nombres debe estar entre 1 y 100'; RETURN; END IF;
      IF NULLIF(btrim(j ->> 'celular'), '') IS NOT NULL AND NOT parametricas.f_telefono_valido(btrim(j ->> 'celular')) THEN
        notificacion := 'El celular debe tener 8 dígitos y no empezar con 0'; RETURN;
      END IF;
      IF NOT v_varias AND EXISTS (SELECT 1 FROM misas.intenciones WHERE id_misa = m.id_misa AND estado = 'REGISTRADA' AND id_intencion IS DISTINCT FROM i.id_intencion) THEN
        notificacion := 'Una misa particular admite una sola intención'; RETURN;
      END IF;

      v_version := parroquia.f_version_escritura(v_p);
      v_clave := parroquia.f_clave_interna(v_p, v_version);
      IF i.id_intencion IS NULL THEN
        INSERT INTO misas.intenciones (id_misa, id_parroquia, version_clave, tipo, nombres_cif, cantidad, estado, transaccion, id_creado_por)
        VALUES (m.id_misa, v_p, v_version, v_tipo, '\x00', v_cantidad, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING * INTO i;
      END IF;
      UPDATE misas.intenciones SET version_clave = v_version, tipo = v_tipo, nombres_cif = extensiones.pgp_sym_encrypt(v_nombres, v_clave, '${PGP}'), cantidad = v_cantidad,
             solicitante_cif = extensiones.pgp_sym_encrypt(NULLIF(btrim(j ->> 'solicitante'), ''), v_clave, '${PGP}'), celular = NULLIF(btrim(j ->> 'celular'), ''),
             ofrenda = COALESCE(NULLIF(j ->> 'ofrenda', '')::numeric, misas.f_ofrenda(v_tipo, m.tipo_misa, v_cantidad)),
             pagado = COALESCE((j ->> 'pagado')::boolean, false), recibo = NULLIF(btrim(j ->> 'recibo'), ''), transaccion = v_tr,
             id_modificado_por = CASE WHEN v_tr = 'EDITAR_INTENCION' THEN workflow.f_ctx_usuario() END, fecha_modificado = CASE WHEN v_tr = 'EDITAR_INTENCION' THEN now() END
       WHERE id_intencion = i.id_intencion;
      datoadicional := i.id_intencion; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'REGISTRAR_INTENCION' THEN 'Intención registrada' ELSE 'Intención actualizada' END;
    END $procedure$;

    -- ---------------------------------------------------------------- rotación de la clave
    CREATE FUNCTION misas.f_intenciones_pendientes(p_id_parroquia integer, p_version_origen integer) RETURNS bigint
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*) FROM misas.intenciones WHERE id_parroquia = p_id_parroquia AND version_clave = p_version_origen
    $$;

    CREATE FUNCTION misas.f_intenciones_recifrar(p_id_parroquia integer, p_version_origen integer, p_version_destino integer, p_limite integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_n integer;
    BEGIN
      WITH lote AS (SELECT id_intencion FROM misas.intenciones WHERE id_parroquia = p_id_parroquia AND version_clave = p_version_origen LIMIT p_limite FOR UPDATE)
      UPDATE misas.intenciones x SET version_clave = p_version_destino,
             nombres_cif = parroquia.f_recifrar_valor(p_id_parroquia, x.nombres_cif, p_version_origen, p_version_destino),
             solicitante_cif = parroquia.f_recifrar_valor(p_id_parroquia, x.solicitante_cif, p_version_origen, p_version_destino)
        FROM lote WHERE x.id_intencion = lote.id_intencion;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      RETURN v_n;
    END $$;
    REVOKE ALL ON FUNCTION misas.f_intenciones_recifrar(integer, integer, integer, integer) FROM PUBLIC, pc_app;
    INSERT INTO parroquia.registro_cifrado (recurso, descripcion, funcion_pendientes, funcion_recifrar, orden)
    VALUES ('INTENCIONES', 'Intenciones de misa', 'misas.f_intenciones_pendientes', 'misas.f_intenciones_recifrar', 5);
  `);

  for (const [tabla, [estados, transacciones]] of Object.entries(TABLAS)) {
    estados.forEach(([e, d, t], i) => pgm.sql(`INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES (${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i});`));
    transacciones.forEach(([tr, desc, icono, transiciones], i) => {
      pgm.sql(`INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES (${q(tabla)}, ${q(tr)}, ${q(desc)}, ${q(icono)}, ${i + 1});`);
      for (const [a, b] of transiciones) pgm.sql(`INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES (${q(tabla)}, ${q(a)}, ${q(tr)}, ${q(b)});`);
      pgm.sql(`INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ('MISAS_GESTION', ${q(tabla)}, ${q(tr)});`);
    });
  }
  pgm.sql(`
    CREATE FUNCTION misas.f_misas_semana() RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*)::integer FROM misas.misas WHERE id_parroquia = workflow.f_ctx_parroquia() AND estado = 'PROGRAMADA' AND fecha BETWEEN current_date AND current_date + 6
    $$;
    INSERT INTO workflow.wf_accesos_directos (modulo, titulo, descripcion, ruta, icono, funcion_contador, etiqueta_contador, orden)
    VALUES ('MISAS', 'Misas', 'Programación e intenciones', '/misas', 'church', 'misas.f_misas_semana', 'esta semana', 6),
           ('MISAS', 'Mi agenda', 'Mis celebraciones', '/agenda', 'calendar_month', NULL, NULL, 7);
    INSERT INTO workflow.wf_roles_accesos (rol, id_acceso)
    SELECT CASE ruta WHEN '/misas' THEN 'MISAS_GESTION' ELSE 'AGENDA_CLERO' END, id_acceso FROM workflow.wf_accesos_directos WHERE ruta IN ('/misas', '/agenda');
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DELETE FROM parroquia.registro_cifrado WHERE recurso = 'INTENCIONES';
    DELETE FROM workflow.wf_roles_accesos WHERE id_acceso IN (SELECT id_acceso FROM workflow.wf_accesos_directos WHERE ruta IN ('/misas', '/agenda'));
    DELETE FROM workflow.wf_accesos_directos WHERE ruta IN ('/misas', '/agenda');
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu IN (17, 40, 41, 42);
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (17, 40, 41, 42);
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN ('TEMPLOS', 'HORARIOS_MISA', 'MISAS', 'INTENCIONES');
    DELETE FROM workflow.wf_transiciones WHERE tabla IN ('TEMPLOS', 'HORARIOS_MISA', 'MISAS', 'INTENCIONES');
    DELETE FROM workflow.wf_transacciones WHERE tabla IN ('TEMPLOS', 'HORARIOS_MISA', 'MISAS', 'INTENCIONES');
    DELETE FROM workflow.wf_estados WHERE tabla IN ('TEMPLOS', 'HORARIOS_MISA', 'MISAS', 'INTENCIONES');
    DELETE FROM workflow.wf_tablas WHERE tabla IN ('TEMPLOS', 'HORARIOS_MISA', 'MISAS', 'INTENCIONES');
    DELETE FROM workflow.wf_perfiles_roles WHERE rol IN ('MISAS_GESTION', 'AGENDA_CLERO');
    DELETE FROM workflow.wf_roles WHERE rol IN ('MISAS_GESTION', 'AGENDA_CLERO');
    DELETE FROM workflow.wf_modulos WHERE modulo = 'MISAS';
    DROP SCHEMA misas CASCADE;
    DROP TABLE parroquia.templos;
    ALTER TABLE parroquia.clero DROP COLUMN id_usuario;
    UPDATE parametricas.par_clasificador SET atributos = atributos - 'tope_concepto' WHERE atributos ? 'tope_concepto';
    DELETE FROM parametricas.par_clasificador WHERE id_padre IN (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo IN ('TIPO_TEMPLO', 'TIPO_MISA', 'TIPO_INTENCION') AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo IN ('TIPO_TEMPLO', 'TIPO_MISA', 'TIPO_INTENCION') AND id_padre IS NULL;
    DELETE FROM parroquia.parroquia_parametros WHERE clave IN ('MISA_PROGRAMACION_MESES', 'MISA_DURACION_MINUTOS');
    DELETE FROM parametricas.par_configuracion WHERE clave IN ('MISA_PROGRAMACION_MESES', 'MISA_DURACION_MINUTOS');
  `);
};
