// Fase 9 (5): página web pública de cada parroquia (módulo 3.10).
//
// Cada parroquia tiene su página en el portal: parrocontrol.pymsystems.com/p/<nombre-corto>. El nombre corto lo
// propone el sistema a partir del nombre de la parroquia y la parroquia lo puede cambiar si está libre. El dominio
// propio queda para más adelante.
//
// Ficha básica (todas las parroquias): nombre, dirección, teléfono, correo, templos y horarios de misa, tomados de lo
// que ya está en el sistema. Con el módulo adicional "Página web parroquial" se agregan la presentación, la paleta de
// colores (de las que ofrece la empresa), redes sociales, horario de oficina, avisos con fecha de inicio y de fin,
// donaciones con el QR de las cuentas de banco de Contabilidad, las actividades del plan pastoral marcadas como
// públicas y un formulario para pedir un sacramento, con el rango de fechas que configura la parroquia.
//
// El párroco y el administrador editan la página; la secretaría publica avisos y atiende las solicitudes. El nombre
// de quien pide un sacramento se guarda cifrado con la clave de la parroquia.
//
// Toda cuenta de banco de Contabilidad puede tener ahora su imagen de QR.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, web, pastoral, misas, contabilidad, grupos, bienes, comun, parroquia, empresa, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const AUD = `id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz`;
const PGP = `cipher-algo=aes256, s2k-mode=1`;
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
const inverso = (pares) => pares.map(([a, b]) => [b, a]).reverse();

// Las actividades del plan pastoral se pueden marcar como públicas.
const PARCHES = [
  ['pastoral.p_gestion_actividad(text,boolean,text,integer,integer)', [[
    `choques = NULLIF(array_to_string(v_choques, '; '), ''), transaccion = v_tr,`,
    `choques = NULLIF(array_to_string(v_choques, '; '), ''), publica = COALESCE((j ->> 'publica')::boolean, false), transaccion = v_tr,`]]],
  ['pastoral.f_plan(integer)', [[`'choques', a.choques, 'motivo', a.motivo,`, `'choques', a.choques, 'publica', a.publica, 'motivo', a.motivo,`]]],
  ['pastoral.f_parametros()', [[`'nuevo_objetivo',`, `'web', empresa.f_modulo_habilitado('WEB'), 'nuevo_objetivo',`]]],
];

// Paletas: colores para el modo oscuro y el claro (acento, acento fuerte y texto sobre el acento).
const paleta = (oscuro, claro) => ({ oscuro: { acento: oscuro[0], acento_fuerte: oscuro[1], sobre_acento: oscuro[2] }, claro: { acento: claro[0], acento_fuerte: claro[1], sobre_acento: claro[2] } });
const CLASIFICADORES = {
  PALETA_WEB: ['Paletas de colores de la página parroquial', [
    ['TURQUESA', 'Turquesa', paleta(['#5fe0f5', '#9becfa', '#03232a'], ['#0a7c92', '#075f70', '#ffffff'])],
    ['MARIANO', 'Azul mariano', paleta(['#8ab4ff', '#b3cdff', '#0a1f44'], ['#1d4ed8', '#1e3a8a', '#ffffff'])],
    ['GRANATE', 'Granate', paleta(['#f28b9b', '#f7b3bf', '#3a0710'], ['#9f1239', '#7f1d1d', '#ffffff'])],
    ['VERDE', 'Verde litúrgico', paleta(['#7fd6a0', '#a8e6bf', '#06291a'], ['#15803d', '#166534', '#ffffff'])],
    ['MORADO', 'Morado', paleta(['#c4a5f5', '#dac6fa', '#21093f'], ['#6d28d9', '#5b21b6', '#ffffff'])],
    ['DORADO', 'Dorado', paleta(['#f2c46d', '#f7d99c', '#2e1f02'], ['#a16207', '#854d0e', '#ffffff'])],
  ]],
  RED_SOCIAL: ['Redes sociales de la página parroquial', [
    ['FACEBOOK', 'Facebook', { dominio: 'facebook.com' }],
    ['INSTAGRAM', 'Instagram', { dominio: 'instagram.com' }],
    ['YOUTUBE', 'YouTube', { dominio: 'youtube.com' }],
    ['TIKTOK', 'TikTok', { dominio: 'tiktok.com' }],
    ['WHATSAPP', 'WhatsApp', { dominio: 'wa.me' }],
    ['SITIO', 'Otro sitio web', {}],
  ]],
};
// Sacramentos que se pueden pedir desde la página.
const SOLICITABLES = ['BAUTISMO', 'PRIMERA_COMUNION', 'CONFIRMACION', 'MATRIMONIO'];

const TABLAS = {
  PAGINAS_WEB: ['paginas', 'Página pública de la parroquia', null, [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVA', 'Activa', 'exito']], [
    ['EDITAR_PAGINA', 'Guardar', 'save', [['ACTIVA', 'ACTIVA']], ['WEB_GESTION']]]],
  AVISOS_WEB: ['avisos', 'Avisos de la página parroquial', 'WEB', [['INICIAL', 'Inicio del registro', 'neutro'], ['PUBLICADO', 'Publicado', 'exito'], ['RETIRADO', 'Retirado', 'neutro']], [
    ['CREAR_AVISO', 'Nuevo aviso', 'campaign', [['INICIAL', 'PUBLICADO']], ['WEB_AVISOS']],
    ['EDITAR_AVISO', 'Editar', 'edit', [['PUBLICADO', 'PUBLICADO']], ['WEB_AVISOS']],
    ['RETIRAR_AVISO', 'Retirar', 'block', [['PUBLICADO', 'RETIRADO']], ['WEB_AVISOS']]]],
  SOLICITUDES_WEB: ['solicitudes', 'Solicitudes de sacramento desde la página', 'WEB', [['INICIAL', 'Inicio del registro', 'neutro'], ['NUEVA', 'Por atender', 'alerta'], ['ATENDIDA', 'Atendida', 'exito'], ['DESCARTADA', 'Descartada', 'neutro']], [
    ['ATENDER_SOLICITUD', 'Atender', 'task_alt', [['NUEVA', 'ATENDIDA']], ['WEB_AVISOS']],
    ['DESCARTAR_SOLICITUD', 'Descartar', 'cancel', [['NUEVA', 'DESCARTADA']], ['WEB_AVISOS']]]],
};
const flujo = () => Object.entries(TABLAS).map(([tabla, [nombre, desc, mc, estados, trs]]) => `
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion, modulo_comercial) VALUES (${q(tabla)}, 'WEB', 'web', ${q(nombre)}, ${q(desc)}, ${mc ? q(mc) : 'NULL'});
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ${estados.map(([e, d, t], i) => `(${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i})`).join(', ')};
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ${trs.map(([t, d, i], k) => `(${q(tabla)}, ${q(t)}, ${q(d)}, ${q(i)}, ${k + 1})`).join(', ')};
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ${trs.flatMap(([t, , , pasos]) => pasos.map(([a, b]) => `(${q(tabla)}, ${q(a)}, ${q(t)}, ${q(b)})`)).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ${trs.flatMap(([t, , , , roles]) => roles.map((r) => `(${q(r)}, ${q(tabla)}, ${q(t)})`)).join(', ')};`).join('\n');
const acciones = (tabla, estado) => `(SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('${tabla}', ${estado}) a)`;
const enGrupo = (grupo, valor) => `EXISTS (SELECT 1 FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                  WHERE g.codigo = '${grupo}' AND g.id_padre IS NULL AND h.id_clasificador = ${valor} AND h.estado = 'ACTIVO')`;
const nombreClas = (col) => `(SELECT c.nombre FROM parametricas.par_clasificador c WHERE c.id_clasificador = ${col})`;

// Lista de valores de un grupo de clasificadores, con sus atributos.
const catalogo = (grupo) => `(SELECT COALESCE(jsonb_agg(jsonb_build_object('id', h.id_clasificador, 'codigo', h.codigo, 'nombre', h.nombre, 'atributos', h.atributos) ORDER BY h.orden), '[]'::jsonb)
                  FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                 WHERE g.codigo = '${grupo}' AND g.id_padre IS NULL AND h.estado = 'ACTIVO')`;

// Versión anterior de la lista de cuentas (para revertir).
const CUENTAS_ANTES = `
    CREATE FUNCTION contabilidad.f_cuentas_visibles()
     RETURNS TABLE(id integer, nombre character varying, tipo_codigo character varying, tipo_nombre character varying, banco character varying, numero character varying, id_responsable integer, responsable text, saldo_inicial numeric, fecha_saldo date, saldo numeric, estado character varying, estado_descripcion character varying, estado_tono character varying, acciones jsonb, tipo integer)
     LANGUAGE sql STABLE SECURITY DEFINER
     SET search_path TO 'pg_catalog', 'contabilidad', 'cobros', 'misas', 'parroquia', 'workflow', 'parametricas', 'extensiones'
    AS $function$
      SELECT c.id_cuenta, c.nombre, t.codigo, t.nombre, c.banco, c.numero, c.id_responsable, u.nombres || ' ' || u.apellidos, c.saldo_inicial, c.fecha_saldo, contabilidad.f_saldo(c.id_cuenta),
             c.estado, e.descripcion, e.tono,
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CUENTAS_CONTABLES', c.estado) a), c.tipo
        FROM contabilidad.cuentas c
        JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
        JOIN workflow.wf_estados e ON e.tabla = 'CUENTAS_CONTABLES' AND e.estado = c.estado
        LEFT JOIN workflow.wf_usuario u ON u.id_usuario = c.id_responsable
       WHERE c.id_parroquia = workflow.f_ctx_parroquia()
         AND (workflow.f_tiene_rol('CONTABILIDAD_ADMIN') OR (workflow.f_tiene_rol('CONTABILIDAD_USO') AND c.id_responsable = workflow.f_ctx_usuario()))
       ORDER BY c.estado, t.orden, c.nombre
    $function$;`;
const CUENTAS_AHORA = CUENTAS_ANTES
  .replace('acciones jsonb, tipo integer)', 'acciones jsonb, tipo integer, tiene_qr boolean)')
  .replace("a), c.tipo\n", "a), c.tipo, c.qr_archivo IS NOT NULL\n");

export const up = (pgm) => {
  if (CUENTAS_AHORA === CUENTAS_ANTES) throw new Error('No se pudo armar la nueva lista de cuentas');
  pgm.sql(String.raw`
    CREATE SCHEMA web;
    GRANT USAGE ON SCHEMA web TO pc_app;
    INSERT INTO workflow.wf_modulos (modulo, nombre, descripcion, icono, orden) VALUES ('WEB', 'Página web', 'Página pública de la parroquia', 'language', 12);
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES
      ('WEB_GESTION', 'WEB', 'Edita la página pública de la parroquia'), ('WEB_AVISOS', 'WEB', 'Publica avisos y atiende las solicitudes de la página');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado) VALUES
      ('PARROCO', 'WEB_GESTION', true), ('ADMINISTRADOR', 'WEB_GESTION', true),
      ('PARROCO', 'WEB_AVISOS', true), ('ADMINISTRADOR', 'WEB_AVISOS', true), ('SECRETARIA', 'WEB_AVISOS', true);
    UPDATE empresa.portal_modulos SET estado = 'DISPONIBLE' WHERE codigo = 'WEB';
    INSERT INTO empresa.portal_modulo_funciones (id_portal_modulo, texto, orden)
    SELECT id_portal_modulo, 'Colores y redes sociales de la parroquia', 4 FROM empresa.portal_modulos WHERE codigo = 'WEB';

    -- ---------------------------------------------------------------- QR de las cuentas de banco
    ALTER TABLE contabilidad.cuentas ADD COLUMN qr_archivo varchar(80), ADD COLUMN qr_tipo varchar(20);
    DROP FUNCTION contabilidad.f_cuentas_visibles();
    ${CUENTAS_AHORA}

    CREATE FUNCTION contabilidad.f_asociar_qr(p_cuenta integer, p_archivo varchar, p_tipo varchar) RETURNS varchar
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      c contabilidad.cuentas%ROWTYPE;
    BEGIN
      IF NOT workflow.f_tiene_rol('CONTABILIDAD_ADMIN') THEN RAISE EXCEPTION 'Operación denegada, no tiene permiso para realizar esta acción'; END IF;
      SELECT * INTO c FROM contabilidad.cuentas WHERE id_cuenta = p_cuenta AND id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE;
      IF c.id_cuenta IS NULL THEN RAISE EXCEPTION 'La cuenta no existe'; END IF;
      IF NOT EXISTS (SELECT 1 FROM parametricas.par_clasificador t WHERE t.id_clasificador = c.tipo AND t.codigo = 'BANCO') THEN RAISE EXCEPTION 'Sólo las cuentas de banco llevan QR'; END IF;
      UPDATE contabilidad.cuentas SET qr_archivo = p_archivo, qr_tipo = p_tipo, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_cuenta = c.id_cuenta;
      RETURN c.qr_archivo;
    END $$;

    CREATE FUNCTION contabilidad.f_qr_cuenta(p_cuenta integer) RETURNS TABLE (archivo varchar, tipo varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.qr_archivo, c.qr_tipo FROM contabilidad.cuentas c
       WHERE c.id_cuenta = p_cuenta AND c.id_parroquia = workflow.f_ctx_parroquia() AND c.qr_archivo IS NOT NULL
         AND (workflow.f_tiene_rol('CONTABILIDAD_ADMIN') OR workflow.f_tiene_rol('WEB_GESTION'))
    $$;

    -- ---------------------------------------------------------------- actividades públicas
    ALTER TABLE pastoral.actividades ADD COLUMN publica boolean NOT NULL DEFAULT false;

    -- ---------------------------------------------------------------- tablas
    CREATE TABLE web.paginas (
      id_parroquia integer PRIMARY KEY REFERENCES parroquia.parroquias (id_parroquia),
      slug varchar(60) NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) >= 3),
      id_paleta integer REFERENCES parametricas.par_clasificador (id_clasificador),
      presentacion varchar(1500),
      solicitudes boolean NOT NULL DEFAULT false,
      sol_dias_min integer NOT NULL DEFAULT 7 CHECK (sol_dias_min BETWEEN 0 AND 365),
      sol_dias_max integer NOT NULL DEFAULT 365 CHECK (sol_dias_max BETWEEN 1 AND 730),
      estado varchar(20) NOT NULL DEFAULT 'ACTIVA',
      transaccion varchar(50),
      ${AUD},
      CHECK (sol_dias_max > sol_dias_min)
    );

    CREATE TABLE web.redes (
      id_parroquia integer NOT NULL REFERENCES web.paginas (id_parroquia),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      url varchar(300) NOT NULL CHECK (url ~ '^https://[^\s]+$'),
      PRIMARY KEY (id_parroquia, tipo)
    );

    CREATE TABLE web.horarios_oficina (
      id_horario integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES web.paginas (id_parroquia),
      dia_semana integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      desde time NOT NULL,
      hasta time NOT NULL,
      CHECK (hasta > desde)
    );

    CREATE TABLE web.donaciones (
      id_parroquia integer NOT NULL REFERENCES web.paginas (id_parroquia),
      id_cuenta integer NOT NULL REFERENCES contabilidad.cuentas (id_cuenta),
      orden integer NOT NULL,
      PRIMARY KEY (id_parroquia, id_cuenta)
    );

    CREATE TABLE web.avisos (
      id_aviso integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      titulo varchar(160) NOT NULL,
      texto varchar(3000) NOT NULL,
      desde date NOT NULL,
      hasta date NOT NULL,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK (hasta >= desde)
    );
    CREATE INDEX ix_avisos_parroquia ON web.avisos (id_parroquia, hasta);

    CREATE TABLE web.solicitudes (
      id_solicitud integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      version_clave integer NOT NULL,
      nombre_cif bytea NOT NULL,
      telefono varchar(20) NOT NULL,
      correo varchar(200),
      sacramento integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      fecha_deseada date NOT NULL,
      mensaje varchar(1000),
      ip inet,
      nota varchar(500),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE INDEX ix_solicitudes_web ON web.solicitudes (id_parroquia, estado);

    REVOKE ALL ON ALL TABLES IN SCHEMA web FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON web.avisos FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_aviso');
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON web.solicitudes FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_solicitud');
  `);

  for (const [grupo, [nombre, hijos]] of Object.entries(CLASIFICADORES)) {
    pgm.sql(`INSERT INTO parametricas.par_clasificador (codigo, nombre, transaccion) VALUES (${q(grupo)}, ${q(nombre)}, 'CREAR_CLASIFICADOR');`);
    hijos.forEach(([c, nm, atr], i) => pgm.sql(`INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, transaccion)
      SELECT id_clasificador, ${q(c)}, ${q(nm)}, ${i + 1}, ${q(JSON.stringify(atr))}::jsonb, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = ${q(grupo)} AND id_padre IS NULL;`));
  }

  pgm.sql(String.raw`
    UPDATE parametricas.par_clasificador h SET atributos = h.atributos || '{"solicitud_web": true}'::jsonb
      FROM parametricas.par_clasificador g
     WHERE g.id_clasificador = h.id_padre AND g.codigo = 'TIPO_SACRAMENTO' AND g.id_padre IS NULL AND h.codigo IN (${SOLICITABLES.map(q).join(', ')});

    -- ---------------------------------------------------------------- nombre corto y página de cada parroquia
    -- Propone un nombre corto libre a partir del nombre de la parroquia.
    CREATE FUNCTION web.f_proponer_slug(p_nombre text, p_parroquia integer) RETURNS varchar
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v text := btrim(regexp_replace(translate(lower(COALESCE(p_nombre, '')), 'áàäâéèëêíìïîóòöôúùüûñç', 'aaaaeeeeiiiioooouuuunc'), '[^a-z0-9]+', '-', 'g'), '-');
    BEGIN
      v := left(btrim(regexp_replace(v, '^parroquia-', ''), '-'), 50);
      v := btrim(v, '-');
      IF length(v) < 3 THEN v := 'parroquia'; END IF;
      IF EXISTS (SELECT 1 FROM web.paginas WHERE slug = v AND id_parroquia <> p_parroquia) THEN v := v || '-' || p_parroquia; END IF;
      RETURN v;
    END $$;

    CREATE FUNCTION web.tg_crear_pagina() RETURNS trigger
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      INSERT INTO web.paginas (id_parroquia, slug, id_paleta, transaccion)
      VALUES (NEW.id_parroquia, web.f_proponer_slug(NEW.nombre, NEW.id_parroquia),
              (SELECT h.id_clasificador FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                WHERE g.codigo = 'PALETA_WEB' AND g.id_padre IS NULL ORDER BY h.orden LIMIT 1), 'CREAR_PAGINA')
      ON CONFLICT (id_parroquia) DO NOTHING;
      RETURN NEW;
    END $$;
    CREATE TRIGGER tg_crear_pagina AFTER INSERT ON parroquia.parroquias FOR EACH ROW EXECUTE FUNCTION web.tg_crear_pagina();

    DO $$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT id_parroquia, nombre FROM parroquia.parroquias ORDER BY id_parroquia LOOP
        INSERT INTO web.paginas (id_parroquia, slug, id_paleta, transaccion)
        VALUES (r.id_parroquia, web.f_proponer_slug(r.nombre, r.id_parroquia),
                (SELECT h.id_clasificador FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                  WHERE g.codigo = 'PALETA_WEB' AND g.id_padre IS NULL ORDER BY h.orden LIMIT 1), 'CREAR_PAGINA');
      END LOOP;
    END $$;

    -- ---------------------------------------------------------------- cifrado de las solicitudes
    CREATE FUNCTION web.f_solicitudes_pendientes(p_id_parroquia integer, p_version_origen integer) RETURNS bigint
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*) FROM web.solicitudes WHERE id_parroquia = p_id_parroquia AND version_clave = p_version_origen
    $$;
    CREATE FUNCTION web.f_solicitudes_recifrar(p_id_parroquia integer, p_version_origen integer, p_version_destino integer, p_limite integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_n integer;
    BEGIN
      WITH lote AS (SELECT id_solicitud FROM web.solicitudes WHERE id_parroquia = p_id_parroquia AND version_clave = p_version_origen LIMIT p_limite FOR UPDATE)
      UPDATE web.solicitudes x SET version_clave = p_version_destino,
             nombre_cif = parroquia.f_recifrar_valor(p_id_parroquia, x.nombre_cif, p_version_origen, p_version_destino)
        FROM lote WHERE x.id_solicitud = lote.id_solicitud;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      RETURN v_n;
    END $$;
    REVOKE ALL ON FUNCTION web.f_solicitudes_recifrar(integer, integer, integer, integer) FROM PUBLIC, pc_app;
    REVOKE ALL ON FUNCTION web.f_solicitudes_pendientes(integer, integer) FROM PUBLIC, pc_app;
    INSERT INTO parroquia.registro_cifrado (recurso, descripcion, funcion_pendientes, funcion_recifrar, orden)
    VALUES ('SOLICITUDES_WEB', 'Solicitudes de sacramento de la página', 'web.f_solicitudes_pendientes', 'web.f_solicitudes_recifrar', 20);

    -- ---------------------------------------------------------------- página pública
    -- Ficha básica para todas las parroquias activas; el resto sólo con el módulo.
    CREATE FUNCTION web.f_pagina_publica(p_slug varchar) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      w web.paginas%ROWTYPE;
      p parroquia.parroquias%ROWTYPE;
      v_mod boolean;
      v_hoy date := current_date;
    BEGIN
      SELECT * INTO w FROM web.paginas WHERE slug = lower(p_slug);
      SELECT * INTO p FROM parroquia.parroquias WHERE id_parroquia = w.id_parroquia AND estado = 'ACTIVA';
      IF p.id_parroquia IS NULL THEN RETURN NULL; END IF;
      v_mod := pastoral.f_tiene_modulo(p.id_parroquia, 'WEB');
      RETURN jsonb_build_object(
        'slug', w.slug, 'nombre', p.nombre, 'direccion', p.direccion, 'telefono', p.telefono, 'correo', p.correo, 'completa', v_mod,
        'diocesis', (SELECT e.nombre FROM parametricas.par_eclesiastico e WHERE e.id_circunscripcion = p.id_circunscripcion),
        'paleta', CASE WHEN v_mod THEN (SELECT atributos FROM parametricas.par_clasificador WHERE id_clasificador = w.id_paleta) END,
        'presentacion', CASE WHEN v_mod THEN w.presentacion END,
        'templos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id_templo, 'nombre', t.nombre, 'direccion', t.direccion, 'mapa_url', t.mapa_url) ORDER BY t.principal DESC, t.nombre), '[]'::jsonb)
                      FROM parroquia.templos t WHERE t.id_parroquia = p.id_parroquia AND t.estado = 'ACTIVO'),
        'misas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('dia', d.nombre, 'hora', to_char(h.hora, 'HH24:MI'), 'templo', t.nombre, 'tipo', tm.nombre, 'descripcion', h.descripcion)
                                            ORDER BY d.orden, h.hora, t.nombre), '[]'::jsonb)
                    FROM misas.horarios h JOIN parametricas.par_clasificador d ON d.id_clasificador = h.dia_semana
                    JOIN parroquia.templos t ON t.id_templo = h.id_templo LEFT JOIN parametricas.par_clasificador tm ON tm.id_clasificador = h.tipo_misa
                   WHERE h.id_parroquia = p.id_parroquia AND h.estado = 'ACTIVO' AND h.vigente_desde <= v_hoy AND (h.vigente_hasta IS NULL OR h.vigente_hasta >= v_hoy)),
        'oficina', CASE WHEN v_mod THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('dia', d.nombre, 'desde', to_char(o.desde, 'HH24:MI'), 'hasta', to_char(o.hasta, 'HH24:MI')) ORDER BY d.orden, o.desde), '[]'::jsonb)
                    FROM web.horarios_oficina o JOIN parametricas.par_clasificador d ON d.id_clasificador = o.dia_semana WHERE o.id_parroquia = p.id_parroquia) ELSE '[]'::jsonb END,
        'redes', CASE WHEN v_mod THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('codigo', c.codigo, 'nombre', c.nombre, 'url', r.url) ORDER BY c.orden), '[]'::jsonb)
                    FROM web.redes r JOIN parametricas.par_clasificador c ON c.id_clasificador = r.tipo WHERE r.id_parroquia = p.id_parroquia AND c.estado = 'ACTIVO') ELSE '[]'::jsonb END,
        'avisos', CASE WHEN v_mod THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id_aviso, 'titulo', a.titulo, 'texto', a.texto, 'desde', a.desde, 'hasta', a.hasta) ORDER BY a.desde DESC, a.id_aviso DESC), '[]'::jsonb)
                    FROM web.avisos a WHERE a.id_parroquia = p.id_parroquia AND a.estado = 'PUBLICADO' AND v_hoy BETWEEN a.desde AND a.hasta) ELSE '[]'::jsonb END,
        'donaciones', CASE WHEN v_mod THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cuenta, 'nombre', c.nombre, 'banco', c.banco, 'numero', c.numero) ORDER BY x.orden), '[]'::jsonb)
                    FROM web.donaciones x JOIN contabilidad.cuentas c ON c.id_cuenta = x.id_cuenta
                   WHERE x.id_parroquia = p.id_parroquia AND c.estado = 'ACTIVA' AND c.qr_archivo IS NOT NULL) ELSE '[]'::jsonb END,
        'actividades', CASE WHEN v_mod AND pastoral.f_tiene_modulo(p.id_parroquia, 'PASTORAL') THEN
                   (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id_actividad, 'titulo', a.titulo, 'descripcion', a.descripcion, 'fecha', a.fecha, 'hora', to_char(a.hora, 'HH24:MI'),
                                                                 'donde', COALESCE(t.nombre, am.nombre, a.lugar), 'grupo', g.nombre) ORDER BY a.fecha, a.hora), '[]'::jsonb)
                      FROM pastoral.actividades a LEFT JOIN parroquia.templos t ON t.id_templo = a.id_templo LEFT JOIN bienes.ambientes am ON am.id_ambiente = a.id_ambiente
                      LEFT JOIN grupos.grupos g ON g.id_grupo = a.id_grupo
                     WHERE a.id_parroquia = p.id_parroquia AND a.publica AND a.estado = 'PLANIFICADA' AND a.fecha BETWEEN v_hoy AND v_hoy + 60) ELSE '[]'::jsonb END,
        'solicitudes', CASE WHEN v_mod AND w.solicitudes THEN jsonb_build_object('desde', v_hoy + w.sol_dias_min, 'hasta', v_hoy + w.sol_dias_max,
                   'sacramentos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', h.id_clasificador, 'nombre', h.nombre) ORDER BY h.orden), '[]'::jsonb)
                                     FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                                    WHERE g.codigo = 'TIPO_SACRAMENTO' AND g.id_padre IS NULL AND h.estado = 'ACTIVO' AND (h.atributos ->> 'solicitud_web')::boolean)) END);
    END $$;

    -- QR de una cuenta de donación de la página.
    CREATE FUNCTION web.f_qr_publico(p_slug varchar, p_cuenta integer) RETURNS TABLE (archivo varchar, tipo varchar, id_parroquia integer)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.qr_archivo, c.qr_tipo, c.id_parroquia FROM web.paginas w
        JOIN parroquia.parroquias p ON p.id_parroquia = w.id_parroquia AND p.estado = 'ACTIVA'
        JOIN web.donaciones x ON x.id_parroquia = w.id_parroquia AND x.id_cuenta = p_cuenta
        JOIN contabilidad.cuentas c ON c.id_cuenta = x.id_cuenta AND c.estado = 'ACTIVA' AND c.qr_archivo IS NOT NULL
       WHERE w.slug = lower(p_slug) AND pastoral.f_tiene_modulo(w.id_parroquia, 'WEB')
    $$;

    -- Solicitud de sacramento enviada desde la página. Necesita la clave maestra en la transacción para cifrar el nombre.
    CREATE FUNCTION web.f_enviar_solicitud(p_slug varchar, p_json jsonb, p_ip inet) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      w web.paginas%ROWTYPE;
      p parroquia.parroquias%ROWTYPE;
      j jsonb := COALESCE(p_json, '{}'::jsonb);
      v_nombre text := btrim(regexp_replace(COALESCE(j ->> 'nombre', ''), '\s+', ' ', 'g'));
      v_tel text := btrim(COALESCE(j ->> 'telefono', ''));
      v_correo text := NULLIF(lower(btrim(COALESCE(j ->> 'correo', ''))), '');
      v_sac integer := NULLIF(j ->> 'sacramento', '')::integer;
      v_fecha date;
      v_msj text := NULLIF(btrim(COALESCE(j ->> 'mensaje', '')), '');
      v_version integer;
      v_id integer;
      err text := NULL;
    BEGIN
      SELECT * INTO w FROM web.paginas WHERE slug = lower(p_slug);
      SELECT * INTO p FROM parroquia.parroquias WHERE id_parroquia = w.id_parroquia AND estado = 'ACTIVA';
      IF p.id_parroquia IS NULL OR NOT w.solicitudes OR NOT pastoral.f_tiene_modulo(p.id_parroquia, 'WEB') THEN
        RETURN jsonb_build_object('correcto', false, 'mensaje', 'Esta parroquia no recibe solicitudes en línea');
      END IF;
      BEGIN
        v_fecha := (j ->> 'fecha_deseada')::date;
      EXCEPTION WHEN OTHERS THEN v_fecha := NULL;
      END;
      err := CASE
        WHEN length(v_nombre) NOT BETWEEN 3 AND 120 THEN 'Indique su nombre completo'
        WHEN NOT COALESCE(parametricas.f_telefono_valido(v_tel), false) THEN 'Indique un teléfono válido: 8 dígitos y sin iniciar en 0'
        WHEN v_correo IS NOT NULL AND (length(v_correo) > 200 OR NOT COALESCE(parametricas.f_correo_valido(v_correo), false)) THEN 'Indique un correo válido'
        WHEN v_sac IS NULL OR NOT EXISTS (SELECT 1 FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                                           WHERE g.codigo = 'TIPO_SACRAMENTO' AND g.id_padre IS NULL AND h.id_clasificador = v_sac AND h.estado = 'ACTIVO'
                                             AND (h.atributos ->> 'solicitud_web')::boolean) THEN 'Elija el sacramento'
        WHEN v_fecha IS NULL THEN 'Indique la fecha que desea'
        WHEN v_fecha < current_date + w.sol_dias_min OR v_fecha > current_date + w.sol_dias_max THEN
          format('La fecha debe estar entre el %s y el %s', to_char(current_date + w.sol_dias_min, 'DD/MM/YYYY'), to_char(current_date + w.sol_dias_max, 'DD/MM/YYYY'))
        WHEN length(COALESCE(v_msj, '')) > 1000 THEN 'El mensaje es demasiado largo'
      END;
      IF err IS NOT NULL THEN RETURN jsonb_build_object('correcto', false, 'mensaje', err); END IF;
      v_version := parroquia.f_version_escritura(p.id_parroquia);
      INSERT INTO web.solicitudes (id_parroquia, version_clave, nombre_cif, telefono, correo, sacramento, fecha_deseada, mensaje, ip, estado, transaccion)
      VALUES (p.id_parroquia, v_version, extensiones.pgp_sym_encrypt(v_nombre, parroquia.f_clave_interna(p.id_parroquia, v_version), '${PGP}'),
              v_tel, v_correo, v_sac, v_fecha, v_msj, p_ip, 'NUEVA', 'ENVIAR_SOLICITUD')
      RETURNING id_solicitud INTO v_id;
      RETURN jsonb_build_object('correcto', true, 'mensaje', 'Recibimos su solicitud. La parroquia se comunicará con usted.',
        'aviso', jsonb_build_object('id', v_id, 'parroquia', p.nombre, 'correo_parroquia', p.correo, 'nombre', v_nombre, 'telefono', v_tel, 'correo', v_correo,
                                    'sacramento', ${nombreClas('v_sac')}, 'fecha', to_char(v_fecha, 'DD/MM/YYYY'), 'mensaje', v_msj));
    END $$;

    -- ---------------------------------------------------------------- administración
    CREATE FUNCTION web.f_pagina() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_p integer := workflow.f_ctx_parroquia();
      v_ges boolean := workflow.f_tiene_rol('WEB_GESTION');
      v_avi boolean := workflow.f_tiene_rol('WEB_AVISOS');
      v_mod boolean := empresa.f_modulo_habilitado('WEB');
      w web.paginas%ROWTYPE;
    BEGIN
      IF v_p IS NULL OR NOT (v_ges OR v_avi) THEN RETURN NULL; END IF;
      SELECT * INTO w FROM web.paginas WHERE id_parroquia = v_p;
      RETURN jsonb_build_object(
        'hoy', current_date, 'modulo', v_mod, 'pastoral', empresa.f_modulo_habilitado('PASTORAL'), 'puede_gestionar', v_ges, 'puede_avisos', v_avi AND v_mod,
        'parroquia', (SELECT jsonb_build_object('nombre', p.nombre, 'direccion', p.direccion, 'telefono', p.telefono, 'correo', p.correo) FROM parroquia.parroquias p WHERE p.id_parroquia = v_p),
        'pagina', jsonb_build_object('slug', w.slug, 'id_paleta', w.id_paleta, 'presentacion', w.presentacion, 'solicitudes', w.solicitudes,
                                     'sol_dias_min', w.sol_dias_min, 'sol_dias_max', w.sol_dias_max,
                                     'acciones', ${acciones('PAGINAS_WEB', 'w.estado')}),
        'paletas', ${catalogo('PALETA_WEB')},
        'tipos_red', ${catalogo('RED_SOCIAL')},
        'redes', (SELECT COALESCE(jsonb_agg(jsonb_build_object('tipo', r.tipo, 'url', r.url)), '[]'::jsonb) FROM web.redes r WHERE r.id_parroquia = v_p),
        'oficina', (SELECT COALESCE(jsonb_agg(jsonb_build_object('dia', o.dia_semana, 'desde', to_char(o.desde, 'HH24:MI'), 'hasta', to_char(o.hasta, 'HH24:MI')) ORDER BY d.orden, o.desde), '[]'::jsonb)
                      FROM web.horarios_oficina o JOIN parametricas.par_clasificador d ON d.id_clasificador = o.dia_semana WHERE o.id_parroquia = v_p),
        'donaciones', (SELECT COALESCE(jsonb_agg(x.id_cuenta ORDER BY x.orden), '[]'::jsonb) FROM web.donaciones x WHERE x.id_parroquia = v_p),
        'cuentas', CASE WHEN v_ges THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cuenta, 'nombre', c.nombre, 'descripcion', concat_ws(' · ', c.banco, c.numero),
                                                                                  'tiene_qr', c.qr_archivo IS NOT NULL) ORDER BY c.nombre), '[]'::jsonb)
                      FROM contabilidad.cuentas c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
                     WHERE c.id_parroquia = v_p AND t.codigo = 'BANCO' AND c.estado = 'ACTIVA') ELSE '[]'::jsonb END,
        'avisos', CASE WHEN v_avi AND v_mod THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id_aviso, 'titulo', a.titulo, 'texto', a.texto, 'desde', a.desde, 'hasta', a.hasta,
                        'vigente', current_date BETWEEN a.desde AND a.hasta, 'vencido', a.hasta < current_date,
                        'estado', a.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono, 'acciones', ${acciones('AVISOS_WEB', 'a.estado')})
                        ORDER BY a.estado, a.hasta < current_date, a.desde DESC, a.id_aviso DESC), '[]'::jsonb)
                      FROM web.avisos a JOIN workflow.wf_estados e ON e.tabla = 'AVISOS_WEB' AND e.estado = a.estado
                     WHERE a.id_parroquia = v_p AND (a.estado = 'PUBLICADO' OR a.hasta >= current_date - 90)) ELSE '[]'::jsonb END,
        'nuevo_aviso', CASE WHEN v_avi AND v_mod THEN ${acciones('AVISOS_WEB', "'INICIAL'")} ELSE '[]'::jsonb END,
        'solicitudes', CASE WHEN v_avi AND v_mod THEN (SELECT COALESCE(jsonb_agg(x.fila ORDER BY x.orden, x.fecha DESC), '[]'::jsonb) FROM (
                        SELECT jsonb_build_object('id', s.id_solicitud,
                                 'nombre', extensiones.pgp_sym_decrypt(s.nombre_cif, parroquia.f_clave_interna(s.id_parroquia, s.version_clave)),
                                 'telefono', s.telefono, 'correo', s.correo, 'sacramento', ${nombreClas('s.sacramento')}, 'fecha_deseada', s.fecha_deseada,
                                 'mensaje', s.mensaje, 'nota', s.nota, 'fecha', s.fecha_creado,
                                 'estado', s.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono, 'acciones', ${acciones('SOLICITUDES_WEB', 's.estado')}) AS fila,
                               CASE s.estado WHEN 'NUEVA' THEN 0 ELSE 1 END AS orden, s.fecha_creado AS fecha
                          FROM web.solicitudes s JOIN workflow.wf_estados e ON e.tabla = 'SOLICITUDES_WEB' AND e.estado = s.estado
                         WHERE s.id_parroquia = v_p AND (s.estado = 'NUEVA' OR s.fecha_creado > now() - interval '180 days')
                         ORDER BY CASE s.estado WHEN 'NUEVA' THEN 0 ELSE 1 END, s.fecha_creado DESC LIMIT 300) x) ELSE '[]'::jsonb END);
    END $$;

    CREATE FUNCTION web.f_contar_solicitudes() RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*)::integer FROM web.solicitudes WHERE id_parroquia = workflow.f_ctx_parroquia() AND estado = 'NUEVA' AND workflow.f_tiene_rol('WEB_AVISOS')
    $$;

    CREATE PROCEDURE web.p_gestion_pagina(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_p integer := workflow.f_ctx_parroquia();
      v_mod boolean := empresa.f_modulo_habilitado('WEB');
      w web.paginas%ROWTYPE;
      v_slug text := lower(btrim(COALESCE(j ->> 'slug', '')));
      v_paleta integer := NULLIF(j ->> 'id_paleta', '')::integer;
      v_min integer;
      v_max integer;
      x jsonb;
      v_tipo record;
      v_desde time;
      v_hasta time;
      v_orden integer := 0;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO w FROM web.paginas WHERE id_parroquia = v_p FOR UPDATE;
      IF w.id_parroquia IS NULL OR workflow.f_obtener_siguiente_estado(w.estado, j ->> 'transaccion', 'PAGINAS_WEB') IS NULL THEN ${DENEGADO} END IF;

      IF v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR length(v_slug) NOT BETWEEN 3 AND 60 THEN
        notificacion := 'La dirección usa de 3 a 60 letras minúsculas sin tildes, números y guiones'; RETURN;
      END IF;
      IF EXISTS (SELECT 1 FROM web.paginas WHERE slug = v_slug AND id_parroquia <> v_p) THEN notificacion := 'Esa dirección ya la usa otra parroquia'; RETURN; END IF;

      IF v_mod THEN
        IF v_paleta IS NULL OR NOT ${enGrupo('PALETA_WEB', 'v_paleta')} THEN notificacion := 'Elija los colores de la página'; RETURN; END IF;
        IF length(COALESCE(j ->> 'presentacion', '')) > 1500 THEN notificacion := 'La presentación puede tener hasta 1.500 caracteres'; RETURN; END IF;
        IF COALESCE(j ->> 'sol_dias_min', '') !~ '^[0-9]{1,3}$' OR COALESCE(j ->> 'sol_dias_max', '') !~ '^[0-9]{1,3}$' THEN
          notificacion := 'Indique el rango de días para la fecha de las solicitudes'; RETURN;
        END IF;
        v_min := (j ->> 'sol_dias_min')::integer; v_max := (j ->> 'sol_dias_max')::integer;
        IF v_min > 365 THEN notificacion := 'El mínimo de días puede ser hasta 365'; RETURN; END IF;
        IF v_max <= v_min OR v_max > 730 THEN notificacion := 'El máximo de días debe ser mayor que el mínimo y de hasta 730 (dos años)'; RETURN; END IF;

        -- Redes: una por tipo, con dirección https del sitio que corresponde.
        IF jsonb_typeof(COALESCE(j -> 'redes', '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(j -> 'redes', '[]'::jsonb)) > 10 THEN notificacion := 'Revise las redes sociales'; RETURN; END IF;
        FOR x IN SELECT * FROM jsonb_array_elements(COALESCE(j -> 'redes', '[]'::jsonb)) LOOP
          SELECT h.id_clasificador, h.nombre, h.atributos ->> 'dominio' AS dominio INTO v_tipo FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
           WHERE g.codigo = 'RED_SOCIAL' AND g.id_padre IS NULL AND h.estado = 'ACTIVO' AND h.id_clasificador = NULLIF(x ->> 'tipo', '')::integer;
          IF v_tipo.id_clasificador IS NULL THEN notificacion := 'Elija la red social'; RETURN; END IF;
          IF length(COALESCE(x ->> 'url', '')) > 300 OR COALESCE(x ->> 'url', '') !~ '^https://[^\s]+$' THEN notificacion := format('La dirección de %s debe empezar con https://', v_tipo.nombre); RETURN; END IF;
          IF v_tipo.dominio IS NOT NULL AND lower(x ->> 'url') !~ ('^https://([a-z0-9-]+\.)*' || replace(v_tipo.dominio, '.', '\.') || '(/|\?|$)') THEN
            notificacion := format('La dirección de %s debe ser de %s', v_tipo.nombre, v_tipo.dominio); RETURN;
          END IF;
        END LOOP;
        IF (SELECT count(*) <> count(DISTINCT y ->> 'tipo') FROM jsonb_array_elements(COALESCE(j -> 'redes', '[]'::jsonb)) y) THEN notificacion := 'Cada red social va una sola vez'; RETURN; END IF;

        -- Horario de oficina.
        IF jsonb_typeof(COALESCE(j -> 'oficina', '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(j -> 'oficina', '[]'::jsonb)) > 21 THEN notificacion := 'Revise el horario de oficina'; RETURN; END IF;
        FOR x IN SELECT * FROM jsonb_array_elements(COALESCE(j -> 'oficina', '[]'::jsonb)) LOOP
          IF NOT ${enGrupo('DIA_SEMANA', "NULLIF(x ->> 'dia', '')::integer")} THEN notificacion := 'Elija el día del horario de oficina'; RETURN; END IF;
          BEGIN
            v_desde := (x ->> 'desde')::time; v_hasta := (x ->> 'hasta')::time;
          EXCEPTION WHEN OTHERS THEN notificacion := 'Indique las horas del horario de oficina'; RETURN;
          END;
          IF v_desde IS NULL OR v_hasta IS NULL OR v_hasta <= v_desde THEN notificacion := 'En el horario de oficina, la hora de cierre va después de la de apertura'; RETURN; END IF;
        END LOOP;

        -- Donaciones: cuentas de banco de Contabilidad con su QR.
        IF jsonb_typeof(COALESCE(j -> 'donaciones', '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(j -> 'donaciones', '[]'::jsonb)) > 5 THEN notificacion := 'Elija hasta 5 cuentas para donaciones'; RETURN; END IF;
        FOR x IN SELECT * FROM jsonb_array_elements(COALESCE(j -> 'donaciones', '[]'::jsonb)) LOOP
          IF NOT EXISTS (SELECT 1 FROM contabilidad.cuentas c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
                          WHERE c.id_cuenta = (x #>> '{}')::integer AND c.id_parroquia = v_p AND t.codigo = 'BANCO' AND c.estado = 'ACTIVA') THEN
            notificacion := 'Elija cuentas de banco habilitadas de Contabilidad'; RETURN;
          END IF;
          IF NOT EXISTS (SELECT 1 FROM contabilidad.cuentas c WHERE c.id_cuenta = (x #>> '{}')::integer AND c.qr_archivo IS NOT NULL) THEN
            notificacion := format('La cuenta %s no tiene QR: súbalo en Contabilidad › Cuentas', (SELECT nombre FROM contabilidad.cuentas WHERE id_cuenta = (x #>> '{}')::integer)); RETURN;
          END IF;
        END LOOP;
      END IF;

      UPDATE web.paginas SET slug = v_slug, transaccion = j ->> 'transaccion', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_parroquia = v_p;
      IF v_mod THEN
        UPDATE web.paginas SET id_paleta = v_paleta, presentacion = NULLIF(btrim(j ->> 'presentacion'), ''), solicitudes = COALESCE((j ->> 'solicitudes')::boolean, false),
               sol_dias_min = v_min, sol_dias_max = v_max WHERE id_parroquia = v_p;
        DELETE FROM web.redes WHERE id_parroquia = v_p;
        INSERT INTO web.redes (id_parroquia, tipo, url) SELECT v_p, (y ->> 'tipo')::integer, btrim(y ->> 'url') FROM jsonb_array_elements(COALESCE(j -> 'redes', '[]'::jsonb)) y;
        DELETE FROM web.horarios_oficina WHERE id_parroquia = v_p;
        INSERT INTO web.horarios_oficina (id_parroquia, dia_semana, desde, hasta)
        SELECT v_p, (y ->> 'dia')::integer, (y ->> 'desde')::time, (y ->> 'hasta')::time FROM jsonb_array_elements(COALESCE(j -> 'oficina', '[]'::jsonb)) y;
        DELETE FROM web.donaciones WHERE id_parroquia = v_p;
        INSERT INTO web.donaciones (id_parroquia, id_cuenta, orden)
        SELECT v_p, (y #>> '{}')::integer, min(o) FROM jsonb_array_elements(COALESCE(j -> 'donaciones', '[]'::jsonb)) WITH ORDINALITY AS t(y, o) GROUP BY 2;
      END IF;
      datoadicional := v_p; correcto := true; codigoresultado := 200; notificacion := 'Página guardada';
    END $procedure$;

    CREATE PROCEDURE web.p_gestion_aviso(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      a web.avisos%ROWTYPE;
      v_sig varchar;
      v_desde date;
      v_hasta date;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO a FROM web.avisos WHERE id_aviso = NULLIF(j ->> 'id', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(a.estado, 'INICIAL'), v_tr, 'AVISOS_WEB');
      IF v_sig IS NULL OR (a.id_aviso IS NULL) <> (v_tr = 'CREAR_AVISO') THEN ${DENEGADO} END IF;
      IF v_tr = 'RETIRAR_AVISO' THEN
        UPDATE web.avisos SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_aviso = a.id_aviso;
        datoadicional := a.id_aviso; correcto := true; codigoresultado := 200; notificacion := 'Aviso retirado de la página'; RETURN;
      END IF;
      IF length(btrim(COALESCE(j ->> 'titulo', ''))) NOT BETWEEN 3 AND 160 THEN notificacion := 'Indique el título del aviso'; RETURN; END IF;
      IF length(btrim(COALESCE(j ->> 'texto', ''))) NOT BETWEEN 3 AND 3000 THEN notificacion := 'El texto del aviso debe tener entre 3 y 3.000 caracteres'; RETURN; END IF;
      BEGIN
        v_desde := (j ->> 'desde')::date; v_hasta := (j ->> 'hasta')::date;
      EXCEPTION WHEN OTHERS THEN notificacion := 'Indique desde y hasta cuándo se muestra el aviso'; RETURN;
      END;
      IF v_desde IS NULL OR v_hasta IS NULL THEN notificacion := 'Indique desde y hasta cuándo se muestra el aviso'; RETURN; END IF;
      IF v_desde < current_date AND v_desde IS DISTINCT FROM a.desde THEN notificacion := 'El aviso no puede empezar en una fecha pasada'; RETURN; END IF;
      IF v_hasta < v_desde THEN notificacion := 'La fecha de fin no puede ser anterior a la de inicio'; RETURN; END IF;
      IF v_hasta < current_date THEN notificacion := 'La fecha de fin ya pasó'; RETURN; END IF;
      IF a.id_aviso IS NULL THEN
        INSERT INTO web.avisos (id_parroquia, titulo, texto, desde, hasta, estado, transaccion, id_creado_por)
        VALUES (v_p, btrim(j ->> 'titulo'), btrim(j ->> 'texto'), v_desde, v_hasta, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING id_aviso INTO datoadicional;
      ELSE
        UPDATE web.avisos SET titulo = btrim(j ->> 'titulo'), texto = btrim(j ->> 'texto'), desde = v_desde, hasta = v_hasta, transaccion = v_tr,
               id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_aviso = a.id_aviso;
        datoadicional := a.id_aviso;
      END IF;
      correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN v_desde > current_date THEN format('Aviso guardado: se muestra desde el %s', to_char(v_desde, 'DD/MM/YYYY')) ELSE 'Aviso publicado' END;
    END $procedure$;

    CREATE PROCEDURE web.p_gestion_solicitud(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      s web.solicitudes%ROWTYPE;
      v_sig varchar;
      v_nota text := NULLIF(btrim(COALESCE(j ->> 'nota', '')), '');
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO s FROM web.solicitudes WHERE id_solicitud = NULLIF(j ->> 'id', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(s.estado, v_tr, 'SOLICITUDES_WEB');
      IF s.id_solicitud IS NULL OR v_sig IS NULL THEN ${DENEGADO} END IF;
      IF length(COALESCE(v_nota, '')) > 500 THEN notificacion := 'La nota puede tener hasta 500 caracteres'; RETURN; END IF;
      IF v_tr = 'DESCARTAR_SOLICITUD' AND length(COALESCE(v_nota, '')) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
      UPDATE web.solicitudes SET estado = v_sig, nota = v_nota, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_solicitud = s.id_solicitud;
      datoadicional := s.id_solicitud; correcto := true; codigoresultado := 200;
      notificacion := CASE v_sig WHEN 'ATENDIDA' THEN 'Solicitud atendida' ELSE 'Solicitud descartada' END;
    END $procedure$;

    -- ---------------------------------------------------------------- flujo, menús y accesos
    ${flujo()}
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden, modulo_comercial)
    VALUES (21, 'WEB', 10, 'Página web', '/parroquia/pagina', 'language', 6, NULL);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('WEB_GESTION', 21), ('WEB_AVISOS', 21);
    INSERT INTO workflow.wf_accesos_directos (modulo, titulo, descripcion, ruta, icono, funcion_contador, etiqueta_contador, orden, modulo_comercial)
    VALUES ('WEB', 'Solicitudes de la página', 'Pedidos de sacramento enviados desde la página web', '/parroquia/pagina?ver=solicitudes', 'language', 'web.f_contar_solicitudes', 'por atender', 9, 'WEB');
    INSERT INTO workflow.wf_roles_accesos (rol, id_acceso) SELECT 'WEB_AVISOS', id_acceso FROM workflow.wf_accesos_directos WHERE ruta = '/parroquia/pagina?ver=solicitudes';
  `);
  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
};

export const down = (pgm) => {
  [...PARCHES].reverse().forEach(([firma, pares]) => pgm.sql(parche(firma, inverso(pares))));
  const tablas = Object.keys(TABLAS).map(q).join(', ');
  pgm.sql(String.raw`
    DELETE FROM workflow.wf_roles_accesos WHERE id_acceso IN (SELECT id_acceso FROM workflow.wf_accesos_directos WHERE ruta = '/parroquia/pagina?ver=solicitudes');
    DELETE FROM workflow.wf_accesos_directos WHERE ruta = '/parroquia/pagina?ver=solicitudes';
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu = 21;
    DELETE FROM workflow.wf_menus WHERE nro_menu = 21;
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_transiciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_transacciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_estados WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_tablas WHERE tabla IN (${tablas});
    DELETE FROM parroquia.registro_cifrado WHERE recurso = 'SOLICITUDES_WEB';
    DROP TRIGGER tg_crear_pagina ON parroquia.parroquias;
    DROP SCHEMA web CASCADE;
    DROP FUNCTION contabilidad.f_qr_cuenta(integer), contabilidad.f_asociar_qr(integer, varchar, varchar);
    DROP FUNCTION contabilidad.f_cuentas_visibles();
    ${CUENTAS_ANTES}
    ALTER TABLE contabilidad.cuentas DROP COLUMN qr_archivo, DROP COLUMN qr_tipo;
    ALTER TABLE pastoral.actividades DROP COLUMN publica;
    UPDATE parametricas.par_clasificador h SET atributos = h.atributos - 'solicitud_web'
      FROM parametricas.par_clasificador g WHERE g.id_clasificador = h.id_padre AND g.codigo = 'TIPO_SACRAMENTO' AND g.id_padre IS NULL;
    DELETE FROM parametricas.par_clasificador WHERE id_padre IN (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo IN ('PALETA_WEB', 'RED_SOCIAL') AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo IN ('PALETA_WEB', 'RED_SOCIAL') AND id_padre IS NULL;
    DELETE FROM empresa.portal_modulo_funciones WHERE texto = 'Colores y redes sociales de la parroquia';
    UPDATE empresa.portal_modulos SET estado = 'PLANIFICADO' WHERE codigo = 'WEB';
    DELETE FROM workflow.wf_perfiles_roles_parroquia WHERE rol IN ('WEB_GESTION', 'WEB_AVISOS');
    DELETE FROM workflow.wf_perfiles_roles WHERE rol IN ('WEB_GESTION', 'WEB_AVISOS');
    DELETE FROM workflow.wf_roles WHERE rol IN ('WEB_GESTION', 'WEB_AVISOS');
    DELETE FROM workflow.wf_modulos WHERE modulo = 'WEB';
  `);
};
