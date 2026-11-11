// Inicio por perfil y estadísticas.
//
// Inicio: workflow.f_tablero() arma los bloques que la persona puede ver según sus roles; el perfil de mayor
// responsabilidad decide el orden (Párroco > Administrador > Contador > Secretaría > Vicario o Diácono > otros).
// - Agenda de hoy y la semana (el clero sin funciones de la parroquia ve sólo lo suyo).
// - Aviso de suscripción por vencer o vencida, para el párroco titular y el contador, con la fecha en que la parroquia
//   pasa a sólo consulta.
// - Contabilidad: saldos, ingresos y gastos, y alertas del flujo económico. Caja y talonarios de quien cobra.
// - Atención: registros rápidos de la secretaría y pendientes. Resumen de los módulos contratados para el párroco.
// - Empresa: suscripciones, solicitudes, cobros y soporte.
//
// Estadísticas: filas planas por reporte (sinna: cada variable es un campo, las gráficas se cuentan en el navegador).
// La empresa: suscripciones, solicitudes, ingresos, tickets y transcripciones. El párroco: los módulos que tiene.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, workflow, parroquia, empresa, contabilidad, cobros, misas, sacramentos, catequesis, comun, pastoral, parametricas, extensiones`;
const NOMBRE = (id) => `(SELECT nombre FROM parametricas.par_clasificador WHERE id_clasificador = ${id})`;
const SI_NO = (expr) => `CASE WHEN ${expr} THEN 'Sí' ELSE 'No' END`;
const ESTADO = (tabla, campo) => `(SELECT descripcion FROM workflow.wf_estados WHERE tabla = '${tabla}' AND estado = ${campo})`;

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES ('ESTADISTICAS_PARROQUIA', 'PARROQUIA', 'Genera las estadísticas de la parroquia');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado) VALUES ('PARROCO', 'ESTADISTICAS_PARROQUIA', true), ('RESPONSABLE_MOVIMIENTO', 'ESTADISTICAS_PARROQUIA', true);
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES
      (126, 'EMPRESA', 121, 'Estadísticas', '/estadisticas', 'query_stats', 0),
      (127, 'PARROQUIA', 10, 'Estadísticas', '/estadisticas', 'query_stats', 0);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('EMPRESA_ADMIN', 126), ('ESTADISTICAS_PARROQUIA', 127);

    -- Rango de edad a una fecha, para las estadísticas.
    CREATE FUNCTION comun.f_rango_edad(p_nacimiento date, p_fecha date) RETURNS text
    LANGUAGE sql IMMUTABLE AS $$
      SELECT CASE WHEN p_nacimiento IS NULL THEN NULL
        ELSE (SELECT CASE WHEN e < 1 THEN 'Menos de 1 año' WHEN e < 7 THEN '1 a 6 años' WHEN e < 13 THEN '7 a 12 años' WHEN e < 18 THEN '13 a 17 años'
                          WHEN e < 30 THEN '18 a 29 años' WHEN e < 45 THEN '30 a 44 años' WHEN e < 60 THEN '45 a 59 años' ELSE '60 años o más' END
                FROM (SELECT extract(year FROM age(COALESCE(p_fecha, current_date), p_nacimiento)) AS e) x) END
    $$;

    -- Departamento de un territorio (municipio o provincia).
    CREATE FUNCTION parametricas.f_departamento(p_territorio integer) RETURNS text
    LANGUAGE sql STABLE AS $$
      WITH RECURSIVE t AS (
        SELECT id_parametro, id_parametro_padre, id_nivel, nombre FROM parametricas.par_territorial WHERE id_parametro = p_territorio
        UNION ALL SELECT p.id_parametro, p.id_parametro_padre, p.id_nivel, p.nombre FROM parametricas.par_territorial p JOIN t ON p.id_parametro = t.id_parametro_padre WHERE t.id_nivel > 1)
      SELECT nombre FROM t WHERE id_nivel = 1
    $$;

    -- Perfil que decide el Inicio: el de mayor responsabilidad que la persona tenga en el lugar (o en la empresa).
    CREATE FUNCTION workflow.f_perfil_principal() RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT pu.perfil FROM workflow.wf_perfiles_usuario pu
       WHERE pu.id_usuario = workflow.f_ctx_usuario() AND pu.estado_wf = 'ACTIVO'
         AND CASE WHEN workflow.f_ctx_es_empresa() THEN pu.id_parroquia IS NULL ELSE pu.id_parroquia = workflow.f_ctx_parroquia() END
       ORDER BY array_position(ARRAY['SUPERADMIN', 'SOPORTE', 'OPERADOR_TRANSCRIPCION', 'PARROCO', 'RESPONSABLE_MOVIMIENTO', 'ADMINISTRADOR', 'CONTABILIDAD_EMPRESA', 'CONTADOR',
                                     'SECRETARIA', 'VICARIO', 'DIACONO', 'ORGANIZADOR', 'SACRISTAN', 'RESPONSABLE_GRUPO', 'COLABORADOR', 'EQUIPO_VIAJE', 'PARTICIPANTE']::varchar[], pu.perfil) NULLS LAST
       LIMIT 1
    $$;

    -- ---------------------------------------------------------------- bloques de la parroquia
    CREATE FUNCTION parroquia.f_bloque_agenda(p_solo_mio boolean) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('solo_mio', p_solo_mio, 'hoy', current_date,
        'eventos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('tipo', e.tipo, 'titulo', e.titulo, 'inicio', e.inicio, 'fin', e.fin, 'todo_el_dia', e.todo_el_dia,
                                     'lugar', e.lugar, 'celebrante', e.celebrante, 'estado', e.estado, 'ruta', e.ruta) ORDER BY e.inicio), '[]'::jsonb)
                      FROM (SELECT * FROM pastoral.f_eventos(workflow.f_ctx_parroquia(), workflow.f_ctx_usuario(), current_date, current_date + 6, p_solo_mio, NULL, true)
                             WHERE estado IS DISTINCT FROM 'CANCELADA' AND estado IS DISTINCT FROM 'ANULADO' ORDER BY inicio LIMIT 80) e))
    $$;

    CREATE FUNCTION parroquia.f_bloque_suscripcion() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN v ->> 'estado' IN ('POR_VENCER', 'EN_GRACIA', 'SOLO_CONSULTA', 'SUSPENDIDA') THEN v || jsonb_build_object('titular', workflow.f_tiene_rol('SUSCRIPCION_TITULAR')) END
        FROM (SELECT empresa.f_situacion(empresa.f_suscripcion_de(workflow.f_ctx_parroquia())) AS v) x
    $$;

    CREATE FUNCTION parroquia.f_bloque_contabilidad() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_p integer := workflow.f_ctx_parroquia();
      v_mes date := date_trunc('month', current_date)::date;
      v_cuentas jsonb;
      v_alertas jsonb := '[]'::jsonb;
      v_n integer;
      v_ing numeric;
      v_gas numeric;
    BEGIN
      SELECT COALESCE(jsonb_agg(jsonb_build_object('nombre', c.nombre, 'tipo', t.nombre, 'saldo', contabilidad.f_saldo(c.id_cuenta)) ORDER BY t.orden, c.nombre), '[]'::jsonb) INTO v_cuentas
        FROM contabilidad.cuentas c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo WHERE c.id_parroquia = v_p AND c.estado = 'ACTIVA';
      SELECT COALESCE(sum(monto) FILTER (WHERE tipo = 'INGRESO'), 0), COALESCE(sum(monto) FILTER (WHERE tipo = 'GASTO'), 0) INTO v_ing, v_gas
        FROM contabilidad.movimientos WHERE id_parroquia = v_p AND estado = 'REGISTRADO' AND fecha >= v_mes;

      v_n := contabilidad.f_contar_por_confirmar();
      IF v_n > 0 THEN v_alertas := v_alertas || jsonb_build_object('tono', 'alerta', 'texto', format('%s entrega(s) de dinero por confirmar', v_n), 'ruta', '/contabilidad'); END IF;
      SELECT count(*) INTO v_n FROM generate_series(
          date_trunc('month', (SELECT min(fecha) FROM contabilidad.movimientos WHERE id_parroquia = v_p))::date, v_mes - interval '1 month', interval '1 month') g(m)
       WHERE NOT EXISTS (SELECT 1 FROM contabilidad.periodos p WHERE p.id_parroquia = v_p AND p.periodo = g.m::date AND p.estado = 'CERRADO');
      IF v_n > 0 THEN v_alertas := v_alertas || jsonb_build_object('tono', 'alerta', 'texto', format('%s mes(es) anterior(es) sin cerrar', v_n), 'ruta', '/contabilidad/cierres'); END IF;
      SELECT count(*) INTO v_n FROM contabilidad.sesiones_caja WHERE id_parroquia = v_p AND estado = 'ABIERTA' AND fecha_apertura::date < current_date;
      IF v_n > 0 THEN v_alertas := v_alertas || jsonb_build_object('tono', 'alerta', 'texto', format('%s caja(s) abierta(s) desde días anteriores, sin arqueo', v_n), 'ruta', '/contabilidad/cajas'); END IF;
      SELECT count(*) INTO v_n FROM jsonb_array_elements(v_cuentas) x WHERE (x ->> 'saldo')::numeric < 0;
      IF v_n > 0 THEN v_alertas := v_alertas || jsonb_build_object('tono', 'peligro', 'texto', format('%s cuenta(s) con saldo negativo', v_n), 'ruta', '/contabilidad/cuentas'); END IF;
      IF v_gas > v_ing AND v_gas > 0 THEN v_alertas := v_alertas || jsonb_build_object('tono', 'peligro', 'texto', 'Este mes los gastos superan a los ingresos', 'ruta', '/contabilidad/reportes'); END IF;
      IF workflow.f_tiene_rol('AJUSTES_AUTORIZAR') THEN
        v_n := cobros.f_contar_ajustes();
        IF v_n > 0 THEN v_alertas := v_alertas || jsonb_build_object('tono', 'alerta', 'texto', format('%s ajuste(s) de cobro por autorizar', v_n), 'ruta', '/cobros/ajustes'); END IF;
      END IF;

      RETURN jsonb_build_object('cuentas', v_cuentas, 'total', (SELECT COALESCE(sum((x ->> 'saldo')::numeric), 0) FROM jsonb_array_elements(v_cuentas) x),
        'mes', jsonb_build_object('ingresos', v_ing, 'gastos', v_gas), 'alertas', v_alertas,
        'meses', (SELECT jsonb_agg(jsonb_build_object('mes', g.m::date,
                     'ingresos', (SELECT COALESCE(sum(monto), 0) FROM contabilidad.movimientos WHERE id_parroquia = v_p AND estado = 'REGISTRADO' AND tipo = 'INGRESO' AND date_trunc('month', fecha) = g.m),
                     'gastos', (SELECT COALESCE(sum(monto), 0) FROM contabilidad.movimientos WHERE id_parroquia = v_p AND estado = 'REGISTRADO' AND tipo = 'GASTO' AND date_trunc('month', fecha) = g.m)) ORDER BY g.m)
                    FROM generate_series(v_mes - interval '5 months', v_mes, interval '1 month') g(m)),
        'gastos_categoria', (SELECT COALESCE(jsonb_agg(jsonb_build_object('etiqueta', x.nombre, 'cantidad', x.total) ORDER BY x.total DESC), '[]'::jsonb) FROM (
                               SELECT k.nombre, sum(m.monto) AS total FROM contabilidad.movimientos m JOIN contabilidad.categorias k ON k.id_categoria = m.id_categoria
                                WHERE m.id_parroquia = v_p AND m.estado = 'REGISTRADO' AND m.tipo = 'GASTO' AND m.fecha >= v_mes GROUP BY k.nombre ORDER BY 2 DESC LIMIT 7) x));
    END $$;

    CREATE FUNCTION parroquia.f_bloque_caja() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN c.id_cuenta IS NOT NULL THEN jsonb_build_object('nombre', c.nombre, 'saldo', contabilidad.f_saldo(c.id_cuenta),
               'sesion', (SELECT jsonb_build_object('desde', s.fecha_apertura) FROM contabilidad.sesiones_caja s WHERE s.id_cuenta = c.id_cuenta AND s.estado = 'ABIERTA' ORDER BY s.id_sesion DESC LIMIT 1),
               'hoy', (SELECT jsonb_build_object('ingresos', COALESCE(sum(monto) FILTER (WHERE id_cuenta_destino = c.id_cuenta OR (tipo = 'INGRESO' AND id_cuenta = c.id_cuenta)), 0),
                                                 'gastos', COALESCE(sum(monto) FILTER (WHERE id_cuenta = c.id_cuenta AND tipo IN ('GASTO', 'TRANSFERENCIA')), 0))
                         FROM contabilidad.movimientos WHERE (id_cuenta = c.id_cuenta OR id_cuenta_destino = c.id_cuenta) AND estado = 'REGISTRADO' AND fecha = current_date),
               'por_confirmar', contabilidad.f_contar_por_confirmar(),
               'ultimos', (SELECT COALESCE(jsonb_agg(x ORDER BY x ->> 'id' DESC), '[]'::jsonb) FROM (
                             SELECT jsonb_build_object('id', m.id_movimiento, 'fecha', m.fecha, 'descripcion', m.descripcion, 'monto', m.monto,
                                      'entra', m.id_cuenta_destino = c.id_cuenta OR (m.tipo = 'INGRESO' AND m.id_cuenta = c.id_cuenta)) x
                               FROM contabilidad.movimientos m WHERE (m.id_cuenta = c.id_cuenta OR m.id_cuenta_destino = c.id_cuenta) AND m.estado IN ('REGISTRADO', 'POR_CONFIRMAR')
                              ORDER BY m.id_movimiento DESC LIMIT 8) y)) END
        FROM (SELECT * FROM contabilidad.cuentas WHERE id_parroquia = workflow.f_ctx_parroquia() AND id_responsable = workflow.f_ctx_usuario() AND estado = 'ACTIVA' LIMIT 1) c
        RIGHT JOIN (SELECT 1) uno ON true
    $$;

    CREATE FUNCTION parroquia.f_bloque_talonarios() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('nombre', t.nombre, 'tipo', t.tipo, 'siguiente', t.siguiente, 'hasta', t.hasta,
               'restantes', t.hasta - t.siguiente + 1, 'total', t.hasta - t.desde + 1) ORDER BY t.nombre), '[]'::jsonb)
        FROM cobros.talonarios t WHERE t.id_parroquia = workflow.f_ctx_parroquia() AND t.estado = 'ACTIVO'
    $$;

    CREATE FUNCTION parroquia.f_bloque_atencion() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'acciones', (SELECT COALESCE(jsonb_agg(a.clave), '[]'::jsonb) FROM (VALUES
            ('INTENCION', workflow.f_tiene_rol('MISAS_GESTION') AND empresa.f_modulo_habilitado('MISAS')),
            ('SACRAMENTO', workflow.f_tiene_rol('SACRAMENTOS_GESTION') AND empresa.f_modulo_habilitado('SACRAMENTOS')),
            ('CATEQUESIS', workflow.f_tiene_rol('CATEQUESIS_GESTION') AND empresa.f_modulo_habilitado('CATEQUESIS')),
            ('CERTIFICADO', workflow.f_tiene_rol('CERTIFICADOS_EMISION') AND empresa.f_modulo_habilitado('SACRAMENTOS')),
            ('FELIGRES', workflow.f_tiene_rol('PERSONAS_GESTION'))) a(clave, ok) WHERE a.ok),
        'pendientes', jsonb_build_object(
            'sacramentos', CASE WHEN workflow.f_tiene_rol('SACRAMENTOS_GESTION') THEN sacramentos.f_contar_pendientes() END,
            'borradores', CASE WHEN workflow.f_tiene_rol('SACRAMENTOS_GESTION') THEN sacramentos.f_contar_borradores() END,
            'intenciones_hoy', (SELECT count(*) FROM misas.intenciones i JOIN misas.misas m ON m.id_misa = i.id_misa
                                 WHERE m.id_parroquia = workflow.f_ctx_parroquia() AND m.fecha = current_date AND i.estado = 'REGISTRADA'),
            'intenciones_sin_pagar', (SELECT count(*) FROM misas.intenciones i JOIN misas.misas m ON m.id_misa = i.id_misa
                                 WHERE m.id_parroquia = workflow.f_ctx_parroquia() AND m.fecha >= current_date AND i.estado = 'REGISTRADA' AND NOT COALESCE(i.pagado, false) AND COALESCE(i.ofrenda, 0) > 0)))
    $$;

    -- Resumen de los módulos contratados, para el párroco: lo del año y de los últimos meses.
    CREATE FUNCTION parroquia.f_bloque_modulos() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH p AS (SELECT workflow.f_ctx_parroquia() AS id, date_trunc('year', current_date)::date AS anio, (date_trunc('month', current_date) - interval '5 months')::date AS desde)
      SELECT jsonb_strip_nulls(jsonb_build_object(
        'sacramentos', CASE WHEN empresa.f_modulo_habilitado('SACRAMENTOS') THEN (
            SELECT COALESCE(jsonb_agg(jsonb_build_object('etiqueta', x.nombre, 'cantidad', x.n) ORDER BY x.n DESC), '[]'::jsonb) FROM (
              SELECT t.nombre, count(*) AS n FROM sacramentos.sacramentos s JOIN parametricas.par_clasificador t ON t.id_clasificador = s.tipo, p
               WHERE s.id_parroquia = p.id AND s.estado IN ('CELEBRADO', 'REGISTRADO') AND COALESCE(s.fecha_celebracion, s.fecha_programada) >= p.anio GROUP BY t.nombre) x) END,
        'misas', CASE WHEN empresa.f_modulo_habilitado('MISAS') THEN (
            SELECT jsonb_agg(jsonb_build_object('mes', g.m::date,
                     'misas', (SELECT count(*) FROM misas.misas m WHERE m.id_parroquia = p.id AND m.estado IN ('CELEBRADA', 'PROGRAMADA') AND date_trunc('month', m.fecha) = g.m),
                     'intenciones', (SELECT count(*) FROM misas.intenciones i JOIN misas.misas m ON m.id_misa = i.id_misa WHERE m.id_parroquia = p.id AND i.estado = 'REGISTRADA' AND date_trunc('month', m.fecha) = g.m))
                     ORDER BY g.m)
              FROM p, generate_series(p.desde, date_trunc('month', current_date), interval '1 month') g(m)) END,
        'catequesis', CASE WHEN empresa.f_modulo_habilitado('CATEQUESIS') THEN (
            SELECT COALESCE(jsonb_agg(jsonb_build_object('etiqueta', x.nombre, 'cantidad', x.n) ORDER BY x.n DESC), '[]'::jsonb) FROM (
              SELECT c.nombre, count(*) AS n FROM catequesis.inscripciones i JOIN catequesis.cursos c ON c.id_curso = i.id_curso, p
               WHERE c.id_parroquia = p.id AND i.estado = 'INSCRITO' GROUP BY c.nombre ORDER BY 2 DESC LIMIT 8) x) END,
        'feligreses', CASE WHEN empresa.f_modulo_habilitado('FELIGRESES') THEN (
            SELECT jsonb_build_object('total', count(*), 'nuevos_mes', count(*) FILTER (WHERE pe.fecha_creado >= date_trunc('month', current_date)))
              FROM comun.personas pe, p WHERE pe.id_parroquia = p.id AND pe.estado = 'ACTIVO' AND pe.id_fusionada_en IS NULL) END))
    $$;

    -- Clero sin funciones de la parroquia: lo que le asignaron.
    CREATE FUNCTION parroquia.f_bloque_clero() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH yo AS (SELECT id_clero FROM parroquia.clero WHERE id_usuario = workflow.f_ctx_usuario())
      SELECT jsonb_build_object(
        'misas_mes', (SELECT count(*) FROM misas.misas m WHERE m.id_clero IN (SELECT id_clero FROM yo) AND m.estado IN ('PROGRAMADA', 'CELEBRADA') AND date_trunc('month', m.fecha) = date_trunc('month', current_date)),
        'sacramentos_proximos', (SELECT count(*) FROM sacramentos.sacramentos s WHERE s.id_clero IN (SELECT id_clero FROM yo) AND s.estado = 'PROGRAMADO' AND s.fecha_programada BETWEEN current_date AND current_date + 30),
        'por_registrar', (SELECT count(*) FROM sacramentos.sacramentos s WHERE s.id_clero IN (SELECT id_clero FROM yo) AND s.estado = 'CELEBRADO'))
    $$;

    -- ---------------------------------------------------------------- bloques de la empresa
    CREATE FUNCTION empresa.f_bloque_empresa() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH s AS (
        SELECT su.*, empresa.f_situacion(su.id_suscripcion) AS sit,
               (SELECT string_agg(pa.nombre, ', ' ORDER BY pa.nombre) FROM parroquia.parroquias pa WHERE pa.id_suscripcion = su.id_suscripcion AND pa.tipo <> 'EMPRESA') AS lugares
          FROM empresa.suscripciones su
         WHERE EXISTS (SELECT 1 FROM parroquia.parroquias pa WHERE pa.id_suscripcion = su.id_suscripcion AND pa.tipo <> 'EMPRESA')),
      meses AS (SELECT g.m::date AS m FROM generate_series(date_trunc('month', current_date) - interval '11 months', date_trunc('month', current_date), interval '1 month') g(m))
      SELECT jsonb_build_object(
        'kpi', jsonb_build_object(
          'lugares', (SELECT count(*) FROM parroquia.parroquias WHERE estado = 'ACTIVA' AND tipo <> 'EMPRESA'),
          'pagando', (SELECT count(*) FROM s WHERE sit ->> 'estado' IN ('AL_DIA', 'POR_VENCER') AND NOT (sit ->> 'prueba')::boolean),
          'prueba', (SELECT count(*) FROM s WHERE (sit ->> 'prueba')::boolean AND sit ->> 'estado' IN ('PRUEBA', 'POR_VENCER')),
          'por_vencer', (SELECT count(*) FROM s WHERE sit ->> 'estado' = 'POR_VENCER'),
          'vencidas', (SELECT count(*) FROM s WHERE sit ->> 'estado' IN ('EN_GRACIA', 'SOLO_CONSULTA')),
          'suspendidas', (SELECT count(*) FROM s WHERE sit ->> 'estado' = 'SUSPENDIDA'),
          'mensual', (SELECT COALESCE(sum(monto_mensual), 0) FROM s WHERE sit ->> 'estado' IN ('AL_DIA', 'POR_VENCER', 'EN_GRACIA') AND NOT (sit ->> 'prueba')::boolean),
          'cobrado_mes', (SELECT COALESCE(sum(monto), 0) FROM empresa.pagos WHERE estado = 'CONFIRMADO' AND COALESCE(fecha_atencion, fecha_creado) >= date_trunc('month', current_date)),
          'solicitudes', empresa.f_contar_solicitudes_nuevas(),
          'pagos', empresa.f_contar_pagos_por_confirmar(),
          'donaciones', (SELECT count(*) FROM empresa.donaciones WHERE estado = 'ENVIADA'),
          'tickets', empresa.f_contar_tickets_por_atender()),
        'altas', (SELECT jsonb_agg(jsonb_build_object('mes', meses.m, 'cantidad', (SELECT count(*) FROM s WHERE date_trunc('month', s.fecha_inicio) = meses.m)) ORDER BY meses.m) FROM meses),
        'ingresos', (SELECT jsonb_agg(jsonb_build_object('mes', meses.m, 'cantidad', (SELECT COALESCE(sum(p.monto), 0) FROM empresa.pagos p WHERE p.estado = 'CONFIRMADO'
                       AND date_trunc('month', COALESCE(p.fecha_atencion, p.fecha_creado)) = meses.m)) ORDER BY meses.m) FROM meses),
        'situacion', (SELECT COALESCE(jsonb_agg(jsonb_build_object('etiqueta', x.d, 'cantidad', x.n) ORDER BY x.n DESC), '[]'::jsonb)
                        FROM (SELECT sit ->> 'descripcion' AS d, count(*) AS n FROM s GROUP BY 1) x),
        'planes', (SELECT COALESCE(jsonb_agg(jsonb_build_object('etiqueta', x.nombre, 'cantidad', x.n) ORDER BY x.n DESC), '[]'::jsonb)
                     FROM (SELECT pl.nombre, count(*) AS n FROM s JOIN empresa.planes pl ON pl.id_plan = s.id_plan WHERE s.estado = 'VIGENTE' GROUP BY pl.nombre) x),
        'modulos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('etiqueta', x.titulo, 'cantidad', x.n) ORDER BY x.n DESC), '[]'::jsonb)
                      FROM (SELECT m.titulo, count(*) AS n FROM s, unnest(s.modulos) u(id) JOIN empresa.portal_modulos m ON m.id_portal_modulo = u.id WHERE s.estado = 'VIGENTE' GROUP BY m.titulo) x),
        'vencen', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id_suscripcion, 'lugares', lugares, 'vence', sit ->> 'vence', 'estado', sit ->> 'descripcion', 'tono', sit ->> 'tono',
                                'monto', monto_mensual, 'prueba', (sit ->> 'prueba')::boolean) ORDER BY sit ->> 'vence'), '[]'::jsonb)
                     FROM s WHERE sit ->> 'estado' IN ('POR_VENCER', 'EN_GRACIA') OR (sit ->> 'estado' IN ('AL_DIA', 'PRUEBA') AND (sit ->> 'dias')::integer <= 15)),
        'nuevas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id_solicitud, 'nombre', x.nombre, 'lugar', COALESCE(x.parroquia, x.grupo_nuevo), 'tipo', x.tipo, 'fecha', x.fecha_solicitud,
                                'monto', COALESCE(x.monto_mensual, x.monto_estimado)) ORDER BY x.fecha_solicitud DESC), '[]'::jsonb)
                     FROM (SELECT * FROM empresa.solicitudes_contacto WHERE estado = 'NUEVA' ORDER BY fecha_solicitud DESC LIMIT 6) x))
    $$;

    CREATE FUNCTION empresa.f_bloque_soporte() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'por_atender', empresa.f_contar_tickets_por_atender(),
        'sin_asignar', (SELECT count(*) FROM empresa.tickets_soporte WHERE id_asignado IS NULL AND estado NOT IN ('RESUELTO', 'CERRADO')),
        'mios', (SELECT count(*) FROM empresa.tickets_soporte WHERE id_asignado = workflow.f_ctx_usuario() AND estado NOT IN ('RESUELTO', 'CERRADO')),
        'consultas', (SELECT count(*) FROM empresa.consultas_soporte WHERE estado = 'NUEVA'),
        'calificacion', (SELECT round(avg(calificacion), 1) FROM empresa.tickets_soporte WHERE calificacion IS NOT NULL AND fecha_cerrado >= current_date - 90),
        'horas_resolver', (SELECT round(avg(extract(epoch FROM fecha_resuelto - fecha_creado) / 3600)::numeric, 1) FROM empresa.tickets_soporte WHERE fecha_resuelto >= current_date - 90),
        'estados', (SELECT COALESCE(jsonb_agg(jsonb_build_object('etiqueta', x.d, 'cantidad', x.n) ORDER BY x.n DESC), '[]'::jsonb)
                      FROM (SELECT COALESCE(${ESTADO('TICKETS_SOPORTE', 't.estado')}, t.estado) AS d, count(*) AS n FROM empresa.tickets_soporte t WHERE t.estado NOT IN ('CERRADO') GROUP BY 1) x),
        'temas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('etiqueta', x.nombre, 'cantidad', x.n) ORDER BY x.n DESC), '[]'::jsonb)
                    FROM (SELECT ${NOMBRE('t.id_tema')} AS nombre, count(*) AS n FROM empresa.tickets_soporte t WHERE t.fecha_creado >= current_date - 30 GROUP BY 1) x),
        'semanas', (SELECT jsonb_agg(jsonb_build_object('mes', g.d::date, 'cantidad', (SELECT count(*) FROM empresa.tickets_soporte t WHERE date_trunc('week', t.fecha_creado) = g.d)) ORDER BY g.d)
                      FROM generate_series(date_trunc('week', current_date) - interval '7 weeks', date_trunc('week', current_date), interval '1 week') g(d)))
    $$;

    -- ---------------------------------------------------------------- tablero
    CREATE FUNCTION workflow.f_tablero() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_principal text := workflow.f_perfil_principal();
      v_clero_solo boolean;
      b jsonb := '{}'::jsonb;
    BEGIN
      IF workflow.f_ctx_es_empresa() THEN
        IF workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN') THEN b := b || jsonb_build_object('empresa', empresa.f_bloque_empresa()); END IF;
        IF workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'SOPORTE_EMPRESA') THEN b := b || jsonb_build_object('soporte', empresa.f_bloque_soporte()); END IF;
        RETURN jsonb_build_object('principal', v_principal, 'bloques', b);
      END IF;
      IF workflow.f_ctx_parroquia() IS NULL THEN RETURN jsonb_build_object('principal', v_principal, 'bloques', b); END IF;

      -- El clero que no tiene funciones de la parroquia ve su propia agenda.
      v_clero_solo := workflow.f_tiene_rol('AGENDA_CLERO') AND NOT workflow.f_tiene_rol('PARROQUIA_ADMIN') AND NOT workflow.f_tiene_rol('MISAS_GESTION');
      IF workflow.f_tiene_rol('CALENDARIO') THEN b := b || jsonb_build_object('agenda', parroquia.f_bloque_agenda(v_clero_solo)); END IF;
      IF workflow.f_tiene_rol('SUSCRIPCION_TITULAR') OR workflow.f_tiene_rol('CONTABILIDAD_ADMIN') THEN b := b || jsonb_build_object('suscripcion', parroquia.f_bloque_suscripcion()); END IF;
      IF workflow.f_tiene_rol('CONTABILIDAD_ADMIN') AND empresa.f_modulo_habilitado('CONTABILIDAD') THEN b := b || jsonb_build_object('contabilidad', parroquia.f_bloque_contabilidad()); END IF;
      IF workflow.f_tiene_rol('CONTABILIDAD_USO') AND NOT workflow.f_tiene_rol('CONTABILIDAD_ADMIN') AND empresa.f_modulo_habilitado('CONTABILIDAD') THEN
        b := b || jsonb_build_object('caja', parroquia.f_bloque_caja());
      END IF;
      IF workflow.f_tiene_rol('TALONARIOS_GESTION') THEN b := b || jsonb_build_object('talonarios', parroquia.f_bloque_talonarios()); END IF;
      IF workflow.f_tiene_rol('MISAS_GESTION') OR workflow.f_tiene_rol('SACRAMENTOS_GESTION') OR workflow.f_tiene_rol('CATEQUESIS_GESTION') THEN
        b := b || jsonb_build_object('atencion', parroquia.f_bloque_atencion());
      END IF;
      IF workflow.f_tiene_rol('PARROQUIA_ADMIN') THEN b := b || jsonb_build_object('modulos', parroquia.f_bloque_modulos()); END IF;
      IF v_clero_solo THEN b := b || jsonb_build_object('clero', parroquia.f_bloque_clero()); END IF;
      RETURN jsonb_build_object('principal', v_principal, 'bloques', b);
    END $$;

    -- ---------------------------------------------------------------- estadísticas
    -- Reportes que la persona puede generar en su lugar.
    CREATE FUNCTION workflow.f_estadisticas_disponibles() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(r.clave ORDER BY r.orden), '[]'::jsonb) FROM (VALUES
          ('suscripciones', 1, workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')),
          ('solicitudes', 2, workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')),
          ('ingresos', 3, workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')),
          ('tickets', 4, workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')),
          ('transcripciones', 5, workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')),
          ('sacramentos', 11, NOT workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol('ESTADISTICAS_PARROQUIA') AND empresa.f_modulo_habilitado('SACRAMENTOS')),
          ('misas', 12, NOT workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol('ESTADISTICAS_PARROQUIA') AND empresa.f_modulo_habilitado('MISAS')),
          ('intenciones', 13, NOT workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol('ESTADISTICAS_PARROQUIA') AND empresa.f_modulo_habilitado('MISAS')),
          ('catequesis', 14, NOT workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol('ESTADISTICAS_PARROQUIA') AND empresa.f_modulo_habilitado('CATEQUESIS')),
          ('cobros', 15, NOT workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol('ESTADISTICAS_PARROQUIA')),
          ('contabilidad', 16, NOT workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol('ESTADISTICAS_PARROQUIA') AND empresa.f_modulo_habilitado('CONTABILIDAD')),
          ('feligreses', 17, NOT workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol('ESTADISTICAS_PARROQUIA') AND empresa.f_modulo_habilitado('FELIGRESES'))
        ) r(clave, orden, ok) WHERE r.ok
    $$;

    -- Filas planas de un reporte en un rango de fechas; null si no le corresponde a la persona.
    CREATE FUNCTION workflow.f_estadistica(p_reporte text, p_desde date, p_hasta date) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_p integer := workflow.f_ctx_parroquia();
      d date := COALESCE(p_desde, '1900-01-01');
      h date := COALESCE(p_hasta, '2999-12-31');
      r jsonb;
    BEGIN
      IF NOT workflow.f_estadisticas_disponibles() ? p_reporte THEN RETURN NULL; END IF;
      CASE p_reporte
      WHEN 'suscripciones' THEN
        SELECT jsonb_agg(jsonb_build_object('fecha', s.fecha_inicio, 'lugar', pa.nombre, 'tipo_lugar', CASE pa.tipo WHEN 'MOVIMIENTO' THEN 'Movimiento' ELSE 'Parroquia' END,
                 'plan', pl.nombre, 'situacion', empresa.f_situacion(s.id_suscripcion) ->> 'descripcion', 'estado', ${ESTADO('PARROQUIAS', 'pa.estado')},
                 'uso_gratis', ${SI_NO(`(empresa.f_situacion(s.id_suscripcion) ->> 'prueba')::boolean`)}, 'periodicidad', initcap(lower(COALESCE(s.periodicidad, 'Mensual'))),
                 'diocesis', ec.nombre, 'departamento', parametricas.f_departamento(pa.id_territorio), 'monto_mensual', s.monto_mensual,
                 'comercializador', (SELECT c.nombres || ' ' || c.apellidos FROM empresa.colaboradores c WHERE c.id_colaborador = s.id_comercializador),
                 'modulos', (SELECT COALESCE(jsonb_agg(m.titulo ORDER BY m.orden), '[]'::jsonb) FROM unnest(s.modulos) u(id) JOIN empresa.portal_modulos m ON m.id_portal_modulo = u.id)))
          INTO r FROM parroquia.parroquias pa JOIN empresa.suscripciones s ON s.id_suscripcion = pa.id_suscripcion JOIN empresa.planes pl ON pl.id_plan = s.id_plan
          LEFT JOIN parametricas.par_eclesiastico ec ON ec.id_circunscripcion = pa.id_circunscripcion
         WHERE pa.tipo <> 'EMPRESA' AND s.fecha_inicio BETWEEN d AND h;
      WHEN 'solicitudes' THEN
        SELECT jsonb_agg(jsonb_build_object('fecha', x.fecha_solicitud::date, 'nombre', x.nombre, 'lugar', COALESCE(x.parroquia, x.grupo_nuevo),
                 'tipo', CASE x.tipo WHEN 'PEREGRINACIONES' THEN 'Peregrinaciones' WHEN 'MOVIMIENTO' THEN 'Movimiento' ELSE 'Parroquia' END,
                 'origen', CASE x.origen WHEN 'REGISTRO' THEN 'Registro directo' ELSE 'Formulario del portal' END,
                 'estado', ${ESTADO('SOLICITUDES_CONTACTO', 'x.estado')}, 'plan', (SELECT nombre FROM empresa.planes WHERE id_plan = x.id_plan),
                 'diocesis', (SELECT nombre FROM parametricas.par_eclesiastico WHERE id_circunscripcion = x.id_circunscripcion),
                 'departamento', (SELECT nombre FROM parametricas.par_territorial WHERE id_parametro = x.id_departamento),
                 'convertida', ${SI_NO('EXISTS (SELECT 1 FROM empresa.suscripciones s WHERE s.id_solicitud = x.id_solicitud)')},
                 'paga', ${SI_NO(`EXISTS (SELECT 1 FROM empresa.suscripciones s JOIN empresa.pagos p ON p.id_suscripcion = s.id_suscripcion WHERE s.id_solicitud = x.id_solicitud AND p.estado = 'CONFIRMADO')`)},
                 'monto_mensual', COALESCE(x.monto_mensual, x.monto_estimado),
                 'modulos', (SELECT COALESCE(jsonb_agg(m.titulo ORDER BY m.orden), '[]'::jsonb) FROM unnest(x.modulos) u(id) JOIN empresa.portal_modulos m ON m.id_portal_modulo = u.id)))
          INTO r FROM empresa.solicitudes_contacto x WHERE x.fecha_solicitud::date BETWEEN d AND h;
      WHEN 'ingresos' THEN
        SELECT jsonb_agg(y) INTO r FROM (
          SELECT jsonb_build_object('fecha', COALESCE(p.fecha_atencion, p.fecha_creado)::date, 'concepto', 'Suscripción', 'monto', p.monto - p.monto_extras,
                   'plan', pl.nombre, 'modalidad', initcap(lower(p.modalidad)), 'lugar', (SELECT string_agg(pa.nombre, ', ') FROM parroquia.parroquias pa WHERE pa.id_suscripcion = p.id_suscripcion),
                   'cuenta', k.banco || ' ' || k.numero) AS y
            FROM empresa.pagos p JOIN empresa.suscripciones s ON s.id_suscripcion = p.id_suscripcion JOIN empresa.planes pl ON pl.id_plan = s.id_plan
            LEFT JOIN empresa.cuentas_cobro k ON k.id_cuenta_cobro = p.id_cuenta_cobro
           WHERE p.estado = 'CONFIRMADO' AND p.monto - p.monto_extras > 0 AND COALESCE(p.fecha_atencion, p.fecha_creado)::date BETWEEN d AND h
          UNION ALL
          SELECT jsonb_build_object('fecha', COALESCE(p.fecha_atencion, p.fecha_creado)::date, 'concepto', 'Servicios extra', 'monto', p.monto_extras, 'plan', pl.nombre,
                   'modalidad', initcap(lower(p.modalidad)), 'lugar', (SELECT string_agg(pa.nombre, ', ') FROM parroquia.parroquias pa WHERE pa.id_suscripcion = p.id_suscripcion),
                   'cuenta', k.banco || ' ' || k.numero)
            FROM empresa.pagos p JOIN empresa.suscripciones s ON s.id_suscripcion = p.id_suscripcion JOIN empresa.planes pl ON pl.id_plan = s.id_plan
            LEFT JOIN empresa.cuentas_cobro k ON k.id_cuenta_cobro = p.id_cuenta_cobro
           WHERE p.estado = 'CONFIRMADO' AND p.monto_extras > 0 AND COALESCE(p.fecha_atencion, p.fecha_creado)::date BETWEEN d AND h
          UNION ALL
          SELECT jsonb_build_object('fecha', o.fecha_atencion::date, 'concepto', 'Donación', 'monto', o.monto, 'plan', NULL, 'modalidad', NULL,
                   'lugar', CASE WHEN o.nombre IS NULL THEN 'Anónima' ELSE 'Con nombre' END, 'cuenta', k.banco || ' ' || k.numero)
            FROM empresa.donaciones o JOIN empresa.cuentas_cobro k ON k.id_cuenta_cobro = o.id_cuenta_cobro
           WHERE o.estado = 'CONFIRMADA' AND o.fecha_atencion::date BETWEEN d AND h) z;
      WHEN 'tickets' THEN
        SELECT jsonb_agg(jsonb_build_object('fecha', t.fecha_creado::date, 'asunto', t.asunto, 'tema', ${NOMBRE('t.id_tema')},
                 'estado', COALESCE(${ESTADO('TICKETS_SOPORTE', 't.estado')}, t.estado),
                 'origen', CASE WHEN t.id_usuario IS NULL THEN 'Portal (sin cuenta)' ELSE 'Desde el sistema' END,
                 'asignado', (SELECT u.nombres || ' ' || u.apellidos FROM workflow.wf_usuario u WHERE u.id_usuario = t.id_asignado),
                 'calificacion', CASE WHEN t.calificacion IS NULL THEN NULL ELSE t.calificacion || ' de 5' END,
                 'tiempo', CASE WHEN t.fecha_resuelto IS NULL THEN 'Sin resolver' WHEN t.fecha_resuelto - t.fecha_creado < interval '4 hours' THEN 'Menos de 4 horas'
                                WHEN t.fecha_resuelto - t.fecha_creado < interval '1 day' THEN 'Menos de 1 día' WHEN t.fecha_resuelto - t.fecha_creado < interval '3 days' THEN '1 a 3 días'
                                ELSE 'Más de 3 días' END,
                 'cierre', CASE WHEN t.cierre_automatico THEN 'Automático' WHEN t.fecha_cerrado IS NOT NULL THEN 'Confirmado' END))
          INTO r FROM empresa.tickets_soporte t WHERE t.fecha_creado::date BETWEEN d AND h;
      WHEN 'transcripciones' THEN
        SELECT jsonb_agg(jsonb_build_object('fecha', t.fecha_solicitud::date, 'lugar', pa.nombre, 'libro', ${NOMBRE('t.tipo')}, 'estado', ${ESTADO('TRANSCRIPCIONES', 't.estado')},
                 'departamento', parametricas.f_departamento(pa.id_territorio), 'registros', COALESCE(t.registros_transcritos, t.registros_estimados),
                 'monto', COALESCE(t.monto_final, t.monto_cotizado)))
          INTO r FROM empresa.transcripciones t JOIN parroquia.parroquias pa ON pa.id_parroquia = t.id_parroquia WHERE t.fecha_solicitud::date BETWEEN d AND h;
      WHEN 'sacramentos' THEN
        SELECT jsonb_agg(jsonb_build_object('fecha', COALESCE(s.fecha_celebracion, s.fecha_programada, s.fecha_solicitud), 'sacramento', ${NOMBRE('s.tipo')},
                 'estado', ${ESTADO('SACRAMENTOS', 's.estado')}, 'emergencia', ${SI_NO('s.emergencia')}, 'fuera_templo', ${SI_NO('s.a_domicilio')},
                 'templo', (SELECT nombre FROM parroquia.templos WHERE id_templo = s.id_templo),
                 'celebrante', COALESCE((SELECT c.nombres || ' ' || c.apellidos FROM parroquia.clero c WHERE c.id_clero = s.id_clero), s.celebrante_texto),
                 'sexo', ${NOMBRE('pe.id_sexo')}, 'rango_edad', comun.f_rango_edad(pe.fecha_nacimiento, COALESCE(s.fecha_celebracion, s.fecha_programada)),
                 'importado', ${SI_NO('s.id_importacion IS NOT NULL')}))
          INTO r FROM sacramentos.sacramentos s LEFT JOIN comun.personas pe ON pe.id_persona = s.id_persona
         WHERE s.id_parroquia = v_p AND s.estado <> 'ANULADO' AND COALESCE(s.fecha_celebracion, s.fecha_programada, s.fecha_solicitud) BETWEEN d AND h;
      WHEN 'misas' THEN
        SELECT jsonb_agg(jsonb_build_object('fecha', m.fecha, 'tipo_misa', ${NOMBRE('m.tipo_misa')}, 'estado', ${ESTADO('MISAS', 'm.estado')},
                 'templo', CASE WHEN m.fuera_templo THEN 'Fuera del templo' ELSE (SELECT nombre FROM parroquia.templos WHERE id_templo = m.id_templo) END,
                 'celebrante', (SELECT c.nombres || ' ' || c.apellidos FROM parroquia.clero c WHERE c.id_clero = m.id_clero),
                 'hora', to_char(m.hora, 'HH24:MI'), 'con_intenciones', ${SI_NO('EXISTS (SELECT 1 FROM misas.intenciones i WHERE i.id_misa = m.id_misa AND i.estado = \'REGISTRADA\')')},
                 'colecta', m.colecta))
          INTO r FROM misas.misas m WHERE m.id_parroquia = v_p AND m.fecha BETWEEN d AND h;
      WHEN 'intenciones' THEN
        SELECT jsonb_agg(jsonb_build_object('fecha', m.fecha, 'tipo_intencion', ${NOMBRE('i.tipo')}, 'tipo_misa', ${NOMBRE('m.tipo_misa')}, 'estado', ${ESTADO('INTENCIONES', 'i.estado')},
                 'pagada', ${SI_NO('COALESCE(i.pagado, false)')}, 'templo', (SELECT nombre FROM parroquia.templos WHERE id_templo = m.id_templo), 'ofrenda', i.ofrenda))
          INTO r FROM misas.intenciones i JOIN misas.misas m ON m.id_misa = i.id_misa WHERE m.id_parroquia = v_p AND m.fecha BETWEEN d AND h;
      WHEN 'catequesis' THEN
        SELECT jsonb_agg(jsonb_build_object('fecha', c.fecha_inicio, 'curso', c.nombre, 'tipo_curso', ${NOMBRE('c.tipo')}, 'grupo', g.nombre,
                 'estado', ${ESTADO('INSCRIPCIONES', 'i.estado')}, 'sexo', ${NOMBRE('pe.id_sexo')}, 'rango_edad', comun.f_rango_edad(pe.fecha_nacimiento, c.fecha_inicio),
                 'excepcion', ${SI_NO('i.excepcion')}))
          INTO r FROM catequesis.inscripciones i JOIN catequesis.cursos c ON c.id_curso = i.id_curso LEFT JOIN catequesis.grupos g ON g.id_grupo = i.id_grupo
          LEFT JOIN comun.personas pe ON pe.id_persona = i.id_persona
         WHERE c.id_parroquia = v_p AND c.fecha_inicio BETWEEN d AND h;
      WHEN 'cobros' THEN
        SELECT jsonb_agg(jsonb_build_object('fecha', c.fecha::date, 'servicio', CASE c.origen WHEN 'INTENCION' THEN 'Intención de misa' WHEN 'SACRAMENTO' THEN 'Sacramento'
                   WHEN 'CERTIFICADO' THEN 'Certificado' ELSE initcap(lower(replace(c.origen, '_', ' '))) END, 'concepto', c.concepto, 'medio', ${NOMBRE('c.medio')},
                 'estado', ${ESTADO('COBROS', 'c.estado')}, 'cajero', (SELECT u.nombres || ' ' || u.apellidos FROM workflow.wf_usuario u WHERE u.id_usuario = c.id_cajero), 'monto', c.monto))
          INTO r FROM cobros.cobros c WHERE c.id_parroquia = v_p AND c.fecha::date BETWEEN d AND h;
      WHEN 'contabilidad' THEN
        SELECT jsonb_agg(jsonb_build_object('fecha', m.fecha, 'tipo', initcap(lower(m.tipo)), 'categoria', k.nombre, 'cuenta', cu.nombre,
                 'centro', (SELECT nombre FROM contabilidad.centros_costo WHERE id_centro = m.id_centro), 'medio', ${NOMBRE('m.id_medio')},
                 'origen', CASE WHEN m.origen = 'MANUAL' THEN 'Registro manual' ELSE 'Automático' END, 'monto', m.monto))
          INTO r FROM contabilidad.movimientos m JOIN contabilidad.cuentas cu ON cu.id_cuenta = m.id_cuenta LEFT JOIN contabilidad.categorias k ON k.id_categoria = m.id_categoria
         WHERE m.id_parroquia = v_p AND m.estado = 'REGISTRADO' AND m.fecha BETWEEN d AND h;
      WHEN 'feligreses' THEN
        SELECT jsonb_agg(jsonb_build_object('fecha', pe.fecha_creado::date, 'sexo', ${NOMBRE('pe.id_sexo')}, 'rango_edad', comun.f_rango_edad(pe.fecha_nacimiento, current_date),
                 'estado_civil', ${NOMBRE('pe.id_estado_civil')}, 'fallecido', ${SI_NO('pe.fallecido')},
                 'con_celular', ${SI_NO(`COALESCE(pe.celular, '') <> ''`)}, 'residencia', parametricas.f_departamento(pe.id_territorio_residencia)))
          INTO r FROM comun.personas pe WHERE pe.id_parroquia = v_p AND pe.estado = 'ACTIVO' AND pe.id_fusionada_en IS NULL AND pe.fecha_creado::date BETWEEN d AND h;
      END CASE;
      RETURN COALESCE(r, '[]'::jsonb);
    END $$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DROP FUNCTION workflow.f_estadistica(text, date, date);
    DROP FUNCTION workflow.f_estadisticas_disponibles();
    DROP FUNCTION workflow.f_tablero();
    DROP FUNCTION empresa.f_bloque_soporte();
    DROP FUNCTION empresa.f_bloque_empresa();
    DROP FUNCTION parroquia.f_bloque_clero();
    DROP FUNCTION parroquia.f_bloque_modulos();
    DROP FUNCTION parroquia.f_bloque_atencion();
    DROP FUNCTION parroquia.f_bloque_talonarios();
    DROP FUNCTION parroquia.f_bloque_caja();
    DROP FUNCTION parroquia.f_bloque_contabilidad();
    DROP FUNCTION parroquia.f_bloque_suscripcion();
    DROP FUNCTION parroquia.f_bloque_agenda(boolean);
    DROP FUNCTION workflow.f_perfil_principal();
    DROP FUNCTION parametricas.f_departamento(integer);
    DROP FUNCTION comun.f_rango_edad(date, date);
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu IN (126, 127);
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (126, 127);
    DELETE FROM workflow.wf_perfiles_roles WHERE rol = 'ESTADISTICAS_PARROQUIA';
    DELETE FROM workflow.wf_roles WHERE rol = 'ESTADISTICAS_PARROQUIA';
  `);
};
