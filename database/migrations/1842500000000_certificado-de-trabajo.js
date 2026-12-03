// Certificados de trabajo y documentos del personal sin datos en blanco (2026-12-03).
//  - Nuevos datos: la nacionalidad del feligrés, la cédula del clero (cifrada, para firmar los contratos) y las funciones
//    del personal.
//  - f_datos_documento entrega todo lo que el contrato o el certificado necesita: con eso la API rechaza el documento si
//    falta algo, y el formulario lo pide.
//  - p_completar_datos_documento guarda lo que el formulario completó: en el feligrés (documento de identidad, sexo,
//    estado civil, nacimiento, nacionalidad, dirección, celular), en el personal (cargo, funciones), en el clero que firma
//    (cédula) y, si la persona es usuario del sistema, su celular como teléfono del usuario. Sólo escribe lo que viene con
//    valor: un campo vacío no borra nada.
export const shorthands = undefined;

const MIG = '1842500000000';
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, personal, comun, parroquia, workflow, parametricas, extensiones`;
const GESTIONA = `workflow.f_ctx_parroquia() IS NOT NULL AND workflow.f_tiene_rol('PERSONAL_GESTION') AND empresa.f_modulo_habilitado('PERSONAL')`;
const nombreClas = (col) => `(SELECT c.nombre FROM parametricas.par_clasificador c WHERE c.id_clasificador = ${col})`;
const codigoClas = (col) => `(SELECT c.codigo FROM parametricas.par_clasificador c WHERE c.id_clasificador = ${col})`;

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

const DATOS = 'personal.f_datos_documento(integer)';
const PERSONA = 'comun.p_gestion_persona(text,boolean,text,integer,integer)';
const DETALLE_PERSONA = 'comun.f_detalle_persona(integer)';
const CLERO = 'parroquia.p_gestion_clero(text,boolean,text,integer,integer)';
const PERSONAL = 'personal.p_gestion_personal(text,boolean,text,integer,integer)';
const RESPALDADAS = [DATOS, PERSONA, DETALLE_PERSONA, CLERO, PERSONAL];

// El clero que firma por la parroquia: el párroco (o el primer sacerdote propio), como f_firmante_sugerido.
const FIRMANTE = `(SELECT c.id_clero FROM parroquia.clero c
        LEFT JOIN workflow.wf_perfiles_usuario pu ON pu.id_usuario = c.id_usuario AND pu.id_parroquia = c.id_parroquia AND pu.perfil = 'PARROCO' AND pu.estado_wf = 'ACTIVO'
        JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo AND t.codigo IN ('SACERDOTE', 'OBISPO')
       WHERE c.id_parroquia = workflow.f_ctx_parroquia() AND c.estado = 'ACTIVO' AND c.origen = 'PROPIO'
       ORDER BY pu.id_perfil_usuario IS NULL, c.id_clero LIMIT 1)`;

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${RESPALDADAS.map(q).join(', ')}]) f;

    ALTER TABLE comun.personas ADD COLUMN nacionalidad varchar(40);
    ALTER TABLE parroquia.clero ADD COLUMN ci_cif bytea, ADD COLUMN ci_version integer;
    ALTER TABLE personal.personal ADD COLUMN funciones varchar(600);

    -- Feligreses: la nacionalidad se guarda si viene en el formulario; si no viene, queda la que estaba.
    ${parche(PERSONA, [[
      `direccion = NULLIF(btrim(j ->> 'direccion'), ''),`,
      `direccion = NULLIF(btrim(j ->> 'direccion'), ''),
             nacionalidad = CASE WHEN j ? 'nacionalidad' THEN left(NULLIF(btrim(j ->> 'nacionalidad'), ''), 40) ELSE nacionalidad END,`,
    ]])}
    ${parche(DETALLE_PERSONA, [[`'direccion', p.direccion,`, `'direccion', p.direccion, 'nacionalidad', p.nacionalidad,`]])}

    -- Clero: la cédula, cifrada con la clave de la parroquia, si viene en el formulario.
    ${parche(CLERO, [
      [`RETURNING id_clero INTO datoadicional;`, `RETURNING id_clero INTO datoadicional;
        IF NULLIF(btrim(j ->> 'ci'), '') IS NOT NULL THEN
          UPDATE parroquia.clero SET ci_cif = parroquia.f_cifrar(upper(left(btrim(j ->> 'ci'), 20))), ci_version = parroquia.f_version_escritura(workflow.f_ctx_parroquia())
           WHERE id_clero = datoadicional;
        END IF;`],
      [`celular = NULLIF(btrim(j ->> 'celular'), ''), transaccion = v_tr,`, `celular = NULLIF(btrim(j ->> 'celular'), ''), transaccion = v_tr,
               ci_cif = CASE WHEN j ? 'ci' THEN parroquia.f_cifrar(upper(left(NULLIF(btrim(j ->> 'ci'), ''), 20))) ELSE ci_cif END,
               ci_version = CASE WHEN j ? 'ci' THEN parroquia.f_version_escritura(workflow.f_ctx_parroquia()) ELSE ci_version END,`],
    ])}

    -- La cédula de un miembro del clero, para editarla (con los permisos de quien ve el clero).
    CREATE FUNCTION parroquia.f_ci_clero(p_id integer) RETURNS text
    LANGUAGE sql STABLE AS $$
      SELECT parroquia.f_descifrar(c.ci_cif, c.ci_version, c.id_parroquia) FROM parroquia.clero c
       WHERE c.id_clero = p_id AND c.id_parroquia = workflow.f_ctx_parroquia() AND c.ci_cif IS NOT NULL
    $$;
    GRANT EXECUTE ON FUNCTION parroquia.f_ci_clero(integer) TO pc_app;

    -- Personal: las funciones, que el contrato y el certificado describen.
    ${parche(PERSONAL, [[
      `cargo = NULLIF(btrim(j ->> 'cargo'), ''),`,
      `cargo = NULLIF(btrim(j ->> 'cargo'), ''), funciones = CASE WHEN j ? 'funciones' THEN left(NULLIF(btrim(j ->> 'funciones'), ''), 600) ELSE funciones END,`,
    ]])}

    CREATE OR REPLACE FUNCTION personal.f_datos_documento(p_id integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'tipo', personal.f_tipo_documento(x.tipo_vinculo), 'vinculo_codigo', v.codigo, 'vinculo', v.nombre,
        'area', ${nombreClas('x.area')}, 'cargo', x.cargo, 'funciones', x.funciones, 'fecha_ingreso', x.fecha_ingreso,
        'fecha_retiro', x.fecha_retiro, 'activo', x.estado = 'ACTIVO',
        'sueldo_mensual', x.sueldo_mensual, 'modalidad_pago', x.modalidad_pago, 'pago_diario', x.pago_diario, 'horario', x.horario,
        'parroquia', pa.nombre, 'direccion_parroquia', pa.direccion, 'ciudad', parametricas.f_territorio_etiqueta(pa.id_territorio),
        'representante', sacramentos.f_firmante_sugerido(),
        'id_clero_firmante', f.id_clero, 'ci_firmante', parroquia.f_descifrar(f.ci_cif, f.ci_version, f.id_parroquia),
        'nombre', personal.f_nombre(x.id_personal), 'id_persona', pe.id_persona,
        'documento', (SELECT concat_ws(' ', t.nombre, parroquia.f_descifrar(d.numero_cif, d.version_clave, d.id_parroquia),
                                       NULLIF(parroquia.f_descifrar(d.complemento_cif, d.version_clave, d.id_parroquia), ''))
                        FROM comun.persona_documentos d JOIN parametricas.par_clasificador t ON t.id_clasificador = d.tipo
                       WHERE d.id_persona = pe.id_persona AND d.estado = 'ACTIVO' ORDER BY d.id_documento LIMIT 1),
        'id_sexo', pe.id_sexo, 'sexo', ${codigoClas('pe.id_sexo')},
        'fecha_nacimiento', pe.fecha_nacimiento, 'id_estado_civil', pe.id_estado_civil, 'estado_civil', ${nombreClas('pe.id_estado_civil')},
        'nacionalidad', pe.nacionalidad, 'direccion', pe.direccion, 'celular', pe.celular, 'correo', pe.correo,
        'usuario', x.id_usuario IS NOT NULL)
        FROM personal.personal x
        JOIN parametricas.par_clasificador v ON v.id_clasificador = x.tipo_vinculo
        JOIN comun.personas pe ON pe.id_persona = x.id_persona
        JOIN parroquia.parroquias pa ON pa.id_parroquia = x.id_parroquia
        LEFT JOIN parroquia.clero f ON f.id_clero = ${FIRMANTE}
       WHERE x.id_personal = p_id AND x.id_parroquia = workflow.f_ctx_parroquia() AND ${GESTIONA}
    $$;

    -- Guarda lo que el formulario del documento completó, cada dato en su registro. Lo vacío no se toca.
    CREATE PROCEDURE personal.p_completar_datos_documento(IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '', INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      j jsonb := p_json::jsonb;
      x personal.personal%ROWTYPE;
      pe comun.personas%ROWTYPE;
      v_sexo integer := NULLIF(j ->> 'id_sexo', '')::integer;
      v_civil integer := NULLIF(j ->> 'id_estado_civil', '')::integer;
      v_nac date := NULLIF(j ->> 'fecha_nacimiento', '')::date;
      v_nacionalidad text := left(NULLIF(btrim(j ->> 'nacionalidad'), ''), 40);
      v_direccion text := left(NULLIF(btrim(j ->> 'direccion'), ''), 300);
      v_celular text := NULLIF(btrim(j ->> 'celular'), '');
      v_cargo text := NULLIF(btrim(j ->> 'cargo'), '');
      v_funciones text := left(NULLIF(btrim(j ->> 'funciones'), ''), 600);
      v_ci text := upper(left(NULLIF(btrim(j ->> 'ci_firmante'), ''), 20));
      v_doc_tipo integer := NULLIF(j #>> '{documento,tipo}', '')::integer;
      v_doc_num text := upper(NULLIF(btrim(j #>> '{documento,numero}'), ''));
      v_doc_comp text := upper(NULLIF(btrim(j #>> '{documento,complemento}'), ''));
      v_tipo record;
      v_version integer;
      v_clave text;
      v_firmante integer;
    BEGIN
      IF NOT (${GESTIONA}) THEN notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN; END IF;
      SELECT * INTO x FROM personal.personal WHERE id_personal = NULLIF(j ->> 'id', '')::integer AND id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE;
      IF x.id_personal IS NULL THEN notificacion := 'No encontramos a la persona'; RETURN; END IF;
      SELECT * INTO pe FROM comun.personas WHERE id_persona = x.id_persona FOR UPDATE;

      -- Validaciones
      IF v_sexo IS NOT NULL AND NOT EXISTS (SELECT 1 FROM parametricas.f_clasificador('SEXO') WHERE id = v_sexo) THEN notificacion := 'Elija el sexo'; RETURN; END IF;
      IF v_civil IS NOT NULL AND NOT EXISTS (SELECT 1 FROM parametricas.f_clasificador('ESTADO_CIVIL') WHERE id = v_civil) THEN notificacion := 'Elija el estado civil'; RETURN; END IF;
      IF v_nac IS NOT NULL AND (v_nac > current_date - interval '14 years' OR v_nac < current_date - interval '110 years') THEN
        notificacion := 'Revise la fecha de nacimiento: debe tener entre 14 y 110 años'; RETURN;
      END IF;
      IF v_celular IS NOT NULL AND NOT parametricas.f_telefono_valido(v_celular) THEN notificacion := 'El celular debe tener 8 dígitos y no empezar con 0'; RETURN; END IF;
      IF v_cargo IS NOT NULL AND length(v_cargo) > 120 THEN notificacion := 'El cargo es demasiado largo'; RETURN; END IF;
      IF v_doc_num IS NOT NULL THEN
        SELECT * INTO v_tipo FROM parametricas.f_clasificador('TIPO_DOCUMENTO') WHERE id = v_doc_tipo;
        IF v_tipo.id IS NULL THEN notificacion := 'Elija el tipo de documento'; RETURN; END IF;
        IF COALESCE(v_tipo.atributos ->> 'patron', '') <> '' AND v_doc_num !~ ('^(' || (v_tipo.atributos ->> 'patron') || ')$') THEN
          notificacion := COALESCE(v_tipo.atributos ->> 'mensaje', 'El número de documento no es válido'); RETURN;
        END IF;
      END IF;

      -- Feligrés
      UPDATE comun.personas SET id_sexo = COALESCE(v_sexo, id_sexo), id_estado_civil = COALESCE(v_civil, id_estado_civil),
             fecha_nacimiento = COALESCE(v_nac, fecha_nacimiento), precision_nacimiento = CASE WHEN v_nac IS NOT NULL THEN 'EXACTA' ELSE precision_nacimiento END,
             nacionalidad = COALESCE(v_nacionalidad, nacionalidad), direccion = COALESCE(v_direccion, direccion), celular = COALESCE(v_celular, celular),
             transaccion = 'EDITAR_PERSONA', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_persona = pe.id_persona
         AND (v_sexo, v_civil, v_nac, v_nacionalidad, v_direccion, v_celular) IS DISTINCT FROM (NULL::integer, NULL::integer, NULL::date, NULL::text, NULL::text, NULL::text);
      -- El documento de identidad sólo se agrega si la persona no tiene ninguno; para cambiarlo está su ficha de feligrés.
      IF v_doc_num IS NOT NULL AND NOT EXISTS (SELECT 1 FROM comun.persona_documentos WHERE id_persona = pe.id_persona AND estado = 'ACTIVO') THEN
        v_version := parroquia.f_version_escritura(pe.id_parroquia);
        v_clave := parroquia.f_clave_interna(pe.id_parroquia, v_version);
        IF EXISTS (SELECT 1 FROM comun.persona_documentos d WHERE d.id_parroquia = pe.id_parroquia AND d.estado = 'ACTIVO' AND d.id_persona <> pe.id_persona
                    AND d.indice_cif = comun.f_indice_documento(v_doc_num, v_clave)) THEN
          notificacion := 'Ya existe otro feligrés con ese número de documento: revise el número'; RETURN;
        END IF;
        INSERT INTO comun.persona_documentos (id_persona, id_parroquia, version_clave, tipo, numero_cif, complemento_cif, indice_cif, id_creado_por)
        VALUES (pe.id_persona, pe.id_parroquia, v_version, v_doc_tipo, extensiones.pgp_sym_encrypt(v_doc_num, v_clave, 'cipher-algo=aes256, s2k-mode=1'),
                extensiones.pgp_sym_encrypt(v_doc_comp, v_clave, 'cipher-algo=aes256, s2k-mode=1'), comun.f_indice_documento(v_doc_num, v_clave), workflow.f_ctx_usuario());
      END IF;

      -- Personal
      IF v_cargo IS NOT NULL OR v_funciones IS NOT NULL THEN
        UPDATE personal.personal SET cargo = COALESCE(v_cargo, cargo), funciones = COALESCE(v_funciones, funciones),
               id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_personal = x.id_personal;
      END IF;

      -- Usuario del sistema: sólo el celular, como su teléfono. El correo de ingreso no se toca.
      IF v_celular IS NOT NULL AND x.id_usuario IS NOT NULL THEN
        UPDATE workflow.wf_usuario SET telefono = v_celular, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_usuario = x.id_usuario AND telefono IS DISTINCT FROM v_celular;
      END IF;

      -- Clero que firma: su cédula.
      IF v_ci IS NOT NULL THEN
        v_firmante := ${FIRMANTE};
        IF v_firmante IS NOT NULL THEN
          UPDATE parroquia.clero SET ci_cif = parroquia.f_cifrar(v_ci, id_parroquia), ci_version = parroquia.f_version_escritura(id_parroquia),
                 id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
           WHERE id_clero = v_firmante;
        END IF;
      END IF;

      correcto := true; codigoresultado := 200; datoadicional := x.id_personal; notificacion := 'Datos guardados';
    END $$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DO $respaldo$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $respaldo$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP PROCEDURE personal.p_completar_datos_documento(text, boolean, text, integer, integer);
    DROP FUNCTION parroquia.f_ci_clero(integer);
    ALTER TABLE personal.personal DROP COLUMN funciones;
    ALTER TABLE parroquia.clero DROP COLUMN ci_cif, DROP COLUMN ci_version;
    ALTER TABLE comun.personas DROP COLUMN nacionalidad;
  `);
};
