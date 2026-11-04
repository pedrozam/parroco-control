// Los libros se eligen, no se escriben.
//
// Un trabajo de transcripción se pide sobre libros que ya existen, y el operador sólo registra en ésos.
// Ninguna importación crea libros: una fila con un libro inexistente se rechaza con su motivo. La
// plantilla ofrece los libros como lista. El lugar de un grupo de catequesis se elige de los templos,
// con "Otro" para los ambientes que no están en el catálogo.
//
// Los procedimientos se toman de su migración y se cambia sólo lo necesario, para no duplicarlos.
import { up as importacionUp } from './1832200000000_importacion-libros.js';
import { up as transcripcionUp } from './1832400000000_transcripcion.js';
import { up as catequesisUp } from './1832000000000_catequesis.js';

export const shorthands = undefined;

const capturar = (up) => {
  const sqls = [];
  up({ sql: (s) => sqls.push(s) });
  return sqls.join('\n');
};

const extraer = (texto, inicio, fin) => {
  const a = texto.indexOf(inicio);
  const b = texto.indexOf(fin, a);
  if (a < 0 || b < 0) throw new Error(`No se encontró ${inicio}`);
  return texto.slice(a, b + fin.length);
};

const cambiar = (texto, pares) => pares.reduce((t, [a, b]) => {
  if (!t.includes(a)) throw new Error(`No se encontró: ${a.slice(0, 80)}`);
  return t.split(a).join(b);
}, texto);

const reemplazable = (t) => t.replace(/^CREATE (PROCEDURE|FUNCTION)/, 'CREATE OR REPLACE $1');

const FIN_PROC = 'END $procedure$;';
const IMP = capturar(importacionUp);
const TRA = capturar(transcripcionUp);
const CAT = capturar(catequesisUp);

const importarOriginal = reemplazable(extraer(IMP, 'CREATE PROCEDURE sacramentos.p_importar_partida(', FIN_PROC));
const columnasOriginal = reemplazable(extraer(IMP, 'CREATE FUNCTION sacramentos.f_columnas_importacion(', 'END $$;'));
const transcripcionOriginal = reemplazable(extraer(TRA, 'CREATE PROCEDURE empresa.p_gestion_transcripcion(', FIN_PROC));
const listarOriginal = extraer(TRA, 'CREATE FUNCTION empresa.f_listar_transcripciones()', 'ORDER BY CASE t.estado').concat(" WHEN 'SOLICITADA' THEN 0 WHEN 'EN_PROCESO' THEN 1 WHEN 'SUSPENDIDA' THEN 2 ELSE 3 END, t.fecha_solicitud DESC\n    $$;");
const cursoOriginal = reemplazable(extraer(CAT, 'CREATE PROCEDURE catequesis.p_gestion_curso(', FIN_PROC));
const detalleCursoOriginal = reemplazable(extraer(CAT, 'CREATE FUNCTION catequesis.f_detalle_curso(', 'END $$;'));

const importarNuevo = cambiar(importarOriginal, [[
  `IF v_libro IS NULL THEN
        IF length(v_num_libro) > 20 THEN notificacion := 'El número de libro es demasiado largo'; RETURN; END IF;
        INSERT INTO sacramentos.libros (id_parroquia, tipo, numero, estado, transaccion, id_creado_por)
        VALUES (v_p, i.tipo, v_num_libro, 'ABIERTO', 'CREAR_LIBRO', workflow.f_ctx_usuario()) RETURNING id_libro INTO v_libro;
      END IF;`,
  `IF v_libro IS NULL THEN notificacion := format('El libro %s no existe: créelo primero en Libros', v_num_libro); RETURN; END IF;
      IF i.id_trabajo IS NOT NULL AND NOT EXISTS (SELECT 1 FROM empresa.transcripcion_libros tl WHERE tl.id_trabajo = i.id_trabajo AND tl.id_libro = v_libro) THEN
        notificacion := format('El libro %s no pertenece a este trabajo', v_num_libro); RETURN;
      END IF;`,
]]);

const columnasNuevo = cambiar(columnasOriginal, [[
  `v_n := v_n + 1; orden := v_n; clave := r.c; titulo := r.t; tipo := r.ti; obligatorio := r.o; opciones := NULL; RETURN NEXT;`,
  `v_n := v_n + 1; orden := v_n; clave := r.c; titulo := r.t; tipo := r.ti; obligatorio := r.o; opciones := NULL;
        IF r.c = 'libro' THEN
          tipo := 'LISTA';
          SELECT array_agg(l.numero::text ORDER BY l.numero) INTO opciones FROM sacramentos.libros l
           WHERE l.id_parroquia = workflow.f_ctx_parroquia() AND l.tipo = p_tipo;
        END IF;
        RETURN NEXT;`,
]]);

const transcripcionNueva = cambiar(transcripcionOriginal, [
  [`      u integer;
    BEGIN`, `      u integer;
      v_libros integer[];
    BEGIN`],
  [`IF length(btrim(COALESCE(j ->> 'descripcion', ''))) < 3 THEN notificacion := 'Indique qué libros se transcribirán'; RETURN; END IF;`,
    `SELECT array_agg(DISTINCT x::integer) INTO v_libros FROM jsonb_array_elements_text(COALESCE(j -> 'libros', '[]'::jsonb)) x;
        IF v_libros IS NULL THEN notificacion := 'Elija los libros que se transcribirán'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM unnest(v_libros) n WHERE NOT EXISTS (
             SELECT 1 FROM sacramentos.libros l WHERE l.id_libro = n AND l.id_parroquia = workflow.f_ctx_parroquia() AND l.tipo = v_tipo)) THEN
          notificacion := 'Todos los libros deben ser de este sacramento y de su parroquia'; RETURN;
        END IF;`],
  [`VALUES (workflow.f_ctx_parroquia(), v_tipo, left(btrim(j ->> 'descripcion'), 500), v_estimados,`,
    `VALUES (workflow.f_ctx_parroquia(), v_tipo, left(NULLIF(btrim(j ->> 'descripcion'), ''), 500), v_estimados,`],
  [`RETURNING id_trabajo INTO datoadicional;
        correcto := true; codigoresultado := 200;
        notificacion := format('Solicitud enviada.`, `RETURNING id_trabajo INTO datoadicional;
        INSERT INTO empresa.transcripcion_libros (id_trabajo, id_libro) SELECT datoadicional, n FROM unnest(v_libros) n;
        correcto := true; codigoresultado := 200;
        notificacion := format('Solicitud enviada.`],
]);

const listarNuevo = `${cambiar(listarOriginal, [
  [`parroquia varchar, tipo_nombre varchar, descripcion varchar,`, `parroquia varchar, tipo_nombre varchar, libros jsonb, descripcion varchar,`],
  [`pa.nombre, c.nombre, t.descripcion,`, `pa.nombre, c.nombre,
             COALESCE((SELECT jsonb_agg(jsonb_build_object('id', l.id_libro, 'numero', l.numero) ORDER BY l.numero)
                         FROM empresa.transcripcion_libros tl JOIN sacramentos.libros l ON l.id_libro = tl.id_libro WHERE tl.id_trabajo = t.id_trabajo), '[]'::jsonb),
             t.descripcion,`],
])}`;

const cursoNuevo = cambiar(cursoOriginal, [
  [`      x jsonb;
    BEGIN`, `      x jsonb;
      v_templo integer := NULLIF(j ->> 'id_templo', '')::integer;
      v_lugar text := NULLIF(btrim(j ->> 'lugar'), '');
    BEGIN`],
  [`SELECT * INTO g FROM catequesis.grupos WHERE id_grupo = NULLIF(j ->> 'id_grupo', '')::integer AND id_curso = c.id_curso;
        IF g.id_grupo IS NULL THEN
          INSERT INTO catequesis.grupos (id_curso, nombre, dia_semana, hora, lugar) VALUES (c.id_curso, btrim(j ->> 'nombre'), NULLIF(j ->> 'dia_semana', '')::integer, NULLIF(j ->> 'hora', '')::time, NULLIF(btrim(j ->> 'lugar'), ''))`,
    `IF v_templo IS NOT NULL THEN
          SELECT t.nombre INTO v_lugar FROM parroquia.templos t WHERE t.id_templo = v_templo AND t.id_parroquia = v_p;
          IF NOT FOUND THEN notificacion := 'Elija un templo de la parroquia'; RETURN; END IF;
        END IF;
        SELECT * INTO g FROM catequesis.grupos WHERE id_grupo = NULLIF(j ->> 'id_grupo', '')::integer AND id_curso = c.id_curso;
        IF g.id_grupo IS NULL THEN
          INSERT INTO catequesis.grupos (id_curso, nombre, dia_semana, hora, lugar, id_templo) VALUES (c.id_curso, btrim(j ->> 'nombre'), NULLIF(j ->> 'dia_semana', '')::integer, NULLIF(j ->> 'hora', '')::time, v_lugar, v_templo)`],
  [`hora = NULLIF(j ->> 'hora', '')::time, lugar = NULLIF(btrim(j ->> 'lugar'), '')`, `hora = NULLIF(j ->> 'hora', '')::time, lugar = v_lugar, id_templo = v_templo`],
]);

const detalleCursoNuevo = cambiar(detalleCursoOriginal, [[`'hora', g.hora, 'lugar', g.lugar,`, `'hora', g.hora, 'lugar', g.lugar, 'id_templo', g.id_templo,`]]);

export const up = (pgm) => {
  pgm.sql(`
    CREATE TABLE empresa.transcripcion_libros (
      id_trabajo integer NOT NULL REFERENCES empresa.transcripciones (id_trabajo),
      id_libro integer NOT NULL REFERENCES sacramentos.libros (id_libro),
      PRIMARY KEY (id_trabajo, id_libro)
    );
    REVOKE ALL ON empresa.transcripcion_libros FROM pc_app;
    ALTER TABLE empresa.transcripciones ALTER COLUMN descripcion DROP NOT NULL;
    ALTER TABLE catequesis.grupos ADD COLUMN id_templo integer REFERENCES parroquia.templos (id_templo);
    DROP FUNCTION empresa.f_listar_transcripciones();
  `);
  pgm.sql(listarNuevo);
  pgm.sql(importarNuevo);
  pgm.sql(columnasNuevo);
  pgm.sql(transcripcionNueva);
  pgm.sql(cursoNuevo);
  pgm.sql(detalleCursoNuevo);
};

export const down = (pgm) => {
  pgm.sql('DROP FUNCTION empresa.f_listar_transcripciones();');
  pgm.sql(listarOriginal);
  pgm.sql(importarOriginal);
  pgm.sql(columnasOriginal);
  pgm.sql(transcripcionOriginal);
  pgm.sql(cursoOriginal);
  pgm.sql(detalleCursoOriginal);
  pgm.sql(`
    ALTER TABLE catequesis.grupos DROP COLUMN id_templo;
    UPDATE empresa.transcripciones SET descripcion = '' WHERE descripcion IS NULL;
    ALTER TABLE empresa.transcripciones ALTER COLUMN descripcion SET NOT NULL;
    DROP TABLE empresa.transcripcion_libros;
  `);
};
