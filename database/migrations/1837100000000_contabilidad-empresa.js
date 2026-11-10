// Contabilidad propia de la empresa. Reusa la contabilidad de las parroquias en un lugar interno de tipo EMPRESA
// ("Contabilidad de la empresa"), separado de las parroquias: nunca aparece en sus listas ni recibe avisos.
// - Entran el Superadministrador y quien tenga el perfil Contabilidad de la empresa (se da en Usuarios > Equipo).
// - Categorías propias: ingresos por suscripciones, servicios extra y servicio de peregrinaciones; gastos de hosting,
//   dominio, correo, capacitaciones, publicidad, eventos, comisiones y devoluciones, entre otros.
// - Cada cuenta de cobro de la empresa tiene su cuenta contable. Entran solos: los pagos de suscripción confirmados (la
//   mensualidad y los servicios extra, aparte), los cobros de peregrinaciones pagados y las devoluciones. Al instalar se
//   cargan los que ya estaban, con su fecha.
export const shorthands = undefined;

const MIG = '1837100000000';
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, contabilidad, workflow, parametricas`;

const CATEGORIAS = [
  ['INGRESO', 'SUSCRIPCIONES', 'Suscripciones de parroquias'], ['INGRESO', 'SERVICIOS_EXTRA', 'Servicios extra (transcripción y otros)'],
  ['INGRESO', 'SERVICIO_PEREGRINACIONES', 'Servicio de peregrinaciones'], ['INGRESO', 'OTROS_INGRESOS', 'Otros ingresos'],
  ['GASTO', 'HOSTING', 'Hosting y servidores'], ['GASTO', 'DOMINIO', 'Dominio web'], ['GASTO', 'CORREO', 'Correo (PrivateEmail y envío de correos)'],
  ['GASTO', 'CAPACITACIONES', 'Capacitaciones'], ['GASTO', 'PUBLICIDAD', 'Publicidad'], ['GASTO', 'EVENTOS', 'Eventos'],
  ['GASTO', 'COMISIONES', 'Comisiones de colaboradores'], ['GASTO', 'DEVOLUCIONES', 'Devoluciones a parroquias'],
  ['GASTO', 'HERRAMIENTAS', 'Programas y herramientas'], ['GASTO', 'IMPUESTOS', 'Impuestos y trámites'], ['GASTO', 'OTROS_GASTOS', 'Otros gastos'],
];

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
  auto: 'contabilidad.f_mov_auto(integer,text,integer,text,text,integer,date,numeric,integer,text,text)',
  categorias: 'contabilidad.f_categorias()',
  listar: 'parroquia.f_listar_parroquias()',
  contar: 'parroquia.f_contar_parroquias_activas()',
  suscripciones: 'empresa.f_listar_suscripciones()',
  destinatarios: 'empresa.f_destinatarios_aviso(jsonb)',
  usuariosEmpresa: 'workflow.f_usuarios_empresa()',
  gestionEquipo: 'workflow.p_gestion_usuario_empresa(text,boolean,text,integer,integer)',
};
const RESPALDO = Object.values(F);

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${RESPALDO.map(q).join(', ')}]) f;

    ALTER TABLE parroquia.parroquias DROP CONSTRAINT parroquias_tipo_check, ADD CONSTRAINT parroquias_tipo_check CHECK (tipo IN ('PARROQUIA', 'MOVIMIENTO', 'EMPRESA'));
    ALTER TABLE workflow.wf_perfiles DROP CONSTRAINT wf_perfiles_entidad_check, ADD CONSTRAINT wf_perfiles_entidad_check CHECK (entidad IN ('PARROQUIA', 'MOVIMIENTO', 'AMBAS', 'EMPRESA'));

    INSERT INTO workflow.wf_perfiles (perfil, descripcion, ambito, es_titular, asignable, requiere_mfa, orden, entidad, grupo_confidencialidad)
    VALUES ('CONTABILIDAD_EMPRESA', 'Contabilidad de la empresa', 'PARROQUIA', false, false, false, 98, 'EMPRESA', 'EMPRESA');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado)
    SELECT 'CONTABILIDAD_EMPRESA', r, true FROM unnest(ARRAY['INICIO', 'CONTABILIDAD_USO', 'CONTABILIDAD_ADMIN', 'CONTABILIDAD_TITULAR']) r;

    -- El lugar interno: su suscripción no se cobra ni vence, y la titular es la cuenta interna del sistema.
    WITH s AS (
      INSERT INTO empresa.suscripciones (id_titular, id_plan, transaccion, cantidad_parroquias, cantidad_templos, cantidad_usuarios, modulos, monto_mensual, estado)
      SELECT u.id_usuario, pl.id_plan, 'CREAR_EMPRESA', 1, 0, 999, '{}', 0, 'VIGENTE'
        FROM workflow.wf_usuario u, empresa.planes pl WHERE u.correo = 'registro.automatico@parrocontrol.pymsystems.com' AND pl.codigo = 'BASE'
      RETURNING id_suscripcion)
    INSERT INTO parroquia.parroquias (id_suscripcion, codigo, nombre, id_circunscripcion, id_territorio, moneda, tipo, estado, transaccion)
    SELECT s.id_suscripcion, 'EMPRESA', 'Contabilidad de la empresa',
           (SELECT id_circunscripcion FROM parametricas.par_eclesiastico WHERE es_raiz AND alcance_nacional ORDER BY id_circunscripcion LIMIT 1),
           (SELECT id_parametro FROM parametricas.par_territorial WHERE id_nivel = 3 ORDER BY id_parametro LIMIT 1),
           (SELECT h.id_clasificador FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre WHERE g.codigo = 'MONEDA' AND h.codigo = 'BOB'),
           'EMPRESA', 'ACTIVA', 'CREAR_PARROQUIA'
      FROM s;

    CREATE FUNCTION parroquia.f_lugar_empresa() RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, parroquia AS $$ SELECT id_parroquia FROM parroquia.parroquias WHERE tipo = 'EMPRESA' AND codigo = 'EMPRESA' $$;
    -- Al crear un lugar se le arma su página pública: el lugar interno no debe tener una.
    DELETE FROM web.paginas WHERE id_parroquia = parroquia.f_lugar_empresa();

    -- Los Superadministradores entran a la contabilidad de la empresa.
    INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_parroquia, transaccion)
    SELECT DISTINCT pu.id_usuario, 'CONTABILIDAD_EMPRESA', parroquia.f_lugar_empresa(), 'ASIGNAR_USUARIO'
      FROM workflow.wf_perfiles_usuario pu WHERE pu.perfil = 'SUPERADMIN' AND pu.id_parroquia IS NULL AND pu.estado_wf = 'ACTIVO';

    INSERT INTO contabilidad.categorias (id_parroquia, tipo, codigo, nombre, estado, transaccion)
    SELECT parroquia.f_lugar_empresa(), t, c, nm, 'ACTIVA', 'CREAR_CATEGORIA' FROM (VALUES ${CATEGORIAS.map(([t, c, nm]) => `(${q(t)}, ${q(c)}, ${q(nm)})`).join(', ')}) x(t, c, nm);

    -- Cuenta contable de cada cuenta de cobro. El saldo parte del mes del primer cobro, en cero.
    ALTER TABLE contabilidad.movimientos DROP CONSTRAINT movimientos_origen_check, ADD CONSTRAINT movimientos_origen_check CHECK (origen IN ('MANUAL', 'COBRO', 'COLECTA', 'PAGO_CLERO', 'AJUSTE', 'ARQUEO', 'ENTREGA_ARQ', 'MEJORA', 'PLANILLA', 'PERSONAL', 'TICKET', 'VIAJE', 'SUSCRIPCION', 'SERV_EXTRA', 'SERV_VIAJE', 'DEVOLUCION'));
    ALTER TABLE empresa.cuentas_cobro ADD COLUMN id_cuenta_contable integer REFERENCES contabilidad.cuentas (id_cuenta);
    CREATE FUNCTION empresa.f_inicio_contable() RETURNS date
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT date_trunc('month', LEAST(current_date,
               (SELECT min(COALESCE(fecha_atencion, fecha_creado))::date FROM empresa.pagos WHERE estado = 'CONFIRMADO'),
               (SELECT min(COALESCE(fecha_modificado, fecha_creado))::date FROM peregrinaciones.cargos WHERE estado = 'PAGADO'),
               (SELECT min(fecha_creado)::date FROM empresa.devoluciones)))::date
    $$;
    CREATE FUNCTION empresa.f_cuenta_contable(p_cuenta_cobro integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      k empresa.cuentas_cobro%ROWTYPE;
      v integer;
    BEGIN
      SELECT * INTO k FROM empresa.cuentas_cobro WHERE id_cuenta_cobro = COALESCE(p_cuenta_cobro,
        (SELECT id_cuenta_cobro FROM empresa.cuentas_cobro ORDER BY estado <> 'ACTIVA', id_cuenta_cobro LIMIT 1));
      IF k.id_cuenta_cobro IS NULL THEN RETURN NULL; END IF;
      IF k.id_cuenta_contable IS NOT NULL THEN RETURN k.id_cuenta_contable; END IF;
      INSERT INTO contabilidad.cuentas (id_parroquia, tipo, nombre, banco, numero, saldo_inicial, fecha_saldo, estado, transaccion)
      VALUES (parroquia.f_lugar_empresa(), parametricas.f_clasificador_id('TIPO_CUENTA', 'BANCO'), left(k.banco || ' ' || k.numero, 100), k.banco, k.numero, 0,
              empresa.f_inicio_contable(), 'ACTIVA', 'CREAR_CUENTA')
      RETURNING id_cuenta INTO v;
      UPDATE empresa.cuentas_cobro SET id_cuenta_contable = v WHERE id_cuenta_cobro = k.id_cuenta_cobro;
      RETURN v;
    END $$;

    -- Lo que entra solo.
    CREATE FUNCTION empresa.f_contabilizar_pago(p_pago integer) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      p empresa.pagos%ROWTYPE;
      v_cuenta integer;
      v_quien text;
      v_fecha date;
    BEGIN
      SELECT * INTO p FROM empresa.pagos WHERE id_pago = p_pago;
      IF p.estado IS DISTINCT FROM 'CONFIRMADO' THEN RETURN; END IF;
      v_cuenta := empresa.f_cuenta_contable(p.id_cuenta_cobro);
      IF v_cuenta IS NULL THEN RETURN; END IF;
      v_quien := (SELECT string_agg(pa.nombre, ', ' ORDER BY pa.nombre) FROM parroquia.parroquias pa WHERE pa.id_suscripcion = p.id_suscripcion);
      v_fecha := COALESCE(p.fecha_atencion, p.fecha_creado)::date;
      IF p.monto - p.monto_extras > 0 THEN
        PERFORM contabilidad.f_mov_auto(parroquia.f_lugar_empresa(), 'SUSCRIPCION', p.id_pago, 'INGRESO', 'SUSCRIPCIONES', v_cuenta, v_fecha, p.monto - p.monto_extras,
          parametricas.f_clasificador_id('MEDIO_PAGO', 'TRANSFERENCIA'), p.referencia, left(format('Suscripción de %s', COALESCE(v_quien, 'una parroquia')), 300));
      END IF;
      IF p.monto_extras > 0 THEN
        PERFORM contabilidad.f_mov_auto(parroquia.f_lugar_empresa(), 'SERV_EXTRA', p.id_pago, 'INGRESO', 'SERVICIOS_EXTRA', v_cuenta, v_fecha, p.monto_extras,
          parametricas.f_clasificador_id('MEDIO_PAGO', 'TRANSFERENCIA'), p.referencia, left(format('Servicios extra de %s', COALESCE(v_quien, 'una parroquia')), 300));
      END IF;
    END $$;

    CREATE FUNCTION empresa.f_contabilizar_cargo_viaje(p_cargo integer) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      k record;
      v_cuenta integer;
    BEGIN
      SELECT c.*, v.titulo, pa.nombre AS organiza INTO k FROM peregrinaciones.cargos c JOIN peregrinaciones.viajes v ON v.id_viaje = c.id_viaje
        JOIN parroquia.parroquias pa ON pa.id_parroquia = v.id_parroquia WHERE c.id_cargo = p_cargo;
      IF k.estado IS DISTINCT FROM 'PAGADO' OR k.monto <= 0 THEN RETURN; END IF;
      v_cuenta := empresa.f_cuenta_contable(k.id_cuenta_cobro);
      IF v_cuenta IS NULL THEN RETURN; END IF;
      PERFORM contabilidad.f_mov_auto(parroquia.f_lugar_empresa(), 'SERV_VIAJE', k.id_cargo, 'INGRESO', 'SERVICIO_PEREGRINACIONES', v_cuenta,
        COALESCE(k.fecha_modificado, k.fecha_creado)::date, k.monto, parametricas.f_clasificador_id('MEDIO_PAGO', 'TRANSFERENCIA'), k.referencia,
        left(format('Servicio de peregrinaciones: %s (%s)', k.titulo, k.organiza), 300));
    END $$;

    CREATE FUNCTION empresa.f_contabilizar_devolucion(p_devolucion integer) RETURNS void
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      d empresa.devoluciones%ROWTYPE;
      v_cuenta integer := empresa.f_cuenta_contable(NULL);
    BEGIN
      SELECT * INTO d FROM empresa.devoluciones WHERE id_devolucion = p_devolucion;
      IF d.id_devolucion IS NULL OR d.monto <= 0 OR v_cuenta IS NULL THEN RETURN; END IF;
      PERFORM contabilidad.f_mov_auto(parroquia.f_lugar_empresa(), 'DEVOLUCION', d.id_devolucion, 'GASTO', 'DEVOLUCIONES', v_cuenta, d.fecha_creado::date, d.monto,
        parametricas.f_clasificador_id('MEDIO_PAGO', 'TRANSFERENCIA'), d.referencia,
        left(format('Devolución a %s: %s', COALESCE((SELECT string_agg(pa.nombre, ', ') FROM parroquia.parroquias pa WHERE pa.id_suscripcion = d.id_suscripcion), 'una parroquia'), d.motivo), 300));
    END $$;

    CREATE FUNCTION empresa.tg_contabilizar() RETURNS trigger
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      -- Cada tabla por separado: una condición no puede nombrar campos que otra tabla no tiene.
      IF TG_TABLE_NAME = 'devoluciones' THEN
        PERFORM empresa.f_contabilizar_devolucion(NEW.id_devolucion);
        RETURN NEW;
      END IF;
      IF TG_OP = 'UPDATE' AND NEW.estado IS NOT DISTINCT FROM OLD.estado THEN RETURN NEW; END IF;
      IF TG_TABLE_NAME = 'pagos' THEN
        IF NEW.estado = 'CONFIRMADO' THEN PERFORM empresa.f_contabilizar_pago(NEW.id_pago); END IF;
      ELSIF NEW.estado = 'PAGADO' THEN
        PERFORM empresa.f_contabilizar_cargo_viaje(NEW.id_cargo);
      ELSIF TG_OP = 'UPDATE' AND OLD.estado = 'PAGADO' THEN
        PERFORM contabilidad.f_mov_anular('SERV_VIAJE', NEW.id_cargo, 'El cobro dejó de estar pagado');
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER tg_contabilizar AFTER INSERT OR UPDATE OF estado ON empresa.pagos FOR EACH ROW EXECUTE FUNCTION empresa.tg_contabilizar();
    CREATE TRIGGER tg_contabilizar AFTER INSERT OR UPDATE OF estado ON peregrinaciones.cargos FOR EACH ROW EXECUTE FUNCTION empresa.tg_contabilizar();
    CREATE TRIGGER tg_contabilizar AFTER INSERT ON empresa.devoluciones FOR EACH ROW EXECUTE FUNCTION empresa.tg_contabilizar();
  `);

  // Las categorías de la empresa son sólo suyas; las generales de las parroquias no se ven en su contabilidad.
  pgm.sql(parche(F.categorias, [[`       WHERE c.id_parroquia IS NULL OR c.id_parroquia = workflow.f_ctx_parroquia()`,
    `       WHERE (c.id_parroquia IS NULL AND parroquia.f_tipo_entidad(workflow.f_ctx_parroquia()) IS DISTINCT FROM 'EMPRESA') OR c.id_parroquia = workflow.f_ctx_parroquia()`]]));
  // Un movimiento automático usa primero la categoría propia del lugar con ese código.
  pgm.sql(parche(F.auto, [[`(SELECT id_categoria FROM contabilidad.categorias WHERE codigo = p_categoria AND id_parroquia IS NULL)`,
    `(SELECT id_categoria FROM contabilidad.categorias WHERE codigo = p_categoria AND (id_parroquia = p_parroquia OR id_parroquia IS NULL) ORDER BY id_parroquia NULLS LAST LIMIT 1)`]]));
  // El lugar interno no es una parroquia: no se lista, no se cuenta y no recibe avisos.
  pgm.sql(parche(F.listar, [[`        JOIN workflow.wf_estados e ON e.tabla = 'PARROQUIAS' AND e.estado = pa.estado
       ORDER BY pa.nombre`, `        JOIN workflow.wf_estados e ON e.tabla = 'PARROQUIAS' AND e.estado = pa.estado
       WHERE pa.tipo <> 'EMPRESA'
       ORDER BY pa.nombre`]]));
  pgm.sql(parche(F.contar, [[`FROM parroquia.parroquias WHERE estado = 'ACTIVA'`, `FROM parroquia.parroquias WHERE estado = 'ACTIVA' AND tipo <> 'EMPRESA'`]]));
  pgm.sql(parche(F.destinatarios, [[`         WHERE pa.estado = 'ACTIVA'`, `         WHERE pa.estado = 'ACTIVA' AND pa.tipo <> 'EMPRESA'`]]));
  // Equipo de la empresa: también da o quita el acceso a la contabilidad.
  pgm.sql(parche(F.usuariosEmpresa, [[`WHERE pu.id_parroquia IS NULL AND pu.perfil IN ('SUPERADMIN', 'SOPORTE')`, `WHERE pu.perfil IN ('SUPERADMIN', 'SOPORTE', 'CONTABILIDAD_EMPRESA')`]]));
  pgm.sql(parche(F.gestionEquipo, [
    [`IF COALESCE(v_perfil, '') NOT IN ('SUPERADMIN', 'SOPORTE') THEN`, `IF COALESCE(v_perfil, '') NOT IN ('SUPERADMIN', 'SOPORTE', 'CONTABILIDAD_EMPRESA') THEN`],
    [`WHERE id_usuario = v_usr.id_usuario AND perfil = v_perfil AND id_parroquia IS NULL;`,
     `WHERE id_usuario = v_usr.id_usuario AND perfil = v_perfil AND id_parroquia IS NOT DISTINCT FROM CASE WHEN v_perfil = 'CONTABILIDAD_EMPRESA' THEN parroquia.f_lugar_empresa() END;`],
    [`INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, transaccion, id_creado_por) VALUES (v_usr.id_usuario, v_perfil, 'ASIGNAR_USUARIO', workflow.f_ctx_usuario())`,
     `INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_parroquia, transaccion, id_creado_por)
          VALUES (v_usr.id_usuario, v_perfil, CASE WHEN v_perfil = 'CONTABILIDAD_EMPRESA' THEN parroquia.f_lugar_empresa() END, 'ASIGNAR_USUARIO', workflow.f_ctx_usuario())`],
    [`AND id_parroquia IS NULL AND perfil IN ('SUPERADMIN', 'SOPORTE') FOR UPDATE;`, `AND perfil IN ('SUPERADMIN', 'SOPORTE', 'CONTABILIDAD_EMPRESA') FOR UPDATE;`],
  ]));

  // Lo que ya estaba confirmado entra con su fecha. Va al final: necesita f_mov_auto ya parchada para encontrar
  // las categorías propias de la empresa (con la original no las halla y el movimiento queda sin categoría).
  pgm.sql(`
    DO $historico$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT id_pago FROM empresa.pagos WHERE estado = 'CONFIRMADO' ORDER BY COALESCE(fecha_atencion, fecha_creado) LOOP PERFORM empresa.f_contabilizar_pago(r.id_pago); END LOOP;
      FOR r IN SELECT id_cargo FROM peregrinaciones.cargos WHERE estado = 'PAGADO' ORDER BY fecha_modificado NULLS FIRST LOOP PERFORM empresa.f_contabilizar_cargo_viaje(r.id_cargo); END LOOP;
      FOR r IN SELECT id_devolucion FROM empresa.devoluciones ORDER BY fecha_creado LOOP PERFORM empresa.f_contabilizar_devolucion(r.id_devolucion); END LOOP;
    END $historico$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DROP TRIGGER tg_contabilizar ON empresa.pagos;
    DROP TRIGGER tg_contabilizar ON peregrinaciones.cargos;
    DROP TRIGGER tg_contabilizar ON empresa.devoluciones;
    DROP FUNCTION empresa.tg_contabilizar();
    DROP FUNCTION empresa.f_contabilizar_devolucion(integer);
    DROP FUNCTION empresa.f_contabilizar_cargo_viaje(integer);
    DROP FUNCTION empresa.f_contabilizar_pago(integer);
    DO $restaura$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $restaura$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    -- Todo lo de la contabilidad del lugar interno.
    DO $borrar$
    DECLARE
      v integer := parroquia.f_lugar_empresa();
      v_susc integer := (SELECT id_suscripcion FROM parroquia.parroquias WHERE id_parroquia = parroquia.f_lugar_empresa());
      f record;
    BEGIN
      UPDATE empresa.cuentas_cobro SET id_cuenta_contable = NULL;
      FOR f IN SELECT c.conrelid::regclass t, a.attname col FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
                WHERE c.contype = 'f' AND c.confrelid = 'parroquia.parroquias'::regclass AND c.conrelid::regclass::text <> 'parroquia.parroquias' LOOP
        EXECUTE format('DELETE FROM %s WHERE %I = $1', f.t, f.col) USING v;
      END LOOP;
      DELETE FROM workflow.wf_perfiles_usuario WHERE id_parroquia = v;
      DELETE FROM parroquia.parroquias WHERE id_parroquia = v;
      DELETE FROM empresa.suscripciones WHERE id_suscripcion = v_susc;
    END $borrar$;
    ALTER TABLE empresa.cuentas_cobro DROP COLUMN id_cuenta_contable;
    ALTER TABLE contabilidad.movimientos DROP CONSTRAINT movimientos_origen_check, ADD CONSTRAINT movimientos_origen_check CHECK (origen IN ('MANUAL', 'COBRO', 'COLECTA', 'PAGO_CLERO', 'AJUSTE', 'ARQUEO', 'ENTREGA_ARQ', 'MEJORA', 'PLANILLA', 'PERSONAL', 'TICKET', 'VIAJE'));
    DROP FUNCTION empresa.f_cuenta_contable(integer);
    DROP FUNCTION empresa.f_inicio_contable();
    DROP FUNCTION parroquia.f_lugar_empresa();
    DELETE FROM workflow.wf_perfiles_usuario WHERE perfil = 'CONTABILIDAD_EMPRESA';
    DELETE FROM workflow.wf_perfiles_roles WHERE perfil = 'CONTABILIDAD_EMPRESA';
    DELETE FROM workflow.wf_perfiles WHERE perfil = 'CONTABILIDAD_EMPRESA';
    ALTER TABLE workflow.wf_perfiles DROP CONSTRAINT wf_perfiles_entidad_check, ADD CONSTRAINT wf_perfiles_entidad_check CHECK (entidad IN ('PARROQUIA', 'MOVIMIENTO', 'AMBAS'));
    ALTER TABLE parroquia.parroquias DROP CONSTRAINT parroquias_tipo_check, ADD CONSTRAINT parroquias_tipo_check CHECK (tipo IN ('PARROQUIA', 'MOVIMIENTO'));
  `);
};
