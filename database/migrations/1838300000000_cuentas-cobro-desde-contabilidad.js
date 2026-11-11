// Las cuentas bancarias de la empresa se crean en Contabilidad > Cuentas (en la Contabilidad del Párroco Control); en
// Cobros > Pagos ya no se escribe el banco ni el número: se elige una de esas cuentas y se le agrega el titular y el QR.
// - Banco y número de la cuenta de cobro se copian de la cuenta contable y se mantienen al día si cambian allá.
// - Si la cuenta contable se inhabilita, la de cobro también (las parroquias dejan de verla para pagar).
// - Una cuenta contable cobra por una sola cuenta de cobro. Para cobrar debe tener el número de cuenta.
// - Las cuentas de cobro que todavía no tenían cuenta contable reciben una al aplicar la migración (saldo 0).
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, contabilidad, workflow, parametricas`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
      INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const MIG = '1838300000000';
const RESPALDO = ['empresa.p_gestion_cuenta_cobro(text,boolean,text,integer,integer)', 'empresa.f_listar_cuentas_cobro()'];
const esBanco = (t) => `${t}.tipo = (SELECT h.id_clasificador FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                                WHERE g.codigo = 'TIPO_CUENTA' AND g.id_padre IS NULL AND h.codigo = 'BANCO')`;
const ES_BANCO = esBanco('c');

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT '${MIG}', f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${RESPALDO.map((f) => `'${f}'`).join(', ')}]) f;

    -- Las que no tenían cuenta contable la reciben ahora.
    DO $completar$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT id_cuenta_cobro FROM empresa.cuentas_cobro WHERE id_cuenta_contable IS NULL ORDER BY id_cuenta_cobro LOOP
        PERFORM empresa.f_cuenta_contable(r.id_cuenta_cobro);
      END LOOP;
    END $completar$;
    CREATE UNIQUE INDEX ux_cuenta_cobro_contable ON empresa.cuentas_cobro (id_cuenta_contable);

    -- Cuentas de banco de la Contabilidad del Párroco Control, para elegir en Cobros.
    CREATE FUNCTION empresa.f_cuentas_banco_empresa() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN peregrinaciones.f_es_admin() THEN COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cuenta, 'nombre', c.nombre,
               'descripcion', concat_ws(' · ', c.banco, COALESCE(c.numero, 'sin número')), 'banco', c.banco, 'numero', c.numero,
               'id_cuenta_cobro', (SELECT k.id_cuenta_cobro FROM empresa.cuentas_cobro k WHERE k.id_cuenta_contable = c.id_cuenta)) ORDER BY c.nombre), '[]'::jsonb) END
        FROM contabilidad.cuentas c WHERE c.id_parroquia = parroquia.f_lugar_empresa() AND c.estado = 'ACTIVA' AND ${ES_BANCO}
    $$;

    DROP FUNCTION empresa.f_listar_cuentas_cobro();
    CREATE FUNCTION empresa.f_listar_cuentas_cobro()
    RETURNS TABLE (id integer, banco varchar, titular varchar, numero varchar, tiene_qr boolean, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb,
                   id_cuenta_contable integer, cuenta_contable varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.id_cuenta_cobro, c.banco, c.titular, c.numero, c.qr_archivo IS NOT NULL, c.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CUENTAS_COBRO', c.estado) a),
             c.id_cuenta_contable, (SELECT nombre FROM contabilidad.cuentas WHERE id_cuenta = c.id_cuenta_contable)
        FROM empresa.cuentas_cobro c JOIN workflow.wf_estados e ON e.tabla = 'CUENTAS_COBRO' AND e.estado = c.estado
       WHERE workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')
       ORDER BY c.estado, c.banco
    $$;

    CREATE OR REPLACE PROCEDURE empresa.p_gestion_cuenta_cobro(${SALIDA})
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      c empresa.cuentas_cobro%ROWTYPE;
      cu contabilidad.cuentas%ROWTYPE;
      v_sig varchar;
    BEGIN
      SELECT * INTO c FROM empresa.cuentas_cobro WHERE id_cuenta_cobro = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(c.estado, 'INICIAL'), v_tr, 'CUENTAS_COBRO');
      IF v_sig IS NULL OR (c.id_cuenta_cobro IS NULL AND v_tr <> 'CREAR_CUENTA_COBRO') THEN ${DENEGADO} END IF;
      IF v_tr IN ('CREAR_CUENTA_COBRO', 'EDITAR_CUENTA_COBRO') THEN
        SELECT * INTO cu FROM contabilidad.cuentas cb WHERE cb.id_cuenta = NULLIF(j ->> 'id_cuenta_contable', '')::integer
           AND cb.id_parroquia = parroquia.f_lugar_empresa() AND cb.estado = 'ACTIVA' AND ${esBanco('cb')};
        IF cu.id_cuenta IS NULL THEN notificacion := 'Elija la cuenta de banco (se crea en la Contabilidad del Párroco Control › Cuentas)'; RETURN; END IF;
        IF COALESCE(btrim(cu.numero), '') !~ '^[0-9][0-9 -]{3,38}[0-9]$' THEN
          notificacion := format('La cuenta «%s» no tiene un número válido: complételo en Contabilidad › Cuentas', cu.nombre); RETURN;
        END IF;
        IF EXISTS (SELECT 1 FROM empresa.cuentas_cobro WHERE id_cuenta_contable = cu.id_cuenta AND id_cuenta_cobro IS DISTINCT FROM c.id_cuenta_cobro) THEN
          notificacion := 'Esa cuenta ya se usa para cobrar'; RETURN;
        END IF;
        IF length(btrim(COALESCE(j ->> 'titular', ''))) NOT BETWEEN 3 AND 120 THEN notificacion := 'Indique el titular de la cuenta'; RETURN; END IF;
        IF c.id_cuenta_cobro IS NULL THEN
          INSERT INTO empresa.cuentas_cobro (banco, titular, numero, id_cuenta_contable, estado, transaccion, id_creado_por)
          VALUES (left(COALESCE(cu.banco, cu.nombre), 80), btrim(j ->> 'titular'), btrim(cu.numero), cu.id_cuenta, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING id_cuenta_cobro INTO datoadicional;
        ELSE
          UPDATE empresa.cuentas_cobro SET banco = left(COALESCE(cu.banco, cu.nombre), 80), titular = btrim(j ->> 'titular'), numero = btrim(cu.numero), id_cuenta_contable = cu.id_cuenta,
                 transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_cuenta_cobro = c.id_cuenta_cobro;
          datoadicional := c.id_cuenta_cobro;
        END IF;
        correcto := true; codigoresultado := 200; notificacion := 'Cuenta guardada'; RETURN;
      END IF;
      IF v_tr = 'HABILITAR_CUENTA_COBRO' AND NOT EXISTS (SELECT 1 FROM contabilidad.cuentas WHERE id_cuenta = c.id_cuenta_contable AND estado = 'ACTIVA') THEN
        notificacion := 'Su cuenta en Contabilidad está inhabilitada: habilítela allá primero'; RETURN;
      END IF;
      UPDATE empresa.cuentas_cobro SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_cuenta_cobro = c.id_cuenta_cobro;
      datoadicional := c.id_cuenta_cobro; correcto := true; codigoresultado := 200; notificacion := 'Cuenta actualizada';
    END $procedure$;

    -- Lo que cambia en la cuenta contable llega a la de cobro.
    CREATE FUNCTION empresa.tg_sincronizar_cuenta_cobro() RETURNS trigger
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      UPDATE empresa.cuentas_cobro SET banco = left(COALESCE(NEW.banco, NEW.nombre), 80), numero = COALESCE(NULLIF(btrim(NEW.numero), ''), numero),
             estado = CASE WHEN NEW.estado <> 'ACTIVA' THEN 'INACTIVA' ELSE estado END,
             transaccion = CASE WHEN NEW.estado <> 'ACTIVA' AND estado = 'ACTIVA' THEN 'INHABILITAR_CUENTA_COBRO' ELSE transaccion END,
             fecha_modificado = now()
       WHERE id_cuenta_contable = NEW.id_cuenta;
      RETURN NEW;
    END $$;
    CREATE TRIGGER tg_sincronizar_cuenta_cobro AFTER UPDATE OF banco, numero, nombre, estado ON contabilidad.cuentas
      FOR EACH ROW WHEN (OLD.banco IS DISTINCT FROM NEW.banco OR OLD.numero IS DISTINCT FROM NEW.numero OR OLD.nombre IS DISTINCT FROM NEW.nombre OR OLD.estado IS DISTINCT FROM NEW.estado)
      EXECUTE FUNCTION empresa.tg_sincronizar_cuenta_cobro();
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DROP TRIGGER tg_sincronizar_cuenta_cobro ON contabilidad.cuentas;
    DROP FUNCTION empresa.tg_sincronizar_cuenta_cobro();
    DROP FUNCTION empresa.f_cuentas_banco_empresa();
    DROP INDEX empresa.ux_cuenta_cobro_contable;
    DROP FUNCTION empresa.f_listar_cuentas_cobro();
    DO $restaura$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = '${MIG}' LOOP EXECUTE r.definicion; END LOOP;
    END $restaura$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = '${MIG}';
  `);
};
