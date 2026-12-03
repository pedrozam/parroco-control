// El reporte de arqueo lleva el detalle de la caja (2026-12-03): cada entrada y salida de efectivo agrupada por su tipo
// (la categoría: estipendios de sacramentos, intenciones de misa, certificados, colectas… y los gastos igual), con el Nº de
// comprobante y, si salió de un cobro, el Nº de recibo. Los pagos por QR o transferencia no están en la caja: se listan
// aparte con la cuenta de banco donde se recibieron, para que el párroco los compruebe en su extracto.
export const shorthands = undefined;

const MIG = '1841300000000';
const FIRMA = 'contabilidad.f_reporte_arqueo(integer)';

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion) VALUES ('${MIG}', '${FIRMA}', pg_get_functiondef('${FIRMA}'::regprocedure));

    -- La cuenta de banco de un pago digital: la que eligió el párroco al cerrar la caja en que se entregó; mientras no se
    -- entrega, la(s) cuenta(s) de banco de la parroquia que tienen QR (o, si ninguna lo tiene, sus cuentas de banco).
    CREATE FUNCTION contabilidad.f_cuenta_digital(p_movimiento integer) RETURNS varchar
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, contabilidad, parametricas AS $$
      SELECT COALESCE(
        (SELECT concat_ws(' · ', k.nombre, k.banco, k.numero) FROM contabilidad.movimientos m
           JOIN contabilidad.sesiones_caja s ON s.id_sesion = m.id_sesion_entrega JOIN contabilidad.cuentas k ON k.id_cuenta = s.id_cuenta_digital
          WHERE m.id_movimiento = p_movimiento),
        (SELECT string_agg(concat_ws(' · ', k.nombre, k.banco, k.numero), ' / ' ORDER BY k.qr_archivo IS NULL, k.nombre)
           FROM contabilidad.movimientos m
           JOIN contabilidad.cuentas k ON k.id_parroquia = m.id_parroquia AND k.estado = 'ACTIVA'
           JOIN parametricas.par_clasificador t ON t.id_clasificador = k.tipo AND t.codigo = 'BANCO'
          WHERE m.id_movimiento = p_movimiento
            AND (k.qr_archivo IS NOT NULL OR NOT EXISTS (SELECT 1 FROM contabilidad.cuentas q WHERE q.id_parroquia = m.id_parroquia AND q.estado = 'ACTIVA' AND q.tipo = k.tipo AND q.qr_archivo IS NOT NULL))))
    $$;

    CREATE OR REPLACE FUNCTION contabilidad.f_reporte_arqueo(p_sesion integer) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'contabilidad', 'cobros', 'misas', 'parroquia', 'workflow', 'parametricas', 'extensiones' AS $$
      WITH s AS (
        SELECT s.* FROM contabilidad.sesiones_caja s JOIN contabilidad.cuentas c ON c.id_cuenta = s.id_cuenta
         WHERE s.id_sesion = p_sesion AND s.id_parroquia = workflow.f_ctx_parroquia()
           AND (workflow.f_tiene_rol('CONTABILIDAD_ADMIN') OR (workflow.f_tiene_rol('CONTABILIDAD_USO') AND c.id_responsable = workflow.f_ctx_usuario()))
      ),
      -- Lo mismo que suma contabilidad.f_efectivo, fila por fila.
      mov AS (
        SELECT m.*, mp.nombre AS medio, contabilidad.f_es_digital(m.id_medio) AS digital,
               CASE WHEN m.id_sesion_destino = s.id_sesion THEN 'ENTRADA' WHEN m.tipo = 'INGRESO' THEN 'ENTRADA' ELSE 'SALIDA' END AS sentido,
               CASE WHEN m.tipo = 'TRANSFERENCIA' AND m.id_sesion_destino = s.id_sesion THEN 'Traspasos recibidos de ' || COALESCE(o.nombre, 'otra cuenta')
                    WHEN m.tipo = 'TRANSFERENCIA' THEN 'Traspasos a ' || COALESCE(d.nombre, 'otra cuenta')
                    ELSE COALESCE(k.nombre, CASE WHEN m.tipo = 'INGRESO' THEN 'Otros ingresos' ELSE 'Otros gastos' END) END AS grupo,
               r.numero AS recibo,
               -- Primero lo que atiende la parroquia (sacramentos, misas, certificados), luego lo demás y al final los traspasos.
               CASE WHEN m.tipo = 'TRANSFERENCIA' THEN 9 ELSE COALESCE(array_position(ARRAY['ESTIPENDIOS', 'INTENCIONES', 'CERTIFICADOS'], k.codigo::text), 5) END AS orden
          FROM s JOIN contabilidad.movimientos m ON m.id_sesion = s.id_sesion OR m.id_sesion_destino = s.id_sesion
          JOIN parametricas.par_clasificador mp ON mp.id_clasificador = m.id_medio
          LEFT JOIN contabilidad.categorias k ON k.id_categoria = m.id_categoria
          LEFT JOIN contabilidad.cuentas o ON o.id_cuenta = m.id_cuenta
          LEFT JOIN contabilidad.cuentas d ON d.id_cuenta = m.id_cuenta_destino
          LEFT JOIN cobros.cobros cb ON m.origen = 'COBRO' AND cb.id_cobro = m.id_origen
          LEFT JOIN cobros.recibos r ON r.id_recibo = cb.id_recibo
         WHERE NOT (m.origen = 'ARQUEO' AND m.id_origen = s.id_sesion)
           AND (m.id_sesion_destino = s.id_sesion AND m.estado IN ('REGISTRADO', 'POR_CONFIRMAR')
                OR m.id_sesion = s.id_sesion AND m.estado = 'REGISTRADO' AND m.tipo IN ('INGRESO', 'GASTO', 'TRANSFERENCIA'))
      ),
      efectivo AS (
        SELECT g.sentido, g.grupo, min(g.orden) AS orden, sum(g.monto) AS total,
               jsonb_agg(jsonb_build_object('fecha', g.fecha, 'numero', g.numero, 'recibo', g.recibo, 'descripcion', g.descripcion, 'monto', g.monto,
                                            'por_confirmar', g.estado = 'POR_CONFIRMAR') ORDER BY g.fecha, g.numero) AS filas
          FROM mov g WHERE NOT g.digital GROUP BY g.sentido, g.grupo
      )
      SELECT contabilidad.f_sesion_json(s) || jsonb_build_object('parroquia', p.nombre, 'caja', c.nombre, 'responsable', u.nombres || ' ' || u.apellidos,
        'conteo_detalle', COALESCE((SELECT jsonb_agg(jsonb_build_object('nombre', x.nombre, 'valor', (x.atributos ->> 'valor')::numeric, 'cantidad', (l ->> 'cantidad')::integer) ORDER BY x.orden)
             FROM jsonb_array_elements(COALESCE(s.conteo, '[]'::jsonb)) l JOIN parametricas.par_clasificador x ON x.id_clasificador = (l ->> 'id')::integer WHERE (l ->> 'cantidad')::integer > 0), '[]'::jsonb),
        'entradas', COALESCE((SELECT jsonb_agg(jsonb_build_object('grupo', e.grupo, 'total', e.total, 'filas', e.filas) ORDER BY e.orden, e.grupo) FROM efectivo e WHERE e.sentido = 'ENTRADA'), '[]'::jsonb),
        'salidas', COALESCE((SELECT jsonb_agg(jsonb_build_object('grupo', e.grupo, 'total', e.total, 'filas', e.filas) ORDER BY e.orden, e.grupo) FROM efectivo e WHERE e.sentido = 'SALIDA'), '[]'::jsonb),
        'digital', COALESCE((SELECT jsonb_agg(jsonb_build_object('descripcion', m.descripcion, 'monto', CASE WHEN m.tipo = 'GASTO' THEN -m.monto ELSE m.monto END, 'medio', m.medio,
                                                                 'referencia', CASE WHEN m.referencia IS DISTINCT FROM m.recibo THEN m.referencia END, 'verificado', m.fecha_verificacion IS NOT NULL,
                                                                 'fecha', m.fecha, 'numero', m.numero, 'recibo', m.recibo, 'grupo', m.grupo,
                                                                 'cuenta', COALESCE(contabilidad.f_cuenta_digital(m.id_movimiento), 'Sin cuenta de banco registrada'))
                                              ORDER BY contabilidad.f_cuenta_digital(m.id_movimiento), m.orden, m.grupo, m.fecha, m.numero)
             FROM mov m WHERE m.digital AND m.tipo IN ('INGRESO', 'GASTO')), '[]'::jsonb))
        FROM s
        JOIN contabilidad.cuentas c ON c.id_cuenta = s.id_cuenta
        JOIN workflow.wf_usuario u ON u.id_usuario = c.id_responsable
        JOIN parroquia.parroquias p ON p.id_parroquia = s.id_parroquia
    $$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DO $$ DECLARE r record; BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = '${MIG}' LOOP EXECUTE r.definicion; END LOOP;
    END $$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = '${MIG}';
    DROP FUNCTION contabilidad.f_cuenta_digital(integer);
  `);
};
