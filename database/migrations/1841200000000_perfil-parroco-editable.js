// El perfil del párroco (o del responsable de un movimiento) también se ajusta en Perfiles (2026-12-03), sólo en su
// parroquia. Para que no se quede sin acceso, conserva siempre la administración de la parroquia (PARROQUIA_ADMIN), y
// Perfiles y la suscripción no se configuran. No lleva «servicios que atiende»: el titular atiende todos.
// Además, un perfil del sistema se puede restablecer: vuelve a los permisos de fábrica y a atender todos los servicios.
export const shorthands = undefined;

const MIG = '1841200000000';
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

const F = {
  deLaParroquia: 'workflow.f_perfiles_de_la_parroquia()',
  listar: 'workflow.f_perfiles_parroquia()',
  gestion: 'workflow.p_perfil_parroquia(text,boolean,text,integer,integer)',
};

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${Object.values(F).map(q).join(', ')}]) f;

    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ('PERFILES_PARROQUIA', 'RESTABLECER_PERFIL', 'Restablecer', 'restart_alt', 4);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ('PERFILES_PARROQUIA', 'ACTIVO', 'RESTABLECER_PERFIL', 'ACTIVO');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ('PERFILES_PARROQUIA', 'PERFILES_PARROQUIA', 'RESTABLECER_PERFIL');

    ${parche(F.deLaParroquia, [[
      `WHERE p.ambito = 'PARROQUIA' AND p.asignable AND NOT p.es_titular`,
      `WHERE p.ambito = 'PARROQUIA' AND (p.asignable OR p.es_titular)`,
    ]])}

    ${parche(F.listar, [
      [`'propio', p.id_parroquia IS NOT NULL,`, `'propio', p.id_parroquia IS NOT NULL, 'titular', p.es_titular,`],
      [`ORDER BY p.id_parroquia IS NOT NULL, p.orden, p.descripcion), '[]'::jsonb)`, `ORDER BY NOT p.es_titular, p.id_parroquia IS NOT NULL, p.orden, p.descripcion), '[]'::jsonb)`],
      // Restablecer: sólo en los perfiles del sistema y cuando la parroquia les cambió algo.
      [`WHERE a.transaccion = 'EDITAR_PERFIL' OR p.id_parroquia IS NOT NULL))`,
       `WHERE a.transaccion = 'EDITAR_PERFIL'
                                         OR a.transaccion = 'RESTABLECER_PERFIL' AND p.id_parroquia IS NULL
                                            AND (EXISTS (SELECT 1 FROM workflow.wf_perfiles_roles_parroquia o WHERE o.id_parroquia = workflow.f_ctx_parroquia() AND o.perfil = p.perfil)
                                                 OR EXISTS (SELECT 1 FROM workflow.wf_perfiles_servicios s WHERE s.id_parroquia = workflow.f_ctx_parroquia() AND s.perfil = p.perfil))
                                         OR a.transaccion NOT IN ('EDITAR_PERFIL', 'RESTABLECER_PERFIL') AND p.id_parroquia IS NOT NULL))`],
    ])}

    ${parche(F.gestion, [[
      `IF v_tr IN ('INHABILITAR_PERFIL', 'HABILITAR_PERFIL') THEN`,
      `IF v_tr = 'RESTABLECER_PERFIL' THEN
        IF f.id_parroquia IS NOT NULL THEN notificacion := 'Un perfil creado por la parroquia no tiene configuración inicial: edítelo'; RETURN; END IF;
        DELETE FROM workflow.wf_perfiles_roles_parroquia WHERE id_parroquia = v_p AND perfil = f.perfil;
        DELETE FROM workflow.wf_perfiles_servicios WHERE id_parroquia = v_p AND perfil = f.perfil;
        correcto := true; codigoresultado := 200; datoadicional := 0;
        notificacion := 'Perfil restablecido: tiene los permisos iniciales y atiende todos los servicios'; RETURN;
      END IF;

      IF v_tr IN ('INHABILITAR_PERFIL', 'HABILITAR_PERFIL') THEN`,
    ], [
      `IF cardinality(v_roles) = 0 THEN notificacion := 'Elija al menos un permiso'; RETURN; END IF;`,
      `IF cardinality(v_roles) = 0 THEN notificacion := 'Elija al menos un permiso'; RETURN; END IF;
      IF f.es_titular AND NOT 'PARROQUIA_ADMIN' = ANY (v_roles) THEN
        notificacion := 'El titular conserva la administración de la parroquia: sin ella no podría volver a dar permisos'; RETURN;
      END IF;`,
    ], [
      `SELECT COALESCE(array_agg(DISTINCT y), '{}') INTO v_servicios FROM jsonb_array_elements_text(COALESCE(j -> 'servicios', '[]'::jsonb)) y;`,
      `SELECT COALESCE(array_agg(DISTINCT y), '{}') INTO v_servicios FROM jsonb_array_elements_text(COALESCE(j -> 'servicios', '[]'::jsonb)) y;
      IF f.es_titular THEN v_servicios := '{}'; END IF;`,
    ]])}
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DO $$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DELETE FROM workflow.wf_roles_transacciones WHERE transaccion = 'RESTABLECER_PERFIL';
    DELETE FROM workflow.wf_transiciones WHERE transaccion = 'RESTABLECER_PERFIL';
    DELETE FROM workflow.wf_transacciones WHERE transaccion = 'RESTABLECER_PERFIL';
  `);
};
