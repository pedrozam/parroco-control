// Colaboradores (2026-12-02): un colaborador aceptado se puede inhabilitar, con motivo, y volver a habilitar.
// Inhabilitado deja de figurar donde se usan los aceptados (comercializadores para asignar, líneas de soporte, avisos a
// colaboradores), sus líneas de soporte del portal dejan de atender y, si tiene cuenta de operador de transcripción, se le
// retira ese perfil (al habilitarlo no vuelve solo: se reactiva en Operadores). Lo ya registrado (comisiones, suscripciones que
// trajo) se conserva.
export const shorthands = undefined;

const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;

const procedimiento = (conInhabilitar) => `
  CREATE OR REPLACE PROCEDURE empresa.p_gestion_colaborador(${SALIDA}
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, empresa, parametricas, workflow AS $$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      k empresa.colaboradores%ROWTYPE;
      v_sig varchar;${conInhabilitar ? `
      r record;
      v_operador boolean := false;` : ''}
    BEGIN
      IF NOT workflow.f_ctx_es_empresa() THEN ${DENEGADO} END IF;
      SELECT * INTO k FROM empresa.colaboradores WHERE id_colaborador = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(k.estado, v_tr, 'COLABORADORES');
      IF k.id_colaborador IS NULL OR v_sig IS NULL THEN ${DENEGADO} END IF;
      IF v_tr IN ('RECHAZAR_COLABORADOR'${conInhabilitar ? ", 'INHABILITAR_COLABORADOR'" : ''}) AND length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN
        notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN;
      END IF;
      UPDATE empresa.colaboradores SET estado = v_sig, transaccion = v_tr,
             motivo = CASE WHEN v_tr IN ('RECHAZAR_COLABORADOR'${conInhabilitar ? ", 'INHABILITAR_COLABORADOR'" : ''}) THEN btrim(j ->> 'motivo') END,
             id_atendido_por = workflow.f_ctx_usuario(), fecha_atencion = now() WHERE id_colaborador = k.id_colaborador;
      ${conInhabilitar ? `IF v_tr = 'INHABILITAR_COLABORADOR' THEN
        UPDATE empresa.soporte_lineas SET estado = 'INACTIVA', transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_colaborador = k.id_colaborador AND estado = 'ACTIVA';
        -- Su cuenta de operador de transcripción (la del mismo correo) se retira como en «Retirar operador»: pierde el
        -- acceso a las parroquias de sus trabajos.
        FOR r IN UPDATE workflow.wf_perfiles_usuario pu SET estado_wf = 'INACTIVO', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
                   FROM workflow.wf_usuario u
                  WHERE u.id_usuario = pu.id_usuario AND lower(u.correo) = lower(k.correo) AND pu.perfil = 'OPERADOR_TRANSCRIPCION' AND pu.estado_wf = 'ACTIVO'
                 RETURNING pu.id_usuario LOOP
          v_operador := true;
          PERFORM empresa.f_sincronizar_acceso(t.id_parroquia, r.id_usuario)
             FROM (SELECT DISTINCT t.id_parroquia FROM empresa.transcripcion_operadores o JOIN empresa.transcripciones t ON t.id_trabajo = o.id_trabajo
                    WHERE o.id_usuario = r.id_usuario) t;
        END LOOP;
      END IF;` : ''}
      datoadicional := k.id_colaborador; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'ACEPTAR_COLABORADOR' THEN 'Colaborador aceptado'${conInhabilitar ? `
        WHEN 'INHABILITAR_COLABORADOR' THEN 'Colaborador inhabilitado: ya no figura entre los aceptados y sus líneas de soporte dejaron de atender'
          || CASE WHEN v_operador THEN '; también se le quitó el perfil de operador de transcripción' ELSE '' END
        WHEN 'HABILITAR_COLABORADOR' THEN 'Colaborador habilitado de nuevo'` : ''} ELSE 'Postulación rechazada' END;
    END $$;`;

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ('COLABORADORES', 'INHABILITADO', 'Inhabilitado', 'neutro', 3);
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES
      ('COLABORADORES', 'INHABILITAR_COLABORADOR', 'Inhabilitar', 'person_off', 3), ('COLABORADORES', 'HABILITAR_COLABORADOR', 'Habilitar', 'person_check', 4);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES
      ('COLABORADORES', 'ACEPTADO', 'INHABILITAR_COLABORADOR', 'INHABILITADO'), ('COLABORADORES', 'INHABILITADO', 'HABILITAR_COLABORADOR', 'ACEPTADO');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES
      ('EMPRESA_ADMIN', 'COLABORADORES', 'INHABILITAR_COLABORADOR'), ('EMPRESA_ADMIN', 'COLABORADORES', 'HABILITAR_COLABORADOR');
    ${procedimiento(true)}
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    UPDATE empresa.colaboradores SET estado = 'ACEPTADO', transaccion = 'HABILITAR_COLABORADOR', motivo = NULL WHERE estado = 'INHABILITADO';
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla = 'COLABORADORES' AND transaccion IN ('INHABILITAR_COLABORADOR', 'HABILITAR_COLABORADOR');
    DELETE FROM workflow.wf_transiciones WHERE tabla = 'COLABORADORES' AND transaccion IN ('INHABILITAR_COLABORADOR', 'HABILITAR_COLABORADOR');
    DELETE FROM workflow.wf_transacciones WHERE tabla = 'COLABORADORES' AND transaccion IN ('INHABILITAR_COLABORADOR', 'HABILITAR_COLABORADOR');
    DELETE FROM workflow.wf_estados WHERE tabla = 'COLABORADORES' AND estado = 'INHABILITADO';
    ${procedimiento(false)}
  `);
};
