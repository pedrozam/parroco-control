// Respaldos descargables. docker/respaldo.sh crea cada noche un archivo cifrado con la base y los archivos subidos; el
// Superadministrador lo descarga desde Administración > Respaldos y lo guarda fuera del servidor. Se registra cada
// descarga. Si pasan RESPALDO_DIAS_RECORDATORIO días (7) sin descargar, se avisa por correo a los Superadministradores
// (y se repite cada tantos días) y el acceso directo de Inicio muestra los días que lleva.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, workflow, parametricas`;
const NEGAR = `RAISE EXCEPTION 'Operación denegada, no tiene permiso para realizar esta acción' USING ERRCODE = 'P0002';`;
const SUPER = `workflow.f_alcance_auditoria() = 'EMPRESA' AND workflow.f_es_superadmin(workflow.f_ctx_usuario())`;

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ('RESPALDO_DIAS_RECORDATORIO', '7', 'Días sin descargar un respaldo para avisar a los Superadministradores', true, 'ENTERO', 'SISTEMA');

    CREATE TABLE empresa.respaldo_descargas (
      id_descarga integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      archivo varchar(120) NOT NULL,
      tamano bigint,
      id_usuario integer NOT NULL REFERENCES workflow.wf_usuario (id_usuario),
      fecha timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE empresa.respaldo_recordatorios (enviado_en timestamptz PRIMARY KEY DEFAULT now());
    REVOKE ALL ON empresa.respaldo_descargas, empresa.respaldo_recordatorios FROM pc_app;

    -- Días desde la última descarga; si nunca se descargó, desde que existe esta función en el sistema.
    CREATE FUNCTION empresa.f_dias_sin_respaldo() RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT (current_date - COALESCE((SELECT max(fecha) FROM empresa.respaldo_descargas),
                                      (SELECT run_on FROM public.pgmigrations WHERE name = '1836500000000_respaldos'))::date)::integer
    $$;

    -- Contador del acceso directo: los días sin descargar, sólo cuando pasan del plazo.
    CREATE FUNCTION empresa.f_contar_dias_sin_respaldo() RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN empresa.f_dias_sin_respaldo() >= empresa.f_config_entero('RESPALDO_DIAS_RECORDATORIO', 7) THEN empresa.f_dias_sin_respaldo() ELSE 0 END
    $$;

    CREATE FUNCTION empresa.f_registrar_descarga_respaldo(p_archivo varchar, p_tamano bigint) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      IF NOT (${SUPER}) THEN ${NEGAR} END IF;
      IF p_archivo !~ '^pc_[0-9]{8}_[0-9]{6}[.][a-z.]+$' THEN ${NEGAR} END IF;
      INSERT INTO empresa.respaldo_descargas (archivo, tamano, id_usuario) VALUES (p_archivo, p_tamano, workflow.f_ctx_usuario());
    END $$;

    CREATE FUNCTION empresa.f_respaldos() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF NOT (${SUPER}) THEN ${NEGAR} END IF;
      RETURN jsonb_build_object(
        'dias_sin_descargar', empresa.f_dias_sin_respaldo(),
        'dias_recordatorio', empresa.f_config_entero('RESPALDO_DIAS_RECORDATORIO', 7),
        'descargas', (SELECT COALESCE(jsonb_agg(x ORDER BY x ->> 'fecha' DESC), '[]'::jsonb) FROM (
                        SELECT jsonb_build_object('archivo', d.archivo, 'fecha', d.fecha, 'por', u.nombres || ' ' || u.apellidos) x
                          FROM empresa.respaldo_descargas d JOIN workflow.wf_usuario u ON u.id_usuario = d.id_usuario
                         ORDER BY d.fecha DESC LIMIT 20) s));
    END $$;

    -- Para la tarea diaria: a quién avisar, o nada si no toca.
    CREATE FUNCTION empresa.f_recordatorio_respaldo() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN empresa.f_dias_sin_respaldo() >= empresa.f_config_entero('RESPALDO_DIAS_RECORDATORIO', 7)
                   AND NOT EXISTS (SELECT 1 FROM empresa.respaldo_recordatorios r
                                    WHERE r.enviado_en > now() - make_interval(days => empresa.f_config_entero('RESPALDO_DIAS_RECORDATORIO', 7)))
        THEN jsonb_build_object('dias', empresa.f_dias_sin_respaldo(),
               'destinos', (SELECT COALESCE(jsonb_agg(DISTINCT jsonb_build_object('correo', u.correo, 'nombre', u.nombres)), '[]'::jsonb)
                              FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_usuario u ON u.id_usuario = pu.id_usuario
                             WHERE pu.perfil = 'SUPERADMIN' AND pu.id_parroquia IS NULL AND pu.estado_wf = 'ACTIVO' AND u.estado_wf = 'ACTIVO')) END
    $$;
    CREATE FUNCTION empresa.f_marcar_recordatorio_respaldo() RETURNS void
    LANGUAGE sql ${DEFINER} AS $$ INSERT INTO empresa.respaldo_recordatorios DEFAULT VALUES ON CONFLICT DO NOTHING $$;

    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES (109, 'EMPRESA', 90, 'Respaldos', '/empresa/respaldos', 'backup', 9);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('EMPRESA_ADMIN', 109);
    WITH a AS (
      INSERT INTO workflow.wf_accesos_directos (modulo, titulo, descripcion, ruta, icono, funcion_contador, etiqueta_contador, orden)
      VALUES ('EMPRESA', 'Respaldos', 'Descarga la copia de seguridad y guárdala fuera del servidor', '/empresa/respaldos', 'backup',
              'empresa.f_contar_dias_sin_respaldo', 'días sin descargar', 0)
      RETURNING id_acceso)
    INSERT INTO workflow.wf_roles_accesos (rol, id_acceso) SELECT 'EMPRESA_ADMIN', id_acceso FROM a;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DELETE FROM workflow.wf_roles_accesos WHERE id_acceso IN (SELECT id_acceso FROM workflow.wf_accesos_directos WHERE ruta = '/empresa/respaldos');
    DELETE FROM workflow.wf_accesos_directos WHERE ruta = '/empresa/respaldos';
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu = 109;
    DELETE FROM workflow.wf_menus WHERE nro_menu = 109;
    DROP FUNCTION empresa.f_marcar_recordatorio_respaldo();
    DROP FUNCTION empresa.f_recordatorio_respaldo();
    DROP FUNCTION empresa.f_respaldos();
    DROP FUNCTION empresa.f_registrar_descarga_respaldo(varchar, bigint);
    DROP FUNCTION empresa.f_contar_dias_sin_respaldo();
    DROP FUNCTION empresa.f_dias_sin_respaldo();
    DROP TABLE empresa.respaldo_recordatorios;
    DROP TABLE empresa.respaldo_descargas;
    DELETE FROM parametricas.par_configuracion WHERE clave = 'RESPALDO_DIAS_RECORDATORIO';
  `);
};
