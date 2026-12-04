// Suspender una parroquia y suspender su suscripción es lo mismo, se haga desde Empresa > Parroquias o desde
// Empresa > Suscripciones, y en los dos casos la parroquia queda en sólo consulta (antes, la parroquia suspendida
// dejaba a sus usuarios sin entrar y la suscripción suspendida sólo les impedía registrar).
//
// - Suspender la suscripción suspende todas sus parroquias activas; reactivarla las reactiva.
// - Suspender una parroquia suspende sólo esa; si con ella ya no queda ninguna activa en la suscripción, la
//   suscripción también queda suspendida. Reactivar una parroquia de una suscripción suspendida reactiva la
//   suscripción, pero no las demás parroquias que sigan suspendidas.
// - Una parroquia suspendida (por sí sola o por su suscripción) puede entrar al sistema, consultar y ver su
//   suscripción, pero no registrar ni cambiar datos; su página pública muestra el aviso de cuenta suspendida.
//
// Lo sincronizan dos disparadores, así vale para cualquier camino (también los movimientos), y al aplicar la
// migración se igualan los datos que ya estaban desparejos.
export const shorthands = undefined;

const MIG = '1843100000000';
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, workflow`;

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
  misParroquias: 'workflow.f_mis_parroquias(integer)',
  misPaginas: 'web.f_mis_paginas(integer)',
  bloqueo: 'empresa.f_bloqueo_escritura(character varying)',
  aviso: 'empresa.f_aviso_suscripcion()',
  suspendida: 'web.f_parroquia_suspendida(integer)',
};

// Quien trabaja en una parroquia suspendida sigue entrando (en sólo consulta).
const ENTRA = [`JOIN parroquia.parroquias pa ON pa.id_parroquia = pu.id_parroquia AND pa.estado = 'ACTIVA'`,
  `JOIN parroquia.parroquias pa ON pa.id_parroquia = pu.id_parroquia AND pa.estado IN ('ACTIVA', 'SUSPENDIDA')`];

const PARROQUIA_SUSPENDIDA = `EXISTS (SELECT 1 FROM parroquia.parroquias WHERE id_parroquia = workflow.f_ctx_parroquia() AND estado = 'SUSPENDIDA')`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${Object.values(F).map(q).join(', ')}]) f;

    -- ---------------------------------------------------------------- datos que ya estaban desparejos
    UPDATE parroquia.parroquias p SET estado = 'SUSPENDIDA', transaccion = 'SUSPENDER_PARROQUIA', fecha_modificado = now()
      FROM empresa.suscripciones s
     WHERE s.id_suscripcion = p.id_suscripcion AND s.estado = 'SUSPENDIDA' AND p.estado = 'ACTIVA';
    UPDATE empresa.suscripciones s SET estado = 'SUSPENDIDA', transaccion = 'SUSPENDER_SUSCRIPCION', fecha_modificado = now(),
           motivo = COALESCE(s.motivo, 'Sus parroquias están suspendidas')
     WHERE s.estado = 'VIGENTE'
       AND EXISTS (SELECT 1 FROM parroquia.parroquias p WHERE p.id_suscripcion = s.id_suscripcion AND p.estado = 'SUSPENDIDA')
       AND NOT EXISTS (SELECT 1 FROM parroquia.parroquias p WHERE p.id_suscripcion = s.id_suscripcion AND p.estado = 'ACTIVA');

    -- ---------------------------------------------------------------- sincronización
    -- La suscripción cambia: sus parroquias la siguen. Si el cambio viene de una parroquia, no se propaga.
    CREATE FUNCTION empresa.tg_suscripcion_a_parroquias() RETURNS trigger
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      IF COALESCE(current_setting('pc.sin_cascada', true), '') = '1' THEN RETURN NULL; END IF;
      IF NEW.estado = 'SUSPENDIDA' THEN
        UPDATE parroquia.parroquias SET estado = 'SUSPENDIDA', transaccion = 'SUSPENDER_PARROQUIA', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_suscripcion = NEW.id_suscripcion AND estado = 'ACTIVA';
      ELSIF OLD.estado = 'SUSPENDIDA' AND NEW.estado = 'VIGENTE' THEN
        UPDATE parroquia.parroquias SET estado = 'ACTIVA', transaccion = 'REACTIVAR_PARROQUIA', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_suscripcion = NEW.id_suscripcion AND estado = 'SUSPENDIDA';
      END IF;
      RETURN NULL;
    END $$;
    CREATE TRIGGER tg_suscripcion_a_parroquias AFTER UPDATE OF estado ON empresa.suscripciones
      FOR EACH ROW WHEN (OLD.estado IS DISTINCT FROM NEW.estado) EXECUTE FUNCTION empresa.tg_suscripcion_a_parroquias();

    -- La parroquia cambia: la suscripción se suspende cuando no le queda ninguna activa y se reactiva con la primera.
    CREATE FUNCTION empresa.tg_parroquia_a_suscripcion() RETURNS trigger
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      IF NEW.id_suscripcion IS NULL THEN RETURN NULL; END IF;
      PERFORM set_config('pc.sin_cascada', '1', true);
      IF NEW.estado = 'SUSPENDIDA'
         AND NOT EXISTS (SELECT 1 FROM parroquia.parroquias WHERE id_suscripcion = NEW.id_suscripcion AND estado = 'ACTIVA') THEN
        UPDATE empresa.suscripciones SET estado = 'SUSPENDIDA', transaccion = 'SUSPENDER_SUSCRIPCION', motivo = COALESCE(motivo, 'Parroquia suspendida'),
               id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_suscripcion = NEW.id_suscripcion AND estado = 'VIGENTE';
      ELSIF NEW.estado = 'ACTIVA' AND OLD.estado = 'SUSPENDIDA' THEN
        UPDATE empresa.suscripciones SET estado = 'VIGENTE', transaccion = 'REACTIVAR_SUSCRIPCION', motivo = NULL,
               id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_suscripcion = NEW.id_suscripcion AND estado = 'SUSPENDIDA';
      END IF;
      PERFORM set_config('pc.sin_cascada', '', true);
      RETURN NULL;
    END $$;
    CREATE TRIGGER tg_parroquia_a_suscripcion AFTER UPDATE OF estado ON parroquia.parroquias
      FOR EACH ROW WHEN (OLD.estado IS DISTINCT FROM NEW.estado) EXECUTE FUNCTION empresa.tg_parroquia_a_suscripcion();
  `);

  pgm.sql(parche(F.misParroquias, [ENTRA]));
  pgm.sql(parche(F.misPaginas, [[`JOIN parroquia.parroquias pa ON pa.id_parroquia = w.id_parroquia AND pa.estado = 'ACTIVA'`,
    `JOIN parroquia.parroquias pa ON pa.id_parroquia = w.id_parroquia AND pa.estado IN ('ACTIVA', 'SUSPENDIDA')`]]));
  // Una parroquia suspendida por sí sola (con la suscripción vigente porque le quedan otras) también sólo consulta.
  pgm.sql(parche(F.bloqueo, [[
    `      v := empresa.f_situacion(empresa.f_suscripcion_de(workflow.f_ctx_parroquia()));`,
    `      IF ${PARROQUIA_SUSPENDIDA} THEN
        RETURN 'La parroquia está suspendida: puede consultar, pero no registrar ni cambiar datos. Comuníquese con Párroco Control';
      END IF;
      v := empresa.f_situacion(empresa.f_suscripcion_de(workflow.f_ctx_parroquia()));`,
  ]]));
  pgm.sql(parche(F.aviso, [[
    `      IF v IS NULL OR v ->> 'estado' NOT IN`,
    `      IF ${PARROQUIA_SUSPENDIDA} AND COALESCE(v ->> 'estado', '') <> 'SUSPENDIDA' THEN
        v := COALESCE(v, '{}'::jsonb) || jsonb_build_object('estado', 'SUSPENDIDA', 'escribe', false, 'tono', 'peligro', 'descripcion', 'Suspendida', 'parroquia', true);
      END IF;
      IF v IS NULL OR v ->> 'estado' NOT IN`,
  ]]));
  // La página pública también queda con el aviso cuando la suspendida es sólo la parroquia.
  pgm.sql(parche(F.suspendida, [[
    `WHERE p.id_parroquia = p_parroquia AND s.estado = 'SUSPENDIDA')`,
    `WHERE p.id_parroquia = p_parroquia AND s.estado = 'SUSPENDIDA')
          OR EXISTS (SELECT 1 FROM parroquia.parroquias p WHERE p.id_parroquia = p_parroquia AND p.estado = 'SUSPENDIDA')`,
  ]]));
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    DROP TRIGGER tg_parroquia_a_suscripcion ON parroquia.parroquias;
    DROP TRIGGER tg_suscripcion_a_parroquias ON empresa.suscripciones;
    DROP FUNCTION empresa.tg_parroquia_a_suscripcion();
    DROP FUNCTION empresa.tg_suscripcion_a_parroquias();
    DO $restaura$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $restaura$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
  `);
};
