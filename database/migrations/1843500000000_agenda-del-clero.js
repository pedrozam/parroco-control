// Agenda del clero: compromisos y tiempos no disponibles, una vez o repetidos.
//
// - Dos clases: «No disponible» siempre bloquea; «Compromiso» bloquea sólo si se marca «me deja no disponible», y si no
//   sólo se ve en el calendario. Una vez (rango de días), cada semana (días elegidos), cada mes (un día del mes, o el
//   primer/segundo/tercer/cuarto/último día de la semana del mes); todo el día o de una hora a otra; fin opcional.
// - Lo anota el propio sacerdote con su usuario (es personal: rige en todas las parroquias donde está en el clero con ese
//   usuario, y puede ser privado) o el párroco y la secretaría por cualquier sacerdote de su parroquia (rige sólo ahí).
//   Los demás ven el motivo sólo en la parroquia donde se anotó y si no es privado; si no, «No disponible» u «Ocupado».
// - Un sacerdote no disponible choca con misas y sacramentos (a mano, propuestos, generados o asignados solos). No se
//   guarda una indisponibilidad que choque con misas o sacramentos ya programados: primero se reasignan.
// - Las ausencias del clero pasan a la agenda como «No disponible» por rango de días.
// - Página web: una hora se bloquea cuando ningún sacerdote propio de la parroquia está disponible, y lo que se marca
//   «mostrar en la página» se publica junto al horario de oficina.
//
// Los procedimientos existentes se parchan sobre su definición vigente y el down los restaura del respaldo.
import { ARTICULOS } from '../contenido/articulos-ayuda.js';

export const shorthands = undefined;

const MIG = '1843500000000';
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, parroquia, misas, sacramentos, workflow, parametricas, extensiones`;
const DEFINER_WEB = `SECURITY DEFINER SET search_path = pg_catalog, web, parroquia, misas, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
      INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const arr = (xs) => `ARRAY[${xs.map(q).join(', ')}]::varchar[]`;

const articulo = (t) => { const a = ARTICULOS.find((x) => x.t === t); if (!a) throw new Error(`Falta el artículo «${t}»`); return a; };
const NUEVOS = ['Agenda del sacerdote: compromisos y días no disponibles'].map(articulo);
const CAMBIADOS = ['Asignar celebrantes y pedir a un sacerdote externo', 'Mi agenda, colaboraciones y Google Calendar (clero)', 'Calendario parroquial',
  'Cómo pedir un sacramento a la parroquia por internet'].map(articulo);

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
  choque: 'misas.f_choque(integer,integer,integer,date,time without time zone,integer,integer)',
  choqueSac: 'misas.f_choque_sacramento(integer,integer,integer,date,time without time zone,integer,integer,integer)',
  sacramento: 'sacramentos.p_gestion_sacramento(text,boolean,text,integer,integer)',
  eventos: 'pastoral.f_eventos(integer,integer,date,date,boolean,integer,boolean)',
  ocupado: 'web.f_motivo_ocupado(integer,integer,date,time without time zone,integer,integer)',
  disponibilidad: 'web.f_disponibilidad(character varying,jsonb)',
  pedido: 'web.f_enviar_pedido(character varying,jsonb,inet)',
  pagina: 'web.f_pagina_publica(character varying)',
};
// Las de las ausencias se guardan para que el down las vuelva a crear.
const AUSENCIAS = ['parroquia.f_ausencias_clero(integer)', 'parroquia.p_gestion_ausencia(text,boolean,text,integer,integer)'];

const AGENDA = 'parroquia.clero_agenda';
// Se repite en el up (el paso de las ausencias) y en el down (su vuelta).
const TABLA_AUSENCIAS = `
    CREATE TABLE parroquia.clero_ausencias (
      id_ausencia integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      id_clero integer NOT NULL REFERENCES parroquia.clero (id_clero),
      desde date NOT NULL,
      hasta date NOT NULL,
      motivo varchar(200) NOT NULL,
      estado varchar(10) NOT NULL DEFAULT 'ACTIVA' CHECK (estado IN ('ACTIVA', 'ANULADA')),
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz,
      CHECK (hasta >= desde AND hasta - desde <= 90)
    );
    CREATE INDEX ix_clero_ausencias ON parroquia.clero_ausencias (id_clero, desde, hasta) WHERE estado = 'ACTIVA';
    ALTER TABLE parroquia.clero_ausencias ENABLE ROW LEVEL SECURITY;
    CREATE POLICY p_acceso ON parroquia.clero_ausencias USING (id_parroquia = workflow.f_ctx_parroquia()) WITH CHECK (id_parroquia = workflow.f_ctx_parroquia());
    GRANT SELECT ON parroquia.clero_ausencias TO pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON parroquia.clero_ausencias FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_ausencia');
    INSERT INTO workflow.wf_auditoria_tablas (esquema, tabla, modulo, descripcion) VALUES ('parroquia', 'clero_ausencias', 'Misas', 'Ausencias del clero');`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${[...Object.values(F), ...AUSENCIAS].map(q).join(', ')}]) f;

    CREATE TABLE ${AGENDA} (
      id_agenda integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      id_clero integer NOT NULL REFERENCES parroquia.clero (id_clero),
      -- Con usuario es personal: la anotó el propio sacerdote y rige en todas las parroquias donde está con ese usuario.
      id_usuario integer REFERENCES workflow.wf_usuario (id_usuario),
      clase varchar(15) NOT NULL CHECK (clase IN ('COMPROMISO', 'NO_DISPONIBLE')),
      titulo varchar(200) NOT NULL,
      bloquea boolean NOT NULL,
      privado boolean NOT NULL DEFAULT false,
      publicar boolean NOT NULL DEFAULT false,
      repeticion varchar(15) NOT NULL CHECK (repeticion IN ('UNA_VEZ', 'SEMANAL', 'MENSUAL_DIA', 'MENSUAL_SEMANA')),
      dias smallint[],          -- SEMANAL: 1 lunes … 7 domingo
      dia_mes smallint CHECK (dia_mes BETWEEN 1 AND 31),
      semana smallint CHECK (semana BETWEEN 1 AND 5),       -- 5: la última del mes
      dia_semana smallint CHECK (dia_semana BETWEEN 1 AND 7),
      desde date NOT NULL,
      hasta date,
      hora_desde time,
      hora_hasta time,
      estado varchar(10) NOT NULL DEFAULT 'ACTIVA' CHECK (estado IN ('ACTIVA', 'ANULADA')),
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz,
      CHECK (clase = 'COMPROMISO' OR bloquea),
      CHECK (NOT privado OR id_usuario IS NOT NULL),
      CHECK (NOT publicar OR bloquea),
      CHECK (hasta IS NULL OR hasta >= desde),
      CHECK (repeticion <> 'UNA_VEZ' OR hasta IS NOT NULL),
      CHECK ((hora_desde IS NULL) = (hora_hasta IS NULL) AND (hora_desde IS NULL OR hora_hasta > hora_desde)),
      CHECK (repeticion <> 'SEMANAL' OR (cardinality(dias) BETWEEN 1 AND 7 AND dias <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::smallint[])),
      CHECK (repeticion <> 'MENSUAL_DIA' OR dia_mes IS NOT NULL),
      CHECK (repeticion <> 'MENSUAL_SEMANA' OR (semana IS NOT NULL AND dia_semana IS NOT NULL))
    );
    CREATE INDEX ix_clero_agenda_clero ON ${AGENDA} (id_clero) WHERE estado = 'ACTIVA';
    CREATE INDEX ix_clero_agenda_usuario ON ${AGENDA} (id_usuario) WHERE estado = 'ACTIVA' AND id_usuario IS NOT NULL;
    ALTER TABLE ${AGENDA} ENABLE ROW LEVEL SECURITY;
    CREATE POLICY p_acceso ON ${AGENDA} USING (id_parroquia = workflow.f_ctx_parroquia() OR id_usuario = workflow.f_ctx_usuario())
      WITH CHECK (id_parroquia = workflow.f_ctx_parroquia() OR id_usuario = workflow.f_ctx_usuario());
    GRANT SELECT ON ${AGENDA} TO pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON ${AGENDA} FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_agenda');
    INSERT INTO workflow.wf_auditoria_tablas (esquema, tabla, modulo, descripcion) VALUES ('parroquia', 'clero_agenda', 'Misas', 'Agenda del clero');

    -- Las ausencias pasan a la agenda como «No disponible» de la parroquia donde se anotaron.
    INSERT INTO ${AGENDA} (id_parroquia, id_clero, clase, titulo, bloquea, repeticion, desde, hasta, estado, id_creado_por, fecha_creado, id_modificado_por, fecha_modificado)
    SELECT id_parroquia, id_clero, 'NO_DISPONIBLE', motivo, true, 'UNA_VEZ', desde, hasta, estado, id_creado_por, fecha_creado, id_modificado_por, fecha_modificado
      FROM parroquia.clero_ausencias ORDER BY id_ausencia;

    -- ¿La entrada rige ese día?
    CREATE FUNCTION parroquia.f_agenda_aplica(a ${AGENDA}, d date) RETURNS boolean
    LANGUAGE sql IMMUTABLE AS $$
      SELECT d >= a.desde AND (a.hasta IS NULL OR d <= a.hasta) AND CASE a.repeticion
        WHEN 'UNA_VEZ' THEN true
        WHEN 'SEMANAL' THEN extract(isodow FROM d)::smallint = ANY (a.dias)
        -- El 29, 30 o 31 cae el último día en los meses más cortos.
        WHEN 'MENSUAL_DIA' THEN extract(day FROM d)::integer = LEAST(a.dia_mes, extract(day FROM date_trunc('month', d) + interval '1 month - 1 day')::integer)
        WHEN 'MENSUAL_SEMANA' THEN extract(isodow FROM d)::smallint = a.dia_semana
          AND CASE WHEN a.semana = 5 THEN extract(month FROM d + 7) <> extract(month FROM d) ELSE (extract(day FROM d)::integer - 1) / 7 + 1 = a.semana END
        ELSE false END
    $$;

    -- ¿Se cruza con algo que empieza ese día a esa hora y dura tanto? Sin hora (un sacramento sólo con fecha), sólo
    -- cuenta lo que ocupa todo el día.
    CREATE FUNCTION parroquia.f_agenda_cruza(a ${AGENDA}, p_fecha date, p_hora time, p_duracion integer) RETURNS boolean
    LANGUAGE sql IMMUTABLE AS $$
      SELECT CASE WHEN p_hora IS NULL THEN a.hora_desde IS NULL AND parroquia.f_agenda_aplica(a, p_fecha)
        ELSE EXISTS (SELECT 1 FROM generate_series(p_fecha::timestamp, (p_fecha + p_hora + make_interval(mins => GREATEST(COALESCE(p_duracion, 60), 1)) - interval '1 minute')::date, interval '1 day') g(t)
                      WHERE parroquia.f_agenda_aplica(a, g.t::date)
                        AND g.t::date + COALESCE(a.hora_desde, time '00:00') < p_fecha + p_hora + make_interval(mins => GREATEST(COALESCE(p_duracion, 60), 1))
                        AND g.t::date + COALESCE(a.hora_hasta, time '24:00') > p_fecha + p_hora) END
    $$;

    -- Cuándo rige, en palabras: «los martes de 14:00 a 18:00», «el primer lunes de cada mes», «del 10/01/2027 al 20/01/2027».
    CREATE FUNCTION parroquia.f_agenda_cuando(a ${AGENDA}) RETURNS text
    LANGUAGE plpgsql STABLE AS $$
    DECLARE
      plural text[] := ARRAY['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'];
      singular text[] := ARRAY['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
      nombres text[];
      t text;
    BEGIN
      IF a.repeticion = 'UNA_VEZ' THEN
        t := CASE WHEN a.desde = a.hasta THEN 'el ' || to_char(a.desde, 'DD/MM/YYYY') ELSE 'del ' || to_char(a.desde, 'DD/MM/YYYY') || ' al ' || to_char(a.hasta, 'DD/MM/YYYY') END;
      ELSIF a.repeticion = 'SEMANAL' THEN
        nombres := ARRAY(SELECT plural[x] FROM unnest(a.dias) x ORDER BY x);
        t := CASE WHEN cardinality(nombres) = 7 THEN 'todos los días'
                  WHEN cardinality(nombres) = 1 THEN 'los ' || nombres[1]
                  ELSE 'los ' || array_to_string(nombres[1:cardinality(nombres) - 1], ', ') || ' y ' || nombres[cardinality(nombres)] END;
      ELSIF a.repeticion = 'MENSUAL_DIA' THEN
        t := 'el día ' || a.dia_mes || ' de cada mes';
      ELSE
        t := 'el ' || (ARRAY['primer', 'segundo', 'tercer', 'cuarto', 'último'])[a.semana] || ' ' || singular[a.dia_semana] || ' de cada mes';
      END IF;
      IF a.hora_desde IS NOT NULL THEN t := t || ' de ' || to_char(a.hora_desde, 'HH24:MI') || ' a ' || to_char(a.hora_hasta, 'HH24:MI'); END IF;
      IF a.repeticion <> 'UNA_VEZ' THEN
        IF a.desde > current_date THEN t := t || ', desde el ' || to_char(a.desde, 'DD/MM/YYYY'); END IF;
        IF a.hasta IS NOT NULL THEN t := t || ', hasta el ' || to_char(a.hasta, 'DD/MM/YYYY'); END IF;
      END IF;
      RETURN t;
    END $$;

    -- El motivo que puede ver un usuario en una parroquia: el sacerdote ve todo lo suyo; los demás, lo no privado y sólo
    -- en la parroquia donde se anotó. NULL: se muestra «No disponible» u «Ocupado».
    CREATE FUNCTION parroquia.f_agenda_titulo(a ${AGENDA}, p_parroquia integer, p_usuario integer) RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN p_usuario IS NOT NULL AND (a.id_usuario = p_usuario OR EXISTS (SELECT 1 FROM parroquia.clero c WHERE c.id_clero = a.id_clero AND c.id_usuario = p_usuario)) THEN a.titulo
                  WHEN a.privado THEN NULL
                  WHEN a.id_parroquia = p_parroquia THEN a.titulo END
    $$;

    -- ¿Puede el usuario del contexto cambiarla? Lo personal, sólo su dueño; lo de la parroquia, la gestión de misas de
    -- esa parroquia o el propio sacerdote.
    CREATE FUNCTION parroquia.f_agenda_puede(a ${AGENDA}) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(CASE WHEN a.id_usuario IS NOT NULL THEN a.id_usuario = workflow.f_ctx_usuario()
                  ELSE (a.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('MISAS_GESTION'))
                       OR EXISTS (SELECT 1 FROM parroquia.clero c WHERE c.id_clero = a.id_clero AND c.id_usuario = workflow.f_ctx_usuario()) END, false)
    $$;

    -- Lo que bloquea a un celebrante a esa hora (o ese día, sin hora), con el texto para el aviso. NULL si está libre.
    -- Cuenta lo anotado por su parroquia para su registro y lo personal de su usuario, de cualquier parroquia.
    CREATE FUNCTION parroquia.f_agenda_choque(p_clero integer, p_fecha date, p_hora time, p_duracion integer) RETURNS text
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_usuario integer;
      a ${AGENDA}%ROWTYPE;
      v_titulo text;
    BEGIN
      IF p_clero IS NULL OR p_fecha IS NULL THEN RETURN NULL; END IF;
      SELECT id_usuario INTO v_usuario FROM parroquia.clero WHERE id_clero = p_clero;
      SELECT x.* INTO a FROM ${AGENDA} x
       WHERE x.estado = 'ACTIVA' AND x.bloquea AND (x.id_clero = p_clero OR (v_usuario IS NOT NULL AND x.id_usuario = v_usuario))
         AND x.desde <= p_fecha + 1 AND (x.hasta IS NULL OR x.hasta >= p_fecha)
         AND parroquia.f_agenda_cruza(x, p_fecha, p_hora, p_duracion)
       ORDER BY x.clase DESC, x.id_agenda LIMIT 1;
      IF NOT FOUND THEN RETURN NULL; END IF;
      v_titulo := parroquia.f_agenda_titulo(a, workflow.f_ctx_parroquia(), workflow.f_ctx_usuario());
      RETURN 'El celebrante ' || CASE WHEN a.clase = 'NO_DISPONIBLE' THEN 'no está disponible ' ELSE 'tiene un compromiso ' END
             || parroquia.f_agenda_cuando(a) || COALESCE(' (' || v_titulo || ')', '');
    END $$;

    -- Misas y sacramentos programados de ese sacerdote (o de todos sus registros, si es personal) que caen dentro.
    CREATE FUNCTION parroquia.f_agenda_conflictos(a ${AGENDA}) RETURNS text
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_total integer;
      v_lista text;
    BEGIN
      WITH cl AS (SELECT c.id_clero FROM parroquia.clero c WHERE c.id_clero = a.id_clero OR (a.id_usuario IS NOT NULL AND c.id_usuario = a.id_usuario)),
      x AS (
        SELECT m.fecha, m.hora, 'misa' AS que, m.id_parroquia FROM misas.misas m
         WHERE m.id_clero IN (SELECT id_clero FROM cl) AND m.estado = 'PROGRAMADA' AND m.fecha >= GREATEST(current_date, a.desde - 1)
           AND (a.hasta IS NULL OR m.fecha <= a.hasta) AND parroquia.f_agenda_cruza(a, m.fecha, m.hora, m.duracion_min)
        UNION ALL
        SELECT s.fecha_programada, s.hora, lower(c.nombre), s.id_parroquia FROM sacramentos.sacramentos s JOIN parametricas.par_clasificador c ON c.id_clasificador = s.tipo
         WHERE s.id_clero IN (SELECT id_clero FROM cl) AND s.estado = 'PROGRAMADO' AND s.fecha_programada >= GREATEST(current_date, a.desde - 1)
           AND (a.hasta IS NULL OR s.fecha_programada <= a.hasta)
           AND parroquia.f_agenda_cruza(a, s.fecha_programada, s.hora, COALESCE(s.duracion_min, misas.f_parametro(s.id_parroquia, 'MISA_DURACION_MINUTOS')))
      )
      SELECT count(*), string_agg(t, ', ' ORDER BY k) FILTER (WHERE k <= 3) INTO v_total, v_lista FROM (
        SELECT row_number() OVER (ORDER BY x.fecha, x.hora) AS k,
               x.que || ' del ' || to_char(x.fecha, 'DD/MM/YYYY') || COALESCE(' a las ' || to_char(x.hora, 'HH24:MI'), '')
               || CASE WHEN x.id_parroquia IS DISTINCT FROM a.id_parroquia THEN ' en ' || (SELECT p.nombre FROM parroquia.parroquias p WHERE p.id_parroquia = x.id_parroquia) ELSE '' END AS t
          FROM x) y;
      IF v_total = 0 THEN RETURN NULL; END IF;
      RETURN format('No se puede guardar: en ese tiempo el sacerdote tiene %s programad%s (%s%s). Reasígne%s a otro celebrante o cambie la fecha, y vuelva a intentarlo',
                    CASE WHEN v_total = 1 THEN 'una celebración' ELSE v_total || ' celebraciones' END, CASE WHEN v_total = 1 THEN 'a' ELSE 'as' END,
                    v_lista, CASE WHEN v_total > 3 THEN format(' y %s más', v_total - 3) ELSE '' END, CASE WHEN v_total = 1 THEN 'la' ELSE 'las' END);
    END $$;

    -- La agenda de un sacerdote (NULL: la del usuario, en la parroquia activa si está en su clero).
    CREATE FUNCTION parroquia.f_agenda_clero(p_clero integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_p integer := workflow.f_ctx_parroquia();
      v_u integer := workflow.f_ctx_usuario();
      k parroquia.clero%ROWTYPE;
      v_propio boolean;
    BEGIN
      IF v_u IS NULL THEN RETURN NULL; END IF;
      IF p_clero IS NULL THEN
        SELECT * INTO k FROM parroquia.clero WHERE id_usuario = v_u AND estado = 'ACTIVO' ORDER BY (id_parroquia = v_p) DESC NULLS LAST, id_clero LIMIT 1;
        IF NOT FOUND THEN RETURN jsonb_build_object('sin_clero', true); END IF;
      ELSE
        SELECT * INTO k FROM parroquia.clero WHERE id_clero = p_clero;
        IF NOT FOUND OR (k.id_parroquia IS DISTINCT FROM v_p AND k.id_usuario IS DISTINCT FROM v_u) THEN RETURN NULL; END IF;
      END IF;
      v_propio := COALESCE(k.id_usuario = v_u, false);
      RETURN jsonb_build_object('id_clero', k.id_clero, 'nombre', k.nombres || ' ' || k.apellidos, 'propio', v_propio,
        'puede', v_propio OR COALESCE(k.id_parroquia = v_p AND workflow.f_tiene_rol('MISAS_GESTION'), false), 'hoy', current_date,
        'entradas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id_agenda, 'clase', a.clase, 'titulo', parroquia.f_agenda_titulo(a, v_p, v_u),
                       'bloquea', a.bloquea, 'privado', a.privado, 'publicar', a.publicar, 'repeticion', a.repeticion, 'dias', a.dias, 'dia_mes', a.dia_mes,
                       'semana', a.semana, 'dia_semana', a.dia_semana, 'desde', a.desde, 'hasta', a.hasta,
                       'hora_desde', to_char(a.hora_desde, 'HH24:MI'), 'hora_hasta', to_char(a.hora_hasta, 'HH24:MI'), 'cuando', parroquia.f_agenda_cuando(a),
                       'personal', a.id_usuario IS NOT NULL, 'puede', parroquia.f_agenda_puede(a), 'pasada', a.hasta < current_date,
                       'parroquia', CASE WHEN a.id_usuario IS NULL AND a.id_parroquia IS DISTINCT FROM v_p THEN (SELECT p.nombre FROM parroquia.parroquias p WHERE p.id_parroquia = a.id_parroquia) END)
                       ORDER BY a.hasta < current_date, a.desde, a.id_agenda), '[]'::jsonb)
                      FROM ${AGENDA} a
                     WHERE a.estado = 'ACTIVA' AND (a.hasta IS NULL OR a.hasta >= current_date - 30)
                       AND (a.id_clero = k.id_clero OR (k.id_usuario IS NOT NULL AND a.id_usuario = k.id_usuario)
                            OR (v_propio AND a.id_clero IN (SELECT c.id_clero FROM parroquia.clero c WHERE c.id_usuario = v_u)))));
    END $$;

    CREATE PROCEDURE parroquia.p_gestion_agenda(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_p integer := workflow.f_ctx_parroquia();
      v_u integer := workflow.f_ctx_usuario();
      v_tr text := COALESCE(j ->> 'transaccion', '');
      v_old ${AGENDA}%ROWTYPE;
      a ${AGENDA}%ROWTYPE;
      k parroquia.clero%ROWTYPE;
      v_propio boolean;
      v_dias smallint[];
      v_err text;
    BEGIN
      IF v_u IS NULL OR v_tr NOT IN ('CREAR_AGENDA', 'EDITAR_AGENDA', 'ANULAR_AGENDA') THEN ${DENEGADO} END IF;
      IF v_tr <> 'CREAR_AGENDA' THEN
        SELECT * INTO v_old FROM ${AGENDA} WHERE id_agenda = CASE WHEN j ->> 'id' ~ '^[0-9]{1,9}$' THEN (j ->> 'id')::integer END AND estado = 'ACTIVA' FOR UPDATE;
        IF NOT FOUND OR NOT parroquia.f_agenda_puede(v_old) THEN ${DENEGADO} END IF;
        IF v_tr = 'ANULAR_AGENDA' THEN
          UPDATE ${AGENDA} SET estado = 'ANULADA', id_modificado_por = v_u, fecha_modificado = now() WHERE id_agenda = v_old.id_agenda;
          datoadicional := v_old.id_agenda; correcto := true; codigoresultado := 200;
          notificacion := 'Quitado de la agenda' || CASE WHEN v_old.bloquea THEN ': el sacerdote vuelve a estar disponible en ese tiempo' ELSE '' END;
          RETURN;
        END IF;
        SELECT * INTO k FROM parroquia.clero WHERE id_clero = v_old.id_clero;
      ELSIF j ->> 'id_clero' ~ '^[0-9]{1,9}$' THEN
        SELECT * INTO k FROM parroquia.clero WHERE id_clero = (j ->> 'id_clero')::integer;
        IF NOT FOUND OR NOT COALESCE(k.id_usuario = v_u OR (k.id_parroquia = v_p AND workflow.f_tiene_rol('MISAS_GESTION')), false) THEN ${DENEGADO} END IF;
      ELSE
        -- Sin sacerdote elegido: el del usuario (desde Mi agenda).
        SELECT * INTO k FROM parroquia.clero WHERE id_usuario = v_u AND estado = 'ACTIVO' ORDER BY (id_parroquia = v_p) DESC NULLS LAST, id_clero LIMIT 1;
        IF NOT FOUND THEN notificacion := 'Su usuario no está vinculado a un registro del clero: pida al párroco que lo vincule'; RETURN; END IF;
      END IF;
      v_propio := COALESCE(k.id_usuario = v_u, false);

      a.id_agenda := v_old.id_agenda;
      a.id_clero := k.id_clero;
      a.id_parroquia := COALESCE(v_old.id_parroquia, k.id_parroquia);
      a.id_usuario := CASE WHEN v_tr = 'EDITAR_AGENDA' THEN v_old.id_usuario WHEN v_propio THEN v_u END;
      a.clase := j ->> 'clase';
      a.titulo := btrim(regexp_replace(COALESCE(j ->> 'titulo', ''), '\s+', ' ', 'g'));
      a.bloquea := a.clase = 'NO_DISPONIBLE' OR COALESCE(j ->> 'bloquea', '') = 'true';
      a.privado := a.id_usuario IS NOT NULL AND COALESCE(j ->> 'privado', '') = 'true';
      a.publicar := a.bloquea AND COALESCE(j ->> 'publicar', '') = 'true';
      a.repeticion := j ->> 'repeticion';
      a.estado := 'ACTIVA';

      v_err := CASE
        WHEN a.clase IS NULL OR a.clase NOT IN ('COMPROMISO', 'NO_DISPONIBLE') THEN 'Elija si es un compromiso o un tiempo en que no está disponible'
        WHEN length(a.titulo) NOT BETWEEN 3 AND 200 THEN 'Indique el motivo (de 3 a 200 caracteres)'
        WHEN a.repeticion IS NULL OR a.repeticion NOT IN ('UNA_VEZ', 'SEMANAL', 'MENSUAL_DIA', 'MENSUAL_SEMANA') THEN 'Elija cuándo se repite'
        WHEN COALESCE(j ->> 'desde', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN 'Indique desde qué fecha'
        WHEN NULLIF(j ->> 'hasta', '') IS NOT NULL AND j ->> 'hasta' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN 'Revise la fecha de fin'
      END;
      IF v_err IS NOT NULL THEN notificacion := v_err; RETURN; END IF;
      BEGIN
        a.desde := (j ->> 'desde')::date;
        a.hasta := NULLIF(j ->> 'hasta', '')::date;
      EXCEPTION WHEN OTHERS THEN notificacion := 'Revise las fechas'; RETURN;
      END;
      -- Lo que ya empezó puede seguir con su fecha de inicio; lo nuevo empieza de hoy en adelante.
      IF a.desde < current_date AND (v_tr = 'CREAR_AGENDA' OR a.desde IS DISTINCT FROM v_old.desde) THEN notificacion := 'La fecha de inicio no puede ser anterior a hoy'; RETURN; END IF;
      IF a.repeticion = 'UNA_VEZ' AND a.hasta IS NULL THEN notificacion := 'Indique hasta qué fecha'; RETURN; END IF;
      IF a.hasta < a.desde THEN notificacion := 'La fecha de fin no puede ser anterior a la de inicio'; RETURN; END IF;
      IF a.hasta < current_date THEN notificacion := 'La fecha de fin ya pasó'; RETURN; END IF;

      IF a.repeticion = 'SEMANAL' THEN
        IF jsonb_typeof(j -> 'dias') <> 'array' THEN notificacion := 'Elija los días de la semana'; RETURN; END IF;
        SELECT array_agg(DISTINCT x::smallint ORDER BY x::smallint) INTO v_dias FROM jsonb_array_elements_text(j -> 'dias') x WHERE x ~ '^[1-7]$';
        IF v_dias IS NULL OR cardinality(v_dias) <> (SELECT count(DISTINCT x) FROM jsonb_array_elements_text(j -> 'dias') x) THEN notificacion := 'Elija los días de la semana'; RETURN; END IF;
        a.dias := v_dias;
      ELSIF a.repeticion = 'MENSUAL_DIA' THEN
        IF COALESCE(j ->> 'dia_mes', '') !~ '^[0-9]{1,2}$' OR (j ->> 'dia_mes')::integer NOT BETWEEN 1 AND 31 THEN notificacion := 'Elija el día del mes (del 1 al 31)'; RETURN; END IF;
        a.dia_mes := (j ->> 'dia_mes')::smallint;
      ELSIF a.repeticion = 'MENSUAL_SEMANA' THEN
        IF COALESCE(j ->> 'semana', '') !~ '^[1-5]$' THEN notificacion := 'Elija qué semana del mes'; RETURN; END IF;
        IF COALESCE(j ->> 'dia_semana', '') !~ '^[1-7]$' THEN notificacion := 'Elija el día de la semana'; RETURN; END IF;
        a.semana := (j ->> 'semana')::smallint;
        a.dia_semana := (j ->> 'dia_semana')::smallint;
      END IF;

      IF COALESCE(j ->> 'todo_el_dia', 'true') <> 'true' THEN
        IF COALESCE(j ->> 'hora_desde', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR COALESCE(j ->> 'hora_hasta', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
          notificacion := 'Indique desde y hasta qué hora'; RETURN;
        END IF;
        a.hora_desde := (j ->> 'hora_desde')::time;
        a.hora_hasta := (j ->> 'hora_hasta')::time;
        IF a.hora_hasta <= a.hora_desde THEN notificacion := 'La hora de fin debe ser posterior a la de inicio'; RETURN; END IF;
      END IF;

      IF a.bloquea THEN
        v_err := parroquia.f_agenda_conflictos(a);
        IF v_err IS NOT NULL THEN notificacion := v_err; RETURN; END IF;
      END IF;

      IF v_tr = 'CREAR_AGENDA' THEN
        INSERT INTO ${AGENDA} (id_parroquia, id_clero, id_usuario, clase, titulo, bloquea, privado, publicar, repeticion, dias, dia_mes, semana, dia_semana,
                               desde, hasta, hora_desde, hora_hasta, id_creado_por)
        VALUES (a.id_parroquia, a.id_clero, a.id_usuario, a.clase, a.titulo, a.bloquea, a.privado, a.publicar, a.repeticion, a.dias, a.dia_mes, a.semana, a.dia_semana,
                a.desde, a.hasta, a.hora_desde, a.hora_hasta, v_u)
        RETURNING id_agenda INTO datoadicional;
      ELSE
        UPDATE ${AGENDA} SET clase = a.clase, titulo = a.titulo, bloquea = a.bloquea, privado = a.privado, publicar = a.publicar, repeticion = a.repeticion,
               dias = a.dias, dia_mes = a.dia_mes, semana = a.semana, dia_semana = a.dia_semana, desde = a.desde, hasta = a.hasta,
               hora_desde = a.hora_desde, hora_hasta = a.hora_hasta, id_modificado_por = v_u, fecha_modificado = now()
         WHERE id_agenda = a.id_agenda;
        datoadicional := a.id_agenda;
      END IF;
      correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN v_tr = 'EDITAR_AGENDA' THEN 'Cambios guardados' ELSE 'Agregado a la agenda' END
        || CASE WHEN NOT a.bloquea THEN ': sólo se muestra en el calendario'
                WHEN a.id_usuario IS NOT NULL THEN ': no se le asignarán misas ni sacramentos en ese tiempo, en ninguna de sus parroquias'
                ELSE ': no se le asignarán misas ni sacramentos en ese tiempo' END;
    END $procedure$;

    -- Página web: ¿todos los sacerdotes propios de la parroquia están ocupados por su agenda? Sin sacerdotes registrados no se bloquea nada.
    CREATE FUNCTION web.f_sin_sacerdote(p_parroquia integer, p_fecha date, p_hora time, p_duracion integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER_WEB} AS $$
      WITH c AS (SELECT c.id_clero FROM parroquia.clero c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo AND t.codigo IN ('SACERDOTE', 'OBISPO')
                  WHERE c.id_parroquia = p_parroquia AND c.estado = 'ACTIVO' AND c.origen = 'PROPIO')
      SELECT EXISTS (SELECT 1 FROM c) AND NOT EXISTS (SELECT 1 FROM c WHERE parroquia.f_agenda_choque(c.id_clero, p_fecha, p_hora, p_duracion) IS NULL)
    $$;

    -- Los tramos del día en que no hay ningún sacerdote propio disponible. Se parte el día en los bordes de lo anotado.
    CREATE FUNCTION web.f_sin_sacerdote_tramos(p_parroquia integer, p_fecha date) RETURNS TABLE (desde time, hasta time)
    LANGUAGE plpgsql STABLE ${DEFINER_WEB} AS $$
    DECLARE
      b time[];
      i integer;
      v_ini time;
      v_fin time;
      v_abierto time;
    BEGIN
      b := ARRAY(SELECT DISTINCT x FROM (
                   SELECT time '00:00' AS x
                   UNION ALL SELECT unnest(ARRAY[a.hora_desde, a.hora_hasta])
                     FROM parroquia.clero c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo AND t.codigo IN ('SACERDOTE', 'OBISPO')
                     JOIN parroquia.clero_agenda a ON a.estado = 'ACTIVA' AND a.bloquea AND (a.id_clero = c.id_clero OR (c.id_usuario IS NOT NULL AND a.id_usuario = c.id_usuario))
                    WHERE c.id_parroquia = p_parroquia AND c.estado = 'ACTIVO' AND c.origen = 'PROPIO' AND parroquia.f_agenda_aplica(a, p_fecha)) s
                 WHERE x IS NOT NULL ORDER BY x);
      FOR i IN 1 .. cardinality(b) LOOP
        v_ini := b[i];
        v_fin := COALESCE(b[i + 1], time '24:00');
        IF web.f_sin_sacerdote(p_parroquia, p_fecha, v_ini, 1) THEN
          v_abierto := COALESCE(v_abierto, v_ini);
        ELSIF v_abierto IS NOT NULL THEN
          desde := v_abierto; hasta := v_ini; RETURN NEXT; v_abierto := NULL;
        END IF;
      END LOOP;
      IF v_abierto IS NOT NULL THEN desde := v_abierto; hasta := time '24:00'; RETURN NEXT; END IF;
    END $$;

    -- Lo que la parroquia marcó «mostrar en la página», de su clero activo y que todavía rige.
    CREATE FUNCTION web.f_sin_atencion_publica(p_parroquia integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER_WEB} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('clero', k.nombres || ' ' || k.apellidos, 'cuando', parroquia.f_agenda_cuando(a),
                                                   'motivo', CASE WHEN NOT a.privado AND a.id_parroquia = p_parroquia THEN a.titulo END)
                                ORDER BY k.apellidos, k.nombres, a.desde, a.id_agenda), '[]'::jsonb)
        FROM parroquia.clero k JOIN parroquia.clero_agenda a ON a.id_clero = k.id_clero OR (k.id_usuario IS NOT NULL AND a.id_usuario = k.id_usuario)
       WHERE k.id_parroquia = p_parroquia AND k.estado = 'ACTIVO' AND a.estado = 'ACTIVA' AND a.publicar AND (a.hasta IS NULL OR a.hasta >= current_date)
    $$;

    REVOKE ALL ON FUNCTION parroquia.f_agenda_choque(integer, date, time, integer), parroquia.f_agenda_conflictos(${AGENDA}),
      parroquia.f_agenda_titulo(${AGENDA}, integer, integer), parroquia.f_agenda_puede(${AGENDA}),
      web.f_sin_sacerdote(integer, date, time, integer), web.f_sin_sacerdote_tramos(integer, date), web.f_sin_atencion_publica(integer) FROM PUBLIC, pc_app;

    -- Fuera las ausencias: ya están en la agenda.
    DROP PROCEDURE parroquia.p_gestion_ausencia(text, boolean, text, integer, integer);
    DROP FUNCTION parroquia.f_ausencias_clero(integer);
    DELETE FROM workflow.wf_auditoria_tablas WHERE esquema = 'parroquia' AND tabla = 'clero_ausencias';
    DROP TABLE parroquia.clero_ausencias;
  `);

  // Un celebrante no disponible choca con misas (también al proponer, generar y asignar solos) y con sacramentos.
  pgm.sql(parche(F.choque, [[
    `        SELECT a.desde, a.hasta, a.motivo INTO r FROM parroquia.clero_ausencias a
         WHERE a.id_clero = p_clero AND a.estado = 'ACTIVA' AND p_fecha BETWEEN a.desde AND a.hasta LIMIT 1;
        IF FOUND THEN RETURN format('El celebrante está ausente del %s al %s (%s)', to_char(r.desde, 'DD/MM/YYYY'), to_char(r.hasta, 'DD/MM/YYYY'), r.motivo); END IF;`,
    `        IF parroquia.f_agenda_choque(p_clero, p_fecha, p_hora, p_duracion) IS NOT NULL THEN RETURN parroquia.f_agenda_choque(p_clero, p_fecha, p_hora, p_duracion); END IF;`,
  ]]));
  pgm.sql(parche(F.choqueSac, [[
    `IF p_clero IS NOT NULL THEN`,
    `IF p_clero IS NOT NULL THEN
        IF parroquia.f_agenda_choque(p_clero, p_fecha, p_hora, p_duracion) IS NOT NULL THEN RETURN parroquia.f_agenda_choque(p_clero, p_fecha, p_hora, p_duracion); END IF;`,
  ]]));
  // Un sacramento sólo con fecha choca con lo que ocupa todo ese día.
  pgm.sql(parche(F.sacramento, [[
    `        v_choque := misas.f_choque_sacramento(v_p, v_clero, CASE WHEN v_domicilio THEN NULL ELSE v_templo END, v_prog, v_hora, v_dur, v_fila.id_sacramento, v_misa.id_misa);
        IF v_choque IS NOT NULL THEN notificacion := v_choque; RETURN; END IF;
      END IF;`,
    `        v_choque := misas.f_choque_sacramento(v_p, v_clero, CASE WHEN v_domicilio THEN NULL ELSE v_templo END, v_prog, v_hora, v_dur, v_fila.id_sacramento, v_misa.id_misa);
        IF v_choque IS NOT NULL THEN notificacion := v_choque; RETURN; END IF;
      END IF;
      IF v_sig = 'PROGRAMADO' AND v_hora IS NULL AND v_clero IS NOT NULL AND v_prog >= current_date THEN
        v_choque := parroquia.f_agenda_choque(v_clero, v_prog, NULL, NULL);
        IF v_choque IS NOT NULL THEN notificacion := v_choque; RETURN; END IF;
      END IF;`,
  ]]));

  // Calendario: la agenda del clero de la parroquia, día por día.
  pgm.sql(parche(F.eventos, [[
    `AND (NOT p_solo_mio OR a.id_clero IN (SELECT id_clero FROM mi_clero) OR a.id_grupo IN (SELECT id_grupo FROM mis_grupos))`,
    `AND (NOT p_solo_mio OR a.id_clero IN (SELECT id_clero FROM mi_clero) OR a.id_grupo IN (SELECT id_grupo FROM mis_grupos))
      UNION ALL
      SELECT 'AGENDA', ag.id_agenda,
             COALESCE(CASE WHEN ag.clase = 'NO_DISPONIBLE' THEN 'No disponible: ' ELSE 'Compromiso: ' END || parroquia.f_agenda_titulo(ag, p_parroquia, p_usuario),
                      CASE WHEN ag.clase = 'NO_DISPONIBLE' THEN 'No disponible' ELSE 'Ocupado' END),
             g.t::date + COALESCE(ag.hora_desde, time '00:00'), g.t::date + COALESCE(ag.hora_hasta, time '24:00'), ag.hora_desde IS NULL,
             NULL::text, k.id_clero, k.nombres || ' ' || k.apellidos, ag.clase, CASE WHEN k.id_usuario = p_usuario THEN '/agenda' ELSE '/clero/' || k.id_clero END
        FROM parroquia.clero k
        JOIN parroquia.clero_agenda ag ON ag.estado = 'ACTIVA' AND (ag.id_clero = k.id_clero OR (k.id_usuario IS NOT NULL AND ag.id_usuario = k.id_usuario))
        CROSS JOIN LATERAL generate_series(GREATEST(p_desde, ag.desde)::timestamp, LEAST(p_hasta, COALESCE(ag.hasta, p_hasta))::timestamp, interval '1 day') g(t)
       WHERE k.id_parroquia = p_parroquia AND k.estado = 'ACTIVO' AND parroquia.f_agenda_aplica(ag, g.t::date)
         AND (p_clero IS NULL OR k.id_clero = p_clero) AND (NOT p_solo_mio OR k.id_clero IN (SELECT id_clero FROM mi_clero))`,
  ]]));

  // Página web: sin sacerdote disponible no se puede pedir esa hora, en el templo ni a domicilio.
  pgm.sql(parche(F.ocupado, [[
    `BEGIN
      SELECT m.hora INTO r FROM misas.misas m`,
    `BEGIN
      IF web.f_sin_sacerdote(p_parroquia, p_fecha, p_hora, v_dur) THEN RETURN 'A esa hora no hay un sacerdote disponible'; END IF;
      SELECT m.hora INTO r FROM misas.misas m`,
  ]]));
  pgm.sql(parche(F.disponibilidad, [[
    `SELECT x.hora, (x.hora + make_interval(mins => v_dur))::time, 'Pedido por confirmar' FROM web.solicitudes x`,
    `SELECT s.desde, s.hasta, 'Sin sacerdote disponible' FROM web.f_sin_sacerdote_tramos(w.id_parroquia, v_fecha) s
                      UNION ALL
                      SELECT x.hora, (x.hora + make_interval(mins => v_dur))::time, 'Pedido por confirmar' FROM web.solicitudes x`,
  ]]));
  pgm.sql(parche(F.pedido, [[
    `IF NOT v_domicilio AND v_misa IS NULL THEN`,
    `IF v_domicilio AND web.f_sin_sacerdote(p.id_parroquia, v_fecha, v_hora, NULL) THEN
        RETURN jsonb_build_object('correcto', false, 'mensaje', 'A esa hora no hay un sacerdote disponible. Elija otra hora.', 'ocupado', true);
      END IF;
      IF NOT v_domicilio AND v_misa IS NULL THEN`,
  ]]));
  pgm.sql(parche(F.pagina, [[
    `'redes', CASE WHEN v_mod THEN`,
    `'sin_atencion', CASE WHEN v_mod THEN web.f_sin_atencion_publica(p.id_parroquia) ELSE '[]'::jsonb END,
        'redes', CASE WHEN v_mod THEN`,
  ]]));

  for (const a of NUEVOS) {
    pgm.sql(`INSERT INTO empresa.ayuda_articulos (titulo, resumen, contenido, modulos, publico, perfiles, estado, fecha_publicado)
      SELECT ${q(a.t)}, ${q(a.r.trim())}, ${q(a.c.trim())},
             (SELECT array_agg(c.id_clasificador ORDER BY c.orden) FROM parametricas.par_clasificador c JOIN parametricas.par_clasificador p ON p.id_clasificador = c.id_padre
               WHERE p.codigo = 'MODULO_AYUDA' AND p.id_padre IS NULL AND c.codigo = ANY (${arr(a.m)})),
             ${a.pub}, '{}', 'PUBLICADO', now()
       WHERE NOT EXISTS (SELECT 1 FROM empresa.ayuda_articulos x WHERE empresa.f_normalizar(x.titulo) = empresa.f_normalizar(${q(a.t)}));`);
  }
  for (const a of CAMBIADOS) {
    pgm.sql(`UPDATE empresa.ayuda_articulos SET resumen = ${q(a.r.trim())}, contenido = ${q(a.c.trim())}
      WHERE titulo = ${q(a.t)} AND id_creado_por IS NULL AND id_modificado_por IS NULL;`);
  }
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    DELETE FROM empresa.ayuda_articulos a
     WHERE a.id_creado_por IS NULL AND a.id_modificado_por IS NULL AND a.titulo IN (${NUEVOS.map((x) => q(x.t)).join(', ')})
       AND NOT EXISTS (SELECT 1 FROM empresa.ticket_mensajes m WHERE m.id_articulo = a.id_articulo);

    ${TABLA_AUSENCIAS}
    -- Vuelve lo que cabe en una ausencia: «No disponible» de la parroquia, una vez y de días completos de hasta 90 días.
    INSERT INTO parroquia.clero_ausencias (id_parroquia, id_clero, desde, hasta, motivo, estado, id_creado_por, fecha_creado, id_modificado_por, fecha_modificado)
    SELECT id_parroquia, id_clero, desde, hasta, titulo, estado, id_creado_por, fecha_creado, id_modificado_por, fecha_modificado
      FROM ${AGENDA}
     WHERE clase = 'NO_DISPONIBLE' AND id_usuario IS NULL AND repeticion = 'UNA_VEZ' AND hora_desde IS NULL AND hasta - desde <= 90
     ORDER BY id_agenda;

    DO $restaura$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $restaura$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};

    DROP FUNCTION web.f_sin_atencion_publica(integer), web.f_sin_sacerdote_tramos(integer, date), web.f_sin_sacerdote(integer, date, time, integer);
    DROP PROCEDURE parroquia.p_gestion_agenda(text, boolean, text, integer, integer);
    DROP FUNCTION parroquia.f_agenda_clero(integer), parroquia.f_agenda_conflictos(${AGENDA}), parroquia.f_agenda_choque(integer, date, time, integer),
      parroquia.f_agenda_puede(${AGENDA}), parroquia.f_agenda_titulo(${AGENDA}, integer, integer), parroquia.f_agenda_cuando(${AGENDA}),
      parroquia.f_agenda_cruza(${AGENDA}, date, time, integer), parroquia.f_agenda_aplica(${AGENDA}, date);
    DELETE FROM workflow.wf_auditoria_tablas WHERE esquema = 'parroquia' AND tabla = 'clero_agenda';
    DROP TABLE ${AGENDA};
  `);
};
