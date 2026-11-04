// Cobros, ajustes de monto y talonarios de recibos.
//
// El monto de un sacramento, una intención o un certificado sale del arancel de la parroquia y no se
// edita. Arancel en 0 significa "no se cobra"; sin arancel definido no se puede cobrar. Secretaría pide
// un ajuste con su motivo y el párroco lo aprueba; sólo entonces se cobra otro monto. Exonerar es un
// ajuste a 0.
//
// Cada cobro consume un número de recibo: de un talonario preimpreso (rango) o de uno automático con
// sigla de la parroquia, código, gestión y correlativo anual. Un número nunca se repite en la parroquia,
// aunque el cobro se anule, y anular un recibo o una hoja queda registrado para el cuadre.
//
// Los procedimientos de origen se toman de su migración y sólo se cambia lo necesario.
import { up as sacramentosUp } from './1831700000000_sacramentos.js';
import { up as certificadosUp } from './1831800000000_certificados.js';
import { up as transcripcionUp } from './1832400000000_transcripcion.js';
import { up as misasUp } from './1832500000000_misas.js';

export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, cobros, misas, sacramentos, comun, parroquia, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const q = (v) => `'${String(v).replace(/'/g, "''")}'`;

const capturar = (up) => {
  const sqls = [];
  up({ sql: (s) => sqls.push(s) });
  return sqls.join('\n');
};
const extraer = (texto, inicio, fin) => {
  const a = texto.indexOf(inicio);
  const b = texto.indexOf(fin, a);
  if (a < 0 || b < 0) throw new Error(`No se encontró ${inicio}`);
  return texto.slice(a, b + fin.length);
};
const cambiar = (texto, pares) => pares.reduce((t, [a, b]) => {
  if (!t.includes(a)) throw new Error(`No se encontró: ${a.slice(0, 90)}`);
  return t.split(a).join(b);
}, texto);
const reemplazable = (t) => t.replace(/^CREATE (PROCEDURE|FUNCTION)/, 'CREATE OR REPLACE $1');

const FIN_PROC = 'END $procedure$;';
const SAC = capturar(sacramentosUp);
const CER = capturar(certificadosUp);
const TRA = capturar(transcripcionUp);
const MIS = capturar(misasUp);

const sacramentoOriginal = extraer(TRA, 'CREATE OR REPLACE PROCEDURE sacramentos.p_gestion_sacramento(', FIN_PROC);
const detalleSacOriginal = reemplazable(extraer(SAC, 'CREATE FUNCTION sacramentos.f_detalle(', '$$;'));
const certificadoOriginal = reemplazable(extraer(CER, 'CREATE PROCEDURE sacramentos.p_gestion_certificado(', FIN_PROC));
const detalleCerOriginal = reemplazable(extraer(CER, 'CREATE FUNCTION sacramentos.f_detalle_certificado(', '$$;'));
const intencionOriginal = reemplazable(extraer(MIS, 'CREATE PROCEDURE misas.p_gestion_intencion(', FIN_PROC));
const detalleMisaOriginal = reemplazable(extraer(MIS, 'CREATE FUNCTION misas.f_detalle(', '$$;'));

const TIENE_COBRO = `notificacion := 'Tiene un cobro registrado: anúlelo primero'; RETURN;`;

const sacramentoNuevo = cambiar(sacramentoOriginal, [
  [`      v_valor text;
    BEGIN`, `      v_valor text;
      v_templo integer := NULLIF(j ->> 'id_templo', '')::integer;
      v_lugar text := NULLIF(btrim(j ->> 'lugar'), '');
    BEGIN`],
  [`IF v_tr = 'ANULAR_SACRAMENTO' THEN
        UPDATE`, `IF v_tr = 'ANULAR_SACRAMENTO' THEN
        IF cobros.f_tiene_cobro('SACRAMENTO', v_fila.id_sacramento) THEN ${TIENE_COBRO} END IF;
        UPDATE`],
  [`      v_version := parroquia.f_version_escritura(v_p);
      v_clave := parroquia.f_clave_interna(v_p, v_version);

      IF v_fila.id_sacramento IS NULL THEN`, `      IF v_templo IS NOT NULL THEN
        SELECT t.nombre INTO v_lugar FROM parroquia.templos t WHERE t.id_templo = v_templo AND t.id_parroquia = v_p;
        IF NOT FOUND THEN notificacion := 'Elija un templo de la parroquia'; RETURN; END IF;
      END IF;

      v_version := parroquia.f_version_escritura(v_p);
      v_clave := parroquia.f_clave_interna(v_p, v_version);

      IF v_fila.id_sacramento IS NULL THEN`],
  [`lugar = NULLIF(btrim(j ->> 'lugar'), ''), direccion`, `lugar = v_lugar, id_templo = v_templo, direccion`],
  [`estipendio = CASE WHEN v_fila.id_sacramento IS NULL AND NULLIF(j ->> 'estipendio', '') IS NULL AND v_tr = 'SOLICITAR_SACRAMENTO'
                               THEN parroquia.f_arancel(a ->> 'concepto_estipendio') ELSE NULLIF(j ->> 'estipendio', '')::numeric END,
             estipendio_pagado = COALESCE((j ->> 'estipendio_pagado')::boolean, false), estipendio_exonerado = COALESCE((j ->> 'estipendio_exonerado')::boolean, false),
             estipendio_recibo = NULLIF(btrim(j ->> 'estipendio_recibo'), ''),`,
  `estipendio = CASE WHEN v_fila.id_sacramento IS NULL AND v_tr = 'SOLICITAR_SACRAMENTO' THEN parroquia.f_arancel(a ->> 'concepto_estipendio') ELSE estipendio END,`],
]);

const detalleSacNuevo = cambiar(detalleSacOriginal, [[`'estipendio', s.estipendio,`, `'id_templo', s.id_templo, 'estipendio', s.estipendio,`]]);

const SOL_CERT = `CASE WHEN EXISTS (SELECT 1 FROM comun.personas x WHERE x.id_persona = NULLIF(j ->> 'id_solicitante', '')::integer AND x.id_parroquia IN (SELECT parroquia.f_parroquias_hermanas())) THEN NULLIF(j ->> 'id_solicitante', '')::integer END`;

const certificadoNuevo = cambiar(certificadoOriginal, [
  [`IF v_tr = 'ANULAR_CERTIFICADO' THEN
        IF length`, `IF v_tr = 'ANULAR_CERTIFICADO' THEN
        IF cobros.f_tiene_cobro('CERTIFICADO', c.id_certificado) THEN ${TIENE_COBRO} END IF;
        IF length`],
  [`INSERT INTO sacramentos.certificados (id_parroquia, id_sacramento, tipo, formato, numero, version_clave, datos_cif, solicitante_cif, fecha_emision, firmante, monto, pagado, exonerado, estado, transaccion, id_creado_por)`,
    `INSERT INTO sacramentos.certificados (id_parroquia, id_sacramento, tipo, formato, numero, version_clave, datos_cif, solicitante_cif, id_solicitante, fecha_emision, firmante, monto, estado, transaccion, id_creado_por)`],
  [`v_clave, 'cipher-algo=aes256, s2k-mode=1'), v_fecha, NULLIF(btrim(j ->> 'firmante'), ''),
                COALESCE(NULLIF(j ->> 'monto', '')::numeric, CASE WHEN v_cfg.tipo IS NOT NULL THEN CASE WHEN v_cfg.tiene_arancel THEN v_cfg.monto END
                  ELSE parroquia.f_arancel((SELECT h.atributos ->> 'concepto_certificado' FROM parametricas.par_clasificador h WHERE h.id_clasificador = s.tipo)) END),
                COALESCE((j ->> 'pagado')::boolean, false), COALESCE((j ->> 'exonerado')::boolean, false), v_sig, v_tr, v_usuario)`,
  `v_clave, 'cipher-algo=aes256, s2k-mode=1'), ${SOL_CERT}, v_fecha, NULLIF(btrim(j ->> 'firmante'), ''),
                CASE WHEN v_cfg.tipo IS NOT NULL THEN CASE WHEN v_cfg.tiene_arancel THEN v_cfg.monto ELSE 0 END
                  ELSE parroquia.f_arancel((SELECT h.atributos ->> 'concepto_certificado' FROM parametricas.par_clasificador h WHERE h.id_clasificador = s.tipo)) END,
                v_sig, v_tr, v_usuario)`],
  [`fecha_emision = v_fecha, firmante = NULLIF(btrim(j ->> 'firmante'), ''),
               monto = NULLIF(j ->> 'monto', '')::numeric, pagado = COALESCE((j ->> 'pagado')::boolean, false), exonerado = COALESCE((j ->> 'exonerado')::boolean, false),`,
  `id_solicitante = ${SOL_CERT}, fecha_emision = v_fecha, firmante = NULLIF(btrim(j ->> 'firmante'), ''),`],
]);

const detalleCerNuevo = cambiar(detalleCerOriginal, [[`'firmante', c.firmante,`, `'firmante', c.firmante, 'id_solicitante', c.id_solicitante,`]]);

const intencionNueva = cambiar(intencionOriginal, [
  [`IF v_tr = 'ANULAR_INTENCION' THEN
        UPDATE`, `IF i.id_intencion IS NOT NULL AND cobros.f_tiene_cobro('INTENCION', i.id_intencion) THEN ${TIENE_COBRO} END IF;
      IF v_tr = 'ANULAR_INTENCION' THEN
        UPDATE`],
  [`ofrenda = COALESCE(NULLIF(j ->> 'ofrenda', '')::numeric, misas.f_ofrenda(v_tipo, m.tipo_misa, v_cantidad)),
             pagado = COALESCE((j ->> 'pagado')::boolean, false), recibo = NULLIF(btrim(j ->> 'recibo'), ''), transaccion = v_tr,`,
  `ofrenda = misas.f_ofrenda(v_tipo, m.tipo_misa, v_cantidad),
             id_solicitante = CASE WHEN EXISTS (SELECT 1 FROM comun.personas x WHERE x.id_persona = NULLIF(j ->> 'id_solicitante', '')::integer AND x.id_parroquia IN (SELECT parroquia.f_parroquias_hermanas())) THEN NULLIF(j ->> 'id_solicitante', '')::integer END,
             transaccion = v_tr,`],
]);

const detalleMisaNuevo = cambiar(detalleMisaOriginal, [[
  `'ofrenda', i.ofrenda, 'pagado', i.pagado, 'recibo', i.recibo,`,
  `'ofrenda', i.ofrenda, 'pagado', i.pagado, 'recibo', i.recibo, 'id_solicitante', i.id_solicitante, 'cobro', cobros.f_estado_cobro('INTENCION', i.id_intencion),`,
]]);

const CONCEPTOS = [['PRIMERA_COMUNION', 'Primera Comunión', 20], ['UNCION_ENFERMOS', 'Unción de los enfermos', 21], ['CERT_OTROS', 'Certificado de otros sacramentos', 22]];
const MEDIOS = [['EFECTIVO', 'Efectivo', false], ['QR', 'QR', true], ['TRANSFERENCIA', 'Transferencia', true]];

const TABLAS = {
  COBROS: [[['INICIAL', 'Inicio del registro', 'neutro'], ['REGISTRADO', 'Cobrado', 'exito'], ['ANULADO', 'Anulado', 'peligro']], [
    ['REGISTRAR_COBRO', 'Registrar cobro', 'point_of_sale', [['INICIAL', 'REGISTRADO']], ['COBROS_GESTION']],
    ['ANULAR_COBRO', 'Anular cobro', 'block', [['REGISTRADO', 'ANULADO']], ['COBROS_GESTION']],
  ]],
  AJUSTES_COBRO: [[['INICIAL', 'Inicio del registro', 'neutro'], ['SOLICITADO', 'Por autorizar', 'alerta'], ['APROBADO', 'Autorizado', 'exito'], ['RECHAZADO', 'Rechazado', 'peligro'], ['REEMPLAZADO', 'Reemplazado', 'neutro']], [
    ['SOLICITAR_AJUSTE', 'Pedir otro monto', 'request_quote', [['INICIAL', 'SOLICITADO']], ['COBROS_GESTION']],
    ['FIJAR_MONTO', 'Fijar monto', 'gavel', [['INICIAL', 'APROBADO']], ['AJUSTES_AUTORIZAR'], true],
    ['APROBAR_AJUSTE', 'Autorizar', 'task_alt', [['SOLICITADO', 'APROBADO']], ['AJUSTES_AUTORIZAR'], true],
    ['RECHAZAR_AJUSTE', 'Rechazar', 'cancel', [['SOLICITADO', 'RECHAZADO']], ['AJUSTES_AUTORIZAR'], true],
  ]],
  TALONARIOS: [[['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVO', 'Activo', 'exito'], ['AGOTADO', 'Agotado', 'neutro'], ['INACTIVO', 'Inactivo', 'neutro']], [
    ['CREAR_TALONARIO', 'Nuevo talonario', 'add', [['INICIAL', 'ACTIVO']], ['TALONARIOS_GESTION']],
    ['INHABILITAR_TALONARIO', 'Inhabilitar', 'block', [['ACTIVO', 'INACTIVO']], ['TALONARIOS_GESTION']],
    ['HABILITAR_TALONARIO', 'Habilitar', 'check_circle', [['INACTIVO', 'ACTIVO']], ['TALONARIOS_GESTION']],
    ['ANULAR_RECIBO', 'Anular un recibo', 'receipt_long', [['ACTIVO', 'ACTIVO'], ['AGOTADO', 'AGOTADO'], ['INACTIVO', 'INACTIVO']], ['COBROS_GESTION']],
    ['EDITAR_SIGLA', 'Cambiar sigla', 'edit', [['INICIAL', 'INICIAL']], ['TALONARIOS_GESTION']],
  ]],
};

export const up = (pgm) => {
  pgm.sql(`
    CREATE SCHEMA cobros;
    GRANT USAGE ON SCHEMA cobros TO pc_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA cobros GRANT EXECUTE ON FUNCTIONS TO pc_app;
    ALTER TABLE parroquia.parroquias ADD COLUMN sigla varchar(8) UNIQUE;
    ALTER TABLE sacramentos.sacramentos ADD COLUMN id_templo integer REFERENCES parroquia.templos (id_templo);
    ALTER TABLE sacramentos.certificados ADD COLUMN id_solicitante integer REFERENCES comun.personas (id_persona);
    ALTER TABLE misas.intenciones ADD COLUMN id_solicitante integer REFERENCES comun.personas (id_persona);
    INSERT INTO comun.persona_referencias VALUES ('sacramentos', 'certificados', 'id_solicitante', 'id_certificado'), ('misas', 'intenciones', 'id_solicitante', 'id_intencion');
    INSERT INTO parametricas.par_clasificador (codigo, nombre, transaccion) VALUES ('MEDIO_PAGO', 'Medios de pago', 'CREAR_CLASIFICADOR');
  `);
  MEDIOS.forEach(([c, n, r], i) => pgm.sql(`INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, transaccion)
    SELECT id_clasificador, ${q(c)}, ${q(n)}, ${i + 1}, '{"requiere_referencia": ${r}}'::jsonb, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = 'MEDIO_PAGO' AND id_padre IS NULL;`));
  CONCEPTOS.forEach(([c, n, o]) => pgm.sql(`INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, transaccion)
    SELECT id_clasificador, ${q(c)}, ${q(n)}, ${o}, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = 'CONCEPTO_ARANCEL' AND id_padre IS NULL;`));

  pgm.sql(String.raw`
    UPDATE parametricas.par_clasificador h SET atributos = h.atributos || jsonb_build_object('concepto_estipendio', v.c)
      FROM (VALUES ('PRIMERA_COMUNION', 'PRIMERA_COMUNION'), ('UNCION_ENFERMOS', 'UNCION_ENFERMOS')) v(s, c), parametricas.par_clasificador g
     WHERE g.id_clasificador = h.id_padre AND g.codigo = 'TIPO_SACRAMENTO' AND h.codigo = v.s;
    UPDATE parametricas.par_clasificador h SET atributos = h.atributos || '{"concepto_certificado": "CERT_OTROS"}'::jsonb
      FROM parametricas.par_clasificador g
     WHERE g.id_clasificador = h.id_padre AND g.codigo = 'TIPO_SACRAMENTO' AND h.codigo IN ('PRIMERA_COMUNION', 'CONFIRMACION', 'UNCION_ENFERMOS');

    CREATE TABLE cobros.talonarios (
      id_talonario integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      tipo varchar(12) NOT NULL CHECK (tipo IN ('PREIMPRESO', 'AUTOMATICO')),
      nombre varchar(80) NOT NULL,
      codigo varchar(8),
      desde bigint,
      hasta bigint,
      digitos integer,
      siguiente bigint,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      CHECK ((tipo = 'AUTOMATICO' AND codigo IS NOT NULL) OR (tipo = 'PREIMPRESO' AND desde IS NOT NULL AND hasta >= desde)),
      UNIQUE (id_parroquia, codigo)
    );

    CREATE TABLE cobros.correlativos (
      id_talonario integer NOT NULL REFERENCES cobros.talonarios (id_talonario),
      gestion integer NOT NULL,
      ultimo integer NOT NULL,
      PRIMARY KEY (id_talonario, gestion)
    );

    CREATE TABLE cobros.recibos (
      id_recibo integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      id_talonario integer NOT NULL REFERENCES cobros.talonarios (id_talonario),
      numero varchar(40) NOT NULL,
      estado varchar(10) NOT NULL CHECK (estado IN ('USADO', 'ANULADO')),
      motivo varchar(300),
      id_anulado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_anulacion timestamptz,
      UNIQUE (id_parroquia, numero)
    );

    CREATE TABLE cobros.ajustes (
      id_ajuste integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      origen varchar(12) NOT NULL CHECK (origen IN ('SACRAMENTO', 'INTENCION', 'CERTIFICADO')),
      id_origen integer NOT NULL,
      monto_arancel numeric(10, 2),
      monto numeric(10, 2) NOT NULL CHECK (monto >= 0),
      motivo varchar(300) NOT NULL,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      id_solicitado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_solicitud timestamptz NOT NULL DEFAULT now(),
      id_resuelto_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_resuelto timestamptz
    );
    CREATE UNIQUE INDEX ux_ajuste_vigente ON cobros.ajustes (origen, id_origen) WHERE estado IN ('SOLICITADO', 'APROBADO');
    CREATE INDEX ix_ajustes_parroquia ON cobros.ajustes (id_parroquia, estado);

    CREATE TABLE cobros.cobros (
      id_cobro integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      origen varchar(12) NOT NULL CHECK (origen IN ('SACRAMENTO', 'INTENCION', 'CERTIFICADO')),
      id_origen integer NOT NULL,
      concepto varchar(160) NOT NULL,
      monto_arancel numeric(10, 2),
      monto numeric(10, 2) NOT NULL CHECK (monto > 0),
      id_ajuste integer REFERENCES cobros.ajustes (id_ajuste),
      medio integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      referencia varchar(80),
      id_recibo integer NOT NULL REFERENCES cobros.recibos (id_recibo),
      fecha timestamptz NOT NULL DEFAULT now(),
      id_cajero integer NOT NULL REFERENCES workflow.wf_usuario (id_usuario),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      motivo varchar(300),
      id_anulado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_anulacion timestamptz
    );
    CREATE UNIQUE INDEX ux_cobro_vigente ON cobros.cobros (origen, id_origen) WHERE estado = 'REGISTRADO';
    CREATE INDEX ix_cobros_parroquia_fecha ON cobros.cobros (id_parroquia, fecha DESC);

    REVOKE ALL ON cobros.talonarios, cobros.correlativos, cobros.recibos, cobros.ajustes, cobros.cobros FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON cobros.talonarios FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_talonario');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON cobros.recibos FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_recibo');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON cobros.ajustes FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_ajuste');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON cobros.cobros FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_cobro');

    -- ---------------------------------------------------------------- permisos y menús
    INSERT INTO workflow.wf_modulos (modulo, nombre, descripcion, icono, orden) VALUES ('COBROS', 'Caja y cobros', 'Cobros, ajustes y talonarios de recibos', 'point_of_sale', 5);
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES
      ('COBROS_GESTION', 'COBROS', 'Registra cobros y pide ajustes de monto'),
      ('AJUSTES_AUTORIZAR', 'COBROS', 'Autoriza que se cobre otro monto'),
      ('TALONARIOS_GESTION', 'COBROS', 'Configura los talonarios de recibos');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol) VALUES
      ('PARROCO', 'COBROS_GESTION'), ('SECRETARIA', 'COBROS_GESTION'), ('CONTADOR', 'COBROS_GESTION'),
      ('PARROCO', 'AJUSTES_AUTORIZAR'), ('PARROCO', 'TALONARIOS_GESTION'), ('CONTADOR', 'TALONARIOS_GESTION');
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES
      ('COBROS', 'COBROS', 'cobros', 'cobros', 'Cobros'), ('AJUSTES_COBRO', 'COBROS', 'cobros', 'ajustes', 'Ajustes de monto'),
      ('TALONARIOS', 'COBROS', 'cobros', 'talonarios', 'Talonarios de recibos');
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nombre, icono, orden) VALUES (46, 'COBROS', 'Caja y cobros', 'point_of_sale', 25);
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES
      (47, 'COBROS', 46, 'Cobros', '/cobros', 'receipt_long', 1),
      (48, 'COBROS', 46, 'Ajustes de monto', '/cobros/ajustes', 'request_quote', 2),
      (49, 'COBROS', 46, 'Talonarios', '/cobros/talonarios', 'book_2', 3);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('COBROS_GESTION', 47), ('COBROS_GESTION', 48), ('AJUSTES_AUTORIZAR', 48), ('TALONARIOS_GESTION', 49);

    -- ---------------------------------------------------------------- funciones
    CREATE FUNCTION cobros.f_tiene_cobro(p_origen text, p_id integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT EXISTS (SELECT 1 FROM cobros.cobros WHERE origen = p_origen AND id_origen = p_id AND estado = 'REGISTRADO')
    $$;

    -- Lo que corresponde cobrar según el arancel, y de qué. NULL en monto: sin configurar. 0: no se cobra.
    CREATE FUNCTION cobros.f_base(p_origen text, p_id integer, OUT existe boolean, OUT vigente boolean, OUT monto numeric, OUT concepto text, OUT detalle text)
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_p integer := workflow.f_ctx_parroquia();
      r record;
    BEGIN
      existe := false;
      IF p_origen = 'SACRAMENTO' THEN
        SELECT s.estado, t.nombre, t.atributos ->> 'concepto_estipendio' AS cod, comun.f_nombre(p) AS persona INTO r
          FROM sacramentos.sacramentos s JOIN parametricas.par_clasificador t ON t.id_clasificador = s.tipo
          JOIN comun.personas p ON p.id_persona = s.id_persona
         WHERE s.id_sacramento = p_id AND s.id_parroquia = v_p;
        IF NOT FOUND THEN RETURN; END IF;
        existe := true; vigente := r.estado <> 'ANULADO'; monto := parroquia.f_arancel(r.cod); concepto := r.nombre; detalle := r.persona;
      ELSIF p_origen = 'INTENCION' THEN
        SELECT i.estado, i.tipo, m.tipo_misa, i.cantidad, ti.nombre, parroquia.f_descifrar(i.nombres_cif, i.version_clave, i.id_parroquia) AS nombres INTO r
          FROM misas.intenciones i JOIN misas.misas m ON m.id_misa = i.id_misa
          JOIN parametricas.par_clasificador ti ON ti.id_clasificador = i.tipo
         WHERE i.id_intencion = p_id AND i.id_parroquia = v_p;
        IF NOT FOUND THEN RETURN; END IF;
        existe := true; vigente := r.estado = 'REGISTRADA'; monto := misas.f_ofrenda(r.tipo, r.tipo_misa, r.cantidad);
        concepto := 'Intención de misa: ' || r.nombre; detalle := r.nombres;
      ELSIF p_origen = 'CERTIFICADO' THEN
        SELECT c.estado, c.tipo, h.nombre, h.atributos ->> 'concepto_certificado' AS cod, cf.tipo AS cfg, cf.tiene_arancel, cf.monto AS cfg_monto,
               parroquia.f_descifrar(c.solicitante_cif, c.version_clave, c.id_parroquia) AS solicitante INTO r
          FROM sacramentos.certificados c JOIN parametricas.par_clasificador h ON h.id_clasificador = c.tipo
          LEFT JOIN sacramentos.certificado_config cf ON cf.id_parroquia = c.id_parroquia AND cf.tipo = c.tipo
         WHERE c.id_certificado = p_id AND c.id_parroquia = v_p;
        IF NOT FOUND THEN RETURN; END IF;
        existe := true; vigente := r.estado <> 'ANULADO';
        monto := CASE WHEN r.cfg IS NOT NULL THEN CASE WHEN r.tiene_arancel THEN r.cfg_monto ELSE 0 END ELSE parroquia.f_arancel(r.cod) END;
        concepto := 'Certificado de ' || lower(r.nombre); detalle := r.solicitante;
      END IF;
    END $$;

    CREATE FUNCTION cobros.f_estado_cobro(p_origen text, p_id integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      b record;
      a cobros.ajustes%ROWTYPE;
      c record;
      v_monto numeric;
      v_gestiona boolean := workflow.f_obtener_siguiente_estado('INICIAL', 'REGISTRAR_COBRO', 'COBROS') IS NOT NULL;
      v_titular boolean := workflow.f_obtener_siguiente_estado('INICIAL', 'FIJAR_MONTO', 'AJUSTES_COBRO') IS NOT NULL;
    BEGIN
      SELECT * INTO b FROM cobros.f_base(p_origen, p_id);
      IF NOT b.existe THEN RETURN NULL; END IF;
      SELECT * INTO a FROM cobros.ajustes WHERE origen = p_origen AND id_origen = p_id AND estado IN ('SOLICITADO', 'APROBADO') AND id_parroquia = workflow.f_ctx_parroquia();
      SELECT x.id_cobro, x.monto, x.fecha, x.referencia, m.nombre AS medio, r.numero, t.tipo AS talonario INTO c
        FROM cobros.cobros x JOIN cobros.recibos r ON r.id_recibo = x.id_recibo JOIN cobros.talonarios t ON t.id_talonario = r.id_talonario
        JOIN parametricas.par_clasificador m ON m.id_clasificador = x.medio
       WHERE x.origen = p_origen AND x.id_origen = p_id AND x.estado = 'REGISTRADO';
      v_monto := CASE WHEN a.estado = 'APROBADO' THEN a.monto ELSE b.monto END;
      RETURN jsonb_build_object('origen', p_origen, 'id_origen', p_id, 'concepto', b.concepto, 'monto_arancel', b.monto, 'monto', v_monto,
        'sin_configurar', v_monto IS NULL, 'no_cobra', v_monto = 0 AND a.id_ajuste IS NULL, 'exonerado', v_monto = 0 AND a.estado = 'APROBADO',
        'ajuste', CASE WHEN a.id_ajuste IS NOT NULL THEN jsonb_build_object('id_ajuste', a.id_ajuste, 'monto', a.monto, 'motivo', a.motivo, 'estado', a.estado) END,
        'cobro', CASE WHEN c.id_cobro IS NOT NULL THEN jsonb_build_object('id_cobro', c.id_cobro, 'monto', c.monto, 'fecha', c.fecha, 'medio', c.medio, 'referencia', c.referencia, 'numero', c.numero, 'talonario', c.talonario) END,
        'puede_cobrar', v_gestiona AND b.vigente AND c.id_cobro IS NULL AND COALESCE(v_monto, 0) > 0,
        'puede_ajustar', v_gestiona AND b.vigente AND c.id_cobro IS NULL AND v_monto IS NOT NULL AND b.monto > 0 AND a.id_ajuste IS NULL AND NOT v_titular,
        'puede_fijar', v_titular AND b.vigente AND c.id_cobro IS NULL AND v_monto IS NOT NULL AND (b.monto > 0 OR a.id_ajuste IS NOT NULL),
        'puede_anular', v_gestiona AND c.id_cobro IS NOT NULL);
    END $$;

    -- Deja los campos del módulo de origen iguales a lo cobrado.
    CREATE FUNCTION cobros.f_sincronizar(p_origen text, p_id integer) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      e jsonb := cobros.f_estado_cobro(p_origen, p_id);
      v_monto numeric := (e ->> 'monto')::numeric;
      v_pagado boolean := e -> 'cobro' IS NOT NULL AND jsonb_typeof(e -> 'cobro') = 'object';
      v_recibo text := e -> 'cobro' ->> 'numero';
      v_exo boolean := COALESCE((e ->> 'exonerado')::boolean, false);
    BEGIN
      IF p_origen = 'SACRAMENTO' THEN
        UPDATE sacramentos.sacramentos SET estipendio = v_monto, estipendio_pagado = v_pagado, estipendio_exonerado = v_exo, estipendio_recibo = v_recibo WHERE id_sacramento = p_id;
      ELSIF p_origen = 'INTENCION' THEN
        UPDATE misas.intenciones SET ofrenda = v_monto, pagado = v_pagado, recibo = v_recibo WHERE id_intencion = p_id;
      ELSE
        UPDATE sacramentos.certificados SET monto = v_monto, pagado = v_pagado, exonerado = v_exo WHERE id_certificado = p_id;
      END IF;
    END $$;
    REVOKE ALL ON FUNCTION cobros.f_sincronizar(text, integer) FROM PUBLIC, pc_app;

    -- La sigla identifica a la parroquia en los recibos automáticos. Si falta, se propone una con las
    -- iniciales de su nombre, sin repetir la de otra parroquia.
    CREATE FUNCTION cobros.f_sigla(p_parroquia integer) RETURNS varchar
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_sigla varchar;
      v_base text;
      v_n integer := 1;
    BEGIN
      SELECT sigla INTO v_sigla FROM parroquia.parroquias WHERE id_parroquia = p_parroquia;
      IF v_sigla IS NOT NULL THEN RETURN v_sigla; END IF;
      SELECT left(string_agg(left(w, 1), ''), 5) INTO v_base
        FROM (SELECT p FROM parroquia.parroquias, LATERAL regexp_split_to_table(upper(extensiones.unaccent(nombre)), '[^A-Z0-9]+') p
               WHERE id_parroquia = p_parroquia) x(w)
       WHERE w <> '' AND w NOT IN ('PARROQUIA', 'DE', 'DEL', 'LA', 'EL', 'LOS', 'LAS', 'Y');
      v_base := COALESCE(NULLIF(v_base, ''), 'PAR');
      v_sigla := v_base;
      WHILE length(v_sigla) < 2 OR EXISTS (SELECT 1 FROM parroquia.parroquias WHERE sigla = v_sigla) LOOP
        v_n := v_n + 1;
        v_sigla := v_base || v_n;
      END LOOP;
      UPDATE parroquia.parroquias SET sigla = v_sigla WHERE id_parroquia = p_parroquia;
      RETURN v_sigla;
    END $$;
    REVOKE ALL ON FUNCTION cobros.f_sigla(integer) FROM PUBLIC, pc_app;

    CREATE FUNCTION cobros.f_parametros() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('hoy', current_date,
        'sigla', (SELECT sigla FROM parroquia.parroquias WHERE id_parroquia = workflow.f_ctx_parroquia()),
        'medios', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'requiere_referencia', (c.atributos ->> 'requiere_referencia')::boolean) ORDER BY c.orden), '[]'::jsonb) FROM parametricas.f_clasificador('MEDIO_PAGO') c),
        'talonarios', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id_talonario, 'nombre', t.nombre, 'tipo', t.tipo, 'siguiente', t.siguiente, 'digitos', t.digitos, 'desde', t.desde, 'hasta', t.hasta,
                         'descripcion', CASE WHEN t.tipo = 'PREIMPRESO' THEN format('Preimpreso, sigue el %s', lpad(t.siguiente::text, t.digitos, '0')) ELSE 'Automático' END) ORDER BY t.tipo DESC, t.nombre), '[]'::jsonb)
                         FROM cobros.talonarios t WHERE t.id_parroquia = workflow.f_ctx_parroquia() AND t.estado = 'ACTIVO'),
        'puede_talonarios', workflow.f_obtener_siguiente_estado('INICIAL', 'CREAR_TALONARIO', 'TALONARIOS') IS NOT NULL,
        'puede_anular_recibo', workflow.f_obtener_siguiente_estado('ACTIVO', 'ANULAR_RECIBO', 'TALONARIOS') IS NOT NULL)
    $$;

    CREATE FUNCTION cobros.f_listar_talonarios()
    RETURNS TABLE (id integer, nombre varchar, tipo varchar, codigo varchar, desde bigint, hasta bigint, digitos integer, siguiente bigint, usados bigint, anulados bigint,
                   estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT t.id_talonario, t.nombre, t.tipo, t.codigo, t.desde, t.hasta, t.digitos, t.siguiente,
             (SELECT count(*) FROM cobros.recibos r WHERE r.id_talonario = t.id_talonario AND r.estado = 'USADO'),
             (SELECT count(*) FROM cobros.recibos r WHERE r.id_talonario = t.id_talonario AND r.estado = 'ANULADO'),
             t.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('TALONARIOS', t.estado) a WHERE a.transaccion <> 'ANULAR_RECIBO')
        FROM cobros.talonarios t JOIN workflow.wf_estados e ON e.tabla = 'TALONARIOS' AND e.estado = t.estado
       WHERE t.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_obtener_siguiente_estado('ACTIVO', 'ANULAR_RECIBO', 'TALONARIOS') IS NOT NULL
       ORDER BY t.estado, t.fecha_creado DESC
    $$;

    CREATE FUNCTION cobros.f_listar_recibos_anulados()
    RETURNS TABLE (numero varchar, talonario varchar, motivo varchar, usuario text, fecha_anulacion timestamptz)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT r.numero, t.nombre, r.motivo, u.nombres || ' ' || u.apellidos, r.fecha_anulacion
        FROM cobros.recibos r JOIN cobros.talonarios t ON t.id_talonario = r.id_talonario LEFT JOIN workflow.wf_usuario u ON u.id_usuario = r.id_anulado_por
       WHERE r.id_parroquia = workflow.f_ctx_parroquia() AND r.estado = 'ANULADO'
         AND workflow.f_obtener_siguiente_estado('ACTIVO', 'ANULAR_RECIBO', 'TALONARIOS') IS NOT NULL
       ORDER BY r.fecha_anulacion DESC LIMIT 200
    $$;

    CREATE FUNCTION cobros.f_listar_cobros(p_desde date, p_hasta date)
    RETURNS TABLE (id_cobro integer, fecha timestamptz, numero varchar, concepto varchar, detalle text, origen varchar, id_origen integer, monto numeric, monto_arancel numeric, medio varchar, referencia varchar, cajero text,
                   automatico boolean, motivo varchar, estado varchar, estado_descripcion varchar, estado_tono varchar, puede_anular boolean)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT x.id_cobro, x.fecha, r.numero, x.concepto, (cobros.f_base(x.origen, x.id_origen)).detalle, x.origen, x.id_origen, x.monto, x.monto_arancel, m.nombre, x.referencia,
             u.nombres || ' ' || u.apellidos, t.tipo = 'AUTOMATICO', x.motivo, x.estado, e.descripcion, e.tono,
             x.estado = 'REGISTRADO' AND workflow.f_obtener_siguiente_estado('REGISTRADO', 'ANULAR_COBRO', 'COBROS') IS NOT NULL
        FROM cobros.cobros x
        JOIN cobros.recibos r ON r.id_recibo = x.id_recibo JOIN cobros.talonarios t ON t.id_talonario = r.id_talonario
        JOIN parametricas.par_clasificador m ON m.id_clasificador = x.medio
        JOIN workflow.wf_usuario u ON u.id_usuario = x.id_cajero
        JOIN workflow.wf_estados e ON e.tabla = 'COBROS' AND e.estado = x.estado
       WHERE x.id_parroquia = workflow.f_ctx_parroquia() AND x.fecha::date BETWEEN p_desde AND p_hasta
         AND workflow.f_obtener_siguiente_estado('INICIAL', 'REGISTRAR_COBRO', 'COBROS') IS NOT NULL
       ORDER BY x.fecha DESC
    $$;

    CREATE FUNCTION cobros.f_listar_ajustes()
    RETURNS TABLE (id_ajuste integer, concepto text, detalle text, origen varchar, id_origen integer, monto_arancel numeric, monto numeric, motivo varchar, solicitante text, fecha_solicitud timestamptz,
                   estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT a.id_ajuste, (cobros.f_base(a.origen, a.id_origen)).concepto, (cobros.f_base(a.origen, a.id_origen)).detalle, a.origen, a.id_origen, a.monto_arancel, a.monto, a.motivo,
             u.nombres || ' ' || u.apellidos, a.fecha_solicitud, a.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('AJUSTES_COBRO', a.estado) x)
        FROM cobros.ajustes a JOIN workflow.wf_estados e ON e.tabla = 'AJUSTES_COBRO' AND e.estado = a.estado
        LEFT JOIN workflow.wf_usuario u ON u.id_usuario = a.id_solicitado_por
       WHERE a.id_parroquia = workflow.f_ctx_parroquia() AND a.estado <> 'REEMPLAZADO'
         AND (workflow.f_tiene_rol('COBROS_GESTION') OR workflow.f_tiene_rol('AJUSTES_AUTORIZAR'))
       ORDER BY a.estado <> 'SOLICITADO', a.fecha_solicitud DESC LIMIT 200
    $$;

    CREATE FUNCTION cobros.f_contar_ajustes() RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*)::integer FROM cobros.ajustes WHERE id_parroquia = workflow.f_ctx_parroquia() AND estado = 'SOLICITADO'
    $$;
    INSERT INTO workflow.wf_accesos_directos (modulo, titulo, descripcion, ruta, icono, funcion_contador, etiqueta_contador, orden)
    VALUES ('COBROS', 'Ajustes de monto', 'Descuentos y exoneraciones por autorizar', '/cobros/ajustes', 'request_quote', 'cobros.f_contar_ajustes', 'por autorizar', 8);
    INSERT INTO workflow.wf_roles_accesos (rol, id_acceso) SELECT 'AJUSTES_AUTORIZAR', id_acceso FROM workflow.wf_accesos_directos WHERE ruta = '/cobros/ajustes';

    CREATE FUNCTION cobros.f_comprobante(p_id integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('numero', r.numero, 'automatico', t.tipo = 'AUTOMATICO', 'fecha', to_char(x.fecha AT TIME ZONE 'America/La_Paz', 'DD/MM/YYYY HH24:MI'), 'concepto', x.concepto,
        'detalle', (cobros.f_base(x.origen, x.id_origen)).detalle, 'monto', x.monto, 'monto_arancel', x.monto_arancel, 'medio', m.nombre, 'referencia', x.referencia,
        'cajero', u.nombres || ' ' || u.apellidos, 'parroquia', p.nombre, 'direccion', p.direccion, 'estado', x.estado)
        FROM cobros.cobros x
        JOIN cobros.recibos r ON r.id_recibo = x.id_recibo JOIN cobros.talonarios t ON t.id_talonario = r.id_talonario
        JOIN parametricas.par_clasificador m ON m.id_clasificador = x.medio
        JOIN workflow.wf_usuario u ON u.id_usuario = x.id_cajero
        JOIN parroquia.parroquias p ON p.id_parroquia = x.id_parroquia
       WHERE x.id_cobro = p_id AND x.id_parroquia = workflow.f_ctx_parroquia()
         AND workflow.f_obtener_siguiente_estado('INICIAL', 'REGISTRAR_COBRO', 'COBROS') IS NOT NULL
    $$;

    -- ---------------------------------------------------------------- talonarios
    CREATE PROCEDURE cobros.p_gestion_talonario(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      t cobros.talonarios%ROWTYPE;
      v_sig varchar;
      v_tipo text := j ->> 'tipo';
      v_codigo text := upper(NULLIF(btrim(j ->> 'codigo'), ''));
      v_desde text := NULLIF(btrim(j ->> 'desde'), '');
      v_hasta text := NULLIF(btrim(j ->> 'hasta'), '');
      v_sigla text := upper(NULLIF(btrim(j ->> 'sigla'), ''));
      v_num text;
      v_siguiente bigint;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO t FROM cobros.talonarios WHERE id_talonario = NULLIF(j ->> 'id_talonario', '')::integer AND id_parroquia = v_p FOR UPDATE;

      IF v_tr = 'EDITAR_SIGLA' THEN
        IF workflow.f_obtener_siguiente_estado('INICIAL', v_tr, 'TALONARIOS') IS NULL THEN ${DENEGADO} END IF;
        IF COALESCE(v_sigla, '') !~ '^[A-Z0-9]{2,8}$' THEN notificacion := 'La sigla debe tener de 2 a 8 letras o números'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM parroquia.parroquias WHERE sigla = v_sigla AND id_parroquia <> v_p) THEN notificacion := 'Esa sigla ya la usa otra parroquia'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM cobros.recibos r JOIN cobros.talonarios x ON x.id_talonario = r.id_talonario WHERE x.id_parroquia = v_p AND x.tipo = 'AUTOMATICO')
           AND v_sigla IS DISTINCT FROM (SELECT sigla FROM parroquia.parroquias WHERE id_parroquia = v_p) THEN
          notificacion := 'La sigla no se cambia cuando ya se emitieron recibos automáticos'; RETURN;
        END IF;
        UPDATE parroquia.parroquias SET sigla = v_sigla WHERE id_parroquia = v_p;
        correcto := true; codigoresultado := 200; datoadicional := v_p; notificacion := 'Sigla guardada'; RETURN;
      END IF;

      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(t.estado, 'INICIAL'), v_tr, 'TALONARIOS');
      IF v_sig IS NULL OR (t.id_talonario IS NULL AND v_tr <> 'CREAR_TALONARIO') THEN ${DENEGADO} END IF;

      IF v_tr = 'ANULAR_RECIBO' THEN
        IF t.tipo <> 'PREIMPRESO' THEN notificacion := 'Un recibo automático se anula anulando su cobro'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
        IF COALESCE(j ->> 'numero', '') !~ '^[0-9]+$' OR (j ->> 'numero')::bigint NOT BETWEEN t.desde AND t.hasta THEN
          notificacion := format('El número debe estar entre %s y %s', lpad(t.desde::text, t.digitos, '0'), lpad(t.hasta::text, t.digitos, '0')); RETURN;
        END IF;
        v_num := lpad((j ->> 'numero')::bigint::text, t.digitos, '0');
        IF EXISTS (SELECT 1 FROM cobros.recibos WHERE id_parroquia = v_p AND numero = v_num) THEN notificacion := 'Ese número ya fue usado o anulado'; RETURN; END IF;
        INSERT INTO cobros.recibos (id_parroquia, id_talonario, numero, estado, motivo, id_anulado_por, fecha_anulacion)
        VALUES (v_p, t.id_talonario, v_num, 'ANULADO', btrim(j ->> 'motivo'), workflow.f_ctx_usuario(), now())
        RETURNING id_recibo INTO datoadicional;
        v_siguiente := cobros.f_siguiente_preimpreso(t.id_talonario);
        UPDATE cobros.talonarios SET siguiente = COALESCE(v_siguiente, hasta + 1), estado = CASE WHEN v_siguiente IS NULL THEN 'AGOTADO' ELSE estado END WHERE id_talonario = t.id_talonario;
        correcto := true; codigoresultado := 200; notificacion := format('Recibo %s anulado', v_num); RETURN;
      END IF;

      IF v_tr = 'CREAR_TALONARIO' THEN
        IF length(btrim(COALESCE(j ->> 'nombre', ''))) < 2 THEN notificacion := 'Indique un nombre para el talonario'; RETURN; END IF;
        IF v_tipo = 'AUTOMATICO' THEN
          IF COALESCE(v_codigo, '') !~ '^[A-Z0-9]{2,8}$' THEN notificacion := 'El código debe tener de 2 a 8 letras o números'; RETURN; END IF;
          IF EXISTS (SELECT 1 FROM cobros.talonarios WHERE id_parroquia = v_p AND codigo = v_codigo) THEN notificacion := 'Ya existe un talonario con ese código'; RETURN; END IF;
          PERFORM cobros.f_sigla(v_p);
          INSERT INTO cobros.talonarios (id_parroquia, tipo, nombre, codigo, estado, transaccion, id_creado_por)
          VALUES (v_p, 'AUTOMATICO', btrim(j ->> 'nombre'), v_codigo, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING id_talonario INTO datoadicional;
        ELSIF v_tipo = 'PREIMPRESO' THEN
          IF COALESCE(v_desde, '') !~ '^[0-9]{1,15}$' OR COALESCE(v_hasta, '') !~ '^[0-9]{1,15}$' OR v_hasta::bigint < v_desde::bigint THEN
            notificacion := 'Indique la numeración: desde y hasta, sólo con dígitos'; RETURN;
          END IF;
          IF EXISTS (SELECT 1 FROM cobros.talonarios x WHERE x.id_parroquia = v_p AND x.tipo = 'PREIMPRESO' AND x.desde <= v_hasta::bigint AND x.hasta >= v_desde::bigint) THEN
            notificacion := 'Esa numeración se cruza con la de otro talonario'; RETURN;
          END IF;
          INSERT INTO cobros.talonarios (id_parroquia, tipo, nombre, desde, hasta, digitos, siguiente, estado, transaccion, id_creado_por)
          VALUES (v_p, 'PREIMPRESO', btrim(j ->> 'nombre'), v_desde::bigint, v_hasta::bigint, GREATEST(length(v_desde), length(v_hasta)), v_desde::bigint, v_sig, v_tr, workflow.f_ctx_usuario())
          RETURNING id_talonario INTO datoadicional;
        ELSE
          notificacion := 'Elija el tipo de talonario'; RETURN;
        END IF;
        correcto := true; codigoresultado := 200; notificacion := 'Talonario creado'; RETURN;
      END IF;

      UPDATE cobros.talonarios SET estado = v_sig, transaccion = v_tr WHERE id_talonario = t.id_talonario;
      correcto := true; codigoresultado := 200; datoadicional := t.id_talonario; notificacion := 'Talonario actualizado';
    END $procedure$;

    CREATE FUNCTION cobros.f_siguiente_preimpreso(p_talonario integer) RETURNS bigint
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT min(n) FROM cobros.talonarios t, generate_series(t.desde, t.hasta) n
       WHERE t.id_talonario = p_talonario
         AND NOT EXISTS (SELECT 1 FROM cobros.recibos r WHERE r.id_parroquia = t.id_parroquia AND r.numero = lpad(n::text, t.digitos, '0'))
    $$;

    -- ---------------------------------------------------------------- ajustes
    CREATE PROCEDURE cobros.p_gestion_ajuste(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      a cobros.ajustes%ROWTYPE;
      v_sig varchar;
      v_origen text := j ->> 'origen';
      v_id integer := NULLIF(j ->> 'id_origen', '')::integer;
      v_monto numeric := NULLIF(j ->> 'monto', '')::numeric;
      v_motivo text := btrim(COALESCE(j ->> 'motivo', ''));
      b record;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO a FROM cobros.ajustes WHERE id_ajuste = NULLIF(j ->> 'id_ajuste', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(a.estado, 'INICIAL'), v_tr, 'AJUSTES_COBRO');
      IF v_sig IS NULL OR (a.id_ajuste IS NULL AND v_tr NOT IN ('SOLICITAR_AJUSTE', 'FIJAR_MONTO')) THEN ${DENEGADO} END IF;

      IF v_tr IN ('SOLICITAR_AJUSTE', 'FIJAR_MONTO') THEN
        SELECT * INTO b FROM cobros.f_base(v_origen, v_id);
        IF NOT COALESCE(b.existe, false) OR NOT b.vigente THEN notificacion := 'El registro no existe o está anulado'; RETURN; END IF;
        IF b.monto IS NULL THEN notificacion := 'Primero el párroco debe definir este concepto en Aranceles'; RETURN; END IF;
        IF cobros.f_tiene_cobro(v_origen, v_id) THEN notificacion := 'Ya se cobró: anule el cobro primero'; RETURN; END IF;
        IF v_monto IS NULL OR v_monto < 0 THEN notificacion := 'Indique el monto'; RETURN; END IF;
        IF v_monto = b.monto THEN notificacion := 'Ese monto es igual al del arancel'; RETURN; END IF;
        IF length(v_motivo) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
        IF v_tr = 'SOLICITAR_AJUSTE' AND EXISTS (SELECT 1 FROM cobros.ajustes WHERE origen = v_origen AND id_origen = v_id AND estado IN ('SOLICITADO', 'APROBADO')) THEN
          notificacion := 'Ya hay un ajuste para este cobro'; RETURN;
        END IF;
        UPDATE cobros.ajustes SET estado = 'REEMPLAZADO', transaccion = v_tr, id_resuelto_por = workflow.f_ctx_usuario(), fecha_resuelto = now()
         WHERE origen = v_origen AND id_origen = v_id AND estado IN ('SOLICITADO', 'APROBADO');
        INSERT INTO cobros.ajustes (id_parroquia, origen, id_origen, monto_arancel, monto, motivo, estado, transaccion, id_solicitado_por, id_resuelto_por, fecha_resuelto)
        VALUES (v_p, v_origen, v_id, b.monto, round(v_monto, 2), left(v_motivo, 300), v_sig, v_tr, workflow.f_ctx_usuario(),
                CASE WHEN v_sig = 'APROBADO' THEN workflow.f_ctx_usuario() END, CASE WHEN v_sig = 'APROBADO' THEN now() END)
        RETURNING id_ajuste INTO datoadicional;
        PERFORM cobros.f_sincronizar(v_origen, v_id);
        correcto := true; codigoresultado := 200;
        notificacion := CASE v_tr WHEN 'SOLICITAR_AJUSTE' THEN 'Pedido enviado al párroco' ELSE 'Monto fijado' END;
        RETURN;
      END IF;

      IF cobros.f_tiene_cobro(a.origen, a.id_origen) THEN notificacion := 'Ya se cobró: anule el cobro primero'; RETURN; END IF;
      UPDATE cobros.ajustes SET estado = v_sig, transaccion = v_tr, id_resuelto_por = workflow.f_ctx_usuario(), fecha_resuelto = now() WHERE id_ajuste = a.id_ajuste;
      PERFORM cobros.f_sincronizar(a.origen, a.id_origen);
      correcto := true; codigoresultado := 200; datoadicional := a.id_ajuste;
      notificacion := CASE v_tr WHEN 'APROBAR_AJUSTE' THEN 'Monto autorizado' ELSE 'Pedido rechazado: se cobra el arancel' END;
    END $procedure$;

    -- ---------------------------------------------------------------- cobros
    CREATE PROCEDURE cobros.p_gestion_cobro(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      c cobros.cobros%ROWTYPE;
      t cobros.talonarios%ROWTYPE;
      v_sig varchar;
      v_origen text := j ->> 'origen';
      v_id integer := NULLIF(j ->> 'id_origen', '')::integer;
      v_medio record;
      v_ref text := NULLIF(btrim(j ->> 'referencia'), '');
      v_num text;
      v_gestion integer := extract(year FROM now() AT TIME ZONE 'America/La_Paz')::integer;
      v_ultimo integer;
      v_recibo integer;
      v_siguiente bigint;
      v_ajuste integer;
      e jsonb;
      b record;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO c FROM cobros.cobros WHERE id_cobro = NULLIF(j ->> 'id_cobro', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(c.estado, 'INICIAL'), v_tr, 'COBROS');
      IF v_sig IS NULL OR (c.id_cobro IS NULL AND v_tr <> 'REGISTRAR_COBRO') THEN ${DENEGADO} END IF;

      IF v_tr = 'ANULAR_COBRO' THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
        UPDATE cobros.cobros SET estado = v_sig, transaccion = v_tr, motivo = left(btrim(j ->> 'motivo'), 300), id_anulado_por = workflow.f_ctx_usuario(), fecha_anulacion = now() WHERE id_cobro = c.id_cobro;
        UPDATE cobros.recibos SET estado = 'ANULADO', motivo = left(btrim(j ->> 'motivo'), 300), id_anulado_por = workflow.f_ctx_usuario(), fecha_anulacion = now() WHERE id_recibo = c.id_recibo;
        PERFORM cobros.f_sincronizar(c.origen, c.id_origen);
        correcto := true; codigoresultado := 200; datoadicional := c.id_cobro; notificacion := 'Cobro anulado; el número de recibo queda inutilizado'; RETURN;
      END IF;

      SELECT * INTO b FROM cobros.f_base(v_origen, v_id);
      IF NOT COALESCE(b.existe, false) OR NOT b.vigente THEN notificacion := 'El registro no existe o está anulado'; RETURN; END IF;
      e := cobros.f_estado_cobro(v_origen, v_id);
      IF (e ->> 'sin_configurar')::boolean THEN notificacion := 'No se puede cobrar: el párroco debe definir este concepto en Aranceles'; RETURN; END IF;
      IF (e ->> 'monto')::numeric = 0 THEN notificacion := 'Este servicio no se cobra'; RETURN; END IF;
      IF cobros.f_tiene_cobro(v_origen, v_id) THEN notificacion := 'Ya tiene un cobro registrado'; RETURN; END IF;

      SELECT m.id, (m.atributos ->> 'requiere_referencia')::boolean AS requiere INTO v_medio FROM parametricas.f_clasificador('MEDIO_PAGO') m WHERE m.id = NULLIF(j ->> 'medio', '')::integer;
      IF v_medio.id IS NULL THEN notificacion := 'Elija el medio de pago'; RETURN; END IF;
      IF v_medio.requiere AND v_ref IS NULL THEN notificacion := 'Indique el número de referencia o comprobante'; RETURN; END IF;

      SELECT * INTO t FROM cobros.talonarios WHERE id_talonario = NULLIF(j ->> 'id_talonario', '')::integer AND id_parroquia = v_p AND estado = 'ACTIVO' FOR UPDATE;
      IF t.id_talonario IS NULL THEN
        IF (SELECT count(*) FROM cobros.talonarios WHERE id_parroquia = v_p AND estado = 'ACTIVO') > 1 THEN notificacion := 'Elija el talonario'; RETURN; END IF;
        SELECT * INTO t FROM cobros.talonarios WHERE id_parroquia = v_p AND estado = 'ACTIVO' FOR UPDATE;
      END IF;
      IF t.id_talonario IS NULL THEN
        -- Sin talonarios configurados, la parroquia emite recibos automáticos con su sigla.
        PERFORM cobros.f_sigla(v_p);
        INSERT INTO cobros.talonarios (id_parroquia, tipo, nombre, codigo, estado, transaccion, id_creado_por)
        VALUES (v_p, 'AUTOMATICO', 'Recibos automáticos', 'REC', 'ACTIVO', 'CREAR_TALONARIO', workflow.f_ctx_usuario())
        ON CONFLICT (id_parroquia, codigo) DO UPDATE SET estado = 'ACTIVO' RETURNING * INTO t;
      END IF;

      IF t.tipo = 'AUTOMATICO' THEN
        INSERT INTO cobros.correlativos (id_talonario, gestion, ultimo) VALUES (t.id_talonario, v_gestion, 1)
        ON CONFLICT (id_talonario, gestion) DO UPDATE SET ultimo = cobros.correlativos.ultimo + 1 RETURNING ultimo INTO v_ultimo;
        v_num := format('%s-%s-%s-%s', cobros.f_sigla(v_p), t.codigo, v_gestion, lpad(v_ultimo::text, 6, '0'));
      ELSE
        v_num := COALESCE(NULLIF(btrim(j ->> 'numero'), ''), t.siguiente::text);
        IF v_num !~ '^[0-9]+$' OR v_num::bigint NOT BETWEEN t.desde AND t.hasta THEN
          notificacion := format('El número debe estar entre %s y %s', lpad(t.desde::text, t.digitos, '0'), lpad(t.hasta::text, t.digitos, '0')); RETURN;
        END IF;
        v_num := lpad(v_num::bigint::text, t.digitos, '0');
        IF EXISTS (SELECT 1 FROM cobros.recibos WHERE id_parroquia = v_p AND numero = v_num) THEN notificacion := format('El recibo %s ya fue usado o anulado', v_num); RETURN; END IF;
      END IF;

      INSERT INTO cobros.recibos (id_parroquia, id_talonario, numero, estado) VALUES (v_p, t.id_talonario, v_num, 'USADO') RETURNING id_recibo INTO v_recibo;
      IF t.tipo = 'PREIMPRESO' THEN
        v_siguiente := cobros.f_siguiente_preimpreso(t.id_talonario);
        UPDATE cobros.talonarios SET siguiente = COALESCE(v_siguiente, hasta + 1), estado = CASE WHEN v_siguiente IS NULL THEN 'AGOTADO' ELSE estado END WHERE id_talonario = t.id_talonario;
      END IF;
      SELECT id_ajuste INTO v_ajuste FROM cobros.ajustes WHERE origen = v_origen AND id_origen = v_id AND estado = 'APROBADO';
      INSERT INTO cobros.cobros (id_parroquia, origen, id_origen, concepto, monto_arancel, monto, id_ajuste, medio, referencia, id_recibo, id_cajero, estado, transaccion)
      VALUES (v_p, v_origen, v_id, left(b.concepto, 160), b.monto, (e ->> 'monto')::numeric, v_ajuste, v_medio.id, v_ref, v_recibo, workflow.f_ctx_usuario(), v_sig, v_tr)
      RETURNING id_cobro INTO datoadicional;
      PERFORM cobros.f_sincronizar(v_origen, v_id);
      correcto := true; codigoresultado := 200; notificacion := format('Cobro registrado. Recibo %s', v_num);
    END $procedure$;

    -- A quién se propone como firmante de un certificado: el párroco, si está en el clero.
    CREATE FUNCTION sacramentos.f_firmante_sugerido() RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.nombres || ' ' || c.apellidos FROM parroquia.clero c
        LEFT JOIN workflow.wf_perfiles_usuario pu ON pu.id_usuario = c.id_usuario AND pu.id_parroquia = c.id_parroquia AND pu.perfil = 'PARROCO' AND pu.estado_wf = 'ACTIVO'
        JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo AND t.codigo IN ('SACERDOTE', 'OBISPO')
       WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND c.estado = 'ACTIVO' AND c.origen = 'PROPIO'
       ORDER BY pu.id_perfil_usuario IS NULL, c.id_clero LIMIT 1
    $$;

    -- ---------------------------------------------------------------- directorio de sedes completo
    -- Para elegir una parroquia cualquiera, ya sea que use o no el sistema. f_buscar_sede sólo ofrece las libres.
    CREATE FUNCTION parametricas.f_directorio_sedes(p_buscar varchar, p_circunscripcion integer DEFAULT NULL)
    RETURNS TABLE (id integer, nombre varchar, etiqueta text, descripcion varchar, id_circunscripcion integer)
    LANGUAGE sql STABLE AS $$
      SELECT s.id_sede, s.nombre, s.nombre || COALESCE(' — ' || v.nombre, ''), e.nombre, s.id_circunscripcion
        FROM parametricas.par_sedes s
        JOIN parametricas.par_clasificador t ON t.id_clasificador = s.tipo AND (t.atributos ->> 'suscribible')::boolean
        JOIN parametricas.par_eclesiastico e ON e.id_circunscripcion = s.id_circunscripcion
        LEFT JOIN parametricas.par_eclesiastico v ON v.id_circunscripcion = s.id_vicaria
       WHERE s.estado = 'ACTIVO' AND (p_circunscripcion IS NULL OR s.id_circunscripcion = p_circunscripcion)
         AND extensiones.unaccent(lower(s.nombre || ' ' || COALESCE(v.nombre, ''))) LIKE '%' || extensiones.unaccent(lower(btrim(COALESCE(p_buscar, '')))) || '%'
       ORDER BY s.nombre
    $$;
  `);

  for (const [tabla, [estados, transacciones]] of Object.entries(TABLAS)) {
    estados.forEach(([e, d, t], i) => pgm.sql(`INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES (${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i});`));
    transacciones.forEach(([tr, desc, icono, transiciones, roles, titular = false], i) => {
      pgm.sql(`INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden, solo_titular) VALUES (${q(tabla)}, ${q(tr)}, ${q(desc)}, ${q(icono)}, ${i + 1}, ${titular});`);
      for (const [a, b] of transiciones) pgm.sql(`INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES (${q(tabla)}, ${q(a)}, ${q(tr)}, ${q(b)});`);
      for (const r of roles) pgm.sql(`INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES (${q(r)}, ${q(tabla)}, ${q(tr)});`);
    });
  }

  pgm.sql(sacramentoNuevo);
  pgm.sql(detalleSacNuevo);
  pgm.sql(certificadoNuevo);
  pgm.sql(detalleCerNuevo);
  pgm.sql(intencionNueva);
  pgm.sql(detalleMisaNuevo);
};

export const down = (pgm) => {
  pgm.sql(sacramentoOriginal);
  pgm.sql(detalleSacOriginal);
  pgm.sql(certificadoOriginal);
  pgm.sql(detalleCerOriginal);
  pgm.sql(intencionOriginal);
  pgm.sql(detalleMisaOriginal);
  pgm.sql(`
    DROP FUNCTION parametricas.f_directorio_sedes(varchar, integer), sacramentos.f_firmante_sugerido();
    DELETE FROM workflow.wf_roles_accesos WHERE id_acceso IN (SELECT id_acceso FROM workflow.wf_accesos_directos WHERE ruta = '/cobros/ajustes');
    DELETE FROM workflow.wf_accesos_directos WHERE ruta = '/cobros/ajustes';
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu IN (47, 48, 49);
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (47, 48, 49);
    DELETE FROM workflow.wf_menus WHERE nro_menu = 46;
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN ('COBROS', 'AJUSTES_COBRO', 'TALONARIOS');
    DELETE FROM workflow.wf_transiciones WHERE tabla IN ('COBROS', 'AJUSTES_COBRO', 'TALONARIOS');
    DELETE FROM workflow.wf_transacciones WHERE tabla IN ('COBROS', 'AJUSTES_COBRO', 'TALONARIOS');
    DELETE FROM workflow.wf_estados WHERE tabla IN ('COBROS', 'AJUSTES_COBRO', 'TALONARIOS');
    DELETE FROM workflow.wf_tablas WHERE tabla IN ('COBROS', 'AJUSTES_COBRO', 'TALONARIOS');
    DELETE FROM workflow.wf_perfiles_roles WHERE rol IN ('COBROS_GESTION', 'AJUSTES_AUTORIZAR', 'TALONARIOS_GESTION');
    DELETE FROM workflow.wf_roles WHERE rol IN ('COBROS_GESTION', 'AJUSTES_AUTORIZAR', 'TALONARIOS_GESTION');
    DELETE FROM workflow.wf_modulos WHERE modulo = 'COBROS';
    DROP SCHEMA cobros CASCADE;
    DELETE FROM comun.persona_referencias WHERE (esquema, tabla, columna) IN (('sacramentos', 'certificados', 'id_solicitante'), ('misas', 'intenciones', 'id_solicitante'));
    ALTER TABLE misas.intenciones DROP COLUMN id_solicitante;
    ALTER TABLE sacramentos.certificados DROP COLUMN id_solicitante;
    ALTER TABLE sacramentos.sacramentos DROP COLUMN id_templo;
    ALTER TABLE parroquia.parroquias DROP COLUMN sigla;
    UPDATE parametricas.par_clasificador h SET atributos = h.atributos - 'concepto_estipendio' - 'concepto_certificado'
      FROM parametricas.par_clasificador g WHERE g.id_clasificador = h.id_padre AND g.codigo = 'TIPO_SACRAMENTO' AND h.codigo IN ('PRIMERA_COMUNION', 'UNCION_ENFERMOS', 'CONFIRMACION');
    DELETE FROM parroquia.aranceles WHERE concepto IN (SELECT h.id_clasificador FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre WHERE g.codigo = 'CONCEPTO_ARANCEL' AND h.codigo IN ('PRIMERA_COMUNION', 'UNCION_ENFERMOS', 'CERT_OTROS'));
    DELETE FROM empresa.arancel_escala WHERE concepto IN (SELECT h.id_clasificador FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre WHERE g.codigo = 'CONCEPTO_ARANCEL' AND h.codigo IN ('PRIMERA_COMUNION', 'UNCION_ENFERMOS', 'CERT_OTROS'));
    DELETE FROM parametricas.par_clasificador h USING parametricas.par_clasificador g WHERE g.id_clasificador = h.id_padre AND g.codigo = 'CONCEPTO_ARANCEL' AND h.codigo IN ('PRIMERA_COMUNION', 'UNCION_ENFERMOS', 'CERT_OTROS');
    DELETE FROM parametricas.par_clasificador WHERE id_padre IN (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo = 'MEDIO_PAGO' AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo = 'MEDIO_PAGO' AND id_padre IS NULL;
  `);
};
