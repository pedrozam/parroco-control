// Eliminar registros (pedido del 2026-12-02): sólo el párroco, en los registros de todos los módulos.
//
// - Se borra de verdad, pero antes se guarda una copia en parroquia.registros_eliminados con quién, cuándo y por qué.
// - Si otros registros dependen de él (un feligrés con partidas, una misa con intenciones), no se borra y se dice qué lo
//   usa; las relaciones que se borran solas (ON DELETE CASCADE) no cuentan.
// - Dinero (cobros, pagos, colectas, entregas, movimientos manuales): sólo si su mes no está cerrado, la caja no se arqueó
//   y no está conciliado. Su movimiento automático de caja o banco se borra con él (también con copia). Al borrar un cobro,
//   su recibo queda anulado y el servicio vuelve a figurar sin pagar.
// - Los pagos y movimientos de las peregrinaciones, las conciliaciones, los cierres y la configuración no se eliminan: se
//   anulan o se deshacen como hasta ahora.
//
// Qué se puede eliminar es un dato (workflow.wf_eliminables): la tabla, su clave, cómo se llega a la parroquia, el origen
// de su movimiento contable si mueve dinero y lo que se limpia antes de borrar.
export const shorthands = undefined;

const q = (t) => (t === null || t === undefined ? 'NULL' : `'${String(t).replace(/'/g, "''")}'`);
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;

// Tablas del flujo que no se eliminan: configuración, cierres, conciliaciones y el dinero de las peregrinaciones.
const EXCLUIDAS = ['ARANCELES_PARROQUIA', 'PARAMETROS_PARROQUIA', 'ROTACIONES_CLAVE', 'PERMISOS_CONTABILIDAD', 'REINICIOS_CONTABILIDAD', 'PERIODOS_CONTABLES',
  'SESIONES_CAJA', 'CONCILIACIONES', 'PAGINAS_WEB', 'USUARIOS_PARROQUIA', 'CONFIG_CERTIFICADOS', 'TRANSCRIPCIONES', 'ESTIPENDIOS_CLERO', 'ALERTAS_DUPLICADO',
  'CORRECCIONES_COBRO', 'APORTES_VIAJE', 'PAGOS_VIAJE', 'REEMBOLSOS_VIAJE', 'MOVIMIENTOS_VIAJE', 'COMPRAS_ACTIVIDAD', 'CARGOS_PEREGRINACION', 'CUENTAS_VIAJE',
  'ESTIPENDIO_ARQUIDIOCESIS', 'IMPORTACIONES'];

// Cómo se llega a la parroquia cuando la tabla no la tiene (alias r).
const VIAJE = (col = 'r.id_viaje') => `(SELECT v.id_parroquia FROM peregrinaciones.viajes v WHERE v.id_viaje = ${col})`;
const PADRES = {
  ACTIVIDADES_VIAJE: VIAJE(), ENCARGOS_VIAJE: VIAJE(), EQUIPO_VIAJE: VIAJE(), GRUPOS_DE_VIAJE: VIAJE(), HOSPEDAJES_VIAJE: VIAJE(), REUNIONES_VIAJE: VIAJE(),
  TRANSPORTES_VIAJE: VIAJE(), INSCRIPCIONES_VIAJE: VIAJE(),
  ENTREGAS_DOCUMENTO: VIAJE('(SELECT i.id_viaje FROM peregrinaciones.inscripciones i WHERE i.id_inscripcion = r.id_inscripcion)'),
  OFERTAS_ACTIVIDAD: VIAJE('(SELECT a.id_viaje FROM peregrinaciones.actividades a WHERE a.id_actividad = r.id_actividad)'),
  REGISTROS_ACTIVIDAD: VIAJE('(SELECT a.id_viaje FROM peregrinaciones.actividades a WHERE a.id_actividad = r.id_actividad)'),
  AMBIENTES: '(SELECT i.id_parroquia FROM bienes.inmuebles i WHERE i.id_inmueble = r.id_inmueble)',
  DOCUMENTOS_INMUEBLE: '(SELECT i.id_parroquia FROM bienes.inmuebles i WHERE i.id_inmueble = r.id_inmueble)',
  COTIZACIONES: '(SELECT m.id_parroquia FROM bienes.mejoras m WHERE m.id_mejora = r.id_mejora)',
  OFERTAS_CAMPANA: '(SELECT c.id_parroquia FROM campanas.campanas c WHERE c.id_campana = r.id_campana)',
  COMPRAS_CAMPANA: '(SELECT c.id_parroquia FROM campanas.ofertas o JOIN campanas.campanas c ON c.id_campana = o.id_campana WHERE o.id_oferta = r.id_oferta)',
  INSCRIPCIONES: '(SELECT c.id_parroquia FROM catequesis.cursos c WHERE c.id_curso = r.id_curso)',
  TURNOS_LIMPIEZA: '(SELECT p.id_parroquia FROM personal.personal p WHERE p.id_personal = r.id_personal)',
  VACACIONES: '(SELECT p.id_parroquia FROM personal.personal p WHERE p.id_personal = r.id_personal)',
};
// Origen del movimiento contable automático de los registros que mueven dinero.
const ORIGENES = { COBROS: 'COBRO', PAGOS_CLERO: 'PAGO_CLERO', PLANILLAS: 'PLANILLA', PAGOS_PERSONAL: 'PERSONAL', PAGOS_MEJORA: 'MEJORA', MISAS: 'COLECTA',
  ENTREGAS_ARQUIDIOCESIS: 'ENTREGA_ARQ', COMPRAS_CAMPANA: 'TICKET' };
// Lo que se borra antes, porque lo genera el sistema solo.
// Lo que se borra antes, porque lo genera el sistema solo, y las tablas internas que por eso no cuentan como «lo usan».
const LIMPIEZA = { PERSONAS: 'SELECT comun.f_limpiar_persona($1)' };
const INTERNAS = { PERSONAS: ['comun.persona_alertas', 'comun.persona_indice', 'comun.persona_documentos'] };
// Registros que no están en el flujo como tabla propia.
const EXTRA = [
  ['GRUPOS_CATEQUESIS', 'Grupos de catequesis', 'catequesis', 'grupos', 'id_grupo', '(SELECT c.id_parroquia FROM catequesis.cursos c WHERE c.id_curso = r.id_curso)'],
  ['ACTIVIDADES_PASTORAL', 'Actividades del plan pastoral', 'pastoral', 'actividades', 'id_actividad', 'r.id_parroquia'],
  ['MIEMBROS_GRUPO', 'Miembros de grupos parroquiales', 'grupos', 'miembros', 'id_miembro', '(SELECT g.id_parroquia FROM grupos.grupos g WHERE g.id_grupo = r.id_grupo)'],
];

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES ('ELIMINAR_REGISTROS', 'PARROQUIA', 'Elimina registros de la parroquia, con copia de respaldo');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado) VALUES ('PARROCO', 'ELIMINAR_REGISTROS', true);

    CREATE TABLE workflow.wf_eliminables (
      clave varchar(40) PRIMARY KEY,
      descripcion varchar(160) NOT NULL,
      esquema varchar(40) NOT NULL,
      tabla varchar(60) NOT NULL,
      columna_id varchar(60) NOT NULL,
      expr_parroquia text NOT NULL,
      origen_contable varchar(20),
      limpieza text,
      internas text[] NOT NULL DEFAULT '{}',
      estado varchar(20) NOT NULL DEFAULT 'ACTIVO'
    );

    CREATE TABLE parroquia.registros_eliminados (
      id_eliminado integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      clave varchar(40) NOT NULL,
      descripcion varchar(160) NOT NULL,
      id_registro integer NOT NULL,
      etiqueta varchar(300),
      datos jsonb NOT NULL,
      relacionados jsonb NOT NULL DEFAULT '[]'::jsonb,
      motivo varchar(500) NOT NULL,
      id_usuario integer NOT NULL REFERENCES workflow.wf_usuario (id_usuario),
      fecha timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX ix_eliminados_parroquia ON parroquia.registros_eliminados (id_parroquia, fecha DESC);
    REVOKE ALL ON workflow.wf_eliminables, parroquia.registros_eliminados FROM pc_app;

    -- Índice de búsqueda, documentos y alertas de duplicado de una persona: se van con ella.
    CREATE FUNCTION comun.f_limpiar_persona(p_persona integer) RETURNS void
    LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, comun AS $$
      DELETE FROM comun.persona_alertas WHERE id_persona = p_persona OR id_persona_coincidente = p_persona;
      DELETE FROM comun.persona_indice WHERE id_persona = p_persona;
      UPDATE comun.persona_documentos SET id_persona_origen = NULL WHERE id_persona_origen = p_persona;
      DELETE FROM comun.persona_documentos WHERE id_persona = p_persona;
    $$;
    REVOKE ALL ON FUNCTION comun.f_limpiar_persona(integer) FROM PUBLIC, pc_app;

    -- Las tablas del flujo de la parroquia, con su clave primaria de una columna.
    INSERT INTO workflow.wf_eliminables (clave, descripcion, esquema, tabla, columna_id, expr_parroquia, origen_contable, limpieza)
    SELECT t.tabla, t.descripcion, t.esquema, t.nombre_tabla, k.columna,
           CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = t.esquema AND c.table_name = t.nombre_tabla AND c.column_name = 'id_parroquia')
                THEN 'r.id_parroquia' ELSE p.expr END,
           o.origen, l.sql
      FROM workflow.wf_tablas t
      CROSS JOIN LATERAL (SELECT a.attname::text AS columna FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
                           WHERE i.indrelid = to_regclass(t.esquema || '.' || t.nombre_tabla) AND i.indisprimary AND array_length(i.indkey, 1) = 1) k
      LEFT JOIN (VALUES ${Object.entries(PADRES).map(([k, v]) => `(${q(k)}, ${q(v)})`).join(', ')}) p (tabla, expr) ON p.tabla = t.tabla
      LEFT JOIN (VALUES ${Object.entries(ORIGENES).map(([k, v]) => `(${q(k)}, ${q(v)})`).join(', ')}) o (tabla, origen) ON o.tabla = t.tabla
      LEFT JOIN (VALUES ${Object.entries(LIMPIEZA).map(([k, v]) => `(${q(k)}, ${q(v)})`).join(', ')}) l (tabla, sql) ON l.tabla = t.tabla
     WHERE t.modulo <> 'EMPRESA' AND t.tabla NOT IN (${EXCLUIDAS.map(q).join(', ')})
       AND to_regclass(t.esquema || '.' || t.nombre_tabla) IS NOT NULL;
    DELETE FROM workflow.wf_eliminables WHERE expr_parroquia IS NULL;
    ${Object.entries(INTERNAS).map(([k, v]) => `UPDATE workflow.wf_eliminables SET internas = ARRAY[${v.map(q).join(', ')}] WHERE clave = ${q(k)};`).join(' ')}
    INSERT INTO workflow.wf_eliminables (clave, descripcion, esquema, tabla, columna_id, expr_parroquia) VALUES
      ${EXTRA.map((e) => `(${e.map(q).join(', ')})`).join(',\n      ')};

    -- ¿Se puede eliminar? { puede, motivo, dependencias: [{ nombre, cantidad }] }.
    CREATE FUNCTION workflow.f_eliminable(p_clave text, p_id integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, workflow, parroquia, contabilidad, parametricas AS $$
    DECLARE
      e workflow.wf_eliminables%ROWTYPE;
      v_p integer := workflow.f_ctx_parroquia();
      v_dueno integer;
      v_deps jsonb := '[]'::jsonb;
      v_n bigint;
      f record;
      m record;
      v_rel regclass;
    BEGIN
      IF v_p IS NULL OR NOT workflow.f_tiene_rol('ELIMINAR_REGISTROS') THEN RETURN jsonb_build_object('puede', false, 'motivo', 'Sólo el párroco elimina registros'); END IF;
      SELECT * INTO e FROM workflow.wf_eliminables WHERE clave = p_clave AND estado = 'ACTIVO';
      IF e.clave IS NULL THEN RETURN jsonb_build_object('puede', false, 'motivo', 'Este registro no se elimina: se anula o se retira'); END IF;
      v_rel := format('%I.%I', e.esquema, e.tabla)::regclass;
      EXECUTE format('SELECT %s FROM %s r WHERE r.%I = $1', e.expr_parroquia, v_rel, e.columna_id) INTO v_dueno USING p_id;
      IF v_dueno IS DISTINCT FROM v_p THEN RETURN jsonb_build_object('puede', false, 'motivo', 'El registro no existe o no es de esta parroquia'); END IF;

      -- Registros que lo usan (las relaciones en cascada se borran solas y no cuentan).
      FOR f IN SELECT c.conrelid::regclass AS hija, a.attname AS columna, (SELECT x.descripcion FROM workflow.wf_tablas x
                       WHERE to_regclass(format('%I.%I', x.esquema, x.nombre_tabla)) = c.conrelid LIMIT 1) AS nombre,
                       (SELECT y.descripcion FROM workflow.wf_eliminables y WHERE to_regclass(format('%I.%I', y.esquema, y.tabla)) = c.conrelid LIMIT 1) AS nombre2
                 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
                WHERE c.contype = 'f' AND c.confrelid = v_rel AND array_length(c.conkey, 1) = 1 AND c.confdeltype IN ('a', 'r')
                  AND NOT c.conrelid = ANY (SELECT to_regclass(x) FROM unnest(e.internas) x) LOOP
        EXECUTE format('SELECT count(*) FROM %s WHERE %I = $1%s', f.hija, f.columna, CASE WHEN f.hija = v_rel THEN format(' AND %I <> $1', e.columna_id) ELSE '' END)
          INTO v_n USING p_id;
        IF v_n > 0 THEN
          v_deps := v_deps || jsonb_build_object('nombre', COALESCE(f.nombre, f.nombre2, initcap(replace(split_part(f.hija::text, '.', 2), '_', ' '))), 'cantidad', v_n);
        END IF;
      END LOOP;
      IF jsonb_array_length(v_deps) > 0 THEN
        RETURN jsonb_build_object('puede', false, 'dependencias', v_deps,
          'motivo', 'Otros registros lo usan: elimínelos o cámbielos antes. ' || (SELECT string_agg(format('%s: %s', d ->> 'nombre', d ->> 'cantidad'), '; ') FROM jsonb_array_elements(v_deps) d));
      END IF;

      -- Dinero: el mes abierto, la caja sin arquear y sin conciliar.
      FOR m IN SELECT * FROM contabilidad.movimientos x
                WHERE (e.origen_contable IS NOT NULL AND x.origen = e.origen_contable AND x.id_origen = p_id)
                   OR (e.clave = 'MOVIMIENTOS' AND x.id_movimiento = p_id) LOOP
        IF e.clave = 'MOVIMIENTOS' AND m.origen <> 'MANUAL' THEN
          RETURN jsonb_build_object('puede', false, 'motivo', 'Este movimiento lo generó otro registro (un cobro, un pago): elimine ese registro');
        END IF;
        IF contabilidad.f_cerrado(v_p, m.fecha) THEN RETURN jsonb_build_object('puede', false, 'motivo', format('El mes de %s está cerrado: sólo se puede anular', to_char(m.fecha, 'TMMonth YYYY'))); END IF;
        IF contabilidad.f_sesion_congelada(m.id_sesion) OR contabilidad.f_sesion_congelada(m.id_sesion_destino) THEN
          RETURN jsonb_build_object('puede', false, 'motivo', 'La caja de este movimiento ya se arqueó: sólo se puede anular');
        END IF;
        IF m.id_conciliacion IS NOT NULL THEN RETURN jsonb_build_object('puede', false, 'motivo', 'El movimiento ya se concilió con el banco: sólo se puede anular'); END IF;
      END LOOP;
      RETURN jsonb_build_object('puede', true, 'dependencias', '[]'::jsonb, 'descripcion', e.descripcion, 'dinero', e.origen_contable IS NOT NULL OR e.clave = 'MOVIMIENTOS');
    END $$;

    CREATE FUNCTION workflow.f_puede_eliminar() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, workflow AS $$
      SELECT workflow.f_ctx_parroquia() IS NOT NULL AND workflow.f_tiene_rol('ELIMINAR_REGISTROS')
    $$;

    CREATE PROCEDURE workflow.p_eliminar_registro(${SALIDA}
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, workflow, parroquia, contabilidad, cobros, parametricas, extensiones AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_clave text := j ->> 'clave';
      v_id integer := NULLIF(j ->> 'id', '')::integer;
      v_motivo text := btrim(COALESCE(j ->> 'motivo', ''));
      v_p integer := workflow.f_ctx_parroquia();
      e workflow.wf_eliminables%ROWTYPE;
      v_chk jsonb;
      v_datos jsonb;
      v_rel jsonb := '[]'::jsonb;
      v_rel_tabla regclass;
      v_recibo integer;
      v_origen text;
      v_id_origen integer;
    BEGIN
      IF v_p IS NULL OR v_id IS NULL THEN notificacion := 'Elija el registro'; RETURN; END IF;
      v_chk := workflow.f_eliminable(v_clave, v_id);
      IF NOT (v_chk ->> 'puede')::boolean THEN notificacion := v_chk ->> 'motivo'; RETURN; END IF;
      IF length(v_motivo) < 5 THEN notificacion := 'Indique por qué se elimina (al menos 5 caracteres)'; RETURN; END IF;
      SELECT * INTO e FROM workflow.wf_eliminables WHERE clave = v_clave;
      v_rel_tabla := format('%I.%I', e.esquema, e.tabla)::regclass;
      EXECUTE format('SELECT to_jsonb(r) FROM %s r WHERE r.%I = $1 FOR UPDATE', v_rel_tabla, e.columna_id) INTO v_datos USING v_id;

      -- Movimientos contables que genera (o el propio, si es un movimiento manual): con copia y se borran.
      SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO v_rel FROM contabilidad.movimientos x
       WHERE (e.origen_contable IS NOT NULL AND x.origen = e.origen_contable AND x.id_origen = v_id);
      IF v_clave = 'COBROS' THEN SELECT c.origen, c.id_origen, c.id_recibo INTO v_origen, v_id_origen, v_recibo FROM cobros.cobros c WHERE c.id_cobro = v_id; END IF;

      BEGIN
        IF e.limpieza IS NOT NULL THEN EXECUTE e.limpieza USING v_id; END IF;
        IF e.origen_contable IS NOT NULL THEN DELETE FROM contabilidad.movimientos WHERE origen = e.origen_contable AND id_origen = v_id; END IF;
        EXECUTE format('DELETE FROM %s WHERE %I = $1', v_rel_tabla, e.columna_id) USING v_id;
      EXCEPTION WHEN foreign_key_violation THEN
        notificacion := 'Otros registros lo usan y no se puede eliminar: ' || SQLERRM; RETURN;
      END;
      -- El recibo del cobro queda anulado y el servicio vuelve a figurar sin pagar.
      IF v_recibo IS NOT NULL THEN
        UPDATE cobros.recibos SET estado = 'ANULADO', motivo = left('Cobro eliminado: ' || v_motivo, 300), id_anulado_por = workflow.f_ctx_usuario(), fecha_anulacion = now()
         WHERE id_recibo = v_recibo;
        PERFORM cobros.f_sincronizar(v_origen, v_id_origen);
      END IF;

      INSERT INTO parroquia.registros_eliminados (id_parroquia, clave, descripcion, id_registro, etiqueta, datos, relacionados, motivo, id_usuario)
      VALUES (v_p, e.clave, e.descripcion, v_id,
              left(COALESCE(v_datos ->> 'nombre', v_datos ->> 'titulo', v_datos ->> 'numero', v_datos ->> 'concepto', v_datos ->> 'descripcion', e.descripcion || ' N.º ' || v_id), 300),
              v_datos, v_rel, left(v_motivo, 500), workflow.f_ctx_usuario())
      RETURNING id_eliminado INTO datoadicional;
      correcto := true; codigoresultado := 200; notificacion := 'Registro eliminado. Queda una copia en Configuración › Registros eliminados';
    END $procedure$;

    -- Copias de lo eliminado, para el párroco.
    CREATE FUNCTION parroquia.f_registros_eliminados() RETURNS TABLE (id integer, descripcion varchar, etiqueta varchar, motivo varchar, usuario text, fecha timestamptz, datos jsonb, relacionados integer)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, parroquia, workflow AS $$
      SELECT r.id_eliminado, r.descripcion, r.etiqueta, r.motivo, u.nombres || ' ' || u.apellidos, r.fecha, r.datos, jsonb_array_length(r.relacionados)
        FROM parroquia.registros_eliminados r JOIN workflow.wf_usuario u ON u.id_usuario = r.id_usuario
       WHERE r.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('ELIMINAR_REGISTROS')
       ORDER BY r.fecha DESC LIMIT 500
    $$;

    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, descripcion, ruta, icono, orden) VALUES
      (218, 'PARROQUIA', 212, 'Registros eliminados', 'eliminados borrados papelera recuperar copia', '/parroquia/eliminados', 'delete_history', 7);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('ELIMINAR_REGISTROS', 218);
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DELETE FROM workflow.wf_barra_usuario WHERE nro_menu = 218;
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu = 218;
    DELETE FROM workflow.wf_menus WHERE nro_menu = 218;
    DROP FUNCTION parroquia.f_registros_eliminados();
    DROP PROCEDURE workflow.p_eliminar_registro(text, boolean, text, integer, integer);
    DROP FUNCTION workflow.f_puede_eliminar(), workflow.f_eliminable(text, integer);
    DROP TABLE parroquia.registros_eliminados, workflow.wf_eliminables;
    DROP FUNCTION comun.f_limpiar_persona(integer);
    DELETE FROM workflow.wf_perfiles_roles_parroquia WHERE rol = 'ELIMINAR_REGISTROS';
    DELETE FROM workflow.wf_perfiles_roles WHERE rol = 'ELIMINAR_REGISTROS';
    DELETE FROM workflow.wf_roles WHERE rol = 'ELIMINAR_REGISTROS';
  `);
};
