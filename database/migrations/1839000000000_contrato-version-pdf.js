// PDF de cada versión publicada del contrato de servicio (Sistema > Contratos), como modelo para leer o imprimir.
//
// - Sólo versiones que se publicaron alguna vez (la vigente y las retiradas); los borradores no.
// - Los datos de la empresa se llenan; los de cada suscripción (párroco, parroquias, plan, montos) y la fecha salen como
//   «________». La versión es la del propio texto.
// - f_texto_contrato sin suscripción dejaba el plan como « parroquia(s),  templo(s)…»: ahora también sale en blanco
//   (se ve igual en el contrato que se acepta al registrarse en línea).
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, peregrinaciones, workflow, parametricas`;

const textoContrato = (plan) => `
    CREATE OR REPLACE FUNCTION empresa.f_texto_contrato(p_susc integer, p_texto text) RETURNS text
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      s empresa.suscripciones%ROWTYPE;
      v_meses text[] := ARRAY['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
      v_anual integer;
      v text := p_texto;
      x record;
    BEGIN
      SELECT * INTO s FROM empresa.suscripciones WHERE id_suscripcion = p_susc;
      SELECT meses_pagados_anual INTO v_anual FROM empresa.plan_base;
      FOR x IN
        SELECT * FROM (VALUES
          ('empresa', empresa.f_config_texto('EMPRESA_RAZON_SOCIAL')), ('empresa_nit', empresa.f_config_texto('EMPRESA_NIT')),
          ('empresa_representante', empresa.f_config_texto('EMPRESA_REPRESENTANTE')), ('empresa_domicilio', empresa.f_config_texto('EMPRESA_DOMICILIO')),
          ('parroco', (SELECT u.nombres || ' ' || u.apellidos FROM workflow.wf_usuario u WHERE u.id_usuario = s.id_titular)),
          ('parroco_correo', (SELECT u.correo FROM workflow.wf_usuario u WHERE u.id_usuario = s.id_titular)),
          ('parroquias', (SELECT string_agg(p.nombre, ', ' ORDER BY p.nombre) FROM parroquia.parroquias p WHERE p.id_suscripcion = s.id_suscripcion)),
          ('diocesis', (SELECT string_agg(DISTINCT e.nombre, ', ') FROM parroquia.parroquias p JOIN parametricas.par_eclesiastico e ON e.id_circunscripcion = p.id_circunscripcion WHERE p.id_suscripcion = s.id_suscripcion)),
          ('plan', ${plan}),
          ('monto_mensual', empresa.f_bs(s.monto_mensual)), ('monto_anual', empresa.f_bs(s.monto_mensual * v_anual)), ('meses_anual', v_anual::text),
          ('dias_gracia', empresa.f_config_entero('SUSCRIPCION_DIAS_GRACIA', 5)::text),
          ('fecha', format('%s de %s de %s', extract(day FROM current_date), v_meses[extract(month FROM current_date)], extract(year FROM current_date))),
          ('version', (SELECT max(version)::text FROM empresa.contrato_versiones WHERE estado = 'PUBLICADA'))) AS t(clave, valor)
      LOOP
        v := replace(v, '{{' || x.clave || '}}', COALESCE(x.valor, '________'));
      END LOOP;
      RETURN v;
    END $$;`;

const PLAN = `format('%s parroquia(s), %s templo(s) o capilla(s), %s usuario(s)', s.cantidad_parroquias, s.cantidad_templos, s.cantidad_usuarios)
                   || COALESCE(', con ' || (SELECT string_agg(m.titulo, ', ' ORDER BY m.orden) FROM empresa.portal_modulos m WHERE m.id_portal_modulo = ANY (s.modulos)), '')`;

export const up = (pgm) => {
  pgm.sql(`
    ${textoContrato(`CASE WHEN s.id_suscripcion IS NOT NULL THEN ${PLAN} END`)}

    -- Una versión publicada (vigente o retirada) como modelo, para el PDF de la administración.
    CREATE FUNCTION empresa.f_contrato_version(p_version integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('titulo', v.titulo, 'version', v.version, 'publicada_en', v.publicada_en, 'parroco', '',
                                'texto', empresa.f_texto_contrato(NULL, replace(replace(v.texto, '{{version}}', v.version::text), '{{fecha}}', '________')),
                                'empresa', empresa.f_config_texto('EMPRESA_RAZON_SOCIAL'), 'representante', empresa.f_config_texto('EMPRESA_REPRESENTANTE'))
        FROM empresa.contrato_versiones v
       WHERE v.id_version = p_version AND v.publicada_en IS NOT NULL
         AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')
    $$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DROP FUNCTION empresa.f_contrato_version(integer);
    ${textoContrato(PLAN)}
  `);
};
