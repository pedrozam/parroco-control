// Ajustes pedidos antes de la Fase 7.
//
// Recibos: un cobro no se anula. Lo que se anula es el recibo mal llenado, y en el mismo paso se le
// asigna otro al cobro, que conserva su monto, fecha y cajero. Por eso un servicio ya cobrado no se puede
// anular.
//
// Participantes: padres, padrinos y testigos se guardan como feligreses. Si sólo se escribió el nombre, se
// registra a la persona sin documento y, si ya hay otra con exactamente ese nombre, queda una alerta en
// Posibles duplicados. Cuando luego se le agrega su CI, la alerta por documento y la fusión ya existentes
// la unen con su registro. Padre y madre completan además la ficha del sujeto si está vacía.
//
// Celebrante: se busca en el clero y en el directorio de sacerdotes; sólo si no aparece queda como texto.
// Un sacerdote del directorio se vincula directo en lo ya celebrado, porque sólo deja constancia y no da
// acceso; en lo que está por celebrarse se le invita y se vincula cuando acepta.
import { up as fusionUp } from './1831500000000_fusion-de-personas.js';
import { up as cleroUp } from './1832600000000_clero-colaboradores.js';
import { up as cobrosUp } from './1832900000000_cobros-y-talonarios.js';

export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, cobros, misas, sacramentos, comun, parroquia, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;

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
const COB = capturar(cobrosUp);
const CLE = capturar(cleroUp);
const FUS = capturar(fusionUp);

const sacramentoAntes = extraer(COB, 'CREATE OR REPLACE PROCEDURE sacramentos.p_gestion_sacramento(', FIN_PROC);
const certificadoAntes = extraer(COB, 'CREATE OR REPLACE PROCEDURE sacramentos.p_gestion_certificado(', FIN_PROC);
const intencionAntes = extraer(COB, 'CREATE OR REPLACE PROCEDURE misas.p_gestion_intencion(', FIN_PROC);
const detalleAntes = extraer(COB, 'CREATE OR REPLACE FUNCTION sacramentos.f_detalle(', '$$;');
const estadoAntes = reemplazable(extraer(COB, 'CREATE FUNCTION cobros.f_estado_cobro(', 'END $$;'));
const cobroAntes = reemplazable(extraer(COB, 'CREATE PROCEDURE cobros.p_gestion_cobro(', FIN_PROC));
const listarCobrosAntes = extraer(COB, 'CREATE FUNCTION cobros.f_listar_cobros(', '$$;');
const anuladosAntes = extraer(COB, 'CREATE FUNCTION cobros.f_listar_recibos_anulados(', '$$;');
const solicitudAntes = reemplazable(extraer(CLE, 'CREATE PROCEDURE misas.p_gestion_solicitud(', FIN_PROC));
const alertasAntes = FUS.slice(FUS.lastIndexOf('CREATE FUNCTION comun.f_listar_alertas()'), FUS.indexOf('$$;', FUS.lastIndexOf('CREATE FUNCTION comun.f_listar_alertas()')) + 3);

const CON_COBRO = `notificacion := 'Tiene un cobro registrado: anúlelo primero'; RETURN;`;
const CON_COBRO_NUEVO = `notificacion := 'Ya tiene un cobro registrado: no se puede anular ni modificar'; RETURN;`;
const certificadoNuevo = cambiar(certificadoAntes, [[CON_COBRO, CON_COBRO_NUEVO]]);
const intencionNueva = cambiar(intencionAntes, [[CON_COBRO, CON_COBRO_NUEVO]]);

const sacramentoNuevo = cambiar(sacramentoAntes, [
  [CON_COBRO, CON_COBRO_NUEVO],
  [`      v_templo integer := NULLIF(j ->> 'id_templo', '')::integer;`, `      v_templo integer := NULLIF(j ->> 'id_templo', '')::integer;
      v_directorio integer := NULLIF(j ->> 'id_usuario_directorio', '')::integer;
      v_texto_cel text := NULLIF(btrim(j ->> 'celebrante_texto'), '');
      v_invitado parroquia.directorio_clero%ROWTYPE;
      v_invitar boolean := false;
      v_part integer;
      v_hijo integer;`],
  [`notificacion := 'Sacramento anulado'; RETURN;`, `notificacion := 'Sacramento anulado';
        UPDATE parroquia.solicitudes_celebrante SET estado = 'CANCELADA', transaccion = 'CANCELAR_SOLICITUD', fecha_respuesta = now()
         WHERE id_sacramento = v_fila.id_sacramento AND estado = 'PENDIENTE';
        RETURN;`],
  [`      IF v_templo IS NOT NULL THEN
        SELECT t.nombre`, `      IF v_clero IS NULL AND v_directorio IS NOT NULL THEN
        SELECT d.* INTO v_invitado FROM parroquia.directorio_clero d JOIN parametricas.par_clasificador t ON t.id_clasificador = d.tipo
         WHERE d.id_usuario = v_directorio AND d.visible AND t.codigo IN (SELECT jsonb_array_elements_text(a -> 'ministros'));
        IF v_invitado.id_usuario IS NULL THEN notificacion := 'Elija un celebrante del directorio'; RETURN; END IF;
        IF v_sig IN ('CELEBRADO', 'REGISTRADO') THEN
          v_clero := parroquia.f_clero_del_directorio(v_p, v_directorio);
        ELSE
          v_invitar := true;
          v_texto_cel := v_invitado.nombres || ' ' || v_invitado.apellidos;
        END IF;
      ELSIF v_clero IS NULL AND v_texto_cel IS NOT NULL THEN
        v_clero := sacramentos.f_celebrante_por_nombre(v_texto_cel, a -> 'ministros', v_sig IN ('CELEBRADO', 'REGISTRADO'));
      END IF;
      IF v_clero IS NOT NULL THEN v_texto_cel := NULL; END IF;

      IF v_templo IS NOT NULL THEN
        SELECT t.nombre`],
  [`celebrante_texto = NULLIF(btrim(j ->> 'celebrante_texto'), ''),`, `celebrante_texto = v_texto_cel,`],
  [`        v_nom := NULLIF(btrim(x ->> 'nombre'), '');
        CONTINUE WHEN v_nom IS NULL;`, `        v_nom := NULLIF(btrim(x ->> 'nombre'), '');
        SELECT p.id_persona, COALESCE(v_nom, comun.f_nombre(p)) INTO v_part, v_nom FROM comun.personas p
         WHERE p.id_persona = NULLIF(x ->> 'id_persona', '')::integer AND p.id_parroquia IN (SELECT parroquia.f_parroquias_hermanas());
        IF NOT FOUND THEN v_part := NULL; v_nom := NULLIF(btrim(x ->> 'nombre'), ''); END IF;
        CONTINUE WHEN v_nom IS NULL;`],
  [`        INSERT INTO sacramentos.participantes (id_sacramento, rol, nombre_cif, id_persona)
        VALUES (v_id, v_rol.id, extensiones.pgp_sym_encrypt(v_nom, v_clave, 'cipher-algo=aes256, s2k-mode=1'), NULLIF(x ->> 'id_persona', '')::integer);`,
  `        IF v_part IS NULL THEN v_part := comun.f_persona_de_nombre(v_nom); END IF;
        INSERT INTO sacramentos.participantes (id_sacramento, rol, nombre_cif, id_persona)
        VALUES (v_id, v_rol.id, extensiones.pgp_sym_encrypt(v_nom, v_clave, 'cipher-algo=aes256, s2k-mode=1'), v_part);
        -- Padre y madre completan la ficha del hijo; lo que ya tenía no se reemplaza.
        v_hijo := CASE WHEN v_rol.codigo IN ('PADRE', 'MADRE', 'PADRE_ESPOSO', 'MADRE_ESPOSO') THEN v_persona
                       WHEN v_rol.codigo IN ('PADRE_ESPOSA', 'MADRE_ESPOSA') THEN v_persona2 END;
        IF v_part IS NOT NULL AND v_hijo IS NOT NULL AND v_part <> v_hijo THEN
          UPDATE comun.personas SET id_padre = CASE WHEN v_rol.codigo LIKE 'PADRE%' THEN v_part ELSE id_padre END,
                 id_madre = CASE WHEN v_rol.codigo LIKE 'MADRE%' THEN v_part ELSE id_madre END,
                 transaccion = 'EDITAR_PERSONA', id_modificado_por = v_usuario, fecha_modificado = now()
           WHERE id_persona = v_hijo AND CASE WHEN v_rol.codigo LIKE 'PADRE%' THEN id_padre IS NULL AND id_madre IS DISTINCT FROM v_part
                                              ELSE id_madre IS NULL AND id_padre IS DISTINCT FROM v_part END;
        END IF;`],
  [`      -- La catequesis exigida avisa pero no bloquea.`, `      -- Si cambió el celebrante, la invitación anterior ya no corre.
      UPDATE parroquia.solicitudes_celebrante s SET estado = 'CANCELADA', transaccion = 'CANCELAR_SOLICITUD', fecha_respuesta = now()
        FROM parroquia.directorio_clero d
       WHERE d.id_usuario = s.id_usuario AND s.id_sacramento = v_id AND s.estado = 'PENDIENTE'
         AND (v_clero IS NOT NULL OR v_texto_cel IS DISTINCT FROM d.nombres || ' ' || d.apellidos);
      IF v_invitar AND NOT EXISTS (SELECT 1 FROM parroquia.solicitudes_celebrante WHERE id_sacramento = v_id AND id_usuario = v_directorio AND estado = 'PENDIENTE') THEN
        INSERT INTO parroquia.solicitudes_celebrante (id_parroquia, id_usuario, id_sacramento, medio, mensaje, estado, transaccion, id_creado_por)
        VALUES (v_p, v_directorio, v_id, 'SISTEMA', sacramentos.f_mensaje_invitacion(v_id), 'PENDIENTE', 'INVITAR_SISTEMA', v_usuario);
        -- 201 indica al servidor que avise por correo.
        codigoresultado := 201;
        notificacion := notificacion || format('. Se invitó a %s; queda como celebrante cuando acepte', v_texto_cel);
      END IF;
      -- La catequesis exigida avisa pero no bloquea.`],
]);

const detalleNuevo = cambiar(detalleAntes, [[`'id_templo', s.id_templo, 'estipendio', s.estipendio,`, `'id_templo', s.id_templo, 'estipendio', s.estipendio,
        'invitacion', (SELECT d.nombres || ' ' || d.apellidos FROM parroquia.solicitudes_celebrante i JOIN parroquia.directorio_clero d ON d.id_usuario = i.id_usuario
                        WHERE i.id_sacramento = s.id_sacramento AND i.estado = 'PENDIENTE' ORDER BY i.fecha_creado DESC LIMIT 1),`]]);

const solicitudNueva = cambiar(solicitudAntes, [[`IF s.id_misa IS NOT NULL THEN v_aviso := misas.f_asignar_aceptado(s.id_misa, v_clero); END IF;`,
  `IF s.id_misa IS NOT NULL THEN v_aviso := misas.f_asignar_aceptado(s.id_misa, v_clero); END IF;
        UPDATE sacramentos.sacramentos SET id_clero = v_clero, celebrante_texto = NULL, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_sacramento = s.id_sacramento AND id_clero IS NULL AND estado <> 'ANULADO';`],
[`notificacion := CASE WHEN s.id_misa IS NULL THEN 'Ahora colabora con la parroquia'`,
  `notificacion := CASE WHEN s.id_sacramento IS NOT NULL THEN 'Invitación aceptada: quedó como celebrante del sacramento'
                             WHEN s.id_misa IS NULL THEN 'Ahora colabora con la parroquia'`]]);

const estadoNuevo = cambiar(estadoAntes, [
  [`'puede_anular', v_gestiona AND c.id_cobro IS NOT NULL);`, `'puede_cambiar_recibo', v_gestiona AND c.id_cobro IS NOT NULL);`],
  [`'numero', c.numero, 'talonario', c.talonario) END,`, `'numero', c.numero, 'talonario', c.talonario,
          'recibos_anulados', (SELECT COALESCE(jsonb_agg(jsonb_build_object('numero', r.numero, 'motivo', r.motivo) ORDER BY r.fecha_anulacion), '[]'::jsonb) FROM cobros.recibos r WHERE r.id_cobro = c.id_cobro)) END,`],
]);

const listarCobrosNuevo = cambiar(listarCobrosAntes, [
  [`automatico boolean, motivo varchar, estado varchar, estado_descripcion varchar, estado_tono varchar, puede_anular boolean)`,
    `automatico boolean, motivo varchar, estado varchar, estado_descripcion varchar, estado_tono varchar, puede_cambiar_recibo boolean, recibos_anulados text)`],
  [`x.estado = 'REGISTRADO' AND workflow.f_obtener_siguiente_estado('REGISTRADO', 'ANULAR_COBRO', 'COBROS') IS NOT NULL`,
    `x.estado = 'REGISTRADO' AND workflow.f_obtener_siguiente_estado('REGISTRADO', 'CAMBIAR_RECIBO', 'COBROS') IS NOT NULL,
             (SELECT string_agg(a.numero, ', ' ORDER BY a.fecha_anulacion) FROM cobros.recibos a WHERE a.id_cobro = x.id_cobro)`],
]);

export const up = (pgm) => {
  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- recibos
    ALTER TABLE cobros.recibos
      ADD COLUMN id_cobro integer REFERENCES cobros.cobros (id_cobro),
      ADD COLUMN id_reemplazo integer REFERENCES cobros.recibos (id_recibo);
    CREATE INDEX ix_recibos_cobro ON cobros.recibos (id_cobro) WHERE id_cobro IS NOT NULL;

    DELETE FROM workflow.wf_roles_transacciones WHERE tabla = 'COBROS' AND transaccion = 'ANULAR_COBRO';
    DELETE FROM workflow.wf_transiciones WHERE tabla = 'COBROS' AND transaccion = 'ANULAR_COBRO';
    DELETE FROM workflow.wf_transacciones WHERE tabla = 'COBROS' AND transaccion = 'ANULAR_COBRO';
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden, solo_titular) VALUES ('COBROS', 'CAMBIAR_RECIBO', 'Anular recibo y asignar otro', 'receipt_long', 2, false);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ('COBROS', 'REGISTRADO', 'CAMBIAR_RECIBO', 'REGISTRADO');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ('COBROS_GESTION', 'COBROS', 'CAMBIAR_RECIBO');

    ${estadoNuevo}

    DROP FUNCTION cobros.f_listar_cobros(date, date);
    ${listarCobrosNuevo}

    DROP FUNCTION cobros.f_listar_recibos_anulados();
    CREATE FUNCTION cobros.f_listar_recibos_anulados()
    RETURNS TABLE (numero varchar, talonario varchar, motivo varchar, usuario text, fecha_anulacion timestamptz, concepto varchar, reemplazo varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT r.numero, t.nombre, r.motivo, u.nombres || ' ' || u.apellidos, r.fecha_anulacion, c.concepto, n.numero
        FROM cobros.recibos r JOIN cobros.talonarios t ON t.id_talonario = r.id_talonario LEFT JOIN workflow.wf_usuario u ON u.id_usuario = r.id_anulado_por
        LEFT JOIN cobros.cobros c ON c.id_cobro = r.id_cobro LEFT JOIN cobros.recibos n ON n.id_recibo = r.id_reemplazo
       WHERE r.id_parroquia = workflow.f_ctx_parroquia() AND r.estado = 'ANULADO'
         AND workflow.f_obtener_siguiente_estado('ACTIVO', 'ANULAR_RECIBO', 'TALONARIOS') IS NOT NULL
       ORDER BY r.fecha_anulacion DESC LIMIT 200
    $$;

    -- Toma el siguiente número: del talonario elegido o del único activo; sin talonarios, crea el automático.
    CREATE FUNCTION cobros.f_emitir_recibo(p_talonario integer, p_numero text, OUT id_recibo integer, OUT numero text, OUT error text)
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_p integer := workflow.f_ctx_parroquia();
      t cobros.talonarios%ROWTYPE;
      v_gestion integer := extract(year FROM now() AT TIME ZONE 'America/La_Paz')::integer;
      v_ultimo integer;
      v_siguiente bigint;
    BEGIN
      SELECT * INTO t FROM cobros.talonarios x WHERE x.id_talonario = p_talonario AND x.id_parroquia = v_p AND x.estado = 'ACTIVO' FOR UPDATE;
      IF t.id_talonario IS NULL THEN
        IF (SELECT count(*) FROM cobros.talonarios x WHERE x.id_parroquia = v_p AND x.estado = 'ACTIVO') > 1 THEN error := 'Elija el talonario'; RETURN; END IF;
        SELECT * INTO t FROM cobros.talonarios x WHERE x.id_parroquia = v_p AND x.estado = 'ACTIVO' FOR UPDATE;
      END IF;
      IF t.id_talonario IS NULL THEN
        PERFORM cobros.f_sigla(v_p);
        INSERT INTO cobros.talonarios (id_parroquia, tipo, nombre, codigo, estado, transaccion, id_creado_por)
        VALUES (v_p, 'AUTOMATICO', 'Recibos automáticos', 'REC', 'ACTIVO', 'CREAR_TALONARIO', workflow.f_ctx_usuario())
        ON CONFLICT (id_parroquia, codigo) DO UPDATE SET estado = 'ACTIVO' RETURNING * INTO t;
      END IF;

      IF t.tipo = 'AUTOMATICO' THEN
        INSERT INTO cobros.correlativos (id_talonario, gestion, ultimo) VALUES (t.id_talonario, v_gestion, 1)
        ON CONFLICT (id_talonario, gestion) DO UPDATE SET ultimo = cobros.correlativos.ultimo + 1 RETURNING ultimo INTO v_ultimo;
        numero := format('%s-%s-%s-%s', cobros.f_sigla(v_p), t.codigo, v_gestion, lpad(v_ultimo::text, 6, '0'));
      ELSE
        numero := COALESCE(NULLIF(btrim(p_numero), ''), t.siguiente::text);
        IF numero !~ '^[0-9]+$' OR numero::bigint NOT BETWEEN t.desde AND t.hasta THEN
          error := format('El número debe estar entre %s y %s', lpad(t.desde::text, t.digitos, '0'), lpad(t.hasta::text, t.digitos, '0')); RETURN;
        END IF;
        numero := lpad(numero::bigint::text, t.digitos, '0');
        IF EXISTS (SELECT 1 FROM cobros.recibos r WHERE r.id_parroquia = v_p AND r.numero = f_emitir_recibo.numero) THEN error := format('El recibo %s ya fue usado o anulado', numero); RETURN; END IF;
      END IF;

      INSERT INTO cobros.recibos (id_parroquia, id_talonario, numero, estado) VALUES (v_p, t.id_talonario, f_emitir_recibo.numero, 'USADO') RETURNING recibos.id_recibo INTO f_emitir_recibo.id_recibo;
      IF t.tipo = 'PREIMPRESO' THEN
        v_siguiente := cobros.f_siguiente_preimpreso(t.id_talonario);
        UPDATE cobros.talonarios x SET siguiente = COALESCE(v_siguiente, x.hasta + 1), estado = CASE WHEN v_siguiente IS NULL THEN 'AGOTADO' ELSE x.estado END WHERE x.id_talonario = t.id_talonario;
      END IF;
    END $$;
    REVOKE ALL ON FUNCTION cobros.f_emitir_recibo(integer, text) FROM PUBLIC, pc_app;

    CREATE OR REPLACE PROCEDURE cobros.p_gestion_cobro(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      c cobros.cobros%ROWTYPE;
      v_sig varchar;
      v_origen text := j ->> 'origen';
      v_id integer := NULLIF(j ->> 'id_origen', '')::integer;
      v_medio record;
      v_ref text := NULLIF(btrim(j ->> 'referencia'), '');
      v_ajuste integer;
      v_anterior varchar;
      r record;
      e jsonb;
      b record;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO c FROM cobros.cobros WHERE id_cobro = NULLIF(j ->> 'id_cobro', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(c.estado, 'INICIAL'), v_tr, 'COBROS');
      IF v_sig IS NULL OR (c.id_cobro IS NULL AND v_tr <> 'REGISTRAR_COBRO') THEN ${DENEGADO} END IF;

      IF v_tr = 'CAMBIAR_RECIBO' THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
        SELECT * INTO r FROM cobros.f_emitir_recibo(NULLIF(j ->> 'id_talonario', '')::integer, j ->> 'numero');
        IF r.error IS NOT NULL THEN notificacion := r.error; RETURN; END IF;
        UPDATE cobros.recibos SET estado = 'ANULADO', motivo = left(btrim(j ->> 'motivo'), 300), id_anulado_por = workflow.f_ctx_usuario(), fecha_anulacion = now(),
               id_cobro = c.id_cobro, id_reemplazo = r.id_recibo
         WHERE id_recibo = c.id_recibo RETURNING numero INTO v_anterior;
        UPDATE cobros.cobros SET id_recibo = r.id_recibo, transaccion = v_tr WHERE id_cobro = c.id_cobro;
        PERFORM cobros.f_sincronizar(c.origen, c.id_origen);
        correcto := true; codigoresultado := 200; datoadicional := c.id_cobro;
        notificacion := format('Recibo %s anulado. El cobro sigue vigente con el recibo %s', v_anterior, r.numero); RETURN;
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

      SELECT * INTO r FROM cobros.f_emitir_recibo(NULLIF(j ->> 'id_talonario', '')::integer, j ->> 'numero');
      IF r.error IS NOT NULL THEN notificacion := r.error; RETURN; END IF;
      SELECT id_ajuste INTO v_ajuste FROM cobros.ajustes WHERE origen = v_origen AND id_origen = v_id AND estado = 'APROBADO';
      INSERT INTO cobros.cobros (id_parroquia, origen, id_origen, concepto, monto_arancel, monto, id_ajuste, medio, referencia, id_recibo, id_cajero, estado, transaccion)
      VALUES (v_p, v_origen, v_id, left(b.concepto, 160), b.monto, (e ->> 'monto')::numeric, v_ajuste, v_medio.id, v_ref, r.id_recibo, workflow.f_ctx_usuario(), v_sig, v_tr)
      RETURNING id_cobro INTO datoadicional;
      PERFORM cobros.f_sincronizar(v_origen, v_id);
      correcto := true; codigoresultado := 200; notificacion := format('Cobro registrado. Recibo %s', r.numero);
    END $procedure$;

    ${certificadoNuevo}

    ${intencionNueva}

    -- ---------------------------------------------------------------- feligreses desde un nombre
    ALTER TABLE comun.persona_alertas ADD COLUMN motivo varchar(12) NOT NULL DEFAULT 'DOCUMENTO' CHECK (motivo IN ('DOCUMENTO', 'NOMBRE'));

    -- Los libros guardan el nombre en una sola línea. Lo usual son dos apellidos al final, y "de la Cruz"
    -- es un solo apellido. Si se equivoca, el dato se corrige en la ficha; la búsqueda lo encuentra igual.
    CREATE FUNCTION comun.f_separar_nombre(p_nombre text, OUT nombres text, OUT primer_apellido text, OUT segundo_apellido text)
    LANGUAGE plpgsql IMMUTABLE AS $$
    DECLARE
      v text[] := regexp_split_to_array(btrim(p_nombre), '\s+');
      n integer := cardinality(v);
      v_apellido text;
      v_pasada integer;
    BEGIN
      FOR v_pasada IN 1..2 LOOP
        EXIT WHEN n < 2;
        v_apellido := v[n];
        n := n - 1;
        WHILE n > 1 AND lower(v[n]) IN ('de', 'del', 'la', 'las', 'los', 'y', 'vda', 'vda.') LOOP
          v_apellido := v[n] || ' ' || v_apellido;
          n := n - 1;
        END LOOP;
        IF v_pasada = 1 THEN segundo_apellido := v_apellido; ELSE primer_apellido := v_apellido; END IF;
      END LOOP;
      IF primer_apellido IS NULL THEN primer_apellido := segundo_apellido; segundo_apellido := NULL; END IF;
      nombres := array_to_string(v[1:n], ' ');
    END $$;

    -- Registra a la persona de una partida y avisa si ya hay otra con ese nombre exacto. Devuelve NULL si
    -- no alcanza para un feligrés (un nombre sin apellido) o si quien registra no puede crear feligreses:
    -- la partida se guarda igual, con el nombre como texto.
    CREATE FUNCTION comun.f_persona_de_nombre(p_nombre text) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      s record;
      v_ok boolean := false;
      v_msg text := '';
      v_cod integer := -100;
      v_id integer;
      v_buscado text := array_to_string(comun.f_palabras(p_nombre), ' ');
    BEGIN
      SELECT * INTO s FROM comun.f_separar_nombre(p_nombre);
      IF s.primer_apellido IS NULL THEN RETURN NULL; END IF;
      CALL comun.p_gestion_persona(jsonb_build_object('transaccion', 'CREAR_PERSONA', 'nombres', s.nombres, 'primer_apellido', s.primer_apellido, 'segundo_apellido', s.segundo_apellido)::text,
        v_ok, v_msg, v_cod, v_id);
      IF NOT v_ok THEN RETURN NULL; END IF;
      -- Primero los candidatos del índice: sólo a ellos se les descifra el nombre, y todos son de parroquias hermanas.
      WITH candidatos AS MATERIALIZED (
        SELECT p.* FROM comun.f_buscar_ids(p_nombre) i JOIN comun.personas p ON p.id_persona = i WHERE p.id_persona <> v_id AND p.estado = 'ACTIVA'
      ), iguales AS MATERIALIZED (
        SELECT c.id_persona, array_to_string(comun.f_palabras(comun.f_nombre(c)), ' ') AS texto FROM candidatos c
      )
      INSERT INTO comun.persona_alertas (id_parroquia, id_persona, id_persona_coincidente, estado, transaccion, id_creado_por, motivo)
      SELECT workflow.f_ctx_parroquia(), v_id, x.id_persona, 'PENDIENTE', 'CREAR_PERSONA', workflow.f_ctx_usuario(), 'NOMBRE'
        FROM (SELECT DISTINCT g.id_persona FROM iguales g WHERE g.texto = v_buscado ORDER BY g.id_persona DESC LIMIT 5) x
      ON CONFLICT (id_persona, id_persona_coincidente) DO NOTHING;
      RETURN v_id;
    END $$;
    REVOKE ALL ON FUNCTION comun.f_persona_de_nombre(text) FROM PUBLIC, pc_app;

    DROP FUNCTION comun.f_listar_alertas();
    CREATE FUNCTION comun.f_listar_alertas()
    RETURNS TABLE (id_alerta integer, id_persona integer, persona text, parroquia varchar, id_coincidente integer, coincidente text,
                   parroquia_coincidente varchar, fecha_creado timestamptz, estado varchar, estado_descripcion varchar, estado_tono varchar,
                   acciones jsonb, puede_fusionar boolean, motivo varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT a.id_alerta, p.id_persona, comun.f_nombre(p), parroquia.f_nombre_parroquia(p.id_parroquia), c.id_persona, comun.f_nombre(c),
             parroquia.f_nombre_parroquia(c.id_parroquia), a.fecha_creado, a.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('ALERTAS_DUPLICADO', a.estado) x),
             p.estado = 'ACTIVA' AND c.estado = 'ACTIVA' AND workflow.f_obtener_siguiente_estado('ACTIVA', 'FUSIONAR_PERSONA', 'PERSONAS') IS NOT NULL,
             a.motivo
        FROM comun.persona_alertas a
        JOIN comun.personas p ON p.id_persona = a.id_persona
        JOIN comun.personas c ON c.id_persona = a.id_persona_coincidente
        JOIN workflow.wf_estados e ON e.tabla = 'ALERTAS_DUPLICADO' AND e.estado = a.estado
       WHERE a.id_parroquia IN (SELECT parroquia.f_parroquias_hermanas())
       ORDER BY a.estado, a.fecha_creado DESC
       LIMIT 200
    $$;

    UPDATE workflow.wf_accesos_directos SET descripcion = 'Revisa personas con el mismo documento o el mismo nombre' WHERE ruta = '/feligreses/duplicados';

    -- ---------------------------------------------------------------- celebrante
    ALTER TABLE parroquia.solicitudes_celebrante ADD COLUMN id_sacramento integer REFERENCES sacramentos.sacramentos (id_sacramento);
    CREATE INDEX ix_solicitudes_sacramento ON parroquia.solicitudes_celebrante (id_sacramento) WHERE id_sacramento IS NOT NULL;

    -- Clero de la parroquia y, en negativo, sacerdotes del directorio que todavía no están en ella.
    CREATE FUNCTION sacramentos.f_celebrantes(p_tipo integer, p_texto text)
    RETURNS TABLE (id integer, nombre text, descripcion text)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH ministros AS (
        SELECT jsonb_array_elements_text(c.atributos -> 'ministros') AS codigo FROM parametricas.f_clasificador('TIPO_SACRAMENTO') c WHERE c.id = p_tipo
      ), buscado AS (
        SELECT array_to_string(comun.f_palabras(p_texto), ' ') AS t
      )
      SELECT x.id, x.nombre, x.descripcion FROM (
        SELECT c.id_clero AS id, c.nombres || ' ' || c.apellidos AS nombre, concat_ws(' · ', t.nombre, CASE c.estado WHEN 'POR_CONFIRMAR' THEN 'por confirmar' END, CASE c.origen WHEN 'EXTERNO' THEN 'externo' END) AS descripcion, 0 AS grupo, c.apellidos AS orden
          FROM parroquia.clero c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
         WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND c.estado IN ('ACTIVO', 'POR_CONFIRMAR') AND t.codigo IN (SELECT codigo FROM ministros)
        UNION ALL
        SELECT -d.id_usuario, d.nombres || ' ' || d.apellidos, concat_ws(' · ', 'Directorio', t.nombre, e.nombre, d.parroquia_texto), 1, d.apellidos
          FROM parroquia.directorio_clero d JOIN parametricas.par_clasificador t ON t.id_clasificador = d.tipo
          LEFT JOIN parametricas.par_eclesiastico e ON e.id_circunscripcion = d.id_circunscripcion
         WHERE d.visible AND t.codigo IN (SELECT codigo FROM ministros) AND workflow.f_tiene_rol('SACRAMENTOS_GESTION')
           AND NOT EXISTS (SELECT 1 FROM parroquia.clero c WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND c.id_usuario = d.id_usuario AND c.estado IN ('ACTIVO', 'POR_CONFIRMAR'))
      ) x, buscado b
       WHERE b.t = '' OR array_to_string(comun.f_palabras(x.nombre || ' ' || x.descripcion), ' ') LIKE '%' || b.t || '%'
       ORDER BY x.grupo, x.orden LIMIT 50
    $$;

    -- El registro de un sacerdote del directorio en la parroquia. Sin invitación aceptada queda por
    -- confirmar: deja constancia en la partida, pero no lo pone en la agenda ni le da acceso.
    CREATE FUNCTION parroquia.f_clero_del_directorio(p_parroquia integer, p_usuario integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      d parroquia.directorio_clero%ROWTYPE;
      v_id integer;
    BEGIN
      SELECT id_clero INTO v_id FROM parroquia.clero WHERE id_parroquia = p_parroquia AND id_usuario = p_usuario ORDER BY estado = 'ACTIVO' DESC LIMIT 1;
      IF v_id IS NOT NULL THEN RETURN v_id; END IF;
      SELECT * INTO d FROM parroquia.directorio_clero WHERE id_usuario = p_usuario;
      INSERT INTO parroquia.clero (id_parroquia, tipo, nombres, apellidos, celular, estado, transaccion, id_creado_por, id_usuario, origen, parroquia_origen)
      VALUES (p_parroquia, d.tipo, d.nombres, d.apellidos, d.celular, 'POR_CONFIRMAR', 'REGISTRAR_EXTERNO', workflow.f_ctx_usuario(), p_usuario, 'EXTERNO', d.parroquia_texto)
      RETURNING id_clero INTO v_id;
      RETURN v_id;
    END $$;
    REVOKE ALL ON FUNCTION parroquia.f_clero_del_directorio(integer, integer) FROM PUBLIC, pc_app;

    -- Un celebrante escrito (por ejemplo, en una importación) se vincula si coincide con uno solo.
    CREATE FUNCTION sacramentos.f_celebrante_por_nombre(p_texto text, p_ministros jsonb, p_directorio boolean) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_p integer := workflow.f_ctx_parroquia();
      v_buscado text := array_to_string(comun.f_palabras(regexp_replace(p_texto, '^\s*(p|pbro|padre|fr|fray|mons|monsenor|monseñor|rev|sac)\.?\s+', '', 'i')), ' ');
      v_ids integer[];
    BEGIN
      SELECT array_agg(c.id_clero) INTO v_ids FROM parroquia.clero c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
       WHERE c.id_parroquia = v_p AND c.estado IN ('ACTIVO', 'POR_CONFIRMAR') AND t.codigo IN (SELECT jsonb_array_elements_text(p_ministros))
         AND array_to_string(comun.f_palabras(c.nombres || ' ' || c.apellidos), ' ') = v_buscado;
      IF cardinality(v_ids) = 1 THEN RETURN v_ids[1]; END IF;
      IF v_ids IS NOT NULL OR NOT p_directorio THEN RETURN NULL; END IF;
      SELECT array_agg(d.id_usuario) INTO v_ids FROM parroquia.directorio_clero d JOIN parametricas.par_clasificador t ON t.id_clasificador = d.tipo
       WHERE d.visible AND t.codigo IN (SELECT jsonb_array_elements_text(p_ministros))
         AND array_to_string(comun.f_palabras(d.nombres || ' ' || d.apellidos), ' ') = v_buscado;
      IF cardinality(v_ids) = 1 THEN RETURN parroquia.f_clero_del_directorio(v_p, v_ids[1]); END IF;
      RETURN NULL;
    END $$;
    REVOKE ALL ON FUNCTION sacramentos.f_celebrante_por_nombre(text, jsonb, boolean) FROM PUBLIC, pc_app;

    -- El nombre de la persona no va en el mensaje: el invitado aún no colabora con la parroquia.
    CREATE FUNCTION sacramentos.f_mensaje_invitacion(p_id integer) RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT format('Lo invitan a celebrar %s%s%s%s.', lower(t.nombre), COALESCE(' el ' || to_char(s.fecha_programada, 'DD/MM/YYYY'), ''), COALESCE(' a las ' || to_char(s.hora, 'HH24:MI'), ''), COALESCE(' en ' || s.lugar, ''))
        FROM sacramentos.sacramentos s JOIN parametricas.par_clasificador t ON t.id_clasificador = s.tipo WHERE s.id_sacramento = p_id
    $$;
    REVOKE ALL ON FUNCTION sacramentos.f_mensaje_invitacion(integer) FROM PUBLIC, pc_app;

    CREATE FUNCTION sacramentos.f_aviso_celebrante(p_id integer)
    RETURNS TABLE (correo text, nombre text, parroquia varchar, mensaje text, misa text)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT a.* FROM parroquia.solicitudes_celebrante s
       CROSS JOIN LATERAL parroquia.f_aviso_invitacion(s.id_solicitud) a
       WHERE s.id_sacramento = p_id AND s.id_parroquia = workflow.f_ctx_parroquia() AND s.estado = 'PENDIENTE'
       ORDER BY s.fecha_creado DESC LIMIT 1
    $$;

    ${solicitudNueva}

    ${sacramentoNuevo}

    ${detalleNuevo}
  `);
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    ${solicitudAntes}

    ${sacramentoAntes}

    ${detalleAntes}

    ${certificadoAntes}

    ${intencionAntes}

    ${estadoAntes}

    ${cobroAntes}

    DROP FUNCTION sacramentos.f_aviso_celebrante(integer), sacramentos.f_mensaje_invitacion(integer), sacramentos.f_celebrante_por_nombre(text, jsonb, boolean),
      parroquia.f_clero_del_directorio(integer, integer), sacramentos.f_celebrantes(integer, text);
    ALTER TABLE parroquia.solicitudes_celebrante DROP COLUMN id_sacramento;

    UPDATE workflow.wf_accesos_directos SET descripcion = 'Revisa personas con el mismo documento' WHERE ruta = '/feligreses/duplicados';
    DROP FUNCTION comun.f_listar_alertas();
    ${alertasAntes}
    DROP FUNCTION comun.f_persona_de_nombre(text), comun.f_separar_nombre(text);
    ALTER TABLE comun.persona_alertas DROP COLUMN motivo;

    DROP FUNCTION cobros.f_emitir_recibo(integer, text);
    DROP FUNCTION cobros.f_listar_recibos_anulados();
    ${anuladosAntes}
    DROP FUNCTION cobros.f_listar_cobros(date, date);
    ${listarCobrosAntes}

    DELETE FROM workflow.wf_roles_transacciones WHERE tabla = 'COBROS' AND transaccion = 'CAMBIAR_RECIBO';
    DELETE FROM workflow.wf_transiciones WHERE tabla = 'COBROS' AND transaccion = 'CAMBIAR_RECIBO';
    DELETE FROM workflow.wf_transacciones WHERE tabla = 'COBROS' AND transaccion = 'CAMBIAR_RECIBO';
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden, solo_titular) VALUES ('COBROS', 'ANULAR_COBRO', 'Anular cobro', 'block', 2, false);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ('COBROS', 'REGISTRADO', 'ANULAR_COBRO', 'ANULADO');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ('COBROS_GESTION', 'COBROS', 'ANULAR_COBRO');

    ALTER TABLE cobros.recibos DROP COLUMN id_reemplazo, DROP COLUMN id_cobro;
  `);
};
