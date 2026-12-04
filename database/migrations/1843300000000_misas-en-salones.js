// Misas en los salones de la parroquia (2026-12-04).
//
// - Un horario de misa y una misa suelta se celebran en un templo o capilla, o en un salón en lugar del templo (la misa
//   suelta también puede ser fuera del templo, como antes). Una misa en un salón no ocupa el templo.
// - Con el módulo Inmuebles y activos, el salón es un ambiente activo de tipo Salón, Aula u Otro, y dos misas a la misma
//   hora en el mismo ambiente chocan. Sin el módulo, se escribe el nombre del salón y no se revisan choques.
// - El salón se muestra como lugar en las listas de misas, la agenda, el calendario, la página pública y los avisos.
export const shorthands = undefined;

const MIG = '1843300000000';
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, misas, sacramentos, comun, parroquia, workflow, parametricas, extensiones`;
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
  parametros: 'misas.f_parametros()',
  horario: 'misas.p_gestion_horario(text,boolean,text,integer,integer)',
  generar: 'misas.f_generar_horario(integer)',
  horarios: 'misas.f_listar_horarios()',
  misa: 'misas.p_gestion_misa(text,boolean,text,integer,integer)',
  detalle: 'misas.f_detalle(integer)',
  listar: 'misas.f_listar_misas(date,date,integer)',
  agenda: 'misas.f_agenda_global(date,date)',
  miAgenda: 'misas.f_mi_agenda(date,date)',
  invitacion: 'misas.f_mensaje_invitacion(integer,text)',
  eventos: 'pastoral.f_eventos(integer,integer,date,date,boolean,integer,boolean)',
  publica: 'web.f_pagina_publica(character varying)',
  delDia: 'sacramentos.f_misas_del_dia(date)',
  grupo: 'grupos.f_grupo(integer)',
  servicios: 'grupos.f_mis_servicios()',
  gMisas: 'grupos.f_misas(integer)',
  campana: 'arquidiocesis.f_campana(integer)',
  aviso: 'parroquia.f_aviso_invitacion(integer)',
  invitaciones: 'parroquia.f_mis_invitaciones()',
};

// Nombre del salón de una misa u horario (ambiente de Inmuebles o texto escrito).
const SALON = (a) => `misas.f_salon(${a}.id_ambiente, ${a}.salon)`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${Object.values(F).map(q).join(', ')}]) f;

    ALTER TABLE misas.horarios ALTER COLUMN id_templo DROP NOT NULL,
      ADD COLUMN id_ambiente integer REFERENCES bienes.ambientes (id_ambiente),
      ADD COLUMN salon varchar(120),
      ADD CONSTRAINT ck_horario_lugar CHECK (num_nonnulls(id_templo, id_ambiente, salon) = 1);
    ALTER TABLE misas.misas DROP CONSTRAINT misas_check,
      ADD COLUMN id_ambiente integer REFERENCES bienes.ambientes (id_ambiente),
      ADD COLUMN salon varchar(120),
      ADD CONSTRAINT ck_misa_lugar CHECK (fuera_templo OR num_nonnulls(id_templo, id_ambiente, salon) = 1);
    CREATE INDEX ix_misas_ambiente_fecha ON misas.misas (id_ambiente, fecha) WHERE id_ambiente IS NOT NULL;

    CREATE FUNCTION misas.f_salon(p_ambiente integer, p_salon varchar) RETURNS varchar
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE((SELECT a.nombre FROM bienes.ambientes a WHERE a.id_ambiente = p_ambiente), NULLIF(btrim(p_salon), ''))
    $$;

    -- Ambientes donde se puede celebrar: activos, de un inmueble activo de la parroquia, de tipo Salón, Aula u Otro.
    CREATE FUNCTION misas.f_ambiente_valido(p_parroquia integer, p_ambiente integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT EXISTS (SELECT 1 FROM bienes.ambientes a JOIN bienes.inmuebles i ON i.id_inmueble = a.id_inmueble
                       JOIN parametricas.par_clasificador c ON c.id_clasificador = a.tipo
                      WHERE a.id_ambiente = p_ambiente AND i.id_parroquia = p_parroquia AND a.estado = 'ACTIVO' AND i.estado = 'ACTIVO'
                        AND c.codigo IN ('SALON', 'AULA', 'OTRO'))
    $$;

    -- Choque en un ambiente: otra misa a esa hora en el mismo ambiente.
    CREATE FUNCTION misas.f_choque_ambiente(p_ambiente integer, p_fecha date, p_hora time, p_duracion integer, p_excluir integer) RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT format('El salón ya tiene una misa a las %s', to_char(m.hora, 'HH24:MI'))
        FROM misas.misas m
       WHERE p_ambiente IS NOT NULL AND m.id_ambiente = p_ambiente AND m.estado IN ('PROGRAMADA', 'CELEBRADA') AND m.id_misa IS DISTINCT FROM p_excluir
         AND m.fecha BETWEEN p_fecha - 1 AND p_fecha + 1
         AND m.fecha + m.hora < p_fecha + p_hora + make_interval(mins => p_duracion)
         AND m.fecha + m.hora + make_interval(mins => m.duracion_min) > p_fecha + p_hora
       LIMIT 1
    $$;
    REVOKE ALL ON FUNCTION misas.f_ambiente_valido(integer, integer), misas.f_choque_ambiente(integer, date, time, integer, integer) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION misas.f_salon(integer, varchar), misas.f_ambiente_valido(integer, integer),
      misas.f_choque_ambiente(integer, date, time, integer, integer) TO pc_app;

    -- ================================================================ parámetros del formulario
    -- Con Inmuebles y activos, los ambientes donde se puede celebrar; sin el módulo, el formulario pide escribir el salón.
    ${parche(F.parametros, [[
      `'celebrantes', (SELECT`,
      `'inmuebles', empresa.f_modulo_habilitado('INMUEBLES'),
        'ambientes', CASE WHEN empresa.f_modulo_habilitado('INMUEBLES') THEN
                       (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id_ambiente, 'nombre', a.nombre, 'descripcion', i.nombre) ORDER BY i.nombre, a.nombre), '[]'::jsonb)
                          FROM bienes.ambientes a JOIN bienes.inmuebles i ON i.id_inmueble = a.id_inmueble
                          JOIN parametricas.par_clasificador c ON c.id_clasificador = a.tipo
                         WHERE i.id_parroquia = workflow.f_ctx_parroquia() AND a.estado = 'ACTIVO' AND i.estado = 'ACTIVO' AND c.codigo IN ('SALON', 'AULA', 'OTRO'))
                     ELSE '[]'::jsonb END,
        'celebrantes', (SELECT`,
    ]])}

    -- ================================================================ horarios
    ${parche(F.horario, [
      [`      v_n integer;
    BEGIN`,
       `      v_n integer;
      v_templo integer := NULLIF(j ->> 'id_templo', '')::integer;
      v_ambiente integer := NULLIF(j ->> 'id_ambiente', '')::integer;
      v_salon varchar := NULLIF(btrim(COALESCE(j ->> 'salon', '')), '');
    BEGIN`],
      [`        IF NOT EXISTS (SELECT 1 FROM parroquia.templos WHERE id_templo = NULLIF(j ->> 'id_templo', '')::integer AND id_parroquia = v_p AND estado = 'ACTIVO') THEN
          notificacion := 'Elija el templo'; RETURN;
        END IF;`,
       `        IF v_ambiente IS NOT NULL THEN
          v_templo := NULL; v_salon := NULL;
          IF NOT (empresa.f_modulo_habilitado('INMUEBLES') AND misas.f_ambiente_valido(v_p, v_ambiente)) AND v_ambiente IS DISTINCT FROM h.id_ambiente THEN
            notificacion := 'Elija un salón de la parroquia'; RETURN;
          END IF;
        ELSIF v_salon IS NOT NULL THEN
          v_templo := NULL;
          IF length(v_salon) > 120 THEN notificacion := 'El nombre del salón admite hasta 120 caracteres'; RETURN; END IF;
        ELSIF NOT EXISTS (SELECT 1 FROM parroquia.templos WHERE id_templo = v_templo AND id_parroquia = v_p AND estado = 'ACTIVO') THEN
          notificacion := 'Elija el templo o el salón'; RETURN;
        END IF;`],
      [`INSERT INTO misas.horarios (id_parroquia, dia_semana, hora, duracion_min, id_templo, tipo_misa,`,
       `INSERT INTO misas.horarios (id_parroquia, dia_semana, hora, duracion_min, id_templo, id_ambiente, salon, tipo_misa,`],
      [`VALUES (v_p, (j ->> 'dia_semana')::integer, (j ->> 'hora')::time, v_dur, (j ->> 'id_templo')::integer, (j ->> 'tipo_misa')::integer,`,
       `VALUES (v_p, (j ->> 'dia_semana')::integer, (j ->> 'hora')::time, v_dur, v_templo, v_ambiente, v_salon, (j ->> 'tipo_misa')::integer,`],
      [`duracion_min = v_dur, id_templo = (j ->> 'id_templo')::integer,`,
       `duracion_min = v_dur, id_templo = v_templo, id_ambiente = v_ambiente, salon = v_salon,`],
    ])}

    ${parche(F.generar, [
      [`CONTINUE WHEN misas.f_choque(h.id_parroquia, NULL, h.id_templo, d, h.hora, h.duracion_min, NULL) IS NOT NULL;`,
       `CONTINUE WHEN misas.f_choque(h.id_parroquia, NULL, h.id_templo, d, h.hora, h.duracion_min, NULL) IS NOT NULL;
        CONTINUE WHEN misas.f_choque_ambiente(h.id_ambiente, d, h.hora, h.duracion_min, NULL) IS NOT NULL;`],
      [`INSERT INTO misas.misas (id_parroquia, id_horario, tipo_misa, descripcion, fecha, hora, duracion_min, id_templo, id_clero,`,
       `INSERT INTO misas.misas (id_parroquia, id_horario, tipo_misa, descripcion, fecha, hora, duracion_min, id_templo, id_ambiente, salon, id_clero,`],
      [`VALUES (h.id_parroquia, h.id_horario, h.tipo_misa, h.descripcion, d, h.hora, h.duracion_min, h.id_templo, v_clero,`,
       `VALUES (h.id_parroquia, h.id_horario, h.tipo_misa, h.descripcion, d, h.hora, h.duracion_min, h.id_templo, h.id_ambiente, h.salon, v_clero,`],
    ])}

    -- La lista de horarios devuelve también el salón (cambia el tipo de resultado).
    DROP FUNCTION misas.f_listar_horarios();
    CREATE FUNCTION misas.f_listar_horarios()
    RETURNS TABLE (id integer, dia_semana integer, dia varchar, hora time, duracion_min integer, id_templo integer, templo varchar, tipo_misa integer,
                   tipo_misa_nombre varchar, descripcion varchar, id_clero integer, celebrante text, vigente_desde date, vigente_hasta date,
                   estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb, id_ambiente integer, salon varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT h.id_horario, h.dia_semana, d.nombre, h.hora, h.duracion_min, h.id_templo, COALESCE(t.nombre, ${SALON('h')}), h.tipo_misa, tm.nombre, h.descripcion,
             h.id_clero, c.nombres || ' ' || c.apellidos, h.vigente_desde, h.vigente_hasta, h.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('HORARIOS_MISA', h.estado) a),
             h.id_ambiente, h.salon
        FROM misas.horarios h
        JOIN parametricas.par_clasificador d ON d.id_clasificador = h.dia_semana
        JOIN parametricas.par_clasificador tm ON tm.id_clasificador = h.tipo_misa
        LEFT JOIN parroquia.templos t ON t.id_templo = h.id_templo
        LEFT JOIN parroquia.clero c ON c.id_clero = h.id_clero
        JOIN workflow.wf_estados e ON e.tabla = 'HORARIOS_MISA' AND e.estado = h.estado
       WHERE h.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('MISAS_GESTION')
       ORDER BY h.estado, d.orden, h.hora
    $$;
    GRANT EXECUTE ON FUNCTION misas.f_listar_horarios() TO pc_app;

    -- ================================================================ misa suelta
    ${parche(F.misa, [
      [`      v_queda numeric;
    BEGIN`,
       `      v_queda numeric;
      v_ambiente integer := NULLIF(j ->> 'id_ambiente', '')::integer;
      v_salon varchar := NULLIF(btrim(COALESCE(j ->> 'salon', '')), '');
    BEGIN`],
      [`        v_templo := NULL;
      ELSIF NOT EXISTS (SELECT 1 FROM parroquia.templos WHERE id_templo = v_templo AND id_parroquia = v_p AND estado = 'ACTIVO') THEN
        notificacion := 'Elija el templo'; RETURN;
      END IF;`,
       `        v_templo := NULL; v_ambiente := NULL; v_salon := NULL;
      ELSIF v_ambiente IS NOT NULL THEN
        v_templo := NULL; v_salon := NULL;
        IF NOT (empresa.f_modulo_habilitado('INMUEBLES') AND misas.f_ambiente_valido(v_p, v_ambiente)) AND v_ambiente IS DISTINCT FROM m.id_ambiente THEN
          notificacion := 'Elija un salón de la parroquia'; RETURN;
        END IF;
      ELSIF v_salon IS NOT NULL THEN
        v_templo := NULL;
        IF length(v_salon) > 120 THEN notificacion := 'El nombre del salón admite hasta 120 caracteres'; RETURN; END IF;
      ELSIF NOT EXISTS (SELECT 1 FROM parroquia.templos WHERE id_templo = v_templo AND id_parroquia = v_p AND estado = 'ACTIVO') THEN
        notificacion := 'Elija el templo o el salón'; RETURN;
      END IF;`],
      [`      v_choque := misas.f_choque(v_p, v_clero, v_templo, v_fecha, v_hora, v_dur, m.id_misa);`,
       `      v_choque := COALESCE(misas.f_choque(v_p, v_clero, v_templo, v_fecha, v_hora, v_dur, m.id_misa), misas.f_choque_ambiente(v_ambiente, v_fecha, v_hora, v_dur, m.id_misa));`],
      [`INSERT INTO misas.misas (id_parroquia, tipo_misa, fecha, hora, duracion_min, id_templo, fuera_templo, estado, transaccion, id_creado_por)
        VALUES (v_p, v_tipo, v_fecha, v_hora, v_dur, v_templo, v_fuera, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING * INTO m;`,
       `INSERT INTO misas.misas (id_parroquia, tipo_misa, fecha, hora, duracion_min, id_templo, id_ambiente, salon, fuera_templo, estado, transaccion, id_creado_por)
        VALUES (v_p, v_tipo, v_fecha, v_hora, v_dur, v_templo, v_ambiente, v_salon, v_fuera, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING * INTO m;`],
      [`             id_templo = v_templo, fuera_templo = v_fuera,`,
       `             id_templo = v_templo, id_ambiente = v_ambiente, salon = v_salon, fuera_templo = v_fuera,`],
      [`v_lugar := CASE WHEN v_fuera THEN btrim(j ->> 'direccion') ELSE (SELECT nombre FROM parroquia.templos WHERE id_templo = v_templo) END;`,
       `v_lugar := CASE WHEN v_fuera THEN btrim(j ->> 'direccion') ELSE COALESCE((SELECT nombre FROM parroquia.templos WHERE id_templo = v_templo), misas.f_salon(v_ambiente, v_salon)) END;`],
    ])}

    -- ================================================================ el salón como lugar
    ${parche(F.detalle, [[
      `'id_templo', m.id_templo, 'templo', t.nombre,`,
      `'id_templo', m.id_templo, 'templo', COALESCE(t.nombre, ${SALON('m')}), 'id_ambiente', m.id_ambiente, 'salon', m.salon,`,
    ]])}
    ${parche(F.listar, [[`CASE WHEN m.fuera_templo THEN m.direccion ELSE t.nombre END`, `CASE WHEN m.fuera_templo THEN m.direccion ELSE COALESCE(t.nombre, ${SALON('m')}) END`]])}
    ${parche(F.agenda, [[`ELSE '' END ELSE t.nombre END`, `ELSE '' END ELSE COALESCE(t.nombre, ${SALON('m')}) END`]])}
    ${parche(F.miAgenda, [[`ELSE '' END ELSE t.nombre END`, `ELSE '' END ELSE COALESCE(t.nombre, ${SALON('m')}) END`]])}
    ${parche(F.invitacion, [[`ELSE '' END ELSE t.nombre END`, `ELSE '' END ELSE COALESCE(t.nombre, ${SALON('m')}) END`]])}
    ${parche(F.eventos, [[`COALESCE(t.nombre, m.direccion), m.id_clero`, `COALESCE(t.nombre, ${SALON('m')}, m.direccion), m.id_clero`]])}
    ${parche(F.delDia, [
      [`concat_ws(' · ', CASE WHEN m.fuera_templo THEN m.direccion ELSE t.nombre END,`, `concat_ws(' · ', CASE WHEN m.fuera_templo THEN m.direccion ELSE COALESCE(t.nombre, ${SALON('m')}) END,`],
      [`m.id_templo, CASE WHEN m.fuera_templo THEN m.direccion ELSE t.nombre END,`, `m.id_templo, CASE WHEN m.fuera_templo THEN m.direccion ELSE COALESCE(t.nombre, ${SALON('m')}) END,`],
    ])}
    ${parche(F.grupo, [[`'templo', COALESCE(t.nombre, mi.direccion)`, `'templo', COALESCE(t.nombre, ${SALON('mi')}, mi.direccion)`]])}
    ${parche(F.servicios, [[`'templo', COALESCE(t.nombre, mi.direccion)`, `'templo', COALESCE(t.nombre, ${SALON('mi')}, mi.direccion)`]])}
    ${parche(F.gMisas, [[`'templo', COALESCE(t.nombre, m.direccion)`, `'templo', COALESCE(t.nombre, ${SALON('m')}, m.direccion)`]])}
    ${parche(F.campana, [[`'lugar', CASE WHEN m.fuera_templo THEN m.direccion ELSE t.nombre END`, `'lugar', CASE WHEN m.fuera_templo THEN m.direccion ELSE COALESCE(t.nombre, ${SALON('m')}) END`]])}
    ${parche(F.aviso, [[`COALESCE(m.direccion, t.nombre)`, `COALESCE(m.direccion, t.nombre, ${SALON('m')})`]])}
    ${parche(F.invitaciones, [[`CASE WHEN m.fuera_templo THEN m.direccion ELSE t.nombre END`, `CASE WHEN m.fuera_templo THEN m.direccion ELSE COALESCE(t.nombre, ${SALON('m')}) END`]])}

    -- Página pública: los horarios en un salón también se publican.
    ${parche(F.publica, [
      [`'templo', t.nombre, 'tipo', tm.nombre, 'descripcion', h.descripcion)`, `'templo', COALESCE(t.nombre, ${SALON('h')}), 'tipo', tm.nombre, 'descripcion', h.descripcion)`],
      [`JOIN parroquia.templos t ON t.id_templo = h.id_templo LEFT JOIN parametricas.par_clasificador tm`, `LEFT JOIN parroquia.templos t ON t.id_templo = h.id_templo LEFT JOIN parametricas.par_clasificador tm`],
    ])}
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DROP FUNCTION misas.f_listar_horarios();
    DO $$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $$;
    GRANT EXECUTE ON FUNCTION misas.f_listar_horarios() TO pc_app;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP FUNCTION misas.f_choque_ambiente(integer, date, time, integer, integer), misas.f_ambiente_valido(integer, integer), misas.f_salon(integer, varchar);
    DROP INDEX misas.ix_misas_ambiente_fecha;
    ALTER TABLE misas.misas DROP CONSTRAINT ck_misa_lugar, DROP COLUMN id_ambiente, DROP COLUMN salon, ADD CONSTRAINT misas_check CHECK (fuera_templo OR id_templo IS NOT NULL);
    ALTER TABLE misas.horarios DROP CONSTRAINT ck_horario_lugar, DROP COLUMN id_ambiente, DROP COLUMN salon, ALTER COLUMN id_templo SET NOT NULL;
  `);
};
