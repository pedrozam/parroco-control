// Pago y horario del personal (2026-12-03). El personal eventual o voluntario puede recibir un pago mensual o por día
// (o ninguno); el de contrato sigue con su sueldo mensual. Todos pueden tener sus días de trabajo, cada uno con uno o dos
// turnos (por ejemplo, 08:00–12:00 y 15:00–19:00). La planilla del mes incluye a todos los que cobran: el pago mensual
// por los días del mes comercial, como el sueldo; el pago por día, por los días de su horario que caen en el mes.
// Los beneficios sociales (aguinaldo, vacaciones, indemnización) siguen siendo sólo del personal a contrato.
export const shorthands = undefined;

const MIG = '1842300000000';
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

const F = {
  personal: 'personal.p_gestion_personal(text,boolean,text,integer,integer)',
  planilla: 'personal.p_gestion_planilla(text,boolean,text,integer,integer)',
};
const LISTAR = 'personal.f_listar_personal()';
const MONTO = `'^[0-9]{1,10}([.][0-9]{1,2})?$'`;

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${[...Object.values(F), LISTAR].map(q).join(', ')}]) f;

    ALTER TABLE personal.personal
      ADD COLUMN modalidad_pago varchar(10) CHECK (modalidad_pago IN ('MENSUAL', 'DIARIO')),
      ADD COLUMN pago_diario numeric(10, 2) CHECK (pago_diario > 0),
      ADD COLUMN horario jsonb NOT NULL DEFAULT '[]'::jsonb;
    UPDATE personal.personal SET modalidad_pago = 'MENSUAL' WHERE sueldo_mensual IS NOT NULL;

    -- Quien trabaja todos los días de un mes de 31 cobra 31 jornales.
    ALTER TABLE personal.planilla_lineas DROP CONSTRAINT planilla_lineas_dias_check, ADD CONSTRAINT planilla_lineas_dias_check CHECK (dias BETWEEN 0 AND 31);

    -- Horario: [{ "dia": 1..7 (lunes a domingo), "turnos": [{ "desde": "08:00", "hasta": "12:00" }, …hasta 2] }].
    -- Devuelve el problema encontrado, o NULL si está bien.
    CREATE FUNCTION personal.f_validar_horario(p_horario jsonb) RETURNS text
    LANGUAGE plpgsql IMMUTABLE AS $$
    DECLARE
      d jsonb;
      t jsonb;
      v_dias integer[] := '{}';
      v_dia integer;
      v_anterior text;
      v_k integer;
      v_nombre text;
    BEGIN
      IF p_horario IS NULL OR jsonb_typeof(p_horario) <> 'array' THEN RETURN 'El horario no es válido'; END IF;
      IF jsonb_array_length(p_horario) > 7 THEN RETURN 'El horario tiene más de siete días'; END IF;
      FOR d IN SELECT x FROM jsonb_array_elements(p_horario) x LOOP
        IF jsonb_typeof(d) <> 'object' OR COALESCE(d ->> 'dia', '') !~ '^[1-7]$' THEN RETURN 'Revise los días del horario'; END IF;
        v_dia := (d ->> 'dia')::integer;
        IF v_dia = ANY (v_dias) THEN RETURN 'Un día está repetido en el horario'; END IF;
        v_dias := v_dias || v_dia;
        v_nombre := (ARRAY['el lunes', 'el martes', 'el miércoles', 'el jueves', 'el viernes', 'el sábado', 'el domingo'])[v_dia];
        IF jsonb_typeof(d -> 'turnos') IS DISTINCT FROM 'array' OR jsonb_array_length(d -> 'turnos') NOT BETWEEN 1 AND 2 THEN
          RETURN format('Indique uno o dos turnos para %s', v_nombre);
        END IF;
        v_anterior := NULL; v_k := 0;
        FOR t IN SELECT x FROM jsonb_array_elements(d -> 'turnos') x LOOP
          v_k := v_k + 1;
          IF COALESCE(t ->> 'desde', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR COALESCE(t ->> 'hasta', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
            RETURN format('Indique la hora de entrada y de salida para %s', v_nombre);
          END IF;
          IF (t ->> 'hasta') <= (t ->> 'desde') THEN RETURN format('La salida debe ser después de la entrada para %s', v_nombre); END IF;
          IF v_anterior IS NOT NULL AND (t ->> 'desde') < v_anterior THEN RETURN format('El segundo turno de %s debe empezar después del primero', v_nombre); END IF;
          v_anterior := t ->> 'hasta';
        END LOOP;
      END LOOP;
      RETURN NULL;
    END $$;

    ${parche(F.personal, [
      [`      v_usuario integer := NULLIF(j ->> 'id_usuario', '')::integer;`,
       `      v_usuario integer := NULLIF(j ->> 'id_usuario', '')::integer;
      v_modalidad varchar;
      v_error text;`],
      [`        IF personal.f_con_sueldo((j ->> 'tipo_vinculo')::integer) THEN
          IF COALESCE(j ->> 'sueldo_mensual', '') !~ '^[0-9]{1,10}([.][0-9]{1,2})?$' OR NULLIF(j ->> 'sueldo_mensual', '')::numeric <= 0 THEN notificacion := 'Indique el sueldo mensual'; RETURN; END IF;
        END IF;`,
       `        -- A contrato: sueldo mensual. Eventual o voluntario: sin pago, pago mensual o pago por día.
        v_modalidad := CASE WHEN personal.f_con_sueldo((j ->> 'tipo_vinculo')::integer) THEN 'MENSUAL' ELSE NULLIF(j ->> 'modalidad_pago', '') END;
        IF v_modalidad IS NOT NULL AND v_modalidad NOT IN ('MENSUAL', 'DIARIO') THEN notificacion := 'Elija si recibe un pago mensual o por día'; RETURN; END IF;
        IF v_modalidad = 'MENSUAL' AND (COALESCE(j ->> 'sueldo_mensual', '') !~ ${MONTO} OR NULLIF(j ->> 'sueldo_mensual', '')::numeric <= 0) THEN
          notificacion := 'Indique el sueldo mensual'; RETURN;
        END IF;
        IF v_modalidad = 'DIARIO' AND (COALESCE(j ->> 'pago_diario', '') !~ ${MONTO} OR NULLIF(j ->> 'pago_diario', '')::numeric <= 0) THEN
          notificacion := 'Indique el pago por día'; RETURN;
        END IF;
        v_error := personal.f_validar_horario(COALESCE(j -> 'horario', '[]'::jsonb));
        IF v_error IS NOT NULL THEN notificacion := v_error; RETURN; END IF;
        IF v_modalidad = 'DIARIO' AND jsonb_array_length(COALESCE(j -> 'horario', '[]'::jsonb)) = 0 THEN
          notificacion := 'Marque los días que viene a trabajar: con ellos se calcula su pago del mes'; RETURN;
        END IF;`],
      [`sueldo_mensual = CASE WHEN personal.f_con_sueldo((j ->> 'tipo_vinculo')::integer) THEN NULLIF(j ->> 'sueldo_mensual', '')::numeric END,`,
       `sueldo_mensual = CASE WHEN v_modalidad = 'MENSUAL' THEN NULLIF(j ->> 'sueldo_mensual', '')::numeric END, modalidad_pago = v_modalidad,
               pago_diario = CASE WHEN v_modalidad = 'DIARIO' THEN NULLIF(j ->> 'pago_diario', '')::numeric END,
               horario = (SELECT COALESCE(jsonb_agg(jsonb_build_object('dia', (h ->> 'dia')::integer, 'turnos', h -> 'turnos') ORDER BY (h ->> 'dia')::integer), '[]'::jsonb)
                            FROM jsonb_array_elements(COALESCE(j -> 'horario', '[]'::jsonb)) h),`],
    ])}

    -- La lista muestra también el pago por día (cambia lo que devuelve: se vuelve a crear).
    DO $lista$
    DECLARE d text := pg_get_functiondef('personal.f_listar_personal()'::regprocedure);
    BEGIN
      d := replace(d, 'sueldo_mensual numeric, tiene_usuario boolean', 'sueldo_mensual numeric, pago_diario numeric, tiene_usuario boolean');
      d := replace(d, 'x.sueldo_mensual, x.id_usuario IS NOT NULL', 'x.sueldo_mensual, x.pago_diario, x.id_usuario IS NOT NULL');
      IF position('pago_diario numeric' IN d) = 0 OR position('x.pago_diario' IN d) = 0 THEN RAISE EXCEPTION 'No se pudo cambiar personal.f_listar_personal'; END IF;
      DROP FUNCTION personal.f_listar_personal();
      EXECUTE d;
    END $lista$;

    ${parche(F.planilla, [
      [`personal.f_con_sueldo(x.tipo_vinculo)`, `(personal.f_con_sueldo(x.tipo_vinculo) OR x.modalidad_pago IS NOT NULL)`],
      [`'No hay personal a contrato en ese mes'`, `'No hay personal con pago en ese mes'`],
      [`SELECT pl.id_planilla, x.id_personal, d.dias, round(x.sueldo_mensual * d.dias / 30, 2)`,
       `SELECT pl.id_planilla, x.id_personal, CASE WHEN x.modalidad_pago = 'DIARIO' THEN dd.dias ELSE d.dias END,
               CASE WHEN x.modalidad_pago = 'DIARIO' THEN round(x.pago_diario * dd.dias, 2) ELSE round(x.sueldo_mensual * d.dias / 30, 2) END`],
      [`ELSE LEAST(30, LEAST(COALESCE(x.fecha_retiro, v_fin), v_fin) - GREATEST(x.fecha_ingreso, v_periodo) + 1) END AS dias) d`,
       `ELSE LEAST(30, LEAST(COALESCE(x.fecha_retiro, v_fin), v_fin) - GREATEST(x.fecha_ingreso, v_periodo) + 1) END AS dias) d,
               -- Pago por día: los días de su horario que caen en el mes (desde su ingreso y hasta su retiro).
               LATERAL (SELECT count(*)::integer AS dias
                          FROM generate_series(GREATEST(x.fecha_ingreso, v_periodo), LEAST(COALESCE(x.fecha_retiro, v_fin), v_fin), interval '1 day') g
                         WHERE extract(isodow FROM g)::integer IN (SELECT (h ->> 'dia')::integer FROM jsonb_array_elements(x.horario) h)) dd`],
    ])}
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DO $lista$
    DECLARE d text := pg_get_functiondef('personal.f_listar_personal()'::regprocedure);
    BEGIN
      d := replace(replace(d, 'sueldo_mensual numeric, pago_diario numeric, tiene_usuario boolean', 'sueldo_mensual numeric, tiene_usuario boolean'), 'x.sueldo_mensual, x.pago_diario, x.id_usuario IS NOT NULL', 'x.sueldo_mensual, x.id_usuario IS NOT NULL');
      DROP FUNCTION personal.f_listar_personal();
      EXECUTE d;
    END $lista$;
    DO $respaldo$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $respaldo$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP FUNCTION personal.f_validar_horario(jsonb);
    UPDATE personal.planilla_lineas SET dias = 30 WHERE dias > 30;
    ALTER TABLE personal.planilla_lineas DROP CONSTRAINT planilla_lineas_dias_check, ADD CONSTRAINT planilla_lineas_dias_check CHECK (dias BETWEEN 0 AND 30);
    ALTER TABLE personal.personal DROP COLUMN horario, DROP COLUMN pago_diario, DROP COLUMN modalidad_pago;
  `);
};
