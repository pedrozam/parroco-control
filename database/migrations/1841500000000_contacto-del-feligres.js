// Los formularios que eligen a un feligrés (comunión a domicilio, intenciones, bolsa de trabajo, peregrinaciones…) traen
// sus datos y, al guardar, le pasan lo nuevo que se escribió (2026-12-03): celular, correo y dirección. Sólo se escribe
// lo que vino con valor y cambió; un campo vacío en el formulario no borra lo que el feligrés ya tenía.
export const shorthands = undefined;

const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '', INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1`;

export const up = (pgm) => {
  pgm.sql(`
    CREATE PROCEDURE comun.p_actualizar_contacto(${SALIDA})
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, comun, parroquia, workflow, parametricas, extensiones AS $$
    DECLARE
      j jsonb := p_json::jsonb;
      p comun.personas%ROWTYPE;
      v_celular text := NULLIF(btrim(j ->> 'celular'), '');
      v_correo text := lower(NULLIF(btrim(j ->> 'correo'), ''));
      v_direccion text := left(NULLIF(btrim(j ->> 'direccion'), ''), 300);
      v_cambios text[] := '{}';
    BEGIN
      IF workflow.f_ctx_parroquia() IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO p FROM comun.personas
       WHERE id_persona = NULLIF(j ->> 'id_persona', '')::integer AND id_parroquia IN (SELECT parroquia.f_parroquias_hermanas()) AND id_fusionada_en IS NULL
       FOR UPDATE;
      IF p.id_persona IS NULL THEN notificacion := 'No encontramos a ese feligrés'; RETURN; END IF;
      IF v_celular IS NOT NULL AND NOT parametricas.f_telefono_valido(v_celular) THEN notificacion := 'El celular debe tener 8 dígitos y no empezar con 0'; RETURN; END IF;
      IF v_correo IS NOT NULL AND NOT parametricas.f_correo_valido(v_correo) THEN notificacion := 'El correo no es válido'; RETURN; END IF;

      IF v_celular IS NOT NULL AND v_celular IS DISTINCT FROM p.celular THEN v_cambios := v_cambios || 'celular'::text; ELSE v_celular := p.celular; END IF;
      IF v_correo IS NOT NULL AND v_correo IS DISTINCT FROM lower(p.correo) THEN v_cambios := v_cambios || 'correo'::text; ELSE v_correo := p.correo; END IF;
      IF v_direccion IS NOT NULL AND v_direccion IS DISTINCT FROM p.direccion THEN v_cambios := v_cambios || 'dirección'::text; ELSE v_direccion := p.direccion; END IF;

      correcto := true; codigoresultado := 200; datoadicional := cardinality(v_cambios);
      IF cardinality(v_cambios) = 0 THEN notificacion := 'Los datos del feligrés ya estaban al día'; RETURN; END IF;
      UPDATE comun.personas SET celular = v_celular, correo = v_correo, direccion = v_direccion,
             transaccion = 'EDITAR_PERSONA', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_persona = p.id_persona;
      notificacion := 'Se actualizó en el registro del feligrés: ' || array_to_string(v_cambios, ', ');
    END $$;
  `);
};

export const down = (pgm) => {
  pgm.sql('DROP PROCEDURE comun.p_actualizar_contacto(text, boolean, text, integer, integer);');
};
