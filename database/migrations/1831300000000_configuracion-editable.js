// Parámetros del sistema que el administrador cambia desde su panel.
//
// Sólo los marcados como editables se muestran y se modifican. Una fecha no puede ser futura.
export const shorthands = undefined;

const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    ALTER TABLE parametricas.par_configuracion
      ADD COLUMN editable boolean NOT NULL DEFAULT false,
      ADD COLUMN tipo varchar(20) NOT NULL DEFAULT 'TEXTO';

    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo)
    VALUES ('PERSONA_NACIMIENTO_FECHA_MINIMA', '1800-01-01', 'Fecha mínima de nacimiento de una persona', true, 'FECHA');

    CREATE TRIGGER tg_auditar AFTER UPDATE ON parametricas.par_configuracion
      FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('clave');

    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion)
    VALUES ('CONFIGURACION', 'EMPRESA', 'parametricas', 'par_configuracion', 'Parámetros del sistema');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono) VALUES ('CONFIGURACION', 'ACTIVO', 'Vigente', 'exito');
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono)
    VALUES ('CONFIGURACION', 'EDITAR_CONFIGURACION', 'Editar parámetro', 'edit');
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final)
    VALUES ('CONFIGURACION', 'ACTIVO', 'EDITAR_CONFIGURACION', 'ACTIVO');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion)
    VALUES ('EMPRESA_ADMIN', 'CONFIGURACION', 'EDITAR_CONFIGURACION');

    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden)
    VALUES (93, 'EMPRESA', 90, 'Configuración', '/empresa/configuracion', 'tune', 3);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('EMPRESA_ADMIN', 93);

    CREATE FUNCTION parametricas.f_listar_configuracion()
    RETURNS TABLE (clave varchar, valor text, descripcion varchar, tipo varchar, acciones jsonb)
    LANGUAGE sql STABLE AS $$
      SELECT c.clave, c.valor, c.descripcion, c.tipo,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CONFIGURACION', 'ACTIVO') a)
        FROM parametricas.par_configuracion c WHERE c.editable ORDER BY c.descripcion
    $$;

    CREATE PROCEDURE parametricas.p_gestion_configuracion(${SALIDA}
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, parametricas, workflow AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_fila parametricas.par_configuracion%ROWTYPE;
      v_fecha date;
    BEGIN
      IF workflow.f_obtener_siguiente_estado('ACTIVO', j ->> 'transaccion', 'CONFIGURACION') IS NULL THEN
        notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;
      END IF;
      SELECT * INTO v_fila FROM parametricas.par_configuracion WHERE clave = j ->> 'clave' AND editable;
      IF NOT FOUND THEN notificacion := 'El parámetro no se puede modificar'; RETURN; END IF;
      IF v_fila.tipo = 'FECHA' THEN
        BEGIN
          v_fecha := (j ->> 'valor')::date;
        EXCEPTION WHEN OTHERS THEN
          notificacion := 'Indique una fecha válida'; RETURN;
        END;
        IF v_fecha IS NULL THEN notificacion := 'Indique una fecha válida'; RETURN; END IF;
        IF v_fecha > current_date THEN notificacion := 'La fecha no puede ser futura'; RETURN; END IF;
      END IF;
      UPDATE parametricas.par_configuracion SET valor = j ->> 'valor' WHERE clave = v_fila.clave;
      correcto := true; codigoresultado := 200; notificacion := 'Parámetro actualizado';
    END $procedure$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DROP PROCEDURE parametricas.p_gestion_configuracion(text, boolean, text, integer, integer);
    DROP FUNCTION parametricas.f_listar_configuracion();
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu = 93;
    DELETE FROM workflow.wf_menus WHERE nro_menu = 93;
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla = 'CONFIGURACION';
    DELETE FROM workflow.wf_transiciones WHERE tabla = 'CONFIGURACION';
    DELETE FROM workflow.wf_transacciones WHERE tabla = 'CONFIGURACION';
    DELETE FROM workflow.wf_estados WHERE tabla = 'CONFIGURACION';
    DELETE FROM workflow.wf_tablas WHERE tabla = 'CONFIGURACION';
    DROP TRIGGER tg_auditar ON parametricas.par_configuracion;
    DELETE FROM parametricas.par_configuracion WHERE clave = 'PERSONA_NACIMIENTO_FECHA_MINIMA';
    ALTER TABLE parametricas.par_configuracion DROP COLUMN editable, DROP COLUMN tipo;
  `);
};
