// Clasificadores generales: el Superadministrador administra las listas comunes a todas las parroquias.
// - Los valores que usa el sistema por su código (bolivianos, Bautismo, Caja, Efectivo...) quedan sólo para ver
//   (par_clasificador.de_sistema). Se marcan los que usan las funciones de la base y los que usa el código de la aplicación.
// - Las listas de cantidad fija o con datos extra complejos son sólo para ver (edicion = 'SOLO_VER'). Grupos de la Iglesia
//   tiene su propia pantalla.
// - Las listas con datos extra sencillos describen sus campos en par_clasificador_campos: el formulario los muestra y la
//   base los valida.
// - Un interruptor por lista decide si las parroquias le agregan valores propios (configurable_parroquia).
export const shorthands = undefined;

const MIG = '1837000000000';
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;

// Códigos que usa el código de la aplicación (frontend y backend), por lista. Se suman a los que usan las funciones.
const USADOS_EN_APP = {
  TIPO_SEDE: ['PARROQUIA'], TIPO_TEMPLO: ['TEMPLO'], SEXO: ['M'], MONEDA: ['BOB'], PRECISION_FECHA: ['EXACTA', 'ANIO'], TIPO_DOCUMENTO: ['CI_NACIONAL'],
  ROL_GRUPO: ['COORDINADOR', 'MIEMBRO'], APTITUD_MIEMBRO: ['CATEQUESIS'], TIPO_INMUEBLE: ['TEMPLO', 'OTRO'], TITULAR_INMUEBLE: ['PARROQUIA'],
  TIPO_CUENTA: ['CAJA', 'BANCO'], TIPO_CENTRO_COSTO: ['ACTIVIDAD', 'INMUEBLE'], TIPO_DOCUMENTO_INMUEBLE: ['OTRO'], TIPO_AMBIENTE: ['OTRO'],
  TIPO_ACTIVO: ['VEHICULO', 'OTRO'], MEDIO_PAGO: ['EFECTIVO', 'QR', 'TRANSFERENCIA'], CATEGORIA_VIAJE: ['AGENCIA', 'ACTIVIDAD'], CONCEPTO_PAGO_CLERO: ['OTRO'],
  ROL_PARTICIPANTE: ['PADRE', 'MADRE', 'PADRE_ESPOSO', 'MADRE_ESPOSO', 'PADRE_ESPOSA', 'MADRE_ESPOSA'], MOTIVO_RETIRO: ['OTRO'], TIPO_COLABORADOR: ['TRANSCRIPTOR', 'PROFESIONAL'],
  CONCEPTO_PAGO_PERSONAL: ['INDEMNIZACION', 'DESAHUCIO', 'OTRO'], TIPO_GRUPO: ['OTRO'], PARENTESCO: ['MADRE', 'PADRE', 'OTRO'], TIPO_CAMPANA: ['RIFA'], RED_SOCIAL: ['WHATSAPP'],
  OFICIO: ['OTRO'], TIPO_ACTIVIDAD_VIAJE: ['RIFA'], TIPO_TRANSPORTE_VIAJE: ['OTRO'], TIPO_HOSPEDAJE_VIAJE: ['OTRO'], TIPO_GRUPO_IGLESIA: ['MOVIMIENTO', 'OTRO'],
};

// De cantidad fija, con datos extra que no tienen formulario, o con pantalla propia.
const SOLO_VER = ['SEXO', 'PRECISION_FECHA', 'DIA_SEMANA', 'TIPO_CUENTA', 'TIPO_MISA', 'TIPO_SACRAMENTO', 'TIPO_INTENCION', 'CONCEPTO_ARANCEL', 'CONCEPTO_PAGO_PERSONAL',
  'CATEGORIA_VIAJE', 'MOTIVO_RETIRO', 'PALETA_WEB', 'ROL_GRUPO', 'TIPO_GRUPO', 'TIPO_HOSPEDAJE_VIAJE', 'TIPO_INMUEBLE', 'TIPO_SEDE', 'TIPO_VINCULO', 'GRUPO_IGLESIA'];

// grupo, clave, etiqueta, tipo, requerido, orden, ayuda, opciones, único (sólo un valor puede tenerlo en sí)
const CAMPOS = [
  ['MONEDA', 'simbolo', 'Símbolo', 'TEXTO', true, 1, 'Por ejemplo Bs, $us o €', null, false],
  ['MONEDA', 'decimales', 'Decimales', 'ENTERO', true, 2, 'De 0 a 4', null, false],
  ['MEDIO_PAGO', 'requiere_referencia', 'Pide el número de comprobante', 'SI_NO', false, 1, 'Al registrar un pago con este medio', null, false],
  ['PAIS', 'iso', 'Código ISO', 'TEXTO', true, 1, 'Dos letras, por ejemplo PE', null, false],
  ['PAIS', 'nacional', 'Es el país del sistema', 'SI_NO', false, 2, 'Sólo uno: sus destinos se eligen por municipio', null, true],
  ['RED_SOCIAL', 'dominio', 'Dominio', 'TEXTO', true, 1, 'Por ejemplo facebook.com', null, false],
  ['DENOMINACION_EFECTIVO', 'tipo', 'Tipo', 'LISTA', true, 1, null, [{ id: 'BILLETE', nombre: 'Billete' }, { id: 'MONEDA', nombre: 'Moneda' }], false],
  ['DENOMINACION_EFECTIVO', 'valor', 'Valor', 'DECIMAL', true, 2, 'En bolivianos', null, false],
  ['TIPO_DOCUMENTO', 'patron', 'Formato del número', 'PATRON', true, 1, 'Expresión regular, por ejemplo ^[0-9]{4,10}$', null, false],
  ['TIPO_DOCUMENTO', 'mensaje', 'Mensaje si no cumple el formato', 'TEXTO', true, 2, 'Por ejemplo: Sólo dígitos, de 4 a 10', null, false],
  ['TIPO_DOCUMENTO', 'admite_complemento', 'Admite complemento', 'SI_NO', false, 3, null, null, false],
  ['TIPO_DOCUMENTO', 'patron_complemento', 'Formato del complemento', 'PATRON', false, 4, 'Expresión regular', null, false],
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
const GESTION = 'parametricas.p_gestion_clasificador(text,boolean,text,integer,integer)';
const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, parametricas, workflow`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
      INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const NEGAR = `RAISE EXCEPTION 'Operación denegada, no tiene permiso para realizar esta acción' USING ERRCODE = 'P0002';`;
const EMPRESA = `workflow.f_ctx_es_empresa() AND workflow.f_ctx_parroquia() IS NULL AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')`;

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion) VALUES (${q(MIG)}, ${q(GESTION)}, pg_get_functiondef(${q(GESTION)}::regprocedure));

    ALTER TABLE parametricas.par_clasificador
      ADD COLUMN de_sistema boolean NOT NULL DEFAULT false,
      ADD COLUMN edicion varchar(10) NOT NULL DEFAULT 'LIBRE' CHECK (edicion IN ('LIBRE', 'SOLO_VER'));
    UPDATE parametricas.par_clasificador SET edicion = 'SOLO_VER' WHERE id_padre IS NULL AND codigo IN (${SOLO_VER.map(q).join(', ')});

    CREATE TABLE parametricas.par_clasificador_campos (
      grupo varchar(60) NOT NULL,
      clave varchar(60) NOT NULL,
      etiqueta varchar(120) NOT NULL,
      tipo varchar(10) NOT NULL CHECK (tipo IN ('TEXTO', 'ENTERO', 'DECIMAL', 'SI_NO', 'LISTA', 'PATRON')),
      requerido boolean NOT NULL DEFAULT false,
      orden integer NOT NULL DEFAULT 1,
      ayuda varchar(200),
      opciones jsonb,
      unico boolean NOT NULL DEFAULT false,
      PRIMARY KEY (grupo, clave)
    );
    INSERT INTO parametricas.par_clasificador_campos (grupo, clave, etiqueta, tipo, requerido, orden, ayuda, opciones, unico) VALUES
      ${CAMPOS.map(([g, k, e, t, r, o, a, op, u]) => `(${q(g)}, ${q(k)}, ${q(e)}, ${q(t)}, ${r}, ${o}, ${a ? q(a) : 'NULL'}, ${op ? `${q(JSON.stringify(op))}::jsonb` : 'NULL'}, ${u})`).join(',\n      ')};

    -- Valores que usa el código de la aplicación.
    UPDATE parametricas.par_clasificador h SET de_sistema = true
      FROM parametricas.par_clasificador g
     WHERE g.id_clasificador = h.id_padre AND g.id_padre IS NULL AND h.id_parroquia IS NULL
       AND (g.codigo, h.codigo) IN (${Object.entries(USADOS_EN_APP).flatMap(([g, l]) => l.map((c) => `(${q(g)}, ${q(c)})`)).join(', ')});

    -- Valores que usan las funciones de la base por su código.
    DO $marcar$
    DECLARE v_texto text;
    BEGIN
      SELECT string_agg(pg_get_functiondef(p.oid), ' ') INTO v_texto
        FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
       WHERE ns.nspname NOT IN ('pg_catalog', 'information_schema', 'extensiones') AND p.prokind IN ('f', 'p');
      UPDATE parametricas.par_clasificador h SET de_sistema = true
        FROM parametricas.par_clasificador g
       WHERE g.id_clasificador = h.id_padre AND g.id_padre IS NULL AND h.id_parroquia IS NULL
         AND position('''' || h.codigo || '''' IN v_texto) > 0;
    END $marcar$;

    -- Revisa los datos extra de un valor contra los campos de su lista. Devuelve {valor} o {error}.
    CREATE FUNCTION parametricas.f_validar_atributos(p_grupo varchar, p_atributos jsonb, p_id integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      c record;
      v jsonb := '{}'::jsonb;
      x jsonb;
      t text;
    BEGIN
      FOR c IN SELECT * FROM parametricas.par_clasificador_campos WHERE grupo = p_grupo ORDER BY orden LOOP
        x := p_atributos -> c.clave;
        t := btrim(COALESCE(p_atributos ->> c.clave, ''));
        IF c.tipo = 'SI_NO' THEN
          v := v || jsonb_build_object(c.clave, COALESCE(x = 'true'::jsonb, false));
          IF c.unico AND x = 'true'::jsonb AND EXISTS (SELECT 1 FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre
                                                         WHERE g.codigo = p_grupo AND h.estado = 'ACTIVO' AND (h.atributos ->> c.clave)::boolean IS TRUE AND h.id_clasificador IS DISTINCT FROM p_id) THEN
            RETURN jsonb_build_object('error', format('Sólo un valor puede tener «%s»', c.etiqueta));
          END IF;
          CONTINUE;
        END IF;
        IF t = '' THEN
          IF c.requerido THEN RETURN jsonb_build_object('error', format('Complete «%s»', c.etiqueta)); END IF;
          CONTINUE;
        END IF;
        IF length(t) > 200 THEN RETURN jsonb_build_object('error', format('«%s» es demasiado largo', c.etiqueta)); END IF;
        IF c.tipo = 'ENTERO' THEN
          IF t !~ '^[0-9]{1,9}$' THEN RETURN jsonb_build_object('error', format('«%s» debe ser un número entero', c.etiqueta)); END IF;
          v := v || jsonb_build_object(c.clave, t::integer);
        ELSIF c.tipo = 'DECIMAL' THEN
          IF t !~ '^[0-9]{1,9}([.][0-9]{1,2})?$' THEN RETURN jsonb_build_object('error', format('«%s» debe ser un número', c.etiqueta)); END IF;
          v := v || jsonb_build_object(c.clave, t::numeric);
        ELSIF c.tipo = 'LISTA' THEN
          IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(c.opciones) o WHERE o ->> 'id' = t) THEN RETURN jsonb_build_object('error', format('Elija «%s»', c.etiqueta)); END IF;
          v := v || jsonb_build_object(c.clave, t);
        ELSIF c.tipo = 'PATRON' THEN
          BEGIN
            PERFORM '' ~ t;
          EXCEPTION WHEN OTHERS THEN
            RETURN jsonb_build_object('error', format('«%s» no es un formato válido', c.etiqueta));
          END;
          v := v || jsonb_build_object(c.clave, t);
        ELSE
          v := v || jsonb_build_object(c.clave, t);
        END IF;
      END LOOP;
      IF p_grupo = 'MONEDA' AND (v ->> 'decimales')::integer > 4 THEN RETURN jsonb_build_object('error', 'Los decimales van de 0 a 4'); END IF;
      IF p_grupo = 'PAIS' AND v ->> 'iso' !~ '^[A-Za-z]{2}$' THEN RETURN jsonb_build_object('error', 'El código ISO tiene dos letras'); END IF;
      IF p_grupo = 'PAIS' THEN v := v || jsonb_build_object('iso', upper(v ->> 'iso')); END IF;
      RETURN jsonb_build_object('valor', v);
    END $$;

    -- Para la pantalla de la empresa: las listas y, de una, sus valores generales con lo que se puede hacer.
    CREATE FUNCTION parametricas.f_listas_generales() RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    BEGIN
      IF NOT (${EMPRESA}) THEN ${NEGAR} END IF;
      RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.codigo, 'nombre', g.nombre, 'descripcion', format('%s valor(es)', (SELECT count(*) FROM parametricas.par_clasificador h WHERE h.id_padre = g.id_clasificador AND h.id_parroquia IS NULL)))
                                ORDER BY g.nombre), '[]'::jsonb)
                FROM parametricas.par_clasificador g WHERE g.id_padre IS NULL);
    END $$;

    CREATE FUNCTION parametricas.f_lista_general(p_grupo varchar) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE g parametricas.par_clasificador%ROWTYPE;
    BEGIN
      IF NOT (${EMPRESA}) THEN ${NEGAR} END IF;
      SELECT * INTO g FROM parametricas.par_clasificador WHERE codigo = p_grupo AND id_padre IS NULL;
      IF g.id_clasificador IS NULL THEN RAISE EXCEPTION 'No existe esa lista' USING ERRCODE = 'P0002'; END IF;
      RETURN jsonb_build_object('codigo', g.codigo, 'nombre', g.nombre, 'edicion', g.edicion, 'parroquias', g.configurable_parroquia,
        'propios', (SELECT count(*) FROM parametricas.par_clasificador h WHERE h.id_padre = g.id_clasificador AND h.id_parroquia IS NOT NULL),
        'campos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('clave', c.clave, 'etiqueta', c.etiqueta, 'tipo', c.tipo, 'requerido', c.requerido, 'ayuda', c.ayuda, 'opciones', c.opciones) ORDER BY c.orden), '[]'::jsonb)
                     FROM parametricas.par_clasificador_campos c WHERE c.grupo = g.codigo),
        'valores', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', h.id_clasificador, 'codigo', h.codigo, 'nombre', h.nombre, 'descripcion', h.descripcion, 'orden', h.orden,
                       'estado', h.estado, 'de_sistema', h.de_sistema, 'atributos', h.atributos,
                       'editable', NOT h.de_sistema AND g.edicion = 'LIBRE') ORDER BY h.orden, h.nombre), '[]'::jsonb)
                      FROM parametricas.par_clasificador h WHERE h.id_padre = g.id_clasificador AND h.id_parroquia IS NULL));
    END $$;

    CREATE PROCEDURE parametricas.p_valores_propios(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE j jsonb := p_json::jsonb;
    BEGIN
      IF NOT (${EMPRESA}) OR COALESCE(j ->> 'grupo', '') = 'GRUPO_IGLESIA' THEN notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN; END IF;
      UPDATE parametricas.par_clasificador SET configurable_parroquia = COALESCE((j ->> 'permitir')::boolean, false), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE codigo = j ->> 'grupo' AND id_padre IS NULL RETURNING id_clasificador INTO datoadicional;
      IF datoadicional IS NULL THEN notificacion := 'No existe esa lista'; RETURN; END IF;
      correcto := true; codigoresultado := 200;
      notificacion := CASE WHEN (j ->> 'permitir')::boolean THEN 'Las parroquias ya pueden agregar valores propios' ELSE 'Las parroquias ya no agregan valores propios; los que tienen se conservan' END;
    END $procedure$;

    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES (112, 'EMPRESA', 90, 'Clasificadores', '/empresa/clasificadores', 'category', 8);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('EMPRESA_ADMIN', 112);
  `);

  // El procedimiento de siempre respeta los valores del sistema, las listas sólo para ver y valida los datos extra.
  pgm.sql(parche(GESTION, [
    [`      v_codigo varchar;`, `      v_codigo varchar;
      v_cod_grupo varchar;
      v_attr jsonb;`],
    [`      IF v_tr = 'CREAR_CLASIFICADOR' THEN
        SELECT * INTO v_grupo`, `      IF v_fila.de_sistema THEN notificacion := 'Este valor lo usa el sistema: sólo se puede ver'; RETURN; END IF;
      v_cod_grupo := COALESCE((SELECT g.codigo FROM parametricas.par_clasificador g WHERE g.id_clasificador = v_fila.id_padre), j ->> 'grupo');
      IF workflow.f_ctx_es_empresa() AND EXISTS (SELECT 1 FROM parametricas.par_clasificador g WHERE g.codigo = v_cod_grupo AND g.id_padre IS NULL AND g.edicion = 'SOLO_VER') THEN
        notificacion := 'Esta lista sólo se puede ver'; RETURN;
      END IF;
      IF workflow.f_ctx_es_empresa() AND v_tr IN ('CREAR_CLASIFICADOR', 'EDITAR_CLASIFICADOR')
         AND EXISTS (SELECT 1 FROM parametricas.par_clasificador_campos c WHERE c.grupo = v_cod_grupo) THEN
        v_attr := parametricas.f_validar_atributos(v_cod_grupo, COALESCE(j -> 'atributos', '{}'::jsonb), v_fila.id_clasificador);
        IF v_attr ? 'error' THEN notificacion := v_attr ->> 'error'; RETURN; END IF;
      END IF;

      IF v_tr = 'CREAR_CLASIFICADOR' THEN
        SELECT * INTO v_grupo`],
    [`        INSERT INTO parametricas.par_clasificador (id_padre, id_parroquia, codigo, nombre, descripcion, orden, estado, transaccion, id_creado_por)
        VALUES (v_grupo.id_clasificador, v_p, v_codigo, btrim(j ->> 'nombre'), NULLIF(btrim(j ->> 'descripcion'), ''),`,
     `        INSERT INTO parametricas.par_clasificador (id_padre, id_parroquia, codigo, nombre, descripcion, atributos, orden, estado, transaccion, id_creado_por)
        VALUES (v_grupo.id_clasificador, v_p, v_codigo, btrim(j ->> 'nombre'), NULLIF(btrim(j ->> 'descripcion'), ''), COALESCE(v_attr -> 'valor', '{}'::jsonb),`],
    [`               orden = COALESCE(NULLIF(j ->> 'orden', '')::integer, orden), transaccion = v_tr,`,
     `               orden = COALESCE(NULLIF(j ->> 'orden', '')::integer, orden), atributos = CASE WHEN v_attr ? 'valor' THEN v_attr -> 'valor' ELSE atributos END, transaccion = v_tr,`],
  ]));
};

export const down = (pgm) => {
  pgm.sql(`
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu = 112;
    DELETE FROM workflow.wf_menus WHERE nro_menu = 112;
    DROP PROCEDURE parametricas.p_valores_propios(text, boolean, text, integer, integer);
    DROP FUNCTION parametricas.f_lista_general(varchar);
    DROP FUNCTION parametricas.f_listas_generales();
    DO $restaura$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $restaura$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP FUNCTION parametricas.f_validar_atributos(varchar, jsonb, integer);
    DROP TABLE parametricas.par_clasificador_campos;
    ALTER TABLE parametricas.par_clasificador DROP COLUMN de_sistema, DROP COLUMN edicion;
  `);
};
