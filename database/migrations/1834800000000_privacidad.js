// Política de privacidad pública (la pide Google para verificar la conexión con Google Calendar).
//
// El texto vive en la base con versiones, igual que el contrato: la empresa escribe un borrador, lo publica y la
// versión anterior se retira. La página /privacidad muestra siempre la versión publicada, con los datos de la
// empresa que se cambian en Configuración. Se agrega el tipo CORREO a la configuración para validar el correo.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, empresa, workflow, parametricas`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
      INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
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

const CONFIG = 'parametricas.p_gestion_configuracion(text,boolean,text,integer,integer)';
const config = [[`      IF v_fila.tipo = 'ENTERO' AND`,
  `      IF v_fila.tipo = 'CORREO' AND NOT COALESCE(parametricas.f_correo_valido(btrim(j ->> 'valor')), false) THEN notificacion := 'Indique un correo válido'; RETURN; END IF;
      IF v_fila.tipo = 'ENTERO' AND`]];

const VARIABLES = ['empresa', 'empresa_domicilio', 'empresa_correo', 'fecha', 'version'];

const POLITICA = `# Quiénes somos

{{empresa}}, con domicilio en {{empresa_domicilio}}, presta el servicio Párroco Control: un sistema en la nube con el que las parroquias administran sus registros. Esta política explica qué datos personales usa el sistema, para qué y cómo los cuida. Para cualquier consulta sobre privacidad escriba a {{empresa_correo}}.

# Qué datos guardamos

- De las personas que usan el sistema (párrocos, secretarías, catequistas y demás usuarios): nombre, correo, teléfono, la parroquia en la que trabajan y su rol, y el registro de lo que hacen en el sistema.
- De los feligreses: los datos que la parroquia registra para su labor, como nombres, documento de identidad, fechas, sacramentos, catequesis, grupos, intenciones de misa y ofrendas.
- De quienes escriben desde este sitio: nombre, parroquia, correo, teléfono y mensaje de las solicitudes de contacto, y los datos y la hoja de vida de quienes se postulan como colaboradores.

# Para qué los usamos

Sólo para prestar el servicio: que cada parroquia lleve sus libros, emita certificados, organice su calendario y presente sus reportes; para avisar por correo lo que el sistema necesita comunicar (claves de acceso, pagos, recordatorios); y para responder a quien nos escribe. No vendemos datos, no mostramos publicidad y no usamos los datos para otro fin.

# De quién son los datos

Los datos de los feligreses pertenecen a la parroquia que los registra; la parroquia decide qué registra y quién lo ve, y nosotros los guardamos por encargo suyo. Si usted es feligrés y quiere ver, corregir o borrar sus datos, pídalo a su parroquia. Los usuarios del sistema pueden pedirlo a {{empresa_correo}}.

# Cómo los cuidamos

- Los nombres y documentos de las personas se guardan cifrados con una clave propia de cada parroquia.
- Cada usuario ve sólo lo que su rol le permite, y cada parroquia sólo ve lo suyo.
- La conexión con el sistema va cifrada (HTTPS) y la sesión se guarda en una cookie que el navegador no deja leer a otros sitios.
- Hacemos respaldos cifrados de la base de datos y los conservamos un tiempo limitado para recuperar el servicio ante fallas.

# Google Calendar

Cada usuario puede conectar, si quiere, su propia cuenta de Google para ver en su celular el calendario de la parroquia. Al conectarla:

- Google nos entrega el correo de la cuenta y un permiso para crear un calendario propio de la parroquia y escribir sus eventos. Con ese permiso el sistema no ve ni cambia los demás calendarios, contactos, correos ni archivos de la persona.
- El sistema escribe en ese calendario las misas, sacramentos, catequesis y actividades que el usuario puede ver, con los nombres de las personas que participan. No lee lo que la persona tenga en Google.
- El permiso se guarda cifrado y sólo se usa para mantener ese calendario al día. No se comparte con nadie, no se usa para publicidad ni para entrenar inteligencia artificial, y ninguna persona lo lee.
- El enlace para ver el calendario desde otras aplicaciones, sin conectar una cuenta, no lleva nombres de personas.
- Al desconectar la cuenta desde el sistema, se borra el calendario de la parroquia en Google y se retira el permiso. También se puede retirar desde la configuración de seguridad de la cuenta de Google.

El uso y la transferencia que hace Párroco Control de la información recibida de las API de Google se ajustan a la Política de Datos de Usuario de los Servicios de las API de Google (https://developers.google.com/terms/api-services-user-data-policy), incluidos sus requisitos de uso limitado.

# Con quién compartimos datos

Sólo con los proveedores que necesitamos para funcionar: el servidor donde corre el sistema, el servicio que envía los correos y, si el usuario la conecta, su cuenta de Google. Ninguno puede usar los datos para otro fin. Fuera de eso, sólo entregamos datos por orden de autoridad competente.

# Cuánto tiempo los guardamos

Mientras la parroquia use el servicio. Si deja de usarlo, le entregamos sus libros y reportes si los pide y después borramos sus datos, salvo lo que la ley obligue a conservar. Las solicitudes de contacto y las postulaciones se guardan para atenderlas; quien las envió puede pedir que se borren escribiendo a {{empresa_correo}}.

# Cookies

El sistema usa una sola cookie, la de la sesión, y guarda en el navegador el tema claro u oscuro y la parroquia elegida. No usa cookies de publicidad ni de seguimiento.

# Cambios

Si cambiamos esta política publicaremos aquí la versión nueva con su fecha. Esta política se rige por las leyes del Estado Plurinacional de Bolivia.`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ('EMPRESA_CORREO', '(completar)', 'Correo de contacto de la empresa, para la política de privacidad', true, 'CORREO', 'SISTEMA');

    CREATE TABLE empresa.privacidad_versiones (
      id_version integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      version integer NOT NULL UNIQUE,
      titulo varchar(160) NOT NULL,
      texto text NOT NULL,
      publicada_en timestamptz,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz
    );
    CREATE UNIQUE INDEX ux_privacidad_publicada ON empresa.privacidad_versiones ((true)) WHERE estado = 'PUBLICADA';
    REVOKE ALL ON empresa.privacidad_versiones FROM pc_app;
    CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON empresa.privacidad_versiones FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_version');

    -- La primera versión queda publicada: la página tiene que existir para pedir la verificación de Google.
    INSERT INTO empresa.privacidad_versiones (version, titulo, texto, estado, transaccion, publicada_en)
    VALUES (1, 'Política de privacidad', ${q(POLITICA)}, 'PUBLICADA', 'PUBLICAR_VERSION', now());

    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion)
    VALUES ('PRIVACIDAD_VERSIONES', 'EMPRESA', 'empresa', 'privacidad_versiones', 'Versiones de la política de privacidad');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES
      ('PRIVACIDAD_VERSIONES', 'INICIAL', 'Inicio del registro', 'neutro', 0), ('PRIVACIDAD_VERSIONES', 'BORRADOR', 'Borrador', 'alerta', 1),
      ('PRIVACIDAD_VERSIONES', 'PUBLICADA', 'Publicada', 'exito', 2), ('PRIVACIDAD_VERSIONES', 'RETIRADA', 'Retirada', 'neutro', 3);
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES
      ('PRIVACIDAD_VERSIONES', 'CREAR_VERSION', 'Nueva versión', 'add', 1), ('PRIVACIDAD_VERSIONES', 'EDITAR_VERSION', 'Guardar', 'edit', 2),
      ('PRIVACIDAD_VERSIONES', 'PUBLICAR_VERSION', 'Publicar', 'publish', 3);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES
      ('PRIVACIDAD_VERSIONES', 'INICIAL', 'CREAR_VERSION', 'BORRADOR'), ('PRIVACIDAD_VERSIONES', 'BORRADOR', 'EDITAR_VERSION', 'BORRADOR'),
      ('PRIVACIDAD_VERSIONES', 'BORRADOR', 'PUBLICAR_VERSION', 'PUBLICADA');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES
      ('EMPRESA_ADMIN', 'PRIVACIDAD_VERSIONES', 'CREAR_VERSION'), ('EMPRESA_ADMIN', 'PRIVACIDAD_VERSIONES', 'EDITAR_VERSION'),
      ('EMPRESA_ADMIN', 'PRIVACIDAD_VERSIONES', 'PUBLICAR_VERSION');

    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden)
    VALUES (103, 'EMPRESA', 90, 'Política de privacidad', '/empresa/privacidad', 'privacy_tip', 7);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('EMPRESA_ADMIN', 103);

    -- Texto con los datos de la empresa. Un dato sin completar se muestra como línea en blanco.
    CREATE FUNCTION empresa.f_texto_privacidad(p_texto text, p_version integer, p_fecha timestamptz) RETURNS text
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      v_meses text[] := ARRAY['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
      v_dia date := (COALESCE(p_fecha, now()) AT TIME ZONE 'America/La_Paz')::date;
      v text := p_texto;
      x record;
    BEGIN
      FOR x IN
        SELECT * FROM (VALUES
          ('empresa', empresa.f_config_texto('EMPRESA_RAZON_SOCIAL')), ('empresa_domicilio', empresa.f_config_texto('EMPRESA_DOMICILIO')),
          ('empresa_correo', empresa.f_config_texto('EMPRESA_CORREO')), ('version', p_version::text),
          ('fecha', format('%s de %s de %s', extract(day FROM v_dia), v_meses[extract(month FROM v_dia)], extract(year FROM v_dia)))) AS t(clave, valor)
      LOOP
        v := replace(v, '{{' || x.clave || '}}', CASE WHEN x.valor IS NULL OR x.valor = '(completar)' THEN '________' ELSE x.valor END);
      END LOOP;
      RETURN v;
    END $$;

    -- Para la página pública: sólo la versión publicada.
    CREATE FUNCTION empresa.f_privacidad_publica() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('version', v.version, 'titulo', v.titulo, 'publicada_en', v.publicada_en,
                                'empresa', empresa.f_config_texto('EMPRESA_RAZON_SOCIAL'),
                                'texto', empresa.f_texto_privacidad(v.texto, v.version, v.publicada_en))
        FROM empresa.privacidad_versiones v WHERE v.estado = 'PUBLICADA'
    $$;

    CREATE FUNCTION empresa.f_privacidad_admin() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object(
        'versiones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', v.id_version, 'version', v.version, 'titulo', v.titulo, 'texto', v.texto, 'publicada_en', v.publicada_en,
                         'vista', empresa.f_texto_privacidad(v.texto, v.version, v.publicada_en),
                         'estado', v.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
                         'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('PRIVACIDAD_VERSIONES', v.estado) a)) ORDER BY v.version DESC), '[]'::jsonb)
                        FROM empresa.privacidad_versiones v JOIN workflow.wf_estados e ON e.tabla = 'PRIVACIDAD_VERSIONES' AND e.estado = v.estado),
        'nueva', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('PRIVACIDAD_VERSIONES', 'INICIAL') a),
        'variables', ${q(`["${VARIABLES.join('", "')}"]`)}::jsonb)
       WHERE workflow.f_tiene_rol_empresa(workflow.f_ctx_usuario(), 'EMPRESA_ADMIN')
    $$;

    CREATE PROCEDURE empresa.p_gestion_privacidad_version(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v empresa.privacidad_versiones%ROWTYPE;
      v_sig varchar;
    BEGIN
      SELECT * INTO v FROM empresa.privacidad_versiones WHERE id_version = NULLIF(j ->> 'id', '')::integer FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(v.estado, 'INICIAL'), v_tr, 'PRIVACIDAD_VERSIONES');
      IF v_sig IS NULL OR (v.id_version IS NULL AND v_tr <> 'CREAR_VERSION') THEN ${DENEGADO} END IF;
      IF v_tr IN ('CREAR_VERSION', 'EDITAR_VERSION') THEN
        IF length(btrim(COALESCE(j ->> 'titulo', ''))) NOT BETWEEN 5 AND 160 THEN notificacion := 'Indique el título'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'texto', ''))) NOT BETWEEN 50 AND 60000 THEN notificacion := 'El texto debe tener entre 50 y 60.000 caracteres'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM regexp_matches(j ->> 'texto', '\{\{([a-z_]+)\}\}', 'g') m WHERE m[1] <> ALL (ARRAY[${VARIABLES.map(q).join(', ')}])) THEN
          notificacion := 'El texto usa una variable que no existe'; RETURN;
        END IF;
        IF v.id_version IS NULL THEN
          INSERT INTO empresa.privacidad_versiones (version, titulo, texto, estado, transaccion, id_creado_por)
          VALUES (COALESCE((SELECT max(version) FROM empresa.privacidad_versiones), 0) + 1, btrim(j ->> 'titulo'), btrim(j ->> 'texto'), v_sig, v_tr, workflow.f_ctx_usuario())
          RETURNING id_version INTO datoadicional;
          notificacion := 'Versión creada como borrador';
        ELSE
          UPDATE empresa.privacidad_versiones SET titulo = btrim(j ->> 'titulo'), texto = btrim(j ->> 'texto'), transaccion = v_tr,
                 id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
           WHERE id_version = v.id_version;
          datoadicional := v.id_version; notificacion := 'Borrador guardado';
        END IF;
        correcto := true; codigoresultado := 200; RETURN;
      END IF;
      -- Publicar retira la versión anterior; la página pública muestra la nueva desde ese momento.
      UPDATE empresa.privacidad_versiones SET estado = 'RETIRADA', transaccion = 'PUBLICAR_VERSION' WHERE estado = 'PUBLICADA';
      UPDATE empresa.privacidad_versiones SET estado = v_sig, transaccion = v_tr, publicada_en = now(), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_version = v.id_version;
      datoadicional := v.id_version; correcto := true; codigoresultado := 200; notificacion := format('Versión %s publicada', v.version);
    END $procedure$;
  `);
  pgm.sql(parche(CONFIG, config));
};

export const down = (pgm) => {
  pgm.sql(parche(CONFIG, inverso(config)));
  pgm.sql(`
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu = 103;
    DELETE FROM workflow.wf_menus WHERE nro_menu = 103;
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla = 'PRIVACIDAD_VERSIONES';
    DELETE FROM workflow.wf_transiciones WHERE tabla = 'PRIVACIDAD_VERSIONES';
    DELETE FROM workflow.wf_transacciones WHERE tabla = 'PRIVACIDAD_VERSIONES';
    DELETE FROM workflow.wf_estados WHERE tabla = 'PRIVACIDAD_VERSIONES';
    DELETE FROM workflow.wf_tablas WHERE tabla = 'PRIVACIDAD_VERSIONES';
    DROP PROCEDURE empresa.p_gestion_privacidad_version(text, boolean, text, integer, integer);
    DROP FUNCTION empresa.f_privacidad_admin(), empresa.f_privacidad_publica(), empresa.f_texto_privacidad(text, integer, timestamptz);
    DROP TABLE empresa.privacidad_versiones;
    DELETE FROM parametricas.par_configuracion WHERE clave = 'EMPRESA_CORREO';
  `);
};
