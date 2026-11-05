// Fase 9 (2): personal de la parroquia (módulo 3.19), en el módulo adicional "Personal".
//
// Personal a contrato, eventual o voluntario: la persona se elige de los feligreses y puede vincularse a un usuario
// del sistema. Planilla mensual simple para quienes están a contrato (sueldo proporcional a los días del mes, bonos y
// descuentos a mano); al pagarla sale como gasto de la contabilidad. Los eventuales cobran con pagos sueltos y los
// voluntarios no cobran.
//
// Beneficios sociales calculados según la normativa boliviana, con los números en Configuración: aguinaldo
// proporcional de la gestión, vacaciones según antigüedad (15, 20 o 30 días hábiles), indemnización de un sueldo
// promedio por año trabajado y desahucio de 3 sueldos si hubo despido sin preaviso. Todos exigen 90 días trabajados.
// El sueldo promedio es el de las últimas 3 planillas pagadas o, si no hay, el sueldo vigente.
//
// Turnos de limpieza o mantenimiento: una persona del personal, un ambiente, los días de la semana y la tarea. Quien
// tiene usuario marca en el celular lo que cumplió hoy.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, personal, bienes, comun, contabilidad, parroquia, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const AUD = `id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz`;
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;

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
const REINICIO = 'contabilidad.p_gestion_reinicio(text,boolean,text,integer,integer)';
const reinicio = [[`'ENTREGA_ARQ', 'MEJORA')`, `'ENTREGA_ARQ', 'MEJORA', 'PLANILLA', 'PERSONAL')`]];
const PARCHES = [[REINICIO, reinicio]];

const CLASIFICADORES = {
  TIPO_VINCULO: ['Tipos de vínculo laboral', [['CONTRATO', 'A contrato', { con_sueldo: true }], ['EVENTUAL', 'Eventual'], ['VOLUNTARIO', 'Voluntario']]],
  AREA_PERSONAL: ['Áreas del personal', [['SECRETARIA', 'Secretaría'], ['SACRISTIA', 'Sacristía'], ['LIMPIEZA', 'Limpieza'], ['MANTENIMIENTO', 'Mantenimiento'],
    ['CONTABILIDAD', 'Contabilidad'], ['PASTORAL', 'Pastoral'], ['SEGURIDAD', 'Seguridad'], ['COCINA', 'Cocina'], ['OTRA', 'Otra']]],
  MOTIVO_RETIRO: ['Motivos de retiro del personal', [['RENUNCIA', 'Renuncia'], ['DESPIDO', 'Despido', { desahucio: true }], ['FIN_CONTRATO', 'Fin del contrato'],
    ['JUBILACION', 'Jubilación'], ['FALLECIMIENTO', 'Fallecimiento'], ['OTRO', 'Otro']]],
  CONCEPTO_PAGO_PERSONAL: ['Conceptos de pago al personal', [['JORNAL', 'Jornal o pago eventual'], ['BONO', 'Bono'], ['AGUINALDO', 'Aguinaldo', { beneficio: 'AGUINALDO' }],
    ['VACACIONES', 'Vacaciones no gozadas', { beneficio: 'VACACIONES' }], ['INDEMNIZACION', 'Indemnización', { beneficio: 'INDEMNIZACION' }],
    ['DESAHUCIO', 'Desahucio', { beneficio: 'DESAHUCIO' }], ['OTRO', 'Otro']]],
};

const G = 'PERSONAL_GESTION';
const C = 'CONTABILIDAD_ADMIN';
const TABLAS = {
  PERSONAL: ['personal', 'Personal de la parroquia', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVO', 'Trabajando', 'exito'], ['RETIRADO', 'Retirado', 'neutro']], [
    ['CREAR_PERSONAL', 'Nueva persona', 'person_add', [['INICIAL', 'ACTIVO']], G], ['EDITAR_PERSONAL', 'Editar', 'edit', [['ACTIVO', 'ACTIVO']], G],
    ['RETIRAR_PERSONAL', 'Registrar retiro', 'logout', [['ACTIVO', 'RETIRADO']], G], ['REINCORPORAR_PERSONAL', 'Reincorporar', 'login', [['RETIRADO', 'ACTIVO']], G]]],
  PLANILLAS: ['planillas', 'Planillas mensuales de sueldos', [['INICIAL', 'Inicio del registro', 'neutro'], ['GENERADA', 'Por pagar', 'alerta'], ['PAGADA', 'Pagada', 'exito'], ['ANULADA', 'Anulada', 'neutro']], [
    ['GENERAR_PLANILLA', 'Generar planilla', 'request_page', [['INICIAL', 'GENERADA']], G], ['EDITAR_PLANILLA', 'Guardar', 'edit', [['GENERADA', 'GENERADA']], G],
    ['PAGAR_PLANILLA', 'Pagar', 'payments', [['GENERADA', 'PAGADA']], C], ['ANULAR_PLANILLA', 'Anular', 'block', [['GENERADA', 'ANULADA'], ['PAGADA', 'ANULADA']], C]]],
  PAGOS_PERSONAL: ['pagos', 'Pagos sueltos y beneficios del personal', [['INICIAL', 'Inicio del registro', 'neutro'], ['REGISTRADO', 'Registrado', 'exito'], ['ANULADO', 'Anulado', 'peligro']], [
    ['REGISTRAR_PAGO_PERSONAL', 'Registrar pago', 'payments', [['INICIAL', 'REGISTRADO']], C], ['ANULAR_PAGO_PERSONAL', 'Anular', 'block', [['REGISTRADO', 'ANULADO']], C]]],
  VACACIONES: ['vacaciones', 'Vacaciones del personal', [['INICIAL', 'Inicio del registro', 'neutro'], ['REGISTRADA', 'Registrada', 'exito'], ['ANULADA', 'Anulada', 'neutro']], [
    ['REGISTRAR_VACACION', 'Registrar vacaciones', 'beach_access', [['INICIAL', 'REGISTRADA']], G], ['ANULAR_VACACION', 'Anular', 'block', [['REGISTRADA', 'ANULADA']], G]]],
  TURNOS_LIMPIEZA: ['turnos', 'Turnos de limpieza y mantenimiento', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVO', 'Vigente', 'exito'], ['INACTIVO', 'Inactivo', 'neutro']], [
    ['CREAR_TURNO', 'Nuevo turno', 'add', [['INICIAL', 'ACTIVO']], G], ['EDITAR_TURNO', 'Editar', 'edit', [['ACTIVO', 'ACTIVO']], G],
    ['INHABILITAR_TURNO', 'Inhabilitar', 'block', [['ACTIVO', 'INACTIVO']], G], ['HABILITAR_TURNO', 'Habilitar', 'check_circle', [['INACTIVO', 'ACTIVO']], G]]],
};
const flujo = () => Object.entries(TABLAS).map(([tabla, [nombre, desc, estados, trs]]) => `
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion, modulo_comercial) VALUES (${q(tabla)}, 'PERSONAL', 'personal', ${q(nombre)}, ${q(desc)}, 'PERSONAL');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ${estados.map(([e, d, t], i) => `(${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i})`).join(', ')};
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ${trs.map(([t, d, i], k) => `(${q(tabla)}, ${q(t)}, ${q(d)}, ${q(i)}, ${k + 1})`).join(', ')};
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ${trs.flatMap(([t, , , pasos]) => pasos.map(([a, b]) => `(${q(tabla)}, ${q(a)}, ${q(t)}, ${q(b)})`)).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ${trs.map(([t, , , , r]) => `(${q(r)}, ${q(tabla)}, ${q(t)})`).join(', ')};`).join('\n');

const acciones = (tabla, estado) => `(SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('${tabla}', ${estado}) a)`;
const nombreClas = (col) => `(SELECT c.nombre FROM parametricas.par_clasificador c WHERE c.id_clasificador = ${col})`;
const enGrupo = (grupo, valor) => `EXISTS (SELECT 1 FROM parametricas.f_clasificador('${grupo}') c WHERE c.id = ${valor})`;
const MONTO = `'^[0-9]{1,10}([.][0-9]{1,2})?$'`;
// Validación común de un pago desde una caja o cuenta: deja k, v_medio, v_ref y v_fecha listos.
const VALIDAR_PAGO = `
      SELECT cta.* INTO k FROM contabilidad.cuentas cta JOIN contabilidad.f_cuentas_visibles() vis ON vis.id = cta.id_cuenta WHERE cta.id_cuenta = NULLIF(j ->> 'id_cuenta', '')::integer AND cta.estado = 'ACTIVA';
      IF k.id_cuenta IS NULL THEN notificacion := 'Elija la caja o cuenta de donde sale'; RETURN; END IF;
      SELECT (atributos ->> 'requiere_referencia')::boolean INTO v_requiere FROM parametricas.f_clasificador('MEDIO_PAGO') WHERE id = v_medio;
      IF v_requiere IS NULL THEN notificacion := 'Elija el medio de pago'; RETURN; END IF;
      IF v_requiere AND v_ref IS NULL THEN notificacion := 'Indique el número de referencia o comprobante'; RETURN; END IF;
      v_abierto := GREATEST((SELECT abierto_desde FROM contabilidad.f_limites()), k.fecha_saldo);
      IF v_fecha IS NULL OR v_fecha > contabilidad.f_hoy() THEN notificacion := 'La fecha no puede ser futura'; RETURN; END IF;
      IF contabilidad.f_cerrado(v_p, v_fecha) OR v_fecha < v_abierto THEN notificacion := format('La fecha debe ser desde %s', to_char(v_abierto, 'DD/MM/YYYY')); RETURN; END IF;`;
const VARS_PAGO = `k contabilidad.cuentas%ROWTYPE;
      v_fecha date := NULLIF(j ->> 'fecha', '')::date;
      v_medio integer := NULLIF(j ->> 'id_medio', '')::integer;
      v_ref text := NULLIF(btrim(j ->> 'referencia'), '');
      v_requiere boolean;
      v_abierto date;`;
const ANULAR_CONTABLE = (origen, id) => `
        IF contabilidad.f_documento_reiniciado(v_p, '${origen}', ${id}) THEN notificacion := 'Es anterior al reinicio de la contabilidad: ya no se puede anular'; RETURN; END IF;
        IF contabilidad.f_auto_cerrado(v_p, '${origen}', ${id}) THEN notificacion := 'Su mes está cerrado: el párroco debe reabrirlo'; RETURN; END IF;`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    CREATE SCHEMA personal;
    GRANT USAGE ON SCHEMA personal TO pc_app;
    INSERT INTO workflow.wf_modulos (modulo, nombre, descripcion, icono, orden) VALUES ('PERSONAL', 'Personal', 'Personal de la parroquia, planillas, beneficios y turnos', 'badge', 9);
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES
      ('PERSONAL_CONSULTA', 'PERSONAL', 'Ve el personal, sus sueldos y beneficios'), ('PERSONAL_GESTION', 'PERSONAL', 'Registra el personal, planillas, vacaciones y turnos');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado) VALUES
      ('PARROCO', 'PERSONAL_CONSULTA', true), ('PARROCO', 'PERSONAL_GESTION', true), ('ADMINISTRADOR', 'PERSONAL_CONSULTA', true), ('ADMINISTRADOR', 'PERSONAL_GESTION', true),
      ('CONTADOR', 'PERSONAL_CONSULTA', true);

    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ('PERSONAL_DIAS_MINIMOS', '90', 'Días trabajados para tener derecho a aguinaldo, indemnización y desahucio', true, 'ENTERO', 'SISTEMA'),
      ('PERSONAL_DESAHUCIO_SUELDOS', '3', 'Sueldos de desahucio por despido sin preaviso', true, 'ENTERO', 'SISTEMA'),
      ('PERSONAL_VACACIONES', '1:15,5:20,10:30', 'Días hábiles de vacación por antigüedad (años desde:días)', true, 'TEXTO', 'SISTEMA');

    INSERT INTO contabilidad.categorias (tipo, codigo, nombre, estado, transaccion) VALUES
      ('GASTO', 'SUELDOS_PERSONAL', 'Sueldos y jornales del personal', 'ACTIVA', 'CREAR_CATEGORIA'),
      ('GASTO', 'BENEFICIOS_PERSONAL', 'Beneficios sociales del personal', 'ACTIVA', 'CREAR_CATEGORIA');
    ALTER TABLE contabilidad.movimientos DROP CONSTRAINT movimientos_origen_check,
      ADD CONSTRAINT movimientos_origen_check CHECK (origen IN ('MANUAL', 'COBRO', 'COLECTA', 'PAGO_CLERO', 'AJUSTE', 'ARQUEO', 'ENTREGA_ARQ', 'MEJORA', 'PLANILLA', 'PERSONAL'));

    CREATE TABLE personal.personal (
      id_personal integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      id_persona integer NOT NULL REFERENCES comun.personas (id_persona),
      tipo_vinculo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      area integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      cargo varchar(120),
      fecha_ingreso date NOT NULL,
      fecha_retiro date,
      motivo_retiro integer REFERENCES parametricas.par_clasificador (id_clasificador),
      con_preaviso boolean,
      sueldo_mensual numeric(10, 2) CHECK (sueldo_mensual >= 0),
      id_usuario integer REFERENCES workflow.wf_usuario (id_usuario),
      observaciones varchar(1000),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK (fecha_retiro IS NULL OR fecha_retiro >= fecha_ingreso)
    );
    CREATE UNIQUE INDEX ux_personal_persona ON personal.personal (id_parroquia, id_persona) WHERE estado = 'ACTIVO';

    CREATE TABLE personal.planillas (
      id_planilla integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      periodo date NOT NULL CHECK (extract(day FROM periodo) = 1),
      fecha date,
      id_cuenta integer REFERENCES contabilidad.cuentas (id_cuenta),
      id_medio integer REFERENCES parametricas.par_clasificador (id_clasificador),
      referencia varchar(80),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE UNIQUE INDEX ux_planillas_periodo ON personal.planillas (id_parroquia, periodo) WHERE estado <> 'ANULADA';

    CREATE TABLE personal.planilla_lineas (
      id_linea integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_planilla integer NOT NULL REFERENCES personal.planillas (id_planilla) ON DELETE CASCADE,
      id_personal integer NOT NULL REFERENCES personal.personal (id_personal),
      dias integer NOT NULL CHECK (dias BETWEEN 0 AND 30),
      sueldo numeric(10, 2) NOT NULL CHECK (sueldo >= 0),
      bonos numeric(10, 2) NOT NULL DEFAULT 0 CHECK (bonos >= 0),
      descuentos numeric(10, 2) NOT NULL DEFAULT 0 CHECK (descuentos >= 0),
      detalle varchar(200),
      liquido numeric(10, 2) GENERATED ALWAYS AS (sueldo + bonos - descuentos) STORED,
      CHECK (descuentos <= sueldo + bonos)
    );

    CREATE TABLE personal.pagos (
      id_pago integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      id_personal integer NOT NULL REFERENCES personal.personal (id_personal),
      concepto integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      detalle varchar(200),
      fecha date NOT NULL,
      id_cuenta integer NOT NULL REFERENCES contabilidad.cuentas (id_cuenta),
      id_medio integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      referencia varchar(80),
      monto numeric(10, 2) NOT NULL CHECK (monto > 0),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );

    CREATE TABLE personal.vacaciones (
      id_vacacion integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_personal integer NOT NULL REFERENCES personal.personal (id_personal),
      desde date NOT NULL,
      hasta date NOT NULL,
      dias integer NOT NULL CHECK (dias > 0),
      observacion varchar(300),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK (hasta >= desde)
    );

    CREATE TABLE personal.turnos (
      id_turno integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_personal integer NOT NULL REFERENCES personal.personal (id_personal),
      id_ambiente integer NOT NULL REFERENCES bienes.ambientes (id_ambiente),
      dias smallint[] NOT NULL CHECK (cardinality(dias) BETWEEN 1 AND 7 AND dias <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::smallint[]),
      tarea varchar(200) NOT NULL,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );

    CREATE TABLE personal.turno_registros (
      id_turno integer NOT NULL REFERENCES personal.turnos (id_turno),
      fecha date NOT NULL,
      id_usuario integer NOT NULL REFERENCES workflow.wf_usuario (id_usuario),
      observacion varchar(300),
      registrado_en timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (id_turno, fecha)
    );

    REVOKE ALL ON ALL TABLES IN SCHEMA personal FROM pc_app;
    ${[['personal', 'id_personal'], ['planillas', 'id_planilla'], ['pagos', 'id_pago'], ['vacaciones', 'id_vacacion'], ['turnos', 'id_turno']]
      .map(([t, pk]) => `CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON personal.${t} FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('${pk}');`).join('\n    ')}
  `);

  for (const [grupo, [nombre, hijos]] of Object.entries(CLASIFICADORES)) {
    pgm.sql(`INSERT INTO parametricas.par_clasificador (codigo, nombre, transaccion) VALUES (${q(grupo)}, ${q(nombre)}, 'CREAR_CLASIFICADOR');`);
    hijos.forEach(([c, nm, atr], i) => pgm.sql(`INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, transaccion)
      SELECT id_clasificador, ${q(c)}, ${q(nm)}, ${i + 1}, ${q(JSON.stringify(atr ?? {}))}::jsonb, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = ${q(grupo)} AND id_padre IS NULL;`));
  }

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- cálculos
    CREATE FUNCTION personal.f_ve() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT workflow.f_ctx_parroquia() IS NOT NULL AND workflow.f_tiene_rol('PERSONAL_CONSULTA') AND empresa.f_modulo_habilitado('PERSONAL') $$;

    CREATE FUNCTION personal.f_con_sueldo(p_vinculo integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT COALESCE((SELECT (c.atributos ->> 'con_sueldo')::boolean FROM parametricas.par_clasificador c WHERE c.id_clasificador = p_vinculo), false) $$;

    CREATE FUNCTION personal.f_nombre(p_personal integer) RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT comun.f_nombre(pe) FROM personal.personal x JOIN comun.personas pe ON pe.id_persona = x.id_persona WHERE x.id_personal = p_personal $$;

    -- Días hábiles (lunes a viernes) entre dos fechas.
    CREATE FUNCTION personal.f_dias_habiles(p_desde date, p_hasta date) RETURNS integer
    LANGUAGE sql IMMUTABLE AS $$ SELECT count(*)::integer FROM generate_series(p_desde, p_hasta, interval '1 day') d WHERE extract(isodow FROM d) < 6 $$;

    -- Días de vacación que corresponden en el año de servicio p_anio (1 = el primer año cumplido).
    CREATE FUNCTION personal.f_dias_vacacion(p_anio integer) RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE((SELECT split_part(t, ':', 2)::integer FROM unnest(string_to_array(empresa.f_config_texto('PERSONAL_VACACIONES'), ',')) t
                        WHERE split_part(t, ':', 1) ~ '^[0-9]+$' AND split_part(t, ':', 2) ~ '^[0-9]+$' AND split_part(t, ':', 1)::integer <= p_anio
                        ORDER BY split_part(t, ':', 1)::integer DESC LIMIT 1), 0)
    $$;

    -- Sueldo promedio: el de las últimas 3 planillas pagadas, llevado a 30 días; si no hay, el sueldo vigente.
    CREATE FUNCTION personal.f_promedio(p_personal integer) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT round(COALESCE((SELECT avg((l.sueldo + l.bonos) * 30 / l.dias) FROM (
                SELECT l.* FROM personal.planilla_lineas l JOIN personal.planillas p ON p.id_planilla = l.id_planilla
                 WHERE l.id_personal = p_personal AND p.estado = 'PAGADA' AND l.dias > 0 ORDER BY p.periodo DESC LIMIT 3) l),
             (SELECT sueldo_mensual FROM personal.personal WHERE id_personal = p_personal), 0), 2)
    $$;

    -- Vacaciones: días ganados por cada año cumplido, tomados y saldo.
    CREATE FUNCTION personal.f_vacaciones(p_personal integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH x AS (SELECT p.*, extract(year FROM age(LEAST(COALESCE(p.fecha_retiro, current_date), current_date), p.fecha_ingreso))::integer anios FROM personal.personal p WHERE p.id_personal = p_personal),
           g AS (SELECT COALESCE(sum(personal.f_dias_vacacion(a)), 0)::integer ganados FROM x, generate_series(1, x.anios) a),
           t AS (SELECT COALESCE(sum(v.dias), 0)::integer tomados FROM personal.vacaciones v WHERE v.id_personal = p_personal AND v.estado = 'REGISTRADA')
      SELECT jsonb_build_object('anios', x.anios, 'ganados', g.ganados, 'tomados', t.tomados, 'saldo', g.ganados - t.tomados, 'por_anio', personal.f_dias_vacacion(x.anios + 1))
        FROM x, g, t
    $$;

    -- Beneficios a la fecha (o a la de retiro): calculado, pagado y pendiente. Sólo personal a contrato.
    CREATE FUNCTION personal.f_beneficios(p_personal integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      x personal.personal%ROWTYPE;
      v_hasta date;
      v_prom numeric;
      v_min integer := empresa.f_config_entero('PERSONAL_DIAS_MINIMOS', 90);
      v_total integer;
      v_anio integer;
      v_vac jsonb;
      v_desahucio boolean;
      v_items jsonb := '[]'::jsonb;
      r record;
    BEGIN
      SELECT * INTO x FROM personal.personal WHERE id_personal = p_personal;
      IF x.id_personal IS NULL OR NOT personal.f_con_sueldo(x.tipo_vinculo) THEN RETURN NULL; END IF;
      v_hasta := LEAST(COALESCE(x.fecha_retiro, current_date), current_date);
      v_prom := personal.f_promedio(p_personal);
      v_total := v_hasta - x.fecha_ingreso + 1;
      v_anio := v_hasta - GREATEST(x.fecha_ingreso, date_trunc('year', v_hasta)::date) + 1;
      v_vac := personal.f_vacaciones(p_personal);
      v_desahucio := x.estado = 'RETIRADO' AND NOT COALESCE(x.con_preaviso, false)
                     AND COALESCE((SELECT (c.atributos ->> 'desahucio')::boolean FROM parametricas.par_clasificador c WHERE c.id_clasificador = x.motivo_retiro), false);
      FOR r IN
        SELECT * FROM (VALUES
          ('AGUINALDO', format('Gestión %s: %s %s', extract(year FROM v_hasta), v_anio, CASE WHEN v_anio = 1 THEN 'día' ELSE 'días' END), CASE WHEN v_anio >= v_min THEN v_prom * LEAST(v_anio, 360) / 360 ELSE 0 END,
           (SELECT COALESCE(sum(p.monto), 0) FROM personal.pagos p JOIN parametricas.par_clasificador c ON c.id_clasificador = p.concepto
             WHERE p.id_personal = p_personal AND p.estado = 'REGISTRADO' AND c.codigo = 'AGUINALDO' AND extract(year FROM p.fecha) = extract(year FROM v_hasta))),
          ('INDEMNIZACION', format('%s %s trabajados', v_total, CASE WHEN v_total = 1 THEN 'día' ELSE 'días' END), CASE WHEN v_total >= v_min THEN v_prom * v_total / 360 ELSE 0 END, NULL),
          ('DESAHUCIO', CASE WHEN v_desahucio THEN 'Despido sin preaviso' ELSE 'No corresponde' END, CASE WHEN v_desahucio AND v_total >= v_min THEN v_prom * empresa.f_config_entero('PERSONAL_DESAHUCIO_SUELDOS', 3) ELSE 0 END, NULL),
          ('VACACIONES', format('%s %s sin tomar', GREATEST((v_vac ->> 'saldo')::integer, 0), CASE WHEN (v_vac ->> 'saldo')::integer = 1 THEN 'día hábil' ELSE 'días hábiles' END), GREATEST((v_vac ->> 'saldo')::integer, 0) * v_prom / 30, NULL)) AS t(codigo, base, calculado, pagado_anio)
      LOOP
        v_items := v_items || jsonb_build_object('codigo', r.codigo, 'concepto', (SELECT c.nombre FROM parametricas.f_clasificador('CONCEPTO_PAGO_PERSONAL') c WHERE c.codigo = r.codigo),
          'base', r.base, 'calculado', round(r.calculado, 2),
          'pagado', COALESCE(r.pagado_anio, (SELECT COALESCE(sum(p.monto), 0) FROM personal.pagos p JOIN parametricas.par_clasificador c ON c.id_clasificador = p.concepto
                                                WHERE p.id_personal = p_personal AND p.estado = 'REGISTRADO' AND c.codigo = r.codigo)));
      END LOOP;
      RETURN jsonb_build_object('promedio', v_prom, 'hasta', v_hasta, 'dias_trabajados', v_total, 'retirado', x.estado = 'RETIRADO',
        'items', (SELECT jsonb_agg(i || jsonb_build_object('pendiente', GREATEST((i ->> 'calculado')::numeric - (i ->> 'pagado')::numeric, 0))) FROM jsonb_array_elements(v_items) i));
    END $$;

    -- ---------------------------------------------------------------- consultas
    CREATE FUNCTION personal.f_parametros() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('hoy', l.hoy, 'abierto_desde', l.abierto_desde,
        'ingreso_minimo', (l.hoy - interval '50 years')::date, 'vacacion_maxima', (l.hoy + interval '6 months')::date,
        'periodo_minimo', (date_trunc('month', l.hoy) - interval '12 months')::date, 'periodo_maximo', date_trunc('month', l.hoy)::date,
        'puede_gestionar', workflow.f_tiene_rol('PERSONAL_GESTION'), 'puede_pagar', workflow.f_tiene_rol('CONTABILIDAD_ADMIN'),
        'clasificadores', (SELECT jsonb_object_agg(g, (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'codigo', c.codigo, 'atributos', c.atributos) ORDER BY c.orden), '[]'::jsonb)
                                                     FROM parametricas.f_clasificador(g) c))
                             FROM unnest(ARRAY['TIPO_VINCULO', 'AREA_PERSONAL', 'MOTIVO_RETIRO', 'CONCEPTO_PAGO_PERSONAL']) g),
        'usuarios', (SELECT COALESCE(jsonb_agg(DISTINCT jsonb_build_object('id', u.id_usuario, 'nombre', u.nombres || ' ' || u.apellidos, 'descripcion', u.correo)), '[]'::jsonb)
                       FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_usuario u ON u.id_usuario = pu.id_usuario
                      WHERE pu.id_parroquia = workflow.f_ctx_parroquia() AND pu.estado_wf = 'ACTIVO' AND pu.perfil <> 'TRANSCRIPTOR'),
        'ambientes', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id_ambiente, 'nombre', a.nombre, 'descripcion', i.nombre) ORDER BY i.nombre, a.nombre), '[]'::jsonb)
                        FROM bienes.ambientes a JOIN bienes.inmuebles i ON i.id_inmueble = a.id_inmueble
                       WHERE i.id_parroquia = workflow.f_ctx_parroquia() AND a.estado = 'ACTIVO' AND i.estado = 'ACTIVO'),
        'personal', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id_personal, 'nombre', personal.f_nombre(x.id_personal), 'descripcion', ${nombreClas('x.area')}) ORDER BY personal.f_nombre(x.id_personal)), '[]'::jsonb)
                       FROM personal.personal x WHERE x.id_parroquia = workflow.f_ctx_parroquia() AND x.estado = 'ACTIVO'),
        'cuentas', CASE WHEN workflow.f_tiene_rol('CONTABILIDAD_ADMIN') THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', v.id, 'nombre', v.nombre, 'descripcion', v.tipo_nombre || ' · Bs ' || to_char(v.saldo, 'FM999G999G990D00'), 'fecha_saldo', v.fecha_saldo)), '[]'::jsonb)
                      FROM contabilidad.f_cuentas_visibles() v WHERE v.estado = 'ACTIVA') ELSE '[]'::jsonb END,
        'medios', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', m.id, 'nombre', m.nombre, 'requiere_referencia', (m.atributos ->> 'requiere_referencia')::boolean) ORDER BY m.orden), '[]'::jsonb) FROM parametricas.f_clasificador('MEDIO_PAGO') m),
        'nuevo', ${acciones('PERSONAL', "'INICIAL'")}, 'nueva_planilla', ${acciones('PLANILLAS', "'INICIAL'")}, 'nuevo_turno', ${acciones('TURNOS_LIMPIEZA', "'INICIAL'")})
        FROM contabilidad.f_limites() l
       WHERE personal.f_ve()
    $$;

    CREATE FUNCTION personal.f_listar_personal()
    RETURNS TABLE (id integer, nombre text, vinculo varchar, con_sueldo boolean, area varchar, cargo varchar, fecha_ingreso date, fecha_retiro date, sueldo_mensual numeric,
                   tiene_usuario boolean, estado varchar, estado_descripcion varchar, estado_tono varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT x.id_personal, personal.f_nombre(x.id_personal), ${nombreClas('x.tipo_vinculo')}, personal.f_con_sueldo(x.tipo_vinculo), ${nombreClas('x.area')}, x.cargo,
             x.fecha_ingreso, x.fecha_retiro, x.sueldo_mensual, x.id_usuario IS NOT NULL, x.estado, e.descripcion, e.tono
        FROM personal.personal x JOIN workflow.wf_estados e ON e.tabla = 'PERSONAL' AND e.estado = x.estado
       WHERE x.id_parroquia = workflow.f_ctx_parroquia() AND personal.f_ve()
       ORDER BY x.estado, 2
    $$;

    CREATE FUNCTION personal.f_personal(p_id integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT to_jsonb(x) - 'id_creado_por' - 'id_modificado_por' || jsonb_build_object(
        'nombre', personal.f_nombre(x.id_personal), 'vinculo', ${nombreClas('x.tipo_vinculo')}, 'con_sueldo', personal.f_con_sueldo(x.tipo_vinculo), 'area_nombre', ${nombreClas('x.area')},
        'motivo_nombre', ${nombreClas('x.motivo_retiro')}, 'usuario', (SELECT u.nombres || ' ' || u.apellidos || ' · ' || u.correo FROM workflow.wf_usuario u WHERE u.id_usuario = x.id_usuario),
        'estado_descripcion', e.descripcion, 'estado_tono', e.tono, 'acciones', ${acciones('PERSONAL', 'x.estado')},
        'vacaciones', personal.f_vacaciones(x.id_personal), 'beneficios', personal.f_beneficios(x.id_personal),
        'vacaciones_tomadas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', v.id_vacacion, 'desde', v.desde, 'hasta', v.hasta, 'dias', v.dias, 'observacion', v.observacion, 'motivo', v.motivo,
                                  'estado', v.estado, 'estado_descripcion', ev.descripcion, 'estado_tono', ev.tono, 'acciones', ${acciones('VACACIONES', 'v.estado')}) ORDER BY v.desde DESC), '[]'::jsonb)
                                 FROM personal.vacaciones v JOIN workflow.wf_estados ev ON ev.tabla = 'VACACIONES' AND ev.estado = v.estado WHERE v.id_personal = x.id_personal),
        'nueva_vacacion', ${acciones('VACACIONES', "'INICIAL'")},
        'pagos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p.id_pago, 'fecha', p.fecha, 'concepto', ${nombreClas('p.concepto')}, 'detalle', p.detalle, 'monto', p.monto, 'cuenta', k.nombre,
                     'motivo', p.motivo, 'estado', p.estado, 'estado_descripcion', ep.descripcion, 'estado_tono', ep.tono, 'acciones', ${acciones('PAGOS_PERSONAL', 'p.estado')}) ORDER BY p.fecha DESC, p.id_pago DESC), '[]'::jsonb)
                    FROM personal.pagos p JOIN contabilidad.cuentas k ON k.id_cuenta = p.id_cuenta JOIN workflow.wf_estados ep ON ep.tabla = 'PAGOS_PERSONAL' AND ep.estado = p.estado
                   WHERE p.id_personal = x.id_personal),
        'planillas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('periodo', p.periodo, 'liquido', l.liquido, 'estado', p.estado) ORDER BY p.periodo DESC), '[]'::jsonb)
                        FROM personal.planilla_lineas l JOIN personal.planillas p ON p.id_planilla = l.id_planilla WHERE l.id_personal = x.id_personal AND p.estado <> 'ANULADA'),
        'turnos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id_turno, 'ambiente', a.nombre, 'dias', t.dias, 'tarea', t.tarea, 'estado', t.estado)), '[]'::jsonb)
                     FROM personal.turnos t JOIN bienes.ambientes a ON a.id_ambiente = t.id_ambiente WHERE t.id_personal = x.id_personal),
        'puede_pagar', workflow.f_obtener_siguiente_estado('INICIAL', 'REGISTRAR_PAGO_PERSONAL', 'PAGOS_PERSONAL') IS NOT NULL)
        FROM personal.personal x JOIN workflow.wf_estados e ON e.tabla = 'PERSONAL' AND e.estado = x.estado
       WHERE x.id_personal = p_id AND x.id_parroquia = workflow.f_ctx_parroquia() AND personal.f_ve()
    $$;

    CREATE FUNCTION personal.f_listar_planillas()
    RETURNS TABLE (id integer, periodo date, personas bigint, total numeric, fecha date, cuenta varchar, motivo varchar, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT p.id_planilla, p.periodo, (SELECT count(*) FROM personal.planilla_lineas l WHERE l.id_planilla = p.id_planilla),
             (SELECT COALESCE(sum(l.liquido), 0) FROM personal.planilla_lineas l WHERE l.id_planilla = p.id_planilla), p.fecha, k.nombre, p.motivo,
             p.estado, e.descripcion, e.tono, ${acciones('PLANILLAS', 'p.estado')}
        FROM personal.planillas p LEFT JOIN contabilidad.cuentas k ON k.id_cuenta = p.id_cuenta JOIN workflow.wf_estados e ON e.tabla = 'PLANILLAS' AND e.estado = p.estado
       WHERE p.id_parroquia = workflow.f_ctx_parroquia() AND personal.f_ve()
       ORDER BY p.periodo DESC, p.id_planilla DESC
    $$;

    CREATE FUNCTION personal.f_planilla(p_id integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('id', p.id_planilla, 'periodo', p.periodo, 'estado', p.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono, 'motivo', p.motivo,
        'fecha', p.fecha, 'cuenta', (SELECT k.nombre FROM contabilidad.cuentas k WHERE k.id_cuenta = p.id_cuenta), 'acciones', ${acciones('PLANILLAS', 'p.estado')},
        'total', (SELECT COALESCE(sum(l.liquido), 0) FROM personal.planilla_lineas l WHERE l.id_planilla = p.id_planilla),
        'lineas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', l.id_linea, 'id_personal', l.id_personal, 'nombre', personal.f_nombre(l.id_personal), 'cargo', x.cargo,
                      'dias', l.dias, 'sueldo', l.sueldo, 'bonos', l.bonos, 'descuentos', l.descuentos, 'detalle', l.detalle, 'liquido', l.liquido) ORDER BY personal.f_nombre(l.id_personal)), '[]'::jsonb)
                     FROM personal.planilla_lineas l JOIN personal.personal x ON x.id_personal = l.id_personal WHERE l.id_planilla = p.id_planilla))
        FROM personal.planillas p JOIN workflow.wf_estados e ON e.tabla = 'PLANILLAS' AND e.estado = p.estado
       WHERE p.id_planilla = p_id AND p.id_parroquia = workflow.f_ctx_parroquia() AND personal.f_ve()
    $$;

    CREATE FUNCTION personal.f_listar_turnos(p_desde date) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id_turno, 'id_personal', t.id_personal, 'persona', personal.f_nombre(t.id_personal), 'id_ambiente', t.id_ambiente,
               'ambiente', a.nombre, 'inmueble', i.nombre, 'dias', t.dias, 'tarea', t.tarea, 'estado', t.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
               'acciones', ${acciones('TURNOS_LIMPIEZA', 't.estado')},
               'cumplidos', (SELECT COALESCE(jsonb_agg(r.fecha ORDER BY r.fecha), '[]'::jsonb) FROM personal.turno_registros r WHERE r.id_turno = t.id_turno AND r.fecha BETWEEN p_desde AND p_desde + 6))
             ORDER BY t.estado, i.nombre, a.nombre), '[]'::jsonb)
        FROM personal.turnos t JOIN personal.personal x ON x.id_personal = t.id_personal JOIN bienes.ambientes a ON a.id_ambiente = t.id_ambiente
        JOIN bienes.inmuebles i ON i.id_inmueble = a.id_inmueble JOIN workflow.wf_estados e ON e.tabla = 'TURNOS_LIMPIEZA' AND e.estado = t.estado
       WHERE x.id_parroquia = workflow.f_ctx_parroquia() AND personal.f_ve()
    $$;

    -- Lo que le toca hoy a quien entra, si es parte del personal y tiene usuario.
    CREATE FUNCTION personal.f_mis_tareas() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id_turno, 'ambiente', a.nombre, 'inmueble', i.nombre, 'tarea', t.tarea,
               'cumplido', EXISTS (SELECT 1 FROM personal.turno_registros r WHERE r.id_turno = t.id_turno AND r.fecha = contabilidad.f_hoy())) ORDER BY i.nombre, a.nombre), '[]'::jsonb)
        FROM personal.turnos t JOIN personal.personal x ON x.id_personal = t.id_personal JOIN bienes.ambientes a ON a.id_ambiente = t.id_ambiente JOIN bienes.inmuebles i ON i.id_inmueble = a.id_inmueble
       WHERE x.id_parroquia = workflow.f_ctx_parroquia() AND x.id_usuario = workflow.f_ctx_usuario() AND x.estado = 'ACTIVO' AND t.estado = 'ACTIVO'
         AND extract(isodow FROM contabilidad.f_hoy())::smallint = ANY (t.dias) AND empresa.f_modulo_habilitado('PERSONAL')
    $$;

    -- ---------------------------------------------------------------- gestión
    CREATE PROCEDURE personal.p_gestion_personal(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      x personal.personal%ROWTYPE;
      v_sig varchar;
      v_ingreso date;
      v_retiro date;
      v_usuario integer := NULLIF(j ->> 'id_usuario', '')::integer;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO x FROM personal.personal WHERE id_personal = NULLIF(j ->> 'id', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(x.estado, 'INICIAL'), v_tr, 'PERSONAL');
      IF v_sig IS NULL OR (x.id_personal IS NULL AND v_tr <> 'CREAR_PERSONAL') THEN ${DENEGADO} END IF;

      IF v_tr IN ('CREAR_PERSONAL', 'EDITAR_PERSONAL') THEN
        IF x.id_personal IS NULL AND NOT EXISTS (SELECT 1 FROM comun.personas pe WHERE pe.id_persona = NULLIF(j ->> 'id_persona', '')::integer AND pe.id_fusionada_en IS NULL
                                                    AND pe.id_parroquia IN (SELECT parroquia.f_parroquias_hermanas())) THEN
          notificacion := 'Elija a la persona de los feligreses'; RETURN;
        END IF;
        IF x.id_personal IS NULL AND EXISTS (SELECT 1 FROM personal.personal WHERE id_parroquia = v_p AND id_persona = (j ->> 'id_persona')::integer AND estado = 'ACTIVO') THEN
          notificacion := 'Esa persona ya es parte del personal'; RETURN;
        END IF;
        IF NOT ${enGrupo('TIPO_VINCULO', "NULLIF(j ->> 'tipo_vinculo', '')::integer")} THEN notificacion := 'Elija el vínculo: a contrato, eventual o voluntario'; RETURN; END IF;
        IF NOT ${enGrupo('AREA_PERSONAL', "NULLIF(j ->> 'area', '')::integer")} THEN notificacion := 'Elija el área'; RETURN; END IF;
        IF length(COALESCE(j ->> 'cargo', '')) > 120 OR length(COALESCE(j ->> 'observaciones', '')) > 1000 THEN notificacion := 'El cargo o las observaciones son demasiado largos'; RETURN; END IF;
        BEGIN
          v_ingreso := (j ->> 'fecha_ingreso')::date;
        EXCEPTION WHEN OTHERS THEN notificacion := 'Indique la fecha de ingreso'; RETURN;
        END;
        IF v_ingreso IS NULL OR v_ingreso > current_date OR v_ingreso < current_date - interval '50 years' THEN notificacion := 'La fecha de ingreso debe estar entre hace 50 años y hoy'; RETURN; END IF;
        IF personal.f_con_sueldo((j ->> 'tipo_vinculo')::integer) THEN
          IF COALESCE(j ->> 'sueldo_mensual', '') !~ ${MONTO} OR (j ->> 'sueldo_mensual')::numeric <= 0 THEN notificacion := 'Indique el sueldo mensual'; RETURN; END IF;
        END IF;
        IF v_usuario IS NOT NULL AND NOT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario WHERE id_usuario = v_usuario AND id_parroquia = v_p AND estado_wf = 'ACTIVO') THEN
          notificacion := 'Elija un usuario con acceso a la parroquia'; RETURN;
        END IF;
        IF x.id_personal IS NULL THEN
          INSERT INTO personal.personal (id_parroquia, id_persona, tipo_vinculo, area, fecha_ingreso, estado, transaccion, id_creado_por)
          VALUES (v_p, (j ->> 'id_persona')::integer, (j ->> 'tipo_vinculo')::integer, (j ->> 'area')::integer, v_ingreso, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING * INTO x;
        END IF;
        UPDATE personal.personal SET tipo_vinculo = (j ->> 'tipo_vinculo')::integer, area = (j ->> 'area')::integer, cargo = NULLIF(btrim(j ->> 'cargo'), ''), fecha_ingreso = v_ingreso,
               sueldo_mensual = CASE WHEN personal.f_con_sueldo((j ->> 'tipo_vinculo')::integer) THEN (j ->> 'sueldo_mensual')::numeric END, id_usuario = v_usuario,
               observaciones = NULLIF(btrim(j ->> 'observaciones'), ''), transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_personal = x.id_personal;
        datoadicional := x.id_personal; correcto := true; codigoresultado := 200; notificacion := 'Datos guardados'; RETURN;
      END IF;

      IF v_tr = 'RETIRAR_PERSONAL' THEN
        BEGIN
          v_retiro := (j ->> 'fecha_retiro')::date;
        EXCEPTION WHEN OTHERS THEN notificacion := 'Indique la fecha de retiro'; RETURN;
        END;
        IF v_retiro IS NULL OR v_retiro < x.fecha_ingreso OR v_retiro > current_date THEN notificacion := 'La fecha de retiro debe estar entre el ingreso y hoy'; RETURN; END IF;
        IF NOT ${enGrupo('MOTIVO_RETIRO', "NULLIF(j ->> 'motivo_retiro', '')::integer")} THEN notificacion := 'Elija el motivo del retiro'; RETURN; END IF;
        UPDATE personal.personal SET estado = v_sig, transaccion = v_tr, fecha_retiro = v_retiro, motivo_retiro = (j ->> 'motivo_retiro')::integer,
               con_preaviso = COALESCE((j ->> 'con_preaviso')::boolean, false), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_personal = x.id_personal;
        UPDATE personal.turnos SET estado = 'INACTIVO', transaccion = v_tr WHERE id_personal = x.id_personal AND estado = 'ACTIVO';
        datoadicional := x.id_personal; correcto := true; codigoresultado := 200; notificacion := 'Retiro registrado: revise los beneficios que corresponden'; RETURN;
      END IF;

      IF EXISTS (SELECT 1 FROM personal.personal WHERE id_parroquia = v_p AND id_persona = x.id_persona AND estado = 'ACTIVO') THEN notificacion := 'Esa persona ya es parte del personal'; RETURN; END IF;
      UPDATE personal.personal SET estado = v_sig, transaccion = v_tr, fecha_retiro = NULL, motivo_retiro = NULL, con_preaviso = NULL,
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_personal = x.id_personal;
      datoadicional := x.id_personal; correcto := true; codigoresultado := 200; notificacion := 'Persona reincorporada';
    END $procedure$;

    CREATE PROCEDURE personal.p_gestion_planilla(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      pl personal.planillas%ROWTYPE;
      v_sig varchar;
      v_periodo date;
      v_fin date;
      v_total numeric;
      l jsonb;
      ${VARS_PAGO}
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO pl FROM personal.planillas WHERE id_planilla = NULLIF(j ->> 'id', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(pl.estado, 'INICIAL'), v_tr, 'PLANILLAS');
      IF v_sig IS NULL OR (pl.id_planilla IS NULL AND v_tr <> 'GENERAR_PLANILLA') THEN ${DENEGADO} END IF;

      IF v_tr = 'GENERAR_PLANILLA' THEN
        BEGIN
          v_periodo := date_trunc('month', (j ->> 'periodo')::date)::date;
        EXCEPTION WHEN OTHERS THEN notificacion := 'Elija el mes'; RETURN;
        END;
        IF v_periodo IS NULL OR v_periodo > date_trunc('month', contabilidad.f_hoy()) OR v_periodo < date_trunc('month', contabilidad.f_hoy()) - interval '12 months' THEN
          notificacion := 'El mes debe estar entre hace 12 meses y el actual'; RETURN;
        END IF;
        IF EXISTS (SELECT 1 FROM personal.planillas WHERE id_parroquia = v_p AND periodo = v_periodo AND estado <> 'ANULADA') THEN notificacion := 'Ya hay una planilla de ese mes'; RETURN; END IF;
        v_fin := (v_periodo + interval '1 month' - interval '1 day')::date;
        IF NOT EXISTS (SELECT 1 FROM personal.personal x WHERE x.id_parroquia = v_p AND personal.f_con_sueldo(x.tipo_vinculo) AND x.fecha_ingreso <= v_fin
                         AND (x.fecha_retiro IS NULL OR x.fecha_retiro >= v_periodo)) THEN
          notificacion := 'No hay personal a contrato en ese mes'; RETURN;
        END IF;
        INSERT INTO personal.planillas (id_parroquia, periodo, estado, transaccion, id_creado_por) VALUES (v_p, v_periodo, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING * INTO pl;
        -- Mes comercial de 30 días: quien entra o sale en el mes cobra los días que trabajó.
        INSERT INTO personal.planilla_lineas (id_planilla, id_personal, dias, sueldo)
        SELECT pl.id_planilla, x.id_personal, d.dias, round(x.sueldo_mensual * d.dias / 30, 2)
          FROM personal.personal x,
               LATERAL (SELECT CASE WHEN x.fecha_ingreso <= v_periodo AND COALESCE(x.fecha_retiro, v_fin) >= v_fin THEN 30
                                    ELSE LEAST(30, LEAST(COALESCE(x.fecha_retiro, v_fin), v_fin) - GREATEST(x.fecha_ingreso, v_periodo) + 1) END AS dias) d
         WHERE x.id_parroquia = v_p AND personal.f_con_sueldo(x.tipo_vinculo) AND x.fecha_ingreso <= v_fin AND (x.fecha_retiro IS NULL OR x.fecha_retiro >= v_periodo);
        datoadicional := pl.id_planilla; correcto := true; codigoresultado := 200; notificacion := format('Planilla de %s generada', to_char(v_periodo, 'MM/YYYY')); RETURN;
      END IF;

      IF v_tr = 'EDITAR_PLANILLA' THEN
        FOR l IN SELECT * FROM jsonb_array_elements(COALESCE(j -> 'lineas', '[]'::jsonb)) LOOP
          IF NOT EXISTS (SELECT 1 FROM personal.planilla_lineas WHERE id_linea = NULLIF(l ->> 'id', '')::integer AND id_planilla = pl.id_planilla) THEN notificacion := 'Una línea no es de esta planilla'; RETURN; END IF;
          IF COALESCE(NULLIF(l ->> 'bonos', ''), '0') !~ ${MONTO} OR COALESCE(NULLIF(l ->> 'descuentos', ''), '0') !~ ${MONTO} THEN notificacion := 'Revise bonos y descuentos'; RETURN; END IF;
          IF length(COALESCE(l ->> 'detalle', '')) > 200 THEN notificacion := 'El detalle es demasiado largo'; RETURN; END IF;
          IF COALESCE(NULLIF(l ->> 'descuentos', ''), '0')::numeric > (SELECT sueldo FROM personal.planilla_lineas WHERE id_linea = (l ->> 'id')::integer) + COALESCE(NULLIF(l ->> 'bonos', ''), '0')::numeric THEN
            notificacion := 'Los descuentos no pueden pasar del sueldo más los bonos'; RETURN;
          END IF;
        END LOOP;
        UPDATE personal.planilla_lineas x SET bonos = COALESCE(NULLIF(l2 ->> 'bonos', ''), '0')::numeric, descuentos = COALESCE(NULLIF(l2 ->> 'descuentos', ''), '0')::numeric, detalle = NULLIF(btrim(l2 ->> 'detalle'), '')
          FROM jsonb_array_elements(COALESCE(j -> 'lineas', '[]'::jsonb)) l2 WHERE x.id_linea = (l2 ->> 'id')::integer AND x.id_planilla = pl.id_planilla;
        UPDATE personal.planillas SET transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_planilla = pl.id_planilla;
        datoadicional := pl.id_planilla; correcto := true; codigoresultado := 200; notificacion := 'Planilla guardada'; RETURN;
      END IF;

      IF v_tr = 'PAGAR_PLANILLA' THEN
        SELECT COALESCE(sum(liquido), 0) INTO v_total FROM personal.planilla_lineas WHERE id_planilla = pl.id_planilla;
        IF v_total <= 0 THEN notificacion := 'La planilla no tiene nada que pagar'; RETURN; END IF;
        ${VALIDAR_PAGO}
        UPDATE personal.planillas SET estado = v_sig, transaccion = v_tr, fecha = v_fecha, id_cuenta = k.id_cuenta, id_medio = v_medio, referencia = left(v_ref, 80),
               id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_planilla = pl.id_planilla;
        PERFORM contabilidad.f_mov_auto(v_p, 'PLANILLA', pl.id_planilla, 'GASTO', 'SUELDOS_PERSONAL', k.id_cuenta, v_fecha, v_total, v_medio, v_ref, 'Planilla de sueldos ' || to_char(pl.periodo, 'MM/YYYY'));
        datoadicional := pl.id_planilla; correcto := true; codigoresultado := 200; notificacion := format('Planilla pagada: Bs %s', to_char(v_total, 'FM999G999G990D00')); RETURN;
      END IF;

      IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
      IF pl.estado = 'PAGADA' THEN ${ANULAR_CONTABLE('PLANILLA', 'pl.id_planilla')}
        PERFORM contabilidad.f_mov_anular('PLANILLA', pl.id_planilla, 'Planilla anulada: ' || btrim(j ->> 'motivo'));
      END IF;
      UPDATE personal.planillas SET estado = v_sig, transaccion = v_tr, motivo = left(btrim(j ->> 'motivo'), 300), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_planilla = pl.id_planilla;
      datoadicional := pl.id_planilla; correcto := true; codigoresultado := 200; notificacion := 'Planilla anulada';
    END $procedure$;

    CREATE PROCEDURE personal.p_gestion_pago_personal(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      pg personal.pagos%ROWTYPE;
      x personal.personal%ROWTYPE;
      c record;
      v_sig varchar;
      v_monto numeric := round(NULLIF(j ->> 'monto', '')::numeric, 2);
      ${VARS_PAGO}
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO pg FROM personal.pagos WHERE id_pago = NULLIF(j ->> 'id', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(pg.estado, 'INICIAL'), v_tr, 'PAGOS_PERSONAL');
      IF v_sig IS NULL OR (pg.id_pago IS NULL AND v_tr <> 'REGISTRAR_PAGO_PERSONAL') THEN ${DENEGADO} END IF;

      IF v_tr = 'ANULAR_PAGO_PERSONAL' THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
        ${ANULAR_CONTABLE('PERSONAL', 'pg.id_pago')}
        UPDATE personal.pagos SET estado = v_sig, transaccion = v_tr, motivo = left(btrim(j ->> 'motivo'), 300), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_pago = pg.id_pago;
        PERFORM contabilidad.f_mov_anular('PERSONAL', pg.id_pago, 'Pago anulado: ' || btrim(j ->> 'motivo'));
        datoadicional := pg.id_pago; correcto := true; codigoresultado := 200; notificacion := 'Pago anulado'; RETURN;
      END IF;

      SELECT * INTO x FROM personal.personal WHERE id_personal = NULLIF(j ->> 'id_personal', '')::integer AND id_parroquia = v_p;
      IF x.id_personal IS NULL THEN notificacion := 'Elija a la persona'; RETURN; END IF;
      SELECT cc.id, cc.codigo, cc.nombre, cc.atributos INTO c FROM parametricas.f_clasificador('CONCEPTO_PAGO_PERSONAL') cc WHERE cc.id = NULLIF(j ->> 'concepto', '')::integer;
      IF c.id IS NULL THEN notificacion := 'Elija el concepto'; RETURN; END IF;
      IF c.atributos ? 'beneficio' AND NOT personal.f_con_sueldo(x.tipo_vinculo) THEN notificacion := 'Los beneficios sociales son para el personal a contrato'; RETURN; END IF;
      IF v_monto IS NULL OR v_monto <= 0 THEN notificacion := 'Indique un monto mayor a 0'; RETURN; END IF;
      IF length(COALESCE(j ->> 'detalle', '')) > 200 THEN notificacion := 'El detalle es demasiado largo'; RETURN; END IF;
      ${VALIDAR_PAGO}
      INSERT INTO personal.pagos (id_parroquia, id_personal, concepto, detalle, fecha, id_cuenta, id_medio, referencia, monto, estado, transaccion, id_creado_por)
      VALUES (v_p, x.id_personal, c.id, NULLIF(btrim(j ->> 'detalle'), ''), v_fecha, k.id_cuenta, v_medio, left(v_ref, 80), v_monto, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING * INTO pg;
      PERFORM contabilidad.f_mov_auto(v_p, 'PERSONAL', pg.id_pago, 'GASTO', CASE WHEN c.atributos ? 'beneficio' THEN 'BENEFICIOS_PERSONAL' ELSE 'SUELDOS_PERSONAL' END,
        k.id_cuenta, v_fecha, v_monto, v_medio, v_ref, c.nombre || ': ' || personal.f_nombre(x.id_personal));
      datoadicional := pg.id_pago; correcto := true; codigoresultado := 200; notificacion := 'Pago registrado';
    END $procedure$;

    CREATE PROCEDURE personal.p_gestion_vacacion(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      v personal.vacaciones%ROWTYPE;
      x personal.personal%ROWTYPE;
      v_sig varchar;
      v_desde date;
      v_hasta date;
      v_dias integer;
      v_saldo integer;
    BEGIN
      SELECT y.* INTO v FROM personal.vacaciones y JOIN personal.personal z ON z.id_personal = y.id_personal WHERE y.id_vacacion = NULLIF(j ->> 'id', '')::integer AND z.id_parroquia = v_p FOR UPDATE OF y;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(v.estado, 'INICIAL'), v_tr, 'VACACIONES');
      IF v_p IS NULL OR v_sig IS NULL OR (v.id_vacacion IS NULL AND v_tr <> 'REGISTRAR_VACACION') THEN ${DENEGADO} END IF;
      IF v_tr = 'ANULAR_VACACION' THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
        UPDATE personal.vacaciones SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_vacacion = v.id_vacacion;
        datoadicional := v.id_vacacion; correcto := true; codigoresultado := 200; notificacion := 'Vacación anulada'; RETURN;
      END IF;
      SELECT * INTO x FROM personal.personal WHERE id_personal = NULLIF(j ->> 'id_personal', '')::integer AND id_parroquia = v_p;
      IF x.id_personal IS NULL OR NOT personal.f_con_sueldo(x.tipo_vinculo) THEN notificacion := 'Las vacaciones son para el personal a contrato'; RETURN; END IF;
      BEGIN
        v_desde := (j ->> 'desde')::date; v_hasta := (j ->> 'hasta')::date;
      EXCEPTION WHEN OTHERS THEN notificacion := 'Indique desde y hasta'; RETURN;
      END;
      IF v_desde IS NULL OR v_hasta IS NULL OR v_desde < x.fecha_ingreso OR v_hasta > current_date + interval '6 months' OR v_hasta < v_desde THEN
        notificacion := 'Las fechas deben ir desde el ingreso hasta 6 meses adelante, y el fin no antes del inicio'; RETURN;
      END IF;
      IF EXISTS (SELECT 1 FROM personal.vacaciones WHERE id_personal = x.id_personal AND estado = 'REGISTRADA' AND daterange(desde, hasta, '[]') && daterange(v_desde, v_hasta, '[]')) THEN
        notificacion := 'Se cruza con otras vacaciones registradas'; RETURN;
      END IF;
      v_dias := personal.f_dias_habiles(v_desde, v_hasta);
      IF v_dias = 0 THEN notificacion := 'Elija al menos un día hábil'; RETURN; END IF;
      v_saldo := (personal.f_vacaciones(x.id_personal) ->> 'saldo')::integer;
      IF v_dias > v_saldo THEN notificacion := format('Son %s días hábiles y le quedan %s', v_dias, GREATEST(v_saldo, 0)); RETURN; END IF;
      IF length(COALESCE(j ->> 'observacion', '')) > 300 THEN notificacion := 'La observación es demasiado larga'; RETURN; END IF;
      INSERT INTO personal.vacaciones (id_personal, desde, hasta, dias, observacion, estado, transaccion, id_creado_por)
      VALUES (x.id_personal, v_desde, v_hasta, v_dias, NULLIF(btrim(j ->> 'observacion'), ''), v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING id_vacacion INTO datoadicional;
      correcto := true; codigoresultado := 200; notificacion := format('Vacaciones registradas: %s días hábiles. Le quedan %s', v_dias, v_saldo - v_dias);
    END $procedure$;

    CREATE PROCEDURE personal.p_gestion_turno(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      t personal.turnos%ROWTYPE;
      v_sig varchar;
      v_dias smallint[];
    BEGIN
      SELECT y.* INTO t FROM personal.turnos y JOIN personal.personal z ON z.id_personal = y.id_personal WHERE y.id_turno = NULLIF(j ->> 'id', '')::integer AND z.id_parroquia = v_p FOR UPDATE OF y;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(t.estado, 'INICIAL'), v_tr, 'TURNOS_LIMPIEZA');
      IF v_p IS NULL OR v_sig IS NULL OR (t.id_turno IS NULL AND v_tr <> 'CREAR_TURNO') THEN ${DENEGADO} END IF;
      IF v_tr IN ('CREAR_TURNO', 'EDITAR_TURNO') THEN
        IF NOT EXISTS (SELECT 1 FROM personal.personal WHERE id_personal = NULLIF(j ->> 'id_personal', '')::integer AND id_parroquia = v_p AND estado = 'ACTIVO') THEN notificacion := 'Elija a una persona del personal'; RETURN; END IF;
        IF NOT EXISTS (SELECT 1 FROM bienes.ambientes a JOIN bienes.inmuebles i ON i.id_inmueble = a.id_inmueble WHERE a.id_ambiente = NULLIF(j ->> 'id_ambiente', '')::integer AND i.id_parroquia = v_p AND a.estado = 'ACTIVO') THEN
          notificacion := 'Elija un ambiente habilitado'; RETURN;
        END IF;
        SELECT array_agg(DISTINCT d::smallint ORDER BY d::smallint) INTO v_dias FROM jsonb_array_elements_text(COALESCE(j -> 'dias', '[]'::jsonb)) d WHERE d ~ '^[1-7]$';
        IF v_dias IS NULL THEN notificacion := 'Elija al menos un día de la semana'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'tarea', ''))) NOT BETWEEN 3 AND 200 THEN notificacion := 'Indique la tarea'; RETURN; END IF;
        IF t.id_turno IS NULL THEN
          INSERT INTO personal.turnos (id_personal, id_ambiente, dias, tarea, estado, transaccion, id_creado_por)
          VALUES ((j ->> 'id_personal')::integer, (j ->> 'id_ambiente')::integer, v_dias, btrim(j ->> 'tarea'), v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING id_turno INTO datoadicional;
        ELSE
          UPDATE personal.turnos SET id_personal = (j ->> 'id_personal')::integer, id_ambiente = (j ->> 'id_ambiente')::integer, dias = v_dias, tarea = btrim(j ->> 'tarea'), transaccion = v_tr,
                 id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_turno = t.id_turno;
          datoadicional := t.id_turno;
        END IF;
        correcto := true; codigoresultado := 200; notificacion := 'Turno guardado'; RETURN;
      END IF;
      IF v_tr = 'HABILITAR_TURNO' AND NOT EXISTS (SELECT 1 FROM personal.personal WHERE id_personal = t.id_personal AND estado = 'ACTIVO') THEN notificacion := 'La persona ya no es parte del personal'; RETURN; END IF;
      UPDATE personal.turnos SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_turno = t.id_turno;
      datoadicional := t.id_turno; correcto := true; codigoresultado := 200; notificacion := 'Turno actualizado';
    END $procedure$;

    -- Quien hace la tarea marca que la cumplió hoy, desde su usuario.
    CREATE PROCEDURE personal.p_marcar_tarea(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE j jsonb := p_json::jsonb;
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(personal.f_mis_tareas()) x WHERE (x ->> 'id')::integer = NULLIF(j ->> 'id_turno', '')::integer) THEN
        notificacion := 'Esa tarea no le toca hoy'; RETURN;
      END IF;
      IF length(COALESCE(j ->> 'observacion', '')) > 300 THEN notificacion := 'La observación es demasiado larga'; RETURN; END IF;
      INSERT INTO personal.turno_registros (id_turno, fecha, id_usuario, observacion)
      VALUES ((j ->> 'id_turno')::integer, contabilidad.f_hoy(), workflow.f_ctx_usuario(), NULLIF(btrim(j ->> 'observacion'), '')) ON CONFLICT DO NOTHING;
      datoadicional := (j ->> 'id_turno')::integer; correcto := true; codigoresultado := 200; notificacion := 'Tarea marcada como cumplida';
    END $procedure$;

    -- ---------------------------------------------------------------- flujo, menús y portal
    ${flujo()}
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden, modulo_comercial) VALUES
      (74, 'PERSONAL', 70, 'Personal', '/personal', 'badge', 4, 'PERSONAL'),
      (75, 'PERSONAL', 70, 'Planillas de sueldos', '/personal/planillas', 'request_page', 5, 'PERSONAL'),
      (76, 'PERSONAL', 70, 'Turnos de limpieza', '/personal/turnos', 'cleaning_services', 6, 'PERSONAL');
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('PERSONAL_CONSULTA', 74), ('PERSONAL_CONSULTA', 75), ('PERSONAL_CONSULTA', 76);
    UPDATE empresa.portal_modulos SET orden = orden + 1 WHERE orden >= 12;
    INSERT INTO empresa.portal_modulos (titulo, descripcion, icono, imagen, estado, orden, codigo, incluido_base, precio_mensual)
    VALUES ('Personal', 'El personal de la parroquia, sus sueldos, beneficios y turnos.', 'extension', 'grupos', 'DISPONIBLE', 12, 'PERSONAL', false, 30);
    INSERT INTO empresa.portal_modulo_funciones (id_portal_modulo, texto, orden)
    SELECT m.id_portal_modulo, f.texto, f.orden FROM empresa.portal_modulos m,
      (VALUES ('Personal a contrato, eventual o voluntario', 1), ('Planilla mensual de sueldos y pagos', 2), ('Aguinaldo, vacaciones, indemnización y desahucio', 3), ('Turnos de limpieza por ambiente', 4)) f(texto, orden)
     WHERE m.codigo = 'PERSONAL';
  `);
  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
};

export const down = (pgm) => {
  [...PARCHES].reverse().forEach(([firma, pares]) => pgm.sql(parche(firma, inverso(pares))));
  const tablas = Object.keys(TABLAS).map(q).join(', ');
  const grupos = Object.keys(CLASIFICADORES).map(q).join(', ');
  pgm.sql(`
    DELETE FROM empresa.portal_modulos WHERE codigo = 'PERSONAL';
    UPDATE empresa.portal_modulos SET orden = orden - 1 WHERE orden > 12;
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu BETWEEN 74 AND 76;
    DELETE FROM workflow.wf_menus WHERE nro_menu BETWEEN 74 AND 76;
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_transiciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_transacciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_estados WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_tablas WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_perfiles_roles_parroquia WHERE rol LIKE 'PERSONAL_%';
    DELETE FROM workflow.wf_perfiles_roles WHERE rol LIKE 'PERSONAL_%';
    DELETE FROM workflow.wf_roles WHERE rol LIKE 'PERSONAL_%';
    DELETE FROM workflow.wf_modulos WHERE modulo = 'PERSONAL';
    DROP SCHEMA personal CASCADE;
    DELETE FROM contabilidad.movimientos WHERE origen IN ('PLANILLA', 'PERSONAL');
    ALTER TABLE contabilidad.movimientos DROP CONSTRAINT movimientos_origen_check,
      ADD CONSTRAINT movimientos_origen_check CHECK (origen IN ('MANUAL', 'COBRO', 'COLECTA', 'PAGO_CLERO', 'AJUSTE', 'ARQUEO', 'ENTREGA_ARQ', 'MEJORA'));
    DELETE FROM contabilidad.categorias WHERE id_parroquia IS NULL AND codigo IN ('SUELDOS_PERSONAL', 'BENEFICIOS_PERSONAL');
    DELETE FROM parametricas.par_configuracion WHERE clave IN ('PERSONAL_DIAS_MINIMOS', 'PERSONAL_DESAHUCIO_SUELDOS', 'PERSONAL_VACACIONES');
    DELETE FROM parametricas.par_clasificador WHERE id_padre IN (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo IN (${grupos}) AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo IN (${grupos}) AND id_padre IS NULL;
  `);
};
