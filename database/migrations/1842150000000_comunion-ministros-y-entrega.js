// Comunión a domicilio (pedido del 2026-12-03):
// - El encargado de una solicitud (uno solo) es alguien del clero autorizado o un miembro activo de un grupo parroquial
//   de tipo «Ministros de la comunión». Los ministros de los grupos sólo aparecen si la parroquia tiene el módulo Grupos.
// - «Agregar ministros»: quien organiza la comunión agrega varios feligreses de una vez a un grupo de ministros (si no
//   hay ninguno, se crea «Ministros de la comunión»), sin necesitar el permiso de gestionar grupos.
// - Control de la entrega: el párroco lo enciende o lo apaga (empieza apagado). Encendido, cada visita de la semana se
//   marca como entregada (una marca por visita y fecha, con quién y cuándo). El PDF de la semana (por encargado) lleva
//   siempre una casilla por visita para marcarla en papel.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, sacramentos, comun, parroquia, grupos, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const PGP = `cipher-algo=aes256, s2k-mode=1`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;

// Clero que puede llevar la comunión (según el clasificador del sacramento).
const CLERO_AUTORIZADO = `t.codigo IN (SELECT jsonb_array_elements_text(x.atributos -> 'ministros') FROM parametricas.f_clasificador('TIPO_SACRAMENTO') x WHERE x.codigo = 'COMUNION_DOMICILIO')`;
// Miembros activos de grupos de ministros activos de la parroquia (alias mi, g).
const MINISTRO_DE_GRUPO = `mi.estado = 'ACTIVO' AND g.estado = 'ACTIVO' AND g.id_parroquia = workflow.f_ctx_parroquia()
           AND g.tipo = parametricas.f_clasificador_id('TIPO_GRUPO', 'MINISTROS')`;

// Para volver atrás: la versión anterior de la lista y del procedimiento.
const LISTA_ANTES = `
    CREATE FUNCTION sacramentos.f_listar_comunion(p_lunes date DEFAULT NULL, p_todas boolean DEFAULT false)
    RETURNS TABLE (id_comunion integer, nombre text, celular varchar, direccion varchar, mapa_url varchar, observaciones text, semanal boolean,
                   dia_semana integer, dia varchar, hora time, fecha_inicio date, fecha_fin date, id_clero integer, ministro text, celular_ministro varchar,
                   estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.id_comunion, parroquia.f_descifrar(c.nombre_cif, c.version_clave, c.id_parroquia), c.celular, c.direccion, c.mapa_url,
             parroquia.f_descifrar(c.observaciones_cif, c.version_clave, c.id_parroquia), c.semanal, c.dia_semana, d.nombre, c.hora,
             c.fecha_inicio, c.fecha_fin, c.id_clero, m.nombres || ' ' || m.apellidos, m.celular, c.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('COMUNION_DOMICILIO', c.estado) a)
        FROM sacramentos.comunion_domicilio c
        LEFT JOIN parametricas.par_clasificador d ON d.id_clasificador = c.dia_semana
        LEFT JOIN parroquia.clero m ON m.id_clero = c.id_clero
        JOIN workflow.wf_estados e ON e.tabla = 'COMUNION_DOMICILIO' AND e.estado = c.estado
       WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('COMUNION_GESTION')
         AND (p_todas OR (c.estado = 'ACTIVA' AND c.fecha_inicio <= p_lunes + 6 AND (c.fecha_fin IS NULL OR c.fecha_fin >= p_lunes)
              AND (c.semanal OR c.fecha_inicio >= p_lunes)))
       ORDER BY m.apellidos NULLS LAST, d.orden NULLS LAST, c.hora NULLS LAST
    $$;`;

const PARAMETROS_ANTES = `
    CREATE OR REPLACE FUNCTION sacramentos.f_parametros_comunion() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'ministros', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', m.id_clero, 'nombre', m.nombres || ' ' || m.apellidos, 'descripcion', t.nombre) ORDER BY m.apellidos), '[]'::jsonb)
          FROM parroquia.clero m JOIN parametricas.par_clasificador t ON t.id_clasificador = m.tipo
         WHERE m.id_parroquia = workflow.f_ctx_parroquia() AND m.estado = 'ACTIVO' AND ${CLERO_AUTORIZADO}),
       'hoy', current_date, 'inicio_maximo', current_date + interval '1 year', 'fin_maximo', current_date + interval '2 years',
        'lunes', date_trunc('week', current_date)::date,
        'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('COMUNION_DOMICILIO', 'INICIAL') a))
    $$;`;

// El procedimiento de siempre; cambia sólo cómo se valida y se guarda el encargado.
const gestion = (encargado) => `
    CREATE OR REPLACE PROCEDURE sacramentos.p_gestion_comunion(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      c sacramentos.comunion_domicilio%ROWTYPE;
      v_sig varchar;
      v_ini date := NULLIF(j ->> 'fecha_inicio', '')::date;
      v_fin date := NULLIF(j ->> 'fecha_fin', '')::date;
      v_semanal boolean := COALESCE((j ->> 'semanal')::boolean, false);
      v_clero integer := NULLIF(j ->> 'id_clero', '')::integer;
      v_miembro integer := NULLIF(j ->> 'id_miembro', '')::integer;
      v_version integer;
      v_clave text;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO c FROM sacramentos.comunion_domicilio WHERE id_comunion = NULLIF(j ->> 'id_comunion', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(c.estado, workflow.f_estado_alta('COMUNION_DOMICILIO', v_tr)), v_tr, 'COMUNION_DOMICILIO');
      IF v_sig IS NULL OR (c.id_comunion IS NULL AND v_tr <> 'REGISTRAR_COMUNION') THEN ${DENEGADO} END IF;
      IF v_tr IN ('CERRAR_COMUNION', 'REACTIVAR_COMUNION') THEN
        UPDATE sacramentos.comunion_domicilio SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_comunion = c.id_comunion;
        datoadicional := c.id_comunion; correcto := true; codigoresultado := 200; notificacion := 'Estado actualizado'; RETURN;
      END IF;

      IF length(btrim(COALESCE(j ->> 'nombre', ''))) < 3 THEN notificacion := 'Indique el nombre de la persona'; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'direccion', ''))) < 3 THEN notificacion := 'Indique la dirección'; RETURN; END IF;
      IF NULLIF(btrim(j ->> 'celular'), '') IS NOT NULL AND NOT parametricas.f_telefono_valido(btrim(j ->> 'celular')) THEN
        notificacion := 'El celular debe tener 8 dígitos y no empezar con 0'; RETURN;
      END IF;
      -- Al editar se respeta un inicio que ya pasó.
      IF v_ini IS NULL OR v_ini > current_date + interval '1 year' OR (v_ini < current_date AND v_ini IS DISTINCT FROM c.fecha_inicio) THEN
        notificacion := 'El inicio debe estar entre hoy y un año adelante'; RETURN;
      END IF;
      IF v_fin IS NOT NULL AND (v_fin < v_ini OR v_fin > current_date + interval '2 years') THEN notificacion := 'El fin debe estar entre el inicio y dos años adelante'; RETURN; END IF;
      IF v_semanal AND NULLIF(j ->> 'dia_semana', '') IS NULL THEN notificacion := 'Elija el día de la semana'; RETURN; END IF;
      ${encargado.validar}

      v_version := parroquia.f_version_escritura(v_p);
      v_clave := parroquia.f_clave_interna(v_p, v_version);
      IF c.id_comunion IS NULL THEN
        INSERT INTO sacramentos.comunion_domicilio (id_parroquia, version_clave, nombre_cif, direccion, fecha_inicio, estado, transaccion, id_creado_por)
        VALUES (v_p, v_version, '\\x00', btrim(j ->> 'direccion'), v_ini, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING * INTO c;
      END IF;
      UPDATE sacramentos.comunion_domicilio SET version_clave = v_version, id_persona = NULLIF(j ->> 'id_persona', '')::integer,
             nombre_cif = extensiones.pgp_sym_encrypt(btrim(j ->> 'nombre'), v_clave, '${PGP}'), celular = NULLIF(btrim(j ->> 'celular'), ''),
             direccion = btrim(j ->> 'direccion'), mapa_url = NULLIF(btrim(j ->> 'mapa_url'), ''),
             observaciones_cif = extensiones.pgp_sym_encrypt(NULLIF(btrim(j ->> 'observaciones'), ''), v_clave, '${PGP}'),
             semanal = v_semanal, dia_semana = CASE WHEN v_semanal THEN NULLIF(j ->> 'dia_semana', '')::integer END, hora = NULLIF(j ->> 'hora', '')::time,
             fecha_inicio = v_ini, fecha_fin = v_fin, ${encargado.guardar}, transaccion = v_tr,
             id_modificado_por = CASE WHEN v_tr = 'EDITAR_COMUNION' THEN workflow.f_ctx_usuario() END, fecha_modificado = CASE WHEN v_tr = 'EDITAR_COMUNION' THEN now() END
       WHERE id_comunion = c.id_comunion;
      datoadicional := c.id_comunion; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'REGISTRAR_COMUNION' THEN 'Solicitud registrada' ELSE 'Solicitud actualizada' END;
    END $procedure$;`;

const VALIDAR_CLERO = `
      IF v_clero IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM parroquia.clero m JOIN parametricas.par_clasificador t ON t.id_clasificador = m.tipo
         WHERE m.id_clero = v_clero AND m.id_parroquia = v_p AND m.estado = 'ACTIVO' AND ${CLERO_AUTORIZADO}) THEN
        notificacion := 'Elija un sacerdote o ministro autorizado'; RETURN;
      END IF;`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- encargado y entregas
    ALTER TABLE sacramentos.comunion_domicilio
      ADD COLUMN id_miembro integer REFERENCES grupos.miembros (id_miembro),
      ADD CONSTRAINT ck_comunion_un_encargado CHECK (id_clero IS NULL OR id_miembro IS NULL);

    CREATE TABLE sacramentos.comunion_entregas (
      id_entrega integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_comunion integer NOT NULL REFERENCES sacramentos.comunion_domicilio (id_comunion) ON DELETE CASCADE,
      fecha date NOT NULL,
      id_usuario integer NOT NULL REFERENCES workflow.wf_usuario (id_usuario),
      fecha_registro timestamptz NOT NULL DEFAULT now(),
      UNIQUE (id_comunion, fecha)
    );
    REVOKE ALL ON sacramentos.comunion_entregas FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR DELETE ON sacramentos.comunion_entregas FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_entrega');
    INSERT INTO workflow.wf_auditoria_tablas (esquema, tabla, modulo, descripcion) VALUES ('sacramentos', 'comunion_entregas', 'Sacramentos', 'Entregas de la comunión a domicilio');

    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito)
    VALUES ('COMUNION_CONTROL_ENTREGA', 'false', 'En la comunión a domicilio se marca cada visita entregada', false, 'BOOLEANO', 'PARROQUIA');

    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES ('COMUNION_CONTROL', 'SACRAMENTOS', 'Enciende o apaga el control de la entrega de la comunión a domicilio');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado) VALUES ('PARROCO', 'COMUNION_CONTROL', true);

    CREATE FUNCTION sacramentos.f_control_entrega() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT COALESCE(parroquia.f_parametro('COMUNION_CONTROL_ENTREGA'), 'false') = 'true' $$;

    -- Los grupos sólo cuentan si la parroquia tiene el módulo.
    CREATE FUNCTION sacramentos.f_ministros_de_grupo() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT grupos.f_habilitado() $$;

    -- ---------------------------------------------------------------- listado
    DROP FUNCTION sacramentos.f_listar_comunion(date, boolean);
    -- Visitas de la semana que empieza p_lunes (semanales vigentes, o únicas que caen en esa semana) con la fecha de la
    -- visita y su entrega; o todas las solicitudes. encargado: 'C<id_clero>' o 'M<id_miembro>'.
    CREATE FUNCTION sacramentos.f_listar_comunion(p_lunes date DEFAULT NULL, p_todas boolean DEFAULT false)
    RETURNS TABLE (id_comunion integer, id_persona integer, nombre text, celular varchar, direccion varchar, mapa_url varchar, observaciones text, semanal boolean,
                   dia_semana integer, dia varchar, hora time, fecha_inicio date, fecha_fin date, id_clero integer, id_miembro integer, encargado text,
                   ministro text, celular_ministro varchar, fecha_visita date, entregada boolean, entregada_por text, entregada_en timestamptz,
                   estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH v AS (
        SELECT c.*, d.nombre AS dia, d.orden AS dia_orden,
               CASE WHEN p_lunes IS NULL OR p_todas THEN NULL WHEN c.semanal THEN p_lunes + (d.orden - 1) ELSE c.fecha_inicio END AS fecha_visita
          FROM sacramentos.comunion_domicilio c
          LEFT JOIN parametricas.par_clasificador d ON d.id_clasificador = c.dia_semana
         WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('COMUNION_GESTION')
           AND (p_todas OR (c.estado = 'ACTIVA' AND c.fecha_inicio <= p_lunes + 6 AND (c.fecha_fin IS NULL OR c.fecha_fin >= p_lunes)
                AND (c.semanal OR c.fecha_inicio >= p_lunes))))
      SELECT v.id_comunion, v.id_persona, parroquia.f_descifrar(v.nombre_cif, v.version_clave, v.id_parroquia), v.celular, v.direccion, v.mapa_url,
             parroquia.f_descifrar(v.observaciones_cif, v.version_clave, v.id_parroquia), v.semanal, v.dia_semana, v.dia, v.hora,
             v.fecha_inicio, v.fecha_fin, v.id_clero, v.id_miembro,
             CASE WHEN v.id_clero IS NOT NULL THEN 'C' || v.id_clero WHEN v.id_miembro IS NOT NULL THEN 'M' || v.id_miembro END,
             COALESCE(m.nombres || ' ' || m.apellidos, CASE WHEN pe.id_persona IS NOT NULL THEN comun.f_nombre(pe) END), COALESCE(m.celular, pe.celular),
             v.fecha_visita, en.id_entrega IS NOT NULL, us.nombres || ' ' || us.apellidos, en.fecha_registro,
             v.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('COMUNION_DOMICILIO', v.estado) a)
        FROM v
        LEFT JOIN parroquia.clero m ON m.id_clero = v.id_clero
        LEFT JOIN grupos.miembros mi ON mi.id_miembro = v.id_miembro
        LEFT JOIN comun.personas pe ON pe.id_persona = mi.id_persona
        LEFT JOIN sacramentos.comunion_entregas en ON en.id_comunion = v.id_comunion AND en.fecha = v.fecha_visita
        LEFT JOIN workflow.wf_usuario us ON us.id_usuario = en.id_usuario
        JOIN workflow.wf_estados e ON e.tabla = 'COMUNION_DOMICILIO' AND e.estado = v.estado
       ORDER BY COALESCE(m.apellidos, CASE WHEN pe.id_persona IS NOT NULL THEN comun.f_nombre(pe) END) NULLS LAST, v.fecha_visita NULLS LAST, v.dia_orden NULLS LAST, v.hora NULLS LAST
    $$;

    -- ---------------------------------------------------------------- parámetros
    CREATE OR REPLACE FUNCTION sacramentos.f_parametros_comunion() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'ministros', (SELECT COALESCE(jsonb_agg(x ORDER BY x ->> 'orden', x ->> 'nombre'), '[]'::jsonb) FROM (
          SELECT jsonb_build_object('id', 'C' || m.id_clero, 'nombre', m.nombres || ' ' || m.apellidos, 'descripcion', t.nombre, 'orden', '1') x
            FROM parroquia.clero m JOIN parametricas.par_clasificador t ON t.id_clasificador = m.tipo
           WHERE m.id_parroquia = workflow.f_ctx_parroquia() AND m.estado = 'ACTIVO' AND ${CLERO_AUTORIZADO}
          UNION ALL
          SELECT jsonb_build_object('id', 'M' || mi.id_miembro, 'nombre', comun.f_nombre(pe), 'descripcion', 'Ministro de la comunión · ' || g.nombre, 'orden', '2')
            FROM grupos.miembros mi JOIN grupos.grupos g ON g.id_grupo = mi.id_grupo JOIN comun.personas pe ON pe.id_persona = mi.id_persona
           WHERE sacramentos.f_ministros_de_grupo() AND ${MINISTRO_DE_GRUPO}) s),
        'grupos_ministros', CASE WHEN sacramentos.f_ministros_de_grupo() THEN (
          SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.id_grupo, 'nombre', g.nombre) ORDER BY g.nombre), '[]'::jsonb) FROM grupos.grupos g
           WHERE g.id_parroquia = workflow.f_ctx_parroquia() AND g.estado = 'ACTIVO' AND g.tipo = parametricas.f_clasificador_id('TIPO_GRUPO', 'MINISTROS')) END,
        'puede_agregar_ministros', sacramentos.f_ministros_de_grupo() AND workflow.f_tiene_rol('COMUNION_GESTION'),
        'control_entrega', sacramentos.f_control_entrega(),
        'puede_control', workflow.f_tiene_rol('COMUNION_CONTROL'),
        'hoy', current_date, 'inicio_maximo', current_date + interval '1 year', 'fin_maximo', current_date + interval '2 years',
        'lunes', date_trunc('week', current_date)::date,
        'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('COMUNION_DOMICILIO', 'INICIAL') a))
    $$;

    ${gestion({
      validar: `${VALIDAR_CLERO}
      IF v_clero IS NOT NULL AND v_miembro IS NOT NULL THEN notificacion := 'Elija un solo encargado'; RETURN; END IF;
      -- Un ministro de un grupo: sólo con el módulo Grupos, si sigue en un grupo de ministros activo de esta parroquia.
      IF v_miembro IS NOT NULL AND v_miembro IS DISTINCT FROM c.id_miembro AND NOT (sacramentos.f_ministros_de_grupo() AND EXISTS (
        SELECT 1 FROM grupos.miembros mi JOIN grupos.grupos g ON g.id_grupo = mi.id_grupo WHERE mi.id_miembro = v_miembro AND ${MINISTRO_DE_GRUPO})) THEN
        notificacion := 'Elija un sacerdote o ministro autorizado'; RETURN;
      END IF;`,
      guardar: 'id_clero = v_clero, id_miembro = v_miembro',
    })}

    -- ---------------------------------------------------------------- control de la entrega
    -- El párroco lo enciende o lo apaga para su parroquia. j: { activo }.
    CREATE PROCEDURE sacramentos.p_control_entrega_comunion(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      v_p integer := workflow.f_ctx_parroquia();
      v_activo boolean := COALESCE((p_json::jsonb ->> 'activo')::boolean, false);
    BEGIN
      IF v_p IS NULL OR NOT workflow.f_tiene_rol('COMUNION_CONTROL') THEN ${DENEGADO} END IF;
      INSERT INTO parroquia.parroquia_parametros (id_parroquia, clave, valor, id_modificado_por, fecha_modificado)
      VALUES (v_p, 'COMUNION_CONTROL_ENTREGA', v_activo::text, workflow.f_ctx_usuario(), now())
      ON CONFLICT (id_parroquia, clave) DO UPDATE SET valor = EXCLUDED.valor, id_modificado_por = EXCLUDED.id_modificado_por, fecha_modificado = now();
      correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN v_activo THEN 'Ahora se marca cada visita entregada' ELSE 'Ya no se controla la entrega' END;
    END $procedure$;

    -- Marca (o desmarca) la visita de una fecha. j: { id_comunion, fecha, entregada }.
    CREATE PROCEDURE sacramentos.p_entrega_comunion(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_p integer := workflow.f_ctx_parroquia();
      c sacramentos.comunion_domicilio%ROWTYPE;
      v_fecha date;
      v_entregada boolean := COALESCE((j ->> 'entregada')::boolean, true);
    BEGIN
      IF v_p IS NULL OR NOT workflow.f_tiene_rol('COMUNION_GESTION') THEN ${DENEGADO} END IF;
      IF NOT sacramentos.f_control_entrega() THEN notificacion := 'El párroco no activó el control de la entrega'; RETURN; END IF;
      SELECT * INTO c FROM sacramentos.comunion_domicilio WHERE id_comunion = NULLIF(j ->> 'id_comunion', '')::integer AND id_parroquia = v_p;
      IF c.id_comunion IS NULL THEN notificacion := 'No encontramos esa solicitud'; RETURN; END IF;
      IF COALESCE(j ->> 'fecha', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN notificacion := 'Indique la fecha de la visita'; RETURN; END IF;
      v_fecha := (j ->> 'fecha')::date;
      IF v_fecha > current_date THEN notificacion := 'La visita todavía no llegó'; RETURN; END IF;
      IF v_fecha < c.fecha_inicio OR v_fecha > COALESCE(c.fecha_fin, v_fecha)
         OR (c.semanal AND extract(isodow FROM v_fecha) <> (SELECT d.orden FROM parametricas.par_clasificador d WHERE d.id_clasificador = c.dia_semana))
         OR (NOT c.semanal AND v_fecha <> c.fecha_inicio) THEN
        notificacion := 'Esa fecha no corresponde a la visita'; RETURN;
      END IF;
      IF v_entregada THEN
        IF c.estado <> 'ACTIVA' THEN notificacion := 'La solicitud está cerrada'; RETURN; END IF;
        INSERT INTO sacramentos.comunion_entregas (id_comunion, fecha, id_usuario) VALUES (c.id_comunion, v_fecha, workflow.f_ctx_usuario())
        ON CONFLICT (id_comunion, fecha) DO NOTHING;
        notificacion := 'Visita marcada como entregada';
      ELSE
        DELETE FROM sacramentos.comunion_entregas WHERE id_comunion = c.id_comunion AND fecha = v_fecha;
        notificacion := 'Se quitó la marca de entregada';
      END IF;
      datoadicional := c.id_comunion; correcto := true; codigoresultado := 200;
    END $procedure$;

    -- ---------------------------------------------------------------- agregar ministros
    -- Varios feligreses a un grupo de ministros de una vez. Sin grupo elegido usa el primero; si no hay, lo crea.
    -- j: { id_grupo, personas: [id_persona, ...] }.
    CREATE PROCEDURE sacramentos.p_agregar_ministros(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_p integer := workflow.f_ctx_parroquia();
      v_tipo integer := parametricas.f_clasificador_id('TIPO_GRUPO', 'MINISTROS');
      v_grupo integer := NULLIF(j ->> 'id_grupo', '')::integer;
      v_personas integer[];
      v_nuevos integer := 0;
      v_ya integer := 0;
      x integer;
    BEGIN
      IF v_p IS NULL OR NOT sacramentos.f_ministros_de_grupo() OR NOT workflow.f_tiene_rol('COMUNION_GESTION') THEN ${DENEGADO} END IF;
      SELECT array_agg(DISTINCT e::integer) INTO v_personas FROM jsonb_array_elements_text(COALESCE(j -> 'personas', '[]')) e WHERE e ~ '^[0-9]+$';
      IF v_personas IS NULL THEN notificacion := 'Elija a los ministros de los feligreses'; RETURN; END IF;
      IF EXISTS (SELECT 1 FROM unnest(v_personas) p WHERE NOT EXISTS (
          SELECT 1 FROM comun.personas pe WHERE pe.id_persona = p AND pe.id_fusionada_en IS NULL AND pe.id_parroquia IN (SELECT parroquia.f_parroquias_hermanas()))) THEN
        notificacion := 'Elija a los ministros de los feligreses'; RETURN;
      END IF;
      IF v_grupo IS NOT NULL AND NOT EXISTS (SELECT 1 FROM grupos.grupos WHERE id_grupo = v_grupo AND id_parroquia = v_p AND estado = 'ACTIVO' AND tipo = v_tipo) THEN
        notificacion := 'Elija un grupo de ministros de la comunión'; RETURN;
      END IF;
      IF v_grupo IS NULL THEN
        SELECT id_grupo INTO v_grupo FROM grupos.grupos WHERE id_parroquia = v_p AND estado = 'ACTIVO' AND tipo = v_tipo ORDER BY id_grupo LIMIT 1;
      END IF;
      IF v_grupo IS NULL THEN
        IF EXISTS (SELECT 1 FROM grupos.grupos WHERE id_parroquia = v_p AND estado = 'ACTIVO' AND lower(nombre) = 'ministros de la comunión') THEN
          notificacion := 'Ya hay un grupo «Ministros de la comunión» de otro tipo: cámbielo en Grupos'; RETURN;
        END IF;
        INSERT INTO grupos.grupos (id_parroquia, tipo, nombre, estado, transaccion, id_creado_por)
        VALUES (v_p, v_tipo, 'Ministros de la comunión', 'ACTIVO', 'CREAR_GRUPO', workflow.f_ctx_usuario()) RETURNING id_grupo INTO v_grupo;
      END IF;
      FOREACH x IN ARRAY v_personas LOOP
        IF EXISTS (SELECT 1 FROM grupos.miembros WHERE id_grupo = v_grupo AND id_persona = x AND estado = 'ACTIVO') THEN
          v_ya := v_ya + 1;
        ELSE
          INSERT INTO grupos.miembros (id_grupo, id_persona, rol, aptitudes, estado, transaccion, id_creado_por)
          VALUES (v_grupo, x, parametricas.f_clasificador_id('ROL_GRUPO', 'MIEMBRO'), '{}', 'ACTIVO', 'AGREGAR_MIEMBRO', workflow.f_ctx_usuario());
          v_nuevos := v_nuevos + 1;
        END IF;
      END LOOP;
      datoadicional := v_grupo; correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN v_nuevos = 1 THEN 'Se agregó 1 ministro' ELSE 'Se agregaron ' || v_nuevos || ' ministros' END
                      || CASE WHEN v_ya = 1 THEN '; 1 ya estaba en el grupo' WHEN v_ya > 1 THEN '; ' || v_ya || ' ya estaban en el grupo' ELSE '' END;
    END $procedure$;
  `);
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    DROP PROCEDURE sacramentos.p_agregar_ministros(text, boolean, text, integer, integer);
    DROP PROCEDURE sacramentos.p_entrega_comunion(text, boolean, text, integer, integer);
    DROP PROCEDURE sacramentos.p_control_entrega_comunion(text, boolean, text, integer, integer);
    ${gestion({ validar: VALIDAR_CLERO, guardar: 'id_clero = v_clero' })}
    ${PARAMETROS_ANTES}
    DROP FUNCTION sacramentos.f_listar_comunion(date, boolean);
    ${LISTA_ANTES}
    DROP FUNCTION sacramentos.f_ministros_de_grupo();
    DROP FUNCTION sacramentos.f_control_entrega();
    DELETE FROM workflow.wf_perfiles_roles_parroquia WHERE rol = 'COMUNION_CONTROL';
    DELETE FROM workflow.wf_perfiles_roles WHERE rol = 'COMUNION_CONTROL';
    DELETE FROM workflow.wf_roles WHERE rol = 'COMUNION_CONTROL';
    DELETE FROM parroquia.parroquia_parametros WHERE clave = 'COMUNION_CONTROL_ENTREGA';
    DELETE FROM parametricas.par_configuracion WHERE clave = 'COMUNION_CONTROL_ENTREGA';
    DELETE FROM workflow.wf_auditoria_tablas WHERE esquema = 'sacramentos' AND tabla = 'comunion_entregas';
    DROP TABLE sacramentos.comunion_entregas;
    UPDATE sacramentos.comunion_domicilio SET id_miembro = NULL;
    ALTER TABLE sacramentos.comunion_domicilio DROP CONSTRAINT ck_comunion_un_encargado, DROP COLUMN id_miembro;
  `);
};
