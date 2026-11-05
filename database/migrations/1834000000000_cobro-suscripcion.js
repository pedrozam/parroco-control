// Fase 8 (2/3): cobro de la suscripción, facturas y contratos.
//
// Pago: el párroco paga a una cuenta de la empresa (con su QR) y sube el comprobante; la empresa lo confirma o lo
// rechaza con motivo. También puede registrar un pago directamente. Se paga por meses (1 a 12), por año (con los meses
// sin costo del plan) o, si la empresa lo habilita, el año en 3 cuotas sin recargo redondeadas a bolivianos (333, 333 y
// 334 para Bs 1000); cada cuota cubre 4 meses. El período pagado sigue sin cortes desde el vencimiento; si la
// suscripción ya estaba en sólo consulta, corre desde que se confirma el pago.
//
// Contrato: la empresa redacta versiones con variables y publica una. El párroco genera el suyo, lo imprime, lo firma y
// sube el escaneo; sin contrato firmado no se puede pagar. La empresa puede anularlo para que se genere de nuevo.
//
// Factura: la empresa la emite en el SIAT, sube el PDF (y si quiere el XML) de un pago confirmado y el sistema la envía
// por correo al párroco, que también la descarga desde su suscripción.
//
// Recordatorios: correo al párroco cuando faltan los días de aviso, un día antes y al día siguiente de vencer.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, workflow, parametricas`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const AUD = `id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz`;
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;

let n = 0;
const parche = (firma, pares) => {
  const lit = (t) => { n += 1; return `$p${n}$${t}$p${n}$`; };
  const pasos = pares.map(([a, b]) => `
      IF position(${lit(a)} IN d) = 0 THEN RAISE EXCEPTION 'No se encontró el texto a cambiar en ${firma}: %', ${lit(a.slice(0, 80))}; END IF;
      d := replace(d, ${lit(a)}, ${lit(b)});`).join('');
  return `
    DO $parche$
    DECLARE d text := pg_get_functiondef('${firma}'::regprocedure);
    BEGIN${pasos}
      EXECUTE d;
    END $parche$;`;
};
const inverso = (pares) => pares.map(([a, b]) => [b, a]).reverse();

const BLOQUEO = 'empresa.f_bloqueo_escritura(character varying)';
const bloqueo = [[`p_procedimiento IN ('empresa.p_gestion_suscripcion', 'empresa.p_transcribir', 'parroquia.p_gestion_clave')`,
  `p_procedimiento IN ('empresa.p_gestion_suscripcion', 'empresa.p_gestion_pago', 'empresa.p_gestion_contrato', 'empresa.p_transcribir', 'parroquia.p_gestion_clave')`]];
const CONFIG = 'parametricas.p_gestion_configuracion(text,boolean,text,integer,integer)';
const config = [[`      IF v_fila.tipo = 'ENTERO' AND`,
  `      IF v_fila.tipo = 'BOOLEANO' AND COALESCE(j ->> 'valor', '') NOT IN ('true', 'false') THEN notificacion := 'Elija Sí o No'; RETURN; END IF;
      IF v_fila.tipo = 'TEXTO' AND length(btrim(COALESCE(j ->> 'valor', ''))) NOT BETWEEN 1 AND 500 THEN notificacion := 'Indique un texto de hasta 500 caracteres'; RETURN; END IF;
      IF v_fila.tipo = 'ENTERO' AND`]];
const PARCHES = [[BLOQUEO, bloqueo], [CONFIG, config]];

// tabla: [esquema.tabla, descripción, estados, transacciones [transacción, descripción, ícono, [[de, a]], roles]]
const E = 'EMPRESA_ADMIN';
const T = 'SUSCRIPCION_TITULAR';
const TABLAS = {
  CUENTAS_COBRO: ['cuentas_cobro', 'Cuentas de la empresa para cobrar', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVA', 'Activa', 'exito'], ['INACTIVA', 'Inactiva', 'neutro']], [
    ['CREAR_CUENTA_COBRO', 'Nueva cuenta', 'add', [['INICIAL', 'ACTIVA']], [E]],
    ['EDITAR_CUENTA_COBRO', 'Guardar cambios', 'edit', [['ACTIVA', 'ACTIVA'], ['INACTIVA', 'INACTIVA']], [E]],
    ['INHABILITAR_CUENTA_COBRO', 'Inhabilitar', 'block', [['ACTIVA', 'INACTIVA']], [E]],
    ['HABILITAR_CUENTA_COBRO', 'Habilitar', 'check_circle', [['INACTIVA', 'ACTIVA']], [E]],
  ]],
  PAGOS_SUSCRIPCION: ['pagos', 'Pagos de la suscripción', [['INICIAL', 'Inicio del registro', 'neutro'], ['ENVIADO', 'Por confirmar', 'alerta'], ['CONFIRMADO', 'Confirmado', 'exito'], ['RECHAZADO', 'Rechazado', 'peligro']], [
    ['ENVIAR_PAGO', 'Enviar comprobante', 'upload', [['INICIAL', 'ENVIADO']], [T]],
    ['REGISTRAR_PAGO', 'Registrar pago', 'payments', [['INICIAL', 'CONFIRMADO']], [E]],
    ['CONFIRMAR_PAGO', 'Confirmar', 'task_alt', [['ENVIADO', 'CONFIRMADO']], [E]],
    ['RECHAZAR_PAGO', 'Rechazar', 'cancel', [['ENVIADO', 'RECHAZADO']], [E]],
  ]],
  FACTURAS_SUSCRIPCION: ['facturas', 'Facturas del SIAT de los pagos', [['INICIAL', 'Inicio del registro', 'neutro'], ['EMITIDA', 'Emitida', 'exito'], ['ANULADA', 'Anulada', 'peligro']], [
    ['SUBIR_FACTURA', 'Subir factura', 'receipt_long', [['INICIAL', 'EMITIDA']], [E]],
    ['ANULAR_FACTURA', 'Anular', 'block', [['EMITIDA', 'ANULADA']], [E]],
  ]],
  CONTRATO_VERSIONES: ['contrato_versiones', 'Versiones del contrato de servicio', [['INICIAL', 'Inicio del registro', 'neutro'], ['BORRADOR', 'Borrador', 'alerta'], ['PUBLICADA', 'Publicada', 'exito'], ['RETIRADA', 'Retirada', 'neutro']], [
    ['CREAR_VERSION', 'Nueva versión', 'add', [['INICIAL', 'BORRADOR']], [E]],
    ['EDITAR_VERSION', 'Guardar', 'edit', [['BORRADOR', 'BORRADOR']], [E]],
    ['PUBLICAR_VERSION', 'Publicar', 'publish', [['BORRADOR', 'PUBLICADA']], [E]],
  ]],
  CONTRATOS: ['contratos', 'Contratos de cada suscripción', [['INICIAL', 'Inicio del registro', 'neutro'], ['GENERADO', 'Por firmar', 'alerta'], ['FIRMADO', 'Firmado', 'exito'], ['ANULADO', 'Anulado', 'peligro']], [
    ['GENERAR_CONTRATO', 'Generar contrato', 'description', [['INICIAL', 'GENERADO']], [E, T]],
    ['SUBIR_FIRMADO', 'Subir contrato firmado', 'upload_file', [['GENERADO', 'FIRMADO']], [E, T]],
    ['ANULAR_CONTRATO', 'Anular', 'block', [['GENERADO', 'ANULADO'], ['FIRMADO', 'ANULADO']], [E]],
  ]],
};

const flujo = () => Object.entries(TABLAS).map(([tabla, [nombre, desc, estados, trs]]) => `
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES (${q(tabla)}, 'EMPRESA', 'empresa', ${q(nombre)}, ${q(desc)});
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ${estados.map(([e, d, t], i) => `(${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i})`).join(', ')};
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ${trs.map(([t, d, i], k) => `(${q(tabla)}, ${q(t)}, ${q(d)}, ${q(i)}, ${k + 1})`).join(', ')};
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ${trs.flatMap(([t, , , pasos]) => pasos.map(([a, b]) => `(${q(tabla)}, ${q(a)}, ${q(t)}, ${q(b)})`)).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ${trs.flatMap(([t, , , , roles]) => roles.map((r) => `(${q(r)}, ${q(tabla)}, ${q(t)})`)).join(', ')};`).join('\n');

const CONTRATO = `# Contrato de prestación del servicio Párroco Control

Versión {{version}}. En la ciudad de La Paz, el {{fecha}}.

# Partes

{{empresa}}, con NIT {{empresa_nit}} y domicilio en {{empresa_domicilio}}, representada por {{empresa_representante}}, en adelante "la empresa"; y {{parroco}}, con correo {{parroco_correo}}, párroco titular de: {{parroquias}} ({{diocesis}}), en adelante "el suscriptor".

# Primera. Objeto

La empresa presta al suscriptor el uso del sistema Párroco Control en la nube para administrar sus parroquias: registro de feligreses, sacramentos y certificados, misas e intenciones, clero, cobros, contabilidad y reportes a la arquidiócesis, y los módulos adicionales que contrate.

# Segunda. Plan y precio

El plan contratado es: {{plan}}. El precio es de Bs {{monto_mensual}} por mes o de Bs {{monto_anual}} por año, que equivale a {{meses_anual}} meses. Lo que el suscriptor agregue al plan se habilita al instante y su precio se cobra desde el período siguiente.

# Tercera. Pago y vigencia

El suscriptor paga por adelantado a las cuentas que la empresa indica en el sistema y sube el comprobante, que la empresa confirma. Por cada pago la empresa emite la factura correspondiente. Al vencer el período pagado hay {{dias_gracia}} días de gracia; pasado ese plazo el sistema sólo permite consultar, sin registrar ni cambiar datos, hasta que se renueve el pago.

# Cuarta. Propiedad y confidencialidad de los datos

Los datos que registra el suscriptor pertenecen a sus parroquias. La empresa los guarda con los nombres y documentos de las personas cifrados con una clave propia de cada parroquia, no los usa para otro fin que prestar el servicio y no los entrega a terceros, salvo orden de autoridad competente. Las personas de la empresa que den soporte o transcripción mantendrán reserva sobre lo que vean.

# Quinta. Respaldos

La empresa realiza respaldos cifrados diarios de la base de datos y los conserva por un tiempo limitado para recuperar el servicio ante fallas.

# Sexta. Traslado del párroco

Si el suscriptor es trasladado, puede entregar cada parroquia a su sucesor desde el sistema; la parroquia pasa con todos sus datos cuando el sucesor la acepta. El tiempo pagado queda a favor del suscriptor para otra parroquia o, si lo pide, se le devuelve.

# Séptima. Término y entrega de datos

Cualquiera de las partes puede terminar este contrato avisando por escrito. Al terminar, la empresa entrega al suscriptor, a su pedido, los libros de sacramentos en Excel y los reportes de sus parroquias, y después elimina sus datos, salvo lo que la ley obligue a conservar.

# Octava. Cambios

La empresa puede actualizar este contrato publicando una versión nueva, que el suscriptor firma para los pagos siguientes. Las condiciones de lo ya pagado no cambian.

# Novena. Jurisdicción

Este contrato se rige por las leyes del Estado Plurinacional de Bolivia.`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ('SUSCRIPCION_CUOTAS', 'true', 'Permite pagar el año de suscripción en 3 cuotas mensuales', true, 'BOOLEANO', 'SISTEMA'),
      ('EMPRESA_RAZON_SOCIAL', 'Párroco Control', 'Razón social de la empresa, para el contrato', true, 'TEXTO', 'SISTEMA'),
      ('EMPRESA_NIT', '(completar)', 'NIT de la empresa, para el contrato', true, 'TEXTO', 'SISTEMA'),
      ('EMPRESA_REPRESENTANTE', '(completar)', 'Representante legal de la empresa, para el contrato', true, 'TEXTO', 'SISTEMA'),
      ('EMPRESA_DOMICILIO', '(completar)', 'Domicilio de la empresa, para el contrato', true, 'TEXTO', 'SISTEMA');

    -- ---------------------------------------------------------------- tablas
    CREATE TABLE empresa.cuentas_cobro (
      id_cuenta_cobro integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      banco varchar(80) NOT NULL,
      titular varchar(120) NOT NULL,
      numero varchar(40) NOT NULL,
      qr_archivo varchar(80),
      qr_tipo varchar(20),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );

    CREATE TABLE empresa.planes_cuotas (
      id_plan_cuotas integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_suscripcion integer NOT NULL REFERENCES empresa.suscripciones (id_suscripcion),
      montos numeric(10, 2)[] NOT NULL CHECK (array_length(montos, 1) = 3),
      estado varchar(20) NOT NULL CHECK (estado IN ('VIGENTE', 'COMPLETO')),
      ${AUD}
    );
    CREATE UNIQUE INDEX ux_planes_cuotas_vigente ON empresa.planes_cuotas (id_suscripcion) WHERE estado = 'VIGENTE';

    CREATE TABLE empresa.pagos (
      id_pago integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_suscripcion integer NOT NULL REFERENCES empresa.suscripciones (id_suscripcion),
      modalidad varchar(10) NOT NULL CHECK (modalidad IN ('MESES', 'ANUAL', 'CUOTA')),
      meses integer NOT NULL CHECK (meses BETWEEN 1 AND 12),
      monto numeric(10, 2) NOT NULL CHECK (monto >= 0),
      id_plan_cuotas integer REFERENCES empresa.planes_cuotas (id_plan_cuotas),
      cuota_nro integer CHECK (cuota_nro BETWEEN 1 AND 3),
      id_cuenta_cobro integer REFERENCES empresa.cuentas_cobro (id_cuenta_cobro),
      referencia varchar(60),
      comprobante_archivo varchar(80),
      comprobante_tipo varchar(40),
      desde date,
      hasta date,
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      id_atendido_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_atencion timestamptz,
      ${AUD},
      CHECK ((modalidad = 'CUOTA') = (id_plan_cuotas IS NOT NULL AND cuota_nro IS NOT NULL))
    );
    CREATE INDEX ix_pagos_suscripcion ON empresa.pagos (id_suscripcion, fecha_creado DESC);
    CREATE UNIQUE INDEX ux_pagos_enviado ON empresa.pagos (id_suscripcion) WHERE estado = 'ENVIADO';

    CREATE TABLE empresa.facturas (
      id_factura integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_pago integer NOT NULL REFERENCES empresa.pagos (id_pago),
      numero varchar(30) NOT NULL,
      cuf varchar(100),
      pdf_archivo varchar(80) NOT NULL,
      xml_archivo varchar(80),
      enviada_en timestamptz,
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE UNIQUE INDEX ux_facturas_pago ON empresa.facturas (id_pago) WHERE estado = 'EMITIDA';

    CREATE TABLE empresa.contrato_versiones (
      id_version integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      version integer NOT NULL UNIQUE,
      titulo varchar(160) NOT NULL,
      texto text NOT NULL,
      publicada_en timestamptz,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE UNIQUE INDEX ux_contrato_publicado ON empresa.contrato_versiones ((true)) WHERE estado = 'PUBLICADA';

    CREATE TABLE empresa.contratos (
      id_contrato integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_suscripcion integer NOT NULL REFERENCES empresa.suscripciones (id_suscripcion),
      id_version integer NOT NULL REFERENCES empresa.contrato_versiones (id_version),
      titulo varchar(160) NOT NULL,
      texto text NOT NULL,
      firmado_archivo varchar(80),
      firmado_tipo varchar(40),
      fecha_firmado timestamptz,
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE UNIQUE INDEX ux_contratos_vigente ON empresa.contratos (id_suscripcion, id_version) WHERE estado <> 'ANULADO';

    CREATE TABLE empresa.recordatorios (
      id_suscripcion integer NOT NULL REFERENCES empresa.suscripciones (id_suscripcion),
      vence date NOT NULL,
      tipo varchar(20) NOT NULL,
      enviado_en timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (id_suscripcion, vence, tipo)
    );

    REVOKE ALL ON empresa.cuentas_cobro, empresa.planes_cuotas, empresa.pagos, empresa.facturas, empresa.contrato_versiones, empresa.contratos, empresa.recordatorios FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON empresa.pagos FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_pago');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON empresa.facturas FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_factura');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON empresa.contratos FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_contrato');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON empresa.contrato_versiones FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_version');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON empresa.cuentas_cobro FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_cuenta_cobro');

    INSERT INTO empresa.contrato_versiones (version, titulo, texto, estado, transaccion)
    VALUES (1, 'Contrato de prestación del servicio Párroco Control', ${q(CONTRATO)}, 'BORRADOR', 'CREAR_VERSION');

    -- ---------------------------------------------------------------- funciones de apoyo
    CREATE FUNCTION empresa.f_config_texto(p_clave varchar) RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT valor FROM parametricas.par_configuracion WHERE clave = p_clave $$;

    CREATE FUNCTION empresa.f_bs(p numeric) RETURNS text
    LANGUAGE sql IMMUTABLE AS $$
      SELECT replace(replace(replace(to_char(p, 'FM999,999,990.00'), ',', '_'), '.', ','), '_', '.')
    $$;

    -- Quien puede ver una suscripción: la empresa o su párroco titular desde una de sus parroquias.
    CREATE FUNCTION empresa.f_ve_suscripcion(p_susc integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN workflow.f_ctx_es_empresa() THEN workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')
                  ELSE workflow.f_tiene_rol('SUSCRIPCION_TITULAR') AND empresa.f_suscripcion_de(workflow.f_ctx_parroquia()) = p_susc END
    $$;

    CREATE FUNCTION empresa.f_cuotas_montos(p_total numeric) RETURNS numeric[]
    LANGUAGE sql IMMUTABLE AS $$ SELECT ARRAY[floor(p_total / 3), floor(p_total / 3), p_total - 2 * floor(p_total / 3)] $$;

    -- Lo que costaría un pago. Devuelve {error} si no corresponde.
    CREATE FUNCTION empresa.f_cotizar_pago(p_susc integer, p_modalidad varchar, p_meses integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      s empresa.suscripciones%ROWTYPE;
      v_anual integer;
      pc empresa.planes_cuotas%ROWTYPE;
      v_nro integer;
    BEGIN
      SELECT * INTO s FROM empresa.suscripciones WHERE id_suscripcion = p_susc;
      SELECT meses_pagados_anual INTO v_anual FROM empresa.plan_base;
      IF p_modalidad = 'MESES' THEN
        IF p_meses IS NULL OR p_meses NOT BETWEEN 1 AND 12 THEN RETURN jsonb_build_object('error', 'Elija de 1 a 12 meses'); END IF;
        RETURN jsonb_build_object('monto', s.monto_mensual * p_meses, 'meses', p_meses);
      ELSIF p_modalidad = 'ANUAL' THEN
        RETURN jsonb_build_object('monto', s.monto_mensual * v_anual, 'meses', 12);
      ELSIF p_modalidad = 'CUOTA' THEN
        SELECT * INTO pc FROM empresa.planes_cuotas WHERE id_suscripcion = p_susc AND estado = 'VIGENTE';
        IF pc.id_plan_cuotas IS NULL AND empresa.f_config_texto('SUSCRIPCION_CUOTAS') IS DISTINCT FROM 'true' THEN
          RETURN jsonb_build_object('error', 'El pago en cuotas no está habilitado');
        END IF;
        IF pc.id_plan_cuotas IS NULL THEN
          RETURN jsonb_build_object('monto', (empresa.f_cuotas_montos(s.monto_mensual * v_anual))[1], 'meses', 4, 'cuota_nro', 1, 'montos', to_jsonb(empresa.f_cuotas_montos(s.monto_mensual * v_anual)));
        END IF;
        SELECT count(*) + 1 INTO v_nro FROM empresa.pagos WHERE id_plan_cuotas = pc.id_plan_cuotas AND estado = 'CONFIRMADO';
        RETURN jsonb_build_object('monto', pc.montos[v_nro], 'meses', 4, 'cuota_nro', v_nro, 'montos', to_jsonb(pc.montos), 'id_plan_cuotas', pc.id_plan_cuotas);
      END IF;
      RETURN jsonb_build_object('error', 'Elija cómo quiere pagar');
    END $$;

    -- Desde cuándo corre lo que se paga: sin cortes desde el vencimiento; si ya estaba en sólo consulta, desde hoy.
    CREATE FUNCTION empresa.f_desde_pago(p_susc integer) RETURNS date
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE v jsonb := empresa.f_situacion(p_susc);
    BEGIN
      IF v ->> 'vence' IS NULL OR v ->> 'estado' IN ('SOLO_CONSULTA', 'SUSPENDIDA', 'CANCELADA') THEN RETURN current_date; END IF;
      RETURN (v ->> 'vence')::date + 1;
    END $$;

    CREATE FUNCTION empresa.f_aplicar_pago(p_pago integer) RETURNS date
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      p empresa.pagos%ROWTYPE;
      v_desde date;
      v_hasta date;
    BEGIN
      SELECT * INTO p FROM empresa.pagos WHERE id_pago = p_pago FOR UPDATE;
      v_desde := empresa.f_desde_pago(p.id_suscripcion);
      v_hasta := (v_desde + make_interval(months => p.meses) - interval '1 day')::date;
      UPDATE empresa.pagos SET desde = v_desde, hasta = v_hasta, estado = 'CONFIRMADO', id_atendido_por = workflow.f_ctx_usuario(), fecha_atencion = now() WHERE id_pago = p_pago;
      UPDATE empresa.suscripciones SET pagado_hasta = v_hasta WHERE id_suscripcion = p.id_suscripcion;
      IF p.cuota_nro = 3 THEN UPDATE empresa.planes_cuotas SET estado = 'COMPLETO' WHERE id_plan_cuotas = p.id_plan_cuotas; END IF;
      RETURN v_hasta;
    END $$;

    CREATE FUNCTION empresa.f_contrato_firmado(p_susc integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT EXISTS (SELECT 1 FROM empresa.contratos WHERE id_suscripcion = p_susc AND estado = 'FIRMADO') $$;

    -- Texto del contrato con los datos de la suscripción.
    CREATE FUNCTION empresa.f_texto_contrato(p_susc integer, p_texto text) RETURNS text
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      s empresa.suscripciones%ROWTYPE;
      v_meses text[] := ARRAY['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
      v_anual integer;
      v text := p_texto;
      x record;
    BEGIN
      SELECT * INTO s FROM empresa.suscripciones WHERE id_suscripcion = p_susc;
      SELECT meses_pagados_anual INTO v_anual FROM empresa.plan_base;
      FOR x IN
        SELECT * FROM (VALUES
          ('empresa', empresa.f_config_texto('EMPRESA_RAZON_SOCIAL')), ('empresa_nit', empresa.f_config_texto('EMPRESA_NIT')),
          ('empresa_representante', empresa.f_config_texto('EMPRESA_REPRESENTANTE')), ('empresa_domicilio', empresa.f_config_texto('EMPRESA_DOMICILIO')),
          ('parroco', (SELECT u.nombres || ' ' || u.apellidos FROM workflow.wf_usuario u WHERE u.id_usuario = s.id_titular)),
          ('parroco_correo', (SELECT u.correo FROM workflow.wf_usuario u WHERE u.id_usuario = s.id_titular)),
          ('parroquias', (SELECT string_agg(p.nombre, ', ' ORDER BY p.nombre) FROM parroquia.parroquias p WHERE p.id_suscripcion = s.id_suscripcion)),
          ('diocesis', (SELECT string_agg(DISTINCT e.nombre, ', ') FROM parroquia.parroquias p JOIN parametricas.par_eclesiastico e ON e.id_circunscripcion = p.id_circunscripcion WHERE p.id_suscripcion = s.id_suscripcion)),
          ('plan', format('%s parroquia(s), %s templo(s) o capilla(s), %s usuario(s)', s.cantidad_parroquias, s.cantidad_templos, s.cantidad_usuarios)
                   || COALESCE(', con ' || (SELECT string_agg(m.titulo, ', ' ORDER BY m.orden) FROM empresa.portal_modulos m WHERE m.id_portal_modulo = ANY (s.modulos)), '')),
          ('monto_mensual', empresa.f_bs(s.monto_mensual)), ('monto_anual', empresa.f_bs(s.monto_mensual * v_anual)), ('meses_anual', v_anual::text),
          ('dias_gracia', empresa.f_config_entero('SUSCRIPCION_DIAS_GRACIA', 5)::text),
          ('fecha', format('%s de %s de %s', extract(day FROM current_date), v_meses[extract(month FROM current_date)], extract(year FROM current_date))),
          ('version', (SELECT max(version)::text FROM empresa.contrato_versiones WHERE estado = 'PUBLICADA'))) AS t(clave, valor)
      LOOP
        v := replace(v, '{{' || x.clave || '}}', COALESCE(x.valor, '________'));
      END LOOP;
      RETURN v;
    END $$;

    -- ---------------------------------------------------------------- consultas
    CREATE FUNCTION empresa.f_pagos_json(p_susc integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'id', p.id_pago, 'modalidad', p.modalidad, 'meses', p.meses, 'cuota_nro', p.cuota_nro, 'monto', p.monto, 'desde', p.desde, 'hasta', p.hasta,
               'referencia', p.referencia, 'cuenta', c.banco, 'tiene_comprobante', p.comprobante_archivo IS NOT NULL, 'motivo', p.motivo, 'fecha', p.fecha_creado,
               'estado', p.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
               'factura', (SELECT jsonb_build_object('id', f.id_factura, 'numero', f.numero, 'cuf', f.cuf, 'tiene_xml', f.xml_archivo IS NOT NULL, 'enviada_en', f.enviada_en)
                             FROM empresa.facturas f WHERE f.id_pago = p.id_pago AND f.estado = 'EMITIDA'))
             ORDER BY p.fecha_creado DESC), '[]'::jsonb)
        FROM empresa.pagos p
        LEFT JOIN empresa.cuentas_cobro c ON c.id_cuenta_cobro = p.id_cuenta_cobro
        JOIN workflow.wf_estados e ON e.tabla = 'PAGOS_SUSCRIPCION' AND e.estado = p.estado
       WHERE p.id_suscripcion = p_susc
    $$;

    CREATE FUNCTION empresa.f_contratos_json(p_susc integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'id', k.id_contrato, 'version', v.version, 'titulo', k.titulo, 'fecha', k.fecha_creado, 'fecha_firmado', k.fecha_firmado, 'tiene_firmado', k.firmado_archivo IS NOT NULL,
               'motivo', k.motivo, 'estado', k.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
               'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CONTRATOS', k.estado) a))
             ORDER BY k.fecha_creado DESC), '[]'::jsonb)
        FROM empresa.contratos k
        JOIN empresa.contrato_versiones v ON v.id_version = k.id_version
        JOIN workflow.wf_estados e ON e.tabla = 'CONTRATOS' AND e.estado = k.estado
       WHERE k.id_suscripcion = p_susc
    $$;

    -- Todo lo necesario para pagar: cuentas, montos, cuotas, contrato y pagos anteriores.
    CREATE FUNCTION empresa.f_cobro(p_susc integer DEFAULT NULL) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_id integer := CASE WHEN workflow.f_ctx_es_empresa() THEN p_susc ELSE empresa.f_suscripcion_de(workflow.f_ctx_parroquia()) END;
      s empresa.suscripciones%ROWTYPE;
      v_anual integer;
      v_cuota jsonb;
    BEGIN
      IF v_id IS NULL OR NOT empresa.f_ve_suscripcion(v_id) THEN RETURN NULL; END IF;
      SELECT * INTO s FROM empresa.suscripciones WHERE id_suscripcion = v_id;
      SELECT meses_pagados_anual INTO v_anual FROM empresa.plan_base;
      v_cuota := empresa.f_cotizar_pago(v_id, 'CUOTA', NULL);
      RETURN jsonb_build_object(
        'id', s.id_suscripcion,
        'cuentas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cuenta_cobro, 'banco', c.banco, 'titular', c.titular, 'numero', c.numero, 'tiene_qr', c.qr_archivo IS NOT NULL) ORDER BY c.banco), '[]'::jsonb)
                      FROM empresa.cuentas_cobro c WHERE c.estado = 'ACTIVA'),
        'monto_mensual', s.monto_mensual, 'monto_anual', s.monto_mensual * v_anual, 'meses_anual', v_anual,
        'cuotas', CASE WHEN v_cuota ? 'error' THEN NULL ELSE v_cuota END,
        'desde', empresa.f_desde_pago(v_id),
        'pendiente', EXISTS (SELECT 1 FROM empresa.pagos WHERE id_suscripcion = v_id AND estado = 'ENVIADO'),
        'contrato_firmado', empresa.f_contrato_firmado(v_id),
        'contrato_publicado', EXISTS (SELECT 1 FROM empresa.contrato_versiones WHERE estado = 'PUBLICADA'),
        'contratos', empresa.f_contratos_json(v_id),
        'pagos', empresa.f_pagos_json(v_id),
        'puede_pagar', workflow.f_obtener_siguiente_estado('INICIAL', CASE WHEN workflow.f_ctx_es_empresa() THEN 'REGISTRAR_PAGO' ELSE 'ENVIAR_PAGO' END, 'PAGOS_SUSCRIPCION') IS NOT NULL,
        'puede_generar', workflow.f_obtener_siguiente_estado('INICIAL', 'GENERAR_CONTRATO', 'CONTRATOS') IS NOT NULL);
    END $$;

    CREATE FUNCTION empresa.f_listar_pagos()
    RETURNS TABLE (id integer, id_suscripcion integer, titular text, parroquias text, modalidad varchar, meses integer, cuota_nro integer, monto numeric, desde date, hasta date,
                   referencia varchar, cuenta varchar, tiene_comprobante boolean, motivo varchar, fecha timestamptz, estado varchar, estado_descripcion varchar, estado_tono varchar,
                   factura jsonb, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT p.id_pago, p.id_suscripcion, u.nombres || ' ' || u.apellidos,
             (SELECT string_agg(x.nombre, ', ' ORDER BY x.nombre) FROM parroquia.parroquias x WHERE x.id_suscripcion = p.id_suscripcion),
             p.modalidad, p.meses, p.cuota_nro, p.monto, p.desde, p.hasta, p.referencia, c.banco, p.comprobante_archivo IS NOT NULL, p.motivo, p.fecha_creado,
             p.estado, e.descripcion, e.tono,
             (SELECT jsonb_build_object('id', f.id_factura, 'numero', f.numero, 'cuf', f.cuf, 'tiene_xml', f.xml_archivo IS NOT NULL, 'enviada_en', f.enviada_en,
                                        'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('FACTURAS_SUSCRIPCION', f.estado) a))
                FROM empresa.facturas f WHERE f.id_pago = p.id_pago AND f.estado = 'EMITIDA'),
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('PAGOS_SUSCRIPCION', p.estado) a)
        FROM empresa.pagos p
        JOIN empresa.suscripciones s ON s.id_suscripcion = p.id_suscripcion
        JOIN workflow.wf_usuario u ON u.id_usuario = s.id_titular
        LEFT JOIN empresa.cuentas_cobro c ON c.id_cuenta_cobro = p.id_cuenta_cobro
        JOIN workflow.wf_estados e ON e.tabla = 'PAGOS_SUSCRIPCION' AND e.estado = p.estado
       WHERE workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')
       ORDER BY p.estado <> 'ENVIADO', (p.estado = 'CONFIRMADO' AND NOT EXISTS (SELECT 1 FROM empresa.facturas f WHERE f.id_pago = p.id_pago AND f.estado = 'EMITIDA')) DESC, p.fecha_creado DESC
       LIMIT 300
    $$;

    CREATE FUNCTION empresa.f_listar_cuentas_cobro()
    RETURNS TABLE (id integer, banco varchar, titular varchar, numero varchar, tiene_qr boolean, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.id_cuenta_cobro, c.banco, c.titular, c.numero, c.qr_archivo IS NOT NULL, c.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CUENTAS_COBRO', c.estado) a)
        FROM empresa.cuentas_cobro c JOIN workflow.wf_estados e ON e.tabla = 'CUENTAS_COBRO' AND e.estado = c.estado
       WHERE workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')
       ORDER BY c.estado, c.banco
    $$;

    CREATE FUNCTION empresa.f_contratos_admin() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'versiones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', v.id_version, 'version', v.version, 'titulo', v.titulo, 'texto', v.texto, 'publicada_en', v.publicada_en,
                         'estado', v.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
                         'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CONTRATO_VERSIONES', v.estado) a)) ORDER BY v.version DESC), '[]'::jsonb)
                        FROM empresa.contrato_versiones v JOIN workflow.wf_estados e ON e.tabla = 'CONTRATO_VERSIONES' AND e.estado = v.estado),
        'contratos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', k.id_contrato, 'id_suscripcion', k.id_suscripcion, 'titular', u.nombres || ' ' || u.apellidos, 'version', v.version,
                         'fecha', k.fecha_creado, 'fecha_firmado', k.fecha_firmado, 'tiene_firmado', k.firmado_archivo IS NOT NULL, 'motivo', k.motivo,
                         'estado', k.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
                         'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CONTRATOS', k.estado) a)) ORDER BY k.fecha_creado DESC), '[]'::jsonb)
                        FROM empresa.contratos k JOIN empresa.contrato_versiones v ON v.id_version = k.id_version
                        JOIN empresa.suscripciones s ON s.id_suscripcion = k.id_suscripcion JOIN workflow.wf_usuario u ON u.id_usuario = s.id_titular
                        JOIN workflow.wf_estados e ON e.tabla = 'CONTRATOS' AND e.estado = k.estado),
        'nueva', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CONTRATO_VERSIONES', 'INICIAL') a),
        'variables', jsonb_build_array('empresa', 'empresa_nit', 'empresa_representante', 'empresa_domicilio', 'parroco', 'parroco_correo', 'parroquias', 'diocesis', 'plan',
                                       'monto_mensual', 'monto_anual', 'meses_anual', 'dias_gracia', 'fecha', 'version'))
       WHERE workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')
    $$;

    -- Archivos: devuelven el nombre guardado sólo a quien puede verlo.
    CREATE FUNCTION empresa.f_archivo_pago(p_pago integer) RETURNS TABLE (archivo varchar, tipo varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT p.comprobante_archivo, p.comprobante_tipo FROM empresa.pagos p WHERE p.id_pago = p_pago AND p.comprobante_archivo IS NOT NULL AND empresa.f_ve_suscripcion(p.id_suscripcion)
    $$;
    CREATE FUNCTION empresa.f_archivo_factura(p_factura integer, p_xml boolean) RETURNS TABLE (archivo varchar, numero varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN p_xml THEN f.xml_archivo ELSE f.pdf_archivo END, f.numero FROM empresa.facturas f JOIN empresa.pagos p ON p.id_pago = f.id_pago
       WHERE f.id_factura = p_factura AND empresa.f_ve_suscripcion(p.id_suscripcion) AND (CASE WHEN p_xml THEN f.xml_archivo ELSE f.pdf_archivo END) IS NOT NULL
    $$;
    CREATE FUNCTION empresa.f_contrato(p_contrato integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('titulo', k.titulo, 'texto', k.texto, 'version', v.version, 'firmado_archivo', k.firmado_archivo, 'firmado_tipo', k.firmado_tipo,
                                'parroco', (SELECT u.nombres || ' ' || u.apellidos FROM workflow.wf_usuario u WHERE u.id_usuario = s.id_titular),
                                'empresa', empresa.f_config_texto('EMPRESA_RAZON_SOCIAL'), 'representante', empresa.f_config_texto('EMPRESA_REPRESENTANTE'))
        FROM empresa.contratos k JOIN empresa.contrato_versiones v ON v.id_version = k.id_version JOIN empresa.suscripciones s ON s.id_suscripcion = k.id_suscripcion
       WHERE k.id_contrato = p_contrato AND empresa.f_ve_suscripcion(k.id_suscripcion)
    $$;
    CREATE FUNCTION empresa.f_qr_cuenta(p_cuenta integer) RETURNS TABLE (archivo varchar, tipo varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT qr_archivo, qr_tipo FROM empresa.cuentas_cobro WHERE id_cuenta_cobro = p_cuenta AND qr_archivo IS NOT NULL $$;

    CREATE FUNCTION empresa.f_asociar_qr(p_cuenta integer, p_archivo varchar, p_tipo varchar) RETURNS varchar
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v_antes varchar;
    BEGIN
      IF NOT workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN') THEN RAISE EXCEPTION 'Sin permiso'; END IF;
      SELECT qr_archivo INTO v_antes FROM empresa.cuentas_cobro WHERE id_cuenta_cobro = p_cuenta FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'La cuenta no existe'; END IF;
      UPDATE empresa.cuentas_cobro SET qr_archivo = p_archivo, qr_tipo = p_tipo, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_cuenta_cobro = p_cuenta;
      RETURN v_antes;
    END $$;

    CREATE FUNCTION empresa.f_asociar_xml(p_factura integer, p_archivo varchar) RETURNS boolean
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      IF NOT workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN') THEN RETURN false; END IF;
      UPDATE empresa.facturas SET xml_archivo = p_archivo WHERE id_factura = p_factura AND estado = 'EMITIDA' AND xml_archivo IS NULL;
      RETURN FOUND;
    END $$;

    -- Datos para avisar por correo. La empresa marca la factura como enviada cuando el correo salió.
    CREATE FUNCTION empresa.f_aviso_pago(p_pago integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('correo', u.correo, 'nombre', u.nombres, 'titular', u.nombres || ' ' || u.apellidos, 'monto', p.monto, 'hasta', p.hasta, 'motivo', p.motivo, 'estado', p.estado,
                                'parroquias', (SELECT string_agg(x.nombre, ', ' ORDER BY x.nombre) FROM parroquia.parroquias x WHERE x.id_suscripcion = p.id_suscripcion))
        FROM empresa.pagos p JOIN empresa.suscripciones s ON s.id_suscripcion = p.id_suscripcion JOIN workflow.wf_usuario u ON u.id_usuario = s.id_titular
       WHERE p.id_pago = p_pago AND empresa.f_ve_suscripcion(p.id_suscripcion)
    $$;
    CREATE FUNCTION empresa.f_aviso_factura(p_factura integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('correo', u.correo, 'nombre', u.nombres, 'numero', f.numero, 'monto', p.monto, 'pdf', f.pdf_archivo, 'desde', p.desde, 'hasta', p.hasta)
        FROM empresa.facturas f JOIN empresa.pagos p ON p.id_pago = f.id_pago JOIN empresa.suscripciones s ON s.id_suscripcion = p.id_suscripcion
        JOIN workflow.wf_usuario u ON u.id_usuario = s.id_titular
       WHERE f.id_factura = p_factura AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')
    $$;
    CREATE FUNCTION empresa.f_factura_enviada(p_factura integer) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$
      UPDATE empresa.facturas SET enviada_en = now() WHERE id_factura = p_factura AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')
    $$;

    -- Recordatorios pendientes de hoy. Lo usa el proceso del servidor, sin usuario.
    CREATE FUNCTION empresa.f_recordatorios_pendientes()
    RETURNS TABLE (id_suscripcion integer, vence date, tipo text, correo varchar, nombre varchar, dias integer, gracia_hasta date, monto numeric)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT x.id_suscripcion, x.vence, x.tipo, u.correo, u.nombres, x.dias, x.gracia_hasta, s.monto_mensual
        FROM (SELECT s.id_suscripcion, (v ->> 'vence')::date vence, (v ->> 'dias')::integer dias, (v ->> 'gracia_hasta')::date gracia_hasta,
                     CASE WHEN (v ->> 'dias')::integer = empresa.f_config_entero('SUSCRIPCION_DIAS_AVISO', 7) THEN 'AVISO'
                          WHEN (v ->> 'dias')::integer = 1 THEN 'ULTIMO_DIA'
                          WHEN (v ->> 'dias')::integer = -1 THEN 'VENCIDA' END tipo
                FROM empresa.suscripciones s, LATERAL empresa.f_situacion(s.id_suscripcion) v
               WHERE s.estado = 'VIGENTE' AND v ->> 'vence' IS NOT NULL) x
        JOIN empresa.suscripciones s ON s.id_suscripcion = x.id_suscripcion
        JOIN workflow.wf_usuario u ON u.id_usuario = s.id_titular
       WHERE x.tipo IS NOT NULL AND EXISTS (SELECT 1 FROM parroquia.parroquias p WHERE p.id_suscripcion = s.id_suscripcion)
         AND NOT EXISTS (SELECT 1 FROM empresa.recordatorios r WHERE r.id_suscripcion = x.id_suscripcion AND r.vence = x.vence AND r.tipo = x.tipo)
    $$;
    CREATE FUNCTION empresa.f_marcar_recordatorio(p_susc integer, p_vence date, p_tipo varchar) RETURNS void
    LANGUAGE sql ${DEFINER} AS $$ INSERT INTO empresa.recordatorios (id_suscripcion, vence, tipo) VALUES (p_susc, p_vence, p_tipo) ON CONFLICT DO NOTHING $$;

    CREATE FUNCTION empresa.f_contar_pagos_por_confirmar() RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT count(*)::integer FROM empresa.pagos WHERE estado = 'ENVIADO' $$;

    -- ---------------------------------------------------------------- gestión
    CREATE PROCEDURE empresa.p_gestion_cuenta_cobro(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      c empresa.cuentas_cobro%ROWTYPE;
      v_sig varchar;
    BEGIN
      SELECT * INTO c FROM empresa.cuentas_cobro WHERE id_cuenta_cobro = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(c.estado, 'INICIAL'), v_tr, 'CUENTAS_COBRO');
      IF v_sig IS NULL OR (c.id_cuenta_cobro IS NULL AND v_tr <> 'CREAR_CUENTA_COBRO') THEN ${DENEGADO} END IF;
      IF v_tr IN ('CREAR_CUENTA_COBRO', 'EDITAR_CUENTA_COBRO') THEN
        IF length(btrim(COALESCE(j ->> 'banco', ''))) NOT BETWEEN 2 AND 80 THEN notificacion := 'Indique el banco'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'titular', ''))) NOT BETWEEN 3 AND 120 THEN notificacion := 'Indique el titular de la cuenta'; RETURN; END IF;
        IF COALESCE(btrim(j ->> 'numero'), '') !~ '^[0-9][0-9 -]{3,38}[0-9]$' THEN notificacion := 'Indique el número de cuenta (sólo dígitos, espacios o guiones)'; RETURN; END IF;
        IF c.id_cuenta_cobro IS NULL THEN
          INSERT INTO empresa.cuentas_cobro (banco, titular, numero, estado, transaccion, id_creado_por)
          VALUES (btrim(j ->> 'banco'), btrim(j ->> 'titular'), btrim(j ->> 'numero'), v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING id_cuenta_cobro INTO datoadicional;
        ELSE
          UPDATE empresa.cuentas_cobro SET banco = btrim(j ->> 'banco'), titular = btrim(j ->> 'titular'), numero = btrim(j ->> 'numero'), transaccion = v_tr,
                 id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_cuenta_cobro = c.id_cuenta_cobro;
          datoadicional := c.id_cuenta_cobro;
        END IF;
        correcto := true; codigoresultado := 200; notificacion := 'Cuenta guardada'; RETURN;
      END IF;
      UPDATE empresa.cuentas_cobro SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_cuenta_cobro = c.id_cuenta_cobro;
      datoadicional := c.id_cuenta_cobro; correcto := true; codigoresultado := 200; notificacion := 'Cuenta actualizada';
    END $procedure$;

    CREATE PROCEDURE empresa.p_gestion_pago(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_empresa boolean := workflow.f_ctx_es_empresa();
      p empresa.pagos%ROWTYPE;
      s empresa.suscripciones%ROWTYPE;
      v_sig varchar;
      v_cot jsonb;
      v_plan integer;
      v_cuenta integer := NULLIF(j ->> 'id_cuenta_cobro', '')::integer;
      v_hasta date;
    BEGIN
      SELECT * INTO p FROM empresa.pagos WHERE id_pago = NULLIF(j ->> 'id_pago', '')::integer FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(p.estado, 'INICIAL'), v_tr, 'PAGOS_SUSCRIPCION');
      IF v_sig IS NULL OR (p.id_pago IS NULL AND v_tr NOT IN ('ENVIAR_PAGO', 'REGISTRAR_PAGO')) THEN ${DENEGADO} END IF;

      IF v_tr IN ('ENVIAR_PAGO', 'REGISTRAR_PAGO') THEN
        SELECT * INTO s FROM empresa.suscripciones
         WHERE id_suscripcion = CASE WHEN v_empresa THEN NULLIF(j ->> 'id_suscripcion', '')::integer ELSE empresa.f_suscripcion_de(workflow.f_ctx_parroquia()) END FOR UPDATE;
        IF s.id_suscripcion IS NULL THEN notificacion := 'Elija la suscripción'; RETURN; END IF;
        IF s.estado = 'CANCELADA' THEN notificacion := 'La suscripción está cancelada'; RETURN; END IF;
        IF NOT empresa.f_contrato_firmado(s.id_suscripcion) THEN
          notificacion := CASE WHEN v_empresa THEN 'La suscripción todavía no tiene el contrato firmado' ELSE 'Antes de pagar, suba el contrato firmado' END; RETURN;
        END IF;
        IF EXISTS (SELECT 1 FROM empresa.pagos WHERE id_suscripcion = s.id_suscripcion AND estado = 'ENVIADO') THEN
          notificacion := 'Ya hay un comprobante por confirmar: espere a que la empresa lo revise'; RETURN;
        END IF;
        v_cot := empresa.f_cotizar_pago(s.id_suscripcion, j ->> 'modalidad', CASE WHEN COALESCE(j ->> 'meses', '') ~ '^[0-9]{1,2}$' THEN (j ->> 'meses')::integer END);
        IF v_cot ? 'error' THEN notificacion := v_cot ->> 'error'; RETURN; END IF;
        IF v_cuenta IS NOT NULL AND NOT EXISTS (SELECT 1 FROM empresa.cuentas_cobro WHERE id_cuenta_cobro = v_cuenta AND estado = 'ACTIVA') THEN notificacion := 'Elija la cuenta a la que pagó'; RETURN; END IF;
        IF NOT v_empresa AND v_cuenta IS NULL THEN notificacion := 'Elija la cuenta a la que pagó'; RETURN; END IF;
        IF length(COALESCE(j ->> 'referencia', '')) > 60 THEN notificacion := 'La referencia es demasiado larga'; RETURN; END IF;
        IF NOT v_empresa AND NULLIF(j ->> 'comprobante_archivo', '') IS NULL THEN notificacion := 'Suba el comprobante del pago'; RETURN; END IF;
        IF j ->> 'modalidad' = 'CUOTA' THEN
          v_plan := (v_cot ->> 'id_plan_cuotas')::integer;
          IF v_plan IS NULL THEN
            INSERT INTO empresa.planes_cuotas (id_suscripcion, montos, estado, id_creado_por)
            SELECT s.id_suscripcion, ARRAY(SELECT x::numeric FROM jsonb_array_elements_text(v_cot -> 'montos') x), 'VIGENTE', workflow.f_ctx_usuario()
            RETURNING id_plan_cuotas INTO v_plan;
          END IF;
        END IF;
        INSERT INTO empresa.pagos (id_suscripcion, modalidad, meses, monto, id_plan_cuotas, cuota_nro, id_cuenta_cobro, referencia, comprobante_archivo, comprobante_tipo, estado, transaccion, id_creado_por)
        VALUES (s.id_suscripcion, j ->> 'modalidad', (v_cot ->> 'meses')::integer, (v_cot ->> 'monto')::numeric, v_plan, (v_cot ->> 'cuota_nro')::integer, v_cuenta,
                NULLIF(btrim(j ->> 'referencia'), ''), NULLIF(j ->> 'comprobante_archivo', ''), NULLIF(j ->> 'comprobante_tipo', ''), v_sig, v_tr, workflow.f_ctx_usuario())
        RETURNING id_pago INTO datoadicional;
        correcto := true; codigoresultado := 200;
        IF v_sig = 'CONFIRMADO' THEN
          v_hasta := empresa.f_aplicar_pago(datoadicional);
          UPDATE empresa.pagos SET transaccion = v_tr WHERE id_pago = datoadicional;
          notificacion := format('Pago registrado: la suscripción queda vigente hasta el %s', to_char(v_hasta, 'DD/MM/YYYY'));
        ELSE
          notificacion := format('Comprobante enviado por Bs %s. Le avisaremos cuando la empresa confirme el pago', empresa.f_bs((v_cot ->> 'monto')::numeric));
        END IF;
        RETURN;
      END IF;

      IF v_tr = 'CONFIRMAR_PAGO' THEN
        v_hasta := empresa.f_aplicar_pago(p.id_pago);
        UPDATE empresa.pagos SET transaccion = v_tr WHERE id_pago = p.id_pago;
        datoadicional := p.id_pago; correcto := true; codigoresultado := 200;
        notificacion := format('Pago confirmado: la suscripción queda vigente hasta el %s', to_char(v_hasta, 'DD/MM/YYYY')); RETURN;
      END IF;

      IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
      UPDATE empresa.pagos SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'), id_atendido_por = workflow.f_ctx_usuario(), fecha_atencion = now() WHERE id_pago = p.id_pago;
      datoadicional := p.id_pago; correcto := true; codigoresultado := 200; notificacion := 'Pago rechazado';
    END $procedure$;

    CREATE PROCEDURE empresa.p_gestion_factura(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      f empresa.facturas%ROWTYPE;
      v_sig varchar;
    BEGIN
      SELECT * INTO f FROM empresa.facturas WHERE id_factura = NULLIF(j ->> 'id_factura', '')::integer FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(f.estado, 'INICIAL'), v_tr, 'FACTURAS_SUSCRIPCION');
      IF v_sig IS NULL OR (f.id_factura IS NULL AND v_tr <> 'SUBIR_FACTURA') THEN ${DENEGADO} END IF;
      IF v_tr = 'SUBIR_FACTURA' THEN
        IF NOT EXISTS (SELECT 1 FROM empresa.pagos WHERE id_pago = NULLIF(j ->> 'id_pago', '')::integer AND estado = 'CONFIRMADO') THEN
          notificacion := 'Sólo se factura un pago confirmado'; RETURN;
        END IF;
        IF EXISTS (SELECT 1 FROM empresa.facturas WHERE id_pago = (j ->> 'id_pago')::integer AND estado = 'EMITIDA') THEN notificacion := 'Ese pago ya tiene factura'; RETURN; END IF;
        IF COALESCE(btrim(j ->> 'numero'), '') !~ '^[0-9A-Za-z-]{1,30}$' THEN notificacion := 'Indique el número de factura'; RETURN; END IF;
        IF length(COALESCE(j ->> 'cuf', '')) > 100 OR COALESCE(j ->> 'cuf', '') !~ '^[0-9A-Za-z]*$' THEN notificacion := 'Revise el código CUF'; RETURN; END IF;
        IF NULLIF(j ->> 'pdf_archivo', '') IS NULL THEN notificacion := 'Suba el PDF de la factura'; RETURN; END IF;
        INSERT INTO empresa.facturas (id_pago, numero, cuf, pdf_archivo, estado, transaccion, id_creado_por)
        VALUES ((j ->> 'id_pago')::integer, btrim(j ->> 'numero'), NULLIF(btrim(j ->> 'cuf'), ''), j ->> 'pdf_archivo', v_sig, v_tr, workflow.f_ctx_usuario())
        RETURNING id_factura INTO datoadicional;
        correcto := true; codigoresultado := 200; notificacion := 'Factura guardada'; RETURN;
      END IF;
      IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
      UPDATE empresa.facturas SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_factura = f.id_factura;
      datoadicional := f.id_factura; correcto := true; codigoresultado := 200; notificacion := 'Factura anulada: puede subir la correcta';
    END $procedure$;

    CREATE PROCEDURE empresa.p_gestion_contrato_version(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v empresa.contrato_versiones%ROWTYPE;
      v_sig varchar;
    BEGIN
      SELECT * INTO v FROM empresa.contrato_versiones WHERE id_version = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(v.estado, 'INICIAL'), v_tr, 'CONTRATO_VERSIONES');
      IF v_sig IS NULL OR (v.id_version IS NULL AND v_tr <> 'CREAR_VERSION') THEN ${DENEGADO} END IF;
      IF v_tr IN ('CREAR_VERSION', 'EDITAR_VERSION') THEN
        IF length(btrim(COALESCE(j ->> 'titulo', ''))) NOT BETWEEN 5 AND 160 THEN notificacion := 'Indique el título'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'texto', ''))) NOT BETWEEN 50 AND 60000 THEN notificacion := 'El texto debe tener entre 50 y 60.000 caracteres'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM regexp_matches(j ->> 'texto', '\{\{([a-z_]+)\}\}', 'g') m
                    WHERE m[1] NOT IN ('empresa', 'empresa_nit', 'empresa_representante', 'empresa_domicilio', 'parroco', 'parroco_correo', 'parroquias', 'diocesis', 'plan',
                                       'monto_mensual', 'monto_anual', 'meses_anual', 'dias_gracia', 'fecha', 'version')) THEN
          notificacion := 'El texto usa una variable que no existe'; RETURN;
        END IF;
        IF v.id_version IS NULL THEN
          INSERT INTO empresa.contrato_versiones (version, titulo, texto, estado, transaccion, id_creado_por)
          VALUES (COALESCE((SELECT max(version) FROM empresa.contrato_versiones), 0) + 1, btrim(j ->> 'titulo'), btrim(j ->> 'texto'), v_sig, v_tr, workflow.f_ctx_usuario())
          RETURNING id_version INTO datoadicional;
          notificacion := 'Versión creada como borrador';
        ELSE
          UPDATE empresa.contrato_versiones SET titulo = btrim(j ->> 'titulo'), texto = btrim(j ->> 'texto'), transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
           WHERE id_version = v.id_version;
          datoadicional := v.id_version; notificacion := 'Borrador guardado';
        END IF;
        correcto := true; codigoresultado := 200; RETURN;
      END IF;
      -- Publicar retira la versión anterior; los contratos ya firmados siguen valiendo.
      UPDATE empresa.contrato_versiones SET estado = 'RETIRADA', transaccion = 'PUBLICAR_VERSION' WHERE estado = 'PUBLICADA';
      UPDATE empresa.contrato_versiones SET estado = v_sig, transaccion = v_tr, publicada_en = now(), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_version = v.id_version;
      datoadicional := v.id_version; correcto := true; codigoresultado := 200; notificacion := format('Versión %s publicada', v.version);
    END $procedure$;

    CREATE PROCEDURE empresa.p_gestion_contrato(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_empresa boolean := workflow.f_ctx_es_empresa();
      k empresa.contratos%ROWTYPE;
      v empresa.contrato_versiones%ROWTYPE;
      v_susc integer;
      v_sig varchar;
    BEGIN
      SELECT * INTO k FROM empresa.contratos WHERE id_contrato = NULLIF(j ->> 'id_contrato', '')::integer FOR UPDATE;
      IF k.id_contrato IS NOT NULL AND NOT empresa.f_ve_suscripcion(k.id_suscripcion) THEN ${DENEGADO} END IF;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(k.estado, 'INICIAL'), v_tr, 'CONTRATOS');
      IF v_sig IS NULL OR (k.id_contrato IS NULL AND v_tr <> 'GENERAR_CONTRATO') THEN ${DENEGADO} END IF;

      IF v_tr = 'GENERAR_CONTRATO' THEN
        v_susc := CASE WHEN v_empresa THEN NULLIF(j ->> 'id_suscripcion', '')::integer ELSE empresa.f_suscripcion_de(workflow.f_ctx_parroquia()) END;
        IF v_susc IS NULL OR NOT EXISTS (SELECT 1 FROM empresa.suscripciones WHERE id_suscripcion = v_susc) THEN notificacion := 'Elija la suscripción'; RETURN; END IF;
        SELECT * INTO v FROM empresa.contrato_versiones WHERE estado = 'PUBLICADA';
        IF v.id_version IS NULL THEN notificacion := 'Todavía no hay un contrato publicado. Escríbanos para recibirlo'; RETURN; END IF;
        -- Si ya hay uno de esta versión, se usa ése.
        SELECT id_contrato INTO datoadicional FROM empresa.contratos WHERE id_suscripcion = v_susc AND id_version = v.id_version AND estado <> 'ANULADO';
        IF datoadicional IS NOT NULL THEN correcto := true; codigoresultado := 200; notificacion := 'Contrato listo para imprimir'; RETURN; END IF;
        INSERT INTO empresa.contratos (id_suscripcion, id_version, titulo, texto, estado, transaccion, id_creado_por)
        VALUES (v_susc, v.id_version, v.titulo, empresa.f_texto_contrato(v_susc, v.texto), v_sig, v_tr, workflow.f_ctx_usuario())
        RETURNING id_contrato INTO datoadicional;
        correcto := true; codigoresultado := 200; notificacion := 'Contrato generado: imprímalo, fírmelo y suba el escaneo'; RETURN;
      END IF;

      IF v_tr = 'SUBIR_FIRMADO' THEN
        IF NULLIF(j ->> 'firmado_archivo', '') IS NULL THEN notificacion := 'Suba el contrato firmado'; RETURN; END IF;
        UPDATE empresa.contratos SET firmado_archivo = j ->> 'firmado_archivo', firmado_tipo = j ->> 'firmado_tipo', fecha_firmado = now(), estado = v_sig, transaccion = v_tr,
               id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_contrato = k.id_contrato;
        datoadicional := k.id_contrato; correcto := true; codigoresultado := 200; notificacion := 'Contrato firmado recibido'; RETURN;
      END IF;

      IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
      UPDATE empresa.contratos SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_contrato = k.id_contrato;
      datoadicional := k.id_contrato; correcto := true; codigoresultado := 200; notificacion := 'Contrato anulado: el párroco debe generar y firmar uno nuevo';
    END $procedure$;

    -- ---------------------------------------------------------------- flujo y menús
    ${flujo()}
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES
      (100, 'EMPRESA', 90, 'Pagos', '/empresa/pagos', 'payments', 3),
      (101, 'EMPRESA', 90, 'Contratos', '/empresa/contratos', 'contract', 4);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('EMPRESA_ADMIN', 100), ('EMPRESA_ADMIN', 101);
    INSERT INTO workflow.wf_accesos_directos (modulo, titulo, descripcion, ruta, icono, funcion_contador, etiqueta_contador, orden)
    VALUES ('EMPRESA', 'Pagos', 'Comprobantes de pago de las suscripciones', '/empresa/pagos', 'payments', 'empresa.f_contar_pagos_por_confirmar', 'por confirmar', 2);
    INSERT INTO workflow.wf_roles_accesos (rol, id_acceso) SELECT 'EMPRESA_ADMIN', id_acceso FROM workflow.wf_accesos_directos WHERE ruta = '/empresa/pagos';
  `);
  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
};

export const down = (pgm) => {
  [...PARCHES].reverse().forEach(([firma, pares]) => pgm.sql(parche(firma, inverso(pares))));
  const tablas = Object.keys(TABLAS).map(q).join(', ');
  pgm.sql(String.raw`
    DELETE FROM workflow.wf_roles_accesos WHERE id_acceso IN (SELECT id_acceso FROM workflow.wf_accesos_directos WHERE ruta = '/empresa/pagos');
    DELETE FROM workflow.wf_accesos_directos WHERE ruta = '/empresa/pagos';
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu IN (100, 101);
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (100, 101);
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_transiciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_transacciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_estados WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_tablas WHERE tabla IN (${tablas});
    DROP PROCEDURE empresa.p_gestion_contrato(text, boolean, text, integer, integer), empresa.p_gestion_contrato_version(text, boolean, text, integer, integer),
      empresa.p_gestion_factura(text, boolean, text, integer, integer), empresa.p_gestion_pago(text, boolean, text, integer, integer),
      empresa.p_gestion_cuenta_cobro(text, boolean, text, integer, integer);
    DROP FUNCTION empresa.f_contar_pagos_por_confirmar(), empresa.f_marcar_recordatorio(integer, date, varchar), empresa.f_recordatorios_pendientes(),
      empresa.f_factura_enviada(integer), empresa.f_aviso_factura(integer), empresa.f_aviso_pago(integer), empresa.f_asociar_xml(integer, varchar),
      empresa.f_asociar_qr(integer, varchar, varchar), empresa.f_qr_cuenta(integer), empresa.f_contrato(integer), empresa.f_archivo_factura(integer, boolean),
      empresa.f_archivo_pago(integer), empresa.f_contratos_admin(), empresa.f_listar_cuentas_cobro(), empresa.f_listar_pagos(), empresa.f_cobro(integer),
      empresa.f_contratos_json(integer), empresa.f_pagos_json(integer), empresa.f_texto_contrato(integer, text), empresa.f_contrato_firmado(integer),
      empresa.f_aplicar_pago(integer), empresa.f_desde_pago(integer), empresa.f_cotizar_pago(integer, varchar, integer), empresa.f_cuotas_montos(numeric),
      empresa.f_ve_suscripcion(integer), empresa.f_bs(numeric), empresa.f_config_texto(varchar);
    DROP TABLE empresa.recordatorios, empresa.contratos, empresa.contrato_versiones, empresa.facturas, empresa.pagos, empresa.planes_cuotas, empresa.cuentas_cobro;
    DELETE FROM parametricas.par_configuracion WHERE clave IN ('SUSCRIPCION_CUOTAS', 'EMPRESA_RAZON_SOCIAL', 'EMPRESA_NIT', 'EMPRESA_REPRESENTANTE', 'EMPRESA_DOMICILIO');
  `);
};
