// Escala de ofrendas por jurisdicción eclesiástica y aranceles de cada parroquia.
//
// La empresa carga la escala que publica cada jurisdicción. Las parroquias de esa jurisdicción la aceptan:
// al aceptar se copian los montos, de modo que un cambio posterior de la escala no altera sus precios
// hasta que el párroco vuelva a aceptar. Lo que el párroco edita queda como propio y aceptar no lo pisa.
//
// Datos iniciales: escala de la Arquidiócesis de La Paz publicada en enero de 2022.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, workflow, parametricas`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;

const ESCALA_LA_PAZ = [
  ['MISA_DIFUNTOS_INDIVIDUAL', 'Misa de difuntos individual', 100],
  ['MISA_DIFUNTOS_COMUNITARIA', 'Misa de difuntos comunitaria', 20, 'Si supera 5 difuntos sólo se cobra Bs 100'],
  ['MISA_CUERPO_PRESENTE', 'Misa de cuerpo presente', 100],
  ['MISA_SALUD', 'Misa de salud y otras peticiones', 100],
  ['MISA_DEVOCION', 'Misa de devoción', 350],
  ['MISA_FIESTA', 'Misa de fiesta', 500, 'Preste folklórico'],
  ['MATRIMONIO', 'Matrimonio', 500, 'Pastoral y ceremonia'],
  ['MISA_ANIVERSARIO', 'Misa de aniversario matrimonial', 200],
  ['BAUTIZO', 'Bautizos', 100],
  ['CONFIRMACION', 'Confirmación', 50],
  ['PASE_MATRIMONIAL', 'Pase matrimonial', 100, 'Sólo autorización escrita'],
  ['CERT_BAUTISMO_MATRIMONIO', 'Certificado de bautismo o matrimonio', 50],
  ['CERT_NO_EXISTENCIA', 'Certificado de no existencia', 20],
];

const q = (v) => (v === null || v === undefined ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO parametricas.par_clasificador (codigo, nombre, transaccion) VALUES ('CONCEPTO_ARANCEL', 'Conceptos de ofrendas y aranceles', 'CREAR_CLASIFICADOR');

    CREATE TABLE empresa.arancel_escala (
      id_circunscripcion integer NOT NULL REFERENCES parametricas.par_eclesiastico (id_circunscripcion),
      concepto integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      monto numeric(10, 2) NOT NULL CHECK (monto >= 0),
      nota varchar(200),
      vigencia varchar(40),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (id_circunscripcion, concepto)
    );
    REVOKE INSERT, UPDATE, DELETE ON empresa.arancel_escala FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE OR DELETE ON empresa.arancel_escala FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('concepto');

    CREATE TABLE parroquia.aranceles (
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      concepto integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      monto numeric(10, 2) NOT NULL CHECK (monto >= 0),
      propio boolean NOT NULL DEFAULT false,
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (id_parroquia, concepto)
    );
    ALTER TABLE parroquia.aranceles ENABLE ROW LEVEL SECURITY;
    CREATE POLICY p_acceso ON parroquia.aranceles USING (id_parroquia = workflow.f_ctx_parroquia()) WITH CHECK (id_parroquia = workflow.f_ctx_parroquia());
    REVOKE INSERT, UPDATE, DELETE ON parroquia.aranceles FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE OR DELETE ON parroquia.aranceles FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('concepto');

    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES
      ('ARANCEL_ESCALA', 'EMPRESA', 'empresa', 'arancel_escala', 'Escala de ofrendas por jurisdicción'),
      ('ARANCELES_PARROQUIA', 'PARROQUIA', 'parroquia', 'aranceles', 'Aranceles de la parroquia');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono) VALUES
      ('ARANCEL_ESCALA', 'ACTIVO', 'Vigente', 'exito'),
      ('ARANCELES_PARROQUIA', 'ACTIVO', 'Vigente', 'exito');
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden, solo_titular) VALUES
      ('ARANCEL_ESCALA', 'EDITAR_ESCALA', 'Editar', 'edit', 1, false),
      ('ARANCEL_ESCALA', 'QUITAR_ESCALA', 'Quitar', 'delete', 2, false),
      ('ARANCELES_PARROQUIA', 'ACEPTAR_ESCALA', 'Aceptar escala', 'task_alt', 1, true),
      ('ARANCELES_PARROQUIA', 'EDITAR_ARANCEL', 'Editar', 'edit', 2, true),
      ('ARANCELES_PARROQUIA', 'RESTAURAR_ARANCEL', 'Volver a la escala', 'restart_alt', 3, true);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES
      ('ARANCEL_ESCALA', 'ACTIVO', 'EDITAR_ESCALA', 'ACTIVO'), ('ARANCEL_ESCALA', 'ACTIVO', 'QUITAR_ESCALA', 'ACTIVO'),
      ('ARANCELES_PARROQUIA', 'ACTIVO', 'ACEPTAR_ESCALA', 'ACTIVO'), ('ARANCELES_PARROQUIA', 'ACTIVO', 'EDITAR_ARANCEL', 'ACTIVO'),
      ('ARANCELES_PARROQUIA', 'ACTIVO', 'RESTAURAR_ARANCEL', 'ACTIVO');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES
      ('EMPRESA_ADMIN', 'ARANCEL_ESCALA', 'EDITAR_ESCALA'), ('EMPRESA_ADMIN', 'ARANCEL_ESCALA', 'QUITAR_ESCALA'),
      ('PARROQUIA_SEGURIDAD', 'ARANCELES_PARROQUIA', 'ACEPTAR_ESCALA'), ('PARROQUIA_SEGURIDAD', 'ARANCELES_PARROQUIA', 'EDITAR_ARANCEL'),
      ('PARROQUIA_SEGURIDAD', 'ARANCELES_PARROQUIA', 'RESTAURAR_ARANCEL');
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES
      (15, 'PARROQUIA', 10, 'Aranceles', '/parroquia/aranceles', 'payments', 5),
      (94, 'EMPRESA', 90, 'Escalas de ofrendas', '/empresa/aranceles', 'payments', 4);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('PARROQUIA_SEGURIDAD', 15), ('EMPRESA_ADMIN', 94);

    CREATE FUNCTION empresa.f_listar_escala(p_id_circunscripcion integer)
    RETURNS TABLE (concepto integer, codigo varchar, nombre varchar, monto numeric, nota varchar, vigencia varchar, acciones jsonb)
    LANGUAGE sql STABLE AS $$
      SELECT c.id, c.codigo, c.nombre, e.monto, e.nota, e.vigencia,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('ARANCEL_ESCALA', 'ACTIVO') a
               WHERE a.transaccion = 'EDITAR_ESCALA' OR e.monto IS NOT NULL)
        FROM parametricas.f_clasificador('CONCEPTO_ARANCEL') c
        LEFT JOIN empresa.arancel_escala e ON e.concepto = c.id AND e.id_circunscripcion = p_id_circunscripcion
       ORDER BY c.orden, c.nombre
    $$;

    CREATE PROCEDURE empresa.p_gestion_escala(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_circ integer := NULLIF(j ->> 'id_circunscripcion', '')::integer;
      v_concepto integer := NULLIF(j ->> 'concepto', '')::integer;
      v_monto numeric := NULLIF(j ->> 'monto', '')::numeric;
      v_nombre text := NULLIF(btrim(j ->> 'nombre'), '');
      v_grupo integer;
    BEGIN
      IF workflow.f_obtener_siguiente_estado('ACTIVO', v_tr, 'ARANCEL_ESCALA') IS NULL THEN
        notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM parametricas.f_buscar_circunscripcion('', NULL) x WHERE x.id = v_circ) THEN notificacion := 'Elija la jurisdicción'; RETURN; END IF;
      IF v_tr = 'QUITAR_ESCALA' THEN
        DELETE FROM empresa.arancel_escala WHERE id_circunscripcion = v_circ AND concepto = v_concepto;
        correcto := true; codigoresultado := 200; notificacion := 'Concepto quitado de la escala'; RETURN;
      END IF;
      IF v_monto IS NULL OR v_monto < 0 THEN notificacion := 'Indique un monto válido'; RETURN; END IF;
      -- Un concepto nuevo queda disponible para todas las jurisdicciones.
      IF v_concepto IS NULL THEN
        IF length(COALESCE(v_nombre, '')) < 3 THEN notificacion := 'Indique el concepto'; RETURN; END IF;
        SELECT id_clasificador INTO v_grupo FROM parametricas.par_clasificador WHERE codigo = 'CONCEPTO_ARANCEL' AND id_padre IS NULL;
        INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, transaccion, id_creado_por)
        VALUES (v_grupo, upper(regexp_replace(extensiones.unaccent(v_nombre), '[^A-Za-z0-9]+', '_', 'g')), v_nombre, 100, 'CREAR_CLASIFICADOR', workflow.f_ctx_usuario())
        ON CONFLICT DO NOTHING RETURNING id_clasificador INTO v_concepto;
        IF v_concepto IS NULL THEN notificacion := 'Ya existe un concepto con ese nombre'; RETURN; END IF;
      ELSIF NOT EXISTS (SELECT 1 FROM parametricas.f_clasificador('CONCEPTO_ARANCEL') x WHERE x.id = v_concepto) THEN
        notificacion := 'Elija el concepto'; RETURN;
      END IF;
      INSERT INTO empresa.arancel_escala (id_circunscripcion, concepto, monto, nota, vigencia, id_modificado_por)
      VALUES (v_circ, v_concepto, v_monto, NULLIF(btrim(j ->> 'nota'), ''), NULLIF(btrim(j ->> 'vigencia'), ''), workflow.f_ctx_usuario())
      ON CONFLICT (id_circunscripcion, concepto) DO UPDATE SET monto = EXCLUDED.monto, nota = EXCLUDED.nota, vigencia = EXCLUDED.vigencia,
        id_modificado_por = EXCLUDED.id_modificado_por, fecha_modificado = now();
      datoadicional := v_concepto; correcto := true; codigoresultado := 200; notificacion := 'Escala actualizada';
    END $procedure$;

    -- La escala de la jurisdicción de la parroquia activa. Las vicarías comparten la de su diócesis.
    CREATE FUNCTION parroquia.f_escala_parroquia()
    RETURNS TABLE (concepto integer, monto numeric, nota varchar, vigencia varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT e.concepto, e.monto, e.nota, e.vigencia FROM empresa.arancel_escala e
        JOIN parroquia.parroquias p ON p.id_circunscripcion = e.id_circunscripcion
       WHERE p.id_parroquia = workflow.f_ctx_parroquia()
    $$;

    CREATE FUNCTION parroquia.f_listar_aranceles()
    RETURNS TABLE (concepto integer, codigo varchar, nombre varchar, nota varchar, monto_escala numeric, monto numeric, propio boolean, diferente boolean, acciones jsonb)
    LANGUAGE sql STABLE AS $$
      SELECT c.id, c.codigo, c.nombre, e.nota, e.monto, a.monto, COALESCE(a.propio, false),
             e.monto IS NOT NULL AND NOT COALESCE(a.propio, false) AND a.monto IS DISTINCT FROM e.monto,
             (SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('ARANCELES_PARROQUIA', 'ACTIVO') x
               WHERE x.transaccion = 'EDITAR_ARANCEL' OR (x.transaccion = 'RESTAURAR_ARANCEL' AND a.propio))
        FROM parametricas.f_clasificador('CONCEPTO_ARANCEL') c
        LEFT JOIN parroquia.f_escala_parroquia() e ON e.concepto = c.id
        LEFT JOIN parroquia.aranceles a ON a.concepto = c.id AND a.id_parroquia = workflow.f_ctx_parroquia()
       ORDER BY c.orden, c.nombre
    $$;

    -- Monto vigente de la parroquia activa para un concepto, o NULL si no lo tiene definido.
    CREATE FUNCTION parroquia.f_arancel(p_codigo text) RETURNS numeric
    LANGUAGE sql STABLE AS $$
      SELECT a.monto FROM parroquia.aranceles a
        JOIN parametricas.f_clasificador('CONCEPTO_ARANCEL') c ON c.id = a.concepto AND c.codigo = p_codigo
       WHERE a.id_parroquia = workflow.f_ctx_parroquia()
    $$;

    CREATE PROCEDURE parroquia.p_gestion_arancel(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      v_u integer := workflow.f_ctx_usuario();
      v_concepto integer := NULLIF(j ->> 'concepto', '')::integer;
      v_monto numeric := NULLIF(j ->> 'monto', '')::numeric;
      v_n integer;
    BEGIN
      IF v_p IS NULL OR workflow.f_obtener_siguiente_estado('ACTIVO', v_tr, 'ARANCELES_PARROQUIA') IS NULL THEN
        notificacion := 'Sólo el párroco puede definir los aranceles'; RETURN;
      END IF;
      IF v_tr = 'ACEPTAR_ESCALA' THEN
        INSERT INTO parroquia.aranceles (id_parroquia, concepto, monto, id_modificado_por)
        SELECT v_p, e.concepto, e.monto, v_u FROM parroquia.f_escala_parroquia() e
        ON CONFLICT (id_parroquia, concepto) DO UPDATE SET monto = EXCLUDED.monto, id_modificado_por = EXCLUDED.id_modificado_por, fecha_modificado = now()
          WHERE NOT parroquia.aranceles.propio;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n = 0 AND NOT EXISTS (SELECT 1 FROM parroquia.f_escala_parroquia()) THEN
          notificacion := 'Su jurisdicción aún no tiene una escala cargada'; RETURN;
        END IF;
        correcto := true; codigoresultado := 200; notificacion := 'Escala aceptada'; RETURN;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM parametricas.f_clasificador('CONCEPTO_ARANCEL') x WHERE x.id = v_concepto) THEN notificacion := 'Elija el concepto'; RETURN; END IF;
      IF v_tr = 'EDITAR_ARANCEL' THEN
        IF v_monto IS NULL OR v_monto < 0 THEN notificacion := 'Indique un monto válido'; RETURN; END IF;
        INSERT INTO parroquia.aranceles (id_parroquia, concepto, monto, propio, id_modificado_por) VALUES (v_p, v_concepto, v_monto, true, v_u)
        ON CONFLICT (id_parroquia, concepto) DO UPDATE SET monto = EXCLUDED.monto, propio = true, id_modificado_por = EXCLUDED.id_modificado_por, fecha_modificado = now();
        notificacion := 'Arancel actualizado';
      ELSE
        DELETE FROM parroquia.aranceles WHERE id_parroquia = v_p AND concepto = v_concepto;
        INSERT INTO parroquia.aranceles (id_parroquia, concepto, monto, id_modificado_por)
        SELECT v_p, e.concepto, e.monto, v_u FROM parroquia.f_escala_parroquia() e WHERE e.concepto = v_concepto;
        notificacion := 'Arancel restaurado';
      END IF;
      correcto := true; codigoresultado := 200;
    END $procedure$;

    -- El certificado toma su monto de la escala cuando el párroco no definió uno específico.
    UPDATE parametricas.par_clasificador h SET atributos = h.atributos || '{"concepto_certificado": "CERT_BAUTISMO_MATRIMONIO"}'::jsonb
      FROM parametricas.par_clasificador g
     WHERE g.id_clasificador = h.id_padre AND g.codigo = 'TIPO_SACRAMENTO' AND h.codigo IN ('BAUTISMO', 'MATRIMONIO');
    UPDATE parametricas.par_clasificador h SET atributos = h.atributos || jsonb_build_object('concepto_estipendio', v.c)
      FROM (VALUES ('BAUTISMO', 'BAUTIZO'), ('CONFIRMACION', 'CONFIRMACION'), ('MATRIMONIO', 'MATRIMONIO')) v(s, c), parametricas.par_clasificador g
     WHERE g.id_clasificador = h.id_padre AND g.codigo = 'TIPO_SACRAMENTO' AND h.codigo = v.s;
  `);

  ESCALA_LA_PAZ.forEach(([codigo, nombre, monto, nota], i) => {
    pgm.sql(`
      INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, transaccion)
      SELECT id_clasificador, ${q(codigo)}, ${q(nombre)}, ${i + 1}, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = 'CONCEPTO_ARANCEL' AND id_padre IS NULL;
      INSERT INTO empresa.arancel_escala (id_circunscripcion, concepto, monto, nota, vigencia)
      SELECT e.id_circunscripcion, h.id_clasificador, ${monto}, ${q(nota)}, 'Enero de 2022'
        FROM parametricas.par_eclesiastico e, parametricas.par_clasificador h
       WHERE e.codigo = 'ARQ_LA_PAZ' AND h.codigo = ${q(codigo)} AND h.id_padre = (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo = 'CONCEPTO_ARANCEL' AND id_padre IS NULL);
    `);
  });
};

export const down = (pgm) => {
  pgm.sql(`
    UPDATE parametricas.par_clasificador h SET atributos = h.atributos - 'concepto_certificado' - 'concepto_estipendio'
      FROM parametricas.par_clasificador g WHERE g.id_clasificador = h.id_padre AND g.codigo = 'TIPO_SACRAMENTO';
    DROP PROCEDURE parroquia.p_gestion_arancel(text, boolean, text, integer, integer);
    DROP FUNCTION parroquia.f_arancel(text), parroquia.f_listar_aranceles(), parroquia.f_escala_parroquia();
    DROP PROCEDURE empresa.p_gestion_escala(text, boolean, text, integer, integer);
    DROP FUNCTION empresa.f_listar_escala(integer);
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu IN (15, 94);
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (15, 94);
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN ('ARANCEL_ESCALA', 'ARANCELES_PARROQUIA');
    DELETE FROM workflow.wf_transiciones WHERE tabla IN ('ARANCEL_ESCALA', 'ARANCELES_PARROQUIA');
    DELETE FROM workflow.wf_transacciones WHERE tabla IN ('ARANCEL_ESCALA', 'ARANCELES_PARROQUIA');
    DELETE FROM workflow.wf_estados WHERE tabla IN ('ARANCEL_ESCALA', 'ARANCELES_PARROQUIA');
    DELETE FROM workflow.wf_tablas WHERE tabla IN ('ARANCEL_ESCALA', 'ARANCELES_PARROQUIA');
    DROP TABLE parroquia.aranceles, empresa.arancel_escala;
    DELETE FROM parametricas.par_clasificador WHERE id_padre IN (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo = 'CONCEPTO_ARANCEL' AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo = 'CONCEPTO_ARANCEL' AND id_padre IS NULL;
  `);
};
