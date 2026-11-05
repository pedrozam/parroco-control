// Fase 8 (3/3): entrega o transferencia de parroquia (módulo 3.8 del plan base).
//
// El párroco que deja la parroquia indica a su sucesor (correo y nombre); si no puede hacerlo, la empresa la inicia
// con un documento de respaldo del arzobispado. El sucesor recibe la invitación y, si acepta, la parroquia pasa con
// todos sus datos a su suscripción (o a una nueva, con el uso gratis de la promoción). El saliente pierde el acceso a
// esa parroquia y los demás usuarios siguen: el nuevo párroco decide.
//
// Personas: las parroquias de un mismo párroco comparten el registro de feligreses. Al separarse, las personas que
// una usa y la otra registró se copian del lado que las usa, cifradas con su clave, para que ninguna partida quede
// apuntando a alguien que ya no puede ver.
//
// Tiempo pagado: queda con el saliente para otra parroquia. Si su suscripción queda sin parroquias y pide la
// devolución, la empresa la registra por los días que faltan (puede corregir el monto con motivo) y la cancela.
//
// Acta: se imprime con el inventario de la parroquia al momento de aceptar, para la firma de ambos párrocos.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, comun, sacramentos, misas, catequesis, contabilidad, arquidiocesis, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const AUD = `id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz`;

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
const bloqueo = [[`'empresa.p_gestion_contrato', 'empresa.p_transcribir'`, `'empresa.p_gestion_contrato', 'empresa.p_gestion_entrega', 'empresa.p_transcribir'`]];

const SUSCRIPCION = 'empresa.f_suscripcion(integer)';
const suscripcion = [[`'periodicidad', s.periodicidad, 'monto_mensual', s.monto_mensual,`,
  `'periodicidad', s.periodicidad, 'monto_mensual', s.monto_mensual, 'saldo_a_favor', empresa.f_saldo_a_favor(s.id_suscripcion),
        'devoluciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('monto', d.monto, 'propuesto', d.propuesto, 'motivo', d.motivo, 'referencia', d.referencia, 'fecha', d.fecha_creado) ORDER BY d.fecha_creado), '[]'::jsonb)
                           FROM empresa.devoluciones d WHERE d.id_suscripcion = s.id_suscripcion),`]];

const GESTION = 'empresa.p_gestion_suscripcion(text,boolean,text,integer,integer)';
const gestion = [
  [`      v_meses integer;
    BEGIN`, `      v_meses integer;
      v_propuesto numeric;
      v_devuelve numeric;
    BEGIN`],
  [`      IF v_tr = 'SUSPENDER_SUSCRIPCION' AND length(`, `      -- Devolución del tiempo pagado de una suscripción que ya no tiene parroquias; la deja cancelada.
      IF v_tr = 'DEVOLVER_SALDO' THEN
        IF EXISTS (SELECT 1 FROM parroquia.parroquias WHERE id_suscripcion = s.id_suscripcion) THEN notificacion := 'La suscripción todavía tiene parroquias'; RETURN; END IF;
        v_propuesto := empresa.f_saldo_a_favor(s.id_suscripcion);
        IF COALESCE(j ->> 'monto', '') !~ '^[0-9]{1,7}([.][0-9]{1,2})?$' THEN notificacion := 'Indique el monto que se devuelve'; RETURN; END IF;
        v_devuelve := (j ->> 'monto')::numeric;
        IF v_devuelve > (SELECT COALESCE(sum(monto), 0) FROM empresa.pagos WHERE id_suscripcion = s.id_suscripcion AND estado = 'CONFIRMADO') THEN
          notificacion := 'No se puede devolver más de lo pagado'; RETURN;
        END IF;
        IF v_devuelve <> v_propuesto AND length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN
          notificacion := format('El monto calculado es Bs %s: indique el motivo del cambio', empresa.f_bs(v_propuesto)); RETURN;
        END IF;
        IF length(COALESCE(j ->> 'referencia', '')) > 60 THEN notificacion := 'La referencia es demasiado larga'; RETURN; END IF;
        INSERT INTO empresa.devoluciones (id_suscripcion, monto, propuesto, motivo, referencia, id_creado_por)
        VALUES (s.id_suscripcion, v_devuelve, v_propuesto, NULLIF(btrim(j ->> 'motivo'), ''), NULLIF(btrim(j ->> 'referencia'), ''), workflow.f_ctx_usuario());
        UPDATE empresa.suscripciones SET estado = v_sig, transaccion = v_tr, fecha_fin = current_date, pagado_hasta = LEAST(pagado_hasta, current_date),
               id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_suscripcion = s.id_suscripcion;
        datoadicional := s.id_suscripcion; correcto := true; codigoresultado := 200;
        notificacion := format('Devolución de Bs %s registrada; la suscripción quedó cancelada', empresa.f_bs(v_devuelve)); RETURN;
      END IF;

      IF v_tr = 'SUSPENDER_SUSCRIPCION' AND length(`],
];

const PARCHES = [[BLOQUEO, bloqueo], [SUSCRIPCION, suscripcion], [GESTION, gestion]];

// Filas que apuntan a una persona, con la parroquia de la fila: [tabla, columna, parroquia de la fila, join].
const REFERENCIAS = [
  ['sacramentos.sacramentos r', 'r.id_persona', 'r.id_parroquia', ''],
  ['sacramentos.sacramentos r', 'r.id_persona_2', 'r.id_parroquia', ''],
  ['sacramentos.participantes r', 'r.id_persona', 's.id_parroquia', 'JOIN sacramentos.sacramentos s ON s.id_sacramento = r.id_sacramento'],
  ['sacramentos.certificados r', 'r.id_solicitante', 'r.id_parroquia', ''],
  ['misas.intenciones r', 'r.id_solicitante', 'r.id_parroquia', ''],
  ['catequesis.inscripciones r', 'r.id_persona', 'k.id_parroquia', 'JOIN catequesis.cursos k ON k.id_curso = r.id_curso'],
  ['sacramentos.comunion_domicilio r', 'r.id_persona', 'r.id_parroquia', ''],
  ['comun.personas r', 'r.id_madre', 'r.id_parroquia', ''],
  ['comun.personas r', 'r.id_padre', 'r.id_parroquia', ''],
];
const refs = REFERENCIAS.map(([t, c, par, join]) => `SELECT ${c} AS pid, ${par} AS par FROM ${t} ${join} WHERE ${par} = ANY (p_usa) AND ${c} IS NOT NULL`).join('\n          UNION ');
const repuntar = REFERENCIAS.map(([t, c, par, join]) => {
  const [tabla, alias] = t.split(' ');
  const col = c.split('.')[1];
  return join
    ? `UPDATE ${tabla} ${alias} SET ${col} = m.copia FROM pg_temp.copias_entrega m, ${join.replace(/^JOIN /, '').replace(/ ON .*$/, '')} WHERE ${join.replace(/^JOIN .* ON /, '')} AND ${c} = m.origen AND ${par} = ANY (p_usa);`
    : `UPDATE ${tabla} ${alias} SET ${col} = m.copia FROM pg_temp.copias_entrega m WHERE ${c} = m.origen AND ${par} = ANY (p_usa);`;
}).join('\n        ');

const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const TABLA = 'ENTREGAS_PARROQUIA';
const ESTADOS = [['INICIAL', 'Inicio del registro', 'neutro'], ['PENDIENTE', 'Por aceptar', 'alerta'], ['ACEPTADA', 'Entregada', 'exito'], ['RECHAZADA', 'Rechazada', 'peligro'], ['CANCELADA', 'Cancelada', 'neutro']];
const TRS = [
  ['INICIAR_ENTREGA', 'Entregar parroquia', 'move_down', [['INICIAL', 'PENDIENTE']], ['ENTREGA_PARROQUIA', 'EMPRESA_ADMIN']],
  ['CANCELAR_ENTREGA', 'Cancelar entrega', 'block', [['PENDIENTE', 'CANCELADA']], ['ENTREGA_PARROQUIA', 'EMPRESA_ADMIN']],
  // Las responde el sucesor, que todavía no tiene perfil en la parroquia: se controlan en el procedimiento.
  ['ACEPTAR_ENTREGA', 'Aceptar', 'task_alt', [['PENDIENTE', 'ACEPTADA']], []],
  ['RECHAZAR_ENTREGA', 'Rechazar', 'cancel', [['PENDIENTE', 'RECHAZADA']], []],
];

export const up = (pgm) => {
  pgm.sql(String.raw`
    CREATE TABLE empresa.entregas_parroquia (
      id_entrega integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      id_suscripcion_origen integer NOT NULL REFERENCES empresa.suscripciones (id_suscripcion),
      id_suscripcion_destino integer REFERENCES empresa.suscripciones (id_suscripcion),
      id_saliente integer NOT NULL REFERENCES workflow.wf_usuario (id_usuario),
      id_entrante integer NOT NULL REFERENCES workflow.wf_usuario (id_usuario),
      observaciones varchar(1000),
      iniciada_por_empresa boolean NOT NULL DEFAULT false,
      respaldo_archivo varchar(80),
      motivo varchar(300),
      acta jsonb,
      personas_copiadas integer,
      fecha_respuesta timestamptz,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK (id_saliente <> id_entrante),
      CHECK (NOT iniciada_por_empresa OR respaldo_archivo IS NOT NULL)
    );
    CREATE UNIQUE INDEX ux_entregas_pendiente ON empresa.entregas_parroquia (id_parroquia) WHERE estado = 'PENDIENTE';
    CREATE INDEX ix_entregas_entrante ON empresa.entregas_parroquia (id_entrante) WHERE estado = 'PENDIENTE';

    CREATE TABLE empresa.devoluciones (
      id_devolucion integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_suscripcion integer NOT NULL REFERENCES empresa.suscripciones (id_suscripcion),
      monto numeric(10, 2) NOT NULL CHECK (monto >= 0),
      propuesto numeric(10, 2) NOT NULL,
      motivo varchar(300),
      referencia varchar(60),
      ${AUD}
    );
    REVOKE ALL ON empresa.entregas_parroquia, empresa.devoluciones FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON empresa.entregas_parroquia FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_entrega');
    CREATE TRIGGER tg_auditar AFTER INSERT ON empresa.devoluciones FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_devolucion');

    -- ---------------------------------------------------------------- saldo a favor
    -- Lo pagado que todavía no se usó: de cada pago confirmado, la parte de los días que faltan.
    CREATE FUNCTION empresa.f_saldo_a_favor(p_susc integer) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(round(sum(p.monto * (p.hasta - GREATEST(p.desde, current_date) + 1) / (p.hasta - p.desde + 1)), 2), 0)
        FROM empresa.pagos p WHERE p.id_suscripcion = p_susc AND p.estado = 'CONFIRMADO' AND p.hasta >= current_date
    $$;

    -- ---------------------------------------------------------------- personas
    -- Copia una persona y sus documentos en otra parroquia, cifrados con la clave de ésta.
    CREATE FUNCTION empresa.f_copiar_persona(p_id integer, p_destino integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      r comun.personas%ROWTYPE;
      k_o text;
      v_d integer := parroquia.f_version_escritura(p_destino);
      k_d text := parroquia.f_clave_interna(p_destino, parroquia.f_version_escritura(p_destino));
      v_nom text;
      v_ap1 text;
      v_ap2 text;
      v_id integer;
      cif text := 'cipher-algo=aes256, s2k-mode=1';
    BEGIN
      SELECT * INTO r FROM comun.personas WHERE id_persona = p_id;
      k_o := parroquia.f_clave_interna(r.id_parroquia, r.version_clave);
      v_nom := extensiones.pgp_sym_decrypt(r.nombres_cif, k_o);
      v_ap1 := CASE WHEN r.primer_apellido_cif IS NOT NULL THEN extensiones.pgp_sym_decrypt(r.primer_apellido_cif, k_o) END;
      v_ap2 := CASE WHEN r.segundo_apellido_cif IS NOT NULL THEN extensiones.pgp_sym_decrypt(r.segundo_apellido_cif, k_o) END;
      INSERT INTO comun.personas (id_parroquia, version_clave, nombres_cif, primer_apellido_cif, segundo_apellido_cif, id_sexo, id_estado_civil, fecha_nacimiento, precision_nacimiento,
                                  celular, correo, direccion, id_territorio_residencia, id_madre, id_padre, fallecido, fecha_fallecimiento, precision_fallecimiento, estado, transaccion, id_creado_por)
      VALUES (p_destino, v_d, extensiones.pgp_sym_encrypt(v_nom, k_d, cif), CASE WHEN v_ap1 IS NOT NULL THEN extensiones.pgp_sym_encrypt(v_ap1, k_d, cif) END,
              CASE WHEN v_ap2 IS NOT NULL THEN extensiones.pgp_sym_encrypt(v_ap2, k_d, cif) END, r.id_sexo, r.id_estado_civil, r.fecha_nacimiento, r.precision_nacimiento,
              r.celular, r.correo, r.direccion, r.id_territorio_residencia, r.id_madre, r.id_padre, r.fallecido, r.fecha_fallecimiento, r.precision_fallecimiento, r.estado,
              'COPIA_POR_ENTREGA', workflow.f_ctx_usuario())
      RETURNING id_persona INTO v_id;
      PERFORM comun.f_indexar_persona(v_id, p_destino, v_d, k_d, concat_ws(' ', v_nom, v_ap1, v_ap2), true);
      INSERT INTO comun.persona_documentos (id_persona, id_parroquia, version_clave, tipo, numero_cif, complemento_cif, indice_cif, estado, id_creado_por)
      SELECT v_id, p_destino, v_d, d.tipo,
             extensiones.pgp_sym_encrypt(extensiones.pgp_sym_decrypt(d.numero_cif, parroquia.f_clave_interna(d.id_parroquia, d.version_clave)), k_d, cif),
             CASE WHEN d.complemento_cif IS NOT NULL THEN extensiones.pgp_sym_encrypt(extensiones.pgp_sym_decrypt(d.complemento_cif, parroquia.f_clave_interna(d.id_parroquia, d.version_clave)), k_d, cif) END,
             comun.f_indice_documento(extensiones.pgp_sym_decrypt(d.numero_cif, parroquia.f_clave_interna(d.id_parroquia, d.version_clave)), k_d),
             d.estado, workflow.f_ctx_usuario()
        FROM comun.persona_documentos d WHERE d.id_persona = p_id;
      RETURN v_id;
    END $$;

    -- Copia, del lado de p_usa, las personas registradas por p_duenas que p_usa necesita, y repunta sus filas.
    CREATE FUNCTION empresa.f_copiar_usadas(p_duenas integer[], p_usa integer[]) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      x record;
      v_total integer := 0;
      v_n integer;
    BEGIN
      IF cardinality(p_duenas) = 0 OR cardinality(p_usa) = 0 THEN RETURN 0; END IF;
      CREATE TEMP TABLE IF NOT EXISTS copias_entrega (origen integer PRIMARY KEY, copia integer NOT NULL) ON COMMIT DROP;
      TRUNCATE pg_temp.copias_entrega;
      -- Se repite porque una copia puede traer a su madre o a su padre, también del otro lado.
      LOOP
        v_n := 0;
        FOR x IN
          WITH refs AS (
          ${refs})
          SELECT r.pid, min(r.par) AS destino FROM refs r JOIN comun.personas o ON o.id_persona = r.pid AND o.id_parroquia = ANY (p_duenas)
           WHERE NOT EXISTS (SELECT 1 FROM pg_temp.copias_entrega m WHERE m.origen = r.pid)
           GROUP BY r.pid
        LOOP
          INSERT INTO pg_temp.copias_entrega VALUES (x.pid, empresa.f_copiar_persona(x.pid, x.destino));
          v_n := v_n + 1;
        END LOOP;
        ${repuntar}
        EXIT WHEN v_n = 0;
        v_total := v_total + v_n;
      END LOOP;
      RETURN v_total;
    END $$;

    -- Separa el registro de personas de una parroquia que deja la suscripción y de las que se quedan.
    CREATE FUNCTION empresa.f_separar_personas(p_sale integer, p_quedan integer[]) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v integer;
    BEGIN
      v := empresa.f_copiar_usadas(ARRAY[p_sale], p_quedan) + empresa.f_copiar_usadas(p_quedan, ARRAY[p_sale]);
      -- Las alertas de duplicado entre ambos lados ya no se pueden resolver.
      DELETE FROM comun.persona_alertas a USING comun.personas x, comun.personas y
       WHERE x.id_persona = a.id_persona AND y.id_persona = a.id_persona_coincidente
         AND ((x.id_parroquia = p_sale AND y.id_parroquia = ANY (p_quedan)) OR (y.id_parroquia = p_sale AND x.id_parroquia = ANY (p_quedan)));
      RETURN v;
    END $$;

    -- ---------------------------------------------------------------- acta
    CREATE FUNCTION empresa.f_inventario_parroquia(p integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'parroquia', pa.nombre, 'codigo', pa.codigo, 'diocesis', e.nombre, 'direccion', pa.direccion, 'fecha', current_date,
        'libros', (SELECT COALESCE(jsonb_agg(jsonb_build_object('tipo', t.nombre, 'libros', x.libros, 'abiertos', x.abiertos, 'partidas', x.partidas) ORDER BY t.orden, t.nombre), '[]'::jsonb)
                     FROM (SELECT l.tipo, count(*) libros, count(*) FILTER (WHERE l.estado = 'ABIERTO') abiertos,
                                  (SELECT count(*) FROM sacramentos.sacramentos s WHERE s.id_libro = ANY (array_agg(l.id_libro)) AND s.estado <> 'ANULADO') partidas
                             FROM sacramentos.libros l WHERE l.id_parroquia = p GROUP BY l.tipo) x
                     JOIN parametricas.par_clasificador t ON t.id_clasificador = x.tipo),
        'pendientes', jsonb_build_object(
          'sacramentos', (SELECT count(*) FROM sacramentos.sacramentos WHERE id_parroquia = p AND estado IN ('SOLICITADO', 'PROGRAMADO')),
          'certificados', (SELECT count(*) FROM sacramentos.certificados WHERE id_parroquia = p AND estado = 'BORRADOR'),
          'misas', (SELECT count(*) FROM misas.misas WHERE id_parroquia = p AND estado = 'PROGRAMADA' AND fecha >= current_date)),
        'templos', (SELECT COALESCE(jsonb_agg(t.nombre ORDER BY t.principal DESC, t.nombre), '[]'::jsonb) FROM parroquia.templos t WHERE t.id_parroquia = p AND t.estado = 'ACTIVO'),
        'cuentas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('nombre', c.nombre, 'banco', c.banco, 'saldo', contabilidad.f_saldo(c.id_cuenta, NULL)) ORDER BY c.nombre), '[]'::jsonb)
                      FROM contabilidad.cuentas c WHERE c.id_parroquia = p AND c.estado = 'ACTIVA'),
        'colectas_por_entregar', (SELECT COALESCE(sum(arquidiocesis.f_recaudado(c.id_campana) - arquidiocesis.f_entregado(c.id_campana)), 0)
                                    FROM arquidiocesis.campanas c WHERE c.id_parroquia = p AND c.estado = 'ACTIVA'),
        'usuarios', (SELECT COALESCE(jsonb_agg(jsonb_build_object('nombre', u.nombres || ' ' || u.apellidos, 'perfil', f.descripcion) ORDER BY f.orden, u.apellidos), '[]'::jsonb)
                       FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_usuario u ON u.id_usuario = pu.id_usuario JOIN workflow.wf_perfiles f ON f.perfil = pu.perfil
                      WHERE pu.id_parroquia = p AND pu.estado_wf = 'ACTIVO' AND pu.perfil <> 'TRANSCRIPTOR'))
        FROM parroquia.parroquias pa JOIN parametricas.par_eclesiastico e ON e.id_circunscripcion = pa.id_circunscripcion
       WHERE pa.id_parroquia = p
    $$;

    -- Quien ve una entrega: el sucesor, el párroco de la parroquia o la empresa.
    CREATE FUNCTION empresa.f_ve_entrega(x empresa.entregas_parroquia) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN workflow.f_ctx_es_empresa() THEN workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')
                  ELSE x.id_entrante = workflow.f_ctx_usuario() OR x.id_saliente = workflow.f_ctx_usuario()
                       OR (workflow.f_ctx_parroquia() = x.id_parroquia AND workflow.f_tiene_rol('ENTREGA_PARROQUIA')) END
    $$;

    CREATE FUNCTION empresa.f_entrega_json(x empresa.entregas_parroquia) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('id', x.id_entrega, 'id_parroquia', x.id_parroquia, 'parroquia', pa.nombre,
        'saliente', us.nombres || ' ' || us.apellidos, 'entrante', ue.nombres || ' ' || ue.apellidos, 'correo_entrante', ue.correo,
        'observaciones', x.observaciones, 'iniciada_por_empresa', x.iniciada_por_empresa, 'tiene_respaldo', x.respaldo_archivo IS NOT NULL, 'motivo', x.motivo,
        'personas_copiadas', x.personas_copiadas, 'fecha', x.fecha_creado, 'fecha_respuesta', x.fecha_respuesta,
        'estado', x.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
        'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('ENTREGAS_PARROQUIA', x.estado) a
                      WHERE a.transaccion IN ('CANCELAR_ENTREGA')))
        FROM parroquia.parroquias pa, workflow.wf_usuario us, workflow.wf_usuario ue, workflow.wf_estados e
       WHERE pa.id_parroquia = x.id_parroquia AND us.id_usuario = x.id_saliente AND ue.id_usuario = x.id_entrante
         AND e.tabla = 'ENTREGAS_PARROQUIA' AND e.estado = x.estado
    $$;

    CREATE FUNCTION empresa.f_acta(p_entrega integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT empresa.f_entrega_json(x) || jsonb_build_object('inventario', COALESCE(x.acta, empresa.f_inventario_parroquia(x.id_parroquia)), 'borrador', x.estado <> 'ACEPTADA')
        FROM empresa.entregas_parroquia x WHERE x.id_entrega = p_entrega AND empresa.f_ve_entrega(x)
    $$;

    CREATE FUNCTION empresa.f_respaldo_entrega(p_entrega integer) RETURNS varchar
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT x.respaldo_archivo FROM empresa.entregas_parroquia x WHERE x.id_entrega = p_entrega AND empresa.f_ve_entrega(x)
    $$;

    -- Para el párroco: la entrega en curso de su parroquia y las anteriores.
    CREATE FUNCTION empresa.f_entregas_parroquia() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'entregas', (SELECT COALESCE(jsonb_agg(empresa.f_entrega_json(x) ORDER BY x.fecha_creado DESC), '[]'::jsonb) FROM empresa.entregas_parroquia x WHERE x.id_parroquia = workflow.f_ctx_parroquia()),
        'puede_iniciar', workflow.f_obtener_siguiente_estado('INICIAL', 'INICIAR_ENTREGA', 'ENTREGAS_PARROQUIA') IS NOT NULL
                         AND NOT EXISTS (SELECT 1 FROM empresa.entregas_parroquia x WHERE x.id_parroquia = workflow.f_ctx_parroquia() AND x.estado = 'PENDIENTE'))
       WHERE workflow.f_tiene_rol('ENTREGA_PARROQUIA')
    $$;

    -- Para el sucesor, sin parroquia en el contexto.
    CREATE FUNCTION empresa.f_entregas_recibidas() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(empresa.f_entrega_json(x) ORDER BY x.fecha_creado DESC), '[]'::jsonb)
        FROM empresa.entregas_parroquia x WHERE x.id_entrante = workflow.f_ctx_usuario() AND (x.estado = 'PENDIENTE' OR x.fecha_creado > now() - interval '60 days')
    $$;

    CREATE FUNCTION empresa.f_contar_entregas_recibidas() RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT count(*)::integer FROM empresa.entregas_parroquia WHERE id_entrante = workflow.f_ctx_usuario() AND estado = 'PENDIENTE' $$;

    CREATE FUNCTION empresa.f_listar_entregas() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(empresa.f_entrega_json(x) ORDER BY x.estado <> 'PENDIENTE', x.fecha_creado DESC), '[]'::jsonb)
        FROM empresa.entregas_parroquia x WHERE workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')
    $$;

    -- Datos para los correos de la entrega.
    CREATE FUNCTION empresa.f_aviso_entrega(p_entrega integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT empresa.f_entrega_json(x) || jsonb_build_object('nombre_entrante', ue.nombres, 'correo_saliente', us.correo, 'nombre_saliente', us.nombres)
        FROM empresa.entregas_parroquia x JOIN workflow.wf_usuario ue ON ue.id_usuario = x.id_entrante JOIN workflow.wf_usuario us ON us.id_usuario = x.id_saliente
       WHERE x.id_entrega = p_entrega AND empresa.f_ve_entrega(x)
    $$;

    -- ---------------------------------------------------------------- gestión
    CREATE PROCEDURE empresa.p_gestion_entrega(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_empresa boolean := workflow.f_ctx_es_empresa();
      x empresa.entregas_parroquia%ROWTYPE;
      pa parroquia.parroquias%ROWTYPE;
      s empresa.suscripciones%ROWTYPE;
      v_sig varchar;
      v_usr record;
      v_destino integer;
      v_quedan integer[];
      v_base empresa.plan_base%ROWTYPE;
      v_promo jsonb;
      v_copias integer;
      v_acta jsonb;
    BEGIN
      SELECT * INTO x FROM empresa.entregas_parroquia WHERE id_entrega = NULLIF(j ->> 'id_entrega', '')::integer FOR UPDATE;

      IF v_tr = 'INICIAR_ENTREGA' THEN
        IF workflow.f_obtener_siguiente_estado('INICIAL', v_tr, 'ENTREGAS_PARROQUIA') IS NULL THEN ${DENEGADO} END IF;
        SELECT * INTO pa FROM parroquia.parroquias
         WHERE id_parroquia = CASE WHEN v_empresa THEN NULLIF(j ->> 'id_parroquia', '')::integer ELSE workflow.f_ctx_parroquia() END FOR UPDATE;
        IF pa.id_parroquia IS NULL THEN notificacion := 'Elija la parroquia'; RETURN; END IF;
        IF pa.estado <> 'ACTIVA' THEN notificacion := 'La parroquia está suspendida'; RETURN; END IF;
        SELECT * INTO s FROM empresa.suscripciones WHERE id_suscripcion = pa.id_suscripcion;
        IF EXISTS (SELECT 1 FROM empresa.entregas_parroquia WHERE id_parroquia = pa.id_parroquia AND estado = 'PENDIENTE') THEN
          notificacion := 'Ya hay una entrega de esta parroquia por aceptar'; RETURN;
        END IF;
        IF NOT parametricas.f_correo_valido(COALESCE(btrim(j ->> 'correo'), '')) THEN notificacion := 'Indique el correo del nuevo párroco'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'nombres', ''))) < 2 OR length(btrim(COALESCE(j ->> 'apellidos', ''))) < 2 THEN notificacion := 'Indique nombres y apellidos del nuevo párroco'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM workflow.wf_usuario u WHERE u.id_usuario = s.id_titular AND u.correo = btrim(j ->> 'correo')::citext) THEN
          notificacion := 'El nuevo párroco debe ser otra persona'; RETURN;
        END IF;
        IF length(COALESCE(j ->> 'observaciones', '')) > 1000 THEN notificacion := 'Las observaciones son demasiado largas'; RETURN; END IF;
        IF v_empresa AND NULLIF(j ->> 'respaldo_archivo', '') IS NULL THEN notificacion := 'Adjunte el documento del arzobispado que respalda la entrega'; RETURN; END IF;
        SELECT * INTO v_usr FROM workflow.f_asegurar_usuario(jsonb_build_object('correo', btrim(j ->> 'correo'), 'nombres', j ->> 'nombres', 'apellidos', j ->> 'apellidos', 'password_hash', j ->> 'password_hash'));
        INSERT INTO empresa.entregas_parroquia (id_parroquia, id_suscripcion_origen, id_saliente, id_entrante, observaciones, iniciada_por_empresa, respaldo_archivo, estado, transaccion, id_creado_por)
        VALUES (pa.id_parroquia, s.id_suscripcion, s.id_titular, v_usr.id_usuario, NULLIF(btrim(j ->> 'observaciones'), ''), v_empresa, NULLIF(j ->> 'respaldo_archivo', ''),
                'PENDIENTE', v_tr, workflow.f_ctx_usuario())
        RETURNING id_entrega INTO datoadicional;
        correcto := true; codigoresultado := CASE WHEN v_usr.es_nuevo THEN 201 ELSE 200 END;
        notificacion := 'Entrega iniciada: el nuevo párroco recibirá un correo para aceptarla'; RETURN;
      END IF;

      IF x.id_entrega IS NULL OR NOT empresa.f_ve_entrega(x) THEN ${DENEGADO} END IF;
      v_sig := (SELECT tr.estado_final FROM workflow.wf_transiciones tr WHERE tr.tabla = 'ENTREGAS_PARROQUIA' AND tr.estado_inicial = x.estado AND tr.transaccion = v_tr AND tr.estado_wf = 'ACTIVO');
      IF v_sig IS NULL THEN notificacion := 'Esta entrega ya fue respondida'; RETURN; END IF;

      IF v_tr = 'CANCELAR_ENTREGA' THEN
        IF NOT (v_empresa OR (workflow.f_ctx_parroquia() = x.id_parroquia AND workflow.f_obtener_siguiente_estado(x.estado, v_tr, 'ENTREGAS_PARROQUIA') IS NOT NULL)) THEN ${DENEGADO} END IF;
      ELSIF x.id_entrante <> workflow.f_ctx_usuario() OR v_empresa THEN
        ${DENEGADO}
      END IF;
      IF v_tr IN ('CANCELAR_ENTREGA', 'RECHAZAR_ENTREGA') THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
        UPDATE empresa.entregas_parroquia SET estado = v_sig, transaccion = v_tr, motivo = btrim(j ->> 'motivo'), fecha_respuesta = now(),
               id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_entrega = x.id_entrega;
        datoadicional := x.id_entrega; correcto := true; codigoresultado := 200;
        notificacion := CASE v_tr WHEN 'CANCELAR_ENTREGA' THEN 'Entrega cancelada' ELSE 'Entrega rechazada' END; RETURN;
      END IF;

      -- Aceptar: la parroquia pasa a la suscripción del sucesor.
      SELECT * INTO pa FROM parroquia.parroquias WHERE id_parroquia = x.id_parroquia FOR UPDATE;
      SELECT * INTO s FROM empresa.suscripciones WHERE id_suscripcion = pa.id_suscripcion FOR UPDATE;
      v_acta := empresa.f_inventario_parroquia(pa.id_parroquia);
      SELECT COALESCE(array_agg(id_parroquia), '{}') INTO v_quedan FROM parroquia.parroquias WHERE id_suscripcion = s.id_suscripcion AND id_parroquia <> pa.id_parroquia;
      v_copias := empresa.f_separar_personas(pa.id_parroquia, v_quedan);

      SELECT id_suscripcion INTO v_destino FROM empresa.suscripciones WHERE id_titular = x.id_entrante AND estado <> 'CANCELADA' ORDER BY id_suscripcion LIMIT 1 FOR UPDATE;
      IF v_destino IS NULL THEN
        SELECT * INTO v_base FROM empresa.plan_base;
        v_promo := empresa.f_promocion_vigente(pa.id_circunscripcion);
        INSERT INTO empresa.suscripciones (id_titular, id_plan, transaccion, id_creado_por, cantidad_parroquias, cantidad_templos, cantidad_usuarios, modulos, periodicidad, fecha_fin_gratis)
        SELECT x.id_entrante, pl.id_plan, v_tr, workflow.f_ctx_usuario(), v_base.incluye_parroquias, v_base.incluye_templos, v_base.incluye_usuarios, s.modulos, s.periodicidad,
               (current_date + CASE WHEN v_promo IS NULL THEN interval '0 days' WHEN v_promo ->> 'unidad' = 'MESES' THEN make_interval(months => (v_promo ->> 'cantidad')::integer)
                                    ELSE make_interval(days => (v_promo ->> 'cantidad')::integer) END)::date
          FROM empresa.planes pl WHERE pl.codigo = 'BASE'
        RETURNING id_suscripcion INTO v_destino;
      END IF;
      UPDATE parroquia.parroquias SET id_suscripcion = v_destino, transaccion = 'ACEPTAR_ENTREGA', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_parroquia = pa.id_parroquia;

      -- Accesos: el saliente sale de la parroquia y el sucesor queda como párroco.
      UPDATE workflow.wf_perfiles_usuario SET estado_wf = 'INACTIVO', transaccion = 'ACEPTAR_ENTREGA', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_parroquia = pa.id_parroquia AND id_usuario = x.id_saliente AND estado_wf = 'ACTIVO';
      UPDATE workflow.wf_perfiles_usuario SET estado_wf = 'ACTIVO', transaccion = 'ACEPTAR_ENTREGA', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_parroquia = pa.id_parroquia AND id_usuario = x.id_entrante AND perfil = 'PARROCO';
      IF NOT FOUND THEN
        INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_parroquia, transaccion, id_creado_por)
        VALUES (x.id_entrante, (SELECT perfil FROM workflow.wf_perfiles WHERE es_titular AND ambito = 'PARROQUIA'), pa.id_parroquia, 'ACEPTAR_ENTREGA', workflow.f_ctx_usuario());
      END IF;

      -- El plan del sucesor se amplía para lo que trae la parroquia; el monto nuevo rige desde su próximo período.
      UPDATE empresa.suscripciones d SET
        cantidad_parroquias = GREATEST(d.cantidad_parroquias, (empresa.f_uso(d.id_suscripcion) ->> 'parroquias')::integer),
        cantidad_templos = GREATEST(d.cantidad_templos, (empresa.f_uso(d.id_suscripcion) ->> 'templos')::integer),
        cantidad_usuarios = GREATEST(d.cantidad_usuarios, (empresa.f_uso(d.id_suscripcion) ->> 'usuarios')::integer),
        modulos = ARRAY(SELECT DISTINCT unnest(d.modulos || s.modulos) ORDER BY 1)
       WHERE d.id_suscripcion = v_destino;
      PERFORM empresa.f_recotizar(v_destino);
      -- Al saliente le baja el cobro desde su próximo período; conserva el tiempo pagado.
      SELECT * INTO v_base FROM empresa.plan_base;
      UPDATE empresa.suscripciones SET cantidad_parroquias = GREATEST(v_base.incluye_parroquias, cardinality(v_quedan)) WHERE id_suscripcion = s.id_suscripcion;
      PERFORM empresa.f_recotizar(s.id_suscripcion);

      UPDATE empresa.entregas_parroquia SET estado = v_sig, transaccion = v_tr, acta = v_acta, personas_copiadas = v_copias, id_suscripcion_destino = v_destino, fecha_respuesta = now(),
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_entrega = x.id_entrega;
      datoadicional := x.id_entrega; correcto := true; codigoresultado := 200;
      notificacion := format('Recibió la %s. Ya puede entrar a ella', pa.nombre);
    END $procedure$;

    -- ---------------------------------------------------------------- flujo y menús
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES ('ENTREGA_PARROQUIA', 'PARROQUIA', 'Entrega la parroquia a su sucesor');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado) VALUES ('PARROCO', 'ENTREGA_PARROQUIA', true);
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES ('${TABLA}', 'EMPRESA', 'empresa', 'entregas_parroquia', 'Entregas de parroquia al nuevo párroco');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ${ESTADOS.map(([e, d, t], i) => `('${TABLA}', ${q(e)}, ${q(d)}, ${q(t)}, ${i})`).join(', ')};
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ${TRS.map(([t, d, i], k) => `('${TABLA}', ${q(t)}, ${q(d)}, ${q(i)}, ${k + 1})`).join(', ')};
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ${TRS.flatMap(([t, , , pasos]) => pasos.map(([a, b]) => `('${TABLA}', ${q(a)}, ${q(t)}, ${q(b)})`)).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ${TRS.flatMap(([t, , , , roles]) => roles.map((r) => `(${q(r)}, '${TABLA}', ${q(t)})`)).join(', ')};

    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ('SUSCRIPCIONES', 'DEVOLVER_SALDO', 'Devolver saldo y cancelar', 'currency_exchange', 5);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES
      ('SUSCRIPCIONES', 'VIGENTE', 'DEVOLVER_SALDO', 'CANCELADA'), ('SUSCRIPCIONES', 'SUSPENDIDA', 'DEVOLVER_SALDO', 'CANCELADA');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ('EMPRESA_ADMIN', 'SUSCRIPCIONES', 'DEVOLVER_SALDO');

    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES
      (19, 'PARROQUIA', 10, 'Entrega de parroquia', '/parroquia/entrega', 'move_down', 19),
      (102, 'EMPRESA', 90, 'Entregas de parroquia', '/empresa/entregas', 'move_down', 6);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('ENTREGA_PARROQUIA', 19), ('EMPRESA_ADMIN', 102);
  `);
  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
};

export const down = (pgm) => {
  [...PARCHES].reverse().forEach(([firma, pares]) => pgm.sql(parche(firma, inverso(pares))));
  pgm.sql(`
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu IN (19, 102);
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (19, 102);
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla = '${TABLA}' OR transaccion = 'DEVOLVER_SALDO';
    DELETE FROM workflow.wf_transiciones WHERE tabla = '${TABLA}' OR transaccion = 'DEVOLVER_SALDO';
    DELETE FROM workflow.wf_transacciones WHERE tabla = '${TABLA}' OR transaccion = 'DEVOLVER_SALDO';
    DELETE FROM workflow.wf_estados WHERE tabla = '${TABLA}';
    DELETE FROM workflow.wf_tablas WHERE tabla = '${TABLA}';
    DELETE FROM workflow.wf_perfiles_roles_parroquia WHERE rol = 'ENTREGA_PARROQUIA';
    DELETE FROM workflow.wf_perfiles_roles WHERE rol = 'ENTREGA_PARROQUIA';
    DELETE FROM workflow.wf_roles WHERE rol = 'ENTREGA_PARROQUIA';
    DROP PROCEDURE empresa.p_gestion_entrega(text, boolean, text, integer, integer);
    DROP FUNCTION empresa.f_aviso_entrega(integer), empresa.f_listar_entregas(), empresa.f_contar_entregas_recibidas(), empresa.f_entregas_recibidas(), empresa.f_entregas_parroquia(),
      empresa.f_respaldo_entrega(integer), empresa.f_acta(integer), empresa.f_entrega_json(empresa.entregas_parroquia), empresa.f_ve_entrega(empresa.entregas_parroquia),
      empresa.f_inventario_parroquia(integer), empresa.f_separar_personas(integer, integer[]), empresa.f_copiar_usadas(integer[], integer[]), empresa.f_copiar_persona(integer, integer),
      empresa.f_saldo_a_favor(integer);
    DROP TABLE empresa.devoluciones, empresa.entregas_parroquia;
  `);
};
