// Ajustes (2026-12-02):
// - Catequesis: al editar un curso se puede cambiar el sacramento para el que prepara (antes la base lo exigía, pero el
//   formulario de edición no lo mostraba).
// - Personal: el alta fallaba con un vínculo sin sueldo (el monto vacío se convertía a número). Además, si se elige el
//   usuario del sistema no hace falta elegir a la persona: se busca en feligreses a alguien con el mismo nombre del
//   usuario y, si no hay, se lo agrega como feligrés.
export const shorthands = undefined;

const MIG = '1840500000000';
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, personal, comun, parroquia, workflow, parametricas, extensiones`;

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

const CURSO = 'catequesis.p_gestion_curso(text,boolean,text,integer,integer)';
const PERSONAL = 'personal.p_gestion_personal(text,boolean,text,integer,integer)';
const FUNCIONES = [CURSO, PERSONAL];

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${FUNCIONES.map(q).join(', ')}]) f;

    ${parche(CURSO, [[
      `UPDATE catequesis.cursos SET nombre = btrim(j ->> 'nombre'), fecha_inicio = v_ini,`,
      `UPDATE catequesis.cursos SET nombre = btrim(j ->> 'nombre'), tipo = (j ->> 'tipo')::integer, fecha_inicio = v_ini,`,
    ]])}

    -- Feligrés de un usuario de la parroquia: el de su mismo nombre en las parroquias hermanas o uno nuevo.
    CREATE FUNCTION personal.f_persona_de_usuario(p_usuario integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_nombre text;
      v_buscado text;
      v_id integer;
    BEGIN
      SELECT btrim(u.nombres) || ' ' || btrim(u.apellidos) INTO v_nombre FROM workflow.wf_usuario u WHERE u.id_usuario = p_usuario;
      IF v_nombre IS NULL THEN RETURN NULL; END IF;
      v_buscado := array_to_string(comun.f_palabras(v_nombre), ' ');
      SELECT p.id_persona INTO v_id
        FROM comun.f_buscar_ids(v_nombre) i JOIN comun.personas p ON p.id_persona = i
       WHERE p.estado = 'ACTIVA' AND p.id_fusionada_en IS NULL AND p.id_parroquia IN (SELECT parroquia.f_parroquias_hermanas())
         AND array_to_string(comun.f_palabras(comun.f_nombre(p)), ' ') = v_buscado
       ORDER BY p.id_parroquia = workflow.f_ctx_parroquia() DESC, p.id_persona
       LIMIT 1;
      RETURN COALESCE(v_id, comun.f_persona_de_nombre(v_nombre));
    END $$;
    REVOKE ALL ON FUNCTION personal.f_persona_de_usuario(integer) FROM PUBLIC, pc_app;

    ${parche(PERSONAL, [
      [`      IF v_tr IN ('CREAR_PERSONAL', 'EDITAR_PERSONAL') THEN
`, `      IF v_tr IN ('CREAR_PERSONAL', 'EDITAR_PERSONAL') THEN
        -- Con un usuario elegido y sin persona, la persona sale del usuario.
        IF x.id_personal IS NULL AND NULLIF(j ->> 'id_persona', '') IS NULL AND v_usuario IS NOT NULL THEN
          IF NOT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario WHERE id_usuario = v_usuario AND id_parroquia = v_p AND estado_wf = 'ACTIVO') THEN
            notificacion := 'Elija un usuario con acceso a la parroquia'; RETURN;
          END IF;
          j := j || jsonb_build_object('id_persona', personal.f_persona_de_usuario(v_usuario));
        END IF;
`],
      [`notificacion := 'Elija a la persona de los feligreses'; RETURN;`, `notificacion := 'Elija a la persona de los feligreses o el usuario del sistema'; RETURN;`],
      [`THEN (j ->> 'sueldo_mensual')::numeric END`, `THEN NULLIF(j ->> 'sueldo_mensual', '')::numeric END`],
      [`OR (j ->> 'sueldo_mensual')::numeric <= 0 THEN`, `OR NULLIF(j ->> 'sueldo_mensual', '')::numeric <= 0 THEN`],
    ])}
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DO $volver$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $volver$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP FUNCTION personal.f_persona_de_usuario(integer);
  `);
};
