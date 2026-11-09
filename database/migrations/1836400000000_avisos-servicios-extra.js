// Avisos por correo de los servicios extra (por ahora, la transcripción). Por cada cuota impaga:
// - PLAZO: unos días antes de su vencimiento (SUSCRIPCION_DIAS_AVISO, 7, el mismo aviso que la suscripción).
// - ANTES_SUSPENSION: unos días antes de que se suspenda el acceso (SERVICIO_EXTRA_DIAS_PREVIO_SUSPENSION, 3).
// - SUSPENDIDO: el día en que se suspende; también le llega a la empresa.
// Los recibe el titular de la suscripción y los administradores de la parroquia. Cada aviso sale una sola vez: se marca
// sólo si el correo salió, así el siguiente intento lo vuelve a probar.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, workflow, parametricas`;

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ('SERVICIO_EXTRA_DIAS_PREVIO_SUSPENSION', '3', 'Días antes de suspender el acceso por un servicio extra impago en que se avisa por correo', true, 'ENTERO', 'SISTEMA');

    CREATE TABLE empresa.recordatorios_extra (
      id_cuota integer NOT NULL REFERENCES empresa.cargos_extra_cuotas (id_cuota) ON DELETE CASCADE,
      tipo varchar(20) NOT NULL CHECK (tipo IN ('PLAZO', 'ANTES_SUSPENSION', 'SUSPENDIDO')),
      enviado_en timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (id_cuota, tipo)
    );
    REVOKE ALL ON empresa.recordatorios_extra FROM pc_app;

    -- Avisos que tocan hoy. Un aviso que no salió a tiempo sale después, mientras siga dentro de su ventana; el de
    -- suspensión, mientras la cuota siga impaga.
    CREATE FUNCTION empresa.f_avisos_extra_pendientes()
    RETURNS TABLE (id_cuota integer, tipo text, parroquia varchar, concepto varchar, nro integer, cuotas integer, monto numeric, vence date,
                   suspende_el date, destinos jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH c AS (
        SELECT q.id_cuota, q.nro, q.monto, q.vence, k.id_cargo_extra, k.concepto, k.id_parroquia, k.id_suscripcion,
               q.vence + empresa.f_config_entero('SERVICIO_EXTRA_DIAS_SUSPENSION', 15) + 1 AS suspende_el,
               (SELECT count(*)::integer FROM empresa.cargos_extra_cuotas x WHERE x.id_cargo_extra = k.id_cargo_extra AND x.estado <> 'ANULADA') AS cuotas
          FROM empresa.cargos_extra_cuotas q JOIN empresa.cargos_extra k ON k.id_cargo_extra = q.id_cargo_extra
         WHERE q.estado = 'PENDIENTE' AND k.estado NOT IN ('PAGADO', 'ANULADO')
           -- Una cuota con su pago enviado y por confirmar no se recuerda.
           AND NOT EXISTS (SELECT 1 FROM empresa.pagos p WHERE p.id_pago = q.id_pago AND p.estado = 'ENVIADO')
      ), t AS (
        SELECT c.*, CASE
                 WHEN current_date >= c.suspende_el THEN 'SUSPENDIDO'
                 WHEN c.suspende_el - current_date <= empresa.f_config_entero('SERVICIO_EXTRA_DIAS_PREVIO_SUSPENSION', 3) THEN 'ANTES_SUSPENSION'
                 WHEN c.vence >= current_date AND c.vence - current_date <= empresa.f_config_entero('SUSCRIPCION_DIAS_AVISO', 7) THEN 'PLAZO' END AS tipo
          FROM c
      )
      SELECT t.id_cuota, t.tipo, pa.nombre, t.concepto, t.nro, t.cuotas, t.monto, t.vence, t.suspende_el,
             (SELECT COALESCE(jsonb_agg(DISTINCT jsonb_build_object('correo', u.correo, 'nombre', u.nombres)), '[]'::jsonb)
                FROM workflow.wf_usuario u
               WHERE u.estado_wf = 'ACTIVO'
                 AND (u.id_usuario = (SELECT s.id_titular FROM empresa.suscripciones s WHERE s.id_suscripcion = t.id_suscripcion)
                      OR u.id_usuario IN (SELECT pu.id_usuario FROM workflow.wf_perfiles_usuario pu
                                           WHERE pu.id_parroquia = t.id_parroquia AND pu.perfil = 'ADMINISTRADOR' AND pu.estado_wf = 'ACTIVO')))
        FROM t JOIN parroquia.parroquias pa ON pa.id_parroquia = t.id_parroquia
       WHERE t.tipo IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM empresa.recordatorios_extra r WHERE r.id_cuota = t.id_cuota AND r.tipo = t.tipo)
       ORDER BY t.vence, t.id_cuota
    $$;

    CREATE FUNCTION empresa.f_marcar_aviso_extra(p_cuota integer, p_tipo varchar) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$ INSERT INTO empresa.recordatorios_extra (id_cuota, tipo) VALUES (p_cuota, p_tipo) ON CONFLICT DO NOTHING $$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DROP FUNCTION empresa.f_marcar_aviso_extra(integer, varchar);
    DROP FUNCTION empresa.f_avisos_extra_pendientes();
    DROP TABLE empresa.recordatorios_extra;
    DELETE FROM parametricas.par_configuracion WHERE clave = 'SERVICIO_EXTRA_DIAS_PREVIO_SUSPENSION';
  `);
};
