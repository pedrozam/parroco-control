// Requisitos y preparación de los sacramentos, en la página de la parroquia (2026-12-11).
//
// - Cada parroquia marca por sacramento si pide requisitos y los anota por secciones (del niño, padrinos casados,
//   novios, testigos...), si pide curso o catequesis (con una descripción) y unas indicaciones sueltas. Cada aspecto
//   tiene su casilla para mostrarse en la página. El sistema sugiere requisitos tomados de los modelos de una parroquia
//   (atributo «preparacion» de TIPO_SACRAMENTO) que la parroquia carga y edita.
// - «Sacramentos que exigen catequesis» de Catequesis pasa a ser el «pide curso» de esta configuración: sin el módulo
//   Catequesis se sabe igual que el sacramento pide curso; con el módulo se revisa la catequesis aprobada al programar.
// - En la página: una sección con los requisitos y cursos publicados, y el pedido de un sacramento avisa qué llevar.
// - Con el módulo Catequesis, el fiel reserva cupo en un grupo de un curso abierto del sacramento, para varias personas,
//   hasta el día en que empieza el curso. La reserva ocupa cupo y la secretaría la confirma eligiendo o agregando a
//   cada persona en feligreses; dentro del sistema se sigue inscribiendo mientras el curso esté abierto. El cupo del
//   grupo es opcional.
import { ARTICULOS } from '../contenido/articulos-ayuda.js';

export const shorthands = undefined;

const MIG = '1843400000000';
const DEFINER_SAC = `SECURITY DEFINER SET search_path = pg_catalog, sacramentos, catequesis, web, comun, parroquia, empresa, workflow, parametricas, extensiones`;
const DEFINER_CAT = `SECURITY DEFINER SET search_path = pg_catalog, catequesis, sacramentos, comun, parroquia, empresa, pastoral, workflow, parametricas, extensiones`;
const DEFINER_WEB = `SECURITY DEFINER SET search_path = pg_catalog, web, catequesis, sacramentos, parroquia, empresa, pastoral, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const PGP = `cipher-algo=aes256, s2k-mode=1`;
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const arr = (xs) => `ARRAY[${xs.map(q).join(', ')}]::varchar[]`;
// Artículos de ayuda: los nuevos se cargan y los que cambian se actualizan si soporte todavía no los editó.
const articulo = (t) => { const a = ARTICULOS.find((x) => x.t === t); if (!a) throw new Error(`Falta el artículo «${t}»`); return a; };
const NUEVOS = ['Requisitos y preparación de los sacramentos', 'Cómo reservar un cupo en la catequesis por internet'].map(articulo);
const CAMBIADOS = ['Cómo pedir un sacramento a la parroquia por internet', 'Catequesis: cursos, grupos, asistencia y aprobación'].map(articulo);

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
  sacramento: 'sacramentos.p_gestion_sacramento(text,boolean,text,integer,integer)',
  curso: 'catequesis.p_gestion_curso(text,boolean,text,integer,integer)',
  inscripcion: 'catequesis.p_gestion_inscripcion(text,boolean,text,integer,integer)',
  detalle: 'catequesis.f_detalle_curso_sin_control(integer)',
  listar: 'catequesis.f_listar_requisitos_sin_control()',
  requisito: 'catequesis.p_gestion_requisito(text,boolean,text,integer,integer)',
  falta: 'catequesis.f_falta_catequesis(integer,integer)',
};

// ---------------------------------------------------------------- requisitos sugeridos
// Bautismo y Matrimonio, de los modelos de la parroquia Villa Copacabana; Primera Comunión y Confirmación, de su modelo
// de sacramentos para adultos y de lo que suelen pedir las parroquias; la Unción, lo mínimo para ubicar al enfermo.
// Sin precios ni horarios: los pone cada parroquia.
const r = (seccion, nombre, detalle = null) => ({ seccion, nombre, detalle });
const CELULAR = 'Anotar el número de celular';
const SUGERIDOS = {
  BAUTISMO: {
    curso_texto: 'Cursillos presenciales para padres y padrinos, según las fechas programadas.',
    indicaciones: 'La inscripción es en la oficina parroquial, en horario de oficina. La fecha y la hora del bautizo se agendan con la secretaría.',
    requisitos: [
      r('Del niño o niña', 'Fotocopia del certificado de nacimiento actualizado'),
      r('Padres', 'Fotocopia del carnet de identidad de los padres', CELULAR),
      r('Padrinos casados', 'Fotocopia del certificado de matrimonio católico'),
      r('Padrinos casados', 'Fotocopia del carnet de identidad de ambos', CELULAR),
      r('Padrinos solteros', 'Fotocopia del certificado de bautismo'),
      r('Padrinos solteros', 'Fotocopia del carnet de identidad', `${CELULAR}. Puede ser uno o dos; si son dos, un hombre y una mujer`),
      r('Bautismo de jóvenes y adultos', 'Autorización de la Vicaría Judicial', 'Sólo para quienes no están bautizados y ya no son niños'),
    ],
  },
  PRIMERA_COMUNION: {
    curso_texto: 'Catequesis de preparación, según el cronograma de la parroquia.',
    indicaciones: 'Antes de recibir la Primera Comunión se celebra la confesión.',
    requisitos: [
      r('De quien hará la Primera Comunión', 'Fotocopia del certificado de nacimiento'),
      r('De quien hará la Primera Comunión', 'Fotocopia del certificado de bautismo'),
      r('De quien hará la Primera Comunión', 'Fotocopia del carnet de identidad', `${CELULAR}. Si es menor de edad, el de uno de los padres`),
      r('Padrinos casados', 'Fotocopia del certificado de matrimonio católico'),
      r('Padrinos casados', 'Fotocopia del carnet de identidad de ambos'),
      r('Padrinos solteros', 'Fotocopia del certificado de bautismo o de confirmación'),
      r('Padrinos solteros', 'Fotocopia del carnet de identidad'),
    ],
  },
  CONFIRMACION: {
    curso_texto: 'Catequesis de preparación, según el cronograma de la parroquia.',
    indicaciones: 'Antes de la Confirmación se celebra la confesión.',
    requisitos: [
      r('De quien se confirma', 'Fotocopia del certificado de nacimiento'),
      r('De quien se confirma', 'Fotocopia del certificado de bautismo'),
      r('De quien se confirma', 'Fotocopia del certificado de Primera Comunión'),
      r('De quien se confirma', 'Fotocopia del carnet de identidad', CELULAR),
      r('Padrinos casados', 'Fotocopia del certificado de matrimonio católico'),
      r('Padrinos casados', 'Fotocopia del carnet de identidad de ambos'),
      r('Padrinos solteros', 'Fotocopia del certificado de confirmación'),
      r('Padrinos solteros', 'Fotocopia del carnet de identidad'),
    ],
  },
  MATRIMONIO: {
    curso_texto: 'Cursillos prematrimoniales presenciales, de acuerdo con el cronograma.',
    indicaciones: 'La inscripción es dos meses antes del matrimonio, en horario de oficina. Presente todo en un folder. Después de los cursillos, los novios y los testigos firman el pliego matrimonial en la oficina, en la fecha que indique la secretaría.',
    requisitos: [
      r('Novios', 'Certificado de bautismo original y actualizado'),
      r('Novios', 'Certificado de nacimiento original'),
      r('Novios', 'Certificado de confirmación original y actualizado'),
      r('Novios', 'Fotocopia de la cédula de identidad'),
      r('Novios', 'Pase matrimonial', 'Si viven en otra parroquia'),
      r('Novios', 'Certificado de matrimonio civil original'),
      r('Novios', 'Certificado de estado civil'),
      r('Testigos', 'Un testigo por cada novio', 'Mayor de edad y que no sea pariente de los novios'),
      r('Testigos', 'Fotocopia del carnet de identidad'),
      r('Padrinos', 'Certificado de matrimonio religioso original'),
      r('Padrinos', 'Fotocopia del carnet de identidad de cada uno'),
    ],
  },
  UNCION_ENFERMOS: {
    curso_texto: null,
    indicaciones: 'En caso de urgencia, llame a la parroquia a cualquier hora.',
    requisitos: [
      r('Del enfermo', 'Nombre completo del enfermo'),
      r('Del enfermo', 'Dirección y referencia del domicilio, o el hospital y la sala'),
      r('De quien lo pide', 'Un número de celular para coordinar la visita'),
    ],
  },
};

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${Object.values(F).map(q).join(', ')}]) f;
  `);
  for (const [codigo, s] of Object.entries(SUGERIDOS)) {
    pgm.sql(`UPDATE parametricas.par_clasificador h SET atributos = h.atributos || jsonb_build_object('preparacion', ${q(JSON.stringify(s))}::jsonb)
               FROM parametricas.par_clasificador g
              WHERE g.id_clasificador = h.id_padre AND g.codigo = 'TIPO_SACRAMENTO' AND g.id_padre IS NULL AND h.codigo = ${q(codigo)};`);
  }

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- configuración por parroquia
    CREATE TABLE sacramentos.preparacion (
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      pide_requisitos boolean NOT NULL DEFAULT false,
      publicar_requisitos boolean NOT NULL DEFAULT false,
      pide_curso boolean NOT NULL DEFAULT false,
      curso_texto varchar(500),
      publicar_curso boolean NOT NULL DEFAULT false,
      indicaciones varchar(1500),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (id_parroquia, tipo),
      CHECK (pide_requisitos OR NOT publicar_requisitos),
      CHECK (pide_curso OR NOT publicar_curso)
    );

    CREATE TABLE sacramentos.requisitos (
      id_requisito integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      orden integer NOT NULL,
      seccion varchar(80),
      nombre varchar(200) NOT NULL,
      detalle varchar(300)
    );
    CREATE INDEX ix_requisitos_parroquia_tipo ON sacramentos.requisitos (id_parroquia, tipo, orden);

    ALTER TABLE sacramentos.preparacion ENABLE ROW LEVEL SECURITY;
    CREATE POLICY p_lectura ON sacramentos.preparacion FOR SELECT USING (id_parroquia = workflow.f_ctx_parroquia());
    ALTER TABLE sacramentos.requisitos ENABLE ROW LEVEL SECURITY;
    CREATE POLICY p_lectura ON sacramentos.requisitos FOR SELECT USING (id_parroquia = workflow.f_ctx_parroquia());

    -- Lo que Catequesis marcaba como «exige catequesis» pasa a «pide curso», con la descripción sugerida.
    INSERT INTO sacramentos.preparacion (id_parroquia, tipo, pide_curso, curso_texto)
    SELECT r.id_parroquia, r.tipo, true, t.atributos -> 'preparacion' ->> 'curso_texto'
      FROM catequesis.requisitos r JOIN parametricas.par_clasificador t ON t.id_clasificador = r.tipo;
    DROP TABLE catequesis.requisitos;
    UPDATE workflow.wf_tablas SET esquema = 'sacramentos', nombre_tabla = 'preparacion', modulo_comercial = NULL WHERE tabla = 'REQUISITOS_CATEQUESIS';

    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES
      ('PREPARACION_SACRAMENTOS', 'SACRAMENTOS', 'sacramentos', 'preparacion', 'Requisitos y preparación de cada sacramento');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono) VALUES ('PREPARACION_SACRAMENTOS', 'ACTIVO', 'Vigente', 'exito');
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono) VALUES ('PREPARACION_SACRAMENTOS', 'EDITAR_PREPARACION', 'Editar', 'edit');
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ('PREPARACION_SACRAMENTOS', 'ACTIVO', 'EDITAR_PREPARACION', 'ACTIVO');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ('SACRAMENTOS_GESTION', 'PREPARACION_SACRAMENTOS', 'EDITAR_PREPARACION');

    UPDATE workflow.wf_menus SET orden = orden + 1 WHERE nro_menu_padre = 30 AND orden >= 2;
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, descripcion, ruta, icono, orden) VALUES
      (220, 'SACRAMENTOS', 30, 'Requisitos y preparación', 'requisitos documentos papeles padrinos cursillos catequesis curso preparacion pagina web',
       '/sacramentos/requisitos', 'checklist', 2);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('SACRAMENTOS_GESTION', 220);

    -- Sacramentos que se preparan: los que se registran por persona (no la reconciliación ni la comunión a domicilio).
    CREATE FUNCTION sacramentos.f_tipos_preparacion()
    RETURNS TABLE (id integer, codigo varchar, nombre varchar, orden integer, atributos jsonb)
    LANGUAGE sql STABLE ${DEFINER_SAC} AS $$
      SELECT t.id, t.codigo, t.nombre, t.orden, t.atributos FROM parametricas.f_clasificador('TIPO_SACRAMENTO') t
       WHERE COALESCE((t.atributos ->> 'registro_por_persona')::boolean, false)
    $$;

    CREATE FUNCTION sacramentos.f_lista_requisitos(p_parroquia integer, p_tipo integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER_SAC} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('seccion', r.seccion, 'nombre', r.nombre, 'detalle', r.detalle) ORDER BY r.orden), '[]'::jsonb)
        FROM sacramentos.requisitos r WHERE r.id_parroquia = p_parroquia AND r.tipo = p_tipo
    $$;

    CREATE FUNCTION sacramentos.f_preparacion() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER_SAC} AS $$
    DECLARE
      v_p integer := workflow.f_ctx_parroquia();
      v_cat boolean := empresa.f_modulo_habilitado('CATEQUESIS');
    BEGIN
      IF v_p IS NULL OR NOT workflow.f_tiene_rol('SACRAMENTOS_GESTION') THEN RETURN NULL; END IF;
      RETURN jsonb_build_object(
        'puede_editar', workflow.f_obtener_siguiente_estado('ACTIVO', 'EDITAR_PREPARACION', 'PREPARACION_SACRAMENTOS') IS NOT NULL,
        'catequesis', v_cat, 'web', empresa.f_modulo_habilitado('WEB'),
        'sacramentos', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'id', t.id, 'nombre', t.nombre, 'con_catequesis', COALESCE((t.atributos ->> 'catequesis')::boolean, false),
            'pide_requisitos', COALESCE(p.pide_requisitos, false), 'publicar_requisitos', COALESCE(p.publicar_requisitos, false),
            'pide_curso', COALESCE(p.pide_curso, false), 'curso_texto', p.curso_texto, 'publicar_curso', COALESCE(p.publicar_curso, false),
            'indicaciones', p.indicaciones, 'requisitos', sacramentos.f_lista_requisitos(v_p, t.id),
            'sugerido', COALESCE(t.atributos -> 'preparacion', '{}'::jsonb),
            'cursos_abiertos', CASE WHEN v_cat THEN (SELECT count(*) FROM catequesis.cursos c WHERE c.id_parroquia = v_p AND c.tipo = t.id AND c.estado = 'ABIERTO') END,
            'pedido_web', EXISTS (SELECT 1 FROM web.sacramentos_pedido s JOIN web.paginas w ON w.id_parroquia = s.id_parroquia
                                   WHERE s.id_parroquia = v_p AND s.sacramento = t.id AND s.habilitado AND w.solicitudes)) ORDER BY t.orden), '[]'::jsonb)
           FROM sacramentos.f_tipos_preparacion() t LEFT JOIN sacramentos.preparacion p ON p.id_parroquia = v_p AND p.tipo = t.id));
    END $$;

    CREATE PROCEDURE sacramentos.p_gestion_preparacion(${SALIDA}
    LANGUAGE plpgsql ${DEFINER_SAC} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_p integer := workflow.f_ctx_parroquia();
      v_tipo integer;
      v_nombre varchar;
      v_req boolean := COALESCE((j ->> 'pide_requisitos')::boolean, false);
      v_curso boolean := COALESCE((j ->> 'pide_curso')::boolean, false);
      v_texto text := NULLIF(btrim(COALESCE(j ->> 'curso_texto', '')), '');
      v_ind text := NULLIF(btrim(COALESCE(j ->> 'indicaciones', '')), '');
      v_lista jsonb := COALESCE(j -> 'requisitos', '[]'::jsonb);
      x jsonb;
      k integer;
    BEGIN
      IF v_p IS NULL OR workflow.f_obtener_siguiente_estado('ACTIVO', j ->> 'transaccion', 'PREPARACION_SACRAMENTOS') IS NULL THEN ${DENEGADO} END IF;
      IF COALESCE(j ->> 'tipo', '') !~ '^[0-9]{1,9}$' THEN notificacion := 'Elija el sacramento'; RETURN; END IF;
      SELECT t.id, t.nombre INTO v_tipo, v_nombre FROM sacramentos.f_tipos_preparacion() t WHERE t.id = (j ->> 'tipo')::integer;
      IF v_tipo IS NULL THEN notificacion := 'Elija el sacramento'; RETURN; END IF;
      IF jsonb_typeof(v_lista) <> 'array' THEN notificacion := 'Revise los requisitos'; RETURN; END IF;
      IF v_req AND jsonb_array_length(v_lista) = 0 THEN notificacion := 'Agregue al menos un requisito, o desmarque que el sacramento pide requisitos'; RETURN; END IF;
      IF jsonb_array_length(v_lista) > 60 THEN notificacion := 'Puede anotar hasta 60 requisitos por sacramento'; RETURN; END IF;
      FOR x, k IN SELECT e, o FROM jsonb_array_elements(v_lista) WITH ORDINALITY a(e, o) LOOP
        IF length(btrim(COALESCE(x ->> 'nombre', ''))) NOT BETWEEN 3 AND 200 THEN notificacion := format('Requisito %s: indique qué se debe presentar (de 3 a 200 letras)', k); RETURN; END IF;
        IF length(btrim(COALESCE(x ->> 'seccion', ''))) > 80 THEN notificacion := format('Requisito %s: la sección puede tener hasta 80 letras', k); RETURN; END IF;
        IF length(btrim(COALESCE(x ->> 'detalle', ''))) > 300 THEN notificacion := format('Requisito %s: el detalle puede tener hasta 300 letras', k); RETURN; END IF;
      END LOOP;
      IF v_curso AND length(COALESCE(v_texto, '')) < 5 THEN notificacion := 'Describa el curso o la catequesis, por ejemplo cuándo y dónde se da'; RETURN; END IF;
      IF length(COALESCE(v_texto, '')) > 500 THEN notificacion := 'La descripción del curso puede tener hasta 500 letras'; RETURN; END IF;
      IF length(COALESCE(v_ind, '')) > 1500 THEN notificacion := 'Las indicaciones pueden tener hasta 1.500 letras'; RETURN; END IF;

      INSERT INTO sacramentos.preparacion AS p (id_parroquia, tipo, pide_requisitos, publicar_requisitos, pide_curso, curso_texto, publicar_curso, indicaciones, id_modificado_por, fecha_modificado)
      VALUES (v_p, v_tipo, v_req, v_req AND COALESCE((j ->> 'publicar_requisitos')::boolean, false), v_curso, v_texto,
              v_curso AND COALESCE((j ->> 'publicar_curso')::boolean, false), v_ind, workflow.f_ctx_usuario(), now())
      ON CONFLICT (id_parroquia, tipo) DO UPDATE SET pide_requisitos = EXCLUDED.pide_requisitos, publicar_requisitos = EXCLUDED.publicar_requisitos,
             pide_curso = EXCLUDED.pide_curso, curso_texto = EXCLUDED.curso_texto, publicar_curso = EXCLUDED.publicar_curso, indicaciones = EXCLUDED.indicaciones,
             id_modificado_por = EXCLUDED.id_modificado_por, fecha_modificado = now();
      DELETE FROM sacramentos.requisitos WHERE id_parroquia = v_p AND tipo = v_tipo;
      INSERT INTO sacramentos.requisitos (id_parroquia, tipo, orden, seccion, nombre, detalle)
      SELECT v_p, v_tipo, o, NULLIF(btrim(COALESCE(e ->> 'seccion', '')), ''), btrim(e ->> 'nombre'), NULLIF(btrim(COALESCE(e ->> 'detalle', '')), '')
        FROM jsonb_array_elements(v_lista) WITH ORDINALITY a(e, o);
      datoadicional := v_tipo; correcto := true; codigoresultado := 200; notificacion := format('%s: requisitos y preparación guardados', v_nombre);
    END $procedure$;

    -- Aviso al programar: catequesis sin aprobar (con el módulo), curso pendiente (sin el módulo) y requisitos por revisar.
    CREATE FUNCTION sacramentos.f_aviso_preparacion(p_tipo integer, p_persona integer) RETURNS text
    LANGUAGE plpgsql STABLE ${DEFINER_SAC} AS $$
    DECLARE
      p sacramentos.preparacion%ROWTYPE;
      v_avisos text[] := '{}';
    BEGIN
      SELECT * INTO p FROM sacramentos.preparacion WHERE id_parroquia = workflow.f_ctx_parroquia() AND tipo = p_tipo;
      IF p.tipo IS NULL THEN RETURN ''; END IF;
      IF p.pide_curso AND catequesis.f_habilitado() THEN
        IF catequesis.f_falta_catequesis(p_tipo, p_persona) THEN v_avisos := v_avisos || 'no tiene catequesis aprobada para este sacramento'::text; END IF;
      ELSIF p.pide_curso THEN
        v_avisos := v_avisos || 'este sacramento pide pasar el curso o la catequesis'::text;
      END IF;
      IF p.pide_requisitos THEN v_avisos := v_avisos || 'revise que haya presentado los requisitos'::text; END IF;
      RETURN CASE WHEN cardinality(v_avisos) = 0 THEN '' ELSE '. Atención: ' || array_to_string(v_avisos, '; ') END;
    END $$;

    -- ---------------------------------------------------------------- catequesis: «exige catequesis» es «pide curso»
    CREATE OR REPLACE FUNCTION catequesis.f_listar_requisitos_sin_control()
    RETURNS TABLE (id integer, nombre character varying, exige boolean, puede_editar boolean)
    LANGUAGE sql STABLE ${DEFINER_CAT} AS $$
      SELECT t.id, t.nombre, COALESCE((SELECT p.pide_curso FROM sacramentos.preparacion p WHERE p.tipo = t.id AND p.id_parroquia = workflow.f_ctx_parroquia()), false),
             workflow.f_obtener_siguiente_estado('ACTIVO', 'EDITAR_REQUISITO', 'REQUISITOS_CATEQUESIS') IS NOT NULL
        FROM parametricas.f_clasificador('TIPO_SACRAMENTO') t WHERE (t.atributos ->> 'catequesis')::boolean ORDER BY t.orden
    $$;

    CREATE OR REPLACE FUNCTION catequesis.f_falta_catequesis(p_tipo integer, p_persona integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER_CAT} AS $$
      SELECT EXISTS (SELECT 1 FROM sacramentos.preparacion WHERE id_parroquia = workflow.f_ctx_parroquia() AND tipo = p_tipo AND pide_curso)
         AND NOT EXISTS (SELECT 1 FROM catequesis.inscripciones i JOIN catequesis.cursos c ON c.id_curso = i.id_curso
                          WHERE c.tipo = p_tipo AND i.id_persona = p_persona AND i.estado = 'APROBADO')
    $$;

    CREATE OR REPLACE PROCEDURE catequesis.p_gestion_requisito(${SALIDA}
    LANGUAGE plpgsql ${DEFINER_CAT} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_p integer := workflow.f_ctx_parroquia();
      v_tipo integer := CASE WHEN COALESCE(j ->> 'tipo', '') ~ '^[0-9]{1,9}$' THEN (j ->> 'tipo')::integer END;
      v_exige boolean := COALESCE((j ->> 'exige')::boolean, false);
    BEGIN
      IF v_p IS NULL OR workflow.f_obtener_siguiente_estado('ACTIVO', j ->> 'transaccion', 'REQUISITOS_CATEQUESIS') IS NULL THEN ${DENEGADO} END IF;
      IF NOT EXISTS (SELECT 1 FROM catequesis.f_listar_requisitos() r WHERE r.id = v_tipo) THEN notificacion := 'Elija el sacramento'; RETURN; END IF;
      INSERT INTO sacramentos.preparacion AS p (id_parroquia, tipo, pide_curso, curso_texto, id_modificado_por)
      SELECT v_p, v_tipo, v_exige, CASE WHEN v_exige THEN t.atributos -> 'preparacion' ->> 'curso_texto' END, workflow.f_ctx_usuario()
        FROM parametricas.par_clasificador t WHERE t.id_clasificador = v_tipo
      ON CONFLICT (id_parroquia, tipo) DO UPDATE SET pide_curso = EXCLUDED.pide_curso, publicar_curso = p.publicar_curso AND EXCLUDED.pide_curso,
             curso_texto = COALESCE(p.curso_texto, EXCLUDED.curso_texto), id_modificado_por = EXCLUDED.id_modificado_por, fecha_modificado = now();
      correcto := true; codigoresultado := 200; notificacion := 'Requisito actualizado';
    END $procedure$;
  `);

  pgm.sql(parche(F.sacramento, [[
    `IF v_tr = 'PROGRAMAR_SACRAMENTO' AND catequesis.f_falta_catequesis(v_tipo, v_persona) THEN
        notificacion := notificacion || '. Atención: no tiene catequesis aprobada para este sacramento';
      END IF;`,
    `IF v_tr = 'PROGRAMAR_SACRAMENTO' THEN
        notificacion := notificacion || sacramentos.f_aviso_preparacion(v_tipo, v_persona);
      END IF;`,
  ]]));

  // ---------------------------------------------------------------- cupo de los grupos y reservas desde la página
  pgm.sql(String.raw`
    ALTER TABLE catequesis.grupos ADD COLUMN cupo integer CHECK (cupo BETWEEN 1 AND 500);

    CREATE TABLE catequesis.reservas (
      id_reserva integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      id_curso integer NOT NULL REFERENCES catequesis.cursos (id_curso),
      id_grupo integer NOT NULL REFERENCES catequesis.grupos (id_grupo),
      version_clave integer NOT NULL,
      contacto_cif bytea NOT NULL,
      telefono varchar(8) NOT NULL,
      correo varchar(200),
      personas_cif bytea NOT NULL,
      cantidad integer NOT NULL CHECK (cantidad BETWEEN 1 AND 6),
      mensaje varchar(1000),
      ip inet,
      codigo uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
      inscripciones integer[] NOT NULL DEFAULT '{}',
      nota varchar(500),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz
    );
    CREATE INDEX ix_reservas_grupo ON catequesis.reservas (id_grupo) WHERE estado = 'NUEVA';
    CREATE INDEX ix_reservas_parroquia ON catequesis.reservas (id_parroquia, estado, fecha_creado DESC);
    REVOKE ALL ON catequesis.reservas FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON catequesis.reservas FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_reserva');

    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion, modulo_comercial) VALUES
      ('RESERVAS_CATEQUESIS', 'SACRAMENTOS', 'catequesis', 'reservas', 'Reservas de cupo en catequesis desde la página', 'CATEQUESIS');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES
      ('RESERVAS_CATEQUESIS', 'INICIAL', 'Inicio del registro', 'neutro', 0), ('RESERVAS_CATEQUESIS', 'NUEVA', 'Por confirmar', 'alerta', 1),
      ('RESERVAS_CATEQUESIS', 'CONFIRMADA', 'Confirmada', 'exito', 2), ('RESERVAS_CATEQUESIS', 'DESCARTADA', 'Descartada', 'neutro', 3);
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES
      ('RESERVAS_CATEQUESIS', 'CONFIRMAR_RESERVA', 'Confirmar e inscribir', 'how_to_reg', 1), ('RESERVAS_CATEQUESIS', 'DESCARTAR_RESERVA', 'Descartar', 'block', 2);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES
      ('RESERVAS_CATEQUESIS', 'NUEVA', 'CONFIRMAR_RESERVA', 'CONFIRMADA'), ('RESERVAS_CATEQUESIS', 'NUEVA', 'DESCARTAR_RESERVA', 'DESCARTADA');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES
      ('CATEQUESIS_GESTION', 'RESERVAS_CATEQUESIS', 'CONFIRMAR_RESERVA'), ('CATEQUESIS_GESTION', 'RESERVAS_CATEQUESIS', 'DESCARTAR_RESERVA');

    -- Lugares ocupados de un grupo: inscritos que siguen y personas de las reservas por confirmar.
    CREATE FUNCTION catequesis.f_ocupados(p_grupo integer) RETURNS integer
    LANGUAGE sql STABLE ${DEFINER_CAT} AS $$
      SELECT (SELECT count(*)::integer FROM catequesis.inscripciones WHERE id_grupo = p_grupo AND estado <> 'RETIRADO')
           + COALESCE((SELECT sum(cantidad)::integer FROM catequesis.reservas WHERE id_grupo = p_grupo AND estado = 'NUEVA'), 0)
    $$;

    -- Cursos abiertos de un sacramento que reciben reservas por la página: hasta el día en que empiezan.
    CREATE FUNCTION catequesis.f_cursos_publicos(p_parroquia integer, p_tipo integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER_CAT} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_curso, 'nombre', c.nombre, 'fecha_inicio', c.fecha_inicio, 'fecha_fin', c.fecha_fin,
               'grupos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.id_grupo, 'nombre', g.nombre, 'hora', to_char(g.hora, 'HH24:MI'), 'lugar', g.lugar,
                            'dias', (SELECT string_agg(d.nombre, ', ' ORDER BY d.orden) FROM parametricas.par_clasificador d WHERE d.id_clasificador = ANY (g.dias)),
                            'cupo', g.cupo, 'libres', CASE WHEN g.cupo IS NOT NULL THEN greatest(g.cupo - catequesis.f_ocupados(g.id_grupo), 0) END) ORDER BY g.nombre), '[]'::jsonb)
                           FROM catequesis.grupos g WHERE g.id_curso = c.id_curso)) ORDER BY c.fecha_inicio, c.nombre), '[]'::jsonb)
        FROM catequesis.cursos c
       WHERE c.id_parroquia = p_parroquia AND c.tipo = p_tipo AND c.estado = 'ABIERTO' AND c.fecha_inicio >= current_date
         AND EXISTS (SELECT 1 FROM catequesis.grupos g WHERE g.id_curso = c.id_curso)
    $$;

    -- ---------------------------------------------------------------- página pública
    -- Requisitos y cursos de cada sacramento: los publicados, y los de los sacramentos que se piden por la página
    -- (para avisar qué llevar en el pedido, aunque no estén publicados en la sección).
    CREATE FUNCTION web.f_preparacion_publica(p_slug varchar) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER_WEB} AS $$
    DECLARE
      w web.paginas%ROWTYPE;
      v_cat boolean;
    BEGIN
      SELECT * INTO w FROM web.paginas WHERE slug = lower(p_slug);
      IF w.id_parroquia IS NULL OR NOT EXISTS (SELECT 1 FROM parroquia.parroquias WHERE id_parroquia = w.id_parroquia AND estado = 'ACTIVA')
         OR NOT pastoral.f_tiene_modulo(w.id_parroquia, 'WEB') THEN RETURN '[]'::jsonb; END IF;
      v_cat := pastoral.f_tiene_modulo(w.id_parroquia, 'CATEQUESIS');
      RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'nombre', t.nombre,
                'requisitos_publicos', p.pide_requisitos AND p.publicar_requisitos, 'curso_publico', p.pide_curso AND p.publicar_curso,
                'requisitos', CASE WHEN p.pide_requisitos THEN sacramentos.f_lista_requisitos(w.id_parroquia, t.id) ELSE '[]'::jsonb END,
                'indicaciones', p.indicaciones,
                'curso', CASE WHEN p.pide_curso THEN jsonb_build_object('texto', p.curso_texto,
                           'cursos', CASE WHEN v_cat AND p.publicar_curso AND COALESCE((t.atributos ->> 'catequesis')::boolean, false)
                                          THEN catequesis.f_cursos_publicos(w.id_parroquia, t.id) ELSE '[]'::jsonb END) END) ORDER BY t.orden), '[]'::jsonb)
                FROM sacramentos.f_tipos_preparacion() t
                JOIN sacramentos.preparacion p ON p.id_parroquia = w.id_parroquia AND p.tipo = t.id
                LEFT JOIN web.sacramentos_pedido s ON s.id_parroquia = w.id_parroquia AND s.sacramento = t.id AND s.habilitado AND w.solicitudes
               WHERE (p.pide_requisitos AND (p.publicar_requisitos OR s.sacramento IS NOT NULL))
                  OR (p.pide_curso AND (p.publicar_curso OR s.sacramento IS NOT NULL)));
    END $$;

    -- Reserva de cupo en un grupo de catequesis, para una o varias personas (padres y padrinos, por ejemplo).
    CREATE FUNCTION web.f_reservar_catequesis(p_slug varchar, p_json jsonb, p_ip inet) RETURNS jsonb
    LANGUAGE plpgsql ${DEFINER_WEB} AS $$
    DECLARE
      w web.paginas%ROWTYPE;
      p parroquia.parroquias%ROWTYPE;
      j jsonb := COALESCE(p_json, '{}'::jsonb);
      v_nombre text := btrim(regexp_replace(COALESCE(j ->> 'nombre', ''), '\s+', ' ', 'g'));
      v_tel text := btrim(COALESCE(j ->> 'telefono', ''));
      v_correo text := NULLIF(lower(btrim(COALESCE(j ->> 'correo', ''))), '');
      v_msj text := NULLIF(btrim(COALESCE(j ->> 'mensaje', '')), '');
      v_lista jsonb := j -> 'personas';
      v_personas jsonb := '[]'::jsonb;
      x jsonb;
      k integer;
      v_pn text;
      v_ci text;
      v_quien text;
      g catequesis.grupos%ROWTYPE;
      c catequesis.cursos%ROWTYPE;
      v_cant integer;
      v_libres integer;
      v_version integer;
      v_clave text;
      v_codigo uuid := gen_random_uuid();
      v_id integer;
      err text;
    BEGIN
      SELECT * INTO w FROM web.paginas WHERE slug = lower(p_slug);
      SELECT * INTO p FROM parroquia.parroquias WHERE id_parroquia = w.id_parroquia AND estado = 'ACTIVA';
      IF p.id_parroquia IS NULL OR NOT pastoral.f_tiene_modulo(p.id_parroquia, 'WEB') OR NOT pastoral.f_tiene_modulo(p.id_parroquia, 'CATEQUESIS') THEN
        RETURN jsonb_build_object('correcto', false, 'mensaje', 'Esta parroquia no recibe reservas de catequesis en línea');
      END IF;
      IF COALESCE(j ->> 'id_grupo', '') !~ '^[0-9]{1,9}$' THEN RETURN jsonb_build_object('correcto', false, 'mensaje', 'Elija el grupo'); END IF;
      SELECT * INTO g FROM catequesis.grupos WHERE id_grupo = (j ->> 'id_grupo')::integer FOR UPDATE;
      SELECT * INTO c FROM catequesis.cursos WHERE id_curso = g.id_curso AND id_parroquia = p.id_parroquia AND estado = 'ABIERTO';
      IF c.id_curso IS NULL OR NOT EXISTS (SELECT 1 FROM sacramentos.preparacion pr WHERE pr.id_parroquia = p.id_parroquia AND pr.tipo = c.tipo AND pr.pide_curso AND pr.publicar_curso) THEN
        RETURN jsonb_build_object('correcto', false, 'mensaje', 'Ese grupo no recibe reservas en línea');
      END IF;
      IF c.fecha_inicio < current_date THEN
        RETURN jsonb_build_object('correcto', false, 'mensaje', 'El curso ya empezó: las reservas por internet cierran el día en que empieza. Comuníquese con la parroquia');
      END IF;

      err := CASE
        WHEN length(v_nombre) NOT BETWEEN 3 AND 120 THEN 'Indique su nombre completo'
        WHEN NOT COALESCE(parametricas.f_telefono_valido(v_tel), false) THEN 'Indique un celular válido: 8 dígitos y sin iniciar en 0'
        WHEN v_correo IS NOT NULL AND (length(v_correo) > 200 OR NOT COALESCE(parametricas.f_correo_valido(v_correo), false)) THEN 'Indique un correo válido'
        WHEN length(COALESCE(v_msj, '')) > 1000 THEN 'El mensaje es demasiado largo'
        WHEN jsonb_typeof(v_lista) IS DISTINCT FROM 'array' OR jsonb_array_length(v_lista) = 0 THEN 'Anote al menos a una persona'
        WHEN jsonb_array_length(v_lista) > 6 THEN 'Puede reservar hasta para 6 personas'
      END;
      IF err IS NOT NULL THEN RETURN jsonb_build_object('correcto', false, 'mensaje', err); END IF;
      FOR x, k IN SELECT e, o FROM jsonb_array_elements(v_lista) WITH ORDINALITY a(e, o) LOOP
        v_pn := btrim(regexp_replace(COALESCE(x ->> 'nombre', ''), '\s+', ' ', 'g'));
        v_ci := NULLIF(upper(btrim(COALESCE(x ->> 'ci', ''))), '');
        v_quien := NULLIF(btrim(COALESCE(x ->> 'quien', '')), '');
        IF length(v_pn) NOT BETWEEN 3 AND 120 THEN RETURN jsonb_build_object('correcto', false, 'mensaje', format('Persona %s: indique el nombre completo', k)); END IF;
        IF v_ci IS NOT NULL AND v_ci !~ '^[0-9A-Z][0-9A-Z -]{2,19}$' THEN RETURN jsonb_build_object('correcto', false, 'mensaje', format('Persona %s: revise el carnet de identidad', k)); END IF;
        IF length(COALESCE(v_quien, '')) > 40 THEN RETURN jsonb_build_object('correcto', false, 'mensaje', format('Persona %s: «quién es» puede tener hasta 40 letras', k)); END IF;
        v_personas := v_personas || jsonb_build_object('nombre', v_pn, 'ci', v_ci, 'quien', v_quien);
      END LOOP;
      v_cant := jsonb_array_length(v_personas);
      IF g.cupo IS NOT NULL THEN
        v_libres := greatest(g.cupo - catequesis.f_ocupados(g.id_grupo), 0);
        IF v_cant > v_libres THEN
          RETURN jsonb_build_object('correcto', false, 'lleno', true, 'mensaje', CASE WHEN v_libres = 0 THEN 'Este grupo ya no tiene lugares. Elija otro grupo'
                                                                                 WHEN v_libres = 1 THEN 'Queda un solo lugar en este grupo'
                                                                                 ELSE format('Quedan %s lugares en este grupo', v_libres) END);
        END IF;
      END IF;

      v_version := parroquia.f_version_escritura(p.id_parroquia);
      v_clave := parroquia.f_clave_interna(p.id_parroquia, v_version);
      INSERT INTO catequesis.reservas (id_parroquia, id_curso, id_grupo, version_clave, contacto_cif, telefono, correo, personas_cif, cantidad, mensaje, ip, codigo, estado, transaccion)
      VALUES (p.id_parroquia, c.id_curso, g.id_grupo, v_version, extensiones.pgp_sym_encrypt(v_nombre, v_clave, ${q(PGP)}), v_tel, v_correo,
              extensiones.pgp_sym_encrypt(v_personas::text, v_clave, ${q(PGP)}), v_cant, v_msj, p_ip, v_codigo, 'NUEVA', 'ENVIAR_RESERVA')
      RETURNING id_reserva INTO v_id;
      RETURN jsonb_build_object('correcto', true, 'codigo', v_codigo,
        'mensaje', 'Recibimos su reserva y los lugares quedan apartados. La parroquia la confirmará y se comunicará con usted.',
        'aviso', jsonb_build_object('id', v_id, 'parroquia', p.nombre, 'correo_parroquia', p.correo, 'nombre', v_nombre, 'telefono', v_tel, 'correo', v_correo,
                                    'curso', c.nombre, 'grupo', g.nombre,
                                    'personas', (SELECT string_agg(e ->> 'nombre' || COALESCE(' (' || (e ->> 'quien') || ')', ''), ', ') FROM jsonb_array_elements(v_personas) e),
                                    'mensaje', v_msj));
    END $$;

    -- ---------------------------------------------------------------- bandeja de reservas
    CREATE FUNCTION catequesis.f_reservas_sin_control() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER_CAT} AS $$
      SELECT COALESCE(jsonb_agg(x.fila ORDER BY x.orden, x.fecha DESC), '[]'::jsonb) FROM (
        SELECT jsonb_build_object('id', r.id_reserva, 'id_curso', r.id_curso, 'curso', c.nombre, 'sacramento', t.nombre, 'id_grupo', r.id_grupo, 'grupo', g.nombre,
                 'curso_abierto', c.estado = 'ABIERTO',
                 'nombre', extensiones.pgp_sym_decrypt(r.contacto_cif, parroquia.f_clave_interna(r.id_parroquia, r.version_clave)), 'telefono', r.telefono, 'correo', r.correo,
                 'personas', extensiones.pgp_sym_decrypt(r.personas_cif, parroquia.f_clave_interna(r.id_parroquia, r.version_clave))::jsonb,
                 'cantidad', r.cantidad, 'inscritos', cardinality(r.inscripciones), 'mensaje', r.mensaje, 'nota', r.nota, 'fecha', r.fecha_creado,
                 'estado', r.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
                 'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('RESERVAS_CATEQUESIS', r.estado) a)) AS fila,
               CASE r.estado WHEN 'NUEVA' THEN 0 ELSE 1 END AS orden, r.fecha_creado AS fecha
          FROM catequesis.reservas r
          JOIN catequesis.cursos c ON c.id_curso = r.id_curso
          JOIN catequesis.grupos g ON g.id_grupo = r.id_grupo
          JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
          JOIN workflow.wf_estados e ON e.tabla = 'RESERVAS_CATEQUESIS' AND e.estado = r.estado
         WHERE r.id_parroquia = workflow.f_ctx_parroquia() AND workflow.f_tiene_rol('CATEQUESIS_GESTION')
           AND (r.estado = 'NUEVA' OR r.fecha_creado > now() - interval '120 days')
         ORDER BY CASE r.estado WHEN 'NUEVA' THEN 0 ELSE 1 END, r.fecha_creado DESC LIMIT 300) x
    $$;
    CREATE FUNCTION catequesis.f_reservas() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER_CAT} AS $$ SELECT CASE WHEN catequesis.f_habilitado() THEN catequesis.f_reservas_sin_control() ELSE '[]'::jsonb END $$;

    CREATE PROCEDURE catequesis.p_gestion_reserva(${SALIDA}
    LANGUAGE plpgsql ${DEFINER_CAT} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      r catequesis.reservas%ROWTYPE;
      c catequesis.cursos%ROWTYPE;
      v_sig varchar;
      v_grupo integer;
      v_nota text := NULLIF(btrim(COALESCE(j ->> 'nota', '')), '');
      v_ids integer[] := '{}';
      v_persona integer;
      v_id integer;
      x jsonb;
    BEGIN
      IF v_p IS NULL OR NOT catequesis.f_habilitado() THEN ${DENEGADO} END IF;
      IF COALESCE(j ->> 'id_reserva', '') !~ '^[0-9]{1,9}$' THEN notificacion := 'La reserva no existe'; RETURN; END IF;
      SELECT * INTO r FROM catequesis.reservas WHERE id_reserva = (j ->> 'id_reserva')::integer AND id_parroquia = v_p FOR UPDATE;
      IF r.id_reserva IS NULL THEN notificacion := 'La reserva no existe'; RETURN; END IF;
      v_sig := workflow.f_obtener_siguiente_estado(r.estado, v_tr, 'RESERVAS_CATEQUESIS');
      IF v_sig IS NULL THEN ${DENEGADO} END IF;
      IF length(COALESCE(v_nota, '')) > 500 THEN notificacion := 'La nota puede tener hasta 500 letras'; RETURN; END IF;

      IF v_tr = 'DESCARTAR_RESERVA' THEN
        IF length(COALESCE(v_nota, '')) < 3 THEN notificacion := 'Indique el motivo para descartar la reserva'; RETURN; END IF;
        UPDATE catequesis.reservas SET estado = v_sig, transaccion = v_tr, nota = v_nota, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_reserva = r.id_reserva;
        datoadicional := r.id_reserva; correcto := true; codigoresultado := 200; notificacion := 'Reserva descartada'; RETURN;
      END IF;

      -- Confirmar: cada persona de la reserva se elige (o se agrega) en feligreses y queda inscrita en el grupo.
      SELECT * INTO c FROM catequesis.cursos WHERE id_curso = r.id_curso;
      IF c.estado <> 'ABIERTO' THEN notificacion := 'El curso está cerrado: reábralo para inscribir'; RETURN; END IF;
      v_grupo := CASE WHEN COALESCE(j ->> 'id_grupo', '') ~ '^[0-9]{1,9}$' THEN (j ->> 'id_grupo')::integer ELSE r.id_grupo END;
      IF NOT EXISTS (SELECT 1 FROM catequesis.grupos WHERE id_grupo = v_grupo AND id_curso = c.id_curso) THEN notificacion := 'Elija un grupo del curso'; RETURN; END IF;
      IF jsonb_typeof(j -> 'personas') IS DISTINCT FROM 'array' THEN notificacion := 'Elija a las personas en feligreses'; RETURN; END IF;
      FOR x IN SELECT * FROM jsonb_array_elements(j -> 'personas') LOOP
        CONTINUE WHEN COALESCE(x ->> 'id_persona', '') !~ '^[0-9]{1,9}$';
        v_persona := (x ->> 'id_persona')::integer;
        IF NOT EXISTS (SELECT 1 FROM comun.personas pe WHERE pe.id_persona = v_persona AND pe.estado = 'ACTIVA' AND pe.id_parroquia IN (SELECT parroquia.f_parroquias_hermanas())) THEN
          notificacion := 'Elija a cada persona en feligreses'; RETURN;
        END IF;
        IF EXISTS (SELECT 1 FROM catequesis.inscripciones WHERE id_curso = c.id_curso AND id_persona = v_persona) THEN
          notificacion := format('%s ya está inscrita en el curso', (SELECT comun.f_nombre(pe) FROM comun.personas pe WHERE pe.id_persona = v_persona)); RETURN;
        END IF;
        INSERT INTO catequesis.inscripciones (id_curso, id_grupo, id_persona, estado, transaccion) VALUES (c.id_curso, v_grupo, v_persona, 'INSCRITO', 'INSCRIBIR')
        RETURNING id_inscripcion INTO v_id;
        v_ids := v_ids || v_id;
      END LOOP;
      IF cardinality(v_ids) = 0 THEN notificacion := 'Elija en feligreses al menos a una persona de la reserva'; RETURN; END IF;
      UPDATE catequesis.reservas SET estado = v_sig, transaccion = v_tr, id_grupo = v_grupo, inscripciones = v_ids, nota = v_nota,
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_reserva = r.id_reserva;
      datoadicional := r.id_reserva; correcto := true; codigoresultado := 200;
      notificacion := CASE cardinality(v_ids) WHEN 1 THEN 'Reserva confirmada: una persona inscrita' ELSE format('Reserva confirmada: %s personas inscritas', cardinality(v_ids)) END;
    END $procedure$;

    CREATE FUNCTION catequesis.f_reservas_por_confirmar() RETURNS integer
    LANGUAGE sql STABLE ${DEFINER_CAT} AS $$
      SELECT count(*)::integer FROM catequesis.reservas
       WHERE id_parroquia = workflow.f_ctx_parroquia() AND estado = 'NUEVA' AND catequesis.f_habilitado() AND workflow.f_tiene_rol('CATEQUESIS_GESTION')
    $$;

    -- ---------------------------------------------------------------- rotación de la clave
    CREATE FUNCTION catequesis.f_reservas_pendientes(p_id_parroquia integer, p_version_origen integer) RETURNS bigint
    LANGUAGE sql STABLE ${DEFINER_CAT} AS $$
      SELECT count(*) FROM catequesis.reservas WHERE id_parroquia = p_id_parroquia AND version_clave = p_version_origen
    $$;
    CREATE FUNCTION catequesis.f_reservas_recifrar(p_id_parroquia integer, p_version_origen integer, p_version_destino integer, p_limite integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER_CAT} AS $$
    DECLARE v_n integer;
    BEGIN
      WITH lote AS (SELECT id_reserva FROM catequesis.reservas WHERE id_parroquia = p_id_parroquia AND version_clave = p_version_origen LIMIT p_limite FOR UPDATE)
      UPDATE catequesis.reservas x SET version_clave = p_version_destino,
             contacto_cif = parroquia.f_recifrar_valor(p_id_parroquia, x.contacto_cif, p_version_origen, p_version_destino),
             personas_cif = parroquia.f_recifrar_valor(p_id_parroquia, x.personas_cif, p_version_origen, p_version_destino)
        FROM lote WHERE x.id_reserva = lote.id_reserva;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      RETURN v_n;
    END $$;
    INSERT INTO parroquia.registro_cifrado (recurso, descripcion, funcion_pendientes, funcion_recifrar, orden)
    VALUES ('RESERVAS_CATEQUESIS', 'Reservas de catequesis de la página', 'catequesis.f_reservas_pendientes', 'catequesis.f_reservas_recifrar', 21);
    REVOKE ALL ON FUNCTION catequesis.f_reservas_pendientes(integer, integer), catequesis.f_reservas_recifrar(integer, integer, integer, integer),
      catequesis.f_reservas_sin_control() FROM PUBLIC, pc_app;
  `);

  // Cupo del grupo: se guarda con el grupo, se muestra con lo ocupado y avisa al inscribir por encima.
  pgm.sql(parche(F.curso, [
    [`IF v_templo IS NOT NULL THEN`,
     `IF COALESCE(j ->> 'cupo', '') <> '' AND NOT (CASE WHEN j ->> 'cupo' ~ '^[0-9]{1,3}$' THEN (j ->> 'cupo')::integer BETWEEN 1 AND 500 ELSE false END) THEN
          notificacion := 'El cupo debe estar entre 1 y 500, o quedar vacío si no hay límite'; RETURN;
        END IF;
        IF v_templo IS NOT NULL THEN`],
    [`INSERT INTO catequesis.grupos (id_curso, nombre, dia_semana, dias, hora, lugar, id_templo) VALUES (c.id_curso, btrim(j ->> 'nombre'), (catequesis.f_dias(j))[1], catequesis.f_dias(j), NULLIF(j ->> 'hora', '')::time, v_lugar, v_templo)`,
     `INSERT INTO catequesis.grupos (id_curso, nombre, dia_semana, dias, hora, lugar, id_templo, cupo) VALUES (c.id_curso, btrim(j ->> 'nombre'), (catequesis.f_dias(j))[1], catequesis.f_dias(j), NULLIF(j ->> 'hora', '')::time, v_lugar, v_templo, NULLIF(j ->> 'cupo', '')::integer)`],
    [`lugar = v_lugar, id_templo = v_templo`, `lugar = v_lugar, id_templo = v_templo, cupo = NULLIF(j ->> 'cupo', '')::integer`],
  ]));
  pgm.sql(parche(F.detalle, [[
    `'hora', g.hora, 'lugar', g.lugar, 'id_templo', g.id_templo,`,
    `'hora', g.hora, 'lugar', g.lugar, 'id_templo', g.id_templo, 'cupo', g.cupo, 'ocupados', catequesis.f_ocupados(g.id_grupo),
            'reservas', (SELECT COALESCE(sum(x.cantidad), 0) FROM catequesis.reservas x WHERE x.id_grupo = g.id_grupo AND x.estado = 'NUEVA'),`,
  ]]));
  pgm.sql(parche(F.inscripcion, [[
    `correcto := true; codigoresultado := 200; notificacion := 'Inscrito'; RETURN;`,
    `correcto := true; codigoresultado := 200;
        notificacion := CASE WHEN (SELECT g.cupo FROM catequesis.grupos g WHERE g.id_grupo = v_grupo) < catequesis.f_ocupados(v_grupo)
                             THEN 'Inscrito. Atención: el grupo ya pasó su cupo' ELSE 'Inscrito' END;
        RETURN;`,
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
    DELETE FROM parroquia.registro_cifrado WHERE recurso = 'RESERVAS_CATEQUESIS';
    DROP FUNCTION web.f_reservar_catequesis(varchar, jsonb, inet), web.f_preparacion_publica(varchar),
      catequesis.f_reservas_recifrar(integer, integer, integer, integer), catequesis.f_reservas_pendientes(integer, integer),
      catequesis.f_reservas_por_confirmar(), catequesis.f_reservas(), catequesis.f_reservas_sin_control(), catequesis.f_cursos_publicos(integer, integer);
    DROP PROCEDURE catequesis.p_gestion_reserva(text, boolean, text, integer, integer);

    CREATE TABLE catequesis.requisitos (
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      PRIMARY KEY (id_parroquia, tipo)
    );
    ALTER TABLE catequesis.requisitos ENABLE ROW LEVEL SECURITY;
    CREATE POLICY p_lectura ON catequesis.requisitos FOR SELECT USING (id_parroquia = workflow.f_ctx_parroquia());
    INSERT INTO catequesis.requisitos (id_parroquia, tipo) SELECT id_parroquia, tipo FROM sacramentos.preparacion WHERE pide_curso;
    UPDATE workflow.wf_tablas SET esquema = 'catequesis', nombre_tabla = 'requisitos', modulo_comercial = 'CATEQUESIS' WHERE tabla = 'REQUISITOS_CATEQUESIS';

    DO $$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};

    DROP FUNCTION catequesis.f_ocupados(integer);
    DROP TABLE catequesis.reservas;
    ALTER TABLE catequesis.grupos DROP COLUMN cupo;
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN ('RESERVAS_CATEQUESIS', 'PREPARACION_SACRAMENTOS');
    DELETE FROM workflow.wf_transiciones WHERE tabla IN ('RESERVAS_CATEQUESIS', 'PREPARACION_SACRAMENTOS');
    DELETE FROM workflow.wf_transacciones WHERE tabla IN ('RESERVAS_CATEQUESIS', 'PREPARACION_SACRAMENTOS');
    DELETE FROM workflow.wf_estados WHERE tabla IN ('RESERVAS_CATEQUESIS', 'PREPARACION_SACRAMENTOS');
    DELETE FROM workflow.wf_tablas WHERE tabla IN ('RESERVAS_CATEQUESIS', 'PREPARACION_SACRAMENTOS');

    DELETE FROM workflow.wf_barra_usuario WHERE nro_menu = 220;
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu = 220;
    DELETE FROM workflow.wf_menus WHERE nro_menu = 220;
    UPDATE workflow.wf_menus SET orden = orden - 1 WHERE nro_menu_padre = 30 AND orden > 2;
    DROP FUNCTION sacramentos.f_aviso_preparacion(integer, integer), sacramentos.f_preparacion(), sacramentos.f_lista_requisitos(integer, integer), sacramentos.f_tipos_preparacion();
    DROP PROCEDURE sacramentos.p_gestion_preparacion(text, boolean, text, integer, integer);
    DROP TABLE sacramentos.requisitos, sacramentos.preparacion;
    UPDATE parametricas.par_clasificador SET atributos = atributos - 'preparacion' WHERE atributos ? 'preparacion';
  `);
};
