// Carta aval institucional y repositorio de manuales y documentos.
//
// Carta aval: segundo documento, opcional, que la empresa genera para las parroquias que elige (las que forman parte de
// la implementación del proyecto de grado). Sale de una plantilla editable con variables y queda guardada con los datos
// del día en que se genera. El párroco la firma, la empresa sube el escaneo y la parroquia lo consulta desde su
// suscripción, donde además ve el aviso (también editable) de que es parte del proyecto.
//
// Manuales y documentos: la empresa sube PDF y elige para qué perfiles son. Cada usuario ve los de todos sus perfiles;
// el titular (párroco o responsable del movimiento) ve además los de todos los perfiles operativos de su tipo de
// entidad, y la administración de la empresa ve todos. Se muestran en Ayuda › Manuales y documentos.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, parroquia, workflow, parametricas`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
      INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const AUD = `id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz`;
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;
const config = (clave, defecto) => `COALESCE((SELECT NULLIF(valor, '')::integer FROM parametricas.par_configuracion WHERE clave = '${clave}'), ${defecto})`;

const E = 'EMPRESA_ADMIN';
const TABLAS = {
  CARTAS_AVAL: ['cartas_aval', 'Cartas aval institucionales de las parroquias', [['INICIAL', 'Inicio del registro', 'neutro'], ['GENERADA', 'Por firmar', 'alerta'], ['FIRMADA', 'Firmada', 'exito'], ['ANULADA', 'Anulada', 'peligro']], [
    ['GENERAR_CARTA_AVAL', 'Generar carta aval', 'verified', [['INICIAL', 'GENERADA']], [E]],
    ['SUBIR_AVAL_FIRMADO', 'Subir carta firmada', 'upload_file', [['GENERADA', 'FIRMADA'], ['FIRMADA', 'FIRMADA']], [E]],
    ['ANULAR_CARTA_AVAL', 'Anular', 'block', [['GENERADA', 'ANULADA'], ['FIRMADA', 'ANULADA']], [E]],
  ]],
};

const flujo = () => Object.entries(TABLAS).map(([tabla, [nombre, desc, estados, trs]]) => `
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES (${q(tabla)}, 'EMPRESA', 'empresa', ${q(nombre)}, ${q(desc)});
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ${estados.map(([e, d, t], i) => `(${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i})`).join(', ')};
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ${trs.map(([t, d, i], k) => `(${q(tabla)}, ${q(t)}, ${q(d)}, ${q(i)}, ${k + 1})`).join(', ')};
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ${trs.flatMap(([t, , , pasos]) => pasos.map(([a, b]) => `(${q(tabla)}, ${q(a)}, ${q(t)}, ${q(b)})`)).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ${trs.flatMap(([t, , , , roles]) => roles.map((r) => `(${q(r)}, ${q(tabla)}, ${q(t)})`)).join(', ')};`).join('\n');

// Marcas del texto: una línea en blanco separa bloques; «> » centra el bloque, «>> » lo alinea a la derecha, «- » es una
// viñeta y **texto** va en negrita. Dentro de un bloque cada salto de línea se respeta.
const PLANTILLA = `>> La Paz, {{fecha}}

Señor:
**Ing. Jesús Rocha Vera**
**DIRECTOR DE LA CARRERA DE INGENIERÍA DE SISTEMAS**
**UNIVERSIDAD SALESIANA DE BOLIVIA**
Presente. -

>> **Ref.: CARTA AVAL INSTITUCIONAL DEL PROYECTO DE GRADO**

Distinguido Director:

El suscrito, Pbro. {{parroco}}, en mi calidad de párroco de la **{{parroquia}}**, perteneciente a la {{vicaria}} de la {{diocesis}}, tengo a bien informar a su autoridad que el señor **Pedro Zambrana Rivera**, con R. U. 16674, estudiante de la Carrera de Ingeniería de Sistemas de la Universidad Salesiana de Bolivia, desarrolló e implementó en esta parroquia su proyecto de grado titulado:

> **“DESARROLLO DE UNA PLATAFORMA WEB PARA LA AUTOMATIZACIÓN DE PROCESOS ADMINISTRATIVOS Y DE GESTIÓN EN LAS PARROQUIAS CATÓLICAS DEL DEPARTAMENTO DE LA PAZ”**
**CASO: PARROQUIAS NUESTRA SEÑORA DE COPACABANA, EL SALVADOR Y SAGRADA FAMILIA**

Al respecto, la parroquia hace constar que:

- El postulante relevó información sobre la gestión administrativa y sacramental de la parroquia, mediante entrevista y revisión de los procesos de la oficina parroquial.

- La plataforma fue presentada e implementada en la parroquia, y el personal recibió la capacitación necesaria para su uso.

- El sistema responde a necesidades reales de la gestión parroquial, entre ellas el registro de feligreses, la atención de sacramentos desde la solicitud hasta la partida y el certificado, las Misas e intenciones, y la contabilidad parroquial.

- El trabajo se realizó con reserva de los datos personales de los fieles, y los libros parroquiales físicos se mantienen como registro oficial.

Por lo expuesto, la parroquia otorga su **AVAL** y conformidad al proyecto de grado del señor Pedro Zambrana Rivera, para que pueda continuar con los trámites de pre-defensa y defensa correspondientes.

Se extiende la presente a solicitud del interesado, para los fines académicos que le convengan.

Atentamente,`;

const AVISO = 'La {{parroquia}} forma parte de la implementación del proyecto de grado de Pedro Zambrana Rivera, estudiante de la Carrera de Ingeniería de Sistemas de la Universidad Salesiana de Bolivia. Para ese fin la empresa preparó una carta aval institucional que firma el párroco; cuando se suba escaneada, podrá consultarla aquí.';

const VARIABLES = ['parroco', 'parroquia', 'direccion', 'vicaria', 'diocesis', 'fecha', 'empresa'];

// codigo, nombre, descripcion, orden
const CATEGORIAS = [
  ['MANUAL_USUARIO', 'Manuales de usuario', 'Paso a paso de cada perfil', 1],
  ['MANUAL_ADMINISTRACION', 'Manuales de administración', 'Administración del servicio por la empresa', 2],
  ['MANUAL_TECNICO', 'Manuales técnicos', 'Instalación, despliegue y mantenimiento', 3],
  ['TALLER_GRADO', 'Taller de Grado', 'Documento final y anexos del proyecto de grado', 4],
  ['OTRO', 'Otros documentos', 'Guías, formatos y documentos de apoyo', 5],
];

const CONFIG = [
  ['DOCUMENTO_MAX_MB', '50', 'Tamaño máximo de cada manual o documento en PDF, en MB (el nginx acepta hasta 60)', 'ENTERO'],
];

const DOC = `jsonb_build_object('id', d.id_documento, 'categoria', d.categoria, 'categoria_nombre', c.nombre, 'titulo', d.titulo, 'descripcion', d.descripcion,
                                 'version', d.version, 'tamano', d.tamano, 'fecha', COALESCE(d.fecha_archivo, d.fecha_creado),
                                 'perfiles', (SELECT COALESCE(jsonb_agg(jsonb_build_object('perfil', p.perfil, 'descripcion', p.descripcion) ORDER BY p.orden), '[]'::jsonb)
                                                FROM empresa.documentos_perfiles dp JOIN workflow.wf_perfiles p ON p.perfil = dp.perfil WHERE dp.id_documento = d.id_documento)`;

const TEXTO_AVAL = `
    CREATE FUNCTION empresa.f_texto_aval(p_parroquia integer, p_texto text) RETURNS text
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_meses text[] := ARRAY['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
      v text := p_texto;
      x record;
    BEGIN
      FOR x IN
        SELECT t.clave, t.valor FROM parroquia.parroquias p
          LEFT JOIN empresa.suscripciones s ON s.id_suscripcion = p.id_suscripcion
          LEFT JOIN workflow.wf_usuario u ON u.id_usuario = s.id_titular
          LEFT JOIN parametricas.par_eclesiastico vi ON vi.id_circunscripcion = p.id_vicaria
          LEFT JOIN parametricas.par_eclesiastico di ON di.id_circunscripcion = p.id_circunscripcion
          CROSS JOIN LATERAL (VALUES
            ('parroco', u.nombres || ' ' || u.apellidos), ('parroquia', p.nombre), ('direccion', NULLIF(btrim(p.direccion), '')),
            ('vicaria', vi.nombre), ('diocesis', di.nombre), ('empresa', empresa.f_config_texto('EMPRESA_RAZON_SOCIAL')),
            ('fecha', format('%s de %s de %s', extract(day FROM current_date), v_meses[extract(month FROM current_date)], extract(year FROM current_date)))) AS t(clave, valor)
         WHERE p.id_parroquia = p_parroquia
      LOOP
        v := replace(v, '{{' || x.clave || '}}', COALESCE(x.valor, '________'));
      END LOOP;
      RETURN v;
    END $$;`;

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ${CONFIG.map(([c, v, d, t]) => `(${q(c)}, ${q(v)}, ${q(d)}, true, ${q(t)}, 'SISTEMA')`).join(',\n      ')};

    -- ---------------------------------------------------------------- carta aval
    CREATE TABLE empresa.carta_aval_plantilla (
      id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      titulo varchar(160) NOT NULL,
      texto text NOT NULL,
      aviso varchar(1000) NOT NULL,
      ${AUD}
    );
    COMMENT ON TABLE empresa.carta_aval_plantilla IS 'Texto de la carta aval institucional y del aviso que ve la parroquia en su suscripción';

    CREATE TABLE empresa.cartas_aval (
      id_carta_aval integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      titulo varchar(160) NOT NULL,
      texto text NOT NULL,
      aviso varchar(1000) NOT NULL,
      parroco varchar(200),
      membrete jsonb NOT NULL DEFAULT '{}'::jsonb,
      firmado_archivo varchar(80),
      firmado_tipo varchar(40),
      fecha_firmado timestamptz,
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    COMMENT ON TABLE empresa.cartas_aval IS 'Carta aval de cada parroquia, con el texto del día en que se generó y el escaneo firmado';
    CREATE UNIQUE INDEX ux_cartas_aval_vigente ON empresa.cartas_aval (id_parroquia) WHERE estado <> 'ANULADA';
    REVOKE ALL ON empresa.carta_aval_plantilla, empresa.cartas_aval FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON empresa.cartas_aval FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_carta_aval');

    INSERT INTO empresa.carta_aval_plantilla (titulo, texto, aviso) VALUES ('Carta aval institucional del proyecto de grado', ${q(PLANTILLA)}, ${q(AVISO)});

    ${TEXTO_AVAL}

    -- Datos de una carta para el PDF: membrete, texto, firma y escaneo. La parroquia sólo la ve si es suya.
    CREATE FUNCTION empresa.f_carta_aval(p_id integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('id', k.id_carta_aval, 'titulo', k.titulo, 'texto', k.texto, 'parroco', k.parroco, 'membrete', k.membrete,
                                'firmado_archivo', k.firmado_archivo, 'firmado_tipo', k.firmado_tipo)
        FROM empresa.cartas_aval k JOIN parroquia.parroquias p ON p.id_parroquia = k.id_parroquia
       WHERE k.id_carta_aval = p_id AND empresa.f_ve_suscripcion(p.id_suscripcion)
    $$;

    -- Lo que se muestra en la suscripción: el aviso y la carta de cada parroquia. La empresa ve además las parroquias sin
    -- carta y lo que puede hacer; la parroquia sólo ve las cartas generadas.
    CREATE FUNCTION empresa.f_cartas_aval_suscripcion(p_susc integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN empresa.f_ve_suscripcion(p_susc) THEN jsonb_build_object(
        'empresa', workflow.f_ctx_es_empresa(),
        'parroquias', COALESCE(jsonb_agg(x.fila ORDER BY x.nombre) FILTER (WHERE workflow.f_ctx_es_empresa() OR x.tiene), '[]'::jsonb)) END
        FROM (
          SELECT p.nombre, k.id_carta_aval IS NOT NULL AS tiene,
                 jsonb_build_object('id_parroquia', p.id_parroquia, 'parroquia', p.nombre,
                   'puede_generar', k.id_carta_aval IS NULL AND workflow.f_ctx_es_empresa()
                                    AND workflow.f_obtener_siguiente_estado('INICIAL', 'GENERAR_CARTA_AVAL', 'CARTAS_AVAL') IS NOT NULL,
                   'carta', CASE WHEN k.id_carta_aval IS NOT NULL THEN jsonb_build_object(
                     'id', k.id_carta_aval, 'aviso', k.aviso, 'fecha', k.fecha_creado, 'fecha_firmado', k.fecha_firmado, 'tiene_firmado', k.firmado_archivo IS NOT NULL,
                     'estado', k.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
                     'acciones', CASE WHEN workflow.f_ctx_es_empresa()
                                      THEN (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CARTAS_AVAL', k.estado) a)
                                      ELSE '[]'::jsonb END) END) AS fila
            FROM parroquia.parroquias p
            LEFT JOIN empresa.cartas_aval k ON k.id_parroquia = p.id_parroquia AND k.estado <> 'ANULADA'
            LEFT JOIN workflow.wf_estados e ON e.tabla = 'CARTAS_AVAL' AND e.estado = k.estado
           WHERE p.id_suscripcion = p_susc AND p.tipo = 'PARROQUIA') x
    $$;

    -- Administración: la plantilla, sus variables y todas las cartas.
    CREATE FUNCTION empresa.f_cartas_aval_admin() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN') THEN jsonb_build_object(
        'plantilla', (SELECT jsonb_build_object('titulo', t.titulo, 'texto', t.texto, 'aviso', t.aviso, 'fecha', COALESCE(t.fecha_modificado, t.fecha_creado)) FROM empresa.carta_aval_plantilla t),
        'variables', to_jsonb(ARRAY[${VARIABLES.map(q).join(', ')}]),
        'cartas', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', k.id_carta_aval, 'id_suscripcion', p.id_suscripcion, 'parroquia', p.nombre, 'parroco', k.parroco,
                                     'fecha', k.fecha_creado, 'fecha_firmado', k.fecha_firmado, 'tiene_firmado', k.firmado_archivo IS NOT NULL, 'motivo', k.motivo,
                                     'estado', k.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
                                     'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CARTAS_AVAL', k.estado) a))
                                     ORDER BY k.fecha_creado DESC), '[]'::jsonb)
                     FROM empresa.cartas_aval k JOIN parroquia.parroquias p ON p.id_parroquia = k.id_parroquia
                     JOIN workflow.wf_estados e ON e.tabla = 'CARTAS_AVAL' AND e.estado = k.estado)) END
    $$;

    -- Plantilla: sólo la administración la cambia. Las cartas ya generadas conservan su texto.
    CREATE PROCEDURE empresa.p_gestion_carta_aval_plantilla(${SALIDA})
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_titulo text := btrim(COALESCE(j ->> 'titulo', ''));
      v_texto text := btrim(COALESCE(j ->> 'texto', ''));
      v_aviso text := btrim(COALESCE(j ->> 'aviso', ''));
    BEGIN
      IF NOT (workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')) OR j ->> 'transaccion' IS DISTINCT FROM 'EDITAR_PLANTILLA_AVAL' THEN ${DENEGADO} END IF;
      IF length(v_titulo) NOT BETWEEN 5 AND 160 THEN notificacion := 'Indique el título (de 5 a 160 caracteres)'; RETURN; END IF;
      IF length(v_texto) NOT BETWEEN 50 AND 20000 THEN notificacion := 'El texto debe tener entre 50 y 20.000 caracteres'; RETURN; END IF;
      IF length(v_aviso) NOT BETWEEN 20 AND 1000 THEN notificacion := 'El aviso debe tener entre 20 y 1.000 caracteres'; RETURN; END IF;
      IF EXISTS (SELECT 1 FROM regexp_matches(v_texto || ' ' || v_aviso, '\\{\\{([a-z_]+)\\}\\}', 'g') m WHERE m[1] <> ALL (ARRAY[${VARIABLES.map(q).join(', ')}])) THEN
        notificacion := 'El texto o el aviso usan una variable que no existe'; RETURN;
      END IF;
      UPDATE empresa.carta_aval_plantilla SET titulo = v_titulo, texto = v_texto, aviso = v_aviso, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now();
      datoadicional := 1; correcto := true; codigoresultado := 200; notificacion := 'Plantilla guardada. Las cartas ya generadas no cambian';
    END $procedure$;

    CREATE PROCEDURE empresa.p_gestion_carta_aval(${SALIDA})
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      k empresa.cartas_aval%ROWTYPE;
      t empresa.carta_aval_plantilla%ROWTYPE;
      p parroquia.parroquias%ROWTYPE;
      v_sig varchar;
    BEGIN
      IF NOT (workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')) THEN ${DENEGADO} END IF;
      SELECT * INTO k FROM empresa.cartas_aval WHERE id_carta_aval = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(k.estado, 'INICIAL'), v_tr, 'CARTAS_AVAL');
      IF v_sig IS NULL OR (k.id_carta_aval IS NULL AND v_tr <> 'GENERAR_CARTA_AVAL') THEN ${DENEGADO} END IF;

      IF v_tr = 'GENERAR_CARTA_AVAL' THEN
        SELECT * INTO p FROM parroquia.parroquias WHERE id_parroquia = NULLIF(j ->> 'id_parroquia', '')::integer;
        IF p.id_parroquia IS NULL OR p.tipo <> 'PARROQUIA' THEN notificacion := 'Elija una parroquia'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM empresa.cartas_aval WHERE id_parroquia = p.id_parroquia AND estado <> 'ANULADA') THEN
          notificacion := 'Esa parroquia ya tiene su carta aval. Anúlela si necesita generar otra'; RETURN;
        END IF;
        SELECT * INTO t FROM empresa.carta_aval_plantilla;
        INSERT INTO empresa.cartas_aval (id_parroquia, titulo, texto, aviso, parroco, membrete, estado, transaccion, id_creado_por)
        SELECT p.id_parroquia, t.titulo, empresa.f_texto_aval(p.id_parroquia, t.texto), empresa.f_texto_aval(p.id_parroquia, t.aviso),
               (SELECT u.nombres || ' ' || u.apellidos FROM empresa.suscripciones s JOIN workflow.wf_usuario u ON u.id_usuario = s.id_titular WHERE s.id_suscripcion = p.id_suscripcion),
               jsonb_build_object('parroquia', p.nombre, 'direccion', NULLIF(btrim(p.direccion), ''), 'telefono', NULLIF(btrim(p.telefono), ''),
                                  'vicaria', (SELECT nombre FROM parametricas.par_eclesiastico WHERE id_circunscripcion = p.id_vicaria),
                                  'diocesis', (SELECT nombre FROM parametricas.par_eclesiastico WHERE id_circunscripcion = p.id_circunscripcion)),
               v_sig, v_tr, workflow.f_ctx_usuario()
        RETURNING id_carta_aval INTO datoadicional;
        correcto := true; codigoresultado := 201; notificacion := 'Carta aval generada: imprímala para que la firme el párroco y suba el escaneo'; RETURN;
      END IF;

      IF v_tr = 'SUBIR_AVAL_FIRMADO' THEN
        IF COALESCE(j ->> 'firmado_archivo', '') !~ '^[0-9a-f-]{36}[.](pdf|jpg|png)$' THEN notificacion := 'Suba la carta firmada'; RETURN; END IF;
        UPDATE empresa.cartas_aval SET firmado_archivo = j ->> 'firmado_archivo', firmado_tipo = left(j ->> 'firmado_tipo', 40), fecha_firmado = now(), estado = v_sig, transaccion = v_tr,
               id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_carta_aval = k.id_carta_aval;
        datoadicional := k.id_carta_aval; correcto := true; codigoresultado := 200;
        notificacion := CASE WHEN k.firmado_archivo IS NULL THEN 'Carta firmada recibida: la parroquia ya puede consultarla' ELSE 'Escaneo reemplazado' END; RETURN;
      END IF;

      IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
      UPDATE empresa.cartas_aval SET estado = v_sig, transaccion = v_tr, motivo = left(btrim(j ->> 'motivo'), 300), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_carta_aval = k.id_carta_aval;
      datoadicional := k.id_carta_aval; correcto := true; codigoresultado := 200; notificacion := 'Carta anulada: la parroquia deja de ver el aviso hasta que genere otra';
    END $procedure$;

    -- Escaneo anterior de una carta, para borrarlo del disco cuando se reemplaza.
    CREATE FUNCTION empresa.f_firmado_aval_anterior(p_id integer) RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT firmado_archivo::text FROM empresa.cartas_aval
       WHERE id_carta_aval = p_id AND workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')
    $$;

    ${flujo()}

    -- ---------------------------------------------------------------- manuales y documentos
    CREATE TABLE empresa.categorias_documento (
      codigo varchar(30) PRIMARY KEY,
      nombre varchar(80) NOT NULL,
      descripcion varchar(200) NOT NULL,
      orden integer NOT NULL DEFAULT 0
    );
    COMMENT ON TABLE empresa.categorias_documento IS 'Grupos en que se muestran los manuales y documentos';
    INSERT INTO empresa.categorias_documento (codigo, nombre, descripcion, orden) VALUES
      ${CATEGORIAS.map(([c, n, d, o]) => `(${q(c)}, ${q(n)}, ${q(d)}, ${o})`).join(',\n      ')};

    CREATE TABLE empresa.documentos (
      id_documento integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      categoria varchar(30) NOT NULL REFERENCES empresa.categorias_documento (codigo),
      titulo varchar(160) NOT NULL,
      descripcion varchar(500),
      version varchar(40),
      archivo varchar(80) NOT NULL CHECK (archivo ~ '^[0-9a-f-]{36}[.]pdf$'),
      tamano bigint NOT NULL CHECK (tamano > 0),
      fecha_archivo timestamptz,
      orden integer NOT NULL DEFAULT 0,
      visible boolean NOT NULL DEFAULT true,
      ${AUD}
    );
    COMMENT ON TABLE empresa.documentos IS 'Manuales y documentos en PDF que la empresa publica para los perfiles que elige';
    CREATE TABLE empresa.documentos_perfiles (
      id_documento integer NOT NULL REFERENCES empresa.documentos (id_documento) ON DELETE CASCADE,
      perfil varchar(50) NOT NULL REFERENCES workflow.wf_perfiles (perfil),
      PRIMARY KEY (id_documento, perfil)
    );
    REVOKE ALL ON empresa.categorias_documento, empresa.documentos, empresa.documentos_perfiles FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON empresa.documentos FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_documento');

    -- Perfiles cuyos documentos ve el usuario: los suyos y, si es titular de una entidad, todos los perfiles operativos
    -- de ese tipo de entidad (el párroco ve los de la parroquia; el responsable, los del movimiento).
    CREATE FUNCTION empresa.f_perfiles_documentos(p_usuario integer) RETURNS SETOF varchar
    LANGUAGE sql STABLE ${DEFINER} AS $$
      WITH mios AS (
        SELECT DISTINCT p.perfil, p.es_titular, p.entidad, p.ambito FROM workflow.wf_perfiles_usuario pu
          JOIN workflow.wf_perfiles p ON p.perfil = pu.perfil AND p.estado_wf = 'ACTIVO'
         WHERE pu.id_usuario = p_usuario AND pu.estado_wf = 'ACTIVO')
      SELECT perfil FROM mios
      UNION
      SELECT o.perfil FROM workflow.wf_perfiles o JOIN mios m ON m.es_titular AND m.ambito = 'PARROQUIA'
       WHERE o.estado_wf = 'ACTIVO' AND o.ambito = 'PARROQUIA' AND o.entidad IN (m.entidad, 'AMBAS')
    $$;

    CREATE FUNCTION empresa.f_ve_documento(p_id integer) RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')
          OR EXISTS (SELECT 1 FROM empresa.documentos d JOIN empresa.documentos_perfiles dp ON dp.id_documento = d.id_documento
                      WHERE d.id_documento = p_id AND d.visible AND dp.perfil IN (SELECT empresa.f_perfiles_documentos(workflow.f_ctx_usuario())))
    $$;

    -- Lo que ve el usuario en Ayuda › Manuales y documentos, agrupado por categoría.
    CREATE FUNCTION empresa.f_mis_documentos() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('codigo', c.codigo, 'nombre', c.nombre, 'descripcion', c.descripcion, 'documentos', x.docs) ORDER BY c.orden), '[]'::jsonb)
        FROM empresa.categorias_documento c
        CROSS JOIN LATERAL (SELECT jsonb_agg(${DOC}) ORDER BY d.orden, d.titulo) AS docs
                              FROM empresa.documentos d WHERE d.categoria = c.codigo AND d.visible AND empresa.f_ve_documento(d.id_documento)) x
       WHERE x.docs IS NOT NULL
    $$;

    CREATE FUNCTION empresa.f_archivo_documento(p_id integer) RETURNS TABLE (archivo varchar, titulo varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT d.archivo, d.titulo FROM empresa.documentos d WHERE d.id_documento = p_id AND empresa.f_ve_documento(p_id)
    $$;

    CREATE FUNCTION empresa.f_documentos_admin() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT CASE WHEN workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN') THEN jsonb_build_object(
        'categorias', (SELECT COALESCE(jsonb_agg(jsonb_build_object('codigo', c.codigo, 'nombre', c.nombre, 'descripcion', c.descripcion) ORDER BY c.orden), '[]'::jsonb) FROM empresa.categorias_documento c),
        'perfiles', (SELECT COALESCE(jsonb_agg(jsonb_build_object('perfil', p.perfil, 'descripcion', p.descripcion,
                                     'grupo', CASE WHEN p.ambito = 'EMPRESA' OR p.entidad = 'EMPRESA' THEN 'Empresa' WHEN p.entidad = 'MOVIMIENTO' THEN 'Movimiento' WHEN p.entidad = 'AMBAS' THEN 'Peregrinaciones' ELSE 'Parroquia' END)
                                     ORDER BY p.orden), '[]'::jsonb) FROM workflow.wf_perfiles p WHERE p.estado_wf = 'ACTIVO' AND p.perfil <> 'REGISTRO_AUTOMATICO'),
        'documentos', (SELECT COALESCE(jsonb_agg(${DOC}, 'visible', d.visible, 'orden', d.orden) ORDER BY c.orden, d.orden, d.titulo), '[]'::jsonb)
                         FROM empresa.documentos d JOIN empresa.categorias_documento c ON c.codigo = d.categoria),
        'limites', jsonb_build_object('max_mb', ${config('DOCUMENTO_MAX_MB', 50)})) END
    $$;

    -- Archivo de un documento, para borrarlo del disco al quitarlo o reemplazarlo.
    CREATE FUNCTION empresa.f_archivo_documento_admin(p_id integer) RETURNS text
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT archivo::text FROM empresa.documentos
       WHERE id_documento = p_id AND workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')
    $$;

    CREATE PROCEDURE empresa.p_gestion_documento(${SALIDA})
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr text := j ->> 'transaccion';
      v_id integer := NULLIF(j ->> 'id', '')::integer;
      v_titulo text := btrim(COALESCE(j ->> 'titulo', ''));
      v_desc text := NULLIF(btrim(COALESCE(j ->> 'descripcion', '')), '');
      v_version text := NULLIF(btrim(COALESCE(j ->> 'version', '')), '');
      v_cat text := upper(btrim(COALESCE(j ->> 'categoria', '')));
      v_perfiles text[];
      v_max_mb integer := ${config('DOCUMENTO_MAX_MB', 50)};
      v_usuario integer := workflow.f_ctx_usuario();
      d empresa.documentos%ROWTYPE;
    BEGIN
      IF NOT (workflow.f_ctx_es_empresa() AND workflow.f_tiene_rol_empresa(v_usuario, 'EMPRESA_ADMIN')) THEN ${DENEGADO} END IF;
      IF v_tr <> 'REGISTRAR_DOCUMENTO' THEN
        SELECT * INTO d FROM empresa.documentos WHERE id_documento = v_id FOR UPDATE;
        IF NOT FOUND THEN notificacion := 'El documento no existe'; RETURN; END IF;
      END IF;

      IF v_tr IN ('REGISTRAR_DOCUMENTO', 'EDITAR_DOCUMENTO') THEN
        IF length(v_titulo) NOT BETWEEN 3 AND 160 THEN notificacion := 'Indique el título (de 3 a 160 caracteres)'; RETURN; END IF;
        IF length(COALESCE(v_desc, '')) > 500 THEN notificacion := 'La descripción admite hasta 500 caracteres'; RETURN; END IF;
        IF length(COALESCE(v_version, '')) > 40 THEN notificacion := 'La versión admite hasta 40 caracteres'; RETURN; END IF;
        IF NOT EXISTS (SELECT 1 FROM empresa.categorias_documento WHERE codigo = v_cat) THEN notificacion := 'Elija la categoría'; RETURN; END IF;
        SELECT array_agg(DISTINCT x) INTO v_perfiles FROM jsonb_array_elements_text(COALESCE(j -> 'perfiles', '[]'::jsonb)) x;
        IF COALESCE(cardinality(v_perfiles), 0) = 0 THEN notificacion := 'Elija al menos un perfil que pueda verlo'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM unnest(v_perfiles) x WHERE NOT EXISTS (SELECT 1 FROM workflow.wf_perfiles p WHERE p.perfil = x AND p.estado_wf = 'ACTIVO')) THEN
          notificacion := 'Uno de los perfiles no existe'; RETURN;
        END IF;
      END IF;

      IF v_tr IN ('REGISTRAR_DOCUMENTO', 'REEMPLAZAR_ARCHIVO') THEN
        IF COALESCE(j ->> 'archivo', '') !~ '^[0-9a-f-]{36}[.]pdf$' THEN notificacion := 'No llegó el PDF'; RETURN; END IF;
        IF COALESCE((j ->> 'tamano')::bigint, 0) NOT BETWEEN 1 AND v_max_mb::bigint * 1048576 THEN notificacion := format('El PDF pasa de %s MB', v_max_mb); RETURN; END IF;
      END IF;

      IF v_tr = 'REGISTRAR_DOCUMENTO' THEN
        INSERT INTO empresa.documentos (categoria, titulo, descripcion, version, archivo, tamano, fecha_archivo, orden, id_creado_por)
        VALUES (v_cat, v_titulo, v_desc, v_version, j ->> 'archivo', (j ->> 'tamano')::bigint, now(),
                COALESCE((SELECT max(orden) FROM empresa.documentos WHERE categoria = v_cat), 0) + 1, v_usuario)
        RETURNING id_documento INTO v_id;
        INSERT INTO empresa.documentos_perfiles (id_documento, perfil) SELECT v_id, x FROM unnest(v_perfiles) x;
        codigoresultado := 201; notificacion := 'Documento publicado para los perfiles elegidos';

      ELSIF v_tr = 'EDITAR_DOCUMENTO' THEN
        UPDATE empresa.documentos SET categoria = v_cat, titulo = v_titulo, descripcion = v_desc, version = v_version,
               orden = CASE WHEN v_cat <> d.categoria THEN COALESCE((SELECT max(orden) FROM empresa.documentos WHERE categoria = v_cat), 0) + 1 ELSE orden END,
               id_modificado_por = v_usuario, fecha_modificado = now() WHERE id_documento = v_id;
        DELETE FROM empresa.documentos_perfiles WHERE id_documento = v_id AND perfil <> ALL (v_perfiles);
        INSERT INTO empresa.documentos_perfiles (id_documento, perfil) SELECT v_id, x FROM unnest(v_perfiles) x ON CONFLICT DO NOTHING;
        codigoresultado := 200; notificacion := 'Documento guardado';

      ELSIF v_tr = 'REEMPLAZAR_ARCHIVO' THEN
        UPDATE empresa.documentos SET archivo = j ->> 'archivo', tamano = (j ->> 'tamano')::bigint, fecha_archivo = now(),
               version = COALESCE(v_version, version), id_modificado_por = v_usuario, fecha_modificado = now() WHERE id_documento = v_id;
        codigoresultado := 200; notificacion := 'PDF reemplazado: los usuarios ya ven la versión nueva';

      ELSIF v_tr IN ('SUBIR_DOCUMENTO', 'BAJAR_DOCUMENTO') THEN
        -- Se renumera la categoría (1, 2, 3…) y se intercambia el lugar con el vecino de arriba o de abajo.
        UPDATE empresa.documentos x SET orden = r.n
          FROM (SELECT id_documento, row_number() OVER (ORDER BY orden, titulo, id_documento) AS n FROM empresa.documentos WHERE categoria = d.categoria) r
         WHERE x.id_documento = r.id_documento;
        SELECT orden INTO v_max_mb FROM empresa.documentos WHERE id_documento = v_id;
        UPDATE empresa.documentos SET orden = v_max_mb, id_modificado_por = v_usuario, fecha_modificado = now()
         WHERE categoria = d.categoria AND orden = v_max_mb + CASE WHEN v_tr = 'SUBIR_DOCUMENTO' THEN -1 ELSE 1 END;
        IF NOT FOUND THEN notificacion := 'Ya está en el extremo de la lista'; RETURN; END IF;
        UPDATE empresa.documentos SET orden = v_max_mb + CASE WHEN v_tr = 'SUBIR_DOCUMENTO' THEN -1 ELSE 1 END WHERE id_documento = v_id;
        codigoresultado := 200; notificacion := 'Orden actualizado';

      ELSIF v_tr IN ('MOSTRAR_DOCUMENTO', 'OCULTAR_DOCUMENTO') THEN
        UPDATE empresa.documentos SET visible = (v_tr = 'MOSTRAR_DOCUMENTO'), id_modificado_por = v_usuario, fecha_modificado = now() WHERE id_documento = v_id;
        codigoresultado := 200;
        notificacion := CASE WHEN v_tr = 'MOSTRAR_DOCUMENTO' THEN 'Los usuarios vuelven a verlo' ELSE 'Documento oculto: sólo la administración lo ve' END;

      ELSIF v_tr = 'ELIMINAR_DOCUMENTO' THEN
        DELETE FROM empresa.documentos WHERE id_documento = v_id;
        codigoresultado := 200; notificacion := 'Documento quitado del sistema y del servidor';
      ELSE
        notificacion := 'Transacción no válida'; RETURN;
      END IF;
      datoadicional := v_id;
      correcto := true;
    END $procedure$;

    -- ---------------------------------------------------------------- menús
    -- «Ayuda y soporte» pasa a un grupo Ayuda junto con «Manuales y documentos», que ven todos los perfiles.
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden) VALUES
      (129, 'GENERAL', NULL, 'Ayuda', NULL, 'help', 99),
      (130, 'GENERAL', 129, 'Manuales y documentos', '/manuales', 'menu_book', 2),
      (131, 'EMPRESA', 123, 'Manuales y documentos', '/empresa/manuales', 'menu_book', 9);
    UPDATE workflow.wf_menus SET nro_menu_padre = 129, orden = 1 WHERE nro_menu = 119;
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu)
      SELECT DISTINCT pr.rol, 130 FROM workflow.wf_perfiles_roles pr
       WHERE pr.rol IN ('INICIO', 'TRANSCRIPCION_OPERADOR', 'OPERADOR_EMPRESA')
      UNION ALL SELECT 'EMPRESA_ADMIN', 131;
  `);
};

export const down = (pgm) => {
  const tablas = Object.keys(TABLAS).map(q).join(', ');
  pgm.sql(`
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu IN (130, 131);
    UPDATE workflow.wf_menus SET nro_menu_padre = NULL, orden = 99 WHERE nro_menu = 119;
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (130, 131, 129);

    DROP PROCEDURE empresa.p_gestion_documento(text, boolean, text, integer, integer);
    DROP FUNCTION empresa.f_archivo_documento_admin(integer), empresa.f_documentos_admin(), empresa.f_archivo_documento(integer),
                  empresa.f_mis_documentos(), empresa.f_ve_documento(integer), empresa.f_perfiles_documentos(integer);
    DROP TABLE empresa.documentos_perfiles, empresa.documentos, empresa.categorias_documento;

    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_transiciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_transacciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_estados WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_tablas WHERE tabla IN (${tablas});
    DROP FUNCTION empresa.f_firmado_aval_anterior(integer);
    DROP PROCEDURE empresa.p_gestion_carta_aval(text, boolean, text, integer, integer), empresa.p_gestion_carta_aval_plantilla(text, boolean, text, integer, integer);
    DROP FUNCTION empresa.f_cartas_aval_admin(), empresa.f_cartas_aval_suscripcion(integer), empresa.f_carta_aval(integer), empresa.f_texto_aval(integer, text);
    DROP TABLE empresa.cartas_aval, empresa.carta_aval_plantilla;
    DELETE FROM parametricas.par_configuracion WHERE clave IN (${CONFIG.map((c) => q(c[0])).join(', ')});
  `);
};
