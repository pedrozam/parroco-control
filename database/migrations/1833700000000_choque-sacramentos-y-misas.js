// Choques de horario entre sacramentos y misas.
//
// Un sacramento programado con hora tiene su propia duración (se propone la de por defecto) y no se guarda si:
// - su celebrante tiene una misa que se superpone, u otro sacramento que se superpone en otro lugar u otra hora;
// - el templo tiene una misa, u otro sacramento a otra hora, que se superpone.
// Varios sacramentos a la misma hora en el mismo templo (bautizos en grupo) no chocan entre sí.
//
// Un sacramento puede celebrarse dentro de una misa: toma su fecha, hora, duración y lugar, y no choca con ella.
// Si la misa cambia de fecha, hora o templo, sus sacramentos la siguen; con sacramentos dentro no se cancela.
// Al revés, una misa tampoco se programa sobre un sacramento del celebrante o del templo.
//
// Los procedimientos existentes se parchan sobre su definición vigente: así el cambio no depende de cuántas
// migraciones anteriores los redefinieron, y el down deshace exactamente lo mismo.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, misas, sacramentos, comun, parroquia, workflow, parametricas, extensiones`;

// Bloque que lee la definición vigente, aplica los reemplazos (cada uno debe existir) y la vuelve a crear.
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

// ---------------------------------------------------------------- misas.f_choque
const CHOQUE = 'misas.f_choque(integer,integer,integer,date,time without time zone,integer,integer)';
const choque = [
  [`        IF FOUND THEN RETURN format('El celebrante tiene programado un %s a las %s', lower(r.nombre), to_char(r.hora, 'HH24:MI')); END IF;`,
    `        IF FOUND THEN RETURN format('El celebrante tiene programado a las %s: %s', to_char(r.hora, 'HH24:MI'), r.nombre); END IF;`],
  [`AND s.fecha_programada = p_fecha AND s.hora IS NOT NULL
           AND s.fecha_programada + s.hora < v_fin AND s.fecha_programada + s.hora + make_interval(mins => v_sac) > v_ini LIMIT 1;`,
    `AND s.fecha_programada = p_fecha AND s.hora IS NOT NULL
           AND (p_excluir IS NULL OR s.id_misa IS DISTINCT FROM p_excluir)
           AND s.fecha_programada + s.hora < v_fin AND s.fecha_programada + s.hora + make_interval(mins => COALESCE(s.duracion_min, v_sac)) > v_ini LIMIT 1;`],
  [`        IF FOUND THEN RETURN format('El templo ya tiene una misa a las %s', to_char(r.hora, 'HH24:MI')); END IF;`,
    `        IF FOUND THEN RETURN format('El templo ya tiene una misa a las %s', to_char(r.hora, 'HH24:MI')); END IF;
        SELECT s.hora, c.nombre INTO r FROM sacramentos.sacramentos s JOIN parametricas.par_clasificador c ON c.id_clasificador = s.tipo
         WHERE s.id_templo = p_templo AND s.estado = 'PROGRAMADO' AND NOT s.a_domicilio AND s.id_misa IS NULL
           AND s.fecha_programada = p_fecha AND s.hora IS NOT NULL
           AND s.fecha_programada + s.hora < v_fin AND s.fecha_programada + s.hora + make_interval(mins => COALESCE(s.duracion_min, v_sac)) > v_ini LIMIT 1;
        IF FOUND THEN RETURN format('El templo está ocupado a las %s: %s', to_char(r.hora, 'HH24:MI'), r.nombre); END IF;`],
];

// ---------------------------------------------------------------- sacramentos.p_gestion_sacramento
const SACRAMENTO = 'sacramentos.p_gestion_sacramento(text,boolean,text,integer,integer)';
const sacramento = [
  [`      v_lugar text := NULLIF(btrim(j ->> 'lugar'), '');
    BEGIN`, `      v_lugar text := NULLIF(btrim(j ->> 'lugar'), '');
      v_hora time := NULLIF(j ->> 'hora', '')::time;
      v_dur integer := NULLIF(j ->> 'duracion_min', '')::integer;
      v_misa misas.misas%ROWTYPE;
      v_choque text;
    BEGIN`],
  [`      IF v_sig = 'PROGRAMADO' THEN
        IF v_prog IS NULL THEN notificacion := 'Indique la fecha programada'; RETURN; END IF;`,
    `      -- Dentro de una misa: toma su fecha, hora, duración y lugar.
      IF NULLIF(j ->> 'id_misa', '') IS NOT NULL THEN
        SELECT * INTO v_misa FROM misas.misas WHERE id_misa = (j ->> 'id_misa')::integer AND id_parroquia = v_p;
        IF v_misa.id_misa IS NULL OR (v_misa.id_misa IS DISTINCT FROM v_fila.id_misa AND (v_misa.estado <> 'PROGRAMADA' OR v_misa.fecha < current_date)) THEN
          notificacion := 'Elija una misa programada de hoy en adelante'; RETURN;
        END IF;
        IF v_domicilio THEN notificacion := 'Un sacramento fuera del templo no puede ser dentro de una misa'; RETURN; END IF;
        v_prog := v_misa.fecha; v_hora := v_misa.hora; v_dur := v_misa.duracion_min; v_templo := v_misa.id_templo;
        IF v_misa.fuera_templo THEN v_lugar := v_misa.direccion; END IF;
      END IF;

      IF v_sig = 'PROGRAMADO' THEN
        IF v_prog IS NULL THEN notificacion := 'Indique la fecha programada'; RETURN; END IF;`],
  [`      v_version := parroquia.f_version_escritura(v_p);
      v_clave := parroquia.f_clave_interna(v_p, v_version);

      IF v_fila.id_sacramento IS NULL THEN`, `      -- Con hora, la duración sirve para los choques; si no se indica, la de por defecto.
      IF v_hora IS NOT NULL THEN
        v_dur := COALESCE(v_dur, misas.f_parametro(v_p, 'MISA_DURACION_MINUTOS'));
        IF v_dur NOT BETWEEN 10 AND 600 THEN notificacion := 'La duración debe estar entre 10 y 600 minutos'; RETURN; END IF;
      ELSE
        v_dur := NULL;
      END IF;
      IF v_sig = 'PROGRAMADO' AND v_hora IS NOT NULL AND v_prog >= current_date THEN
        v_choque := misas.f_choque_sacramento(v_p, v_clero, CASE WHEN v_domicilio THEN NULL ELSE v_templo END, v_prog, v_hora, v_dur, v_fila.id_sacramento, v_misa.id_misa);
        IF v_choque IS NOT NULL THEN notificacion := v_choque; RETURN; END IF;
      END IF;

      v_version := parroquia.f_version_escritura(v_p);
      v_clave := parroquia.f_clave_interna(v_p, v_version);

      IF v_fila.id_sacramento IS NULL THEN`],
  [`fecha_programada = v_prog, hora = NULLIF(j ->> 'hora', '')::time,`,
    `fecha_programada = v_prog, hora = v_hora, duracion_min = v_dur, id_misa = v_misa.id_misa,`],
];

// ---------------------------------------------------------------- misas.p_gestion_misa
const MISA = 'misas.p_gestion_misa(text,boolean,text,integer,integer)';
const misa = [
  [`      v_choque text;
    BEGIN`, `      v_choque text;
      v_s record;
      v_lugar text;
    BEGIN`],
  [`          notificacion := 'La misa tiene intenciones: muévalas o anúlelas antes de cancelarla'; RETURN;
        END IF;`, `          notificacion := 'La misa tiene intenciones: muévalas o anúlelas antes de cancelarla'; RETURN;
        END IF;
        IF EXISTS (SELECT 1 FROM sacramentos.sacramentos WHERE id_misa = m.id_misa AND estado = 'PROGRAMADO') THEN
          notificacion := 'La misa tiene sacramentos programados dentro: muévalos o anúlelos antes de cancelarla'; RETURN;
        END IF;`],
  [`      IF v_choque IS NOT NULL THEN notificacion := v_choque; RETURN; END IF;`,
    `      IF v_choque IS NOT NULL THEN notificacion := v_choque; RETURN; END IF;
      -- Los sacramentos dentro de la misa la siguen: su celebrante, si es otro, también debe estar libre.
      FOR v_s IN SELECT s.id_sacramento, s.id_clero, c.nombre FROM sacramentos.sacramentos s JOIN parametricas.par_clasificador c ON c.id_clasificador = s.tipo
                  WHERE s.id_misa = m.id_misa AND s.estado = 'PROGRAMADO' AND s.id_clero IS NOT NULL AND s.id_clero IS DISTINCT FROM v_clero LOOP
        v_choque := misas.f_choque_sacramento(v_p, v_s.id_clero, NULL, v_fecha, v_hora, v_dur, v_s.id_sacramento, m.id_misa);
        IF v_choque IS NOT NULL THEN notificacion := format('%s (celebrante de %s dentro de la misa)', v_choque, lower(v_s.nombre)); RETURN; END IF;
      END LOOP;`],
  [`      datoadicional := m.id_misa; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'PROGRAMAR_MISA' THEN 'Misa programada' ELSE 'Misa actualizada' END;`,
    `      v_lugar := CASE WHEN v_fuera THEN btrim(j ->> 'direccion') ELSE (SELECT nombre FROM parroquia.templos WHERE id_templo = v_templo) END;
      UPDATE sacramentos.sacramentos s SET fecha_programada = v_fecha, hora = v_hora, duracion_min = v_dur, id_templo = v_templo, lugar = v_lugar,
             transaccion = 'EDITAR_SACRAMENTO', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE s.id_misa = m.id_misa AND s.estado = 'PROGRAMADO'
         AND (s.fecha_programada, s.hora, s.duracion_min, s.id_templo, s.lugar) IS DISTINCT FROM (v_fecha, v_hora, v_dur, v_templo, v_lugar);
      datoadicional := m.id_misa; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'PROGRAMAR_MISA' THEN 'Misa programada' ELSE 'Misa actualizada' END;`],
];

// ---------------------------------------------------------------- horarios: no rehacer misas con sacramentos
const HORARIO = 'misas.p_gestion_horario(text,boolean,text,integer,integer)';
const horario = [
  [`           AND NOT EXISTS (SELECT 1 FROM misas.intenciones i WHERE i.id_misa = m.id_misa AND i.estado = 'REGISTRADA');`,
    `           AND NOT EXISTS (SELECT 1 FROM misas.intenciones i WHERE i.id_misa = m.id_misa AND i.estado = 'REGISTRADA')
           AND NOT EXISTS (SELECT 1 FROM sacramentos.sacramentos s WHERE s.id_misa = m.id_misa);`],
];

// ---------------------------------------------------------------- invitación aceptada
const SOLICITUD = 'misas.p_gestion_solicitud(text,boolean,text,integer,integer)';
const solicitud = [
  [`        UPDATE sacramentos.sacramentos SET id_clero = v_clero, celebrante_texto = NULL, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_sacramento = s.id_sacramento AND id_clero IS NULL AND estado <> 'ANULADO';`,
    `        IF s.id_sacramento IS NOT NULL THEN v_aviso := sacramentos.f_asignar_aceptado(s.id_sacramento, v_clero); END IF;`],
  [`notificacion := CASE WHEN s.id_sacramento IS NOT NULL THEN 'Invitación aceptada: quedó como celebrante del sacramento'`,
    `notificacion := CASE WHEN s.id_sacramento IS NOT NULL THEN COALESCE('Invitación aceptada, pero no se le asignó el sacramento: ' || v_aviso, 'Invitación aceptada: quedó como celebrante del sacramento')`],
];

// ---------------------------------------------------------------- lecturas
const DETALLE_SAC = 'sacramentos.f_detalle(integer)';
const detalleSac = [[`'id_templo', s.id_templo, 'estipendio', s.estipendio,`,
  `'id_templo', s.id_templo, 'estipendio', s.estipendio, 'duracion_min', s.duracion_min, 'id_misa', s.id_misa,`]];

const PARAMETROS_SAC = 'sacramentos.f_parametros()';
const parametrosSac = [[`'solo_emergencia',`, `'duracion_defecto', misas.f_parametro(workflow.f_ctx_parroquia(), 'MISA_DURACION_MINUTOS'),
        'solo_emergencia',`]];

const DETALLE_MISA = 'misas.f_detalle(integer)';
const detalleMisa = [[`'colecta', m.colecta, 'notas', m.notas,`, `'colecta', m.colecta, 'notas', m.notas,
        'sacramentos', COALESCE((SELECT jsonb_agg(jsonb_build_object('id_sacramento', s.id_sacramento, 'tipo', c.nombre, 'persona', comun.f_nombre(p),
            'estado_descripcion', e.descripcion, 'estado_tono', e.tono) ORDER BY c.orden, s.id_sacramento)
            FROM sacramentos.sacramentos s JOIN parametricas.par_clasificador c ON c.id_clasificador = s.tipo
            JOIN comun.personas p ON p.id_persona = s.id_persona
            JOIN workflow.wf_estados e ON e.tabla = 'SACRAMENTOS' AND e.estado = s.estado
           WHERE s.id_misa = m.id_misa AND s.estado <> 'ANULADO'), '[]'::jsonb),`]];

const AGENDA = 'misas.f_agenda_global(date,date)';
const agenda = [[`SELECT 'SACRAMENTO', s.id_sacramento, p.nombre, s.fecha_programada, s.hora, misas.f_parametro(s.id_parroquia, 'MISA_DURACION_MINUTOS'), c.nombre,`,
  `SELECT 'SACRAMENTO', s.id_sacramento, p.nombre, s.fecha_programada, s.hora, COALESCE(s.duracion_min, misas.f_parametro(s.id_parroquia, 'MISA_DURACION_MINUTOS')),
             c.nombre || CASE WHEN s.id_misa IS NOT NULL THEN ' (dentro de la misa)' ELSE '' END,`]];

const PARCHES = [[CHOQUE, choque], [SACRAMENTO, sacramento], [MISA, misa], [HORARIO, horario], [SOLICITUD, solicitud],
  [DETALLE_SAC, detalleSac], [PARAMETROS_SAC, parametrosSac], [DETALLE_MISA, detalleMisa], [AGENDA, agenda]];

export const up = (pgm) => {
  pgm.sql(String.raw`
    ALTER TABLE sacramentos.sacramentos
      ADD COLUMN duracion_min integer CHECK (duracion_min BETWEEN 10 AND 600),
      ADD COLUMN id_misa integer REFERENCES misas.misas (id_misa) ON DELETE SET NULL;
    CREATE INDEX sacramentos_misa_idx ON sacramentos.sacramentos (id_misa) WHERE id_misa IS NOT NULL;
    CREATE INDEX sacramentos_agenda_idx ON sacramentos.sacramentos (fecha_programada) WHERE estado = 'PROGRAMADO';

    -- Choque de un sacramento: devuelve el motivo o NULL.
    CREATE FUNCTION misas.f_choque_sacramento(p_parroquia integer, p_clero integer, p_templo integer, p_fecha date, p_hora time,
                                              p_duracion integer, p_sacramento integer, p_misa integer)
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
         WHERE m.id_clero = p_clero AND m.estado IN ('PROGRAMADA', 'CELEBRADA') AND m.id_misa IS DISTINCT FROM p_misa
           AND m.fecha BETWEEN p_fecha - 1 AND p_fecha + 1
           AND m.fecha + m.hora < v_fin AND m.fecha + m.hora + make_interval(mins => m.duracion_min) > v_ini LIMIT 1;
        IF FOUND THEN RETURN format('El celebrante ya tiene una misa a las %s%s', to_char(r.hora, 'HH24:MI'), COALESCE(' en ' || r.nombre, '')); END IF;
      END IF;
      IF p_templo IS NOT NULL THEN
        SELECT m.hora INTO r FROM misas.misas m
         WHERE m.id_templo = p_templo AND m.estado IN ('PROGRAMADA', 'CELEBRADA') AND NOT m.fuera_templo AND m.id_misa IS DISTINCT FROM p_misa
           AND m.fecha BETWEEN p_fecha - 1 AND p_fecha + 1
           AND m.fecha + m.hora < v_fin AND m.fecha + m.hora + make_interval(mins => m.duracion_min) > v_ini LIMIT 1;
        IF FOUND THEN RETURN format('El templo ya tiene una misa a las %s', to_char(r.hora, 'HH24:MI')); END IF;
      END IF;
      -- Otros sacramentos que se superponen. Los de un mismo grupo (misma hora y mismo templo, o la misma misa) no chocan.
      SELECT s.hora, c.nombre, COALESCE(s.id_clero = p_clero, false) AS mismo INTO r
        FROM sacramentos.sacramentos s JOIN parametricas.par_clasificador c ON c.id_clasificador = s.tipo
       WHERE s.id_parroquia = p_parroquia AND s.estado = 'PROGRAMADO' AND s.id_sacramento IS DISTINCT FROM p_sacramento
         AND s.fecha_programada = p_fecha AND s.hora IS NOT NULL
         AND (s.id_clero = p_clero OR (s.id_templo = p_templo AND NOT s.a_domicilio))
         AND s.fecha_programada + s.hora < v_fin AND s.fecha_programada + s.hora + make_interval(mins => COALESCE(s.duracion_min, v_sac)) > v_ini
         AND NOT (s.hora = p_hora AND (s.id_misa = p_misa OR (s.id_templo = p_templo AND NOT s.a_domicilio)) IS TRUE)
       ORDER BY 3 DESC, s.hora LIMIT 1;
      IF FOUND THEN
        RETURN CASE WHEN r.mismo THEN format('El celebrante tiene programado a las %s: %s', to_char(r.hora, 'HH24:MI'), r.nombre)
                    ELSE format('El templo está ocupado a las %s: %s', to_char(r.hora, 'HH24:MI'), r.nombre) END;
      END IF;
      RETURN NULL;
    END $$;

    -- Asigna a quien aceptó la invitación como celebrante del sacramento, si está libre. Devuelve un aviso o NULL.
    CREATE FUNCTION sacramentos.f_asignar_aceptado(p_sacramento integer, p_clero integer) RETURNS text
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      s sacramentos.sacramentos%ROWTYPE;
      v_choque text;
    BEGIN
      SELECT * INTO s FROM sacramentos.sacramentos WHERE id_sacramento = p_sacramento FOR UPDATE;
      IF s.id_sacramento IS NULL OR s.estado = 'ANULADO' OR s.id_clero IS NOT NULL THEN RETURN NULL; END IF;
      IF s.estado = 'PROGRAMADO' AND s.hora IS NOT NULL AND s.fecha_programada >= current_date THEN
        v_choque := misas.f_choque_sacramento(s.id_parroquia, p_clero, CASE WHEN s.a_domicilio THEN NULL ELSE s.id_templo END, s.fecha_programada, s.hora,
                      COALESCE(s.duracion_min, misas.f_parametro(s.id_parroquia, 'MISA_DURACION_MINUTOS')), s.id_sacramento, s.id_misa);
        IF v_choque IS NOT NULL THEN RETURN v_choque; END IF;
      END IF;
      UPDATE sacramentos.sacramentos SET id_clero = p_clero, celebrante_texto = NULL, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_sacramento = s.id_sacramento;
      RETURN NULL;
    END $$;
    REVOKE ALL ON FUNCTION sacramentos.f_asignar_aceptado(integer, integer) FROM PUBLIC, pc_app;

    -- Misas programadas de un día, para celebrar un sacramento dentro de una de ellas.
    CREATE FUNCTION sacramentos.f_misas_del_dia(p_fecha date)
    RETURNS TABLE (id integer, nombre text, descripcion text, hora time, duracion_min integer, id_templo integer, lugar text, id_clero integer, celebrante text)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT m.id_misa, to_char(m.hora, 'HH24:MI') || ' · Misa ' || lower(tm.nombre) || COALESCE(' · ' || m.descripcion, ''),
             concat_ws(' · ', CASE WHEN m.fuera_templo THEN m.direccion ELSE t.nombre END, COALESCE(c.nombres || ' ' || c.apellidos, 'sin celebrante')),
             m.hora, m.duracion_min, m.id_templo, CASE WHEN m.fuera_templo THEN m.direccion ELSE t.nombre END, m.id_clero, c.nombres || ' ' || c.apellidos
        FROM misas.misas m
        JOIN parametricas.par_clasificador tm ON tm.id_clasificador = m.tipo_misa
        LEFT JOIN parroquia.templos t ON t.id_templo = m.id_templo
        LEFT JOIN parroquia.clero c ON c.id_clero = m.id_clero
       WHERE m.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('SACRAMENTOS_GESTION')
         AND m.estado = 'PROGRAMADA' AND m.fecha = p_fecha AND p_fecha >= current_date
       ORDER BY m.hora
    $$;
    ${PARCHES.map(([f, p]) => parche(f, p)).join('\n')}
  `);
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    ${PARCHES.map(([f, p]) => parche(f, inverso(p))).reverse().join('\n')}
    DROP INDEX sacramentos.sacramentos_agenda_idx;
    DROP FUNCTION sacramentos.f_misas_del_dia(date);
    DROP FUNCTION sacramentos.f_asignar_aceptado(integer, integer);
    DROP FUNCTION misas.f_choque_sacramento(integer, integer, integer, date, time, integer, integer, integer);
    ALTER TABLE sacramentos.sacramentos DROP COLUMN id_misa, DROP COLUMN duracion_min;
  `);
};
