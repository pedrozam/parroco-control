// Comisiones, gastos programados y sostenibilidad de la empresa. Todo vive en la contabilidad de la empresa (el lugar
// interno de tipo EMPRESA) y lo manejan el Superadministrador y quien tenga el perfil Contabilidad de la empresa.
// - Comisión de transcripción: COMISION_TRANSCRIPCION_PARTIDA (Bs 1,50) por cada partida que el operador transcribió en
//   un trabajo; se genera cuando la parroquia terminó de pagar ese trabajo.
// - Comisión comercial: COMISION_COMERCIAL_PORCENTAJE (20 %) de cada pago confirmado de una suscripción (o cobro de
//   peregrinaciones de un movimiento) que trajo el comercializador, durante COMISION_COMERCIAL_MESES (12) desde su
//   primer pago confirmado. La empresa elige el comercializador de cada parroquia o movimiento.
// - Cada colaborador puede tener un monto o porcentaje propio en lugar del general.
// - Pagar comisiones registra un gasto (categoría Comisiones) y las marca pagadas.
// - Gastos programados (hosting, dominio, correo...): monto, frecuencia y próximo vencimiento (de hoy a 2 años). Avisan
//   GASTO_PROGRAMADO_DIAS_AVISO (7) días antes; al pagarlos se registra el gasto y pasan al siguiente vencimiento.
// - Sostenibilidad: ingresos, gastos y resultado de cada mes, el costo fijo mensual y cuántos meses cubre el saldo.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, contabilidad, workflow, parametricas`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
      INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const NEGAR = `RAISE EXCEPTION 'Operación denegada, no tiene permiso para realizar esta acción' USING ERRCODE = 'P0002';`;
const PUEDE = `(workflow.f_ctx_parroquia() = parroquia.f_lugar_empresa() AND workflow.f_tiene_rol('CONTABILIDAD_EMPRESA'))`;
const FRECUENCIAS = [['MENSUAL', 'Mensual', 1], ['TRIMESTRAL', 'Trimestral', 3], ['SEMESTRAL', 'Semestral', 6], ['ANUAL', 'Anual', 12], ['BIENAL', 'Cada dos años', 24]];
const MESES = `CASE g.frecuencia ${FRECUENCIAS.map(([c, , m]) => `WHEN '${c}' THEN ${m}`).join(' ')} END`;

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ('COMISION_TRANSCRIPCION_PARTIDA', '1.50', 'Comisión del operador por cada partida transcrita, en bolivianos', true, 'TEXTO', 'SISTEMA'),
      ('COMISION_COMERCIAL_PORCENTAJE', '20', 'Comisión del comercializador, en porcentaje de cada pago', true, 'ENTERO', 'SISTEMA'),
      ('COMISION_COMERCIAL_MESES', '12', 'Meses de comisión del comercializador, desde el primer pago', true, 'ENTERO', 'SISTEMA'),
      ('GASTO_PROGRAMADO_DIAS_AVISO', '7', 'Días antes del vencimiento de un gasto programado en que se avisa', true, 'ENTERO', 'SISTEMA');

    CREATE FUNCTION empresa.f_config_decimal(p_clave varchar, p_defecto numeric) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE((SELECT CASE WHEN valor ~ '^[0-9]{1,7}([.][0-9]{1,2})?$' THEN valor::numeric END FROM parametricas.par_configuracion WHERE clave = p_clave), p_defecto)
    $$;

    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES ('CONTABILIDAD_EMPRESA', 'CONTABILIDAD', 'Comisiones, gastos programados y sostenibilidad de la empresa');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado) VALUES ('CONTABILIDAD_EMPRESA', 'CONTABILIDAD_EMPRESA', true);
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES
      (113, 'CONTABILIDAD', NULL, 'Empresa', NULL, 'domain', 70),
      (114, 'CONTABILIDAD', 113, 'Sostenibilidad', '/empresa-contable/sostenibilidad', 'monitoring', 1),
      (115, 'CONTABILIDAD', 113, 'Gastos programados', '/empresa-contable/programados', 'event_repeat', 2),
      (116, 'CONTABILIDAD', 113, 'Comisiones', '/empresa-contable/comisiones', 'payments', 3);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('CONTABILIDAD_EMPRESA', 113), ('CONTABILIDAD_EMPRESA', 114), ('CONTABILIDAD_EMPRESA', 115), ('CONTABILIDAD_EMPRESA', 116);

    -- ---------------------------------------------------------------- comisiones
    ALTER TABLE contabilidad.movimientos DROP CONSTRAINT movimientos_origen_check, ADD CONSTRAINT movimientos_origen_check CHECK (origen IN ('MANUAL', 'COBRO', 'COLECTA', 'PAGO_CLERO', 'AJUSTE', 'ARQUEO', 'ENTREGA_ARQ', 'MEJORA', 'PLANILLA', 'PERSONAL', 'TICKET', 'VIAJE', 'SUSCRIPCION', 'SERV_EXTRA', 'SERV_VIAJE', 'DEVOLUCION', 'COMISION', 'GASTO_PROG'));
    ALTER TABLE empresa.suscripciones ADD COLUMN id_comercializador integer REFERENCES empresa.colaboradores (id_colaborador);
    CREATE TABLE empresa.comision_tarifas (
      id_tarifa integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      tipo varchar(15) NOT NULL CHECK (tipo IN ('TRANSCRIPCION', 'COMERCIAL')),
      id_usuario integer REFERENCES workflow.wf_usuario (id_usuario),
      id_colaborador integer REFERENCES empresa.colaboradores (id_colaborador),
      valor numeric(10, 2) NOT NULL CHECK (valor >= 0),
      CHECK ((tipo = 'TRANSCRIPCION') = (id_usuario IS NOT NULL) AND (tipo = 'COMERCIAL') = (id_colaborador IS NOT NULL))
    );
    CREATE UNIQUE INDEX ux_comision_tarifa ON empresa.comision_tarifas (tipo, COALESCE(id_usuario, 0), COALESCE(id_colaborador, 0));
    CREATE TABLE empresa.comision_pagos (
      id_pago_comision integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      tipo varchar(15) NOT NULL,
      id_usuario integer REFERENCES workflow.wf_usuario (id_usuario),
      id_colaborador integer REFERENCES empresa.colaboradores (id_colaborador),
      monto numeric(12, 2) NOT NULL,
      id_cuenta integer NOT NULL REFERENCES contabilidad.cuentas (id_cuenta),
      fecha date NOT NULL,
      referencia varchar(80),
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE empresa.comisiones (
      id_comision integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      tipo varchar(15) NOT NULL CHECK (tipo IN ('TRANSCRIPCION', 'COMERCIAL')),
      id_usuario integer REFERENCES workflow.wf_usuario (id_usuario),
      id_colaborador integer REFERENCES empresa.colaboradores (id_colaborador),
      origen varchar(20) NOT NULL CHECK (origen IN ('TRABAJO', 'PAGO', 'CARGO_VIAJE')),
      id_origen integer NOT NULL,
      concepto varchar(300) NOT NULL,
      base numeric(12, 2) NOT NULL,
      tasa numeric(10, 2) NOT NULL,
      monto numeric(12, 2) NOT NULL CHECK (monto >= 0),
      estado varchar(10) NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'PAGADA', 'ANULADA')),
      motivo varchar(300),
      id_pago_comision integer REFERENCES empresa.comision_pagos (id_pago_comision),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz
    );
    CREATE UNIQUE INDEX ux_comision_origen ON empresa.comisiones (tipo, origen, id_origen, COALESCE(id_usuario, 0), COALESCE(id_colaborador, 0));
    REVOKE ALL ON empresa.comision_tarifas, empresa.comision_pagos, empresa.comisiones FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON empresa.comisiones FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_comision');
    INSERT INTO workflow.wf_auditoria_tablas (esquema, tabla, modulo, descripcion) VALUES ('empresa', 'comisiones', 'Empresa', 'Comisiones de colaboradores');

    CREATE FUNCTION empresa.f_tasa_comision(p_tipo varchar, p_usuario integer, p_colaborador integer) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE((SELECT t.valor FROM empresa.comision_tarifas t WHERE t.tipo = p_tipo AND t.id_usuario IS NOT DISTINCT FROM p_usuario AND t.id_colaborador IS NOT DISTINCT FROM p_colaborador),
                      CASE p_tipo WHEN 'TRANSCRIPCION' THEN empresa.f_config_decimal('COMISION_TRANSCRIPCION_PARTIDA', 1.50)
                                  ELSE empresa.f_config_entero('COMISION_COMERCIAL_PORCENTAJE', 20)::numeric END)
    $$;

    -- Transcripción: al quedar pagado el trabajo, una comisión por operador según sus partidas.
    CREATE FUNCTION empresa.f_comisiones_trabajo(p_trabajo integer) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      r record;
      v_tasa numeric;
      v_concepto text;
    BEGIN
      SELECT format('Transcripción de %s (trabajo %s)', pa.nombre, t.id_trabajo) INTO v_concepto
        FROM empresa.transcripciones t JOIN parroquia.parroquias pa ON pa.id_parroquia = t.id_parroquia WHERE t.id_trabajo = p_trabajo;
      FOR r IN SELECT i.id_creado_por AS id_usuario, count(s.*) AS partidas
                 FROM sacramentos.importaciones i JOIN sacramentos.sacramentos s ON s.id_importacion = i.id_importacion
                WHERE i.id_trabajo = p_trabajo AND i.id_creado_por IS NOT NULL
                  AND i.id_creado_por IN (SELECT o.id_usuario FROM empresa.transcripcion_operadores o WHERE o.id_trabajo = p_trabajo)
                GROUP BY i.id_creado_por LOOP
        v_tasa := empresa.f_tasa_comision('TRANSCRIPCION', r.id_usuario, NULL);
        INSERT INTO empresa.comisiones (tipo, id_usuario, origen, id_origen, concepto, base, tasa, monto)
        VALUES ('TRANSCRIPCION', r.id_usuario, 'TRABAJO', p_trabajo, v_concepto, r.partidas, v_tasa, round(r.partidas * v_tasa, 2))
        ON CONFLICT DO NOTHING;
      END LOOP;
    END $$;

    -- Comercial: un pago confirmado, dentro de los meses de comisión desde el primer pago del mismo cliente.
    CREATE FUNCTION empresa.f_comision_comercial(p_susc integer, p_origen varchar, p_id integer, p_monto numeric, p_fecha date, p_concepto text) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_com integer := (SELECT id_comercializador FROM empresa.suscripciones WHERE id_suscripcion = p_susc);
      v_primero date;
      v_tasa numeric;
    BEGIN
      IF v_com IS NULL OR p_monto <= 0 THEN RETURN; END IF;
      v_primero := LEAST(
        (SELECT min(COALESCE(p.fecha_atencion, p.fecha_creado))::date FROM empresa.pagos p WHERE p.id_suscripcion = p_susc AND p.estado = 'CONFIRMADO'),
        (SELECT min(COALESCE(k.fecha_modificado, k.fecha_creado))::date FROM peregrinaciones.cargos k JOIN peregrinaciones.viajes v ON v.id_viaje = k.id_viaje
           JOIN parroquia.parroquias pa ON pa.id_parroquia = v.id_parroquia WHERE pa.id_suscripcion = p_susc AND k.estado = 'PAGADO'));
      IF v_primero IS NULL OR p_fecha >= (v_primero + make_interval(months => empresa.f_config_entero('COMISION_COMERCIAL_MESES', 12)))::date THEN RETURN; END IF;
      v_tasa := empresa.f_tasa_comision('COMERCIAL', NULL, v_com);
      INSERT INTO empresa.comisiones (tipo, id_colaborador, origen, id_origen, concepto, base, tasa, monto)
      VALUES ('COMERCIAL', v_com, p_origen, p_id, left(p_concepto, 300), p_monto, v_tasa, round(p_monto * v_tasa / 100, 2))
      ON CONFLICT DO NOTHING;
    END $$;

    CREATE FUNCTION empresa.tg_comisiones() RETURNS trigger
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v record;
    BEGIN
      -- Cada tabla por separado: una condición no puede nombrar campos que otra tabla no tiene.
      IF TG_OP = 'UPDATE' AND NEW.estado IS NOT DISTINCT FROM OLD.estado THEN RETURN NEW; END IF;
      IF TG_TABLE_NAME = 'cargos_extra' THEN
        IF NEW.estado = 'PAGADO' AND NEW.origen = 'TRANSCRIPCION' THEN PERFORM empresa.f_comisiones_trabajo(NEW.id_origen); END IF;
      ELSIF TG_TABLE_NAME = 'pagos' THEN
        IF NEW.estado = 'CONFIRMADO' THEN
          PERFORM empresa.f_comision_comercial(NEW.id_suscripcion, 'PAGO', NEW.id_pago, NEW.monto, COALESCE(NEW.fecha_atencion, NEW.fecha_creado)::date,
            'Pago de ' || COALESCE((SELECT string_agg(pa.nombre, ', ') FROM parroquia.parroquias pa WHERE pa.id_suscripcion = NEW.id_suscripcion), 'una parroquia'));
        END IF;
      ELSIF NEW.estado = 'PAGADO' THEN
        SELECT pa.id_suscripcion, pa.nombre, vj.titulo INTO v FROM peregrinaciones.viajes vj JOIN parroquia.parroquias pa ON pa.id_parroquia = vj.id_parroquia WHERE vj.id_viaje = NEW.id_viaje;
        PERFORM empresa.f_comision_comercial(v.id_suscripcion, 'CARGO_VIAJE', NEW.id_cargo, NEW.monto, COALESCE(NEW.fecha_modificado, NEW.fecha_creado)::date,
          format('Servicio de peregrinaciones de %s: %s', v.nombre, v.titulo));
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER tg_comisiones AFTER UPDATE OF estado ON empresa.cargos_extra FOR EACH ROW EXECUTE FUNCTION empresa.tg_comisiones();
    CREATE TRIGGER tg_comisiones AFTER INSERT OR UPDATE OF estado ON empresa.pagos FOR EACH ROW EXECUTE FUNCTION empresa.tg_comisiones();
    CREATE TRIGGER tg_comisiones AFTER INSERT OR UPDATE OF estado ON peregrinaciones.cargos FOR EACH ROW EXECUTE FUNCTION empresa.tg_comisiones();

    CREATE FUNCTION empresa.f_beneficiario(p_usuario integer, p_colaborador integer) RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE((SELECT u.nombres || ' ' || u.apellidos FROM workflow.wf_usuario u WHERE u.id_usuario = p_usuario),
                      (SELECT c.nombres || ' ' || c.apellidos || COALESCE(' (' || c.negocio || ')', '') FROM empresa.colaboradores c WHERE c.id_colaborador = p_colaborador))
    $$;

    CREATE FUNCTION empresa.f_comisiones_panel() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF NOT ${PUEDE} THEN ${NEGAR} END IF;
      RETURN jsonb_build_object(
        'hoy', contabilidad.f_hoy(),
        'general', jsonb_build_object('partida', empresa.f_config_decimal('COMISION_TRANSCRIPCION_PARTIDA', 1.50), 'porcentaje', empresa.f_config_entero('COMISION_COMERCIAL_PORCENTAJE', 20),
                                      'meses', empresa.f_config_entero('COMISION_COMERCIAL_MESES', 12)),
        'por_pagar', (SELECT COALESCE(jsonb_agg(x ORDER BY x ->> 'nombre'), '[]'::jsonb) FROM (
            SELECT jsonb_build_object('tipo', k.tipo, 'id_usuario', k.id_usuario, 'id_colaborador', k.id_colaborador, 'nombre', empresa.f_beneficiario(k.id_usuario, k.id_colaborador),
                     'total', sum(k.monto), 'comisiones', jsonb_agg(jsonb_build_object('id', k.id_comision, 'concepto', k.concepto, 'base', k.base, 'tasa', k.tasa, 'monto', k.monto, 'fecha', k.fecha_creado) ORDER BY k.fecha_creado)) x
              FROM empresa.comisiones k WHERE k.estado = 'PENDIENTE' GROUP BY k.tipo, k.id_usuario, k.id_colaborador) s),
        'pagos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p.id_pago_comision, 'nombre', empresa.f_beneficiario(p.id_usuario, p.id_colaborador), 'tipo', p.tipo,
                         'monto', p.monto, 'fecha', p.fecha, 'cuenta', c.nombre, 'referencia', p.referencia) ORDER BY p.fecha DESC, p.id_pago_comision DESC), '[]'::jsonb)
                    FROM empresa.comision_pagos p JOIN contabilidad.cuentas c ON c.id_cuenta = p.id_cuenta),
        'tarifas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id_tarifa, 'tipo', t.tipo, 'id_usuario', t.id_usuario, 'id_colaborador', t.id_colaborador, 'nombre', empresa.f_beneficiario(t.id_usuario, t.id_colaborador), 'valor', t.valor)), '[]'::jsonb)
                      FROM empresa.comision_tarifas t),
        'operadores', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', u.id_usuario, 'nombre', u.nombres || ' ' || u.apellidos, 'descripcion', u.correo) ORDER BY u.nombres), '[]'::jsonb)
                         FROM workflow.wf_usuario u WHERE EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario pu WHERE pu.id_usuario = u.id_usuario AND pu.perfil = 'OPERADOR_TRANSCRIPCION')),
        'comercializadores', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_colaborador, 'nombre', c.nombres || ' ' || c.apellidos, 'descripcion', c.correo) ORDER BY c.nombres), '[]'::jsonb)
                                FROM empresa.colaboradores c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
                               WHERE t.codigo = 'COMERCIALIZADOR' AND c.estado = 'ACEPTADO'),
        'clientes', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', s.id_suscripcion, 'nombre', (SELECT string_agg(pa.nombre, ', ' ORDER BY pa.nombre) FROM parroquia.parroquias pa WHERE pa.id_suscripcion = s.id_suscripcion),
                                     'id_comercializador', s.id_comercializador, 'comercializador', empresa.f_beneficiario(NULL, s.id_comercializador)) ORDER BY s.id_suscripcion), '[]'::jsonb)
                       FROM empresa.suscripciones s WHERE s.estado <> 'CANCELADA'
                        AND EXISTS (SELECT 1 FROM parroquia.parroquias pa WHERE pa.id_suscripcion = s.id_suscripcion AND pa.tipo <> 'EMPRESA')),
        'cuentas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cuenta, 'nombre', c.nombre) ORDER BY c.nombre), '[]'::jsonb)
                      FROM contabilidad.cuentas c WHERE c.id_parroquia = parroquia.f_lugar_empresa() AND c.estado = 'ACTIVA'));
    END $$;

    CREATE PROCEDURE empresa.p_gestion_comisiones(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_ids integer[];
      v_total numeric;
      v_pago integer;
      v_fecha date;
      v_tipo text;
      v_usuario integer;
      v_colab integer;
      v_valor numeric;
    BEGIN
      IF NOT ${PUEDE} THEN ${DENEGADO} END IF;
      IF v_tr = 'PAGAR_COMISIONES' THEN
        SELECT array_agg(x::integer) INTO v_ids FROM jsonb_array_elements_text(COALESCE(j -> 'ids', '[]')) x WHERE x ~ '^[0-9]+$';
        IF v_ids IS NULL THEN notificacion := 'Elija las comisiones a pagar'; RETURN; END IF;
        -- Todas pendientes y del mismo colaborador.
        SELECT min(tipo), min(id_usuario), min(id_colaborador), sum(monto) INTO v_tipo, v_usuario, v_colab, v_total FROM empresa.comisiones
         WHERE id_comision = ANY (v_ids) AND estado = 'PENDIENTE';
        IF (SELECT count(*) FROM empresa.comisiones WHERE id_comision = ANY (v_ids) AND estado = 'PENDIENTE') <> cardinality(v_ids)
           OR (SELECT count(DISTINCT (tipo, COALESCE(id_usuario, 0), COALESCE(id_colaborador, 0))) FROM empresa.comisiones WHERE id_comision = ANY (v_ids)) <> 1 THEN
          notificacion := 'Elija comisiones pendientes de un mismo colaborador'; RETURN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM contabilidad.cuentas WHERE id_cuenta = NULLIF(j ->> 'id_cuenta', '')::integer AND id_parroquia = parroquia.f_lugar_empresa() AND estado = 'ACTIVA') THEN
          notificacion := 'Elija la cuenta de la que sale el pago'; RETURN;
        END IF;
        IF COALESCE(j ->> 'fecha', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN notificacion := 'Indique la fecha del pago'; RETURN; END IF;
        v_fecha := (j ->> 'fecha')::date;
        IF v_fecha > contabilidad.f_hoy() THEN notificacion := 'La fecha no puede ser posterior a hoy'; RETURN; END IF;
        IF contabilidad.f_cerrado(parroquia.f_lugar_empresa(), v_fecha) THEN notificacion := 'Ese mes está cerrado'; RETURN; END IF;
        INSERT INTO empresa.comision_pagos (tipo, id_usuario, id_colaborador, monto, id_cuenta, fecha, referencia, id_creado_por)
        VALUES (v_tipo, v_usuario, v_colab, v_total, (j ->> 'id_cuenta')::integer, v_fecha, NULLIF(left(btrim(j ->> 'referencia'), 80), ''), workflow.f_ctx_usuario())
        RETURNING id_pago_comision INTO v_pago;
        UPDATE empresa.comisiones SET estado = 'PAGADA', id_pago_comision = v_pago, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_comision = ANY (v_ids);
        PERFORM contabilidad.f_mov_auto(parroquia.f_lugar_empresa(), 'COMISION', v_pago, 'GASTO', 'COMISIONES', (j ->> 'id_cuenta')::integer, v_fecha, v_total,
          parametricas.f_clasificador_id('MEDIO_PAGO', 'TRANSFERENCIA'), NULLIF(left(btrim(j ->> 'referencia'), 80), ''),
          left(format('Comisiones de %s (%s)', empresa.f_beneficiario(v_usuario, v_colab), CASE v_tipo WHEN 'TRANSCRIPCION' THEN 'transcripción' ELSE 'comercial' END), 300));
        datoadicional := v_pago; correcto := true; codigoresultado := 200; notificacion := format('Pago de Bs %s registrado como gasto', to_char(v_total, 'FM999G999G990D00')); RETURN;
      END IF;

      IF v_tr = 'ANULAR_COMISION' THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) NOT BETWEEN 5 AND 300 THEN notificacion := 'Indique el motivo (de 5 a 300 caracteres)'; RETURN; END IF;
        UPDATE empresa.comisiones SET estado = 'ANULADA', motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_comision = NULLIF(j ->> 'id', '')::integer AND estado = 'PENDIENTE' RETURNING id_comision INTO datoadicional;
        IF datoadicional IS NULL THEN notificacion := 'Sólo se anula una comisión pendiente'; RETURN; END IF;
        correcto := true; codigoresultado := 200; notificacion := 'Comisión anulada'; RETURN;
      END IF;

      IF v_tr = 'ASIGNAR_COMERCIALIZADOR' THEN
        IF NULLIF(j ->> 'id_comercializador', '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM empresa.colaboradores c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
                                                                               WHERE c.id_colaborador = (j ->> 'id_comercializador')::integer AND t.codigo = 'COMERCIALIZADOR' AND c.estado = 'ACEPTADO') THEN
          notificacion := 'Elija un comercializador aceptado'; RETURN;
        END IF;
        UPDATE empresa.suscripciones SET id_comercializador = NULLIF(j ->> 'id_comercializador', '')::integer, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_suscripcion = NULLIF(j ->> 'id_suscripcion', '')::integer AND id_suscripcion <> (SELECT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = parroquia.f_lugar_empresa())
        RETURNING id_suscripcion INTO datoadicional;
        IF datoadicional IS NULL THEN notificacion := 'Elija la parroquia o el movimiento'; RETURN; END IF;
        correcto := true; codigoresultado := 200; notificacion := 'Comercializador guardado: cuenta para los pagos que se confirmen desde ahora'; RETURN;
      END IF;

      IF v_tr IN ('GUARDAR_TARIFA', 'QUITAR_TARIFA') THEN
        v_tipo := j ->> 'tipo';
        IF v_tipo NOT IN ('TRANSCRIPCION', 'COMERCIAL') THEN notificacion := 'Elija el tipo de comisión'; RETURN; END IF;
        v_usuario := CASE WHEN v_tipo = 'TRANSCRIPCION' THEN NULLIF(j ->> 'id_usuario', '')::integer END;
        v_colab := CASE WHEN v_tipo = 'COMERCIAL' THEN NULLIF(j ->> 'id_colaborador', '')::integer END;
        IF v_usuario IS NULL AND v_colab IS NULL THEN notificacion := 'Elija al colaborador'; RETURN; END IF;
        IF v_tr = 'QUITAR_TARIFA' THEN
          DELETE FROM empresa.comision_tarifas WHERE tipo = v_tipo AND id_usuario IS NOT DISTINCT FROM v_usuario AND id_colaborador IS NOT DISTINCT FROM v_colab;
          correcto := true; codigoresultado := 200; notificacion := 'Vuelve a la comisión general'; RETURN;
        END IF;
        IF COALESCE(j ->> 'valor', '') !~ '^[0-9]{1,7}([.][0-9]{1,2})?$' OR (v_tipo = 'COMERCIAL' AND (j ->> 'valor')::numeric > 100) THEN
          notificacion := CASE WHEN v_tipo = 'COMERCIAL' THEN 'El porcentaje va de 0 a 100' ELSE 'Indique el monto por partida' END; RETURN;
        END IF;
        v_valor := (j ->> 'valor')::numeric;
        INSERT INTO empresa.comision_tarifas (tipo, id_usuario, id_colaborador, valor) VALUES (v_tipo, v_usuario, v_colab, v_valor)
        ON CONFLICT (tipo, COALESCE(id_usuario, 0), COALESCE(id_colaborador, 0)) DO UPDATE SET valor = EXCLUDED.valor
        RETURNING id_tarifa INTO datoadicional;
        correcto := true; codigoresultado := 200; notificacion := 'Comisión propia guardada: rige para lo que se genere desde ahora'; RETURN;
      END IF;
      ${DENEGADO}
    END $procedure$;

    -- ---------------------------------------------------------------- gastos programados
    CREATE TABLE empresa.gastos_programados (
      id_gasto integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      nombre varchar(120) NOT NULL,
      id_categoria integer NOT NULL REFERENCES contabilidad.categorias (id_categoria),
      monto numeric(12, 2) NOT NULL CHECK (monto > 0),
      frecuencia varchar(12) NOT NULL CHECK (frecuencia IN (${FRECUENCIAS.map(([c]) => `'${c}'`).join(', ')})),
      proximo date NOT NULL,
      id_cuenta integer REFERENCES contabilidad.cuentas (id_cuenta),
      notas varchar(300),
      estado varchar(10) NOT NULL DEFAULT 'ACTIVO' CHECK (estado IN ('ACTIVO', 'INACTIVO')),
      avisado_para date,
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz
    );
    CREATE TABLE empresa.gasto_programado_pagos (
      id_pago_gasto integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      id_gasto integer NOT NULL REFERENCES empresa.gastos_programados (id_gasto),
      vencimiento date NOT NULL,
      monto numeric(12, 2) NOT NULL,
      fecha date NOT NULL,
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now()
    );
    REVOKE ALL ON empresa.gastos_programados, empresa.gasto_programado_pagos FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON empresa.gastos_programados FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_gasto');
    INSERT INTO workflow.wf_auditoria_tablas (esquema, tabla, modulo, descripcion) VALUES ('empresa', 'gastos_programados', 'Empresa', 'Gastos programados');

    CREATE FUNCTION empresa.f_meses_frecuencia(p_frecuencia varchar) RETURNS integer
    LANGUAGE sql IMMUTABLE AS $$ SELECT CASE p_frecuencia ${FRECUENCIAS.map(([c, , m]) => `WHEN '${c}' THEN ${m}`).join(' ')} END $$;

    CREATE FUNCTION empresa.f_contar_gastos_por_vencer() RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*)::integer FROM empresa.gastos_programados
       WHERE estado = 'ACTIVO' AND proximo <= contabilidad.f_hoy() + empresa.f_config_entero('GASTO_PROGRAMADO_DIAS_AVISO', 7)
    $$;

    CREATE FUNCTION empresa.f_gastos_programados() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF NOT ${PUEDE} THEN ${NEGAR} END IF;
      RETURN jsonb_build_object(
        'hoy', contabilidad.f_hoy(), 'hasta', contabilidad.f_hoy() + interval '2 years', 'dias_aviso', empresa.f_config_entero('GASTO_PROGRAMADO_DIAS_AVISO', 7),
        'frecuencias', '${JSON.stringify(FRECUENCIAS.map(([id, nombre]) => ({ id, nombre })))}'::jsonb,
        'costo_mensual', (SELECT COALESCE(round(sum(g.monto / ${MESES}), 2), 0) FROM empresa.gastos_programados g WHERE g.estado = 'ACTIVO'),
        'gastos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.id_gasto, 'nombre', g.nombre, 'id_categoria', g.id_categoria, 'categoria', k.nombre, 'monto', g.monto,
                      'frecuencia', g.frecuencia, 'proximo', g.proximo, 'dias', g.proximo - contabilidad.f_hoy(), 'id_cuenta', g.id_cuenta, 'notas', g.notas, 'estado', g.estado,
                      'mensual', round(g.monto / ${MESES}, 2),
                      'ultimo_pago', (SELECT max(p.fecha) FROM empresa.gasto_programado_pagos p WHERE p.id_gasto = g.id_gasto)) ORDER BY g.estado, g.proximo), '[]'::jsonb)
                     FROM empresa.gastos_programados g JOIN contabilidad.categorias k ON k.id_categoria = g.id_categoria),
        'categorias', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', k.id_categoria, 'nombre', k.nombre) ORDER BY k.nombre), '[]'::jsonb)
                         FROM contabilidad.categorias k WHERE k.id_parroquia = parroquia.f_lugar_empresa() AND k.tipo = 'GASTO' AND k.estado = 'ACTIVA'),
        'cuentas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cuenta, 'nombre', c.nombre) ORDER BY c.nombre), '[]'::jsonb)
                      FROM contabilidad.cuentas c WHERE c.id_parroquia = parroquia.f_lugar_empresa() AND c.estado = 'ACTIVA'));
    END $$;

    CREATE PROCEDURE empresa.p_gestion_gasto_programado(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      g empresa.gastos_programados%ROWTYPE;
      v_proximo date;
      v_fecha date;
      v_monto numeric;
      v_pago integer;
      v_cuenta integer;
    BEGIN
      IF NOT ${PUEDE} OR v_tr NOT IN ('CREAR_GASTO_PROGRAMADO', 'EDITAR_GASTO_PROGRAMADO', 'PAGAR_GASTO_PROGRAMADO', 'INACTIVAR_GASTO_PROGRAMADO', 'ACTIVAR_GASTO_PROGRAMADO') THEN ${DENEGADO} END IF;
      SELECT * INTO g FROM empresa.gastos_programados WHERE id_gasto = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      IF (g.id_gasto IS NULL) <> (v_tr = 'CREAR_GASTO_PROGRAMADO') THEN ${DENEGADO} END IF;

      IF v_tr IN ('CREAR_GASTO_PROGRAMADO', 'EDITAR_GASTO_PROGRAMADO') THEN
        IF length(btrim(COALESCE(j ->> 'nombre', ''))) NOT BETWEEN 3 AND 120 THEN notificacion := 'Indique el nombre, por ejemplo Hosting del servidor'; RETURN; END IF;
        IF NOT EXISTS (SELECT 1 FROM contabilidad.categorias WHERE id_categoria = NULLIF(j ->> 'id_categoria', '')::integer AND id_parroquia = parroquia.f_lugar_empresa() AND tipo = 'GASTO') THEN
          notificacion := 'Elija la categoría'; RETURN;
        END IF;
        IF COALESCE(j ->> 'monto', '') !~ '^[0-9]{1,9}([.][0-9]{1,2})?$' OR (j ->> 'monto')::numeric <= 0 THEN notificacion := 'Indique el monto'; RETURN; END IF;
        IF empresa.f_meses_frecuencia(j ->> 'frecuencia') IS NULL THEN notificacion := 'Elija la frecuencia'; RETURN; END IF;
        IF COALESCE(j ->> 'proximo', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN notificacion := 'Indique el próximo vencimiento'; RETURN; END IF;
        v_proximo := (j ->> 'proximo')::date;
        IF v_proximo < contabilidad.f_hoy() OR v_proximo > contabilidad.f_hoy() + interval '2 years' THEN notificacion := 'El próximo vencimiento va de hoy a dos años'; RETURN; END IF;
        IF NULLIF(j ->> 'id_cuenta', '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM contabilidad.cuentas WHERE id_cuenta = (j ->> 'id_cuenta')::integer AND id_parroquia = parroquia.f_lugar_empresa()) THEN
          notificacion := 'Elija una cuenta de la empresa'; RETURN;
        END IF;
        IF g.id_gasto IS NULL THEN
          INSERT INTO empresa.gastos_programados (nombre, id_categoria, monto, frecuencia, proximo, id_cuenta, notas, id_creado_por)
          VALUES (btrim(j ->> 'nombre'), (j ->> 'id_categoria')::integer, (j ->> 'monto')::numeric, j ->> 'frecuencia', v_proximo, NULLIF(j ->> 'id_cuenta', '')::integer,
                  NULLIF(left(btrim(j ->> 'notas'), 300), ''), workflow.f_ctx_usuario())
          RETURNING id_gasto INTO datoadicional;
          notificacion := 'Gasto programado';
        ELSE
          UPDATE empresa.gastos_programados SET nombre = btrim(j ->> 'nombre'), id_categoria = (j ->> 'id_categoria')::integer, monto = (j ->> 'monto')::numeric,
                 frecuencia = j ->> 'frecuencia', proximo = v_proximo, id_cuenta = NULLIF(j ->> 'id_cuenta', '')::integer, notas = NULLIF(left(btrim(j ->> 'notas'), 300), ''),
                 avisado_para = CASE WHEN v_proximo = g.proximo THEN g.avisado_para END, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
           WHERE id_gasto = g.id_gasto;
          datoadicional := g.id_gasto; notificacion := 'Gasto actualizado';
        END IF;
        correcto := true; codigoresultado := 200; RETURN;
      END IF;

      IF v_tr IN ('INACTIVAR_GASTO_PROGRAMADO', 'ACTIVAR_GASTO_PROGRAMADO') THEN
        UPDATE empresa.gastos_programados SET estado = CASE v_tr WHEN 'INACTIVAR_GASTO_PROGRAMADO' THEN 'INACTIVO' ELSE 'ACTIVO' END,
               id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_gasto = g.id_gasto;
        datoadicional := g.id_gasto; correcto := true; codigoresultado := 200;
        notificacion := CASE v_tr WHEN 'INACTIVAR_GASTO_PROGRAMADO' THEN 'Ya no se recuerda' ELSE 'Se vuelve a recordar' END; RETURN;
      END IF;

      -- Pagar: registra el gasto y pasa al siguiente vencimiento.
      IF g.estado <> 'ACTIVO' THEN notificacion := 'Actívelo para registrar el pago'; RETURN; END IF;
      IF COALESCE(j ->> 'fecha', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN notificacion := 'Indique la fecha del pago'; RETURN; END IF;
      v_fecha := (j ->> 'fecha')::date;
      IF v_fecha > contabilidad.f_hoy() THEN notificacion := 'La fecha no puede ser posterior a hoy'; RETURN; END IF;
      IF contabilidad.f_cerrado(parroquia.f_lugar_empresa(), v_fecha) THEN notificacion := 'Ese mes está cerrado'; RETURN; END IF;
      v_monto := CASE WHEN COALESCE(j ->> 'monto', '') ~ '^[0-9]{1,9}([.][0-9]{1,2})?$' THEN (j ->> 'monto')::numeric ELSE g.monto END;
      IF v_monto <= 0 THEN notificacion := 'Indique el monto pagado'; RETURN; END IF;
      v_cuenta := COALESCE(NULLIF(j ->> 'id_cuenta', '')::integer, g.id_cuenta);
      IF NOT EXISTS (SELECT 1 FROM contabilidad.cuentas WHERE id_cuenta = v_cuenta AND id_parroquia = parroquia.f_lugar_empresa() AND estado = 'ACTIVA') THEN
        notificacion := 'Elija la cuenta de la que sale el pago'; RETURN;
      END IF;
      INSERT INTO empresa.gasto_programado_pagos (id_gasto, vencimiento, monto, fecha, id_creado_por) VALUES (g.id_gasto, g.proximo, v_monto, v_fecha, workflow.f_ctx_usuario())
      RETURNING id_pago_gasto INTO v_pago;
      PERFORM contabilidad.f_mov_auto(parroquia.f_lugar_empresa(), 'GASTO_PROG', v_pago, 'GASTO', (SELECT codigo FROM contabilidad.categorias WHERE id_categoria = g.id_categoria),
        v_cuenta, v_fecha, v_monto, parametricas.f_clasificador_id('MEDIO_PAGO', 'TRANSFERENCIA'), NULLIF(left(btrim(j ->> 'referencia'), 80), ''),
        left(format('%s (vencimiento %s)', g.nombre, to_char(g.proximo, 'DD/MM/YYYY')), 300));
      UPDATE empresa.gastos_programados SET proximo = (proximo + make_interval(months => empresa.f_meses_frecuencia(frecuencia)))::date, avisado_para = NULL,
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_gasto = g.id_gasto;
      datoadicional := v_pago; correcto := true; codigoresultado := 200; notificacion := 'Pago registrado como gasto; el próximo vencimiento ya está calculado';
    END $procedure$;

    -- Para la tarea diaria: gastos por vencer que todavía no se avisaron, y a quién.
    CREATE FUNCTION empresa.f_avisos_gastos_programados() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN EXISTS (SELECT 1 FROM empresa.gastos_programados g WHERE g.estado = 'ACTIVO' AND g.avisado_para IS DISTINCT FROM g.proximo
                                AND g.proximo <= contabilidad.f_hoy() + empresa.f_config_entero('GASTO_PROGRAMADO_DIAS_AVISO', 7))
        THEN jsonb_build_object(
          'gastos', (SELECT jsonb_agg(jsonb_build_object('id', g.id_gasto, 'nombre', g.nombre, 'monto', g.monto, 'proximo', g.proximo) ORDER BY g.proximo)
                       FROM empresa.gastos_programados g WHERE g.estado = 'ACTIVO' AND g.avisado_para IS DISTINCT FROM g.proximo
                        AND g.proximo <= contabilidad.f_hoy() + empresa.f_config_entero('GASTO_PROGRAMADO_DIAS_AVISO', 7)),
          'destinos', (SELECT COALESCE(jsonb_agg(DISTINCT jsonb_build_object('correo', u.correo, 'nombre', u.nombres)), '[]'::jsonb)
                         FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_usuario u ON u.id_usuario = pu.id_usuario
                        WHERE pu.perfil = 'CONTABILIDAD_EMPRESA' AND pu.id_parroquia = parroquia.f_lugar_empresa() AND pu.estado_wf = 'ACTIVO' AND u.estado_wf = 'ACTIVO')) END
    $$;
    CREATE FUNCTION empresa.f_marcar_avisos_gastos(p_ids integer[]) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$ UPDATE empresa.gastos_programados SET avisado_para = proximo WHERE id_gasto = ANY (p_ids) $$;

    -- Acceso directo en el inicio de la contabilidad de la empresa.
    WITH a AS (
      INSERT INTO workflow.wf_accesos_directos (modulo, titulo, descripcion, ruta, icono, funcion_contador, etiqueta_contador, orden)
      VALUES ('CONTABILIDAD', 'Gastos programados', 'Hosting, dominio, correo y otros gastos fijos', '/empresa-contable/programados', 'event_repeat',
              'empresa.f_contar_gastos_por_vencer', 'por vencer', 0)
      RETURNING id_acceso)
    INSERT INTO workflow.wf_roles_accesos (rol, id_acceso) SELECT 'CONTABILIDAD_EMPRESA', id_acceso FROM a;

    -- ---------------------------------------------------------------- sostenibilidad
    CREATE FUNCTION empresa.f_sostenibilidad() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_lugar integer := parroquia.f_lugar_empresa();
      v_meses jsonb;
      v_gasto_prom numeric;
      v_gasto_ref numeric;
      v_saldo numeric;
    BEGIN
      IF NOT ${PUEDE} THEN ${NEGAR} END IF;
      SELECT jsonb_agg(jsonb_build_object('mes', to_char(m, 'YYYY-MM'), 'ingresos', i, 'gastos', g, 'resultado', i - g) ORDER BY m) INTO v_meses FROM (
        SELECT m, COALESCE((SELECT sum(x.monto) FROM contabilidad.movimientos x WHERE x.id_parroquia = v_lugar AND x.estado = 'REGISTRADO' AND x.tipo = 'INGRESO'
                              AND date_trunc('month', x.fecha) = m), 0) i,
                  COALESCE((SELECT sum(x.monto) FROM contabilidad.movimientos x WHERE x.id_parroquia = v_lugar AND x.estado = 'REGISTRADO' AND x.tipo = 'GASTO'
                              AND date_trunc('month', x.fecha) = m), 0) g
          FROM generate_series(date_trunc('month', contabilidad.f_hoy()) - interval '11 months', date_trunc('month', contabilidad.f_hoy()), interval '1 month') m) s;
      SELECT avg((x ->> 'gastos')::numeric) INTO v_gasto_prom FROM jsonb_array_elements(v_meses) x WHERE (x ->> 'mes') < to_char(contabilidad.f_hoy(), 'YYYY-MM');
      -- Lo que cuesta un mes: el mayor entre el promedio de los meses cerrados y los gastos programados llevados a un mes.
      v_gasto_ref := GREATEST(COALESCE(v_gasto_prom, 0), (SELECT COALESCE(sum(g.monto / ${MESES}), 0) FROM empresa.gastos_programados g WHERE g.estado = 'ACTIVO'));
      SELECT COALESCE(sum(contabilidad.f_saldo(c.id_cuenta)), 0) INTO v_saldo FROM contabilidad.cuentas c WHERE c.id_parroquia = v_lugar AND c.estado = 'ACTIVA';
      RETURN jsonb_build_object(
        'meses', v_meses,
        'saldo', v_saldo,
        'gasto_promedio', round(COALESCE(v_gasto_prom, 0), 2),
        'gasto_referencia', round(v_gasto_ref, 2),
        'meses_cubiertos', CASE WHEN v_gasto_ref > 0 THEN round(v_saldo / v_gasto_ref, 1) END,
        'costo_fijo_mensual', (SELECT COALESCE(round(sum(g.monto / ${MESES}), 2), 0) FROM empresa.gastos_programados g WHERE g.estado = 'ACTIVO'),
        'ingreso_mensual_suscripciones', (SELECT COALESCE(sum(s.monto_mensual), 0) FROM empresa.suscripciones s WHERE s.estado = 'VIGENTE'
                                            AND (empresa.f_situacion(s.id_suscripcion) ->> 'estado') IN ('AL_DIA', 'POR_VENCER', 'EN_GRACIA')),
        'comisiones_pendientes', (SELECT COALESCE(sum(monto), 0) FROM empresa.comisiones WHERE estado = 'PENDIENTE'),
        'por_categoria', (SELECT COALESCE(jsonb_agg(jsonb_build_object('tipo', t, 'categoria', n, 'monto', s) ORDER BY t DESC, s DESC), '[]'::jsonb) FROM (
            SELECT x.tipo t, k.nombre n, sum(x.monto) s FROM contabilidad.movimientos x JOIN contabilidad.categorias k ON k.id_categoria = x.id_categoria
             WHERE x.id_parroquia = v_lugar AND x.estado = 'REGISTRADO' AND x.tipo IN ('INGRESO', 'GASTO') AND x.fecha >= date_trunc('month', contabilidad.f_hoy()) - interval '11 months'
             GROUP BY x.tipo, k.nombre) c));
    END $$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DROP FUNCTION empresa.f_sostenibilidad();
    DELETE FROM workflow.wf_roles_accesos WHERE id_acceso IN (SELECT id_acceso FROM workflow.wf_accesos_directos WHERE ruta = '/empresa-contable/programados');
    DELETE FROM workflow.wf_accesos_directos WHERE ruta = '/empresa-contable/programados';
    DROP FUNCTION empresa.f_marcar_avisos_gastos(integer[]);
    DROP FUNCTION empresa.f_avisos_gastos_programados();
    DROP PROCEDURE empresa.p_gestion_gasto_programado(text, boolean, text, integer, integer);
    DROP FUNCTION empresa.f_gastos_programados();
    DROP FUNCTION empresa.f_contar_gastos_por_vencer();
    DROP FUNCTION empresa.f_meses_frecuencia(varchar);
    DELETE FROM contabilidad.movimientos WHERE origen IN ('GASTO_PROG', 'COMISION');
    ALTER TABLE contabilidad.movimientos DROP CONSTRAINT movimientos_origen_check, ADD CONSTRAINT movimientos_origen_check CHECK (origen IN ('MANUAL', 'COBRO', 'COLECTA', 'PAGO_CLERO', 'AJUSTE', 'ARQUEO', 'ENTREGA_ARQ', 'MEJORA', 'PLANILLA', 'PERSONAL', 'TICKET', 'VIAJE', 'SUSCRIPCION', 'SERV_EXTRA', 'SERV_VIAJE', 'DEVOLUCION'));
    DROP TABLE empresa.gasto_programado_pagos;
    DROP TABLE empresa.gastos_programados;
    DROP PROCEDURE empresa.p_gestion_comisiones(text, boolean, text, integer, integer);
    DROP FUNCTION empresa.f_comisiones_panel();
    DROP FUNCTION empresa.f_beneficiario(integer, integer);
    DROP TRIGGER tg_comisiones ON empresa.cargos_extra;
    DROP TRIGGER tg_comisiones ON empresa.pagos;
    DROP TRIGGER tg_comisiones ON peregrinaciones.cargos;
    DROP FUNCTION empresa.tg_comisiones();
    DROP FUNCTION empresa.f_comision_comercial(integer, varchar, integer, numeric, date, text);
    DROP FUNCTION empresa.f_comisiones_trabajo(integer);
    DROP FUNCTION empresa.f_tasa_comision(varchar, integer, integer);
    DELETE FROM workflow.wf_auditoria_tablas WHERE esquema = 'empresa' AND tabla IN ('comisiones', 'gastos_programados');
    DROP TABLE empresa.comisiones;
    DROP TABLE empresa.comision_pagos;
    DROP TABLE empresa.comision_tarifas;
    ALTER TABLE empresa.suscripciones DROP COLUMN id_comercializador;
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu IN (113, 114, 115, 116);
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (113, 114, 115, 116);
    DELETE FROM workflow.wf_perfiles_roles WHERE rol = 'CONTABILIDAD_EMPRESA';
    DELETE FROM workflow.wf_roles WHERE rol = 'CONTABILIDAD_EMPRESA';
    DROP FUNCTION empresa.f_config_decimal(varchar, numeric);
    DELETE FROM parametricas.par_configuracion WHERE clave IN ('COMISION_TRANSCRIPCION_PARTIDA', 'COMISION_COMERCIAL_PORCENTAJE', 'COMISION_COMERCIAL_MESES', 'GASTO_PROGRAMADO_DIAS_AVISO');
  `);
};
