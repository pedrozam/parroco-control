// Base inicial de artículos de ayuda (2026-12-04): carga publicados los artículos de database/contenido/articulos-ayuda.js,
// para el Centro de ayuda público (los marcados como públicos) y para Ayuda y soporte dentro del sistema, agrupados por
// módulo para que cada pantalla ofrezca los suyos. Un artículo cuyo título ya existe (sin importar acentos ni
// mayúsculas) no se carga: en producción respeta lo que soporte ya escribió. Soporte los edita o archiva después.
import { ARTICULOS } from '../contenido/articulos-ayuda.js';

export const shorthands = undefined;

const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const arr = (xs) => `ARRAY[${xs.map(q).join(', ')}]::varchar[]`;

const validar = () => {
  const vistos = new Set();
  for (const a of ARTICULOS) {
    const err = (m) => { throw new Error(`Artículo «${a.t}»: ${m}`); };
    if (a.t.trim().length < 5 || a.t.trim().length > 160) err('el título debe tener de 5 a 160 caracteres');
    if (a.r.trim().length < 10 || a.r.trim().length > 300) err(`el resumen debe tener de 10 a 300 caracteres (tiene ${a.r.trim().length})`);
    if (a.c.trim().length < 20 || a.c.trim().length > 20000) err('el contenido debe tener de 20 a 20.000 caracteres');
    if (!a.m.length) err('falta el módulo');
    if (a.pub && a.perf.length) err('un artículo público no lleva perfiles');
    const k = a.t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    if (vistos.has(k)) err('título repetido');
    vistos.add(k);
  }
};

export const up = (pgm) => {
  validar();
  const filas = ARTICULOS.map((a, i) => `(${i + 1}, ${q(a.t.trim())}, ${q(a.r.trim())}, ${q(a.c.trim())}, ${arr(a.m)}, ${a.pub}, ${arr(a.perf)})`).join(',\n      ');
  pgm.sql(String.raw`
    CREATE TEMP TABLE tmp_articulos (orden integer, titulo text, resumen text, contenido text, modulos varchar[], publico boolean, perfiles varchar[]) ON COMMIT DROP;
    INSERT INTO tmp_articulos VALUES
      ${filas};

    DO $valida$
    DECLARE v text;
    BEGIN
      SELECT string_agg(DISTINCT m, ', ') INTO v FROM tmp_articulos, unnest(modulos) m
       WHERE m NOT IN (SELECT c.codigo FROM parametricas.par_clasificador c JOIN parametricas.par_clasificador p ON p.id_clasificador = c.id_padre
                        WHERE p.codigo = 'MODULO_AYUDA' AND p.id_padre IS NULL);
      IF v IS NOT NULL THEN RAISE EXCEPTION 'Módulos de ayuda que no existen: %', v; END IF;
      SELECT string_agg(DISTINCT x, ', ') INTO v FROM tmp_articulos, unnest(perfiles) x WHERE x NOT IN (SELECT perfil FROM workflow.wf_perfiles);
      IF v IS NOT NULL THEN RAISE EXCEPTION 'Perfiles que no existen: %', v; END IF;
    END $valida$;

    INSERT INTO empresa.ayuda_articulos (titulo, resumen, contenido, modulos, publico, perfiles, estado, fecha_publicado)
    SELECT t.titulo, t.resumen, t.contenido,
           (SELECT array_agg(c.id_clasificador ORDER BY c.orden) FROM parametricas.par_clasificador c
              JOIN parametricas.par_clasificador p ON p.id_clasificador = c.id_padre
             WHERE p.codigo = 'MODULO_AYUDA' AND p.id_padre IS NULL AND c.codigo = ANY (t.modulos)),
           t.publico, CASE WHEN t.publico THEN '{}' ELSE t.perfiles END, 'PUBLICADO', now()
      FROM tmp_articulos t
     WHERE NOT EXISTS (SELECT 1 FROM empresa.ayuda_articulos a WHERE empresa.f_normalizar(a.titulo) = empresa.f_normalizar(t.titulo))
     ORDER BY t.orden;
  `);
};

// Quita sólo los que cargó esta migración (sin autor) y que ningún ticket cita; los votos se van con ellos.
export const down = (pgm) => {
  pgm.sql(String.raw`
    DELETE FROM empresa.ayuda_articulos a
     WHERE a.id_creado_por IS NULL AND a.titulo IN (${ARTICULOS.map((x) => q(x.t.trim())).join(', ')})
       AND NOT EXISTS (SELECT 1 FROM empresa.ticket_mensajes m WHERE m.id_articulo = a.id_articulo);
  `);
};
