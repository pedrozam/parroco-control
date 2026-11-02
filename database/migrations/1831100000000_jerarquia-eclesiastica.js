// Ordena el árbol eclesiástico: todo cuelga de una raíz por país y toda fila tiene sede.
//
// Niveles: Jurisdicción de Bolivia > arquidiócesis y jurisdicciones exentas > sufragáneas > vicarías.
// Una vicaría foránea (c. 374 §2) agrupa parroquias dentro de una diócesis. No debe confundirse con un
// vicariato apostólico, que es una jurisdicción completa dependiente de la Santa Sede.
//
// La raíz es la única fila sin padre, y es_raiz lo garantiza: al expandir el sistema a otro país basta
// agregar la raíz de ese país.
//
// alcance_nacional marca las jurisdicciones personales que no se limitan a un territorio, como el
// Obispado Castrense: sus parroquias pueden estar en cualquier municipio, aunque su sede esté en La Paz.
export const shorthands = undefined;

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden)
    SELECT id_clasificador, 'JURISDICCION_NACIONAL', 'Jurisdicción nacional', 0
      FROM parametricas.par_clasificador WHERE codigo = 'TIPO_CIRCUNSCRIPCION' AND id_padre IS NULL;

    ALTER TABLE parametricas.par_eclesiastico
      ADD COLUMN es_raiz boolean NOT NULL DEFAULT false,
      ADD COLUMN alcance_nacional boolean NOT NULL DEFAULT false;

    UPDATE parametricas.par_eclesiastico SET alcance_nacional = true WHERE codigo = 'OBI_CASTRENSE';

    INSERT INTO parametricas.par_eclesiastico (tipo, codigo, nombre, id_territorio_sede, es_raiz, alcance_nacional, transaccion)
    SELECT h.id_clasificador, 'JURISDICCION_BOLIVIA', 'Jurisdicción Eclesiástica de Bolivia',
           (SELECT id_parametro FROM parametricas.par_territorial WHERE id_nivel = 0 AND nombre = 'Bolivia'), true, true, 'CREAR'
      FROM parametricas.par_clasificador h
      JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre AND g.codigo = 'TIPO_CIRCUNSCRIPCION'
     WHERE h.codigo = 'JURISDICCION_NACIONAL';

    UPDATE parametricas.par_eclesiastico
       SET id_padre = (SELECT id_circunscripcion FROM parametricas.par_eclesiastico WHERE codigo = 'JURISDICCION_BOLIVIA')
     WHERE id_padre IS NULL AND NOT es_raiz;

    -- El territorio del SINNA escribe "Potosi" sin tilde. El Vicariato de Pando tiene su sede en
    -- Riberalta, en el departamento de Beni.
    UPDATE parametricas.par_eclesiastico
       SET id_territorio_sede = (SELECT id_parametro FROM parametricas.par_territorial WHERE id_nivel = 1 AND nombre = 'Potosi')
     WHERE codigo = 'DIO_POTOSI';
    UPDATE parametricas.par_eclesiastico
       SET id_territorio_sede = (SELECT id_parametro FROM parametricas.par_territorial WHERE id_nivel = 1 AND nombre = 'Beni')
     WHERE codigo = 'VIC_PANDO';

    -- Una vicaría está en el territorio de su diócesis.
    UPDATE parametricas.par_eclesiastico v SET id_territorio_sede = d.id_territorio_sede
      FROM parametricas.par_eclesiastico d
     WHERE d.id_circunscripcion = v.id_padre AND v.id_territorio_sede IS NULL;

    ALTER TABLE parametricas.par_eclesiastico
      ALTER COLUMN id_territorio_sede SET NOT NULL,
      ADD CONSTRAINT ck_eclesiastico_raiz CHECK ((id_padre IS NULL) = es_raiz);

    CREATE OR REPLACE FUNCTION parametricas.f_buscar_circunscripcion(p_buscar varchar, p_limite integer DEFAULT 20)
    RETURNS TABLE (id integer, nombre varchar, etiqueta text, tipo varchar)
    LANGUAGE sql STABLE AS $$
      SELECT e.id_circunscripcion, e.nombre, e.nombre::text, c.nombre
        FROM parametricas.par_eclesiastico e
        JOIN parametricas.par_clasificador c ON c.id_clasificador = e.tipo
       WHERE e.estado = 'ACTIVO' AND NOT e.es_raiz AND c.codigo <> 'VICARIA'
         AND extensiones.unaccent(lower(e.nombre)) LIKE '%' || extensiones.unaccent(lower(btrim(COALESCE(p_buscar, '')))) || '%'
       ORDER BY e.nombre
       LIMIT p_limite
    $$;

    -- Con diócesis elegida, primero salen los municipios de su sede. Sólo ordena y no filtra: una
    -- diócesis puede abarcar más de un departamento. Con alcance nacional no se prioriza ninguno.
    DROP FUNCTION parametricas.f_buscar_territorio(varchar, integer);
    CREATE FUNCTION parametricas.f_buscar_territorio(p_buscar varchar, p_limite integer DEFAULT 20, p_id_circunscripcion integer DEFAULT NULL)
    RETURNS TABLE (id integer, nombre varchar, etiqueta text, provincia varchar, departamento varchar)
    LANGUAGE sql STABLE AS $$
      SELECT m.id_parametro, m.nombre, m.nombre || ' — ' || d.nombre, p.nombre, d.nombre
        FROM parametricas.par_territorial m
        JOIN parametricas.par_territorial p ON p.id_parametro = m.id_parametro_padre
        JOIN parametricas.par_territorial d ON d.id_parametro = p.id_parametro_padre
        LEFT JOIN parametricas.par_eclesiastico e ON e.id_circunscripcion = p_id_circunscripcion AND NOT e.alcance_nacional
       WHERE m.id_nivel = 3 AND m.estado = 'ACTIVO'
         AND extensiones.unaccent(lower(m.nombre || ' ' || p.nombre || ' ' || d.nombre))
             LIKE '%' || extensiones.unaccent(lower(btrim(COALESCE(p_buscar, '')))) || '%'
       ORDER BY (d.id_parametro IS NOT DISTINCT FROM e.id_territorio_sede) DESC, d.orden, m.nombre
       LIMIT p_limite
    $$;

    -- La parroquia guarda su vicaría; cuando viene del directorio se toma de la sede.
    ALTER TABLE parroquia.parroquias ADD COLUMN id_vicaria integer REFERENCES parametricas.par_eclesiastico (id_circunscripcion);
    UPDATE parroquia.parroquias pa SET id_vicaria = s.id_vicaria
      FROM parametricas.par_sedes s WHERE s.id_sede = pa.id_sede AND s.id_circunscripcion = pa.id_circunscripcion;

    CREATE FUNCTION parroquia.f_validar_vicaria() RETURNS trigger
    LANGUAGE plpgsql AS $$
    BEGIN
      IF TG_OP = 'UPDATE' AND NEW.id_circunscripcion IS DISTINCT FROM OLD.id_circunscripcion THEN
        NEW.id_vicaria := NULL;
      END IF;
      IF NEW.id_vicaria IS NULL THEN
        SELECT s.id_vicaria INTO NEW.id_vicaria FROM parametricas.par_sedes s
         WHERE s.id_sede = NEW.id_sede AND s.id_circunscripcion = NEW.id_circunscripcion;
      END IF;
      IF NEW.id_vicaria IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM parametricas.par_eclesiastico v
          JOIN parametricas.par_clasificador c ON c.id_clasificador = v.tipo AND c.codigo = 'VICARIA'
         WHERE v.id_circunscripcion = NEW.id_vicaria AND v.id_padre = NEW.id_circunscripcion) THEN
        RAISE EXCEPTION 'La vicaría no pertenece a la diócesis de la parroquia';
      END IF;
      RETURN NEW;
    END $$;

    CREATE TRIGGER tg_validar_vicaria BEFORE INSERT OR UPDATE ON parroquia.parroquias
      FOR EACH ROW EXECUTE FUNCTION parroquia.f_validar_vicaria();
  `);
};

export const down = (pgm) => {
  pgm.sql(String.raw`
    DROP TRIGGER tg_validar_vicaria ON parroquia.parroquias;
    DROP FUNCTION parroquia.f_validar_vicaria();
    ALTER TABLE parroquia.parroquias DROP COLUMN id_vicaria;

    DROP FUNCTION parametricas.f_buscar_territorio(varchar, integer, integer);
    CREATE FUNCTION parametricas.f_buscar_territorio(p_buscar varchar, p_limite integer DEFAULT 20)
    RETURNS TABLE (id integer, nombre varchar, etiqueta text, provincia varchar, departamento varchar)
    LANGUAGE sql STABLE AS $$
      SELECT m.id_parametro, m.nombre, m.nombre || ' — ' || d.nombre, p.nombre, d.nombre
        FROM parametricas.par_territorial m
        JOIN parametricas.par_territorial p ON p.id_parametro = m.id_parametro_padre
        JOIN parametricas.par_territorial d ON d.id_parametro = p.id_parametro_padre
       WHERE m.id_nivel = 3 AND m.estado = 'ACTIVO'
         AND extensiones.unaccent(lower(m.nombre || ' ' || p.nombre || ' ' || d.nombre))
             LIKE '%' || extensiones.unaccent(lower(btrim(COALESCE(p_buscar, '')))) || '%'
       ORDER BY d.orden, m.nombre
       LIMIT p_limite
    $$;

    CREATE OR REPLACE FUNCTION parametricas.f_buscar_circunscripcion(p_buscar varchar, p_limite integer DEFAULT 20)
    RETURNS TABLE (id integer, nombre varchar, etiqueta text, tipo varchar)
    LANGUAGE sql STABLE AS $$
      SELECT e.id_circunscripcion, e.nombre, e.nombre::text, c.nombre
        FROM parametricas.par_eclesiastico e
        JOIN parametricas.par_clasificador c ON c.id_clasificador = e.tipo
       WHERE e.estado = 'ACTIVO' AND c.codigo <> 'VICARIA'
         AND extensiones.unaccent(lower(e.nombre)) LIKE '%' || extensiones.unaccent(lower(btrim(COALESCE(p_buscar, '')))) || '%'
       ORDER BY e.nombre
       LIMIT p_limite
    $$;

    ALTER TABLE parametricas.par_eclesiastico
      DROP CONSTRAINT ck_eclesiastico_raiz,
      ALTER COLUMN id_territorio_sede DROP NOT NULL;

    UPDATE parametricas.par_eclesiastico v SET id_territorio_sede = NULL
      FROM parametricas.par_clasificador c WHERE c.id_clasificador = v.tipo AND c.codigo = 'VICARIA';
    UPDATE parametricas.par_eclesiastico SET id_territorio_sede = NULL WHERE codigo = 'DIO_POTOSI';
    UPDATE parametricas.par_eclesiastico
       SET id_territorio_sede = (SELECT id_parametro FROM parametricas.par_territorial WHERE id_nivel = 1 AND nombre = 'Pando')
     WHERE codigo = 'VIC_PANDO';

    UPDATE parametricas.par_eclesiastico SET id_padre = NULL
     WHERE id_padre = (SELECT id_circunscripcion FROM parametricas.par_eclesiastico WHERE codigo = 'JURISDICCION_BOLIVIA');
    DELETE FROM parametricas.par_eclesiastico WHERE codigo = 'JURISDICCION_BOLIVIA';
    ALTER TABLE parametricas.par_eclesiastico DROP COLUMN es_raiz, DROP COLUMN alcance_nacional;
    DELETE FROM parametricas.par_clasificador WHERE codigo = 'JURISDICCION_NACIONAL';
  `);
};
