// El párroco titular amplía su plan con más parroquias y las da de alta él mismo (pedido del 2026-12-02). Antes sólo la
// empresa cambiaba la cantidad de parroquias y registraba la nueva.
//
// - Cambiar plan: el titular sube o baja la cantidad de parroquias (nunca por debajo de las que ya tiene).
// - Agregar parroquia: si el plan tiene lugar libre, el titular registra la nueva parroquia en su suscripción y queda
//   como su párroco. Se crea con su clave de cifrado y su página, como cuando la registra la empresa.
export const shorthands = undefined;

const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;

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
const PARCHES = [
  ['empresa.p_gestion_suscripcion(text,boolean,text,integer,integer)', [
    [`-- Las parroquias sólo las cambia la empresa: el párroco las suma al pedir el alta de otra.`, `-- Las parroquias las cambia la empresa o el titular, nunca por debajo de las que ya tiene.`],
    [`IF workflow.f_ctx_es_empresa() AND NULLIF(j ->> 'parroquias', '') IS NOT NULL THEN`, `IF NULLIF(j ->> 'parroquias', '') IS NOT NULL THEN`],
  ]],
];

export const up = (pgm) => {
  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
  pgm.sql(String.raw`
    -- Lugar libre en el plan para otra parroquia, para la pantalla de la suscripción.
    CREATE FUNCTION empresa.f_lugar_parroquia() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, workflow AS $$
      SELECT jsonb_build_object('contratadas', s.cantidad_parroquias,
               'en_uso', (SELECT count(*) FROM parroquia.parroquias x WHERE x.id_suscripcion = s.id_suscripcion AND x.estado <> 'INACTIVA'),
               'puede', workflow.f_tiene_rol('SUSCRIPCION_TITULAR') AND s.estado = 'VIGENTE')
        FROM parroquia.parroquias p JOIN empresa.suscripciones s ON s.id_suscripcion = p.id_suscripcion
       WHERE p.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('SUSCRIPCION_TITULAR')
    $$;

    CREATE PROCEDURE empresa.p_agregar_parroquia(${SALIDA}
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, workflow, parametricas, extensiones AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_p integer := workflow.f_ctx_parroquia();
      v_u integer := workflow.f_ctx_usuario();
      s empresa.suscripciones%ROWTYPE;
      v_en_uso integer;
      v_estado varchar := workflow.f_estado_alta('PARROQUIAS', 'CREAR_PARROQUIA');
      v_sig varchar;
      v_id integer;
      v_nombre text := btrim(regexp_replace(COALESCE(j ->> 'nombre', ''), '\s+', ' ', 'g'));
      v_tel text := NULLIF(btrim(COALESCE(j ->> 'telefono_parroquia', '')), '');
      v_correo text := NULLIF(lower(btrim(COALESCE(j ->> 'correo_parroquia', ''))), '');
      -- El mismo perfil titular que tiene en la parroquia desde donde la agrega (párroco).
      v_perfil varchar := (SELECT pu.perfil FROM workflow.wf_perfiles_usuario pu JOIN workflow.wf_perfiles x ON x.perfil = pu.perfil AND x.es_titular
                            WHERE pu.id_usuario = workflow.f_ctx_usuario() AND pu.id_parroquia = workflow.f_ctx_parroquia() AND pu.estado_wf = 'ACTIVO' LIMIT 1);
    BEGIN
      IF v_p IS NULL OR NOT workflow.f_tiene_rol('SUSCRIPCION_TITULAR') OR v_perfil IS NULL OR parroquia.f_tipo_entidad(v_p) IS DISTINCT FROM 'PARROQUIA' THEN notificacion := 'Sólo el párroco titular agrega parroquias a su suscripción'; RETURN; END IF;
      SELECT x.* INTO s FROM empresa.suscripciones x JOIN parroquia.parroquias p ON p.id_suscripcion = x.id_suscripcion WHERE p.id_parroquia = v_p FOR UPDATE OF x;
      IF s.id_suscripcion IS NULL OR s.estado <> 'VIGENTE' THEN notificacion := 'La suscripción debe estar vigente para agregar parroquias'; RETURN; END IF;
      SELECT count(*) INTO v_en_uso FROM parroquia.parroquias WHERE id_suscripcion = s.id_suscripcion AND estado <> 'INACTIVA';
      IF v_en_uso >= s.cantidad_parroquias THEN
        notificacion := format('Su plan es para %s %s y ya están en uso: amplíelo en Cambiar plan', s.cantidad_parroquias, CASE WHEN s.cantidad_parroquias = 1 THEN 'parroquia' ELSE 'parroquias' END); RETURN;
      END IF;
      IF length(v_nombre) NOT BETWEEN 3 AND 160 THEN notificacion := 'Indique el nombre de la parroquia'; RETURN; END IF;
      IF EXISTS (SELECT 1 FROM parroquia.parroquias WHERE lower(nombre) = lower(v_nombre) AND id_suscripcion = s.id_suscripcion) THEN notificacion := 'Ya tiene una parroquia con ese nombre'; RETURN; END IF;
      IF NOT EXISTS (SELECT 1 FROM parametricas.par_eclesiastico WHERE id_circunscripcion = NULLIF(j ->> 'id_circunscripcion', '')::integer) THEN notificacion := 'Elija la diócesis'; RETURN; END IF;
      IF NOT EXISTS (SELECT 1 FROM parametricas.par_territorial WHERE id_parametro = NULLIF(j ->> 'id_territorio', '')::integer AND id_nivel = 3) THEN notificacion := 'Elija el municipio'; RETURN; END IF;
      IF v_tel IS NOT NULL AND NOT parametricas.f_telefono_valido(v_tel) THEN notificacion := 'El teléfono debe tener 8 dígitos y no empezar con 0'; RETURN; END IF;
      IF v_correo IS NOT NULL AND NOT parametricas.f_correo_valido(v_correo) THEN notificacion := 'Indique un correo válido'; RETURN; END IF;
      SELECT estado_final INTO v_sig FROM workflow.wf_transiciones WHERE tabla = 'PARROQUIAS' AND transaccion = 'CREAR_PARROQUIA' AND estado_inicial = v_estado;

      INSERT INTO parroquia.parroquias (id_suscripcion, codigo, nombre, id_circunscripcion, id_territorio, direccion, telefono, correo, moneda, estado, transaccion, id_creado_por)
      VALUES (s.id_suscripcion, 'PAR-' || lpad(nextval('parroquia.parroquias_codigo_seq')::text, 5, '0'), v_nombre,
              (j ->> 'id_circunscripcion')::integer, (j ->> 'id_territorio')::integer, NULLIF(btrim(COALESCE(j ->> 'direccion', '')), ''), v_tel, v_correo,
              (SELECT h.id_clasificador FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                WHERE g.codigo = 'MONEDA' AND h.codigo = 'BOB'), COALESCE(v_sig, 'ACTIVA'), 'CREAR_PARROQUIA', v_u)
      RETURNING id_parroquia INTO v_id;
      PERFORM parroquia.f_crear_clave(v_id, 1, 'ACTIVA');
      INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_parroquia, transaccion, id_creado_por)
      VALUES (v_u, v_perfil, v_id, 'CREAR_PARROQUIA', v_u);
      datoadicional := v_id; correcto := true; codigoresultado := 200;
      notificacion := format('Parroquia «%s» agregada: elíjala arriba, en el nombre de la parroquia, para empezar a configurarla', v_nombre);
    END $procedure$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DROP PROCEDURE empresa.p_agregar_parroquia(text, boolean, text, integer, integer);
    DROP FUNCTION empresa.f_lugar_parroquia();
  `);
  [...PARCHES].reverse().forEach(([firma, pares]) => pgm.sql(parche(firma, inverso(pares))));
};
